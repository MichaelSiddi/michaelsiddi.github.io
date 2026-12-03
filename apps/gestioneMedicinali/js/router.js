export const routes = {
  home: ['Home', 'home'],
  farmaci: ['Farmaci', 'pill'],
  ricette: ['Ricette', 'rx'],
  storico: ['Storico', 'history'],
  impostazioni: ['Impostazioni', 'settings'],
};
export const route = () => {
  const key = location.hash.slice(1);
  return Object.hasOwn(routes, key) ||
    ['nuovo', 'dettaglio', 'modifica', 'carico', 'rettifica', 'riattiva'].includes(key)
    ? key
    : 'home';
};
export const section = (key) => (Object.hasOwn(routes, key) ? key : 'farmaci');
