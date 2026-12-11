import catalog from './aifa-catalog.js';

const names = Object.keys(catalog);
const normalized = (name) => name.trim().replace(/\s+/g, ' ').toUpperCase();

export function catalogIngredient(name) {
  const key = normalized(name);
  return Object.hasOwn(catalog, key) ? catalog[key] : '';
}

export function suggestNames(name) {
  const prefix = normalized(name);
  if (!prefix) return [];
  return names.filter((candidate) => candidate.startsWith(prefix)).slice(0, 20);
}

export function fillMissingIngredients(medications) {
  let changed = false;
  for (const med of medications) {
    if (med.activeIngredient?.trim()) continue;
    const ingredient = catalogIngredient(med.name);
    if (ingredient) {
      med.activeIngredient = ingredient;
      changed = true;
    }
  }
  return changed;
}
