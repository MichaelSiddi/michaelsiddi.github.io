const prefix = 'tombola.ledger.';
export function calendarDay(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function validRecord(r) {
  const cents = (n) => Number.isSafeInteger(n) && n >= 0;
  if (
    !r ||
    typeof r.id !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(r.id) ||
    !Number.isSafeInteger(r.round) ||
    r.round < 1 ||
    typeof r.day !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(r.day) ||
    !cents(r.time) ||
    typeof r.finished !== 'boolean' ||
    !Array.isArray(r.rows) ||
    r.rows.length < 1 ||
    r.rows.length > 32
  )
    return false;
  const ids = new Set();
  let paid = 0,
    won = 0;
  for (const p of r.rows) {
    if (
      !p ||
      typeof p.id !== 'string' ||
      p.id.length > 64 ||
      !p.id ||
      ids.has(p.id) ||
      typeof p.name !== 'string' ||
      p.name.length > 32 ||
      !p.name.trim() ||
      !cents(p.cost) ||
      p.cost > 105900000 ||
      !Array.isArray(p.winnings) ||
      p.winnings.length > 5 ||
      !p.winnings.every((n) => n === null || cents(n)) ||
      !cents(p.total) ||
      p.total !== p.winnings.reduce((a, b) => a + (b || 0), 0)
    )
      return false;
    ids.add(p.id);
    paid += p.cost;
    won += p.total;
  }
  return r.finished ? won === paid : won <= paid;
}

export function storeRecord(storage, table, record) {
  if (!validRecord(record)) throw new Error('Invalid round record');
  const key = prefix + table + '.' + record.id;
  if (storage.getItem(key) !== null) return false;
  storage.setItem(key, JSON.stringify(record));
  return true;
}
export function readLedger(storage) {
  const games = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const record = JSON.parse(storage.getItem(key));
      if (validRecord(record)) games.push({ ...record, table: key.slice(prefix.length, key.lastIndexOf('.')) });
    } catch {
      /* An unreadable record does not hide other games. */
    }
  }
  return games.sort((a, b) => a.time - b.time || a.round - b.round);
}
export function dailyBalances(records) {
  const finished = records.filter((r) => r.finished);
  const seat = (r, p) => r.table + '/' + p.id;
  const names = new Map(),
    ambiguous = new Set(),
    balances = new Map();
  for (const r of finished) for (const p of r.rows) names.set(seat(r, p), p.name.trim());
  const folded = (s) => s.normalize('NFC').toLocaleLowerCase('it');
  for (const r of finished) {
    const seen = new Set();
    for (const p of r.rows) {
      const name = folded(names.get(seat(r, p)));
      if (seen.has(name)) ambiguous.add(name);
      seen.add(name);
    }
  }
  for (const r of finished)
    for (const p of r.rows) {
      const id = seat(r, p),
        name = names.get(id),
        norm = folded(name);
      const key = ambiguous.has(norm) ? id : norm;
      if (!balances.has(key))
        balances.set(key, {
          name: ambiguous.has(norm) ? name + ' (' + r.table.slice(-4) + '/' + p.id.slice(-4) + ')' : name,
          cost: 0,
          won: 0,
          net: 0,
        });
      const row = balances.get(key);
      row.cost += p.cost;
      row.won += p.total;
      row.net = row.won - row.cost;
    }
  return [...balances.values()].sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));
}
