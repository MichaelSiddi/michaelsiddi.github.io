import {
  el,
  icon,
  title,
  button,
  link,
  heading,
  actions,
  badge,
  details,
  select,
  hint,
  input,
  number,
  qty,
  dateInput,
  field,
  tick,
  grid,
  form,
  formSection,
  empty,
  panel,
} from './ui.js';
import { createMedication, profile, setSchedule, addBoxes, stockAction } from '../data/repositories.js';
import { catalogIngredient, suggestNames } from '../data/medication-catalog.js';
import { frequencies, posology, weekNames } from '../domain/schedule-engine.js';
import { openItem } from '../domain/prescription-engine.js';
import { amount, fmt, decimal } from '../utils/quantities.js';
import { check } from '../utils/validation.js';
import { displayDate } from '../utils/dates.js';
import { stockBadge, strength } from './dashboard.js';

export function medications(ctx) {
  const archived = ctx.archived || false;
  const list = ctx.state.medications
    .filter((m) => (m.status === 'archived') === archived)
    .sort((a, b) => a.name.localeCompare(b.name, 'it'));
  function tab(label, value) {
    const b = button(label, () => {
      ctx.archived = value;
      ctx.render();
    });
    b.setAttribute('aria-pressed', String(archived === value));
    return b;
  }
  return [
    title(
      'Farmaci',
      'Anagrafica, posologie e confezioni.',
      link('Aggiungi farmaco', 'nuovo', 'primary', 'plus'),
    ),
    el('div', { class: 'tabs' }, tab('Attivi', false), tab('Archiviati', true)),
    panel(
      heading(archived ? 'Farmaci archiviati' : 'Farmaci attivi'),
      ...list.map((m) =>
        el(
          'div',
          { class: 'record' },
          el(
            'div',
            { class: 'identity' },
            el('span', { class: 'emblem' }, icon('pill')),
            el('div', {}, el('strong', {}, strength(m)), hint(posology(ctx.summary(m).s, m.unit))),
          ),
          actions(
            archived ? badge('Archiviato') : stockBadge(ctx.summary(m)),
            button('Dettaglio', () => ctx.go('dettaglio', m.id)),
          ),
        ),
      ),
      !list.length ? empty(archived ? 'Nessun farmaco archiviato' : 'Nessun farmaco attivo') : null,
    ),
  ];
}
function scheduleFields(s, date) {
  const frequency = select('frequencyType', Object.entries(frequencies), s?.frequencyType || 'daily');
  const interval = number('interval', s?.interval || 1),
    block = field('Intervallo (N)', interval);
  const days = el(
    'div',
    {},
    el('strong', {}, 'Giorni della settimana'),
    actions(
      [1, 2, 3, 4, 5, 6, 0].map((i) => {
        const f = tick(weekNames[i], 'weekday', s?.weekdays.includes(i));
        f.querySelector('input').value = String(i);
        return f;
      }),
    ),
  );
  const update = () => {
    block.hidden = !['every_n_days', 'every_n_weeks'].includes(frequency.value);
    interval.disabled = block.hidden;
    days.hidden = frequency.value !== 'weekdays';
  };
  frequency.onchange = update;
  update();
  return [
    grid(
      field('Decorrenza', dateInput('start', date)),
      field('Quantità per ricorrenza', qty('quantity', s ? fmt(s.quantity) : '1')),
      field('Frequenza', frequency),
      block,
    ),
    days,
  ];
}
const scheduleData = (d) => ({
  quantity: d.get('quantity'),
  frequencyType: d.get('frequencyType'),
  interval: Number(d.get('interval') || 1),
  weekdays: d.getAll('weekday').map(Number),
});
const required = { required: true };
const unitsList = ['compressa', 'capsula', 'bustina', 'fiala', 'iniezione', 'goccia', 'ml', 'dose'];
export function medicationForm(ctx, mode) {
  const med = mode === 'nuovo' ? null : ctx.med(),
    s = med ? ctx.summary(med).s : null,
    initial = !med,
    reactivate = mode === 'riattiva';
  const unit = select(
    'unit',
    [...unitsList, 'Personalizzata'].map((u) => [u, u]),
    med ? (unitsList.includes(med.unit) ? med.unit : 'Personalizzata') : 'compressa',
  );
  const custom = field('Unità personalizzata', input('customUnit', med?.unit || '', required));
  unit.onchange = () => {
    custom.hidden = unit.value !== 'Personalizzata';
    custom.querySelector('input').disabled = custom.hidden;
  };
  unit.onchange();
  const baseline = dateInput('baselineDate', ctx.date, ctx.date);
  const boxMode = select(
    'stockMode',
    [
      ['simple', 'Semplificata'],
      ['detail', 'Dettagliata'],
    ],
    'simple',
  );
  const simple = grid(
    field('Numero di scatole', number('count', 0, 0, 10000)),
    field('Unità già consumate della scatola in uso', qty('consumed', '0')),
  );
  const boxList = el('div', { class: 'stack' });
  function boxRow() {
    const row = el(
      'div',
      { class: 'card' },
      grid(
        field('Capacità', qty('boxCapacity', f.elements.defaultPackageSize.value)),
        field('Residuo', qty('boxResidual', f.elements.defaultPackageSize.value)),
        field('Data di acquisto', dateInput('boxDate', baseline.value, baseline.value)),
        field('Scadenza (facoltativa)', input('boxExpiry', '', { placeholder: 'AAAA-MM o AAAA-MM-GG' })),
      ),
      button('Rimuovi riga', () => row.remove(), 'plain'),
    );
    boxList.append(row);
  }
  const detailed = el('div', {}, boxList, button('Aggiungi confezione', boxRow, 'secondary', 'plus'));
  const disable = (node, off) => {
    node.hidden = off;
    node.querySelectorAll('input,select').forEach((n) => (n.disabled = off));
  };
  boxMode.onchange = () => {
    disable(simple, boxMode.value !== 'simple');
    disable(detailed, boxMode.value !== 'detail');
  };
  boxMode.onchange();
  const sched = formSection(reactivate ? 'Nuova posologia' : 'Posologia', ...scheduleFields(s, ctx.date));
  const change = tick('Registra una nuova versione della posologia', 'newSchedule');
  if (mode === 'modifica') {
    sched.hidden = true;
    sched.disabled = true;
    change.onchange = (e) => {
      sched.hidden = !e.target.checked;
      sched.disabled = sched.hidden;
    };
  }
  const f = form(async (_, d) => {
    const data = {
      name: d.get('name'),
      activeIngredient: d.get('activeIngredient'),
      strength: d.get('strength'),
      unit: unit.value === 'Personalizzata' ? d.get('customUnit') : unit.value,
      defaultPackageSize: d.get('defaultPackageSize'),
      notes: d.get('notes'),
      schedule: scheduleData(d),
      start: d.get('start'),
      baselineDate: baseline.value,
      count: Number(d.get('count')),
      consumed: d.get('consumed'),
      accountToday: d.has('accountToday'),
    };
    if (initial && boxMode.value === 'detail')
      data.boxes = d.getAll('boxCapacity').map((capacity, i) => ({
        capacity,
        count: 1,
        residual: d.getAll('boxResidual')[i],
        purchaseDate: d.getAll('boxDate')[i],
        expirationDate: d.getAll('boxExpiry')[i],
      }));
    await ctx.save(
      (state, now) => {
        if (initial) return createMedication(state, data, ctx.date, now).id;
        const m = state.medications.find((v) => v.id === med.id);
        if (reactivate) {
          const lastEnd = state.schedules
            .filter((v) => v.medicationId === m.id && !v.replaced && v.validTo)
            .map((v) => v.validTo)
            .sort()
            .at(-1);
          check(
            m.status === 'archived' && (!lastEnd || data.start >= lastEnd),
            'La riattivazione deve seguire la fine della terapia precedente.',
          );
        } else Object.assign(m, profile(data));
        if (reactivate || d.has('newSchedule')) setSchedule(state, m, data.schedule, data.start);
        m.updatedAt = now;
        return m.id;
      },
      {
        preview: true,
        from: initial ? undefined : data.start || ctx.date,
        title: reactivate ? 'Conferma scorte e riattivazione' : 'Riepilogo del farmaco',
        description: reactivate
          ? 'Conferma che le confezioni e i residui indicati corrispondono alle scorte presenti.'
          : 'Verifica i dati prima del salvataggio.',
        route: ctx.easy ? 'home' : 'dettaglio',
      },
    );
  }, 'Verifica riepilogo');
  if (!reactivate) {
    const name = input('name', med?.name, {
      required: true, list: 'aifa-names', autocomplete: 'off', placeholder: 'Cerca nel catalogo AIFA',
    });
    const names = el('datalist', { id: 'aifa-names' });
    const ingredient = input('activeIngredient', med?.activeIngredient);
    let automatic = !ingredient.value || ingredient.value === catalogIngredient(name.value);
    ingredient.oninput = () => {
      automatic = !ingredient.value.trim();
    };
    name.oninput = () => {
      names.replaceChildren(...suggestNames(name.value).map((value) => el('option', { value })));
      if (automatic) ingredient.value = catalogIngredient(name.value);
    };
    f.append(
      formSection(
        'Anagrafica',
        grid(
          field('Nome del farmaco', name),
          field('Principio attivo (facoltativo)', ingredient),
          field('Dosaggio', input('strength', med?.strength, { required: true, placeholder: 'Es. 500 mg' })),
          field('Unità di consumo', unit),
          custom,
          field('Unità per scatola', qty('defaultPackageSize', med ? fmt(med.defaultPackageSize) : '28')),
        ),
        names,
        ctx.easy
          ? null
          : field('Note (facoltative)', el('textarea', { name: 'notes', value: med?.notes || '' })),
      ),
    );
  }
  if (mode === 'modifica' && med.status === 'active') f.append(change);
  f.append(sched);
  if (initial) {
    baseline.onchange = () => {
      const start = f.elements.start;
      if (start.value === ctx.date) start.value = baseline.value;
    };
    f.append(
      formSection(
        'Scorte iniziali',
        ctx.easy
          ? hint('Scorte presenti oggi, ' + displayDate(ctx.date) + '.')
          : grid(field('Data della rilevazione', baseline), field('Modalità', boxMode)),
        simple,
        detailed,
        hint('Indica il residuo prima del consumo programmato del giorno di rilevazione.'),
        tick('Registra il consumo programmato di oggi come già effettuato', 'accountToday'),
      ),
    );
  }
  f.finish(link('Annulla', ctx.easy ? 'home' : med ? 'dettaglio' : 'farmaci', 'plain'));
  return [
    title(
      initial ? 'Aggiungi farmaco' : reactivate ? 'Riattiva terapia' : 'Modifica farmaco',
      med ? strength(med) : 'Registra la posologia e le scorte di partenza.',
    ),
    f,
  ];
}
export function stockForm(ctx, load) {
  const med = ctx.med(),
    r = ctx.summary(med);
  const date = dateInput('date', ctx.date, ctx.date),
    type = select(
      'type',
      [
        ['adjust', 'Rettifica positiva o negativa'],
        ['correction', 'Correggi / registra un consumo programmato'],
        ['manual', 'Consumo al bisogno'],
        ['remove', 'Rimuovi una scatola'],
      ],
      'adjust',
    );
  const pack = select(
    'packageId',
    r.boxes
      .sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate) || a.id.localeCompare(b.id))
      .map((b, i) => [
        b.id,
        'Scatola ' +
          b.id.slice(0, 8) +
          (b.removed ? ' (rimossa)' : '') +
          ' · ' +
          fmt(decimal(b.balance)) +
          '/' +
          fmt(b.capacity) +
          ' · ' +
          displayDate(b.purchaseDate),
      ]),
  );
  const boxField = field('Confezione', pack),
    quantity = qty('quantity', '1'),
    qField = field('Quantità', quantity),
    phase = tick('Rettifica dopo il consumo programmato', 'post');
  type.onchange = () => {
    boxField.hidden = !['remove', 'adjust'].includes(type.value);
    qField.hidden = type.value === 'remove';
    quantity.disabled = qField.hidden;
    phase.hidden = type.value !== 'adjust';
  };
  type.onchange();
  const f = form(
    async (_, d) => {
      const data = Object.fromEntries(d);
      data.count = Number(data.count);
      if (ctx.easy && !load) data.type = 'manual';
      await ctx.save(
        (state, now) => {
          const m = state.medications.find((v) => v.id === med.id);
          if (load) addBoxes(state, m, { ...data, purchaseDate: data.date }, ctx.date, now);
          else stockAction(state, m, data, ctx.date, now);
          return m.id;
        },
        {
          from: data.date,
          preview: data.date < ctx.date || data.type === 'remove',
          title: 'Anteprima del ricalcolo',
          route: ctx.easy ? (data.requestItemId ? 'ricette' : 'home') : 'dettaglio',
        },
      );
    },
    ctx.easy ? (load ? 'Salva scatole' : 'Salva consumo') : load ? 'Registra carico' : 'Registra operazione',
  );
  const items = ctx.state.prescriptionItems.filter(
    (i) => i.medicationId === med.id && openItem(i) && i.status === 'received',
  );
  const when = field(load ? 'Data di acquisto' : 'Data effettiva', date);
  const note = field('Nota (facoltativa)', el('textarea', { name: 'note' }));
  if (load) {
    const count = field('Numero di scatole', number('count', 1, 1, 10000));
    const capacity = field('Capacità per scatola', qty('capacity', fmt(med.defaultPackageSize)));
    const expiry = field(
      'Scadenza (facoltativa)',
      input('expirationDate', '', { placeholder: 'AAAA-MM o AAAA-MM-GG' }),
    );
    const request = field(
      'Associa a prescrizione',
      select(
        'requestItemId',
        [
          ['', 'Nessuna'],
          ...items.map((i) => [
            i.id,
            displayDate(i.receivedAt.slice(0, 10)) +
              ' · ' +
              i.purchasedPackages +
              '/' +
              (i.requestedPackages ?? '—') +
              ' scatole',
          ]),
        ],
        ctx.requestItemId,
      ),
    );
    f.append(
      formSection(
        'Nuove confezioni',
        ...(ctx.easy
          ? [
              count,
              hint('Formato abituale della scatola: ' + amount(med.defaultPackageSize, med.unit) + '.'),
              items.length ? request : null,
              details('Data, formato e scadenza', grid(when, capacity, expiry), note),
            ]
          : [grid(when, count, capacity, expiry, request), note]),
      ),
    );
  } else {
    f.append(
      ctx.easy
        ? formSection('Consumo al bisogno', field('Quantità utilizzata (' + med.unit + ')', quantity), when)
        : formSection(
            'Movimento di scorta',
            grid(when, field('Operazione', type), boxField, qField),
            phase,
            note,
          ),
    );
  }
  f.finish(link('Annulla', ctx.easy ? 'home' : 'dettaglio', 'plain'));
  return [
    title(load ? 'Aggiungi scatole' : ctx.easy ? 'Registra consumo' : 'Rettifica e consumi', strength(med)),
    f,
  ];
}
