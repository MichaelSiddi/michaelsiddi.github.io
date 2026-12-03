export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (
      ['value', 'checked', 'disabled', 'selected', 'hidden', 'required', 'multiple', 'open'].includes(k)
    )
      node[k] = v;
    else node.setAttribute(k === 'className' ? 'class' : k, String(v));
  }
  node.append(...children.flat(Infinity).filter((v) => v != null && v !== false));
  return node;
}
const paths = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z',
  pill: 'M8 20a5.7 5.7 0 0 1-4-9.7l7-7a5.7 5.7 0 0 1 8 8l-7 7A5.6 5.6 0 0 1 8 20zm-.5-13 8 8',
  rx: 'M7 3h8l4 4v14H5V3h2zm7 0v5h5M8 12h8m-8 4h6',
  history: 'M3 11a9 9 0 1 1 2.5 7M3 5v6h6m3-4v5l3 2',
  settings: 'M4 6h7m5 0h4M4 12h2m5 0h9M4 18h10m5 0h1M11 3v6m-5 0v6m8 0v6',
  box: 'm3 7 9-4 9 4v11l-9 4-9-4V7zm0 0 9 4 9-4m-9 4v11M7 5l9 4',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zm-9-5v5l3 2',
  calendar: 'M4 5h16v16H4zm0 5h16M8 3v4m8-4v4',
  shield: 'm12 2 8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6zm-4 10 3 3 5-6',
  plus: 'M12 5v14M5 12h14',
  check: 'm4 12 5 5L20 6',
  layers: 'm3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',
  alert: 'm12 3 10 18H2zM12 9v5m0 2v1',
  sort: 'M4 6h16M4 12h11M4 18h6',
  document: 'M5 3h10l4 4v14H5zm9 0v5h5M8 13h8m-8 4h5',
};
export function icon(name, size = 20) {
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg'),
    p = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.65,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(k, v);
  p.setAttribute('d', paths[name] || paths.box);
  svg.append(p);
  return svg;
}
export const button = (label, action, style = 'secondary', symbol) =>
  el('button', { type: 'button', class: style, onclick: action }, symbol ? icon(symbol, 18) : null, label);
export const link = (label, route, style = 'secondary', symbol) =>
  el('a', { href: '#' + route, class: style }, symbol ? icon(symbol, 18) : null, label);
export const actions = (...children) => el('div', { class: 'actions' }, children);
export const panel = (...children) => el('section', { class: 'panel' }, children);
export const title = (name, sub, ...tools) =>
  el(
    'div',
    { class: 'page-title' },
    el('div', {}, el('h1', {}, name), sub ? el('p', {}, sub) : null),
    tools.length ? actions(...tools) : null,
  );
export const heading = (name, sub) =>
  el('div', { class: 'section-title' }, el('h2', {}, name), sub ? el('p', {}, sub) : null);
export const hint = (text) => el('p', { class: 'hint' }, text);
export const badge = (text, color = 'neutral') => el('span', { class: 'badge ' + color }, text);
export const field = (label, control) => el('label', { class: 'field' }, el('span', {}, label), control);
export const input = (name, value = '', attrs = {}) =>
  el('input', { type: 'text', name, value, inputmode: attrs.type === 'number' ? 'numeric' : undefined, ...attrs });
export const number = (name, value, min = 1, max) =>
  input(name, value, { type: 'number', step: 1, min, max, required: true });
export const qty = (name, value, req = true) => input(name, value, { inputmode: 'decimal', required: req });
export const dateInput = (name, value, max) => input(name, value, { type: 'date', required: true, max });
export const select = (name, options, value) =>
  el(
    'select',
    { name },
    options.map(([v, label]) => el('option', { value: v, selected: String(v) === String(value) }, label)),
  );
export const tick = (label, name, checked = false) =>
  el('label', { class: 'tick' }, el('input', { type: 'checkbox', name, checked }), label);
export const grid = (...children) => el('div', { class: 'fields' }, children);
export const formSection = (name, ...children) => el('fieldset', {}, el('legend', {}, name), children);
export function form(action, label = 'Salva') {
  const error = el('p', { class: 'error', role: 'alert', hidden: true, tabindex: -1 });
  const f = el('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      const submit = e.submitter;
      if (submit) submit.disabled = true;
      try {
        error.hidden = true;
        await action(f, new FormData(f));
      } catch (ex) {
        error.textContent = ex.message;
        error.hidden = false;
        error.focus();
      } finally {
        if (submit) submit.disabled = false;
      }
    },
  });
  f.finish = (...others) =>
    f.append(error, actions(el('button', { type: 'submit', class: 'primary' }, label), others));
  return f;
}
export function confirmDialog(label, content, confirm = 'Conferma') {
  return new Promise((resolve) => {
    const dlg = el(
      'dialog',
      { 'aria-label': label },
      el(
        'div',
        { class: 'dialog-body' },
        el('h2', {}, label),
        content,
        actions(
          button('Annulla', () => dlg.close()),
          button(confirm, () => dlg.close('yes'), 'primary'),
        ),
      ),
    );
    dlg.addEventListener(
      'close',
      () => {
        resolve(dlg.returnValue === 'yes');
        dlg.remove();
      },
      { once: true },
    );
    document.body.append(dlg);
    dlg.showModal();
  });
}
export const details = (title, ...body) => el('details', {}, el('summary', {}, title), body);
export const dl = (pairs) =>
  el(
    'dl',
    { class: 'facts' },
    pairs.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))),
  );
export const empty = (text, description) =>
  el(
    'div',
    { class: 'small-empty' },
    icon('layers', 26),
    el('strong', {}, text),
    description ? hint(description) : null,
  );
