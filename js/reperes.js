// Horizon — mémoire des « derniers états communs » (IndexedDB), nécessaires pour
// réunir deux versions. Sans IndexedDB, ils ne durent que le temps de l'onglet.
const memoire = new Map();
const MAX = 12;
let _db = null;

function ouvrir() {
  if (!_db) {
    _db = new Promise((ok) => {
      try {
        const r = indexedDB.open('horizon-reperes', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('etats', { keyPath: 'cle' });
        r.onsuccess = () => ok(r.result);
        r.onerror = r.onblocked = () => ok(null);
      } catch (e) { ok(null); }
    });
  }
  return _db;
}
const fin = (tx) => new Promise((ok) => { tx.oncomplete = () => ok(true); tx.onerror = tx.onabort = () => ok(false); });

export const etatEnMemoire = (pid, id) => memoire.get(`${pid}/${id}`) || null;

export async function charger(pid, id) {
  const cle = `${pid}/${id}`;
  if (memoire.has(cle)) return memoire.get(cle);
  const db = await ouvrir();
  if (!db) return null;
  return new Promise((ok) => {
    const r = db.transaction('etats').objectStore('etats').get(cle);
    r.onsuccess = () => { const e = r.result ? JSON.parse(r.result.json) : null; if (e) memoire.set(cle, e); ok(e); };
    r.onerror = () => ok(null);
  });
}

let _menage = false; // une fois par ouverture : repères laissés par d'anciennes sessions
export async function garder(pid, id, etat, proteges = []) {
  memoire.set(`${pid}/${id}`, etat);
  const gardes = new Set([id, ...proteges].map(x => `${pid}/${x}`));
  const libres = [...memoire.keys()].filter(k => k.startsWith(`${pid}/`) && !gardes.has(k));
  const trop = libres.slice(0, Math.max(0, libres.length - MAX));
  trop.forEach(k => memoire.delete(k));
  const db = await ouvrir();
  if (!db) return false;
  try {
    const tx = db.transaction('etats', 'readwrite'), st = tx.objectStore('etats');
    st.put({ cle: `${pid}/${id}`, pid, ts: Date.now(), json: JSON.stringify(etat) });
    trop.forEach(k => st.delete(k));
    if (!_menage) {
      _menage = true;
      const vus = [];
      st.openCursor().onsuccess = (e) => {
        const c = e.target.result;
        if (c) { if (c.value.pid === pid && !gardes.has(c.key)) vus.push([c.value.ts, c.key]); c.continue(); }
        else vus.sort((a, b) => b[0] - a[0]).slice(MAX).forEach(([, k]) => st.delete(k));
      };
    }
    return await fin(tx);
  } catch (e) { return false; }
}

// ── Secours : données du profil quand la mémoire du navigateur est pleine ──
const cleSecours = (pid) => `secours/${pid}`;
export async function garderSecours(pid, json, repere) {
  const db = await ouvrir();
  if (!db) return false;
  try { const tx = db.transaction('etats', 'readwrite'); tx.objectStore('etats').put({ cle: cleSecours(pid), pid: cleSecours(pid), ts: Date.now(), json, repere }); return await fin(tx); } catch (e) { return false; }
}
export async function oterSecours(pid) {
  const db = await ouvrir();
  if (!db) return;
  try { const tx = db.transaction('etats', 'readwrite'); tx.objectStore('etats').delete(cleSecours(pid)); await fin(tx); } catch (e) { /* sera ignoré : plus ancien */ }
}
export async function lireSecours() {
  const db = await ouvrir();
  if (!db) return [];
  return new Promise((ok) => {
    const r = db.transaction('etats').objectStore('etats').getAll(IDBKeyRange.bound('secours/', 'secours/\uffff'));
    r.onsuccess = () => ok(r.result.map(x => ({ pid: x.cle.slice(8), json: x.json, repere: x.repere })));
    r.onerror = () => ok([]);
  });
}
