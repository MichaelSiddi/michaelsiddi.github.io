import { check, uuid, integer, nonempty } from '../utils/validation.js';
import { addDays, validDate, expiration, today as romeDay } from '../utils/dates.js';
import { units, decimal, canonical } from '../utils/quantities.js';
import { replay, balances } from '../domain/stock-engine.js';
import { frequencies, activeOn, scheduleOn, due } from '../domain/schedule-engine.js';
import { purchased, transition } from '../domain/prescription-engine.js';
import { transaction } from './database.js';
import { catalogIngredient, fillMissingIngredients } from './medication-catalog.js';

export function checkSettings(s) {
  check(
    ['patientFirstName', 'patientLastName', 'doctorLastName'].every((k) => typeof s[k] === 'string') &&
      ['F', 'M'].includes(s.doctorGender) &&
      ['system', 'light', 'dark'].includes(s.theme) &&
      ['advanced', 'easy'].includes(s.mode) &&
      typeof s.includeRemainingDays === 'boolean',
    'Impostazioni non valide.',
  );
  check(
    integer(s.leadBusinessDays, 1, 60) && integer(s.groupingDays, 0, 90),
    'Anticipo 1–60 giorni, raggruppamento 0–90 giorni.',
  );
}
export function checkSchedule(s) {
  check(
    Object.hasOwn(frequencies, s.frequencyType) &&
      units(s.quantity) > 0n &&
      integer(s.interval, 1) &&
      s.interval <= Math.floor(Number.MAX_SAFE_INTEGER / 7),
    'Verifica quantità e intervallo della posologia.',
  );
  check(
    validDate(s.validFrom) &&
      validDate(s.anchorDate) &&
      (!s.validTo || (validDate(s.validTo) && s.validFrom < s.validTo)),
    'Decorrenza della posologia non valida.',
  );
  check(
    Array.isArray(s.weekdays) &&
      s.weekdays.every((v) => integer(v, 0, 6)) &&
      new Set(s.weekdays).size === s.weekdays.length &&
      (s.frequencyType !== 'weekdays' || s.weekdays.length),
    'Seleziona almeno un giorno della settimana.',
  );
}
export function profile(data) {
  check([data.name, data.strength, data.unit].every(nonempty), 'Completa nome, dosaggio e unità.');
  check(data.activeIngredient == null || typeof data.activeIngredient === 'string', 'Principio attivo non valido.');
  check(units(data.defaultPackageSize) > 0n, 'La capacità deve essere positiva.');
  return {
    name: data.name.trim(),
    activeIngredient: data.activeIngredient?.trim() || catalogIngredient(data.name),
    strength: data.strength.trim(),
    unit: data.unit.trim(),
    notes: data.notes || '',
    defaultPackageSize: canonical(data.defaultPackageSize),
  };
}
function movement(state, med, type, date, now, extra) {
  const order = state.movements.reduce((last, m) => Math.max(last, m.order), 0) + 1;
  state.movements.push({
    id: uuid(),
    medicationId: med.id,
    type,
    effectiveDate: date,
    createdAt: now,
    order,
    packageId: null,
    note: '',
    signedQuantity: '0',
    ...extra,
  });
}
export function addBoxes(state, med, data, today, now, initial = false) {
  const { count, purchaseDate, requestItemId } = data,
    size = units(data.capacity),
    remainder = units(data.residual ?? data.capacity);
  check(
    integer(count, 1, 10000) && size > 0n && remainder >= 0n && remainder <= size,
    'Verifica numero, capacità e residuo delle scatole.',
  );
  check(
    validDate(purchaseDate) &&
      purchaseDate <= today &&
      (initial ? purchaseDate <= med.baselineDate : purchaseDate >= med.baselineDate),
    'Data di acquisto fuori dal periodo ammesso.',
  );
  const effective = initial ? med.baselineDate : purchaseDate;
  if (requestItemId) {
    const item = state.prescriptionItems.find((i) => i.id === requestItemId);
    check(
      item?.receivedAt && effective >= romeDay(new Date(item.receivedAt)),
      'Il carico precede la ricezione.',
    );
    purchased(state, requestItemId, med.id, count, now);
  }
  for (let i = 0; i < count; i++) {
    const id = uuid();
    state.packages.push({
      id,
      medicationId: med.id,
      capacity: decimal(size),
      purchaseDate,
      expirationDate: expiration(data.expirationDate),
      createdAt: now,
    });
    movement(state, med, initial ? 'initial' : 'load', effective, now, {
      packageId: id,
      signedQuantity: decimal(i === 0 ? remainder : size),
      note: data.note || '',
      requestItemId: requestItemId || null,
    });
  }
}
export function setSchedule(state, med, data, start, initial = false) {
  const s = {
    id: uuid(),
    medicationId: med.id,
    validFrom: start,
    validTo: null,
    anchorDate: start,
    quantity: canonical(data.quantity),
    frequencyType: data.frequencyType,
    interval: data.interval,
    weekdays: data.weekdays,
  };
  checkSchedule(s);
  if (initial && start < med.baselineDate) s.validFrom = med.baselineDate;
  else check(start >= med.baselineDate, 'La decorrenza precede la rilevazione iniziale.');
  const existing = state.schedules.filter((v) => v.medicationId === med.id && !v.replaced);
  const old = scheduleOn(existing, start);
  const next = existing
    .filter((v) => v.validFrom > start)
    .sort((a, b) => a.validFrom.localeCompare(b.validFrom))[0];
  s.validTo = old?.validTo || next?.validFrom || null;
  if (old && old.validFrom === start) old.replaced = true;
  else if (old) old.validTo = start;
  state.schedules.push(s);
}
export function createMedication(state, data, today, now) {
  const med = {
    id: uuid(),
    ...profile(data),
    baselineDate: data.baselineDate,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  check(
    validDate(med.baselineDate) && med.baselineDate <= today,
    'La rilevazione deve essere oggi o nel passato.',
  );
  state.medications.push(med);
  setSchedule(state, med, data.schedule, data.start, true);
  if (data.boxes) for (const b of data.boxes) addBoxes(state, med, b, today, now, true);
  else {
    const count = data.count,
      consumed = units(data.consumed),
      size = units(med.defaultPackageSize);
    check(
      integer(count, 0, 10000) && consumed >= 0n && consumed <= size && (count > 0 || consumed === 0n),
      'Il consumo iniziale richiede una scatola e non può superarne la capacità.',
    );
    if (count)
      addBoxes(
        state,
        med,
        {
          count,
          capacity: med.defaultPackageSize,
          residual: decimal(size - consumed),
          purchaseDate: med.baselineDate,
        },
        today,
        now,
        true,
      );
  }
  if (data.accountToday)
    stockAction(
      state,
      med,
      { type: 'correction', date: today, quantity: data.schedule.quantity, note: 'Già contabilizzato oggi' },
      today,
      now,
    );
  return med;
}
export function stockAction(state, med, data, today, now) {
  const { type, date, note = '', packageId } = data;
  check(
    validDate(date) && date >= med.baselineDate && date <= today,
    'La data deve essere compresa tra la rilevazione e oggi.',
  );
  const schedules = state.schedules.filter((s) => s.medicationId === med.id);
  if (['manual', 'correction'].includes(type)) {
    const s = scheduleOn(schedules, date);
    check(
      type === 'manual' ? s?.frequencyType === 'as_needed' : due(s, date),
      'Nessuna posologia compatibile nella data scelta.',
    );
    const target = units(data.quantity);
    check(type === 'manual' ? target > 0n : target >= 0n, 'Quantità di consumo non valida.');
    movement(state, med, type, date, now, { scheduleId: s.id, targetQuantity: decimal(target), note });
  } else {
    const box = state.packages.find((b) => b.medicationId === med.id && b.id === packageId);
    check(box && box.purchaseDate <= date, 'Seleziona una scatola disponibile alla data indicata.');
    check(type === 'remove' || type === 'adjust');
    const quantity =
      type === 'remove' ? -balances(state, med.id, date).get(packageId).balance : units(data.quantity);
    check(type === 'remove' || quantity !== 0n, 'Indica una rettifica diversa da zero.');
    const accounted = state.occurrences.some(
      (o) => o.medicationId === med.id && o.date === date && !o.supersededAt,
    );
    const post = type === 'remove' ? date < today || accounted : Boolean(data.post);
    check(
      !post || date < today || accounted || !due(scheduleOn(schedules, date), date),
      'Registra prima il consumo programmato di oggi per eseguire una rettifica post-consumo.',
    );
    movement(state, med, type, date, now, { packageId, signedQuantity: decimal(quantity), post, note });
  }
}
export function archive(state, med, date, today) {
  const all = state.schedules.filter((s) => s.medicationId === med.id && !s.replaced);
  check(
    validDate(date) && date >= med.baselineDate && all.some((s) => activeOn(s, date) || s.validFrom >= date),
    'Decorrenza di archiviazione non valida.',
  );
  for (const s of all) {
    if (s.validFrom >= date) s.replaced = true;
    else if (activeOn(s, date)) s.validTo = date;
  }
  med.status = date <= today ? 'archived' : 'active';
}
export function removeMedication(state, med, now) {
  for (const key of ['packages', 'schedules', 'movements', 'occurrences'])
    state[key] = state[key].filter((v) => v.medicationId !== med.id);
  state.medications = state.medications.filter((m) => m.id !== med.id);
  for (const i of state.prescriptionItems.filter((i) => i.medicationId === med.id)) {
    if (!i.closedAt) transition(i, 'cancelled', now, 'Farmaco eliminato');
    i.medicationId = null;
  }
}
function updateStatus(state, med, date) {
  med.status = state.schedules.some(
    (s) => s.medicationId === med.id && !s.replaced && (!s.validTo || s.validTo > date),
  )
    ? 'active'
    : 'archived';
}
export function refreshMedication(state, med, today, now, from = med.baselineDate) {
  replay(state, med, addDays(today, -1), today, now, from);
  updateStatus(state, med, today);
}
export async function reconcile(today, now) {
  const cutoff = addDays(today, -1);
  let snapshot;
  do {
    snapshot = await transaction((state) => {
      const last = state.metadata.lastReconciledDate;
      const ingredientsChanged = fillMissingIngredients(state.medications);
      if (last === cutoff) return ingredientsChanged;
      const start =
        last && last < cutoff
          ? addDays(last, 1)
          : state.medications.reduce((d, m) => (m.baselineDate < d ? m.baselineDate : d), cutoff);
      const end = [addDays(start, 89), cutoff].sort()[0];
      for (const med of state.medications) {
        const from = med.baselineDate > start ? med.baselineDate : start;
        replay(state, med, end, today, now, from);
        updateStatus(state, med, today);
      }
      state.metadata.lastReconciledDate = end;
    });
  } while (snapshot.metadata.lastReconciledDate !== cutoff);
  return snapshot;
}
