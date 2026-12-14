// ============================================================
// SENTINELLE IA — Interface (Lots 2-3 : PEA, CTO, Crypto + vue croisée)
// Simulateur de stratégies. Simulation uniquement : aucun ordre réel.
// ============================================================
import { formatCurrencyEuro as formatCurrency, openModal, promptModal, showToast } from '../utils.js?v=20261215a';
import {
  UNIVERS_PEA_ACTIONS, SOCLE_PEA, REFERENCES_PEA_DEFAUT, UNIVERS_CTO_ACTIONS, SOCLE_CTO, SOCLE_CRYPTO,
  chargerOHLC, chargerETF, chargerSupportSocle, chargerIndiceNetFrais, chargerMacro,
} from '../sentinelle/donnees.js?v=20261215a';
import { GARDE_FOUS_DEFAUT, thermostatMacro as _thermostat, scoreTendance as scoreTendanceExpose, sma as smaExpose } from '../sentinelle/moteur.js?v=20261215a';
import { walkForward, referenceVersementUnique, referenceMix, GRILLE_WALK_FORWARD } from '../sentinelle/backtest.js?v=20261215a';
import { courbeNetteLiquidation, PFU_DEFAUT } from '../sentinelle/fiscalite.js?v=20261215a';
import { UNIVERS_RADAR_PEA, UNIVERS_RADAR_CTO, THEMES_RADAR, scanner, courbePanier } from '../sentinelle/radar.js?v=20261215a';
import { demarrerSimulation, rejouerSimulation, criteresPassageReel, scorerNews } from '../sentinelle/direct.js?v=20261215a';
import { SENT_RELAIS } from '../sentinelle/donnees.js?v=20261215a';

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
  return { montant: 5000, profil: 'equilibre', refsPerso: [], avecImpot: true, chartisme: false, ...(s[env] || {}) };
}
function sauverEnv(store, env, patch) {
  const s = store.get('sentinelle') || {};
  store.set('sentinelle', { ...s, [env]: { ...etatEnv(store, env), ...patch } });
}

function gardeFousPour(cfg, profilId) {
  const p = PROFILS[profilId];
  return {
    ...cfg.gardeFousBase,
    stopLigne: Math.min(0.5, cfg.gardeFousBase.stopLigne * p.stopFacteur),
    pauseEnveloppe: Math.min(0.5, cfg.gardeFousBase.pauseEnveloppe * p.pauseFacteur),
  };
}
function paramsPourEnv(env, etat, impot) {
  const cfg = ENV[env];
  const { series } = _donnees[env];
  const socleCles = cfg.socle.map(x => x.cle);
  return {
    socleCles,
    satelliteCles: Object.keys(series).filter(k => !socleCles.includes(k)),
    fractions: cfg.fractions,
    chartisme: env !== 'crypto' && etat.chartisme,
    regles: { fractions: cfg.fractions, spread: cfg.spread, fiscalite: impot ? cfg.fiscalite : null, tauxPFU: PFU_DEFAUT },
  };
}
function etatDirect(store, env) {
  const s = store.get('sentinelle') || {};
  return (s.direct || {})[env] || { simulations: [] };
}
function sauverDirect(store, env, d) {
  const s = store.get('sentinelle') || {};
  store.set('sentinelle', { ...s, direct: { ...(s.direct || {}), [env]: d } });
}

const fmt0 = (v) => Math.round(v).toLocaleString('fr-FR').replace(/[  ]/g, ' ') + ' €';
const pct0 = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)} %`;
const dateFr = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// ---------- render ----------
export function render(store) {
  const tab = store.get('_sentTab') || 'conseils';
  const tabs = [['conseils', 'Conseils'], ['pea', 'PEA'], ['cto', 'CTO'], ['crypto', 'Crypto'], ['radar', 'Radar']];
  return `
    <div class="space-y-5">
      <style>
        #page-sentinelle button:focus-visible, #page-sentinelle input:focus-visible, #page-sentinelle summary:focus-visible { outline: 2px solid #947A36; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) { #page-sentinelle .animate-pulse, #page-sentinelle .animate-spin { animation: none; } }
      </style>
      <div id="page-sentinelle" class="space-y-5">
      <div>
        <h2 class="text-xl sm:text-2xl font-bold text-gray-100 flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl flex items-center justify-center" style="background:rgba(185,160,92,.16)">
            <svg class="w-5 h-5" style="color:#947A36" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.8" fill="currentColor"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21"/></svg>
          </div>
          Sentinelle IA
        </h2>
        <p class="text-gray-500 text-sm mt-1">Simulateur de stratégies — <span class="font-semibold" style="color:#8A702E">simulation uniquement, aucun ordre réel</span></p>
      </div>

      <div class="flex gap-2 flex-wrap" role="tablist" aria-label="Enveloppes simulées">
        ${tabs.map(([id, lbl]) => `<button data-sent-tab="${id}" role="tab" aria-selected="${tab === id}" class="px-5 py-2 rounded-full text-sm font-bold transition ${tab === id ? 'text-white shadow-sm' : 'hover:opacity-80'}" style="${tab === id ? `background:${MARINE}` : 'background:rgba(85,94,107,.14);color:#39414C'}">${lbl}</button>`).join('')}
      </div>

      <div id="sent-croisee"></div>
      <div id="sent-contenu">${ENV[tab] ? squelette() : tab === 'conseils' ? squeletteConseils() : placeholderRadar()}</div>
      </div>
    </div>`;
}

function placeholderRadar() {
  return `
    <div class="space-y-4">
      <div id="sent-radar-corps">
        <div class="card-dark rounded-2xl p-8 text-center">
          <div class="inline-block w-6 h-6 border-2 border-t-transparent rounded-full animate-spin mb-3" style="border-color:#B9A05C;border-top-color:transparent"></div>
          <p id="sent-progression" class="text-gray-400 text-sm">Scan des valeurs moyennes (Europe + US)…</p>
        </div>
      </div>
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
  const tab = store.get('_sentTab') || 'conseils';
  if (ENV[tab]) montageEnv(store, navigate, tab);
  else if (tab === 'radar') montageRadar(store, navigate);
  else if (tab === 'conseils') montageConseils(store, navigate);
}

// ============================================================
// CONSEILS — le génie braqué sur TES vraies lignes
// Règles mécaniques, sourcées et auditables (les mêmes couches que
// le laboratoire), appliquées au portefeuille réel de Performance.
// Suggestion pédagogique ≠ conseil en investissement : rien n'est exécuté.
// ============================================================
function squeletteConseils() {
  return `
    <div id="sent-conseils-corps">
      <div class="card-dark rounded-2xl p-8 text-center">
        <div class="inline-block w-6 h-6 border-2 border-t-transparent rounded-full animate-spin mb-3" style="border-color:#B9A05C;border-top-color:transparent"></div>
        <p id="sent-progression" class="text-gray-400 text-sm">Analyse de tes lignes et du climat de marché…</p>
      </div>
    </div>`;
}

// Tes supports réels → la série de marché qui les représente
const SUPPORTS_CONSEILS = {
  'FR0011550185': { cle: 'sp500', nom: 'S&P 500' },
  'FR0011550193': { cle: 'stoxx', nom: 'Stoxx 600' },
  'FR0013412020': { cle: 'em', nom: 'Émergents' },
  'IE00B53SZB19': { cle: 'nasdaq', nom: 'Nasdaq 100' },
  'IE00BK5BQT80': { cle: 'world', nom: 'MSCI World' },
  'cg:bitcoin': { cle: 'btc', nom: 'Bitcoin' },
};

async function montageConseils(store, navigate) {
  try {
    if (!_macro) _macro = await chargerMacro('2004-01-01');
    if (!_donnees.conseils) {
      const series = {};
      const [socles, world, nasdaq, btc] = await Promise.all([
        Promise.all(SOCLE_PEA.map(x => chargerSupportSocle(x, '2015-01-01'))),
        chargerOHLC('IWDA.AS', '2015-01-01').catch(() => null),
        chargerIndiceNetFrais(SOCLE_CTO[2], '2015-01-01').catch(() => null),
        chargerOHLC('BTC-EUR', '2015-01-01').catch(() => null),
      ]);
      for (const x of socles) series[x.cle] = x;
      if (world) series.world = world;
      if (nasdaq) series.nasdaq = nasdaq;
      if (btc) series.btc = btc;
      _donnees.conseils = { series, derniereDate: series.sp500.dates[series.sp500.dates.length - 1] };
    }
    rendreConseils(store, navigate);
  } catch (e) {
    const el = document.getElementById('sent-conseils-corps');
    if (el) el.innerHTML = `<div class="card-dark rounded-2xl p-6"><p class="text-sm" style="color:${ROUGE}">Analyse indisponible (${String(e.message || e).slice(0, 80)}). Réessaie dans une minute.</p></div>`;
  }
}

function lignesReelles(store) {
  // Lignes de Performance, valorisées avec le cache de cours réel d'Horizon
  const lignes = (store.get('perfLive') || {}).lignes || [];
  let cours = {};
  try { cours = JSON.parse(localStorage.getItem('patrimoine-slv-cours') || '{}'); } catch (e) { /* vide */ }
  return lignes
    .filter(l => !l.titulaire || l.titulaire === 'Moi') // les lignes des enfants ne sont pas « tes » lignes
    .map(l => {
      const cle = l.isin ? String(l.isin).toUpperCase() : (l.coinId ? 'cg:' + l.coinId : null);
      const prix = cle && cours[cle] ? cours[cle].prix : null;
      const valeur = prix && l.quantite ? prix * Number(l.quantite) : null;
      return { ...l, cleCours: cle, valeur, support: SUPPORTS_CONSEILS[cle] || null };
    }).filter(l => l.valeur && l.valeur > 1);
}

function rendreConseils(store, navigate) {
  const el = document.getElementById('sent-conseils-corps');
  if (!el || !_donnees.conseils) return;
  const { series, derniereDate } = _donnees.conseils;
  const macro = thermostatMacroExpose(derniereDate);
  const lignes = lignesReelles(store);

  // ── Tendance de chaque support détenu ──
  const tendances = {};
  for (const [, sup] of Object.entries(SUPPORTS_CONSEILS)) {
    const se = series[sup.cle];
    if (!se) continue;
    const i = se.c.length - 1;
    const score = scoreTendanceExpose(se.c, i);
    const mm200 = smaExpose(se.c, i, 200);
    const m3 = i >= 63 ? se.c[i] / se.c[i - 63] - 1 : null;
    tendances[sup.cle] = { score, auDessus: mm200 !== null && se.c[i] > mm200, m3, nom: sup.nom };
  }

  // ── Agrégat par support + suggestions concrètes ──
  const parSupport = {};
  const nomsReels = {};
  let totalMappe = 0;
  for (const l of lignes) {
    if (!l.support) continue;
    parSupport[l.support.cle] = (parSupport[l.support.cle] || 0) + l.valeur;
    if (!nomsReels[l.support.cle]) nomsReels[l.support.cle] = l.nom; // ton libellé, pas le nôtre
    totalMappe += l.valeur;
  }
  for (const [cle, t] of Object.entries(tendances)) if (nomsReels[cle]) t.nom = nomsReels[cle];
  const nonCouverts = lignes.filter(l => !l.support);

  // Cible du moteur sur TES ETF actions (hors BTC) : top tendance positif, pondéré 60/40, modulé par le climat
  const actionsCles = Object.keys(parSupport).filter(k => k !== 'btc');
  const classement = actionsCles.filter(k => tendances[k]?.score !== null).sort((a, b) => tendances[b].score - tendances[a].score);
  const positifs = classement.filter(k => tendances[k].score > 0);
  const totalActions = actionsCles.reduce((sm, k) => sm + parSupport[k], 0);
  const cibles = {};
  if (positifs.length && totalActions > 0) {
    const brut = [0.6, 0.4, 0.25].slice(0, Math.min(2, positifs.length));
    const somme = brut.reduce((x, y) => x + y, 0);
    positifs.slice(0, 2).forEach((k, idx) => { cibles[k] = macro.exposition * brut[idx] / somme; });
  }
  // Générateur de conseils « humains » : on ne vend que sur tendance vraiment
  // négative (plafonné à 25 % de la ligne) ; un simple écart d'allocation se
  // corrige en douceur par les prochains versements DCA — sans vendre.
  const suggestions = [];
  const meilleur = classement[0] ? tendances[classement[0]] : null;
  let surponderesSains = [];
  for (const k of actionsCles) {
    const detenu = parSupport[k];
    const vise = (cibles[k] || 0) * totalActions;
    const delta = vise - detenu;
    const t = tendances[k];
    const negative = t.score !== null && (t.score <= 0 || t.auDessus === false);
    if (negative && detenu > totalActions * 0.05) {
      const montant = Math.min(Math.round(-Math.min(delta, 0) / 50) * 50 || Math.round(detenu * 0.25 / 50) * 50, Math.round(detenu * 0.25 / 50) * 50);
      suggestions.push({ type: 'alleger', cle: k, nom: t.nom, t,
        phrase: `Alléger ${t.nom} d'environ ${fmt0(Math.max(50, montant))} (au plus un quart de la ligne) — sa tendance est négative${t.auDessus === false ? ' et il est passé sous sa moyenne des 200 jours' : ''}. Pas de précipitation : par étapes, et jamais un jour de panique.` });
    } else if (delta < -totalActions * 0.12) {
      surponderesSains.push(t.nom);
    } else if (delta > totalActions * 0.12) {
      suggestions.push({ type: 'renforcer', cle: k, nom: t.nom, t,
        phrase: `Orienter davantage tes prochains DCA vers ${t.nom} — c'est la tendance la plus solide de tes supports en ce moment.` });
    } else {
      suggestions.push({ type: 'conserver', cle: k, nom: t.nom, t, phrase: `Conserver ${t.nom} — rien à changer, le DCA fait son travail.` });
    }
  }
  if (surponderesSains.length && meilleur) {
    suggestions.push({ type: 'renforcer', cle: 'reequilibrage', nom: 'Rééquilibrage',
      phrase: `${surponderesSains.join(' et ')} ${surponderesSains.length > 1 ? 'pèsent' : 'pèse'} plus lourd que la cible du moteur, mais ${surponderesSains.length > 1 ? 'leurs tendances sont saines' : 'sa tendance est saine'} : inutile de vendre. Rééquilibre en douceur en orientant tes prochains versements vers ${meilleur.nom}.` });
  }
  const ordre = { alleger: 0, renforcer: 1, conserver: 2 };
  suggestions.sort((a, b) => ordre[a.type] - ordre[b.type]);

  const picto = { renforcer: ['➕', VERT], alleger: ['➖', ROUGE], conserver: ['✓', ARDOISE] };
  const resume = _croisee.pea ? _croisee.pea : null;
  const radarEtat = etatRadar(store);
  const topRadar = (radarEtat.candidates || []).slice(0, 3);

  el.innerHTML = `
    <div class="space-y-4">
      <!-- Climat du jour -->
      <div class="card-dark rounded-2xl p-5" style="border-left:4px solid ${macro.exposition >= 0.75 ? VERT : macro.exposition >= 0.5 ? OR : ROUGE}">
        <p class="text-xs uppercase tracking-widest font-bold text-gray-400 mb-2">Aujourd'hui — climat ${macro.etat}</p>
        <p class="text-sm text-gray-200 leading-relaxed">${macro.exposition >= 0.75
          ? `Le climat économique est <b>${macro.etat}</b> (taux BCE ${macro.detail}) : <b>continue ton DCA normalement</b>, c'est dans ces périodes qu'il travaille le mieux.`
          : macro.exposition >= 0.5
          ? `Le climat est <b>${macro.etat}</b> (${macro.detail}) : ton DCA reste pertinent, mais ce n'est pas le moment de prendre des risques supplémentaires.`
          : `Le climat est <b>${macro.etat}</b> (${macro.detail}) : si les baisses t'inquiètent, lever le pied est défendable — le monétaire rémunère pendant l'attente. Ton DCA, lui, achètera moins cher.`}</p>
      </div>

      <!-- Suggestions concrètes -->
      <div class="card-dark rounded-2xl p-5">
        <div class="flex items-center justify-between flex-wrap gap-2 mb-3">
          <p class="text-xs uppercase tracking-widest font-bold text-gray-400">Ce que le moteur ferait avec tes lignes</p>
          <span class="text-[10px] px-2 py-0.5 rounded-full font-bold" style="background:rgba(143,58,68,.1);color:${ROUGE}">Suggestion pédagogique — rien n'est exécuté</span>
        </div>
        ${lignes.length === 0 ? `<p class="text-sm text-gray-400">Aucune ligne valorisée trouvée : renseigne tes placements dans <b>Performance</b> et reviens ici.</p>` : `
        <div class="space-y-2">
          ${suggestions.map((sg, i) => `
          <div class="flex items-start gap-3 px-3 py-2.5 rounded-xl" style="background:rgba(31,58,95,.05);border:1px solid rgba(31,58,95,.09)">
            <span class="w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center text-white text-xs font-bold" style="background:${picto[sg.type][1]}" aria-hidden="true">${picto[sg.type][0]}</span>
            <p class="text-sm text-gray-200 leading-relaxed flex-1 min-w-0">${sg.phrase}</p>
            ${sg.t ? `<button data-sent-pq-c="${i}" aria-label="Pourquoi ce conseil sur ${sg.nom} ?" class="flex-shrink-0 text-[11px] font-semibold px-3 py-1.5 rounded-full transition hover:opacity-80" style="background:rgba(31,58,95,.1);color:${MARINE}">Pourquoi ?</button>` : ''}
          </div>`).join('')}
          ${parSupport.btc ? `
          <div class="flex items-start gap-3 px-3 py-2.5 rounded-xl" style="background:rgba(31,58,95,.05);border:1px solid rgba(31,58,95,.09)">
            <span class="w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center text-white text-xs font-bold" style="background:${tendances.btc?.score > 0 ? VERT : ROUGE}" aria-hidden="true">₿</span>
            <p class="text-sm text-gray-200 leading-relaxed">Bitcoin (${fmt0(parSupport.btc)}) : tendance ${tendances.btc?.score > 0 ? 'positive' : 'négative'} sur un an${tendances.btc?.m3 !== null ? `, ${pct0(tendances.btc.m3)} sur 3 mois` : ''}. Le moteur le traite comme un satellite : jamais plus de quelques pour cent du total.</p>
          </div>` : ''}
        </div>
        ${nonCouverts.length ? `<p class="text-xs text-gray-500 mt-2">Hors analyse : ${nonCouverts.map(l => l.nom).join(', ')} (pas encore de série de marché associée).</p>` : ''}
        <p class="text-[11px] text-gray-500 mt-3">Règles mécaniques et vérifiables : tendance (momentum, moyenne 200 jours) de chaque support + climat macro, les mêmes couches que le laboratoire. Pas un conseil en investissement : c'est toujours toi qui décides.</p>`}
      </div>

      <!-- Tes lignes au crible -->
      ${lignes.length ? `
      <div class="card-dark rounded-2xl p-5">
        <p class="text-xs uppercase tracking-widest font-bold text-gray-400 mb-3">Tes supports, au crible</p>
        <div class="space-y-1.5">
          ${Object.entries(parSupport).map(([k, v]) => {
            const t = tendances[k];
            if (!t) return '';
            const sain = t.score > 0 && t.auDessus;
            const etat2 = sain ? ['tendance saine', VERT, '✓'] : t.score > 0 ? ['tendance correcte mais fragile', OR, '≈'] : ['tendance négative', ROUGE, '✕'];
            return `<div class="flex items-center justify-between gap-3 text-sm py-1.5 border-b border-dark-400/15">
              <span class="text-gray-300 flex items-center gap-2"><span class="w-4 h-4 rounded-full flex items-center justify-center text-white text-[9px] font-bold" style="background:${etat2[1]}" aria-hidden="true">${etat2[2]}</span>${t.nom}</span>
              <span class="text-xs text-gray-400 tabular-nums text-right">${fmt0(v)} · ${etat2[0]}${t.m3 !== null ? ` · ${pct0(t.m3)} sur 3 mois` : ''}</span>
            </div>`;
          }).join('')}
        </div>
      </div>` : ''}

      <!-- La leçon du labo + pistes -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div class="card-dark rounded-2xl p-5">
          <p class="text-xs uppercase tracking-widest font-bold text-gray-400 mb-2">La leçon du laboratoire</p>
          <p class="text-sm text-gray-300 leading-relaxed">${resume
            ? (resume.bot >= resume.ref
              ? `Le robot bat ton mix DCA en backtest (${fmt0(resume.bot)} contre ${fmt0(resume.ref)}) — à confirmer en simulation directe avant d'y croire.`
              : `Sur 8 ans de test, le robot ne bat PAS ton DCA (${fmt0(resume.bot)} contre ${fmt0(resume.ref)}). Ce qu'il fait mieux : encaisser les tempêtes. Si les baisses t'empêchent de dormir, regarde le profil Prudent — sinon, ton DCA reste ta meilleure stratégie connue.`)
            : `Ouvre l'onglet PEA pour lancer le comparatif robot contre DCA — la réponse tient en une phrase et un feu tricolore.`}</p>
          <button data-sent-aller="pea" class="text-xs font-semibold mt-2 px-3 py-1.5 rounded-full transition hover:opacity-80" style="background:rgba(31,58,95,.1);color:${MARINE}">Voir le laboratoire →</button>
        </div>
        <div class="card-dark rounded-2xl p-5">
          <p class="text-xs uppercase tracking-widest font-bold text-gray-400 mb-2">Pistes du radar</p>
          ${topRadar.length ? `<div class="space-y-1">${topRadar.map(c => `<p class="text-sm text-gray-300">• ${c.nom} <span class="text-xs text-gray-500">(${THEMES_RADAR[c.cle] || c.enveloppe || ''})</span></p>`).join('')}</div>
          <p class="text-[11px] text-gray-500 mt-1.5">Jamais plus de 10 % du portefeuille sur les pépites, et toujours en plusieurs lignes.</p>`
          : `<p class="text-sm text-gray-400">Ouvre l'onglet Radar pour lancer le scan hebdomadaire des valeurs moyennes à fort élan.</p>`}
          <button data-sent-aller="radar" class="text-xs font-semibold mt-2 px-3 py-1.5 rounded-full transition hover:opacity-80" style="background:rgba(31,58,95,.1);color:${MARINE}">Voir le radar →</button>
        </div>
      </div>

      <div class="px-4 py-3 rounded-xl text-sm leading-relaxed" style="background:rgba(185,160,92,.12);color:#8A702E;border:1px solid rgba(185,160,92,.3)">
        <b>Mode d'emploi :</b> ouvre cette page une fois par semaine. Lis les conseils, clique « Pourquoi ? » quand tu doutes. C'est toi qui décides — Sentinelle ne touche jamais à ton argent.
      </div>
      <p class="text-[11px] text-gray-500 text-right">Données à jour du ${dateFr(derniereDate)}.</p>
    </div>`;

  el.querySelectorAll('[data-sent-aller]').forEach(b => b.addEventListener('click', () => {
    store.set('_sentTab', b.dataset.sentAller);
    navigate('sentinelle');
  }));
  el.querySelectorAll('[data-sent-pq-c]').forEach(b => b.addEventListener('click', () => {
    const sg = suggestions[Number(b.dataset.sentPqC)];
    if (!sg || !sg.t) return;
    const modal = openModal(`Pourquoi ce conseil sur ${sg.nom} ?`, `
      <div class="space-y-3 text-sm text-gray-300">
        <p class="text-xs leading-relaxed">${lexifie(`${sg.nom} : score de tendance ${sg.t.score === null ? 'non mesurable' : Math.round(sg.t.score * 1000) / 1000} (momentum 12 mois + 6 mois + 3 mois), ${sg.t.auDessus ? 'au-dessus' : 'sous'} sa moyenne des 200 jours${sg.t.m3 !== null ? `, ${pct0(sg.t.m3)} sur 3 mois` : ''}. Climat macro : ${macro.etat} (${macro.detail}).`)}</p>
        <p class="text-xs leading-relaxed text-gray-400">${sg.type === 'alleger'
          ? 'Règle appliquée : on ne suggère de vendre que lorsque la tendance est négative, et jamais plus d\'un quart de la ligne d\'un coup.'
          : sg.type === 'renforcer'
          ? 'Règle appliquée : les écarts d\'allocation se corrigent par les prochains versements, pas en vendant — ton DCA fait le travail en quelques mois.'
          : 'Règle appliquée : tendance et allocation dans les clous, on ne touche à rien.'}</p>
        <p class="text-[11px] text-gray-500">Règles mécaniques et chiffres du jour, vérifiables dans le laboratoire. Pas un conseil en investissement.</p>
      </div>`, null);
    brancherLexique(modal);
  }));
}

// Expositions locales des fonctions moteur (importees une seule fois en tete de fichier)
function thermostatMacroExpose(dateISO) {
  const m = _thermostat(_macro, dateISO);
  const depot = (_macro.bceDepot || []).filter(x => x[0] <= dateISO).slice(-2);
  const dir = depot.length === 2 ? (depot[1][1] < depot[0][1] ? 'en baisse' : depot[1][1] > depot[0][1] ? 'en hausse' : 'stables') : 'stables';
  const infl = (_macro.ipch || []).filter(x => x[0] <= dateISO.slice(0, 7)).slice(-1)[0];
  return { ...m, detail: `${dir}, inflation zone euro ${infl ? String(infl[1]).replace('.', ',') + ' %' : 'n.c.'}` };
}

// ============================================================
// RADAR À PÉPITES (Lot 4)
// ============================================================
async function montageRadar(store, navigate) {
  try {
    if (!_macro) _macro = await chargerMacro('2004-01-01');
    if (!_donnees.radar) {
      const prog = (txt) => { const el = document.getElementById('sent-progression'); if (el) el.textContent = txt; };
      const series = {}, noms = {};
      await chargerActions(UNIVERS_RADAR_PEA, series, noms, prog, 'Pépites Europe (PEA)');
      await chargerActions(UNIVERS_RADAR_CTO, series, noms, prog, 'Pépites US/monde (CTO)', 'USD');
      // IPO très récentes (ANT…) : chargerActions exige 1 500 points, on repasse sans ce filtre
      for (const [sym, nom] of UNIVERS_RADAR_CTO) {
        if (series[sym]) continue;
        try { const x = await chargerOHLC(sym, '2004-01-01', 'USD'); if (x.dates.length >= 30) { series[sym] = x; noms[sym] = nom; } } catch (e) { /* introuvable */ }
      }
      prog('Références (S&P 500, Stoxx 600)…');
      const [sp, sx] = await Promise.all([
        chargerSupportSocle(SOCLE_PEA[0], '2004-01-01'),
        chargerSupportSocle(SOCLE_PEA[1], '2004-01-01'),
      ]);
      const refCle = Object.keys(series)[0];
      _donnees.radar = { series, noms, sp500: sp, stoxx: sx, derniereDate: series[refCle].dates[series[refCle].dates.length - 1] };
    }
    rendreRadar(store, navigate);
  } catch (e) {
    const el = document.getElementById('sent-radar-corps');
    if (el) el.innerHTML = `<div class="card-dark rounded-2xl p-6"><p class="text-sm" style="color:${ROUGE}">Radar indisponible (${String(e.message || e).slice(0, 80)}). Réessaie dans une minute.</p></div>`;
  }
}

function etatRadar(store) {
  const s = store.get('sentinelle') || {};
  return { dernierScan: null, candidates: [], signalees: [], ...(s.radar || {}) };
}

function rendreRadar(store, navigate) {
  const el = document.getElementById('sent-radar-corps');
  if (!el || !_donnees.radar) return;
  const { series, noms } = _donnees.radar;
  const idx = {};
  for (const [cle, se] of Object.entries(series)) idx[cle] = se.dates.length - 1;
  let etat = etatRadar(store);

  // Scan hebdomadaire : au plus une fois tous les 6 jours
  const aujourdhui = _donnees.radar.derniereDate;
  if (!etat.dernierScan || (new Date(aujourdhui) - new Date(etat.dernierScan)) / 86400000 >= 6) {
    const candidates = scanner({ series, noms, indexDuJour: (cle) => idx[cle], max: 8 })
      .map(c => ({ ...c, isin: null, enveloppe: UNIVERS_RADAR_PEA.some(([s2]) => s2 === c.cle) ? 'PEA' : 'CTO' }));
    const dejaSignalees = new Set(etat.signalees.map(x => x.cle));
    const nouvelles = candidates.filter(c => !dejaSignalees.has(c.cle))
      .map(c => ({ cle: c.cle, nom: c.nom, date: aujourdhui, prix: Math.round(c.prix * 100) / 100 }));
    etat = { dernierScan: aujourdhui, candidates, signalees: [...etat.signalees, ...nouvelles] };
    const sAll = store.get('sentinelle') || {};
    store.set('sentinelle', { ...sAll, radar: etat });
  }

  // Taux de réussite du radar (toutes les signalées, achetées ou non)
  const suivies = etat.signalees.map(x => {
    const se = series[x.cle];
    const prixActuel = se ? se.c[se.dates.length - 1] : null;
    return { ...x, prixActuel, var: prixActuel ? prixActuel / x.prix - 1 : null };
  }).filter(x => x.prixActuel !== null);
  const montees = suivies.filter(x => x.var > 0).length;

  // Panier pépites : 10 % de l'enveloppe PEA, top 5, depuis 2023
  const montantPEA = etatEnv(store, 'pea').montant;
  const montantPanier = Math.round(montantPEA * 0.10);
  let panier = null, refSP = null, refSX = null;
  try {
    panier = courbePanier({ series, montant: montantPanier, debut: '2023-01-02', fractions: true });
    refSP = referenceVersementUnique({ serie: _donnees.radar.sp500, montant: montantPanier, debut: '2023-01-02', fractions: true });
    refSX = referenceVersementUnique({ serie: _donnees.radar.stoxx, montant: montantPanier, debut: '2023-01-02', fractions: true });
  } catch (e) { /* données insuffisantes */ }

  el.innerHTML = `
    <div class="space-y-4">
      <div class="card-dark rounded-2xl p-5">
        <div class="flex items-center justify-between flex-wrap gap-2 mb-1">
          <p class="text-xs uppercase tracking-widest font-bold text-gray-400">Candidates de la semaine</p>
          <span class="text-[11px] text-gray-500">scan du ${dateFr(etat.dernierScan)}</span>
        </div>
        <p class="text-[11px] text-gray-500 mb-3">Critères mécaniques (élan, moyenne 200 jours, proximité du sommet, choc de publication). Les critères fondamentaux (croissance du chiffre d'affaires, marges, dette) s'activeront avec la clé gratuite « FMP » sur le relais — en attendant, le radar est purement technique et le dit.</p>
        <div class="space-y-2">
          ${etat.candidates.map((c, i) => {
            const theme = THEMES_RADAR[c.cle];
            const phrase = [
              c.m12 !== null ? `élan de ${pct0(c.m12)} sur un an` : null,
              c.distSommet !== null ? `à ${Math.abs(Math.round(c.distSommet * 100))} % de son plus haut` : null,
              c.choc?.gap ? `choc de publication récent (${c.choc.gap > 0 ? '+' : ''}${Math.round(c.choc.gap * 100)} %)` : null,
            ].filter(Boolean).join(', ');
            return `
            <div class="flex items-start justify-between gap-3 px-3 py-2 rounded-xl" style="background:rgba(31,58,95,.05);border:1px solid rgba(31,58,95,.09)">
              <div class="min-w-0">
                <p class="text-xs text-gray-200 font-semibold">${i + 1}. ${c.nom} <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full" style="background:rgba(85,94,107,.12);color:#555E6B">${c.enveloppe}</span>
                ${theme ? `<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full" style="background:rgba(185,160,92,.14);color:#8A702E">${theme}</span>` : ''}
                ${c.histoCourte ? `<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full" style="background:rgba(143,58,68,.1);color:${ROUGE}">historique trop court</span>` : ''}</p>
                <p class="text-xs text-gray-400">${phrase || 'signal technique'}</p>
                ${c.cle === 'ANT' ? `<p class="text-[10.5px] mt-1" style="color:#8A702E">Analyse produite par un modèle d'Anthropic : à prendre avec recul.</p>` : ''}
              </div>
              <button data-sent-pq-r="${i}" aria-label="Pourquoi ${c.nom} ?" class="flex-shrink-0 text-[11px] font-semibold px-3 py-1.5 rounded-full transition hover:opacity-80" style="background:rgba(31,58,95,.1);color:${MARINE}">Pourquoi ?</button>
            </div>`;
          }).join('') || '<p class="text-xs text-gray-600">Aucune candidate ne passe les critères cette semaine.</p>'}
        </div>
      </div>

      ${panier ? `
      <div class="card-dark rounded-2xl p-4">
        <p class="text-xs uppercase tracking-widest font-bold text-gray-400 mb-1">Panier pépites simulé — ${fmt0(montantPanier)} (10 % de ton enveloppe PEA)</p>
        <div style="height:200px"><canvas id="sent-radar-chart"></canvas></div>
        <p class="text-[10px] mt-2" style="color:#8A702E">⚠ Courbe historique SURESTIMÉE : l'univers ne contient que les entreprises encore cotées aujourd'hui (biais du survivant, inévitable en données gratuites). Le radar ne se juge que sur la simulation en direct, à partir de maintenant.</p>
      </div>` : ''}

      <div class="card-dark rounded-2xl p-5">
        <p class="text-xs uppercase tracking-widest font-bold text-gray-400 mb-2">Taux de réussite du radar</p>
        <p class="text-sm text-gray-300">${suivies.length === 0 ? 'Premier scan : le suivi démarre aujourd\'hui.' : `Sur ${suivies.length} entreprise${suivies.length > 1 ? 's' : ''} signalée${suivies.length > 1 ? 's' : ''}, ${montees} ${montees > 1 ? 'ont' : 'a'} monté, ${suivies.length - montees} ${suivies.length - montees > 1 ? 'ont' : 'a'} baissé.`}</p>
        ${suivies.length ? `<div class="mt-2 space-y-1">${suivies.slice(-12).reverse().map(x => `<p class="text-xs text-gray-400">${x.nom} — signalée le ${new Date(x.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${x.prix.toLocaleString('fr-FR')} €, aujourd'hui ${Math.round(x.prixActuel * 100) / 100} € <b style="color:${x.var >= 0 ? VERT : ROUGE}">(${pct0(x.var)})</b></p>`).join('')}</div>` : ''}
        <p class="text-[11px] text-gray-500 mt-2">Chaque signalée est suivie, achetée ou non : c'est le vrai bulletin de notes du radar.</p>
      </div>
    </div>`;

  document.querySelectorAll('[data-sent-pq-r]').forEach(b => b.addEventListener('click', () => bulleRadar(etat.candidates[Number(b.dataset.sentPqR)])));

  // Graphe panier vs indices
  if (panier && typeof Chart !== 'undefined') {
    const canvas = document.getElementById('sent-radar-chart');
    if (canvas) {
      if (_chart) { _chart.destroy(); _chart = null; }
      const pas = Math.max(1, Math.floor(panier.courbe.length / 300));
      const ech = (c) => c.filter((_, i) => i % pas === 0 || i === c.length - 1);
      const labels = ech(panier.courbe).map(([d]) => d);
      const sur = (c) => { const m = new Map(c.map(([d, v]) => [d, v])); let der = null; return labels.map(d => { const v = m.get(d); if (v !== undefined) der = v; return der; }); };
      _chart = new Chart(canvas, {
        type: 'line',
        data: { labels, datasets: [
          { label: 'Panier pépites', data: ech(panier.courbe).map(([, v]) => v), borderColor: OR, borderWidth: 2, pointRadius: 0, tension: 0.15 },
          { label: 'S&P 500', data: sur(refSP.courbe), borderColor: ARDOISE, borderWidth: 1.2, borderDash: [4, 3], pointRadius: 0, tension: 0.15 },
          { label: 'Stoxx 600', data: sur(refSX.courbe), borderColor: GRISC, borderWidth: 1.2, borderDash: [4, 3], pointRadius: 0, tension: 0.15 },
        ] },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
          plugins: { legend: { labels: { color: '#555E6B', font: { size: 10 }, boxWidth: 14 } }, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label} : ${Math.round(c.parsed.y).toLocaleString('fr-FR')} €` } } },
          scales: { x: { grid: { display: false }, ticks: { color: '#9AA0AA', font: { size: 9 }, maxTicksLimit: 6, maxRotation: 0, callback: function (v) { const d = this.getLabelForValue(v); return d ? d.slice(0, 7) : ''; } } },
            y: { grid: { color: 'rgba(173,170,161,.25)' }, ticks: { color: '#9AA0AA', font: { size: 9 }, callback: v => Math.round(v).toLocaleString('fr-FR') + ' €' } } } },
      });
    }
  }
}

function bulleRadar(c) {
  if (!c) return;
  const modal = openModal(`Pourquoi ${c.nom} ?`, `
    <div class="space-y-3 text-sm text-gray-300">
      <div><p class="text-[11px] uppercase tracking-wider font-bold text-gray-400 mb-1">Ce qui se passe</p>
        <p class="text-xs leading-relaxed">${lexifie([
          c.m12 !== null ? `Le cours a gagné ${pct0(c.m12)} sur un an (momentum), hors dernier mois.` : 'Introduction récente : pas encore un an d\'historique.',
          c.auDessusMM200 === true ? 'Il est au-dessus de sa moyenne des 200 jours : tendance de fond positive.' : c.auDessusMM200 === false ? 'Il est sous sa moyenne des 200 jours.' : '',
          c.distSommet !== null ? `Il se tient à ${Math.abs(Math.round(c.distSommet * 100))} % de son plus haut sur 52 semaines.` : '',
          c.choc?.gap ? `Dernier choc de publication : ${c.choc.gap > 0 ? '+' : ''}${Math.round(c.choc.gap * 100)} % à l'ouverture, il y a ${c.choc.age} séances.` : '',
        ].filter(Boolean).join(' '))}</p></div>
      <div><p class="text-[11px] uppercase tracking-wider font-bold text-gray-400 mb-1">Le risque principal</p>
        <p class="text-xs leading-relaxed">${c.histoCourte
          ? 'Historique trop court : impossible de savoir comment ce titre traverse une vraie tempête. Position réduite ou abstention recommandée.'
          : 'Une valeur moyenne bouge plus fort qu\'un grand indice, dans les deux sens : la règle d\'or des pépites est la diversification — la plupart ne deviendront jamais des Nvidia, quelques-unes font l\'essentiel du résultat.'}</p></div>
      ${c.cle === 'ANT' ? `<p class="text-[10px]" style="color:#8A702E">Analyse produite par un modèle d'Anthropic : à prendre avec recul.</p>` : ''}
      <p class="text-[11px] text-gray-500">Radar : critères mécaniques et chiffres enregistrés au moment du scan, sans IA.</p>
    </div>`, null);
  brancherLexique(modal);
}

async function montageEnv(store, navigate, env) {
  rendreReglages(store, navigate, env);
  try {
    await chargerDonneesEnv(env);
    const resultat = await calculer(store, env);
    const direct = calculerDirect(store, env);
    rendreCorps(store, navigate, env, resultat, direct);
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
  const cle = `${env}|${etat.montant}|${etat.profil}|${impot ? 1 : 0}|${etat.chartisme ? 1 : 0}|${etat.refsPerso.map(r => r.code).join(',')}`;
  if (_resultats[cle]) return _resultats[cle];
  const prog = (txt) => { const el = document.getElementById('sent-progression'); if (el) el.textContent = txt; };
  prog(`Entraînement ${cfg.debutTrain.slice(0, 4)}-${cfg.finTrain.slice(0, 4)}, puis test sur la période jamais vue…`);
  await new Promise(r => setTimeout(r, 30));

  const { series, noms } = _donnees[env];
  const profil = PROFILS[etat.profil];
  const gardeFous = gardeFousPour(cfg, etat.profil);
  const paramsBase = { ...paramsPourEnv(env, etat, impot), expositionMax: profil.expositionMax };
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

// ---------- simulation en direct ----------
function calculerDirect(store, env) {
  const d = etatDirect(store, env);
  const sim = d.simulations.find(x => x.active);
  if (!sim) return { sim: null, anciennes: d.simulations.filter(x => !x.active) };
  const cfg = ENV[env];
  const etat = etatEnv(store, env);
  const impot = cfg.fiscalite && etat.avecImpot;
  const { series, noms } = _donnees[env];
  const base = paramsPourEnv(env, etat, impot);
  const replays = {};
  for (const pid of Object.keys(PROFILS)) {
    try {
      replays[pid] = rejouerSimulation({ sim, profilId: pid, series, noms, macroSeries: _macro, paramsBase: base, gardeFous: gardeFousPour(cfg, pid), expositionMax: PROFILS[pid].expositionMax });
    } catch (e) { replays[pid] = null; }
  }
  // Référence principale depuis l'ancrage, nette d'impôt le cas échéant
  let refDepuis;
  try {
    refDepuis = cfg.refsDefaut.find(r => r.cle === cfg.refPrincipaleCle)?.type === 'mix'
      ? referenceMix({ seriesParCle: series, parts: cfg.refsDefaut.find(r => r.cle === cfg.refPrincipaleCle).parts, montant: sim.montant, debut: sim.ancrage, fractions: cfg.fractions })
      : referenceVersementUnique({ serie: series[cfg.refPrincipaleCle], montant: sim.montant, debut: sim.ancrage, fractions: cfg.fractions });
  } catch (e) { refDepuis = null; }
  const courbeRef = refDepuis ? (impot ? courbeNetteLiquidation(refDepuis.courbe, sim.montant, PFU_DEFAUT) : refDepuis.courbe) : null;
  const criteres = {};
  for (const pid of Object.keys(replays)) {
    if (replays[pid] && courbeRef) {
      criteres[pid] = criteresPassageReel({ replay: replays[pid], refCourbe: courbeRef, refPire: refDepuis.pireBaisse, ancrage: sim.ancrage, derniereDate: _donnees[env].derniereDate });
    }
  }
  return { sim, replays, criteres, courbeRef, anciennes: d.simulations.filter(x => !x.active) };
}

function demarrerDirect(store, env) {
  const cfg = ENV[env];
  const etat = etatEnv(store, env);
  const impot = cfg.fiscalite && etat.avecImpot;
  const { series, noms } = _donnees[env];
  const grilles = {}, gardeFousParProfil = {};
  for (const [pid, p] of Object.entries(PROFILS)) { grilles[pid] = p.grille(cfg.grille); gardeFousParProfil[pid] = gardeFousPour(cfg, pid); }
  const sim = demarrerSimulation({
    series, noms, macroSeries: _macro, montant: etat.montant, env,
    profils: PROFILS, grilles, gardeFousParProfil,
    paramsBase: paramsPourEnv(env, etat, impot),
    debutTrain: cfg.debutTrain, finTrain: cfg.finTrain,
    derniereDate: _donnees[env].derniereDate,
  });
  const d = etatDirect(store, env);
  const fin = _donnees[env].derniereDate;
  sauverDirect(store, env, { simulations: [...d.simulations.map(x => ({ ...x, active: false, fin: x.fin || fin })), sim] });
}

let _newsCacheDirect = null;
async function chargerNewsScore(nomsActifs) {
  if (_newsCacheDirect && Date.now() - _newsCacheDirect.ts < 30 * 60 * 1000) return scorerNews(_newsCacheDirect.items, nomsActifs);
  const r = await fetch(SENT_RELAIS + '/api/news');
  const j = await r.json();
  if (!j.items) throw new Error('actus indisponibles');
  _newsCacheDirect = { ts: Date.now(), items: j.items };
  return scorerNews(j.items, nomsActifs);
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
      ${env !== 'crypto' ? `
      <label class="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer" title="Détection mécanique : double creux en W, double sommet, cassures — testable en backtest">
        <input id="sent-chartisme" type="checkbox" ${etat.chartisme ? 'checked' : ''}> Figures chartistes
      </label>` : ''}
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
  el.querySelector('#sent-chartisme')?.addEventListener('change', async (e) => {
    sauverEnv(store, env, { chartisme: e.target.checked });
    await recalculerEtRendre(store, navigate, env);
  });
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
    const direct = calculerDirect(store, env);
    rendreCorps(store, navigate, env, resultat, direct);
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
        if (!c) return `<span class="text-xs text-gray-500">${ENV[e].label} : ouvre l'onglet pour calculer</span>`;
        const gagne = c.bot > c.ref * 1.02, egal = !gagne && c.bot > c.ref * 0.98;
        const feu = gagne ? VERT : egal ? OR : ROUGE;
        return `<span class="text-xs text-gray-400 flex items-center gap-1.5"><span class="w-4 h-4 rounded-full flex items-center justify-center text-white text-[9px] font-bold" style="background:${feu}" aria-hidden="true">${gagne ? '✓' : egal ? '≈' : '✕'}</span><b class="text-gray-200">${ENV[e].label}</b> <span class="tabular-nums">${fmt0(c.bot)}</span> <span class="text-gray-500">vs ${c.refNom} ${fmt0(c.ref)}</span></span>`;
      }).join('')}
      <span class="text-[11px] text-gray-500">— même capital, net de frais et d'impôt le cas échéant</span>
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

function rendreCorps(store, navigate, env, resultat, direct) {
  const el = document.getElementById('sent-corps');
  if (!el || !resultat) return;
  const cfg = ENV[env];
  const { wf, refs, debutTest, montant, impot, botNet } = resultat;
  const t = wf.test;
  const etatC = etatEnv(store, env);
  const replayActif = direct?.sim ? direct.replays[etatC.profil] : null;
  const critActif = direct?.sim ? direct.criteres?.[etatC.profil] : null;
  const refP = refs.find(r => r.cle === cfg.refPrincipaleCle);
  const refPVal = refP.valeurNette ?? refP.valeurFinale;

  const ratio = botNet / refPVal;
  const feu = ratio > 1.02 ? [VERT, `bat ${cfg.refPrincipaleNom}`, '✓'] : ratio > 0.98 ? [OR, `fait à peu près comme ${cfg.refPrincipaleNom}`, '≈'] : [ROUGE, `fait moins bien que ${cfg.refPrincipaleNom}`, '✕'];
  const ansSent = rendementsAnnuels(t.courbe);
  const ansRef = rendementsAnnuels(refP.courbe);
  const annees = Object.keys(ansSent).filter(a => a in ansRef);
  const gagnees = annees.filter(a => ansSent[a] > ansRef[a]).length;
  const anneeDebut = debutTest.slice(0, 4);

  el.innerHTML = `
    <div class="space-y-4">
      ${t.alerte ? `<div class="flex items-start gap-2.5 px-4 py-3 rounded-xl text-sm leading-relaxed" style="background:rgba(185,160,92,.14);color:#8A702E;border:1px solid rgba(185,160,92,.3)"><span class="font-bold" aria-hidden="true">⚠</span><span>${t.alerte}</span></div>` : ''}

      <div class="card-dark rounded-2xl p-5 sm:p-6" style="border-left:4px solid ${feu[0]}">
        <div class="flex items-center gap-2.5 mb-3">
          <span class="w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center text-white text-[13px] font-bold" style="background:${feu[0]}" aria-hidden="true">${feu[2]}</span>
          <p class="text-xs uppercase tracking-widest font-bold" style="color:${feu[0]}">Verdict — ${feu[1]}</p>
        </div>
        <p class="text-base text-gray-200 leading-relaxed">${fmt0(montant)} placés début ${anneeDebut} seraient devenus <b style="color:#8A702E;font-family:Fraunces,serif;font-size:1.45em;line-height:1">${fmt0(botNet)}</b> avec Sentinelle IA, contre <b class="text-gray-100">${fmt0(refPVal)}</b> avec ${cfg.refPrincipaleNom}.</p>
        ${impot ? '<p class="text-xs text-gray-500 mt-1">Les deux montants sont nets d\'impôt, comme si tout était vendu aujourd\'hui.</p>' : ''}
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5 pt-4 border-t border-dark-400/20">
          <div><p class="text-[11px] uppercase tracking-wider font-semibold text-gray-500">Gain</p><p class="text-lg font-bold tabular-nums" style="color:${botNet >= montant ? VERT : ROUGE};font-family:Fraunces,serif">${botNet >= montant ? '+' : '−'}${fmt0(Math.abs(botNet - montant))}</p></div>
          <div><p class="text-[11px] uppercase tracking-wider font-semibold text-gray-500">Pire baisse</p><p class="text-lg font-bold tabular-nums text-gray-200" style="font-family:Fraunces,serif">${pct0(t.pireBaisse)}</p><p class="text-xs text-gray-500">référence : ${pct0(refP.pireBaisse)}</p></div>
          <div><p class="text-[11px] uppercase tracking-wider font-semibold text-gray-500">Régularité</p><p class="text-lg font-bold tabular-nums text-gray-200" style="font-family:Fraunces,serif">${gagnees} / ${annees.length}</p><p class="text-xs text-gray-500">années devant la référence</p></div>
        </div>
        ${impot && t.impotsPayes > 0 ? `<p class="text-[11px] text-gray-500 mt-2">Dont ${fmt0(t.impotsPayes)} d'impôt déjà payés en cours de route par Sentinelle, et ${fmt0(t.impotLiquidation || 0)} d'impôt restant si tout était vendu aujourd'hui.</p>` : ''}
        ${(() => {
          const etatC = etatEnv(store, env);
          const autre = _resultats[`${env}|${montant}|${etatC.profil}|${impot ? 1 : 0}|${etatC.chartisme ? 0 : 1}|${etatC.refsPerso.map(r => r.code).join(',')}`];
          if (!autre) return '';
          const delta = botNet - autre.botNet;
          return `<p class="text-[10px] mt-2" style="color:${delta >= 0 ? '#2F6B4F' : '#8F3A44'}">Figures chartistes ${etatC.chartisme ? 'activées' : 'désactivées'} : ${delta >= 0 ? '+' : '−'}${fmt0(Math.abs(delta))} par rapport à l'autre réglage, sur cette période.</p>`;
        })()}
      </div>

      <div class="card-dark rounded-2xl p-4">
        <div style="height:260px"><canvas id="sent-chart"></canvas></div>
        <div id="sent-legende" class="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2"></div>
        ${refs.filter(r => r.note).map(r => `<p class="text-[11px] text-gray-500 mt-1">${r.nom} : ${r.note}</p>`).join('')}
        ${refs.filter(r => r.erreur).map(r => `<p class="text-[10px] mt-1" style="color:${ROUGE}">${r.nom} : introuvable (${r.erreur})</p>`).join('')}
        <p class="text-[11px] text-gray-500 mt-2">Entraîné sur ${wf.entrainement.courbe[0][0].slice(0, 4)}-${cfg.finTrain.slice(0, 4)}, évalué sur ${anneeDebut}-aujourd'hui (période jamais vue). ${impot ? 'Références affichées nettes d\'impôt « si tout était vendu ce jour-là » ; la courbe Sentinelle montre le capital réel, impôts annuels déjà payés. ' : ''}${cfg.noteUnivers}</p>
      </div>

      ${carteDirectHtml(env, direct, etatC, impot)}

      <div class="card-dark rounded-2xl p-5">
        <p class="text-xs uppercase tracking-widest font-bold text-gray-400 mb-3">Ce que Sentinelle a fait ${replayActif ? '<span class="font-normal normal-case tracking-normal text-gray-600">(simulation en direct)</span>' : '<span class="font-normal normal-case tracking-normal text-gray-600">(backtest)</span>'}</p>
        <div id="sent-journal" class="space-y-2"></div>
        <button id="sent-journal-plus" class="text-sm mt-3 font-semibold px-3 py-1.5 -ml-3 rounded-lg transition hover:opacity-75" style="color:#8A702E">Voir plus ↓</button>
      </div>

      <div class="card-dark rounded-2xl p-5">
        <div class="flex items-center justify-between flex-wrap gap-2 mb-3">
          <p class="text-xs uppercase tracking-widest font-bold text-gray-400">Ordres du jour</p>
          <span class="text-[10px] px-2 py-0.5 rounded-full font-bold" style="background:rgba(143,58,68,.1);color:${ROUGE}">Simulation — aucun ordre réel</span>
        </div>
        <div id="sent-ordres" class="space-y-2"></div>
      </div>

      <div class="card-dark rounded-2xl p-5">
        <p class="text-xs uppercase tracking-widest font-bold text-gray-400 mb-2">Prêt pour le réel ?${critActif?.candidate ? ' <span style="color:' + VERT + '">— candidate au réel</span>' : ''}</p>
        <div class="space-y-1 text-sm text-gray-400">
          ${critActif ? `
          <p>${critActif.dureeOk ? '✅' : '☐'} Au moins 6 mois de simulation en direct <span class="text-gray-600 text-xs">(${critActif.moisEcoules.toLocaleString('fr-FR')} mois écoulés)</span></p>
          <p>${critActif.batReference ? '✅' : '☐'} Bat sa référence principale (${cfg.refPrincipaleNom}) net de frais et d'impôt <span class="text-gray-600 text-xs">(${fmt0(critActif.botNet)} contre ${fmt0(critActif.refNet)})</span></p>
          <p>${critActif.chuteOk ? '✅' : '☐'} Pire chute pas plus forte que la référence <span class="text-gray-600 text-xs">(${pct0(critActif.pireBot)} contre ${pct0(critActif.pireRef)})</span></p>` : `
          <p>☐ Au moins 6 mois de simulation en direct <span class="text-gray-600 text-xs">(démarre-la ci-dessus — 0 mois pour l'instant)</span></p>
          <p>${ratio > 1 ? '🟡' : '☐'} Bat sa référence principale (${cfg.refPrincipaleNom}) net de frais et d'impôt <span class="text-gray-600 text-xs">(${ratio > 1 ? 'oui en backtest — à confirmer en direct' : 'non en backtest'})</span></p>
          <p>${t.pireBaisse >= refP.pireBaisse ? '🟡' : '☐'} Pire chute pas plus forte que la référence <span class="text-gray-600 text-xs">(${pct0(t.pireBaisse)} contre ${pct0(refP.pireBaisse)})</span></p>`}
        </div>
        <p class="text-[11px] text-gray-600 mt-2">Même « candidate au réel », Sentinelle IA ne fait qu'afficher : c'est toujours toi qui décides et qui saisis les ordres.</p>
      </div>

      <details class="card-dark rounded-2xl overflow-hidden group/plus">
        <summary class="px-5 py-3.5 cursor-pointer select-none flex items-center justify-between" style="list-style:none">
          <span class="text-xs uppercase tracking-widest font-bold text-gray-400">En savoir plus</span>
          <svg class="w-3 h-3 text-gray-600 transition-transform group-open/plus:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
        </summary>
        <div class="px-5 pb-4 pt-1 space-y-4">
          <div>
            <p class="text-xs font-bold text-gray-400 mb-1.5">Et pendant les crises ?</p>
            <div id="sent-crises" class="space-y-1 text-xs text-gray-400"></div>
          </div>
          <div>
            <p class="text-xs font-bold text-gray-400 mb-1.5">Ce qu'il détenait</p>
            <div id="sent-frise" class="flex items-end gap-[2px]" style="height:56px" role="img" aria-label="Composition de l'enveloppe au fil du temps, détaillée au survol de chaque barre"></div>
            <div id="sent-frise-legende" class="flex flex-wrap gap-x-3 gap-y-1 mt-1.5"></div>
          </div>
        </div>
      </details>

      <p class="text-[11px] text-gray-500 text-right">Données à jour du ${dateFr(_donnees[env].derniereDate)} (cours de clôture — pas de temps réel, la stratégie n'en a pas besoin).</p>
    </div>`;

  dessinerChart(env, refs, t, impot, montant);
  rendreJournal(env, replayActif || t);
  rendreOrdres(env, replayActif || t);
  rendreCrises(env, wf, refs, montant);
  rendreFrise(env, replayActif && replayActif.compositions?.length ? replayActif : t);
  brancherAjoutReference(store, navigate, env);
  brancherDirect(store, navigate, env, direct);
}

function carteDirectHtml(env, direct, etatC, impot) {
  const cfg = ENV[env];
  if (!direct?.sim) {
    return `
      <div class="card-dark rounded-2xl p-5">
        <p class="text-xs uppercase tracking-widest font-bold text-gray-400 mb-2">Simulation en direct</p>
        <p class="text-xs text-gray-400 leading-relaxed mb-3">Le backtest regarde le passé ; la simulation en direct juge le moteur <b>à partir d'aujourd'hui</b>, jour après jour, avec des réglages figés au départ — c'est elle qui compte pour « passer en réel ». Les 3 profils tournent en parallèle. Le moteur étant 100 % mécanique (cours de clôture), son fil est rejoué à l'identique à chaque ouverture : aucun serveur, aucun coût.</p>
        <button id="sent-direct-demarrer" class="btn-or w-full sm:w-auto px-5 py-2.5 text-sm sm:text-base font-bold rounded-xl hover:opacity-90 transition shadow-sm">▶ Démarrer la simulation en direct avec ${Math.round(etatC.montant).toLocaleString('fr-FR')} €</button>
        ${direct?.anciennes?.length ? anciennesHtml(direct.anciennes) : ''}
      </div>`;
  }
  const sim = direct.sim;
  const refFin = direct.courbeRef ? direct.courbeRef[direct.courbeRef.length - 1][1] : null;
  const lignesProfils = Object.entries(PROFILS).map(([pid, p]) => {
    const r = direct.replays[pid];
    if (!r) return '';
    const net = r.valeurFinaleNette ?? r.valeurFinale;
    const devant = refFin !== null && net > refFin;
    return `<div class="flex items-center justify-between text-xs py-1 border-b border-dark-400/15 ${pid === etatC.profil ? 'font-bold text-gray-200' : 'text-gray-400'}">
      <span>${p.label}${pid === etatC.profil ? ' ←' : ''}</span>
      <span class="tabular-nums">${fmt0(net)} <span class="text-[10px] font-normal" style="color:${devant ? VERT : ROUGE}">${devant ? 'devant' : 'derrière'} la réf.</span> <span class="text-[10px] font-normal text-gray-500">· pire ${pct0(r.pireBaisse)}</span></span>
    </div>`;
  }).join('');
  return `
    <div class="card-dark rounded-2xl p-5">
      <div class="flex items-center justify-between flex-wrap gap-2 mb-2">
        <p class="text-xs uppercase tracking-widest font-bold text-gray-400">Simulation en direct <span class="inline-block w-2 h-2 rounded-full ml-1 animate-pulse" style="background:${VERT}"></span></p>
        <span class="text-[11px] text-gray-500">démarrée le ${dateFr(sim.ancrage)} avec ${fmt0(sim.montant)}</span>
      </div>
      <div class="mb-2">${lignesProfils}</div>
      ${refFin !== null ? `<p class="text-xs text-gray-400">${cfg.refPrincipaleNom.charAt(0).toUpperCase() + cfg.refPrincipaleNom.slice(1)} sur la même période : <b class="text-gray-300">${fmt0(refFin)}</b>${impot ? ' (net d\'impôt si vendu aujourd\'hui)' : ''}.</p>` : ''}
      <p id="sent-news-climat" class="text-xs text-gray-400 mt-1.5">Actus du jour : analyse en cours…</p>
      <p class="text-[11px] text-gray-500 mt-1">Les actualités sont affichées à titre d'information (score mécanique par mots-clés) : elles n'influencent pas encore les décisions — il faudrait pour cela une capture garantie chaque jour, serveur à l'appui.</p>
      ${etatC.montant !== sim.montant ? `<button id="sent-direct-relancer" class="mt-2 text-xs font-semibold px-3 py-1.5 rounded-xl transition hover:opacity-80" style="background:rgba(185,160,92,.14);color:#8A702E">Nouvelle simulation avec ${Math.round(etatC.montant).toLocaleString('fr-FR')} € (l'actuelle sera archivée, pas effacée)</button>` : ''}
      ${direct.anciennes?.length ? anciennesHtml(direct.anciennes) : ''}
    </div>`;
}

function anciennesHtml(anciennes) {
  return `<div class="mt-3 pt-2 border-t border-dark-400/20">
    <p class="text-[11px] uppercase tracking-wider font-bold text-gray-400 mb-1">Simulations précédentes</p>
    ${anciennes.slice(-5).reverse().map(a => `<p class="text-xs text-gray-400">Du ${dateFr(a.ancrage)}${a.fin ? ` au ${dateFr(a.fin)}` : ''} — ${fmt0(a.montant)} de départ <span class="text-gray-600">(archivée, consultable en relançant un calcul sur sa période)</span></p>`).join('')}
  </div>`;
}

function brancherDirect(store, navigate, env, direct) {
  document.getElementById('sent-direct-demarrer')?.addEventListener('click', async () => {
    const btn = document.getElementById('sent-direct-demarrer');
    if (btn) { btn.disabled = true; btn.textContent = 'Calibrage des 3 profils…'; }
    await new Promise(r => setTimeout(r, 30));
    demarrerDirect(store, env);
    await recalculerEtRendre(store, navigate, env);
    showToast('Simulation en direct démarrée : réglages figés, les 3 profils tournent en parallèle.', 'success', 5000);
  });
  document.getElementById('sent-direct-relancer')?.addEventListener('click', async () => {
    demarrerDirect(store, env);
    await recalculerEtRendre(store, navigate, env);
  });
  // Climat actus (informatif)
  const elNews = document.getElementById('sent-news-climat');
  if (elNews && _donnees[env]) {
    chargerNewsScore(Object.values(_donnees[env].noms)).then(sc => {
      const parActif = Object.entries(sc.parActif).filter(([, v]) => v !== 0).slice(0, 4)
        .map(([nom, v]) => `${nom} ${v > 0 ? '↑' : '↓'}`).join(' · ');
      elNews.textContent = `Actus du jour : climat ${sc.climat} (${sc.analyses} titre${sc.analyses > 1 ? 's' : ''} marquant${sc.analyses > 1 ? 's' : ''} sur ${sc.total})${parActif ? ' — ' + parActif : ''}.`;
    }).catch(() => { elNews.textContent = 'Actus du jour : indisponibles pour le moment.'; });
  }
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
      <button data-sent-leg="${i}" aria-pressed="true" title="Afficher ou masquer ${ds.label}" class="flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg transition hover:bg-dark-600/30" style="color:#39414C">
        <span class="inline-block w-4 h-[3px] rounded-full" style="background:${ds.borderColor}"></span>${ds.label}
      </button>`).join('') + `
      <button id="sent-ajout-ref" class="text-xs font-semibold px-3 py-1.5 rounded-full transition hover:opacity-80" style="background:rgba(185,160,92,.16);color:#8A702E">+ Ajouter une référence</button>`;
    leg.querySelectorAll('[data-sent-leg]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.sentLeg);
      const visible = _chart.isDatasetVisible(i);
      _chart.setDatasetVisibility(i, !visible);
      b.style.opacity = visible ? 0.35 : 1;
      b.setAttribute('aria-pressed', String(!visible));
      b.style.textDecoration = visible ? 'line-through' : 'none';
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
      return `<div class="flex items-start justify-between gap-3 text-xs border-b border-dark-400/20 pb-2">
        <div class="min-w-0 flex gap-2"><span class="text-gray-500 tabular-nums flex-shrink-0 w-[4.5rem]">${date}</span><span><span class="text-gray-300">${phrase}</span>${retient ? '<br>' + retient : ''}</span></div>
        ${j.type !== 'impot' ? `<button data-sent-pq-j="${idx}" aria-label="Pourquoi cette opération du ${date} ?" class="flex-shrink-0 text-[11px] font-semibold px-3 py-1.5 rounded-full transition hover:opacity-80" style="background:rgba(31,58,95,.1);color:${MARINE}">Pourquoi ?</button>` : ''}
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
  el.innerHTML = ordres.map((o, idx) => {
    const prix = o.type === 'achat' ? `
      <div class="flex flex-wrap gap-2 mt-2">
        <span class="text-xs px-2.5 py-1 rounded-lg tabular-nums" style="background:rgba(31,58,95,.1);color:${MARINE}">Entrée <b>${o.limite?.toLocaleString('fr-FR')} €</b></span>
        <span class="text-xs px-2.5 py-1 rounded-lg tabular-nums" style="background:rgba(47,107,79,.1);color:${VERT}">Objectif <b>${o.objectif?.toLocaleString('fr-FR')} €</b></span>
        <span class="text-xs px-2.5 py-1 rounded-lg tabular-nums" style="background:rgba(143,58,68,.1);color:${ROUGE}">Stop <b>${o.stop?.toLocaleString('fr-FR')} €</b></span>
        ${o.risque !== undefined ? `<span class="text-xs px-2.5 py-1 rounded-lg tabular-nums text-gray-400" style="background:rgba(85,94,107,.1)">Risque <b>${o.risque} €</b> pour viser <b>${o.vise} €</b></span>` : ''}
      </div>` : '';
    const titre = o.type === 'achat' ? o.phrase.split(' — ')[0] : o.phrase;
    return `
    <div class="px-4 py-3 rounded-xl" style="background:rgba(31,58,95,.05);border:1px solid rgba(31,58,95,.09)">
      <div class="flex items-start justify-between gap-3">
        <p class="text-sm text-gray-200 font-medium leading-relaxed min-w-0">${titre}</p>
        <button data-sent-pq-o="${idx}" aria-label="Pourquoi cet ordre ?" class="flex-shrink-0 text-[11px] font-semibold px-3 py-1.5 rounded-full transition hover:opacity-80" style="background:rgba(31,58,95,.1);color:${MARINE}">Pourquoi ?</button>
      </div>
      ${prix}
    </div>`;
  }).join('');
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
      <div><p class="text-[11px] uppercase tracking-wider font-bold text-gray-400 mb-1">Ce qui se passe</p>
        <p class="text-xs leading-relaxed">${lexifie(o.pourquoi?.socle
          ? `Ce support fait partie du socle : son momentum est ${(o.pourquoi?.score ?? 0) > 0 ? 'positif' : 'négatif'} (score ${o.pourquoi?.score ?? '—'}) et le climat économique est « ${o.pourquoi?.macro ?? '—'} » au moment de la décision.`
          : `Ce titre est dans le haut du classement de tendance de l'univers (score ${o.pourquoi?.score ?? '—'}), au-dessus de sa moyenne des 200 jours, avec un climat « ${o.pourquoi?.macro ?? '—'} ».`)}</p></div>
      <div><p class="text-[11px] uppercase tracking-wider font-bold text-gray-400 mb-1">Pourquoi ces prix</p>
        <p class="text-xs leading-relaxed">${lexifie(`Entrée à ${o.limite} € : le dernier cours de clôture, en ordre à cours limité. Stop à ${o.stop} € : ${o.pourquoi?.stopBase || 'garde-fou'} — si ce niveau casse, le scénario est invalidé. Objectif à ${o.objectif} € : ${o.pourquoi?.objectifBase || 'progression type'}.`)}</p></div>
      <div><p class="text-[11px] uppercase tracking-wider font-bold text-gray-400 mb-1">Ce qui ferait changer d'avis</p>
        <p class="text-xs leading-relaxed">${lexifie('Une clôture sous le stop, ou un retournement du classement de tendance au prochain point hebdomadaire.')}</p></div>
      <div><p class="text-[11px] uppercase tracking-wider font-bold text-gray-400 mb-1">Niveau de confiance</p>
        <p class="text-xs leading-relaxed"><b>${conf[0]}</b> — ${conf[1]}.</p></div>
      <p class="text-[11px] text-gray-500">Backtest : bulle générée par gabarits à partir des signaux enregistrés au moment de la décision, sans IA.</p>
    </div>`, null);
  brancherLexique(modal);
}

function bulleJournal(j) {
  const modal = openModal('Pourquoi cette opération ?', `
    <div class="space-y-3 text-sm text-gray-300">
      <p class="text-xs leading-relaxed">${lexifie(j.type === 'achat'
        ? `Le ${dateFr(j.date)}, le moteur a acheté ${qteFmt(j.qte)} ${j.nom} à ${j.prix.toFixed(2).replace('.', ',')} € : le titre était dans le haut du classement de tendance (momentum) et le climat le permettait.`
        : `Le ${dateFr(j.date)}, le moteur a vendu ${qteFmt(j.qte)} ${j.nom} à ${j.prix.toFixed(2).replace('.', ',')} € : ${RAISONS[j.raison] || j.raison}. Résultat : ${(j.pv ?? 0) >= 0 ? 'gain' : 'perte'} de ${Math.abs(Math.round(j.pv ?? 0))} € (frais de 1 € compris).`)}</p>
      <p class="text-[11px] text-gray-500">Backtest : bulle générée par gabarits à partir des faits enregistrés (date, prix, raison), sans IA.</p>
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
  if (leg) leg.innerHTML = [...presentes].map(k => `<span class="text-[11px] text-gray-500 flex items-center gap-1"><span class="inline-block w-2.5 h-2.5 rounded-sm" style="background:${COUL[k] || GRISC}"></span>${NOMS[k] || k}</span>`).join('');
}
