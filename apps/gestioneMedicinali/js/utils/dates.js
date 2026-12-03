const rome = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const today = (now = new Date()) => rome.format(now);
export const hour = (now = new Date()) =>
  Number(
    new Intl.DateTimeFormat('it', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' }).format(now),
  );
export const ordinal = (date) => Date.parse(date + 'T00:00:00Z') / 86400000;
export const civil = (day) => new Date(day * 86400000).toISOString().slice(0, 10);
export const addDays = (date, n) => civil(ordinal(date) + n);
export const weekday = (date) => (((ordinal(date) + 4) % 7) + 7) % 7;
export const displayDate = (date) => (date ? date.split('-').reverse().join('/') : '—');
export function validDate(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(ordinal(value)) &&
    civil(ordinal(value)) === value
  );
}
export function expiration(value) {
  if (!value) return null;
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    const [y, m] = value.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  }
  if (!validDate(value)) throw Error('Indica una scadenza valida, AAAA-MM oppure AAAA-MM-GG.');
  return value;
}
