import { emptyState, version, upgrade, collections } from './migrations.js';
let connection;
async function databaseName() {
  const path = new URL('../../', import.meta.url).pathname;
  const legacy = 'MedStock.personale.' + path;
  // Reopen the original archive in place so older tabs and the renamed app share transactions.
  if (!indexedDB.databases || (await indexedDB.databases()).some((db) => db.name === legacy)) return legacy;
  return 'GestioneMedicinali.personale.' + path;
}
function database() {
  if (!connection)
    connection = databaseName()
      .then(
        (name) =>
          new Promise((resolve, reject) => {
            const req = indexedDB.open(name, version);
            req.onupgradeneeded = (e) => upgrade(req.result, e.oldVersion);
            req.onsuccess = () => {
              const db = req.result;
              db.onversionchange = () => {
                db.close();
                connection = null;
              };
              resolve(db);
            };
            req.onerror = () => {
              connection = null;
              reject(req.error);
            };
            req.onblocked = () => reject(Error('Chiudi le altre schede GestioneMedicinali e ricarica.'));
          }),
      )
      .catch((error) => {
        connection = null;
        throw error;
      });
  return connection;
}
// All reads and writes of a command share one transaction, including the optimistic revision check.
export async function transaction(change) {
  const db = await database(),
    keys = [...collections, 'settings', 'metadata'];
  return new Promise((resolve, reject) => {
    const tx = db.transaction(keys, change ? 'readwrite' : 'readonly'),
      state = emptyState(),
      stored = {};
    let remaining = keys.length,
      error;
    tx.oncomplete = () => resolve(state);
    tx.onabort = () => reject(error || tx.error || Error('Salvataggio interrotto.'));
    for (const k of keys) {
      const req = tx.objectStore(k).getAll();
      req.onsuccess = () => {
        stored[k] = new Map(req.result.map((r) => [r.id, JSON.stringify(r)]));
        state[k] = collections.includes(k) ? req.result : req.result[0] || state[k];
        if (k === 'settings' && state.settings.mode === undefined) state.settings.mode = 'advanced';
        if (--remaining || !change) return;
        try {
          if (change(state) === false) return;
          state.metadata.revision++;
          for (const name of keys) {
            const store = tx.objectStore(name),
              before = stored[name];
            for (const row of collections.includes(name) ? state[name] : [state[name]]) {
              if (before.get(row.id) !== JSON.stringify(row)) store.put(row);
              before.delete(row.id);
            }
            for (const id of before.keys()) store.delete(id);
          }
        } catch (e) {
          error = e;
          tx.abort();
        }
      };
    }
  });
}
