import { ordinal, weekday } from '../utils/dates.js';
import { fmt } from '../utils/quantities.js';
export const frequencies = {
  daily: 'Ogni giorno',
  every_n_days: 'Ogni N giorni',
  weekly: 'Ogni settimana',
  every_n_weeks: 'Ogni N settimane',
  weekdays: 'Giorni selezionati',
  as_needed: 'Al bisogno',
};
export const weekNames = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
export const activeOn = (s, d) => !s.replaced && s.validFrom <= d && (!s.validTo || d < s.validTo);
export const scheduleOn = (schedules, d) => schedules.find((s) => activeOn(s, d));
export function due(s, d) {
  if (!s || !activeOn(s, d) || s.frequencyType === 'as_needed') return false;
  if (s.frequencyType === 'weekdays') return s.weekdays.includes(weekday(d));
  const period = { daily: 1, weekly: 7, every_n_days: s.interval, every_n_weeks: s.interval * 7 }[
    s.frequencyType
  ];
  return (ordinal(d) - ordinal(s.anchorDate)) % period === 0;
}
export function posology(s, unit) {
  if (!s) return 'Terapia sospesa';
  const frequency =
    s.frequencyType === 'weekdays'
      ? s.weekdays.map((i) => weekNames[i]).join(', ')
      : frequencies[s.frequencyType].replace(' N ', ' ' + s.interval + ' ').toLowerCase();
  return fmt(s.quantity) + ' ' + unit + ' · ' + frequency;
}
