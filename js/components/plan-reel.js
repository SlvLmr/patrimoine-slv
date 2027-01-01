// Projection — « Suis-je en avance sur mon plan ? »
// Rien ne s'écrit à l'affichage : le plan se fige à la clôture de décembre
// (voir suivi-depenses.js) ou sur clic du bouton, jamais tout seul.
import { confirmModal, showToast } from '../utils.js?v=20270101c';
import { createChart } from '../charts/chart-config.js';
import { fmtAxeEuro, fmtPlein, etiquettesFin, INFOBULLE } from '../charts/eventail.js?v=20270101c';
import { calculerPlan, comparerAuPlan, lirePlans, planActif } from '../plan.js?v=20270101c';
import { placementsAvecValoLive } from './portefeuille-live.js?v=20270101c';

const VERT = '#2F6B4F', ROUGE = '#8F3A44';
const nomMois = (m, long) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleDateString('fr-FR', long ? { month: 'long', year: 'numeric' } : { month: 'short' });
const signe = (v) => `${v >= 0 ? '▲ +' : '▼ −'}${fmtPlein(Math.abs(v))}`;

// Même mesure que la photo de clôture : soldes du jour + épargne + placements au cours du jour
function reelMaintenant(store) {
  const soldes = store.computeLiveSoldes();
  const comptes = store.get('actifs.comptesCourants') || [];
  const extras = (store.getBankNames().extra || []).reduce((t, b) => t + (soldes[b.id] ?? (Number(comptes.find(c => c.id === 'cc-' + b.id)?.solde) || 0)), 0);
  const epargne = (store.get('actifs.epargne') || []).reduce((t, e) => t + (Number(e.solde) || 0), 0);
  const plac = placementsAvecValoLive(store, store.get('actifs.placements') || []).reduce((t, p) => t + (Number(p.valeur) || Number(p.apport) || 0), 0);
  return (Number(soldes.cic) || 0) + (Number(soldes.tr) || 0) + extras + epargne + plac;
}

export function planPropose(store) {
  const d = new Date(), a = d.getFullYear(), m = d.getMonth() + 1;
  const annee = m === 12 ? a + 1 : a;
  // On part de la fin du mois précédent (ou de décembre en cours pour l'an prochain)
  const moisDepart = m === 12 ? `${a}-12` : m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
  return calculerPlan(store, { annee, moisDepart, depart: reelMaintenant(store) });
}

const TITRE = (droite = '') => `
  <div class="flex items-start justify-between gap-3 flex-wrap">
    <h2 class="text-base sm:text-lg font-semibold text-gray-200">Suis-je en avance sur mon plan ?</h2>${droite}
  </div>`;

export function render(store) {
  const plan = planActif(store);
  if (!plan) {
    const pr = planPropose(store);
    if (!pr) return '';
    const fin = pr.points[pr.points.length - 1].v;
    const auto = pr.moisDepart.endsWith('-12');
    return `
      <div class="card-dark rounded-xl p-4 sm:p-5" id="plan-reel">
        ${TITRE()}
        <p class="text-[13px] text-gray-400 mt-1.5 leading-relaxed" style="max-width:760px">On fige ta projection ${pr.annee}, puis chaque clôture mensuelle ajoute ton patrimoine réel par-dessus. Tu vois tout de suite si tu avances plus vite ou moins vite que prévu.</p>
        <div class="flex items-center gap-x-6 gap-y-3 flex-wrap mt-3">
          <div class="text-[13px] text-gray-400">Aujourd'hui, hors immobilier<b class="block text-gray-100 text-base tabular-nums">${fmtPlein(pr.points[0].v)}</b></div>
          <div class="text-[13px] text-gray-400">Prévu fin ${pr.annee}<b class="block text-gray-100 text-base tabular-nums">${fmtPlein(fin)}</b></div>
          <button id="plan-figer" class="btn-or px-4 py-2 text-sm font-semibold rounded-xl hover:opacity-90 transition sm:ml-auto">Figer mon plan ${pr.annee}</button>
        </div>
        ${auto ? `<p class="text-xs text-gray-500 mt-3">Tu peux aussi attendre : il se figera automatiquement à ta clôture de décembre, avec le bon point de départ.</p>` : ''}
      </div>`;
  }
  const lignes = comparerAuPlan(plan, store.get('histoPatrimoine'));
  const faits = lignes.filter(l => l.ecart != null);
  const dernier = faits[faits.length - 1];
  const fin = lignes[lignes.length - 1];
  const refaire = `<button id="plan-refaire" class="text-xs text-gray-500 hover:text-gray-300 underline underline-offset-2 transition" title="Remplacer ce plan par la projection d'aujourd'hui">Refaire le plan</button>`;
  const entete = dernier ? `
        <div>
          <p class="text-[13px] text-gray-400">Patrimoine hors immobilier, fin ${nomMois(dernier.mois, true)}</p>
          <p class="font-bold mt-1" style="font-family:'Fraunces',Georgia,serif;font-size:clamp(1.4rem,5vw,2rem);line-height:1.2;color:${Math.abs(dernier.ecart) < 50 ? '#1F242B' : dernier.ecart > 0 ? VERT : ROUGE}">${Math.abs(dernier.ecart) < 50 ? 'Pile dans ton plan' : `${dernier.ecart > 0 ? '▲' : '▼'} ${fmtPlein(Math.abs(dernier.ecart))} ${dernier.ecart > 0 ? 'd’avance' : 'de retard'}`}</p>
        </div>
        <div class="text-[13px] text-gray-400 sm:text-right leading-relaxed">Prévu à cette date : <b class="text-gray-100 tabular-nums">${fmtPlein(dernier.prevu)}</b><br>Réel : <b class="text-gray-100 tabular-nums">${fmtPlein(dernier.reel)}</b></div>` : `
        <div>
          <p class="text-[13px] text-gray-400">Plan ${plan.annee} figé le ${new Date(plan.figeLe).toLocaleDateString('fr-FR')}${plan.scenario ? `, scénario ${plan.scenario}` : ''}</p>
          <p class="font-bold mt-1 text-gray-100" style="font-family:'Fraunces',Georgia,serif;font-size:1.4rem;line-height:1.25">Objectif fin ${plan.annee} : ${fmtPlein(fin.prevu)}</p>
        </div>
        <p class="text-[13px] text-gray-400 sm:text-right" style="max-width:300px">Ton premier point réel apparaîtra à ta clôture de ${nomMois(lignes[1].mois, true).replace(/ \d+$/, '')}.</p>`;
  return `
    <div class="card-dark rounded-xl p-4 sm:p-5" id="plan-reel">
      ${TITRE(refaire)}
      <div class="flex items-end justify-between gap-x-6 gap-y-2 flex-wrap mt-3 mb-4">${entete}</div>
      <div class="relative" style="height:270px"><canvas id="plan-reel-chart"></canvas></div>
      ${faits.length ? `<div class="flex gap-2 mt-4 overflow-x-auto hz-scroll-sans-barre" id="plan-mois">${faits.map(l => `
        <div class="rounded-lg px-3 py-2 shrink-0" style="min-width:104px;flex:1 0 auto;background:${l.ecart >= 0 ? 'rgba(47,107,79,.09)' : 'rgba(143,58,68,.09)'}" title="Prévu ${fmtPlein(l.prevu)}, réel ${fmtPlein(l.reel)}">
          <span class="text-xs text-gray-400" style="text-transform:capitalize">${nomMois(l.mois, true).replace(/ \d+$/, '')}</span>
          <b class="block text-sm tabular-nums whitespace-nowrap" style="color:${l.ecart >= 0 ? VERT : ROUGE}">${signe(l.ecart)}</b>
        </div>`).join('')}</div>` : ''}
      <p class="text-xs text-gray-500 mt-3">${plan.versementMensuel != null ? `Versements prévus : <b class="text-gray-300 tabular-nums">${fmtPlein(plan.versementMensuel)}</b> par mois, sans ceux des enfants. ` : ''}La progression prévue est répartie régulièrement sur l'année. Changer tes réglages ne modifie pas ce plan.</p>
    </div>`;
}

export function mount(store, navigate) {
  const figer = () => {
    const plan = planPropose(store);
    if (!plan) { showToast('Plan impossible à calculer : vérifie tes placements.', 'error', 5000); return; }
    store.set('plansFiges', { ...lirePlans(store), [plan.annee]: plan });
    showToast(`✓ Plan ${plan.annee} figé. Chaque clôture y ajoutera ton réel.`, 'success', 4000);
    navigate('projection');
  };
  document.getElementById('plan-figer')?.addEventListener('click', figer);
  document.getElementById('plan-refaire')?.addEventListener('click', () => confirmModal('Refaire le plan ?',
    'Le plan actuel sera remplacé par la projection d’aujourd’hui, en partant de ton patrimoine du jour. Tes clôtures ne sont pas touchées.', figer, { danger: false, okLabel: 'Refaire' }));

  const plan = planActif(store);
  if (!plan || !document.getElementById('plan-reel-chart')) return;
  const lignes = comparerAuPlan(plan, store.get('histoPatrimoine'));
  const n = lignes.length - 1;
  let iReel = 0; lignes.forEach((l, i) => { if (l.reel != null) iReel = i; });
  createChart('plan-reel-chart', {
    type: 'line',
    plugins: [etiquettesFin([{ nom: 'Plan', valeur: lignes[n].prevu, texte: fmtPlein(lignes[n].prevu), index: n, couleur: '#8A702E' }])],
    data: {
      labels: lignes.map(l => nomMois(l.mois)),
      datasets: [
        { label: 'Plan', data: lignes.map(l => l.prevu), borderColor: '#8A702E', borderDash: [7, 5], borderWidth: 2, pointRadius: 0, fill: false, tension: 0 },
        { label: 'Réel', data: lignes.map(l => l.reel), borderColor: '#1F3A5F', borderWidth: 2.5, pointRadius: 4.5, pointHoverRadius: 6, pointBackgroundColor: '#1F3A5F', pointBorderColor: '#FCFBF9', pointBorderWidth: 2, fill: false, tension: 0, spanGaps: true },
      ],
    },
    options: {
      layout: { padding: (c) => ({ top: 6, right: c.chart.width >= 560 ? 84 : 8 }) },
      interaction: { intersect: false, mode: 'index' },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#555E6B', font: { size: 11.5 }, maxRotation: 0 } },
        y: { grace: '8%', grid: { color: 'rgba(80,80,70,.12)' }, ticks: { color: '#555E6B', maxTicksLimit: 6, font: { size: 11.5 }, callback: fmtAxeEuro } },
      },
      plugins: {
        legend: { position: 'bottom', labels: { usePointStyle: false, boxWidth: 22, boxHeight: 0, color: '#39414C', font: { size: 12, family: 'Inter' } } },
        tooltip: { ...INFOBULLE, callbacks: {
          title: (its) => its.length ? nomMois(lignes[its[0].dataIndex].mois, true) : '',
          label: (it) => `${it.dataset.label} : ${fmtPlein(it.parsed.y)}`,
          footer: (its) => { const l = its.length && lignes[its[0].dataIndex]; return l && l.ecart != null ? signe(l.ecart) : ''; },
        } },
      },
    },
  });
}
