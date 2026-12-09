import { calendarDay } from './ledger.js';
import { callModes } from './smorfia.js';
export const prizes = ['Ambo', 'Terno', 'Quaterna', 'Cinquina', 'Tombola'];
export const defaultStun = 'stun:stun.l.google.com:19302';
export const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const random = (limit) => {
  const value = new Uint32Array(1);
  const ceiling = 2 ** 32 - (2 ** 32 % limit);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= ceiling);
  return value[0] % limit;
};
function shuffle(values) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
export function cartella() {
  // Seed each decade once, then fill each row up to five distinct decades.
  const columns = [[], [], []];
  shuffle(Array.from({ length: 9 }, (_, i) => i)).forEach((col, i) => columns[i % 3].push(col));
  const rows = columns.map((cols) => {
    const rest = shuffle(Array.from({ length: 9 }, (_, i) => i).filter((i) => !cols.includes(i)));
    return Array.from({ length: 9 }, (_, i) => (cols.includes(i) || rest.slice(0, 2).includes(i) ? -1 : 0));
  });
  for (let col = 0; col < 9; col++) {
    const start = col === 0 ? 1 : col * 10;
    const end = col === 8 ? 90 : col * 10 + 9;
    const values = shuffle(Array.from({ length: end - start + 1 }, (_, i) => start + i))
      .slice(0, rows.filter((row) => row[col]).length)
      .sort((a, b) => a - b);
    for (const row of rows) if (row[col]) row[col] = values.shift();
  }
  return rows;
}
export function player(id, name) {
  return { id, name, digital: 0, paper: 0, mode: 'auto', ready: false, online: true, cards: [], marks: [] };
}
export function nameInUse(s, name, exceptId) {
  const key = (value) => value.trim().slice(0, 32).trimEnd().normalize('NFC').toLocaleLowerCase('it');
  const wanted = key(name);
  return s.players.some((p) => p.id !== exceptId && key(p.name) === wanted);
}
export function newGame(name, solo) {
  return {
    solo,
    phase: 'lobby',
    round: 1,
    caller: 'host',
    players: [player('host', name)],
    price: 100,
    split: [10, 15, 20, 25, 30],
    smorfia: 'pop',
    physicalBag: false,
    draws: [],
    awards: [],
    paperWins: {},
    claims: {},
  };
}
export function sold(s) {
  return s.players.reduce((n, p) => n + p.paper + p.digital, 0);
}
export function pots(s) {
  const total = sold(s) * s.price;
  const cents = s.split.map((percent) => Math.floor((total * percent) / 100));
  const order = s.split.map((pct, i) => ({ i, rem: (total * pct) % 100 })).sort((a, b) => b.rem - a.rem);
  const left = total - cents.reduce((a, b) => a + b, 0);
  for (let i = 0; i < left; i++) cents[order[i].i]++;
  return cents;
}
export function ready(s) {
  return s.solo || s.players.every((p) => p.online && p.ready);
}
function dealCards(p) {
  if (p.cards.length === p.digital) return;
  p.cards = p.cards.slice(0, p.digital);
  while (p.cards.length < p.digital) p.cards.push(cartella());
  p.marks = p.cards.map(() => []);
}
export function winners(s) {
  const stage = s.awards.length;
  if (stage > 4 || !s.draws.length) return [];
  const drawn = new Set(s.draws);
  const results = [];
  for (const p of s.players) {
    p.cards.forEach((card, i) => {
      const hits = card.map((row) => row.filter((n) => n && drawn.has(n)).length);
      if (stage === 4 ? hits.every((n) => n === 5) : hits.some((n) => n >= stage + 2))
        results.push({ id: p.id, name: p.name, card: i + 1 });
    });
    for (let i = 0; i < (s.paperWins[p.id] || 0); i++) results.push({ id: p.id, name: p.name, card: 0 });
  }
  return results;
}
export function roundResults(s) {
  const rows = new Map(
    s.players.map((p) => [
      p.id,
      { id: p.id, name: p.name, cost: (p.digital + p.paper) * s.price, winnings: [], total: 0 },
    ]),
  );
  s.awards.forEach((award, stage) => {
    for (const entry of award.entries) {
      const row = rows.get(entry.id);
      row.winnings[stage] = (row.winnings[stage] ?? 0) + entry.cents;
      row.total += entry.cents;
    }
  });
  return [...rows.values()].sort((a, b) => b.total - a.total);
}
function archiveRound(s) {
  const end = new Date();
  s.lastResult = {
    id: crypto.randomUUID(),
    round: s.round,
    day: calendarDay(end),
    time: end.getTime(),
    finished: s.phase === 'finished',
    rows: roundResults(s),
  };
}
export function apply(s, id, a) {
  const p = s.players.find((u) => u.id === id);
  if (!p || !a || typeof a !== 'object') return false;
  const lobby = s.phase === 'lobby',
    caller = id === s.caller,
    host = id === 'host';
  switch (a.type) {
    case 'setup':
      if (
        !lobby ||
        !integer(a.digital, 0, 60) ||
        !integer(a.paper, 0, 999) ||
        !['auto', 'tap'].includes(a.mode) ||
        typeof a.name !== 'string' ||
        !a.name.trim() ||
        (a.name !== p.name && nameInUse(s, a.name, id))
      )
        return false;
      Object.assign(p, {
        name: a.name.trim().slice(0, 32),
        digital: a.digital,
        paper: a.paper,
        mode: a.mode,
        ready: false,
      });
      break;
    case 'settings':
      if (
        !host ||
        !lobby ||
        !integer(a.price, 0, 100000) ||
        !Array.isArray(a.split) ||
        a.split.length !== 5 ||
        !a.split.every((n) => integer(n, 0, 100)) ||
        a.split.reduce((x, y) => x + y, 0) !== 100 ||
        !callModes.includes(a.smorfia)
      )
        return false;
      Object.assign(s, { price: a.price, split: a.split.slice(), smorfia: a.smorfia });
      s.players.forEach((p) => (p.ready = !!p.atTable));
      break;
    case 'smorfia':
      if (!host || s.phase === 'finished' || !callModes.includes(a.value)) return false;
      s.smorfia = a.value;
      break;
    case 'ready':
      if (!lobby || typeof a.value !== 'boolean' || (a.name !== undefined && a.name !== p.name)) return false;
      if (a.value) dealCards(p);
      p.ready = a.value;
      break;
    case 'paperPlayer': {
      if (
        !host ||
        !lobby ||
        s.players.length >= 32 ||
        typeof a.name !== 'string' ||
        !a.name.trim() ||
        nameInUse(s, a.name) ||
        !integer(a.count, 1, 999)
      )
        return false;
      const guest = player(crypto.randomUUID(), a.name.trim().slice(0, 32));
      Object.assign(guest, { atTable: true, ready: true, paper: a.count });
      s.players.push(guest);
      break;
    }
    case 'caller':
      if (!host || !s.players.some((p) => p.id === a.id && p.online && !p.atTable)) return false;
      s.caller = a.id;
      break;
    case 'remove':
      if (!host || !lobby || a.id === 'host' || !s.players.some((p) => p.id === a.id && (!p.online || p.atTable)))
        return false;
      s.players = s.players.filter((p) => p.id !== a.id);
      if (s.caller === a.id) s.caller = 'host';
      break;
    case 'start':
      if (!lobby || !caller || !ready(s)) return false;
      s.players.forEach(dealCards);
      s.phase = 'playing';
      break;
    case 'bag':
      if (!caller || s.phase === 'finished' || typeof a.physical !== 'boolean') return false;
      s.physicalBag = a.physical;
      break;
    case 'draw': {
      if (!caller || s.phase !== 'playing' || s.draws.length >= 90 || winners(s).length || Object.keys(s.claims).length)
        return false;
      const available = Array.from({ length: 90 }, (_, i) => i + 1).filter((n) => !s.draws.includes(n));
      if (s.physicalBag ? !available.includes(a.n) : a.n !== undefined) return false;
      s.draws.push(s.physicalBag ? a.n : available[random(available.length)]);
      // With an unregistered paper table the caller can still record the final win at 90.
      break;
    }
    case 'mark': {
      if (
        s.phase !== 'playing' ||
        p.mode !== 'tap' ||
        !integer(a.card, 0, p.cards.length - 1) ||
        !s.draws.includes(a.n) ||
        !p.cards[a.card].some((row) => row.includes(a.n))
      )
        return false;
      const marks = p.marks[a.card];
      if (marks.includes(a.n)) marks.splice(marks.indexOf(a.n), 1);
      else marks.push(a.n);
      break;
    }
    case 'claim':
      if (s.phase !== 'playing' || !p.paper || s.draws.length < (s.awards.length === 4 ? 15 : s.awards.length + 2))
        return false;
      s.claims[id] = true;
      break;
    case 'paper': {
      const owner = s.players.find((p) => p.id === a.id);
      if (
        !caller ||
        !owner ||
        s.phase !== 'playing' ||
        s.draws.length < (s.awards.length === 4 ? 15 : s.awards.length + 2) ||
        !integer(a.count, 0, s.solo && !sold(s) ? 999 : owner.paper)
      )
        return false;
      delete s.claims[owner.id];
      s.paperWins[owner.id] = a.count;
      break;
    }
    case 'award': {
      if (!caller || s.phase !== 'playing') return false;
      const entries = winners(s);
      if (!entries.length || Object.keys(s.claims).length) return false;
      const pot = pots(s)[s.awards.length];
      entries.forEach((e, i) => {
        e.cents = Math.floor(pot / entries.length) + (i < pot % entries.length ? 1 : 0);
      });
      s.awards.push({ number: s.draws.at(-1), entries });
      s.paperWins = {};
      if (s.awards.length === 5) {
        s.phase = 'finished';
        archiveRound(s);
      }
      break;
    }
    case 'stop':
    case 'next':
      if (a.type === 'stop') {
        if ((!host && !caller) || s.phase !== 'playing' || a.round !== s.round) return false;
      } else if (!host || lobby) return false;
      if (s.phase === 'playing') archiveRound(s);
      Object.assign(s, { phase: 'lobby', round: s.round + 1, draws: [], awards: [], paperWins: {}, claims: {} });
      s.players.forEach((p) => Object.assign(p, { ready: !!p.atTable, cards: [], marks: [] }));
      break;
    default:
      return false;
  }
  return true;
}
export function view(s, id) {
  const pending = winners(s);
  const automatic = new Set(s.players.filter((p) => p.mode === 'auto').map((p) => p.id));
  return {
    ...s,
    pending: id === s.caller ? pending : pending.filter((w) => !w.card || automatic.has(w.id)),
    players: s.players.map((p) => (p.id === id ? p : { ...p, cards: [], marks: [] })),
  };
}
