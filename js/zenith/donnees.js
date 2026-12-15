// ============================================================
// ZÉNITH — données : cache local + synchronisation Firestore.
// Chemin cloud : users/{uid}/zenith/{domaine} — jamais les profils Horizon,
// jamais la collection partagée « shared ». Clés locales préfixées « zenith: ».
// Seul lien avec Horizon : la connexion Firebase du socle (lecture seule).
// ============================================================
import { isConfigured, getCurrentUser, initFirebase } from '../firebase-config.js';

const SDK_FIRESTORE = 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
export const DOMAINES = ['profil', 'poids', 'repas', 'sport'];

export function defauts() {
  return {
    profil: {
      prenom: '', nbEnfants: 2, garde: null,
      objectif: { depart: null, cible: null, date: null },
      sportParSemaine: 3, voix: true, sons: true, animations: true,
      materielSport: { halteres: true, tapis: true, zwift: true },
    },
    poids: { pesees: [] },
    repas: {
      prefs: { aime: [], aimePas: [], ingredientsEvites: [], materiel: ['four', 'airfryer', 'micro-ondes'], objectif: 'perte', sante: ['proteines', 'legumes'], enfantsValides: [] },
      semaines: {}, coches: {},
    },
    sport: { seances: [] },
  };
}

let _etat = defauts();
let _maj = {}; // domaine -> horodatage ISO de la dernière modification
let _uid = null;
let _sdk = null;
const _timers = {};
const _ecouteurs = new Set();
let _statut = 'local'; // local | sync | ok | erreur

export const etat = () => _etat;
export const statut = () => _statut;
export function surChangement(fn) { _ecouteurs.add(fn); return () => _ecouteurs.delete(fn); }
function notifier() { _ecouteurs.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }
function setStatut(s) { _statut = s; notifier(); }

const cleLocale = (dom) => `zenith:${_uid || 'local'}:${dom}`;
function fusion(defaut, valeur) {
  if (!valeur || typeof valeur !== 'object' || Array.isArray(valeur)) return valeur ?? defaut;
  const res = { ...defaut };
  for (const k of Object.keys(valeur)) {
    res[k] = (defaut && typeof defaut[k] === 'object' && !Array.isArray(defaut[k]) && defaut[k] !== null) ? fusion(defaut[k], valeur[k]) : valeur[k];
  }
  return res;
}
function lireLocal(dom) {
  try {
    const brut = localStorage.getItem(cleLocale(dom));
    return brut ? JSON.parse(brut) : null;
  } catch { return null; }
}
function ecrireLocal(dom) {
  try { localStorage.setItem(cleLocale(dom), JSON.stringify({ data: _etat[dom], updatedAt: _maj[dom] || null })); } catch (e) { console.warn('Zénith : stockage local plein', e); }
}

async function firestore() {
  if (!isConfigured()) return null;
  const user = getCurrentUser?.();
  if (!user) return null;
  const { db } = initFirebase();
  if (!db) return null;
  _sdk = _sdk || await import(SDK_FIRESTORE);
  return { db, uid: user.uid, sdk: _sdk };
}

export async function charger() {
  _uid = getCurrentUser?.()?.uid || null;
  const d = defauts();
  for (const dom of DOMAINES) {
    const loc = lireLocal(dom);
    _etat[dom] = fusion(d[dom], loc?.data);
    _maj[dom] = loc?.updatedAt || null;
  }
  notifier();
  const fs = await firestore().catch(() => null);
  if (!fs) { setStatut('local'); return; }
  setStatut('sync');
  try {
    for (const dom of DOMAINES) {
      const snap = await fs.sdk.getDoc(fs.sdk.doc(fs.db, 'users', fs.uid, 'zenith', dom));
      const distant = snap.exists() ? snap.data() : null;
      const dateDistante = distant?.updatedAt || null;
      if (distant && (!_maj[dom] || dateDistante > _maj[dom])) {
        _etat[dom] = fusion(d[dom], JSON.parse(distant.data));
        _maj[dom] = dateDistante;
        ecrireLocal(dom);
      } else if (_maj[dom] && (!dateDistante || _maj[dom] > dateDistante)) {
        await pousser(dom);
      }
    }
    setStatut('ok');
  } catch (e) {
    console.error('Zénith : synchronisation impossible', e);
    setStatut('erreur');
  }
}

async function pousser(dom) {
  const fs = await firestore().catch(() => null);
  if (!fs) { setStatut('local'); return; }
  try {
    await fs.sdk.setDoc(fs.sdk.doc(fs.db, 'users', fs.uid, 'zenith', dom), { data: JSON.stringify(_etat[dom]), updatedAt: _maj[dom] });
    setStatut('ok');
  } catch (e) {
    console.error('Zénith : envoi impossible', e);
    setStatut('erreur');
  }
}

// Modifie un domaine : fn reçoit une copie de travail et la modifie sur place
export function modifier(dom, fn) {
  const copie = JSON.parse(JSON.stringify(_etat[dom]));
  fn(copie);
  _etat[dom] = copie;
  _maj[dom] = new Date().toISOString();
  ecrireLocal(dom);
  notifier();
  clearTimeout(_timers[dom]);
  _timers[dom] = setTimeout(() => pousser(dom), 1200);
}

// Sauvegarde complète (fichier) et restauration
export function exporter() {
  return JSON.stringify({ app: 'zenith', version: 1, exporteLe: new Date().toISOString(), donnees: _etat }, null, 2);
}
export function importer(texte) {
  const obj = JSON.parse(texte);
  if (obj?.app !== 'zenith' || !obj.donnees) throw new Error('Ce fichier n\'est pas une sauvegarde Zénith.');
  const d = defauts();
  for (const dom of DOMAINES) {
    if (obj.donnees[dom]) modifier(dom, (x) => { Object.keys(x).forEach(k => delete x[k]); Object.assign(x, fusion(d[dom], obj.donnees[dom])); });
  }
}
