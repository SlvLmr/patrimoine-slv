// Horizon — accès au cloud pour la synchronisation (Firestore).
// Deux garanties que l'ancien code n'offrait pas :
//   - une lecture impossible (hors ligne, délai dépassé) lève une erreur : elle ne
//     peut plus passer pour « le cloud est vide » ;
//   - une écriture passe par une transaction qui vérifie que le document est
//     encore celui qu'on a lu, sinon elle est refusée.
import { initFirebase } from './firebase-config.js';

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

export async function lireProfil(uid, pid) {
  const { fs, db } = await outils();
  const s = await delai(fs.getDocFromServer(fs.doc(db, 'users', uid, 'profiles', pid)));
  if (!s.exists()) return null;
  const d = s.data();
  return { id: idVersion(d), etat: JSON.parse(d.data), quand: d.updatedAt || null, appareil: d.deviceNom || null, lignee: d.rev ? String(d.lignee || '').split(' ') : undefined };
}

export async function ecrireProfil(uid, pid, json, attendu, rev, appareil) {
  const { fs, db } = await outils();
  const ref = fs.doc(db, 'users', uid, 'profiles', pid);
  return delai(fs.runTransaction(db, async (tx) => {
    const s = await tx.get(ref), d = s.exists() ? s.data() : null, actuel = d ? idVersion(d) : null;
    if (actuel !== attendu) return { conflit: true };
    const avant = d?.rev ? String(d.lignee || '') : (actuel || '').replace(/ /g, '_');
    tx.set(ref, { data: json, updatedAt: new Date().toISOString(), deviceId: appareil.id, deviceNom: appareil.nom, rev, lignee: [rev, ...avant.split(' ')].slice(0, LIGNEE_MAX).join(' ').trim() });
    return {};
  }));
}

/** Liste des profils ; null si le cloud n'en connaît vraiment aucun. */
export async function lireListeProfils(uid) {
  const { fs, db } = await outils();
  const s = await delai(fs.getDocFromServer(fs.doc(db, 'users', uid, 'meta', 'profiles')));
  const liste = s.exists() ? JSON.parse(s.data().profiles) : null;
  if (liste?.length) return { liste, retrouvee: false };
  // Liste absente alors que des données existent : on la reconstitue
  const q = await delai(fs.getDocsFromServer(fs.collection(db, 'users', uid, 'profiles'))), trouves = [];
  q.forEach((x) => {
    let nom = 'Mon patrimoine';
    try { const p = JSON.parse(x.data().data).userInfo?.prenom; if (p) nom = `Profil de ${p}`; } catch (e) { /* nom par défaut */ }
    trouves.push({ id: x.id, name: nom, createdAt: x.data().updatedAt || new Date().toISOString() });
  });
  return trouves.length ? { liste: trouves, retrouvee: true } : null;
}

export async function ecrireListeProfils(uid, liste) {
  const { fs, db } = await outils();
  await delai(fs.setDoc(fs.doc(db, 'users', uid, 'meta', 'profiles'), { profiles: JSON.stringify(liste), updatedAt: new Date().toISOString() }));
}
