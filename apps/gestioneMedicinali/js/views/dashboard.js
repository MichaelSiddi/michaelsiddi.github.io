import {
  el,
  icon,
  title,
  button,
  link,
  heading,
  panel,
  actions,
  badge,
  dl,
  details,
  select,
  hint,
} from './ui.js';
import { posology } from '../domain/schedule-engine.js';
import { amount, fmt, decimal } from '../utils/quantities.js';
import { displayDate } from '../utils/dates.js';
import { openItem, statusNames } from '../domain/prescription-engine.js';
export const strength = (m) => m.name + ' ' + m.strength;
export const stockBadge = (r) =>
  badge(r.status, ['bad', 'warn', 'warn', r.status === 'Al bisogno' ? 'neutral' : 'good'][r.rank]);
export function requestStatus(ctx, r) {
  const item = ctx.state.prescriptionItems.filter((i) => i.medicationId === r.med.id && openItem(i)).at(-1);
  return item
    ? statusNames[item.status]
    : r.deadline && r.deadline <= ctx.date
      ? 'Da richiedere'
      : 'Nessuna aperta';
}
const autonomy = (r) =>
  r.days !== null ? r.days + ' ' + (r.days === 1 ? 'giorno' : 'giorni') : r.horizon ? 'Oltre 100 anni' : '—';
export function openBox(r) {
  return r.open
    ? el(
        'div',
        { class: 'stack-lines' },
        el('span', {}, fmt(decimal(r.open.balance)) + ' / ' + fmt(r.open.capacity)),
        el('progress', {
          class: 'bar',
          max: 100,
          value: Number((r.open.balance * 100n) / r.open.size),
          'aria-label': 'Residuo confezione in uso',
        }),
      )
    : 'Nessuna';
}
export const stockFacts = (r) =>
  dl([
    ['Quantità utilizzabile', fmt(r.total) + ' ' + r.med.unit],
    ['Confezioni integre', r.intact],
    ['Scatola in uso', openBox(r)],
    ['Assunzioni complete', r.doses ?? '—'],
    ['Ultima dose coperta', displayDate(r.last)],
    ['Prima non coperta', displayDate(r.first)],
    ['Data limite richiesta', displayDate(r.deadline)],
  ]);
export function dashboard(ctx) {
  const rows = ctx.rows();
  const openIds = new Set(ctx.state.prescriptionItems.filter(openItem).map((i) => i.medicationId));
  const candidates = rows.filter((r) => r.deadline && !openIds.has(r.med.id));
  const next = candidates.map((r) => r.deadline).sort()[0];
  const urgent = candidates.filter((r) => r.deadline <= ctx.date);
  const shortages = rows.filter((r) => r.rank === 0).length;
  const low = rows.filter((r) => r.rank === 1 || r.rank === 2).length;
  const emptyAsNeeded = rows.filter((r) => r.s?.frequencyType === 'as_needed' && r.total === '0').length;
  const attention = shortages || low || emptyAsNeeded;
  const status = [];
  if (shortages)
    status.push(
      shortages === 1 ? '1 farmaco con dosi non coperte' : shortages + ' farmaci con dosi non coperte',
    );
  if (low) status.push(low === 1 ? '1 farmaco in esaurimento' : low + ' farmaci in esaurimento');
  if (emptyAsNeeded) status.push(emptyAsNeeded + ' al bisogno senza scorta');
  let forecast = 'Data non disponibile';
  if (next) {
    forecast = el('time', { datetime: next }, displayDate(next));
    if (next < ctx.date) forecast = ['Da preparare ora (termine: ', forecast, ')'];
    else if (next === ctx.date) forecast = ['Oggi, ', forecast];
  } else if (rows.some((r) => r.deadline && openIds.has(r.med.id))) {
    forecast = 'Richiesta già in corso';
  } else if (rows.length && rows.every((r) => r.s?.frequencyType === 'as_needed')) {
    forecast = 'Al bisogno';
  }
  const overview = el(
    'section',
    {
      class: 'urgency' + (attention || urgent.length ? ' warn' : ''),
      'aria-label': 'Situazione dei farmaci',
    },
    icon(attention || urgent.length ? 'alert' : 'check', 21),
    el(
      'div',
      {},
      el(
        'strong',
        {},
        !rows.length
          ? 'Nessun farmaco attivo'
          : shortages
            ? 'Dosi non coperte'
            : attention
              ? 'Scorte da controllare'
              : 'Nessuna urgenza',
      ),
      rows.length
        ? el(
            'p',
            {},
            rows.length === 1 ? '1 farmaco attivo' : rows.length + ' farmaci attivi',
            status.length ? ' · ' + status.join(' · ') : '',
          )
        : null,
      el('p', {}, 'Prossima richiesta prevista: ', forecast),
    ),
    urgent.length ? link('Prepara richiesta', 'ricette', 'secondary', 'rx') : null,
  );
  if (ctx.easy) {
    rows.sort((a, b) => a.rank - b.rank || a.med.name.localeCompare(b.med.name, 'it'));
    return [
      title('I miei farmaci', rows.length ? 'Le scorte sono stimate in base alla posologia.' : ''),
      overview,
      rows.map((r) => {
        const prescription = requestStatus(ctx, r);
        return el(
          'article',
          { class: 'card easy-med' },
          r.rank === 1 ? badge('In esaurimento', 'warn') : stockBadge(r),
          el('h2', {}, strength(r.med)),
          r.med.activeIngredient ? hint('Principio attivo: ' + r.med.activeIngredient) : null,
          el('p', {}, posology(r.s, r.med.unit)),
          el('p', {}, 'Scorta stimata: ', el('strong', {}, amount(r.total, r.med.unit))),
          r.first ? el('p', {}, 'Prima dose non coperta: ' + displayDate(r.first)) : null,
          prescription !== 'Nessuna aperta' ? el('p', {}, 'Ricetta: ' + prescription) : null,
          actions(
            button('Aggiungi scatole', () => ctx.go('carico', r.med.id), 'secondary', 'plus'),
            r.s?.frequencyType === 'as_needed'
              ? button('Registra consumo', () => ctx.go('rettifica', r.med.id))
              : null,
          ),
        );
      }),
      rows.length
        ? link('Aggiungi farmaco', 'nuovo', 'secondary', 'plus')
        : panel(
            heading('Aggiungi il tuo primo farmaco', 'Tieni a portata di mano la confezione e la posologia.'),
            link('Aggiungi farmaco', 'nuovo', 'primary', 'plus'),
          ),
    ];
  }
  const metric = (n, label, symbol) =>
    el(
      'div',
      { class: 'metric' },
      el('span', { class: 'metric-icon' }, icon(symbol, 22)),
      el('strong', {}, n),
      el('span', {}, label),
    );
  const sort = select(
    'ordinamento',
    [
      ['rank', 'Urgenza'],
      ['name', 'Nome'],
      ['days', 'Autonomia'],
      ['deadline', 'Data richiesta'],
    ],
    ctx.sort || 'rank',
  );
  sort.onchange = () => {
    ctx.sort = sort.value;
    ctx.render();
  };
  const key = sort.value;
  rows.sort(
    (a, b) =>
      (key === 'days'
        ? (a.days ?? Infinity) - (b.days ?? Infinity)
        : key === 'deadline'
          ? (a.deadline || '~').localeCompare(b.deadline || '~')
          : key === 'rank'
            ? a.rank - b.rank
            : 0) || a.med.name.localeCompare(b.med.name, 'it'),
  );
  function buttons(r) {
    return actions(
      button('Aggiungi scatole', () => ctx.go('carico', r.med.id), 'secondary', 'plus'),
      button('Dettaglio', () => ctx.go('dettaglio', r.med.id), 'plain'),
    );
  }
  const cards = el(
    'div',
    { class: 'stock-cards' },
    rows.map((r) =>
      el(
        'article',
        { class: 'card' },
        stockBadge(r),
        el('h3', {}, strength(r.med)),
        hint(posology(r.s, r.med.unit)),
        el('p', { class: 'autonomy' }, autonomy(r)),
        stockFacts(r),
        hint('Prescrizione · ' + requestStatus(ctx, r)),
        buttons(r),
      ),
    ),
  );
  const table = el(
    'div',
    { class: 'stock-table stock-list' },
    el(
      'table',
      {},
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          ['Farmaco', 'Scorta', 'Autonomia', 'Prescrizione', 'Azioni'].map((v) =>
            el('th', { scope: 'col' }, v),
          ),
        ),
      ),
      el(
        'tbody',
        {},
        rows.map((r) =>
          el(
            'tr',
            {},
            el(
              'td',
              {},
              button(r.med.name, () => ctx.go('dettaglio', r.med.id), 'name-link'),
              el('small', {}, r.med.strength),
              hint(posology(r.s, r.med.unit)),
            ),
            el(
              'td',
              {},
              stockBadge(r),
              el('small', {}, fmt(r.total) + ' ' + r.med.unit),
              details(
                'Confezioni',
                dl([
                  ['Integre', r.intact],
                  ['In uso', openBox(r)],
                ]),
              ),
            ),
            el(
              'td',
              {},
              el('strong', {}, autonomy(r)),
              details(
                'Date e dosi',
                dl([
                  ['Dosi complete', r.doses ?? '—'],
                  ['Ultima coperta', displayDate(r.last)],
                  ['Prima non coperta', displayDate(r.first)],
                ]),
              ),
            ),
            el(
              'td',
              {},
              el('strong', {}, requestStatus(ctx, r)),
              el('small', {}, 'Limite ' + displayDate(r.deadline)),
            ),
            el('td', {}, buttons(r)),
          ),
        ),
      ),
    ),
  );
  return [
    title(
      'Panoramica',
      'Le tue scorte e le prossime richieste.',
      link('Aggiungi farmaco', 'nuovo', 'primary', 'plus'),
    ),
    overview,
    el(
      'section',
      { class: 'metrics', 'aria-label': 'Riepilogo' },
      metric(rows.length, 'Farmaci attivi', 'pill'),
      metric(urgent.length, 'Da richiedere', 'rx'),
      metric(openIds.size, 'In attesa', 'clock'),
    ),
    el(
      'div',
      { class: 'section-head' },
      heading('Scorte dei farmaci'),
      rows.length ? el('label', { class: 'sort' }, icon('sort', 16), 'Ordina per', sort) : null,
    ),
    rows.length
      ? [cards, table, actions(link('Prepara richiesta', 'ricette', 'secondary', 'rx'))]
      : el(
          'section',
          { class: 'empty-stock' },
          el('img', { src: './assets/icons/stock-shelf.svg', alt: '' }),
          el('h3', {}, 'Aggiungi il tuo primo farmaco'),
          el(
            'p',
            {},
            'Inserisci la posologia e le confezioni disponibili per vedere qui le scorte e i giorni di autonomia.',
          ),
          link('Aggiungi farmaco', 'nuovo', 'primary', 'plus'),
        ),
    el(
      'p',
      { class: 'footnote' },
      icon('shield', 16),
      'Le scorte sono stime basate sulla posologia registrata.',
    ),
  ];
}
