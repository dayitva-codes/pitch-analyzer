// Everything stays in this browser. Each pipeline step is saved, so rescoring never repeats speech-to-text.
let db;
const open = () => (db ??= new Promise((ok, no) => {
  const r = indexedDB.open('pitch-analyzer', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('pitches', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
}));
const tx = async (mode, fn) => { const s = (await open()).transaction('pitches', mode).objectStore('pitches'); return new Promise((ok, no) => { const r = fn(s); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
export const all = () => tx('readonly', (s) => s.getAll());
export const get = (id) => tx('readonly', (s) => s.get(id));
export const put = (p) => tx('readwrite', (s) => s.put(p));
export const del = (id) => tx('readwrite', (s) => s.delete(id));
