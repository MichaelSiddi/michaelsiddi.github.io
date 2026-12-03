export function check(condition, message = 'Dati incoerenti. Verifica i valori inseriti.') {
  if (!condition) throw Error(message);
}
export const uuid = () => crypto.randomUUID();
export const isUUID = (value) =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
export const integer = (value, min, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && value >= min && value <= max;
export const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;
