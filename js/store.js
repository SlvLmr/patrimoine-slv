import { getCurrentUser, subscribeToProfile } from './firebase-config.js';
import { creerSynchro, vide } from './synchro.js?v=20261231g';
import { fusionner, reunir, manquantes, egal } from './fusion.js?v=20261231g';
import { idVersion, lireProfil, ecrireProfil, lireListeProfils, ecrireListeProfils, versionEnLigne, raisonEchec } from './nuage.js?v=20261231g';
import { poser, poserEnsemble, menage } from './memoire.js?v=20261231g';
import * as Reperes from './reperes.js?v=20261231g';
import { showToast, nomAppareil } from './utils.js?v=20261231g';
import { enregistrerVersion, listerVersions, lireVersion } from './versions.js?v=20261231g';


const PROFILES_KEY = 'patrimoine-slv-profiles';
const ACTIVE_PROFILE_KEY = 'patrimoine-slv-active-profile';

// Unique device ID per browser session — used to ignore our own onSnapshot echoes
const DEVICE_ID = sessionStorage.getItem('_slv_device') || (() => {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  sessionStorage.setItem('_slv_device', id);
  return id;
})();

// ---- Journal local des écritures (boîte noire, par navigateur, jamais synchronisé) ----
// Trace toute modification des données qui composent les soldes, qu'elle soit
// locale (action utilisateur) ou distante (synchro d'un autre appareil), pour
// prendre en flagrant délit un écrasement par un instantané périmé.
const JOURNAL_KEY = 'patrimoine-slv-journal';
const JOURNAL_WATCH = ['soldeMoisPrecedent', 'trFeatures', 'actifs', 'suiviDepenses', 'suiviRevenus', 'trRecurringConfirmed', 'cicMensuellesCochees', 'cicApportsCoches', 'extraMensuellesCochees', 'extraApportsCoches', 'archiveDepenses', 'perfLive'];
function _noterDistant(docData, statut) {
  try {
    poser('patrimoine-slv-dernier-distant', JSON.stringify({
      quand: docData.updatedAt || null,
      appareil: docData.deviceNom || null,
      statut,
      recuLe: new Date().toISOString(),
    }));
  } catch (e) { /* plein */ }
}

function _journalResume(state, key) {
  try {
    const v = state?.[key];
    if (v === undefined || v === null) return '∅';
    if (key === 'suiviDepenses' || key === 'suiviRevenus') {
      const tot = v.reduce((s, o) => s + (Number(o.montant) || 0), 0);
      return `${v.length} op · ${(Math.round(tot * 100) / 100).toFixed(2)} €`;
    }
    if (key === 'trFeatures') return `int=${Number(v.interets) || 0} sb=${Number(v.saveback) || 0} ru=${Number(v.roundup) || 0}`;
    if (key === 'soldeMoisPrecedent') return Object.entries(v).filter(([k]) => !k.startsWith('_')).map(([k, x]) => `${k}=${Math.round((Number(x) || 0) * 100) / 100}`).join(' ');
    if (key === 'actifs') return (v.comptesCourants || []).map(c => `${c.id}=${Number(c.solde) || 0}`).join(' ') || 'cc vides';
    if (key === 'archiveDepenses') return `${v.length} mois archivés`;
    return `${JSON.stringify(v).length} caractères`;
  } catch { return '?'; }
}
function _journalLog(src, cle, resume) {
  try {
    const j = JSON.parse(localStorage.getItem(JOURNAL_KEY) || '[]');
    j.push({ t: new Date().toISOString(), src, k: cle, r: resume });
    while (j.length > 400) j.shift();
    poser(JOURNAL_KEY, JSON.stringify(j));
  } catch {}
}

// Track cloud sync status
let _cloudSyncPending = 0;
let _cloudSyncFailed = false;
let _onSyncStatusChange = null;

let _essaisRates = 0;        // échecs d'affilée : espace les nouveaux essais
let _raison = null;          // pourquoi la dernière tentative a échoué, en clair
let _aJourLe = null;         // dernière synchronisation réussie depuis l'ouverture
let _pret = null;            // mémoire de secours relue (avant toute synchronisation)
const _attendentFrais = [];  // actions à faire une fois les données à jour
const _minuteurs = new Map(); // profil → prochain envoi programmé

// Real-time sync
let _unsubscribeRealtime = null;
let _onRemoteChangeCallback = null;
let _realtimeRetryTimer = null;
let _veille = null;
let _realtimeRetryCount = 0;
let _onManquantes = null;    // opérations de cet appareil absentes du cloud (première ouverture)

const defaultState = {
  actifs: {
    immobilier: [],
    placements: [],
    epargne: [],
    comptesCourants: []
  },
  passifs: {
    emprunts: []
  },
  heritage: [],
  surplusAnnuel: [],
  revenus: [],
  depenses: [],
  suiviDepenses: [],
  archiveDepenses: [],
  actualisationsMensuelles: {},
  userInfo: {
    prenom: '',
    nom: '',
    telephone: '',
    dateNaissance: '',
    photo: ''
  },
  bankNames: {
    primary: 'Banque principale',
    secondary: 'Banque secondaire'
  },
  parametres: {
    inflationRate: 0.02,
    projectionYears: 30,
    situationFamiliale: 'celibataire',
    nbParts: 1,
    rendementImmobilier: 0.02,
    rendementPlacements: 0.05,
    rendementGroupes: {},
    rendementEpargne: 0.02,
    ageFinAnnee: 35,
    ageRetraite: 64,
    ageRetraiteTauxPlein: 67,
    pensionTauxPlein: 0,
    ageRetraiteTauxLegal: 64,
    pensionTauxLegal: 0,
    ageRetraiteSouhaitee: 60
  },
  // Rendement profiles: Faible / Modéré / Élevé — taux par groupe d'enveloppe
  profilRendement: 'modere',
  profilsRendement: {
    faible: {
      label: 'Faible', icon: '🐻',
      rendementImmobilier: 0.01, rendementEpargne: 0.015, inflation: 0.025,
      rendementGroupes: {
        'PEA ETF': 0.065, 'PEA Actions': 0.08, 'Crypto': 0, 'PEE': 0.05, 'Assurance Vie': 0.04, 'CTO': 0.065
      }
    },
    modere: {
      label: 'Modéré', icon: '📊',
      rendementImmobilier: 0.02, rendementEpargne: 0.02, inflation: 0.02,
      rendementGroupes: {
        'PEA ETF': 0.10, 'PEA Actions': 0.12, 'Crypto': 0.08, 'PEE': 0.07, 'Assurance Vie': 0.065, 'CTO': 0.08
      }
    },
    eleve: {
      label: 'Élevé', icon: '🚀',
      rendementImmobilier: 0.03, rendementEpargne: 0.025, inflation: 0.015,
      rendementGroupes: {
        'PEA ETF': 0.125, 'PEA Actions': 0.15, 'Crypto': 0.30, 'PEE': 0.09, 'Assurance Vie': 0.08, 'CTO': 0.125
      }
    }
  }
};

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Profile management (local)
function getProfiles() {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveProfiles(profiles) {
  poser(PROFILES_KEY, JSON.stringify(profiles));
  if (getCurrentUser()) _enCours(_synchroniserProfils).catch(() => _reessayer(() => _enCours(_synchroniserProfils)));
}

// Compte une opération cloud en cours (voyant « Sauvegarde… » / « Erreur »)
async function _enCours(tache) {
  _cloudSyncPending++;
  _notifySyncStatus();
  try {
    const r = await tache();
    _cloudSyncFailed = false;
    _raison = null;
    _essaisRates = 0;
    poser('patrimoine-slv-last-sync', new Date().toISOString());
    return r;
  } catch (e) {
    console.warn('Synchronisation reportée :', e?.message || e);
    _cloudSyncFailed = true;
    _raison = raisonEchec(e);
    throw e;
  } finally {
    _cloudSyncPending--;
    _notifySyncStatus();
  }
}

function _reessayer(tache) {
  const attente = [4000, 10000, 30000, 60000][Math.min(_essaisRates++, 3)];
  setTimeout(() => { if (getCurrentUser()) Promise.resolve(tache()).catch(() => _reessayer(tache)); }, attente);
}

// Liste des profils : même principe que les données (dernier état commun + réunion)
const PROFILS_BASE = 'patrimoine-slv-profils-base';
async function _synchroniserProfils() {
  const user = getCurrentUser();
  const cloud = await lireListeProfils(user.uid), local = getProfiles();
  let base = null;
  try { const b = JSON.parse(localStorage.getItem(PROFILS_BASE)); if (b?.uid === user.uid) base = b.liste; } catch (e) { /* aucune */ }
  let liste = !cloud ? local : base ? fusionner(base, local, cloud.liste) : cloud.liste;
  if (!liste.length) liste = cloud?.liste || local;
  if (!cloud || cloud.retrouvee || !egal(liste, cloud.liste)) await ecrireListeProfils(user.uid, liste);
  poser(PROFILES_KEY, JSON.stringify(liste));
  poser(PROFILS_BASE, JSON.stringify({ uid: user.uid, liste }));
  return { liste, nouveau: !cloud };
}

function _notifySyncStatus() {
  if (_onSyncStatusChange) _onSyncStatusChange({ pending: _cloudSyncPending, failed: _cloudSyncFailed });
}

function getActiveProfileId() {
  return localStorage.getItem(ACTIVE_PROFILE_KEY) || null;
}

function setActiveProfileId(id) {
  poser(ACTIVE_PROFILE_KEY, id);
}

function getStorageKey(profileId) {
  return `patrimoine-slv-data-${profileId}`;
}

// Migrate old single-profile data to multi-profile
function migrateOldData() {
  const oldKey = 'patrimoine-slv-data';
  const oldData = localStorage.getItem(oldKey);
  const profiles = getProfiles();

  if (oldData && profiles.length === 0) {
    const profileId = generateId();
    const profile = { id: profileId, name: 'Mon patrimoine', createdAt: new Date().toISOString() };
    poser(PROFILES_KEY, JSON.stringify([profile]));
    setActiveProfileId(profileId);
    poser(getStorageKey(profileId), oldData);
    localStorage.removeItem(oldKey);
    return profileId;
  }

  return null;
}

function loadState(profileId) {
  try {
    const raw = _secours.get(profileId)?.json || localStorage.getItem(getStorageKey(profileId));
    if (raw) return normaliser(JSON.parse(raw));
  } catch (e) { /* illisible : état par défaut */ }
  return JSON.parse(JSON.stringify(defaultState));
}

// Complète un état avec les valeurs par défaut et les migrations de réglages.
// Le cloud passe par là aussi : la seule arrivée d'un nouveau réglage par défaut
// ne doit pas compter comme une modification.
function normaliser(parsed) {
  const mergedParams = { ...defaultState.parametres, ...(parsed.parametres || {}) };
  // Migrate old year-based retirement keys to age-based
  if (mergedParams.anneeRetraiteTauxLegal && !parsed.parametres?.ageRetraiteTauxLegal) {
    const age = mergedParams.ageFinAnnee || 43;
    const currentYear = new Date().getFullYear();
    mergedParams.ageRetraiteTauxLegal = age + (mergedParams.anneeRetraiteTauxLegal - currentYear);
  }
  if (mergedParams.anneeRetraiteTauxPlein && !parsed.parametres?.ageRetraiteTauxPlein) {
    const age = mergedParams.ageFinAnnee || 43;
    const currentYear = new Date().getFullYear();
    mergedParams.ageRetraiteTauxPlein = age + (mergedParams.anneeRetraiteTauxPlein - currentYear);
  }
  delete mergedParams.anneeRetraiteTauxLegal;
  delete mergedParams.anneeRetraiteTauxPlein;
  // Merge suiviDepenses: inject default seed items that don't exist yet
  const existingDepenses = parsed.suiviDepenses || [];
  const existingIds = new Set(existingDepenses.map(d => d.id));
  const seedDepenses = defaultState.suiviDepenses.filter(d => !existingIds.has(d.id));
  const mergedDepenses = [...seedDepenses, ...existingDepenses];

  return {
    ...JSON.parse(JSON.stringify(defaultState)),
    ...parsed,
    suiviDepenses: mergedDepenses,
    actifs: { ...defaultState.actifs, ...(parsed.actifs || {}) },
    passifs: { ...defaultState.passifs, ...(parsed.passifs || {}) },
    parametres: mergedParams
  };
}

// ── Repères de synchronisation ──
// { base, attentes } : identifiants du dernier état commun avec le cloud et des
// envois sans réponse. TOUJOURS écrits dans la foulée des données : avec deux
// onglets ouverts, données et repère restent ainsi du même onglet.
const cleRepere = (pid) => `patrimoine-slv-repere-${pid}`;
let _repere = null; // celui du profil affiché : { pid, uid, base, attentes, videVoulu, ts }
const _secours = new Map(); // mémoire du navigateur pleine : pid → { json, repere }, gardé dans IndexedDB
function _repereEnregistre(pid) {
  if (_secours.has(pid)) return _secours.get(pid).repere;
  try { return JSON.parse(localStorage.getItem(cleRepere(pid))); } catch (e) { return null; }
}
function _lireRepere(pid) {
  if (_repere?.pid === pid) return _repere;
  return { base: null, attentes: [], ...(_repereEnregistre(pid) || {}), pid };
}
// Données + repère : ensemble ou pas du tout. S'il n'y a vraiment plus de place, ils
// vont ensemble en mémoire de secours ; le plus récent des deux (ts) fait foi au réveil.
function _persister(pid, json, repere) {
  const r = { ...repere, ts: Math.max(Date.now(), (repere.ts || 0) + 1) };
  if (_repere?.pid === pid) _repere = r;
  if (poserEnsemble([[getStorageKey(pid), json], [cleRepere(pid), JSON.stringify(r)]])) {
    if (_secours.delete(pid)) Reperes.oterSecours(pid);
  } else {
    _secours.set(pid, { json, repere: r });
    Reperes.garderSecours(pid, json, r);
  }
}
const _jsonDe = (pid) => _secours.get(pid)?.json || localStorage.getItem(getStorageKey(pid));
function _ecrireRepere(pid, champs) {
  const r = { ..._lireRepere(pid), ...champs };
  if (pid === Store._profileId) { _repere = r; _persister(pid, JSON.stringify(Store._state), r); return; }
  const json = _jsonDe(pid);
  if (json) _persister(pid, json, r); else poser(cleRepere(pid), JSON.stringify(r));
}
const cleModif = (pid) => `patrimoine-slv-modif-${pid}`;

function saveState(profileId, state) {
  try {
    const json = JSON.stringify(state);
    // Certains affichages enregistrent sans rien changer : ce n'est pas une saisie
    if (json !== _jsonDe(profileId)) {
      poser(cleModif(profileId), new Date().toISOString());
      _persister(profileId, json, _lireRepere(profileId));
    }
    // Sauvegarde versionnée locale (IndexedDB, 30 versions, best-effort)
    enregistrerVersion(profileId, state, 'saisie', { throttle: true });
    // Horodatage persistant de la derniere saisie — affiche sur Projection
    try { poser('patrimoine-slv-data-maj', new Date().toISOString()); } catch (e) { /* plein */ }
    _sync.signaler(profileId);
    _programmer(profileId, 500);
  } catch (e) {
    console.error('Erreur de sauvegarde:', e);
    showToast('Erreur : espace de stockage insuffisant.', 'error', 8000);
  }
}

// Une fenêtre ouverte ou une saisie en cours travaille sur les données affichées :
// ce qui arrive d'un autre appareil attend qu'elle soit terminée.
let _derniereFrappe = 0;
if (typeof document !== 'undefined') for (const t of ['input', 'keydown']) document.addEventListener(t, () => { _derniereFrappe = Date.now(); }, true);
function _occupe() {
  if (document.querySelector('#app-modal, #app-confirm-modal, #app-prompt-modal')) return true;
  return /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '') && Date.now() - _derniereFrappe < 30000;
}

const _uid = () => { const u = getCurrentUser(); if (!u) throw new Error('non connecté'); return u.uid; };
const _sync = creerSynchro({
  lire: async (pid) => { const d = await lireProfil(_uid(), pid); return d && { ...d, etat: normaliser(d.etat) }; },
  nouvelId: () => generateId(),
  ecrire: (pid, json, attendu, id) => ecrireProfil(_uid(), pid, json, attendu, id, { id: DEVICE_ID, nom: nomAppareil() }),
  preparer: async (pid) => {
    const r = _lireRepere(pid), uid = _uid();
    if (r.uid && r.uid !== uid) _ecrireRepere(pid, { uid, base: null, attentes: [] }); // autre compte
    const { base, attentes } = _lireRepere(pid);
    await Promise.all([base, ...attentes].filter(Boolean).map(id => Reperes.charger(pid, id)));
  },
  base: (pid) => { const { base } = _lireRepere(pid), etat = base && Reperes.etatEnMemoire(pid, base); return etat ? { id: base, etat } : null; },
  poserBase: (pid, b) => { Reperes.garder(pid, b.id, b.etat, _lireRepere(pid).attentes); _ecrireRepere(pid, { uid: _uid(), base: b.id, videVoulu: false }); _modifie(pid); },
  attentes: (pid) => _lireRepere(pid).attentes.map(id => ({ id, etat: Reperes.etatEnMemoire(pid, id) })).filter(a => a.etat),
  poserAttente: async (pid, a) => { await Reperes.garder(pid, a.id, a.etat, [_lireRepere(pid).base, ..._lireRepere(pid).attentes]); _ecrireRepere(pid, { attentes: [..._lireRepere(pid).attentes, a.id].slice(-5) }); },
  lever: (pid, ids) => { const { attentes } = _lireRepere(pid); if (attentes.some(id => ids.includes(id))) _ecrireRepere(pid, { attentes: attentes.filter(id => !ids.includes(id)) }); },
  videVoulu: (pid) => !!_lireRepere(pid).videVoulu,
  local: (pid) => (pid === Store._profileId ? Store._state : _jsonDe(pid) ? loadState(pid) : null),
  occupe: () => _occupe(),
  plusRecent: (pid, d) => (localStorage.getItem(cleModif(pid)) || '') > (d.quand || ''),
  appliquer: (pid, etat, comment, d) => {
    const actif = pid === Store._profileId, avant = actif ? Store._state : loadState(pid);
    if (!vide(avant)) enregistrerVersion(pid, avant, 'avant instantané distant'); // toujours une photo avant
    if (!actif) _persister(pid, JSON.stringify(etat), _lireRepere(pid)); // le repère suit aussitôt (poserBase)
    else {
      Store._state = normaliser(JSON.parse(JSON.stringify(etat))); // enregistré avec son repère par poserBase
      for (const k of JOURNAL_WATCH) { const a = _journalResume(avant, k), b = _journalResume(Store._state, k); if (a !== b) _journalLog('distant', k, `${a}  →  ${b}`); }
    }
    if (d && d.appareil !== undefined) _noterDistant({ updatedAt: d.quand, deviceNom: d.appareil }, comment === 'reuni' ? 'réuni avec cet appareil' : 'appliqué');
    _aSignaler.set(pid, { comment, appareil: d?.appareil || null });
    if (comment === 'remplace') { const m = manquantes(avant, etat); if (m.length) setTimeout(() => _onManquantes?.({ pid, etat: avant, operations: m }), 1200); }
  },
});

// L'écran se redessine une fois données ET repère en place
const _aSignaler = new Map();
function _modifie(pid) {
  const info = _aSignaler.get(pid);
  _aSignaler.delete(pid);
  if (info && pid === Store._profileId) setTimeout(() => _onRemoteChangeCallback?.(info), 0);
}

function _programmer(pid, ms) {
  clearTimeout(_minuteurs.get(pid));
  _minuteurs.set(pid, setTimeout(() => { _minuteurs.delete(pid); _synchroniser(pid).catch(() => {}); }, ms));
}

// Une fenêtre est ouverte : on attend sa fermeture sans interroger le cloud
function _quandLibre(pid) {
  clearTimeout(_minuteurs.get(pid));
  _minuteurs.set(pid, setTimeout(() => (_occupe() ? _quandLibre(pid) : _programmer(pid, 0)), 1000));
}

// Une passe complète pour un profil : lit, réunit si besoin, envoie. En cas d'échec
// rien n'est perdu (tout est en local avec son repère) : on réessaie tout seul.
async function _synchroniser(pid) {
  if (!getCurrentUser()) return 'hors-compte';
  await _pret;
  try {
    const r = await _enCours(() => _sync.lancer(pid));
    if (r === 'reporte') _quandLibre(pid);
    else if (pid === Store._profileId) {
      _aJourLe = Date.now();
      _notifySyncStatus();
      setTimeout(() => _attendentFrais.splice(0).forEach(f => f()), 50); // après l'éventuel réaffichage
    }
    return r;
  } catch (e) {
    _programmer(pid, [4000, 10000, 30000, 60000][Math.min(_essaisRates++, 3)]);
    throw e;
  }
}

const Store = {
  _state: null,
  _profileId: null,
  _onChangeCallbacks: [],

  init() {
    menage();
    // Migrate old data if needed
    migrateOldData();

    let profiles = getProfiles();
    let activeId = getActiveProfileId();

    // Create default profile if none exist
    if (profiles.length === 0) {
      const id = generateId();
      profiles = [{ id, name: 'Mon patrimoine', createdAt: new Date().toISOString() }];
      poser(PROFILES_KEY, JSON.stringify(profiles));
      activeId = id;
      setActiveProfileId(id);
    }

    // Ensure active profile exists
    if (!activeId || !profiles.find(p => p.id === activeId)) {
      activeId = profiles[0].id;
      setActiveProfileId(activeId);
    }

    this._afficher(activeId);
    _pret = _pret || this.chargerSecours().catch(() => false);
    this._migrateInformatif();
    // Don't auto-archive past expenses — let the user close the month manually
    // via the "Clôturer le mois" button to avoid silent data loss
    return this;
  },

  // Migrate: flag known informatif revenue types
  _migrateInformatif() {
    const revenus = this._state.revenus || [];
    const informatifTypes = ['Intéressement', 'Participation'];
    const informatifNames = ['tickets restaurants', 'ticket restaurant', 'tickets restau'];
    let changed = false;
    revenus.forEach(r => {
      if (r.informatif !== undefined) return;
      const isType = informatifTypes.includes(r.type);
      const isName = informatifNames.includes((r.nom || '').toLowerCase());
      if (isType || isName) {
        r.informatif = true;
        changed = true;
      }
    });
    if (changed) saveState(this._profileId, this._state);
  },

  // Archive past months' expenses into archiveDepenses summaries
  _archivePastExpenses() {
    const items = this._state.suiviDepenses || [];
    if (items.length === 0) return;

    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Find items from past months (not current month)
    const pastItems = items.filter(i => {
      const d = new Date(i.date);
      const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return mk < currentMonthKey;
    });

    if (pastItems.length === 0) return;

    // Group past items by month
    const byMonth = {};
    pastItems.forEach(i => {
      const d = new Date(i.date);
      const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!byMonth[mk]) byMonth[mk] = { total: 0, count: 0, categories: {} };
      const montant = Number(i.montant) || 0;
      byMonth[mk].total += montant;
      byMonth[mk].count++;
      const cat = i.categorie || 'Autre';
      byMonth[mk].categories[cat] = (byMonth[mk].categories[cat] || 0) + montant;
    });

    // Merge into archiveDepenses
    if (!this._state.archiveDepenses) this._state.archiveDepenses = [];
    const archive = this._state.archiveDepenses;

    for (const [mk, data] of Object.entries(byMonth)) {
      const existing = archive.find(a => a.mois === mk);
      if (existing) {
        existing.total += data.total;
        existing.count += data.count;
        for (const [cat, val] of Object.entries(data.categories)) {
          existing.categories[cat] = (existing.categories[cat] || 0) + val;
        }
      } else {
        archive.push({ mois: mk, total: data.total, count: data.count, categories: data.categories });
      }
    }

    // Remove archived items from suiviDepenses (keep only current month)
    this._state.suiviDepenses = items.filter(i => {
      const d = new Date(i.date);
      const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return mk >= currentMonthKey;
    });

    saveState(this._profileId, this._state);
  },

  // Cloud sync: load all data from cloud and replace local
  // Renvoie true si le cloud contenait des données pour ce compte
  async syncFromCloud() {
    const user = getCurrentUser();
    if (!user) return false;
    try {
      const { liste, nouveau } = await _enCours(_synchroniserProfils);
      for (const p of liste) await _synchroniser(p.id);
      const active = liste.find(p => p.id === getActiveProfileId()) ? getActiveProfileId() : liste[0].id;
      if (active !== this._profileId) this._afficher(active);
      return !nouveau;
    } catch (e) {
      _programmer(this._profileId, 5000);
      return false;
    }
  },

  // Mémoire du navigateur pleine lors d'une session précédente : les données plus
  // récentes gardées en secours reprennent leur place (true si l'affichage change)
  async chargerSecours() {
    let change = false;
    for (const x of await Reperes.lireSecours()) {
      const local = _repereEnregistre(x.pid);
      if ((x.repere?.ts || 0) <= (local?.ts || 0)) { Reperes.oterSecours(x.pid); continue; }
      _secours.set(x.pid, { json: x.json, repere: x.repere });
      if (x.pid === this._profileId) { this._afficher(x.pid); change = true; }
      _persister(x.pid, x.json, _lireRepere(x.pid)); // et retournent en mémoire normale s'il y a de nouveau la place
    }
    return change;
  },
  pret() { return _pret; },
  memoirePleine() { return _secours.has(this._profileId); },

  _afficher(id) {
    this._profileId = id;
    setActiveProfileId(id);
    _repere = null;
    _repere = _lireRepere(id);
    this._state = loadState(id);
  },

  // Remet les opérations d'un ancien état de cet appareil dans les données actuelles
  remettre(etat) {
    enregistrerVersion(this._profileId, this._state, 'avant restauration');
    this._state = reunir({}, etat, this._state, { localRecent: true });
    saveState(this._profileId, this._state);
  },
  onManquantes(callback) { _onManquantes = callback; },
  manquantesDans(etat) { return manquantes(etat, this._state); },
  lireVersionLocale(id) { return lireVersion(id); },

  // Profile methods
  getProfiles() {
    return getProfiles();
  },

  getActiveProfile() {
    const profiles = getProfiles();
    return profiles.find(p => p.id === this._profileId) || profiles[0];
  },

  createProfile(name) {
    const profiles = getProfiles();
    const id = generateId();
    profiles.push({ id, name, createdAt: new Date().toISOString() });
    saveProfiles(profiles);
    saveState(id, JSON.parse(JSON.stringify(defaultState)));
    return id;
  },

  switchProfile(id) {
    const profiles = getProfiles();
    if (!profiles.find(p => p.id === id)) return false;
    this._afficher(id);
    // Restart real-time listener on the new profile
    if (_unsubscribeRealtime) {
      this.startRealtimeSync(_onRemoteChangeCallback);
    }
    return true;
  },

  renameProfile(id, newName) {
    const profiles = getProfiles();
    const p = profiles.find(pr => pr.id === id);
    if (p) {
      p.name = newName;
      saveProfiles(profiles);
    }
  },

  deleteProfile(id) {
    let profiles = getProfiles();
    if (profiles.length <= 1) return false;
    profiles = profiles.filter(p => p.id !== id);
    saveProfiles(profiles);
    localStorage.removeItem(getStorageKey(id));
    localStorage.removeItem(cleRepere(id));
    if (_secours.delete(id)) Reperes.oterSecours(id);
    if (this._profileId === id) {
      this.switchProfile(profiles[0].id);
    }
    return true;
  },

  // Sauvegardes versionnées locales (page Compte)
  listerVersionsLocales() { return listerVersions(this._profileId); },
  async restaurerVersion(versionId) {
    const etat = await lireVersion(versionId);
    if (!etat) return false;
    // L'état courant est photographié AVANT d'être remplacé (filet du filet)
    await enregistrerVersion(this._profileId, this._state, 'avant restauration');
    this._state = normaliser(etat);
    saveState(this._profileId, this._state);
    _journalLog('local', 'restauration', `version locale restaurée (${versionId})`);
    return true;
  },

  // Data methods
  getAll() {
    return this._state;
  },

  get(path) {
    return path.split('.').reduce((obj, key) => obj?.[key], this._state);
  },

  set(path, value) {
    const keys = path.split('.');
    let obj = this._state;
    for (let i = 0; i < keys.length - 1; i++) {
      obj = obj[keys[i]];
    }
    obj[keys[keys.length - 1]] = value;
    saveState(this._profileId, this._state);
    if (JOURNAL_WATCH.includes(keys[0])) _journalLog('local', path, _journalResume(this._state, keys[0]));
  },

  getJournal() {
    try { return JSON.parse(localStorage.getItem(JOURNAL_KEY) || '[]'); } catch { return []; }
  },

  addItem(path, item) {
    const list = this.get(path);
    list.push({ id: generateId(), ...item });
    saveState(this._profileId, this._state);
  },

  updateItem(path, id, updates) {
    const list = this.get(path);
    const idx = list.findIndex(item => item.id === id);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...updates };
      saveState(this._profileId, this._state);
    }
  },

  removeItem(path, id) {
    const list = this.get(path);
    const idx = list.findIndex(item => item.id === id);
    if (idx !== -1) {
      list.splice(idx, 1);
      saveState(this._profileId, this._state);
    }
  },

  // Compute live soldes for comptes courants (accounting for transactions from vie quotidienne)
  computeLiveSoldes() {
    const comptes = this._state.actifs?.comptesCourants || [];
    const bankNames = this.getBankNames();
    const baseCIC = Number(comptes.find(c => c.id === 'cc-cic')?.solde) || 0;
    const baseTR = Number(comptes.find(c => c.id === 'cc-trade')?.solde) || 0;

    const soldePrecedent = this._state.soldeMoisPrecedent || {};
    const prevCIC = Number(soldePrecedent.cic) || 0;
    const prevTR = Number(soldePrecedent.tr) || 0;

    const items = this._state.suiviDepenses || [];
    const revenus = this._state.suiviRevenus || [];

    const revCIC = revenus.filter(r => r.compte === bankNames.primary).reduce((s, r) => s + (Number(r.montant) || 0), 0);
    const depCIC = items.filter(i => i.compte === bankNames.primary).reduce((s, i) => s + (Number(i.montant) || 0), 0);

    // Même clé de mois « effective » que Vie quotidienne : on saute les mois déjà clôturés
    const archives = this._state.archiveDepenses || [];
    const d = new Date();
    d.setDate(1);
    let monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    while (archives.some(a => a.mois === monthKey)) {
      d.setMonth(d.getMonth() + 1);
      monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }
    const prevDate = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const prevMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const monthIsClosed = false;
    const prevMonthIsClosed = archives.some(a => a.mois === prevMonthKey);
    const depMensuelles = this._state.depensesMensuellesCIC || [];
    const cicCochees = this._state.cicMensuellesCochees || {};
    const cocheesThisMonth = cicCochees[monthKey] || [];
    // Prev-month unclosed: its coches still count until closure
    const prevCocheesIds = prevMonthIsClosed ? [] : (cicCochees[prevMonthKey] || []);
    const totalCochees = (monthIsClosed ? 0 : depMensuelles.filter(d => cocheesThisMonth.includes(d.id)).reduce((s, d) => s + d.montant, 0))
      + depMensuelles.filter(d => prevCocheesIds.includes(d.id)).reduce((s, d) => s + d.montant, 0);

    const revTR = revenus.filter(r => r.compte === bankNames.secondary).reduce((s, r) => s + (Number(r.montant) || 0), 0);
    const depTR = items.filter(i => i.compte === bankNames.secondary).reduce((s, i) => s + (Number(i.montant) || 0), 0);

    const trFeatures = this._state.trFeatures || {};
    const trInterets = Number(trFeatures.interets) || 0;
    const trRoundup = Number(trFeatures.roundup) || 0;

    // TR recurring confirmed (DCA + apports)
    const trConfirmed = this._state.trRecurringConfirmed || {};
    const trConfirmedThisMonth = trConfirmed[monthKey] || { expenses: [], revenues: [] };
    const trConfirmedPrev = prevMonthIsClosed ? {} : (trConfirmed[prevMonthKey] || {});
    const dcaTR = this._state.dcaMensuelsTR || [];
    const revMensuelsTR = this._state.revenusMensuelsTR || [];
    const totalDcaConfirmed = (monthIsClosed ? 0 : dcaTR.filter(d => (trConfirmedThisMonth.expenses || []).includes(d.id)).reduce((s, d) => s + d.montant, 0))
      + dcaTR.filter(d => (trConfirmedPrev.expenses || []).includes(d.id)).reduce((s, d) => s + d.montant, 0);
    const totalRevConfirmed = (monthIsClosed ? 0 : revMensuelsTR.filter(r => (trConfirmedThisMonth.revenues || []).includes(r.id)).reduce((s, r) => s + r.montant, 0))
      + revMensuelsTR.filter(r => (trConfirmedPrev.revenues || []).includes(r.id)).reduce((s, r) => s + r.montant, 0);
    const prelevTR = this._state.prelevementsTR || [];
    const totalPrelevConfirmed = (monthIsClosed ? 0 : prelevTR.filter(p => (trConfirmedThisMonth.prelevements || []).includes(p.id)).reduce((s, p) => s + (Number(p.montant) || 0), 0))
      + prelevTR.filter(p => (trConfirmedPrev.prelevements || []).includes(p.id)).reduce((s, p) => s + (Number(p.montant) || 0), 0);

    // Apports mensuels CIC cochés
    const apportsCIC = this._state.apportsMensuelsCIC || [];
    const apCicCoches = monthIsClosed ? [] : ((this._state.cicApportsCoches || {})[monthKey] || []);
    const totalApportsCIC = apportsCIC.filter(x => apCicCoches.includes(x.id)).reduce((s, x) => s + (Number(x.montant) || 0), 0);

    const result = {
      cic: baseCIC + prevCIC + revCIC - depCIC - totalCochees + totalApportsCIC,
      tr: baseTR + prevTR + revTR + trInterets - depTR - trRoundup - totalDcaConfirmed + totalRevConfirmed - totalPrelevConfirmed
    };

    // Extra banks (mensuelles et apports cochés inclus, comme en Vie quotidienne)
    const extraBanks = bankNames.extra || [];
    const mensuellesExtraAll = this._state.mensuellesExtra || {};
    const extraCocheesAll = this._state.extraMensuellesCochees || {};
    const apportsExtraAll = this._state.apportsExtra || {};
    const extraApCochesAll = this._state.extraApportsCoches || {};
    for (const bank of extraBanks) {
      const baseExtra = Number(comptes.find(c => c.id === 'cc-' + bank.id)?.solde) || 0;
      const prevExtra = Number(soldePrecedent[bank.id]) || 0;
      const revExtra = revenus.filter(r => r.compte === bank.name).reduce((s, r) => s + (Number(r.montant) || 0), 0);
      const depExtra = items.filter(i => i.compte === bank.name).reduce((s, i) => s + (Number(i.montant) || 0), 0);
      const mensLignes = mensuellesExtraAll[bank.id] || [];
      const mensCochees = monthIsClosed ? [] : ((extraCocheesAll[monthKey] || {})[bank.id] || []);
      const totalMensCoche = mensLignes.filter(x => mensCochees.includes(x.id)).reduce((s, x) => s + (Number(x.montant) || 0), 0);
      const apLignes = apportsExtraAll[bank.id] || [];
      const apCoches = monthIsClosed ? [] : ((extraApCochesAll[monthKey] || {})[bank.id] || []);
      const totalApCoche = apLignes.filter(x => apCoches.includes(x.id)).reduce((s, x) => s + (Number(x.montant) || 0), 0);
      result[bank.id] = baseExtra + prevExtra + revExtra - depExtra - totalMensCoche + totalApCoche;
    }

    return result;
  },

  // Get total live CC balance (accounting for transactions)
  totalComptesCourantsLive() {
    const liveSoldes = this.computeLiveSoldes();
    const comptes = this._state.actifs?.comptesCourants || [];
    if (comptes.length === 0) {
      return liveSoldes.cic + liveSoldes.tr;
    }
    return comptes.reduce((s, c) => {
      if (c.id === 'cc-cic') return s + liveSoldes.cic;
      if (c.id === 'cc-trade') return s + liveSoldes.tr;
      // Extra banks
      if (c.id.startsWith('cc-bank-') && liveSoldes[c.id.replace('cc-', '')] !== undefined) {
        return s + liveSoldes[c.id.replace('cc-', '')];
      }
      return s + (Number(c.solde) || 0);
    }, 0);
  },

  // Computed values
  totalActifs() {
    const a = this._state.actifs;
    const immo = a.immobilier.reduce((s, i) => s + (Number(i.valeurActuelle) || 0), 0);
    const plac = a.placements.reduce((s, i) => s + (Number(i.valeur) || 0), 0);
    const epar = a.epargne.reduce((s, i) => s + (Number(i.solde) || 0), 0);
    const cc = this.totalComptesCourantsLive();
    return immo + plac + epar + cc;
  },

  totalPassifs() {
    return this._state.passifs.emprunts.reduce((s, i) => s + (Number(i.capitalRestant) || 0), 0);
  },

  patrimoineNet() {
    return this.totalActifs() - this.totalPassifs();
  },

  totalRevenus() {
    return this._state.revenus.filter(i => !i.informatif).reduce((s, i) => {
      const montant = Number(i.montantMensuel) || 0;
      return s + (i.frequence === 'Annuel' ? montant / 12 : montant);
    }, 0);
  },

  totalDepenses() {
    return this._state.depenses.reduce((s, i) => {
      const montant = Number(i.montantMensuel) || 0;
      return s + (i.frequence === 'Annuel' ? montant / 12 : montant);
    }, 0);
  },

  capaciteEpargne() {
    const mensualites = this._state.passifs.emprunts.reduce((s, i) => s + (Number(i.mensualite) || 0), 0);
    return this.totalRevenus() - this.totalDepenses() - mensualites;
  },

  getDefaults(path) {
    return JSON.parse(JSON.stringify(path.split('.').reduce((obj, key) => obj?.[key], defaultState)));
  },

  resetSection(path) {
    const defaults = this.getDefaults(path);
    this.set(path, defaults);
  },

  reset() {
    enregistrerVersion(this._profileId, this._state, 'avant restauration');
    this._state = JSON.parse(JSON.stringify(defaultState));
    _ecrireRepere(this._profileId, { videVoulu: true }); // effacement demandé : il doit gagner le cloud
    saveState(this._profileId, this._state);
  },

  getBankNames() {
    const names = this._state.bankNames || { primary: 'Banque principale', secondary: 'Banque secondaire' };
    if (!names.extra) names.extra = [];
    return names;
  },

  addBank(name) {
    const names = this.getBankNames();
    const id = 'bank-' + Date.now().toString(36);
    if (!names.extra) names.extra = [];
    names.extra.push({ id, name });
    this.set('bankNames', names);
    // Create compte courant entry
    const actifs = this._state.actifs || {};
    const ccs = actifs.comptesCourants || [];
    ccs.push({ id: 'cc-' + id, nom: name, solde: 0 });
    actifs.comptesCourants = ccs;
    this.set('actifs', actifs);
    return id;
  },

  removeBank(bankId) {
    const names = this.getBankNames();
    const bank = (names.extra || []).find(b => b.id === bankId);
    if (!bank) return;
    names.extra = names.extra.filter(b => b.id !== bankId);
    this.set('bankNames', names);
    // Remove compte courant
    const actifs = this._state.actifs || {};
    actifs.comptesCourants = (actifs.comptesCourants || []).filter(c => c.id !== 'cc-' + bankId);
    this.set('actifs', actifs);
    // Remove related operations
    this.set('suiviDepenses', (this._state.suiviDepenses || []).filter(i => i.compte !== bank.name));
    this.set('suiviRevenus', (this._state.suiviRevenus || []).filter(i => i.compte !== bank.name));
    // Clean up prev/oblig
    const prev = this._state.soldeMoisPrecedent || {};
    delete prev[bankId];
    this.set('soldeMoisPrecedent', prev);
    const oblig = this._state.soldeObligatoire || {};
    delete oblig[bankId];
    this.set('soldeObligatoire', oblig);
    saveState(this._profileId, this._state);
  },

  renameBank(key, newName) {
    const names = this.getBankNames();
    // Handle extra banks
    if (key.startsWith('extra-')) {
      const bankId = key.replace('extra-', '');
      const bank = (names.extra || []).find(b => b.id === bankId);
      if (!bank || bank.name === newName) return;
      const oldName = bank.name;
      bank.name = newName;
      this.set('bankNames', names);
      // Migrate operations
      (this._state.suiviDepenses || []).forEach(i => { if (i.compte === oldName) i.compte = newName; });
      (this._state.suiviRevenus || []).forEach(i => { if (i.compte === oldName) i.compte = newName; });
      // Rename compte courant
      const actifs = this._state.actifs || {};
      const cc = (actifs.comptesCourants || []).find(c => c.id === 'cc-' + bankId);
      if (cc) { cc.nom = newName; this.set('actifs', actifs); }
      saveState(this._profileId, this._state);
      return;
    }
    const oldName = names[key];
    if (!oldName || oldName === newName) return;
    names[key] = newName;
    this.set('bankNames', names);
    // Migrate all suiviDepenses/suiviRevenus entries
    (this._state.suiviDepenses || []).forEach(i => { if (i.compte === oldName) i.compte = newName; });
    (this._state.suiviRevenus || []).forEach(i => { if (i.compte === oldName) i.compte = newName; });
    saveState(this._profileId, this._state);
  },

  exportData() {
    const profile = this.getActiveProfile();
    return JSON.stringify({ profile, data: this._state }, null, 2);
  },

  exportAllProfiles() {
    const profiles = getProfiles();
    const allData = profiles.map(p => ({
      profile: p,
      data: loadState(p.id)
    }));
    return JSON.stringify({ profiles: allData }, null, 2);
  },

  importData(json) {
    try {
      const parsed = JSON.parse(json);
      const data = parsed.data || parsed;
      this._state = { ...JSON.parse(JSON.stringify(defaultState)), ...data };
      saveState(this._profileId, this._state);
      return true;
    } catch {
      return false;
    }
  },

  // Sync status tracking
  onSyncStatusChange(callback) {
    _onSyncStatusChange = callback;
  },

  getSyncStatus() {
    return { pending: _cloudSyncPending, failed: _cloudSyncFailed, raison: _raison, aJourLe: _aJourLe };
  },

  // Les données affichées sont-elles les dernières ? Vrai aussi sans compte.
  donneesFraiches() {
    return !localStorage.getItem('patrimoine-slv-last-sync') || (_aJourLe !== null && !_cloudSyncFailed);
  },
  // Exécute dès que les données sont à jour (tout de suite si elles le sont)
  quandFrais(f) { if (this.donneesFraiches()) f(); else _attendentFrais.push(f); },
  // Vérifie maintenant auprès du cloud ; false s'il est injoignable
  async verifierFrais() {
    if (!localStorage.getItem('patrimoine-slv-last-sync')) return true;
    if (!getCurrentUser()) return false;
    try { await _synchroniser(this._profileId); return true; } catch (e) { return false; }
  },

  clearSyncError() {
    _cloudSyncFailed = false;
    _notifySyncStatus();
  },

  // Relance complète, à la demande (« Erreur sync — Réessayer »)
  async forceSyncToCloud() {
    if (!getCurrentUser()) return false;
    try {
      const { liste } = await _enCours(_synchroniserProfils);
      for (const p of liste) await _synchroniser(p.id);
      return true;
    } catch (e) { return false; }
  },

  // Envoi immédiat du profil affiché
  flushPendingSync() {
    if (getCurrentUser()) _programmer(this._profileId, 0);
  },

  // Start real-time Firestore listener for cross-device sync
  startRealtimeSync(onRemoteChange) {
    this.stopRealtimeSync();
    _onRemoteChangeCallback = onRemoteChange || null;
    _realtimeRetryCount = 0;
    this._startRealtimeListener();
  },

  _startRealtimeListener() {
    const user = getCurrentUser();
    if (!user) return;

    // Pin profileId at subscription time to avoid race conditions
    const subscribedProfileId = this._profileId;
    // Canal continu muet (réseau filtré) : on demande la version en ligne chaque minute
    let vivant = false;
    clearInterval(_veille);
    _veille = setInterval(async () => {
      if (vivant || document.visibilityState !== 'visible' || !getCurrentUser() || this._profileId !== subscribedProfileId) return;
      try { if (await versionEnLigne(user.uid, subscribedProfileId) !== _lireRepere(subscribedProfileId).base) _programmer(subscribedProfileId, 0); } catch (e) { /* prochain tour */ }
    }, 60000);

    // Un changement du cloud n'est qu'un signal : le moteur relit, réunit, envoie
    _unsubscribeRealtime = subscribeToProfile(user.uid, subscribedProfileId, (docData) => {
      _realtimeRetryCount = 0;
      vivant = true;
      if (docData.deviceId === DEVICE_ID || this._profileId !== subscribedProfileId) return;
      if (idVersion(docData) !== _lireRepere(subscribedProfileId).base) _programmer(subscribedProfileId, 0);
    }, (error) => {
      vivant = false;
      console.error('Realtime listener error, will retry:', error);
      _unsubscribeRealtime = null;
      const delay = Math.min(2000 * Math.pow(2, _realtimeRetryCount++), 60000);
      _realtimeRetryTimer = setTimeout(() => this._startRealtimeListener(), delay);
    });
  },

  // Stop the real-time listener
  stopRealtimeSync() {
    if (_realtimeRetryTimer) {
      clearTimeout(_realtimeRetryTimer);
      _realtimeRetryTimer = null;
    }
    if (_unsubscribeRealtime) {
      _unsubscribeRealtime();
      _unsubscribeRealtime = null;
    }
  },

  // Flush pending cloud save immediately (best-effort, for beforeunload)
  flushImmediateSync() {
    if (_minuteurs.has(this._profileId)) _programmer(this._profileId, 0);
  }
};

export { Store, generateId };
