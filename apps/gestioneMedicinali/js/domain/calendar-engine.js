import { addDays, weekday } from '../utils/dates.js';
const easters = new Map();
export function easterMonday(y) {
  if (!easters.has(y)) {
    const a = y % 19,
      b = Math.floor(y / 100),
      c = y % 100,
      d = Math.floor(b / 4),
      e = b % 4;
    const g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4),
      k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7,
      m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    const sunday = [y, Math.floor(n / 31), (n % 31) + 1].map((v) => String(v).padStart(2, '0')).join('-');
    easters.set(y, addDays(sunday, 1));
  }
  return easters.get(y);
}
const holidays = new Set([
  '01-01',
  '01-06',
  '04-25',
  '05-01',
  '06-02',
  '08-15',
  '11-01',
  '12-08',
  '12-25',
  '12-26',
]);
export function businessDay(d) {
  const md = d.slice(5),
    y = Number(d.slice(0, 4));
  return (
    ![0, 6].includes(weekday(d)) &&
    !holidays.has(md) &&
    !(md === '10-04' && y >= 2026) &&
    d !== easterMonday(y)
  );
}
export function deadline(d, count) {
  while (count > 0) {
    d = addDays(d, -1);
    if (businessDay(d)) count--;
  }
  return d;
}
