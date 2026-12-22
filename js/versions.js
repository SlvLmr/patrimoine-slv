// Horizon — sauvegardes versionnées locales (IndexedDB, 30 versions par profil).
// Règle d'or : purement additif. Chaque version est une photographie complète
// des données du profil, prise automatiquement :
//   - au fil des saisies (au plus une toutes les 10 minutes),
//   - systématiquement AVANT d'appliquer un instantané distant (synchro),
//   - systématiquement AVANT une restauration (filet du filet).
// Restauration en deux clics depuis la page Compte. Si IndexedDB est
// indisponible (navigation privée…), tout continue sans versions.

const DB_NOM = 'horizon-versions';
const STORE_NOM = 'versions';
const MAX_VERSIONS = 30;
const INTERVALLE_SAISIE_MS = 10 * 60 * 1000; // au plus une version « saisie » / 10 min

let _db = null;
const _derniereVersionPar = {}; // profileId -> ts de la dernière version « saisie »

function ouvrirDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NOM, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NOM)) {
          const st = db.createObjectStore(STORE_NOM, { keyPath: 'id', autoIncrement: true });
          st.createIndex('parProfil', 'profileId', { unique: false });
        }
      };
      req.onsuccess = () => { _db = req.result; resolve(_db); };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

// Petit résumé lisible, affiché dans la liste des versions
function resumer(state) {
  try {
    const nbOps = (state.suiviDepenses || []).length + (state.suiviRevenus || []).length;
    const nbPlac = ((state.actifs || {}).placements || []).length;
    const totPlac = (((state.actifs || {}).placements) || []).reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
    return `${nbOps} op. du mois · ${nbPlac} placements (${Math.round(totPlac).toLocaleString('fr-FR')} €)`;
  } catch (e) { return ''; }
}

// Empreinte grossière pour éviter d'empiler des versions identiques
function empreinte(json) {
  let h = 0;
  for (let i = 0; i < json.length; i += 97) h = ((h << 5) - h + json.charCodeAt(i)) | 0;
  return json.length + ':' + h;
}

export async function enregistrerVersion(profileId, state, motif, { throttle = false } = {}) {
  try {
    if (!profileId || !state) return false;
    if (throttle) {
      const dernier = _derniereVersionPar[profileId] || 0;
      if (Date.now() - dernier < INTERVALLE_SAISIE_MS) return false;
    }
    const db = await ouvrirDB();
    if (!db) return false;
    const json = JSON.stringify(state);
    const emp = empreinte(json);
    const existantes = await listerVersions(profileId);
    if (existantes.length && existantes[0].emp === emp) {
      if (throttle) _derniereVersionPar[profileId] = Date.now();
      return false; // rien n'a changé depuis la dernière version
    }
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NOM, 'readwrite');
      tx.objectStore(STORE_NOM).add({ profileId, ts: Date.now(), motif: motif || 'saisie', emp, resume: resumer(state), json });
      tx.oncomplete = resolve;
      tx.onerror = resolve;
      tx.onabort = resolve;
    });
    if (throttle) _derniereVersionPar[profileId] = Date.now();
    // Rotation : ne garder que les MAX_VERSIONS plus récentes du profil
    const toutes = await listerVersions(profileId);
    const enTrop = toutes.slice(MAX_VERSIONS);
    if (enTrop.length) {
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_NOM, 'readwrite');
        const st = tx.objectStore(STORE_NOM);
        enTrop.forEach(v => st.delete(v.id));
        tx.oncomplete = resolve;
        tx.onerror = resolve;
        tx.onabort = resolve;
      });
    }
    return true;
  } catch (e) { return false; }
}

// Liste du profil, plus récentes d'abord (sans le JSON pour rester léger)
export async function listerVersions(profileId) {
  try {
    const db = await ouvrirDB();
    if (!db) return [];
    return await new Promise((resolve) => {
      const out = [];
      const tx = db.transaction(STORE_NOM, 'readonly');
      const idx = tx.objectStore(STORE_NOM).index('parProfil');
      const cur = idx.openCursor(IDBKeyRange.only(profileId));
      cur.onsuccess = () => {
        const c = cur.result;
        if (c) { const { json, ...meta } = c.value; out.push(meta); c.continue(); }
        else resolve(out.sort((a, b) => b.ts - a.ts));
      };
      cur.onerror = () => resolve(out);
    });
  } catch (e) { return []; }
}

export async function lireVersion(id) {
  try {
    const db = await ouvrirDB();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NOM, 'readonly');
      const req = tx.objectStore(STORE_NOM).get(id);
      req.onsuccess = () => resolve(req.result ? JSON.parse(req.result.json) : null);
      req.onerror = () => resolve(null);
    });
  } catch (e) { return null; }
}
