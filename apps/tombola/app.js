import { calendarDay, dailyBalances, readLedger, storeRecord } from './ledger.js';
import { roundResults, apply, nameInUse, newGame, view, prizes, pots, ready, sold, defaultStun } from './game.js';
import { isRoom, connectRoom } from './room.js';
import { numberCall } from './smorfia.js';

const app = document.querySelector('#app'),
  dialog = document.querySelector('#dialog');
const read = (key, fallback, store = sessionStorage) => {
  try {
    return JSON.parse(store.getItem('tombola.' + key)) ?? fallback;
  } catch {
    return fallback;
  }
};
function write(key, value, store = sessionStorage) {
  try {
    store.setItem('tombola.' + key, JSON.stringify(value));
  } catch {
    /* Play can continue without persistence. */
  }
}
let lang = read('language', 'it', localStorage),
  name = read('name', '', localStorage);
let network = read('network', { stun: defaultStun, turn: '', user: '', password: '' });
let room = new URLSearchParams(location.hash.slice(1)).get('room');
if (!isRoom(room)) room = null;
const t = (it, en) => (lang === 'it' ? it : en);
const nameTaken = () => t('Nome già in uso, scegline un altro', 'Name already in use, choose another');
const h = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const money = (cents) =>
  (cents / 100).toLocaleString(lang === 'it' ? 'it-IT' : 'en-IE', { style: 'currency', currency: 'EUR' });
const fmt = (n) => String(n).padStart(2, '0');
const selected = (a, b) => (a === b ? ' selected' : '');
const disabled = (cond) => (cond ? ' disabled' : '');
const iconPaths = {
  grid: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  group: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',
  gear: '<path d="m9 4 1-2h4l1 2 3 2 2 .3 2 3.5-1.3 1.8v2.8l1.3 1.8-2 3.5-2-.2-3 1.7-1 1.5h-4l-1-1.5-3-1.7-2 .2-2-3.5 1.3-1.8v-2.8L2 9.8l2-3.5L6 6z" transform="translate(2 1) scale(.83)"/><circle cx="12" cy="12" r="3"/>',
  bag: '<path d="m8 3 4 1 4-1-2 5c1 2 6 5 6 10 0 3-4 4-8 4s-8-1-8-4c0-5 5-8 6-10zM9 8h6"/>',
  history: '<path d="M3 10a9 9 0 1 1 1 7M3 4v6h6m3-4v7l4 2"/>',
  trophy: '<path d="M7 3h10v5c0 5-2 7-5 7s-5-2-5-7zM7 5H3v2c0 3 2 5 5 5m9-7h4v2c0 3-2 5-5 5M12 15v4m-5 2h10"/>',
  cards: '<rect x="5" y="6" width="16" height="14" rx="2"/><path d="M17 3H4a2 2 0 0 0-2 2v10m3-4h16m-11 0v9m6-9v9"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  link: '<path d="m9 15 6-6m-5-2 2-2a5 5 0 0 1 7 7l-2 2m-3 3-2 2a5 5 0 0 1-7-7l2-2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
  monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-4 0h8"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
};
const icon = (key) =>
  '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
  iconPaths[key] +
  '</svg>';
const btn = (act, label, cls = '', off = false) =>
  '<button type="button" class="' + cls + '" data-act="' + act + '"' + disabled(off) + '>' + label + '</button>';
const titles = () => [
  t('l’ambo', 'Ambo'),
  t('il terno', 'Terno'),
  t('la quaterna', 'Quaterna'),
  t('la cinquina', 'Cinquina'),
  t('la tombola', 'Tombola'),
];
let solo = read('solo', null) || newGame(name || t('Banco', 'Caller'), true);
const soloTable = read('solo-table', null) || crypto.randomUUID();
write('solo-table', soloTable);
let ledgerDay = calendarDay(),
  settlementWorker,
  ledgerError = false;
function archive(record) {
  try {
    if (storeRecord(localStorage, room || soloTable, record) && modal === 'ledger' && ledgerDay === record.day)
      showLedger();
  } catch {
    ledgerError = true;
  }
}
function ledgerRecords() {
  try {
    return readLedger(localStorage);
  } catch {
    ledgerError = true;
    return [];
  }
}
let setupDraft = null;
let game,
  state = view(solo, 'host'),
  me = 'host',
  host = false,
  channel,
  keys = {};
let tab = 'board',
  page = 0,
  status = '',
  modal = '',
  drawNumber = 0,
  notifiedRound = '',
  notifiedPrize = '',
  noticeTimer;
const mine = () => state.players.find((p) => p.id === me);
const owner = () => !room || host;
const controller = () => mine() && state.caller === me;
const offlineGuest = () => room && !host && status !== 'online' && status !== 'signalLost';
function tell(it, en = it) {
  const toast = document.querySelector('#toast');
  (dialog.open ? dialog : document.body).append(toast);
  toast.textContent = t(it, en);
  toast.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
}
function send(a) {
  if (room) channel?.send(a);
  else if (apply(solo, 'host', a)) {
    write('solo', solo);
    receive(view(solo, 'host'), 'host');
  }
}
function receive(next, id) {
  const last = next.draws.at(-1),
    marker = next.round + '-' + next.draws.length;
  const changed = last && marker !== notifiedRound;
  if (next.lastResult) archive(next.lastResult);
  const previous = state;
  if (next.round !== previous.round) page = 0;
  const started = state.phase === 'lobby' && next.phase === 'playing';
  state = next;
  me = id;
  notifiedRound = marker;
  if (started && mine()?.digital && !controller()) tab = 'cards';
  if (!state.players.some((p) => p.id === me)) return;
  if (room && name !== mine().name) {
    name = mine().name;
    write('name', name, localStorage);
  }
  if (state.phase === 'lobby' && tab === 'cards') tab = 'room';
  render();
  if (state.phase === 'finished' && (previous.phase !== 'finished' || previous.round !== state.round))
    showResults(state);
  else if (
    state.phase === 'lobby' &&
    previous.phase !== 'lobby' &&
    state.round > previous.round &&
    (previous.phase === 'playing' || modal === 'results')
  )
    showResults(previous);
  else if (changed && controller()) showDraw(last);
  else if (modal === 'prizes') showPrizes();
  else if (modal === 'draw' && (!last || (previous.caller === id && !controller()))) shut();
  else if (modal === 'draw' && previous.smorfia !== next.smorfia) showDraw(drawNumber);
  notifyPrize();
}
function notifyPrize() {
  if (!controller() && notifiedPrize) {
    document.querySelector('#toast').classList.remove('visible');
    notifiedPrize = '';
  }
  const entries = controller() ? state.pending : [];
  const people = new Map(entries.map((w) => [w.id, w.name]));
  const key = people.size
    ? JSON.stringify([room, state.round, state.awards.length, me, state.caller, ...people.keys()])
    : '';
  if (key === notifiedPrize) return;
  notifiedPrize = key;
  if (!key || state.phase !== 'playing') return;
  const names = [...people.values()];
  const subject = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' & ' + names.at(-1);
  const prize = prizes[state.awards.length];
  tell(
    subject + (names.length === 1 ? ' ha fatto ' : ' hanno fatto ') + prize.toLowerCase() + '.',
    subject + ' got ' + prize + '.',
  );
}
function saveHost() {
  write('host.' + room, { game, keys });
}
function launchRoom() {
  channel?.close();
  const saved = read('host.' + room, null);
  host = !!saved;
  if (host) {
    game = saved.game;
    keys = saved.keys;
    for (const p of game.players) {
      if (p.id !== 'host' && !p.atTable) {
        p.online = false;
        if (game.phase === 'lobby') p.ready = false;
      }
    }
    game.caller = 'host';
    state = view(game, 'host');
    me = 'host';
  } else {
    me = '';
    state = view(newGame('', false), '');
  }
  tab = 'room';
  status = 'connecting';
  render();
  const key = read('key.' + room, null) || crypto.randomUUID();
  write('key.' + room, key);
  const iceServers = [{ urls: network.stun }];
  if (network.turn) iceServers.push({ urls: network.turn, username: network.user, credential: network.password });
  try {
    channel = connectRoom({
      room,
      host,
      game,
      keys,
      profile: { key, name },
      iceServers,
      update: receive,
      save: saveHost,
      archive,
      onNameConflict: () => showNameConflict(document.querySelector('#setup')),
      roomHistory: () => ledgerRecords().filter((record) => record.table === room),
      status: (next) => {
        if (status !== next) {
          status = next;
          render();
          if (next === 'nameTaken') askName(false);
        }
      },
    });
  } catch {
    status = 'unreachable';
    render();
  }
}
function enter(id, creating) {
  shut();
  setupDraft = null;
  room = id;
  if (creating) {
    game = newGame(name, false);
    keys = {};
    saveHost();
  }
  history.replaceState(null, '', '#room=' + room);
  notifiedRound = '';
  launchRoom();
}
function local() {
  setupDraft = null;
  channel?.close();
  channel = null;
  room = null;
  host = false;
  status = '';
  tab = 'board';
  me = 'host';
  page = 0;
  history.replaceState(null, '', location.pathname + location.search);
  state = view(solo, 'host');
  notifiedRound = state.round + '-' + state.draws.length;
  shut();
  render();
}
function connectionText() {
  return (
    {
      connecting: t('Connessione in corso…', 'Connecting…'),
      connectingHost: t('Collegamento al banco…', 'Connecting to the caller’s device…'),
      signalRetry: t('Connessione al servizio di segnalazione non riuscita. Riprovo…', 'Could not reach the signaling service. Retrying…'),
      hostRetry: t('Stanza non raggiungibile. Verifica che il creatore la tenga aperta. Riprovo…', 'Room unavailable. Check that the creator has it open. Retrying…'),
      linkRetry: t('Collegamento diretto al banco non riuscito. Riprovo…', 'Could not establish a direct connection to the room. Retrying…'),
      joinRetry: t('Il banco non ha confermato l’ingresso. Riprovo…', 'The room did not confirm your seat. Retrying…'),
      reconnecting: t('Riconnessione alla stanza…', 'Reconnecting to the room…'),
      online: t('Stanza online', 'Room online'),
      signalLost: t('Segnalazione interrotta. Riconnessione…', 'Signaling interrupted. Reconnecting…'),
      started: t(
        'La partita è già iniziata. Riprova nel prossimo turno.',
        'The game has started. Try again next round.',
      ),
      full: t('La stanza è piena.', 'This room is full.'),
      nameTaken: nameTaken(),
      busy: t('Questa stanza è già aperta in un’altra scheda.', 'This room is already open in another tab.'),
      unreachable: t(
        'Connessione non riuscita. Verifica la rete e che il creatore abbia la stanza aperta.',
        'Could not connect. Check your network and that the creator has the room open.',
      ),
    }[status] || ''
  );
}
function header() {
  const nav = (id, key, label) =>
    btn('tab-' + id, icon(key) + '<span>' + label + '</span>', 'nav ' + (tab === id ? 'active' : ''));
  return (
    '<header><div class="bar"><a class="brand" href="#" data-act="tab-board"><span class="brandmark" aria-hidden="true">✣</span>Tombola<span class="brand-dot">.</span></a><nav>' +
    nav('board', 'grid', t('Tabellone', 'Board')) +
    nav('room', 'group', t('Stanza', 'Room')) +
    (state.phase !== 'lobby' && mine()?.cards.length ? nav('cards', 'cards', t('Cartelle', 'Cards')) : '') +
    '</nav><div class="tools">' +
    btn('language', icon('globe') + ' ' + lang.toUpperCase(), 'lang') +
    '<button class="tool" data-act="settings" aria-label="' +
    t('Impostazioni', 'Settings') +
    '">' +
    icon('gear') +
    '</button></div></div></header>'
  );
}
function pageTitle(it, en, sub, action) {
  return (
    '<div class="heading"><div><div class="mode">' +
    icon(room ? 'group' : 'monitor') +
    (room ? t('Stanza condivisa', 'Shared room') : t('Partita locale', 'Local game')) +
    '</div><h1>' +
    t(it, en) +
    '</h1><p>' +
    sub +
    '</p></div>' +
    action +
    '</div>' + playerStatus()
  );
}
function playerStatus() {
  if (state.phase === 'lobby' || !mine()) return '';
  const n = state.draws.at(-1);
  const winnings = roundResults(state).find((p) => p.id === me)?.total || 0;
  const draw = !controller() && n;
  if (!draw && !winnings) return '';
  const calls = draw ? numberCall(n, state.smorfia, lang) : [];
  return '<div class="player-status" role="status">' +
    (draw ? '<span>' + t('Ultimo estratto', 'Last draw') + ' <b>' + n + '</b>' +
      (calls.length ? ' · ' + calls.map(h).join(' · ') : '') + '</span>' : '') +
    (winnings ? '<strong>' + t('Stai vincendo ', 'Your winnings so far: ') + money(winnings) + '</strong>' : '') +
    '</div>';
}
function prizeText() {
  if (state.awards.length === 5) return t('Tombola assegnata', 'Tombola awarded');
  return t('Stiamo giocando per ', 'Playing for ') + titles()[state.awards.length];
}
function prizeBar() {
  return (
    '<button class="prizebar" data-act="prizes"><span class="prize-icon">' +
    icon('trophy') +
    '</span><span><small>' +
    t('Premio in gioco', 'Current prize') +
    '</small><strong>' +
    h(prizeText()) +
    '</strong></span><b>' +
    money(pots(state)[Math.min(4, state.awards.length)]) +
    '</b>' +
    icon('arrow') +
    '</button>'
  );
}
function roundControl(cls) {
  if (state.phase === 'playing' && (owner() || controller()))
    return btn('stop', t('Interrompi partita', 'Stop match'), cls, offlineGuest());
  if (state.phase === 'finished' && owner()) return btn('next', t('Nuovo turno', 'New round'), cls);
  return '';
}
function board() {
  const last = state.draws.at(-1);
  const action = room
    ? btn('invite', icon('link') + t('Invita giocatori', 'Invite players'), 'outline')
    : btn('create', icon('group') + t('Crea stanza', 'Create room'), 'outline');
  const current = state.phase === 'lobby' && !state.solo;
  const block = !controller() || offlineGuest() || (current && !ready(state)) || state.phase === 'finished';
  const pending = state.pending.length || Object.keys(state.claims).length;
  const done = state.phase === 'finished' || state.draws.length === 90;
  const canPick = state.physicalBag && !current && !block && !done && !pending;
  const boardCells = Array.from({ length: 90 }, (_, i) => {
    const n = i + 1,
      drawn = state.draws.includes(n);
    if (canPick && !drawn) return btn('pick-' + n, n, 'cell');
    const classes = 'cell' + (drawn ? ' drawn' : '') + (last === n ? ' last' : '');
    return '<span class="' + classes + '"><span>' + n + '</span></span>';
  }).join('');
  const drawAction = pending || done ? 'prizes' : current ? 'start' : 'draw';
  const label = pending
    ? t('Verifica premio', 'Review prize')
    : done
      ? state.phase === 'finished'
        ? t('Vedi risultati', 'View results')
        : t('Vedi premi', 'View prizes')
      : current
        ? t('Inizia partita', 'Start game')
        : t('Estrai numero', 'Draw number');
  const bag =
    '<aside><section class="bag"><div class="bag-art" role="img" aria-label="' +
    t('Numeri di legno e sacchetto della tombola', 'Wooden tombola counters and drawstring bag') +
    '"></div><div class="bag-body"><div class="bag-details"><div class="section-title"><h2>' +
    t('Il sacchetto', 'The draw bag') +
    '</h2>' +
    icon('bag') +
    '</div><p>' +
    (state.draws.length === 89
      ? t('Rimane <b>1 numero</b> da estrarre.', '<b>1 number</b> left to draw.')
      : t('Rimangono <b>', '<b>') +
        (90 - state.draws.length) +
        t(' numeri</b> da estrarre.', ' numbers</b> left to draw.')) +
    '</p>' +
    (controller() && !done
      ? '<label class="bag-mode"><input type="checkbox" id="physical-bag"' +
        (state.physicalBag ? ' checked' : '') +
        disabled(offlineGuest()) +
        '>' +
        t('Usa il sacchetto reale', 'Use a physical bag') +
        '</label>'
      : '') +
    '</div>' +
    (state.physicalBag && drawAction === 'draw'
      ? '<p>' +
        (controller()
          ? t('Tocca sul tabellone il numero pescato.', 'Tap the number you drew on the board.')
          : t('Il banco estrae dal sacchetto reale.', 'The caller is drawing from a physical bag.')) +
        '</p>'
      : btn(drawAction, icon(pending ? 'trophy' : 'bag') + label, 'primary wide', block && drawAction !== 'prizes')) +
    roundControl('outline wide') +
    '</div></section>' +
    '<section class="recent"><div class="section-title"><h2>' +
    t('Ultime estrazioni', 'Recent draws') +
    '</h2>' +
    icon('history') +
    '</div>' +
    (last
      ? '<div class="recent-numbers">' +
        state.draws
          .slice(-5)
          .reverse()
          .map((n) => btn('number-' + n, n, 'chip'))
          .join('') +
        '</div>'
      : '<div class="recent-empty"><span class="empty-pips" aria-hidden="true">· · ·</span>' +
        t('Nessun numero estratto', 'No numbers drawn yet') +
        '</div>') +
    '</section></aside>';
  return (
    pageTitle(
      'Il tabellone',
      'The board',
      room
        ? t('Al banco · ', 'Caller · ') + h(state.players.find((p) => p.id === state.caller)?.name)
        : t('Prepara le cartelle e pesca dal sacchetto.', 'Get your cards ready and draw from the bag.'),
      action,
    ) +
    '<div class="layout"><div class="boardcol"><section class="boardpanel"><div class="board-head"><h2>' +
    icon('grid') +
    t('Numeri', 'Numbers') +
    '</h2><span class="counter"><b>' +
    state.draws.length +
    '</b> / 90 ' +
    t('estratti', 'drawn') +
    '</span></div><div class="grid90' +
    (state.physicalBag ? ' physical-grid' : '') +
    '">' +
    boardCells +
    '</div><div class="legend"><span><i></i>' +
    t('Da estrarre', 'In the bag') +
    '</span><span><i class="used"></i>' +
    t('Estratto', 'Drawn') +
    '</span><span><i class="latest"></i>' +
    t('Ultimo estratto', 'Latest draw') +
    '</span></div></section>' +
    prizeBar() +
    '</div>' +
    bag +
    '</div>'
  );
}
function setupForm(simple = false) {
  const p = setupDraft || mine();
  if (!p) return '';
  const nameField =
    '<label>' + t('Il tuo nome', 'Your name') + '<input name="name" maxlength="32" required value="' + h(p.name) + '"></label>';
  const price = money(state.price) + ' / ' + t('cartella', 'card');
  const digital =
    '<label>' + t('Cartelle digitali', 'Digital cards') + ' · ' + price +
    '<input type="number" inputmode="numeric" name="digital" min="0" max="60" required value="' + h(p.digital) + '"></label>';
  const paper =
    '<label>' + t('Cartelle di carta', 'Paper cards') +
    '<input type="number" inputmode="numeric" name="paper" min="0" max="999" required value="' + h(p.paper) + '"></label>';
  const mode =
    '<label>' + t('Segna i numeri', 'Mark numbers') +
    '<select name="mode"><option value="auto"' + selected(p.mode, 'auto') + '>' + t('Automaticamente', 'Automatically') +
    '</option><option value="tap"' + selected(p.mode, 'tap') + '>' + t('Manualmente (con un tocco)', 'Manually (tap each number)') +
    '</option></select></label>';
  if (simple) {
    return '<form id="setup" class="guest-setup">' + digital +
      '<details><summary>' + t('Marcatura e altre opzioni', 'Marking and other options') + '</summary>' +
      mode + paper + nameField + '</details>' +
      '<button class="primary wide" data-act="ready"' + disabled(offlineGuest()) + '>' +
      t('Sono pronto', 'I’m ready') + '</button></form>';
  }
  return '<form id="setup">' + nameField + '<div class="pairs">' + digital + paper + '</div>' + mode +
    '<div class="form-footer"><button class="outline">' + t('Salva', 'Save') + '</button></div></form>';
}
function paperTable() {
  if (!owner() || state.phase !== 'lobby') return '';
  const people = state.players.filter((p) => p.atTable);
  return (
    '<details class="paper-table"><summary>' +
    t('Giocatori con cartelle di carta', 'Paper players at the table') +
    '</summary><p>' +
    t(
      'Registra chi gioca senza telefono. Le sue cartelle entrano nel montepremi.',
      'Register anyone playing without a phone. Their cards count toward the prize pool.',
    ) +
    '</p>' +
    (people.length
      ? '<ul class="players">' +
        people
          .map(
            (p) =>
              '<li><div>' +
              h(p.name) +
              ' · ' +
              p.paper +
              '</div>' +
              btn('remove-' + p.id, t('Rimuovi', 'Remove'), 'mini') +
              '</li>',
          )
          .join('') +
        '</ul>'
      : '') +
    '<form id="paper-player"><div class="pairs"><label>' +
    t('Nome', 'Name') +
    '<input name="name" required maxlength="32"></label><label>' +
    t('Cartelle', 'Cards') +
    '<input type="number" inputmode="numeric" name="count" min="1" max="999" required value="1"></label></div><button class="outline">' +
    t('Aggiungi giocatore', 'Add player') +
    '</button></form></details>'
  );
}
function roomPage() {
  if (!room)
    return (
      pageTitle(
        'La stanza',
        'The room',
        t(
          'Invita chi gioca con te o prepara una partita con cartelle di carta.',
          'Invite other players or set up a game with paper cards.',
        ),
        '',
      ) +
      '<div class="duo"><section class="panel"><h2>' +
      icon('group') +
      t('Stanza condivisa', 'Shared room') +
      '</h2><p>' +
      t('Condividi un link per giocare insieme da più telefoni.', 'Share a link to play together on multiple phones.') +
      '</p>' +
      btn('create', t('Crea stanza', 'Create room'), 'primary') +
      '</section><section class="panel"><h2>' +
      icon('cards') +
      t('Il tuo tavolo', 'Your table') +
      '</h2>' +
      (state.phase === 'lobby'
        ? setupForm() + paperTable()
        : btn('tab-board', t('Vai al tabellone', 'Open board'), 'outline')) +
      '</section></div>'
    );
  const err = status.endsWith('Retry') || ['reconnecting', 'unreachable', 'started', 'full', 'busy'].includes(status);
  const info =
    '<div class="connection" role="status">' +
    h(connectionText()) +
    (err ? btn('retry', t('Riprova ora', 'Retry now'), 'outline') : '') +
    '</div>';
  const intro = pageTitle(
    'La stanza',
    'The room',
    t('Turno ', 'Round ') +
      state.round +
      ' · ' +
      sold(state) +
      ' ' +
      t('cartelle vendute', 'cards sold') +
      ' · ' +
      t('Montepremi ', 'Prize pool ') +
      money(sold(state) * state.price),
    host ? btn('invite', icon('link') + t('Invita giocatori', 'Invite players'), 'outline') : '',
  );
  if (!mine())
    return (
      intro +
      info +
      (!status || status === 'nameTaken' ? btn('join', t('Entra nella stanza', 'Join the room'), 'primary') : '') +
      btn('local', t('Torna al tavolo locale', 'Back to local table'), 'outline')
    );
  const lobby = state.phase === 'lobby';
  const present = state.players.filter((p) => p.online || p.atTable).length;
  const count = t('Giocatori', 'Players') + ' (' + present + '/' + state.players.length + ' ' + t('presenti', 'present') + ')';
  const roster = '<ul class="players">' +
    state.players
      .map(
        (p) =>
          '<li><div><b>' +
          h(p.name) +
          '</b> ' +
          (p.id === state.caller ? '<small>' + t('Banco', 'Caller') + '</small>' : '') +
          '<br><span>' +
          (p.atTable
            ? t('Al tavolo', 'At table')
            : p.online
              ? lobby
                ? p.ready
                  ? t('Pronto', 'Ready')
                  : t('In attesa', 'Waiting')
                : t('Online', 'Online')
              : t('Scollegato', 'Disconnected')) +
          ' · ' +
          (p.digital + p.paper) +
          ' ' +
          t('cartelle', 'cards') +
          '</span></div>' +
          (host && p.id !== state.caller && p.online && !p.atTable
            ? btn(
                'caller-' + p.id,
                p.id === me ? t('Riprendi il banco', 'Take back control') : t('Passa il banco', 'Give control'),
                'mini',
              )
            : '') +
          (host && !p.online && lobby ? btn('remove-' + p.id, t('Rimuovi', 'Remove'), 'mini') : '') +
          '</li>',
      )
      .join('') +
    '</ul>';
  if (lobby && !owner() && !controller()) {
    return pageTitle(h(mine().name), h(mine().name), mine().ready
      ? t('Le tue cartelle', 'Your cards')
      : t('Scegli le tue cartelle.', 'Choose your cards.'), '') +
      (status !== 'online' ? info : '') +
      (mine().ready ? waitingCards() : '<section class="panel">' + setupForm(true) + '</section>') +
      '<details class="paper-table"><summary>' + count + '</summary>' + roster + '</details>' +
      btn('local', t('Esci dalla stanza', 'Leave room'), 'plain');
  }
  return (
    intro + info + '<div class="duo"><section class="panel"><h2>' + icon('group') + count + '</h2>' + roster +
    paperTable() +
    (lobby && controller()
      ? btn('start', t('Inizia partita', 'Start game'), 'primary wide', !ready(state) || status !== 'online')
      : '') +
    (!lobby ? btn('tab-board', t('Vai al tabellone', 'Open board'), 'primary wide') : '') +
    '</section><section class="panel"><h2>' +
    icon('cards') +
    t('Le tue cartelle', 'Your cards') +
    '</h2>' +
    (lobby && mine().ready ? waitingCards() : lobby
      ? setupForm() +
        btn(
          'ready',
          icon('check') + t('Sono pronto', 'I’m ready'),
          'primary wide',
          offlineGuest(),
        )
      : '<p>' +
        mine().digital +
        ' ' +
        t('digitali', 'digital') +
        ' · ' +
        mine().paper +
        ' ' +
        t('di carta', 'paper') +
        '</p>' +
        (mine().digital ? btn('tab-cards', t('Apri cartelle', 'Open cards'), 'outline') : '')) +
    '</section></div>' +
    '<div class="bottom-actions">' +
    btn('local', t('Esci dalla stanza', 'Leave room'), 'plain') +
    roundControl('outline') +
    '</div>'
  );
}
function waitingCards() {
  return '<p class="player-status" role="status">' +
    t('In attesa che inizi la partita…', 'Waiting for the game to start...') + '</p>' +
    cardList(mine()) + btn('unready', t('Annulla pronto', 'Cancel ready'), 'outline', offlineGuest());
}
function cards() {
  if (!mine()?.cards.length) return roomPage();
  return pageTitle('Le mie cartelle', 'My cards', prizeText() + ' · ' + money(pots(state)[Math.min(4, state.awards.length)]), '') +
    cardList(mine()) + prizeBar();
}
function ticket(card, idx, p) {
  return (
    '<section class="ticket"><h2>' +
    t('Cartella', 'Card') +
    ' ' +
    fmt(idx + 1) +
    '</h2><div class="ticket-grid">' +
    card
      .flat()
      .map((n) => {
        if (!n) return '<span class="blank"></span>';
        const drawn = state.draws.includes(n),
          marked = p.mode === 'auto' ? drawn : p.marks[idx].includes(n);
        return (
          '<button data-act="mark-' +
          idx +
          '-' +
          n +
          '" class="' +
          (marked ? 'marked' : '') +
          '" aria-pressed="' +
          marked +
          '"' +
          disabled(p.mode === 'auto' || !drawn || state.phase !== 'playing' || offlineGuest()) +
          '>' +
          n +
          '</button>'
        );
      })
      .join('') +
    '</div></section>'
  );
}
function cardList(p) {
  const count = p.cards.length;
  if (!count) return '';
  const groups = [];
  for (let i = 0; i < count; i += 3) {
    groups.push('<div class="card-list">' +
      p.cards.slice(i, i + 3).map((card, j) => ticket(card, i + j, p)).join('') + '</div>');
  }
  page = Math.min(page, groups.length - 1);
  const indicator = '<output aria-label="' + t('Prima cartella visibile', 'First visible card') + '">' +
    (page * 3 + 1) + '/' + count + '</output>';
  return '<div class="pager">' +
    (groups.length > 1 ? btn('prev', t('Precedenti', 'Previous'), 'outline', page === 0) : '') +
    indicator +
    (groups.length > 1 ? btn('nextpage', t('Successive', 'Next'), 'outline', page === groups.length - 1) : '') +
    '</div><div class="card-strip" tabindex="0" role="region" aria-label="' + t('Cartelle', 'Cards') + '">' +
    groups.join('') + '</div>';
}
function syncCardPage(strip) {
  const count = mine().cards.length;
  page = Math.max(0, Math.min(strip.children.length - 1, Math.round(strip.scrollLeft / strip.clientWidth)));
  const pager = strip.previousElementSibling;
  pager.querySelector('output').value = (page * 3 + 1) + '/' + count;
  if (strip.children.length > 1) {
    pager.querySelector('[data-act=prev]').disabled = page === 0;
    pager.querySelector('[data-act=nextpage]').disabled = page === strip.children.length - 1;
  }
}
function render() {
  if (state.phase === 'lobby' && readyPointer !== null) {
    pendingLobbyRender = true;
    return;
  }
  const active = document.activeElement;
  const optionsOpen = document.querySelector('.guest-setup details')?.open;
  const field = active?.form?.id === 'setup' ? active.name : '';
  const cursor = field && active.type === 'text' ? active.selectionStart : null;
  if (state.phase !== 'lobby') setupDraft = null;
  document.documentElement.lang = lang;
  document.body.classList.toggle('jacob', (mine()?.name || name).trim().toLowerCase() === 'jacob');
  const connectionNotice =
    room && tab !== 'room' && status && status !== 'online'
      ? '<div class="connection" role="status">' +
        h(connectionText()) +
        (status.endsWith('Retry') || status === 'reconnecting' || status === 'unreachable' ? btn('retry', t('Riprova ora', 'Retry now'), 'mini') : btn('tab-room', t('Apri stanza', 'Open room'), 'mini')) +
        '</div>'
      : '';
  app.innerHTML =
    header() +
    '<main>' +
    (ledgerError
      ? '<p role="alert">' +
        t(
          'Impossibile salvare o leggere lo storico su questo dispositivo.',
          'This device could not save or read the game history.',
        ) +
        '</p>'
      : '') +
    connectionNotice +
    (tab === 'board' ? board() : tab === 'room' ? roomPage() : cards()) +
    '</main><footer><span class="flag" aria-hidden="true"></span>Tombola' +
    btn('ledger', icon('history') + t('Conti del giorno', 'Daily ledger'), 'plain') +
    btn('help', icon('info') + t('Come si gioca', 'How to play'), 'plain') +
    '</footer>';
  const strip = app.querySelector('.card-strip');
  if (strip) {
    strip.scrollLeft = page * strip.clientWidth;
    strip.addEventListener('scroll', () => { if (strip.isConnected) syncCardPage(strip); }, { passive: true });
  }
  const options = document.querySelector('.guest-setup details');
  if (options && optionsOpen) options.open = true;
  const again = field && document.querySelector('#setup')?.elements.namedItem(field);
  if (again) {
    again.focus({ preventScroll: true });
    if (cursor !== null) again.setSelectionRange(cursor, cursor);
  }
}
function openModal(id, title, body) {
  const toast = document.querySelector('#toast');
  if (toast && dialog.contains(toast)) document.body.append(toast);
  settlementWorker?.terminate();
  settlementWorker = null;
  modal = id;
  dialog.className = id === 'draw' ? (controller() ? 'draw-dialog' : 'guest-draw') : '';
  dialog.innerHTML =
    '<div class="modal-head"><h2 id="modal-title">' +
    title +
    '</h2><button class="tool" data-act="close" aria-label="' +
    t('Chiudi', 'Close') +
    '">' +
    icon('close') +
    '</button></div>' +
    body;
  if (!dialog.open) dialog.showModal();
  if (toast?.classList.contains('visible')) dialog.append(toast);
}
function shut() {
  const toast = dialog.querySelector('#toast');
  if (toast) document.body.append(toast);
  if (dialog.open) dialog.close();
  modal = '';
}
function showDraw(n) {
  drawNumber = n;
  const [call, italian, english] = numberCall(n, state.smorfia, lang);
  const callLang = state.smorfia === 'arbus' ? 'sc' : state.smorfia === 'nap' ? 'nap' : lang;
  const text = (call ? '<h3 lang="' + h(callLang) + '">' + h(call) + '</h3>' : '') +
    (italian ? '<p lang="it">' + h(italian) + '</p>' : '') +
    (english ? '<p lang="en">' + h(english) + '</p>' : '');
  openModal(
    'draw',
    t('Numero estratto', 'Number drawn'),
    '<div class="draw-token">' + n + '</div>' + text + btn('close', t('Continua', 'Continue'), 'primary wide'),
  );
}
function showResults(round) {
  const rows = roundResults(round);
  const personal = rows.find((p) => p.id === me)?.total || 0;
  const items = rows
    .map((row) => {
      const wins = row.winnings.flatMap((cents, i) => prizes[i] + ' · ' + money(cents));
      return (
        '<li><div><strong>' +
        h(row.name) +
        '</strong><small>' +
        (wins.length ? wins.join(', ') : t('Nessun premio', 'No prizes')) +
        '</small></div><b>' +
        money(row.total) +
        '</b></li>'
      );
    })
    .join('');
  openModal(
    'results',
    (round.phase === 'playing' ? t('Turno interrotto · ', 'Round stopped · ') : t('Risultati del turno ', 'Round results · ')) + round.round,
    (personal && round.phase === 'finished'
      ? '<p><strong>' + t('Hai vinto ', 'You won ') + money(personal) + '</strong></p>'
      : '') + '<p>' +
      t('Totale vinto al tavolo', 'Total winnings at the table') +
      ' · <b>' +
      money(rows.reduce((sum, row) => sum + row.total, 0)) +
      '</b></p><ul class="prizes">' +
      items +
      '</ul>' +
      btn('ledger', icon('history') + t('Conti del giorno', 'Daily ledger'), 'outline wide') +
      (owner() && state.phase === 'finished' ? btn('next', t('Nuovo turno', 'New round'), 'primary wide') : ''),
  );
}
function showLedger() {
  const records = ledgerRecords().filter((r) => r.day === ledgerDay);
  const accounts = dailyBalances(records);
  const rounds = records
    .map((record) => {
      const people = record.rows
        .map((p) => {
          const wins = p.winnings.flatMap((cents, i) => (cents == null ? [] : prizes[i] + ' · ' + money(cents)));
          return (
            '<li><div><strong>' +
            h(p.name) +
            '</strong><small>' +
            wins.join(', ') +
            '</small></div><b>' +
            money(p.total) +
            '</b></li>'
          );
        })
        .join('');
      const time = new Date(record.time).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
      return (
        '<details><summary>' +
        t('Turno ', 'Round ') +
        record.round +
        ' · ' +
        h(time) +
        ' · ' +
        (record.finished
          ? t('Concluso', 'Completed')
          : t('Interrotto · escluso dai conti', 'Interrupted · excluded from settlement')) +
        '</summary><ul class="prizes">' +
        people +
        '</ul></details>'
      );
    })
    .join('');
  const balances = accounts
    .map(
      (p) =>
        '<li><div><strong>' +
        h(p.name) +
        '</strong><small>' +
        t('Cartelle ', 'Cards ') +
        money(p.cost) +
        ' · ' +
        t('Vincite ', 'Winnings ') +
        money(p.won) +
        '</small></div><b>' +
        money(p.net) +
        '</b></li>',
    )
    .join('');
  openModal(
    'ledger',
    t('Conti del giorno', 'Daily ledger'),
    '<label>' +
      t('Giorno', 'Date') +
      '<input type="date" id="ledger-day" value="' +
      h(ledgerDay) +
      '"></label>' +
      (records.length
        ? '<h3>' + t('Partite', 'Games') + '</h3>' + rounds
        : '<p>' + t('Nessuna partita registrata.', 'No games recorded.') + '</p>') +
      (accounts.length
        ? '<h3>' +
          t('Saldi', 'Balances') +
          '</h3><p>' +
          t(
            'Usa lo stesso nome per la stessa persona ai diversi tavoli.',
            'Use the same name for the same person across tables.',
          ) +
          '</p><ul class="prizes">' +
          balances +
          '</ul><h3>' +
          t('Chi paga chi', 'Who pays whom') +
          '</h3><p>' +
          t(
            'Per chi regola tutti i conti a fine giornata.',
            'For tables settling all payments at the end of the day.',
          ) +
          '</p><div id="transfers" role="status"></div>'
        : ''),
  );
  if (!accounts.length) return;
  const output = dialog.querySelector('#transfers');
  if (accounts.every((p) => p.net === 0)) {
    output.textContent = t('Tutti i conti sono in pari.', 'All balances are settled.');
    return;
  }
  output.textContent = t('Calcolo in corso…', 'Calculating…');
  settlementWorker = new Worker(new URL('./settlement.js', import.meta.url), { type: 'module' });
  settlementWorker.onmessage = ({ data }) => {
    output.innerHTML =
      '<ol class="prizes">' +
      data.transfers
        .map((p) => '<li><span>' + h(p.from) + ' → ' + h(p.to) + '</span><b>' + money(p.cents) + '</b></li>')
        .join('') +
      '</ol><p>' +
      (data.done
        ? t('Numero minimo di pagamenti', 'Minimum number of payments') + ' · ' + data.transfers.length
        : t('Cerco una soluzione con meno pagamenti…', 'Looking for fewer payments…')) +
      '</p>';
    if (data.done) {
      settlementWorker?.terminate();
      settlementWorker = null;
    }
  };
  settlementWorker.onerror = () => {
    output.textContent = t(
      'Calcolo non disponibile. Riapri i conti per riprovare.',
      'Calculation unavailable. Reopen the ledger to retry.',
    );
  };
  settlementWorker.postMessage(accounts);
}
function showPrizes() {
  if (state.phase === 'finished') return showResults(state);
  const idx = state.awards.length,
    caller = controller(),
    p = mine();
  const minimum = idx === 4 ? 15 : idx + 2;
  const paperPlayers = state.players.filter((p) => p.paper || (state.solo && !sold(state)));
  const claims = Object.keys(state.claims);
  const manual =
    caller && state.phase === 'playing' && state.draws.length >= minimum && paperPlayers.length
      ? '<form id="paper"><h3>' +
        t('Verifica cartelle di carta', 'Verify paper cards') +
        '</h3><label>' +
        t('Giocatore', 'Player') +
        '<select name="id">' +
        paperPlayers
          .map((p) => '<option value="' + p.id + '"' + selected(p.id, claims[0]) + '>' + h(p.name) + '</option>')
          .join('') +
        '</select></label><label>' +
        t('Cartelle vincenti verificate (0 per respingere)', 'Verified winning cards (0 to decline)') +
        '<input name="count" type="number" min="0" max="999" value="1" required></label><button class="outline">' +
        t('Registra verifica', 'Record decision') +
        '</button></form>'
      : '';
  openModal(
    'prizes',
    t('I premi', 'Prizes'),
    '<p>' +
      prizeText() +
      '</p><ol class="prizes">' +
      prizes
        .map((label, i) => {
          const entries = state.awards[i]?.entries;
          return (
            '<li class="' +
            (i === idx ? 'current' : '') +
            '"><div><strong>' +
            label +
            '</strong>' +
            (entries
              ? '<small>' + entries.map((w) => h(w.name) + ' · ' + money(w.cents)).join(', ') + '</small>'
              : '') +
            '</div><b>' +
            money(pots(state)[i]) +
            '</b></li>'
          );
        })
        .join('') +
      '</ol>' +
      (state.pending.length
        ? '<p><b>' +
          t('In verifica', 'Pending award') +
          '</b> · ' +
          state.pending.map((x) => h(x.name) + (x.card ? ' #' + x.card : '')).join(', ') +
          '</p>'
        : '') +
      (claims.length
        ? '<p>' +
          t('Richieste di verifica', 'Paper claims') +
          ' · ' +
          claims.map((id) => h(state.players.find((p) => p.id === id)?.name)).join(', ') +
          '</p>'
        : '') +
      manual +
      (!caller && p?.paper && state.phase === 'playing'
        ? btn(
            'claim',
            t('Segnala vincita su carta', 'Claim a paper win'),
            'outline',
            state.draws.length < minimum || !!state.claims[me],
          )
        : '') +
      (caller && state.pending.length
        ? btn('award', t('Assegna ', 'Award ') + prizes[idx], 'primary wide', !!claims.length)
        : '') +
      roundControl('plain'),
  );
}
function settings() {
  const edit = owner() && state.phase === 'lobby';
  openModal(
    'settings',
    t('Impostazioni', 'Settings'),
    '<form id="settings"><label>' +
      t('Smorfia', 'Number calls') +
      '<select name="smorfia"' + disabled(!owner() || state.phase === 'finished') + '>' +
      [
        ['pop', t('Tombola popolare italiana', 'Italian folk tombola')],
        ['nap', 'Napoletana'],
        ['it', t('Napoletana in italiano', 'Neapolitan in English')],
        ['arbus', t('Sarda di Arbus (8 voci)', 'Sardinian from Arbus (8 calls)')],
        ['off', t('Disattivata', 'Off')],
      ]
        .map(([v, n]) => '<option value="' + v + '"' + selected(v, state.smorfia) + '>' + n + '</option>')
        .join('') +
      '</select></label><fieldset' +
      disabled(!edit) +
      '><legend>' +
      t('Regole del turno', 'Round rules') +
      '</legend><label>' +
      t('Prezzo per cartella (€)', 'Price per card (€)') +
      '<input name="price" type="number" min="0" max="1000" step=".01" required value="' +
      (state.price / 100).toFixed(2) +
      '"></label><p>' +
      t('Ripartizione montepremi (totale 100%)', 'Prize split (total 100%)') +
      '</p><div class="splits">' +
      prizes
        .map(
          (v, i) =>
            '<label>' +
            v +
            '<input name="split" type="number" min="0" max="100" required value="' +
            state.split[i] +
            '"></label>',
        )
        .join('') +
      '</div></fieldset>' +
      '<details><summary>' +
      t('Connessione WebRTC', 'WebRTC connection') +
      '</summary><p>' +
      t(
        'Le modifiche si applicano alla prossima connessione da questo dispositivo.',
        'Changes apply to the next connection from this device.',
      ) +
      '</p><label>STUN<input name="stun" required value="' +
      h(network.stun) +
      '"></label><label>' +
      t('TURN (facoltativo)', 'TURN (optional)') +
      '<input name="turn" value="' +
      h(network.turn) +
      '" placeholder="turn:relay.example.org:3478"></label><label>' +
      t('Utente TURN', 'TURN username') +
      '<input name="user" value="' +
      h(network.user) +
      '"></label><label>' +
      t('Password TURN', 'TURN password') +
      '<input type="password" name="password" value="' +
      h(network.password) +
      '"></label></details><button class="primary wide">' +
      t('Salva impostazioni', 'Save settings') +
      '</button></form>' +
      roundControl('plain'),
  );
}
function askName(creating) {
  openModal(
    creating ? 'create' : 'join',
    creating ? t('Crea una stanza', 'Create a room') : t('Entra nella stanza', 'Join the room'),
    '<form id="identity">' +
      (!creating && status === 'nameTaken' ? '<p role="alert">' + nameTaken() + '</p>' : '') + '<label>' +
      t('Come ti chiami?', 'What’s your name?') +
      '<input name="name" maxlength="32" autocomplete="given-name" required value="' +
      h(name) +
      '"></label><button class="primary wide">' +
      (creating ? t('Crea stanza', 'Create room') : t('Entra', 'Join room')) +
      '</button></form>',
  );
  if (!creating && status === 'nameTaken') dialog.querySelector('[name=name]').select();
}
function invite() {
  const url = location.href;
  openModal(
    'invite',
    t('Invita giocatori', 'Invite players'),
    '<p>' +
      t(
        'Chi riceve il link può entrare in questa stanza. Tieni aperto il dispositivo del creatore durante il turno.',
        'Anyone with the link can join this room. Keep the creator’s device open during play.',
      ) +
      '</p><input readonly aria-label="Link" value="' +
      h(url) +
      '">' +
      btn('copy', icon('link') + t('Copia link', 'Copy link'), 'primary wide') +
      (navigator.share ? btn('share', t('Condividi…', 'Share…'), 'outline wide') : ''),
  );
}
function confirmNext() {
  const stopping = state.phase === 'playing';
  openModal(
    stopping ? 'stop' : 'next',
    stopping ? t('Interrompere la partita?', 'Stop this match?') : t('Iniziare un nuovo turno?', 'Start a new round?'),
    '<p>' +
      (stopping ? t(
        'Il turno sarà salvato come interrotto ed escluso dai conti del giorno. I giocatori torneranno al tavolo.',
        'This round will be recorded as interrupted and excluded from daily settlement. Players will return to the lobby.',
      ) : t(
        'Le estrazioni e i premi di questo turno saranno azzerati. I giocatori potranno scegliere nuove cartelle.',
        'This clears the current draws and prizes. Players can choose cards again.',
      )) +
      '</p>' +
      (stopping
        ? btn('confirm-stop-' + state.round, t('Interrompi partita', 'Stop match'), 'primary wide') +
          btn('close', t('Continua a giocare', 'Keep playing'), 'plain wide')
        : btn('confirm-next', t('Nuovo turno', 'New round'), 'primary wide')),
  );
}
function help() {
  openModal(
    'help',
    t('Come si gioca', 'How to play'),
    '<p>' +
      t(
        'Usa il tabellone per estrarre i numeri con cartelle di carta. In Stanza puoi registrare le cartelle e il loro prezzo nelle impostazioni.',
        'Use the board to draw numbers with paper cards. Register cards in Room and set their price in Settings.',
      ) +
      '</p><p>' +
      t(
        'Per giocare su più telefoni, crea una stanza e condividi il link. Ogni giocatore sceglie le cartelle e tocca Sono pronto. Il banco avvia il turno e fa le estrazioni.',
        'To play on several phones, create a room and share the link. Each player chooses cards and taps I’m ready. The caller starts the round and draws.',
      ) +
      '</p><p>' +
      t(
        'Da ambo a cinquina i numeri devono essere sulla stessa riga. Per la tombola servono tutti i 15 numeri. Se segni a mano, solo il banco riceve l’avviso della tua vincita. Il banco verifica anche le cartelle di carta e conferma il premio, diviso tra le cartelle vincenti.',
        'Ambo through Cinquina count numbers in one row. Tombola needs all 15 numbers. If you mark by hand, only the caller gets your win alert. The caller also checks paper claims and confirms the prize, which is split among winning cards.',
      ) +
      '</p><h3>' +
      t('Aggiungi alla schermata Home', 'Add to Home Screen') +
      '</h3><p>' +
      t(
        'Su iPhone apri Condividi in Safari e scegli “Aggiungi alla schermata Home”. Su Android scegli “Installa app” o “Aggiungi a schermata Home” nel menu del browser.',
        'On iPhone, open Share in Safari and choose Add to Home Screen. On Android, choose Install app or Add to Home screen in the browser menu.',
      ) +
      '</p>',
  );
}
// A roster update must not replace the ready button between pointerdown and click.
let readyPointer = null, pendingLobbyRender = false, releaseTimer;
function finishReadyTap() {
  clearTimeout(releaseTimer);
  readyPointer = null;
  if (pendingLobbyRender) {
    pendingLobbyRender = false;
    render();
  }
}
document.addEventListener('pointerdown', (event) => {
  if (event.isPrimary && event.target.closest('[data-act="ready"], [data-act="unready"]')) {
    clearTimeout(releaseTimer);
    readyPointer = event.pointerId;
  }
});
window.addEventListener('pointerup', (event) => {
  if (event.pointerId === readyPointer) releaseTimer = setTimeout(finishReadyTap, 400);
});
window.addEventListener('pointercancel', finishReadyTap);
window.addEventListener('blur', finishReadyTap);
window.addEventListener('click', finishReadyTap);
document.addEventListener('change', (event) => {
  if (event.target.id === 'ledger-day' && event.target.value) {
    ledgerDay = event.target.value;
    showLedger();
  }
  if (event.target.id === 'physical-bag') send({ type: 'bag', physical: event.target.checked });
});
document.addEventListener('click', async (event) => {
  const el = event.target.closest('[data-act]');
  if (!el || el.disabled) return;
  event.preventDefault();
  const act = el.dataset.act;
  if (act.startsWith('tab-')) {
    tab = act.slice(4);
    render();
    return;
  }
  if (act === 'draw' || act.startsWith('pick-')) {
    if (state.solo && state.phase === 'lobby') send({ type: 'start' });
    return send(act === 'draw' ? { type: 'draw' } : { type: 'draw', n: Number(act.slice(5)) });
  }
  if (act.startsWith('number-')) return showDraw(+act.slice(7));
  if (act.startsWith('caller-')) return send({ type: 'caller', id: act.slice(7) });
  if (act.startsWith('remove-')) return send({ type: 'remove', id: act.slice(7) });
  if (act.startsWith('mark-')) {
    const [, card, n] = act.split('-');
    return send({ type: 'mark', card: +card, n: +n });
  }
  if (act.startsWith('confirm-stop-')) {
    shut();
    return send({ type: 'stop', round: Number(act.slice('confirm-stop-'.length)) });
  }
  switch (act) {
    case 'language':
      lang = lang === 'it' ? 'en' : 'it';
      write('language', lang, localStorage);
      render();
      break;
    case 'create':
      askName(true);
      break;
    case 'join':
      askName(false);
      break;
    case 'invite':
      if (room) invite();
      break;
    case 'copy':
      try {
        await navigator.clipboard.writeText(location.href);
        tell('Link copiato', 'Link copied');
      } catch {
        dialog.querySelector('input').select();
        tell('Seleziona Copia per copiare il link.', 'Choose Copy to copy the link.');
      }
      break;
    case 'share':
      try {
        await navigator.share({ title: 'Tombola', url: location.href });
      } catch {}
      break;
    case 'local':
      if (host)
        openModal(
          'leave',
          t('Chiudere la stanza?', 'Close the room?'),
          '<p>' +
            t('I giocatori verranno scollegati.', 'Players will be disconnected.') +
            '</p>' +
            btn('leave', t('Chiudi stanza', 'Close room'), 'primary wide'),
        );
      else local();
      break;
    case 'leave':
      if (host && state.phase === 'playing') send({ type: 'next' });
      local();
      break;
    case 'ready':
      setReady(document.querySelector('#setup'));
      break;
    case 'unready':
      send({ type: 'ready', value: false });
      break;
    case 'start':
      send({ type: 'start' });
      tab = 'board';
      render();
      break;
    case 'claim':
    case 'award':
      send({ type: act });
      break;
    case 'prizes':
      showPrizes();
      break;
    case 'stop':
    case 'next':
      confirmNext();
      break;
    case 'confirm-next':
      shut();
      send({ type: 'next' });
      tab = room ? 'room' : 'board';
      render();
      break;
    case 'settings':
      settings();
      break;
    case 'ledger':
      ledgerDay = state.lastResult?.day && modal === 'results' ? state.lastResult.day : calendarDay();
      showLedger();
      break;
    case 'help':
      help();
      break;
    case 'close':
      shut();
      break;
    case 'retry':
      if (!host && !name) askName(false);
      else if (channel?.retry) channel.retry();
      else launchRoom();
      break;
    case 'prev':
    case 'nextpage': {
      const strip = app.querySelector('.card-strip');
      strip.scrollLeft = (page + (act === 'prev' ? -1 : 1)) * strip.clientWidth;
      syncCardPage(strip);
      break;
    }
  }
});
function setupValues(form) {
  const d = new FormData(form);
  return {
    type: 'setup',
    name: d.get('name').trim(),
    digital: Number(d.get('digital')),
    paper: Number(d.get('paper')),
    mode: d.get('mode'),
  };
}
function setupChanged(form) {
  const a = setupValues(form),
    p = mine();
  return ['name', 'digital', 'paper', 'mode'].some((k) => a[k] !== p[k]);
}
function setReady(form) {
  if (!form || offlineGuest() || !form.reportValidity()) return;
  if (setupChanged(form) && !saveSetup(form)) return;
  send({ type: 'ready', value: true, name: form.elements.namedItem('name').value.trim() });
}
function showNameConflict(form) {
  const field = form?.elements.namedItem('name');
  if (field) {
    const options = field.closest('details');
    if (options) options.open = true;
    field.select();
  }
  tell(nameTaken());
}
function saveSetup(form) {
  const a = setupValues(form);
  if (!a.name) return false;
  if (a.name !== mine().name && nameInUse(state, a.name, me)) {
    showNameConflict(form);
    return false;
  }
  setupDraft = null;
  if (!room) {
    name = a.name;
    write('name', name, localStorage);
  }
  send(a);
  return true;
}
document.addEventListener('input', (event) => {
  const f = event.target.form;
  if (f?.id !== 'setup') return;
  const firstEdit = !setupDraft;
  setupDraft = Object.fromEntries(new FormData(f));
  if (firstEdit && mine()?.ready) send({ type: 'ready', value: false });
});
document.addEventListener('submit', (event) => {
  event.preventDefault();
  const f = event.target,
    d = new FormData(f);
  switch (f.getAttribute('id')) {
    case 'identity': {
      name = d.get('name').trim();
      if (!name) return;
      write('name', name, localStorage);
      const creating = modal === 'create';
      enter(creating ? crypto.randomUUID() : room, creating);
      break;
    }
    case 'setup':
      if (f.classList.contains('guest-setup')) setReady(f);
      else if (saveSetup(f)) tell('Scelta salvata', 'Selection saved');
      break;
    case 'settings': {
      const stun = d.get('stun').trim(),
        turn = d.get('turn').trim();
      if (!/^stuns?:[^\s/]+$/i.test(stun) || (turn && !/^turns?:[^\s/]+(\?transport=(udp|tcp))?$/i.test(turn))) {
        tell('Inserisci un indirizzo STUN o TURN valido.', 'Enter a valid STUN or TURN address.');
        return;
      }
      const smorfia = d.get('smorfia');
      let action = smorfia && smorfia !== state.smorfia ? { type: 'smorfia', value: smorfia } : null;
      if (d.has('price')) {
        const split = d.getAll('split').map(Number);
        if (split.reduce((a, b) => a + b, 0) !== 100) {
          tell('Le percentuali devono sommare 100.', 'Percentages must total 100.');
          return;
        }
        const price = Math.round(Number(d.get('price')) * 100);
        if (price !== state.price || split.some((n, i) => n !== state.split[i]))
          action = { type: 'settings', price, split, smorfia };
      }
      if (action) send(action);
      network = { stun, turn, user: d.get('user'), password: d.get('password') };
      write('network', network);
      shut();
      tell('Impostazioni salvate', 'Settings saved');
      break;
    }
    case 'paper-player': {
      const guestName = d.get('name').trim();
      if (!guestName) return;
      if (nameInUse(state, guestName)) {
        showNameConflict(f);
        return;
      }
      if (state.players.length >= 32) {
        tell('Il tavolo è pieno.', 'The table is full.');
        return;
      }
      send({ type: 'paperPlayer', name: guestName, count: Number(d.get('count')) });
      tell('Giocatore registrato', 'Player registered');
      break;
    }
    case 'paper': {
      const id = d.get('id'),
        count = Number(d.get('count')),
        p = state.players.find((p) => p.id === id);
      if (count > (state.solo && !sold(state) ? 999 : p.paper)) {
        tell('Supera le cartelle registrate.', 'Exceeds registered paper cards.');
        return;
      }
      send({ type: 'paper', id, count });
      break;
    }
  }
});
dialog.addEventListener('close', () => {
  if (!dialog.open) {
    modal = '';
    settlementWorker?.terminate();
    settlementWorker = null;
  }
});
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) {
    const b = dialog.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) shut();
  }
});
if (room) {
  if (read('host.' + room, null) || (name && read('key.' + room, null))) launchRoom();
  else {
    tab = 'room';
    me = '';
    host = false;
    status = '';
    state = view(newGame('', false), '');
    render();
    askName(false);
  }
} else {
  if (solo.lastResult) archive(solo.lastResult);
  render();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
