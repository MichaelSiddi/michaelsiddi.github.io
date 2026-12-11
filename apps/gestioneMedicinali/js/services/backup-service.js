import { collections, emptyState, version } from '../data/migrations.js';
import { checkSettings, checkSchedule, profile, refreshMedication } from '../data/repositories.js';
import { replay } from '../domain/stock-engine.js';
import { validDate, today as romeDay, addDays } from '../utils/dates.js';
import { canonical, units } from '../utils/quantities.js';
import { check, isUUID, integer, nonempty } from '../utils/validation.js';
import { statusNames } from '../domain/prescription-engine.js';
import { fillMissingIngredients } from '../data/medication-catalog.js';

export function backup(state, now) {
  return { schemaVersion: version, exportedAt: now, ...structuredClone(state) };
}
const timestamp = (v) =>
  typeof v === 'string' &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  validDate(v.slice(0, 10));
const quantity = (v) => typeof v === 'string' && canonical(v) === v;
const stable = (v) =>
  JSON.stringify(v, (_, val) =>
    val && typeof val === 'object' && !Array.isArray(val)
      ? Object.fromEntries(
          Object.keys(val)
            .sort()
            .map((k) => [k, val[k]]),
        )
      : val,
  );
function records(rows) {
  return new Map(rows.map((r) => [r.id, r]));
}
export function readBackup(raw, today) {
  let file;
  try {
    file = JSON.parse(raw);
  } catch {
    throw Error('Il file non contiene JSON valido.');
  }
  check(file?.schemaVersion === version, 'Versione del backup non supportata.');
  check(
    timestamp(file.exportedAt) && romeDay(new Date(file.exportedAt)) <= today,
    'Data del backup non valida o futura.',
  );
  const at = romeDay(new Date(file.exportedAt));
  const state = Object.fromEntries(Object.keys(emptyState()).map((k) => [k, file[k]]));
  if (state.settings && state.settings.mode === undefined) state.settings.mode = 'advanced';
  validate(state, at);
  fillMissingIngredients(state.medications);
  return state;
}
export function validate(state, at) {
  check(state.settings?.id === 'settings' && state.metadata?.id === 'metadata');
  checkSettings(state.settings);
  const mark = state.metadata.lastReconciledDate;
  check(
    state.metadata.schemaVersion === version &&
      integer(state.metadata.revision, 0) &&
      (!mark || (validDate(mark) && mark < at)),
  );
  const allIds = new Set();
  for (const k of collections) {
    check(
      Array.isArray(state[k]) &&
        state[k].every((r) => r && (k === 'occurrences' ? typeof r.id === 'string' : isUUID(r.id))) &&
        records(state[k]).size === state[k].length,
      'Identificativi duplicati o non validi.',
    );
    for (const r of state[k]) {
      check(!allIds.has(r.id), 'Identificativo condiviso tra record.');
      allIds.add(r.id);
    }
  }
  check(mark || !state.medications.length, 'Checkpoint di riconciliazione mancante.');
  const processed = mark ? addDays(mark, 1) : at;
  const meds = records(state.medications),
    schedules = records(state.schedules),
    boxes = records(state.packages),
    items = records(state.prescriptionItems);
  for (const med of meds.values()) {
    profile(med);
    check(
      typeof med.notes === 'string' &&
        quantity(med.defaultPackageSize) &&
        validDate(med.baselineDate) &&
        med.baselineDate <= at &&
        timestamp(med.createdAt) &&
        timestamp(med.updatedAt) &&
        ['active', 'archived'].includes(med.status),
    );
    const ordered = state.schedules
      .filter((s) => s.medicationId === med.id && !s.replaced)
      .sort((a, b) => a.validFrom.localeCompare(b.validFrom));
    for (let i = 1; i < ordered.length; i++)
      check(
        ordered[i - 1].validTo && ordered[i - 1].validTo <= ordered[i].validFrom,
        'Posologie sovrapposte.',
      );
  }
  for (const s of schedules.values()) {
    checkSchedule(s);
    check(
      meds.has(s.medicationId) &&
        s.validFrom >= meds.get(s.medicationId).baselineDate &&
        s.anchorDate <= s.validFrom &&
        quantity(s.quantity) &&
        (s.replaced === undefined || typeof s.replaced === 'boolean'),
    );
  }
  for (const p of boxes.values())
    check(
      meds.has(p.medicationId) &&
        quantity(p.capacity) &&
        units(p.capacity) > 0n &&
        validDate(p.purchaseDate) &&
        p.purchaseDate <= at &&
        (p.expirationDate === null || validDate(p.expirationDate)) &&
        timestamp(p.createdAt),
    );
  const requests = records(state.prescriptionRequests);
  for (const r of requests.values())
    check(
      state.prescriptionItems.some((i) => i.requestId === r.id) &&
        timestamp(r.createdAt) &&
        timestamp(r.sentAt) &&
        nonempty(r.messageSnapshot) &&
        typeof r.doctorSnapshot === 'string',
    );
  for (const i of items.values()) {
    check(
      requests.has(i.requestId) &&
        (meds.has(i.medicationId) || (i.medicationId === null && i.closedAt)) &&
        nonempty(i.medicationSnapshot?.name) &&
        nonempty(i.medicationSnapshot.strength) &&
        (i.medicationSnapshot.days === null || integer(i.medicationSnapshot.days, 0)),
    );
    check(
      Object.hasOwn(statusNames, i.status) &&
        (i.requestedPackages === null || integer(i.requestedPackages, 1)) &&
        integer(i.purchasedPackages, 0) &&
        typeof i.closureReason === 'string',
    );
    check(
      (i.receivedAt === null ||
        (timestamp(i.receivedAt) && i.receivedAt >= requests.get(i.requestId).sentAt)) &&
        (i.closedAt === null ||
          (timestamp(i.closedAt) && i.closedAt >= (i.receivedAt || requests.get(i.requestId).sentAt))),
    );
    check(
      Boolean(i.closedAt) === ['purchased', 'closed', 'cancelled'].includes(i.status) &&
        (i.status !== 'received' || i.receivedAt) &&
        (i.status !== 'sent' || !i.receivedAt),
    );
    check(
      (!i.purchasedPackages || i.receivedAt) &&
        (i.status !== 'purchased' || i.purchasedPackages > 0) &&
        (!i.requestedPackages || i.purchasedPackages < i.requestedPackages || i.status === 'purchased'),
    );
  }
  const loads = new Map(),
    bought = new Map(),
    moveIndex = records(state.movements),
    occIndex = records(state.occurrences);
  const allocationKeys = new Set(),
    sourceOrder = new Set();
  for (const m of state.movements) {
    const med = meds.get(m.medicationId),
      box = boxes.get(m.packageId);
    check(
      med &&
        validDate(m.effectiveDate) &&
        m.effectiveDate >= med.baselineDate &&
        m.effectiveDate <= processed &&
        timestamp(m.createdAt) &&
        quantity(m.signedQuantity) &&
        integer(m.order, 0) &&
        typeof m.note === 'string',
    );
    check(!m.supersededAt || (m.derived && timestamp(m.supersededAt)));
    check(
      ['initial', 'load', 'adjust', 'remove', 'manual', 'correction', 'scheduled', 'manualDebit'].includes(
        m.type,
      ),
    );
    check(
      Boolean(m.derived) === ['scheduled', 'manualDebit'].includes(m.type) &&
        (!m.post || ['adjust', 'remove'].includes(m.type)),
    );
    check(m.derived === undefined || typeof m.derived === 'boolean');
    check(m.post === undefined || typeof m.post === 'boolean');
    if (!m.derived) {
      const key = m.medicationId + '/' + m.order;
      check(!sourceOrder.has(key), 'Ordine degli eventi manuali duplicato.');
      sourceOrder.add(key);
    } else if (!m.supersededAt) {
      const key = m.sourceId + '/' + m.packageId;
      check(!allocationKeys.has(key), 'Scarico duplicato per la stessa confezione.');
      allocationKeys.add(key);
    }
    if (['manual', 'correction'].includes(m.type)) {
      check(
        m.packageId === null &&
          schedules.get(m.scheduleId)?.medicationId === med.id &&
          m.signedQuantity === '0' &&
          quantity(m.targetQuantity) &&
          units(m.targetQuantity) >= (m.type === 'manual' ? 1n : 0n),
      );
    } else {
      check(
        box?.medicationId === med.id && box.purchaseDate <= m.effectiveDate,
        'Riferimento confezione non valido.',
      );
      if (['load', 'initial'].includes(m.type)) {
        check(
          !loads.has(box.id) &&
            units(m.signedQuantity) >= 0n &&
            units(m.signedQuantity) <= units(box.capacity),
        );
        check(
          m.type === 'load'
            ? m.effectiveDate === box.purchaseDate && m.signedQuantity === box.capacity
            : m.effectiveDate === med.baselineDate,
        );
        loads.set(box.id, m);
      }
      if (m.derived) {
        const source = m.type === 'scheduled' ? occIndex.get(m.sourceId) : moveIndex.get(m.sourceId);
        check(
          units(m.signedQuantity) < 0n &&
            source?.medicationId === med.id &&
            (source.date || source.effectiveDate) === m.effectiveDate &&
            (m.type === 'scheduled' ? m.occurrenceId === source.id : source.type === 'manual'),
        );
      }
      if (m.requestItemId) {
        check(m.type === 'load' && items.get(m.requestItemId)?.medicationId === med.id);
        bought.set(m.requestItemId, (bought.get(m.requestItemId) || 0) + 1);
      }
    }
  }
  check(loads.size === boxes.size, 'Confezione priva del carico iniziale.');
  for (const i of items.values())
    if (i.medicationId)
      check(i.purchasedPackages === (bought.get(i.id) || 0), 'Conteggio acquisti incoerente.');
  function checkOccurrence(o) {
    check(
      ['estimated', 'uncovered', 'explicit'].includes(o.status) &&
        [o.plannedQuantity, o.targetQuantity, o.coveredQuantity, o.deficit].every(
          (v) => quantity(v) && units(v) >= 0n,
        ),
    );
    check(
      units(o.targetQuantity) === units(o.coveredQuantity) + units(o.deficit) &&
        (o.correctionId === null || moveIndex.get(o.correctionId)?.type === 'correction'),
    );
  }
  for (const o of state.occurrences) {
    check(
      schedules.get(o.scheduleId)?.medicationId === o.medicationId &&
        validDate(o.date) &&
        o.date <= processed &&
        (o.date <= mark || o.correctionId) &&
        o.id === [o.medicationId, o.scheduleId, o.date].join(':') &&
        Array.isArray(o.history),
    );
    checkOccurrence(o);
    for (const h of o.history) {
      check(timestamp(h.at));
      checkOccurrence(h);
    }
    check(!o.supersededAt || timestamp(o.supersededAt));
  }
  const copy = structuredClone(state);
  for (const med of copy.medications)
    replay(
      copy,
      med,
      mark || addDays(med.baselineDate, -1),
      mark ? addDays(mark, 1) : at,
      '2000-01-01T00:00:00.000Z',
    );
  for (const key of ['occurrences', 'movements'])
    check(
      stable(copy[key]) === stable(state[key]),
      'I movimenti e le ricorrenze non corrispondono agli eventi registrati.',
    );
}
const sorted = (rows) => [...rows].sort((a, b) => a.id.localeCompare(b.id));
function components(local, incoming) {
  // A prescription joins its medications into one merge unit, preserving purchase links and snapshots.
  const parent = new Map(),
    names = new Map(),
    owners = new Map();
  function root(k) {
    if (!parent.has(k)) parent.set(k, k);
    while (parent.get(k) !== k) {
      parent.set(k, parent.get(parent.get(k)));
      k = parent.get(k);
    }
    return k;
  }
  function join(a, b) {
    parent.set(root(a), root(b));
  }
  for (const s of [local, incoming]) {
    for (const m of s.medications) {
      const key = [m.name, m.strength, m.unit].map((v) => v.trim().toLocaleLowerCase('it')).join('|');
      if (names.has(key)) join(m.id, names.get(key));
      names.set(key, m.id);
      root(m.id);
    }
    for (const k of collections)
      for (const row of s[k]) {
        const owner = row.medicationId || row.requestId || row.id;
        if (owners.has(row.id)) join(owner, owners.get(row.id));
        owners.set(row.id, owner);
      }
    for (const r of s.prescriptionRequests) root(r.id);
    for (const i of s.prescriptionItems) if (i.medicationId) join(i.requestId, i.medicationId);
  }
  const groups = new Map();
  for (const [side, s] of [
    ['local', local],
    ['incoming', incoming],
  ])
    for (const k of collections)
      for (const row of s[k]) {
        const key = root(row.medicationId || row.requestId || row.id);
        if (!groups.has(key)) groups.set(key, { local: {}, incoming: {} });
        (groups.get(key)[side][k] ??= []).push(row);
      }
  return groups;
}
export function mergePlan(local, incoming) {
  const groups = [];
  for (const [key, g] of components(local, incoming)) {
    const a = Object.keys(g.local).length,
      b = Object.keys(g.incoming).length;
    const identical = collections.every(
      (k) => stable(sorted(g.local[k] || [])) === stable(sorted(g.incoming[k] || [])),
    );
    const ids = new Set((g.local.medications || []).map((m) => m.id));
    const semantic = (g.incoming.medications || []).some(
      (m) =>
        !ids.has(m.id) &&
        (g.local.medications || []).some(
          (l) =>
            [l.name, l.strength, l.unit].join('|').toLowerCase() ===
            [m.name, m.strength, m.unit].join('|').toLowerCase(),
        ),
    );
    groups.push({
      ...g,
      key,
      conflict: Boolean(a && b && !identical),
      use: b && !a ? 'incoming' : 'local',
      semantic,
      label:
        (g.incoming.medications || g.local.medications || []).map((m) => m.name).join(', ') ||
        'Richiesta storica',
    });
  }
  if (stable(local.settings) !== stable(incoming.settings))
    groups.push({
      key: 'settings',
      label: 'Impostazioni personali',
      conflict: true,
      local: { settings: local.settings },
      incoming: { settings: incoming.settings },
    });
  return groups;
}
export function restore(local, incoming, mode, choices, today, now) {
  const next = mode === 'replace' ? structuredClone(incoming) : emptyState();
  if (mode === 'merge') {
    next.settings = local.settings;
    for (const group of mergePlan(local, incoming)) {
      const side = group.conflict ? choices[group.key] : group.use;
      check(['local', 'incoming'].includes(side), 'Scegli come risolvere ciascun conflitto.');
      if (group.key === 'settings') next.settings = group[side].settings;
      else for (const k of collections) next[k] = next[k].concat(structuredClone(group[side][k] || []));
    }
  }
  next.metadata = { ...local.metadata, lastReconciledDate: addDays(today, -1) };
  for (const med of next.medications) refreshMedication(next, med, today, now);
  validate(next, today);
  return next;
}
