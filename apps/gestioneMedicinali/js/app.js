import { transaction } from './data/database.js';
import { reconcile, refreshMedication } from './data/repositories.js';
import { today, displayDate } from './utils/dates.js';
import { amount, fmt, decimal } from './utils/quantities.js';
import { summary } from './domain/stock-engine.js';
import { posology } from './domain/schedule-engine.js';
import { section, route, routes } from './router.js';
import { el, icon, button, hint, dl, details, confirmDialog } from './views/ui.js';
import { dashboard } from './views/dashboard.js';
import { medications, medicationForm, stockForm } from './views/medications.js';
import { medicationDetail } from './views/medication-detail.js';
import { prescriptions } from './views/prescriptions.js';
import { history } from './views/history.js';
import { settings } from './views/settings.js';

const main = document.querySelector('main'),
  notices = document.querySelector('#notice');
const channel =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('GestioneMedicinali.' + new URL('../', import.meta.url).pathname)
    : null;
const media = matchMedia('(prefers-color-scheme: dark)');
let toastTimer,
  dirty = false,
  cache = new Map(),
  savedRevision;
async function requestPersistentStorage() {
  try {
    const storage = navigator.storage;
    const key = 'gestionemedicinali.persistenceRequested';
    if (!storage?.persist || sessionStorage.getItem(key) || (await storage.persisted?.())) return;
    sessionStorage.setItem(key, '1');
    await storage.persist();
  } catch {
    // Saving to IndexedDB also works when the browser declines the persistence request.
  }
}
const ctx = {
  storageReady: requestPersistentStorage(),
  date: today(),
  state: null,
  sort: 'rank',
  get easy() {
    return ctx.state.settings.mode === 'easy';
  },
  med() {
    return ctx.state.medications.find(
      (m) =>
        m.id ===
        (sessionStorage.getItem('gestionemedicinali.selection') ??
          sessionStorage.getItem('medstock.selection')),
    );
  },
  summary(m) {
    if (!cache.has(m.id)) cache.set(m.id, summary(ctx.state, m, ctx.date));
    return cache.get(m.id);
  },
  rows() {
    return ctx.state.medications.filter((m) => m.status === 'active').map((m) => ctx.summary(m));
  },
  go(key, id, keepRequest = false) {
    if (id) sessionStorage.setItem('gestionemedicinali.selection', id);
    if (!keepRequest) ctx.requestItemId = null;
    if (route() === key) render();
    else location.hash = key;
  },
  render,
  toast(text) {
    const n = document.querySelector('#toast');
    n.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (n.textContent = ''), 3600);
  },
  async run(fn) {
    try {
      await fn();
    } catch (e) {
      notice(friendly(e), 'error');
    }
  },
  async save(change, options = {}) {
    const expected = options.expectedRevision ?? savedRevision,
      day = today(),
      now = new Date().toISOString(),
      latest = await reconcile(day, now);
    if (latest.metadata.revision !== expected || day !== ctx.date)
      throw Error('L’archivio è cambiato. Ricarica la vista per verificare i dati prima di salvare.');
    const next = structuredClone(latest),
      id = change(next, now),
      med = next.medications.find((m) => m.id === id);
    if (med) refreshMedication(next, med, day, now, options.from);
    if (options.preview) {
      const content = el('div', { class: 'stack' }, options.description ? hint(options.description) : null);
      if (med) {
        const r = summary(next, med, day),
          old = latest.medications.find((m) => m.id === id),
          before = old ? summary(latest, old, day) : null;
        const past = new Map(
          latest.occurrences.filter((o) => o.medicationId === id && !o.supersededAt).map((o) => [o.id, o]),
        );
        const changes = [];
        for (const o of next.occurrences.filter((o) => o.medicationId === id && !o.supersededAt)) {
          const prior = past.get(o.id);
          if (!prior || ['targetQuantity', 'coveredQuantity', 'deficit'].some((k) => prior[k] !== o[k])) {
            changes.push(
              displayDate(o.date) +
                ' · coperto ' +
                fmt(prior?.coveredQuantity ?? '0') +
                ' → ' +
                fmt(o.coveredQuantity) +
                ', deficit ' +
                fmt(prior?.deficit ?? '0') +
                ' → ' +
                fmt(o.deficit),
            );
          }
          past.delete(o.id);
        }
        for (const o of past.values()) changes.push(displayDate(o.date) + ' · ricorrenza rimossa');
        const therapy = next.schedules
          .filter((s) => s.medicationId === id && !s.replaced && (!s.validTo || s.validTo > day))
          .sort((a, b) => a.validFrom.localeCompare(b.validFrom));
        const facts = dl([
          ['Rilevazione iniziale', displayDate(med.baselineDate)],
          ['Scorta precedente', before ? fmt(before.total) + ' ' + med.unit : '—'],
          ['Nuova scorta', fmt(r.total) + ' ' + med.unit],
          ['Confezioni integre', r.intact],
          ['Ricorrenze ricalcolate', changes.length],
          ['Prima dose non coperta', displayDate(r.first)],
        ]);
        content.append(
          el('strong', {}, med.name + ' ' + med.strength),
          med.activeIngredient ? hint('Principio attivo: ' + med.activeIngredient) : null,
          ...therapy.map((s) =>
            hint(
              posology(s, med.unit) +
                ' · dal ' +
                displayDate(s.anchorDate) +
                (s.validTo ? ' fino al ' + displayDate(s.validTo) + ' escluso' : ''),
            ),
          ),
          ...(ctx.easy && !old
            ? [
                el('p', {}, 'Scorta stimata: ' + amount(r.total, med.unit)),
                details('Dettagli della scorta', facts),
              ]
            : [facts]),
        );
        if (changes.length)
          content.append(
            details(
              'Differenze per data',
              changes.map((line) => hint(line)),
            ),
          );
        if (r.boxes.length)
          content.append(
            details(
              'Residui per confezione',
              r.boxes.map((b) =>
                hint(
                  'Scatola ' +
                    b.id.slice(0, 8) +
                    ' · ' +
                    fmt(decimal(b.balance)) +
                    ' / ' +
                    fmt(b.capacity) +
                    ' ' +
                    med.unit +
                    ' · scadenza ' +
                    displayDate(b.expirationDate),
                ),
              ),
            ),
          );
      }
      if (!(await confirmDialog(options.title || 'Conferma operazione', content))) return false;
    }
    const result = await transaction((state) => {
      if (state.metadata.revision !== latest.metadata.revision || today() !== day)
        throw Error('L’archivio è cambiato durante la conferma. Ricarica la vista e riprova.');
      Object.assign(state, next);
    });
    accept(result, day);
    options.after?.();
    dirty = false;
    notices.querySelector('[data-id="stale"]')?.remove();
    ctx.go(options.route || route(), id);
    ctx.toast('Modifiche salvate.');
    channel?.postMessage('saved');
    return true;
  },
};
function friendly(e) {
  return e instanceof DOMException
    ? 'Operazione non riuscita. Verifica lo spazio disponibile e i permessi del browser.'
    : e.message || 'Operazione non riuscita.';
}
function notice(text, id, action) {
  notices.querySelector('[data-id="' + id + '"]')?.remove();
  notices.append(el('div', { 'data-id': id, class: 'notice', role: 'alert' }, text, action));
}
function theme() {
  const dark = ctx.state.settings.theme === 'system' ? media.matches : ctx.state.settings.theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = dark ? '#10171B' : '#F5F7F8';
}
function accept(state, date) {
  ctx.state = state;
  ctx.date = date;
  cache = new Map();
  theme();
}
const views = {
  home: dashboard,
  farmaci: medications,
  ricette: prescriptions,
  storico: history,
  impostazioni: settings,
  dettaglio: medicationDetail,
  nuovo: (c) => medicationForm(c, 'nuovo'),
  modifica: (c) => medicationForm(c, 'modifica'),
  riattiva: (c) => medicationForm(c, 'riattiva'),
  carico: (c) => stockForm(c, true),
  rettifica: (c) => stockForm(c, false),
};
function render() {
  if (!ctx.state) return;
  let key = route();
  const easyPages = ['home', 'ricette', 'impostazioni', 'nuovo', 'carico', 'rettifica'];
  if (
    ctx.easy &&
    (!easyPages.includes(key) ||
      (key === 'rettifica' && (!ctx.med() || ctx.summary(ctx.med()).s?.frequencyType !== 'as_needed')))
  ) {
    location.replace('#home');
    return;
  }
  if (!Object.hasOwn(routes, key) && key !== 'nuovo' && !ctx.med()) {
    ctx.go(ctx.easy ? 'home' : 'farmaci');
    return;
  }
  document.body.classList.toggle('easy', ctx.easy);
  const parent = ctx.easy && !Object.hasOwn(routes, key) ? 'home' : section(key),
    [label, symbol] = routes[parent];
  savedRevision = ctx.state.metadata.revision;
  dirty = false;
  for (const a of document.querySelectorAll('nav a')) {
    a.hidden = ctx.easy && !easyPages.includes(a.hash.slice(1));
    if (a.hash === '#' + parent) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.querySelector('#crumb').replaceChildren(icon(symbol, 17), label);
  document.querySelector('#today').replaceChildren(icon('calendar', 17), displayDate(ctx.date));
  main.replaceChildren(
    ...views[key](ctx)
      .flat(Infinity)
      .filter((v) => v != null),
  );
  document.title = (main.querySelector('h1')?.textContent || label) + ' · GestioneMedicinali';
}
async function refresh(force = false) {
  const date = today(),
    state = await reconcile(date, new Date().toISOString());
  if (!force && ctx.state?.metadata.revision === state.metadata.revision && ctx.date === date) return;
  if (!force && dirty) {
    notice(
      'I dati sono cambiati. Ricarica la vista per aggiornare il modulo.',
      'stale',
      button('Ricarica vista', () => ctx.run(() => refresh(true))),
    );
    return;
  }
  if (force) notices.querySelector('[data-id="stale"]')?.remove();
  accept(state, date);
  render();
}
for (const [key, [label, symbol]] of Object.entries(routes))
  document.querySelector('nav').append(el('a', { href: '#' + key }, icon(symbol), label));
document.querySelector('#local-icon').append(icon('shield', 22));
document.querySelector('.skip').onclick = (e) => {
  e.preventDefault();
  main.focus();
};
main.addEventListener('input', () => (dirty = true));
window.addEventListener('hashchange', () =>
  ctx.run(async () => {
    await refresh(true);
    main.focus();
    window.scrollTo(0, 0);
  }),
);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) ctx.run(() => refresh());
});
channel?.addEventListener('message', () => ctx.run(() => refresh()));
setInterval(() => {
  if (today() !== ctx.date) ctx.run(() => refresh());
}, 15000);
media.addEventListener('change', () => ctx.state && theme());
ctx.run(() => refresh(true));
if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      function offer() {
        if (!reg.waiting || !navigator.serviceWorker.controller) return;
        notice(
          'Aggiornamento disponibile. Salva le modifiche prima di ricaricare.',
          'update',
          button('Aggiorna', async () => {
            if (
              dirty &&
              !(await confirmDialog(
                'Ricaricare la pagina?',
                hint('Le modifiche al modulo non salvate andranno perse.'),
                'Ricarica',
              ))
            )
              return;
            navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
              once: true,
            });
            reg.waiting?.postMessage('activate');
          }),
        );
      }
      offer();
      reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', offer));
    })
    .catch(() =>
      notice('Installazione offline non riuscita. Riapri con una connessione disponibile.', 'offline'),
    );
}
