// ============================================================
// SENTINELLE IA — Interface (Lots 2-3 : PEA, CTO, Crypto + vue croisée)
// Simulateur de stratégies. Simulation uniquement : aucun ordre réel.
// ============================================================
import { formatCurrencyEuro as formatCurrency, openModal, promptModal, showToast } from '../utils.js?v=20261213a';
import {
  UNIVERS_PEA_ACTIONS, SOCLE_PEA, REFERENCES_PEA_DEFAUT, UNIVERS_CTO_ACTIONS, SOCLE_CTO, SOCLE_CRYPTO,
  chargerOHLC, chargerETF, chargerSupportSocle, chargerIndiceNetFrais, chargerMacro,
} from '../sentinelle/donnees.js?v=20261213a';
import { GARDE_FOUS_DEFAUT } from '../sentinelle/moteur.js?v=20261213a';
import { walkForward, referenceVersementUnique, referenceMix, GRILLE_WALK_FORWARD } from '../sentinelle/backtest.js?v=20261213a';
import { courbeNetteLiquidation, PFU_DEFAUT } from '../sentinelle/fiscalite.js?v=20261213a';

const OR = '#B9A05C', MARINE = '#1F3A5F', ARDOISE = '#555E6B', TERRE = '#A85A2E', VERT = '#2F6B4F', ROUGE = '#8F3A44', GRISC = '#ADAAA1';

const PROFILS = {
  prudent: { label: 'Prudent', stopFacteur: 0.75, pauseFacteur: 0.8, expositionMax: 0.75, grille: (g) => g.filter(x => x.poidsSocle >= 0.6) },
  equilibre: { label: 'Équilibré', stopFacteur: 1, pauseFacteur: 1, expositionMax: 1, grille: (g) => g },
  dynamique: { label: 'Dynamique', stopFacteur: 1.25, pauseFacteur: 1.3, expositionMax: 1, grille: (g) => g.filter(x => x.poidsSocle <= 0.6) },
};

// ---------- Configuration des enveloppes ----------
const ENV = {
  pea: {
    label: 'PEA', fractions: false, fiscalite: null, spread: 0,
    refPrincipaleCle: 'mix', refPrincipaleNom: 'ton mix DCA',
    debutTrain: '2005-01-01', finTrain: '2018-12-31',
    gardeFousBase: { ...GARDE_FOUS_DEFAUT },
    grille: GRILLE_WALK_FORWARD,
    refsDefaut: REFERENCES_PEA_DEFAUT,
    socle: SOCLE_PEA,
    noteUnivers: "Univers = grandes valeurs européennes d'aujourd'hui : les disparues manquent (résultats un peu flattés).",
    async charger(prog) {
      const series = {}, noms = {};
      const socles = await Promise.all(SOCLE_PEA.map(s => chargerSupportSocle(s, '2004-01-01')));
      for (const s of socles) { series[s.cle] = s; noms[s.cle] = s.nom; }
      await chargerActions(UNIVERS_PEA_ACTIONS, series, noms, prog, 'Actions européennes');
      return { series, noms };
    },
  },
  cto: {
    label: 'CTO', fractions: true, fiscalite: 'cto', spread: 0,
    refPrincipaleCle: 'world', refPrincipaleNom: 'le MSCI World',
    debutTrain: '2005-01-01', finTrain: '2018-12-31',
    gardeFousBase: { ...GARDE_FOUS_DEFAUT, tailleMinPosition: 500 },
    grille: GRILLE_WALK_FORWARD,
    refsDefaut: [
      { cle: 'world', nom: 'MSCI World', type: 'socle' },
      { cle: 'sp500c', nom: 'S&P 500', type: 'socle' },
      { cle: 'nasdaq', nom: 'Nasdaq 100', type: 'socle' },
    ],
    socle: SOCLE_CTO,
    noteUnivers: "Univers = grandes capitalisations US/monde d'aujourd'hui, converties en euros : biais du survivant assumé.",
    async charger(prog) {
      const series = {}, noms = {};
      for (const s of SOCLE_CTO) { series[s.cle] = await chargerIndiceNetFrais(s, '2004-01-01'); noms[s.cle] = s.nom; }
      await chargerActions(UNIVERS_CTO_ACTIONS, series, noms, prog, 'Actions US/monde', 'USD');
      return { series, noms };
    },
  },
  crypto: {
    label: 'Crypto', fractions: true, fiscalite: 'crypto', spread: 0.0035,
    refPrincipaleCle: 'btc', refPrincipaleNom: 'Bitcoin conservé',
    debutTrain: '2016-01-01', finTrain: '2020-12-31',
    gardeFousBase: { ...GARDE_FOUS_DEFAUT, stopLigne: 0.15, pauseEnveloppe: 0.25, tailleMinPosition: 250 },
    grille: [{ dureeSatellite: 21, poidsSocle: 1 }, { dureeSatellite: 63, poidsSocle: 1 }],
    refsDefaut: [
      { cle: 'btc', nom: 'Bitcoin conservé', type: 'socle' },
      { cle: 'eth', nom: 'Ethereum conservé', type: 'socle' },
      { cle: '5050', nom: '50/50 BTC-ETH', type: 'mix', parts: [['btc', 1], ['eth', 1]] },
    ],
    socle: SOCLE_CRYPTO,
    noteUnivers: "Spread de 0,35 % par ordre en plus du 1 € (fourchette d'achat/vente type d'un courtier crypto, hypothèse prudente). Marché 7 j/7.",
    async charger() {
      const series = {}, noms = {};
      for (const s of SOCLE_CRYPTO) { series[s.cle] = await chargerOHLC(s.symbole, '2014-01-01'); noms[s.cle] = s.nom; }
      return { series, noms };
    },
  },
};

async function chargerActions(univers, series, noms, prog, libelle, devise) {
  let faites = 0;
  for (let i = 0; i < univers.length; i += 6) {
    const lot = univers.slice(i, i + 6);
    await Promise.all(lot.map(async ([sym, nom]) => {
      try {
        const s = await chargerOHLC(sym, '2004-01-01', devise);
        if (s.dates.length >= 1500) { series[sym] = s; noms[sym] = nom; }
      } catch (e) { /* valeur indisponible : univers réduit d'autant */ }
    }));
    faites += lot.length;
    prog?.(`${libelle}… ${Math.min(faites, univers.length)}/${univers.length}`);
  }
}

const LEXIQUE = {
  'stop': "Un stop est un ordre de vente automatique si le cours tombe sous un niveau choisi : il limite la perte. Exemple : acheté à 100 €, stop à 92 € — la perte ne peut guère dépasser 8 %.",
  'moyenne des 200 jours': "La moyenne des 200 jours lisse le cours des 200 dernières séances : au-dessus, la tendance de fond est haussière.",
  'momentum': "Le momentum mesure l'élan d'un actif : sa performance récente (ici sur 12 mois, en ignorant le dernier mois).",
  'taux directeur': "Le taux directeur est le loyer de l'argent fixé par la banque centrale. Quand il baisse, c'est en général favorable aux actions.",
  'monétaire': "Le fonds monétaire est le « parking » du cash : il suit le taux de la BCE, quasi sans risque.",
  'spread': "Le spread est l'écart entre prix d'achat et prix de vente affiché par la plateforme : un coût invisible payé à chaque ordre crypto.",
  'pfu': "Le PFU (impôt forfaitaire) prélève 31,4 % des gains réalisés sur un CTO ou en crypto. Dans un PEA, les arbitrages n'y sont pas soumis.",
};

// ---------- état ----------
let _donnees = { pea: null, cto: null, crypto: null };
let _macro = null;
let _resultats = {};        // clé `${env}|${montant}|${profil}|${impot}` → résultat
let _croisee = {};          // env → mini-verdict pour la vue croisée
let _chart = null;

function etatEnv(store, env) {
  const s = store.get('sentinelle') || {};
  return { montant: 5000, profil: 'equilibre', refsPerso: [], avecImpot: true, ...(s[env] || {}) };
}
function sauverEnv(store, env, patch) {
  const s = store.get('sentinelle') || {};
  store.set('sentinelle', { ...s, [env]: { ...etatEnv(store, env), ...patch } });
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

      <div id="sent-croisee"></div>
      <div id="sent-contenu">${ENV[tab] ? squelette() : placeholderRadar()}</div>
    </div>`;
}

function placeholderRadar() {
  return `
    <div class="card-dark rounded-2xl p-8 text-center">
      <p class="text-gray-300 font-semibold mb-1">Onglet Radar — en construction</p>
      <p class="text-gray-500 text-sm">Le radar à pépites hebdomadaire arrive au Lot 4.</p>
    </div>`;
}

function squelette() {
  return `
    <div class="space-y-4">
      <div id="sent-reglages"></div>
      <div id="sent-corps">
        <div class="card-dark rounded-2xl p-8 text-center">
          <div class="inline-block w-6 h-6 border-2 border-t-transparent rounded-full animate-spin mb-3" style="border-color:#B9A05C;border-top-color:transparent"></div>
          <p id="sent-progression" class="text-gray-400 text-sm">Chargement des données de marché…</p>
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
  rendreCroisee();
  const tab = store.get('_sentTab') || 'pea';
  if (ENV[tab]) montageEnv(store, navigate, tab);
}

async function montageEnv(store, navigate, env) {
  rendreReglages(store, navigate, env);
  try {
    await chargerDonneesEnv(env);
    const resultat = await calculer(store, env);
    rendreCorps(store, navigate, env, resultat);
    rendreCroisee();
  } catch (e) {
    const el = document.getElementById('sent-corps');
    if (el) el.innerHTML = `<div class="card-dark rounded-2xl p-6"><p class="text-sm" style="color:${ROUGE}">Données indisponibles pour le moment (${String(e.message || e).slice(0, 90)}). Réessaie dans une minute.</p></div>`;
  }
}

async function chargerDonneesEnv(env) {
  if (!_macro) _macro = await chargerMacro('2004-01-01');
  if (_donnees[env]) return _donnees[env];
  const prog = (txt) => { const el = document.getElementById('sent-progression'); if (el) el.textContent = txt; };
  const { series, noms } = await ENV[env].charger(prog);
  const refCle = ENV[env].socle[0].cle;
  _donnees[env] = { series, noms, derniereDate: series[refCle].dates[series[refCle].dates.length - 1] };
  return _donnees[env];
}

async function calculer(store, env) {
  const cfg = ENV[env];
  const etat = etatEnv(store, env);
  const impot = cfg.fiscalite && etat.avecImpot;
  const cle = `${env}|${etat.montant}|${etat.profil}|${impot ? 1 : 0}|${etat.refsPerso.map(r => r.code).join(',')}`;
  if (_resultats[cle]) return _resultats[cle];
  const prog = (txt) => { const el = document.getElementById('sent-progression'); if (el) el.textContent = txt; };
  prog(`Entraînement ${cfg.debutTrain.slice(0, 4)}-${cfg.finTrain.slice(0, 4)}, puis test sur la période jamais vue…`);
  await new Promise(r => setTimeout(r, 30));

  const { series, noms } = _donnees[env];
  const profil = PROFILS[etat.profil];
  const gardeFous = {
    ...cfg.gardeFousBase,
    stopLigne: Math.min(0.5, cfg.gardeFousBase.stopLigne * profil.stopFacteur),
    pauseEnveloppe: Math.min(0.5, cfg.gardeFousBase.pauseEnveloppe * profil.pauseFacteur),
  };
  const socleCles = cfg.socle.map(s => s.cle);
  const paramsBase = {
    socleCles,
    satelliteCles: Object.keys(series).filter(k => !socleCles.includes(k)),
    expositionMax: profil.expositionMax,
    fractions: cfg.fractions,
    regles: { fractions: cfg.fractions, spread: cfg.spread, fiscalite: impot ? cfg.fiscalite : null, tauxPFU: PFU_DEFAUT },
  };
  const wf = walkForward({
    series, noms, macroSeries: _macro, montant: etat.montant, paramsBase, gardeFous,
    debutEntrainement: cfg.debutTrain, finEntrainement: cfg.finTrain, grille: profil.grille(cfg.grille),
  });
  const debutTest = wf.test.courbe[0][0];
  const finTest = wf.test.courbe[wf.test.courbe.length - 1][0];

  const refs = [];
  for (const ref of cfg.refsDefaut) {
    const r = ref.type === 'mix'
      ? referenceMix({ seriesParCle: series, parts: ref.parts, montant: etat.montant, debut: debutTest, fin: finTest, fractions: cfg.fractions })
      : referenceVersementUnique({ serie: series[ref.cle], montant: etat.montant, debut: debutTest, fin: finTest, fractions: cfg.fractions });
    refs.push({ ...ref, ...r });
  }
  for (const rp of etat.refsPerso.slice(0, 3)) {
    try {
      let serie;
      if (/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(rp.code)) {
        const brut = await chargerETF(rp.code, '2015-01-01');
        serie = { dates: brut.map(x => x[0]), c: brut.map(x => x[1]) };
      } else {
        serie = await chargerOHLC(rp.code, cfg.debutTrain);
      }
      const debutDispo = serie.dates[0] > debutTest ? serie.dates[0] : debutTest;
      const r = referenceVersementUnique({ serie, montant: etat.montant, debut: debutDispo, fin: finTest, fractions: cfg.fractions });
      refs.push({ cle: 'perso-' + rp.code, nom: rp.code, type: 'perso', ...r, note: serie.dates[0] > debutTest ? `historique disponible seulement depuis ${serie.dates[0].slice(0, 7)}` : null });
    } catch (e) {
      refs.push({ cle: 'perso-' + rp.code, nom: rp.code, type: 'perso', erreur: String(e.message || e).slice(0, 60) });
    }
  }

  // Valeurs nettes d'impôt « si tout était liquidé à la date de fin »
  const taux = impot ? PFU_DEFAUT : 0;
  for (const r of refs) {
    if (r.erreur) continue;
    r.courbeAffichee = impot ? courbeNetteLiquidation(r.courbe, etat.montant, taux) : r.courbe;
    r.valeurNette = r.courbeAffichee[r.courbeAffichee.length - 1][1];
  }
  const botNet = impot ? (wf.test.valeurFinaleNette ?? wf.test.valeurFinale) : wf.test.valeurFinale;

  const resultat = { wf, refs, debutTest, finTest, montant: etat.montant, env, impot, botNet };
  _resultats[cle] = resultat;

  const refP = refs.find(r => r.cle === cfg.refPrincipaleCle);
  _croisee[env] = {
    bot: botNet, ref: refP ? (refP.valeurNette ?? refP.valeurFinale) : null, refNom: cfg.refPrincipaleNom,
    montant: etat.montant,
  };
  return resultat;
}

// ---------- réglages ----------
function rendreReglages(store, navigate, env) {
  const cfg = ENV[env];
  const etat = etatEnv(store, env);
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
      ${cfg.fiscalite ? `
      <label class="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer">
        <input id="sent-impot" type="checkbox" ${etat.avecImpot ? 'checked' : ''}> Avec impôt
      </label>` : ''}
    </div>
    ${cfg.fiscalite && !etat.avecImpot ? `<div class="mt-2 px-4 py-2 rounded-xl text-xs font-semibold" style="background:rgba(185,160,92,.12);color:#8A702E">Résultats bruts — l'impôt (${Math.round(PFU_DEFAUT * 1000) / 10} %) n'est pas déduit.</div>` : ''}`;

  let timer = null;
  el.querySelector('#sent-montant')?.addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      sauverEnv(store, env, { montant: Math.max(500, Number(e.target.value) || 5000) });
      await recalculerEtRendre(store, navigate, env);
    }, 900);
  });
  el.querySelectorAll('[data-sent-profil]').forEach(b => b.addEventListener('click', async () => {
    sauverEnv(store, env, { profil: b.dataset.sentProfil });
    rendreReglages(store, navigate, env);
    await recalculerEtRendre(store, navigate, env);
  }));
  el.querySelector('#sent-impot')?.addEventListener('change', async (e) => {
    sauverEnv(store, env, { avecImpot: e.target.checked });
    rendreReglages(store, navigate, env);
    await recalculerEtRendre(store, navigate, env);
  });
}

async function recalculerEtRendre(store, navigate, env) {
  const corps = document.getElementById('sent-corps');
  if (corps) corps.innerHTML = `<div class="card-dark rounded-2xl p-6 text-center"><div class="inline-block w-5 h-5 border-2 border-t-transparent rounded-full animate-spin mb-2" style="border-color:${OR};border-top-color:transparent"></div><p id="sent-progression" class="text-gray-500 text-sm">Recalcul en cours…</p></div>`;
  try {
    const resultat = await calculer(store, env);
    rendreCorps(store, navigate, env, resultat);
    rendreCroisee();
  } catch (e) {
    if (corps) corps.innerHTML = `<div class="card-dark rounded-2xl p-6"><p class="text-sm" style="color:${ROUGE}">Erreur de calcul : ${String(e.message || e).slice(0, 90)}</p></div>`;
  }
}

// ---------- vue croisée ----------
function rendreCroisee() {
  const el = document.getElementById('sent-croisee');
  if (!el) return;
  const envs = ['pea', 'cto', 'crypto'];
  if (!envs.some(e => _croisee[e])) { el.innerHTML = ''; return; }
  el.innerHTML = `
    <div class="card-dark rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5">
      <span class="text-[10px] uppercase tracking-widest font-bold text-gray-500">Vue croisée</span>
      ${envs.map(e => {
        const c = _croisee[e];
        if (!c) return `<span class="text-[11px] text-gray-600">${ENV[e].label} : ouvre l'onglet pour calculer</span>`;
        const feu = c.bot > c.ref * 1.02 ? VERT : c.bot > c.ref * 0.98 ? OR : ROUGE;
        return `<span class="text-[11px] text-gray-400 flex items-center gap-1.5"><span class="w-2 h-2 rounded-full" style="background:${feu}"></span><b class="text-gray-300">${ENV[e].label}</b> ${fmt0(c.bot)} <span class="text-gray-600">vs ${c.refNom} ${fmt0(c.ref)}</span></span>`;
      }).join('')}
      <span class="text-[10px] text-gray-600">— même capital, net de frais${Object.values(_croisee).some(c => c) ? ' et d\'impôt le cas échéant' : ''}</span>
    </div>`;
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

function rendreCorps(store, navigate, env, resultat) {
  const el = document.getElementById('sent-corps');
  if (!el || !resultat) return;
  const cfg = ENV[env];
  const { wf, refs, debutTest, montant, impot, botNet } = resultat;
  const t = wf.test;
  const refP = refs.find(r => r.cle === cfg.refPrincipaleCle);
  const refPVal = refP.valeurNette ?? refP.valeurFinale;

  const ratio = botNet / refPVal;
  const feu = ratio > 1.02 ? [VERT, `bat ${cfg.refPrincipaleNom}`] : ratio > 0.98 ? [OR, `fait à peu près comme ${cfg.refPrincipaleNom}`] : [ROUGE, `fait moins bien que ${cfg.refPrincipaleNom}`];
  const ansSent = rendementsAnnuels(t.courbe);
  const ansRef = rendementsAnnuels(refP.courbe);
  const annees = Object.keys(ansSent).filter(a => a in ansRef);
  const gagnees = annees.filter(a => ansSent[a] > ansRef[a]).length;
  const anneeDebut = debutTest.slice(0, 4);

  el.innerHTML = `
    <div class="space-y-4">
      ${t.alerte ? `<div class="flex items-start gap-2 px-4 py-3 rounded-xl text-xs" style="background:rgba(185,160,92,.12);color:#8A702E"><span class="font-bold">⚠</span><span>${t.alerte}</span></div>` : ''}

      <div class="card-dark rounded-2xl p-5">
        <div class="flex items-center gap-3 mb-2">
          <span class="w-3.5 h-3.5 rounded-full flex-shrink-0" style="background:${feu[0]};box-shadow:0 0 0 4px ${feu[0]}22"></span>
          <p class="text-[11px] uppercase tracking-widest font-bold text-gray-500">Verdict — ${feu[1]}</p>
        </div>
        <p class="text-sm text-gray-300 leading-relaxed">${fmt0(montant)} placés début ${anneeDebut} seraient devenus <b style="color:${OR};font-family:Fraunces,serif;font-size:1.1em">${fmt0(botNet)}</b> avec Sentinelle IA, contre <b>${fmt0(refPVal)}</b> avec ${cfg.refPrincipaleNom}${impot ? ' <span class="text-gray-500 text-xs">(tous les deux nets d\'impôt si tout était vendu aujourd\'hui)</span>' : ''}.</p>
        <div class="grid grid-cols-3 gap-3 mt-4">
          <div><p class="text-[10px] uppercase tracking-wider text-gray-500">Gain</p><p class="text-base font-bold tabular-nums" style="color:${botNet >= montant ? VERT : ROUGE}">${botNet >= montant ? '+' : '−'}${fmt0(Math.abs(botNet - montant))}</p></div>
          <div><p class="text-[10px] uppercase tracking-wider text-gray-500">Pire baisse</p><p class="text-base font-bold tabular-nums text-gray-200">${pct0(t.pireBaisse)} <span class="text-[10px] font-normal text-gray-500">(réf : ${pct0(refP.pireBaisse)})</span></p></div>
          <div><p class="text-[10px] uppercase tracking-wider text-gray-500">Régularité</p><p class="text-base font-bold tabular-nums text-gray-200">${gagnees} année${gagnees > 1 ? 's' : ''} sur ${annees.length} <span class="text-[10px] font-normal text-gray-500">devant la réf.</span></p></div>
        </div>
        ${impot && t.impotsPayes > 0 ? `<p class="text-[10px] text-gray-600 mt-2">Dont ${fmt0(t.impotsPayes)} d'impôt déjà payés en cours de route par Sentinelle, et ${fmt0(t.impotLiquidation || 0)} d'impôt restant si tout était vendu aujourd'hui.</p>` : ''}
      </div>

      <div class="card-dark rounded-2xl p-4">
        <div style="height:260px"><canvas id="sent-chart"></canvas></div>
        <div id="sent-legende" class="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2"></div>
        ${refs.filter(r => r.note).map(r => `<p class="text-[10px] text-gray-500 mt-1">${r.nom} : ${r.note}</p>`).join('')}
        ${refs.filter(r => r.erreur).map(r => `<p class="text-[10px] mt-1" style="color:${ROUGE}">${r.nom} : introuvable (${r.erreur})</p>`).join('')}
        <p class="text-[10px] text-gray-600 mt-2">Entraîné sur ${cfg.debutTrain.slice(0, 4)}-${cfg.finTrain.slice(0, 4)}, évalué sur ${anneeDebut}-aujourd'hui (période jamais vue). ${impot ? 'Références affichées nettes d\'impôt « si tout était vendu ce jour-là » ; la courbe Sentinelle montre le capital réel, impôts annuels déjà payés. ' : ''}${cfg.noteUnivers}</p>
      </div>

      <div class="card-dark rounded-2xl p-5">
        <p class="text-[11px] uppercase tracking-widest font-bold text-gray-500 mb-3">Ce que Sentinelle a fait</p>
        <div id="sent-journal" class="space-y-2"></div>
        <button id="sent-journal-plus" class="text-xs mt-3 font-semibold transition hover:opacity-75" style="color:#8A702E">Voir plus</button>
      </div>

      <div class="card-dark rounded-2xl p-5">
        <div class="flex items-center justify-between flex-wrap gap-2 mb-3">
          <p class="text-[11px] uppercase tracking-widest font-bold text-gray-500">Ordres du jour</p>
          <span class="text-[10px] px-2 py-0.5 rounded-full font-bold" style="background:rgba(143,58,68,.1);color:${ROUGE}">Simulation — aucun ordre réel</span>
        </div>
        <div id="sent-ordres" class="space-y-2"></div>
      </div>

      <div class="card-dark rounded-2xl p-5">
        <p class="text-[11px] uppercase tracking-widest font-bold text-gray-500 mb-2">Prêt pour le réel ?</p>
        <div class="space-y-1 text-sm text-gray-400">
          <p>☐ Au moins 6 mois de simulation en direct <span class="text-gray-600 text-xs">(elle démarre au Lot 5 — 0 mois pour l'instant)</span></p>
          <p>${ratio > 1 ? '🟡' : '☐'} Bat sa référence principale (${cfg.refPrincipaleNom}) net de frais et d'impôt <span class="text-gray-600 text-xs">(${ratio > 1 ? 'oui en backtest — à confirmer en direct' : 'non en backtest'})</span></p>
          <p>${t.pireBaisse >= refP.pireBaisse ? '🟡' : '☐'} Pire chute pas plus forte que la référence <span class="text-gray-600 text-xs">(${pct0(t.pireBaisse)} contre ${pct0(refP.pireBaisse)})</span></p>
        </div>
        <p class="text-[11px] text-gray-600 mt-2">Même « candidate au réel », Sentinelle IA ne fait qu'afficher : c'est toujours toi qui décides et qui saisis les ordres.</p>
      </div>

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

      <p class="text-[10px] text-gray-600 text-right">Données à jour du ${dateFr(_donnees[env].derniereDate)} (cours de clôture — pas de temps réel, la stratégie n'en a pas besoin).</p>
    </div>`;

  dessinerChart(env, refs, t, impot, montant);
  rendreJournal(env, t);
  rendreOrdres(env, t);
  rendreCrises(env, wf, refs, montant);
  rendreFrise(env, t);
  brancherAjoutReference(store, navigate, env);
}

// ---------- graphique ----------
function dessinerChart(env, refs, test, impot, montant) {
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
  const COULEURS_REFS = { mix: MARINE, sp500: ARDOISE, stoxx: GRISC, em: '#7C94B5', world: MARINE, sp500c: ARDOISE, nasdaq: '#7C94B5', btc: MARINE, eth: ARDOISE, '5050': '#7C94B5' };
  const coulPerso = [TERRE, '#2B6B7A', '#8A702E'];
  let iPerso = 0;
  const cfg = ENV[env];
  const datasets = [
    { label: 'Sentinelle IA', data: echant(test.courbe).map(([, v]) => v), borderColor: OR, backgroundColor: OR, borderWidth: 2.2, pointRadius: 0, tension: 0.15 },
    ...refs.filter(r => !r.erreur).map(r => ({
      label: r.nom, data: surLabels(r.courbeAffichee || r.courbe),
      borderColor: r.type === 'perso' ? coulPerso[iPerso++ % 3] : (COULEURS_REFS[r.cle] || GRISC),
      borderWidth: r.cle === cfg.refPrincipaleCle ? 1.8 : 1.2, pointRadius: 0, tension: 0.15, borderDash: r.cle === cfg.refPrincipaleCle ? [] : [4, 3],
    })),
  ];
  _chart = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label} : ${Math.round(c.parsed.y).toLocaleString('fr-FR')} €` } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#9AA0AA', font: { size: 9 }, maxTicksLimit: 7, maxRotation: 0, callback: function (v) { const d = this.getLabelForValue(v); return d ? d.slice(0, 4) : ''; }, autoSkip: true } },
        y: { grid: { color: 'rgba(173,170,161,.25)' }, ticks: { color: '#9AA0AA', font: { size: 9 }, callback: v => (v / 1000).toLocaleString('fr-FR') + ' k€' } },
      },
    },
  });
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

function brancherAjoutReference(store, navigate, env) {
  document.getElementById('sent-ajout-ref')?.addEventListener('click', () => {
    const etat = etatEnv(store, env);
    if (etat.refsPerso.length >= 3) {
      openModal('Références personnalisées', `
        <p class="text-sm text-gray-300 mb-3">3 références maximum pour garder le graphique lisible. Retire-en une :</p>
        ${etat.refsPerso.map((r, i) => `<button data-sent-ref-del="${i}" class="block w-full text-left px-3 py-2 rounded-lg mb-1 text-sm text-gray-300 hover:bg-dark-600/40 transition">✕ ${r.code}</button>`).join('')}
      `, null);
      document.querySelectorAll('[data-sent-ref-del]').forEach(b => b.addEventListener('click', async () => {
        const refs = [...etat.refsPerso];
        refs.splice(Number(b.dataset.sentRefDel), 1);
        sauverEnv(store, env, { refsPerso: refs });
        document.getElementById('modal-cancel')?.click();
        await recalculerEtRendre(store, navigate, env);
      }));
      return;
    }
    const exemples = { pea: 'FR0011550185 ou AI.PA', cto: 'IE00B4L5Y983 ou NVDA', crypto: 'SOL-EUR ou BNB-EUR' };
    promptModal('Ajouter une référence', '', async (val) => {
      const code = String(val || '').trim().toUpperCase();
      if (!code) return;
      sauverEnv(store, env, { refsPerso: [...etat.refsPerso, { code }] });
      await recalculerEtRendre(store, navigate, env);
    }, { label: 'ISIN (ETF) ou symbole Yahoo', placeholder: exemples[env] });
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

function qteFmt(q) { return q === Math.round(q) ? q : q.toLocaleString('fr-FR', { maximumFractionDigits: 6 }); }

function rendreJournal(env, test) {
  const el = document.getElementById('sent-journal');
  if (!el) return;
  const lignes = [...test.journal].reverse();
  let visibles = 8;
  const rendre = () => {
    el.innerHTML = lignes.slice(0, visibles).map((j, idx) => {
      const date = new Date(j.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: '2-digit' });
      let phrase, retient = '';
      if (j.type === 'impot') {
        phrase = `Impôt payé sur les gains de l'année : ${fmt0(j.montant)}.`;
      } else if (j.type === 'achat') {
        phrase = `Acheté ${qteFmt(j.qte)} ${j.nom} à ${j.prix.toFixed(2).replace('.', ',')} €.`;
      } else {
        phrase = `Vendu ${qteFmt(j.qte)} ${j.nom} à ${j.prix.toFixed(2).replace('.', ',')} € — ${RAISONS[j.raison] || j.raison}.`;
        const gagne = (j.pv ?? 0) >= 0;
        retient = `<span class="text-[10px]" style="color:${gagne ? VERT : ROUGE}">Ce qu'on retient : ${gagne ? 'gagné' : 'perdu'} ${Math.abs(Math.round(j.pv))} € — ${gagne ? (j.raison === 'objectif' ? "le scénario s'est réalisé." : 'sortie en gain.') : (j.raison === 'stop' ? "le stop a protégé d'une baisse plus forte." : "le scénario ne s'est pas réalisé.")}</span>`;
      }
      return `<div class="flex items-start justify-between gap-3 text-xs border-b border-dark-400/20 pb-1.5">
        <div class="min-w-0"><span class="text-gray-500 tabular-nums">${date}</span> <span class="text-gray-300">— ${phrase}</span>${retient ? '<br>' + retient : ''}</div>
        ${j.type !== 'impot' ? `<button data-sent-pq-j="${idx}" class="flex-shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full transition hover:opacity-80" style="background:rgba(31,58,95,.08);color:${MARINE}">Pourquoi ?</button>` : ''}
      </div>`;
    }).join('') || '<p class="text-xs text-gray-600">Aucune opération sur la période.</p>';
    el.querySelectorAll('[data-sent-pq-j]').forEach(b => b.addEventListener('click', () => bulleJournal(lignes[Number(b.dataset.sentPqJ)])));
  };
  rendre();
  document.getElementById('sent-journal-plus')?.addEventListener('click', () => { visibles += 25; rendre(); });
}

function rendreOrdres(env, test) {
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
    : (o.pourquoi?.macro || '').includes('favorable') ? ['Moyenne', 'les signaux vont dans le bon sens, sans excès']
    : ['Faible', 'le climat économique invite à la prudence'];
  const modal = openModal('Pourquoi cet ordre ?', `
    <div class="space-y-3 text-sm text-gray-300">
      <div><p class="text-[10px] uppercase tracking-wider font-bold text-gray-500 mb-1">Ce qui se passe</p>
        <p class="text-xs leading-relaxed">${lexifie(o.pourquoi?.socle
          ? `Ce support fait partie du socle : son momentum est ${(o.pourquoi?.score ?? 0) > 0 ? 'positif' : 'négatif'} (score ${o.pourquoi?.score ?? '—'}) et le climat économique est « ${o.pourquoi?.macro ?? '—'} » au moment de la décision.`
          : `Ce titre est dans le haut du classement de tendance de l'univers (score ${o.pourquoi?.score ?? '—'}), au-dessus de sa moyenne des 200 jours, avec un climat « ${o.pourquoi?.macro ?? '—'} ».`)}</p></div>
      <div><p class="text-[10px] uppercase tracking-wider font-bold text-gray-500 mb-1">Pourquoi ces prix</p>
        <p class="text-xs leading-relaxed">${lexifie(`Entrée à ${o.limite} € : le dernier cours de clôture, en ordre à cours limité. Stop à ${o.stop} € : ${o.pourquoi?.stopBase || 'garde-fou'} — si ce niveau casse, le scénario est invalidé. Objectif à ${o.objectif} € : ${o.pourquoi?.objectifBase || 'progression type'}.`)}</p></div>
      <div><p class="text-[10px] uppercase tracking-wider font-bold text-gray-500 mb-1">Ce qui ferait changer d'avis</p>
        <p class="text-xs leading-relaxed">${lexifie('Une clôture sous le stop, ou un retournement du classement de tendance au prochain point hebdomadaire.')}</p></div>
      <div><p class="text-[10px] uppercase tracking-wider font-bold text-gray-500 mb-1">Niveau de confiance</p>
        <p class="text-xs leading-relaxed"><b>${conf[0]}</b> — ${conf[1]}.</p></div>
      <p class="text-[10px] text-gray-600">Backtest : bulle générée par gabarits à partir des signaux enregistrés au moment de la décision, sans IA.</p>
    </div>`, null);
  brancherLexique(modal);
}

function bulleJournal(j) {
  const modal = openModal('Pourquoi cette opération ?', `
    <div class="space-y-3 text-sm text-gray-300">
      <p class="text-xs leading-relaxed">${lexifie(j.type === 'achat'
        ? `Le ${dateFr(j.date)}, le moteur a acheté ${qteFmt(j.qte)} ${j.nom} à ${j.prix.toFixed(2).replace('.', ',')} € : le titre était dans le haut du classement de tendance (momentum) et le climat le permettait.`
        : `Le ${dateFr(j.date)}, le moteur a vendu ${qteFmt(j.qte)} ${j.nom} à ${j.prix.toFixed(2).replace('.', ',')} € : ${RAISONS[j.raison] || j.raison}. Résultat : ${(j.pv ?? 0) >= 0 ? 'gain' : 'perte'} de ${Math.abs(Math.round(j.pv ?? 0))} € (frais de 1 € compris).`)}</p>
      <p class="text-[10px] text-gray-600">Backtest : bulle générée par gabarits à partir des faits enregistrés (date, prix, raison), sans IA.</p>
    </div>`, null);
  brancherLexique(modal);
}

// ---------- crises & frise ----------
const CRISES_PAR_ENV = {
  pea: [['Crise de 2008', '2007-10-01', '2009-03-31', 'train'], ['Covid 2020', '2020-02-15', '2020-12-31', 'test'], ['Année 2022', '2022-01-01', '2022-12-31', 'test']],
  cto: [['Crise de 2008', '2007-10-01', '2009-03-31', 'train'], ['Covid 2020', '2020-02-15', '2020-12-31', 'test'], ['Année 2022', '2022-01-01', '2022-12-31', 'test']],
  crypto: [['Hiver crypto 2018', '2018-01-01', '2018-12-31', 'train'], ['Krach de 2022', '2021-11-01', '2022-12-31', 'test']],
};

function rendreCrises(env, wf, refs, montant) {
  const el = document.getElementById('sent-crises');
  if (!el) return;
  const cfg = ENV[env];
  const refP = refs.find(r => r.cle === cfg.refPrincipaleCle);
  const series = _donnees[env].series;
  let refTrain = null;
  try {
    refTrain = cfg.refPrincipaleCle === 'mix'
      ? referenceMix({ seriesParCle: series, parts: REFERENCES_PEA_DEFAUT[0].parts, montant, debut: wf.entrainement.courbe[0][0], fin: wf.entrainement.courbe[wf.entrainement.courbe.length - 1][0] })
      : referenceVersementUnique({ serie: series[cfg.refPrincipaleCle], montant, debut: wf.entrainement.courbe[0][0], fin: wf.entrainement.courbe[wf.entrainement.courbe.length - 1][0], fractions: cfg.fractions });
  } catch (e) { /* historique trop court côté entraînement */ }
  const lignes = [];
  for (const [nom, du, au, periode] of CRISES_PAR_ENV[env] || []) {
    const courbeBot = periode === 'train' ? wf.entrainement.courbe : wf.test.courbe;
    const courbeRef = periode === 'train' ? (refTrain ? refTrain.courbe : null) : refP.courbe;
    const cB = segmentPire(courbeBot, du, au);
    const cR = courbeRef ? segmentPire(courbeRef, du, au) : null;
    if (cB !== null) lignes.push(`${nom} : Sentinelle IA a perdu ${pct0(cB).replace('+', '')} au pire, ${cfg.refPrincipaleNom} ${cR !== null ? pct0(cR).replace('+', '') : '—'}${periode === 'train' ? ' <span class="text-gray-600">(période d\'entraînement)</span>' : ''}.`);
  }
  el.innerHTML = lignes.map(l => `<p>${l}</p>`).join('') || '<p class="text-gray-600">Pas de crise majeure sur la période.</p>';
}

function rendreFrise(env, test) {
  const el = document.getElementById('sent-frise');
  const leg = document.getElementById('sent-frise-legende');
  if (!el || !test.compositions?.length) return;
  const COUL = { monetaire: '#D9D6CE', sp500: MARINE, stoxx: ARDOISE, em: '#7C94B5', actions: OR, world: MARINE, sp500c: ARDOISE, nasdaq: '#7C94B5', btc: MARINE, eth: ARDOISE };
  const NOMS = { monetaire: env === 'crypto' ? 'Cash (€)' : 'Monétaire', sp500: 'S&P 500', stoxx: 'Stoxx 600', em: 'Émergents', actions: 'Actions en direct', world: 'MSCI World', sp500c: 'S&P 500', nasdaq: 'Nasdaq 100', btc: 'Bitcoin', eth: 'Ethereum' };
  const pas = Math.max(1, Math.ceil(test.compositions.length / 48));
  const echant = test.compositions.filter((_, i) => i % pas === 0);
  el.innerHTML = echant.map(c => {
    const segs = Object.entries(c.parts).filter(([, p]) => p > 0.01).sort((a, b) => b[1] - a[1]);
    const titre = `${c.date.slice(0, 7)} : ` + segs.map(([k, p]) => `${NOMS[k] || k} ${Math.round(p * 100)} %`).join(' · ');
    return `<div class="flex-1 flex flex-col-reverse rounded-sm overflow-hidden" style="height:100%" title="${titre}">${segs.map(([k, p]) => `<div style="height:${Math.round(p * 100)}%;background:${COUL[k] || GRISC}"></div>`).join('')}</div>`;
  }).join('');
  const presentes = new Set();
  echant.forEach(c => Object.keys(c.parts).forEach(k => presentes.add(k)));
  if (leg) leg.innerHTML = [...presentes].map(k => `<span class="text-[10px] text-gray-500 flex items-center gap-1"><span class="inline-block w-2.5 h-2.5 rounded-sm" style="background:${COUL[k] || GRISC}"></span>${NOMS[k] || k}</span>`).join('');
}
