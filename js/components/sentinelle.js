// ============================================================
// SENTINELLE IA — Interface (Lot 2 : onglet PEA complet)
// Simulateur de stratégies. Simulation uniquement : aucun ordre réel.
// ============================================================
import { formatCurrencyEuro as formatCurrency, openModal, promptModal, showToast } from '../utils.js?v=20261213a';
import { UNIVERS_PEA_ACTIONS, SOCLE_PEA, REFERENCES_PEA_DEFAUT, chargerOHLC, chargerETF, chargerSupportSocle, chargerMacro } from '../sentinelle/donnees.js?v=20261213a';
import { GARDE_FOUS_DEFAUT } from '../sentinelle/moteur.js?v=20261213a';
import { walkForward, referenceVersementUnique, referenceMix, GRILLE_WALK_FORWARD } from '../sentinelle/backtest.js?v=20261213a';

const OR = '#B9A05C', MARINE = '#1F3A5F', ARDOISE = '#555E6B', TERRE = '#A85A2E', VERT = '#2F6B4F', ROUGE = '#8F3A44', GRISC = '#ADAAA1';

const PROFILS = {
  prudent: {
    label: 'Prudent',
    gardeFous: { ...GARDE_FOUS_DEFAUT, stopLigne: 0.06, pauseEnveloppe: 0.12 },
    expositionMax: 0.75,
    grille: [{ dureeSatellite: 21, poidsSocle: 0.7 }, { dureeSatellite: 63, poidsSocle: 0.7 }, { dureeSatellite: 63, poidsSocle: 0.6 }],
  },
  equilibre: { label: 'Équilibré', gardeFous: { ...GARDE_FOUS_DEFAUT }, expositionMax: 1, grille: GRILLE_WALK_FORWARD },
  dynamique: {
    label: 'Dynamique',
    gardeFous: { ...GARDE_FOUS_DEFAUT, stopLigne: 0.10, pauseEnveloppe: 0.20 },
    expositionMax: 1,
    grille: [{ dureeSatellite: 10, poidsSocle: 0.5 }, { dureeSatellite: 21, poidsSocle: 0.5 }, { dureeSatellite: 21, poidsSocle: 0.6 }],
  },
};

const LEXIQUE = {
  'stop': "Un stop est un ordre de vente automatique si le cours tombe sous un niveau choisi : il limite la perte. Exemple : acheté à 100 €, stop à 92 € — la perte ne peut guère dépasser 8 %.",
  'moyenne des 200 jours': "La moyenne des 200 jours lisse le cours des 200 dernières séances : au-dessus, la tendance de fond est haussière. Exemple : un titre à 110 € dont la moyenne est à 100 € est en tendance positive.",
  'momentum': "Le momentum mesure l'élan d'un actif : sa performance récente (ici sur 12 mois, en ignorant le dernier mois). Ce qui monte régulièrement a statistiquement tendance à continuer un peu.",
  'taux directeur': "Le taux directeur est le loyer de l'argent fixé par la banque centrale (BCE, Fed). Quand il baisse, emprunter coûte moins cher : c'est en général favorable aux actions.",
  'monétaire': "Le fonds monétaire est le « parking » du cash : il suit le taux de la BCE, quasi sans risque. Exemple : à 2,5 %, 1 000 € y gagnent environ 25 € par an.",
};

// ---------- état ----------
let _donnees = null;        // {series, noms, macroSeries, derniereDate} — en mémoire (12 h via donnees.js)
let _resultat = null;       // dernier walk-forward {wf, refs, debutTest}
let _chart = null;
let _calculEnCours = false;

function etatPea(store) {
  const s = store.get('sentinelle') || {};
  return { montant: 5000, profil: 'equilibre', refsPerso: [], ...(s.pea || {}) };
}
function sauverPea(store, patch) {
  const s = store.get('sentinelle') || {};
  store.set('sentinelle', { ...s, pea: { ...etatPea(store), ...patch } });
}

const fmt0 = (v) => Math.round(v).toLocaleString('fr-FR').replace(/[  ]/g, ' ') + ' €';
const pct0 = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)} %`;
const dateFr = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// ---------- render ----------
export function render(store) {
  const tab = store.get('_sentTab') || 'pea';
  const tabs = [['pea', 'PEA'], ['cto', 'CTO'], ['crypto', 'Crypto'], ['radar', 'Radar']];
  return `
    <div class="space-y-5">
      <div>
        <h2 class="text-xl sm:text-2xl font-bold text-gray-100 flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl flex items-center justify-center" style="background:rgba(185,160,92,.16)">
            <svg class="w-5 h-5" style="color:#947A36" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.8" fill="currentColor"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21"/></svg>
          </div>
          Sentinelle IA
        </h2>
        <p class="text-gray-500 text-sm mt-1">Simulateur de stratégies — <span class="font-semibold" style="color:#8A702E">simulation uniquement, aucun ordre réel</span></p>
      </div>

      <div class="flex gap-1.5 flex-wrap">
        ${tabs.map(([id, lbl]) => `<button data-sent-tab="${id}" class="px-4 py-1.5 rounded-full text-sm font-semibold transition ${tab === id ? 'text-white' : 'text-gray-400 hover:text-gray-200'}" style="${tab === id ? `background:${MARINE}` : 'background:rgba(85,94,107,.12)'}">${lbl}</button>`).join('')}
      </div>

      <div id="sent-contenu">${tab === 'pea' ? squelettePea() : placeholderOnglet(tab)}</div>
    </div>`;
}

function placeholderOnglet(tab) {
  const infos = { cto: ['CTO', 'le moteur fiscal (impôt de 31,4 %, report des moins-values) arrive au Lot 3'], crypto: ['Crypto', 'la rotation Bitcoin / Ethereum / cash et sa fiscalité arrivent au Lot 3'], radar: ['Radar', 'le radar à pépites hebdomadaire arrive au Lot 4'] };
  const [nom, detail] = infos[tab] || ['', ''];
  return `
    <div class="card-dark rounded-2xl p-8 text-center">
      <p class="text-gray-300 font-semibold mb-1">Onglet ${nom} — en construction</p>
      <p class="text-gray-500 text-sm">Chaque lot est validé avant le suivant : ${detail}.</p>
    </div>`;
}

function squelettePea() {
  return `
    <div class="space-y-4">
      <div id="sent-reglages"></div>
      <div id="sent-corps">
        <div class="card-dark rounded-2xl p-8 text-center">
          <div class="inline-block w-6 h-6 border-2 border-t-transparent rounded-full animate-spin mb-3" style="border-color:#B9A05C;border-top-color:transparent"></div>
          <p id="sent-progression" class="text-gray-400 text-sm">Chargement des données de marché (20 ans, ~50 valeurs)…</p>
          <p class="text-gray-600 text-xs mt-1">Première visite : quelques secondes. Ensuite, c'est en cache.</p>
        </div>
      </div>
    </div>`;
}

// ---------- mount ----------
export function mount(store, navigate) {
  document.querySelectorAll('[data-sent-tab]').forEach(btn => btn.addEventListener('click', () => {
    store.set('_sentTab', btn.dataset.sentTab);
    navigate('sentinelle');
  }));
  if ((store.get('_sentTab') || 'pea') === 'pea') montagePea(store, navigate);
}

async function montagePea(store, navigate) {
  rendreReglages(store, navigate);
  try {
    await chargerDonnees();
    await calculer(store);
    rendreCorps(store, navigate);
  } catch (e) {
    const el = document.getElementById('sent-corps');
    if (el) el.innerHTML = `<div class="card-dark rounded-2xl p-6"><p class="text-sm" style="color:${ROUGE}">Données indisponibles pour le moment (${String(e.message || e).slice(0, 80)}). Réessaie dans une minute.</p></div>`;
  }
}

async function chargerDonnees() {
  if (_donnees) return _donnees;
  const prog = (txt) => { const el = document.getElementById('sent-progression'); if (el) el.textContent = txt; };
  const macroSeries = await chargerMacro('2004-01-01');
  prog('Supports du socle (S&P 500, Stoxx 600, Émergents)…');
  const socles = await Promise.all(SOCLE_PEA.map(s => chargerSupportSocle(s, '2004-01-01')));
  const series = {}, noms = {};
  for (const s of socles) { series[s.cle] = s; noms[s.cle] = s.nom; }
  let faites = 0;
  for (let i = 0; i < UNIVERS_PEA_ACTIONS.length; i += 6) {
    const lot = UNIVERS_PEA_ACTIONS.slice(i, i + 6);
    await Promise.all(lot.map(async ([sym, nom]) => {
      try {
        const s = await chargerOHLC(sym, '2004-01-01');
        if (s.dates.length >= 1500) { series[sym] = s; noms[sym] = nom; }
      } catch (e) { /* valeur indisponible : univers réduit d'autant */ }
    }));
    faites += lot.length;
    prog(`Actions européennes… ${Math.min(faites, UNIVERS_PEA_ACTIONS.length)}/${UNIVERS_PEA_ACTIONS.length}`);
  }
  _donnees = { series, noms, macroSeries, derniereDate: series.sp500.dates[series.sp500.dates.length - 1], reconstitutions: socles.map(s => [s.cle, s.reconstitueAvant]) };
  return _donnees;
}

async function calculer(store) {
  if (_calculEnCours) return;
  _calculEnCours = true;
  try {
    const prog = (txt) => { const el = document.getElementById('sent-progression'); if (el) el.textContent = txt; };
    prog('Entraînement 2005-2018, puis test 2019 → aujourd\'hui…');
    await new Promise(r => setTimeout(r, 30)); // laisse respirer l'affichage
    const { series, noms, macroSeries } = _donnees;
    const etat = etatPea(store);
    const profil = PROFILS[etat.profil] || PROFILS.equilibre;
    const paramsBase = {
      socleCles: SOCLE_PEA.map(s => s.cle),
      satelliteCles: Object.keys(series).filter(k => !SOCLE_PEA.some(s => s.cle === k)),
      expositionMax: profil.expositionMax,
    };
    const wf = walkForward({ series, noms, macroSeries, montant: etat.montant, paramsBase, gardeFous: profil.gardeFous, grille: profil.grille });
    const debutTest = wf.test.courbe[0][0];
    const finTest = wf.test.courbe[wf.test.courbe.length - 1][0];
    const seriesParCle = { sp500: series.sp500, stoxx: series.stoxx, em: series.em };

    const refs = [];
    for (const ref of REFERENCES_PEA_DEFAUT) {
      const r = ref.type === 'mix'
        ? referenceMix({ seriesParCle, parts: ref.parts, montant: etat.montant, debut: debutTest, fin: finTest })
        : referenceVersementUnique({ serie: series[ref.cle], montant: etat.montant, debut: debutTest, fin: finTest });
      refs.push({ ...ref, ...r });
    }
    // Références personnalisées (max 3) — informatives uniquement
    for (const rp of etat.refsPerso.slice(0, 3)) {
      try {
        let serie;
        if (/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(rp.code)) {
          const brut = await chargerETF(rp.code, '2018-01-01');
          serie = { dates: brut.map(x => x[0]), c: brut.map(x => x[1]) };
        } else {
          serie = await chargerOHLC(rp.code, '2018-01-01');
        }
        const debutDispo = serie.dates[0] > debutTest ? serie.dates[0] : debutTest;
        const r = referenceVersementUnique({ serie, montant: etat.montant, debut: debutDispo, fin: finTest });
        refs.push({ cle: 'perso-' + rp.code, nom: rp.code, type: 'perso', ...r, note: serie.dates[0] > debutTest ? `historique disponible seulement depuis ${serie.dates[0].slice(0, 7)}` : null });
      } catch (e) {
        refs.push({ cle: 'perso-' + rp.code, nom: rp.code, type: 'perso', erreur: String(e.message || e).slice(0, 60) });
      }
    }
    _resultat = { wf, refs, debutTest, finTest, montant: etat.montant, profil: etat.profil };
  } finally {
    _calculEnCours = false;
  }
}

// ---------- réglages ----------
function rendreReglages(store, navigate) {
  const etat = etatPea(store);
  const el = document.getElementById('sent-reglages');
  if (!el) return;
  el.innerHTML = `
    <div class="card-dark rounded-2xl px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2">
      <label class="flex items-center gap-2 text-sm text-gray-400">Montant
        <input id="sent-montant" type="number" min="500" step="500" value="${etat.montant}" class="input-field w-24 text-right"> €
      </label>
      <div class="flex items-center gap-1.5">
        ${Object.entries(PROFILS).map(([id, p]) => `<button data-sent-profil="${id}" class="px-3 py-1 rounded-full text-xs font-semibold transition" style="${etat.profil === id ? `background:${MARINE};color:#fff` : 'background:rgba(85,94,107,.12);color:#555E6B'}">${p.label}</button>`).join('')}
      </div>
      <label class="flex items-center gap-1.5 text-xs text-gray-500 cursor-not-allowed" title="Disponible au Lot 4">
        <input type="checkbox" disabled class="opacity-40"> Figures chartistes <span class="text-gray-600">(bientôt)</span>
      </label>
    </div>`;
  let timer = null;
  el.querySelector('#sent-montant')?.addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const v = Math.max(500, Number(e.target.value) || 5000);
      sauverPea(store, { montant: v });
      await recalculerEtRendre(store, navigate);
    }, 900);
  });
  el.querySelectorAll('[data-sent-profil]').forEach(b => b.addEventListener('click', async () => {
    sauverPea(store, { profil: b.dataset.sentProfil });
    rendreReglages(store, navigate);
    await recalculerEtRendre(store, navigate);
  }));
}

async function recalculerEtRendre(store, navigate) {
  const corps = document.getElementById('sent-corps');
  if (corps) corps.innerHTML = `<div class="card-dark rounded-2xl p-6 text-center"><div class="inline-block w-5 h-5 border-2 border-t-transparent rounded-full animate-spin mb-2" style="border-color:${OR};border-top-color:transparent"></div><p id="sent-progression" class="text-gray-500 text-sm">Recalcul en cours…</p></div>`;
  await calculer(store);
  rendreCorps(store, navigate);
}

// ---------- corps ----------
function segmentPire(courbe, du, au) {
  const seg = courbe.filter(([d]) => d >= du && d <= au);
  let pic = -Infinity, pire = 0;
  for (const [, v] of seg) { pic = Math.max(pic, v); pire = Math.min(pire, v / pic - 1); }
  return seg.length ? pire : null;
}
function rendementsAnnuels(courbe) {
  const parAn = {};
  for (const [d, v] of courbe) { parAn[d.slice(0, 4)] = parAn[d.slice(0, 4)] || { premier: v }; parAn[d.slice(0, 4)].dernier = v; }
  return Object.fromEntries(Object.entries(parAn).map(([an, x]) => [an, x.dernier / x.premier - 1]));
}

function rendreCorps(store, navigate) {
  const el = document.getElementById('sent-corps');
  if (!el || !_resultat) return;
  const { wf, refs, debutTest, montant } = _resultat;
  const t = wf.test;
  const mix = refs.find(r => r.cle === 'mix');

  // Verdict
  const ratio = t.valeurFinale / mix.valeurFinale;
  const feu = ratio > 1.02 ? ['#2F6B4F', 'bat ton mix DCA'] : ratio > 0.98 ? ['#B9A05C', 'fait à peu près comme ton mix DCA'] : ['#8F3A44', 'fait moins bien que ton mix DCA'];
  const ansSent = rendementsAnnuels(t.courbe);
  const ansMix = rendementsAnnuels(mix.courbe);
  const annees = Object.keys(ansSent).filter(a => a in ansMix);
  const gagnees = annees.filter(a => ansSent[a] > ansMix[a]).length;
  const anneeDebut = debutTest.slice(0, 4);

  const alerteHtml = t.alerte ? `
      <div class="flex items-start gap-2 px-4 py-3 rounded-xl text-xs" style="background:rgba(185,160,92,.12);color:#8A702E">
        <span class="font-bold">⚠</span><span>${t.alerte}</span>
      </div>` : '';

  el.innerHTML = `
    <div class="space-y-4">
      ${alerteHtml}

      <!-- Verdict -->
      <div class="card-dark rounded-2xl p-5">
        <div class="flex items-center gap-3 mb-2">
          <span class="w-3.5 h-3.5 rounded-full flex-shrink-0" style="background:${feu[0]};box-shadow:0 0 0 4px ${feu[0]}22"></span>
          <p class="text-[11px] uppercase tracking-widest font-bold text-gray-500">Verdict — ${feu[1]}</p>
        </div>
        <p class="text-sm text-gray-300 leading-relaxed">${fmt0(montant)} placés début ${anneeDebut} seraient devenus <b style="color:${OR};font-family:Fraunces,serif;font-size:1.1em">${fmt0(t.valeurFinale)}</b> avec Sentinelle IA, contre <b>${fmt0(mix.valeurFinale)}</b> avec ton mix DCA.</p>
        <div class="grid grid-cols-3 gap-3 mt-4">
          <div><p class="text-[10px] uppercase tracking-wider text-gray-500">Gain</p><p class="text-base font-bold tabular-nums" style="color:${t.valeurFinale >= montant ? VERT : ROUGE}">${t.valeurFinale >= montant ? '+' : '−'}${fmt0(Math.abs(t.valeurFinale - montant))}</p></div>
          <div><p class="text-[10px] uppercase tracking-wider text-gray-500">Pire baisse</p><p class="text-base font-bold tabular-nums text-gray-200">${pct0(t.pireBaisse)} <span class="text-[10px] font-normal text-gray-500">(mix : ${pct0(mix.pireBaisse)})</span></p></div>
          <div><p class="text-[10px] uppercase tracking-wider text-gray-500">Régularité</p><p class="text-base font-bold tabular-nums text-gray-200">${gagnees} année${gagnees > 1 ? 's' : ''} sur ${annees.length} <span class="text-[10px] font-normal text-gray-500">devant le mix</span></p></div>
        </div>
      </div>

      <!-- Graphique -->
      <div class="card-dark rounded-2xl p-4">
        <div style="height:260px"><canvas id="sent-chart"></canvas></div>
        <div id="sent-legende" class="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2"></div>
        ${refs.filter(r => r.note).map(r => `<p class="text-[10px] text-gray-500 mt-1">${r.nom} : ${r.note}</p>`).join('')}
        ${refs.filter(r => r.erreur).map(r => `<p class="text-[10px] mt-1" style="color:${ROUGE}">${r.nom} : introuvable (${r.erreur})</p>`).join('')}
        <p class="text-[10px] text-gray-600 mt-2">Entraîné sur 2005-2018, évalué sur ${anneeDebut}-aujourd'hui (période jamais vue). Avant leur création, les ETF sont reconstitués depuis l'indice, frais déduits. Univers = grandes valeurs d'aujourd'hui : les disparues manquent (résultats un peu flattés).</p>
      </div>

      <!-- Journal -->
      <div class="card-dark rounded-2xl p-5">
        <p class="text-[11px] uppercase tracking-widest font-bold text-gray-500 mb-3">Ce que Sentinelle a fait</p>
        <div id="sent-journal" class="space-y-2"></div>
        <button id="sent-journal-plus" class="text-xs mt-3 font-semibold transition hover:opacity-75" style="color:#8A702E">Voir plus</button>
      </div>

      <!-- Ordres du jour -->
      <div class="card-dark rounded-2xl p-5">
        <div class="flex items-center justify-between flex-wrap gap-2 mb-3">
          <p class="text-[11px] uppercase tracking-widest font-bold text-gray-500">Ordres du jour</p>
          <span class="text-[10px] px-2 py-0.5 rounded-full font-bold" style="background:rgba(143,58,68,.1);color:${ROUGE}">Simulation — aucun ordre réel</span>
        </div>
        <div id="sent-ordres" class="space-y-2"></div>
      </div>

      <!-- Prêt pour le réel ? -->
      <div class="card-dark rounded-2xl p-5">
        <p class="text-[11px] uppercase tracking-widest font-bold text-gray-500 mb-2">Prêt pour le réel ?</p>
        <div class="space-y-1 text-sm text-gray-400">
          <p>☐ Au moins 6 mois de simulation en direct <span class="text-gray-600 text-xs">(elle démarre au Lot 5 — 0 mois pour l'instant)</span></p>
          <p>${ratio > 1 ? '🟡' : '☐'} Bat sa référence principale (ton mix DCA) <span class="text-gray-600 text-xs">(${ratio > 1 ? 'oui en backtest — à confirmer en direct' : 'non en backtest'})</span></p>
          <p>${t.pireBaisse >= mix.pireBaisse ? '🟡' : '☐'} Pire chute pas plus forte que la référence <span class="text-gray-600 text-xs">(${pct0(t.pireBaisse)} contre ${pct0(mix.pireBaisse)})</span></p>
        </div>
        <p class="text-[11px] text-gray-600 mt-2">Même « candidate au réel », Sentinelle IA ne fait qu'afficher : c'est toujours toi qui décides et qui saisis les ordres.</p>
      </div>

      <!-- En savoir plus -->
      <details class="card-dark rounded-2xl overflow-hidden group/plus">
        <summary class="px-5 py-3.5 cursor-pointer select-none flex items-center justify-between" style="list-style:none">
          <span class="text-[11px] uppercase tracking-widest font-bold text-gray-500">En savoir plus</span>
          <svg class="w-3 h-3 text-gray-600 transition-transform group-open/plus:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
        </summary>
        <div class="px-5 pb-4 pt-1 space-y-4">
          <div>
            <p class="text-xs font-bold text-gray-400 mb-1.5">Et pendant les crises ?</p>
            <div id="sent-crises" class="space-y-1 text-xs text-gray-400"></div>
          </div>
          <div>
            <p class="text-xs font-bold text-gray-400 mb-1.5">Ce qu'il détenait</p>
            <div id="sent-frise" class="flex items-end gap-[2px]" style="height:56px"></div>
            <div id="sent-frise-legende" class="flex flex-wrap gap-x-3 gap-y-1 mt-1.5"></div>
          </div>
        </div>
      </details>

      <p class="text-[10px] text-gray-600 text-right">Données à jour du ${dateFr(_donnees.derniereDate)} (cours de clôture — pas de temps réel, la stratégie n'en a pas besoin).</p>
    </div>`;

  dessinerChart(refs, t);
  rendreJournal(t);
  rendreOrdres(t);
  rendreCrises(wf, refs, montant);
  rendreFrise(t);
  brancherAjoutReference(store, navigate);
}

// ---------- graphique ----------
function dessinerChart(refs, test) {
  const canvas = document.getElementById('sent-chart');
  if (!canvas || typeof Chart === 'undefined') return;
  if (_chart) { _chart.destroy(); _chart = null; }
  const pas = Math.max(1, Math.floor(test.courbe.length / 420));
  const echant = (courbe) => courbe.filter((_, i) => i % pas === 0 || i === courbe.length - 1);
  const labels = echant(test.courbe).map(([d]) => d);
  const surLabels = (courbe) => {
    const parDate = new Map(courbe.map(([d, v]) => [d, v]));
    let dernier = null;
    return labels.map(d => { const v = parDate.get(d); if (v !== undefined) dernier = v; return dernier; });
  };
  const COULEURS_REFS = { mix: MARINE, sp500: ARDOISE, stoxx: GRISC, em: '#7C94B5' };
  const coulPerso = [TERRE, '#2B6B7A', '#8A702E'];
  let iPerso = 0;
  const datasets = [
    { label: 'Sentinelle IA', data: echant(test.courbe).map(([, v]) => v), borderColor: OR, backgroundColor: OR, borderWidth: 2.2, pointRadius: 0, tension: 0.15 },
    ...refs.filter(r => !r.erreur).map(r => ({
      label: r.nom, data: surLabels(r.courbe),
      borderColor: r.type === 'perso' ? coulPerso[iPerso++ % 3] : (COULEURS_REFS[r.cle] || GRISC),
      borderWidth: r.cle === 'mix' ? 1.8 : 1.2, pointRadius: 0, tension: 0.15, borderDash: r.cle === 'mix' ? [] : [4, 3],
    })),
  ];
  _chart = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c) => ` ${c.dataset.label} : ${Math.round(c.parsed.y).toLocaleString('fr-FR')} €` } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#9AA0AA', font: { size: 9 }, maxTicksLimit: 7, maxRotation: 0, callback: function (v) { const d = this.getLabelForValue(v); return d ? d.slice(0, 4) : ''; }, autoSkip: true } },
        y: { grid: { color: 'rgba(173,170,161,.25)' }, ticks: { color: '#9AA0AA', font: { size: 9 }, callback: v => (v / 1000).toLocaleString('fr-FR') + ' k€' } },
      },
    },
  });
  // Légende maison : clic = afficher/masquer ; bouton « + Ajouter une référence »
  const leg = document.getElementById('sent-legende');
  if (leg) {
    leg.innerHTML = datasets.map((ds, i) => `
      <button data-sent-leg="${i}" class="flex items-center gap-1.5 text-[10.5px] transition" style="color:#555E6B">
        <span class="inline-block w-3 h-[3px] rounded-full" style="background:${ds.borderColor}"></span>${ds.label}
      </button>`).join('') + `
      <button id="sent-ajout-ref" class="text-[10.5px] font-semibold px-2 py-0.5 rounded-full transition hover:opacity-80" style="background:rgba(185,160,92,.14);color:#8A702E">+ Ajouter une référence</button>`;
    leg.querySelectorAll('[data-sent-leg]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.sentLeg);
      const visible = _chart.isDatasetVisible(i);
      _chart.setDatasetVisibility(i, !visible);
      b.style.opacity = visible ? 0.35 : 1;
      _chart.update();
    }));
  }
}

function brancherAjoutReference(store, navigate) {
  document.getElementById('sent-ajout-ref')?.addEventListener('click', () => {
    const etat = etatPea(store);
    if (etat.refsPerso.length >= 3) { showToast('3 références personnalisées maximum — retire-en une d\'abord (elles se gèrent en les masquant ou ici).', 'warning', 5000); return; }
    promptModal('Ajouter une référence', '', async (val) => {
      const code = String(val || '').trim().toUpperCase();
      if (!code) return;
      sauverPea(store, { refsPerso: [...etat.refsPerso, { code }] });
      await recalculerEtRendre(store, navigate);
    }, { label: 'ISIN (ETF) ou symbole Yahoo (ex. AIR.PA, CW8.PA)', placeholder: 'FR0011550185 ou AI.PA' });
  });
}

// ---------- journal / ordres / bulles ----------
const RAISONS = {
  stop: 'le stop de protection a joué',
  objectif: "l'objectif de gain a été atteint",
  signal: "la tendance s'est retournée",
  allegement: 'allègement : retour vers la cible, climat plus tendu',
  pause: 'garde-fou général : repli en monétaire',
};

function rendreJournal(test) {
  const el = document.getElementById('sent-journal');
  if (!el) return;
  const lignes = [...test.journal].reverse();
  let visibles = 8;
  const rendre = () => {
    el.innerHTML = lignes.slice(0, visibles).map((j, idx) => {
      const date = new Date(j.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: '2-digit' });
      let phrase, retient = '';
      if (j.type === 'achat') phrase = `Acheté ${j.qte} ${j.nom} à ${j.prix.toFixed(2).replace('.', ',')} €.`;
      else {
        phrase = `Vendu ${j.qte} ${j.nom} à ${j.prix.toFixed(2).replace('.', ',')} € — ${RAISONS[j.raison] || j.raison}.`;
        const gagne = (j.pv ?? 0) >= 0;
        retient = `<span class="text-[10px] ${gagne ? '' : ''}" style="color:${gagne ? VERT : ROUGE}">Ce qu'on retient : ${gagne ? 'gagné' : 'perdu'} ${Math.abs(Math.round(j.pv))} € — ${gagne ? (j.raison === 'objectif' ? 'le scénario s\'est réalisé.' : 'sortie en gain.') : (j.raison === 'stop' ? 'le stop a protégé d\'une baisse plus forte.' : 'le scénario ne s\'est pas réalisé.')}</span>`;
      }
      return `<div class="flex items-start justify-between gap-3 text-xs border-b border-dark-400/20 pb-1.5">
        <div class="min-w-0"><span class="text-gray-500 tabular-nums">${date}</span> <span class="text-gray-300">— ${phrase}</span><br>${retient}</div>
        <button data-sent-pq-j="${idx}" class="flex-shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full transition hover:opacity-80" style="background:rgba(31,58,95,.08);color:${MARINE}">Pourquoi ?</button>
      </div>`;
    }).join('') || '<p class="text-xs text-gray-600">Aucune opération sur la période.</p>';
    el.querySelectorAll('[data-sent-pq-j]').forEach(b => b.addEventListener('click', () => bulleJournal(lignes[Number(b.dataset.sentPqJ)])));
  };
  rendre();
  document.getElementById('sent-journal-plus')?.addEventListener('click', () => { visibles += 25; rendre(); });
}

function rendreOrdres(test) {
  const el = document.getElementById('sent-ordres');
  if (!el) return;
  const ordres = test.ordresDuJour || [];
  if (!ordres.length) { el.innerHTML = '<p class="text-xs text-gray-600">Rien à faire demain : les positions actuelles conviennent au moteur.</p>'; return; }
  el.innerHTML = ordres.map((o, idx) => `
    <div class="flex items-start justify-between gap-3 px-3 py-2 rounded-xl" style="background:rgba(31,58,95,.05);border:1px solid rgba(31,58,95,.09)">
      <p class="text-xs text-gray-300 leading-relaxed min-w-0">${o.phrase}</p>
      <button data-sent-pq-o="${idx}" class="flex-shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full transition hover:opacity-80" style="background:rgba(31,58,95,.08);color:${MARINE}">Pourquoi ?</button>
    </div>`).join('');
  el.querySelectorAll('[data-sent-pq-o]').forEach(b => b.addEventListener('click', () => bulleOrdre(ordres[Number(b.dataset.sentPqO)])));
}

function lexifie(texte) {
  let html = texte;
  for (const terme of Object.keys(LEXIQUE)) {
    const rx = new RegExp(`(${terme})`, 'i');
    if (rx.test(html)) html = html.replace(rx, '<button class="underline decoration-dotted underline-offset-2" data-sent-lex="$1">$1</button>');
  }
  return html;
}
function brancherLexique(conteneur) {
  conteneur.querySelectorAll('[data-sent-lex]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const terme = b.dataset.sentLex.toLowerCase();
    const def = LEXIQUE[terme] || LEXIQUE[Object.keys(LEXIQUE).find(k => terme.includes(k))] || '';
    if (def) showToast(def, 'info', 9000);
  }));
}

function bulleOrdre(o) {
  const conf = o.pourquoi?.macro === 'favorable' && (o.pourquoi?.score ?? 0) > 0.12 ? ['Forte', 'tendance nette et climat favorable']
    : o.pourquoi?.macro?.includes('favorable') ? ['Moyenne', 'les signaux vont dans le bon sens, sans excès']
    : ['Faible', 'le climat économique invite à la prudence'];
  const modal = openModal('Pourquoi cet ordre ?', `
    <div class="space-y-3 text-sm text-gray-300">
      <div><p class="text-[10px] uppercase tracking-wider font-bold text-gray-500 mb-1">Ce qui se passe</p>
        <p class="text-xs leading-relaxed">${lexifie(o.pourquoi?.socle
          ? `Ce support fait partie du socle : son momentum est ${o.pourquoi.score > 0 ? 'positif' : 'négatif'} (score ${o.pourquoi?.score ?? '—'}) et le climat économique est « ${o.pourquoi?.macro ?? '—'} » au moment de la décision.`
          : `Ce titre est dans le haut du classement de tendance de l'univers (score ${o.pourquoi?.score ?? '—'}), au-dessus de sa moyenne des 200 jours, avec un climat « ${o.pourquoi?.macro ?? '—'} ».`)}</p></div>
      <div><p class="text-[10px] uppercase tracking-wider font-bold text-gray-500 mb-1">Pourquoi ces prix</p>
        <p class="text-xs leading-relaxed">${lexifie(`Entrée à ${o.limite} € : le dernier cours de clôture, en ordre à cours limité. Stop à ${o.stop} € : ${o.pourquoi?.stopBase || 'garde-fou'} — si ce niveau casse, le scénario est invalidé. Objectif à ${o.objectif} € : ${o.pourquoi?.objectifBase || 'progression type'}.`)}</p></div>
      <div><p class="text-[10px] uppercase tracking-wider font-bold text-gray-500 mb-1">Ce qui ferait changer d'avis</p>
        <p class="text-xs leading-relaxed">${lexifie('Une clôture sous le stop, ou un retournement du classement de tendance au prochain point hebdomadaire.')}</p></div>
      <div><p class="text-[10px] uppercase tracking-wider font-bold text-gray-500 mb-1">Niveau de confiance</p>
        <p class="text-xs leading-relaxed"><b>${conf[0]}</b> — ${conf[1]}.</p></div>
      <p class="text-[10px] text-gray-600">Backtest : bulle générée par gabarits à partir des signaux enregistrés au moment de la décision, sans IA — pour ne pas mélanger la connaissance de la suite avec la décision de l'époque.</p>
    </div>`, null);
  brancherLexique(modal);
}

function bulleJournal(j) {
  const modal = openModal('Pourquoi cette opération ?', `
    <div class="space-y-3 text-sm text-gray-300">
      <p class="text-xs leading-relaxed">${lexifie(j.type === 'achat'
        ? `Le ${dateFr(j.date)}, le moteur a acheté ${j.qte} ${j.nom} à ${j.prix.toFixed(2).replace('.', ',')} € : le titre était dans le haut du classement de tendance (momentum) et le climat le permettait.`
        : `Le ${dateFr(j.date)}, le moteur a vendu ${j.qte} ${j.nom} à ${j.prix.toFixed(2).replace('.', ',')} € : ${RAISONS[j.raison] || j.raison}. Résultat : ${(j.pv ?? 0) >= 0 ? 'gain' : 'perte'} de ${Math.abs(Math.round(j.pv ?? 0))} € (frais de 1 € compris).`)}</p>
      <p class="text-[10px] text-gray-600">Backtest : bulle générée par gabarits à partir des faits enregistrés (date, prix, raison), sans IA.</p>
    </div>`, null);
  brancherLexique(modal);
}

// ---------- crises & frise ----------
function rendreCrises(wf, refs, montant) {
  const el = document.getElementById('sent-crises');
  if (!el) return;
  const mix = refs.find(r => r.cle === 'mix');
  const mixTrain = _donnees ? referenceMix({ seriesParCle: { sp500: _donnees.series.sp500, stoxx: _donnees.series.stoxx, em: _donnees.series.em }, parts: [['sp500', 375], ['stoxx', 80], ['em', 35]], montant, debut: wf.entrainement.courbe[0][0], fin: wf.entrainement.courbe[wf.entrainement.courbe.length - 1][0] }) : null;
  const lignes = [];
  const c2008 = segmentPire(wf.entrainement.courbe, '2007-10-01', '2009-03-31');
  const m2008 = mixTrain ? segmentPire(mixTrain.courbe, '2007-10-01', '2009-03-31') : null;
  if (c2008 !== null) lignes.push(`Crise de 2008 : Sentinelle IA a perdu ${pct0(c2008).replace('+', '')} au pire, ton mix DCA ${m2008 !== null ? pct0(m2008).replace('+', '') : '—'} <span class="text-gray-600">(période d'entraînement)</span>.`);
  const cCovid = segmentPire(wf.test.courbe, '2020-02-15', '2020-12-31');
  const mCovid = segmentPire(mix.courbe, '2020-02-15', '2020-12-31');
  if (cCovid !== null) lignes.push(`Covid 2020 : Sentinelle IA a perdu ${pct0(cCovid).replace('+', '')} au pire, ton mix DCA ${pct0(mCovid).replace('+', '')}.`);
  const c22 = segmentPire(wf.test.courbe, '2022-01-01', '2022-12-31');
  const m22 = segmentPire(mix.courbe, '2022-01-01', '2022-12-31');
  if (c22 !== null) lignes.push(`Année 2022 : Sentinelle IA a perdu ${pct0(c22).replace('+', '')} au pire, ton mix DCA ${pct0(m22).replace('+', '')}.`);
  el.innerHTML = lignes.map(l => `<p>${l}</p>`).join('');
}

function rendreFrise(test) {
  const el = document.getElementById('sent-frise');
  const leg = document.getElementById('sent-frise-legende');
  if (!el || !test.compositions?.length) return;
  const COUL = { monetaire: '#D9D6CE', sp500: MARINE, stoxx: ARDOISE, em: '#7C94B5', actions: OR };
  const NOMS = { monetaire: 'Monétaire', sp500: 'S&P 500', stoxx: 'Stoxx 600', em: 'Émergents', actions: 'Actions en direct' };
  const pas = Math.max(1, Math.floor(test.compositions.length / 48));
  const echant = test.compositions.filter((_, i) => i % pas === 0);
  el.innerHTML = echant.map(c => {
    const segs = Object.entries(c.parts).filter(([, p]) => p > 0.01).sort((a, b) => b[1] - a[1]);
    const titre = `${c.date.slice(0, 7)} : ` + segs.map(([k, p]) => `${NOMS[k] || k} ${Math.round(p * 100)} %`).join(' · ');
    return `<div class="flex-1 flex flex-col-reverse rounded-sm overflow-hidden" style="height:100%" title="${titre}">${segs.map(([k, p]) => `<div style="height:${Math.round(p * 100)}%;background:${COUL[k] || GRISC}"></div>`).join('')}</div>`;
  }).join('');
  if (leg) leg.innerHTML = Object.entries(NOMS).map(([k, n]) => `<span class="text-[10px] text-gray-500 flex items-center gap-1"><span class="inline-block w-2.5 h-2.5 rounded-sm" style="background:${COUL[k]}"></span>${n}</span>`).join('');
}
