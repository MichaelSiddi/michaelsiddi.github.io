export function units(value) {
  const match = /^(-?)(\d+)(?:[.,](\d{1,4}))?$/.exec(String(value));
  if (!match) throw Error('Inserisci una quantità con al massimo quattro decimali.');
  const result = BigInt(match[2]) * 10000n + BigInt((match[3] || '').padEnd(4, '0'));
  return match[1] ? -result : result;
}
export function decimal(n) {
  const abs = n < 0n ? -n : n;
  const fraction = String(abs % 10000n)
    .padStart(4, '0')
    .replace(/0+$/, '');
  return (n < 0n ? '-' : '') + String(abs / 10000n) + (fraction ? '.' + fraction : '');
}
export const fmt = (value) => String(value).replace('.', ',');
export const canonical = (value) => decimal(units(value));

const plurals = new Map([
  ['compressa', 'compresse'], ['capsula', 'capsule'], ['bustina', 'bustine'], ['fiala', 'fiale'],
  ['iniezione', 'iniezioni'], ['goccia', 'gocce'], ['dose', 'dosi'],
]);
export const amount = (quantity, unit) =>
  fmt(quantity) + ' ' + (Number(quantity) === 1 ? unit : plurals.get(unit) ?? unit);
