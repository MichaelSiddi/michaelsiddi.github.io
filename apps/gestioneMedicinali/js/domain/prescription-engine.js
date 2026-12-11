import { addDays } from '../utils/dates.js';
import { check, uuid, integer } from '../utils/validation.js';
export const openItem = (i) => !i.closedAt;
export const statusNames = {
  sent: 'Richiesta inviata',
  received: 'Prescrizione ricevuta',
  purchased: 'Acquistato',
  closed: 'Chiusa',
  cancelled: 'Annullata',
};
export function suggestions(rows, items, today, window) {
  const candidates = rows.filter(
    (r) => r.deadline && !items.some((i) => i.medicationId === r.med.id && openItem(i)),
  );
  if (!candidates.some((r) => r.deadline <= today)) return [];
  return candidates.filter((r) => r.deadline <= addDays(today, window)).map((r) => r.med.id);
}
export const greeting = (h) => (h < 18 ? 'Buongiorno' : 'Buonasera');
export const doctor = (s) =>
  [s.doctorGender === 'F' ? 'Dott.ssa' : 'Dott.', s.doctorLastName].filter(Boolean).join(' ');
export function message(settings, hello, selection, remaining, includeIngredient = false) {
  const lines = selection.map(({ med, days, count }) => {
    const parts = [];
    if (count) parts.push(count + ' ' + (count === 1 ? 'scatola' : 'scatole'));
    if (remaining && days != null)
      parts.push('autonomia stimata di ' + days + ' ' + (days === 1 ? 'giorno' : 'giorni'));
    const ingredient = includeIngredient && med.activeIngredient?.trim();
    const name = ingredient ? med.name + ' (' + ingredient + ')' : med.name;
    return '- ' + name + ' ' + med.strength + (parts.length ? ' (' + parts.join(', ') + ')' : '');
  });
  return [
    hello + ' ' + doctor(settings) + ',',
    'avrei bisogno che mi prescrivesse i seguenti farmaci, in quanto li sto terminando:',
    ...lines,
    'Grazie, cordiali saluti',
    [settings.patientFirstName, settings.patientLastName].filter(Boolean).join(' '),
  ]
    .join('\n')
    .trim();
}
export function sendRequest(state, selection, text, now) {
  check(selection.length && text.trim(), 'Seleziona almeno un farmaco e completa il messaggio.');
  const requestId = uuid();
  state.prescriptionRequests.push({
    id: requestId,
    createdAt: now,
    sentAt: now,
    messageSnapshot: text,
    doctorSnapshot: doctor(state.settings),
  });
  for (const { med, days, count } of selection) {
    check(
      state.medications.some((m) => m.id === med.id && m.status === 'active'),
      'Farmaco non più attivo.',
    );
    check(count === null || integer(count, 1), 'Il numero di scatole deve essere intero e positivo.');
    state.prescriptionItems.push({
      id: uuid(),
      requestId,
      medicationId: med.id,
      medicationSnapshot: { name: med.name, strength: med.strength, days },
      requestedPackages: count,
      purchasedPackages: 0,
      status: 'sent',
      receivedAt: null,
      closedAt: null,
      closureReason: '',
    });
  }
}
export function transition(item, action, now, reason = '') {
  check(item && openItem(item), 'La richiesta è già conclusa.');
  if (action === 'received') {
    check(item.status === 'sent', 'Ricezione già registrata.');
    item.receivedAt = now;
  } else {
    check(['purchased', 'closed', 'cancelled'].includes(action));
    item.closedAt = now;
    item.closureReason = reason;
  }
  item.status = action;
}
export function purchased(state, id, medicationId, count, now) {
  const item = state.prescriptionItems.find((i) => i.id === id);
  check(
    item?.medicationId === medicationId && item.status === 'received',
    'Seleziona una prescrizione ricevuta e aperta.',
  );
  item.purchasedPackages += count;
  if (item.requestedPackages && item.purchasedPackages >= item.requestedPackages)
    transition(item, 'purchased', now);
}
