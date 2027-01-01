import { formatCurrency, openModal, inputField, selectField, getFormData, confirmModal, pillulesScenario } from '../utils.js?v=20270101e';
import { createChart, createVerticalGradient, COLORS } from '../charts/chart-config.js';
import { couleurEnveloppe } from '../charts/enveloppes.js?v=20270101e';
import { dessinerEventail, fmtAxeEuro, fmtCourt, fmtPlein } from '../charts/eventail.js?v=20270101e';
import { rattacher, autourDeLaFin, anneesPassees, le31Decembre } from '../fin-annee.js?v=20270101e';
import { lignesDuJour } from './performance-live.js?v=20270101e';
import { lirePref, NOMS_SCN, bascule, thT, legendeEventail, zoneEventail, elementsLecture, barreFourchette } from './projection-commun.js?v=20270101e';

// ============================================================================
// PROJECTION ENFANTS — Miroir de la page Projection, dédié aux enfants
// ============================================================================

const CHILD_ENVELOPPES = [
  { value: 'CTO TR', label: 'CTO TR' },
  { value: 'CTO BB', label: 'CTO BB' },
  { value: 'PEA', label: 'PEA' },
  { value: 'AV', label: 'Assurance Vie' },
  { value: 'Crypto', label: 'Crypto' },
  { value: 'Livrets', label: 'Livrets (épargne)' },
];

const CHILD_CATEGORIES = [
  { value: 'ETF', label: 'ETF (Tracker)' },
  { value: 'Action', label: 'Action individuelle' },
  { value: 'Crypto', label: 'Cryptomonnaie' },
  { value: 'Autre', label: 'Autre' },
];

const CHILD_COLORS = ['#4ade80', '#f472b6'];
const DEFAULT_RENDEMENT = 0.07;
// Le panneau Paramètres garde son état ouvert/fermé entre deux recalculs
// (même fonctionnement que la projection adulte)
let _peParamsOuvert = false;
let _peAnneeLue = 10; // année pointée sur le graphe (lecture mobile)

// Les scénarios mémorisés, appliqués à cet enfant (même règle que l'adulte)
function scenariosEnfant(store, enf, idx, horizon, snapshots) {
  const params = store.get('parametres') || {}, jeux = params.scenariosRendements || {};
  const egaux = [], autres = [];
  for (const id of ['pessimiste', 'neutre', 'optimiste']) {
    const rend = jeux[id]?.__enfants?.[enf.id || enf.prenom || idx];
    if (!rend || !Object.keys(rend).length) continue;
    const snaps = computeChildProjection({ ...enf, rendementPlacements: rend }, horizon, store);
    if (snaps.every((s, i) => Math.abs(s.total - snapshots[i].total) < 2)) egaux.push(id);
    else autres.push({ id, nom: NOMS_SCN[id], snaps });
  }
  const nomId = egaux.includes(params.scenarioActif) ? params.scenarioActif : egaux[0];
  return { nom: nomId ? NOMS_SCN[nomId] : (autres.length ? 'Réglages actuels' : 'Projection'), autres };
}

// Étapes : majorité et donations
function etapesEnfant(snapshots) {
  const out = [];
  const maj = snapshots.findIndex(s => s.age === 18);
  if (maj > 0) out.push({ index: maj, annee: snapshots[maj].calendarYear, titre: 'Majorité', detail: '18 ans' });
  const dons = snapshots.map((s, i) => [s.donation, i]).filter(([d]) => d > 0);
  if (dons.length && dons.length <= 4) dons.forEach(([d, i]) => out.push({ index: i, annee: snapshots[i].calendarYear, titre: 'Donation', detail: fmtPlein(d) }));
  else if (dons.length) out.push({ index: dons[0][1], annee: snapshots[dons[0][1]].calendarYear, titre: 'Donations', detail: `chaque année, ${fmtPlein(dons[0][0])}` });
  return out.sort((a, b) => a.index - b.index);
}
const FIXED_GROUP_KEYS = ['ETF (CTO TR)', 'ETF (CTO BB)', 'ETF (CTO)', 'ETF (PEA)', 'Actions (PEA)', 'Bitcoin', 'Assurance Vie'];

// ─── Fiscalité ───────────────────────────────────────────────────────────────
const PFU_RATE = 0.314;   // Flat tax 2026 : 12,8 % IR + 18,6 % PS
const PS_RATE  = 0.186;   // Prélèvements sociaux seuls (CSG relevée, 2026)
const AV_RATE_AFTER8 = 0.247; // AV > 8 ans: 17.2% PS + 7.5% IR

function getEnfants(store) {
  const cfg = store.get('donationConfig') || { enfants: [] };
  return cfg.enfants || [];
}
function saveEnfants(store, enfants) {
  const cfg = store.get('donationConfig') || {};
  cfg.enfants = enfants;
  store.set('donationConfig', cfg);
}
function childAge(dob, maintenant = new Date()) {
  if (!dob) return null;
  return Math.floor((maintenant.getTime() - new Date(dob).getTime()) / (365.25 * 24 * 3600 * 1000));
}
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function getChildGroupKey(p) {
  const env = p.enveloppe || 'CTO';
  const cat = p.categorie || '';
  const nomLower = (p.nom || '').toLowerCase();
  // Detect livret-like placements by name
  if (env === 'Livrets' || nomLower.includes('livret') || nomLower.includes('ldds') || nomLower.includes('lep') || nomLower.includes('pel')) return 'Livrets';
  if (env === 'CTO' || env === 'CTO TR' || env === 'CTO BB') {
    const suffix = env === 'CTO TR' ? ' TR' : env === 'CTO BB' ? ' BB' : '';
    if (cat.includes('ETF')) return `ETF (CTO${suffix})`;
    if (cat.includes('Action')) return `Actions (CTO${suffix})`;
    return `ETF (CTO${suffix})`;
  }
  if (env === 'PEA') {
    if (cat.includes('Action')) return 'Actions (PEA)';
    return 'ETF (PEA)'; // default PEA → ETF (PEA)
  }
  if (env === 'Crypto') return 'Bitcoin';
  if (env === 'AV') return 'Assurance Vie';
  if (env === 'Livrets') return 'Livrets';
  return 'ETF (CTO)';
}

function getTaxRate(groupKey, envelopeAge) {
  if (groupKey.includes('(PEA)')) return envelopeAge >= 5 ? PS_RATE : PFU_RATE;
  if (groupKey === 'Assurance Vie') return envelopeAge >= 8 ? AV_RATE_AFTER8 : PFU_RATE;
  if (groupKey === 'Livrets') return 0; // Livret A, LDDS : exonérés
  // CTO, Bitcoin → flat tax
  return PFU_RATE;
}

// ─── Projection engine for one child ─────────────────────────────────────────

const DONATION_SOURCES = [
  { value: 'cash', label: 'Cash du parent' },
  { value: 'cto', label: 'CTO du parent' },
  { value: 'immo', label: 'Immobilier du parent' },
];

const DONATION_DEST = [
  { value: 'CTO', label: 'CTO' },
  { value: 'PEA', label: 'PEA' },
  { value: 'AV', label: 'Assurance Vie' },
  { value: 'Crypto', label: 'Crypto' },
  { value: 'livrets', label: 'Livrets' },
];

function getDonationsForChild(store, enfantId) {
  const hypotheses = store.get('hypotheses') || [];
  const donations = {};
  for (const h of hypotheses) {
    if (h.theme !== 'donation') continue;
    const ids = h.enfantIds || [];
    // If no enfantIds specified, donation applies to all children
    if (ids.length > 0 && !ids.includes(enfantId)) continue;
    const cfg = store.get('donationConfig') || { enfants: [] };
    const nbEnfants = (ids.length === 0) ? (cfg.enfants || []).length : ids.length;
    const perChild = (h.montant || 0) / Math.max(nbEnfants, 1);
    const year = h.annee || new Date().getFullYear();
    donations[year] = (donations[year] || 0) + perChild;
  }
  return donations;
}

// Lignes de Performance au nom de l'enfant. Un seul placement dans sa fiche = un montant
// global : il porte toutes ses lignes, quelle que soit leur enveloppe.
function suiviEnfant(enfant, store) {
  const prenom = (enfant.prenom || '').trim(), l = enfant.placements || [];
  if (!store || !prenom || !l.length) return {};
  try {
    const lignes = lignesDuJour(store, prenom), seul = l.length === 1 ? (x) => ({ ...x, enveloppe: 'CTO', regime: null, categorie: null }) : (x) => x;
    return rattacher(l.map(seul), lignes.map(seul)).parPlacement;
  } catch (e) { return {}; }
}

/** Versé sur chaque placement d'un enfant → (placement, année close ?) : montant.
 *  La fiche n'indique souvent que la valeur : ses achats datés sont dans Performance.
 *  Pour une année close, seuls comptent les achats faits jusqu'au 31 décembre. Rien n'est écrit. */
export function versesEnfant(enfant, store) {
  const suivi = suiviEnfant(enfant, store);
  const perf = (p, annee) => (suivi[p.id]?.lignes || []).reduce((t, l) => {
    const dates = l.apports.filter(a => Number(a.montant) > 0);
    return t + (!annee || !dates.length ? Number(l.investi) || 0 : dates.filter(a => String(a.date || '') <= `${annee}-12-31`).reduce((s, a) => s + Number(a.montant), 0));
  }, 0);
  return (p, annee = null) => {
    if (!annee) return Number(p.apport) || perf(p);
    const valide = enfant.actualisations?.[annee]?.apports?.[p.id];
    return valide !== undefined ? Number(valide) || 0 : perf(p, annee) || Number(p.apport) || 0;
  };
}

export function computeChildProjection(enfant, horizonYears, store, maintenant = new Date()) {
  const livrets = enfant.livrets || [];
  const placements = enfant.placements || [];
  const currentYear = maintenant.getFullYear();
  const rendements = enfant.rendementPlacements || {};
  const baseAge = childAge(enfant.dateNaissance, maintenant);
  const donationsByYear = store ? getDonationsForChild(store, enfant.id) : {};
  // Merge manual scenarios
  for (const sc of (enfant.scenarios || [])) {
    const amt = Number(sc.montant) || 0;
    if (!amt) continue;
    if (sc.frequency === 'once') {
      donationsByYear[sc.year] = (donationsByYear[sc.year] || 0) + amt;
    } else {
      const start = sc.year || currentYear;
      const end = sc.endYear || (currentYear + horizonYears);
      const yearly = sc.frequency === 'monthly' ? amt * 12 : amt;
      for (let yr = start; yr <= end; yr++) {
        donationsByYear[yr] = (donationsByYear[yr] || 0) + yearly;
      }
    }
  }

  let livretTotal = livrets.reduce((s, l) => s + (Number(l.montant) || 0), 0);
  const avgLivretRate = livrets.length > 0
    ? livrets.reduce((s, l) => s + (Number(l.taux) || 0) * (Number(l.montant) || 0), 0) / (livretTotal || 1) / 100
    : 0.03;

  // Group placements — always include all fixed columns
  const groupKeys = [...FIXED_GROUP_KEYS];
  const groups = {};
  for (const k of groupKeys) groups[k] = [];
  for (const p of placements) {
    const gk = getChildGroupKey(p);
    if (!groups[gk]) { groups[gk] = []; groupKeys.push(gk); }
    groups[gk].push(p);
  }

  // Init per-group tracking
  const gVal = {}, gApp = {}, gGain = {}, verse = versesEnfant(enfant, store);
  for (const k of groupKeys) {
    gVal[k] = groups[k].reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
    gApp[k] = groups[k].reduce((s, p) => s + verse(p), 0);
    gGain[k] = gVal[k] - gApp[k];
  }

  // Valeurs réelles « fin d'année » saisies : elles remplacent la simulation, et la
  // suite en repart. Une année déjà passée sert de point de départ.
  const actus = enfant.actualisations || {};
  const recaler = (annee) => {
    const actu = actus[String(annee)];
    if (!actu) return false;
    for (const k of groupKeys) {
      if (!groups[k].some(p => actu.placements?.[p.id] !== undefined)) continue;
      const valeur = (p) => Number(p.valeur) || Number(p.apport) || 0;
      const avant = groups[k].reduce((s, p) => s + valeur(p), 0), simule = gVal[k];
      gVal[k] = groups[k].reduce((s, p) => s + (actu.placements[p.id] !== undefined ? Number(actu.placements[p.id]) || 0
        : simule * (avant > 0 ? valeur(p) / avant : 1 / groups[k].length)), 0);
      gApp[k] = groups[k].reduce((s, p) => s + verse(p, annee), 0); // versé jusqu'à cette fin d'année
    }
    if (actu.livrets !== undefined) livretTotal = Number(actu.livrets) || 0;
    return true;
  };
  const passee = Object.keys(actus).map(Number).filter(a => a < currentYear).sort((a, b) => b - a)[0];
  // Base au 31 décembre dernier : l'année en cours compte alors 12 mois entiers
  const ancre = passee === currentYear - 1 && recaler(passee) ? actus[String(passee)] : null;
  const ancres = new Set(ancre ? groupKeys.filter(k => groups[k].some(p => ancre.placements?.[p.id] !== undefined)) : []);

  const snapshots = [];
  // Remaining months in current year (like parent projection)
  const currentMonth = maintenant.getMonth(); // 0-based
  const remainingMonths = 12 - currentMonth;

  for (let y = 0; y <= horizonYears; y++) {
    // --- Grow FIRST, then snapshot (so year 0 = end of current year) ---
    const monthsInPeriod = (y === 0) ? remainingMonths : 12;
    livretTotal *= (1 + avgLivretRate * (ancre?.livrets !== undefined ? 12 : monthsInPeriod) / 12);
    const calYear = currentYear + y;
    for (const k of groupKeys) {
      // Compute effective monthly DCA respecting overrides and end year
      const monthlyDca = groups[k].reduce((s, p) => {
        const baseDca = Number(p.dcaMensuel) || 0;
        const finAnnee = Number(p.dcaFinAnnee) || 0;
        if (finAnnee > 0 && calYear > finAnnee) return s;
        const overrides = (p.dcaOverrides || []).sort((a, b) => a.fromYear - b.fromYear);
        let applicable = baseDca;
        for (const ov of overrides) {
          if (ov.fromYear <= calYear) applicable = Number(ov.dcaMensuel) || 0;
        }
        return s + applicable;
      }, 0);
      // Rendement du groupe : le plus élevé des taux SAISIS (défaut 7 % pour
      // un placement sans taux). Le max était amorcé avec le défaut, ce qui
      // plafonnait silencieusement tout taux saisi sous 7 % — 3 % et 5 %
      // donnaient exactement la même projection qu'à 7 %.
      const rend = groups[k].length
        ? groups[k].reduce((s, p) => {
          const r = rendements[p.id] !== undefined ? rendements[p.id] : DEFAULT_RENDEMENT;
          return Math.max(s, r);
        }, -Infinity)
        : DEFAULT_RENDEMENT;
      const mois = ancres.has(k) ? 12 : monthsInPeriod, periodFraction = mois / 12, periodDca = monthlyDca * mois;
      // Cash injections for this year
      const cashInj = groups[k].reduce((s, p) => {
        return s + (p.cashInjections || [])
          .filter(inj => inj.year === calYear)
          .reduce((ss, inj) => ss + (Number(inj.montant) || 0), 0);
      }, 0);
      gVal[k] = gVal[k] * (1 + rend * periodFraction) + periodDca + cashInj;
      gApp[k] += periodDca + cashInj;
    }

    const isActualise = y === 0 && recaler(calYear);

    // Inject donations after growth
    const donation = donationsByYear[calYear] || 0;

    const placTotal = groupKeys.reduce((s, k) => s + gVal[k], 0);
    const totalApports = groupKeys.reduce((s, k) => s + gApp[k], 0);
    const totalGains = placTotal - totalApports;
    const detail = {}, apports = {}, gains = {}, netImpot = {}, taxes = {}, taxRates = {};
    let totalNetImpot = 0;
    let totalTaxes = 0;
    for (const k of groupKeys) {
      detail[k] = Math.round(gVal[k]);
      apports[k] = Math.round(gApp[k]);
      const gain = gVal[k] - gApp[k];
      gains[k] = Math.round(gain);
      const taxRate = getTaxRate(k, y);
      const taxAmount = Math.max(0, gain) * taxRate;
      taxes[k] = Math.round(taxAmount);
      taxRates[k] = taxRate;
      const net = gApp[k] + gain * (1 - taxRate);
      netImpot[k] = Math.round(net);
      totalNetImpot += net;
      totalTaxes += taxAmount;
    }

    snapshots.push({
      annee: y,
      calendarYear: currentYear + y,
      label: `${currentYear + y}`,
      age: baseAge !== null ? baseAge + y : null,
      livrets: Math.round(livretTotal),
      placements: Math.round(placTotal),
      totalApports: Math.round(totalApports),
      totalGains: Math.round(totalGains),
      totalNetImpot: Math.round(totalNetImpot),
      totalTaxes: Math.round(totalTaxes),
      total: Math.round(livretTotal + placTotal),
      totalNet: Math.round(livretTotal + totalNetImpot),
      donation: Math.round(donation),
      isActualise,
      placementDetail: { ...detail },
      placementApports: { ...apports },
      placementGains: { ...gains },
      placementNetImpot: { ...netImpot },
      placementTaxes: { ...taxes },
      placementTaxRates: { ...taxRates },
    });
  }
  snapshots.groupKeys = groupKeys;
  return snapshots;
}

/** Années déjà vécues d'un enfant (voir lignesPassees) : gardées en gris dans son tableau. */
export function lignesPasseesEnfant(enfant, store) {
  const actus = enfant.actualisations || {}, valeur = (p) => Number(p.valeur) || Number(p.apport) || 0;
  if (!(enfant.placements || []).length && !(enfant.livrets || []).length) return [];
  return anneesPassees(actus).map(annee => {
    const valide = !!actus[annee], actu = valide ? actus[annee] : { placements: Object.fromEntries((enfant.placements || []).map(p => [p.id, valeur(p)])), livrets: (enfant.livrets || []).reduce((t, l) => t + (Number(l.montant) || 0), 0) };
    return { ...computeChildProjection({ ...enfant, actualisations: { ...actus, [annee]: actu } }, 0, store, le31Decembre(annee))[0], passe: true, valide, isActualise: valide };
  });
}

// ─── Render ──────────────────────────────────────────────────────────────────

// Helpers exported for projection.js unified page
export { getEnfants, childAge, CHILD_COLORS };

export function render(store, { embedded = false } = {}) {
  const enfants = getEnfants(store);
  const activeTab = store.get('_peActiveTab') || '0';

  if (enfants.length === 0) {
    return embedded
      ? '<p class="text-gray-500 text-sm text-center py-8">Ajoutez des enfants dans la page Compte pour commencer.</p>'
      : `<div class="space-y-6">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
          <svg class="w-5 h-5 text-indigo-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"/></svg>
        </div>
        <div>
          <h1 class="text-xl font-bold text-gray-100">Enfants</h1>
          <p class="text-xs text-gray-500">Ajoutez des enfants dans la page Compte pour commencer</p>
        </div>
      </div>
    </div>`;
  }

  const idx = activeTab === 'compare' ? -1 : (parseInt(activeTab) || 0);
  const enf = enfants[idx] || enfants[0];

  // Tabs
  const tabs = `
    <div class="flex gap-1 bg-dark-800/50 rounded-xl p-1 border border-dark-400/15">
      ${enfants.map((e, i) => `
      <button class="pe-tab flex-1 px-4 py-2.5 rounded-lg text-xs font-medium transition-all duration-150
        ${String(i) === activeTab ? 'bg-dark-600 text-gray-100 shadow-sm' : 'text-gray-500 hover:text-gray-300 hover:bg-dark-700/30'
      }" data-tab="${i}">
        <span class="inline-block w-2 h-2 rounded-full mr-1.5" style="background:${CHILD_COLORS[i % CHILD_COLORS.length]}"></span>
        ${e.prenom || 'Enfant ' + (i + 1)}${childAge(e.dateNaissance) !== null ? ' · ' + childAge(e.dateNaissance) + ' ans' : ''}
      </button>`).join('')}
      ${enfants.length >= 2 ? `
      <button class="pe-tab flex-1 px-4 py-2.5 rounded-lg text-xs font-medium transition-all duration-150
        ${'compare' === activeTab ? 'bg-dark-600 text-gray-100 shadow-sm' : 'text-gray-500 hover:text-gray-300 hover:bg-dark-700/30'
      }" data-tab="compare">Comparatif</button>` : ''}
    </div>`;

  if (activeTab === 'compare') {
    return embedded
      ? `<div class="space-y-6">${renderComparatif(enfants, store)}</div>`
      : `<div class="space-y-6">${renderHeader(enfants)}${tabs}${renderComparatif(enfants, store)}</div>`;
  }

  const horizonYears = Number(enf.horizonYears) || 20;
  const snapshots = computeChildProjection(enf, horizonYears, store);
  const groupKeys = snapshots.groupKeys || [];
  const placements = enf.placements || [];
  const rendements = enf.rendementPlacements || {};
  const scenarios = enf.scenarios || [];
  const first = snapshots[0];
  const last = snapshots[snapshots.length - 1];

  const scn = scenariosEnfant(store, enf, idx, horizonYears, snapshots);
  const vueGraphe = lirePref('proj-graphe', 'net');

  const srcLabels = { cash: 'Cash', cto: 'CTO', immo: 'Immo.' };
  const destLabels = { CTO: 'CTO', PEA: 'PEA', AV: 'Assurance Vie', Crypto: 'Crypto', livrets: 'Livrets' };
  const freqLabels = { once: '\u00d71', annual: '/an', monthly: '/mois' };

  return `
    <div class="space-y-6">
      ${embedded ? '' : renderHeader(enfants)}
      ${embedded ? '' : tabs}

      <!-- Parameters — collapsible (état mémorisé entre recalculs) -->
      <details id="pe-params" class="card-dark rounded-xl group" ${_peParamsOuvert ? 'open' : ''}>
        <summary class="flex items-center justify-between px-4 py-2 cursor-pointer select-none">
          <div class="flex items-center gap-2">
            <svg class="w-3.5 h-3.5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"/></svg>
            <h2 class="text-base font-bold text-gray-300 uppercase tracking-wide">Paramètres</h2>
          </div>
          <svg class="w-3.5 h-3.5 text-gray-600 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
        </summary>
        <div class="px-4 pb-3 space-y-2.5">
          <!-- Horizon -->
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <div class="flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-gray-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/></svg>
              <div class="flex items-center gap-1">
                <span class="text-xs text-gray-500">Horizon</span>
                <input type="number" id="pe-horizon" value="${horizonYears}" min="1" max="40" step="1"
                  class="param-input input-field w-14 text-center">
                <span class="text-xs text-gray-500">ans</span>
              </div>
            </div>
          </div>
          <!-- Placements grid -->
          <div>
            <div class="flex items-center gap-1.5 mb-1 flex-wrap gap-y-1.5">
              <svg class="w-3 h-3 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/></svg>
              <span class="text-base font-bold text-gray-300 uppercase tracking-wide">Placements</span>
              <button id="pe-add-plac" class="ml-2 w-8 h-8 flex items-center justify-center rounded-lg bg-accent-green/25 text-accent-green hover:bg-accent-green/40 transition text-xl font-bold shadow-sm shadow-gray-500/20" data-child-idx="${idx}" title="Ajouter">+</button>
              <span class="ml-0 sm:ml-3 text-[10px] uppercase tracking-wider font-semibold text-gray-500 basis-full sm:basis-auto mt-1 sm:mt-0">Scénario</span>
              ${pillulesScenario(store, true)}
            </div>
            ${(() => {
                const groupIcons = {
                  'ETF (CTO)': '<svg class="w-2.5 h-2.5 text-accent-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9"/></svg>',
                  'Actions (CTO)': '<svg class="w-2.5 h-2.5 text-accent-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/></svg>',
                  'ETF (PEA)': '<svg class="w-2.5 h-2.5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>',
                  'Actions (PEA)': '<svg class="w-2.5 h-2.5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/></svg>',
                  'Bitcoin': '<svg class="w-2.5 h-2.5 text-orange-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
                  'Assurance Vie': '<svg class="w-2.5 h-2.5 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>',
                  'Livrets': '<svg class="w-2.5 h-2.5 text-sky-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"/></svg>',
                };
                const defaultIcon = '<svg class="w-2.5 h-2.5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>';
                const groupColors = {
                  'ETF (CTO)': { border: 'border-blue-500/20', bg: 'bg-blue-500/5', text: 'text-blue-400', dot: 'bg-blue-400' },
                  'Actions (CTO)': { border: 'border-blue-500/20', bg: 'bg-blue-500/5', text: 'text-blue-400', dot: 'bg-blue-400' },
                  'ETF (CTO TR)': { border: 'border-cyan-500/20', bg: 'bg-cyan-500/5', text: 'text-cyan-400', dot: 'bg-cyan-400' },
                  'Actions (CTO TR)': { border: 'border-cyan-500/20', bg: 'bg-cyan-500/5', text: 'text-cyan-400', dot: 'bg-cyan-400' },
                  'ETF (CTO BB)': { border: 'border-cyan-500/20', bg: 'bg-cyan-500/5', text: 'text-cyan-400', dot: 'bg-cyan-400' },
                  'Actions (CTO BB)': { border: 'border-cyan-500/20', bg: 'bg-cyan-500/5', text: 'text-cyan-400', dot: 'bg-cyan-400' },
                  'ETF (PEA)': { border: 'border-purple-500/20', bg: 'bg-purple-500/5', text: 'text-purple-400', dot: 'bg-purple-400' },
                  'Actions (PEA)': { border: 'border-amber-500/20', bg: 'bg-amber-500/5', text: 'text-amber-400', dot: 'bg-amber-400' },
                  'Bitcoin': { border: 'border-orange-500/20', bg: 'bg-orange-500/5', text: 'text-orange-400', dot: 'bg-orange-400' },
                  'Assurance Vie': { border: 'border-cyan-500/20', bg: 'bg-cyan-500/5', text: 'text-cyan-400', dot: 'bg-cyan-400' },
                  'Livrets': { border: 'border-sky-500/20', bg: 'bg-sky-500/5', text: 'text-sky-400', dot: 'bg-sky-400' },
                };
                const defaultGC = { border: 'border-gray-500/20', bg: 'bg-gray-500/5', text: 'text-gray-400', dot: 'bg-gray-400' };

                if (placements.length === 0) {
                  return `<p class="text-center text-gray-600 text-sm py-3">Aucun placement \u2014 cliquez sur + pour en ajouter</p>`;
                }

                const groups = {};
                const groupOrd = [];
                placements.forEach(p => {
                  const gk = getChildGroupKey(p);
                  if (!groups[gk]) { groups[gk] = []; groupOrd.push(gk); }
                  groups[gk].push(p);
                });

                return `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                  ${groupOrd.map(gk => {
                    const gc = groupColors[gk] || defaultGC;
                    const items = groups[gk];
                    return `<div class="rounded-lg border ${gc.border} ${gc.bg} overflow-hidden">
                      <div class="flex items-center justify-between px-3 py-1.5 border-b ${gc.border}">
                        <div class="flex items-center gap-2">
                          <span class="w-1.5 h-1.5 rounded-full ${gc.dot}"></span>
                          <span class="text-xs font-semibold ${gc.text} uppercase tracking-wide">${gk}</span>
                          <span class="text-[10px] text-gray-600">${items.length}</span>
                        </div>
                      </div>
                      <div class="divide-y divide-dark-400/10">
                        ${items.map(p => {
                          const rend = rendements[p.id] !== undefined ? rendements[p.id] : DEFAULT_RENDEMENT;
                          const dca = Number(p.dcaMensuel) || 0;
                          const icon = groupIcons[gk] || defaultIcon;
                          return `<div class="group/card flex items-center gap-1.5 px-3 py-1.5 hover:bg-dark-700/30 transition">
                            ${icon}
                            <span class="text-[11px] text-gray-200 truncate flex-1 min-w-0 font-medium pe-edit-plac cursor-pointer" data-child-idx="${idx}" data-placement-id="${p.id}" title="${p.nom}">${p.nom}</span>
                            ${dca > 0 ? `<span class="text-[9px] text-gray-600">${dca}\u20ac/m</span>` : ''}
                            <input type="number" class="pe-plac-rend input-field w-14 text-center font-medium"
                              value="${(rend * 100).toFixed(1)}" min="-20" max="50" step="any" data-child-idx="${idx}" data-placement-id="${p.id}" onclick="event.stopPropagation()">
                            <span class="text-[10px] text-gray-500">%</span>
                            <button class="pe-del-plac btn-delete" data-child-idx="${idx}" data-placement-id="${p.id}" onclick="event.stopPropagation()" title="Supprimer">\u2715</button>
                          </div>`;
                        }).join('')}
                      </div>
                    </div>`;
                  }).join('')}
                </div>`;
              })()}
          </div>
          <!-- Scénarios de donation -->
          <div>
            <div class="flex items-center gap-1.5 mb-1">
              <svg class="w-3 h-3 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg>
              <span class="text-base font-bold text-gray-300 uppercase tracking-wide">Sc\u00e9narios de donation</span>
              <button id="pe-add-scenario" class="ml-2 w-8 h-8 flex items-center justify-center rounded-lg bg-pink-500/25 text-pink-400 hover:bg-pink-500/40 transition text-xl font-bold shadow-sm shadow-gray-500/20" data-child-idx="${idx}" title="Ajouter un sc\u00e9nario">+</button>
            </div>
            <div class="space-y-1">
              ${scenarios.length > 0 ? scenarios.map(sc => {
                const srcBg = sc.source === 'immo' ? 'bg-accent-green/10 text-accent-green' : sc.source === 'cto' ? 'bg-purple-500/10 text-purple-300' : 'bg-accent-cyan/10 text-accent-cyan';
                return `<div class="group/card flex items-center gap-1.5 px-2 py-1 rounded row-item hover:border-pink-400/40 hover:bg-dark-700/40 transition cursor-pointer pe-edit-scenario" data-child-idx="${idx}" data-scenario-id="${sc.id}">
                  <svg class="w-2.5 h-2.5 text-pink-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6"/></svg>
                  <span class="text-[9px] px-1 py-0.5 rounded-full ${srcBg}">${srcLabels[sc.source] || 'Cash'}</span>
                  <span class="text-gray-500 text-[9px]">\u2192</span>
                  <span class="text-xs text-gray-200 font-medium">${destLabels[sc.destination] || sc.destination}</span>
                  <span class="text-[9px] text-gray-600">${formatCurrency(sc.montant)} ${freqLabels[sc.frequency] || '\u00d71'}</span>
                  <span class="text-[10px] text-gray-500 ml-auto">${sc.year}</span>
                  ${sc.endYear ? `<span class="text-[10px] text-gray-600">\u2192${sc.endYear}</span>` : ''}
                  <button class="pe-del-scenario btn-delete" data-child-idx="${idx}" data-scenario-id="${sc.id}" onclick="event.stopPropagation()" title="Supprimer">\u2715</button>
                </div>`;
              }).join('') : '<p class="text-center text-gray-600 text-xs py-1">Aucun scénario — les donations de la page Hypothèses apparaissent automatiquement</p>'}
            </div>
          </div>
        </div>
      </details>

      <!-- Graphe : scénarios ou détail par enveloppe, comme chez l'adulte -->
      <div class="card-dark rounded-xl p-3 sm:p-6">
        <div class="flex items-start justify-between gap-3 flex-wrap mb-3">
          <div class="${vueGraphe === 'net' ? 'hidden sm:block' : ''}">
            <h2 class="text-base font-semibold text-gray-200">${vueGraphe === 'net' ? `Patrimoine de ${enf.prenom || 'l’enfant'} jusqu’en ${last?.calendarYear}` : 'Répartition des actifs'}</h2>
            <p class="text-[13px] text-gray-400 mt-0.5">${vueGraphe === 'net' ? legendeEventail(scn.nom, scn.autres.length) : 'Chaque enveloppe séparément.'}</p>
          </div>
          ${bascule('data-proj-graphe', vueGraphe, [['net', 'Patrimoine net', 'La projection et l’écart entre tes scénarios'], ['enveloppe', 'Par enveloppe', 'Une courbe par enveloppe, comme avant']])}
        </div>
        <div class="${vueGraphe === 'net' ? '' : 'hidden'}">${zoneEventail('pe')}</div>
        <div class="h-80 ${vueGraphe === 'net' ? 'hidden' : ''}">
          <canvas id="pe-chart-child"></canvas>
        </div>
      </div>

      <!-- KPI Cards -->
      ${renderKPICards(snapshots, first, last, horizonYears, scn)}

      <!-- Detailed Table -->
      ${renderTable(snapshots, groupKeys.filter(k => k !== 'Livrets'), lignesPasseesEnfant(enf, store))}
    </div>`;
}

function renderHeader(enfants) {
  return `
    <div class="flex items-center gap-3">
      <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
        <svg class="w-5 h-5 text-indigo-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"/></svg>
      </div>
      <div>
        <h1 class="text-xl font-bold text-gray-100">Enfants</h1>
        <p class="text-xs text-gray-500">Projection patrimoniale · ${enfants.length} enfant${enfants.length > 1 ? 's' : ''}</p>
      </div>
    </div>`;
}

function renderKPICards(snapshots, first, last, horizonYears, scn) {
  const currentYear = new Date().getFullYear();
  const firstTotal = first?.total || 0;
  const targetYears = [5, 10, horizonYears].filter((v, i, a) => a.indexOf(v) === i && v > 0);

  const detail = (s) => `<p class="text-[12px] mt-2 leading-snug"><span class="whitespace-nowrap" style="color:#24689A">Livrets ${fmtPlein(s?.livrets)}</span><br><span class="whitespace-nowrap" style="color:#6B561C">Investi ${fmtPlein(s?.placements)}</span></p>`;
  const montant = (v, coul) => `<p class="font-bold whitespace-nowrap" style="font-size:22px;line-height:1.3;font-family:'Fraunces',Georgia,serif;color:${coul}">${fmtPlein(v)}</p>`;
  return `
    <div class="hz-jalons">
      <div class="card-dark rounded-xl px-4 py-3.5 kpi-card">
        <p class="text-[13px] text-gray-400 mb-1 whitespace-nowrap">Fin ${first?.calendarYear || currentYear}</p>
        ${montant(firstTotal, '#1F242B')}${detail(first)}
      </div>
      ${targetYears.map((yr) => {
        const i = Math.max(0, snapshots.findIndex(s => s.annee === yr));
        const snap = i ? snapshots[i] : last, rang = snapshots.indexOf(snap);
        const net = snap?.total || 0, evol = net - firstTotal;
        const evolPct = firstTotal ? ((evol / Math.abs(firstTotal)) * 100).toFixed(0) : '0';
        const v = [net, ...scn.autres.map(a => a.snaps[rang]?.total || 0)], min = Math.min(...v), max = Math.max(...v);
        return `
      <div class="card-dark rounded-xl px-4 py-3.5 kpi-card">
        <p class="text-[13px] text-gray-400 mb-1 whitespace-nowrap">Fin ${snap?.calendarYear || ''} <span class="text-gray-600">(+${yr} ans)</span></p>
        ${montant(net, '#8A702E')}
        <p class="text-[13px] mt-1 whitespace-nowrap font-semibold ${evol >= 0 ? 'text-accent-green' : 'text-accent-red'}">${evol >= 0 ? '+' : ''}${fmtPlein(evol)} <span class="text-[11px] font-medium px-1.5 py-0.5 rounded-full ${evol >= 0 ? 'bg-accent-green/10' : 'bg-accent-red/10'}">${evol >= 0 ? '+' : ''}${evolPct}%</span></p>
        ${max - min < 1 ? detail(snap) : barreFourchette({ min, max, valeur: net, nom: scn.nom, lignes: [['Livrets', snap.livrets], ['Investissements', snap.placements]], fmtCourt, fmtPlein })}
      </div>`;
      }).join('')}
    </div>`;
}

function renderTable(snapshots, groupKeys, passees = []) {
  const lignesTableau = [...passees, ...snapshots]; // années déjà vécues en gris, puis la projection
  const repereAnnee = (s) => s.passe && !s.valide ? '<span class="hz-a-valider">à valider</span>' : '';
  const vue = lirePref('proj-tableau', 'essentiel');
  const etapesParAn = {};
  etapesEnfant(snapshots).forEach(x => { (etapesParAn[x.annee] = etapesParAn[x.annee] || []).push(x.titre); });
  return `
    <div class="card-dark rounded-xl overflow-hidden">
      <div class="p-5 border-b border-dark-400/30">
        <div class="flex items-center justify-between gap-3 flex-wrap">
          <h2 class="text-base sm:text-lg font-semibold text-gray-200">Détail année par année</h2>
          ${bascule('data-proj-tableau', vue, [['essentiel', 'Essentiel', 'Les colonnes qui comptent, en grand'], ['complet', 'Complet', 'Toutes les colonnes']])}
        </div>
        <p class="text-[10px] text-gray-600 mt-1 ${vue === 'complet' ? '' : 'hidden'}">Valeurs brutes. Survolez pour voir apports / gains / impôts. CTO/Crypto: flat tax 31,4% · PEA &gt;5 ans: 18,6% PS · PEA &lt;5 ans: 31,4% · AV &gt;8 ans: 24,7% · AV &lt;8 ans: 31,4%</p>
      </div>
      <div class="overflow-x-auto ${vue === 'essentiel' ? '' : 'hidden'}">
        <table class="hz-essentiel w-full tabular-nums">
          <thead><tr>
            ${thT('', 'Année', 'Fin d\'année projetée.')}
            ${thT('hz-large', 'Âge', 'Âge atteint dans l\'année.')}
            ${thT('', 'Placements nets', 'Tous ses placements, impôts latents déjà déduits.')}
            ${thT('', 'Livrets', 'Livrets d\'épargne, intérêts compris.')}
            ${thT('hz-large', 'Versé', 'Cumul de l\'argent versé dans ses placements.')}
            ${thT('', 'Total net', 'Placements nets + livrets.')}
          </tr></thead>
          <tbody>${lignesTableau.map(s => { const tags = etapesParAn[s.calendarYear] || []; return `
            <tr class="group/row ${s.passe ? 'hz-passe' : ''}" ${tags.length ? 'style="background:#F7F3E7"' : ''}>
              <td><div class="hz-annee"><b>${s.calendarYear}</b>${repereAnnee(s)}${s.isActualise ? ' <span style="color:#2F8F5B;font-weight:700" title="Actualisé">✓</span>' : ''}${tags.map(t => `<span class="hz-etape">${t}</span>`).join('')}<span class="hz-large-in"> <button class="btn-actualiser-child text-[11px] text-gray-500 hover:text-accent-cyan transition opacity-0 group-hover/row:opacity-100" data-year="${s.calendarYear}" title="Actualiser avec les valeurs réelles">✎</button></span></div></td>
              <td class="hz-large">${s.age !== null ? `${s.age} ans` : '–'}</td>
              <td>${fmtPlein(s.totalNetImpot)}</td>
              <td>${fmtPlein(s.livrets)}</td>
              <td class="hz-large">${fmtPlein(s.totalApports)}</td>
              <td><b>${fmtPlein(s.totalNet)}</b></td>
            </tr>`; }).join('')}</tbody>
        </table>
      </div>
      <div class="overflow-x-auto ${vue === 'complet' ? '' : 'hidden'}">
        <table class="hz-complet w-full text-sm table-fixed tabular-nums min-w-[1000px]" style="--larg:${142 + (groupKeys.length + 6) * 74}px">
          <thead class="bg-dark-800/50 text-gray-500 text-[10px]">
            <tr>
              <th class="w-[72px] px-1 py-1.5 text-center">Année</th>
              <th class="w-[28px] px-0 py-1.5 text-center">An</th>
              <th class="w-[32px] px-0 py-1.5 text-center border-r-2 border-dark-300/40">Âge</th>
              ${groupKeys.map((k, i) => `<th class="px-1 py-1.5 text-center ${i === groupKeys.length - 1 ? 'border-r-2 border-dark-300/40' : ''}">${k}</th>`).join('')}
              <th class="px-1 py-1.5 text-center font-semibold text-gray-400">Apports</th>
              <th class="px-1 py-1.5 text-center font-semibold text-accent-green/70">Gain</th>
              <th class="px-1 py-1.5 text-center font-semibold border-r-2 border-dark-300/40">Net imp.</th>
              <th class="px-1 py-1.5 text-center border-r-2 border-dark-300/40">Livrets</th>
              <th class="px-1 py-1.5 text-center text-pink-300/70">Donation</th>
              <th class="px-1 py-1.5 text-center font-semibold text-accent-green">Total</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-dark-400/20">
            ${lignesTableau.map(s => {
              const isFiveYear = s.annee > 0 && s.annee % 5 === 0;
              const bt = isFiveYear ? 'border-t-2 border-t-dark-300/40' : '';
              const rowClass = s.passe ? 'hz-passe' : s.annee === 0 ? 'bg-accent-blue/5' : '';
              const placCell = (k, extra, idx) => {
                const val = s.placementDetail[k] || 0;
                const ap = s.placementApports[k] || 0;
                const ga = s.placementGains[k] || 0;
                const tx = s.placementTaxes?.[k] || 0;
                const rate = s.placementTaxRates?.[k] || 0;
                const rateStr = rate > 0 ? ` <span class="text-gray-500">(${Math.round(rate * 100)}%)</span>` : '';
                const tipAlign = idx <= 1 ? 'proj-tip-left' : '';
                const tip = val > 0 ? `<div class="proj-tip"><div class="flex justify-between gap-3"><span class="text-gray-400">Apports</span><span class="text-gray-200">${fmtPlein(ap)}</span></div><div class="flex justify-between gap-3"><span class="text-gray-400">Gains</span><span class="${ga >= 0 ? 'text-accent-green' : 'text-red-400'}">${ga >= 0 ? '+' : ''}${fmtPlein(ga)}</span></div><div class="flex justify-between gap-3"><span class="text-gray-400">Impôts${rateStr}</span><span class="text-red-400">-${fmtPlein(tx)}</span></div><div class="border-t border-dark-400/40 mt-1 pt-1 flex justify-between gap-3"><span class="text-gray-300 font-medium">Net</span><span class="text-accent-cyan font-semibold">${fmtPlein(val - tx)}</span></div></div>` : '';
                return `<td class="px-1 py-0.5 text-center text-gray-200 ${bt} ${extra} ${val > 0 ? `proj-tip-wrap ${tipAlign}` : ''}">${val > 0 ? `${fmtPlein(val)}<div class="text-[9px] text-gray-500">${fmtPlein(ap)}</div>${tip}` : '<span class="text-gray-600">–</span>'}</td>`;
              };
              return `
            <tr class="hover:bg-dark-600/30 transition ${rowClass} text-[11px] group/row">
              <td class="px-1 py-1 text-center font-medium text-gray-200 ${bt}">
                <span class="inline-flex items-center gap-0.5">
                  ${s.label}${repereAnnee(s)}
                  ${s.isActualise ? '<span class="text-[9px] text-accent-green" title="Actualisé">&#10003;</span>' : ''}
                  <button class="btn-actualiser-child text-[9px] text-gray-600 hover:text-accent-cyan transition opacity-0 group-hover/row:opacity-100 ml-0.5" data-year="${s.calendarYear}" title="Actualiser avec les valeurs réelles">&#9998;</button>
                </span>
              </td>
              <td class="px-0 py-1 text-center text-gray-500 ${bt}">${s.passe ? '–' : s.annee + 1}</td>
              <td class="px-0 py-1 text-center text-gray-400 border-r-2 border-dark-300/40 ${bt}">${s.age !== null ? s.age : '–'}</td>
              ${groupKeys.map((k, i) => placCell(k, i === groupKeys.length - 1 ? 'border-r-2 border-dark-300/40' : '', i)).join('')}
              <td class="px-1 py-0.5 text-center text-gray-400 font-semibold ${bt}">${fmtPlein(s.totalApports)}</td>
              <td class="px-1 py-0.5 text-center font-semibold ${bt} ${s.totalGains >= 0 ? 'text-accent-green/70' : 'text-red-400/70'}">${s.totalGains >= 0 ? '+' : ''}${fmtPlein(s.totalGains)}</td>
              <td class="px-1 py-0.5 text-center font-semibold text-accent-cyan border-r-2 border-dark-300/40 ${bt} proj-tip-wrap">${fmtPlein(s.totalNetImpot)}<div class="text-[9px] text-gray-500">${fmtPlein(s.totalApports)}</div><div class="proj-tip"><div class="flex justify-between gap-3"><span class="text-gray-400">Placements</span><span class="text-gray-200">${fmtPlein(s.placements)}</span></div><div class="flex justify-between gap-3"><span class="text-gray-400">Apports</span><span class="text-gray-200">${fmtPlein(s.totalApports)}</span></div><div class="flex justify-between gap-3"><span class="text-gray-400">Impôts</span><span class="text-red-400">-${fmtPlein(s.totalTaxes)}</span></div><div class="border-t border-dark-400/40 mt-1 pt-1 flex justify-between gap-3"><span class="text-gray-300 font-medium">Net</span><span class="text-accent-cyan font-semibold">${fmtPlein(s.totalNetImpot)}</span></div></div></td>
              <td class="px-1 py-1 text-center text-gray-200 border-r-2 border-dark-300/40 ${bt}">${fmtPlein(s.livrets)}</td>
              <td class="px-1 py-1 text-center text-[11px] text-pink-300/70 ${bt}">${s.donation > 0 ? fmtPlein(s.donation) : '<span class="text-gray-700">-</span>'}</td>
              <td class="px-1 py-1 text-center font-semibold text-accent-green ${bt}">${fmtPlein(s.totalNet)}</td>
            </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

// ─── Comparatif ──────────────────────────────────────────────────────────────

function renderComparatif(enfants, store) {
  if (enfants.length < 2) return '<p class="text-gray-500 text-sm text-center py-8">Ajoutez au moins 2 enfants.</p>';
  return `
    <div class="space-y-6">
      <div class="card-dark rounded-xl overflow-hidden">
        <div class="px-5 py-3.5 border-b border-dark-400/10">
          <h3 class="text-sm font-semibold text-gray-200">Comparatif</h3>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-xs">
            <thead><tr class="border-b border-dark-400/15 text-gray-500">
              <th class="text-left px-5 py-3 font-medium"></th>
              ${enfants.map((e, i) => `<th class="text-right px-5 py-3 font-medium" style="color:${CHILD_COLORS[i % CHILD_COLORS.length]}">${e.prenom || 'Enfant ' + (i + 1)}</th>`).join('')}
            </tr></thead>
            <tbody class="divide-y divide-dark-400/10">
              ${[
                { label: 'Livrets', fn: e => formatCurrency((e.livrets || []).reduce((s, l) => s + (Number(l.montant) || 0), 0)) },
                { label: 'Investissements', fn: e => formatCurrency((e.placements || []).reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0)) },
                { label: 'Apports', fn: e => formatCurrency((e.placements || []).reduce((s, p) => s + versesEnfant(e, store)(p), 0)) },
                { label: 'Gains', fn: e => {
                  const v = (e.placements || []).reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
                  const a = (e.placements || []).reduce((s, p) => s + versesEnfant(e, store)(p), 0);
                  const g = v - a;
                  return `<span class="${g >= 0 ? 'text-emerald-400' : 'text-red-400'}">${g >= 0 ? '+' : ''}${formatCurrency(g)}</span>`;
                }},
                { label: 'Total', fn: e => {
                  const l = (e.livrets || []).reduce((s, li) => s + (Number(li.montant) || 0), 0);
                  const p = (e.placements || []).reduce((s, pl) => s + (Number(pl.valeur) || Number(pl.apport) || 0), 0);
                  return `<span class="text-gray-200 font-bold">${formatCurrency(l + p)}</span>`;
                }},
              ].map(row => `
              <tr class="hover:bg-dark-600/20 transition">
                <td class="px-5 py-3 text-gray-400 font-medium">${row.label}</td>
                ${enfants.map(e => `<td class="px-5 py-3 text-right text-gray-300">${row.fn(e)}</td>`).join('')}
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
      <div class="card-dark rounded-xl p-6">
        <h3 class="text-lg font-semibold text-gray-200 mb-4">Projection comparée</h3>
        <div class="h-80"><canvas id="pe-chart-compare"></canvas></div>
      </div>
    </div>`;
}

// ─── Charts ──────────────────────────────────────────────────────────────────

function drawChildChart(enfant, horizonYears, store) {
  const canvas = document.getElementById('pe-chart-child');
  if (!canvas) return;
  const snapshots = computeChildProjection(enfant, horizonYears, store);
  const labels = snapshots.map(s => s.label);
  const ctx = canvas.getContext('2d');
  const datasets = [];

  const livretColor = couleurEnveloppe('Livrets');
  datasets.push({ label: 'Livrets', data: snapshots.map(s => s.livrets), borderColor: livretColor, backgroundColor: createVerticalGradient(ctx, livretColor, 0.15, 0.02), fill: true, tension: 0.4, pointRadius: 0, borderWidth: 2 });

  (snapshots.groupKeys || []).filter(k => k !== 'Livrets').forEach((k) => {
    const hasData = snapshots.some(s => (s.placementDetail[k] || 0) > 0);
    if (!hasData) return;
    const color = couleurEnveloppe(k);
    datasets.push({ label: k, data: snapshots.map(s => s.placementDetail[k] || 0), borderColor: color, backgroundColor: createVerticalGradient(ctx, color, 0.15, 0.02), fill: true, tension: 0.4, pointRadius: 0, borderWidth: 2 });
  });

  datasets.push({ label: 'Total', data: snapshots.map(s => s.total), borderColor: '#1F242B', borderWidth: 1.5, borderDash: [2, 4], borderCapStyle: 'round', tension: 0.4, pointRadius: 0, fill: false });
  // Investi cumule (apports + DCA, hors livrets) : le pointille ardoise qui
  // mesure les gains esperes — meme grammaire que la page Performance
  datasets.push({ label: 'Investi cumulé (invest.)', data: snapshots.map(s => s.totalApports), borderColor: '#555E6B', borderWidth: 1.5, borderDash: [6, 4], tension: 0, pointRadius: 0, fill: false });

  createChart('pe-chart-child', { type: 'line', data: { labels, datasets }, options: {
    interaction: { intersect: false, mode: 'index' },
    scales: {
      x: { grid: { display: false }, ticks: { color: COLORS.gridText, maxTicksLimit: 12 } },
      y: { grid: { color: COLORS.grid }, ticks: { color: COLORS.gridText, callback: fmtAxeEuro } }
    }
  }});
}

function drawCompareChart(enfants, store) {
  const canvas = document.getElementById('pe-chart-compare');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const datasets = [];
  let labels = [];
  enfants.forEach((enf, i) => {
    const hz = Number(enf.horizonYears) || 20;
    const snaps = computeChildProjection(enf, hz, store);
    if (snaps.length > labels.length) labels = snaps.map(s => s.label);
    datasets.push({ label: enf.prenom || 'Enfant ' + (i + 1), data: snaps.map(s => s.total), borderColor: CHILD_COLORS[i % CHILD_COLORS.length], backgroundColor: createVerticalGradient(ctx, CHILD_COLORS[i % CHILD_COLORS.length], 0.12, 0.02), fill: true, tension: 0.4, pointRadius: 0, borderWidth: 2.5 });
  });
  createChart('pe-chart-compare', { type: 'line', data: { labels, datasets }, options: {
    interaction: { intersect: false, mode: 'index' },
    scales: {
      x: { grid: { display: false }, ticks: { color: COLORS.gridText, maxTicksLimit: 12 } },
      y: { grid: { color: COLORS.grid }, ticks: { color: COLORS.gridText, callback: fmtAxeEuro } }
    }
  }});
}

// ─── Placement modal ─────────────────────────────────────────────────────────

function buildPlacementForm(item = {}) {
  const currentYear = new Date().getFullYear();
  const overridesHtml = (item.dcaOverrides || []).map(o => `
    <div class="flex items-center gap-1.5 dca-override-row">
      <input type="number" class="dca-ov-year input-field w-20 text-center text-xs py-1" value="${o.fromYear || ''}" placeholder="Début" min="${currentYear}" max="${currentYear + 50}" step="1">
      <input type="number" class="dca-ov-end-year input-field w-20 text-center text-xs py-1" value="${o.endYear || ''}" placeholder="Fin" min="${currentYear}" max="${currentYear + 50}" step="1">
      <input type="number" class="dca-ov-amount input-field flex-1 text-xs py-1" value="${o.dcaMensuel || ''}" placeholder="€/mois" step="10">
      <button type="button" class="dca-ov-remove text-accent-red/60 hover:text-accent-red text-xs px-0.5">✕</button>
    </div>`).join('');

  const injectionsHtml = (item.cashInjections || []).map(inj => `
    <div class="flex items-center gap-1.5 cash-inj-row">
      <input type="number" class="cash-inj-year input-field w-20 text-center text-xs py-1" value="${inj.year || ''}" placeholder="Année" min="${currentYear}" max="${currentYear + 50}" step="1">
      <input type="number" class="cash-inj-amount input-field flex-1 text-xs py-1 text-accent-green" value="${inj.montant || ''}" placeholder="Montant €" step="100">
      <button type="button" class="cash-inj-remove text-accent-red/60 hover:text-accent-red text-xs px-0.5">✕</button>
    </div>`).join('');

  return `<div class="space-y-2">
    <div class="grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-2 items-end">
      <div class="col-span-3">
        ${inputField('nom', 'Nom du titre', item.nom || '', 'text', 'placeholder="Ex: MSCI World ETF"')}
      </div>
      <div>${selectField('enveloppe', 'Enveloppe', CHILD_ENVELOPPES, item.enveloppe || 'CTO')}</div>
      <div>${selectField('categorie', 'Catégorie', CHILD_CATEGORIES, item.categorie || 'ETF')}</div>
      <div>${inputField('isin', 'ISIN / Ticker', item.isin || '', 'text', 'placeholder="LU168..."')}</div>
    </div>

    <div class="grid grid-cols-3 gap-3">
      ${inputField('dateOuverture', "Ouverture enveloppe", item.dateOuverture || '', 'date')}
      ${inputField('quantite', 'Quantité', item.quantite || '', 'number', 'step="0.0001" placeholder="15.5"')}
      ${inputField('pru', 'PRU (€)', item.pru || '', 'number', 'step="0.01" placeholder="51.45"')}
    </div>

    ${inputField('valeur', 'Valeur actuelle (€)', item.valeur || '', 'number', 'step="0.01"')}

    <div class="mt-3 pt-3 border-t border-dark-400/30">
      <p class="text-xs font-semibold text-gray-300 uppercase tracking-wide mb-2">Investissement programmé</p>
      <div class="grid grid-cols-3 gap-3">
        ${inputField('apport', 'Apport initial (€)', item.apport || '', 'number', 'step="100" placeholder="Capital"')}
        ${inputField('dcaMensuel', 'DCA (€/mois)', item.dcaMensuel || '', 'number', 'step="10" placeholder="Mensuel"')}
        ${inputField('dcaFinAnnee', 'Fin DCA', item.dcaFinAnnee || '', 'number', `step="1" min="${currentYear}" max="${currentYear + 50}" placeholder="Illimité"`)}
      </div>

      <div class="mt-3">
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-[10px] font-medium text-gray-500 uppercase tracking-wide">Périodes DCA</span>
          <button type="button" id="btn-add-dca-override" class="text-[10px] text-accent-blue hover:text-accent-blue/80 font-medium">+ Période</button>
        </div>
        <div id="dca-overrides-list" class="space-y-1">
          ${overridesHtml}
        </div>
      </div>

      <div class="mt-2">
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-[10px] font-medium text-gray-500 uppercase tracking-wide">Apports exceptionnels</span>
          <button type="button" id="btn-add-cash-injection" class="text-[10px] text-accent-green hover:text-accent-green/80 font-medium">+ Apport</button>
        </div>
        <div id="cash-injections-list" class="space-y-1">
          ${injectionsHtml}
        </div>
      </div>
    </div>
  </div>`;
}

function collectChildDcaOverrides() {
  const rows = document.querySelectorAll('.dca-override-row');
  const overrides = [];
  rows.forEach(row => {
    const year = parseInt(row.querySelector('.dca-ov-year')?.value);
    const endYear = parseInt(row.querySelector('.dca-ov-end-year')?.value) || null;
    const amount = parseFloat(row.querySelector('.dca-ov-amount')?.value);
    if (year > 0 && !isNaN(amount)) {
      const entry = { fromYear: year, dcaMensuel: amount };
      if (endYear) entry.endYear = endYear;
      overrides.push(entry);
    }
  });
  return overrides.sort((a, b) => a.fromYear - b.fromYear);
}

function collectChildCashInjections() {
  const rows = document.querySelectorAll('.cash-inj-row');
  const injections = [];
  rows.forEach(row => {
    const year = parseInt(row.querySelector('.cash-inj-year')?.value);
    const montant = parseFloat(row.querySelector('.cash-inj-amount')?.value);
    if (year > 0 && !isNaN(montant) && montant !== 0) {
      injections.push({ year, montant });
    }
  });
  return injections.sort((a, b) => a.year - b.year);
}

function initChildPlacementFormListeners(modal) {
  const currentYear = new Date().getFullYear();

  // Auto-calc Quantité × PRU = Valeur
  const qtyInput = modal.querySelector('#field-quantite');
  const pruInput = modal.querySelector('#field-pru');
  const valInput = modal.querySelector('#field-valeur');
  if (qtyInput && pruInput && valInput) {
    const autoCalc = () => {
      const q = parseFloat(qtyInput.value) || 0;
      const p = parseFloat(pruInput.value) || 0;
      if (q > 0 && p > 0) valInput.value = (q * p).toFixed(2);
    };
    qtyInput.addEventListener('input', autoCalc);
    pruInput.addEventListener('input', autoCalc);
  }

  // DCA override add/remove
  modal.querySelector('#btn-add-dca-override')?.addEventListener('click', () => {
    const list = modal.querySelector('#dca-overrides-list');
    const row = document.createElement('div');
    row.className = 'flex items-center gap-1.5 dca-override-row';
    row.innerHTML = `
      <input type="number" class="dca-ov-year input-field w-20 text-center text-xs py-1" placeholder="Début" min="${currentYear}" max="${currentYear + 50}" step="1">
      <input type="number" class="dca-ov-end-year input-field w-20 text-center text-xs py-1" placeholder="Fin" min="${currentYear}" max="${currentYear + 50}" step="1">
      <input type="number" class="dca-ov-amount input-field flex-1 text-xs py-1" placeholder="€/mois" step="10">
      <button type="button" class="dca-ov-remove text-accent-red/60 hover:text-accent-red text-xs px-0.5">✕</button>
    `;
    row.querySelector('.dca-ov-remove').addEventListener('click', () => row.remove());
    list.appendChild(row);
  });
  modal.querySelectorAll('.dca-ov-remove').forEach(btn => {
    btn.addEventListener('click', () => btn.closest('.dca-override-row').remove());
  });

  // Cash injection add/remove
  modal.querySelector('#btn-add-cash-injection')?.addEventListener('click', () => {
    const list = modal.querySelector('#cash-injections-list');
    const row = document.createElement('div');
    row.className = 'flex items-center gap-1.5 cash-inj-row';
    row.innerHTML = `
      <input type="number" class="cash-inj-year input-field w-20 text-center text-xs py-1" placeholder="Année" min="${currentYear}" max="${currentYear + 50}" step="1">
      <input type="number" class="cash-inj-amount input-field flex-1 text-xs py-1 text-accent-green" placeholder="Montant €" step="100">
      <button type="button" class="cash-inj-remove text-accent-red/60 hover:text-accent-red text-xs px-0.5">✕</button>
    `;
    row.querySelector('.cash-inj-remove').addEventListener('click', () => row.remove());
    list.appendChild(row);
  });
  modal.querySelectorAll('.cash-inj-remove').forEach(btn => {
    btn.addEventListener('click', () => btn.closest('.cash-inj-row').remove());
  });
}

// ─── Scenario modal ─────────────────────────────────────────────────────────

function openScenarioModal(store, childIdx, editItem, refresh) {
  const currentYear = new Date().getFullYear();
  const body = `<div class="space-y-3">
    ${selectField('source', 'Source (du parent)', DONATION_SOURCES, editItem?.source || 'cash')}
    ${selectField('destination', 'Destination (enfant)', DONATION_DEST, editItem?.destination || 'CTO')}
    ${inputField('montant', 'Montant (\u20ac)', editItem?.montant || '', 'number', 'min="0" step="100" placeholder="50000"')}
    ${selectField('frequency', 'Fréquence', [
      { value: 'once', label: 'Une seule fois' },
      { value: 'annual', label: 'Annuel' },
      { value: 'monthly', label: 'Mensuel' },
    ], editItem?.frequency || 'once')}
    ${inputField('year', 'Année', editItem?.year || currentYear + 1, 'number', `min="${currentYear}" max="${currentYear + 50}" step="1"`)}
    <div id="pe-scenario-end-wrapper">
      ${inputField('endYear', 'Année de fin (si récurrent)', editItem?.endYear || '', 'number', `min="${currentYear}" max="${currentYear + 50}" step="1" placeholder="Optionnel"`)}
    </div>
  </div>`;

  const modal = openModal(editItem ? 'Modifier le scénario' : 'Ajouter un scénario de donation', body, () => {
    const data = getFormData(document.getElementById('modal-body'));
    if (!data.montant || !data.year) return;
    data.montant = Number(data.montant);
    data.year = Number(data.year);
    if (data.endYear) data.endYear = Number(data.endYear); else delete data.endYear;

    const enfs = getEnfants(store);
    if (!enfs[childIdx]) return;
    if (!enfs[childIdx].scenarios) enfs[childIdx].scenarios = [];
    if (editItem) {
      const sc = enfs[childIdx].scenarios.find(s => s.id === editItem.id);
      if (sc) Object.assign(sc, data);
    } else {
      data.id = generateId();
      enfs[childIdx].scenarios.push(data);
    }
    saveEnfants(store, enfs);
    refresh();
  });

  const freqSel = modal.querySelector('#field-frequency');
  const endWrap = modal.querySelector('#pe-scenario-end-wrapper');
  if (freqSel && endWrap) {
    const toggle = () => endWrap.style.display = freqSel.value !== 'once' ? '' : 'none';
    toggle();
    freqSel.addEventListener('change', toggle);
  }
}

// ─── Actualisation modal for children ────────────────────────────────────────

function openChildActualisationModal(store, navigate, calendarYear, snapshots, childIdx) {
  const enfants = getEnfants(store);
  const enf = enfants[childIdx];
  if (!enf) return;
  const placements = enf.placements || [];
  const actualisations = enf.actualisations || {};
  const existing = actualisations[String(calendarYear)] || {};
  const existingPlac = existing.placements || {};

  const snapshot = snapshots.find(s => s.calendarYear === calendarYear);
  if (!snapshot) return;

  // Autour du 31 décembre : valeurs de Performance pour les lignes à son nom
  const saison = autourDeLaFin(calendarYear), suivi = saison ? suiviEnfant(enf, store) : {}, verse = versesEnfant(enf, store);
  const nombre = (v) => formatCurrency(v).replace(/[^\d\s]/g, '').slice(0, -2).trim();
  const placementRows = placements.map(p => {
    const gk = getChildGroupKey(p);
    const projValue = snapshot.placementDetail?.[gk] || 0;
    const repris = suivi[p.id], prerempli = existingPlac[p.id] === undefined && repris?.valeur !== undefined;
    const realValue = existingPlac[p.id] !== undefined ? existingPlac[p.id] : prerempli ? repris.valeur.toFixed(2) : '';
    const dejaVerse = verse(p, calendarYear), versement = existing.apports?.[p.id] ?? (saison && dejaVerse > 0 ? dejaVerse.toFixed(2) : '');
    return `
      <div class="py-2 border-b border-dark-400/20">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-sm text-gray-200 truncate">${p.nom || gk}</div>
            <div class="text-[10px] text-gray-500">${gk} · Projeté : ${fmtPlein(projValue)}</div>
            ${repris && !repris.manque ? `<div class="text-[11px]" style="color:${repris.lien === 'proche' ? '#8A5A1C' : '#2F6B4F'}">Performance : ${repris.lignes.map(l => l.nom).join(' + ')}${repris.date ? `, cours du ${repris.date.slice(8)}/${repris.date.slice(5, 7)}` : ''}${repris.lien === 'proche' ? ' (nom proche, vérifie)' : ''}</div>` : saison ? '<div class="text-[11px]" style="color:#8A5A1C">Pas trouvé dans Performance</div>' : ''}
          </div>
          <span data-enf-gain="${p.id}" class="text-[11px] font-bold tabular-nums whitespace-nowrap"></span>
        </div>
        <div class="flex gap-2 mt-1.5">
          <div class="flex-1"><label class="block text-[9px] uppercase tracking-wider font-semibold text-gray-500 mb-0.5">Valeur au 31/12</label>
            <input type="number" name="plac-${p.id}" value="${realValue}" placeholder="projeté ${nombre(projValue)}" class="input-field w-full placeholder-gray-700" step="0.01" inputmode="decimal"></div>
          <div class="flex-1"><label class="block text-[9px] uppercase tracking-wider font-semibold text-gray-500 mb-0.5">Investi cumulé (versé)</label>
            <input type="number" name="inv-${p.id}" value="${versement}" placeholder="ce que tu as versé" class="input-field w-full placeholder-gray-700" step="0.01" inputmode="decimal"></div>
        </div>
      </div>`;
  }).join('');

  const body = `
    <p class="text-xs text-gray-500 mb-4">Les chiffres réels de fin ${calendarYear} pour ${enf.prenom || 'cet enfant'} : la valeur de chaque placement, et ce qui a été versé dessus. Le gain se calcule tout seul. Une valeur laissée vide garde la projection.</p>
    <div class="mb-4">
      <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Placements</h4>
      <div class="max-h-[40vh] overflow-y-auto pr-1">${placementRows}</div>
    </div>
    <div class="border-t border-dark-400/30 pt-4 space-y-3">
      <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Livrets</h4>
      <div class="flex items-center gap-2">
        <label class="text-sm text-gray-300 flex-1">Livrets d'épargne</label>
        <input type="number" name="actu-livrets" value="${existing.livrets !== undefined ? existing.livrets : saison && (enf.livrets || []).length ? enf.livrets.reduce((t, l) => t + (Number(l.montant) || 0), 0).toFixed(2) : ''}"
          placeholder="${formatCurrency(snapshot.livrets).replace(/[^\d\s]/g, '').trim()}"
          class="input-field w-28 placeholder-gray-700" step="0.01">
      </div>
    </div>
    ${Object.keys(existingPlac).length > 0 || existing.livrets !== undefined
      ? '<div class="mt-4 pt-3 border-t border-dark-400/30"><button id="actu-clear" class="text-xs text-red-400 hover:text-red-300 transition">Supprimer cette actualisation</button></div>'
      : ''}
  `;

  const modal = openModal(`Actualiser fin ${calendarYear} — ${enf.prenom || 'Enfant'}`, body, () => {
    const modalBody = document.getElementById('modal-body');
    const actu = { placements: {} };
    let hasAny = false;
    placements.forEach(p => {
      const input = modalBody.querySelector(`[name="plac-${p.id}"]`);
      if (input && input.value !== '') { actu.placements[p.id] = Number(input.value); hasAny = true; }
    });
    actu.apports = {};
    placements.forEach(p => { const v = modalBody.querySelector(`[name="inv-${p.id}"]`)?.value; if (v !== undefined && v !== '') { actu.apports[p.id] = Number(v); } });
    const livInput = modalBody.querySelector('[name="actu-livrets"]');
    if (livInput && livInput.value !== '') { actu.livrets = Number(livInput.value); hasAny = true; }

    const enfs = getEnfants(store);
    if (!enfs[childIdx].actualisations) enfs[childIdx].actualisations = {};
    if (hasAny) {
      if (Object.keys(actu.placements).length === 0) delete actu.placements;
      enfs[childIdx].actualisations[String(calendarYear)] = actu;
    } else {
      delete enfs[childIdx].actualisations[String(calendarYear)];
    }
    saveEnfants(store, enfs);
    navigate('projection');
  });

  if (saison) { const ok = modal.querySelector('#modal-confirm'); if (ok) ok.textContent = `Valider fin ${calendarYear}`; }
  // Gain en direct : valeur − versé
  const majGains = () => placements.forEach(p => {
    const el = modal.querySelector(`[data-enf-gain="${p.id}"]`), v = modal.querySelector(`[name="plac-${p.id}"]`).value, i = modal.querySelector(`[name="inv-${p.id}"]`).value;
    if (v === '' || i === '') { el.textContent = ''; return; }
    const g = Number(v) - Number(i);
    el.textContent = `${g >= 0 ? '▲ +' : '▼ −'}${fmtPlein(Math.abs(g))}`;
    el.style.color = g >= 0 ? '#2F6B4F' : '#8F3A44';
  });
  modal.addEventListener('input', majGains);
  majGains();

  modal.querySelector('#actu-clear')?.addEventListener('click', () => {
    const enfs = getEnfants(store);
    if (enfs[childIdx].actualisations) delete enfs[childIdx].actualisations[String(calendarYear)];
    saveEnfants(store, enfs);
    modal.remove();
    navigate('projection');
  });
}

// ─── Mount ───────────────────────────────────────────────────────────────────

export function mount(store, navigate, { embedded = false } = {}) {
  // Tooltips du tableau : tap-to-toggle sur écrans tactiles (le survol ne suffit pas)
  if (!embedded) document.querySelectorAll('.proj-tip-wrap').forEach(el => {
    el.addEventListener('click', () => {
      if (!window.matchMedia('(hover: none)').matches) return;
      document.querySelectorAll('.proj-tip-wrap.tip-open').forEach(o => { if (o !== el) o.classList.remove('tip-open'); });
      el.classList.toggle('tip-open');
    });
  });

  const enfants = getEnfants(store);
  const activeTab = store.get('_peActiveTab') || '0';
  const idx = activeTab === 'compare' ? -1 : (parseInt(activeTab) || 0);
  const enf = enfants[idx] || enfants[0];

  function refresh() {
    navigate('projection');
  }

  // Internal tabs (only when NOT embedded — parent handles tabs)
  if (!embedded) {
    document.querySelectorAll('.pe-tab').forEach(btn => {
      btn.addEventListener('click', () => { store.set('_peActiveTab', btn.dataset.tab); refresh(); });
    });
  }

  // Chart
  if (activeTab === 'compare') {
    drawCompareChart(enfants, store);
  } else if (enf) {
    const horizon = Number(enf.horizonYears) || 20;
    drawChildChart(enf, horizon, store);
    if (lirePref('proj-graphe', 'net') === 'net') {
      const snaps = computeChildProjection(enf, horizon, store), scn = scenariosEnfant(store, enf, Math.max(0, idx), horizon, snaps);
      dessinerEventail({
        canvasId: 'pe-eventail', zoneEtapes: 'pe-etapes',
        courbe: { nom: scn.nom, valeurs: snaps.map(s => s.total) },
        scenarios: scn.autres.map(a => ({ nom: a.nom, valeurs: a.snaps.map(s => s.total) })),
        annees: snaps.map(s => s.calendarYear), ages: snaps.map(s => s.age), etapes: etapesEnfant(snaps),
        lecture: elementsLecture('pe'), indexInitial: _peAnneeLue, onIndex: (i) => { _peAnneeLue = i; },
      });
    }
  }

  // Le panneau Paramètres mémorise son état ouvert/fermé (comme chez l'adulte)
  const dPE = document.getElementById('pe-params');
  if (dPE) dPE.addEventListener('toggle', () => { _peParamsOuvert = dPE.open; });

  // Horizon change
  document.getElementById('pe-horizon')?.addEventListener('change', (e) => {
    const enfs = getEnfants(store);
    if (enfs[idx]) { enfs[idx].horizonYears = parseInt(e.target.value) || 20; saveEnfants(store, enfs); refresh(); }
  });

  // Add scenario
  document.getElementById('pe-add-scenario')?.addEventListener('click', () => openScenarioModal(store, idx, null, refresh));
  // Edit scenario
  document.querySelectorAll('.pe-edit-scenario').forEach(btn => {
    btn.addEventListener('click', () => {
      const ci = parseInt(btn.dataset.childIdx);
      const sid = btn.dataset.scenarioId;
      const enfs = getEnfants(store);
      const sc = (enfs[ci]?.scenarios || []).find(s => s.id === sid);
      if (sc) openScenarioModal(store, ci, sc, refresh);
    });
  });
  // Delete scenario
  document.querySelectorAll('.pe-del-scenario').forEach(btn => {
    btn.addEventListener('click', () => {
      const ci = parseInt(btn.dataset.childIdx);
      const sid = btn.dataset.scenarioId;
      const enfs = getEnfants(store);
      if (!enfs[ci]) return;
      enfs[ci].scenarios = (enfs[ci].scenarios || []).filter(s => s.id !== sid);
      saveEnfants(store, enfs);
      refresh();
    });
  });

  // Rendement change
  document.querySelectorAll('.pe-plac-rend').forEach(inp => {
    inp.addEventListener('change', () => {
      const ci = parseInt(inp.dataset.childIdx);
      const pid = inp.dataset.placementId;
      const enfs = getEnfants(store);
      if (!enfs[ci]) return;
      if (!enfs[ci].rendementPlacements) enfs[ci].rendementPlacements = {};
      const rv = parseFloat(inp.value);
      enfs[ci].rendementPlacements[pid] = (isNaN(rv) ? 5 : rv) / 100;
      saveEnfants(store, enfs);
      refresh();
    });
  });

  // Add placement
  document.getElementById('pe-add-plac')?.addEventListener('click', () => {
    const modal = openModal('Ajouter un placement', buildPlacementForm(), () => {
      const data = getFormData(document.getElementById('modal-body'));
      data.dcaOverrides = collectChildDcaOverrides();
      data.cashInjections = collectChildCashInjections();
      const enfs = getEnfants(store);
      if (!enfs[idx]) return;
      if (!enfs[idx].placements) enfs[idx].placements = [];
      data.id = generateId();
      enfs[idx].placements.push(data);
      saveEnfants(store, enfs);
      refresh();
    });
    if (modal) initChildPlacementFormListeners(modal);
  });

  // Edit placement (click on name)
  document.querySelectorAll('.pe-edit-plac').forEach(btn => {
    btn.addEventListener('click', () => {
      const ci = parseInt(btn.dataset.childIdx);
      const pid = btn.dataset.placementId;
      const enfs = getEnfants(store);
      const item = (enfs[ci]?.placements || []).find(p => p.id === pid);
      if (!item) return;
      const modal = openModal('Modifier le placement', buildPlacementForm(item), () => {
        Object.assign(item, getFormData(document.getElementById('modal-body')));
        item.dcaOverrides = collectChildDcaOverrides();
        item.cashInjections = collectChildCashInjections();
        saveEnfants(store, enfs);
        refresh();
      });
      if (modal) initChildPlacementFormListeners(modal);
    });
  });

  // Delete placement
  document.querySelectorAll('.pe-del-plac').forEach(btn => {
    btn.addEventListener('click', () => {
      const ci = parseInt(btn.dataset.childIdx);
      const pid = btn.dataset.placementId;
      const enfs = getEnfants(store);
      const enf = enfs[ci];
      if (!enf) return;
      const item = (enf.placements || []).find(p => p.id === pid);
      if (item) confirmModal(`Supprimer \u00ab ${item.nom || 'ce placement'} \u00bb ?`, '', () => {
        enf.placements = (enf.placements || []).filter(p => p.id !== pid);
        saveEnfants(store, enfs);
        refresh();
      });
    });
  });

  // Actualisation buttons (pencil) on child projection table
  if (enf && idx >= 0) {
    const horizonYears = Number(enf.horizonYears) || 20;
    const snapshots = computeChildProjection(enf, horizonYears, store);
    document.querySelectorAll('.btn-actualiser-child').forEach(btn => {
      if (autourDeLaFin(parseInt(btn.dataset.year))) { btn.style.opacity = '1'; btn.style.color = '#947A36'; }
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const year = parseInt(btn.dataset.year);
        openChildActualisationModal(store, navigate, year, [...lignesPasseesEnfant(enf, store), ...snapshots], idx);
      });
    });
  }
}
