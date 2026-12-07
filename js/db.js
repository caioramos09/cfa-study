// Camada mínima sobre IndexedDB.
const DB_NAME = 'cfa-study';
const VERSION = 2; // v2: store "exams"; examId nos registros (migração em app.js)
const STORES = {
  exams: { keyPath: 'id' },
  docs: { keyPath: 'id' },
  blocks: { keyPath: 'id', indexes: ['docId', 'topic', 'status'] },
  cards: { keyPath: 'id', indexes: ['blockId', 'topic', 'due'] },
  questions: { keyPath: 'id', indexes: ['blockId', 'topic'] },
  log: { keyPath: 'id', autoIncrement: true, indexes: ['ts'] },
};

let dbp;
let quiet = false; // true enquanto aplica dados vindos da sincronização (não conta como mudança local)
export const changes = {
  last: () => +(localStorage.getItem('estudos-changed') || 0),
  async silently(fn) { quiet = true; try { return await fn(); } finally { quiet = false; } },
};
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, cfg] of Object.entries(STORES)) {
        if (db.objectStoreNames.contains(name)) continue;
        const st = db.createObjectStore(name, { keyPath: cfg.keyPath, autoIncrement: !!cfg.autoIncrement });
        for (const ix of cfg.indexes || []) st.createIndex(ix, ix);
      }
    };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
  return dbp;
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

async function tx(store, mode, fn) {
  const db = await open();
  const t = db.transaction(store, mode);
  const result = fn(t.objectStore(store));
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  if (mode === 'readwrite' && !quiet) { localStorage.setItem('estudos-changed', String(Date.now())); dispatchEvent(new Event('estudos-change')); }
  return result instanceof IDBRequest ? result.result : result;
}

export const db = {
  get: (s, k) => tx(s, 'readonly', (st) => st.get(k)),
  all: (s) => tx(s, 'readonly', (st) => st.getAll()),
  byIndex: (s, ix, v) => tx(s, 'readonly', (st) => st.index(ix).getAll(v)),
  put: (s, v) => tx(s, 'readwrite', (st) => st.put(v)),
  putMany: (s, arr) => tx(s, 'readwrite', (st) => { for (const v of arr) st.put(v); }),
  del: (s, k) => tx(s, 'readwrite', (st) => st.delete(k)),
  delMany: (s, keys) => tx(s, 'readwrite', (st) => { for (const k of keys) st.delete(k); }),
  clear: (s) => tx(s, 'readwrite', (st) => st.clear()),
  count: async (s) => { const d = await open(); return wrap(d.transaction(s).objectStore(s).count()); },
  stores: Object.keys(STORES),
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Configurações globais ficam no localStorage (pequenas, síncronas). As de cada prova ficam na store "exams".
// lang/level/examDate/newBlocksPerDay só são lidos na migração de dados antigos (v1).
const DEFAULTS = {
  apiKey: '', model: 'claude-opus-5-5', theme: 'auto', activeExam: '', reviewAll: false,
  lang: 'en', level: 'I', examDate: '', newBlocksPerDay: 2,
};
// Configurações gravadas pela versão 1 (antes das provas): existem e não têm activeExam.
export const legacySettings = () => { try { const r = JSON.parse(localStorage.getItem('cfa-settings') || 'null'); return !!r && !('activeExam' in r); } catch { return false; } };
export const settings = {
  get() { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('cfa-settings') || '{}') }; } catch { return { ...DEFAULTS }; } },
  set(patch) { const s = { ...this.get(), ...patch }; localStorage.setItem('cfa-settings', JSON.stringify(s)); return s; },
};
