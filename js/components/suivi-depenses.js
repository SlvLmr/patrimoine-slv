import { formatCurrencyCents, formatDate, openModal, inputField, selectField, getFormData, confirmModal, promptModal, showToast, showModalError } from '../utils.js?v=20270101e';
import { placementsAvecValoLive } from './portefeuille-live.js?v=20270101e';
import { figerSiBesoin } from '../plan.js?v=20270101e';
import { bilanBucketsArchive, anneesAvecBilan, reglesClassement } from '../bilan.js?v=20270101e';
import { ouvrirBilanAnnee } from './bilan-annee.js?v=20270101e';
import { moisComptable, investiVu, enregistrerMois, oublierMois, pourUnEnfant } from '../temps-gagne.js?v=20270101e';
import { ouvrirFeuille } from './temps-gagne.js?v=20270101e';
import { pastilleAchat, champLien, lireLien, ouvrirAchat, proposerRetrait } from './achat-dca.js?v=20270101e';
import { champPourQui, appliquerPourQui, affectationPourQui, brancherPourQui, pastillePourQui } from '../pour-qui.js?v=20270101e';

const DEFAULT_CATEGORIES = [
  'Alimentation', 'Achats divers', 'Santé', 'Vêtements',
  'Loisirs - Plaisirs', 'Petits travaux', 'Virement', 'NDF', 'Investissement', 'Autre - Imprévu'
];

const DEFAULT_CATEGORIES_REVENUS = [
  'Salaire', 'Prime', 'Apport', 'Dividendes',
  'Remboursement', 'Vente', 'Autre'
];

// User-editable categories (stored in customCategories.{depenses,revenus})
function getCategories(store, type) {
  const cc = store.get('customCategories') || {};
  const list = cc[type];
  if (Array.isArray(list) && list.length > 0) return list;
  return type === 'revenus' ? DEFAULT_CATEGORIES_REVENUS : DEFAULT_CATEGORIES;
}

function saveCategories(store, type, list) {
  const cc = store.get('customCategories') || {};
  cc[type] = list;
  store.set('customCategories', cc);
}

const BANK_ICON_SVG = `<path stroke-linecap="round" stroke-linejoin="round" d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0012 9.75c-2.551 0-5.056.2-7.5.582V21"/>`;
const bankIconSvg = (couleur) => `<svg class="w-7 h-7" style="color:${couleur}" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">${BANK_ICON_SVG}</svg>`;
const BANK_ICON_DEFAUTS = { cic: '#34d399', tr: '#ffffff' };
const bankIconCouleur = (store, key) => ((store.get('bankIconColors') || {})[key]) || BANK_ICON_DEFAUTS[key] || '#f472b6';
const PICTO_PRESETS = ['#34d399', '#22d3ee', '#60a5fa', '#a78bfa', '#f472b6', '#fb7185', '#f59e0b', '#facc15', '#ffffff', '#9ca3af'];
// Ordre d'affichage des cartes banque ('tr', 'cic', ids des banques extra) ;
// les banques absentes de la préférence sont ajoutées à la suite
function ordreCartesBanques(store) {
  const noms = store.getBankNames();
  const defauts = ['tr', 'cic', ...((noms.extra || []).map(b => b.id))];
  const sauve = store.get('bankCardOrder') || [];
  const ordre = sauve.filter(k => defauts.includes(k));
  defauts.forEach(k => { if (!ordre.includes(k)) ordre.push(k); });
  return ordre;
}
const flechesBanque = (key) => `
              <button data-bank-move="${key}::-1" class="text-gray-600 hover:text-accent-blue transition px-0.5 flex-shrink-0 leading-none" title="Déplacer à gauche">‹</button>
              <button data-bank-move="${key}::1" class="text-gray-600 hover:text-accent-blue transition px-0.5 flex-shrink-0 leading-none" title="Déplacer à droite">›</button>`;
const PENCIL_ICON = `<svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>`;

const AFFECTATIONS = [
  { value: 'depense',        label: 'Dépense',       border: 'border-red-500',     bg: 'bg-red-500/10',        text: 'text-red-400',     ring: 'focus:ring-red-500/40',     radio: 'text-red-500' },
  { value: 'investissement',  label: 'Invest.',       border: 'border-blue-500',    bg: 'bg-blue-500/10',       text: 'text-blue-400',    ring: 'focus:ring-blue-500/40',    radio: 'text-blue-500' },
  { value: 'virement',        label: 'Virement',      border: 'border-amber-500',   bg: 'bg-amber-500/10',      text: 'text-amber-400',   ring: 'focus:ring-amber-500/40',   radio: 'text-amber-500' },
  { value: 'ndf',             label: 'NDF',           border: 'border-purple-500',  bg: 'bg-purple-500/10',     text: 'text-purple-400',  ring: 'focus:ring-purple-500/40',  radio: 'text-purple-500' },
  { value: 'autre',           label: 'Autre',         border: 'border-gray-500',    bg: 'bg-gray-500/10',       text: 'text-gray-400',    ring: 'focus:ring-gray-500/40',    radio: 'text-gray-500' },
  { value: 'revenu',          label: 'Revenu',        border: 'border-emerald-500', bg: 'bg-emerald-500/10',    text: 'text-emerald-400', ring: 'focus:ring-emerald-500/40', radio: 'text-emerald-500' },
];

function affectationField(currentValue) {
  return `
    <div class="mb-3">
      <label class="block text-xs font-medium text-gray-300 mb-1">Affectation</label>
      <div class="flex gap-1.5">
        ${AFFECTATIONS.map(a => `
          <label class="flex items-center gap-1 cursor-pointer px-2 py-1 rounded-md border border-dark-400/50 bg-dark-800 hover:${a.border}/40 transition has-[:checked]:${a.border} has-[:checked]:${a.bg}">
            <input type="radio" name="affectation" value="${a.value}" ${a.value === currentValue ? 'checked' : ''} class="w-3 h-3 ${a.radio} bg-dark-800 border-dark-400 ${a.ring}">
            <span class="text-[11px] font-medium ${a.text}">${a.label}</span>
          </label>
        `).join('')}
      </div>
    </div>`;
}

// ---- Saveback Trade Republic : 1 % des dépenses CB sur TR, plafonné/mois, OFFERT (jamais déduit du solde) ----
const SAVEBACK_TAUX = 0.01;
const SAVEBACK_PLAFOND_MOIS = 15;

const MOYENS_PAIEMENT = [
  { value: 'cb', label: '💳 CB' },
  { value: 'prelevement', label: '🏦 Prélèvement' },
  { value: 'cheque', label: '🖋 Chèque' },
  { value: 'virement', label: '↔ Virement' },
  { value: 'investissement', label: '📈 Investissement' },
];

// Crédits Saveback / Round-up d'une ligne récurrente cochée (mémorisés dans trRecurringConfirmed[mois].sbCredits)
function crediterLigneRecurrente(store, month, id, item) {
  if (!item || item.paiement !== 'cb') return;
  const sb = crediterSaveback(store, item.montant);
  const ru = crediterRoundup(store, item.montant);
  if (sb > 0 || ru > 0) { month.sbCredits = month.sbCredits || {}; month.sbCredits[id] = { sb, ru }; }
}

function annulerLigneRecurrente(store, month, id) {
  const cr = month?.sbCredits?.[id];
  if (!cr) return;
  annulerSaveback(store, cr.sb);
  annulerRoundup(store, cr.ru);
  delete month.sbCredits[id];
}

function paiementFieldHtml(selected = 'cb') {
  return `
  <div class="mb-4">
    <label class="block text-sm font-medium text-gray-300 mb-1.5">Moyen de paiement</label>
    <div class="flex gap-2 flex-wrap">
      ${MOYENS_PAIEMENT.map(m => `
        <label class="flex items-center gap-1.5 cursor-pointer px-2.5 py-1.5 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-accent-blue/40 transition has-[:checked]:border-accent-blue has-[:checked]:bg-accent-blue/10">
          <input type="radio" name="paiement" value="${m.value}" ${m.value === selected ? 'checked' : ''} class="w-3.5 h-3.5 text-accent-blue bg-dark-800 border-dark-400 focus:ring-accent-blue/40">
          <span class="text-xs text-gray-200">${m.label}</span>
        </label>`).join('')}
    </div>
  </div>`;
}

// ---- Changements programmés « à partir du mois prochain » sur les lignes récurrentes ----
// Le mois en cours reste intact : le nouveau montant (ou la suppression) est
// appliqué par la clôture ; la déclôture restaure l'état d'avant clôture.
function prochainFieldHtml(item) {
  if (!item) return '';
  const a = item.prochainMontant;
  return `
  <div class="rounded-lg bg-cyan-500/5 border border-cyan-500/15 p-3 mb-4">
    <p class="text-[11px] text-cyan-300/90 font-semibold mb-1">À partir du mois prochain</p>
    <p class="text-[10px] text-gray-500 mb-2">Le mois en cours ne bouge pas : le changement s'applique à la clôture (prêt soldé, nouveau loyer, hausse d'abonnement…).</p>
    ${inputField('prochainMontant', 'Nouveau montant (€) — laisser vide si inchangé', a !== undefined && a !== null ? a : '', 'number', 'step="0.01"')}
    <div class="flex items-center gap-2">
      <input type="checkbox" id="field-supprimerProchain" ${item.supprimerProchain ? 'checked' : ''} class="w-4 h-4 rounded bg-dark-800 border-dark-400/50 text-red-500 focus:ring-red-500/40">
      <label for="field-supprimerProchain" class="text-xs text-gray-300">Supprimer cette ligne à partir du mois prochain</label>
    </div>
  </div>`;
}

function lireProchainDepuisModal(item) {
  const v = document.getElementById('field-prochainMontant')?.value;
  if (v !== undefined && v !== null && v !== '') item.prochainMontant = Number(v) || 0;
  else delete item.prochainMontant;
  if (document.getElementById('field-supprimerProchain')?.checked) item.supprimerProchain = true;
  else delete item.supprimerProchain;
}

function badgeProchain(item) {
  if (item.supprimerProchain) return ' <span class="text-[9px] text-red-400/90 whitespace-nowrap" title="Supprimée à partir du mois prochain">■ dernier mois</span>';
  if (item.prochainMontant !== undefined && item.prochainMontant !== null) return ` <span class="text-[9px] text-cyan-300/90 whitespace-nowrap" title="Nouveau montant à partir du mois prochain">→ ${formatCurrencyCents(Number(item.prochainMontant) || 0)}</span>`;
  return '';
}

function appliquerChangementsProgrammes(liste) {
  return (liste || []).filter(l => !l.supprimerProchain).map(l => {
    if (l.prochainMontant === undefined || l.prochainMontant === null) return l;
    const n = { ...l, montant: Number(l.prochainMontant) || 0 };
    delete n.prochainMontant;
    return n;
  });
}

const savebackEligible = (paiement, compte, trName) => paiement === 'cb' && compte === trName;

// Crédite le Saveback pour une dépense CB sur Trade Republic ; retourne le montant réellement crédité (plafond respecté)
function crediterSaveback(store, montantDepense) {
  const trF = store.get('trFeatures') || {};
  const actuel = Number(trF.saveback) || 0;
  const brut = Math.round((Number(montantDepense) || 0) * SAVEBACK_TAUX * 100) / 100;
  const credit = Math.round(Math.min(brut, Math.max(0, SAVEBACK_PLAFOND_MOIS - actuel)) * 100) / 100;
  if (credit <= 0) return 0;
  trF.saveback = Math.round((actuel + credit) * 100) / 100;
  store.set('trFeatures', trF);
  return credit;
}

// Annule un crédit Saveback (suppression ou modification d'une dépense CB)
function annulerSaveback(store, credit) {
  if (!(Number(credit) > 0)) return;
  const trF = store.get('trFeatures') || {};
  trF.saveback = Math.max(0, Math.round(((Number(trF.saveback) || 0) - Number(credit)) * 100) / 100);
  store.set('trFeatures', trF);
}

// ---- Round-up Trade Republic : complément à l'euro supérieur sur les dépenses CB, boosté, DÉBITÉ du solde ----
const ROUNDUP_BOOSTS = [1, 2, 3, 4, 5, 10];

// 1,50 € → 0,50 € ; subtilité : une dépense « ronde » (10 €) investit quand même 1 €. Le tout × boost.
function calcRoundup(montant, boost) {
  const cents = Math.round((Number(montant) || 0) * 100);
  if (cents <= 0) return 0;
  const reste = cents % 100 === 0 ? 100 : 100 - (cents % 100);
  return Math.round(reste * (Number(boost) || 1)) / 100;
}

function crediterRoundup(store, montantDepense) {
  const trF = store.get('trFeatures') || {};
  if (trF.roundupActif === false) return 0;
  const credit = calcRoundup(montantDepense, trF.roundupBoost);
  if (credit <= 0) return 0;
  trF.roundup = Math.round(((Number(trF.roundup) || 0) + credit) * 100) / 100;
  store.set('trFeatures', trF);
  return credit;
}

function annulerRoundup(store, credit) {
  if (!(Number(credit) > 0)) return;
  const trF = store.get('trFeatures') || {};
  trF.roundup = Math.max(0, Math.round(((Number(trF.roundup) || 0) - Number(credit)) * 100) / 100);
  store.set('trFeatures', trF);
}

function getCurrentAffectation(item) {
  if (item.type === 'revenu') return 'revenu';
  const cat = (item.categorie || '').toLowerCase();
  if (cat === 'investissement') return 'investissement';
  if (cat === 'virement') return 'virement';
  if (cat === 'ndf') return 'ndf';
  if (cat === 'autre') return 'autre';
  return 'depense';
}

// Catégorie select + inline manager (add/rename/delete), type = 'depenses' | 'revenus'
function categorieFieldHtml(store, type, selected = '') {
  let cats = getCategories(store, type);
  // Keep the current value visible even if it was removed from the list
  if (selected && !cats.includes(selected)) cats = [selected, ...cats];
  return `
    <div class="mb-4" data-cat-field="${type}">
      <div class="flex items-center justify-between mb-1.5">
        <label for="field-categorie" class="block text-sm font-medium text-gray-300">Catégorie</label>
        <button type="button" data-cat-manage class="text-[11px] text-gray-500 hover:text-accent-blue transition">✎ Gérer</button>
      </div>
      <select name="categorie" id="field-categorie"
        class="w-full px-3 py-2.5 bg-dark-800 border border-dark-400/50 rounded-lg text-gray-200
        focus:ring-2 focus:ring-accent-blue/40 focus:border-accent-blue/40 transition">
        ${cats.map(c => `<option value="${c}" ${c === selected ? 'selected' : ''}>${c}</option>`).join('')}
      </select>
      <div data-cat-panel class="hidden mt-2 p-2.5 bg-dark-800/60 border border-dark-400/30 rounded-lg">
        <div data-cat-list class="space-y-1 mb-2"></div>
        <div class="flex gap-1.5">
          <input type="text" data-cat-new placeholder="Nouvelle catégorie" class="flex-1 px-2 py-1 bg-dark-900 border border-dark-400/40 rounded text-xs text-gray-200 focus:ring-1 focus:ring-accent-blue/40">
          <button type="button" data-cat-add class="px-2.5 py-1 bg-accent-blue/20 text-accent-blue text-xs rounded hover:bg-accent-blue/30 transition">Ajouter</button>
        </div>
      </div>
    </div>`;
}

function wireCategoryManager(modal, store, type) {
  const field = modal.querySelector(`[data-cat-field="${type}"]`);
  if (!field) return;
  const select = field.querySelector('select[name="categorie"]');
  const panel = field.querySelector('[data-cat-panel]');
  const listEl = field.querySelector('[data-cat-list]');
  const newInput = field.querySelector('[data-cat-new]');

  const rebuildSelect = () => {
    const current = select.value;
    const cats = getCategories(store, type);
    select.innerHTML = cats.map(c => `<option value="${c}">${c}</option>`).join('');
    if (cats.includes(current)) select.value = current;
  };

  const rebuildList = () => {
    const cats = getCategories(store, type);
    listEl.innerHTML = cats.map((c, i) => `
      <div class="flex items-center gap-1.5">
        <span class="flex-1 text-xs text-gray-300 truncate">${c}</span>
        <button type="button" data-cat-rename="${i}" class="text-gray-500 hover:text-accent-blue text-[11px] px-1 transition" title="Renommer">✎</button>
        <button type="button" data-cat-del="${i}" class="text-gray-500 hover:text-accent-red text-[11px] px-1 transition" title="Supprimer">✕</button>
      </div>`).join('');
    listEl.querySelectorAll('[data-cat-rename]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cats = [...getCategories(store, type)];
        const idx = Number(btn.dataset.catRename);
        const oldName = cats[idx];
        promptModal('Renommer la catégorie', oldName, (newName) => {
          if (newName === oldName) return;
          cats[idx] = newName;
          saveCategories(store, type, cats);
          // Update current-month operations using the old name
          const opsKey = type === 'revenus' ? 'suiviRevenus' : 'suiviDepenses';
          const ops = store.get(opsKey) || [];
          let touched = false;
          ops.forEach(op => { if (op.categorie === oldName) { op.categorie = newName; touched = true; } });
          if (touched) store.set(opsKey, ops);
          rebuildSelect(); rebuildList();
        });
      });
    });
    listEl.querySelectorAll('[data-cat-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cats = [...getCategories(store, type)];
        const idx = Number(btn.dataset.catDel);
        if (cats.length <= 1) { showToast('Il faut garder au moins une catégorie.', 'warning', 4000); return; }
        confirmModal(`Supprimer la catégorie « ${cats[idx]} » ?`, 'Les opérations existantes la conservent.', () => {
          cats.splice(idx, 1);
          saveCategories(store, type, cats);
          rebuildSelect(); rebuildList();
        });
      });
    });
  };

  field.querySelector('[data-cat-manage]')?.addEventListener('click', () => {
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) rebuildList();
  });

  field.querySelector('[data-cat-add]')?.addEventListener('click', () => {
    const name = (newInput.value || '').trim();
    if (!name) return;
    const cats = [...getCategories(store, type)];
    if (cats.includes(name)) { showToast('Cette catégorie existe déjà.', 'warning', 4000); return; }
    cats.push(name);
    saveCategories(store, type, cats);
    newInput.value = '';
    rebuildSelect(); rebuildList();
    select.value = name;
  });
  newInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); field.querySelector('[data-cat-add]')?.click(); }
  });
}

function getToday() {
  return new Date().toISOString().slice(0, 10);
}

// Référence au store, posée par render()/mount(), pour calculer le mois de travail effectif
let _activeStore = null;

// Mois de travail effectif : si le mois calendaire est déjà clôturé (clôture anticipée le 29 par ex.),
// on travaille sur le mois suivant — les coches repartent à zéro sur une clé vierge, sans double comptage.
function getCurrentMonthKey() {
  const now = new Date();
  let d = new Date(now.getFullYear(), now.getMonth(), 1);
  let key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const archives = _activeStore?.get('archiveDepenses') || [];
  let garde = 0;
  while (archives.some(a => a.mois === key) && garde < 24) {
    d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    garde++;
  }
  return key;
}

// Mois précédent relatif au mois de travail effectif (et non au calendrier)
function getPreviousMonthKey() {
  const [y, m] = getCurrentMonthKey().split('-').map(Number);
  const prev = new Date(y, m - 2, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

function bilanHeaderHtml(a, prev) {
  const regles = reglesClassement(_activeStore);
  const b = bilanBucketsArchive(a, regles);
  if (!b) return '';
  const bp = bilanBucketsArchive(prev, regles);
  const prevLabel = prev ? new Date(prev.mois + '-01').toLocaleDateString('fr-FR', { month: 'long' }) : '';
  const fmt = formatCurrencyCents;
  const fleche = (d, bon) => `<span class="${bon ? 'text-emerald-400' : 'text-red-400'}">${d > 0 ? '▲' : '▼'}</span>`;
  // Delta vs mois précédent : le sens « bon/mauvais » dépend de la grandeur
  const delta = (cur, old, bienQuandMonte) => {
    if (!bp || old === undefined || old === null) return '';
    const d = cur - old;
    if (Math.abs(d) < 0.01) return `<span class="text-[9px] text-gray-600">= ${prevLabel}</span>`;
    const bon = d > 0 ? bienQuandMonte : !bienQuandMonte;
    return `<span class="text-[9px] ${bon ? 'text-emerald-400/90' : 'text-red-400/90'}">${fleche(d, bon)} ${fmt(Math.abs(d))} vs ${prevLabel}</span>`;
  };

  // ── Jauge circulaire du taux d'épargne ──
  const tauxOk = b.taux !== null;
  const tauxCouleur = !tauxOk ? '#6b7280' : b.taux >= 20 ? '#34d399' : b.taux >= 0 ? '#fbbf24' : '#f87171';
  const C = 2 * Math.PI * 40;
  const frac = tauxOk ? Math.max(0, Math.min(1, b.taux / 100)) : 0;
  const deltaTaux = (bp && bp.taux !== null && tauxOk && Math.abs(b.taux - bp.taux) >= 0.5)
    ? `<span class="text-[9px] ${b.taux > bp.taux ? 'text-emerald-400/90' : 'text-red-400/90'}">${fleche(b.taux - bp.taux, b.taux > bp.taux)} ${Math.abs(Math.round(b.taux - bp.taux))} pts vs ${prevLabel}</span>`
    : '';
  const jauge = `
    <div class="rounded-xl bg-dark-800/50 border border-dark-400/20 p-4 flex items-center gap-4">
      <div class="relative w-24 h-24 flex-shrink-0">
        <svg viewBox="0 0 100 100" class="w-24 h-24 -rotate-90">
          <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(82,82,94,0.3)" stroke-width="9"/>
          <circle cx="50" cy="50" r="40" fill="none" stroke="${tauxCouleur}" stroke-width="9" stroke-linecap="round"
            stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - frac)).toFixed(1)}"/>
        </svg>
        <div class="absolute inset-0 flex flex-col items-center justify-center">
          <span class="text-xl font-extrabold leading-none" style="color:${tauxCouleur}">${tauxOk ? Math.round(b.taux) + '%' : '—'}</span>
        </div>
      </div>
      <div class="min-w-0">
        <p class="text-[9px] uppercase tracking-wider text-gray-600">Taux d'épargne</p>
        <p class="text-sm text-gray-300 mt-0.5">Reste <span class="font-bold text-gray-100">${fmt(b.reste)}</span></p>
        <p class="text-[10px] text-gray-500 leading-snug">sur ${fmt(b.revenus)} de revenus</p>
        ${deltaTaux ? `<p class="mt-1">${deltaTaux}</p>` : ''}
      </div>
    </div>`;

  // ── Barre de flux : où va chaque euro de revenu ──
  const cash = b.revenus - b.depenses - b.investi;
  const totalFlux = Math.max(b.revenus, b.depenses + b.investi, 1);
  const seg = (v) => Math.max(0, (v / totalFlux) * 100);
  const segDep = seg(b.depenses), segInv = seg(b.investi), segCash = seg(cash);
  const puce = (couleur, titre, valeur, sous) => `
    <div class="flex items-start gap-1.5 min-w-0">
      <span class="w-2.5 h-2.5 rounded-sm mt-0.5 flex-shrink-0" style="background:${couleur}"></span>
      <div class="min-w-0">
        <p class="text-[9px] uppercase tracking-wider text-gray-600 leading-none">${titre}</p>
        <p class="text-sm font-bold text-gray-100 leading-tight mt-0.5">${valeur}</p>
        ${sous ? `<p class="leading-none mt-0.5">${sous}</p>` : ''}
      </div>
    </div>`;
  const flux = `
    <div class="rounded-xl bg-dark-800/50 border border-dark-400/20 p-4 lg:col-span-2 flex flex-col justify-between gap-3">
      <div class="flex items-baseline justify-between gap-3">
        <p class="text-[9px] uppercase tracking-wider text-gray-600">Chaque euro de revenu ce mois-ci</p>
        <p class="text-sm font-bold text-emerald-400 whitespace-nowrap">${fmt(b.revenus)} ${delta(b.revenus, bp?.revenus, true)}</p>
      </div>
      <div class="flex h-5 rounded-lg overflow-hidden bg-dark-600/40">
        ${segDep > 0 ? `<div style="width:${segDep}%;background:linear-gradient(180deg,#fb7185,#ef4444)" title="Dépenses ${fmt(b.depenses)}"></div>` : ''}
        ${segInv > 0 ? `<div style="width:${segInv}%;background:linear-gradient(180deg,#60a5fa,#3b82f6)" title="Investi ${fmt(b.investi)}"></div>` : ''}
        ${segCash > 0 ? `<div style="width:${segCash}%;background:linear-gradient(180deg,#34d399,#10b981)" title="Cash conservé ${fmt(cash)}"></div>` : ''}
      </div>
      <div class="grid grid-cols-3 gap-2">
        ${puce('#ef4444', 'Dépensé', fmt(b.depenses), delta(b.depenses, bp?.depenses, false))}
        ${puce('#3b82f6', 'Investi', fmt(b.investi), delta(b.investi, bp?.investi, true))}
        ${puce('#10b981', 'Cash conservé', fmt(Math.max(0, cash)), cash < 0 ? `<span class="text-[9px] text-amber-400/90">investi ${fmt(-cash)} pris sur l'épargne</span>` : '')}
      </div>
    </div>`;

  // ── Catégories : barres colorées avec part des dépenses ──
  const PALETTE_CATS = ['#f87171', '#fb923c', '#fbbf24', '#a78bfa', '#60a5fa', '#34d399'];
  const top = Object.entries(b.cats).sort((x, y) => y[1] - x[1]).slice(0, 6);
  const maxV = top.length ? top[0][1] : 1;
  const barres = top.map(([c, v], i) => {
    const part = b.depenses > 0 ? Math.round((v / b.depenses) * 100) : 0;
    let deltaTxt = '';
    if (bp && bp.cats[c] > 0) {
      const p = ((v - bp.cats[c]) / bp.cats[c]) * 100;
      if (Math.abs(p) >= 1) deltaTxt = `<span class="${p > 0 ? 'text-red-400/90' : 'text-emerald-400/90'}">${p > 0 ? '▲ +' : '▼ '}${Math.round(p)} %</span>`;
    }
    return `
    <div class="flex items-center gap-2.5">
      <span class="w-28 flex-shrink-0 text-[11px] text-gray-300 truncate" title="${String(c).replace(/"/g, '&quot;')}">${c}</span>
      <div class="flex-1 h-3.5 rounded-full bg-dark-600/50 overflow-hidden">
        <div class="h-full rounded-full flex items-center" style="width:${Math.max(3, (v / maxV) * 100)}%;background:linear-gradient(90deg,${PALETTE_CATS[i % PALETTE_CATS.length]}88,${PALETTE_CATS[i % PALETTE_CATS.length]})">
          <span class="text-[8px] font-bold text-dark-900/80 pl-1.5 whitespace-nowrap">${part >= 8 ? part + ' %' : ''}</span>
        </div>
      </div>
      <span class="w-20 text-right text-[11px] font-semibold text-gray-200 whitespace-nowrap">${fmt(v)}</span>
      <span class="w-14 text-right text-[9px] whitespace-nowrap">${deltaTxt}</span>
    </div>`;
  }).join('');

  // ── Pastilles micro-invest ──
  const meta = a.meta || {};
  const pastillesMicro = [
    Number(meta.trSaveback) ? `<span class="inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-300">🪙 Saveback <b>${fmt(meta.trSaveback)}</b></span>` : '',
    Number(meta.trRoundup) ? `<span class="inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded-full bg-red-500/10 border border-red-500/25 text-red-300">🔄 Round-up <b>${fmt(meta.trRoundup)}</b></span>` : '',
    Number(meta.trInterets) ? `<span class="inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">💰 Intérêts <b>${fmt(meta.trInterets)}</b></span>` : '',
  ].filter(Boolean).join(' ');

  return `
    <div class="mb-5 space-y-3">
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
        ${jauge}
        ${flux}
      </div>
      ${top.length > 0 ? `
      <div class="rounded-xl bg-dark-800/50 border border-dark-400/20 p-4">
        <p class="text-[10px] text-gray-600 uppercase tracking-widest font-semibold mb-2.5">Où est parti l'argent</p>
        <div class="space-y-1.5">${barres}</div>
      </div>` : ''}
      ${pastillesMicro ? `<div class="flex flex-wrap gap-1.5">${pastillesMicro}</div>` : ''}
      <p class="text-[9px] text-gray-600">Hors virements internes entre tes comptes. Investi = DCA confirmés + opérations d'investissement + livrets + Saveback + Round-up.</p>
    </div>`;
}

// Ouvre automatiquement le bilan du mois qui vient d'être clôturé (posé par la clôture, lu par mount)
let _bilanApresCloture = null;

const POCKET_COLORS = [
  { name: 'gray',    bg: 'bg-dark-600/40',       border: 'border-dark-400/20',     text: 'text-gray-400',    dot: '#9ca3af' },
  { name: 'blue',    bg: 'bg-blue-500/10',       border: 'border-blue-500/20',     text: 'text-blue-400',    dot: '#60a5fa' },
  { name: 'emerald', bg: 'bg-emerald-500/10',    border: 'border-emerald-500/20',  text: 'text-emerald-400', dot: '#34d399' },
  { name: 'amber',   bg: 'bg-amber-500/10',      border: 'border-amber-500/20',    text: 'text-amber-400',   dot: '#fbbf24' },
  { name: 'red',     bg: 'bg-red-500/10',        border: 'border-red-500/20',      text: 'text-red-400',     dot: '#f87171' },
  { name: 'purple',  bg: 'bg-purple-500/10',     border: 'border-purple-500/20',   text: 'text-purple-400',  dot: '#c084fc' },
  { name: 'orange',  bg: 'bg-orange-500/10',     border: 'border-orange-500/20',   text: 'text-orange-400',  dot: '#fb923c' },
  { name: 'cyan',    bg: 'bg-cyan-500/10',       border: 'border-cyan-500/20',     text: 'text-cyan-400',    dot: '#22d3ee' },
  { name: 'pink',    bg: 'bg-pink-500/10',       border: 'border-pink-500/20',     text: 'text-pink-400',    dot: '#f472b6' },
  { name: 'yellow',  bg: 'bg-yellow-500/10',     border: 'border-yellow-500/20',   text: 'text-yellow-400',  dot: '#facc15' },
];

function getPocketColor(name) {
  return POCKET_COLORS.find(c => c.name === name) || POCKET_COLORS[0];
}

function colorPickerHtml(label, fieldName, selected) {
  return `<div class="mb-3">
    <label class="block text-xs font-medium text-gray-300 mb-1.5">${label}</label>
    <div class="flex gap-2 flex-wrap">
      ${POCKET_COLORS.map(c => `
        <label class="cursor-pointer">
          <input type="radio" name="${fieldName}" value="${c.name}" ${c.name === selected ? 'checked' : ''} class="sr-only peer">
          <div class="w-6 h-6 rounded-full border-2 peer-checked:border-white border-transparent transition" style="background:${c.dot}"></div>
        </label>
      `).join('')}
    </div>
  </div>`;
}

function obligatoireCheckboxHtml(checked) {
  return `<div class="mb-3 flex items-center gap-2"><input type="checkbox" name="obligatoire" id="field-obligatoire" ${checked ? 'checked' : ''} class="w-4 h-4 rounded bg-dark-800 border-dark-400/50 text-amber-500 focus:ring-amber-500/40"><label for="field-obligatoire" class="text-xs text-gray-300">Inclure dans le solde obligatoire</label></div>`;
}

function getBankPockets(store, bankNames, bankName) {
  const pockets = [];
  const allPockets = store.get('budgetPockets') || {};
  const labels = store.get('customLabels') || {};
  const extraBanks = bankNames.extra || [];

  if (bankName === bankNames.primary) {
    const soldeObligatoire = store.get('soldeObligatoire') || {};
    if ('cic' in soldeObligatoire) {
      pockets.push({ id: 'oblig-cic', label: labels.soldeObligatoire_cic || 'Solde obligatoire' });
    }
    (allPockets.cic || []).forEach(p => pockets.push({ id: p.id, label: p.label }));
  } else if (bankName === bankNames.secondary) {
    const parametres = store.get('parametres') || {};
    const restantInvest = store.get('restantInvestissement') || {};
    const restantPEA = store.get('restantPEA') || {};
    if ('budgetQuotidien' in parametres) pockets.push({ id: 'quotidien', label: labels.enveloppeQuotidien || 'Pocket Quotidien' });
    if ('budgetNDF' in parametres) pockets.push({ id: 'ndf', label: labels.aRecupererNDF || 'Pocket NDF' });
    if ('tr' in restantPEA) pockets.push({ id: 'pea', label: labels.restantPEA || 'Pocket PEA' });
    if ('tr' in restantInvest) pockets.push({ id: 'invest', label: labels.restantInvestissement || 'Pocket Invest' });
    (allPockets.tr || []).forEach(p => pockets.push({ id: p.id, label: p.label }));
  } else {
    const bank = extraBanks.find(b => b.name === bankName);
    if (bank) {
      const soldeObligatoire = store.get('soldeObligatoire') || {};
      if (bank.id in soldeObligatoire) {
        pockets.push({ id: `oblig-${bank.id}`, label: labels[`soldeObligatoire_${bank.id}`] || 'Solde obligatoire' });
      }
      (allPockets[bank.id] || []).forEach(p => pockets.push({ id: p.id, label: p.label }));
    }
  }
  // Solde actuel de chaque pocket, pour l'afficher dans les selecteurs
  return pockets.map(p => ({ ...p, solde: soldePocket(store, bankNames, bankName, p.id) }));
}

// Libelle d'option de selecteur : « Pocket Enfants · 91,55 € »
function optionPocket(p) {
  return `${p.label}${p.solde != null ? ` · ${formatCurrencyCents(p.solde)}` : ''}`;
}

function deductFromPocket(store, bankNames, bankName, pocketId, amount) {
  if (!pocketId || pocketId === 'aucun') return;
  const amt = Number(amount) || 0;
  if (amt === 0) return;

  if (bankName === bankNames.primary) {
    if (pocketId === 'oblig-cic') {
      const oblig = store.get('soldeObligatoire') || {};
      oblig.cic = (Number(oblig.cic) || 0) - amt;
      store.set('soldeObligatoire', oblig);
    } else {
      const ap = store.get('budgetPockets') || {};
      const p = (ap.cic || []).find(x => x.id === pocketId);
      if (p) { p.amount = (Number(p.amount) || 0) - amt; store.set('budgetPockets', ap); }
    }
  } else if (bankName === bankNames.secondary) {
    if (pocketId === 'quotidien') {
      const params = store.get('parametres') || {};
      params.budgetQuotidien = (Number(params.budgetQuotidien) || 0) - amt;
      store.set('parametres', params);
    } else if (pocketId === 'ndf') {
      const params = store.get('parametres') || {};
      params.budgetNDF = (Number(params.budgetNDF) || 0) - amt;
      store.set('parametres', params);
    } else if (pocketId === 'pea') {
      const pea = store.get('restantPEA') || {};
      pea.tr = (Number(pea.tr) || 0) - amt;
      store.set('restantPEA', pea);
    } else if (pocketId === 'invest') {
      const inv = store.get('restantInvestissement') || {};
      inv.tr = (Number(inv.tr) || 0) - amt;
      store.set('restantInvestissement', inv);
    } else {
      const ap = store.get('budgetPockets') || {};
      const p = (ap.tr || []).find(x => x.id === pocketId);
      if (p) { p.amount = (Number(p.amount) || 0) - amt; store.set('budgetPockets', ap); }
    }
  } else {
    const bank = (bankNames.extra || []).find(b => b.name === bankName);
    if (!bank) return;
    if (pocketId === `oblig-${bank.id}`) {
      const oblig = store.get('soldeObligatoire') || {};
      oblig[bank.id] = (Number(oblig[bank.id]) || 0) - amt;
      store.set('soldeObligatoire', oblig);
    } else {
      const ap = store.get('budgetPockets') || {};
      const p = (ap[bank.id] || []).find(x => x.id === pocketId);
      if (p) { p.amount = (Number(p.amount) || 0) - amt; store.set('budgetPockets', ap); }
    }
  }
}

// ---- Repartition d'une operation sur plusieurs pockets ----
// Nouveau format : op.pockets = [{id, montant}] ; l'ancien op.pocket (montant
// total) reste lu tel quel pour les operations existantes.
function pocketsDeOp(op) {
  if (Array.isArray(op.pockets) && op.pockets.length) return op.pockets.filter(p => p.id && p.id !== 'aucun' && Number(p.montant) > 0);
  if (op.pocket && op.pocket !== 'aucun') return [{ id: op.pocket, montant: Number(op.montant) || 0 }];
  return [];
}

function appliquerPocketsOp(store, bankNames, compte, liste, signe = 1) {
  for (const p of liste) deductFromPocket(store, bankNames, compte, p.id, signe * (Number(p.montant) || 0));
}

// Date d'une operation : sur telephone l'annee est masquee (liste du mois en
// cours), la place sert au pocket et au prenom.
function dateCourteMobile(date) {
  const t = String(formatDate(date) || '');
  return /^\d{2}\/\d{2}\/\d{4}$/.test(t) ? `${t.slice(0, 5)}<span class="hidden sm:inline">${t.slice(5)}</span>` : t;
}

// Etiquette affichee a cote d'une operation : nom(s) du/des pockets deduits,
// sinon la categorie.
function etiquetteOp(store, bankNames, op) {
  const ps = pocketsDeOp(op);
  if (ps.length) {
    try {
      const pks = getBankPockets(store, bankNames, op.compte || bankNames.secondary);
      const noms = ps.map(x => { const pk = pks.find(k => k.id === x.id); return pk ? pk.label.replace(/^Pocket\s+/i, '') : ''; }).filter(Boolean);
      if (noms.length) return noms.join(' + ');
    } catch (e) { /* pocket supprime depuis */ }
  }
  return op.categorie || '';
}

// Solde actuel d'un pocket (lecture seule, miroir de deductFromPocket)
function soldePocket(store, bankNames, bankName, pocketId) {
  if (!pocketId || pocketId === 'aucun') return null;
  if (bankName === bankNames.primary) {
    if (pocketId === 'oblig-cic') return Number((store.get('soldeObligatoire') || {}).cic) || 0;
    const p = ((store.get('budgetPockets') || {}).cic || []).find(x => x.id === pocketId);
    return p ? Number(p.amount) || 0 : null;
  }
  if (bankName === bankNames.secondary) {
    const params = store.get('parametres') || {};
    if (pocketId === 'quotidien') return Number(params.budgetQuotidien) || 0;
    if (pocketId === 'ndf') return Number(params.budgetNDF) || 0;
    if (pocketId === 'pea') return Number((store.get('restantPEA') || {}).tr) || 0;
    if (pocketId === 'invest') return Number((store.get('restantInvestissement') || {}).tr) || 0;
    const p = ((store.get('budgetPockets') || {}).tr || []).find(x => x.id === pocketId);
    return p ? Number(p.amount) || 0 : null;
  }
  const bank = (bankNames.extra || []).find(b => b.name === bankName);
  if (!bank) return null;
  if (pocketId === `oblig-${bank.id}`) return Number((store.get('soldeObligatoire') || {})[bank.id]) || 0;
  const p = ((store.get('budgetPockets') || {})[bank.id] || []).find(x => x.id === pocketId);
  return p ? Number(p.amount) || 0 : null;
}

// Avertissement (jamais un refus) : pockets qui passeraient sous zero, ou
// repartition superieure a la depense. A appeler AVANT d'appliquer la deduction.
function avertissementPockets(store, bankNames, compte, liste, montantOp) {
  const parPocket = {};
  for (const p of liste) parPocket[p.id] = (parPocket[p.id] || 0) + (Number(p.montant) || 0);
  const alertes = [];
  const pks = getBankPockets(store, bankNames, compte);
  for (const [id, mt] of Object.entries(parPocket)) {
    const avant = soldePocket(store, bankNames, compte, id);
    if (avant == null) continue;
    const apres = Math.round((avant - mt) * 100) / 100;
    if (apres < 0) {
      const nom = (pks.find(k => k.id === id)?.label || 'Pocket').replace(/^Pocket\s+/i, '');
      alertes.push(`${nom} passe à ${formatCurrencyCents(apres)}`);
    }
  }
  const somme = liste.reduce((s, p) => s + (Number(p.montant) || 0), 0);
  if (montantOp != null && somme - montantOp > 0.004) alertes.push(`répartition (${formatCurrencyCents(somme)}) supérieure à la dépense`);
  return alertes.length ? `Attention, plafond dépassé : ${alertes.join(' · ')}` : '';
}

function pocketSplitZoneHtml() {
  return `
    <div class="mb-4 -mt-2">
      <button type="button" id="pocket-split-toggle" class="text-[11px] font-medium text-accent-blue hover:opacity-70 transition">⇆ Répartir sur plusieurs pockets</button>
      <div id="pocket-split-zone" class="hidden mt-1 rounded-xl border border-dark-400/30 p-3" style="background:rgba(240,238,233,.5)">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs font-semibold text-gray-300">Répartition entre pockets</span>
          <button type="button" id="pocket-split-fermer" class="text-[10px] text-gray-500 hover:text-gray-300 transition">revenir à un seul pocket</button>
        </div>
        <div id="pocket-split-rows" class="space-y-1.5"></div>
        <button type="button" id="pocket-split-add" class="text-[11px] font-semibold text-accent-green hover:opacity-70 transition mt-1.5">+ pocket</button>
        <div id="pocket-split-reste" class="text-[10px] text-gray-500 mt-1.5"></div>
      </div>
    </div>`;
}

function lireSplitPockets(body) {
  const zone = body?.querySelector('#pocket-split-zone');
  if (!zone || zone.classList.contains('hidden')) return null;
  return [...zone.querySelectorAll('[data-split-row]')].map(r => ({
    id: r.querySelector('select').value,
    montant: Math.round((parseFloat(String(r.querySelector('input').value).replace(',', '.')) || 0) * 100) / 100,
  })).filter(p => p.id && p.id !== 'aucun' && p.montant > 0);
}

function wireSplitPockets(store, bankNames, prefill = []) {
  const body = document.getElementById('modal-body');
  const zone = body?.querySelector('#pocket-split-zone');
  const rowsEl = body?.querySelector('#pocket-split-rows');
  const toggle = body?.querySelector('#pocket-split-toggle');
  const single = body?.querySelector('#pocket-selector-wrap');
  if (!zone || !rowsEl || !toggle) return;
  const compteActuel = () => body.querySelector('input[name="compte"]:checked')?.value || bankNames.secondary;
  const optionsHtml = (sel) => '<option value="aucun">— pocket —</option>' + getBankPockets(store, bankNames, compteActuel()).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${optionPocket(p)}</option>`).join('');
  const nombre = (v) => parseFloat(String(v ?? '').replace(',', '.')) || 0;
  const resteCourant = () => {
    const total = nombre(body.querySelector('[name="montant"]')?.value);
    const somme = [...rowsEl.querySelectorAll('[data-split-row] input')].reduce((s, i) => s + nombre(i.value), 0);
    return { total, somme, reste: Math.round((total - somme) * 100) / 100 };
  };
  const majReste = () => {
    const { total, somme, reste } = resteCourant();
    const el = body.querySelector('#pocket-split-reste');
    if (el) el.innerHTML = `Réparti : <b class="text-gray-300">${formatCurrencyCents(somme)}</b> sur ${formatCurrencyCents(total)} — ${reste < 0 ? `<span class="text-red-400 font-semibold">dépassement de ${formatCurrencyCents(-reste)}</span>` : `reste ${formatCurrencyCents(reste)} hors pocket`}`;
  };
  const ajouterRow = (p = {}) => {
    const div = document.createElement('div');
    div.className = 'flex items-center gap-2';
    div.setAttribute('data-split-row', '');
    div.innerHTML = `
      <select class="pocket-split-sel flex-1 min-w-0 px-2 py-2 bg-dark-800 border border-dark-400/50 rounded-lg text-gray-200 text-xs">${optionsHtml(p.id)}</select>
      <input type="text" inputmode="decimal" value="${p.montant ?? ''}" placeholder="€" class="w-20 px-2 py-2 bg-dark-800 border border-dark-400/50 rounded-lg text-gray-200 text-xs text-right">
      <button type="button" class="text-gray-600 hover:text-red-400 transition text-sm px-1 leading-none" data-split-suppr>×</button>`;
    div.querySelector('[data-split-suppr]').addEventListener('click', () => { div.remove(); majReste(); });
    div.querySelector('input').addEventListener('input', majReste);
    rowsEl.appendChild(div);
  };
  const ouvrir = (rows) => {
    zone.classList.remove('hidden');
    toggle.classList.add('hidden');
    single?.classList.add('hidden');
    rowsEl.innerHTML = '';
    (rows && rows.length ? rows : [{}]).forEach(ajouterRow);
    majReste();
  };
  toggle.addEventListener('click', () => {
    const selU = body.querySelector('#pocket-select');
    const montant = nombre(body.querySelector('[name="montant"]')?.value) || '';
    ouvrir([(selU && selU.value !== 'aucun') ? { id: selU.value, montant } : { montant }]);
  });
  body.querySelector('#pocket-split-fermer')?.addEventListener('click', () => {
    zone.classList.add('hidden');
    toggle.classList.remove('hidden');
    single?.classList.remove('hidden');
  });
  // « + pocket » pre-remplit la nouvelle ligne avec la difference restante
  body.querySelector('#pocket-split-add')?.addEventListener('click', () => {
    const { reste } = resteCourant();
    ajouterRow(reste > 0 ? { montant: reste } : {});
    majReste();
  });
  body.querySelector('[name="montant"]')?.addEventListener('input', majReste);
  if (prefill.length) ouvrir(prefill);
}

function pocketSelectHtml(pockets, selected = 'aucun', label = 'Déduire du pocket') {
  const opts = pockets.map(p => `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${optionPocket(p)}</option>`).join('');
  return `
    <div class="mb-4" id="pocket-selector-wrap">
      <label class="block text-sm font-medium text-gray-300 mb-1.5">${label}</label>
      <select name="pocket" id="pocket-select"
        class="w-full px-3 py-2.5 bg-dark-800 border border-dark-400/50 rounded-lg text-gray-200
        focus:ring-2 focus:ring-accent-blue/40 focus:border-accent-blue/40 transition">
        <option value="aucun">Aucun</option>
        ${opts}
      </select>
    </div>`;
}

function setupPocketBankSync(store, bankNames) {
  const radios = document.querySelectorAll('#modal-body input[name="compte"]');
  radios.forEach(r => {
    r.addEventListener('change', () => {
      const pockets = getBankPockets(store, bankNames, r.value);
      const opts = pockets.map(p => `<option value="${p.id}">${optionPocket(p)}</option>`).join('');
      const sel = document.getElementById('pocket-select');
      if (sel) sel.innerHTML = '<option value="aucun">Aucun</option>' + opts;
      // Les selects de la repartition multi-pockets suivent aussi la banque
      document.querySelectorAll('#modal-body .pocket-split-sel').forEach(s => {
        const cur = s.value;
        s.innerHTML = '<option value="aucun">— pocket —</option>' + opts;
        if ([...s.options].some(o => o.value === cur)) s.value = cur;
      });
    });
  });
}

const DEPENSES_MENSUELLES_CIC = [];

// Recurring DCA/Invest expenses for TR (checked=pending, unchecked=debited)
const DCA_MENSUELS_TR = [];

// Recurring revenues for TR (checked=pending, unchecked=credited)
const REVENUS_MENSUELS_TR = [];


// « Reste à prélever » : total des lignes non cochées, et le solde une fois qu'elles
// seront toutes passées (solde omis là où l'argent est réparti en pockets)
function ligneReste(lignes, cochees, solde = null) {
  if (!lignes.length) return '';
  const restantes = lignes.filter(d => !cochees.includes(d.id));
  const reste = restantes.reduce((t, d) => t + (Number(d.montant) || 0), 0), ensuite = solde === null ? null : Math.round((solde - reste) * 100) / 100;
  return `
            <div class="flex items-center justify-between gap-2 px-3 py-0.5" style="background:rgba(185,160,92,.10)" data-reste>
              ${restantes.length ? `
              <span class="text-[11px] text-gray-400 min-w-0">Reste à prélever${ensuite === null ? '' : ` <span class="text-gray-500 whitespace-nowrap">· solde ensuite <b class="font-medium tabular-nums ${ensuite < 0 ? 'text-accent-red' : 'text-gray-400'}">${formatCurrencyCents(ensuite)}</b></span>`}</span>
              <span class="flex items-center gap-2 flex-shrink-0"><span class="text-[11px] font-semibold text-gray-100 tabular-nums whitespace-nowrap">${formatCurrencyCents(reste)}</span><span class="btn-delete text-xs" style="visibility:hidden" aria-hidden="true">✕</span></span>` : '<span class="text-[11px] text-gray-400">Tout est prélevé ✓</span>'}
            </div>`;
}

// Décomposition des soldes par banque, posée au render pour le modal d'audit
let _auditSoldes = null;

export function render(store) {
  _activeStore = store;
  const bankNames = store.getBankNames();
  const extraBanks = bankNames.extra || [];
  const COMPTES = [bankNames.secondary, bankNames.primary, ...extraBanks.map(b => b.name)];
  if (!store.get('suiviDepenses')) store.set('suiviDepenses', []);
  if (!store.get('suiviRevenus')) store.set('suiviRevenus', []);

  // Les migrations historiques de soldeMoisPrecedent sont retirées : elles se
  // rejouaient après chaque clôture (drapeaux perdus) et re-soustrayaient la
  // base des comptes courants. On pose seulement les drapeaux, pour qu'un
  // appareil ayant encore l'ancien code en cache ne les rejoue jamais.
  const _prev = store.get('soldeMoisPrecedent');
  if (_prev && (!_prev._migrated || !_prev._migratedTR)) {
    _prev._migrated = true;
    _prev._migratedTR = true;
    store.set('soldeMoisPrecedent', _prev);
  }
  // Init depenses mensuelles from defaults if not present
  if (!store.get('depensesMensuellesCIC')) {
    store.set('depensesMensuellesCIC', JSON.parse(JSON.stringify(DEPENSES_MENSUELLES_CIC)));
  }
  const depMensuelles = store.get('depensesMensuellesCIC') || [];

  // Init TR recurring DCA & revenues from defaults if not present
  if (!store.get('dcaMensuelsTR')) {
    store.set('dcaMensuelsTR', JSON.parse(JSON.stringify(DCA_MENSUELS_TR)));
  }
  if (!store.get('revenusMensuelsTR')) {
    store.set('revenusMensuelsTR', JSON.parse(JSON.stringify(REVENUS_MENSUELS_TR)));
  }
  const dcaTR = store.get('dcaMensuelsTR') || [];
  const revMensuelsTR = store.get('revenusMensuelsTR') || [];
  const prelevTR = store.get('prelevementsTR') || [];

  // Section names & collapsed state
  const sectionNames = store.get('sectionNames') || {};
  const sectionCollapsed = store.get('sectionCollapsed') || {};
  const secNameDep = sectionNames.depMensuelles || 'Dépenses mensuelles';
  const secNameDca = sectionNames.dcaTR || 'DCA & Investissements';
  const secNameRev = sectionNames.revMensuels || 'Apports mensuels';
  const secNamePrelev = sectionNames.prelevTR || 'Abonnements';
  const secCollDep = !!sectionCollapsed.depMensuelles;
  const secCollDca = !!sectionCollapsed.dcaTR;
  const secCollRev = !!sectionCollapsed.revMensuels;
  const secCollPrelev = !!sectionCollapsed.prelevTR;

  const items = store.get('suiviDepenses') || [];
  const revenus = store.get('suiviRevenus') || [];
  const comptesCourants = store.get('actifs')?.comptesCourants || [
    { id: 'cc-cic', nom: bankNames.primary, solde: 0 },
    { id: 'cc-trade', nom: bankNames.secondary, solde: 0 }
  ];
  const baseSoldeCIC = Number(comptesCourants.find(c => c.id === 'cc-cic')?.solde) || 0;
  const baseSoldeTR = Number(comptesCourants.find(c => c.id === 'cc-trade')?.solde) || 0;

  // Custom labels (per bank)
  const labels = store.get('customLabels') || {};
  const lblSoldeDebutCIC = labels.soldeDebutMois_cic || 'Solde début de mois';
  const lblSoldeDebutTR = labels.soldeDebutMois_tr || 'Solde début de mois';
  const lblSoldeObligCIC = labels.soldeObligatoire_cic || 'Solde obligatoire';
  const lblSoldeObligTR = labels.soldeObligatoire_tr || 'Solde obligatoire';
  const lblNDF = labels.aRecupererNDF || 'Pocket 3';
  const lblEnveloppe = labels.enveloppeQuotidien || 'Pocket 4';
  const lblRestantInvest = labels.restantInvestissement || 'Pocket 1';
  const lblRestantPEA = labels.restantPEA || 'Pocket 2';

  // Solde début de mois
  const soldePrecedent = store.get('soldeMoisPrecedent') || {};
  const soldePrevCIC = Number(soldePrecedent.cic) || 0;
  const soldePrevTR = Number(soldePrecedent.tr) || 0;

  // Solde obligatoire
  const soldeObligatoire = store.get('soldeObligatoire') || {};
  const soldeObligCIC = Number(soldeObligatoire.cic) || 0;
  // soldeObligTR will be computed after restantInvest, restantPEA and NDF values are available

  // Restant pour investissement
  const restantInvest = store.get('restantInvestissement') || {};
  const restantInvestTR = Number(restantInvest.tr) || 0;

  // Restant pour PEA
  const restantPEA = store.get('restantPEA') || {};
  const restantPEATR = Number(restantPEA.tr) || 0;

  // A récupérer NDF = running balance (adjusted by deductFromPocket)
  const paramètres = store.get('parametres') || {};
  const budgetNDF = paramètres.budgetNDF !== undefined ? Number(paramètres.budgetNDF) : (store.get('budgetNDF') !== undefined ? Number(store.get('budgetNDF')) : 0);

  // Budget quotidien (moved up so soldeObligTR can use it)
  const budgetQuotidien = paramètres.budgetQuotidien !== undefined ? Number(paramètres.budgetQuotidien) : (store.get('budgetQuotidien') !== undefined ? Number(store.get('budgetQuotidien')) : 0);

  // Dynamic custom pockets (unlimited)
  const allPockets = store.get('budgetPockets') || {};
  const pocketsTR = allPockets.tr || [];
  const pocketsCIC = allPockets.cic || [];
  const pocketsTRTotal = pocketsTR.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const pocketsTROblig = pocketsTR.filter(p => p.obligatoire !== false).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const pocketsCICTotal = pocketsCIC.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const hasRestantInvest = 'tr' in restantInvest;
  const hasRestantPEA = 'tr' in restantPEA;
  const hasBudgetNDF = budgetNDF > 0 || 'budgetNDF' in paramètres;
  const hasBudgetQuotidien = budgetQuotidien > 0 || 'budgetQuotidien' in paramètres;
  const hasSoldeObligCIC = soldeObligCIC > 0 || 'cic' in soldeObligatoire;

  // Pocket colors
  const pocketColorsStore = store.get('pocketColors') || {};

  const pocketOblig = store.get('pocketObligatoire') || {};
  const soldeObligTR = (pocketOblig.ndf !== false && hasBudgetNDF ? budgetNDF : 0)
    + (pocketOblig.quotidien === true && hasBudgetQuotidien ? budgetQuotidien : 0)
    + (pocketOblig.pea === true && hasRestantPEA ? restantPEATR : 0)
    + (pocketOblig.invest === true && hasRestantInvest ? restantInvestTR : 0)
    + pocketsTROblig;

  // Monthly checklist state
  const monthKey = getCurrentMonthKey();
  const closedArchives = store.get('archiveDepenses') || [];
  const monthIsClosed = closedArchives.some(a => a.mois === monthKey);
  const prevMonthKey = getPreviousMonthKey();
  const prevMonthIsClosed = closedArchives.some(a => a.mois === prevMonthKey);
  // Previous month left unclosed: ops dated in a past month, or checkboxes recorded for prev month
  const allCochees = store.get('cicMensuellesCochees') || {};
  const allTrConfirmed = store.get('trRecurringConfirmed') || {};
  const prevTrConf = allTrConfirmed[prevMonthKey] || {};
  const hasPrevMonthData =
    items.some(i => (i.date || '').slice(0, 7) <= prevMonthKey) ||
    revenus.some(r => (r.date || '').slice(0, 7) <= prevMonthKey) ||
    (allCochees[prevMonthKey] || []).length > 0 ||
    (prevTrConf.expenses || []).length > 0 ||
    (prevTrConf.revenues || []).length > 0 ||
    (prevTrConf.prelevements || []).length > 0;
  const needsPrevMonthClosure = !prevMonthIsClosed && hasPrevMonthData;
  const cicCochees = store.get('cicMensuellesCochees') || {};
  const cocheesThisMonth = cicCochees[monthKey] || [];
  // Prev-month unclosed: its coches still count in the live solde until closure
  const prevCocheesIds = prevMonthIsClosed ? [] : (allCochees[prevMonthKey] || []);
  const totalCocheesPrev = depMensuelles
    .filter(d => prevCocheesIds.includes(d.id))
    .reduce((s, d) => s + d.montant, 0);
  const totalCochees = (monthIsClosed ? 0 : depMensuelles
    .filter(d => cocheesThisMonth.includes(d.id))
    .reduce((s, d) => s + d.montant, 0)) + totalCocheesPrev;

  // Apports mensuels CIC (cochés = crédités au solde)
  const apportsCIC = store.get('apportsMensuelsCIC') || [];
  const apCicCochesAll = store.get('cicApportsCoches') || {};
  const apCicCoches = monthIsClosed ? [] : (apCicCochesAll[monthKey] || []);
  const totalApportsCIC = apportsCIC.filter(x => apCicCoches.includes(x.id)).reduce((s, x) => s + (Number(x.montant) || 0), 0);

  // TR recurring state: confirmed (unchecked) items are counted in balance
  const trConfirmed = store.get('trRecurringConfirmed') || {};
  const trConfirmedThisMonth = trConfirmed[monthKey] || { expenses: [], revenues: [] };
  const confirmedDcaIds = trConfirmedThisMonth.expenses || [];
  const confirmedRevIds = trConfirmedThisMonth.revenues || [];
  const confirmedPrelevIds = trConfirmedThisMonth.prelevements || [];
  const prevConf = prevMonthIsClosed ? {} : (allTrConfirmed[prevMonthKey] || {});
  const prevDcaIds = prevConf.expenses || [];
  const prevRevIds = prevConf.revenues || [];
  const prevPrelevIds = prevConf.prelevements || [];
  const totalDcaConfirmed = (monthIsClosed ? 0 : dcaTR
    .filter(d => confirmedDcaIds.includes(d.id))
    .reduce((s, d) => s + d.montant, 0))
    + dcaTR.filter(d => prevDcaIds.includes(d.id)).reduce((s, d) => s + d.montant, 0);
  const totalRevConfirmed = (monthIsClosed ? 0 : revMensuelsTR
    .filter(r => confirmedRevIds.includes(r.id))
    .reduce((s, r) => s + r.montant, 0))
    + revMensuelsTR.filter(r => prevRevIds.includes(r.id)).reduce((s, r) => s + r.montant, 0);
  const totalPrelevConfirmed = (monthIsClosed ? 0 : prelevTR
    .filter(p => confirmedPrelevIds.includes(p.id))
    .reduce((s, p) => s + (Number(p.montant) || 0), 0))
    + prelevTR.filter(p => prevPrelevIds.includes(p.id)).reduce((s, p) => s + (Number(p.montant) || 0), 0);

  // Compute live solde = base + revenus - depenses - checked monthly
  const revCIC = revenus.filter(r => r.compte === bankNames.primary).reduce((s, r) => s + (Number(r.montant) || 0), 0);
  const depCIC = items.filter(i => i.compte === bankNames.primary).reduce((s, i) => s + (Number(i.montant) || 0), 0);
  const soldeCIC = baseSoldeCIC + soldePrevCIC + revCIC - depCIC - totalCochees + totalApportsCIC;

  const revTR = revenus.filter(r => r.compte === bankNames.secondary).reduce((s, r) => s + (Number(r.montant) || 0), 0);
  const depTR = items.filter(i => i.compte === bankNames.secondary).reduce((s, i) => s + (Number(i.montant) || 0), 0);

  // Trade Republic features (editable values)
  const trFeatures = store.get('trFeatures') || {};
  const trInterets = Number(trFeatures.interets) || 0;
  const lblInterets = trFeatures.lblInterets || 'Intérêts (2%/an)';
  const trSaveback = Number(trFeatures.saveback) || 0;
  const lblSaveback = trFeatures.lblSaveback || 'Saveback 1% → Bitcoin';
  const trRoundup = Number(trFeatures.roundup) || 0;
  const lblRoundup = trFeatures.lblRoundup || 'Round-up → CTO';

  const soldeTR = baseSoldeTR + soldePrevTR + revTR + trInterets - depTR - trRoundup - totalDcaConfirmed + totalRevConfirmed - totalPrelevConfirmed;

  // Build unified TR pocket items for ordered rendering
  const pocketOrderTR = store.get('pocketOrderTR') || [];
  const trPocketItems = [];
  if (trFeatures.lblSaveback || trSaveback > 0) trPocketItems.push({ id: 'saveback', label: lblSaveback, amount: trSaveback, prefix: '', editAttr: 'data-edit-tr-feature="saveback"', delKey: 'feat-saveback', defaultBg: 'amber', defaultText: 'amber' });
  if (trFeatures.lblRoundup || trRoundup > 0) trPocketItems.push({ id: 'roundup', label: lblRoundup, amount: trRoundup, prefix: '-', editAttr: 'data-edit-tr-feature="roundup"', delKey: 'feat-roundup', defaultBg: 'red', defaultText: 'red' });
  if (trFeatures.lblInterets || trInterets > 0) trPocketItems.push({ id: 'interets', label: lblInterets, amount: trInterets, prefix: '+', editAttr: 'data-edit-tr-feature="interets"', delKey: 'feat-interets', defaultBg: 'emerald', defaultText: 'emerald' });
  if (hasBudgetQuotidien) trPocketItems.push({ id: 'quotidien', label: lblEnveloppe, amount: budgetQuotidien, prefix: '', editAttr: 'data-edit-budget-quotidien', delKey: 'quotidien', defaultBg: 'gray', defaultText: budgetQuotidien >= 0 ? 'emerald' : 'red' });
  if (hasBudgetNDF) trPocketItems.push({ id: 'ndf', label: lblNDF, amount: budgetNDF, prefix: '', editAttr: 'data-edit-budget-ndf', delKey: 'ndf', defaultBg: 'gray', defaultText: 'purple' });
  if (hasRestantPEA) trPocketItems.push({ id: 'pea', label: lblRestantPEA, amount: restantPEATR, prefix: '', editAttr: 'data-edit-restant-pea', delKey: 'pea', defaultBg: 'gray', defaultText: 'blue' });
  pocketsTR.forEach(p => trPocketItems.push({ id: p.id, label: p.label, amount: p.amount, prefix: '', editAttr: `data-edit-pocket="${p.id}" data-pocket-bank="tr"`, delKey: null, delPocket: p.id, defaultBg: 'gray', defaultText: 'blue' }));
  if (hasRestantInvest) trPocketItems.push({ id: 'invest', label: lblRestantInvest, amount: restantInvestTR, prefix: '', editAttr: 'data-edit-restant-invest', delKey: 'invest', defaultBg: 'gray', defaultText: 'blue' });

  // Sort by stored order
  if (pocketOrderTR.length > 0) {
    trPocketItems.sort((a, b) => {
      const ia = pocketOrderTR.indexOf(a.id);
      const ib = pocketOrderTR.indexOf(b.id);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }

  // Build CIC pocket items for ordered rendering
  const pocketOrderCIC = store.get('pocketOrderCIC') || [];
  const cicPocketItems = [];
  if (hasSoldeObligCIC) cicPocketItems.push({ id: 'oblig-cic', label: lblSoldeObligCIC, amount: soldeObligCIC, editAttr: 'data-edit-oblig="cic"', delKey: 'oblig-cic', defaultBg: 'gray', defaultText: 'amber' });
  pocketsCIC.forEach(p => cicPocketItems.push({ id: p.id, label: p.label, amount: p.amount, editAttr: `data-edit-pocket="${p.id}" data-pocket-bank="cic"`, delKey: null, delPocket: p.id, defaultBg: 'gray', defaultText: 'blue' }));
  if (pocketOrderCIC.length > 0) {
    cicPocketItems.sort((a, b) => {
      const ia = pocketOrderCIC.indexOf(a.id);
      const ib = pocketOrderCIC.indexOf(b.id);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }

  // Extra banks computation
  const mensuellesExtraAll = store.get('mensuellesExtra') || {};
  const extraCocheesAll = store.get('extraMensuellesCochees') || {};
  const apportsExtraAll = store.get('apportsExtra') || {};
  const extraApCochesAll = store.get('extraApportsCoches') || {};
  const extraBankData = extraBanks.map(bank => {
    const ccId = 'cc-' + bank.id;
    const baseSolde = Number(comptesCourants.find(c => c.id === ccId)?.solde) || 0;
    const prevSolde = Number(soldePrecedent[bank.id]) || 0;
    const obligSolde = Number(soldeObligatoire[bank.id]) || 0;
    const rev = revenus.filter(r => r.compte === bank.name).reduce((s, r) => s + (Number(r.montant) || 0), 0);
    const dep = items.filter(i => i.compte === bank.name).reduce((s, i) => s + (Number(i.montant) || 0), 0);
    // Dépenses mensuelles récurrentes de la banque (cochées = débitées du solde)
    const mensLignes = mensuellesExtraAll[bank.id] || [];
    const mensCochees = monthIsClosed ? [] : ((extraCocheesAll[monthKey] || {})[bank.id] || []);
    const totalMensCoche = mensLignes.filter(d => mensCochees.includes(d.id)).reduce((s, d) => s + (Number(d.montant) || 0), 0);
    // Apports mensuels récurrents de la banque (cochés = crédités au solde)
    const apLignes = apportsExtraAll[bank.id] || [];
    const apCoches = monthIsClosed ? [] : ((extraApCochesAll[monthKey] || {})[bank.id] || []);
    const totalApCoche = apLignes.filter(d => apCoches.includes(d.id)).reduce((s, d) => s + (Number(d.montant) || 0), 0);
    const solde = baseSolde + prevSolde + rev - dep - totalMensCoche + totalApCoche;
    const ops = [
      ...items.filter(i => i.compte === bank.name).map(i => ({ ...i, type: 'depense' })),
      ...revenus.filter(r => r.compte === bank.name).map(r => ({ ...r, type: 'revenu' }))
    ];
    const lblPrev = labels[`soldeDebutMois_${bank.id}`] || 'Solde début de mois';
    const lblOblig = labels[`soldeObligatoire_${bank.id}`] || 'Solde obligatoire';
    const orderKey = 'pocketOrder_' + bank.id;
    const bankOrder = store.get(orderKey) || [];
    const bankPocketItems = [];
    if (obligSolde > 0 || soldeObligatoire[bank.id] !== undefined) bankPocketItems.push({ id: 'oblig-' + bank.id, label: lblOblig, amount: obligSolde, editAttr: `data-edit-oblig="${bank.id}"`, delKey: 'oblig-' + bank.id, defaultBg: 'gray', defaultText: 'amber' });
    (allPockets[bank.id] || []).forEach(p => bankPocketItems.push({ id: p.id, label: p.label, amount: p.amount, editAttr: `data-edit-pocket="${p.id}" data-pocket-bank="${bank.id}"`, delKey: null, delPocket: p.id, defaultBg: 'gray', defaultText: 'blue' }));
    if (bankOrder.length > 0) {
      bankPocketItems.sort((a, b) => {
        const ia = bankOrder.indexOf(a.id);
        const ib = bankOrder.indexOf(b.id);
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      });
    }
    return { ...bank, ccId, baseSolde, prevSolde, obligSolde, solde, ops, lblPrev, lblOblig, pocketItems: bankPocketItems, mensLignes, mensCochees, totalMensCoche, apLignes, apCoches, totalApCoche };
  });

  // Audit des soldes : décomposition exacte du calcul, affichée au clic sur le montant
  _auditSoldes = {
    cic: {
      banque: bankNames.primary, total: soldeCIC, lignes: [
        ['Solde de base (compte courant actif)', baseSoldeCIC],
        ['Report du mois précédent', soldePrevCIC],
        [`Revenus ponctuels (${revenus.filter(r => r.compte === bankNames.primary).length})`, revCIC],
        [`Dépenses ponctuelles (${items.filter(i => i.compte === bankNames.primary).length})`, -depCIC],
        ['Dépenses mensuelles cochées', -totalCochees],
        ['Apports mensuels cochés', totalApportsCIC],
      ],
    },
    tr: {
      banque: bankNames.secondary, total: soldeTR, lignes: [
        ['Solde de base (compte courant actif)', baseSoldeTR],
        ['Report du mois précédent', soldePrevTR],
        [`Revenus ponctuels (${revenus.filter(r => r.compte === bankNames.secondary).length})`, revTR],
        [`Tuile ${lblInterets}`, trInterets],
        [`Dépenses ponctuelles (${items.filter(i => i.compte === bankNames.secondary).length})`, -depTR],
        [`Tuile ${lblRoundup}`, -trRoundup],
        ['DCA & investissements cochés', -totalDcaConfirmed],
        ['Apports mensuels cochés', totalRevConfirmed],
        ['Abonnements cochés', -totalPrelevConfirmed],
      ],
    },
  };
  for (const b of extraBankData) {
    _auditSoldes[b.id] = {
      banque: b.name, total: b.solde, lignes: [
        ['Solde de base (compte courant actif)', b.baseSolde],
        ['Report du mois précédent', b.prevSolde],
        [`Revenus ponctuels (${b.ops.filter(o => o.type === 'revenu').length})`, b.ops.filter(o => o.type === 'revenu').reduce((s, o) => s + (Number(o.montant) || 0), 0)],
        [`Dépenses ponctuelles (${b.ops.filter(o => o.type === 'depense').length})`, -b.ops.filter(o => o.type === 'depense').reduce((s, o) => s + (Number(o.montant) || 0), 0)],
        ['Dépenses mensuelles cochées', -b.totalMensCoche],
        ['Apports mensuels cochés', b.totalApCoche],
      ],
    };
  }

  // Archive data
  const archives = store.get('archiveDepenses') || [];

  // Merge revenus + depenses into unified operations per bank, sorted by date desc
  const opsCIC = [
    ...items.filter(i => i.compte === bankNames.primary).map(i => ({ ...i, type: 'depense' })),
    ...revenus.filter(r => r.compte === bankNames.primary).map(r => ({ ...r, type: 'revenu' }))
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const opsTR = [
    ...items.filter(i => i.compte === bankNames.secondary).map(i => ({ ...i, type: 'depense' })),
    ...revenus.filter(r => r.compte === bankNames.secondary).map(r => ({ ...r, type: 'revenu' }))
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const renderOp = (op) => {
    const isRevenu = op.type === 'revenu';
    const isVirement = !isRevenu && (op.categorie || '') === 'Virement';
    const isNDF = !isRevenu && (op.categorie || '') === 'NDF';
    const isInvest = !isRevenu && (op.categorie || '') === 'Investissement';
    const isAutre = !isRevenu && (op.categorie || '') === 'Autre';
    const arrowColor = isRevenu ? 'text-emerald-400' : isInvest ? 'text-blue-400' : isVirement ? 'text-amber-400' : isNDF ? 'text-purple-400' : isAutre ? 'text-gray-400' : 'text-accent-red';
    const icon = isRevenu
      ? `<svg class="w-3.5 h-3.5 ${arrowColor} flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 19V5m0 0l-5 5m5-5l5 5"/></svg>`
      : `<svg class="w-3.5 h-3.5 ${arrowColor} flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14m0 0l5-5m-5 5l-5-5"/></svg>`;
    const sign = isRevenu ? '+' : '-';
    const editAttr = isRevenu ? `data-edit-revenu="${op.id}"` : `data-edit-expense="${op.id}"`;
    const delAttr = isRevenu ? `data-del-revenu="${op.id}"` : `data-del-expense="${op.id}"`;
    return `
      <div class="op-row flex items-center justify-between px-3 py-px hover:bg-dark-600/30 transition group cursor-grab active:cursor-grabbing"
           draggable="true" data-op-id="${op.id}" data-op-type="${op.type}" data-op-compte="${op.compte}" ${editAttr}>
        <div class="flex items-center gap-2 min-w-0">
          <svg class="w-3 h-4 text-gray-600 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/>
            <circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/>
            <circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/>
          </svg>
          ${icon}
          <span class="text-[11px] text-gray-500 w-[2.1rem] sm:w-[4.4rem] flex-shrink-0 whitespace-nowrap">${dateCourteMobile(op.date)}</span>
          <span class="text-[11px] text-gray-200 truncate">${op.description || '—'}</span>
          ${(() => { const et = etiquetteOp(store, bankNames, op); return et ? `<span class="text-[9px] font-light text-gray-500 ${op.pour ? 'truncate max-w-[4.2rem] sm:max-w-none' : 'flex-shrink-0'}" ${op.pour ? 'style="min-width:0;flex-shrink:.3"' : ''} title="${String(et).replace(/"/g, '&quot;')}">${et}</span>` : ''; })()}
          ${isRevenu ? '' : pastillePourQui(store, op)}
        </div>
        <div class="flex items-center gap-2 flex-shrink-0 ml-2">
          <span class="text-[11px] font-medium text-gray-100">${sign}${formatCurrencyCents(op.montant)}</span>
          <button ${delAttr} class="btn-delete text-xs" onclick="event.stopPropagation()">✕</button>
        </div>
      </div>`;
  };

  const noOps = opsCIC.length === 0 && opsTR.length === 0 && extraBankData.every(b => b.ops.length === 0) && archives.length === 0;

  const ordreBanques = ordreCartesBanques(store);
  const ordreDe = (k) => ordreBanques.indexOf(k) + 1;

  return `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 class="text-xl sm:text-2xl font-bold text-gray-100 flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
              <svg class="w-5 h-5 text-indigo-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/>
              </svg>
            </div>
            Vie quotidienne
          </h2>
          <p class="text-gray-500 text-sm mt-1">Suivi de tes opérations bancaires au quotidien</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button id="btn-add-revenu" class="btn-secondary"><span class="btn-dot" style="background:#34d399"></span><span class="text-emerald-400 font-bold">+</span> Revenu</button>
          <button id="btn-add-expense" class="btn-secondary"><span class="btn-dot" style="background:rgb(var(--accent-red))"></span><span class="text-red-400 font-bold">−</span> Dépense</button>
          <button id="btn-add-virement" class="btn-secondary"><span class="btn-dot" style="background:#fbbf24"></span><span class="text-amber-400 font-bold">→</span> Virement</button>
          <button id="btn-add-invest" class="btn-secondary"><span class="btn-dot" style="background:#60a5fa"></span><span class="text-blue-400 font-bold">↗</span> Invest.</button>
          <button id="btn-add-ndf" class="btn-secondary"><span class="btn-dot" style="background:#c084fc"></span><span class="text-purple-400 font-bold">⟳</span> NDF</button>
          <button id="btn-transfer" class="btn-secondary"><span class="btn-dot" style="background:#22d3ee"></span><span class="text-cyan-400 font-bold">⇄</span> Transfert</button>
          <button id="btn-archive-month" class="btn-ghost">
            <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"/></svg>
            Clôturer le mois
          </button>
          ${(() => { // Le bilan de l'année s'invite en haut de page en décembre et janvier
            const d = new Date(), an = d.getMonth() === 11 ? d.getFullYear() : d.getMonth() === 0 ? d.getFullYear() - 1 : null;
            return an && anneesAvecBilan(archives).includes(an) ? `
          <button data-bilan-annee="${an}" class="btn-ghost">
            <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 18h18M7 18a5 5 0 0110 0M12 6V4M5.5 9.5L4 8M18.5 9.5L20 8"/></svg>
            Ton wrap ${an}
          </button>` : '';
          })()}
        </div>
      </div>

      ${needsPrevMonthClosure ? `
      <div class="flex flex-wrap items-center gap-3 px-4 py-3 bg-amber-500/10 border border-amber-500/30 rounded-xl">
        <svg class="w-5 h-5 text-amber-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>
        <p class="text-sm text-amber-300 flex-1">Le mois de <span class="font-semibold capitalize">${new Date(prevMonthKey + '-01').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</span> n'a pas été clôturé. Les coches de ce mois sont conservées et seront prises en compte.</p>
        <button id="btn-archive-prev-month" class="px-3 py-1.5 bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs sm:text-sm rounded-lg hover:bg-amber-500/30 transition font-medium whitespace-nowrap">Clôturer ${new Date(prevMonthKey + '-01').toLocaleDateString('fr-FR', { month: 'long' })}</button>
      </div>` : ''}

      <div class="grid grid-cols-1 ${extraBanks.length > 0 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'} gap-3">
        <!-- Primary bank -->
        <div class="card-dark rounded-xl overflow-hidden" style="order:${ordreDe('cic')}">
          <div class="px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-dark-400/30">
            <button data-bank-color="cic" class="flex-shrink-0 hover:scale-110 transition" title="Couleur du picto">${bankIconSvg(bankIconCouleur(store, 'cic'))}</button>
            <div class="flex items-center gap-1.5 flex-shrink-0" style="max-width:calc(100% - 40px)">
              <p class="text-sm text-gray-400 truncate">${bankNames.primary}</p>
              <button data-rename-bank="primary" class="text-gray-600 hover:text-accent-blue transition p-0.5 rounded hover:bg-dark-600/50 flex-shrink-0" title="Renommer">${PENCIL_ICON}</button>
              ${flechesBanque('cic')}
            </div>
            <div class="flex items-center gap-3 ml-auto">
              <p class="text-lg font-bold text-gray-100 whitespace-nowrap cursor-pointer hover:text-accent-blue transition" data-audit-solde="cic" title="Voir le détail du calcul du solde">${formatCurrencyCents(soldeCIC)}</p>
              <button data-edit-solde="cc-cic" class="text-xs text-gray-500 hover:text-accent-blue transition px-2 py-1 rounded hover:bg-dark-600/50 flex-shrink-0">Modifier</button>
            </div>
          </div>
          <div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/40 border-b border-dark-400/20 cursor-pointer hover:bg-dark-600/30 transition" data-edit-prev="cic">
            <span class="text-[10px] text-gray-500">${lblSoldeDebutCIC}</span>
            <span class="text-[10px] font-medium text-gray-400">${formatCurrencyCents(baseSoldeCIC + soldePrevCIC)}</span>
          </div>
          <div class="grid grid-cols-3 gap-1.5 px-3 py-1.5 border-b border-dark-400/20" id="pocket-grid-cic">
            ${cicPocketItems.map(pk => {
              const bgC = getPocketColor((pocketColorsStore[pk.id] || {}).bg || pk.defaultBg);
              const txC = getPocketColor((pocketColorsStore[pk.id] || {}).text || pk.defaultText);
              const delBtn = pk.delPocket
                ? `<button data-del-pocket="${pk.delPocket}" data-pocket-bank="cic" class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-dark-800 border border-dark-400/30 text-gray-600 hover:text-accent-red text-[9px] flex items-center justify-center opacity-0 group-hover/pk:opacity-100 transition-opacity">✕</button>`
                : `<button data-del-budget="${pk.delKey}" class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-dark-800 border border-dark-400/30 text-gray-600 hover:text-accent-red text-[9px] flex items-center justify-center opacity-0 group-hover/pk:opacity-100 transition-opacity">✕</button>`;
              return `<div class="flex flex-col items-center justify-center px-1 py-1 rounded-md ${bgC.bg} ${bgC.border} cursor-pointer hover:bg-dark-500/40 transition group/pk relative pk-drag-item" draggable="true" data-pk-drag-id="${pk.id}" ${pk.editAttr}>
              <span class="text-[9px] text-gray-500 truncate w-full text-center leading-tight">${pk.label}</span>
              <span class="text-[10px] font-semibold ${txC.text}">${formatCurrencyCents(pk.amount)}</span>
              ${delBtn}
            </div>`;
            }).join('')}
            <div class="flex flex-col items-center justify-center px-1 py-1 rounded-md border border-dashed border-dark-400/30 cursor-pointer hover:border-accent-blue/40 hover:bg-dark-600/20 transition" data-add-budget="cic" title="Ajouter une ligne">
              <span class="text-[10px] text-gray-600 hover:text-accent-blue">+</span>
            </div>
          </div>
          ${opsCIC.length > 0 ? `
          <div class="divide-y divide-dark-400/20" id="ops-drop-cic">
            ${opsCIC.map(renderOp).join('')}
          </div>
          ` : `<div class="px-5 py-4 text-sm text-gray-500">Aucune opération</div>`}

          <!-- Dépenses mensuelles fixes -->
          <div class="border-t border-dark-400/30">
            <div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/30 cursor-pointer select-none" data-section-toggle="depMensuelles">
              <div class="flex items-center gap-2">
                <svg class="w-3 h-3 text-gray-500 flex-shrink-0 transition-transform ${secCollDep ? '-rotate-90' : ''}" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
                <svg class="w-3.5 h-3.5 text-amber-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg>
                <span class="text-[11px] font-semibold text-gray-300 cursor-text" data-section-rename="depMensuelles">${secNameDep}</span>
                <span class="text-[10px] text-gray-500">${cocheesThisMonth.length}/${depMensuelles.length}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-medium text-accent-red">${formatCurrencyCents(totalCochees)}</span>
                <button id="btn-add-mensuel-cic" class="text-accent-amber hover:text-accent-amber/80 text-[11px] font-bold transition ml-2" title="Ajouter">+</button>
              </div>
            </div>
            ${ligneReste(depMensuelles, cocheesThisMonth, soldeCIC)}
            <div class="divide-y divide-dark-400/10 ${secCollDep ? 'hidden' : ''}" data-section-body="depMensuelles">
              ${depMensuelles.map((d, idx) => {
                const checked = cocheesThisMonth.includes(d.id);
                return `
              <div class="flex items-center justify-between pl-8 pr-3 py-px hover:bg-dark-600/30 transition group/mc cursor-grab active:cursor-grabbing mc-drag-row" draggable="true" data-drag-mc-id="${d.id}">
                <div class="flex items-center gap-2 min-w-0">
                  <svg class="w-3 h-4 text-gray-600 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/>
                    <circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/>
                    <circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/>
                  </svg>
                  <input type="checkbox" data-cic-mensuel="${d.id}" ${checked ? 'checked' : ''} ${monthIsClosed ? 'disabled' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900 text-accent-amber focus:ring-accent-amber/40 cursor-pointer">
                  <span class="text-[11px] ${checked ? 'text-gray-500 line-through' : 'text-gray-200'} cursor-pointer" data-mc-edit="${d.id}">${d.nom}</span>${badgeProchain(d)}
                </div>
                <div class="flex items-center gap-2 flex-shrink-0">
                  <span class="text-[11px] font-medium ${checked ? 'text-gray-600' : 'text-gray-100'} cursor-pointer" data-mc-edit="${d.id}">${formatCurrencyCents(d.montant)}</span>
                  <button data-mc-del="${d.id}" class="btn-delete text-xs">✕</button>
                </div>
              </div>`;
              }).join('')}
            </div>
          </div>

          <!-- Apports mensuels CIC -->
          <div class="border-t border-dark-400/30">
            <div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/30">
              <div class="flex items-center gap-2">
                <svg class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 19V5m0 0l-5 5m5-5l5 5"/></svg>
                <span class="text-[11px] font-semibold text-gray-300">Apports mensuels</span>
                <span class="text-[10px] text-gray-500">${apCicCoches.length}/${apportsCIC.length}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-medium text-emerald-400">+${formatCurrencyCents(totalApportsCIC)}</span>
                <button id="btn-add-apport-cic" class="text-emerald-400 hover:text-emerald-400/80 text-[11px] font-bold transition ml-2" title="Ajouter un apport mensuel récurrent">+</button>
              </div>
            </div>
            <div class="divide-y divide-dark-400/10">
              ${apportsCIC.map(d => {
                const checked = apCicCoches.includes(d.id);
                return `
              <div class="flex items-center justify-between pl-4 pr-3 py-px hover:bg-dark-600/30 transition cursor-grab active:cursor-grabbing apc-drag-row" draggable="true" data-drag-apc-id="${d.id}">
                <div class="flex items-center gap-2 min-w-0">
                  <svg class="w-3 h-4 text-gray-600 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/>
                    <circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/>
                    <circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/>
                  </svg>
                  <input type="checkbox" data-cic-apport="${d.id}" ${checked ? 'checked' : ''} ${monthIsClosed ? 'disabled' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900 text-emerald-500 focus:ring-emerald-500/40 cursor-pointer">
                  <span class="text-[11px] ${checked ? 'text-gray-200' : 'text-gray-500 line-through'} cursor-pointer" data-apc-edit="${d.id}">${d.nom}</span>${badgeProchain(d)}
                </div>
                <div class="flex items-center gap-2 flex-shrink-0">
                  <span class="text-[11px] font-medium ${checked ? 'text-emerald-400' : 'text-gray-600 line-through'} cursor-pointer" data-apc-edit="${d.id}">+${formatCurrencyCents(d.montant)}</span>
                  <button data-apc-del="${d.id}" class="btn-delete text-xs">✕</button>
                </div>
              </div>`;
              }).join('')}
            </div>
          </div>
        </div>

        <!-- Secondary bank -->
        <div class="card-dark rounded-xl overflow-hidden" style="order:${ordreDe('tr')}">
          <div class="px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-dark-400/30">
            <button data-bank-color="tr" class="flex-shrink-0 hover:scale-110 transition" title="Couleur du picto">${bankIconSvg(bankIconCouleur(store, 'tr'))}</button>
            <div class="flex items-center gap-1.5 flex-shrink-0" style="max-width:calc(100% - 40px)">
              <p class="text-sm text-gray-400 truncate">${bankNames.secondary}</p>
              <button data-rename-bank="secondary" class="text-gray-600 hover:text-accent-blue transition p-0.5 rounded hover:bg-dark-600/50 flex-shrink-0" title="Renommer">${PENCIL_ICON}</button>
              ${flechesBanque('tr')}
            </div>
            <div class="flex items-center gap-3 ml-auto">
              <p class="text-lg font-bold text-gray-100 whitespace-nowrap cursor-pointer hover:text-accent-blue transition" data-audit-solde="tr" title="Voir le détail du calcul du solde">${formatCurrencyCents(soldeTR)}</p>
              <button data-edit-solde="cc-trade" class="text-xs text-gray-500 hover:text-accent-blue transition px-2 py-1 rounded hover:bg-dark-600/50 flex-shrink-0">Modifier</button>
            </div>
          </div>
          <div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/40 border-b border-dark-400/20 cursor-pointer hover:bg-dark-600/30 transition" data-edit-prev="tr">
            <span class="text-[10px] text-gray-500">${lblSoldeDebutTR}</span>
            <span class="text-[10px] font-medium text-gray-400">${formatCurrencyCents(baseSoldeTR + soldePrevTR)}</span>
          </div>
          ${soldeObligTR > 0 ? `<div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/40 border-b border-dark-400/20">
            <span class="text-[10px] text-gray-500">${lblSoldeObligTR}</span>
            <span class="text-[10px] font-medium text-amber-400">${formatCurrencyCents(soldeObligTR)}</span>
          </div>` : ''}
          <div class="grid grid-cols-3 gap-1.5 px-3 py-1.5 border-b border-dark-400/20" id="pocket-grid-tr">
            ${trPocketItems.map(pk => {
              const bgC = getPocketColor((pocketColorsStore[pk.id] || {}).bg || pk.defaultBg);
              const txC = getPocketColor((pocketColorsStore[pk.id] || {}).text || pk.defaultText);
              const delBtn = pk.delPocket
                ? `<button data-del-pocket="${pk.delPocket}" data-pocket-bank="tr" class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-dark-800 border border-dark-400/30 text-gray-600 hover:text-accent-red text-[9px] flex items-center justify-center opacity-0 group-hover/pk:opacity-100 transition-opacity">✕</button>`
                : `<button data-del-budget="${pk.delKey}" class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-dark-800 border border-dark-400/30 text-gray-600 hover:text-accent-red text-[9px] flex items-center justify-center opacity-0 group-hover/pk:opacity-100 transition-opacity">✕</button>`;
              return `<div class="flex flex-col items-center justify-center px-1 py-1 rounded-md ${bgC.bg} ${bgC.border} cursor-pointer hover:bg-dark-500/40 transition group/pk relative pk-drag-item" draggable="true" data-pk-drag-id="${pk.id}" ${pk.editAttr}>
              <span class="text-[9px] text-gray-500 truncate w-full text-center leading-tight">${pk.label}</span>
              <span class="text-[10px] font-semibold ${txC.text}">${pk.prefix}${formatCurrencyCents(pk.amount)}</span>
              ${delBtn}
            </div>`;
            }).join('')}
            <div class="flex flex-col items-center justify-center px-1 py-1 rounded-md border border-dashed border-dark-400/30 cursor-pointer hover:border-accent-blue/40 hover:bg-dark-600/20 transition" data-add-budget="tr" title="Ajouter une ligne">
              <span class="text-[10px] text-gray-600 hover:text-accent-blue">+</span>
            </div>
          </div>

          ${opsTR.length > 0 ? `
          <div class="divide-y divide-dark-400/20" id="ops-drop-tr">
            ${opsTR.map(renderOp).join('')}
          </div>
          ` : `<div class="px-5 py-4 text-sm text-gray-500">Aucune opération</div>`}

          <!-- Abonnements TR -->
          <div class="border-t border-dark-400/30">
            <div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/30 cursor-pointer select-none" data-section-toggle="prelevTR">
              <div class="flex items-center gap-2">
                <svg class="w-3 h-3 text-gray-500 flex-shrink-0 transition-transform ${secCollPrelev ? '-rotate-90' : ''}" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
                <svg class="w-3.5 h-3.5 text-orange-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19.5 12c0-1.232-.046-2.453-.138-3.662a4.006 4.006 0 00-3.7-3.7 48.678 48.678 0 00-7.324 0 4.006 4.006 0 00-3.7 3.7c-.017.22-.032.441-.046.662M19.5 12l3-3m-3 3l-3-3m-12 3c0 1.232.046 2.453.138 3.662a4.006 4.006 0 003.7 3.7 48.656 48.656 0 007.324 0 4.006 4.006 0 003.7-3.7c.017-.22.032-.441.046-.662M4.5 12l3 3m-3-3l-3 3"/></svg>
                <span class="text-[11px] font-semibold text-gray-300 cursor-text" data-section-rename="prelevTR">${secNamePrelev}</span>
                <span class="text-[10px] text-gray-500">${confirmedPrelevIds.length}/${prelevTR.length}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-medium text-orange-400">${totalPrelevConfirmed > 0 ? "-" : ""}${formatCurrencyCents(totalPrelevConfirmed)}</span>
                <button id="btn-add-prelev-tr" class="text-orange-400 hover:text-orange-400/80 text-[11px] font-bold transition ml-2" title="Ajouter">+</button>
              </div>
            </div>
            ${ligneReste(prelevTR, confirmedPrelevIds)}
            <div class="divide-y divide-dark-400/10 ${secCollPrelev ? 'hidden' : ''}" data-section-body="prelevTR">
              ${prelevTR.map(p => {
                const confirmed = confirmedPrelevIds.includes(p.id);
                const pocketLabel = p.pocket && p.pocket !== 'aucun' ? (() => {
                  const pks = getBankPockets(store, bankNames, bankNames.secondary);
                  const pk = pks.find(x => x.id === p.pocket);
                  return pk ? pk.label : '';
                })() : '';
                return `
              <div class="flex items-center justify-between pl-4 pr-3 py-px hover:bg-dark-600/30 transition group/tr-prelev cursor-grab active:cursor-grabbing tr-prelev-drag-row" draggable="true" data-drag-prelev-id="${p.id}">
                <div class="flex items-center gap-2 min-w-0">
                  <svg class="w-3 h-4 text-gray-600 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/></svg>
                  <input type="checkbox" data-tr-prelev-recurring="${p.id}" ${confirmed ? 'checked' : ''} ${monthIsClosed ? 'disabled' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900 text-orange-500 focus:ring-orange-500/40 cursor-pointer">
                  <span class="text-[11px] ${confirmed ? 'text-gray-200' : 'text-gray-500 line-through'} cursor-pointer" data-tr-prelev-edit="${p.id}">${p.nom}</span>${badgeProchain(p)}
                  ${pocketLabel ? `<span class="text-[9px] text-gray-600">${pocketLabel}</span>` : ''}
                </div>
                <div class="flex items-center gap-2 flex-shrink-0">
                  <span class="text-[11px] font-medium ${confirmed ? 'text-gray-100' : 'text-gray-600 line-through'} cursor-pointer" data-tr-prelev-edit="${p.id}">-${formatCurrencyCents(p.montant)}</span>
                  <button data-tr-prelev-del="${p.id}" class="btn-delete text-xs">✕</button>
                </div>
              </div>`;
              }).join('')}
            </div>
          </div>

          <!-- DCA & Investissements récurrents TR -->
          <div class="border-t border-dark-400/30">
            <div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/30 cursor-pointer select-none" data-section-toggle="dcaTR">
              <div class="flex items-center gap-2">
                <svg class="w-3 h-3 text-gray-500 flex-shrink-0 transition-transform ${secCollDca ? '-rotate-90' : ''}" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
                <svg class="w-3.5 h-3.5 text-blue-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14m0 0l5-5m-5 5l-5-5"/></svg>
                <span class="text-[11px] font-semibold text-gray-300 cursor-text" data-section-rename="dcaTR">${secNameDca}</span>
                <span class="text-[10px] text-gray-500">${confirmedDcaIds.length}/${dcaTR.length}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-medium text-blue-400">${totalDcaConfirmed > 0 ? "-" : ""}${formatCurrencyCents(totalDcaConfirmed)}</span>
                <button id="btn-add-dca-tr" class="text-blue-400 hover:text-blue-400/80 text-[11px] font-bold transition ml-2" title="Ajouter">+</button>
              </div>
            </div>
            <div class="divide-y divide-dark-400/10 ${secCollDca ? 'hidden' : ''}" data-section-body="dcaTR">
              ${dcaTR.map(d => {
                const confirmed = confirmedDcaIds.includes(d.id);
                const dcaPocketLabel = d.pocket && d.pocket !== 'aucun' ? (() => {
                  const pks = getBankPockets(store, bankNames, bankNames.secondary);
                  const pk = pks.find(x => x.id === d.pocket);
                  return pk ? pk.label : '';
                })() : '';
                return `
              <div class="flex items-center justify-between pl-4 pr-3 py-px hover:bg-dark-600/30 transition group/tr-dca cursor-grab active:cursor-grabbing tr-dca-drag-row" draggable="true" data-drag-dca-id="${d.id}">
                <div class="flex items-center gap-2 min-w-0">
                  <svg class="w-3 h-4 text-gray-600 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/></svg>
                  <input type="checkbox" data-tr-dca-recurring="${d.id}" ${confirmed ? 'checked' : ''} ${monthIsClosed ? 'disabled' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900 text-blue-500 focus:ring-blue-500/40 cursor-pointer">
                  <span class="text-[11px] ${confirmed ? 'text-gray-200' : 'text-gray-500 line-through'} cursor-pointer truncate min-w-0" data-tr-dca-edit="${d.id}">${d.nom}</span>${badgeProchain(d)}
                  ${(() => { const pastille = pastilleAchat(store, d, monthKey, confirmed); return `${dcaPocketLabel ? `<span class="text-[9px] text-gray-600 whitespace-nowrap flex-shrink-0 ${/<button/.test(pastille) ? 'hidden sm:inline' : ''}">${dcaPocketLabel}</span>` : ''}${pastille}`; })()}
                </div>
                <div class="flex items-center gap-2 flex-shrink-0">
                  <span class="text-[11px] font-medium ${confirmed ? 'text-gray-100' : 'text-gray-600 line-through'} cursor-pointer" data-tr-dca-edit="${d.id}">-${formatCurrencyCents(d.montant)}</span>
                  <button data-tr-dca-del="${d.id}" class="btn-delete text-xs">✕</button>
                </div>
              </div>`;
              }).join('')}
            </div>
          </div>

          <!-- Apports mensuels récurrents TR -->
          <div class="border-t border-dark-400/30">
            <div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/30 cursor-pointer select-none" data-section-toggle="revMensuels">
              <div class="flex items-center gap-2">
                <svg class="w-3 h-3 text-gray-500 flex-shrink-0 transition-transform ${secCollRev ? '-rotate-90' : ''}" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
                <svg class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 19V5m0 0l-5 5m5-5l5 5"/></svg>
                <span class="text-[11px] font-semibold text-gray-300 cursor-text" data-section-rename="revMensuels">${secNameRev}</span>
                <span class="text-[10px] text-gray-500">${confirmedRevIds.length}/${revMensuelsTR.length}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-medium text-emerald-400">+${formatCurrencyCents(totalRevConfirmed)}</span>
                <button id="btn-add-rev-tr" class="text-emerald-400 hover:text-emerald-400/80 text-[11px] font-bold transition ml-2" title="Ajouter">+</button>
              </div>
            </div>
            <div class="divide-y divide-dark-400/10 ${secCollRev ? 'hidden' : ''}" data-section-body="revMensuels">
              ${revMensuelsTR.map(r => {
                const confirmed = confirmedRevIds.includes(r.id);
                const revPocketLabel = r.pocket && r.pocket !== 'aucun' ? (() => {
                  const pks = getBankPockets(store, bankNames, bankNames.secondary);
                  const pk = pks.find(x => x.id === r.pocket);
                  return pk ? pk.label : '';
                })() : '';
                return `
              <div class="flex items-center justify-between pl-4 pr-3 py-px hover:bg-dark-600/30 transition group/tr-rev cursor-grab active:cursor-grabbing tr-rev-drag-row" draggable="true" data-drag-rev-id="${r.id}">
                <div class="flex items-center gap-2 min-w-0">
                  <svg class="w-3 h-4 text-gray-600 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/></svg>
                  <input type="checkbox" data-tr-rev-recurring="${r.id}" ${confirmed ? 'checked' : ''} ${monthIsClosed ? 'disabled' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900 text-emerald-500 focus:ring-emerald-500/40 cursor-pointer">
                  <span class="text-[11px] ${confirmed ? 'text-gray-200' : 'text-gray-500 line-through'} cursor-pointer" data-tr-rev-edit="${r.id}">${r.nom}</span>${badgeProchain(r)}
                  ${revPocketLabel ? `<span class="text-[9px] text-gray-600">${revPocketLabel}</span>` : ''}
                </div>
                <div class="flex items-center gap-2 flex-shrink-0">
                  <span class="text-[11px] font-medium ${confirmed ? 'text-emerald-400' : 'text-gray-600 line-through'} cursor-pointer" data-tr-rev-edit="${r.id}">+${formatCurrencyCents(r.montant)}</span>
                  <button data-tr-rev-del="${r.id}" class="btn-delete text-xs">✕</button>
                </div>
              </div>`;
              }).join('')}
            </div>
          </div>
        </div>

        ${extraBankData.map(bank => `
        <!-- Extra bank: ${bank.name} -->
        <div class="card-dark rounded-xl overflow-hidden" style="order:${ordreDe(bank.id)}">
          <div class="px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-dark-400/30">
            <button data-bank-color="${bank.id}" class="flex-shrink-0 hover:scale-110 transition" title="Couleur du picto">${bankIconSvg(bankIconCouleur(store, bank.id))}</button>
            <div class="flex items-center gap-1.5 flex-shrink-0" style="max-width:calc(100% - 40px)">
              <p class="text-sm text-gray-400 truncate">${bank.name}</p>
              <button data-rename-bank="extra-${bank.id}" class="text-gray-600 hover:text-cyan-400 transition p-0.5 rounded hover:bg-dark-600/50 flex-shrink-0" title="Renommer">${PENCIL_ICON}</button>
              ${flechesBanque(bank.id)}
            </div>
            <div class="flex items-center gap-3 ml-auto">
              <p class="text-lg font-bold text-gray-100 whitespace-nowrap cursor-pointer hover:text-cyan-400 transition" data-audit-solde="${bank.id}" title="Voir le détail du calcul du solde">${formatCurrencyCents(bank.solde)}</p>
              <div class="flex items-center gap-2 flex-shrink-0">
                <button data-edit-solde="${bank.ccId}" class="text-xs text-gray-500 hover:text-cyan-400 transition px-2 py-1 rounded hover:bg-dark-600/50">Modifier</button>
                <button data-remove-bank="${bank.id}" class="text-xs text-gray-500 hover:text-accent-red transition px-2 py-1 rounded hover:bg-dark-600/50" title="Supprimer cette banque">✕</button>
              </div>
            </div>
          </div>
          <div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/40 border-b border-dark-400/20 cursor-pointer hover:bg-dark-600/30 transition" data-edit-prev="${bank.id}">
            <span class="text-[10px] text-gray-500">${bank.lblPrev}</span>
            <span class="text-[10px] font-medium text-gray-400">${formatCurrencyCents(bank.baseSolde + bank.prevSolde)}</span>
          </div>
          <div class="grid grid-cols-3 gap-1.5 px-3 py-1.5 border-b border-dark-400/20" id="pocket-grid-${bank.id}">
            ${bank.pocketItems.map(pk => {
              const bgC = getPocketColor((pocketColorsStore[pk.id] || {}).bg || pk.defaultBg);
              const txC = getPocketColor((pocketColorsStore[pk.id] || {}).text || pk.defaultText);
              const delBtn = pk.delPocket
                ? `<button data-del-pocket="${pk.delPocket}" data-pocket-bank="${bank.id}" class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-dark-800 border border-dark-400/30 text-gray-600 hover:text-accent-red text-[9px] flex items-center justify-center opacity-0 group-hover/pk:opacity-100 transition-opacity">✕</button>`
                : `<button data-del-budget="${pk.delKey}" class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-dark-800 border border-dark-400/30 text-gray-600 hover:text-accent-red text-[9px] flex items-center justify-center opacity-0 group-hover/pk:opacity-100 transition-opacity">✕</button>`;
              return `<div class="flex flex-col items-center justify-center px-1 py-1 rounded-md ${bgC.bg} ${bgC.border} cursor-pointer hover:bg-dark-500/40 transition group/pk relative pk-drag-item" draggable="true" data-pk-drag-id="${pk.id}" ${pk.editAttr}>
              <span class="text-[9px] text-gray-500 truncate w-full text-center leading-tight">${pk.label}</span>
              <span class="text-[10px] font-semibold ${txC.text}">${formatCurrencyCents(pk.amount)}</span>
              ${delBtn}
            </div>`;
            }).join('')}
            <div class="flex flex-col items-center justify-center px-1 py-1 rounded-md border border-dashed border-dark-400/30 cursor-pointer hover:border-accent-blue/40 hover:bg-dark-600/20 transition" data-add-budget="${bank.id}" title="Ajouter une ligne">
              <span class="text-[10px] text-gray-600 hover:text-accent-blue">+</span>
            </div>
          </div>
          ${bank.ops.length > 0 ? `
          <div class="divide-y divide-dark-400/20" id="ops-drop-${bank.id}">
            ${bank.ops.map(renderOp).join('')}
          </div>
          ` : `<div class="px-5 py-4 text-sm text-gray-500">Aucune opération</div>`}

          <!-- Dépenses mensuelles fixes (banque supplémentaire) -->
          <div class="border-t border-dark-400/30">
            <div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/30">
              <div class="flex items-center gap-2">
                <svg class="w-3.5 h-3.5 text-amber-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg>
                <span class="text-[11px] font-semibold text-gray-300">Dépenses mensuelles</span>
                <span class="text-[10px] text-gray-500">${bank.mensCochees.length}/${bank.mensLignes.length}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-medium text-accent-red">${formatCurrencyCents(bank.totalMensCoche)}</span>
                <button data-add-mensuel-extra="${bank.id}" class="text-accent-amber hover:text-accent-amber/80 text-[11px] font-bold transition ml-2" title="Ajouter une dépense mensuelle récurrente">+</button>
              </div>
            </div>
            ${ligneReste(bank.mensLignes, bank.mensCochees, bank.solde)}
            <div class="divide-y divide-dark-400/10">
              ${bank.mensLignes.map(d => {
                const checked = bank.mensCochees.includes(d.id);
                return `
              <div class="flex items-center justify-between pl-4 pr-3 py-px hover:bg-dark-600/30 transition cursor-grab active:cursor-grabbing extra-mc-drag-row" draggable="true" data-drag-extra-mc="${bank.id}::${d.id}">
                <div class="flex items-center gap-2 min-w-0">
                  <svg class="w-3 h-4 text-gray-600 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/>
                    <circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/>
                    <circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/>
                  </svg>
                  <input type="checkbox" data-extra-mensuel="${bank.id}::${d.id}" ${checked ? 'checked' : ''} ${monthIsClosed ? 'disabled' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900 text-accent-amber focus:ring-accent-amber/40 cursor-pointer">
                  <span class="text-[11px] ${checked ? 'text-gray-500 line-through' : 'text-gray-200'} cursor-pointer" data-extra-mc-edit="${bank.id}::${d.id}">${d.nom}</span>${badgeProchain(d)}
                </div>
                <div class="flex items-center gap-2 flex-shrink-0">
                  <span class="text-[11px] font-medium ${checked ? 'text-gray-600' : 'text-gray-100'} cursor-pointer" data-extra-mc-edit="${bank.id}::${d.id}">${formatCurrencyCents(d.montant)}</span>
                  <button data-extra-mc-del="${bank.id}::${d.id}" class="btn-delete text-xs">✕</button>
                </div>
              </div>`;
              }).join('')}
              ${bank.mensLignes.length === 0 ? `<p class="px-4 py-1 text-[10px] text-gray-600">Aucune ligne récurrente — le « + » ci-dessus en ajoute une (loyer, abonnement…).</p>` : ''}
            </div>
          </div>

          <!-- Apports mensuels (banque supplémentaire) -->
          <div class="border-t border-dark-400/30">
            <div class="flex items-center justify-between px-3 py-0.5 bg-dark-700/30">
              <div class="flex items-center gap-2">
                <svg class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 19V5m0 0l-5 5m5-5l5 5"/></svg>
                <span class="text-[11px] font-semibold text-gray-300">Apports mensuels</span>
                <span class="text-[10px] text-gray-500">${bank.apCoches.length}/${bank.apLignes.length}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-medium text-emerald-400">+${formatCurrencyCents(bank.totalApCoche)}</span>
                <button data-add-apport-extra="${bank.id}" class="text-emerald-400 hover:text-emerald-400/80 text-[11px] font-bold transition ml-2" title="Ajouter un apport mensuel récurrent">+</button>
              </div>
            </div>
            <div class="divide-y divide-dark-400/10">
              ${bank.apLignes.map(d => {
                const checked = bank.apCoches.includes(d.id);
                return `
              <div class="flex items-center justify-between pl-4 pr-3 py-px hover:bg-dark-600/30 transition cursor-grab active:cursor-grabbing extra-ap-drag-row" draggable="true" data-drag-extra-ap="${bank.id}::${d.id}">
                <div class="flex items-center gap-2 min-w-0">
                  <svg class="w-3 h-4 text-gray-600 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/>
                    <circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/>
                    <circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/>
                  </svg>
                  <input type="checkbox" data-extra-apport="${bank.id}::${d.id}" ${checked ? 'checked' : ''} ${monthIsClosed ? 'disabled' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900 text-emerald-500 focus:ring-emerald-500/40 cursor-pointer">
                  <span class="text-[11px] ${checked ? 'text-gray-200' : 'text-gray-500 line-through'} cursor-pointer" data-extra-ap-edit="${bank.id}::${d.id}">${d.nom}</span>${badgeProchain(d)}
                </div>
                <div class="flex items-center gap-2 flex-shrink-0">
                  <span class="text-[11px] font-medium ${checked ? 'text-emerald-400' : 'text-gray-600 line-through'} cursor-pointer" data-extra-ap-edit="${bank.id}::${d.id}">+${formatCurrencyCents(d.montant)}</span>
                  <button data-extra-ap-del="${bank.id}::${d.id}" class="btn-delete text-xs">✕</button>
                </div>
              </div>`;
              }).join('')}
            </div>
          </div>
        </div>
        `).join('')}

        ${extraBanks.length === 0 ? `
        <!-- Add bank button -->
        <div id="btn-add-bank" class="card-dark rounded-xl overflow-hidden flex flex-col items-center justify-center cursor-pointer hover:border-cyan-400/30 hover:bg-dark-600/20 transition min-h-[120px] border border-dashed border-dark-400/30" style="order:99">
          <svg class="w-10 h-10 text-gray-600 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15"/>
          </svg>
          <span class="text-sm text-gray-500">Ajouter une banque</span>
        </div>
        ` : ''}
      </div>

      ${noOps ? `
      <div class="card-dark rounded-xl p-8 text-center">
        <p class="text-gray-500">Aucune opération enregistrée. Cliquez sur "+ Ajouter un revenu" ou "+ Ajouter une dépense" pour commencer.</p>
      </div>
      ` : ''}

      ${archives.length > 0 ? `
      <!-- Archives groupées par année -->
      <div class="card-dark rounded-xl px-5 py-4">
        <h2 class="text-sm font-semibold text-gray-400 mb-3">Archives mensuelles</h2>
        <div class="space-y-2">
          ${(() => {
            const sorted = [...archives].sort((a, b) => b.mois.localeCompare(a.mois));
            const byYear = {};
            sorted.forEach(a => {
              const y = a.mois.slice(0, 4);
              (byYear[y] = byYear[y] || []).push(a);
            });
            const years = Object.keys(byYear).sort((a, b) => b.localeCompare(a));
            return years.map((y, yi) => `
          <details class="group/arch" ${yi === 0 ? 'open' : ''}>
            <summary class="flex items-center gap-2 cursor-pointer select-none py-1" style="list-style:none">
              <svg class="w-3 h-3 text-gray-600 transition-transform group-open/arch:rotate-90" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
              <span class="text-sm font-semibold text-gray-300">${y}</span>
              <span class="text-[10px] text-gray-600">${byYear[y].length} mois</span>
              ${anneesAvecBilan(archives).includes(Number(y)) ? `<button data-bilan-annee="${y}" class="ml-auto text-xs font-semibold text-accent-amber hover:opacity-75 transition px-2 py-1">✨ Ton wrap ${y}</button>` : ''}
            </summary>
            <div class="flex flex-wrap gap-1.5 pl-5 pt-1.5 pb-1">
              ${byYear[y].map(a => `
              <div class="flex items-center">
                <button class="archive-row px-3 py-1.5 rounded-lg bg-dark-600/40 border border-dark-400/20 text-xs text-gray-300 capitalize hover:bg-dark-600 hover:text-gray-100 hover:border-dark-300/40 transition" data-mois="${a.mois}">
                  ${new Date(a.mois + '-01').toLocaleDateString('fr-FR', { month: 'long' })}
                </button>
                ${a.mois === sorted[0].mois ? `<button data-unclose="${a.mois}" title="Déclôturer ce mois (annuler la clôture)" class="px-1 py-1.5 rounded-lg text-gray-600 hover:text-amber-400 hover:bg-dark-600/60 transition text-xs">⤺</button>` : ''}
              </div>`).join('')}
            </div>
          </details>`).join('');
          })()}
        </div>
      </div>
      ` : ''}
    </div>
  `;
}

export function mount(store, navigate) {
  _activeStore = store;
  const bankNames = store.getBankNames();
  const extraBanks = bankNames.extra || [];
  const COMPTES = [bankNames.secondary, bankNames.primary, ...extraBanks.map(b => b.name)];

  // Rename bank
  document.querySelectorAll('[data-rename-bank]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.renameBank; // 'primary', 'secondary', or 'extra-{id}'
      let currentName;
      if (key.startsWith('extra-')) {
        const bankId = key.replace('extra-', '');
        currentName = (extraBanks.find(b => b.id === bankId) || {}).name || '';
      } else {
        currentName = bankNames[key];
      }
      const body = inputField('nom', 'Nom de la banque', currentName);
      openModal('Renommer la banque', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        const newName = (data.nom || '').trim();
        if (!newName || newName === currentName) return;
        store.renameBank(key, newName);
        navigate('suivi-depenses');
      });
    });
  });

  // Section collapse/expand toggle
  document.querySelectorAll('[data-section-toggle]').forEach(header => {
    header.addEventListener('click', (e) => {
      // Don't toggle if clicking the + button or rename span
      if (e.target.closest('button') || e.target.closest('[data-section-rename]')) return;
      const key = header.dataset.sectionToggle;
      const collapsed = store.get('sectionCollapsed') || {};
      collapsed[key] = !collapsed[key];
      store.set('sectionCollapsed', collapsed);
      const body = document.querySelector(`[data-section-body="${key}"]`);
      const chevron = header.querySelector('svg');
      if (body) body.classList.toggle('hidden');
      if (chevron) chevron.classList.toggle('-rotate-90');
    });
  });

  // Section rename (double-click on title)
  document.querySelectorAll('[data-section-rename]').forEach(span => {
    span.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      const key = span.dataset.sectionRename;
      const names = store.get('sectionNames') || {};
      const defaults = { depMensuelles: 'Dépenses mensuelles', dcaTR: 'DCA & Investissements', revMensuels: 'Apports mensuels', prelevTR: 'Abonnements' };
      const current = names[key] || defaults[key] || '';
      const body = inputField('nom', 'Nom de la section', current);
      openModal('Renommer la section', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        const newName = (data.nom || '').trim();
        if (!newName || newName === current) return;
        names[key] = newName;
        store.set('sectionNames', names);
        navigate('suivi-depenses');
      });
    });
  });

  // Transfert d'argent : pocket → pocket, banque → banque, ou mixte
  document.getElementById('btn-transfer')?.addEventListener('click', () => {
    const selectClasses = 'w-full px-3 py-2.5 bg-dark-800 border border-dark-400/50 rounded-lg text-gray-200 focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-500/40 transition';
    const buildOptions = (selected) => {
      let html = `<optgroup label="Comptes">${COMPTES.map(b => `<option value="bank::${b}" ${`bank::${b}` === selected ? 'selected' : ''}>${b}</option>`).join('')}</optgroup>`;
      for (const b of COMPTES) {
        const pk = getBankPockets(store, bankNames, b);
        if (pk.length > 0) {
          html += `<optgroup label="Pockets — ${b}">${pk.map(p => `<option value="pocket::${b}::${p.id}" ${`pocket::${b}::${p.id}` === selected ? 'selected' : ''}>${optionPocket(p)}</option>`).join('')}</optgroup>`;
        }
      }
      return html;
    };
    const body = `
      ${inputField('date', 'Date', getToday(), 'date')}
      ${inputField('montant', 'Montant (€)', '', 'number', 'step="0.01" placeholder="Ex: 100"')}
      ${inputField('description', 'Description (optionnel)', '', 'text', 'placeholder="Ex: Réallocation budget"')}
      <div class="mb-4">
        <label class="block text-sm font-medium text-gray-300 mb-1.5">De</label>
        <select name="src" id="field-src" class="${selectClasses}">${buildOptions()}</select>
      </div>
      <div class="mb-4">
        <label class="block text-sm font-medium text-gray-300 mb-1.5">Vers</label>
        <select name="dst" id="field-dst" class="${selectClasses}">${buildOptions()}</select>
      </div>
      <p class="text-[11px] text-gray-500">Le transfert crée deux lignes dans le mois (débit / crédit). Entre pockets d'une même banque, les deux lignes s'annulent : le solde de la banque ne bouge pas, seuls les pockets sont ajustés.</p>
    `;
    openModal('Transférer de l\'argent', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      const montant = Number(data.montant) || 0;
      if (montant <= 0) { showModalError('Indique un montant supérieur à 0.'); return false; }
      if (!data.src || !data.dst || data.src === data.dst) { showModalError('Choisis une source et une destination différentes.'); return false; }
      const parse = (v) => {
        const parts = v.split('::');
        return parts[0] === 'bank' ? { bank: parts[1], pocket: null } : { bank: parts[1], pocket: parts[2] };
      };
      const src = parse(data.src);
      const dst = parse(data.dst);
      // Ajustements de pockets (montant positif = débit, négatif = crédit)
      if (src.pocket) deductFromPocket(store, bankNames, src.bank, src.pocket, montant);
      if (dst.pocket) deductFromPocket(store, bankNames, dst.bank, dst.pocket, -montant);
      // Le transfert apparait TOUJOURS dans les lignes du mois : une paire
      // debit/credit. Entre pockets d'une meme banque, les deux lignes
      // s'annulent — le solde de la banque ne bouge pas d'un centime.
      const mkId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const pkLabel = (bank, pid) => {
        if (!pid) return bank;
        const pk = getBankPockets(store, bankNames, bank).find(p => p.id === pid);
        return pk ? pk.label.replace(/^Pocket\s+/i, '') : bank;
      };
      const desc = data.description || `Transfert ${pkLabel(src.bank, src.pocket)} → ${pkLabel(dst.bank, dst.pocket)}`;
      const items = store.get('suiviDepenses') || [];
      items.unshift({ id: mkId(), date: data.date, description: desc, categorie: 'Virement', montant, compte: src.bank });
      store.set('suiviDepenses', items);
      const revenus = store.get('suiviRevenus') || [];
      revenus.unshift({ id: mkId(), type: 'revenu', date: data.date, description: desc, categorie: 'Virement', montant, compte: dst.bank });
      store.set('suiviRevenus', revenus);
      showToast('Transfert effectué ✓', 'success', 2500);
      navigate('suivi-depenses');
    });
  });

  // Archive month (clôture) — retroactive=true closes the previous month:
  // only ops dated up to that month are archived, later ops are kept
  const openClosureFlow = (monthKey, retroactive) => {
    const existingArchives = store.get('archiveDepenses') || [];
    if (existingArchives.some(a => a.mois === monthKey)) {
      openModal('Mois déjà clôturé', '<p class="text-gray-300 text-sm">Ce mois a déjà été clôturé.</p>', null);
      return;
    }
    const label = new Date(monthKey + '-01').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

    // Compute current final soldes
    const allItems = store.get('suiviDepenses') || [];
    const allRevenus = store.get('suiviRevenus') || [];
    const inScope = (op) => !retroactive || (op.date || '').slice(0, 7) <= monthKey;
    const items = allItems.filter(inScope);
    const revenus = allRevenus.filter(inScope);
    const depMensuelles = store.get('depensesMensuellesCIC') || [];
    const cicCochees = store.get('cicMensuellesCochees') || {};
    const cocheesThisMonth = cicCochees[monthKey] || [];
    const comptesCourants = store.get('actifs')?.comptesCourants || [];
    const baseSoldeCIC = Number(comptesCourants.find(c => c.id === 'cc-cic')?.solde) || 0;
    const baseSoldeTR = Number(comptesCourants.find(c => c.id === 'cc-trade')?.solde) || 0;
    const soldePrecedent = store.get('soldeMoisPrecedent') || {};
    const soldePrevCIC = Number(soldePrecedent.cic) || 0;
    const soldePrevTR = Number(soldePrecedent.tr) || 0;
    const totalCochees = depMensuelles.filter(d => cocheesThisMonth.includes(d.id)).reduce((s, d) => s + d.montant, 0);
    const revCIC = revenus.filter(r => r.compte === bankNames.primary).reduce((s, r) => s + (Number(r.montant) || 0), 0);
    const depCIC = items.filter(i => i.compte === bankNames.primary).reduce((s, i) => s + (Number(i.montant) || 0), 0);
    const apportsCICSnap = store.get('apportsMensuelsCIC') || [];
    const apCicCochesClose = (store.get('cicApportsCoches') || {})[monthKey] || [];
    const totalApportsCICClose = apportsCICSnap.filter(x => apCicCochesClose.includes(x.id)).reduce((s, x) => s + (Number(x.montant) || 0), 0);
    const finalSoldeCIC = baseSoldeCIC + soldePrevCIC + revCIC - depCIC - totalCochees + totalApportsCICClose;
    const revTR = revenus.filter(r => r.compte === bankNames.secondary).reduce((s, r) => s + (Number(r.montant) || 0), 0);
    const depTR = items.filter(i => i.compte === bankNames.secondary).reduce((s, i) => s + (Number(i.montant) || 0), 0);
    const trFeats = store.get('trFeatures') || {};
    const trInt = Number(trFeats.interets) || 0;
    const trRnd = Number(trFeats.roundup) || 0;
    const trConfirmedStore = store.get('trRecurringConfirmed') || {};
    const trConfMonth = trConfirmedStore[monthKey] || { expenses: [], revenues: [], prelevements: [] };
    const dcaList = store.get('dcaMensuelsTR') || [];
    const revMensList = store.get('revenusMensuelsTR') || [];
    const prelevList = store.get('prelevementsTR') || [];
    const archDcaConfirmed = dcaList.filter(d => (trConfMonth.expenses || []).includes(d.id)).reduce((s, d) => s + (Number(d.montant) || 0), 0);
    const archRevConfirmed = revMensList.filter(r => (trConfMonth.revenues || []).includes(r.id)).reduce((s, r) => s + (Number(r.montant) || 0), 0);
    const archPrelevConfirmed = prelevList.filter(p => (trConfMonth.prelevements || []).includes(p.id)).reduce((s, p) => s + (Number(p.montant) || 0), 0);
    const finalSoldeTR = baseSoldeTR + soldePrevTR + revTR + trInt - depTR - trRnd - archDcaConfirmed + archRevConfirmed - archPrelevConfirmed;

    // Extra banks final soldes
    const extraFinals = {};
    const mensuellesExtraSnap = store.get('mensuellesExtra') || {};
    const extraCochSnap = (store.get('extraMensuellesCochees') || {})[monthKey] || {};
    const apportsExtraSnap = store.get('apportsExtra') || {};
    const extraApCochSnap = (store.get('extraApportsCoches') || {})[monthKey] || {};
    for (const bank of extraBanks) {
      const base = Number(comptesCourants.find(c => c.id === 'cc-' + bank.id)?.solde) || 0;
      const prev = Number(soldePrecedent[bank.id]) || 0;
      const rev = revenus.filter(r => r.compte === bank.name).reduce((s, r) => s + (Number(r.montant) || 0), 0);
      const dep = items.filter(i => i.compte === bank.name).reduce((s, i) => s + (Number(i.montant) || 0), 0);
      const mensCoche = (mensuellesExtraSnap[bank.id] || []).filter(d => (extraCochSnap[bank.id] || []).includes(d.id)).reduce((s, d) => s + (Number(d.montant) || 0), 0);
      const apCoche = (apportsExtraSnap[bank.id] || []).filter(d => (extraApCochSnap[bank.id] || []).includes(d.id)).reduce((s, d) => s + (Number(d.montant) || 0), 0);
      extraFinals[bank.id] = base + prev + rev - dep - mensCoche + apCoche;
    }

    // Build archive summary
    const totalDepenses = items.reduce((s, i) => s + (Number(i.montant) || 0), 0) + totalCochees;
    const totalRevenus = revenus.reduce((s, r) => s + (Number(r.montant) || 0), 0);
    const categories = {};
    items.forEach(i => {
      const cat = i.categorie || 'Autre';
      categories[cat] = (categories[cat] || 0) + (Number(i.montant) || 0);
    });
    if (totalCochees > 0) categories['Mensuelles fixes'] = totalCochees;

    // Temps gagné : ce qui a été investi ce mois-ci, proposé et corrigeable
    const effort = moisComptable(store, monthKey);
    const pourMoi = (l) => (l || []).filter(x => !pourUnEnfant(store.getAll(), x)); // le plan ne compte que tes placements
    const investiPropose = effort ? investiVu(store.getAll(), monthKey, bilanBucketsArchive({ operations: pourMoi(items), revenus, depMensuelles: pourMoi(depMensuelles), cochees: cocheesThisMonth, dcaTR: pourMoi(dcaList), prelevTR: pourMoi(prelevList), trRecurringConfirmed: trConfMonth,
      meta: { mensuellesExtra: Object.fromEntries(Object.entries(mensuellesExtraSnap).map(([k, l]) => [k, pourMoi(l)])), extraMensCochees: extraCochSnap } }, reglesClassement(store)).investi) : 0;

    const body = `
      <div class="space-y-3 text-sm">
        <p class="text-gray-300">Archiver <span class="font-semibold text-gray-100 capitalize">${label}</span> et repartir sur un nouveau mois ?</p>
        <div class="bg-dark-700/50 rounded-lg p-3 space-y-1">
          <div class="flex justify-between"><span class="text-gray-400">Total revenus</span><span class="text-emerald-400 font-medium">${formatCurrencyCents(totalRevenus)}</span></div>
          <div class="flex justify-between"><span class="text-gray-400">Total dépenses</span><span class="text-accent-red font-medium">${formatCurrencyCents(totalDepenses)}</span></div>
          <div class="border-t border-dark-400/30 my-1"></div>
          <div class="flex justify-between items-center gap-2"><span class="text-gray-400">Solde final ${bankNames.primary}</span><input id="recal-cic" type="number" step="0.01" value="${finalSoldeCIC.toFixed(2)}" class="input-field w-28 text-right"></div>
          <div class="flex justify-between items-center gap-2"><span class="text-gray-400">Solde final ${bankNames.secondary}</span><input id="recal-tr" type="number" step="0.01" value="${finalSoldeTR.toFixed(2)}" class="input-field w-28 text-right"></div>
          ${extraBanks.map(bank => `<div class="flex justify-between items-center gap-2"><span class="text-gray-400">Solde final ${bank.name}</span><input id="recal-x-${bank.id}" type="number" step="0.01" value="${extraFinals[bank.id].toFixed(2)}" class="input-field w-28 text-right"></div>`).join('')}
        </div>
        ${effort ? `
        <div class="bg-dark-700/50 rounded-lg p-3">
          <div class="flex justify-between items-center gap-2"><label for="investi-mois" class="text-gray-300">Investi ce mois-ci</label><input id="investi-mois" type="number" step="0.01" min="0" inputmode="decimal" value="${investiPropose.toFixed(2)}" class="input-field w-28 text-right"></div>
          <p class="text-[11px] text-gray-500 mt-1">Ton plan prévoit ${formatCurrencyCents(effort.prevu)}. Corrige si besoin : c'est ce qui compte pour tes jours de liberté.</p>
        </div>` : ''}
        <p class="text-[11px] text-gray-500">Recalage au relevé : si un solde calculé diffère de ton vrai compte, corrige-le ici — le mois suivant repartira exactement du réel.</p>
        <p class="text-[11px] text-gray-500">Les soldes finaux deviendront les "soldes mois précédent" du mois suivant. ${retroactive ? `Seules les opérations datées jusqu'à fin ${label} seront archivées — celles du mois en cours sont conservées.` : 'Les opérations et coches seront remises à zéro.'}</p>
      </div>
    `;

    openModal('Clôturer le mois', body, () => {
      // Recalage au relevé : la valeur saisie remplace le solde calculé
      const lireRecal = (id, calc) => {
        const v = parseFloat(document.getElementById(id)?.value);
        return Number.isFinite(v) ? Math.round(v * 100) / 100 : calc;
      };
      const finalCICr = lireRecal('recal-cic', finalSoldeCIC);
      const investiSaisi = effort ? Math.max(0, lireRecal('investi-mois', investiPropose)) : 0; // lu avant que la fenêtre se ferme
      const finalTRr = lireRecal('recal-tr', finalSoldeTR);
      const extraFinalsR = {};
      for (const bank of extraBanks) extraFinalsR[bank.id] = lireRecal('recal-x-' + bank.id, extraFinals[bank.id]);
      // Save archive — include full operations for later review
      const archives = store.get('archiveDepenses') || [];
      // Snapshot all sub-line values for archive review
      const trFeatsSnap = store.get('trFeatures') || {};
      const paramsSnap = store.get('parametres') || {};
      const restInvSnap = store.get('restantInvestissement') || {};
      const restPeaSnap = store.get('restantPEA') || {};
      const soldeObligSnap = store.get('soldeObligatoire') || {};
      const labelsSnap = store.get('customLabels') || {};
      const archiveEntry = {
        mois: monthKey,
        total: totalDepenses,
        totalRevenus,
        count: items.length,
        categories,
        soldeFinalCIC: finalCICr,
        soldeFinalTR: finalTRr,
        operations: JSON.parse(JSON.stringify(items)),
        revenus: JSON.parse(JSON.stringify(revenus)),
        cochees: [...cocheesThisMonth],
        depMensuelles: JSON.parse(JSON.stringify(depMensuelles)),
        dcaTR: JSON.parse(JSON.stringify(store.get('dcaMensuelsTR') || [])),
        revMensuelsTR: JSON.parse(JSON.stringify(store.get('revenusMensuelsTR') || [])),
        prelevTR: JSON.parse(JSON.stringify(store.get('prelevementsTR') || [])),
        trRecurringConfirmed: JSON.parse(JSON.stringify((store.get('trRecurringConfirmed') || {})[monthKey] || { expenses: [], revenues: [] })),
        // Sub-line snapshots
        meta: {
          soldePrevCIC, soldePrevTR,
          // Bases comptes courants au moment de la clôture (pour afficher le
          // vrai "début de mois" = base + report ; le déclôturage n'y touche pas)
          baseCIC: baseSoldeCIC, baseTR: baseSoldeTR,
          extraBase: {},
          soldeObligCIC: Number(soldeObligSnap.cic) || 0,
          restantInvestTR: Number(restInvSnap.tr) || 0,
          restantPEATR: Number(restPeaSnap.tr) || 0,
          budgetNDF: paramsSnap.budgetNDF !== undefined ? Number(paramsSnap.budgetNDF) : 0,
          budgetQuotidien: paramsSnap.budgetQuotidien !== undefined ? Number(paramsSnap.budgetQuotidien) : 0,
          trInterets: Number(trFeatsSnap.interets) || 0,
          trSaveback: Number(trFeatsSnap.saveback) || 0,
          trRoundup: Number(trFeatsSnap.roundup) || 0,
          lblInterets: trFeatsSnap.lblInterets || 'Intérêts (2%/an)',
          lblSaveback: trFeatsSnap.lblSaveback || 'Saveback 1% → Bitcoin',
          lblRoundup: trFeatsSnap.lblRoundup || 'Round-up → CTO',
          lblSoldeDebutCIC: labelsSnap.soldeDebutMois_cic || 'Solde début de mois',
          lblSoldeDebutTR: labelsSnap.soldeDebutMois_tr || 'Solde début de mois',
          lblSoldeObligCIC: labelsSnap.soldeObligatoire_cic || 'Solde obligatoire',
          lblSoldeObligTR: labelsSnap.soldeObligatoire_tr || 'Solde obligatoire fin de mois',
          lblRestantInvest: labelsSnap.restantInvestissement || 'Pocket 1',
          lblRestantPEA: labelsSnap.restantPEA || 'Pocket 2',
          lblNDF: labelsSnap.aRecupererNDF || 'Pocket 3',
          lblEnveloppe: labelsSnap.enveloppeQuotidien || 'Pocket 4',
          extraPrev: {},
          extraOblig: {},
          budgetPockets: JSON.parse(JSON.stringify(store.get('budgetPockets') || {})),
          mensuellesExtra: JSON.parse(JSON.stringify(mensuellesExtraSnap)),
          extraMensCochees: JSON.parse(JSON.stringify(extraCochSnap)),
          apportsCIC: JSON.parse(JSON.stringify(apportsCICSnap)),
          apportsCICCoches: [...apCicCochesClose],
          apportsExtra: JSON.parse(JSON.stringify(apportsExtraSnap)),
          extraApCochees: JSON.parse(JSON.stringify(extraApCochSnap)),
        },
      };
      for (const bank of extraBanks) {
        archiveEntry['soldeFinal_' + bank.id] = extraFinalsR[bank.id];
        archiveEntry.meta.extraPrev[bank.id] = Number(soldePrecedent[bank.id]) || 0;
        archiveEntry.meta.extraBase[bank.id] = Number(comptesCourants.find(c => c.id === 'cc-' + bank.id)?.solde) || 0;
        const extraObligStore = store.get('soldeObligatoire') || {};
        archiveEntry.meta.extraOblig[bank.id] = Number(extraObligStore[bank.id]) || 0;
      }
      archives.push(archiveEntry);
      store.set('archiveDepenses', archives);

      // ---- Trajectoire reelle : photo du patrimoine net a chaque cloture ----
      // (soldes recales au releve + valorisation live des placements)
      try {
        const placLive = placementsAvecValoLive(store, store.get('actifs.placements') || []);
        const totPlac = placLive.reduce((s2, p2) => s2 + (Number(p2.valeur) || Number(p2.apport) || 0), 0);
        const totEp = (store.get('actifs.epargne') || []).reduce((s2, e2) => s2 + (Number(e2.solde) || 0), 0);
        const totImmo = (store.get('actifs.immobilier') || []).reduce((s2, i2) => s2 + (Number(i2.valeurActuelle) || 0), 0);
        const totDette = (store.get('passifs.emprunts') || []).reduce((s2, e2) => s2 + (Number(e2.capitalRestant) || 0), 0);
        const totCC = finalCICr + finalTRr + extraBanks.reduce((s2, b2) => s2 + (Number(extraFinalsR[b2.id]) || 0), 0);
        const histo = [...(store.get('histoPatrimoine') || [])].filter(h2 => h2.mois !== monthKey);
        histo.push({ mois: monthKey, cc: Math.round(totCC * 100) / 100, epargne: Math.round(totEp * 100) / 100,
          placements: Math.round(totPlac * 100) / 100, immo: totImmo, dettes: totDette,
          gainsRealises: Number(store.get('perfLive')?.gainsRealises) || 0, // repère pour le bilan de l'année suivante
          net: Math.round((totCC + totEp + totPlac + totImmo - totDette) * 100) / 100, ts: new Date().toISOString() });
        histo.sort((a2, b2) => a2.mois.localeCompare(b2.mois));
        store.set('histoPatrimoine', histo);
        // Le plan de l'année se fige avec la bonne ligne de départ (Projection)
        const planNeuf = figerSiBesoin(store, monthKey);
        if (planNeuf) setTimeout(() => showToast(`📌 Plan ${planNeuf.annee} figé : suis ton avance dans Projection.`, 'success', 6000), 3800);
      } catch (e2) { /* la photo n'empeche jamais la cloture */ }

      // Set solde mois précédent — subtract baseSolde to avoid double-counting
      // (baseSolde is always re-added from actifs on each render)
      const newPrev = {
        cic: Math.round((finalCICr - baseSoldeCIC) * 100) / 100, // au centime : pas de poussière de calcul
        tr: Math.round((finalTRr - baseSoldeTR) * 100) / 100,
        // Sans ces drapeaux, les migrations du render se rejouent et
        // re-soustraient la base des comptes courants (perte du montant de la base)
        _migrated: true,
        _migratedTR: true,
      };
      for (const bank of extraBanks) {
        const baseExtra = Number(comptesCourants.find(c => c.id === 'cc-' + bank.id)?.solde) || 0;
        newPrev[bank.id] = Math.round((extraFinalsR[bank.id] - baseExtra) * 100) / 100;
      }
      store.set('soldeMoisPrecedent', newPrev);

      // Carry forward pocket remaining balances before clearing ops
      // budgetNDF and budgetQuotidien carry as-is (already adjusted by deductFromPocket)
      const carryParams = store.get('parametres') || {};
      store.set('parametres', carryParams);

      // Clear archived operations (retroactive: keep current-month ops)
      store.set('suiviDepenses', retroactive ? allItems.filter(op => !inScope(op)) : []);
      store.set('suiviRevenus', retroactive ? allRevenus.filter(op => !inScope(op)) : []);

      // Keep cicMensuellesCochees and trRecurringConfirmed for the closed month
      // (their effects are baked into soldePrev; clearing them would allow
      // double-crediting pockets if the user re-checks items before the monthKey changes)

      // Reset TR features (monthly values already baked into soldePrev)
      const trF = store.get('trFeatures') || {};
      trF.interets = 0;
      trF.saveback = 0;
      trF.roundup = 0;
      store.set('trFeatures', trF);

      // Changements programmés « à partir du mois prochain » : appliqués ici,
      // après les snapshots d'archive (la déclôture peut donc les défaire)
      store.set('depensesMensuellesCIC', appliquerChangementsProgrammes(store.get('depensesMensuellesCIC')));
      store.set('apportsMensuelsCIC', appliquerChangementsProgrammes(store.get('apportsMensuelsCIC')));
      store.set('dcaMensuelsTR', appliquerChangementsProgrammes(store.get('dcaMensuelsTR')));
      store.set('revenusMensuelsTR', appliquerChangementsProgrammes(store.get('revenusMensuelsTR')));
      store.set('prelevementsTR', appliquerChangementsProgrammes(store.get('prelevementsTR')));
      const mensExProg = store.get('mensuellesExtra') || {};
      Object.keys(mensExProg).forEach(k => { mensExProg[k] = appliquerChangementsProgrammes(mensExProg[k]); });
      store.set('mensuellesExtra', mensExProg);
      const apExProg = store.get('apportsExtra') || {};
      Object.keys(apExProg).forEach(k => { apExProg[k] = appliquerChangementsProgrammes(apExProg[k]); });
      store.set('apportsExtra', apExProg);

      showToast(`Mois de ${label} clôturé ✓`, 'success', 3500);
      if (effort) { try { enregistrerMois(store, monthKey, investiSaisi); } catch (e3) { /* le temps gagné n'empêche jamais la clôture */ } }
      _bilanApresCloture = monthKey;
      navigate('suivi-depenses');
    });
  };

  // On ne clôture jamais sur des données périmées (appareil pas encore synchronisé)
  const avecDonneesFraiches = async (suite) => {
    if (store.donneesFraiches()) { suite(); return; }
    showToast('Vérification des dernières données…', 'info', 2500);
    if (await store.verifierFrais()) { suite(); return; }
    openModal('Clôture en attente', `
      <p class="text-sm text-gray-300 leading-relaxed">Cet appareil n'a pas pu vérifier qu'il a tes dernières saisies. Clôturer maintenant pourrait en oublier.</p>
      <p class="text-sm text-gray-400 leading-relaxed mt-2">Attends le retour de la synchronisation, ou clôture depuis l'appareil qui est à jour.</p>`, null);
  };

  document.getElementById('btn-archive-month')?.addEventListener('click', () => {
    avecDonneesFraiches(() => openClosureFlow(getCurrentMonthKey(), false));
  });

  // ── Rappel de clôture mensuelle : modal à l'arrivée tant que le mois précédent n'est pas archivé.
  // Rien ne s'archive automatiquement : le modal propose, l'utilisateur dispose.
  {
    const btnPrev = document.getElementById('btn-archive-prev-month');
    if (btnPrev) {
      const prevKey = getPreviousMonthKey();
      let rappel = '';
      try { rappel = localStorage.getItem('patrimoine-slv-rappel-mois') || ''; } catch (e) { /* ignore */ }
      const aujourdhui = new Date().toISOString().slice(0, 10);
      if (rappel !== `${prevKey}:${aujourdhui}`) {
        const libelle = new Date(prevKey + '-01').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
        setTimeout(() => store.quandFrais(() => {
          if (!btnPrev.isConnected || document.querySelector('#app-modal, .ba')) return;
          const modal = openModal(`Clôturer ${libelle} ?`, `
            <p class="text-sm text-gray-300 leading-relaxed">Le mois de <b class="capitalize">${libelle}</b> est terminé mais pas encore archivé.</p>
            <p class="text-xs text-gray-500 mt-2 leading-relaxed">Rien ne s'archive sans toi : tu peux d'abord retoucher les opérations du mois (coches, montants, oublis), puis lancer la clôture — un récapitulatif s'affichera avant l'archivage définitif.</p>
          `, () => { btnPrev.click(); });
          const ok = modal.querySelector('#modal-confirm');
          if (ok) ok.textContent = 'Clôturer maintenant';
          const ko = modal.querySelector('#modal-cancel');
          if (ko) {
            ko.textContent = "Retoucher d'abord";
            ko.addEventListener('click', () => { try { localStorage.setItem('patrimoine-slv-rappel-mois', `${prevKey}:${aujourdhui}`); } catch (e) { /* ignore */ } });
          }
        }), 400);
      }
    }
  }

  document.getElementById('btn-archive-prev-month')?.addEventListener('click', () => {
    avecDonneesFraiches(() => openClosureFlow(getPreviousMonthKey(), true));
  });

  // Add revenu
  document.getElementById('btn-add-revenu')?.addEventListener('click', () => {
    const revDefaultBank = COMPTES[0];
    const revPockets = getBankPockets(store, bankNames, revDefaultBank);
    const body = `
      ${inputField('date', 'Date', getToday(), 'date')}
      ${inputField('description', 'Description', '', 'text', 'placeholder="Ex: Salaire mars"')}
      ${categorieFieldHtml(store, 'revenus')}
      ${inputField('montant', 'Montant (€)', '', 'number', 'step="0.01" placeholder="Ex: 2500"')}
      <div class="mb-4">
        <label class="block text-sm font-medium text-gray-300 mb-1.5">Compte</label>
        <div class="flex gap-3">
          ${COMPTES.map((c, i) => `
            <label class="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-green-500/40 transition has-[:checked]:border-green-500 has-[:checked]:bg-green-500/10">
              <input type="radio" name="compte" value="${c}" ${i === 0 ? 'checked' : ''} class="w-4 h-4 text-green-500 bg-dark-800 border-dark-400 focus:ring-green-500/40">
              <span class="text-sm text-gray-200">${c}</span>
            </label>
          `).join('')}
        </div>
      </div>
      ${pocketSelectHtml(revPockets, 'aucun', 'Ajouter au pocket')}
      ${pocketSplitZoneHtml()}
    `;
    openModal('Ajouter un revenu', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      if (!(Number(data.montant) > 0)) { showModalError('Indique un montant supérieur à 0.'); return false; }
      data.compte = document.querySelector('input[name="compte"]:checked')?.value || bankNames.primary;
      const pocketId = document.getElementById('pocket-select')?.value || 'aucun';
      const split = lireSplitPockets(document.getElementById('modal-body'));
      if (split && !split.length) { showModalError('Ajoute au moins un pocket avec un montant (ou « revenir à un seul pocket »).'); return false; }
      const revenus = store.get('suiviRevenus') || [];
      const op = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...data };
      if (split && split.length) op.pockets = split;
      else if (pocketId !== 'aucun') op.pocket = pocketId;
      revenus.unshift(op);
      store.set('suiviRevenus', revenus);
      appliquerPocketsOp(store, bankNames, data.compte, pocketsDeOp(op), -1); // credit
      showToast('Revenu ajouté ✓', 'success', 2000);
      navigate('suivi-depenses');
    });
    setupPocketBankSync(store, bankNames);
    wireSplitPockets(store, bankNames);
    wireCategoryManager(document.getElementById('app-modal'), store, 'revenus');
  });

  // Edit bank solde
  document.querySelectorAll('[data-edit-solde]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ccId = btn.dataset.editSolde;
      const actifs = store.get('actifs') || {};
      const ccs = actifs.comptesCourants || [];
      const cc = ccs.find(c => c.id === ccId);
      const currentSolde = cc ? Number(cc.solde) || 0 : 0;
      let label = ccId === 'cc-cic' ? bankNames.primary : ccId === 'cc-trade' ? bankNames.secondary : (cc?.nom || 'Banque');
      const body = inputField('solde', `Solde ${label} (€)`, currentSolde, 'number', 'step="0.01"');
      openModal(`Modifier le solde ${label}`, body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        const newSolde = Number(data.solde) || 0;
        const oldSolde = cc ? Number(cc.solde) || 0 : 0;
        const delta = newSolde - oldSolde;
        if (cc) {
          cc.solde = newSolde;
        } else {
          ccs.push({ id: ccId, nom: label, solde: newSolde });
        }
        actifs.comptesCourants = ccs;
        store.set('actifs', actifs);
        if (delta !== 0) {
          const prevKey = ccId === 'cc-cic' ? 'cic' : ccId === 'cc-trade' ? 'tr' : ccId.replace('cc-', '');
          const prev = store.get('soldeMoisPrecedent') || {};
          prev[prevKey] = (Number(prev[prevKey]) || 0) - delta;
          store.set('soldeMoisPrecedent', prev);
        }
        navigate('suivi-depenses');
      });
    });
  });

  // Edit solde mois précédent
  document.querySelectorAll('[data-edit-prev]').forEach(el => {
    el.addEventListener('click', () => {
      const key = el.dataset.editPrev; // 'cic', 'tr', or extra bank id
      const extraBank = extraBanks.find(b => b.id === key);
      const bankLabel = key === 'cic' ? bankNames.primary : key === 'tr' ? bankNames.secondary : (extraBank?.name || 'Banque');
      const prev = store.get('soldeMoisPrecedent') || {};
      const comptes = store.get('actifs')?.comptesCourants || [];
      const ccId = key === 'cic' ? 'cc-cic' : key === 'tr' ? 'cc-trade' : 'cc-' + key;
      const baseSolde = Number(comptes.find(c => c.id === ccId)?.solde) || 0;
      const labels = store.get('customLabels') || {};
      const lblKey = `soldeDebutMois_${key}`;
      const currentLabel = labels[lblKey] || 'Solde début de mois';
      const current = baseSolde + (Number(prev[key]) || 0);
      const body = inputField('libelle', 'Libellé', currentLabel) + inputField('solde', `Montant ${bankLabel} (€)`, current, 'number', 'step="0.01"');
      openModal(`${currentLabel} — ${bankLabel}`, body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        prev[key] = (Number(data.solde) || 0) - baseSolde;
        store.set('soldeMoisPrecedent', prev);
        if (data.libelle && data.libelle !== currentLabel) {
          labels[lblKey] = data.libelle;
          store.set('customLabels', labels);
        }
        navigate('suivi-depenses');
      });
    });
  });

  // Audit du solde : décomposition exacte du calcul (clic sur le montant d'une carte)
  document.querySelectorAll('[data-audit-solde]').forEach(el => {
    el.addEventListener('click', () => {
      const a = (_auditSoldes || {})[el.dataset.auditSolde];
      if (!a) return;
      const ligne = (lbl, v, gras = false) => `
        <div class="flex items-center justify-between px-3 py-1.5 ${gras ? 'bg-dark-700/50' : ''} ${!gras && Math.abs(v) < 0.005 ? 'opacity-40' : ''}">
          <span class="text-xs ${gras ? 'font-semibold text-gray-200' : 'text-gray-400'}">${lbl}</span>
          <span class="text-sm ${gras ? 'font-bold text-gray-100' : `font-medium ${v < -0.005 ? 'text-red-400' : v > 0.005 ? 'text-emerald-400' : 'text-gray-500'}`}">${v > 0.005 && !gras ? '+' : ''}${formatCurrencyCents(v)}</span>
        </div>`;
      const body = `
        <p class="text-xs text-gray-500 mb-3">Le solde affiché est exactement la somme de ces lignes. Compare chacune à ton relevé réel : celle qui diverge est la cause de l'écart.</p>
        <div class="divide-y divide-dark-400/20 rounded-lg border border-dark-400/30 overflow-hidden">
          ${a.lignes.map(([lbl, v]) => ligne(lbl, v)).join('')}
          ${ligne('Solde affiché', a.total, true)}
        </div>
        ${el.dataset.auditSolde === 'tr' ? `<p class="text-[10px] text-gray-600 mt-3">Le Saveback n'apparaît pas ici : offert par Trade Republic, il n'entre jamais dans le solde.</p>` : ''}
        ${(() => {
          const pts = (store.get('pointagesReel') || {})[el.dataset.auditSolde] || [];
          if (!pts.length) return '';
          return `<div class="mt-3"><p class="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">Pointages du réel</p>${pts.slice(-4).reverse().map(pt => `
            <div class="flex items-center justify-between text-[11px] py-0.5 border-b border-dark-400/10">
              <span class="text-gray-500">${new Date(pt.ts).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
              <span class="text-gray-400">réel ${formatCurrencyCents(pt.reel)}</span>
              <span class="font-semibold ${Math.abs(pt.ecart) < 0.005 ? 'text-emerald-400' : 'text-red-400'}">${Math.abs(pt.ecart) < 0.005 ? '✓ exact' : (pt.ecart > 0 ? '+' : '') + formatCurrencyCents(pt.ecart)}</span>
            </div>`).join('')}</div>`;
        })()}
        <div class="mt-3 flex items-center gap-4">
          <button type="button" id="btn-pointer-reel" class="text-[11px] font-semibold text-accent-amber hover:brightness-110 transition">🎯 Pointer le réel</button>
          <button type="button" id="btn-voir-journal" class="text-[11px] text-gray-500 hover:text-accent-blue transition">📓 Journal des écritures</button>
        </div>`;
      openModal(`Détail du solde — ${a.banque}`, body, () => {});
      document.getElementById('btn-pointer-reel')?.addEventListener('click', () => {
        const cle = el.dataset.auditSolde;
        promptModal(`Solde réel ${a.banque} (€)`, '', (val) => {
          const reel = Math.round((parseFloat(String(val).replace(',', '.')) || 0) * 100) / 100;
          if (!(reel > 0)) return;
          const ecart = Math.round((reel - a.total) * 100) / 100;
          const tous = store.get('pointagesReel') || {};
          const liste = tous[cle] || [];
          liste.push({ ts: new Date().toISOString(), reel, horizon: Math.round(a.total * 100) / 100, ecart });
          while (liste.length > 60) liste.shift();
          tous[cle] = liste;
          store.set('pointagesReel', tous);
          showToast(Math.abs(ecart) < 0.005 ? 'Pointage ✓ — exact au centime' : `Pointage enregistré — écart ${ecart > 0 ? '+' : ''}${ecart.toFixed(2).replace('.', ',')} € (réel − Horizon)`, Math.abs(ecart) < 0.005 ? 'success' : 'warning', 5000);
        }, { label: 'Montant du relevé / de l\'appli', placeholder: 'Ex: 1109.38' });
      });
      document.getElementById('btn-voir-journal')?.addEventListener('click', () => {
        const j = (store.getJournal ? store.getJournal() : []).slice().reverse().slice(0, 150);
        const lignes = j.map(e => `
          <div class="px-2 py-1 border-b border-dark-400/10 ${e.src === 'distant' ? 'bg-amber-500/10' : ''}">
            <div class="flex items-center gap-2">
              <span class="text-[9px] uppercase ${e.src === 'distant' ? 'text-amber-400 font-bold' : 'text-gray-600'}">${e.src === 'distant' ? 'sync' : 'local'}</span>
              <span class="text-[9px] text-gray-500">${new Date(e.t).toLocaleString('fr-FR')}</span>
              <span class="text-[10px] text-gray-300 font-medium">${e.k}</span>
            </div>
            <p class="text-[10px] text-gray-400 break-all">${e.r}</p>
          </div>`).join('') || '<p class="text-xs text-gray-500 px-2 py-3">Journal vide — il se remplit à partir de maintenant.</p>';
        openModal('Journal des écritures', `
          <p class="text-xs text-gray-500 mb-2">Chaque modification des données de solde est tracée ici (sur ce navigateur uniquement, rien n'est envoyé). Une ligne <b class="text-amber-400">SYNC</b> = un autre appareil a réécrit ces données via la synchronisation. Si une ligne SYNC change un solde alors que tu n'avais rien fait sur l'autre appareil, c'est l'écrasement qu'on cherche — avec l'heure exacte et l'avant/après.</p>
          <div class="max-h-[50vh] overflow-y-auto rounded-lg border border-dark-400/30">${lignes}</div>`, () => {});
      });
    });
  });

  // Couleur du picto banque
  document.querySelectorAll('[data-bank-color]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.bankColor;
      const actuelle = bankIconCouleur(store, key);
      const body = `
        <p class="text-sm text-gray-400 mb-3">Choisis la couleur du picto de cette banque.</p>
        <div class="flex flex-wrap gap-2 mb-4">
          ${PICTO_PRESETS.map(c => `<button type="button" data-bic="${c}" class="w-8 h-8 rounded-full border-2 ${c.toLowerCase() === actuelle.toLowerCase() ? 'border-white' : 'border-transparent'} hover:border-white/60 transition" style="background:${c}"></button>`).join('')}
        </div>
        <div class="flex items-center gap-3">
          <label class="text-sm text-gray-400">Personnalisée</label>
          <input type="color" id="bic-input" value="${actuelle}" class="w-10 h-8 bg-transparent border border-dark-400/50 rounded cursor-pointer">
          <svg id="bic-preview" class="w-7 h-7 ml-auto" style="color:${actuelle}" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">${BANK_ICON_SVG}</svg>
        </div>`;
      openModal('Couleur du picto', body, () => {
        const colors = store.get('bankIconColors') || {};
        colors[key] = document.getElementById('bic-input')?.value || actuelle;
        store.set('bankIconColors', colors);
        navigate('suivi-depenses');
      });
      const inp = document.getElementById('bic-input');
      const prev = document.getElementById('bic-preview');
      inp?.addEventListener('input', () => { if (prev) prev.style.color = inp.value; });
      document.querySelectorAll('[data-bic]').forEach(b => {
        b.addEventListener('click', () => {
          if (inp) inp.value = b.dataset.bic;
          if (prev) prev.style.color = b.dataset.bic;
          document.querySelectorAll('[data-bic]').forEach(x => { x.classList.remove('border-white'); x.classList.add('border-transparent'); });
          b.classList.remove('border-transparent');
          b.classList.add('border-white');
        });
      });
    });
  });

  // Déplacer les blocs banque (gauche/droite)
  document.querySelectorAll('[data-bank-move]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [key, dirS] = btn.dataset.bankMove.split('::');
      const ordre = ordreCartesBanques(store);
      const i = ordre.indexOf(key);
      const j = i + Number(dirS);
      if (i < 0 || j < 0 || j >= ordre.length) return;
      [ordre[i], ordre[j]] = [ordre[j], ordre[i]];
      store.set('bankCardOrder', ordre);
      navigate('suivi-depenses');
    });
  });

  // Edit solde obligatoire
  document.querySelectorAll('[data-edit-oblig]').forEach(el => {
    el.addEventListener('click', () => {
      const key = el.dataset.editOblig;
      const obligPkId = 'oblig-' + key;
      const extraBankO = extraBanks.find(b => b.id === key);
      const bankLabel = key === 'cic' ? bankNames.primary : key === 'tr' ? bankNames.secondary : (extraBankO?.name || 'Banque');
      const oblig = store.get('soldeObligatoire') || {};
      const labels = store.get('customLabels') || {};
      const lblKey = `soldeObligatoire_${key}`;
      const currentLabel = labels[lblKey] || 'Solde obligatoire';
      const current = Number(oblig[key]) || 0;
      const pc = store.get('pocketColors') || {};
      const curBg = (pc[obligPkId] || {}).bg || 'gray';
      const curTx = (pc[obligPkId] || {}).text || 'amber';
      const body = inputField('libelle', 'Libellé', currentLabel) + inputField('solde', `Montant ${bankLabel} (€)`, current, 'number', 'step="0.01"')
        + colorPickerHtml('Couleur fond', 'color_bg', curBg)
        + colorPickerHtml('Couleur contenu', 'color_text', curTx);
      openModal(`${currentLabel} — ${bankLabel}`, body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        oblig[key] = Number(data.solde) || 0;
        store.set('soldeObligatoire', oblig);
        if (data.libelle && data.libelle !== currentLabel) {
          labels[lblKey] = data.libelle;
          store.set('customLabels', labels);
        }
        const bgVal = document.querySelector('input[name="color_bg"]:checked')?.value || curBg;
        const txVal = document.querySelector('input[name="color_text"]:checked')?.value || curTx;
        const colors = store.get('pocketColors') || {};
        colors[obligPkId] = { bg: bgVal, text: txVal };
        store.set('pocketColors', colors);
        navigate('suivi-depenses');
      });
    });
  });

  // Edit restant investissement
  document.querySelectorAll('[data-edit-restant-invest]').forEach(el => {
    el.addEventListener('click', () => {
      const labels = store.get('customLabels') || {};
      const currentLabel = labels.restantInvestissement || 'Pocket 1';
      const invest = store.get('restantInvestissement') || {};
      const current = Number(invest.tr) || 0;
      const pc = store.get('pocketColors') || {};
      const curBg = (pc.invest || {}).bg || 'gray';
      const curTx = (pc.invest || {}).text || 'blue';
      const pOblig = store.get('pocketObligatoire') || {};
      const isObligInvest = pOblig.invest === true;
      const body = inputField('libelle', 'Libellé', currentLabel) + inputField('montant', `Montant (€)`, current, 'number', 'step="0.01"')
        + obligatoireCheckboxHtml(isObligInvest)
        + colorPickerHtml('Couleur fond', 'color_bg', curBg) + colorPickerHtml('Couleur contenu', 'color_text', curTx);
      openModal(`${currentLabel} — ${bankNames.secondary}`, body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        invest.tr = Number(data.montant) || 0;
        store.set('restantInvestissement', invest);
        if (data.libelle && data.libelle !== currentLabel) { labels.restantInvestissement = data.libelle; store.set('customLabels', labels); }
        const ob = store.get('pocketObligatoire') || {};
        ob.invest = document.getElementById('field-obligatoire')?.checked === true;
        store.set('pocketObligatoire', ob);
        const colors = store.get('pocketColors') || {};
        colors.invest = { bg: document.querySelector('input[name="color_bg"]:checked')?.value || curBg, text: document.querySelector('input[name="color_text"]:checked')?.value || curTx };
        store.set('pocketColors', colors);
        navigate('suivi-depenses');
      });
    });
  });

  // Edit restant PEA
  document.querySelectorAll('[data-edit-restant-pea]').forEach(el => {
    el.addEventListener('click', () => {
      const labels = store.get('customLabels') || {};
      const currentLabel = labels.restantPEA || 'Pocket 2';
      const pea = store.get('restantPEA') || {};
      const current = Number(pea.tr) || 0;
      const pc = store.get('pocketColors') || {};
      const curBg = (pc.pea || {}).bg || 'gray';
      const curTx = (pc.pea || {}).text || 'blue';
      const pOblig = store.get('pocketObligatoire') || {};
      const isObligPea = pOblig.pea === true;
      const body = inputField('libelle', 'Libellé', currentLabel) + inputField('montant', `Montant (€)`, current, 'number', 'step="0.01"')
        + obligatoireCheckboxHtml(isObligPea)
        + colorPickerHtml('Couleur fond', 'color_bg', curBg) + colorPickerHtml('Couleur contenu', 'color_text', curTx);
      openModal(`${currentLabel} — ${bankNames.secondary}`, body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        pea.tr = Number(data.montant) || 0;
        store.set('restantPEA', pea);
        if (data.libelle && data.libelle !== currentLabel) { labels.restantPEA = data.libelle; store.set('customLabels', labels); }
        const ob = store.get('pocketObligatoire') || {};
        ob.pea = document.getElementById('field-obligatoire')?.checked === true;
        store.set('pocketObligatoire', ob);
        const colors = store.get('pocketColors') || {};
        colors.pea = { bg: document.querySelector('input[name="color_bg"]:checked')?.value || curBg, text: document.querySelector('input[name="color_text"]:checked')?.value || curTx };
        store.set('pocketColors', colors);
        navigate('suivi-depenses');
      });
    });
  });

  // Edit budget NDF
  document.querySelectorAll('[data-edit-budget-ndf]').forEach(el => {
    el.addEventListener('click', () => {
      const labels = store.get('customLabels') || {};
      const currentLabel = labels.aRecupererNDF || 'Pocket 3';
      const params = store.get('parametres') || {};
      const current = params.budgetNDF !== undefined ? Number(params.budgetNDF) : (store.get('budgetNDF') !== undefined ? Number(store.get('budgetNDF')) : 0);
      const pc = store.get('pocketColors') || {};
      const curBg = (pc.ndf || {}).bg || 'gray';
      const curTx = (pc.ndf || {}).text || 'purple';
      const pOblig = store.get('pocketObligatoire') || {};
      const isObligNdf = pOblig.ndf !== false;
      const body = inputField('libelle', 'Libellé', currentLabel) + inputField('budget', 'Montant (€)', current, 'number', 'step="0.01"')
        + obligatoireCheckboxHtml(isObligNdf)
        + colorPickerHtml('Couleur fond', 'color_bg', curBg) + colorPickerHtml('Couleur contenu', 'color_text', curTx);
      openModal(`${currentLabel} — ${bankNames.secondary}`, body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        const p = store.get('parametres') || {};
        p.budgetNDF = Number(data.budget) || 0;
        store.set('parametres', p);
        if (data.libelle && data.libelle !== currentLabel) { labels.aRecupererNDF = data.libelle; store.set('customLabels', labels); }
        const ob = store.get('pocketObligatoire') || {};
        ob.ndf = document.getElementById('field-obligatoire')?.checked !== false;
        store.set('pocketObligatoire', ob);
        const colors = store.get('pocketColors') || {};
        colors.ndf = { bg: document.querySelector('input[name="color_bg"]:checked')?.value || curBg, text: document.querySelector('input[name="color_text"]:checked')?.value || curTx };
        store.set('pocketColors', colors);
        navigate('suivi-depenses');
      });
    });
  });

  // Edit budget quotidien
  document.querySelectorAll('[data-edit-budget-quotidien]').forEach(el => {
    el.addEventListener('click', () => {
      const labels = store.get('customLabels') || {};
      const currentLabel = labels.enveloppeQuotidien || 'Pocket 4';
      const paramsQ = store.get('parametres') || {};
      const current = paramsQ.budgetQuotidien !== undefined ? Number(paramsQ.budgetQuotidien) : (store.get('budgetQuotidien') !== undefined ? Number(store.get('budgetQuotidien')) : 0);
      const pc = store.get('pocketColors') || {};
      const curBg = (pc.quotidien || {}).bg || 'gray';
      const curTx = (pc.quotidien || {}).text || 'gray';
      const pOblig = store.get('pocketObligatoire') || {};
      const isObligQuot = pOblig.quotidien === true;
      const body = inputField('libelle', 'Libellé', currentLabel) + inputField('budget', 'Montant (€)', current, 'number', 'step="0.01"')
        + obligatoireCheckboxHtml(isObligQuot)
        + colorPickerHtml('Couleur fond', 'color_bg', curBg)
        + colorPickerHtml('Couleur contenu', 'color_text', curTx);
      openModal(`${currentLabel} — ${bankNames.secondary}`, body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        const pQ = store.get('parametres') || {};
        pQ.budgetQuotidien = Number(data.budget) || 0;
        store.set('parametres', pQ);
        const ob = store.get('pocketObligatoire') || {};
        ob.quotidien = document.getElementById('field-obligatoire')?.checked === true;
        store.set('pocketObligatoire', ob);
        if (data.libelle && data.libelle !== currentLabel) {
          labels.enveloppeQuotidien = data.libelle;
          store.set('customLabels', labels);
        }
        const bgVal = document.querySelector('input[name="color_bg"]:checked')?.value || curBg;
        const txVal = document.querySelector('input[name="color_text"]:checked')?.value || curTx;
        const colors = store.get('pocketColors') || {};
        colors.quotidien = { bg: bgVal, text: txVal };
        store.set('pocketColors', colors);
        navigate('suivi-depenses');
      });
    });
  });

  // Edit TR features (Intérêts, Saveback, Round-up)
  const trFeatureMeta = {
    interets: { valueKey: 'interets', lblKey: 'lblInterets', defaultLbl: 'Intérêts (2%/an)' },
    saveback: { valueKey: 'saveback', lblKey: 'lblSaveback', defaultLbl: 'Saveback 1% → Bitcoin' },
    roundup: { valueKey: 'roundup', lblKey: 'lblRoundup', defaultLbl: 'Round-up → CTO' },
  };
  document.querySelectorAll('[data-edit-tr-feature]').forEach(el => {
    el.addEventListener('click', () => {
      const feat = el.dataset.editTrFeature;
      const meta = trFeatureMeta[feat];
      const trFeatures = store.get('trFeatures') || {};
      const currentLabel = trFeatures[meta.lblKey] || meta.defaultLbl;
      const currentValue = Number(trFeatures[meta.valueKey]) || 0;
      const pc = store.get('pocketColors') || {};
      const defaultColors = { saveback: { bg: 'amber', text: 'amber' }, roundup: { bg: 'red', text: 'red' }, interets: { bg: 'emerald', text: 'emerald' } };
      const curBg = (pc[feat] || defaultColors[feat] || {}).bg || 'gray';
      const curTx = (pc[feat] || defaultColors[feat] || {}).text || 'gray';
      const body = inputField('libelle', 'Libellé', currentLabel) + inputField('montant', 'Montant (€)', currentValue.toFixed(2), 'number', 'step="0.01"')
        + (feat === 'saveback' ? `
          <div class="rounded-lg bg-amber-500/5 border border-amber-500/15 p-3 mb-4">
            <p class="text-[11px] text-amber-300/90 font-semibold mb-2">Saveback automatique</p>
            <p class="text-[10px] text-gray-500 leading-relaxed mb-3">1 % de chaque dépense <b class="text-gray-400">CB</b> sur ${bankNames.secondary} est ajouté ici automatiquement — offert par Trade Republic (jamais déduit du solde), plafonné à ${SAVEBACK_PLAFOND_MOIS} €/mois. À la clôture, le montant repart à zéro : il a été investi dans le produit cible.</p>
            ${inputField('produit', 'Produit cible', trFeatures.savebackProduit || '', 'text', 'placeholder="Ex: Bitcoin, ETF MSCI World, action…"')}
            ${inputField('isin', 'ISIN (optionnel)', trFeatures.savebackIsin || '', 'text', 'placeholder="Ex: IE00B4L5Y983"')}
          </div>` : '')
        + (feat === 'interets' ? `
          <div class="rounded-lg bg-emerald-500/5 border border-emerald-500/15 p-3 mb-4">
            <p class="text-[11px] text-emerald-300/90 font-semibold mb-2">Versement réel Trade Republic</p>
            <p class="text-[10px] text-gray-500 leading-relaxed mb-2">Pour rester au centime près : saisis dans « Montant » le chiffre <b class="text-gray-400">exactement versé par TR</b> (ligne « Intérêts » de début de mois dans l'appli). Une estimation ne peut pas tomber juste — TR calcule sur ton solde quotidien réel et les jours exacts du mois.</p>
            <p class="text-[10px] text-gray-400 mb-3">Estimation indicative du mois en cours : <b id="int-estime" class="text-emerald-300">…</b> <span class="text-gray-600">(solde actuel × taux × jours écoulés ÷ 365)</span></p>
            ${inputField('taux', 'Taux annuel (%)', (Number(trFeatures.interetsTaux) || 0.02) * 100, 'number', 'step="0.01"')}
          </div>` : '')
        + (feat === 'roundup' ? `
          <div class="rounded-lg bg-red-500/5 border border-red-500/15 p-3 mb-4">
            <p class="text-[11px] text-red-300/90 font-semibold mb-2">Round-up automatique</p>
            <p class="text-[10px] text-gray-500 leading-relaxed mb-3">Chaque dépense <b class="text-gray-400">CB</b> sur ${bankNames.secondary} investit le complément à l'euro supérieur (1,50 € → 0,50 €) — une dépense ronde (10 €) investit 1 €. Le tout multiplié par le boost, <b class="text-gray-400">débité de ton solde</b>. À la clôture, le montant repart à zéro : il a été investi dans le produit cible.</p>
            <label class="flex items-center gap-2 mb-3 cursor-pointer">
              <input type="checkbox" id="ru-actif" ${trFeatures.roundupActif === false ? '' : 'checked'} class="w-4 h-4 rounded border-dark-400 bg-dark-900 text-red-500 focus:ring-red-500/40">
              <span class="text-xs text-gray-200">Round-up automatique activé</span>
            </label>
            <div class="mb-3">
              <label class="block text-xs font-medium text-gray-300 mb-1">Boost</label>
              <div class="flex gap-1.5 flex-wrap">
                ${ROUNDUP_BOOSTS.map(b => `
                <label class="cursor-pointer px-3 py-1.5 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-red-500/40 has-[:checked]:border-red-500 has-[:checked]:bg-red-500/10 transition">
                  <input type="radio" name="ru_boost" value="${b}" ${b === (Number(trFeatures.roundupBoost) || 1) ? 'checked' : ''} class="sr-only">
                  <span class="text-xs text-gray-200 font-medium">x${b}</span>
                </label>`).join('')}
              </div>
            </div>
            ${inputField('produit', 'Produit cible', trFeatures.roundupProduit || '', 'text', 'placeholder="Ex: ETF S&P 500, action, crypto…"')}
            ${inputField('isin', 'ISIN (optionnel)', trFeatures.roundupIsin || '', 'text', 'placeholder="Ex: IE00B5BMR087"')}
          </div>` : '')
        + colorPickerHtml('Couleur fond', 'color_bg', curBg)
        + colorPickerHtml('Couleur contenu', 'color_text', curTx);
      openModal(currentLabel, body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        trFeatures[meta.valueKey] = Number(data.montant) || 0;
        if (data.libelle) trFeatures[meta.lblKey] = data.libelle;
        if (feat === 'saveback') {
          trFeatures.savebackProduit = (data.produit || '').trim();
          trFeatures.savebackIsin = (data.isin || '').trim().toUpperCase();
          // Le produit cible pilote le libellé du bloc (sauf si laissé vide)
          if (trFeatures.savebackProduit) trFeatures.lblSaveback = `Saveback 1% → ${trFeatures.savebackProduit}`;
        }
        if (feat === 'roundup') {
          trFeatures.roundupActif = !!document.getElementById('ru-actif')?.checked;
          trFeatures.roundupBoost = Number(document.querySelector('input[name="ru_boost"]:checked')?.value) || 1;
          trFeatures.roundupProduit = (data.produit || '').trim();
          trFeatures.roundupIsin = (data.isin || '').trim().toUpperCase();
          if (trFeatures.roundupProduit) trFeatures.lblRoundup = `Round-up${trFeatures.roundupBoost > 1 ? ' x' + trFeatures.roundupBoost : ''} → ${trFeatures.roundupProduit}`;
        }
        if (feat === 'interets' && data.taux !== undefined) {
          trFeatures.interetsTaux = (Number(data.taux) || 2) / 100;
        }
        store.set('trFeatures', trFeatures);
        const bgVal = document.querySelector('input[name="color_bg"]:checked')?.value || curBg;
        const txVal = document.querySelector('input[name="color_text"]:checked')?.value || curTx;
        const colors = store.get('pocketColors') || {};
        colors[feat] = { bg: bgVal, text: txVal };
        store.set('pocketColors', colors);
        navigate('suivi-depenses');
      });
      if (feat === 'interets') {
        // Estimation indicative : solde TR hors tuile × taux × jours écoulés du mois ÷ 365
        const base = ((_auditSoldes || {}).tr?.total || 0) - currentValue;
        const taux = Number(trFeatures.interetsTaux) || 0.02;
        const est = base * taux * new Date().getDate() / 365;
        const elEst = document.getElementById('int-estime');
        if (elEst) elEst.textContent = formatCurrencyCents(Math.max(0, est));
      }
    });
  });

  // Delete budget line
  document.querySelectorAll('[data-del-budget]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = btn.dataset.delBudget;
      if (key.startsWith('oblig-')) {
        const bankKey = key.replace('oblig-', '');
        const oblig = store.get('soldeObligatoire') || {};
        delete oblig[bankKey];
        store.set('soldeObligatoire', oblig);
      } else if (key === 'invest') {
        const inv = store.get('restantInvestissement') || {};
        delete inv.tr;
        store.set('restantInvestissement', inv);
      } else if (key === 'pea') {
        const pea = store.get('restantPEA') || {};
        delete pea.tr;
        store.set('restantPEA', pea);
      } else if (key === 'ndf') {
        const p = store.get('parametres') || {};
        delete p.budgetNDF;
        store.set('parametres', p);
      } else if (key === 'quotidien') {
        const p = store.get('parametres') || {};
        delete p.budgetQuotidien;
        store.set('parametres', p);
      } else if (key.startsWith('feat-')) {
        const feat = key.replace('feat-', '');
        const trFeatures = store.get('trFeatures') || {};
        delete trFeatures[feat];
        const lblKey = 'lbl' + feat.charAt(0).toUpperCase() + feat.slice(1);
        delete trFeatures[lblKey];
        store.set('trFeatures', trFeatures);
      }
      navigate('suivi-depenses');
    });
  });

  // Add budget line — always opens a create form for a new pocket
  document.querySelectorAll('[data-add-budget]').forEach(btn => {
    btn.addEventListener('click', () => {
      const bankKey = btn.dataset.addBudget;
      const body = inputField('libelle', 'Nom', '', 'text', 'placeholder="Ex: Vacances, Épargne..."') + inputField('montant', 'Montant (€)', '', 'number', 'step="0.01" placeholder="Ex: 500"')
        + obligatoireCheckboxHtml(true)
        + colorPickerHtml('Couleur fond', 'color_bg', 'gray')
        + colorPickerHtml('Couleur contenu', 'color_text', 'blue');
      openModal('Nouveau pocket', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        const label = (data.libelle || '').trim();
        const amount = Number(data.montant) || 0;
        if (!label) return;
        const pockets = store.get('budgetPockets') || {};
        if (!pockets[bankKey]) pockets[bankKey] = [];
        const newId = 'pocket-' + Date.now();
        const oblig = document.getElementById('field-obligatoire')?.checked !== false;
        pockets[bankKey].push({ id: newId, label, amount, obligatoire: oblig });
        store.set('budgetPockets', pockets);
        const bgVal = document.querySelector('input[name="color_bg"]:checked')?.value || 'gray';
        const txVal = document.querySelector('input[name="color_text"]:checked')?.value || 'blue';
        const colors = store.get('pocketColors') || {};
        colors[newId] = { bg: bgVal, text: txVal };
        store.set('pocketColors', colors);
        navigate('suivi-depenses');
      });
    });
  });

  // Edit custom pocket
  document.querySelectorAll('[data-edit-pocket]').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-del-pocket]')) return;
      const pocketId = el.dataset.editPocket;
      const bankKey = el.dataset.pocketBank;
      const pockets = store.get('budgetPockets') || {};
      const arr = pockets[bankKey] || [];
      const pocket = arr.find(p => p.id === pocketId);
      if (!pocket) return;
      const pc = store.get('pocketColors') || {};
      const curBg = (pc[pocketId] || {}).bg || 'gray';
      const curTx = (pc[pocketId] || {}).text || 'blue';
      const isOblig = pocket.obligatoire !== false;
      const body = inputField('libelle', 'Nom', pocket.label) + inputField('montant', 'Montant (€)', pocket.amount, 'number', 'step="0.01"')
        + obligatoireCheckboxHtml(isOblig)
        + colorPickerHtml('Couleur fond', 'color_bg', curBg)
        + colorPickerHtml('Couleur contenu', 'color_text', curTx);
      openModal('Modifier le pocket', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        pocket.label = (data.libelle || '').trim() || pocket.label;
        pocket.amount = Number(data.montant) || 0;
        pocket.obligatoire = document.getElementById('field-obligatoire')?.checked !== false;
        store.set('budgetPockets', pockets);
        const bgVal = document.querySelector('input[name="color_bg"]:checked')?.value || curBg;
        const txVal = document.querySelector('input[name="color_text"]:checked')?.value || curTx;
        const colors = store.get('pocketColors') || {};
        colors[pocketId] = { bg: bgVal, text: txVal };
        store.set('pocketColors', colors);
        navigate('suivi-depenses');
      });
    });
  });

  // Delete custom pocket
  document.querySelectorAll('[data-del-pocket]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pocketId = btn.dataset.delPocket;
      const bankKey = btn.dataset.pocketBank;
      const pockets = store.get('budgetPockets') || {};
      if (pockets[bankKey]) {
        pockets[bankKey] = pockets[bankKey].filter(p => p.id !== pocketId);
        store.set('budgetPockets', pockets);
      }
      navigate('suivi-depenses');
    });
  });

  // Add expense
  document.getElementById('btn-add-expense')?.addEventListener('click', () => {
    const defaultBank = COMPTES[0];
    const defaultPockets = getBankPockets(store, bankNames, defaultBank);
    const body = `
      ${inputField('date', 'Date', getToday(), 'date')}
      ${inputField('description', 'Description', '', 'text', 'placeholder="Ex: Courses Carrefour"')}
      ${categorieFieldHtml(store, 'depenses')}
      ${inputField('montant', 'Montant (€)', '', 'number', 'step="0.01" placeholder="Ex: 45.50"')}
      <div class="mb-4">
        <label class="block text-sm font-medium text-gray-300 mb-1.5">Compte</label>
        <div class="flex gap-3">
          ${COMPTES.map((c, i) => `
            <label class="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-accent-blue/40 transition has-[:checked]:border-accent-blue has-[:checked]:bg-accent-blue/10">
              <input type="radio" name="compte" value="${c}" ${i === 0 ? 'checked' : ''} class="w-4 h-4 text-accent-blue bg-dark-800 border-dark-400 focus:ring-accent-blue/40">
              <span class="text-sm text-gray-200">${c}</span>
            </label>
          `).join('')}
        </div>
      </div>
      ${paiementFieldHtml('cb')}
      ${pocketSelectHtml(defaultPockets)}
      ${pocketSplitZoneHtml()}
      ${champPourQui(store)}
    `;
    openModal('Ajouter une dépense', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      if (!(Number(data.montant) > 0)) { showModalError('Indique un montant supérieur à 0.'); return false; }
      data.compte = document.querySelector('input[name="compte"]:checked')?.value || bankNames.primary;
      data.paiement = document.querySelector('input[name="paiement"]:checked')?.value || 'cb';
      const pocketId = document.getElementById('pocket-select')?.value || 'aucun';
      const split = lireSplitPockets(document.getElementById('modal-body'));
      if (split && !split.length) { showModalError('Ajoute au moins un pocket avec un montant (ou « revenir à un seul pocket »).'); return false; }
      const items = store.get('suiviDepenses') || [];
      const op = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...data };
      appliquerPourQui(op);
      if (split && split.length) op.pockets = split;
      else if (pocketId !== 'aucun') op.pocket = pocketId;
      // Saveback (offert, hors solde) + Round-up (débité du solde) sur les dépenses CB Trade Republic
      if (savebackEligible(op.paiement, op.compte, bankNames.secondary)) {
        const sb = crediterSaveback(store, op.montant);
        if (sb > 0) op.sb = sb;
        // Pas de Round-up sur les NDF (Saveback seul)
        if ((op.categorie || '').toLowerCase() !== 'ndf') {
          const ru = crediterRoundup(store, op.montant);
          if (ru > 0) op.ru = ru;
        }
      }
      items.unshift(op);
      store.set('suiviDepenses', items);
      const alerte = avertissementPockets(store, bankNames, data.compte, pocketsDeOp(op), Number(data.montant));
      appliquerPocketsOp(store, bankNames, data.compte, pocketsDeOp(op), 1);
      const bonus = [op.sb ? `Saveback +${op.sb.toFixed(2).replace('.', ',')} €` : '', op.ru ? `Round-up ${op.ru.toFixed(2).replace('.', ',')} € investis` : ''].filter(Boolean).join(' · ');
      if (alerte) showToast(`Dépense ajoutée ✓ — ⚠ ${alerte}`, 'warning', 7000);
      else showToast(bonus ? `Dépense ajoutée ✓ · ${bonus}` : 'Dépense ajoutée ✓', 'success', 2500);
      navigate('suivi-depenses');
    });
    setupPocketBankSync(store, bankNames);
    wireSplitPockets(store, bankNames);
    wireCategoryManager(document.getElementById('app-modal'), store, 'depenses');
  });

  // Edit expense
  document.querySelectorAll('[data-edit-expense]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.editExpense;
      const items = store.get('suiviDepenses') || [];
      const item = items.find(i => i.id === id);
      if (!item) return;
      const curAff = getCurrentAffectation(item);
      const editPockets = getBankPockets(store, bankNames, item.compte || bankNames.primary);
      const body = `
        ${affectationField(curAff)}
        <div class="grid grid-cols-2 gap-2">
          <div>${inputField('date', 'Date', item.date, 'date')}</div>
          <div>${inputField('montant', 'Montant (€)', item.montant, 'number', 'step="0.01"')}</div>
        </div>
        ${inputField('description', 'Description', item.description || '', 'text')}
        <div class="grid grid-cols-2 gap-2">
          <div>${categorieFieldHtml(store, 'depenses', item.categorie)}</div>
          <div class="mb-3">
            <label class="block text-xs font-medium text-gray-300 mb-1">Compte</label>
            <div class="flex gap-1.5">
              ${COMPTES.map(c => `
                <label class="flex items-center gap-1 cursor-pointer px-2 py-1.5 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-accent-blue/40 transition has-[:checked]:border-accent-blue has-[:checked]:bg-accent-blue/10">
                  <input type="radio" name="compte" value="${c}" ${c === item.compte ? 'checked' : ''} class="w-3 h-3 text-accent-blue bg-dark-800 border-dark-400 focus:ring-accent-blue/40">
                  <span class="text-[11px] text-gray-200">${c}</span>
                </label>
              `).join('')}
            </div>
          </div>
        </div>
        ${paiementFieldHtml(item.paiement || 'cb')}
        ${pocketSelectHtml(editPockets, item.pocket || 'aucun')}
        ${pocketSplitZoneHtml()}
        ${champPourQui(store, item)}
      `;
      openModal('Modifier l\'opération', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        data.compte = document.querySelector('input[name="compte"]:checked')?.value || item.compte;
        const newAff = document.querySelector('input[name="affectation"]:checked')?.value || curAff;
        const pocketId = document.getElementById('pocket-select')?.value || 'aucun';
        const split = lireSplitPockets(document.getElementById('modal-body'));
        if (split && !split.length && newAff !== 'revenu') { showModalError('Ajoute au moins un pocket avec un montant (ou « revenir à un seul pocket »).'); return false; }
        const oldCompte = item.compte || bankNames.secondary;

        // Annule l'ancienne deduction (un ou plusieurs pockets)
        appliquerPocketsOp(store, bankNames, oldCompte, pocketsDeOp(item), -1);

        // If switched to revenu → move from suiviDepenses to suiviRevenus
        if (newAff === 'revenu') {
          annulerSaveback(store, item.sb);
          annulerRoundup(store, item.ru);
          store.set('suiviDepenses', items.filter(i => i.id !== id));
          const revenus = store.get('suiviRevenus') || [];
          revenus.unshift({ id: item.id, type: 'revenu', date: data.date, description: data.description, montant: data.montant, compte: data.compte, categorie: data.categorie, pocket: pocketId !== 'aucun' ? pocketId : undefined });
          store.set('suiviRevenus', revenus);
          // Apply new pocket deduction if assigned
          if (pocketId !== 'aucun') deductFromPocket(store, bankNames, data.compte, pocketId, data.montant);
        } else {
          // Map affectation to categorie
          if (newAff === 'investissement') data.categorie = 'Investissement';
          else if (newAff === 'virement') data.categorie = 'Virement';
          else if (newAff === 'ndf') data.categorie = 'NDF';
          else if (newAff === 'autre') data.categorie = 'Autre';
          if (split && split.length) { data.pockets = split; data.pocket = undefined; }
          else { data.pockets = undefined; data.pocket = pocketId !== 'aucun' ? pocketId : undefined; }
          data.paiement = document.querySelector('input[name="paiement"]:checked')?.value || item.paiement || 'cb';
          // Saveback / Round-up : on annule les anciens crédits puis on recrédite selon les nouvelles valeurs
          annulerSaveback(store, item.sb);
          annulerRoundup(store, item.ru);
          delete item.sb;
          delete item.ru;
          delete data.pour; // lu par appliquerPourQui (getFormData ne sait pas lire un choix unique)
          Object.assign(item, data);
          appliquerPourQui(item, { actif: affectationPourQui(newAff) });
          if (savebackEligible(item.paiement, item.compte, bankNames.secondary)) {
            const sb = crediterSaveback(store, item.montant);
            if (sb > 0) item.sb = sb;
            // Pas de Round-up sur les NDF (Saveback seul)
            if ((item.categorie || '').toLowerCase() !== 'ndf') {
              const ru = crediterRoundup(store, item.montant);
              if (ru > 0) item.ru = ru;
            }
          }
          if (item.pocket === undefined) delete item.pocket;
          if (item.pockets === undefined) delete item.pockets;
          store.set('suiviDepenses', items);
          // Applique la nouvelle deduction (un ou plusieurs pockets)
          const alerte = avertissementPockets(store, bankNames, data.compte, pocketsDeOp(item), Number(item.montant));
          appliquerPocketsOp(store, bankNames, data.compte, pocketsDeOp(item), 1);
          if (alerte) showToast(`⚠ ${alerte}`, 'warning', 7000);
        }
        navigate('suivi-depenses');
      });
      setupPocketBankSync(store, bankNames);
      wireSplitPockets(store, bankNames, (item.pockets && item.pockets.length) ? pocketsDeOp(item) : []);
      wireCategoryManager(document.getElementById('app-modal'), store, 'depenses');
      brancherPourQui();
    });
  });

  // Edit revenu
  document.querySelectorAll('[data-edit-revenu]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.editRevenu;
      const revenus = store.get('suiviRevenus') || [];
      const rev = revenus.find(r => r.id === id);
      if (!rev) return;
      const editRevPockets = getBankPockets(store, bankNames, rev.compte || bankNames.primary);
      const body = `
        ${affectationField('revenu')}
        <div class="grid grid-cols-2 gap-2">
          <div>${inputField('date', 'Date', rev.date, 'date')}</div>
          <div>${inputField('montant', 'Montant (€)', rev.montant, 'number', 'step="0.01"')}</div>
        </div>
        ${inputField('description', 'Description', rev.description || '', 'text')}
        <div class="grid grid-cols-2 gap-2">
          <div>${categorieFieldHtml(store, 'revenus', rev.categorie)}</div>
          <div class="mb-3">
            <label class="block text-xs font-medium text-gray-300 mb-1">Compte</label>
            <div class="flex gap-1.5">
              ${COMPTES.map(c => `
                <label class="flex items-center gap-1 cursor-pointer px-2 py-1.5 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-green-500/40 transition has-[:checked]:border-green-500 has-[:checked]:bg-green-500/10">
                  <input type="radio" name="compte" value="${c}" ${c === rev.compte ? 'checked' : ''} class="w-3 h-3 text-green-500 bg-dark-800 border-dark-400 focus:ring-green-500/40">
                  <span class="text-[11px] text-gray-200">${c}</span>
                </label>
              `).join('')}
            </div>
          </div>
        </div>
        ${pocketSelectHtml(editRevPockets, rev.pocket || 'aucun', 'Ajouter au pocket')}
        ${pocketSplitZoneHtml()}
      `;
      openModal('Modifier l\'opération', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        data.compte = document.querySelector('input[name="compte"]:checked')?.value || rev.compte;
        const newAff = document.querySelector('input[name="affectation"]:checked')?.value || 'revenu';
        const pocketId = document.getElementById('pocket-select')?.value || 'aucun';
        const split = lireSplitPockets(document.getElementById('modal-body'));
        if (split && !split.length) { showModalError('Ajoute au moins un pocket avec un montant (ou « revenir à un seul pocket »).'); return false; }
        const oldCompte = rev.compte || bankNames.primary;

        // Annule l'ancien credit (un ou plusieurs pockets)
        appliquerPocketsOp(store, bankNames, oldCompte, pocketsDeOp(rev), 1);

        // If switched away from revenu → move to suiviDepenses
        if (newAff !== 'revenu') {
          store.set('suiviRevenus', revenus.filter(r => r.id !== id));
          if (newAff === 'investissement') data.categorie = 'Investissement';
          else if (newAff === 'virement') data.categorie = 'Virement';
          else if (newAff === 'ndf') data.categorie = 'NDF';
          else if (newAff === 'autre') data.categorie = 'Autre';
          const items = store.get('suiviDepenses') || [];
          const nouvelle = { id: rev.id, date: data.date, description: data.description, montant: data.montant, compte: data.compte, categorie: data.categorie };
          if (split && split.length) nouvelle.pockets = split;
          else if (pocketId !== 'aucun') nouvelle.pocket = pocketId;
          items.unshift(nouvelle);
          store.set('suiviDepenses', items);
          const alerte = avertissementPockets(store, bankNames, data.compte, pocketsDeOp(nouvelle), Number(data.montant));
          appliquerPocketsOp(store, bankNames, data.compte, pocketsDeOp(nouvelle), 1);
          if (alerte) showToast(`⚠ ${alerte}`, 'warning', 7000);
        } else {
          if (split && split.length) { data.pockets = split; data.pocket = undefined; }
          else { data.pockets = undefined; data.pocket = pocketId !== 'aucun' ? pocketId : undefined; }
          Object.assign(rev, data);
          if (rev.pocket === undefined) delete rev.pocket;
          if (rev.pockets === undefined) delete rev.pockets;
          store.set('suiviRevenus', revenus);
          appliquerPocketsOp(store, bankNames, data.compte, pocketsDeOp(rev), -1); // credit
        }
        navigate('suivi-depenses');
      });
      setupPocketBankSync(store, bankNames);
      wireSplitPockets(store, bankNames, (rev.pockets && rev.pockets.length) ? pocketsDeOp(rev) : []);
      wireCategoryManager(document.getElementById('app-modal'), store, 'revenus');
    });
  });

  // Toggle CIC monthly expenses
  document.querySelectorAll('[data-cic-mensuel]').forEach(cb => {
    cb.addEventListener('change', () => {
      const id = cb.dataset.cicMensuel;
      const monthKey = getCurrentMonthKey();
      const cicCochees = store.get('cicMensuellesCochees') || {};
      const list = cicCochees[monthKey] || [];
      if (cb.checked) {
        if (!list.includes(id)) list.push(id);
      } else {
        const idx = list.indexOf(id);
        if (idx !== -1) list.splice(idx, 1);
      }
      cicCochees[monthKey] = list;
      store.set('cicMensuellesCochees', cicCochees);
      navigate('suivi-depenses');
    });
  });

  // ---- Dépenses mensuelles des banques supplémentaires ----
  document.querySelectorAll('[data-extra-mensuel]').forEach(cb => {
    cb.addEventListener('change', () => {
      const [bankId, id] = cb.dataset.extraMensuel.split('::');
      const monthKey = getCurrentMonthKey();
      const all = store.get('extraMensuellesCochees') || {};
      const mois = all[monthKey] || {};
      const liste = mois[bankId] || [];
      mois[bankId] = cb.checked ? [...new Set([...liste, id])] : liste.filter(x => x !== id);
      all[monthKey] = mois;
      store.set('extraMensuellesCochees', all);
      navigate('suivi-depenses');
    });
  });

  document.querySelectorAll('[data-add-mensuel-extra]').forEach(btn => {
    btn.addEventListener('click', () => {
      const bankId = btn.dataset.addMensuelExtra;
      const body = `
        ${inputField('nom', 'Nom', '', 'text', 'placeholder="Ex: Loyer, Assurance…"')}
        ${inputField('montant', 'Montant (€)', '', 'number', '0.01')}
        ${paiementFieldHtml('prelevement')}
      `;
      openModal('Ajouter une dépense mensuelle', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        if (!data.nom || !data.montant) return;
        const all = store.get('mensuellesExtra') || {};
        const liste = all[bankId] || [];
        liste.push({ id: 'mx-' + Date.now().toString(36), nom: data.nom, montant: Number(data.montant), paiement: document.querySelector('input[name="paiement"]:checked')?.value || 'prelevement' });
        all[bankId] = liste;
        store.set('mensuellesExtra', all);
        navigate('suivi-depenses');
      });
    });
  });

  document.querySelectorAll('[data-extra-mc-edit]').forEach(el => {
    el.addEventListener('click', () => {
      const [bankId, id] = el.dataset.extraMcEdit.split('::');
      const all = store.get('mensuellesExtra') || {};
      const liste = all[bankId] || [];
      const dep = liste.find(d => d.id === id);
      if (!dep) return;
      const body = `
        ${inputField('nom', 'Nom', dep.nom)}
        ${inputField('montant', 'Montant (€)', dep.montant, 'number', '0.01')}
        ${paiementFieldHtml(dep.paiement || 'prelevement')}
        ${prochainFieldHtml(dep)}
      `;
      openModal('Modifier la dépense mensuelle', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        dep.nom = data.nom || dep.nom;
        dep.montant = Number(data.montant) || dep.montant;
        dep.paiement = document.querySelector('input[name="paiement"]:checked')?.value || dep.paiement || 'prelevement';
        lireProchainDepuisModal(dep);
        store.set('mensuellesExtra', all);
        navigate('suivi-depenses');
      });
    });
  });

  document.querySelectorAll('[data-extra-mc-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [bankId, id] = btn.dataset.extraMcDel.split('::');
      const all = store.get('mensuellesExtra') || {};
      all[bankId] = (all[bankId] || []).filter(d => d.id !== id);
      store.set('mensuellesExtra', all);
      navigate('suivi-depenses');
    });
  });

  // ---- Apports mensuels CIC ----
  document.querySelectorAll('[data-cic-apport]').forEach(cb => {
    cb.addEventListener('change', () => {
      const id = cb.dataset.cicApport;
      const monthKey = getCurrentMonthKey();
      const all = store.get('cicApportsCoches') || {};
      const liste = all[monthKey] || [];
      all[monthKey] = cb.checked ? [...new Set([...liste, id])] : liste.filter(x => x !== id);
      store.set('cicApportsCoches', all);
      navigate('suivi-depenses');
    });
  });

  const openApportModal = (titre, existant, onSave) => {
    const body = `
      ${inputField('nom', 'Nom', existant?.nom || '', 'text', 'placeholder="Ex: Salaire, Pension, Apport…"')}
      ${inputField('montant', 'Montant (€)', existant?.montant || '', 'number', '0.01')}
      ${paiementFieldHtml(existant?.paiement || 'virement')}
      ${existant ? prochainFieldHtml(existant) : ''}
    `;
    openModal(titre, body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      if (!data.nom || !data.montant) return;
      if (existant) lireProchainDepuisModal(existant);
      onSave({
        nom: data.nom,
        montant: Number(data.montant),
        paiement: document.querySelector('input[name="paiement"]:checked')?.value || existant?.paiement || 'virement',
      });
      navigate('suivi-depenses');
    });
  };

  document.getElementById('btn-add-apport-cic')?.addEventListener('click', () => {
    openApportModal('Ajouter un apport mensuel', null, (maj) => {
      const liste = store.get('apportsMensuelsCIC') || [];
      liste.push({ id: 'apc-' + Date.now().toString(36), ...maj });
      store.set('apportsMensuelsCIC', liste);
    });
  });

  document.querySelectorAll('[data-apc-edit]').forEach(el => {
    el.addEventListener('click', () => {
      const liste = store.get('apportsMensuelsCIC') || [];
      const item = liste.find(x => x.id === el.dataset.apcEdit);
      if (!item) return;
      openApportModal('Modifier l\'apport mensuel', item, (maj) => {
        Object.assign(item, maj);
        store.set('apportsMensuelsCIC', liste);
      });
    });
  });

  document.querySelectorAll('[data-apc-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      store.set('apportsMensuelsCIC', (store.get('apportsMensuelsCIC') || []).filter(x => x.id !== btn.dataset.apcDel));
      navigate('suivi-depenses');
    });
  });

  // ---- Apports mensuels des banques supplémentaires ----
  document.querySelectorAll('[data-extra-apport]').forEach(cb => {
    cb.addEventListener('change', () => {
      const [bankId, id] = cb.dataset.extraApport.split('::');
      const monthKey = getCurrentMonthKey();
      const all = store.get('extraApportsCoches') || {};
      const mois = all[monthKey] || {};
      const liste = mois[bankId] || [];
      mois[bankId] = cb.checked ? [...new Set([...liste, id])] : liste.filter(x => x !== id);
      all[monthKey] = mois;
      store.set('extraApportsCoches', all);
      navigate('suivi-depenses');
    });
  });

  document.querySelectorAll('[data-add-apport-extra]').forEach(btn => {
    btn.addEventListener('click', () => {
      const bankId = btn.dataset.addApportExtra;
      openApportModal('Ajouter un apport mensuel', null, (maj) => {
        const all = store.get('apportsExtra') || {};
        const liste = all[bankId] || [];
        liste.push({ id: 'apx-' + Date.now().toString(36), ...maj });
        all[bankId] = liste;
        store.set('apportsExtra', all);
      });
    });
  });

  document.querySelectorAll('[data-extra-ap-edit]').forEach(el => {
    el.addEventListener('click', () => {
      const [bankId, id] = el.dataset.extraApEdit.split('::');
      const all = store.get('apportsExtra') || {};
      const item = (all[bankId] || []).find(x => x.id === id);
      if (!item) return;
      openApportModal('Modifier l\'apport mensuel', item, (maj) => {
        Object.assign(item, maj);
        store.set('apportsExtra', all);
      });
    });
  });

  document.querySelectorAll('[data-extra-ap-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [bankId, id] = btn.dataset.extraApDel.split('::');
      const all = store.get('apportsExtra') || {};
      all[bankId] = (all[bankId] || []).filter(x => x.id !== id);
      store.set('apportsExtra', all);
      navigate('suivi-depenses');
    });
  });

  // Edit monthly expense
  document.querySelectorAll('[data-mc-edit]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.mcEdit;
      const list = store.get('depensesMensuellesCIC') || [];
      const dep = list.find(d => d.id === id);
      if (!dep) return;
      const body = `
        ${inputField('nom', 'Nom', dep.nom)}
        ${inputField('montant', 'Montant (€)', dep.montant, 'number', '0.01')}
        ${paiementFieldHtml(dep.paiement || 'prelevement')}
        ${prochainFieldHtml(dep)}
      `;
      openModal('Modifier la dépense mensuelle', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        dep.nom = data.nom || dep.nom;
        dep.montant = Number(data.montant) || dep.montant;
        dep.paiement = document.querySelector('input[name="paiement"]:checked')?.value || dep.paiement || 'prelevement';
        lireProchainDepuisModal(dep);
        store.set('depensesMensuellesCIC', list);
        navigate('suivi-depenses');
      });
    });
  });

  // Drag-and-drop reorder monthly expenses
  {
    let draggedMcId = null;
    document.querySelectorAll('.mc-drag-row').forEach(row => {
      row.addEventListener('dragstart', (e) => {
        draggedMcId = row.dataset.dragMcId;
        row.style.opacity = '0.4';
        e.dataTransfer.effectAllowed = 'move';
      });
      row.addEventListener('dragend', () => {
        row.style.opacity = '';
        document.querySelectorAll('.mc-drag-row').forEach(r => r.classList.remove('drag-over'));
      });
      row.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; row.classList.add('drag-over'); });
      row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('drag-over');
        const targetId = row.dataset.dragMcId;
        if (!draggedMcId || draggedMcId === targetId) return;
        const list = store.get('depensesMensuellesCIC') || [];
        const fromIdx = list.findIndex(d => d.id === draggedMcId);
        const toIdx = list.findIndex(d => d.id === targetId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        store.set('depensesMensuellesCIC', list);
        navigate('suivi-depenses');
      });
    });
  }

  // Drag-and-drop reorder apports mensuels CIC
  {
    let draggedApcId = null;
    document.querySelectorAll('.apc-drag-row').forEach(row => {
      row.addEventListener('dragstart', (e) => { draggedApcId = row.dataset.dragApcId; row.style.opacity = '0.4'; e.dataTransfer.effectAllowed = 'move'; });
      row.addEventListener('dragend', () => { row.style.opacity = ''; document.querySelectorAll('.apc-drag-row').forEach(r => r.classList.remove('drag-over')); });
      row.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; row.classList.add('drag-over'); });
      row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('drag-over');
        const targetId = row.dataset.dragApcId;
        if (!draggedApcId || draggedApcId === targetId) return;
        const list = store.get('apportsMensuelsCIC') || [];
        const fromIdx = list.findIndex(d => d.id === draggedApcId);
        const toIdx = list.findIndex(d => d.id === targetId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        store.set('apportsMensuelsCIC', list);
        navigate('suivi-depenses');
      });
    });
  }

  // Drag-and-drop reorder lignes récurrentes des banques supplémentaires
  // (dépenses et apports ; le déplacement reste au sein de la même banque)
  const wireExtraDrag = (selector, dataKey, storeKey) => {
    let dragged = null;
    document.querySelectorAll(selector).forEach(row => {
      row.addEventListener('dragstart', (e) => { dragged = row.dataset[dataKey]; row.style.opacity = '0.4'; e.dataTransfer.effectAllowed = 'move'; });
      row.addEventListener('dragend', () => { row.style.opacity = ''; document.querySelectorAll(selector).forEach(r => r.classList.remove('drag-over')); });
      row.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; row.classList.add('drag-over'); });
      row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('drag-over');
        const cible = row.dataset[dataKey];
        if (!dragged || dragged === cible) return;
        const [bankFrom, idFrom] = dragged.split('::');
        const [bankTo, idTo] = cible.split('::');
        if (bankFrom !== bankTo) return;
        const toutes = store.get(storeKey) || {};
        const list = toutes[bankFrom] || [];
        const fromIdx = list.findIndex(d => d.id === idFrom);
        const toIdx = list.findIndex(d => d.id === idTo);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        toutes[bankFrom] = list;
        store.set(storeKey, toutes);
        navigate('suivi-depenses');
      });
    });
  };
  wireExtraDrag('.extra-mc-drag-row', 'dragExtraMc', 'mensuellesExtra');
  wireExtraDrag('.extra-ap-drag-row', 'dragExtraAp', 'apportsExtra');

  // Delete monthly expense
  document.querySelectorAll('[data-mc-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.mcDel;
      const list = store.get('depensesMensuellesCIC') || [];
      const idx = list.findIndex(d => d.id === id);
      if (idx !== -1) {
        list.splice(idx, 1);
        store.set('depensesMensuellesCIC', list);
        navigate('suivi-depenses');
      }
    });
  });

  // Add new monthly expense
  document.getElementById('btn-add-mensuel-cic')?.addEventListener('click', () => {
    const body = `
      ${inputField('nom', 'Nom', '')}
      ${inputField('montant', 'Montant (€)', '', 'number', '0.01')}
      ${paiementFieldHtml('prelevement')}
    `;
    openModal('Ajouter une dépense mensuelle', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      if (!data.nom || !data.montant) return;
      const list = store.get('depensesMensuellesCIC') || [];
      list.push({ id: 'mc-' + Date.now().toString(36), nom: data.nom, montant: Number(data.montant), paiement: document.querySelector('input[name="paiement"]:checked')?.value || 'prelevement' });
      store.set('depensesMensuellesCIC', list);
      navigate('suivi-depenses');
    });
  });

  // --- TR Recurring DCA toggle (unchecked=pending/barré, checked=confirmed/debited) ---
  document.querySelectorAll('[data-tr-dca-recurring]').forEach(cb => {
    cb.addEventListener('change', () => {
      const id = cb.dataset.trDcaRecurring;
      const monthKey = getCurrentMonthKey();
      const all = store.get('trRecurringConfirmed') || {};
      const month = all[monthKey] || { expenses: [], revenues: [] };
      const dcaList = store.get('dcaMensuelsTR') || [];
      const dcaItem = dcaList.find(d => d.id === id);
      if (cb.checked) {
        if (!month.expenses.includes(id)) month.expenses.push(id);
        if (dcaItem && dcaItem.pocket) deductFromPocket(store, bankNames, bankNames.secondary, dcaItem.pocket, dcaItem.montant);
        crediterLigneRecurrente(store, month, id, dcaItem);
      } else {
        month.expenses = month.expenses.filter(x => x !== id);
        if (dcaItem && dcaItem.pocket) deductFromPocket(store, bankNames, bankNames.secondary, dcaItem.pocket, -dcaItem.montant);
        annulerLigneRecurrente(store, month, id);
      }
      all[monthKey] = month;
      store.set('trRecurringConfirmed', all);
      navigate('suivi-depenses');
      // L'achat suit dans Performance, après validation (une seule saisie)
      const revoir = () => navigate('suivi-depenses');
      if (cb.checked) ouvrirAchat(store, dcaItem, monthKey, revoir); else proposerRetrait(store, dcaItem, monthKey, revoir);
    });
  });
  document.querySelectorAll('[data-dca-perf]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    ouvrirAchat(store, (store.get('dcaMensuelsTR') || []).find(d => d.id === b.dataset.dcaPerf), getCurrentMonthKey(), () => navigate('suivi-depenses'));
  }));

  // --- TR Recurring Revenue toggle (unchecked=pending/barré, checked=confirmed/credited) ---
  document.querySelectorAll('[data-tr-rev-recurring]').forEach(cb => {
    cb.addEventListener('change', () => {
      const id = cb.dataset.trRevRecurring;
      const monthKey = getCurrentMonthKey();
      const all = store.get('trRecurringConfirmed') || {};
      const month = all[monthKey] || { expenses: [], revenues: [] };
      const revList = store.get('revenusMensuelsTR') || [];
      const revItem = revList.find(r => r.id === id);
      if (cb.checked) {
        if (!month.revenues.includes(id)) month.revenues.push(id);
        if (revItem && revItem.pocket) deductFromPocket(store, bankNames, bankNames.secondary, revItem.pocket, -revItem.montant);
      } else {
        month.revenues = month.revenues.filter(x => x !== id);
        if (revItem && revItem.pocket) deductFromPocket(store, bankNames, bankNames.secondary, revItem.pocket, revItem.montant);
      }
      all[monthKey] = month;
      store.set('trRecurringConfirmed', all);
      navigate('suivi-depenses');
    });
  });

  // Edit TR DCA recurring item
  document.querySelectorAll('[data-tr-dca-edit]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.trDcaEdit;
      const list = store.get('dcaMensuelsTR') || [];
      const item = list.find(d => d.id === id);
      if (!item) return;
      const pockets = getBankPockets(store, bankNames, bankNames.secondary);
      const body = `
        ${inputField('nom', 'Nom', item.nom)}
        ${inputField('montant', 'Montant (€)', item.montant, 'number', '0.01')}
        ${paiementFieldHtml(item.paiement || 'investissement')}
        ${pocketSelectHtml(pockets, item.pocket || 'aucun')}
        ${champLien(store, item)}
        ${prochainFieldHtml(item)}
      `;
      openModal('Modifier le DCA', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        const oldPocket = item.pocket;
        const oldMontant = Number(item.montant) || 0;
        item.nom = data.nom || item.nom;
        item.montant = Number(data.montant) || item.montant;
        item.paiement = document.querySelector('input[name="paiement"]:checked')?.value || item.paiement || 'investissement';
        const pk = document.getElementById('pocket-select')?.value || 'aucun';
        if (pk !== 'aucun') item.pocket = pk; else delete item.pocket;
        const mk = getCurrentMonthKey();
        const allConf = store.get('trRecurringConfirmed') || {};
        const conf = allConf[mk] || {};
        if ((conf.expenses || []).includes(id)) {
          if (oldPocket) deductFromPocket(store, bankNames, bankNames.secondary, oldPocket, -oldMontant);
          if (item.pocket) deductFromPocket(store, bankNames, bankNames.secondary, item.pocket, item.montant);
          annulerLigneRecurrente(store, conf, id);
          crediterLigneRecurrente(store, conf, id, item);
          allConf[mk] = conf;
          store.set('trRecurringConfirmed', allConf);
        }
        lireLien(item);
        lireProchainDepuisModal(item);
        store.set('dcaMensuelsTR', list);
        navigate('suivi-depenses');
      });
    });
  });

  // Edit TR Revenue recurring item
  document.querySelectorAll('[data-tr-rev-edit]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.trRevEdit;
      const list = store.get('revenusMensuelsTR') || [];
      const item = list.find(r => r.id === id);
      if (!item) return;
      const pockets = getBankPockets(store, bankNames, bankNames.secondary);
      const body = `
        ${inputField('nom', 'Nom', item.nom)}
        ${inputField('montant', 'Montant (€)', item.montant, 'number', '0.01')}
        ${paiementFieldHtml(item.paiement || 'virement')}
        ${pocketSelectHtml(pockets, item.pocket || 'aucun', 'Ajouter au pocket')}
        ${prochainFieldHtml(item)}
      `;
      openModal('Modifier le revenu mensuel', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        const oldPocket = item.pocket;
        const oldMontant = Number(item.montant) || 0;
        item.nom = data.nom || item.nom;
        item.montant = Number(data.montant) || item.montant;
        item.paiement = document.querySelector('input[name="paiement"]:checked')?.value || item.paiement || 'virement';
        const pk = document.getElementById('pocket-select')?.value || 'aucun';
        if (pk !== 'aucun') item.pocket = pk; else delete item.pocket;
        // If confirmed, adjust pocket balances
        const mk = getCurrentMonthKey();
        const conf = (store.get('trRecurringConfirmed') || {})[mk] || {};
        if ((conf.revenues || []).includes(id)) {
          if (oldPocket) deductFromPocket(store, bankNames, bankNames.secondary, oldPocket, oldMontant);
          if (item.pocket) deductFromPocket(store, bankNames, bankNames.secondary, item.pocket, -item.montant);
        }
        lireProchainDepuisModal(item);
        store.set('revenusMensuelsTR', list);
        navigate('suivi-depenses');
      });
    });
  });

  // Delete TR DCA recurring item
  document.querySelectorAll('[data-tr-dca-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.trDcaDel;
      const list = store.get('dcaMensuelsTR') || [];
      const allConf = store.get('trRecurringConfirmed') || {};
      const conf = allConf[getCurrentMonthKey()];
      if (conf?.sbCredits?.[id]) { annulerLigneRecurrente(store, conf, id); store.set('trRecurringConfirmed', allConf); }
      store.set('dcaMensuelsTR', list.filter(d => d.id !== id));
      navigate('suivi-depenses');
    });
  });

  // Delete TR Revenue recurring item
  document.querySelectorAll('[data-tr-rev-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.trRevDel;
      const list = store.get('revenusMensuelsTR') || [];
      store.set('revenusMensuelsTR', list.filter(r => r.id !== id));
      navigate('suivi-depenses');
    });
  });

  // Add new TR DCA recurring
  document.getElementById('btn-add-dca-tr')?.addEventListener('click', () => {
    const pockets = getBankPockets(store, bankNames, bankNames.secondary);
    const body = `
      ${inputField('nom', 'Nom', '')}
      ${inputField('montant', 'Montant (€)', '', 'number', 'step="0.01"')}
      ${paiementFieldHtml('investissement')}
      ${pocketSelectHtml(pockets)}
    `;
    openModal('Ajouter un DCA mensuel', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      if (!data.nom || !data.montant) return;
      const pk = document.getElementById('pocket-select')?.value || 'aucun';
      const list = store.get('dcaMensuelsTR') || [];
      const entry = { id: 'dca-' + Date.now().toString(36), nom: data.nom, montant: Number(data.montant), paiement: document.querySelector('input[name="paiement"]:checked')?.value || 'investissement' };
      if (pk !== 'aucun') entry.pocket = pk;
      list.push(entry);
      store.set('dcaMensuelsTR', list);
      navigate('suivi-depenses');
    });
  });

  // Add new TR Revenue recurring
  document.getElementById('btn-add-rev-tr')?.addEventListener('click', () => {
    const pockets = getBankPockets(store, bankNames, bankNames.secondary);
    const body = `
      ${inputField('nom', 'Nom', '')}
      ${inputField('montant', 'Montant (€)', '', 'number', 'step="0.01"')}
      ${paiementFieldHtml('virement')}
      ${pocketSelectHtml(pockets, 'aucun', 'Ajouter au pocket')}
    `;
    openModal('Ajouter un revenu mensuel', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      if (!data.nom || !data.montant) return;
      const pk = document.getElementById('pocket-select')?.value || 'aucun';
      const list = store.get('revenusMensuelsTR') || [];
      const entry = { id: 'rev-' + Date.now().toString(36), nom: data.nom, montant: Number(data.montant), paiement: document.querySelector('input[name="paiement"]:checked')?.value || 'virement' };
      if (pk !== 'aucun') entry.pocket = pk;
      list.push(entry);
      store.set('revenusMensuelsTR', list);
      navigate('suivi-depenses');
    });
  });

  // Drag-and-drop reorder TR DCA recurring
  {
    let draggedId = null;
    document.querySelectorAll('.tr-dca-drag-row').forEach(row => {
      row.addEventListener('dragstart', (e) => { draggedId = row.dataset.dragDcaId; row.style.opacity = '0.4'; e.dataTransfer.effectAllowed = 'move'; });
      row.addEventListener('dragend', () => { row.style.opacity = ''; document.querySelectorAll('.tr-dca-drag-row').forEach(r => r.classList.remove('drag-over')); });
      row.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; row.classList.add('drag-over'); });
      row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('drag-over');
        const targetId = row.dataset.dragDcaId;
        if (!draggedId || draggedId === targetId) return;
        const list = store.get('dcaMensuelsTR') || [];
        const fromIdx = list.findIndex(d => d.id === draggedId);
        const toIdx = list.findIndex(d => d.id === targetId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        store.set('dcaMensuelsTR', list);
        navigate('suivi-depenses');
      });
    });
  }

  // Drag-and-drop reorder TR Revenue recurring
  {
    let draggedId = null;
    document.querySelectorAll('.tr-rev-drag-row').forEach(row => {
      row.addEventListener('dragstart', (e) => { draggedId = row.dataset.dragRevId; row.style.opacity = '0.4'; e.dataTransfer.effectAllowed = 'move'; });
      row.addEventListener('dragend', () => { row.style.opacity = ''; document.querySelectorAll('.tr-rev-drag-row').forEach(r => r.classList.remove('drag-over')); });
      row.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; row.classList.add('drag-over'); });
      row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('drag-over');
        const targetId = row.dataset.dragRevId;
        if (!draggedId || draggedId === targetId) return;
        const list = store.get('revenusMensuelsTR') || [];
        const fromIdx = list.findIndex(r => r.id === draggedId);
        const toIdx = list.findIndex(r => r.id === targetId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        store.set('revenusMensuelsTR', list);
        navigate('suivi-depenses');
      });
    });
  }

  // --- Prélèvements automatiques toggle (checked=debited, unchecked=pending/barré) ---
  document.querySelectorAll('[data-tr-prelev-recurring]').forEach(cb => {
    cb.addEventListener('change', () => {
      const id = cb.dataset.trPrelevRecurring;
      const monthKey = getCurrentMonthKey();
      const all = store.get('trRecurringConfirmed') || {};
      const month = all[monthKey] || { expenses: [], revenues: [], prelevements: [] };
      if (!month.prelevements) month.prelevements = [];
      const list = store.get('prelevementsTR') || [];
      const item = list.find(p => p.id === id);
      if (cb.checked) {
        if (!month.prelevements.includes(id)) month.prelevements.push(id);
        if (item && item.pocket) deductFromPocket(store, bankNames, bankNames.secondary, item.pocket, item.montant);
        crediterLigneRecurrente(store, month, id, item);
      } else {
        month.prelevements = month.prelevements.filter(x => x !== id);
        if (item && item.pocket) deductFromPocket(store, bankNames, bankNames.secondary, item.pocket, -item.montant);
        annulerLigneRecurrente(store, month, id);
      }
      all[monthKey] = month;
      store.set('trRecurringConfirmed', all);
      navigate('suivi-depenses');
    });
  });

  // Edit prélèvement
  document.querySelectorAll('[data-tr-prelev-edit]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.trPrelevEdit;
      const list = store.get('prelevementsTR') || [];
      const item = list.find(p => p.id === id);
      if (!item) return;
      const pockets = getBankPockets(store, bankNames, bankNames.secondary);
      const body = `
        ${inputField('nom', 'Nom', item.nom)}
        ${inputField('montant', 'Montant (€)', item.montant, 'number', '0.01')}
        ${paiementFieldHtml(item.paiement || 'prelevement')}
        ${pocketSelectHtml(pockets, item.pocket || 'aucun')}
        ${prochainFieldHtml(item)}
      `;
      openModal('Modifier le prélèvement', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        const oldPocket = item.pocket;
        const oldMontant = Number(item.montant) || 0;
        item.nom = data.nom || item.nom;
        item.montant = Number(data.montant) || item.montant;
        item.paiement = document.querySelector('input[name="paiement"]:checked')?.value || item.paiement || 'prelevement';
        const pk = document.getElementById('pocket-select')?.value || 'aucun';
        if (pk !== 'aucun') item.pocket = pk; else delete item.pocket;
        const mk = getCurrentMonthKey();
        const allConf = store.get('trRecurringConfirmed') || {};
        const conf = allConf[mk] || {};
        if ((conf.prelevements || []).includes(id)) {
          if (oldPocket) deductFromPocket(store, bankNames, bankNames.secondary, oldPocket, -oldMontant);
          if (item.pocket) deductFromPocket(store, bankNames, bankNames.secondary, item.pocket, item.montant);
          annulerLigneRecurrente(store, conf, id);
          crediterLigneRecurrente(store, conf, id, item);
          allConf[mk] = conf;
          store.set('trRecurringConfirmed', allConf);
        }
        lireProchainDepuisModal(item);
        store.set('prelevementsTR', list);
        navigate('suivi-depenses');
      });
    });
  });

  // Delete prélèvement
  document.querySelectorAll('[data-tr-prelev-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.trPrelevDel;
      const list = store.get('prelevementsTR') || [];
      const allConf = store.get('trRecurringConfirmed') || {};
      const conf = allConf[getCurrentMonthKey()];
      if (conf?.sbCredits?.[id]) { annulerLigneRecurrente(store, conf, id); store.set('trRecurringConfirmed', allConf); }
      store.set('prelevementsTR', list.filter(p => p.id !== id));
      navigate('suivi-depenses');
    });
  });

  // Add new prélèvement
  document.getElementById('btn-add-prelev-tr')?.addEventListener('click', () => {
    const pockets = getBankPockets(store, bankNames, bankNames.secondary);
    const body = `
      ${inputField('nom', 'Nom', '', 'text', 'placeholder="Ex: Netflix, Assurance..."')}
      ${inputField('montant', 'Montant (€)', '', 'number', 'step="0.01"')}
      ${paiementFieldHtml('prelevement')}
      ${pocketSelectHtml(pockets)}
    `;
    openModal('Ajouter un prélèvement', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      if (!data.nom || !data.montant) return;
      const pocketId = document.getElementById('pocket-select')?.value || 'aucun';
      const list = store.get('prelevementsTR') || [];
      const entry = { id: 'prelev-' + Date.now().toString(36), nom: data.nom, montant: Number(data.montant), paiement: document.querySelector('input[name="paiement"]:checked')?.value || 'prelevement' };
      if (pocketId !== 'aucun') entry.pocket = pocketId;
      list.push(entry);
      store.set('prelevementsTR', list);
      navigate('suivi-depenses');
    });
  });

  // Drag-and-drop reorder prélèvements
  {
    let draggedId = null;
    document.querySelectorAll('.tr-prelev-drag-row').forEach(row => {
      row.addEventListener('dragstart', (e) => { draggedId = row.dataset.dragPrelevId; row.style.opacity = '0.4'; e.dataTransfer.effectAllowed = 'move'; });
      row.addEventListener('dragend', () => { row.style.opacity = ''; document.querySelectorAll('.tr-prelev-drag-row').forEach(r => r.classList.remove('drag-over')); });
      row.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; row.classList.add('drag-over'); });
      row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('drag-over');
        const targetId = row.dataset.dragPrelevId;
        if (!draggedId || draggedId === targetId) return;
        const list = store.get('prelevementsTR') || [];
        const fromIdx = list.findIndex(p => p.id === draggedId);
        const toIdx = list.findIndex(p => p.id === targetId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        store.set('prelevementsTR', list);
        navigate('suivi-depenses');
      });
    });
  }

  // Drag and drop for operations
  function setupDragDrop(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    let draggedEl = null;

    container.querySelectorAll('.op-row').forEach(row => {
      row.addEventListener('dragstart', (e) => {
        draggedEl = row;
        row.style.opacity = '0.4';
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', row.dataset.opId);
      });

      row.addEventListener('dragend', () => {
        row.style.opacity = '';
        container.querySelectorAll('.op-row').forEach(r => {
          r.classList.remove('border-t-2', 'border-accent-green');
        });
        draggedEl = null;
      });

      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        container.querySelectorAll('.op-row').forEach(r => {
          r.classList.remove('border-t-2', 'border-accent-green');
        });
        row.classList.add('border-t-2', 'border-accent-green');
      });

      row.addEventListener('dragleave', () => {
        row.classList.remove('border-t-2', 'border-accent-green');
      });

      row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('border-t-2', 'border-accent-green');
        if (!draggedEl || draggedEl === row) return;

        const srcId = draggedEl.dataset.opId;
        const srcType = draggedEl.dataset.opType;
        const tgtId = row.dataset.opId;
        const tgtType = row.dataset.opType;
        const compte = row.dataset.opCompte;

        // Get current visual order from DOM
        const rows = [...container.querySelectorAll('.op-row')];
        const order = rows.map(r => ({ id: r.dataset.opId, type: r.dataset.opType }));

        // Move src to before tgt
        const srcIdx = order.findIndex(o => o.id === srcId);
        const tgtIdx = order.findIndex(o => o.id === tgtId);
        if (srcIdx === -1 || tgtIdx === -1) return;

        const [moved] = order.splice(srcIdx, 1);
        const newTgtIdx = order.findIndex(o => o.id === tgtId);
        order.splice(newTgtIdx, 0, moved);

        // Apply new order to store arrays
        const depenses = store.get('suiviDepenses') || [];
        const revenus = store.get('suiviRevenus') || [];

        const depOrder = order.filter(o => o.type === 'depense').map(o => o.id);
        const revOrder = order.filter(o => o.type === 'revenu').map(o => o.id);

        // Reorder depenses for this compte
        const otherDep = depenses.filter(d => d.compte !== compte);
        const compteDep = depenses.filter(d => d.compte === compte);
        compteDep.sort((a, b) => depOrder.indexOf(a.id) - depOrder.indexOf(b.id));
        store.set('suiviDepenses', [...otherDep, ...compteDep]);

        // Reorder revenus for this compte
        const otherRev = revenus.filter(r => r.compte !== compte);
        const compteRev = revenus.filter(r => r.compte === compte);
        compteRev.sort((a, b) => revOrder.indexOf(a.id) - revOrder.indexOf(b.id));
        store.set('suiviRevenus', [...otherRev, ...compteRev]);

        navigate('suivi-depenses');
      });
    });
  }

  setupDragDrop('ops-drop-cic');
  setupDragDrop('ops-drop-tr');
  extraBanks.forEach(bank => setupDragDrop('ops-drop-' + bank.id));

  // Pocket grid drag-and-drop
  function setupPocketGridDrag(gridId, orderKey) {
    const grid = document.getElementById(gridId);
    if (!grid) return;
    let draggedPkId = null;
    grid.querySelectorAll('.pk-drag-item').forEach(item => {
      item.addEventListener('dragstart', (e) => {
        draggedPkId = item.dataset.pkDragId;
        item.style.opacity = '0.4';
        e.dataTransfer.effectAllowed = 'move';
      });
      item.addEventListener('dragend', () => {
        item.style.opacity = '';
        grid.querySelectorAll('.pk-drag-item').forEach(i => i.classList.remove('ring-2', 'ring-accent-blue'));
      });
      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        item.classList.add('ring-2', 'ring-accent-blue');
      });
      item.addEventListener('dragleave', () => {
        item.classList.remove('ring-2', 'ring-accent-blue');
      });
      item.addEventListener('drop', (e) => {
        e.preventDefault();
        item.classList.remove('ring-2', 'ring-accent-blue');
        const targetId = item.dataset.pkDragId;
        if (!draggedPkId || draggedPkId === targetId) return;
        const items = [...grid.querySelectorAll('.pk-drag-item')];
        const order = items.map(i => i.dataset.pkDragId);
        const fromIdx = order.indexOf(draggedPkId);
        const toIdx = order.indexOf(targetId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = order.splice(fromIdx, 1);
        order.splice(toIdx, 0, moved);
        store.set(orderKey, order);
        navigate('suivi-depenses');
      });
    });
  }
  setupPocketGridDrag('pocket-grid-tr', 'pocketOrderTR');
  setupPocketGridDrag('pocket-grid-cic', 'pocketOrderCIC');
  extraBanks.forEach(bank => setupPocketGridDrag('pocket-grid-' + bank.id, 'pocketOrder_' + bank.id));

  // Add bank
  document.getElementById('btn-add-bank')?.addEventListener('click', () => {
    const body = inputField('nom', 'Nom de la banque', '', 'text', 'placeholder="Ex: Boursorama"');
    openModal('Ajouter une banque', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      const name = (data.nom || '').trim();
      if (!name) return;
      store.addBank(name);
      navigate('suivi-depenses');
    });
  });

  // Remove bank
  document.querySelectorAll('[data-remove-bank]').forEach(btn => {
    btn.addEventListener('click', () => {
      const bankId = btn.dataset.removeBank;
      const bank = extraBanks.find(b => b.id === bankId);
      if (!bank) return;
      const body = `<p class="text-gray-300 text-sm">Supprimer le compte <span class="font-semibold text-gray-100">${bank.name}</span> et toutes ses opérations ?</p>`;
      openModal('Supprimer la banque', body, () => {
        store.removeBank(bankId);
        navigate('suivi-depenses');
      });
    });
  });

  // Add virement (shortcut)
  document.getElementById('btn-add-virement')?.addEventListener('click', () => {
    const virDefaultBank = bankNames.secondary;
    const virPockets = getBankPockets(store, bankNames, virDefaultBank);
    const body = `
      ${inputField('date', 'Date', getToday(), 'date')}
      ${inputField('description', 'Description', '', 'text', `placeholder="Ex: Virement vers ${bankNames.primary}"`)}
      ${inputField('montant', 'Montant (€)', '', 'number', 'step="0.01" placeholder="Ex: 500"')}
      <div class="mb-4">
        <label class="block text-sm font-medium text-gray-300 mb-1.5">Compte</label>
        <div class="flex gap-3">
          ${COMPTES.map(c => `
            <label class="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-amber-400/40 transition has-[:checked]:border-amber-400 has-[:checked]:bg-amber-400/10">
              <input type="radio" name="compte" value="${c}" ${c === virDefaultBank ? 'checked' : ''} class="w-4 h-4 text-amber-400 bg-dark-800 border-dark-400 focus:ring-amber-400/40">
              <span class="text-sm text-gray-200">${c}</span>
            </label>
          `).join('')}
        </div>
      </div>
      ${pocketSelectHtml(virPockets)}
      ${pocketSplitZoneHtml()}
    `;
    openModal('Ajouter un virement', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      data.compte = document.querySelector('input[name="compte"]:checked')?.value || bankNames.secondary;
      data.categorie = 'Virement';
      if (!(Number(data.montant) > 0)) { showModalError('Indique un montant supérieur à 0.'); return false; }
      const pocketId = document.getElementById('pocket-select')?.value || 'aucun';
      const split = lireSplitPockets(document.getElementById('modal-body'));
      if (split && !split.length) { showModalError('Ajoute au moins un pocket avec un montant (ou « revenir à un seul pocket »).'); return false; }
      const items = store.get('suiviDepenses') || [];
      const op = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...data };
      if (split && split.length) op.pockets = split;
      else if (pocketId !== 'aucun') op.pocket = pocketId;
      items.unshift(op);
      store.set('suiviDepenses', items);
      const alerte = avertissementPockets(store, bankNames, data.compte, pocketsDeOp(op), Number(data.montant));
      appliquerPocketsOp(store, bankNames, data.compte, pocketsDeOp(op), 1);
      if (alerte) showToast(`Virement ajouté ✓ — ⚠ ${alerte}`, 'warning', 7000);
      else showToast('Virement ajouté ✓', 'success', 2000);
      navigate('suivi-depenses');
    });
    setupPocketBankSync(store, bankNames);
    wireSplitPockets(store, bankNames);
  });

  // Add Investissement (shortcut)
  document.getElementById('btn-add-invest')?.addEventListener('click', () => {
    const invDefaultBank = bankNames.secondary;
    const invPockets = getBankPockets(store, bankNames, invDefaultBank);
    const body = `
      ${inputField('date', 'Date', getToday(), 'date')}
      ${inputField('description', 'Description', '', 'text', 'placeholder="Ex: DCA PEA, Achat Bitcoin..."')}
      ${inputField('montant', 'Montant (€)', '', 'number', 'step="0.01" placeholder="Ex: 300"')}
      <div class="mb-4">
        <label class="block text-sm font-medium text-gray-300 mb-1.5">Compte</label>
        <div class="flex gap-3">
          ${COMPTES.map(c => `
            <label class="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-blue-400/40 transition has-[:checked]:border-blue-400 has-[:checked]:bg-blue-400/10">
              <input type="radio" name="compte" value="${c}" ${c === invDefaultBank ? 'checked' : ''} class="w-4 h-4 text-blue-400 bg-dark-800 border-dark-400 focus:ring-blue-400/40">
              <span class="text-sm text-gray-200">${c}</span>
            </label>
          `).join('')}
        </div>
      </div>
      ${pocketSelectHtml(invPockets)}
      ${pocketSplitZoneHtml()}
    `;
    openModal('Ajouter un investissement', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      data.compte = document.querySelector('input[name="compte"]:checked')?.value || bankNames.secondary;
      data.categorie = 'Investissement';
      if (!(Number(data.montant) > 0)) { showModalError('Indique un montant supérieur à 0.'); return false; }
      const pocketId = document.getElementById('pocket-select')?.value || 'aucun';
      const split = lireSplitPockets(document.getElementById('modal-body'));
      if (split && !split.length) { showModalError('Ajoute au moins un pocket avec un montant (ou « revenir à un seul pocket »).'); return false; }
      const items = store.get('suiviDepenses') || [];
      const op = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...data };
      if (split && split.length) op.pockets = split;
      else if (pocketId !== 'aucun') op.pocket = pocketId;
      items.unshift(op);
      store.set('suiviDepenses', items);
      const alerte = avertissementPockets(store, bankNames, data.compte, pocketsDeOp(op), Number(data.montant));
      appliquerPocketsOp(store, bankNames, data.compte, pocketsDeOp(op), 1);
      if (alerte) showToast(`Investissement ajouté ✓ — ⚠ ${alerte}`, 'warning', 7000);
      else showToast('Investissement ajouté ✓', 'success', 2000);
      navigate('suivi-depenses');
    });
    setupPocketBankSync(store, bankNames);
    wireSplitPockets(store, bankNames);
  });

  // Add NDF (shortcut)
  document.getElementById('btn-add-ndf')?.addEventListener('click', () => {
    const ndfDefaultBank = bankNames.secondary;
    const ndfPockets = getBankPockets(store, bankNames, ndfDefaultBank);
    const body = `
      ${inputField('date', 'Date', getToday(), 'date')}
      ${inputField('description', 'Description', '', 'text', 'placeholder="Ex: Restaurant client"')}
      ${inputField('montant', 'Montant (€)', '', 'number', 'step="0.01" placeholder="Ex: 35.50"')}
      <div class="mb-4">
        <label class="block text-sm font-medium text-gray-300 mb-1.5">Compte</label>
        <div class="flex gap-3">
          ${COMPTES.map(c => `
            <label class="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-purple-400/40 transition has-[:checked]:border-purple-400 has-[:checked]:bg-purple-400/10">
              <input type="radio" name="compte" value="${c}" ${c === ndfDefaultBank ? 'checked' : ''} class="w-4 h-4 text-purple-400 bg-dark-800 border-dark-400 focus:ring-purple-400/40">
              <span class="text-sm text-gray-200">${c}</span>
            </label>
          `).join('')}
        </div>
      </div>
      ${paiementFieldHtml('cb')}
      ${pocketSelectHtml(ndfPockets)}
      ${pocketSplitZoneHtml()}
    `;
    openModal('Ajouter une NDF', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      data.compte = document.querySelector('input[name="compte"]:checked')?.value || bankNames.secondary;
      data.paiement = document.querySelector('input[name="paiement"]:checked')?.value || 'cb';
      data.categorie = 'NDF';
      if (!(Number(data.montant) > 0)) { showModalError('Indique un montant supérieur à 0.'); return false; }
      const pocketId = document.getElementById('pocket-select')?.value || 'aucun';
      const split = lireSplitPockets(document.getElementById('modal-body'));
      if (split && !split.length) { showModalError('Ajoute au moins un pocket avec un montant (ou « revenir à un seul pocket »).'); return false; }
      const items = store.get('suiviDepenses') || [];
      const op = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...data };
      if (split && split.length) op.pockets = split;
      else if (pocketId !== 'aucun') op.pocket = pocketId;
      // Une NDF payée par CB sur Trade Republic est éligible Saveback/Round-up
      // NDF CB sur Trade Republic : Saveback uniquement, pas de Round-up
      // (une NDF est remboursée, elle ne déclenche pas d'arrondi investi)
      if (savebackEligible(op.paiement, op.compte, bankNames.secondary)) {
        const sb = crediterSaveback(store, op.montant);
        if (sb > 0) op.sb = sb;
      }
      items.unshift(op);
      store.set('suiviDepenses', items);
      const alerte = avertissementPockets(store, bankNames, data.compte, pocketsDeOp(op), Number(data.montant));
      appliquerPocketsOp(store, bankNames, data.compte, pocketsDeOp(op), 1);
      if (alerte) showToast(`NDF ajoutée ✓ — ⚠ ${alerte}`, 'warning', 7000);
      else showToast(op.sb ? `NDF ajoutée ✓ · Saveback +${op.sb.toFixed(2).replace('.', ',')} €` : 'NDF ajoutée ✓', 'success', 2500);
      navigate('suivi-depenses');
    });
    setupPocketBankSync(store, bankNames);
    wireSplitPockets(store, bankNames);
  });

  document.querySelectorAll('[data-del-expense]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.delExpense;
      const items = store.get('suiviDepenses') || [];
      const item = items.find(i => i.id === id);
      if (item) appliquerPocketsOp(store, bankNames, item.compte || bankNames.secondary, pocketsDeOp(item), -1);
      if (item) { annulerSaveback(store, item.sb); annulerRoundup(store, item.ru); }
      store.set('suiviDepenses', items.filter(i => i.id !== id));
      navigate('suivi-depenses');
    });
  });

  document.querySelectorAll('[data-del-revenu]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.delRevenu;
      const revenus = store.get('suiviRevenus') || [];
      const rev = revenus.find(r => r.id === id);
      if (rev) appliquerPocketsOp(store, bankNames, rev.compte || bankNames.primary, pocketsDeOp(rev), 1);
      store.set('suiviRevenus', revenus.filter(r => r.id !== id));
      navigate('suivi-depenses');
    });
  });

  // Archive row click — show past month details
  function showArchiveDetail(mois) {
    const archives = store.get('archiveDepenses') || [];
    const a = archives.find(ar => ar.mois === mois);
    if (!a) return;
    const label = new Date(mois + '-01').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    // Archive du mois précédent (pour les deltas du bilan)
    const triees = [...archives].sort((x, y) => x.mois.localeCompare(y.mois));
    const prevArchive = triees[triees.findIndex(x => x.mois === mois) - 1] || null;
    const allOps = (a.operations || []).map(o => ({ ...o, type: 'depense' }));
    const allRevs = (a.revenus || []).map(r => ({ ...r, type: 'revenu' }));
    const allItems = [...allRevs, ...allOps].sort((x, y) => (y.date || '').localeCompare(x.date || ''));
    const cochees = a.cochees || [];
    const depMensuelles = store.get('depensesMensuellesCIC') || [];

    // Group by bank
    const bankGroups = {};
    COMPTES.forEach(c => { bankGroups[c] = []; });
    allItems.forEach(item => {
      const c = item.compte || COMPTES[0];
      if (!bankGroups[c]) bankGroups[c] = [];
      bankGroups[c].push(item);
    });

    const renderArchiveOp = (op) => {
      const isRev = op.type === 'revenu';
      const isVirement = !isRev && (op.categorie || '') === 'Virement';
      const isNDF = !isRev && (op.categorie || '') === 'NDF';
      const isInvest = !isRev && (op.categorie || '') === 'Investissement';
      const isAutre = !isRev && (op.categorie || '') === 'Autre';
      const color = isRev ? 'text-emerald-400' : isInvest ? 'text-blue-400' : isVirement ? 'text-amber-400' : isNDF ? 'text-purple-400' : isAutre ? 'text-gray-400' : 'text-accent-red';
      const icon = isRev
        ? `<svg class="w-3 h-3 ${color} flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 19V5m0 0l-5 5m5-5l5 5"/></svg>`
        : `<svg class="w-3 h-3 ${color} flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14m0 0l5-5m-5 5l-5-5"/></svg>`;
      const sign = isRev ? '+' : '-';
      return `
        <div class="flex items-center justify-between py-px">
          <div class="flex items-center gap-1.5 min-w-0">
            ${icon}
            <span class="text-[10px] text-gray-600 w-12 flex-shrink-0">${(op.date || '').slice(5)}</span>
            <span class="text-[12px] text-gray-200 truncate">${op.description || '—'}</span>
            ${(() => { const et = etiquetteOp(store, bankNames, op); return et ? `<span class="text-[9px] text-gray-600 flex-shrink-0">${et}</span>` : ''; })()}
            ${isRev ? '' : pastillePourQui(store, op)}
          </div>
          <span class="text-[12px] font-medium ${color} ml-2 whitespace-nowrap">${sign}${formatCurrencyCents(Number(op.montant) || 0)}</span>
        </div>`;
    };

    const renderBankCol = (bankName, idx) => {
      const items = bankGroups[bankName] || [];
      // Identifier la colonne par le nom de banque, pas par l'index :
      // COMPTES[0] est la banque secondaire (TR), pas la primaire
      const isPrimary = bankName === bankNames.primary;
      const isSecondary = bankName === bankNames.secondary;
      const isExtra = !isPrimary && !isSecondary;
      const solde = isPrimary ? a.soldeFinalCIC : isSecondary ? a.soldeFinalTR : a['soldeFinal_' + (extraBanks.find(b => b.name === bankName)?.id || '')];
      const m = a.meta || {};
      const extraBankObj = isExtra ? extraBanks.find(b => b.name === bankName) : null;

      // Build sub-lines
      const subLine = (label, value, color = 'text-gray-400') =>
        `<div class="flex items-center justify-between px-2 py-0.5 bg-dark-700/40 border-b border-dark-400/10">
          <span class="text-[10px] text-gray-500">${label}</span>
          <span class="text-[10px] font-medium ${color}">${formatCurrencyCents(value)}</span>
        </div>`;

      let subLines = '';
      if (isPrimary) {
        subLines = subLine(m.lblSoldeDebutCIC || 'Solde début de mois', (Number(m.soldePrevCIC) || 0) + (Number(m.baseCIC) || 0));
        if (m.soldeObligCIC) subLines += subLine(m.lblSoldeObligCIC || 'Solde obligatoire', m.soldeObligCIC, 'text-amber-400');
        ((m.budgetPockets || {}).cic || []).forEach(p => { subLines += subLine(p.label, p.amount); });
      } else if (isSecondary) {
        subLines = subLine(m.lblSoldeDebutTR || 'Solde début de mois', (Number(m.soldePrevTR) || 0) + (Number(m.baseTR) || 0));
        const archPocketsTR = ((m.budgetPockets || {}).tr || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const soldeObligTR = (m.restantInvestTR || 0) + (m.restantPEATR || 0) + (m.budgetNDF || 0) + archPocketsTR;
        if (soldeObligTR) subLines += subLine(m.lblSoldeObligTR || 'Solde obligatoire fin de mois', soldeObligTR, 'text-accent-red');
        if (m.restantInvestTR) subLines += subLine(m.lblRestantInvest || 'Pocket 1', m.restantInvestTR);
        if (m.restantPEATR) subLines += subLine(m.lblRestantPEA || 'Pocket 2', m.restantPEATR);
        if (m.budgetNDF) subLines += subLine(m.lblNDF || 'Pocket 3', m.budgetNDF, 'text-purple-400');
        if (m.budgetQuotidien) subLines += subLine(m.lblEnveloppe || 'Pocket 4', m.budgetQuotidien);
        ((m.budgetPockets || {}).tr || []).forEach(p => { subLines += subLine(p.label, p.amount); });
      } else if (isExtra && extraBankObj) {
        const prevExtra = (Number((m.extraPrev || {})[extraBankObj.id]) || 0) + (Number((m.extraBase || {})[extraBankObj.id]) || 0);
        const obligExtra = (m.extraOblig || {})[extraBankObj.id] || 0;
        subLines = subLine('Solde début de mois', prevExtra)
                 + subLine('Solde obligatoire', obligExtra, 'text-amber-400');
      }

      // TR features
      let trFeatHtml = '';
      if (isSecondary && m.trInterets !== undefined) {
        trFeatHtml = `
          <div class="border-t border-dark-400/20 mt-1 pt-0.5">
            ${subLine(m.lblInterets || 'Intérêts', m.trInterets || 0, 'text-emerald-400')}
            ${subLine(m.lblSaveback || 'Saveback', m.trSaveback || 0, 'text-accent-amber')}
            ${subLine(m.lblRoundup || 'Round-up', m.trRoundup || 0, 'text-accent-red')}
          </div>`;
      }

      // Mensuelles cochées (primary bank)
      const archDepMensuelles = a.depMensuelles || depMensuelles;
      let mensuellesHtml = '';
      if (isPrimary && archDepMensuelles.length > 0) {
        const totalCochees = archDepMensuelles.filter(d => cochees.includes(d.id)).reduce((s, d) => s + d.montant, 0);
        mensuellesHtml = `
          <div class="border-t border-dark-400/20 mt-1 pt-1">
            <div class="flex items-center justify-between mb-0.5 px-1">
              <span class="text-[10px] text-gray-500 font-medium">Dépenses mensuelles ${cochees.length}/${archDepMensuelles.length}</span>
              <span class="text-[11px] font-medium text-accent-red">${formatCurrencyCents(totalCochees)}</span>
            </div>
            ${archDepMensuelles.map(d => {
              const checked = cochees.includes(d.id);
              return `
              <div class="flex items-center justify-between py-px pl-3 pr-1">
                <span class="text-[10px] ${checked ? 'text-gray-500 line-through' : 'text-gray-400'}">${d.nom}</span>
                <span class="text-[10px] text-gray-600">${formatCurrencyCents(d.montant)}</span>
              </div>`;
            }).join('')}
          </div>`;
      }

      return `
        <div class="flex-1 min-w-0">
          <div class="flex items-center justify-between mb-1">
            <span class="text-xs font-semibold text-gray-300">${bankName}</span>
            <span class="text-sm font-bold text-gray-100">${solde !== undefined ? formatCurrencyCents(solde) : '—'}</span>
          </div>
          ${subLines}
          <div class="mt-1 space-y-0">
            ${items.map(renderArchiveOp).join('')}
            ${items.length === 0 ? '<p class="text-[10px] text-gray-600 py-1">Aucune opération</p>' : ''}
          </div>
          ${trFeatHtml}
          ${mensuellesHtml}
        </div>`;
    };

    // Custom wide modal (bypass openModal which is max-w-lg)
    const existing = document.getElementById('app-modal');
    if (existing) existing.remove();
    const modal = document.createElement('div');
    modal.id = 'app-modal';
    modal.className = 'fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4';
    modal.innerHTML = `
      <div class="bg-dark-700 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] overflow-hidden border border-dark-400/50 flex flex-col">
        <div class="px-6 py-4 border-b border-dark-400/50 flex items-center justify-between flex-shrink-0">
          <h3 class="text-lg font-semibold text-gray-100">Bilan · <span class="capitalize">${label}</span></h3>
          <button id="modal-close-x" class="text-gray-400 hover:text-gray-100 transition text-2xl leading-none px-1">&times;</button>
        </div>
        <div class="overflow-x-auto overflow-y-auto flex-1 p-5">
          ${bilanHeaderHtml(a, prevArchive)}
          <div class="grid grid-cols-${COMPTES.length} gap-5" style="min-width: ${COMPTES.length * 280}px;">
            ${COMPTES.map((c, i) => renderBankCol(c, i)).join('')}
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelector('#modal-close-x').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
  }

  document.querySelectorAll('.archive-row').forEach(row => {
    row.addEventListener('click', () => showArchiveDetail(row.dataset.mois));
  });

  // Bilan affiché automatiquement juste après une clôture
  if (_bilanApresCloture) {
    const mk = _bilanApresCloture;
    _bilanApresCloture = null;
    const an = Number(mk.slice(0, 4));
    // Décembre clos : le récit de l'année, qui mène au bilan du mois
    if (mk.endsWith('-12') && anneesAvecBilan(store.get('archiveDepenses')).includes(an)) ouvrirBilanAnnee(store, an, { voirMois: () => showArchiveDetail(mk) });
    else if ((store.get('tempsGagne') || {})[mk]) ouvrirFeuille(store, mk, { voirMois: () => showArchiveDetail(mk) });
    else showArchiveDetail(mk);
  }
  document.querySelectorAll('[data-bilan-annee]').forEach(b => b.addEventListener('click', (e) => {
    e.preventDefault(); // le bouton vit aussi dans l'en-tête repliable des archives
    ouvrirBilanAnnee(store, Number(b.dataset.bilanAnnee));
  }));

  // ---- Déclôturer le dernier mois clôturé (clôture faite par erreur) ----
  document.querySelectorAll('[data-unclose]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const mois = btn.dataset.unclose;
      const archives = store.get('archiveDepenses') || [];
      const sorted = [...archives].sort((a, b) => b.mois.localeCompare(a.mois));
      if (!sorted.length || sorted[0].mois !== mois) return;
      const a = sorted[0];
      const label = new Date(mois + '-01').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      confirmModal(`Déclôturer ${label} ?`,
        'Le mois redevient le mois en cours : opérations, coches et soldes de début de mois sont restaurés tels qu\'au moment de la clôture. Les coches faites depuis sur le mois suivant seront effacées.',
        () => {
          const meta = a.meta || {};
          // 1. Soldes de début de mois restaurés (valeurs d'avant clôture, snapshotées dans l'archive)
          const prev = store.get('soldeMoisPrecedent') || {};
          const newPrev = { ...prev, cic: Number(meta.soldePrevCIC) || 0, tr: Number(meta.soldePrevTR) || 0 };
          Object.entries(meta.extraPrev || {}).forEach(([k, v]) => { newPrev[k] = Number(v) || 0; });
          store.set('soldeMoisPrecedent', newPrev);
          // 2. Opérations et revenus du mois réinjectés (sans doublons d'id)
          const curOps = store.get('suiviDepenses') || [];
          const idsOps = new Set(curOps.map(o => o.id));
          store.set('suiviDepenses', [...(a.operations || []).filter(o => !idsOps.has(o.id)), ...curOps]);
          const curRev = store.get('suiviRevenus') || [];
          const idsRev = new Set(curRev.map(o => o.id));
          store.set('suiviRevenus', [...(a.revenus || []).filter(o => !idsRev.has(o.id)), ...curRev]);
          // 3. Compteurs TR du mois restaurés (la clôture les avait remis à zéro)
          const trF = store.get('trFeatures') || {};
          trF.interets = Number(meta.trInterets) || 0;
          trF.saveback = Number(meta.trSaveback) || 0;
          trF.roundup = Number(meta.trRoundup) || 0;
          store.set('trFeatures', trF);
          // 4. Pockets restaurés tels qu'au moment de la clôture
          if (meta.budgetPockets) store.set('budgetPockets', JSON.parse(JSON.stringify(meta.budgetPockets)));
          // 4b. Lignes récurrentes restaurées telles qu'avant la clôture
          // (défait les changements programmés que la clôture avait appliqués)
          if (a.depMensuelles) store.set('depensesMensuellesCIC', JSON.parse(JSON.stringify(a.depMensuelles)));
          if (a.dcaTR) store.set('dcaMensuelsTR', JSON.parse(JSON.stringify(a.dcaTR)));
          if (a.revMensuelsTR) store.set('revenusMensuelsTR', JSON.parse(JSON.stringify(a.revMensuelsTR)));
          if (a.prelevTR) store.set('prelevementsTR', JSON.parse(JSON.stringify(a.prelevTR)));
          if (meta.apportsCIC) store.set('apportsMensuelsCIC', JSON.parse(JSON.stringify(meta.apportsCIC)));
          if (meta.mensuellesExtra) store.set('mensuellesExtra', JSON.parse(JSON.stringify(meta.mensuellesExtra)));
          if (meta.apportsExtra) store.set('apportsExtra', JSON.parse(JSON.stringify(meta.apportsExtra)));
          // 5. Les coches des mois postérieurs sont forcément nées après la clôture : on les efface
          const allConf = store.get('trRecurringConfirmed') || {};
          Object.keys(allConf).forEach(k => { if (k > mois) delete allConf[k]; });
          store.set('trRecurringConfirmed', allConf);
          const allCoch = store.get('cicMensuellesCochees') || {};
          Object.keys(allCoch).forEach(k => { if (k > mois) delete allCoch[k]; });
          store.set('cicMensuellesCochees', allCoch);
          const allCochX = store.get('extraMensuellesCochees') || {};
          Object.keys(allCochX).forEach(k => { if (k > mois) delete allCochX[k]; });
          store.set('extraMensuellesCochees', allCochX);
          const allApC = store.get('cicApportsCoches') || {};
          Object.keys(allApC).forEach(k => { if (k > mois) delete allApC[k]; });
          store.set('cicApportsCoches', allApC);
          const allApX = store.get('extraApportsCoches') || {};
          Object.keys(allApX).forEach(k => { if (k > mois) delete allApX[k]; });
          store.set('extraApportsCoches', allApX);
          // 6. L'archive disparaît → ce mois redevient le mois de travail effectif
          store.set('archiveDepenses', archives.filter(x => x.mois !== mois));
          if ((store.get('tempsGagne') || {})[mois]) oublierMois(store, mois); // recompté à la prochaine clôture
          showToast(`${label} déclôturé ✓ — le mois est de nouveau en cours`, 'success', 3500);
          navigate('suivi-depenses');
        });
    });
  });
}
