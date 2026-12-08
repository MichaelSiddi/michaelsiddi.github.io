import { validRecord } from './ledger.js';
import { callModes } from './smorfia.js';
import { apply, integer, player, view } from './game.js';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function isRoom(id) {
  return typeof id === 'string' && uuid.test(id);
}
// Validate room snapshots before any peer-supplied values reach the UI.
export function validSnapshot(s, id) {
  const num = (n) => integer(n, 1, 90);
  const knownId = (key) => key === 'host' || isRoom(key);
  const named = (p) => p && knownId(p.id) && typeof p.name === 'string' && p.name.length <= 32;
  const entry = (w) => named(w) && integer(w.card, 0, 60);
  const list = (v, max, check) => Array.isArray(v) && v.length <= max && v.every(check);
  const card = (c) =>
    Array.isArray(c) &&
    c.length === 3 &&
    c.every((row) => Array.isArray(row) && row.length === 9 && row.every((n) => n === 0 || num(n)));
  const member = (p) =>
    named(p) &&
    integer(p.digital, 0, 60) &&
    integer(p.paper, 0, 999) &&
    ['tap', 'auto'].includes(p.mode) &&
    list(p.cards, 60, card) &&
    Array.isArray(p.marks) &&
    p.marks.length === p.cards.length &&
    p.marks.every((mark) => list(mark, 15, num));
  return (
    s &&
    s.solo === false &&
    (s.lastResult === undefined || validRecord(s.lastResult)) &&
    (s.physicalBag === undefined || typeof s.physicalBag === 'boolean') &&
    isRoom(id) &&
    knownId(s.caller) &&
    integer(s.round, 1, Number.MAX_SAFE_INTEGER) &&
    ['lobby', 'playing', 'finished'].includes(s.phase) &&
    callModes.includes(s.smorfia) &&
    integer(s.price, 0, 100000) &&
    list(s.split, 5, (n) => integer(n, 0, 100)) &&
    s.split.length === 5 &&
    s.split.reduce((a, b) => a + b, 0) === 100 &&
    list(s.draws, 90, num) &&
    list(s.players, 32, member) &&
    s.players.some((p) => p.id === id) &&
    s.claims &&
    typeof s.claims === 'object' &&
    Object.keys(s.claims).every(knownId) &&
    list(
      s.awards,
      5,
      (a) =>
        a &&
        num(a.number) &&
        list(
          a.entries,
          33888,
          (w) => entry(w) && s.players.some((p) => p.id === w.id) && integer(w.cents, 0, Number.MAX_SAFE_INTEGER),
        ),
    ) &&
    list(s.pending, 33888, entry)
  );
}
export function connectRoom({
  room,
  host,
  game,
  keys,
  profile,
  iceServers,
  update,
  status,
  save,
  roomHistory,
  archive,
}) {
  const links = new Map();
  let stopped = false,
    guestLink,
    reconnectTimer,
    joinTimer;
  const peer = new Peer(host ? 'tombola-' + room : undefined, { secure: true, config: { iceServers } });
  function sync() {
    save();
    for (const [id, link] of links) {
      if (link.open) link.send({ type: 'state', state: view(game, id), id });
    }
    update(view(game, 'host'), 'host');
  }
  function hostConnection(conn) {
    let member;
    const timeout = setTimeout(() => {
      if (!member) conn.close();
    }, 15000);
    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (!member) {
        if (msg.type !== 'join' || !isRoom(msg.key) || typeof msg.name !== 'string' || !msg.name.trim())
          return conn.close();
        const existing = keys[msg.key];
        member = game.players.find((p) => p.id === existing);
        if (!member) {
          if (game.phase !== 'lobby' || game.players.length >= 32) {
            conn.send({ type: 'rejected', reason: game.phase !== 'lobby' ? 'started' : 'full' });
            setTimeout(() => conn.close(), 300);
            return;
          }
          member = player(crypto.randomUUID(), msg.name.trim().slice(0, 32));
          member.digital = 1;
          game.players.push(member);
          keys[msg.key] = member.id;
        }
        clearTimeout(timeout);
        const old = links.get(member.id);
        links.set(member.id, conn);
        if (old) old.close();
        member.online = true;
        sync();
        for (const record of roomHistory()) conn.send({ type: 'history', record });
      } else if (links.get(member.id) === conn && apply(game, member.id, msg)) sync();
    });
    function lost() {
      clearTimeout(timeout);
      if (stopped || !member || links.get(member.id) !== conn) return;
      links.delete(member.id);
      member.online = false;
      if (game.phase === 'lobby') member.ready = false;
      if (game.caller === member.id) game.caller = 'host';
      sync();
    }
    conn.on('close', lost);
    conn.on('error', lost);
  }
  function join() {
    const link = peer.connect('tombola-' + room, { reliable: true, serialization: 'json' });
    guestLink = link;
    joinTimer = setTimeout(() => {
      if (!stopped) status('unreachable');
    }, 18000);
    link.on('open', () => link.send({ type: 'join', key: profile.key, name: profile.name }));
    let refused = false;
    link.on('data', (msg) => {
      if (stopped) return;
      clearTimeout(joinTimer);
      if (msg?.type === 'rejected') {
        refused = true;
        status(msg.reason);
      }
      if (msg?.type === 'history' && validRecord(msg.record)) archive(msg.record);
      if (msg?.type === 'state' && validSnapshot(msg.state, msg.id)) {
        status('online');
        update(msg.state, msg.id);
      }
    });
    const lost = () => {
      if (!stopped && !refused) status('unreachable');
    };
    link.on('close', lost);
    link.on('error', lost);
  }
  peer.on('open', () => {
    if (stopped) return;
    if (host) {
      status('online');
      sync();
    } else if (!guestLink) join();
    else if (guestLink.open) status('online');
  });
  peer.on('connection', (conn) => {
    if (host) hostConnection(conn);
    else conn.close();
  });
  peer.on('disconnected', () => {
    if (stopped) return;
    status('signalLost');
    reconnectTimer = setTimeout(() => {
      if (!stopped && peer.disconnected && !peer.destroyed) peer.reconnect();
    }, 2500);
  });
  peer.on('error', (e) => {
    if (!stopped) {
      clearTimeout(joinTimer);
      status(e.type === 'unavailable-id' ? 'busy' : 'unreachable');
    }
  });
  return {
    send(action) {
      if (host) {
        if (apply(game, 'host', action)) sync();
      } else if (guestLink?.open) guestLink.send(action);
    },
    close() {
      stopped = true;
      clearTimeout(reconnectTimer);
      clearTimeout(joinTimer);
      peer.destroy();
    },
  };
}
