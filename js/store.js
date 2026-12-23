import { isConfigured, getCurrentUser, saveToCloud, loadFromCloud, saveProfilesToCloud, loadProfilesFromCloud, discoverProfilesFromCloud, subscribeToProfile } from './firebase-config.js';
import { showToast, nomAppareil } from './utils.js?v=20261223a';
import { enregistrerVersion, listerVersions, lireVersion } from './versions.js?v=20261223a';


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
    localStorage.setItem('patrimoine-slv-dernier-distant', JSON.stringify({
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
    localStorage.setItem(JOURNAL_KEY, JSON.stringify(j));
  } catch {}
}

// Track cloud sync status
let _cloudSyncPending = 0;
let _cloudSyncFailed = false;
let _onSyncStatusChange = null;
let _metaSyncedThisSession = false;

// Save queue: tracks whether local data is ahead of cloud
let _hasPendingSave = false;
let _cloudSaveTimer = null;
let _lastLocalSaveAt = null; // horodatage de la derniere sauvegarde locale (garde anti-ecrasement)
let _pendingDepuis = null;   // premier envoi cloud encore sans reponse (borne la garde 1)
let _cloudRetryTimer = null;

// Real-time sync
let _unsubscribeRealtime = null;
let _onRemoteChangeCallback = null;
let _realtimeRetryTimer = null;
let _realtimeRetryCount = 0;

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
  localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  const user = getCurrentUser();
  if (user) {
    _cloudSyncPending++;
    _notifySyncStatus();
    saveProfilesToCloud(user.uid, profiles).then(ok => {
      _cloudSyncPending--;
      if (!ok) _cloudSyncFailed = true;
      _notifySyncStatus();
    }).catch(() => {
      _cloudSyncPending--;
      _cloudSyncFailed = true;
      _notifySyncStatus();
    });
  } else {
    _hasPendingSave = true;
  }
}

function _notifySyncStatus() {
  if (_onSyncStatusChange) _onSyncStatusChange({ pending: _cloudSyncPending, failed: _cloudSyncFailed });
}

function getActiveProfileId() {
  return localStorage.getItem(ACTIVE_PROFILE_KEY) || null;
}

function setActiveProfileId(id) {
  localStorage.setItem(ACTIVE_PROFILE_KEY, id);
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
    localStorage.setItem(PROFILES_KEY, JSON.stringify([profile]));
    setActiveProfileId(profileId);
    localStorage.setItem(getStorageKey(profileId), oldData);
    localStorage.removeItem(oldKey);
    return profileId;
  }

  return null;
}

function loadState(profileId) {
  try {
    const key = getStorageKey(profileId);
    const raw = localStorage.getItem(key);
    if (!raw) return JSON.parse(JSON.stringify(defaultState));
    const parsed = JSON.parse(raw);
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
  } catch {
    return JSON.parse(JSON.stringify(defaultState));
  }
}

function saveState(profileId, state) {
  try {
    localStorage.setItem(getStorageKey(profileId), JSON.stringify(state));
    // Sauvegarde versionnée locale (IndexedDB, 30 versions, best-effort)
    enregistrerVersion(profileId, state, 'saisie', { throttle: true });
    _lastLocalSaveAt = new Date().toISOString();
    // Horodatage persistant de la derniere saisie — affiche sur Projection
    try { localStorage.setItem('patrimoine-slv-data-maj', _lastLocalSaveAt); } catch (e) { /* plein */ }
    const user = getCurrentUser();
    if (user) {
      // Debounce cloud saves: wait 500ms for rapid successive changes
      if (_cloudSaveTimer) clearTimeout(_cloudSaveTimer);
      _cloudSaveTimer = setTimeout(() => {
        _pushToCloud(user.uid, profileId, state);
      }, 500);
    } else {
      // Firebase not ready yet — flag for later flush
      _hasPendingSave = true;
    }
  } catch (e) {
    console.error('Erreur de sauvegarde:', e);
    showToast('Erreur : espace de stockage insuffisant.', 'error', 8000);
  }
}

// Actually push state to Firestore with retry on failure
function _pushToCloud(userId, profileId, state) {
  if (_cloudRetryTimer) { clearTimeout(_cloudRetryTimer); _cloudRetryTimer = null; }

  _cloudSyncPending++;
  if (!_pendingDepuis) _pendingDepuis = Date.now();
  _notifySyncStatus();

  // Firestore n'echoue PAS hors ligne : il attend indefiniment la confirmation.
  // Sans delai maximal, un envoi suspendu (PC en veille, onglet gele par le
  // navigateur) laissait le compteur bloque > 0 et la garde 1 rendait l'onglet
  // sourd aux instantanés distants jusqu'au rechargement.
  let regle = false;
  const terminer = () => {
    if (regle) return false;
    regle = true;
    _cloudSyncPending = Math.max(0, _cloudSyncPending - 1);
    if (_cloudSyncPending === 0) _pendingDepuis = null;
    return true;
  };
  const chrono = setTimeout(() => {
    if (!terminer()) return;
    _cloudSyncFailed = true;
    _notifySyncStatus();
    _journalLog('local', 'sync', 'envoi cloud sans réponse (20 s) — nouvel essai programmé');
    _cloudRetryTimer = setTimeout(() => {
      const user = getCurrentUser();
      if (user) _pushToCloud(user.uid, profileId, loadState(profileId));
    }, 5000);
  }, 20000);

  // Ensure profiles metadata is pushed at least once per session
  const metaPromise = !_metaSyncedThisSession
    ? saveProfilesToCloud(userId, getProfiles()).then(ok => {
        if (ok) _metaSyncedThisSession = true;
      }).catch(() => {})
    : Promise.resolve();

  Promise.all([
    saveToCloud(userId, profileId, state, DEVICE_ID, nomAppareil()),
    metaPromise
  ]).then(([ok]) => {
    clearTimeout(chrono);
    if (!terminer()) return; // le delai maximal avait deja repris la main
    if (!ok) {
      _cloudSyncFailed = true;
      _notifySyncStatus();
      // Retry in 5 seconds with current state from localStorage
      _cloudRetryTimer = setTimeout(() => {
        const user = getCurrentUser();
        if (user) {
          const freshState = loadState(profileId);
          _pushToCloud(user.uid, profileId, freshState);
        }
      }, 5000);
    } else {
      _cloudSyncFailed = false;
      _hasPendingSave = false;
      localStorage.setItem('patrimoine-slv-last-sync', new Date().toISOString());
      _notifySyncStatus();
    }
  }).catch(() => {
    clearTimeout(chrono);
    if (!terminer()) return;
    _cloudSyncFailed = true;
    _notifySyncStatus();
    // Retry in 5 seconds
    _cloudRetryTimer = setTimeout(() => {
      const user = getCurrentUser();
      if (user) {
        const freshState = loadState(profileId);
        _pushToCloud(user.uid, profileId, freshState);
      }
    }, 5000);
  });
}

const Store = {
  _state: null,
  _profileId: null,
  _onChangeCallbacks: [],

  init() {
    // Migrate old data if needed
    migrateOldData();

    let profiles = getProfiles();
    let activeId = getActiveProfileId();

    // Create default profile if none exist
    if (profiles.length === 0) {
      const id = generateId();
      profiles = [{ id, name: 'Mon patrimoine', createdAt: new Date().toISOString() }];
      localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
      activeId = id;
      setActiveProfileId(id);
    }

    // Ensure active profile exists
    if (!activeId || !profiles.find(p => p.id === activeId)) {
      activeId = profiles[0].id;
      setActiveProfileId(activeId);
    }

    this._profileId = activeId;
    this._state = loadState(activeId);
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
  async syncFromCloud() {
    const user = getCurrentUser();
    if (!user) return false;

    try {
      // Load profiles from cloud
      let cloudProfiles = await loadProfilesFromCloud(user.uid);

      // Fallback: if meta document is missing, try to discover profiles
      // from the subcollection directly (recovers orphaned data)
      if (!cloudProfiles || cloudProfiles.length === 0) {
        cloudProfiles = await discoverProfilesFromCloud(user.uid);
        // If discovered, rebuild the meta document so future syncs work
        if (cloudProfiles && cloudProfiles.length > 0) {
          await saveProfilesToCloud(user.uid, cloudProfiles);
        }
      }

      if (cloudProfiles && cloudProfiles.length > 0) {
        localStorage.setItem(PROFILES_KEY, JSON.stringify(cloudProfiles));

        // Load each profile's data
        for (const p of cloudProfiles) {
          const cloudData = await loadFromCloud(user.uid, p.id);
          if (cloudData) {
            localStorage.setItem(getStorageKey(p.id), JSON.stringify(cloudData));
          }
        }

        // Re-init with cloud data, preserve active profile if it exists in cloud
        const currentActiveId = getActiveProfileId();
        const activeId = cloudProfiles.find(p => p.id === currentActiveId)
          ? currentActiveId
          : cloudProfiles[0].id;
        this._profileId = activeId;
        setActiveProfileId(activeId);
        this._state = loadState(activeId);
        localStorage.setItem('patrimoine-slv-last-sync', new Date().toISOString());
        _metaSyncedThisSession = true;
        _cloudSyncFailed = false;
        _notifySyncStatus();
        return true;
      }

      // No cloud data at all — push local profiles metadata so it exists for other devices
      // (only push metadata, not data, to avoid overwriting with empty defaults)
      const localProfiles = getProfiles();
      await saveProfilesToCloud(user.uid, localProfiles);
      _metaSyncedThisSession = true;

      // Also push profile data if local has real content
      const hasRealData = localProfiles.some(p => {
        const state = loadState(p.id);
        return (state.actifs?.immobilier?.length > 0) ||
               (state.actifs?.placements?.length > 0) ||
               (state.actifs?.epargne?.length > 0) ||
               (state.revenus?.length > 0) ||
               (state.depenses?.length > 0) ||
               (state.suiviDepenses?.length > 0) ||
               (state.suiviRevenus?.length > 0) ||
               (state.depensesMensuellesCIC?.length > 0) ||
               (state.surplusAnnuel?.length > 0) ||
               (state.userInfo?.prenom);
      });
      if (hasRealData) {
        await this.syncToCloud();
      }
      return false;
    } catch (e) {
      console.error('Sync from cloud error:', e);
      _cloudSyncFailed = true;
      _notifySyncStatus();
      return false;
    }
  },

  // Push all local data to cloud
  async syncToCloud() {
    const user = getCurrentUser();
    if (!user) return false;

    try {
      const profiles = getProfiles();
      await saveProfilesToCloud(user.uid, profiles);
      _metaSyncedThisSession = true;

      for (const p of profiles) {
        const data = loadState(p.id);
        await saveToCloud(user.uid, p.id, data, DEVICE_ID, nomAppareil());
      }
      localStorage.setItem('patrimoine-slv-last-sync', new Date().toISOString());
      _hasPendingSave = false;
      return true;
    } catch (e) {
      console.error('Sync to cloud error:', e);
      return false;
    }
  },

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
    this._profileId = id;
    setActiveProfileId(id);
    this._state = loadState(id);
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
    localStorage.setItem(getStorageKey(this._profileId), JSON.stringify(etat));
    this._state = loadState(this._profileId);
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
    this._state = JSON.parse(JSON.stringify(defaultState));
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
    return { pending: _cloudSyncPending, failed: _cloudSyncFailed };
  },

  clearSyncError() {
    _cloudSyncFailed = false;
    _notifySyncStatus();
  },

  // Force push all data to cloud (retry mechanism)
  async forceSyncToCloud() {
    const user = getCurrentUser();
    if (!user) return false;

    try {
      const profiles = getProfiles();
      const profilesOk = await saveProfilesToCloud(user.uid, profiles);
      if (!profilesOk) throw new Error('Failed to save profiles');

      for (const p of profiles) {
        const data = loadState(p.id);
        const ok = await saveToCloud(user.uid, p.id, data, DEVICE_ID, nomAppareil());
        if (!ok) throw new Error(`Failed to save profile ${p.id}`);
      }
      localStorage.setItem('patrimoine-slv-last-sync', new Date().toISOString());
      _cloudSyncFailed = false;
      _hasPendingSave = false;
      _notifySyncStatus();
      return true;
    } catch (e) {
      console.error('Force sync to cloud error:', e);
      _cloudSyncFailed = true;
      _notifySyncStatus();
      return false;
    }
  },

  // Flush saves that were queued before Firebase was ready
  flushPendingSync() {
    if (!_hasPendingSave) return;
    const user = getCurrentUser();
    if (!user) return;
    _pushToCloud(user.uid, this._profileId, this._state);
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

    _unsubscribeRealtime = subscribeToProfile(user.uid, subscribedProfileId, (docData) => {
      // Ignore our own writes
      if (docData.deviceId === DEVICE_ID) return;

      // Ignore if user switched to a different profile since subscription
      if (this._profileId !== subscribedProfileId) return;

      // Garde 1 — des modifications locales attendent d'etre poussees (debounce
      // ou envoi en cours) : ne JAMAIS les ecraser par un instantane distant.
      // Notre push partira et fera foi ; l'autre appareil recevra notre etat.
      const pendingCoince = _cloudSyncPending > 0 && _pendingDepuis && (Date.now() - _pendingDepuis) > 30000;
      if ((_cloudSaveTimer || _cloudSyncPending > 0) && !pendingCoince) {
        _journalLog('distant', 'ignoré', 'instantané distant ignoré : sauvegarde locale en attente');
        _noterDistant(docData, 'ignoré (sauvegarde locale en attente)');
        return;
      }
      if (pendingCoince) {
        // Envoi local sans reponse depuis > 30 s : on ne reste pas sourd —
        // le compteur est repris en main et l'instantané distant est traité
        _journalLog('distant', 'sync', 'envoi local sans réponse depuis > 30 s — compteur réinitialisé, instantané distant traité');
        _cloudSyncPending = 0;
        _pendingDepuis = null;
      }

      // Garde 2 — instantane plus vieux (ou egal) que notre derniere sauvegarde
      // locale : c'est un echo perime d'un autre appareil, on l'ignore.
      if (_lastLocalSaveAt && docData.updatedAt && docData.updatedAt <= _lastLocalSaveAt) {
        _journalLog('distant', 'ignoré', `instantané distant périmé (${docData.updatedAt} ≤ ${_lastLocalSaveAt})`);
        _noterDistant(docData, 'ignoré (périmé)');
        return;
      }

      try {
        // Photographie de l'état local AVANT l'écrasement par l'instantané
        // distant — LE filet de l'incident « le PC a repoussé du vieux »
        enregistrerVersion(subscribedProfileId, this._state, 'avant instantané distant');
        const remoteState = JSON.parse(docData.data);
        // Journal : noter ce que l'instantané distant change sur les clés de solde
        const avant = {};
        JOURNAL_WATCH.forEach(k => { avant[k] = _journalResume(this._state, k); });
        // Update localStorage and in-memory state
        localStorage.setItem(getStorageKey(subscribedProfileId), JSON.stringify(remoteState));
        this._state = loadState(subscribedProfileId);
        JOURNAL_WATCH.forEach(k => {
          const apres = _journalResume(this._state, k);
          if (apres !== avant[k]) _journalLog('distant', k, `${avant[k]}  →  ${apres}`);
        });
        localStorage.setItem('patrimoine-slv-last-sync', new Date().toISOString());
        _noterDistant(docData, 'appliqué');
        if (_onRemoteChangeCallback) _onRemoteChangeCallback();
      } catch (e) {
        console.error('Error applying remote state:', e);
      }
    }, (error) => {
      console.error('Realtime listener error, will retry:', error);
      _unsubscribeRealtime = null;
      // Retry with exponential backoff (2s, 4s, 8s, max 30s)
      if (_realtimeRetryCount < 5) {
        const delay = Math.min(2000 * Math.pow(2, _realtimeRetryCount), 30000);
        _realtimeRetryCount++;
        _realtimeRetryTimer = setTimeout(() => {
          this._startRealtimeListener();
        }, delay);
      }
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
    if (!_cloudSaveTimer) return;
    clearTimeout(_cloudSaveTimer);
    _cloudSaveTimer = null;
    const user = getCurrentUser();
    if (user) {
      _pushToCloud(user.uid, this._profileId, this._state);
    }
  }
};

export { Store, generateId };
