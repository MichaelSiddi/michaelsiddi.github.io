import { addDays, ordinal, civil } from '../utils/dates.js';
import { decimal, units } from '../utils/quantities.js';
import { check, uuid } from '../utils/validation.js';
import { due, scheduleOn } from './schedule-engine.js';
import { deadline } from './calendar-engine.js';

export const live = (m) => !m.supersededAt;
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const phase = (m) =>
  m.post ? 3 : m.type === 'scheduled' ? 2 : ['manual', 'manualDebit'].includes(m.type) ? 1 : 0;
export const movementOrder = (a, b) =>
  compare(a.effectiveDate, b.effectiveDate) ||
  phase(a) - phase(b) ||
  a.order - b.order ||
  compare(a.id, b.id);
function inventory(state, id) {
  return new Map(
    state.packages
      .filter((p) => p.medicationId === id)
      .map((p) => [p.id, { ...p, balance: 0n, size: units(p.capacity), used: 0 }]),
  );
}
function apply(boxes, m, tick) {
  if (!m.packageId) return;
  const box = boxes.get(m.packageId);
  check(
    box && !box.removed && box.purchaseDate <= m.effectiveDate,
    'La confezione non esiste alla data indicata.',
  );
  box.balance += units(m.signedQuantity);
  check(
    box.balance >= 0n && box.balance <= box.size,
    'La rettifica supera la capacità o porta il residuo sotto zero.',
  );
  if (m.type === 'remove') {
    check(box.balance === 0n, 'La rimozione non coincide con il residuo ricalcolato.');
    box.removed = true;
  }
  if (box.balance > 0n && box.balance < box.size) box.used = m.derived ? tick + 1 : box.used || 1;
  else box.used = 0;
}
function usable(boxes, date) {
  return [...boxes.values()]
    .filter(
      (b) => b.balance > 0n && b.purchaseDate <= date && (!b.expirationDate || date <= b.expirationDate),
    )
    .sort(
      (a, b) =>
        b.used - a.used ||
        compare(a.expirationDate || '~', b.expirationDate || '~') ||
        compare(a.purchaseDate, b.purchaseDate) ||
        compare(a.id, b.id),
    );
}
function allocate(boxes, date, amount, tick, onDebit) {
  let left = amount;
  for (const box of usable(boxes, date)) {
    if (!left) break;
    const take = left < box.balance ? left : box.balance;
    box.balance -= take;
    box.used = box.balance ? tick : 0;
    onDebit?.(box.id, take);
    left -= take;
  }
  return left;
}
export function balances(state, id, date) {
  const boxes = inventory(state, id);
  const moves = state.movements
    .filter((m) => m.medicationId === id && live(m) && m.effectiveDate <= date)
    .sort(movementOrder);
  moves.forEach((m, i) => apply(boxes, m, i + 1));
  return boxes;
}
const occurrenceKey = (id, s, d) => [id, s.id, d].join(':');

// Manual records are immutable. Reuse matching allocations and keep displaced records for the audit trail.
export function replay(state, med, through, today, now, from = med.baselineDate) {
  const id = med.id;
  const moves = state.movements.filter((m) => m.medicationId === id && live(m));
  const sources = moves
    .filter((m) => !m.derived && m.effectiveDate >= from && m.effectiveDate <= today)
    .sort(movementOrder);
  const byDay = groupDays(sources);
  const boxes = balances(state, id, addDays(from, -1));
  const schedules = state.schedules.filter((s) => s.medicationId === id);
  const old = new Map(
    moves
      .filter((m) => m.derived && m.effectiveDate >= from && m.effectiveDate <= today)
      .map((m) => [[m.sourceId, m.packageId].join('/'), m]),
  );
  const occurrences = new Map(
    state.occurrences
      .filter((o) => o.medicationId === id && o.date >= from && o.date <= today)
      .map((o) => [o.id, o]),
  );
  let tick = Math.max(0, ...Array.from(boxes.values(), (b) => b.used));
  function debit(sourceId, type, date, amount, order) {
    return allocate(boxes, date, amount, ++tick, (packageId, take) => {
      const key = [sourceId, packageId].join('/');
      const prev = old.get(key),
        signedQuantity = decimal(-take);
      if (prev?.signedQuantity === signedQuantity) {
        old.delete(key);
        return;
      }
      state.movements.push({
        id: uuid(),
        medicationId: id,
        packageId,
        type,
        signedQuantity,
        effectiveDate: date,
        createdAt: now,
        order,
        sourceId,
        derived: true,
        occurrenceId: type === 'scheduled' ? sourceId : null,
        note: '',
      });
    });
  }
  // With a checkpoint before yesterday, do not process later primary events yet.
  const end = through === addDays(today, -1) ? today : through;
  for (let day = ordinal(from), last = ordinal(end); day <= last; day++) {
    const date = civil(day),
      events = byDay.get(date) || [];
    const s = scheduleOn(schedules, date);
    let correction;
    for (const e of events) {
      if (e.post) continue;
      if (e.type === 'correction') {
        check(
          due(s, date) && e.scheduleId === s.id,
          'Una correzione esistente è incompatibile con questa posologia.',
        );
        correction = e;
      } else if (e.type === 'manual') {
        check(
          s?.frequencyType === 'as_needed',
          'Un consumo manuale richiede una posologia al bisogno alla data scelta.',
        );
        check(
          debit(e.id, 'manualDebit', date, units(e.targetQuantity), e.order) === 0n,
          'Scorte utilizzabili insufficienti per il consumo manuale.',
        );
      } else apply(boxes, e, ++tick);
    }
    if (due(s, date) && (date <= through || correction)) {
      const key = occurrenceKey(id, s, date),
        plannedQuantity = s.quantity;
      const target = units(correction?.targetQuantity ?? plannedQuantity);
      const short = debit(key, 'scheduled', date, target, 0);
      const fields = {
        plannedQuantity,
        targetQuantity: decimal(target),
        coveredQuantity: decimal(target - short),
        deficit: decimal(short),
        status: short ? 'uncovered' : correction ? 'explicit' : 'estimated',
        correctionId: correction?.id ?? null,
      };
      const prev = occurrences.get(key);
      if (prev) {
        if (Object.keys(fields).some((k) => prev[k] !== fields[k]) || prev.supersededAt) {
          prev.history.push({ at: now, ...Object.fromEntries(Object.keys(fields).map((k) => [k, prev[k]])) });
          Object.assign(prev, fields, { supersededAt: null });
        }
        occurrences.delete(key);
      } else
        state.occurrences.push({ id: key, medicationId: id, scheduleId: s.id, date, history: [], ...fields });
    }
    for (const e of events.filter((e) => e.post)) apply(boxes, e, ++tick);
  }
  for (const m of old.values()) if (m.effectiveDate <= end) m.supersededAt = now;
  for (const o of occurrences.values()) if (!o.supersededAt && o.date <= end) o.supersededAt = now;
}
function groupDays(records) {
  const result = new Map();
  for (const m of records) {
    if (!result.has(m.effectiveDate)) result.set(m.effectiveDate, []);
    result.get(m.effectiveDate).push(m);
  }
  return result;
}
export function summary(state, med, today) {
  const boxes = balances(state, med.id, today),
    available = usable(boxes, today);
  const total = available.reduce((a, b) => a + b.balance, 0n);
  const schedules = state.schedules.filter((s) => s.medicationId === med.id);
  const s = scheduleOn(schedules, today);
  const result = {
    med,
    s,
    boxes: [...boxes.values()],
    total: decimal(total),
    intact: available.filter((b) => b.balance === b.size).length,
    open: available.find((b) => b.used) || null,
    doses: null,
    days: null,
    last: null,
    first: null,
    deadline: null,
    horizon: false,
    status: s?.frequencyType === 'as_needed' ? 'Al bisogno' : 'Disponibile',
    rank: 3,
  };
  const future = schedules.filter(
    (s) => !s.replaced && (!s.validTo || s.validTo > today) && s.frequencyType !== 'as_needed',
  );
  if (!future.length || s?.frequencyType === 'as_needed') return result;
  // Forecast on a separate inventory because the dashboard also displays today's package balances.
  const virtual = new Map([...boxes].map(([key, b]) => [key, { ...b }]));
  const recent = state.occurrences
    .filter((o) => o.medicationId === med.id && !o.supersededAt && o.date <= today)
    .sort((a, b) => compare(b.date, a.date))[0];
  const start = ordinal(today),
    end = start + 36525;
  let count = 0,
    tick = Math.max(0, ...available.map((b) => b.used));
  for (let day = start; day <= end; day++) {
    const d = civil(day),
      current = scheduleOn(schedules, d);
    if ((!current || current.frequencyType === 'as_needed') && !future.some((s) => s.validFrom > d)) {
      result.doses = count || null;
      return result;
    }
    if (!due(current, d) || (d === today && recent?.date === today)) continue;
    if (allocate(virtual, d, units(current.quantity), ++tick) > 0n) {
      Object.assign(result, {
        first: d,
        days: day - start,
        doses: count,
        deadline: deadline(d, state.settings.leadBusinessDays),
      });
      break;
    }
    count++;
    result.last = d;
  }
  if (!result.first) {
    result.horizon = true;
    result.doses = count;
  }
  if (
    result.first === today ||
    (recent && units(recent.deficit) > 0n && (recent.date === today || total < units(recent.targetQuantity)))
  ) {
    result.status = 'Dose non coperta';
    result.rank = 0;
  } else if (result.deadline && result.deadline <= today) {
    result.status = 'Da richiedere';
    result.rank = 1;
  } else if (result.deadline && result.deadline <= addDays(today, state.settings.groupingDays)) {
    result.status = 'In esaurimento';
    result.rank = 2;
  }
  return result;
}
