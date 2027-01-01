const currencyFormatterCents = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const percentFormatter = new Intl.NumberFormat('fr-FR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 2
});

const numberFormatter = new Intl.NumberFormat('fr-FR');

// Règle d'affichage : tous les montants à 2 décimales, jamais arrondis à
// l'euro. L'arrondi au centime neutralise le zéro négatif (pas de « -0,00 € »).
export function formatCurrency(value) {
  return formatCurrencyCents(value);
}

const currencyFormatterEntier = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});

// Exception voulue : Projection patrimoine et Liberté financière affichent à
// l'euro supérieur (elles importent formatCurrencyEuro sous le nom formatCurrency)
export function formatCurrencyEuro(value) {
  const v = Math.ceil(value);
  return currencyFormatterEntier.format(v === 0 ? 0 : v);
}

export function formatCurrencyCents(value) {
  const v = Math.round(value * 100) / 100;
  return currencyFormatterCents.format(v === 0 ? 0 : v);
}

// Nom lisible de CET appareil (persistant, renommable page Compte) —
// transmis avec chaque enregistrement cloud pour savoir d'où vient quoi.
export function nomAppareil() {
  try {
    const n = localStorage.getItem('patrimoine-slv-appareil');
    if (n) return n;
    const ua = navigator.userAgent || '';
    const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iPhone/iPad' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : '';
    const type = /Mobi|Android|iPhone/i.test(ua) ? 'Téléphone' : 'Ordinateur';
    const nom = (type + ' ' + os).trim();
    localStorage.setItem('patrimoine-slv-appareil', nom);
    return nom;
  } catch (e) { return 'Appareil'; }
}

export function formatPercent(value) {
  return percentFormatter.format(value);
}

// Pilules de scénario (Pessimiste / Neutre / Optimiste) + bouton 💾 optionnel —
// partagées entre la projection adulte et la projection enfants (les
// gestionnaires [data-scn-charge] / [data-scn-memoriser] câblent toutes les
// occurrences, où qu'elles soient rendues).
export function pillulesScenario(store, avecMemoriser = false) {
  const scn = store.get('parametres')?.scenariosRendements || {};
  const actif = store.get('parametres')?.scenarioActif || '';
  const pilules = ['pessimiste', 'neutre', 'optimiste'].map(id => {
    const plein = !!scn[id];
    const lbl = id.charAt(0).toUpperCase() + id.slice(1);
    const style = actif === id && plein ? 'background:#1F3A5F;color:#F7F1E8;border-color:#1F3A5F'
      : plein ? 'background:#FCFBF9;color:#39414C;border-color:rgba(85,94,107,.45)'
      : 'background:transparent;color:#9AA0AA;border-color:rgba(173,170,161,.4)';
    return `<button data-scn-charge="${id}" ${plein ? '' : 'disabled'} class="text-[11px] font-semibold px-2.5 py-1 rounded-full border transition ${plein ? 'hover:opacity-80' : 'cursor-default'}" style="${style}" title="${plein ? 'Charger ce jeu de rendements' : 'Vide — mémorise d\'abord tes % dedans (💾)'}">${lbl}</button>`;
  }).join('');
  return pilules + (avecMemoriser ? `<button data-scn-memoriser class="text-[11px] font-semibold px-2 py-1 rounded-lg transition hover:opacity-80" style="color:#947A36;background:rgba(185,160,92,.14)" title="Enregistrer les % actuels (toi + enfants) dans un scénario">💾 Mémoriser sous…</button>` : '');
}

export function formatNumber(value) {
  return numberFormatter.format(value);
}

export function parseNumberInput(str) {
  // 8 decimales, pas 2 : une quantite crypto (0,008216 BTC) doit garder tous
  // ses chiffres ; les montants en euros n'en ont de toute facon jamais plus de 2.
  if (typeof str === 'number') return Math.round(str * 1e8) / 1e8;
  const n = parseFloat(String(str).replace(/\s/g, '').replace(',', '.')) || 0;
  return Math.round(n * 1e8) / 1e8;
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleDateString('fr-FR');
}

// Modal helper - dark Finary theme
// ── DA « Conseiller Horizon » : badge de priorité + carte à liseré ──
export const CONSEIL_PRIO = {
  1: { color: '#f87171', label: 'Prioritaire', text: 'text-red-400', bg: 'bg-red-500/10' },
  2: { color: '#fbbf24', label: 'Important', text: 'text-amber-400', bg: 'bg-amber-500/10' },
  3: { color: '#60a5fa', label: 'Optimisation', text: 'text-blue-400', bg: 'bg-blue-500/10' },
};

export function conseilBadgeHtml(prio) {
  const p = CONSEIL_PRIO[prio] || CONSEIL_PRIO[3];
  return `<span class="inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider ${p.text} ${p.bg} px-2 py-0.5 rounded-full">
    <span class="w-1.5 h-1.5 rounded-full" style="background:${p.color}"></span>${p.label}
  </span>`;
}

export function conseilCardHtml(r, { tag = 'div', attrs = '', extraClass = '' } = {}) {
  const p = CONSEIL_PRIO[r.prio] || CONSEIL_PRIO[3];
  return `<${tag} ${attrs} class="text-left rounded-xl bg-dark-800/60 border border-dark-400/20 px-4 py-3.5 relative overflow-hidden ${extraClass}">
    <span class="absolute left-0 top-0 bottom-0 w-1 rounded-l-xl" style="background:${p.color};opacity:0.7"></span>
    <div class="flex items-center gap-2 mb-1.5">${conseilBadgeHtml(r.prio)}</div>
    <p class="text-sm font-semibold text-gray-100 leading-snug">${r.titre}</p>
    <p class="text-[11px] text-gray-400 mt-1.5 leading-relaxed">${r.texte}</p>
  </${tag}>`;
}

// Toast de notification — visible mobile et desktop
export function showToast(message, type = 'error', duration = 8000) {
  document.getElementById('sync-toast')?.remove();
  const colors = {
    error: 'bg-red-500/90 text-white',
    success: 'bg-accent-green/90 text-dark-900',
    warning: 'bg-amber-500/90 text-dark-900',
    info: 'bg-blue-500/90 text-white'
  };
  const toast = document.createElement('div');
  toast.id = 'sync-toast';
  toast.className = `fixed top-4 left-1/2 -translate-x-1/2 z-[9999] px-5 py-3 rounded-xl shadow-2xl text-sm font-medium max-w-sm text-center ${colors[type] || colors.error}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  if (duration > 0) setTimeout(() => toast.remove(), duration);
}

// Message d'erreur inline dans la modale ouverte (au lieu de fermer sans rien dire)
export function showModalError(message) {
  const body = document.getElementById('modal-body');
  if (!body) return;
  body.querySelector('.modal-error')?.remove();
  const div = document.createElement('div');
  div.className = 'modal-error mt-3 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs';
  div.textContent = message;
  body.appendChild(div);
}

// Modale v2 : onConfirm() === false garde la modale ouverte (validation),
// Escape et clic sur le fond ferment, header/footer fixes (le corps défile),
// présentation bottom-sheet sur mobile.
export function openModal(title, bodyHtml, onConfirm) {
  const existing = document.getElementById('app-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'app-modal';
  modal.className = 'fixed inset-0 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 sm:p-4';
  modal.innerHTML = `
    <div class="bg-dark-700 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] sm:max-h-[90vh] border border-dark-400/50 flex flex-col">
      <div class="px-6 py-4 border-b border-dark-400/50 flex items-center justify-between flex-shrink-0">
        <h3 class="text-lg font-semibold text-gray-100">${title}</h3>
        <button id="modal-close-x" class="text-gray-400 hover:text-gray-100 transition text-2xl leading-none px-2 py-1 -mr-1">&times;</button>
      </div>
      <div class="p-6 overflow-y-auto flex-1" id="modal-body">
        ${bodyHtml}
      </div>
      <div class="p-4 border-t border-dark-400/50 flex justify-end gap-3 flex-shrink-0">
        <button id="modal-cancel" class="px-4 py-2 text-gray-400 hover:text-gray-200 transition rounded-lg hover:bg-dark-500">Annuler</button>
        <button id="modal-confirm" class="px-5 py-2 btn-or rounded-lg transition">Confirmer</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { document.removeEventListener('keydown', onKey); modal.remove(); };
  document.addEventListener('keydown', onKey);
  modal.close = close;

  modal.querySelector('#modal-cancel').addEventListener('click', close);
  modal.querySelector('#modal-close-x').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

  if (onConfirm) {
    const confirmAndClose = () => {
      if (onConfirm() === false) return; // validation refusée → la modale reste ouverte
      close();
    };
    modal.querySelector('#modal-confirm').addEventListener('click', confirmAndClose);
    modal.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); confirmAndClose(); }
    });
  } else {
    modal.querySelector('#modal-confirm').style.display = 'none';
  }

  setTimeout(() => {
    const firstInput = modal.querySelector('input, select');
    if (firstInput) firstInput.focus();
  }, 100);

  return modal;
}

// Confirmation custom (remplace confirm() natif)
export function confirmModal(title, message, onOk, { danger = true, okLabel = null } = {}) {
  const existing = document.getElementById('app-confirm-modal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'app-confirm-modal';
  modal.className = 'fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4';
  modal.innerHTML = `
    <div class="bg-dark-700 rounded-2xl shadow-2xl w-full max-w-sm border border-dark-400/50">
      <div class="p-5">
        <h3 class="text-base font-semibold text-gray-100">${title}</h3>
        ${message ? `<p class="text-sm text-gray-400 mt-2 leading-relaxed">${message}</p>` : ''}
      </div>
      <div class="px-4 pb-4 flex justify-end gap-3">
        <button id="cf-cancel" class="px-4 py-2 text-gray-400 hover:text-gray-200 transition rounded-lg hover:bg-dark-500 text-sm">Annuler</button>
        <button id="cf-ok" class="px-5 py-2 ${danger ? 'bg-red-500/80 hover:bg-red-500 text-white font-medium' : 'btn-or'} rounded-lg transition text-sm">${okLabel || (danger ? 'Supprimer' : 'Confirmer')}</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { document.removeEventListener('keydown', onKey); modal.remove(); };
  document.addEventListener('keydown', onKey);
  modal.querySelector('#cf-cancel').addEventListener('click', close);
  modal.querySelector('#cf-ok').addEventListener('click', () => { close(); onOk(); });
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  setTimeout(() => modal.querySelector('#cf-ok')?.focus(), 50);
  return modal;
}

// Saisie simple custom (remplace prompt() natif)
export function promptModal(title, defaultValue, onConfirm, { label = '', placeholder = '', allowEmpty = false } = {}) {
  const existing = document.getElementById('app-prompt-modal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'app-prompt-modal';
  modal.className = 'fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4';
  modal.innerHTML = `
    <div class="bg-dark-700 rounded-2xl shadow-2xl w-full max-w-sm border border-dark-400/50">
      <div class="p-5 border-b border-dark-400/50">
        <h3 class="text-base font-semibold text-gray-100">${title}</h3>
      </div>
      <div class="p-5">
        ${label ? `<label class="block text-xs text-gray-400 mb-1.5">${label}</label>` : ''}
        <input id="prompt-input" type="text" value="${(defaultValue || '').replace(/"/g, '&quot;')}" placeholder="${placeholder}"
          class="w-full bg-dark-800 border border-dark-400/50 rounded-lg px-3 py-2.5 text-sm text-gray-100 focus:border-accent-green/50 focus:outline-none transition" autofocus />
      </div>
      <div class="p-4 border-t border-dark-400/50 flex justify-end gap-3">
        <button id="prompt-cancel" class="px-4 py-2 text-gray-400 hover:text-gray-200 transition rounded-lg hover:bg-dark-500 text-sm">Annuler</button>
        <button id="prompt-confirm" class="px-5 py-2 btn-or rounded-lg transition text-sm">Confirmer</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  const input = modal.querySelector('#prompt-input');
  input.focus();
  input.select();
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { document.removeEventListener('keydown', onKey); modal.remove(); };
  document.addEventListener('keydown', onKey);
  const confirm = () => { const v = input.value; close(); if (v && v.trim()) onConfirm(v.trim()); else if (allowEmpty) onConfirm(''); };
  modal.querySelector('#prompt-cancel').addEventListener('click', close);
  modal.querySelector('#prompt-confirm').addEventListener('click', confirm);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); confirm(); } });
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  return modal;
}

export function closeModal() {
  const modal = document.getElementById('app-modal');
  if (modal) modal.remove();
}

// Group placement items by envelope+category display key
export function getPlacementGroupKey(p) {
  const env = p.enveloppe || 'Autre';
  const cat = p.categorie || '';
  if (env === 'PEA') {
    if (cat.includes('ETF')) return 'PEA ETF';
    if (cat.includes('Action')) return 'PEA Actions';
    return 'PEA Autre';
  }
  if (env === 'AV') return 'Assurance Vie';
  if (env === 'CTO TR') return 'CTO TR';
  if (env === 'CTO BB') return 'CTO BB';
  if (env === 'CTO') {
    const nom = (p.nom || '').toUpperCase();
    if (nom.includes('BB')) return 'CTO BB';
    if (nom.includes('TR')) return 'CTO TR';
    return 'CTO';
  }
  if (env === 'PEE') return 'PEE';
  if (env === 'Livrets') return 'Livrets';
  return env; // PER, Crypto, Autre
}

// Get the applicable DCA for a given year for a placement
export function getDcaForYear(placement, year) {
  const baseDca = Number(placement.dcaMensuel) || 0;
  // Stop DCA after end year
  const finAnnee = Number(placement.dcaFinAnnee) || 0;
  if (finAnnee > 0 && year > finAnnee) return 0;

  const overrides = (placement.dcaOverrides || []).sort((a, b) => a.fromYear - b.fromYear);
  if (!overrides.length) return baseDca;

  // Find the most recent override that applies (fromYear <= year)
  let applicable = baseDca;
  for (const ov of overrides) {
    if (ov.fromYear <= year) {
      applicable = Number(ov.dcaMensuel) || 0;
    }
  }
  return applicable;
}

// Micro-investissements (Saveback + Round-up TR) : moyennes mensuelles calculées sur les derniers mois clôturés
export function computeMicroInvestMoyennes(state) {
  const arch = (state.archiveDepenses || []).filter(a => a.trSaveback !== undefined || a.trRoundup !== undefined);
  const derniers = arch.slice(-6);
  const n = derniers.length;
  const trF = state.trFeatures || {};
  // Sans mois clôturé, on estime avec les valeurs du mois en cours
  const sbMoy = n ? derniers.reduce((s, a) => s + (Number(a.trSaveback) || 0), 0) / n : (Number(trF.saveback) || 0);
  const ruMoy = n ? derniers.reduce((s, a) => s + (Number(a.trRoundup) || 0), 0) / n : (Number(trF.roundup) || 0);
  return { sbMoy: Math.round(sbMoy * 100) / 100, ruMoy: Math.round(ruMoy * 100) / 100, nbMois: n };
}

// Retrouve le placement cible d'un micro-investissement : ISIN exact d'abord, sinon nom contenant le produit
export function findPlacementCible(state, isin, produit) {
  const placements = state.actifs?.placements || [];
  const i = (isin || '').trim().toUpperCase();
  if (i) { const p = placements.find(x => (x.isin || '').trim().toUpperCase() === i); if (p) return p; }
  const q = (produit || '').trim().toLowerCase();
  if (q) { const p = placements.find(x => (x.nom || '').toLowerCase().includes(q)); if (p) return p; }
  return null;
}

// Projection engine - per-placement simulation with DCA and Air Liquide
// overrides: optional object to override store values for scenario comparisons
//   { rendementPlacements, rendementImmobilier, rendementEpargne, inflation,
//     dcaMultiplier, extraDcaByGroup, extraTransfers, projectionYears }
// Age atteint au 31 decembre de l'annee en cours. La date de naissance du
// profil fait foi quand elle est renseignee (annee courante - annee de
// naissance) ; sinon on retombe sur le parametre saisi. Un parametre perime
// ne peut ainsi plus fausser les ages affiches.
/** Part d'année restant à courir (1 au 1er janvier, 0 au 31 décembre). */
export const resteAnnee = (d = new Date()) => Math.max(0, (new Date(d.getFullYear() + 1, 0, 1) - d) / (365.25 * 86400000));

export function ageFinAnneeDepuis(userInfo, params, maintenant = new Date()) {
  const dn = userInfo?.dateNaissance;
  if (dn) {
    const a = new Date(dn).getFullYear();
    if (a > 1900 && a < 2100) return maintenant.getFullYear() - a;
  }
  return Number(params?.ageFinAnnee) || 43;
}

export function computeProjection(store, overrides = {}) {
  const state = store.getAll();
  const params = state.parametres;
  const years = overrides.projectionYears || params.projectionYears || 30;
  const now = overrides.maintenant ? new Date(overrides.maintenant) : new Date(); // une année passée se relit à sa date
  const currentCalendarYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-based (0=Jan, 11=Dec)
  const remainingMonths = 12 - currentMonth; // months left including current month
  const inflation = overrides.inflation ?? params.inflationRate ?? 0.02;
  const ageFinAnnee = ageFinAnneeDepuis(state.userInfo, params, now);
  const ageRetraite = params.ageRetraite || 64;
  const ageRetraitePEE = ageRetraite;
  const rendImmo = overrides.rendementImmobilier ?? params.rendementImmobilier ?? 0.02;

  const totalImmo = state.actifs.immobilier.reduce((s, i) => s + (Number(i.valeurActuelle) || 0), 0);
  const totalEpar = state.actifs.epargne.reduce((s, i) => s + (Number(i.solde) || 0), 0);

  // Weighted average rendement for epargne
  let eparRendTotal = 0, eparWeightTotal = 0;
  state.actifs.epargne.forEach(e => {
    const sol = Number(e.solde) || 0;
    const taux = Number(e.tauxInteret) || 0.02;
    eparRendTotal += taux * sol;
    eparWeightTotal += sol;
  });
  const rendEpar = overrides.rendementEpargne ?? (eparWeightTotal > 0 ? eparRendTotal / eparWeightTotal : 0.02);

  // Actualisations: real values entered by user for past years
  const rawActualisations = params.actualisations || {};
  const actualisationsMensuelles = state.actualisationsMensuelles || {};
  const effectiveActualisations = { ...rawActualisations };
  const currentYearStr = String(currentCalendarYear);
  const currentYearMonths = Object.keys(actualisationsMensuelles)
    .filter(k => k.startsWith(currentYearStr + '-'))
    .sort();
  if (currentYearMonths.length > 0 && !effectiveActualisations[currentYearStr]) {
    const latestMonthly = actualisationsMensuelles[currentYearMonths[currentYearMonths.length - 1]];
    effectiveActualisations[currentYearStr] = {
      placements: latestMonthly.placements || {},
      ...(latestMonthly.epargne !== undefined ? { epargne: latestMonthly.epargne } : {}),
      ...(latestMonthly.immobilier !== undefined ? { immobilier: latestMonthly.immobilier } : {}),
      _fromMonthly: currentYearMonths[currentYearMonths.length - 1]
    };
  }
  const actualisations = effectiveActualisations;

  // Capital transfers (épargne/héritage → placement)
  const capitalTransfers = params.capitalTransfers || [];

  // Surplus annuel (manually entered yearly surplus → adds to liquidités)
  const surplusAnnuel = state.surplusAnnuel || [];
  const surplusByYear = {};
  surplusAnnuel.forEach(s => { surplusByYear[Number(s.year)] = Number(s.montant) || 0; });

  // Mouvements par année (new system: array of transfers per year)
  const mouvementsParAnnee = state.mouvementsParAnnee || {};

  // Micro-investissements : si params.inclureMicroInvest, la moyenne mensuelle Saveback / Round-up
  // s'ajoute au DCA mensuel du placement cible (opt-in : sans le paramètre, comportement inchangé)
  const microDcaParId = {};
  if (params.inclureMicroInvest) {
    const trF = state.trFeatures || {};
    const { sbMoy, ruMoy } = computeMicroInvestMoyennes(state);
    const cibleSb = findPlacementCible(state, trF.savebackIsin, trF.savebackProduit || 'bitcoin');
    const cibleRu = findPlacementCible(state, trF.roundupIsin, trF.roundupProduit || 'cto');
    if (cibleSb && sbMoy > 0) microDcaParId[cibleSb.id] = (microDcaParId[cibleSb.id] || 0) + sbMoy;
    if (cibleRu && ruMoy > 0) microDcaParId[cibleRu.id] = (microDcaParId[cibleRu.id] || 0) + ruMoy;
  }

  // Build per-placement simulation state
  const rendementPlacements = params.rendementPlacements || {};
  const cashInjectionsParams = params.cashInjections || {};
  // Per-group rendement overrides from profile (e.g. { 'PEA ETF': 0.10, 'CTO': 0.08, ... })
  const overrideRendGroupes = overrides.rendementGroupes || {};
  const overrideRendPlac = overrides.rendementPlacements; // global fallback override
  const placSims = state.actifs.placements.map(p => {
    const gk = getPlacementGroupKey(p);
    // Determine sub-group for profile matching:
    // PEA Actions = individual stocks in PEA (Air Liquide, Schneider, Legrand, etc.)
    // PEA ETF = ETFs in PEA
    const isPEA = gk.startsWith('PEA');
    const isAction = isPEA && !p.isin?.startsWith?.('IE') && !p.isin?.startsWith?.('LU') && !p.isin?.startsWith?.('FR001') && (p.isAirLiquide || p.quantite > 0);
    const profileGroupKey = isPEA ? (isAction ? 'PEA Actions' : 'PEA ETF') : gk;
    // Priority: per-group profile override > global override > per-placement override > placement's own rendement > fallback
    const defaultRend = params.rendementPlacementsDefaut || 0.05;
    let rend;
    if (overrideRendGroupes[profileGroupKey] !== undefined) {
      rend = overrideRendGroupes[profileGroupKey];
    } else if (overrideRendGroupes[gk] !== undefined) {
      rend = overrideRendGroupes[gk];
    } else if (overrideRendPlac !== undefined) {
      rend = overrideRendPlac;
    } else if (rendementPlacements[p.id] !== undefined) {
      rend = rendementPlacements[p.id];
    } else {
      rend = Number(p.rendement) || defaultRend;
    }
    // Annual fees (frais annuels) reduce the effective rendement
    const fraisAnnuels = Number(p.fraisAnnuels) || 0;
    const fraisRate = fraisAnnuels / 100; // convert percentage to decimal
    const rendAfterFees = rend - fraisRate;
    // Cash injections: placement-level (actifs) takes priority, fallback to parametres
    const placInj = p.cashInjections || [];
    const paramInj = cashInjectionsParams[p.id] || [];
    const mergedInj = placInj.length > 0 ? placInj : paramInj;
    // Use valeur if set, otherwise fall back to apport as starting capital
    const initialValue = (Number(p.valeur) || 0) || (Number(p.apport) || 0);
    // Compute envelope age in years at simulation start
    const enveloppe = p.enveloppe || p.type || '';
    const dateOuv = p.dateOuverture ? new Date(p.dateOuverture) : null;
    const envelopeAgeAtStart = dateOuv ? (now - dateOuv) / (365.25 * 24 * 3600 * 1000) : 0;
    return {
    groupKey: gk,
    id: p.id,
    nom: p.nom || '',
    value: initialValue,
    apportInitial: Number(p.apport) || initialValue, // real money invested (for PEA ceiling)
    valeurInitiale: initialValue, // valeur de départ (recyclage PEE : étalement du stock)
    rendement: rendAfterFees,
    rendementBrut: rend,
    fraisRate: fraisRate,
    enveloppe,
    envelopeAgeAtStart,
    dcaMensuel: Number(p.dcaMensuel) || 0,
    dcaOverrides: (p.dcaOverrides || []).sort((a, b) => a.fromYear - b.fromYear),
    cashInjections: mergedInj.sort((a, b) => a.year - b.year),
    peeContributions: (p.peeContributions || []).sort((a, b) => a.year - b.year),
    isPEE: (p.enveloppe || p.type) === 'PEE',
    isAirLiquide: !!p.isAirLiquide,
    loyaltyEligible: !!p.loyaltyEligible,
    quantite: Number(p.quantite) || 0,
    prixAction: (Number(p.quantite) > 0 && Number(p.valeur) > 0)
      ? Number(p.valeur) / Number(p.quantite) : 0,
    dividendeParAction: Number(p.dividendeParAction) || 3.30,
    croissanceDividende: Number(p.croissanceDividende) || 0.08,
    _source: p
  };
  });

  // PEA overflow: when PEA ceiling is reached, DCA is redirected to configured targets
  // Users can configure peaOverflowTargets: [{ category: 'cto'|'av'|'bitcoin'|'epargne', pct }]
  // If no targets configured, falls back to a virtual CTO placement
  const peaOverflowTargets = params.peaOverflowTargets || [];

  // Compute average rendement per category from existing placements
  const categoryRendements = {};
  const catGroups = { cto: [], av: [], bitcoin: [] };
  placSims.forEach(ps => {
    if (ps.groupKey.startsWith('CTO')) catGroups.cto.push(ps.rendement);
    else if (ps.groupKey === 'Assurance Vie') catGroups.av.push(ps.rendement);
    else if (ps.groupKey === 'Crypto') catGroups.bitcoin.push(ps.rendement);
  });
  const defaultRendPlac = params.rendementPlacementsDefaut || 0.05;
  categoryRendements.cto = catGroups.cto.length > 0 ? catGroups.cto.reduce((a, b) => a + b, 0) / catGroups.cto.length : defaultRendPlac;
  categoryRendements.av = catGroups.av.length > 0 ? catGroups.av.reduce((a, b) => a + b, 0) / catGroups.av.length : 0.02;
  categoryRendements.bitcoin = catGroups.bitcoin.length > 0 ? catGroups.bitcoin.reduce((a, b) => a + b, 0) / catGroups.bitcoin.length : defaultRendPlac;
  categoryRendements.epargne = rendEpar;

  const rendCTO = categoryRendements.cto;
  const firstCtoGk = placSims.find(ps => ps.groupKey.startsWith('CTO'))?.groupKey || 'CTO';
  const ctoOverflow = {
    groupKey: firstCtoGk,
    id: '__cto_overflow__',
    value: 0,
    rendement: rendCTO,
    dcaMensuel: 0,
    dcaOverrides: [],
    cashInjections: [],
    isAirLiquide: false,
    totalApports: 0,
    totalGains: 0
  };
  // Only add CTO overflow as a real sim if needed (no targets configured, or targets don't cover 100%)
  const overflowTargetTotal = peaOverflowTargets.reduce((s, t) => s + (Number(t.pct) || 0), 0);
  const needsCTOFallback = overflowTargetTotal < 100;
  if (needsCTOFallback || peaOverflowTargets.length === 0) {
    placSims.push(ctoOverflow);
  }

  // AV overflow: when AV ceiling (300k) is reached, DCA is redirected to configured targets
  const avOverflowTargets = params.avOverflowTargets || [];
  const rendAVFallback = categoryRendements.cto;
  const avOverflow = {
    groupKey: firstCtoGk,
    id: '__av_overflow__',
    value: 0,
    rendement: rendAVFallback,
    dcaMensuel: 0,
    dcaOverrides: [],
    cashInjections: [],
    isAirLiquide: false,
    totalApports: 0,
    totalGains: 0
  };
  const avOverflowTargetTotal = avOverflowTargets.reduce((s, t) => s + (Number(t.pct) || 0), 0);
  const needsAVCTOFallback = avOverflowTargetTotal < 100;
  if (needsAVCTOFallback || avOverflowTargets.length === 0) {
    placSims.push(avOverflow);
  }

  // Discover unique group keys from placements with custom sort order
  const groupKeysSet = new Set();
  placSims.forEach(ps => groupKeysSet.add(ps.groupKey));
  const GROUP_KEY_ORDER = ['PEA Actions', 'PEA ETF', 'PEA Autre', 'CTO TR', 'CTO BB', 'CTO', 'Crypto', 'Assurance Vie', 'PEE', 'PER', 'Livrets'];
  const groupKeys = [...groupKeysSet].sort((a, b) => {
    const ia = GROUP_KEY_ORDER.indexOf(a);
    const ib = GROUP_KEY_ORDER.indexOf(b);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  let emprunts = state.passifs.emprunts.map(e => ({
    capitalRestant: Number(e.capitalRestant) || 0,
    tauxAnnuel: Number(e.tauxInteret) || 0,
    mensualite: Number(e.mensualite) || 0,
    dureeRestanteMois: Number(e.dureeRestanteMois) || 0
  }));

  // moisParAn : prélèvements sur 10/11 mois (taxe foncière, énergie) lissés sur 12
  const revenusMensuels = state.revenus.filter(i => !i.informatif).reduce((s, i) => {
    const montant = Number(i.montantMensuel) || 0;
    return s + (i.frequence === 'Annuel' ? montant / 12 : montant * ((Number(i.moisParAn) || 12) / 12));
  }, 0);
  const depensesMensuelles = state.depenses.reduce((s, i) => {
    const montant = Number(i.montantMensuel) || 0;
    return s + (i.frequence === 'Annuel' ? montant / 12 : montant * ((Number(i.moisParAn) || 12) / 12));
  }, 0);

  // (Ancien mecanisme Saveback/Round-up estime en % des depenses : supprime.
  //  Les micro-investissements passent par l'option explicite « Inclure les
  //  micro-investissements », basee sur les moyennes reelles et la cible choisie.)

  // Heritage injections by year offset
  const heritageItems = (state.heritage || []).filter(h => h.dateInjection && h.montant);
  const currentYear = currentCalendarYear;
  const heritageByYear = {};
  heritageItems.forEach(h => {
    const injectionYear = new Date(h.dateInjection).getFullYear();
    const yearOffset = injectionYear - currentYear;
    if (yearOffset >= 0 && yearOffset <= years) {
      if (!heritageByYear[yearOffset]) heritageByYear[yearOffset] = { immo: 0, liq: 0 };
      if (h.type === 'Immobilier') heritageByYear[yearOffset].immo += Number(h.montant) || 0;
      else heritageByYear[yearOffset].liq += Number(h.montant) || 0;
    }
  });

  const ccTotal = (state.actifs.comptesCourants || []).reduce((s, i) => s + (Number(i.solde) || 0), 0);
  const snapshots = [];
  let immo = totalImmo;
  let epar = totalEpar;
  let heritage = 0;
  let donation = 0;
  let surplus = 0;
  let revenus = revenusMensuels;
  let depenses = depensesMensuelles;

  // Track cumulative apports and gains per placement for tax computation
  const PEA_PLAFOND = 150000;  // Plafond sur les apports uniquement
  const AV_PLAFOND = 300000;   // Plafond sur la valeur totale (apports + gains)
  let peaApportsCumules = 0;
  placSims.forEach(ps => {
    ps.totalApports = ps.value; // initial value counts as apport (for gains tracking)
    ps.totalGains = 0;
    if (ps.groupKey.startsWith('PEA')) {
      // Use real apport (not market value) for PEA ceiling tracking
      peaApportsCumules += ps.apportInitial;
    }
  });
  // Helper: find a placement sim by overflow category
  function findSimByCategory(cat, excludeId) {
    if (cat === 'cto') return placSims.find(ps => ps.groupKey.startsWith('CTO') && ps.id !== (excludeId || ''));
    if (cat === 'cto_tr') return placSims.find(ps => ps.groupKey === 'CTO TR');
    if (cat === 'cto_bb') return placSims.find(ps => ps.groupKey === 'CTO BB');
    if (cat === 'av') return placSims.find(ps => ps.groupKey === 'Assurance Vie');
    if (cat === 'bitcoin') return placSims.find(ps => ps.groupKey === 'Crypto');
    return null;
  }
  // Helper: compute total current value of all AV placements (for value-based ceiling)
  const getAvTotalValue = () => placSims.filter(p => p.groupKey === 'Assurance Vie').reduce((sum, p) => sum + p.value, 0);
  // Routeur d'excédent de plafond : un montant qui ne rentre pas dans un PEA
  // plein (origine 'PEA') ou une AV pleine (origine 'AV') suit les cartes
  // « PEA plein » / « AV pleine » du profil, en cascade (PEA → AV → CTO…),
  // et finit en épargne en tout dernier recours — rien ne s'évapore jamais.
  function routerExcedent(montant, origine, profondeur = 0) {
    if (!(montant > 0)) return;
    if (profondeur >= 3) { epar += montant; return; }
    const targets = origine === 'PEA' ? peaOverflowTargets : avOverflowTargets;
    let restant = montant;
    for (const target of targets) {
      let part = Math.min(restant, montant * (Number(target.pct) || 0) / 100);
      if (part <= 0) continue;
      if (target.category === 'epargne') { epar += part; restant -= part; continue; }
      if (target.category === 'donation') { donation += part; restant -= part; continue; }
      if (target.category === 'av') {
        if (origine === 'AV') continue; // pas de boucle AV → AV
        const sim = findSimByCategory('av');
        const ok = sim ? Math.min(part, Math.max(0, AV_PLAFOND - getAvTotalValue())) : 0;
        if (ok > 0) { sim.value += ok; sim.totalApports += ok; }
        restant -= part;
        if (part - ok > 0) routerExcedent(part - ok, 'AV', profondeur + 1); // AV pleine → sa carte à elle
        continue;
      }
      const sim = findSimByCategory(target.category);
      if (sim) { sim.value += part; sim.totalApports += part; restant -= part; }
    }
    if (restant > 0) epar += restant; // cartes absentes ou incomplètes → épargne
  }
  // Crédit « vers le PEA » (recyclage PEE, transferts) : réparti entre les
  // lignes PEA au prorata de leur DCA — la stratégie d'investissement du
  // profil, chaque ligne gardant SON rendement — à défaut au prorata des
  // valeurs (et à parts égales si tout est vide). Avant : tout partait
  // arbitrairement sur la première ligne PEA de la liste.
  function crediterPEA(montant) {
    const peas = placSims.filter(x => x.groupKey.startsWith('PEA') && x.id !== '__cto_overflow__');
    if (!peas.length || !(montant > 0)) return false;
    let poids = peas.map(p => Number(p.dcaMensuel) || 0);
    let somme = poids.reduce((a, b) => a + b, 0);
    if (somme <= 0) { poids = peas.map(p => Math.max(0, p.value)); somme = poids.reduce((a, b) => a + b, 0); }
    if (somme <= 0) { poids = peas.map(() => 1); somme = peas.length; }
    peas.forEach((p, i) => { const part = montant * poids[i] / somme; p.value += part; p.totalApports += part; });
    return true;
  }
  // Crédite un montant NET vers une cible nommée (cartes Recyclage / retraite
  // PEE) : plafonds PEA/AV respectés, excédent routé par les cartes « PEA
  // plein » / « AV pleine », épargne en dernier recours — rien ne se perd.
  function crediterCible(cible, montant) {
    if (!(montant > 0)) return;
    if (cible === 'Épargne' || cible === 'Epargne') { epar += montant; return; }
    if (cible === 'PEA') {
      let credit = Math.min(montant, Math.max(0, PEA_PLAFOND - peaApportsCumules));
      if (credit > 0) { if (crediterPEA(credit)) peaApportsCumules += credit; else credit = 0; }
      if (montant - credit > 0) routerExcedent(montant - credit, 'PEA');
      return;
    }
    if (cible === 'Assurance Vie') {
      const destAV = placSims.find(x => x.groupKey === 'Assurance Vie');
      const credit = destAV ? Math.min(montant, Math.max(0, AV_PLAFOND - getAvTotalValue())) : 0;
      if (credit > 0) { destAV.value += credit; destAV.totalApports += credit; }
      if (montant - credit > 0) routerExcedent(montant - credit, 'AV');
      return;
    }
    let destSim = null;
    if (cible === 'CTO (tous)' || cible === 'CTO') destSim = placSims.find(x => x.groupKey.startsWith('CTO') && x.id !== '__cto_overflow__');
    else if (cible === 'CTO TR') destSim = placSims.find(x => x.groupKey === 'CTO TR');
    else if (cible === 'CTO BB') destSim = placSims.find(x => x.groupKey === 'CTO BB');
    else if (cible === 'Bitcoin') destSim = placSims.find(x => x.groupKey === 'Crypto');
    if (destSim) { destSim.value += montant; destSim.totalApports += montant; }
    else epar += montant; // cible introuvable → épargne
  }
  let cumulInterets = 0;
  let fraisCumules = 0;
  const PFU_RATE = params.tauxPFU || 0.314;  // Prélèvement Forfaitaire Unique: 12.8% IR + 18.6% PS (2026)
  const PS_RATE = params.tauxPS || 0.186;   // PS sur revenus du capital (CSG relevée, 2026) — PEA > 5 ans, PEE
  const AV_PS_RATE = params.tauxPSAV || 0.172; // PS assurance vie au dénouement (inchangés)
  // AV : transmission au décès (jamais de rachat) → gains exonérés d'IR,
  // seuls les prélèvements sociaux (PS_RATE) sont dus au dénouement

  // Compute tax rate for a placement based on envelope type and age
  function getPlacementTaxRate(ps, simulationYear) {
    const envelopeAge = ps.envelopeAgeAtStart + simulationYear;
    const gk = ps.groupKey;
    const isPEA = gk.startsWith('PEA');
    const isAV = gk === 'Assurance Vie';
    const isPEE = ps.isPEE;

    if (isPEA) {
      return envelopeAge >= 5 ? PS_RATE : PFU_RATE;
    }
    if (isAV) {
      // Transmission au décès (jamais de rachat) : gains exonérés d'IR,
      // seuls les prélèvements sociaux sont dus au dénouement du contrat
      return AV_PS_RATE;
    }
    if (isPEE) {
      return PS_RATE;
    }
    return PFU_RATE;
  }

  const cashOutYear = params.cashOutYear ? Number(params.cashOutYear) : null;
  let cashedOut = false;

  // Ancrage sur les actualisations passees : une cloture validee pour une annee
  // deja ecoulee (ex. "fin 2026" saisie debut janvier 2027) sert d'etat initial,
  // sinon elle serait ignoree des que l'annee calendaire a tourne.
  let moisEpar0 = remainingMonths, moisImmo0 = remainingMonths;
  Object.keys(actualisations).map(Number).filter(y => y >= 2000 && y < currentCalendarYear).sort((a, b) => a - b).forEach(py => {
    const actu = actualisations[String(py)];
    if (!actu) return;
    // Base au 31 décembre dernier : l'année en cours se projette alors sur 12 mois
    // entiers, quel que soit le mois où l'on regarde (sinon « fin 2027 » perdrait
    // un mois de versements à chaque mois qui passe)
    const veille = py === currentCalendarYear - 1;
    if (veille && actu.epargne !== undefined) moisEpar0 = 12;
    if (veille && actu.immobilier !== undefined) moisImmo0 = 12;
    if (actu.placements || actu.apports) {
      placSims.forEach(ps => {
        if (ps.id === '__cto_overflow__') return;
        if (veille && actu.placements && actu.placements[ps.id] !== undefined) ps.mois0 = 12;
        const realApports = actu.apports && actu.apports[ps.id] !== undefined ? Number(actu.apports[ps.id]) : undefined;
        if (realApports !== undefined) ps.totalApports = realApports;
        if (actu.placements && actu.placements[ps.id] !== undefined) {
          const realValue = Number(actu.placements[ps.id]);
          ps.totalGains = realValue - ps.totalApports;
          ps.value = realValue;
          if (ps.isAirLiquide && ps.prixAction > 0) {
            ps.quantite = realValue / ps.prixAction;
          }
        } else if (realApports !== undefined) {
          ps.totalGains = ps.value - ps.totalApports;
        }
      });
    }
    if (actu.epargne !== undefined) epar = Number(actu.epargne);
    if (actu.immobilier !== undefined) immo = Number(actu.immobilier);
    if (actu.surplus !== undefined) surplus = Number(actu.surplus);
    if (actu.donation !== undefined) donation = Number(actu.donation);
  });
  // Plafond du PEA : compté depuis la même base que les versements à venir
  if (placSims.some(ps => ps.mois0)) peaApportsCumules = placSims.filter(ps => ps.groupKey.startsWith('PEA')).reduce((t, ps) => t + (ps.mois0 ? ps.totalApports : ps.apportInitial || 0), 0);
  const mois0Max = Math.max(remainingMonths, ...placSims.map(ps => ps.mois0 || 0));

  for (let year = 0; year <= years; year++) {
    // Inject heritage
    if (heritageByYear[year]) {
      immo += heritageByYear[year].immo;
      heritage += heritageByYear[year].liq;
    }

    // Inject surplus annuel (adds to liquidités/épargne)
    const calYearForSurplus = currentCalendarYear + year;
    if (surplusByYear[calYearForSurplus]) {
      surplus += surplusByYear[calYearForSurplus];
      epar += surplusByYear[calYearForSurplus];
    }

    // --- Grow assets FIRST, then snapshot (so year 0 = end of current year) ---
    const monthsInPeriod = (year === 0) ? remainingMonths : 12;
    const periodFraction = monthsInPeriod / 12;
    const moisDe = (ps) => (year === 0 ? ps.mois0 || remainingMonths : 12), moisMax = year === 0 ? mois0Max : 12;
    const fractionEpar = (year === 0 ? moisEpar0 : 12) / 12;

    // Immobilier
    immo *= (1 + rendImmo * (year === 0 ? moisImmo0 : 12) / 12);

    // Épargne (save pre-growth values for interest tracking)
    const eparAvantCroissance = epar;
    epar *= (1 + rendEpar * fractionEpar);

    // Héritage liquide
    const heritageAvantCroissance = heritage;
    if (heritage > 0) heritage *= (1 + rendEpar * periodFraction);

    const currentAge = ageFinAnnee + year;
    // Capital transfers (épargne/héritage/CTO → placement) — skip after cash out
    const calYear = currentYear + year;
    if (!cashedOut) for (const transfer of capitalTransfers) {
      const startY = Number(transfer.startYear);
      const endY = transfer.endYear ? Number(transfer.endYear) : startY;
      const inRange = calYear >= startY && calYear <= endY;
      const isOnce = (!transfer.frequency || transfer.frequency === 'once') && calYear === startY;
      const isRecurring = (transfer.frequency === 'annual' || transfer.frequency === 'monthly') && inRange;
      if (!isOnce && !isRecurring) continue;

      const isDonation = transfer.destinationId === '__donation__';
      const isEpargne = transfer.destinationId === '__cat_epargne__';
      const isSurplusDest = transfer.destinationId === 'surplus';
      // Resolve category-level destination IDs to actual placements
      let destSim = null;
      if (!isDonation && !isEpargne && !isSurplusDest) {
        const catMap = { '__cat_pea__': 'PEA', '__cat_cto__': 'CTO', '__cat_cto_tr__': 'CTO TR', '__cat_cto_bb__': 'CTO BB', '__cat_bitcoin__': 'Crypto', '__cat_av__': 'Assurance Vie' };
        const catGroupKey = catMap[transfer.destinationId];
        if (catGroupKey) {
          if (catGroupKey === 'PEA') {
            destSim = placSims.find(ps => ps.groupKey.startsWith('PEA'));
          } else if (catGroupKey === 'Assurance Vie') {
            destSim = placSims.find(ps => ps.groupKey === 'Assurance Vie');
          } else if (catGroupKey === 'CTO') {
            destSim = placSims.find(ps => ps.groupKey.startsWith('CTO'));
          } else if (catGroupKey === 'CTO TR') {
            destSim = placSims.find(ps => ps.groupKey === 'CTO TR');
          } else if (catGroupKey === 'CTO BB') {
            destSim = placSims.find(ps => ps.groupKey === 'CTO BB');
          } else if (catGroupKey === 'Crypto') {
            destSim = placSims.find(ps => ps.groupKey === 'Crypto');
          }
        } else {
          destSim = placSims.find(ps => ps.id === transfer.destinationId);
        }
      }
      if (!destSim && !isDonation && !isEpargne && !isSurplusDest) continue;
      // Skip transfers to PEE after souhaité retirement (PEE is liquidated at end of that year)
      if (destSim && destSim.isPEE && currentAge > ageRetraitePEE) continue;

      // Monthly: multiply by months in period; annual/once: lump sum
      const multiplier = transfer.frequency === 'monthly' ? Math.round(fractionEpar * 12) : 1;
      let amount = (Number(transfer.montant) || 0) * multiplier;

      // Debit from source
      if (transfer.source === 'heritage') {
        amount = Math.min(amount, Math.max(0, heritage));
        heritage -= amount;
      } else if (transfer.source === 'epargne') {
        amount = Math.min(amount, Math.max(0, epar));
        epar -= amount;
      } else if (transfer.source === 'surplus') {
        amount = Math.min(amount, Math.max(0, surplus));
        surplus -= amount;
      } else if (transfer.source === '__donation__') {
        amount = Math.min(amount, Math.max(0, donation));
        donation -= amount;
      } else if (transfer.source?.startsWith('__cat_')) {
        // Category-level source: debit from matching placements
        const srcCatMap = { '__cat_pea__': 'PEA', '__cat_cto__': 'CTO', '__cat_cto_tr__': 'CTO TR', '__cat_cto_bb__': 'CTO BB', '__cat_bitcoin__': 'Crypto', '__cat_av__': 'Assurance Vie', '__cat_pee__': 'PEE' };
        const srcGroupKey = srcCatMap[transfer.source];
        const srcSims = srcGroupKey ? placSims.filter(ps => {
          if (srcGroupKey === 'PEA') return ps.groupKey.startsWith('PEA');
          if (srcGroupKey === 'CTO') return ps.groupKey.startsWith('CTO');
          return ps.groupKey === srcGroupKey;
        }) : [];
        const totalAvailable = srcSims.reduce((sum, ps) => sum + Math.max(0, ps.value), 0);
        amount = Math.min(amount, totalAvailable);
        let remaining = amount;
        for (const ps of srcSims) {
          if (remaining <= 0) break;
          const debit = Math.min(remaining, Math.max(0, ps.value));
          ps.value -= debit;
          remaining -= debit;
        }
      } else {
        // Default: épargne
        amount = Math.min(amount, Math.max(0, epar));
        epar -= amount;
      }
      if (amount > 0) {
        if (isDonation) {
          donation += amount;
        } else if (isEpargne) {
          epar += amount;
        } else if (isSurplusDest) {
          surplus += amount;
        } else {
          // Respect PEA/AV ceiling on capital transfers — l'excédent n'est
          // JAMAIS perdu : il suit les cartes « PEA plein » / « AV pleine »
          // (cascade), épargne en dernier recours
          const destIsPEA = destSim.groupKey.startsWith('PEA');
          const destIsAV = destSim.groupKey === 'Assurance Vie';
          let credite = amount;
          if (destIsPEA) {
            credite = Math.min(credite, Math.max(0, PEA_PLAFOND - peaApportsCumules));
          }
          if (destIsAV) {
            credite = Math.min(credite, Math.max(0, AV_PLAFOND - getAvTotalValue()));
          }
          if (credite > 0) {
            // Destination « PEA » (catégorie) : réparti entre les lignes au
            // prorata du DCA ; une ligne précise visée reste créditée seule
            if (transfer.destinationId === '__cat_pea__' && crediterPEA(credite)) {
              peaApportsCumules += credite;
            } else {
              destSim.value += credite;
              destSim.totalApports += credite;
              if (destIsPEA) peaApportsCumules += credite;
            }
          }
          const excedent = amount - credite;
          if (excedent > 0) {
            if (destIsPEA || destIsAV) routerExcedent(excedent, destIsPEA ? 'PEA' : 'AV');
            else epar += excedent;
          }
        }
      }
    }

    // ── Recyclage PEE : chaque année, la tranche versée il y a `delai` ans
    // (5 par défaut) est débloquée puis répartie entre plusieurs cibles ; la
    // part non répartie RESTE dans le PEE. Fiscalité : PS 18,6 % (2026) sur les gains
    // de la tranche ; si délai < 5 ans (option explicitement cochée), l'IR
    // s'ajoute au taux choisi — l'exonération d'IR du PEE suppose les 5 ans.
    let recyclageAnnee = null;
    const recy = params.recyclagePEE;
    if (!cashedOut && recy && recy.actif) {
      const delai = Math.min(5, Math.max(1, Number(recy.delai) || 5));
      const debutRecy = Number(recy.debutAnnee) || (currentCalendarYear + 1);
      // Rétro-compatibilité : ancien format {cible, part} → répartition à une ligne
      const repartition = (Array.isArray(recy.repartition) && recy.repartition.length
        ? recy.repartition
        : [{ cible: recy.cible || 'PEA', pct: Math.round(((recy.part === undefined ? 1 : recy.part)) * 100) }])
        .map(r => ({ cible: r.cible, pct: Math.max(0, Number(r.pct) || 0) }))
        .filter(r => r.pct > 0 && r.cible);
      let sommePct = repartition.reduce((a, r) => a + r.pct, 0);
      if (sommePct > 100) { const k = 100 / sommePct; repartition.forEach(r => { r.pct *= k; }); sommePct = 100; }
      const tauxIR = delai < 5 ? Math.min(0.6, Math.max(0, Number(recy.tauxIRAvant5Ans ?? 0.30))) : 0;

      if (calYear >= debutRecy && sommePct > 0) {
        for (const ps of placSims) {
          if (!ps.isPEE || ps.value <= 0) continue;
          const anneeSource = calYear - delai;
          // Les deux composantes s'ADDITIONNENT (avant, un « else if » faisait
          // sauter le 5e cinquième du stock l'année où la tranche N-5 retombe
          // sur l'année courante) : tranche versée il y a 5 ans + cinquième du
          // stock présent au départ, chacune valorisée à son propre facteur.
          let trancheApport = 0;      // capital retiré (base apports)
          let trancheValorisee = 0;   // valeur de la tranche, croissance comprise
          if (anneeSource >= currentCalendarYear) {
            let t = (getDcaForYear(ps, anneeSource) || 0) * 12;
            for (const c of ps.peeContributions) if (c.year === anneeSource) t += Number(c.montant) || 0;
            trancheApport += t;
            // Versés au fil de l'année N, retirés en début d'année N+5 :
            // ~4,5 ans de croissance réelle, pas 5 (sinon on retire plus de
            // gains que le PEE n'en a produit et la valeur finit sous les apports)
            trancheValorisee += t * Math.pow(1 + (ps.rendement || 0), delai - 0.5);
          }
          if (recy.etalerStock !== false && (calYear - debutRecy) < delai) {
            // Le stock étalé emporte sa VALEUR de départ (gains inclus) par
            // cinquièmes, et sa part d'apports réels — pas d'apports fantômes
            trancheApport += (ps.apportInitial || 0) / delai;
            trancheValorisee += ((ps.valeurInitiale ?? ps.apportInitial) || 0) / delai
              * Math.pow(1 + (ps.rendement || 0), Math.max(0, calYear - currentCalendarYear - 0.5));
          }
          if (trancheApport <= 0) continue;
          const partTotale = sommePct / 100;
          const brut = Math.min(ps.value, trancheValorisee) * partTotale;
          if (brut <= 0) continue;
          const apportRetire = Math.min(trancheApport * partTotale, brut);
          const gainsRetires = Math.max(0, brut - apportRetire);
          const psSociaux = gainsRetires * PS_RATE;
          const irAnticipe = gainsRetires * tauxIR;
          const net = brut - psSociaux - irAnticipe;
          ps.value -= brut;
          ps.totalApports = Math.max(0, ps.totalApports - apportRetire);
          // Cohérence : le PEE vidé ne garde pas d'apports fantômes, et avec un
          // rendement positif la valeur ne passe pas sous les apports restants
          if (ps.value <= 0.5) { ps.value = Math.max(0, ps.value); ps.totalApports = Math.min(ps.totalApports, ps.value); }
          else if ((ps.rendement || 0) >= 0 && ps.totalApports > ps.value) ps.totalApports = ps.value;
          ps.totalGains = ps.value - ps.totalApports;

          // Répartition du net entre les cibles (au prorata des %) — plafonds
          // et cascade gérés par crediterCible, rien ne se perd
          for (const r of repartition) crediterCible(r.cible, net * (r.pct / sommePct));

          if (!recyclageAnnee) recyclageAnnee = { brut: 0, prelevements: 0, ps: 0, ir: 0, net: 0, cible: repartition.map(r => `${r.cible} ${Math.round(r.pct)} %`).join(' · '), avant5Ans: delai < 5 };
          recyclageAnnee.brut += brut;
          recyclageAnnee.ps += psSociaux;
          recyclageAnnee.ir += irAnticipe;
          recyclageAnnee.prelevements += psSociaux + irAnticipe;
          recyclageAnnee.net += net;
        }
        if (recyclageAnnee) for (const k of ['brut', 'prelevements', 'ps', 'ir', 'net']) recyclageAnnee[k] = Math.round(recyclageAnnee[k]);
      }
    }

    // Process mouvements for this year
    const mouvementsThisYear = mouvementsParAnnee[calYear];
    if (mouvementsThisYear && Array.isArray(mouvementsThisYear)) {
      for (const mvt of mouvementsThisYear) {
        let amount = Math.abs(Number(mvt.montant) || 0);
        if (amount <= 0) continue;

        // Helper: find placSim by groupKey
        const findPlacSim = (gk) => {
          if (gk === 'PEA') return placSims.find(ps => ps.groupKey.startsWith('PEA'));
          return placSims.find(ps => ps.groupKey === gk);
        };

        // Debit from source
        if (mvt.source && mvt.source !== 'Autre') {
          if (mvt.source === 'Épargne') {
            amount = Math.min(amount, Math.max(0, epar));
            epar -= amount;
          } else if (mvt.source === 'Héritage') {
            amount = Math.min(amount, Math.max(0, heritage));
            heritage -= amount;
          } else if (mvt.source === 'Immo') {
            amount = Math.min(amount, Math.max(0, immo));
            immo -= amount;
          } else {
            // Placement group key (PEA ETF, CTO TR, Ass. Vie, etc.)
            const srcSim = findPlacSim(mvt.source);
            if (srcSim) {
              amount = Math.min(amount, Math.max(0, srcSim.value));
              srcSim.value -= amount;
            }
          }
        }

        // Credit to destination
        if (amount > 0 && mvt.destination && mvt.destination !== 'Autre') {
          if (mvt.destination === 'Épargne') {
            epar += amount;
            surplus += amount;
          } else if (mvt.destination === 'Héritage') {
            heritage += amount;
          } else if (mvt.destination === 'Immo') {
            immo += amount;
          } else {
            const destSim = findPlacSim(mvt.destination);
            if (destSim) {
              // Respect PEA ceiling
              if (destSim.groupKey.startsWith('PEA')) {
                amount = Math.min(amount, Math.max(0, PEA_PLAFOND - peaApportsCumules));
                if (amount > 0) peaApportsCumules += amount;
              }
              if (amount > 0) {
                destSim.value += amount;
                destSim.totalApports += amount;
              }
            }
          }
        }

        // Track donations
        if (mvt.type === 'donation') {
          donation += amount;
        }
      }
    }

    // Cash out: liquidate all placements into épargne (after tax)
    if (cashOutYear && calYear >= cashOutYear && !cashedOut) {
      cashedOut = true;
      placSims.forEach(ps => {
        if (ps.value <= 0) return;
        const gains = Math.max(0, ps.totalGains);
        const taxRate = getPlacementTaxRate(ps, year);
        const taxes = gains * taxRate;
        epar += ps.value - taxes;
        ps.value = 0;
        ps.totalApports = 0;
        ps.totalGains = 0;
      });
      // Also liquidate heritage into épargne
      if (heritage > 0) {
        epar += heritage;
        heritage = 0;
      }
    }

    // Per-placement growth + DCA (skipped after cash out)
    // Collect PEA and AV overflow per month to redirect
    const ctoOverflowMonthly = new Array(moisMax).fill(0);
    const avOverflowMonthly = new Array(moisMax).fill(0);

    // Track effective monthly DCA per group (after PEA/AV ceiling caps + overflow redistribution)
    const effectiveDcaByGroup = {};
    groupKeys.forEach(k => { effectiveDcaByGroup[k] = 0; });

    let interetsAnnuels = 0;
    if (!cashedOut) {
    placSims.forEach(ps => {
      if (ps.id === '__cto_overflow__' || ps.id === '__av_overflow__') return; // handled separately after
      // PEE: skip growth/DCA after souhaité retirement (liquidated at end of that year)
      if (ps.isPEE && currentAge > ageRetraitePEE) return;
      const prevValue = ps.value;
      const prevApports = ps.totalApports;

      if (ps.isAirLiquide) {
        const loyaltyMultiplier = ps.loyaltyEligible ? 1.10 : 1.0;
        const monthlyRate = ps.rendement / 12;
        const dca = getDcaForYear(ps, currentCalendarYear + year) + (microDcaParId[ps.id] || 0);
        const isPEA = ps.groupKey.startsWith('PEA');
        const isAV = ps.groupKey === 'Assurance Vie';
        const monthlyDca = (dca > 0 && ps.prixAction > 0) ? dca : 0;

        // Month-by-month simulation for proper compound interest on DCA
        let dividendPaid = false;
        for (let m = 0; m < moisDe(ps); m++) {
          // Monthly DCA buys shares at current price (respect PEA/AV ceiling)
          if (monthlyDca > 0) {
            let dcaThisMonth = monthlyDca;
            if (isPEA) {
              const room = Math.max(0, PEA_PLAFOND - peaApportsCumules);
              dcaThisMonth = Math.min(dcaThisMonth, room);
              const overflow = monthlyDca - dcaThisMonth;
              if (overflow > 0) ctoOverflowMonthly[m] += overflow;
            }
            if (isAV) {
              const room = Math.max(0, AV_PLAFOND - getAvTotalValue());
              dcaThisMonth = Math.min(dcaThisMonth, room);
              const overflow = monthlyDca - dcaThisMonth;
              if (overflow > 0) avOverflowMonthly[m] += overflow;
            }
            if (dcaThisMonth > 0) {
              if (isPEA && ps.prixAction > 0) {
                // PEA: whole shares only, remainder stays as cash in PEA
                const wholeShares = Math.floor(dcaThisMonth / ps.prixAction);
                const spent = wholeShares * ps.prixAction;
                ps.quantite += wholeShares;
                ps.totalApports += spent;
                if (isPEA) peaApportsCumules += spent;
                effectiveDcaByGroup[ps.groupKey] = (effectiveDcaByGroup[ps.groupKey] || 0) + spent;
                // Unspent remainder carries over (simplified: lost in sim)
              } else {
                ps.quantite += dcaThisMonth / ps.prixAction;
                ps.totalApports += dcaThisMonth;
                effectiveDcaByGroup[ps.groupKey] = (effectiveDcaByGroup[ps.groupKey] || 0) + dcaThisMonth;
              }
            }
          }
          // Monthly price growth
          ps.prixAction *= (1 + monthlyRate);

          // Dividends paid once per year around month 6
          if (!dividendPaid && m >= 5 && moisDe(ps) >= 6) {
            dividendPaid = true;
            const dividendTotal = ps.quantite * ps.dividendeParAction * loyaltyMultiplier;
            interetsAnnuels += dividendTotal;
            if (ps.prixAction > 0) {
              if (isPEA) {
                // PEA: reinvest dividends in whole shares only
                const wholeShares = Math.floor(dividendTotal / ps.prixAction);
                ps.quantite += wholeShares;
              } else {
                ps.quantite += dividendTotal / ps.prixAction;
              }
            }
          }
        }

        if (year > 0 && year % 2 === 0) {
          const baseShares = Math.floor(ps.quantite / 10);
          const loyaltyBonus = ps.loyaltyEligible ? Math.floor(baseShares * 0.10) : 0;
          ps.quantite += baseShares + loyaltyBonus;
        }

        ps.dividendeParAction *= (1 + ps.croissanceDividende * moisDe(ps) / 12);
        ps.value = ps.quantite * ps.prixAction;

      } else {
        // Month-by-month simulation for proper compound interest on DCA
        const monthlyRate = ps.rendement / 12;
        const dca = getDcaForYear(ps, currentCalendarYear + year) + (microDcaParId[ps.id] || 0);
        const monthlyDca = dca > 0 ? dca : 0;
        const isPEA = ps.groupKey.startsWith('PEA');
        const isAV = ps.groupKey === 'Assurance Vie';
        for (let m = 0; m < moisDe(ps); m++) {
          // Respect PEA/AV ceiling on contributions
          if (monthlyDca > 0) {
            let dcaThisMonth = monthlyDca;
            if (isPEA) {
              const room = Math.max(0, PEA_PLAFOND - peaApportsCumules);
              dcaThisMonth = Math.min(dcaThisMonth, room);
              const overflow = monthlyDca - dcaThisMonth;
              if (overflow > 0) ctoOverflowMonthly[m] += overflow;
            }
            if (isAV) {
              const room = Math.max(0, AV_PLAFOND - getAvTotalValue());
              dcaThisMonth = Math.min(dcaThisMonth, room);
              const overflow = monthlyDca - dcaThisMonth;
              if (overflow > 0) avOverflowMonthly[m] += overflow;
            }
            if (dcaThisMonth > 0) {
              ps.value += dcaThisMonth;
              ps.totalApports += dcaThisMonth;
              if (isPEA) peaApportsCumules += dcaThisMonth;
              effectiveDcaByGroup[ps.groupKey] = (effectiveDcaByGroup[ps.groupKey] || 0) + dcaThisMonth;
            }
          }
          ps.value *= (1 + monthlyRate);
        }
      }

      // Cash injections (respect PEA/AV ceiling)
      const isPEAPlacement = ps.groupKey.startsWith('PEA');
      const isAVPlacement = ps.groupKey === 'Assurance Vie';
      for (const inj of ps.cashInjections) {
        if (inj.year === currentCalendarYear + year) {
          let amount = Number(inj.montant) || 0;
          if (isPEAPlacement) {
            amount = Math.min(amount, Math.max(0, PEA_PLAFOND - peaApportsCumules));
          }
          if (isAVPlacement) {
            amount = Math.min(amount, Math.max(0, AV_PLAFOND - getAvTotalValue()));
          }
          if (amount > 0) {
            if (ps.isAirLiquide && ps.prixAction > 0) {
              if (isPEAPlacement) {
                // PEA: whole shares only
                const wholeShares = Math.floor(amount / ps.prixAction);
                const spent = wholeShares * ps.prixAction;
                ps.quantite += wholeShares;
                ps.value = ps.quantite * ps.prixAction;
                amount = spent; // adjust apport to actual spent
              } else {
                ps.quantite += amount / ps.prixAction;
                ps.value = ps.quantite * ps.prixAction;
              }
            } else {
              ps.value += amount;
            }
            ps.totalApports += amount;
            if (isPEAPlacement) peaApportsCumules += amount;
          }
        }
      }

      // PEE annual contributions (injected as lump sum per year)
      if (ps.isPEE && ps.peeContributions.length > 0) {
        for (const contrib of ps.peeContributions) {
          if (contrib.year === currentCalendarYear + year) {
            const amount = Number(contrib.montant) || 0;
            if (amount > 0) {
              ps.value += amount;
              ps.totalApports += amount;
            }
          }
        }
      }

      // Track gains (use actual apports delta, not theoretical DCA, due to PEA ceiling)
      const apportsThisPeriod = ps.totalApports - prevApports;
      ps.totalGains = ps.value - ps.totalApports;
      interetsAnnuels += ps.value - prevValue - apportsThisPeriod;
      // Estimate fees impact: approximate cost of annual fees on average value over the period
      if (ps.fraisRate > 0) {
        const avgValue = (prevValue + ps.value) / 2;
        fraisCumules += avgValue * ps.fraisRate * (moisDe(ps) / 12);
      }
    });

    // (L'écrêtage de l'AV à 300 k€ est fait en FIN d'année, après tous les
    // flux, juste avant le snapshot — voir plus bas — pour que le tableau
    // affiche une AV réellement plafonnée.)

    // PEA overflow: distribute to configured category targets (or fallback CTO)
    {
      // Distribute overflow to user-configured category targets
      for (let m = 0; m < moisMax; m++) {
        if (ctoOverflowMonthly[m] <= 0) continue;
        let distributed = 0;
        for (const target of peaOverflowTargets) {
          const share = ctoOverflowMonthly[m] * (target.pct || 0) / 100;
          if (share <= 0) continue;

          if (target.category === 'epargne') {
            // Épargne: add directly to savings pool
            epar += share;
            distributed += share;
          } else if (target.category === 'donation') {
            donation += share;
            distributed += share;
          } else if (target.category === 'av') {
            // AV : plafond (valeur totale) respecté au moment du crédit ;
            // l'excédent suit la carte « AV pleine » (cascade), jamais perdu
            const targetSim = findSimByCategory('av');
            const credit = targetSim ? Math.min(share, Math.max(0, AV_PLAFOND - getAvTotalValue())) : 0;
            if (credit > 0) {
              targetSim.value += credit;
              targetSim.totalApports += credit;
              effectiveDcaByGroup[targetSim.groupKey] = (effectiveDcaByGroup[targetSim.groupKey] || 0) + credit;
            }
            if (share - credit > 0) routerExcedent(share - credit, 'AV');
            distributed += share;
          } else {
            // Find first placement matching the category group key
            const targetSim = findSimByCategory(target.category);
            const gk = targetSim?.groupKey;
            if (targetSim) {
              targetSim.value += share;
              targetSim.totalApports += share;
              effectiveDcaByGroup[gk] = (effectiveDcaByGroup[gk] || 0) + share;
              distributed += share;
            }
          }
        }
        // Remainder goes to CTO fallback
        const remainder = ctoOverflowMonthly[m] - distributed;
        if (remainder > 0) {
          if (needsCTOFallback) {
            ctoOverflow.value += remainder;
            ctoOverflow.totalApports += remainder;
            effectiveDcaByGroup[ctoOverflow.groupKey] = (effectiveDcaByGroup[ctoOverflow.groupKey] || 0) + remainder;
          } else {
            epar += remainder; // cible introuvable, pas de fallback → épargne, jamais perdu
          }
        }
      }

      // Apply monthly growth to all target placements (already handled in main loop above)
      // Only need to grow CTO fallback here since it's skipped in the main loop
      if (needsCTOFallback) {
        const prevValue = ctoOverflow.value;
        const prevApports = ctoOverflow.totalApports;
        const monthlyRate = ctoOverflow.rendement / 12;
        // Re-simulate growth (the values were injected above, now compound)
        // Note: growth is approximate since injections happen throughout the period
        // For simplicity, apply period-end growth
        const growthOnly = ctoOverflow.value * (Math.pow(1 + monthlyRate, moisMax) - 1);
        ctoOverflow.value += growthOnly;
        ctoOverflow.totalGains = ctoOverflow.value - ctoOverflow.totalApports;
        const apportsThisPeriod = ctoOverflow.totalApports - prevApports;
        interetsAnnuels += ctoOverflow.value - prevValue - apportsThisPeriod;
      }
    }

    // AV overflow: distribute to configured category targets (or fallback CTO)
    {
      for (let m = 0; m < moisMax; m++) {
        if (avOverflowMonthly[m] <= 0) continue;
        let distributed = 0;
        for (const target of avOverflowTargets) {
          const share = avOverflowMonthly[m] * (target.pct || 0) / 100;
          if (share <= 0) continue;

          if (target.category === 'epargne') {
            epar += share;
            distributed += share;
          } else if (target.category === 'donation') {
            donation += share;
            distributed += share;
          } else {
            // findSimByCategory couvre aussi cto_tr / cto_bb (la table locale
            // cto/av/bitcoin les ignorait → cible « CTO BB » perdue à 100 %)
            const targetSim = findSimByCategory(target.category, '__av_overflow__');
            if (targetSim) {
              targetSim.value += share;
              targetSim.totalApports += share;
              effectiveDcaByGroup[targetSim.groupKey] = (effectiveDcaByGroup[targetSim.groupKey] || 0) + share;
              distributed += share;
            }
          }
        }
        const remainder = avOverflowMonthly[m] - distributed;
        if (remainder > 0) {
          if (needsAVCTOFallback) {
            avOverflow.value += remainder;
            avOverflow.totalApports += remainder;
            effectiveDcaByGroup[avOverflow.groupKey] = (effectiveDcaByGroup[avOverflow.groupKey] || 0) + remainder;
          } else {
            epar += remainder; // cible introuvable, pas de fallback CTO → épargne, jamais perdu
          }
        }
      }

      if (needsAVCTOFallback) {
        const prevValue = avOverflow.value;
        const prevApports = avOverflow.totalApports;
        const monthlyRate = avOverflow.rendement / 12;
        const growthOnly = avOverflow.value * (Math.pow(1 + monthlyRate, moisMax) - 1);
        avOverflow.value += growthOnly;
        avOverflow.totalGains = avOverflow.value - avOverflow.totalApports;
        const apportsThisPeriod = avOverflow.totalApports - prevApports;
        interetsAnnuels += avOverflow.value - prevValue - apportsThisPeriod;
      }
    }

    // Écrêtage AV en fin d'année : si la valeur totale dépasse 300 k€ (après
    // tous les flux et la croissance), l'excédent part vers les cibles de la
    // carte « AV pleine » — en emportant SA PART D'APPORTS, pour que la ligne
    // d'apports de l'AV cesse de grossir quand l'argent est déjà parti.
    {
      const avTotalNow = getAvTotalValue();
      if (avTotalNow > AV_PLAFOND) {
        const excess = avTotalNow - AV_PLAFOND;
        let apportsMigres = 0;
        placSims.filter(p => p.groupKey === 'Assurance Vie').forEach(ps => {
          const psExcess = excess * (ps.value / avTotalNow);
          const partApports = ps.value > 0 ? Math.min(ps.totalApports, psExcess * (ps.totalApports / ps.value)) : 0;
          ps.value -= psExcess;
          ps.totalApports -= partApports;
          ps.totalGains = ps.value - ps.totalApports;
          apportsMigres += partApports;
        });
        const ratioApports = excess > 0 ? apportsMigres / excess : 0;
        let distributed = 0;
        for (const target of avOverflowTargets) {
          if (target.category === 'av') continue; // pas de boucle AV → AV
          const share = excess * (target.pct || 0) / 100;
          if (share <= 0) continue;
          if (target.category === 'epargne') {
            epar += share;
            distributed += share;
          } else if (target.category === 'donation') {
            donation += share;
            distributed += share;
          } else {
            const targetSim = findSimByCategory(target.category, '__av_overflow__');
            if (targetSim) {
              targetSim.value += share;
              targetSim.totalApports += share * ratioApports;
              targetSim.totalGains = targetSim.value - targetSim.totalApports;
              distributed += share;
            }
          }
        }
        const remainder = excess - distributed;
        if (remainder > 0) {
          if (needsAVCTOFallback) {
            avOverflow.value += remainder;
            avOverflow.totalApports += remainder * ratioApports;
            avOverflow.totalGains = avOverflow.value - avOverflow.totalApports;
          } else {
            epar += remainder; // jamais perdu
          }
        }
      }
    }
    } // end if (!cashedOut)

    // Interest on épargne/héritage (use pre-growth values to avoid double counting)
    interetsAnnuels += eparAvantCroissance * (Math.pow(1 + rendEpar, fractionEpar) - 1);
    if (heritageAvantCroissance > 0) interetsAnnuels += heritageAvantCroissance * (Math.pow(1 + rendEpar, periodFraction) - 1);

    cumulInterets += Math.max(0, interetsAnnuels);

    // Emprunts
    let totalDette = emprunts.reduce((s, e) => s + Math.max(0, e.capitalRestant), 0);
    let mensualitesTotales = emprunts
      .filter(e => e.capitalRestant > 0)
      .reduce((s, e) => s + e.mensualite, 0);

    emprunts = emprunts.map(e => {
      if (e.capitalRestant <= 0) return e;
      let capital = e.capitalRestant;
      for (let m = 0; m < monthsInPeriod; m++) {
        const interetMensuel = capital * (e.tauxAnnuel / 12);
        const amortissement = Math.min(capital, e.mensualite - interetMensuel);
        capital = Math.max(0, capital - amortissement);
      }
      return { ...e, capitalRestant: capital, dureeRestanteMois: Math.max(0, e.dureeRestanteMois - monthsInPeriod) };
    });

    // Compute tax on gains per placement using envelope-specific rates
    let totalTaxes = 0;
    let totalApports = 0;
    let totalGainsAllPlacements = 0;
    const groupTaxes = {};
    const groupTaxRates = {};

    placSims.forEach(ps => {
      const gains = Math.max(0, ps.totalGains);
      // AV incluse : PS seuls via getPlacementTaxRate (transmission au décès)
      const taxRate = getPlacementTaxRate(ps, year);
      let tax = gains * taxRate;
      totalTaxes += tax;
      totalApports += ps.totalApports;
      totalGainsAllPlacements += gains;
      groupTaxes[ps.groupKey] = (groupTaxes[ps.groupKey] || 0) + tax;
      groupTaxRates[ps.groupKey] = getPlacementTaxRate(ps, year);
    });

    // Aggregate placement values, apports and gains by group
    const groupValues = {};
    const groupApports = {};
    const groupGains = {};
    groupKeys.forEach(k => { groupValues[k] = 0; groupApports[k] = 0; groupGains[k] = 0; });
    placSims.forEach(ps => {
      groupValues[ps.groupKey] += ps.value;
      groupApports[ps.groupKey] += ps.totalApports;
      groupGains[ps.groupKey] += Math.max(0, ps.totalGains);
    });

    const detail = {};
    const detailApports = {};
    const detailGains = {};
    const detailTaxes = {};
    const detailTaxRates = {};

    // Check if user has entered real values for this calendar year
    const calYearStr = String(currentCalendarYear + year);
    const actu = actualisations[calYearStr];
    const hasActu = actu && (actu.placements || actu.apports || actu.epargne !== undefined || actu.immobilier !== undefined || actu.surplus !== undefined || actu.donation !== undefined);

    // If actualisation exists, override simulation state with real values
    // so future years project from actual performance
    if (hasActu) {
      if (actu.placements || actu.apports) {
        placSims.forEach(ps => {
          if (ps.id === '__cto_overflow__') return;
          // Investi cumule reel saisi : remplace les apports simules (DCA
          // theoriques) — le gain/la perte devient exact, et les annees
          // suivantes additionnent leurs DCA sur cette base corrigee
          const realApports = actu.apports && actu.apports[ps.id] !== undefined ? Number(actu.apports[ps.id]) : undefined;
          if (realApports !== undefined) ps.totalApports = realApports;
          if (actu.placements && actu.placements[ps.id] !== undefined) {
            const realValue = Number(actu.placements[ps.id]);
            // Adjust gains: new gains = real value - apports
            ps.totalGains = realValue - ps.totalApports;
            ps.value = realValue;
            if (ps.isAirLiquide && ps.prixAction > 0) {
              ps.quantite = realValue / ps.prixAction;
            }
          } else if (realApports !== undefined) {
            ps.totalGains = ps.value - ps.totalApports;
          }
        });
        // Recompute group values after actualisation
        groupKeys.forEach(k => { groupValues[k] = 0; groupApports[k] = 0; groupGains[k] = 0; });
        placSims.forEach(ps => {
          groupValues[ps.groupKey] = (groupValues[ps.groupKey] || 0) + ps.value;
          groupApports[ps.groupKey] = (groupApports[ps.groupKey] || 0) + ps.totalApports;
          groupGains[ps.groupKey] = (groupGains[ps.groupKey] || 0) + Math.max(0, ps.totalGains);
        });
        // Recompute taxes from scratch
        totalTaxes = 0;
        totalApports = 0;
        groupKeys.forEach(k => { groupTaxes[k] = 0; });
        placSims.forEach(ps => {
          const gains = Math.max(0, ps.totalGains);
          const taxRate = getPlacementTaxRate(ps, year);
          const tax = gains * taxRate;
          totalTaxes += tax;
          totalApports += ps.totalApports;
          groupTaxes[ps.groupKey] = (groupTaxes[ps.groupKey] || 0) + tax;
        });
      }
      if (actu.epargne !== undefined) {
        epar = Number(actu.epargne);
      }
      if (actu.immobilier !== undefined) {
        immo = Number(actu.immobilier);
      }
      if (actu.surplus !== undefined) {
        surplus = Number(actu.surplus);
      }
      if (actu.donation !== undefined) {
        donation = Number(actu.donation);
      }
    }

    // Compute final totals (after potential actualisation override)
    const finalTotalPlacements = groupKeys.reduce((s, k) => s + (groupValues[k] || 0), 0);
    const finalCashApresImpot = Math.round(finalTotalPlacements - totalTaxes);
    const finalTotalLiquiditesNettes = Math.round(finalCashApresImpot + epar + heritage + ccTotal);

    groupKeys.forEach(k => {
      detail[k] = Math.round(groupValues[k] || 0);
      detailApports[k] = Math.round(groupApports[k] || 0);
      detailGains[k] = Math.round(groupGains[k] || 0);
      detailTaxes[k] = Math.round(groupTaxes[k] || 0);
      detailTaxRates[k] = groupTaxRates[k] || 0;
    });

    // Convert accumulated DCA totals to monthly averages
    const dcaMensuelEffectif = {};
    groupKeys.forEach(k => {
      dcaMensuelEffectif[k] = Math.round((effectiveDcaByGroup[k] || 0) / Math.max(1, ...placSims.filter(ps => ps.groupKey === k).map(moisDe)));
    });

    snapshots.push({
      annee: year,
      calendarYear: currentCalendarYear + year,
      recyclage: recyclageAnnee,
      label: `Fin ${currentCalendarYear + year}`,
      age: ageFinAnnee + year,
      isRetraite: (ageFinAnnee + year) === ageRetraite,
      isActualise: !!hasActu,
      isActualiseMensuel: !!(hasActu && actu?._fromMonthly),
      placementById: Object.fromEntries(placSims.filter(ps => ps.id !== '__cto_overflow__').map(ps => [ps.id, Math.round(ps.value)])),
      apportById: Object.fromEntries(placSims.filter(ps => ps.id !== '__cto_overflow__').map(ps => [ps.id, Math.round(ps.totalApports)])),
      immobilier: Math.round(immo),
      placementDetail: detail,
      dcaMensuelEffectif,
      placementApports: detailApports,
      placementGains: detailGains,
      placementTaxes: detailTaxes,
      placementTaxRates: detailTaxRates,
      placements: Math.round(finalTotalPlacements),
      surplus: Math.round(surplus),
      epargne: Math.round(epar),
      heritage: Math.round(heritage),
      interetsAnnuels: Math.round(Math.max(0, interetsAnnuels)),
      interetsCumules: Math.round(cumulInterets),
      fraisCumules: Math.round(fraisCumules),
      totalApports: Math.round(totalApports),
      totalTaxes: Math.round(Math.max(0, totalTaxes)),
      cashApresImpot: finalCashApresImpot,
      totalLiquiditesNettes: finalTotalLiquiditesNettes,
      totalDette: Math.round(totalDette),
      patrimoineNet: Math.round(immo + finalTotalLiquiditesNettes),
      revenusMensuels: Math.round(revenus),
      depensesMensuelles: Math.round(depenses),
      mensualites: Math.round(mensualitesTotales),
      capaciteEpargne: Math.round(revenus - depenses - mensualitesTotales),
      donation: Math.round(donation)
    });

    // PEE à la retraite : tout le solde restant est débloqué d'un coup (la
    // cessation du contrat de travail lève la règle des 5 ans), PS seuls sur
    // les gains. Si la carte Recyclage est active, le net suit SA répartition
    // (plafonds + cascade des cartes) et la part non répartie RESTE dans le
    // PEE, disponible ; sinon, tout part en épargne (comportement historique).
    // Après le snapshot, pour que la dernière valeur du PEE reste visible.
    if (currentAge === ageRetraitePEE) {
      const recyR = params.recyclagePEE;
      const repR = (recyR && recyR.actif
        ? (Array.isArray(recyR.repartition) && recyR.repartition.length
          ? recyR.repartition
          : [{ cible: recyR.cible || 'PEA', pct: Math.round(((recyR.part === undefined ? 1 : recyR.part)) * 100) }])
        : [{ cible: 'Épargne', pct: 100 }])
        .map(r => ({ cible: r.cible, pct: Math.max(0, Number(r.pct) || 0) }))
        .filter(r => r.pct > 0 && r.cible);
      let sommeR = repR.reduce((a, r) => a + r.pct, 0);
      if (sommeR > 100) { const k = 100 / sommeR; repR.forEach(r => { r.pct *= k; }); sommeR = 100; }
      if (sommeR <= 0) { repR.push({ cible: 'Épargne', pct: 100 }); sommeR = 100; }
      let infoRetraite = null;
      placSims.forEach(ps => {
        if (!ps.isPEE || ps.value <= 0) return;
        const partTotale = sommeR / 100;
        const brut = ps.value * partTotale;
        const apportRetire = ps.totalApports * partTotale;
        const gains = Math.max(0, brut - apportRetire);
        const taxes = gains * getPlacementTaxRate(ps, year);
        const net = brut - taxes;
        ps.value -= brut;
        ps.totalApports = Math.max(0, ps.totalApports - apportRetire);
        ps.totalGains = ps.value - ps.totalApports;
        for (const r of repR) crediterCible(r.cible, net * (r.pct / sommeR));
        if (!infoRetraite) infoRetraite = { brut: 0, ps: 0, net: 0, cible: repR.map(r => `${r.cible} ${Math.round(r.pct)} %`).join(' · ') };
        infoRetraite.brut += brut;
        infoRetraite.ps += taxes;
        infoRetraite.net += net;
      });
      if (infoRetraite) {
        for (const k of ['brut', 'ps', 'net']) infoRetraite[k] = Math.round(infoRetraite[k]);
        const dernier = snapshots[snapshots.length - 1];
        if (dernier) dernier.peeRetraite = infoRetraite; // affiché sur la ligne R du tableau
      }
    }

    if (year === years) break;

    revenus *= (1 + inflation * periodFraction);
    depenses *= (1 + inflation * periodFraction);
  }

  // Attach metadata
  snapshots.groupKeys = groupKeys;
  snapshots.ageRetraite = ageRetraite;

  return snapshots;
}

// Tax calculation
export async function computeTax(revenuImposable, nbParts) {
  try {
    const resp = await fetch('./data/tax-brackets.json');
    const data = await resp.json();
    const tranches = data.tranches;

    const quotient = revenuImposable / nbParts;
    let impotParPart = 0;

    for (const tranche of tranches) {
      const max = tranche.max ?? Infinity;
      if (quotient > tranche.min) {
        const taxable = Math.min(quotient, max) - tranche.min;
        impotParPart += taxable * tranche.taux;
      }
    }

    const impotBrut = Math.round(impotParPart * nbParts);

    let decote = 0;
    const seuil = nbParts <= 1 ? data.decote.seuil_celibataire : data.decote.seuil_couple;
    if (impotBrut < seuil) {
      decote = Math.round(seuil * data.decote.coeff - impotBrut * data.decote.coeff);
      decote = Math.max(0, decote);
    }

    const impotNet = Math.max(0, impotBrut - decote);
    const tauxMoyen = revenuImposable > 0 ? impotNet / revenuImposable : 0;

    let tauxMarginal = 0;
    for (const tranche of tranches) {
      const max = tranche.max ?? Infinity;
      if (quotient >= tranche.min && quotient <= max) {
        tauxMarginal = tranche.taux;
        break;
      }
    }

    return {
      revenuImposable,
      nbParts,
      quotientFamilial: Math.round(quotient),
      impotBrut,
      decote,
      impotNet,
      tauxMoyen,
      tauxMarginal,
      tranches: data.tranches,
      pfu: data.pfu
    };
  } catch (e) {
    console.error('Erreur calcul fiscal:', e);
    return null;
  }
}

// Input field helper - dark theme
export function inputField(name, label, value = '', type = 'text', extra = '') {
  // 8 decimales : on gomme le bruit des flottants sans JAMAIS arrondir une
  // vraie valeur (quantites crypto du type 0,008216 comprises)
  const displayValue = type === 'number' && typeof value === 'number' ? Math.round(value * 1e8) / 1e8 : value;
  return `
    <div class="mb-4">
      <label for="${name}" class="block text-sm font-medium text-gray-300 mb-1.5">${label}</label>
      <input type="${type}" name="${name}" id="field-${name}" value="${displayValue}"${type === 'number' ? ' inputmode="decimal"' : ''}
        class="w-full px-3 py-2.5 bg-dark-800 border border-dark-400/50 rounded-lg text-gray-200 placeholder-gray-600
        focus:ring-2 focus:ring-accent-blue/40 focus:border-accent-blue/40 transition" ${extra}>
    </div>
  `;
}

export function selectField(name, label, options, selected = '') {
  const opts = options.map(o => {
    const val = typeof o === 'string' ? o : o.value;
    const text = typeof o === 'string' ? o : o.label;
    return `<option value="${val}" ${val === selected ? 'selected' : ''}>${text}</option>`;
  }).join('');
  return `
    <div class="mb-4">
      <label for="${name}" class="block text-sm font-medium text-gray-300 mb-1.5">${label}</label>
      <select name="${name}" id="field-${name}"
        class="w-full px-3 py-2.5 bg-dark-800 border border-dark-400/50 rounded-lg text-gray-200
        focus:ring-2 focus:ring-accent-blue/40 focus:border-accent-blue/40 transition">
        ${opts}
      </select>
    </div>
  `;
}

export function getFormData(container) {
  const data = {};
  container.querySelectorAll('input, select, textarea').forEach(el => {
    if (el.name) {
      if (el.type === 'checkbox') {
        data[el.name] = el.checked;
      } else {
        data[el.name] = el.type === 'number' ? parseNumberInput(el.value) : el.value;
      }
    }
  });
  return data;
}
