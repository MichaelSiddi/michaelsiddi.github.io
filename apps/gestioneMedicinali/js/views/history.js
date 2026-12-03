import {
  el,
  heading,
  title,
  details,
  dl,
  grid,
  field,
  input,
  select,
  panel,
  hint,
  empty,
  button,
} from './ui.js';
import { displayDate, today as romeDay } from '../utils/dates.js';
import { fmt } from '../utils/quantities.js';
import { statusNames } from '../domain/prescription-engine.js';
export const movementNames = {
  initial: 'Rilevazione iniziale',
  load: 'Carico',
  adjust: 'Rettifica',
  remove: 'Rimozione scatola',
  scheduled: 'Consumo stimato',
  manual: 'Consumo al bisogno',
  manualDebit: 'Scarico al bisogno',
  correction: 'Consumo programmato dichiarato',
};
const formatter = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome',
  dateStyle: 'short',
  timeStyle: 'short',
});
export const stamp = (t) => formatter.format(new Date(t));
export function movementRow(ctx, m) {
  const box = ctx.state.packages.find((b) => b.id === m.packageId),
    med = ctx.state.medications.find((v) => v.id === m.medicationId);
  return details(
    displayDate(m.effectiveDate) +
      ' · ' +
      movementNames[m.type] +
      ' · ' +
      fmt(m.targetQuantity ?? m.signedQuantity) +
      ' ' +
      med.unit,
    dl([
      ['Farmaco', med.name + ' ' + med.strength],
      ['Registrazione', stamp(m.createdAt)],
      ['Confezione', box ? box.id.slice(0, 8) + ' · ' + displayDate(box.purchaseDate) : '—'],
      ['Fase', m.post ? 'Dopo il consumo' : 'Prima o durante il consumo'],
      ['Nota', m.note || '—'],
      ['Revisione', m.supersededAt ? 'Superata il ' + stamp(m.supersededAt) : 'In vigore'],
    ]),
  );
}
export function history(ctx) {
  const values = ctx.historyFilter || {};
  const meds = select(
    'medicationId',
    [['', 'Tutti i farmaci'], ...ctx.state.medications.map((m) => [m.id, m.name + ' ' + m.strength])],
    values.med,
  );
  const types = select(
    'type',
    [
      ['', 'Tutti i tipi'],
      ...Object.entries(movementNames),
      ['occurrence', 'Ricorrenza'],
      ['request', 'Prescrizione'],
    ],
    values.type,
  );
  const from = input('from', values.from, { type: 'date' }),
    to = input('to', values.to, { type: 'date' });
  const results = el('div', {});
  function update() {
    ctx.historyFilter = { med: meds.value, type: types.value, from: from.value, to: to.value };
    const entries = [];
    function add(id, date, type, fn) {
      if (
        (!meds.value || meds.value === id) &&
        (!types.value || types.value === type) &&
        (!from.value || from.value <= date) &&
        (!to.value || to.value >= date)
      )
        entries.push({ date, fn });
    }
    for (const m of ctx.state.movements)
      add(m.medicationId, m.effectiveDate, m.type, () => movementRow(ctx, m));
    for (const o of ctx.state.occurrences) {
      const med = ctx.state.medications.find((m) => m.id === o.medicationId);
      add(med.id, o.date, 'occurrence', () =>
        details(
          displayDate(o.date) + ' · Ricorrenza · ' + med.name,
          dl([
            ['Programmato', fmt(o.plannedQuantity)],
            ['Contabilizzato', fmt(o.coveredQuantity)],
            ['Deficit', fmt(o.deficit)],
            ['Revisioni', o.history.length],
            ['Stato', o.supersededAt ? 'Superata' : o.status === 'explicit' ? 'Dichiarata' : 'Stimata'],
          ]),
          o.history.map((h) =>
            hint(stamp(h.at) + ' · precedente ' + fmt(h.coveredQuantity) + ', deficit ' + fmt(h.deficit)),
          ),
        ),
      );
    }
    for (const i of ctx.state.prescriptionItems) {
      const req = ctx.state.prescriptionRequests.find((r) => r.id === i.requestId);
      for (const [status, time] of [
        ['sent', req.sentAt],
        ['received', i.receivedAt],
        [i.status, i.closedAt],
      ])
        if (time) {
          const d = romeDay(new Date(time));
          add(i.medicationId, d, 'request', () =>
            details(
              displayDate(d) + ' · ' + statusNames[status] + ' · ' + i.medicationSnapshot.name,
              dl([
                ['Registrazione', stamp(time)],
                ['Scatole acquistate', i.purchasedPackages],
                ['Motivo chiusura', i.closureReason || '—'],
              ]),
              el('p', { class: 'snapshot' }, req.messageSnapshot),
            ),
          );
        }
    }
    entries.sort((a, b) => b.date.localeCompare(a.date));
    results.replaceChildren();
    let shown = 0;
    function more() {
      const page = entries.slice(shown, shown + 80);
      results.append(...page.map((e) => e.fn()));
      shown += page.length;
      if (shown < entries.length)
        results.append(
          button('Mostra altri eventi', (e) => {
            e.currentTarget.remove();
            more();
          }),
        );
    }
    if (entries.length) more();
    else results.append(empty('Nessun evento per questi filtri'));
  }
  for (const n of [meds, types, from, to]) n.onchange = update;
  update();
  return [
    title('Storico', 'Movimenti di scorta, ricorrenze e prescrizioni.'),
    panel(
      heading('Filtri'),
      grid(field('Farmaco', meds), field('Tipo di evento', types), field('Dal', from), field('Al', to)),
    ),
    panel(heading('Eventi in ordine cronologico'), results),
  ];
}
