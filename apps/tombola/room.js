import { validRecord } from './ledger.js';
import { callModes } from './smorfia.js';
import { apply, integer, nameInUse, player, view } from './game.js';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const connectionTimeout = 45000;
const joinTimeout = 15000;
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
function connectGuest({ room, profile, iceServers, update, status, archive, onNameConflict }) {
  let peer, link, retryTimer, deadline, probeTimer;
  let delay = 1000, closed = false, refused = false, joined = false, supportsProbe = false;

  function reset() {
    clearTimeout(retryTimer);
    clearTimeout(deadline);
    clearTimeout(probeTimer);
    retryTimer = undefined;
    joined = supportsProbe = false;
    const old = peer;
    peer = link = undefined;
    old?.destroy();
  }
  function lost(reason = 'reconnecting') {
    if (closed || refused || retryTimer) return;
    reset();
    status(reason);
    retryTimer = setTimeout(connect, delay);
    delay = Math.min(delay * 2, 15000);
  }
  function probe() {
    if (!joined || !supportsProbe || document.hidden) return;
    clearTimeout(deadline);
    deadline = setTimeout(lost, 12000);
    link.send({ type: 'ping' });
  }
  function heard() {
    clearTimeout(deadline);
    clearTimeout(probeTimer);
    if (supportsProbe && !document.hidden) probeTimer = setTimeout(probe, 15000);
  }
  function connect() {
    if (closed) return;
    reset();
    refused = false;
    deadline = setTimeout(() => lost('signalRetry'), connectionTimeout);
    try {
      const current = new Peer(undefined, { secure: true, config: { iceServers } });
      peer = current;
      current.on('open', () => {
        if (peer !== current || link) return;
        clearTimeout(deadline);
        status('connectingHost');
        deadline = setTimeout(() => lost('linkRetry'), connectionTimeout);
        const conn = current.connect('tombola-' + room, { reliable: true, serialization: 'json' });
        if (!conn) return lost();
        link = conn;
        conn.on('open', () => {
          if (peer !== current) return;
          clearTimeout(deadline);
          deadline = setTimeout(() => lost('joinRetry'), joinTimeout);
          conn.send({ type: 'join', key: profile.key, name: profile.name });
        });
        conn.on('data', (msg) => {
          if (peer !== current) return;
          if (msg?.type === 'rejected') {
            refused = true;
            reset();
            status(['full', 'nameTaken'].includes(msg.reason) ? msg.reason : 'started');
          } else if (msg?.type === 'state' && validSnapshot(msg.state, msg.id)) {
            joined = true;
            supportsProbe = msg.probe === true;
            heard();
            delay = 1000;
            status('online');
            update(msg.state, msg.id);
          } else if (msg?.type === 'pong' && joined) heard();
          else if (msg?.type === 'nameTaken' && joined) onNameConflict();
          else if (msg?.type === 'history' && joined && validRecord(msg.record)) archive(msg.record);
        });
        const failed = () => { if (peer === current) lost(joined ? 'reconnecting' : 'linkRetry'); };
        conn.on('close', failed);
        conn.on('error', failed);
      });
      // A signaling outage can leave an established WebRTC channel fully usable.
      const signalLost = (e) => {
        if (peer === current && !(joined && link?.open)) lost(e?.type === 'peer-unavailable' ? 'hostRetry' : 'signalRetry');
      };
      current.on('disconnected', signalLost);
      current.on('error', signalLost);
      current.on('close', () => { if (peer === current) lost(); });
    } catch {
      lost();
    }
  }
  function resume() {
    if (refused || closed || document.hidden) return;
    if (joined && link?.open) probe();
    else if (retryTimer) connect();
  }
  function visibility() {
    if (!document.hidden) return resume();
    if (joined) {
      clearTimeout(deadline);
      clearTimeout(probeTimer);
    }
  }
  window.addEventListener('online', resume);
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', visibility);
  connect();
  return {
    send(action) { if (joined && link?.open) link.send(action); },
    retry() {
      status('reconnecting');
      connect();
    },
    close() {
      closed = true;
      reset();
      window.removeEventListener('online', resume);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', visibility);
    },
  };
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
  onNameConflict,
}) {
  if (!host) return connectGuest({ room, profile, iceServers, update, status, archive, onNameConflict });
  const links = new Map();
  let stopped = false,
    reconnectTimer;
  const peer = new Peer('tombola-' + room, { secure: true, config: { iceServers } });
  function sync() {
    save();
    for (const [id, link] of links) {
      if (!link.open) continue;
      try {
        link.send({ type: 'state', state: view(game, id), id, probe: true });
      } catch {
        link.close();
      }
    }
    update(view(game, 'host'), 'host');
  }
  function hostConnection(conn) {
    let member;
    let timeout = setTimeout(() => conn.close(), connectionTimeout);
    conn.on('open', () => {
      clearTimeout(timeout);
      if (!member) timeout = setTimeout(() => conn.close(), joinTimeout);
    });
    conn.on('data', (msg) => {
      if (stopped || !msg || typeof msg !== 'object') return;
      if (!member) {
        if (msg.type !== 'join' || !isRoom(msg.key) || typeof msg.name !== 'string' || !msg.name.trim())
          return conn.close();
        const existing = keys[msg.key];
        member = game.players.find((p) => p.id === existing);
        if (!member) {
          let reason;
          if (game.phase !== 'lobby') reason = 'started';
          else if (game.players.length >= 32) reason = 'full';
          else if (nameInUse(game, msg.name)) reason = 'nameTaken';
          if (reason) {
            conn.send({ type: 'rejected', reason });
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
      } else if (links.get(member.id) === conn) {
        if (msg.type === 'ping') conn.send({ type: 'pong' });
        else if (apply(game, member.id, msg)) sync();
        else if (msg.type === 'setup' && typeof msg.name === 'string' && nameInUse(game, msg.name, member.id))
          conn.send({ type: 'nameTaken' });
      }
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
  peer.on('open', () => {
    if (stopped) return;
    status('online');
    sync();
  });
  peer.on('connection', hostConnection);
  peer.on('disconnected', () => {
    if (stopped) return;
    status('signalLost');
    reconnectTimer = setTimeout(() => {
      if (!stopped && peer.disconnected && !peer.destroyed) peer.reconnect();
    }, 2500);
  });
  peer.on('error', (e) => {
    // A failed offer to one guest does not take the room offline for everyone.
    if (stopped || e.type === 'webrtc' || e.type === 'peer-unavailable') return;
    status(e.type === 'unavailable-id' ? 'busy' : 'unreachable');
  });
  return {
    send(action) {
      if (apply(game, 'host', action)) sync();
    },
    close() {
      stopped = true;
      clearTimeout(reconnectTimer);
      peer.destroy();
    },
  };
}
