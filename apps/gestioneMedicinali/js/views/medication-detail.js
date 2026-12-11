import {
  el,
  title,
  heading,
  panel,
  button,
  link,
  actions,
  details,
  hint,
  dl,
  field,
  dateInput,
  form,
  empty,
  badge,
} from './ui.js';
import { stockFacts, stockBadge, strength, requestStatus } from './dashboard.js';
import { posology } from '../domain/schedule-engine.js';
import { fmt, decimal } from '../utils/quantities.js';
import { displayDate } from '../utils/dates.js';
import { archive, removeMedication } from '../data/repositories.js';
import { movementRow } from './history.js';
export function medicationDetail(ctx) {
  const m = ctx.med(),
    r = ctx.summary(m),
    active = m.status === 'active';
  const f = form(async (_, d) => {
    await ctx.save(
      (state, now) => {
        const med = state.medications.find((v) => v.id === m.id);
        archive(state, med, d.get('date'), ctx.date);
        med.updatedAt = now;
        return med.id;
      },
      {
        from: d.get('date'),
        preview: true,
        title: 'Conferma archiviazione',
        description:
          'Dalla data scelta si interrompono le ricorrenze. Le scorte e lo storico vengono conservati.',
        route: 'dettaglio',
      },
    );
  }, 'Archivia terapia');
  f.append(field('Interrompi dalla data', dateInput('date', ctx.date)));
  f.finish();
  const moves = ctx.state.movements
    .filter((v) => v.medicationId === m.id)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || b.order - a.order);
  const remove = () =>
    ctx.run(() =>
      ctx.save(
        (s, now) => {
          removeMedication(s, m, now);
        },
        {
          preview: true,
          title: 'Elimina definitivamente il farmaco?',
          description:
            'Terapia, confezioni e movimenti saranno eliminati. Nelle richieste resteranno il messaggio e le istantanee storiche. Le voci aperte saranno annullate.',
          route: 'farmaci',
        },
      ),
    );
  return [
    title(
      strength(m),
      posology(r.s, m.unit),
      link('Modifica', 'modifica', 'secondary'),
      link('Aggiungi scatole', 'carico', 'primary', 'plus'),
    ),
    panel(
      heading('Scorte e autonomia'),
      actions(stockBadge(r), badge(requestStatus(ctx, r), 'info')),
      el(
        'p',
        { class: 'autonomy' },
        r.days === null ? (r.horizon ? 'Oltre 100 anni' : '—') : r.days + ' giorni',
      ),
      stockFacts(r),
      hint(
        'Stime organizzative basate sulla posologia. La disponibilità del farmaco dipende dalla prescrizione e dall’acquisto.',
      ),
      actions(link('Rettifica e consumi', 'rettifica'), link('Prepara richiesta', 'ricette')),
    ),
    panel(
      heading('Confezioni'),
      ...r.boxes.map((b) =>
        el(
          'div',
          { class: 'record' },
          el(
            'div',
            {},
            el('strong', {}, 'Scatola ' + b.id.slice(0, 8)),
            hint('Acquisto ' + displayDate(b.purchaseDate) + ' · Scadenza ' + displayDate(b.expirationDate)),
          ),
          actions(
            badge(
              b.removed
                ? 'Rimossa'
                : b.expirationDate && b.expirationDate < ctx.date
                  ? 'Scaduta'
                  : b.balance === 0n
                    ? 'Terminata'
                    : b.balance === b.size
                      ? 'Integra'
                      : 'In uso',
            ),
            el('strong', {}, fmt(decimal(b.balance)) + ' / ' + fmt(b.capacity) + ' ' + m.unit),
          ),
        ),
      ),
      r.boxes.length ? null : empty('Nessuna confezione'),
    ),
    panel(
      heading('Terapia'),
      dl([
        ['Principio attivo', m.activeIngredient || 'Non indicato'],
        ['Rilevazione iniziale', displayDate(m.baselineDate)],
        ['Stato', active ? 'Attivo' : 'Archiviato'],
        ['Note', m.notes || '—'],
      ]),
      details(
        'Versioni della posologia',
        ctx.state.schedules
          .filter((s) => s.medicationId === m.id)
          .sort((a, b) => b.validFrom.localeCompare(a.validFrom))
          .map((s) =>
            el(
              'p',
              { class: 'compact-row' },
              posology(s, m.unit) +
                ' · dal ' +
                displayDate(s.validFrom) +
                (s.validTo ? ' fino al ' + displayDate(s.validTo) + ' escluso' : '') +
                (s.replaced ? ' · sostituita' : ''),
            ),
          ),
      ),
    ),
    panel(
      heading('Movimenti'),
      moves.length ? moves.slice(0, 20).map((v) => movementRow(ctx, v)) : empty('Nessun movimento'),
      moves.length > 20
        ? button('Tutti i movimenti', () => {
            ctx.historyFilter = { med: m.id };
            ctx.go('storico');
          })
        : null,
    ),
    panel(
      heading('Gestione terapia'),
      active ? details('Archivia terapia', f) : link('Riattiva terapia', 'riattiva'),
      actions(button('Elimina definitivamente', remove, 'danger-button')),
    ),
  ];
}
