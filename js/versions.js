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

// Empreinte de TOUT le contenu : un montant corrigé sans changer de longueur
// (31,39 → 31,40) doit compter comme une différence.
export function empreinte(json) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < json.length; i++) {
    const c = json.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${json.length}:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

// Au-delà de la limite, on retire d'abord les photos prises en rafale (deux
// « saisie » à moins de 10 min : la plus récente suffit), puis les plus vieilles.
// Entrée : plus récentes d'abord. Sortie : les versions à retirer.
export function versionsEnTrop(toutes, max = MAX_VERSIONS) {
  const garde = [...toutes], retire = [];
  while (garde.length > max) {
    let i = garde.length - 1;
    for (; i > 0; i--) {
      const plusRecente = garde[i - 1];
      if (garde[i].motif === 'saisie' && plusRecente.motif === 'saisie' && plusRecente.ts - garde[i].ts < INTERVALLE_SAISIE_MS) break;
    }
    retire.push(...garde.splice(i > 0 ? i : garde.length - 1, 1));
  }
  return retire;
}

export async function enregistrerVersion(profileId, state, motif, { throttle = false } = {}) {
  if (!profileId || !state) return false;
  if (throttle) {
    if (Date.now() - (_derniereVersionPar[profileId] || 0) < INTERVALLE_SAISIE_MS) return false;
    // Place réservée tout de suite : plusieurs enregistrements dans la même
    // seconde passaient tous avant que la première photo soit écrite
    _derniereVersionPar[profileId] = Date.now();
  }
  try {
    const db = await ouvrirDB();
    if (!db) return false;
    const json = JSON.stringify(state);
    const emp = empreinte(json);
    const existantes = await listerVersions(profileId);
    if (existantes.length && existantes[0].emp === emp) return false; // rien n'a changé depuis la dernière version
    if (throttle) {
      // Le délai tient aussi d'une ouverture de l'app à l'autre
      const derniere = existantes.find(v => v.motif === 'saisie');
      const age = derniere ? Date.now() - derniere.ts : Infinity;
      if (age >= 0 && age < INTERVALLE_SAISIE_MS) { _derniereVersionPar[profileId] = derniere.ts; return false; }
    }
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NOM, 'readwrite');
      tx.objectStore(STORE_NOM).add({ profileId, ts: Date.now(), motif: motif || 'saisie', emp, resume: resumer(state), json });
      tx.oncomplete = resolve;
      tx.onerror = resolve;
      tx.onabort = resolve;
    });
    // Rotation : au plus MAX_VERSIONS par profil
    const enTrop = versionsEnTrop(await listerVersions(profileId));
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
