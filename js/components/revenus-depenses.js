import { formatCurrencyCents, openModal, getFormData, inputField, selectField, confirmModal } from '../utils.js?v=20261215f';
import { createChart, COLORS } from '../charts/chart-config.js';

const DEPENSE_TYPES = [
  { key: 'Fixe', label: 'Dépenses fixes', icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6' },
  { key: 'Variable', label: 'Dépenses variables', icon: 'M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 100 4 2 2 0 000-4z' },
  { key: 'Abonnement', label: 'Abonnements', icon: 'M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15' },
  { key: 'Investissement', label: 'Investissements', icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6' },
];

const FREQ_OPTIONS = [
  { value: 'Mensuel', label: 'Mensuel' },
  { value: 'Annuel', label: 'Annuel' },
];

function getMensuelLisse(item) {
  const montant = Number(item.montantMensuel) || 0;
  if (item.frequence === 'Annuel') return montant / 12;
  // Prélèvements sur 10 ou 11 mois (taxe foncière, mensualités énergie) :
  // le lissé répartit le coût réel annuel sur 12 mois
  const mois = Number(item.moisParAn) || 12;
  return montant * mois / 12;
}

function moisParAnFieldHtml(selected = 12) {
  return `
    <div class="mb-4">
      <label class="block text-sm font-medium text-gray-300 mb-1.5">Prélevé sur</label>
      <div class="flex gap-2">
        ${[12, 11, 10].map(m => `
        <label class="flex-1 text-center cursor-pointer px-3 py-2 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-accent-amber/40 has-[:checked]:border-accent-amber has-[:checked]:bg-accent-amber/10 transition">
          <input type="radio" name="moisParAn" value="${m}" ${m === selected ? 'checked' : ''} class="sr-only">
          <span class="text-xs text-gray-200 font-medium">${m} mois</span>
        </label>`).join('')}
      </div>
      <p class="text-[10px] text-gray-500 mt-1.5">Ex. taxe foncière : 10 mois (janv.–oct.) · mensualités Engie : souvent 11 + régularisation. Le lissé et l'annuel s'ajustent automatiquement. Ignoré en fréquence annuelle.</p>
    </div>`;
}

function getMoisParAnFromModal() {
  return Number(document.querySelector('input[name="moisParAn"]:checked')?.value) || 12;
}

function getDepensesByType(depenses, typeKey) {
  return depenses.filter(d => (d.typeDepense || 'Fixe') === typeKey);
}

function sumLisse(items) {
  return items.reduce((s, d) => s + getMensuelLisse(d), 0);
}

function formatFreqLabel(item) {
  const montant = Number(item.montantMensuel) || 0;
  if (item.frequence === 'Annuel') {
    return `${formatCurrencyCents(montant)}/an`;
  }
  return `${formatCurrencyCents(montant)}/mois`;
}

function formatLisseLabel(item) {
  if (item.frequence === 'Annuel') {
    return `≈ ${formatCurrencyCents(getMensuelLisse(item))}/mois`;
  }
  return '';
}

function checkboxField(name, label, checked = false) {
  return `
    <div class="mb-4 flex items-center gap-3">
      <input type="checkbox" name="${name}" id="field-${name}" ${checked ? 'checked' : ''}
        class="w-4 h-4 rounded bg-dark-800 border-dark-400/50 text-accent-amber focus:ring-accent-amber/40">
      <label for="field-${name}" class="text-sm text-gray-300">${label}</label>
    </div>
  `;
}

function montantFields(mensuel, lisse, annuel) {
  const cls = 'input-field w-full px-3 py-2.5 text-left';
  return `
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
      <div>
        <label class="block text-sm font-medium text-gray-300 mb-1.5">Mensuel (€)</label>
        <input type="number" id="field-valMensuel" value="${mensuel}" step="any" class="${cls}">
      </div>
      <div>
        <label class="block text-sm font-medium text-accent-amber/80 mb-1.5">Lissé (€)</label>
        <input type="number" id="field-valLisse" value="${lisse}" step="any" class="${cls}">
      </div>
      <div>
        <label class="block text-sm font-medium text-gray-300 mb-1.5">Annuel (€)</label>
        <input type="number" id="field-valAnnuel" value="${annuel}" step="any" class="${cls}">
      </div>
    </div>
  `;
}

function setupMontantSync() {
  const freqEl = document.getElementById('field-frequence');
  const mEl = document.getElementById('field-valMensuel');
  const lEl = document.getElementById('field-valLisse');
  const aEl = document.getElementById('field-valAnnuel');
  if (!mEl || !lEl || !aEl) return;

  const round2 = v => Math.round(v * 100) / 100;
  const moisSel = () => Number(document.querySelector('input[name="moisParAn"]:checked')?.value) || 12;

  mEl.addEventListener('input', () => {
    const v = parseFloat(mEl.value) || 0;
    if (freqEl) freqEl.value = 'Mensuel';
    lEl.value = v ? round2(v * moisSel() / 12) : '';
    aEl.value = v ? round2(v * moisSel()) : '';
  });

  aEl.addEventListener('input', () => {
    const v = parseFloat(aEl.value) || 0;
    if (freqEl) freqEl.value = 'Annuel';
    mEl.value = 0;
    lEl.value = v ? round2(v / 12) : '';
  });

  lEl.addEventListener('input', () => {
    const v = parseFloat(lEl.value) || 0;
    const freq = freqEl?.value || 'Mensuel';
    aEl.value = v ? round2(v * 12) : '';
    if (freq === 'Mensuel') {
      mEl.value = v ? round2(v * 12 / moisSel()) : '';
    }
  });

  document.querySelectorAll('input[name="moisParAn"]').forEach(r => {
    r.addEventListener('change', () => {
      const freq = freqEl?.value || 'Mensuel';
      if (freq !== 'Mensuel') return;
      const v = parseFloat(mEl.value) || 0;
      lEl.value = v ? round2(v * moisSel() / 12) : '';
      aEl.value = v ? round2(v * moisSel()) : '';
    });
  });

  if (freqEl) {
    freqEl.addEventListener('change', () => {
      const l = parseFloat(lEl.value) || 0;
      if (freqEl.value === 'Mensuel') {
        mEl.value = l || '';
        aEl.value = l ? round2(l * 12) : '';
      } else {
        mEl.value = 0;
        aEl.value = l ? round2(l * 12) : '';
      }
    });
  }
}

function getMontantFromModal() {
  const freq = document.getElementById('field-frequence')?.value || 'Mensuel';
  const mensuel = parseFloat(document.getElementById('field-valMensuel')?.value) || 0;
  const annuel = parseFloat(document.getElementById('field-valAnnuel')?.value) || 0;
  return freq === 'Annuel' ? annuel : mensuel;
}

function renderDepenseBlock(g) {
  return `
        <details open class="card-dark rounded-xl overflow-hidden group">
          <summary class="flex items-center justify-between px-4 py-3 cursor-pointer select-none">
            <div class="flex items-center gap-3">
              <div class="w-7 h-7 rounded-lg bg-accent-red/15 flex items-center justify-center flex-shrink-0">
                <svg class="w-3.5 h-3.5 text-accent-red" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="${g.icon}"/>
                </svg>
              </div>
              <h2 class="text-sm font-semibold text-gray-200">${g.label}</h2>
              ${g.items.length > 0 ? `
              <span class="text-[10px] font-light text-gray-500 tracking-wide">${formatCurrencyCents(g.items.reduce((s, d) => s + (d.frequence === 'Annuel' ? 0 : (Number(d.montantMensuel) || 0)), 0))}/mois</span>
              <span class="text-[10px] font-light text-accent-amber/60 tracking-wide">${formatCurrencyCents(g.total)}/mois lissé</span>
              <span class="text-[10px] font-light text-gray-500 tracking-wide">${formatCurrencyCents(g.total * 12)}/an</span>
              ` : ''}
            </div>
            <div class="flex items-center gap-3">
              <button class="btn-add-depense px-3 py-1 bg-accent-red/20 text-accent-red text-xs rounded-lg hover:bg-accent-red/30 transition font-medium" data-type="${g.key}" onclick="event.stopPropagation()">+ Ajouter</button>
              <svg class="w-4 h-4 text-gray-500 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
            </div>
          </summary>
          ${g.items.length > 0 ? `
          <div class="overflow-x-auto">
          <div class="min-w-[360px]">
          <div class="grid grid-cols-[minmax(0,1fr)_4.3rem_4.3rem_4.6rem_1rem] sm:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_5.5rem_1.2rem] items-center px-2.5 sm:px-4 py-1 border-b border-dark-400/30">
            <span class="text-[10px] text-gray-500 uppercase tracking-wider">Poste</span>
            <span class="text-[10px] text-gray-500 uppercase tracking-wider text-right">Mensuel</span>
            <span class="text-[10px] text-accent-amber/60 uppercase tracking-wider text-right">Lissé</span>
            <span class="text-[10px] text-gray-500 uppercase tracking-wider text-right">Annuel</span>
            <span></span>
          </div>
          <div class="divide-y divide-dark-400/20">
            ${g.items.map(d => {
              const montant = Number(d.montantMensuel) || 0;
              const mensuel = d.frequence === 'Annuel' ? 0 : montant;
              const lisse = getMensuelLisse(d);
              const annuel = lisse * 12;
              return `
            <div class="grid grid-cols-[minmax(0,1fr)_4.3rem_4.3rem_4.6rem_1rem] sm:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_5.5rem_1.2rem] items-center px-2.5 sm:px-4 py-1.5 hover:bg-dark-600/30 transition group/row cursor-grab active:cursor-grabbing dep-drag-row" draggable="true" data-edit-dep="${d.id}" data-dep-type="${g.key}" data-drag-dep-id="${d.id}">
              <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <svg class="w-3 h-4 text-gray-600 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/>
                  <circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/>
                  <circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/>
                </svg>
                <div class="min-w-0">
                  <p class="text-xs text-gray-200 truncate leading-tight">${d.nom}</p>
                  <p class="text-[9px] font-light text-gray-500 truncate leading-tight">${d.categorie || 'Autre'}${d.frequence === 'Annuel' ? ' · An' : ''}${d.frequence !== 'Annuel' && Number(d.moisParAn) && Number(d.moisParAn) !== 12 ? ` · <span class="text-accent-amber/80">${d.moisParAn} mois</span>` : ''}</p>
                </div>
              </div>
              <span class="text-xs text-right whitespace-nowrap ${mensuel > 0 ? 'text-gray-100 font-medium' : 'text-gray-600'}">${formatCurrencyCents(mensuel)}</span>
              <span class="text-xs text-right whitespace-nowrap ${d.frequence === 'Annuel' ? 'text-accent-amber font-medium' : 'text-gray-400'}">${formatCurrencyCents(lisse)}</span>
              <span class="text-xs text-right whitespace-nowrap ${d.frequence === 'Annuel' ? 'text-gray-100 font-medium' : 'text-gray-400'}">${formatCurrencyCents(annuel)}</span>
              <button data-del-dep="${d.id}" class="lg:opacity-0 lg:group-hover/row:opacity-100 text-accent-red/60 hover:text-accent-red text-[10px] font-medium transition text-right" onclick="event.stopPropagation()">✕</button>
            </div>`;
            }).join('')}
          </div>
          <div class="grid grid-cols-[minmax(0,1fr)_4.3rem_4.3rem_4.6rem_1rem] sm:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_5.5rem_1.2rem] items-center px-2.5 sm:px-4 py-2 border-t border-dark-400/40 bg-dark-700/30">
            <span class="text-xs font-bold text-gray-300 uppercase">Total</span>
            <span class="text-xs font-bold text-gray-100 text-right">${formatCurrencyCents(g.items.reduce((s, d) => s + (d.frequence === 'Annuel' ? 0 : (Number(d.montantMensuel) || 0)), 0))}</span>
            <span class="text-xs font-bold text-accent-amber text-right">${formatCurrencyCents(g.total)}</span>
            <span class="text-xs font-bold text-gray-100 text-right">${formatCurrencyCents(g.total * 12)}</span>
            <span></span>
          </div>
          </div>
          </div>
          ` : '<p class="px-4 py-3 text-gray-600 text-xs">Aucune dépense.</p>'}
        </details>`;
}

export function render(store) {
  const revenus = store.get('revenus');
  const depenses = store.get('depenses');
  // Lissé = même formule que le Sankey et les pieds de tableaux
  // (getMensuelLisse : annuels /12 ET lignes « N mois par an » × N/12) —
  // sinon la carte Balance et le graphe divergent dès qu'une ligne n'est
  // pas prélevée 12 mois sur 12 (taxe foncière, gaz, cantine…)
  const totalR = revenus.filter(r => !r.informatif).reduce((s, r) => s + getMensuelLisse(r), 0);
  const totalD = depenses.reduce((s, d) => s + getMensuelLisse(d), 0);
  const balance = totalR - totalD;

  // Compute direct monthly totals (only items marked mensuel, excluding informatif)
  const revMensuelDirect = revenus.filter(r => r.frequence !== 'Annuel' && !r.informatif).reduce((s, r) => s + (Number(r.montantMensuel) || 0), 0);
  const depMensuelDirect = depenses.filter(d => d.frequence !== 'Annuel').reduce((s, d) => s + (Number(d.montantMensuel) || 0), 0);

  // Balance « avec info » : les lignes marquées informatives sont réintégrées,
  // SAUF les tickets resto (pas du cash librement disponible)
  const revInfoHorsTR = revenus.filter(r => r.informatif && !/resto|restaurant/i.test(r.nom || ''));
  const infoDirect = revInfoHorsTR.filter(r => r.frequence !== 'Annuel').reduce((s, r) => s + (Number(r.montantMensuel) || 0), 0);
  const infoLisse = revInfoHorsTR.reduce((s, r) => s + ((Number(r.montantMensuel) || 0) / (r.frequence === 'Annuel' ? 12 : 1)), 0);

  // Check if there are any annual items
  const hasAnnualItems = revenus.some(r => r.frequence === 'Annuel') || depenses.some(d => d.frequence === 'Annuel');

  const depenseGroups = DEPENSE_TYPES.map(t => {
    const items = getDepensesByType(depenses, t.key);
    return { ...t, items, total: sumLisse(items) };
  });

  return `
    <div class="space-y-6">
      <div>
        <h2 class="text-2xl font-bold text-gray-100 flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
            <svg class="w-5 h-5 text-indigo-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"/>
            </svg>
          </div>
          Flux mensuels
        </h2>
        <p class="text-gray-500 text-sm mt-1">Tes revenus et dépenses récurrents du mois</p>
      </div>

      <!-- KPI -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div class="card-dark rounded-xl p-4 border-l-2 border-emerald-500/40">
          <div class="flex items-center gap-2 mb-2.5">
            <div class="w-7 h-7 rounded-lg bg-accent-green/20 flex items-center justify-center flex-shrink-0">
              <svg class="w-3.5 h-3.5 text-accent-green" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 19V5m0 0l-5 5m5-5l5 5"/>
              </svg>
            </div>
            <span class="text-xs font-semibold text-gray-400 uppercase tracking-wider">Revenus</span>
          </div>
          <p class="text-xl font-bold text-accent-green">${formatCurrencyCents(revMensuelDirect)}<span class="text-[10px] font-normal text-gray-500 ml-1">/mois</span></p>
          <div class="flex items-center gap-3 mt-1.5">
            <span class="text-[10px] text-accent-amber/70">${formatCurrencyCents(totalR)} lissé</span>
            <span class="text-[10px] text-gray-500">${formatCurrencyCents(totalR * 12)}/an</span>
          </div>
        </div>
        <div class="card-dark rounded-xl p-4 border-l-2 border-red-500/40">
          <div class="flex items-center gap-2 mb-2.5">
            <div class="w-7 h-7 rounded-lg bg-accent-red/20 flex items-center justify-center flex-shrink-0">
              <svg class="w-3.5 h-3.5 text-accent-red" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 5v14m0 0l5-5m-5 5l-5-5"/>
              </svg>
            </div>
            <span class="text-xs font-semibold text-gray-400 uppercase tracking-wider">Dépenses</span>
          </div>
          <p class="text-xl font-bold text-accent-red">${formatCurrencyCents(depMensuelDirect)}<span class="text-[10px] font-normal text-gray-500 ml-1">/mois</span></p>
          <div class="flex items-center gap-3 mt-1.5">
            <span class="text-[10px] text-accent-amber/70">${formatCurrencyCents(totalD)} lissé</span>
            <span class="text-[10px] text-gray-500">${formatCurrencyCents(totalD * 12)}/an</span>
          </div>
        </div>
        <div class="card-dark rounded-xl p-4 border-l-2 ${balance >= 0 ? 'border-purple-500/40' : 'border-orange-500/40'}">
          <div class="flex items-center gap-2 mb-2.5">
            <div class="w-7 h-7 rounded-lg ${balance >= 0 ? 'bg-purple-500/20' : 'bg-orange-500/20'} flex items-center justify-center flex-shrink-0">
              <svg class="w-3.5 h-3.5 ${balance >= 0 ? 'text-purple-400' : 'text-orange-400'}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3"/>
              </svg>
            </div>
            <span class="text-xs font-semibold text-gray-400 uppercase tracking-wider">Balance</span>
          </div>
          <p class="text-xl font-bold ${balance >= 0 ? 'text-purple-400' : 'text-orange-400'}">${formatCurrencyCents(Math.abs(revMensuelDirect - depMensuelDirect))}<span class="text-[10px] font-normal text-gray-500 ml-1">/mois</span></p>
          <div class="flex items-center gap-3 mt-1.5">
            <span class="text-[10px] ${balance >= 0 ? 'text-purple-400/60' : 'text-orange-400/60'}">${formatCurrencyCents(Math.abs(balance))} lissé</span>
            <span class="text-[10px] text-gray-500">${formatCurrencyCents(Math.abs(balance * 12))}/an</span>
          </div>
          <p class="text-[9px] text-gray-600 mt-1">Hors 13ᵉ mois, hors primes, hors TR, hors Int. et Part.</p>
          ${infoLisse > 0.005 || infoDirect > 0.005 ? `
          <div class="mt-1.5 pt-1.5 border-t border-dark-400/15 text-[10px] text-gray-500" title="Les lignes marquées « informatif » sont réintégrées, sauf les tickets resto (pas du cash librement disponible)">
            avec info <span class="text-gray-600">(hors T. Resto)</span> :
            <span class="font-semibold ${revMensuelDirect + infoDirect - depMensuelDirect >= 0 ? 'text-purple-400' : 'text-orange-400'}">${formatCurrencyCents(Math.abs(revMensuelDirect + infoDirect - depMensuelDirect))}/mois</span>
            · ${formatCurrencyCents(Math.abs(balance + infoLisse))} lissé
          </div>` : ''}
        </div>
      </div>

      <!-- Revenus & Dépenses — grille 2 colonnes -->
      <div class="flex items-center justify-end mb-2 gap-2">
        <button id="btn-seed-revenus" class="px-3 py-1.5 text-gray-500 hover:text-accent-amber text-xs rounded-lg hover:bg-dark-500 transition">Défaut revenus</button>
        <button id="btn-seed-depenses" class="px-3 py-1.5 text-gray-500 hover:text-accent-amber text-xs rounded-lg hover:bg-dark-500 transition">Défaut dépenses</button>
      </div>

      <!-- Row 1: Revenus + Chart -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <details open class="card-dark rounded-xl overflow-hidden group">
          <summary class="flex items-center justify-between px-4 py-3 cursor-pointer select-none">
            <div class="flex items-center gap-3">
              <div class="w-7 h-7 rounded-lg bg-accent-green/20 flex items-center justify-center flex-shrink-0">
                <svg class="w-3.5 h-3.5 text-accent-green" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/>
                </svg>
              </div>
              <h2 class="text-sm font-semibold text-gray-200">Revenus</h2>
              <span class="text-[10px] font-light text-gray-500 tracking-wide">${formatCurrencyCents(revenus.filter(r => !r.informatif).reduce((s, r) => s + (r.frequence === 'Annuel' ? 0 : (Number(r.montantMensuel) || 0)), 0))}/mois</span>
              <span class="text-[10px] font-light text-accent-amber/60 tracking-wide">${formatCurrencyCents(revenus.filter(r => !r.informatif).reduce((s, r) => s + getMensuelLisse(r), 0))}/mois lissé</span>
              <span class="text-[10px] font-light text-gray-500 tracking-wide">${formatCurrencyCents(revenus.filter(r => !r.informatif).reduce((s, r) => s + getMensuelLisse(r), 0) * 12)}/an</span>
            </div>
            <div class="flex items-center gap-3">
              <button id="btn-add-revenu" class="px-3 py-1 bg-accent-green/20 text-accent-green text-xs rounded-lg hover:bg-accent-green/30 transition font-medium" onclick="event.stopPropagation()">+ Ajouter</button>
              <svg class="w-4 h-4 text-gray-500 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
            </div>
          </summary>
          ${revenus.length > 0 ? `
          <div class="overflow-x-auto">
          <div class="min-w-[360px]">
          <div class="grid grid-cols-[minmax(0,1fr)_4.3rem_4.3rem_4.6rem_1rem] sm:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_5.5rem_1.2rem] items-center px-2.5 sm:px-4 py-1 border-b border-dark-400/30">
            <span class="text-[10px] text-gray-500 uppercase tracking-wider">Source</span>
            <span class="text-[10px] text-gray-500 uppercase tracking-wider text-right">Mensuel</span>
            <span class="text-[10px] text-accent-amber/60 uppercase tracking-wider text-right">Lissé</span>
            <span class="text-[10px] text-gray-500 uppercase tracking-wider text-right">Annuel</span>
            <span></span>
          </div>
          <div class="divide-y divide-dark-400/20">
            ${revenus.map(r => {
              const montant = Number(r.montantMensuel) || 0;
              const mensuel = r.frequence === 'Annuel' ? 0 : montant;
              const lisse = getMensuelLisse(r);
              const annuel = lisse * 12;
              return `
            <div class="grid grid-cols-[minmax(0,1fr)_4.3rem_4.3rem_4.6rem_1rem] sm:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_5.5rem_1.2rem] items-center px-2.5 sm:px-4 py-1.5 hover:bg-dark-600/30 transition group/row cursor-grab active:cursor-grabbing rev-drag-row ${r.informatif ? 'opacity-50' : ''}" draggable="true" data-edit-rev="${r.id}" data-drag-rev-id="${r.id}">
              <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <svg class="w-3 h-4 text-gray-600 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/>
                  <circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/>
                  <circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/>
                </svg>
                <div class="min-w-0">
                  <p class="text-xs text-gray-200 truncate leading-tight">${r.nom}</p>
                  <p class="text-[9px] font-light text-gray-500 truncate leading-tight">${r.type || 'Autre'}${r.frequence === 'Annuel' ? ' · An' : ''}${r.informatif ? ' · Info' : ''}</p>
                </div>
              </div>
              <span class="text-xs text-right whitespace-nowrap ${mensuel > 0 ? 'text-gray-100 font-medium' : 'text-gray-600'}">${formatCurrencyCents(mensuel)}</span>
              <span class="text-xs text-right whitespace-nowrap ${r.frequence === 'Annuel' ? 'text-accent-amber font-medium' : 'text-gray-400'}">${formatCurrencyCents(lisse)}</span>
              <span class="text-xs text-right whitespace-nowrap ${r.frequence === 'Annuel' ? 'text-gray-100 font-medium' : 'text-gray-400'}">${formatCurrencyCents(annuel)}</span>
              <button data-del-rev="${r.id}" class="lg:opacity-0 lg:group-hover/row:opacity-100 text-accent-red/60 hover:text-accent-red text-[10px] font-medium transition text-right" onclick="event.stopPropagation()">✕</button>
            </div>`;
            }).join('')}
          </div>
          <div class="grid grid-cols-[minmax(0,1fr)_4.3rem_4.3rem_4.6rem_1rem] sm:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_5.5rem_1.2rem] items-center px-2.5 sm:px-4 py-2 border-t border-dark-400/40 bg-dark-700/30">
            <span class="text-xs font-bold text-gray-300 uppercase">Totaux</span>
            <span class="text-xs font-bold text-gray-100 text-right">${formatCurrencyCents(revenus.filter(r => !r.informatif).reduce((s, r) => s + (r.frequence === 'Annuel' ? 0 : (Number(r.montantMensuel) || 0)), 0))}</span>
            <span class="text-xs font-bold text-accent-amber text-right">${formatCurrencyCents(revenus.filter(r => !r.informatif).reduce((s, r) => s + getMensuelLisse(r), 0))}</span>
            <span class="text-xs font-bold text-gray-100 text-right">${formatCurrencyCents(revenus.filter(r => !r.informatif).reduce((s, r) => s + getMensuelLisse(r), 0) * 12)}</span>
            <span></span>
          </div>
          </div>
          </div>
          ` : '<p class="px-4 py-3 text-gray-600 text-xs">Aucun revenu.</p>'}
        </details>

        <!-- Chart / Sankey combined card -->
        <div class="card-dark rounded-xl p-4 flex flex-col" id="chart-dep-card">
          <div class="flex items-center justify-between mb-3">
            <div class="flex items-center gap-2">
              <button id="viz-prev" class="w-6 h-6 flex items-center justify-center rounded-full hover:bg-dark-500 transition text-gray-500 hover:text-gray-300">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/></svg>
              </button>
              <h2 id="viz-title" class="text-sm font-semibold text-gray-200">Flux financier</h2>
              <button id="viz-next" class="w-6 h-6 flex items-center justify-center rounded-full hover:bg-dark-500 transition text-gray-500 hover:text-gray-300">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
              </button>
            </div>
            <div class="flex rounded-lg overflow-hidden border border-dark-400/50">
              <button data-viz-tab="mensuel" class="viz-tab px-3 py-1 text-[10px] font-medium transition bg-dark-600 text-gray-200">Mensuel</button>
              <button data-viz-tab="lisse" class="viz-tab px-3 py-1 text-[10px] font-medium transition text-gray-500 hover:text-gray-300">Lissé</button>
              <button data-viz-tab="annuel" class="viz-tab px-3 py-1 text-[10px] font-medium transition text-gray-500 hover:text-gray-300">Annuel</button>
            </div>
          </div>
          <!-- Sankey view (default) -->
          <div id="viz-sankey" class="flex-1 relative" style="min-height:200px;">
            <div id="sankey-wrap" class="cursor-pointer overflow-x-hidden overflow-y-auto group/sankey absolute inset-0" title="Cliquer pour agrandir">
              <svg id="sankey-svg" width="100%" height="100%"></svg>
              <div class="absolute bottom-2 right-2 pointer-events-none">
                <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-full shadow-sm opacity-80 group-hover/sankey:opacity-100 group-hover/sankey:shadow-md transition" style="background:#FCFBF9;border:1px solid rgba(185,160,92,.45)">
                  <svg class="w-3.5 h-3.5" style="color:#947A36" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7"/>
                  </svg>
                  <span class="text-[11px] font-semibold" style="color:#947A36">Agrandir</span>
                </div>
              </div>
            </div>
          </div>
          <!-- Doughnut view (hidden by default) -->
          <div id="viz-doughnut" class="flex-1 hidden">
            <div class="min-h-[250px]">
              <canvas id="chart-dep"></canvas>
            </div>
            <div id="solde-block" class="mt-1 flex items-center justify-center gap-3">
              <div class="flex items-center gap-2">
                <div class="w-2 h-2 rounded-full" id="solde-dot"></div>
                <span class="text-xs text-gray-500">Solde</span>
              </div>
              <span id="solde-value" class="text-sm font-bold"></span>
              <span id="solde-suffix" class="text-xs text-gray-500"></span>
            </div>
          </div>
        </div>
      </div>

      <!-- Row 2: Dépenses fixes + variables -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        ${depenseGroups.filter(g => g.key === 'Fixe' || g.key === 'Variable').map(g => renderDepenseBlock(g)).join('')}
      </div>

      <!-- Row 3: Abonnements + Investissements -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        ${depenseGroups.filter(g => g.key === 'Abonnement' || g.key === 'Investissement').map(g => renderDepenseBlock(g)).join('')}
      </div>
    </div>
  `;
}

export function mount(store, navigate) {
  const content = document.getElementById('app-content');

  // ── Chart répartition dépenses (doughnut) + solde ──
  const allRevenus = store.get('revenus').filter(r => !r.informatif);
  const allDepenses = store.get('depenses');

  const revData = {
    mensuel: allRevenus.reduce((s, r) => s + (r.frequence === 'Annuel' ? 0 : (Number(r.montantMensuel) || 0)), 0),
    lisse: allRevenus.reduce((s, r) => s + getMensuelLisse(r), 0),
    annuel: allRevenus.reduce((s, r) => s + getMensuelLisse(r), 0) * 12
  };

  const depChartGroups = DEPENSE_TYPES.map(t => {
    const items = allDepenses.filter(d => (d.typeDepense || 'Fixe') === t.key);
    return {
      label: t.label,
      mensuel: items.reduce((s, d) => s + (d.frequence === 'Annuel' ? 0 : (Number(d.montantMensuel) || 0)), 0),
      lisse: items.reduce((s, d) => s + getMensuelLisse(d), 0),
      annuel: items.reduce((s, d) => s + getMensuelLisse(d), 0) * 12
    };
  });

  const depChartColors = ['#ef4444', '#f97316', '#06b6d4', '#a855f7'];

  // Plugin: glow halo around doughnut slices
  const doughnutGlowPlugin = {
    id: 'doughnutGlow',
    afterDatasetDraw(chart) {
      return; // halo désactivé — charte sobre
      const meta = chart.getDatasetMeta(0);
      const ctx = chart.ctx;
      ctx.save();
      meta.data.forEach((arc, i) => {
        const color = chart.data.datasets[0].backgroundColor[i] || '#fff';
        ctx.shadowColor = color;
        ctx.shadowBlur = 22;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.beginPath();
        const { x, y, innerRadius, outerRadius, startAngle, endAngle } = arc.getProps(['x', 'y', 'innerRadius', 'outerRadius', 'startAngle', 'endAngle'], true);
        ctx.arc(x, y, (innerRadius + outerRadius) / 2, startAngle, endAngle);
        ctx.lineWidth = outerRadius - innerRadius;
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.25;
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
      ctx.restore();
    }
  };

  // Plugin: center text with total
  const centerTextPlugin = {
    id: 'centerText',
    afterDraw(chart) {
      const { ctx, chartArea } = chart;
      const total = chart.data.datasets[0].data.reduce((s, v) => s + v, 0);
      const suffix = chart.options._depSuffix || '/mois';
      const cx = (chartArea.left + chartArea.right) / 2;
      const cy = (chartArea.top + chartArea.bottom) / 2;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 14px Inter, sans-serif';
      ctx.fillStyle = '#e5e5e5';
      ctx.fillText(formatCurrencyCents(total), cx, cy - 8);
      ctx.font = '10px Inter, sans-serif';
      ctx.fillStyle = '#88888a';
      ctx.fillText(suffix, cx, cy + 10);
      ctx.restore();
    }
  };

  function updateSoldeUI(solde, suffix) {
    const dot = document.getElementById('solde-dot');
    const val = document.getElementById('solde-value');
    const suf = document.getElementById('solde-suffix');
    if (!val) return;
    const positive = solde >= 0;
    val.textContent = `${positive ? '+' : ''}${formatCurrencyCents(solde)}`;
    val.className = `text-lg font-bold ${positive ? 'text-purple-400' : 'text-orange-400'}`;
    if (dot) dot.className = `w-2 h-2 rounded-full ${positive ? 'bg-purple-400' : 'bg-orange-400'}`;
    if (suf) suf.textContent = suffix;
  }

  function renderDepChart(mode) {
    const visibleIndices = depChartGroups.map((g, i) => g[mode] > 0 ? i : -1).filter(i => i >= 0);
    const data = visibleIndices.map(i => depChartGroups[i][mode]);
    const labels = visibleIndices.map(i => depChartGroups[i].label);
    const colors = visibleIndices.map(i => depChartColors[i]);
    const suffix = mode === 'annuel' ? '/an' : '/mois';

    const totalForPct = data.reduce((s, v) => s + v, 0);
    createChart('chart-dep', {
      type: 'doughnut',
      data: { labels, datasets: [{ data, backgroundColor: colors, borderWidth: 0, hoverOffset: 8, borderRadius: 3 }] },
      plugins: [centerTextPlugin, doughnutGlowPlugin],
      options: {
        cutout: '55%',
        _depSuffix: suffix,
        plugins: {
          legend: {
            position: 'right',
            labels: {
              padding: 10,
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 8,
              color: '#88888a',
              font: { size: 11 },
              generateLabels: (chart) => {
                const ds = chart.data.datasets[0];
                return chart.data.labels.map((label, i) => {
                  const val = ds.data[i];
                  const pct = totalForPct > 0 ? ((val / totalForPct) * 100).toFixed(0) : 0;
                  return {
                    text: `${label} (${pct}%)`,
                    fillStyle: ds.backgroundColor[i],
                    strokeStyle: ds.backgroundColor[i],
                    hidden: !chart.getDataVisibility(i),
                    index: i,
                    pointStyle: 'circle'
                  };
                });
              }
            }
          },
          tooltip: { callbacks: { label: ctx => {
            const pct = totalForPct > 0 ? ((ctx.raw / totalForPct) * 100).toFixed(1) : 0;
            return ` ${ctx.label}: ${formatCurrencyCents(ctx.raw)}${suffix} (${pct}%)`;
          } } }
        }
      }
    });

    const rev = revData[mode];
    const totalDep = depChartGroups.reduce((s, g) => s + g[mode], 0);
    updateSoldeUI(rev - totalDep, suffix);
  }

  // Don't render chart yet — Sankey is default view

  // ── Sankey flow diagram ──
  function buildSankeyData(mode) {
    const revs = store.get('revenus').filter(r => !r.informatif);
    const deps = store.get('depenses');

    function val(item) {
      const m = Number(item.montantMensuel) || 0;
      const mois = Number(item.moisParAn) || 12;
      if (mode === 'mensuel') return item.frequence === 'Annuel' ? 0 : m;
      if (mode === 'lisse') return item.frequence === 'Annuel' ? m / 12 : m * mois / 12;
      return (item.frequence === 'Annuel' ? m : m * mois); // annuel
    }

    // Un flux ne peut pas être négatif dans un Sankey : les lignes négatives
    // ne sont plus JETÉES (ce qui faisait diverger le « Non utilisé » de la
    // Balance), elles changent de côté — une dépense négative (avoir,
    // remboursement) devient une source, un revenu négatif une dépense.
    const sources = revs.map(r => ({ id: r.id, label: r.nom, value: val(r) })).filter(s => s.value > 0);
    const avoirs = deps.reduce((s, d) => { const v = val(d); return s + (v < 0 ? -v : 0); }, 0);
    if (avoirs > 0.005) sources.push({ id: 'avoirs', label: 'Avoirs / remboursements', value: avoirs });
    const totalRevenu = sources.reduce((s, r) => s + r.value, 0);

    // Column 1: Budget (single node)
    const budget = { id: 'budget', label: 'Budget', value: totalRevenu };

    // Column 2: Expense groups (typeDepense)
    const groupMap = {};
    deps.forEach(d => {
      const type = d.typeDepense || 'Fixe';
      const v = val(d);
      if (v <= 0) return;
      if (!groupMap[type]) groupMap[type] = { items: [], total: 0 };
      groupMap[type].items.push({ id: d.id, label: d.nom, value: v });
      groupMap[type].total += v;
    });
    // Revenus négatifs (régularisations) : comptés comme une dépense
    revs.forEach(r => {
      const v = val(r);
      if (v >= 0) return;
      if (!groupMap['Fixe']) groupMap['Fixe'] = { items: [], total: 0 };
      groupMap['Fixe'].items.push({ id: r.id, label: `${r.nom} (régularisation)`, value: -v });
      groupMap['Fixe'].total += -v;
    });

    const groupLabels = { 'Fixe': 'Dépenses fixes', 'Variable': 'Dépenses variables', 'Abonnement': 'Abonnements', 'Investissement': 'Investissements' };
    const groupColors = { 'Fixe': '#ef4444', 'Variable': '#f97316', 'Abonnement': '#06b6d4', 'Investissement': '#a855f7' };
    const groups = Object.entries(groupMap).map(([key, g]) => ({
      id: `grp-${key}`, key, label: groupLabels[key] || key, value: g.total,
      color: groupColors[key] || '#888', items: g.items
    })).sort((a, b) => b.value - a.value);

    // L'argent non utilise du mois : valorise comme un flux a part entiere
    const totalDep = groups.reduce((s, g) => s + g.value, 0);
    const reste = Math.round((totalRevenu - totalDep) * 100) / 100;
    if (reste > 0.5) {
      groups.push({ id: 'grp-reste', key: '_reste', label: 'Non utilisé', value: reste, color: '#2F6B4F', items: [{ id: 'reste-item', label: '💰 Épargné / disponible', value: reste }] });
    }

    return { sources, budget, groups, totalRevenu };
  }

  function drawSankeyInto(svg, W, H, mode, showLabels = true, fontScale = 1, simple = false) {
    const data = buildSankeyData(mode);
    if (data.totalRevenu <= 0) {
      svg.innerHTML = '<text x="50%" y="50%" text-anchor="middle" fill="#7C828C" font-size="12">Aucun revenu à afficher</text>';
      return;
    }

    const fmtV = v => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);

    const nodeW = 6;
    const gap = 6;
    const padTop = 8;
    const padBottom = 8;
    const labelPad = 5;

    const allItems = data.groups.flatMap(g => g.items);
    const drawH = H - padTop - padBottom;

    // Column x positions (leave space for labels)
    const col0x = 8;
    const col1x = simple ? W * 0.40 : W * 0.30;
    const col2x = simple ? W * 0.72 : W * 0.58;
    const col3x = W * 0.78;

    const minItemH = 4;
    function stackNodes(items, totalVal, x, availH) {
      const totalGap = items.length > 1 ? (items.length - 1) * gap : 0;
      const usableH = availH - totalGap;
      let y = padTop;
      return items.map(item => {
        const h = Math.max(totalVal > 0 ? (item.value / totalVal) * usableH : minItemH, minItemH);
        const node = { ...item, x, y, h };
        y += h + gap;
        return node;
      });
    }

    // Stack each column
    const maxVal = data.totalRevenu;
    const srcNodes = stackNodes(data.sources, maxVal, col0x, drawH);
    const budgetNode = { ...data.budget, x: col1x, y: padTop, h: drawH };
    const grpNodes = stackNodes(data.groups, maxVal, col2x, drawH);
    const itemNodes = [];
    let itemY = padTop;
    const totalItemGapSpace = allItems.length > 1 ? (allItems.length - 1) * gap : 0;
    const itemUsableH = drawH - totalItemGapSpace;
    if (!simple) data.groups.forEach(grp => {
      grp.items.forEach(item => {
        const h = Math.max(maxVal > 0 ? (item.value / maxVal) * itemUsableH : minItemH, minItemH);
        itemNodes.push({ ...item, x: col3x, y: itemY, h, color: grp.color });
        itemY += h + gap;
      });
    });

    // Libelles des items : police reduite et espacement vertical garanti
    // (plus de chevauchement quand plusieurs petites lignes se suivent)
    const labelFs = Math.max(7, Math.round(8.5 * fontScale));
    let dernLabelY = -Infinity;
    itemNodes.forEach(n => { n.labelY = Math.max(n.y + n.h / 2, dernLabelY + labelFs + 2.5); dernLabelY = n.labelY; });

    // Expand height if items overflow
    const neededH = Math.max(itemY - gap, dernLabelY + labelFs) + padBottom;
    const finalH = Math.max(H, neededH);

    svg.setAttribute('viewBox', `0 0 ${W} ${finalH}`);
    svg.style.height = finalH + 'px';

    // Draw
    let defs = '';
    let body = '';
    function addGradient(id, c1, c2) {
      defs += `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="${c1}" stop-opacity="0.4"/><stop offset="100%" stop-color="${c2}" stop-opacity="0.4"/></linearGradient>`;
    }

    // Flow path helper (horizontal bezier)
    function flowPath(x0, y0, h0, x1, y1, h1) {
      const mx = (x0 + x1) / 2;
      return `M ${x0} ${y0} C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1} L ${x1} ${y1 + h1} C ${mx} ${y1 + h1}, ${mx} ${y0 + h0}, ${x0} ${y0 + h0} Z`;
    }

    // -- Flows: Sources → Budget --
    let budgetInY = budgetNode.y;
    srcNodes.forEach((src, i) => {
      const gid = `sg-${i}`;
      addGradient(gid, '#555E6B', '#8A93A0');
      const bh = maxVal > 0 ? (src.value / maxVal) * budgetNode.h : src.h;
      body += `<path d="${flowPath(src.x + nodeW, src.y, src.h, budgetNode.x, budgetInY, bh)}" fill="url(#${gid})"/>`;
      budgetInY += bh;
    });

    // -- Flows: Budget → Groups --
    let budgetOutY = budgetNode.y;
    grpNodes.forEach((grp, i) => {
      const gid = `bg-${i}`;
      addGradient(gid, '#3A567A', grp.color);
      const bh = maxVal > 0 ? (grp.value / maxVal) * budgetNode.h : grp.h;
      body += `<path d="${flowPath(budgetNode.x + nodeW, budgetOutY, bh, grp.x, grp.y, grp.h)}" fill="url(#${gid})"/>`;
      budgetOutY += bh;
    });

    // -- Flows: Groups → Items --
    const grpOutY = {};
    grpNodes.forEach(g => { grpOutY[g.key] = g.y; });
    itemNodes.forEach((item, i) => {
      const grp = grpNodes.find(g => g.items.some(it => it.id === item.id));
      if (!grp) return;
      const gid = `gi-${i}`;
      addGradient(gid, grp.color, grp.color);
      const gh = grp.value > 0 ? (item.value / grp.value) * grp.h : item.h;
      body += `<path d="${flowPath(grp.x + nodeW, grpOutY[grp.key], gh, item.x, item.y, item.h)}" fill="url(#${gid})"/>`;
      grpOutY[grp.key] += gh;
    });

    // -- Node rectangles + labels --
    const fs = (base) => Math.round(base * fontScale);

    // Sources (label inside/right of bar)
    srcNodes.forEach(n => {
      body += `<rect x="${n.x}" y="${n.y}" width="${nodeW}" height="${n.h}" rx="3" fill="#555E6B"/>`;
      if (showLabels) body += `<text x="${n.x + nodeW + labelPad}" y="${n.y + n.h / 2}" dominant-baseline="central" fill="#39414C" font-size="${fs(11)}" font-family="Inter, sans-serif">${n.label}: ${fmtV(n.value)}</text>`;
    });

    // Budget (label inside/right of bar)
    body += `<rect x="${budgetNode.x}" y="${budgetNode.y}" width="${nodeW}" height="${budgetNode.h}" rx="3" fill="#3A567A"/>`;
    if (showLabels) body += `<text x="${budgetNode.x + nodeW + labelPad}" y="${budgetNode.y + budgetNode.h / 2}" dominant-baseline="central" fill="#39414C" font-size="${fs(12)}" font-weight="600" font-family="Inter, sans-serif">Budget: ${fmtV(budgetNode.value)}</text>`;

    // Groups (label left of bar)
    let yGrpLabel = -Infinity;
    grpNodes.forEach(n => { n.labelY = Math.max(n.y + n.h / 2, yGrpLabel + fs(12) + 4); yGrpLabel = n.labelY; });
    grpNodes.forEach(n => {
      body += `<rect x="${n.x}" y="${n.y}" width="${nodeW}" height="${n.h}" rx="3" fill="${n.color}"/>`;
      if (showLabels) body += simple
        ? `<text x="${n.x + nodeW + labelPad + 2}" y="${n.labelY}" dominant-baseline="central" fill="#39414C" font-size="${fs(12)}" font-weight="500" font-family="Inter, sans-serif">${n.label}: ${fmtV(n.value)}</text>`
        : `<text x="${n.x - labelPad}" y="${n.y + n.h / 2}" dominant-baseline="central" text-anchor="end" fill="#39414C" font-size="${fs(11)}" font-family="Inter, sans-serif">${n.label}: ${fmtV(n.value)}</text>`;
    });

    // Items (label right of bar + small color square)
    itemNodes.forEach(n => {
      body += `<rect x="${n.x}" y="${n.y}" width="${nodeW}" height="${n.h}" rx="2" fill="${n.color}"/>`;
      if (showLabels) body += `<text x="${n.x + nodeW + labelPad}" y="${n.labelY}" dominant-baseline="central" fill="#7C828C" font-size="${labelFs}" font-family="Inter, sans-serif">${n.label}: ${fmtV(n.value)}</text>`;
    });

    svg.innerHTML = `<defs>${defs}</defs>${body}`;
  }

  // Wrapper: draw into inline small Sankey (no labels — miniature mode)
  function drawSankey(mode) {
    const svg = document.getElementById('sankey-svg');
    const wrap = document.getElementById('sankey-wrap');
    if (!svg || !wrap) return;
    const W = wrap.clientWidth || 800;
    const H = wrap.clientHeight || 250;
    drawSankeyInto(svg, W, H, mode, true, 0.95, true);
  }

  // Popup: full-size Sankey
  function openSankeyPopup() {
    const existing = document.getElementById('sankey-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'sankey-modal';
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.style.background = 'rgba(0,0,0,0.75)';
    modal.style.backdropFilter = 'blur(6px)';
    modal.innerHTML = `
      <div class="card-dark rounded-xl p-4 relative flex flex-col" style="animation: slideUp 0.2s ease-out; width: calc(100vw - 2rem); height: calc(100vh - 6rem); max-width: 100%; max-height: 100%;">
        <div class="flex items-center justify-between mb-3 flex-shrink-0">
          <h2 class="text-lg font-semibold text-gray-200">Flux financier</h2>
          <div class="flex items-center gap-3">
            <div class="flex rounded-lg overflow-hidden border border-dark-400/50">
              <button data-popup-tab="mensuel" class="popup-sankey-tab px-3 py-1 text-[10px] font-medium transition ${currentMode === 'mensuel' ? 'bg-dark-600 text-gray-200' : 'text-gray-500 hover:text-gray-300'}">Mensuel</button>
              <button data-popup-tab="lisse" class="popup-sankey-tab px-3 py-1 text-[10px] font-medium transition ${currentMode === 'lisse' ? 'bg-dark-600 text-gray-200' : 'text-gray-500 hover:text-gray-300'}">Lissé</button>
              <button data-popup-tab="annuel" class="popup-sankey-tab px-3 py-1 text-[10px] font-medium transition ${currentMode === 'annuel' ? 'bg-dark-600 text-gray-200' : 'text-gray-500 hover:text-gray-300'}">Annuel</button>
            </div>
            <button id="sankey-modal-close" class="w-8 h-8 flex items-center justify-center rounded-full hover:bg-dark-500 transition text-gray-400 hover:text-gray-200">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>
        </div>
        <div id="sankey-popup-wrap" class="flex-1 min-h-0 overflow-y-auto" style="position:relative;">
          <svg id="sankey-popup-svg" width="100%" height="100%"></svg>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    // Draw full-size — fit to available space, no scroll
    requestAnimationFrame(() => {
      const popSvg = document.getElementById('sankey-popup-svg');
      const popWrap = document.getElementById('sankey-popup-wrap');
      if (popSvg && popWrap) {
        const W = popWrap.clientWidth || 900;
        const H = popWrap.clientHeight || 500;
        drawSankeyInto(popSvg, W, H, currentMode, true, 1.4);
      }
    });

    // Close
    document.getElementById('sankey-modal-close').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    // Tab switching inside popup
    modal.querySelectorAll('.popup-sankey-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        modal.querySelectorAll('.popup-sankey-tab').forEach(t => {
          t.classList.remove('bg-dark-600', 'text-gray-200');
          t.classList.add('text-gray-500');
        });
        tab.classList.add('bg-dark-600', 'text-gray-200');
        tab.classList.remove('text-gray-500');
        currentMode = tab.dataset.popupTab;
        // Sync inline tabs too
        content.querySelectorAll('.viz-tab').forEach(t => {
          t.classList.remove('bg-dark-600', 'text-gray-200');
          t.classList.add('text-gray-500');
          if (t.dataset.vizTab === currentMode) {
            t.classList.add('bg-dark-600', 'text-gray-200');
            t.classList.remove('text-gray-500');
          }
        });
        const popSvg = document.getElementById('sankey-popup-svg');
        const popWrap = document.getElementById('sankey-popup-wrap');
        if (popSvg && popWrap) {
          const W = popWrap.clientWidth || 900;
          const H = popWrap.clientHeight || 500;
          drawSankeyInto(popSvg, W, H, currentMode, true, 1.4);
        }
        drawSankey(currentMode);
      });
    });
  }

  // Click on inline Sankey → open popup
  document.getElementById('sankey-wrap')?.addEventListener('click', openSankeyPopup);

  // ── Combined view switching (Sankey ↔ Doughnut) ──
  const vizViews = ['sankey', 'doughnut'];
  const vizTitles = { sankey: 'Flux financier', doughnut: 'Répartition dépenses' };
  let currentViz = 0;
  let currentMode = 'mensuel';

  function showViz(index) {
    currentViz = index;
    document.getElementById('viz-sankey').classList.toggle('hidden', index !== 0);
    document.getElementById('viz-doughnut').classList.toggle('hidden', index !== 1);
    document.getElementById('viz-title').textContent = vizTitles[vizViews[index]];
    updateVizContent();
  }

  function updateVizContent() {
    if (currentViz === 0) {
      drawSankey(currentMode);
    } else {
      renderDepChart(currentMode);
    }
  }

  document.getElementById('viz-prev')?.addEventListener('click', () => {
    showViz(currentViz === 0 ? vizViews.length - 1 : currentViz - 1);
  });
  document.getElementById('viz-next')?.addEventListener('click', () => {
    showViz((currentViz + 1) % vizViews.length);
  });

  content.querySelectorAll('.viz-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      content.querySelectorAll('.viz-tab').forEach(t => {
        t.classList.remove('bg-dark-600', 'text-gray-200');
        t.classList.add('text-gray-500');
      });
      tab.classList.add('bg-dark-600', 'text-gray-200');
      tab.classList.remove('text-gray-500');
      currentMode = tab.dataset.vizTab;
      updateVizContent();
    });
  });

  // Draw default view (Sankey)
  drawSankey('mensuel');

  // Revenus
  const revenuTypes = [
    { value: 'Salaire', label: 'Salaire' },
    { value: '13ème mois', label: '13ème mois' },
    { value: 'Intéressement', label: 'Intéressement' },
    { value: 'Participation', label: 'Participation' },
    { value: 'Prime', label: 'Prime' },
    { value: 'Loyers', label: 'Revenus locatifs' },
    { value: 'Dividendes', label: 'Dividendes' },
    { value: 'Freelance', label: 'Freelance' },
    { value: 'Autre', label: 'Autre' }
  ];

  document.getElementById('btn-seed-revenus')?.addEventListener('click', () => {
    confirmModal('Remplacer tous les revenus ?', 'Tes revenus actuels seront remplacés par les données par défaut.', () => {
      store.resetSection('revenus');
      navigate('revenus-depenses');
    }, { okLabel: 'Remplacer' });
  });

  document.getElementById('btn-seed-depenses')?.addEventListener('click', () => {
    confirmModal('Remplacer toutes les dépenses ?', 'Tes dépenses actuelles seront remplacées par les données par défaut.', () => {
      store.resetSection('depenses');
      navigate('revenus-depenses');
    }, { okLabel: 'Remplacer' });
  });

  document.getElementById('btn-add-revenu')?.addEventListener('click', () => {
    const body = `
      ${inputField('nom', 'Libellé', '', 'text', 'placeholder="Ex: Salaire net"')}
      ${selectField('type', 'Type', revenuTypes)}
      ${selectField('frequence', 'Fréquence', FREQ_OPTIONS, 'Mensuel')}
      ${montantFields('', '', '')}
      ${checkboxField('informatif', 'Informatif (non comptabilisé dans les totaux)')}
    `;
    openModal('Ajouter un revenu', body, () => {
      const data = getFormData(document.getElementById('modal-body'));
      data.montantMensuel = getMontantFromModal();
      store.addItem('revenus', data);
      navigate('revenus-depenses');
    });
    setupMontantSync();
  });

  content.querySelectorAll('[data-edit-rev]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.editRev;
      const item = store.get('revenus').find(i => i.id === id);
      if (!item) return;
      const montant = Number(item.montantMensuel) || 0;
      const freq = item.frequence || 'Mensuel';
      const mensuel = freq === 'Annuel' ? 0 : montant;
      const lisse = freq === 'Annuel' ? Math.round(montant / 12 * 100) / 100 : montant;
      const annuel = freq === 'Annuel' ? montant : montant * 12;
      const body = `
        ${inputField('nom', 'Libellé', item.nom)}
        ${selectField('type', 'Type', revenuTypes, item.type)}
        ${selectField('frequence', 'Fréquence', FREQ_OPTIONS, freq)}
        ${montantFields(mensuel, lisse, annuel)}
        ${checkboxField('informatif', 'Informatif (non comptabilisé dans les totaux)', !!item.informatif)}
      `;
      openModal('Modifier le revenu', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        data.montantMensuel = getMontantFromModal();
        store.updateItem('revenus', id, data);
        navigate('revenus-depenses');
      });
      setupMontantSync();
    });
  });

  // Drag-and-drop reorder revenus
  {
    let draggedRevId = null;
    content.querySelectorAll('.rev-drag-row').forEach(row => {
      row.addEventListener('dragstart', (e) => {
        draggedRevId = row.dataset.dragRevId;
        row.style.opacity = '0.4';
        e.dataTransfer.effectAllowed = 'move';
      });
      row.addEventListener('dragend', () => {
        row.style.opacity = '';
        content.querySelectorAll('.rev-drag-row').forEach(r => r.classList.remove('drag-over'));
      });
      row.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; row.classList.add('drag-over'); });
      row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('drag-over');
        const targetId = row.dataset.dragRevId;
        if (!draggedRevId || draggedRevId === targetId) return;
        const revenus = store.get('revenus');
        const fromIdx = revenus.findIndex(r => r.id === draggedRevId);
        const toIdx = revenus.findIndex(r => r.id === targetId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = revenus.splice(fromIdx, 1);
        revenus.splice(toIdx, 0, moved);
        store.set('revenus', revenus);
        navigate('revenus-depenses');
      });
    });
  }

  content.querySelectorAll('[data-del-rev]').forEach(btn => {
    btn.addEventListener('click', () => {
      confirmModal('Supprimer ce revenu ?', '', () => {
        store.removeItem('revenus', btn.dataset.delRev);
        navigate('revenus-depenses');
      });
    });
  });

  // Dépenses
  const depCategories = [
    { value: 'Logement', label: 'Logement' },
    { value: 'Alimentation', label: 'Alimentation' },
    { value: 'Transport', label: 'Transport' },
    { value: 'Santé', label: 'Santé' },
    { value: 'Loisirs', label: 'Loisirs' },
    { value: 'Abonnements', label: 'Abonnements' },
    { value: 'Assurances', label: 'Assurances' },
    { value: 'Éducation', label: 'Éducation' },
    { value: 'Autre', label: 'Autre' }
  ];

  const depTypeOptions = [
    { value: 'Fixe', label: 'Fixe' },
    { value: 'Variable', label: 'Variable' },
    { value: 'Abonnement', label: 'Abonnement' },
    { value: 'Investissement', label: 'Investissement' },
  ];

  // Add depense — one button per group
  content.querySelectorAll('.btn-add-depense').forEach(btn => {
    btn.addEventListener('click', () => {
      const typeDepense = btn.dataset.type;
      const body = `
        ${inputField('nom', 'Libellé', '', 'text', 'placeholder="Ex: Loyer"')}
        ${selectField('categorie', 'Catégorie', depCategories)}
        ${selectField('frequence', 'Fréquence', FREQ_OPTIONS, 'Mensuel')}
        ${moisParAnFieldHtml(12)}
        ${montantFields('', '', '')}
      `;
      openModal(`Ajouter — ${DEPENSE_TYPES.find(t => t.key === typeDepense)?.label || 'Dépense'}`, body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        data.montantMensuel = getMontantFromModal();
        data.moisParAn = getMoisParAnFromModal();
        data.typeDepense = typeDepense;
        store.addItem('depenses', data);
        navigate('revenus-depenses');
      });
      setupMontantSync();
    });
  });

  content.querySelectorAll('[data-edit-dep]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.editDep;
      const item = store.get('depenses').find(i => i.id === id);
      if (!item) return;
      const montant = Number(item.montantMensuel) || 0;
      const freq = item.frequence || 'Mensuel';
      const moisItem = freq === 'Annuel' ? 12 : (Number(item.moisParAn) || 12);
      const mensuel = freq === 'Annuel' ? 0 : montant;
      const lisse = freq === 'Annuel' ? Math.round(montant / 12 * 100) / 100 : Math.round(montant * moisItem / 12 * 100) / 100;
      const annuel = freq === 'Annuel' ? montant : Math.round(montant * moisItem * 100) / 100;
      const body = `
        ${inputField('nom', 'Libellé', item.nom)}
        ${selectField('categorie', 'Catégorie', depCategories, item.categorie)}
        ${selectField('typeDepense', 'Type de dépense', depTypeOptions, item.typeDepense || 'Fixe')}
        ${selectField('frequence', 'Fréquence', FREQ_OPTIONS, freq)}
        ${moisParAnFieldHtml(moisItem)}
        ${montantFields(mensuel, lisse, annuel)}
      `;
      openModal('Modifier la dépense', body, () => {
        const data = getFormData(document.getElementById('modal-body'));
        data.montantMensuel = getMontantFromModal();
        data.moisParAn = getMoisParAnFromModal();
        store.updateItem('depenses', id, data);
        navigate('revenus-depenses');
      });
      setupMontantSync();
    });
  });

  // Drag-and-drop reorder depenses
  {
    let draggedDepId = null;
    content.querySelectorAll('.dep-drag-row').forEach(row => {
      row.addEventListener('dragstart', (e) => {
        draggedDepId = row.dataset.dragDepId;
        row.style.opacity = '0.4';
        e.dataTransfer.effectAllowed = 'move';
      });
      row.addEventListener('dragend', () => {
        row.style.opacity = '';
        content.querySelectorAll('.dep-drag-row').forEach(r => r.classList.remove('drag-over'));
      });
      row.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; row.classList.add('drag-over'); });
      row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('drag-over');
        const targetId = row.dataset.dragDepId;
        if (!draggedDepId || draggedDepId === targetId) return;
        const depenses = store.get('depenses');
        const fromIdx = depenses.findIndex(d => d.id === draggedDepId);
        const toIdx = depenses.findIndex(d => d.id === targetId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = depenses.splice(fromIdx, 1);
        depenses.splice(toIdx, 0, moved);
        store.set('depenses', depenses);
        navigate('revenus-depenses');
      });
    });
  }

  content.querySelectorAll('[data-del-dep]').forEach(btn => {
    btn.addEventListener('click', () => {
      confirmModal('Supprimer cette dépense ?', '', () => {
        store.removeItem('depenses', btn.dataset.delDep);
        navigate('revenus-depenses');
      });
    });
  });
}
