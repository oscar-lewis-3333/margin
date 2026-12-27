// A small IndexedDB, just enough for js/store.js: transactions that commit when idle, or abort whole.
// fullFor(n): the next n writes to the notes store fail as if the browser were out of space.
export function installIndexedDB() {
  const stores = { notes: new Map(), answers: new Map() };
  const KEY = { notes: "id", answers: "key" };
  let failing = 0;
  const later = (fn) => setTimeout(fn, 0);

  function transaction(names) {
    const tx = { error: null, objectStore: null, oncomplete: null, onerror: null, onabort: null };
    const undo = [];
    let waiting = 0, over = false;
    const settle = () => later(() => { if (!waiting && !over) { over = true; tx.oncomplete?.(); } });
    tx.abort = () => { if (over) return; over = true; for (const back of undo.reverse()) back(); later(() => tx.onabort?.()); };
    const request = (work) => {
      const req = { result: undefined, error: null, onsuccess: null };
      waiting++;
      later(() => {
        waiting--;
        if (over) return;
        try { req.result = work(); } catch (err) {
          req.error = err;
          tx.onerror?.({ target: req }); // the request fails first: the transaction has no error of its own yet
          tx.error = err;
          tx.abort();
          return;
        }
        req.onsuccess?.();
        settle();
      });
      return req;
    };
    tx.objectStore = (name) => {
      const map = stores[name];
      const keepOld = () => { const old = new Map(map); undo.push(() => { map.clear(); for (const [k, v] of old) map.set(k, v); }); };
      return {
        get: (k) => request(() => map.get(k)),
        put: (v) => request(() => {
          if (name === "notes" && failing > 0) { failing--; throw Object.assign(new Error("full"), { name: "QuotaExceededError" }); }
          keepOld(); map.set(v[KEY[name]], v);
        }),
        delete: (k) => request(() => { keepOld(); map.delete(k); }),
        clear: () => request(() => { keepOld(); map.clear(); }),
        count: () => request(() => map.size),
        index: () => ({ getAll: (id) => request(() => [...map.values()].filter((v) => v.docId === id)), count: () => request(() => [...map.values()].filter((v) => v.savedAt).length) }),
      };
    };
    settle();
    return tx;
  }
  globalThis.indexedDB = {
    open() {
      const req = { result: { transaction, createObjectStore: () => ({ createIndex() {} }) } };
      later(() => req.onsuccess?.());
      return req;
    },
  };
  return { stores, fullFor: (n) => { failing = n; } };
}
