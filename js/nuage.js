// Horizon — accès au cloud pour la synchronisation (Firestore).
// Deux garanties que l'ancien code n'offrait pas :
//   - une lecture impossible (hors ligne, délai dépassé) lève une erreur : elle ne
//     peut plus passer pour « le cloud est vide » ;
//   - une écriture n'est acceptée que si le document est encore celui qu'on a lu.
// Deux chemins vers le même cloud : d'abord des requêtes web ordinaires (API REST),
// qui traversent les pare-feu et antivirus où le canal continu de Firebase reste
// muet ; à défaut, le SDK Firebase.
import { initFirebase, getCurrentUser } from './firebase-config.js';

const LIGNEE_MAX = 300; // versions précédentes gardées en mémoire dans le document
let _fs = null;
async function outils() {
  _fs = _fs || await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
  const { db } = initFirebase();
  if (!db) throw new Error('cloud non initialisé');
  return { fs: _fs, db };
}

function delai(promesse, ms = 15000) {
  let t;
  return Promise.race([promesse, new Promise((_, non) => { t = setTimeout(() => non(new Error('délai dépassé')), ms); })]).finally(() => clearTimeout(t));
}

/** Identifiant d'une version du document. Les anciennes versions d'Horizon n'en posaient pas. */
export const idVersion = (d) => d.rev || `ancien:${d.updatedAt || ''}:${d.deviceId || ''}:${(d.data || '').length}`;

// ── Requêtes web ordinaires ──
async function requete(suite, { corps, ms = 20000 } = {}) {
  const { db } = initFirebase(), u = getCurrentUser();
  if (!db || !u) throw new Error('non connecté');
  const jeton = await delai(u.getIdToken(), 12000), stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${db.app.options.projectId}/databases/(default)/documents${suite}`, {
      method: corps ? 'POST' : 'GET', cache: 'no-store', signal: stop.signal,
      headers: { Authorization: `Bearer ${jeton}`, ...(corps ? { 'Content-Type': 'application/json' } : {}) }, body: corps ? JSON.stringify(corps) : undefined });
    if (r.status === 404 && !corps) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error?.message || `HTTP ${r.status}`), { code: j.error?.status || String(r.status) });
    return j;
  } catch (e) {
    throw e.name === 'AbortError' ? new Error('délai dépassé') : e;
  } finally { clearTimeout(t); }
}
const champs = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, 'nullValue' in v ? null : v.stringValue ?? v.integerValue ?? v.booleanValue]));
const enFirestore = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === null || v === undefined ? { nullValue: null } : { stringValue: String(v) }])) });
const cheminDe = (...p) => '/' + p.map(encodeURIComponent).join('/');

// Le chemin qui a répondu la dernière fois est essayé en premier
let _directe = true;
async function parUnDesChemins(directe, sdk) {
  const essais = _directe ? [[true, directe], [false, sdk]] : [[false, sdk], [true, directe]];
  let premiere = null;
  for (const [voie, f] of essais) {
    try { const r = await f(); _directe = voie; return r; }
    catch (e) { premiere = premiere || e; if (navigator.onLine === false) break; }
  }
  throw premiere;
}

// Dernière version lue ou écrite : { id, lignee, temps } — « temps » sert de condition d'écriture
const _connu = new Map();
const LIGNE = (d) => (d.rev ? String(d.lignee || '') : idVersion(d).replace(/ /g, '_'));
const lu = (pid, d, temps) => { _connu.set(pid, { id: idVersion(d), lignee: LIGNE(d), temps }); return { id: idVersion(d), etat: JSON.parse(d.data), quand: d.updatedAt || null, appareil: d.deviceNom || null, lignee: d.rev ? String(d.lignee || '').split(' ') : undefined }; };
const suiteDe = (rev, lignee) => [rev, ...String(lignee || '').split(' ')].filter(Boolean).slice(0, LIGNEE_MAX).join(' ');

export async function lireProfil(uid, pid) {
  return parUnDesChemins(async () => {
    const j = await requete(cheminDe('users', uid, 'profiles', pid));
    if (!j) { _connu.delete(pid); return null; }
    return lu(pid, champs(j.fields), j.updateTime);
  }, async () => {
    const { fs, db } = await outils();
    const s = await delai(fs.getDocFromServer(fs.doc(db, 'users', uid, 'profiles', pid)));
    if (!s.exists()) { _connu.delete(pid); return null; }
    return lu(pid, s.data(), null);
  });
}

/** Identifiant de la version en ligne, sans télécharger les données (null si inconnu). */
export async function versionEnLigne(uid, pid) {
  const j = await requete(`${cheminDe('users', uid, 'profiles', pid)}?mask.fieldPaths=rev`, { ms: 10000 });
  return j ? champs(j.fields).rev || null : null;
}

export async function ecrireProfil(uid, pid, json, attendu, rev, appareil) {
  const doc = (lignee) => ({ data: json, updatedAt: new Date().toISOString(), deviceId: appareil.id, deviceNom: appareil.nom, rev, lignee: suiteDe(rev, lignee) });
  return parUnDesChemins(async () => {
    let c = _connu.get(pid);
    if (attendu && !(c?.id === attendu && c.temps)) {
      const j = await requete(cheminDe('users', uid, 'profiles', pid));
      if (!j) return { conflit: true };
      lu(pid, champs(j.fields), j.updateTime);
      c = _connu.get(pid);
      if (c.id === rev) return {}; // déjà arrivé par l'autre chemin
      if (c.id !== attendu) return { conflit: true };
    }
    const { db } = initFirebase(), nom = `projects/${db.app.options.projectId}/databases/(default)/documents/users/${uid}/profiles/${pid}`, d = doc(attendu ? c.lignee : '');
    try {
      const r = await requete(':commit', { ms: 30000, corps: { writes: [{ update: { name: nom, ...enFirestore(d) }, currentDocument: attendu ? { updateTime: c.temps } : { exists: false } }] } });
      _connu.set(pid, { id: rev, lignee: d.lignee, temps: r.writeResults?.[0]?.updateTime || r.commitTime });
      return {};
    } catch (e) {
      if (!['FAILED_PRECONDITION', 'ABORTED', 'ALREADY_EXISTS', 'NOT_FOUND'].includes(e.code)) throw e;
      _connu.delete(pid);
      return { conflit: true }; // si c'était le nôtre, le moteur le reconnaîtra à la relecture
    }
  }, async () => {
    const { fs, db } = await outils(), ref = fs.doc(db, 'users', uid, 'profiles', pid);
    const r = await delai(fs.runTransaction(db, async (tx) => {
      const s = await tx.get(ref), d = s.exists() ? s.data() : null;
      if (d?.rev === rev) return {}; // déjà arrivé par l'autre chemin
      if ((d ? idVersion(d) : null) !== attendu) return { conflit: true };
      tx.set(ref, doc(d ? LIGNE(d) : ''));
      return {};
    }));
    _connu.delete(pid);
    return r;
  });
}

/** Liste des profils ; null si le cloud n'en connaît vraiment aucun. */
export async function lireListeProfils(uid) {
  const depuis = (l) => l.map(({ id, d }) => {
    let nom = 'Mon patrimoine';
    try { const p = JSON.parse(d.data).userInfo?.prenom; if (p) nom = `Profil de ${p}`; } catch (e) { /* nom par défaut */ }
    return { id, name: nom, createdAt: d.updatedAt || new Date().toISOString() };
  });
  return parUnDesChemins(async () => {
    const j = await requete(cheminDe('users', uid, 'meta', 'profiles')), liste = j ? JSON.parse(champs(j.fields).profiles) : null;
    if (liste?.length) return { liste, retrouvee: false };
    // Liste absente alors que des données existent : on la reconstitue
    const q = await requete(cheminDe('users', uid, 'profiles')), trouves = depuis((q?.documents || []).map(x => ({ id: x.name.split('/').pop(), d: champs(x.fields) })));
    return trouves.length ? { liste: trouves, retrouvee: true } : null;
  }, async () => {
    const { fs, db } = await outils(), s = await delai(fs.getDocFromServer(fs.doc(db, 'users', uid, 'meta', 'profiles')));
    const liste = s.exists() ? JSON.parse(s.data().profiles) : null;
    if (liste?.length) return { liste, retrouvee: false };
    const q = await delai(fs.getDocsFromServer(fs.collection(db, 'users', uid, 'profiles'))), t = [];
    q.forEach(x => t.push({ id: x.id, d: x.data() }));
    return t.length ? { liste: depuis(t), retrouvee: true } : null;
  });
}

export async function ecrireListeProfils(uid, liste) {
  const d = { profiles: JSON.stringify(liste), updatedAt: new Date().toISOString() };
  return parUnDesChemins(async () => {
    const { db } = initFirebase();
    await requete(':commit', { corps: { writes: [{ update: { name: `projects/${db.app.options.projectId}/databases/(default)/documents/users/${uid}/meta/profiles`, ...enFirestore(d) } }] } });
  }, async () => { const { fs, db } = await outils(); await delai(fs.setDoc(fs.doc(db, 'users', uid, 'meta', 'profiles'), d)); });
}

/** Pourquoi le cloud ne répond pas, en clair. */
export function raisonEchec(e) {
  const c = String(e?.code || ''), m = String(e?.message || e || '');
  if (navigator.onLine === false) return 'pas de connexion internet';
  if (/PERMISSION_DENIED|permission-denied|UNAUTHENTICATED|401|403/.test(c)) return 'accès refusé : déconnecte-toi puis reconnecte-toi';
  if (/RESOURCE_EXHAUSTED|resource-exhausted|429/.test(c)) return 'limite gratuite du jour atteinte, ça repartira demain matin';
  if (/quota/i.test(e?.name || '') || /exceeded the quota/i.test(m)) return 'mémoire du navigateur pleine';
  if (/^auth\//.test(c)) return 'session expirée : reconnecte-toi';
  if (/délai/.test(m)) return 'le cloud ne répond pas assez vite';
  if (e instanceof TypeError || /unavailable|Failed to fetch|NetworkError/i.test(c + m)) return 'connexion au cloud bloquée ou coupée';
  return `erreur ${c || m.slice(0, 80)}`;
}
