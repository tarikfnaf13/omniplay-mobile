// OmniPlay Mobile — game library storage (IndexedDB).
// "games" holds metadata, "roms" the game file itself (Blob), "bios" optional BIOS files.
const DB_NAME = "omniplay";
const DB_VERSION = 1;

let dbPromise = null;
function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of ["games", "roms", "bios", "meta"]) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function run(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const result = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(result?.result ?? result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const get = (store, key) => run(store, "readonly", (s) => s.get(key));
export const put = (store, key, value) => run(store, "readwrite", (s) => { s.put(value, key); });
export const del = (store, key) => run(store, "readwrite", (s) => { s.delete(key); });
export const all = (store) => run(store, "readonly", (s) => s.getAll());
export const keys = (store) => run(store, "readonly", (s) => s.getAllKeys());
