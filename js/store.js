// Armazenamento local (IndexedDB) e ajustes (localStorage).
const DB_NAME = 'estudos2';
const DB_VERSION = 1;
const STORES = {
  courses: {},
  topics: { indexes: ['courseId'] },
  micros: { indexes: ['courseId', 'topicId'] },
  questions: { indexes: ['courseId', 'topicId'] },
  attempts: { indexes: ['courseId'] },
  log: { autoIncrement: true, indexes: ['ts'] },
};

let dbp;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const [name, cfg] of Object.entries(STORES)) {
        if (d.objectStoreNames.contains(name)) continue;
        const st = d.createObjectStore(name, { keyPath: 'id', autoIncrement: !!cfg.autoIncrement });
        for (const ix of cfg.indexes || []) st.createIndex(ix, ix);
      }
    };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const d = await open();
  const t = d.transaction(store, mode);
  const out = fn(t.objectStore(store));
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  return out instanceof IDBRequest ? out.result : out;
}

// Avisado a cada gravação (a sincronização usa para saber que algo mudou).
export const hooks = { write: null };
const w = (p) => p.then((r) => { hooks.write?.(); return r; });

export const db = {
  get: (s, k) => tx(s, 'readonly', (st) => st.get(k)),
  all: (s) => tx(s, 'readonly', (st) => st.getAll()),
  by: (s, ix, v) => tx(s, 'readonly', (st) => st.index(ix).getAll(v)),
  put: (s, v) => w(tx(s, 'readwrite', (st) => st.put(v))),
  putMany: (s, arr) => w(tx(s, 'readwrite', (st) => { for (const v of arr) st.put(v); })),
  del: (s, k) => w(tx(s, 'readwrite', (st) => st.delete(k))),
  delMany: (s, keys) => w(tx(s, 'readwrite', (st) => { for (const k of keys) st.delete(k); })),
  clear: (s) => w(tx(s, 'readwrite', (st) => st.clear())),
  stores: Object.keys(STORES),
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const KEY = 'estudos2';
const DEFAULTS = { apiKey: '', model: 'claude-opus-5-5', course: '', server: '', token: '' };
export const settings = {
  get() { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; } },
  set(patch) { const s = { ...this.get(), ...patch }; localStorage.setItem(KEY, JSON.stringify(s)); return s; },
};
