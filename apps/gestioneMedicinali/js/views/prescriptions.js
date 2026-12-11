import {
  el,
  title,
  heading,
  panel,
  button,
  actions,
  details,
  hint,
  field,
  tick,
  input,
  empty,
  form,
  badge,
  confirmDialog,
} from './ui.js';
import { strength } from './dashboard.js';
import { displayDate, hour, today as romeDay } from '../utils/dates.js';
import {
  suggestions,
  message,
  greeting,
  sendRequest,
  transition,
  statusNames,
  openItem,
} from '../domain/prescription-engine.js';
import { copyText, shareText } from '../services/share-service.js';
import { check, integer } from '../utils/validation.js';
export function prescriptions(ctx) {
  const rows = ctx.rows(),
    items = ctx.state.prescriptionItems,
    settings = ctx.state.settings;
  const auto = suggestions(rows, items, ctx.date, settings.groupingDays);
  const draft = ctx.draft || {
    ids: auto,
    counts: {},
    hello: greeting(hour()),
    remaining: settings.includeRemainingDays,
    includeIngredient: false,
    edited: false,
    text: '',
  };
  draft.ids = draft.ids.filter((id) => rows.some((r) => r.med.id === id));
  const selected = () =>
    rows
      .filter((r) => draft.ids.includes(r.med.id))
      .map((r) => ({ ...r, count: draft.counts[r.med.id] ? Number(draft.counts[r.med.id]) : null }));
  const generate = () => message(settings, draft.hello, selected(), draft.remaining, draft.includeIngredient);
  if (!draft.edited) draft.text = generate();
  const area = el('textarea', { name: 'message', rows: 8, value: draft.text });
  area.oninput = () => {
    ctx.draft = draft;
    draft.edited = true;
    draft.text = area.value;
  };
  async function edit(apply, undo) {
    if (
      draft.edited &&
      !(await confirmDialog(
        'Rigenerare il messaggio?',
        hint('Le modifiche manuali al testo verranno sostituite.'),
        'Rigenera',
      ))
    ) {
      undo();
      return;
    }
    apply();
    ctx.draft = draft;
    draft.edited = false;
    draft.text = generate();
    area.value = draft.text;
  }
  const lines = rows.map((r) => {
    const id = r.med.id,
      duplicate = items.some((i) => i.medicationId === id && openItem(i));
    const cb = tick(strength(r.med), 'farmaco', draft.ids.includes(id)),
      control = cb.querySelector('input');
    const count = input('scatole', draft.counts[id] || '', {
      type: 'number',
      min: 1,
      step: 1,
      placeholder: 'Facoltativo',
      'aria-label': 'Scatole per ' + strength(r.med),
      disabled: !control.checked,
    });
    control.onchange = async () => {
      if (
        control.checked &&
        duplicate &&
        !(await confirmDialog(
          'Richiesta già aperta',
          hint('Includere comunque questo farmaco nella nuova richiesta?'),
          'Includi',
        ))
      ) {
        control.checked = false;
        return;
      }
      await edit(
        () => {
          draft.ids = control.checked ? [...draft.ids, id] : draft.ids.filter((v) => v !== id);
          count.disabled = !control.checked;
        },
        () => (control.checked = !control.checked),
      );
    };
    count.onchange = () =>
      edit(
        () => {
          draft.counts[id] = count.value;
        },
        () => (count.value = draft.counts[id] || ''),
      );
    return el(
      'div',
      { class: 'record' },
      el(
        'div',
        {},
        cb,
        hint(
          duplicate
            ? 'Richiesta già aperta'
            : r.deadline
              ? 'Data limite ' + displayDate(r.deadline)
              : 'Selezione manuale',
        ),
      ),
      ctx.easy
        ? details('Numero di scatole (facoltativo)', field('Scatole', count))
        : field('Scatole', count),
    );
  });
  const hello = input('saluto', draft.hello, { required: true }),
    remain = tick('Includi i giorni di autonomia', 'remaining', draft.remaining);
  const ingredient = tick('Includi il principio attivo', 'includeIngredient', draft.includeIngredient);
  hello.onchange = () =>
    edit(
      () => (draft.hello = hello.value),
      () => (hello.value = draft.hello),
    );
  for (const option of [remain, ingredient]) {
    option.onchange = ({ target }) =>
      edit(
        () => (draft[target.name] = target.checked),
        () => (target.checked = draft[target.name]),
      );
  }
  const composer = form(
    async () => {
      const selection = selected();
      check(
        selection.length && selection.every((r) => r.count === null || integer(r.count, 1)),
        'Seleziona almeno un farmaco e verifica il numero di scatole.',
      );
      await ctx.save(
        (state, now) => {
          sendRequest(state, selection, area.value, now);
        },
        {
          preview: true,
          title: 'Confermare l’invio?',
          description:
            'Conferma di aver già inviato il messaggio al medico.' +
            (selection.some((r) => items.some((i) => openItem(i) && i.medicationId === r.med.id))
              ? ' La selezione comprende farmaci con una richiesta già aperta.'
              : ''),
          after: () => {
            ctx.draft = null;
          },
          route: 'ricette',
        },
      );
    },
    ctx.easy ? 'Ho inviato il messaggio' : 'Conferma invio',
  );
  composer.append(
    heading(
      'Prepara richiesta',
      auto.length
        ? 'Farmaci suggeriti secondo anticipo e raggruppamento.'
        : 'Seleziona i farmaci da richiedere al medico.',
    ),
    ...lines,
    ...(ctx.easy
      ? [details('Personalizza il messaggio', field('Saluto', hello), remain, ingredient)]
      : [field('Saluto', hello), remain, ingredient]),
    field('Messaggio al medico', area),
    ctx.easy
      ? actions(
          navigator.share
            ? button('Condividi messaggio', () => ctx.run(() => shareText(area.value)), 'primary')
            : null,
          button('Copia messaggio', () => copyText(area, ctx.toast)),
        )
      : actions(
          button('Copia', () => copyText(area, ctx.toast)),
          button('Email', () => {
            location.href =
              'mailto:?subject=' +
              encodeURIComponent('Richiesta di prescrizione') +
              '&body=' +
              encodeURIComponent(area.value);
          }),
          button('WhatsApp', () =>
            window.open(
              'https://wa.me/?text=' + encodeURIComponent(area.value),
              '_blank',
              'noopener,noreferrer',
            ),
          ),
          navigator.share ? button('Condividi', () => ctx.run(() => shareText(area.value))) : null,
        ),
  );
  composer.finish();
  function itemRow(i) {
    const req = ctx.state.prescriptionRequests.find((r) => r.id === i.requestId),
      open = openItem(i);
    const change = (action, reason = '') =>
      ctx.run(() =>
        ctx.save(
          (s, now) => {
            transition(
              s.prescriptionItems.find((v) => v.id === i.id),
              action,
              now,
              reason,
            );
          },
          {
            preview: action !== 'received',
            title: 'Conferma ' + statusNames[action].toLowerCase(),
            route: 'ricette',
          },
        ),
      );
    const reason = input('motivo', '', { placeholder: 'Facoltativo' });
    return el(
      'article',
      { class: 'card' },
      el(
        'div',
        { class: 'record' },
        el(
          'div',
          {},
          el('h3', {}, strength(i.medicationSnapshot)),
          hint('Inviata il ' + displayDate(romeDay(new Date(req.sentAt)))),
        ),
        badge(statusNames[i.status], open ? 'info' : 'neutral'),
      ),
      hint('Scatole acquistate ' + i.purchasedPackages + ' / ' + (i.requestedPackages ?? 'quantità libera')),
      details('Messaggio inviato', el('p', { class: 'snapshot' }, req.messageSnapshot)),
      i.closureReason ? hint(i.closureReason) : null,
      open
        ? actions(
            i.status === 'sent'
              ? button('Conferma ricezione', () => change('received'), 'primary')
              : button(
                  'Registra acquisto',
                  () => {
                    ctx.requestItemId = i.id;
                    ctx.go('carico', i.medicationId, true);
                  },
                  'primary',
                ),
          )
        : null,
      open
        ? details(
            'Chiudi o annulla',
            field('Motivazione', reason),
            actions(
              i.status === 'received' && i.purchasedPackages > 0
                ? button('Conferma acquisto e chiudi', () => change('purchased', reason.value))
                : null,
              button('Chiudi richiesta', () => change('closed', reason.value)),
              button('Annulla richiesta', () => change('cancelled', reason.value), 'danger-button'),
            ),
          )
        : null,
    );
  }
  if (ctx.easy) {
    const open = items.filter(openItem);
    return [
      title('Ricette', ''),
      ...(open.length ? [heading('Richieste in corso'), ...open.map(itemRow)] : []),
      rows.length
        ? panel(open.length && !auto.length ? details('Prepara una nuova richiesta', composer) : composer)
        : panel(empty('Nessun farmaco attivo', 'Aggiungi un farmaco dalla Home per chiedere la ricetta.')),
    ];
  }
  return [
    title('Ricette', 'Prepara il messaggio e segui le prescrizioni per ogni farmaco.'),
    rows.length
      ? panel(composer)
      : panel(empty('Nessun farmaco attivo', 'Aggiungi un farmaco per preparare una richiesta.')),
    heading('Richieste aperte'),
    ...items.filter(openItem).map(itemRow),
    items.some(openItem) ? null : panel(empty('Nessuna richiesta aperta')),
    details(
      'Richieste concluse (' + items.filter((i) => !openItem(i)).length + ')',
      items.filter((i) => !openItem(i)).map(itemRow),
    ),
  ];
}
