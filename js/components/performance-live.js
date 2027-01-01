// Performance live — valorisation des placements au cours du jour (par ISIN)
// Sources : relais Vercel perso (justETF, EUR, sans cle) + CoinGecko pour les cryptos.
// Regle d'or : purement informatif, aucune valorisation saisie n'est modifiee.
import { formatCurrency, openModal, closeModal, getFormData, confirmModal, promptModal, showToast, showModalError, inputField, selectField } from '../utils.js?v=20270101e';
import { createChart, createVerticalGradient } from '../charts/chart-config.js';
import { fmtAxeEuro, etiquettesFin, INFOBULLE } from '../charts/eventail.js?v=20270101e';
import { MONDE_VIEWBOX, MONDE_PAYS } from '../lib/carte-monde.js';

const RELAIS = 'https://horizon-cours-slvlmrs-projects.vercel.app';
const CACHE_COURS = 'patrimoine-slv-cours';
const CACHE_HISTO = 'patrimoine-slv-histo';
const CACHE_SERIES = 'patrimoine-slv-series';
const TTL_COURS = 15 * 60 * 1000;      // 15 minutes
const TTL_HISTO = 12 * 60 * 60 * 1000; // 12 heures
// Vue du graphe : « valeur » (valeur et investi) ou « gain » — propre à l'appareil
let _perfMode = (() => { try { return localStorage.getItem('patrimoine-slv-perf-vue') === 'gain' ? 'gain' : 'valeur'; } catch (e) { return 'valeur'; } })();
let _timerCours = null;        // minuterie de rafraichissement auto (page visible)
let _surVisibilite = null;     // relance au retour sur l onglet

const PLATEFORMES = ['Trade Republic', 'Linxea', 'Amundi', 'Autre'];
const ENVELOPPES = ['PEA', 'AV', 'PEE', 'CTO', 'Crypto', 'Autre'];
const REGIMES = [
  { value: 'auto', label: 'Auto — cours public par ISIN (ETF, action)' },
  { value: 'crypto', label: 'Auto — crypto (CoinGecko)' },
  { value: 'annuel', label: 'Revalo annuelle — fonds euros' },
  { value: 'manuel', label: 'VL manuelle — FCPE, support sans cours public' },
];

// Réparation du 24/12/2026 : un faux cours a pu rester en mémoire sur l'appareil
// (la source donnait -7 % au S&P 500 un jour où Xetra était fermée). Les cours
// mémorisés avant la vérification du relais (sans « v ») repartent de la clôture
// de la veille, en attendant le prochain rafraîchissement. Cache d'affichage
// uniquement : aucune donnée saisie n'est touchée.
(() => {
  try {
    const cache = JSON.parse(localStorage.getItem(CACHE_COURS)) || {};
    let touche = false;
    for (const q of Object.values(cache)) {
      if (q && !q.v && q.date === '2026-12-24' && Number(q.veille) > 0 && Number(q.varPct) < 0) {
        Object.assign(q, { prix: q.veille, veille: null, varPct: null, date: '2026-12-23', ts: 0 });
        touche = true;
      }
    }
    if (touche) localStorage.setItem(CACHE_COURS, JSON.stringify(cache));
  } catch (e) { /* cache illisible : il sera refait */ }
})();

let _histoOuverts = new Set();
let _refreshEnCours = false;

// Compositions indicatives des supports suivis (sources emetteurs, ref.
// decembre 2026, mises a jour manuelles ~2 fois/an) — base du look-through.
const EXPO_REF = 'déc. 2026';
const EXPO = {
  'FR0011550185': { themes: { ia: 24, dc: 14, sc: 12 }, geo: { 'États-Unis': 100 }, secteurs: { Tech: 35, Finance: 13, 'Santé': 10, 'Conso. discr.': 10, Industrie: 8, Communication: 10, 'Énergie': 3, 'Conso.': 5, Autres: 6 }, top: { Nvidia: 7.5, Apple: 6.5, Microsoft: 6.0, Alphabet: 4.3, Amazon: 3.9, Meta: 2.5, Broadcom: 2.3, Tesla: 1.9, 'Berkshire H.': 1.6, JPMorgan: 1.4, 'Eli Lilly': 1.3, Visa: 1.1, Exxon: 1.0, Mastercard: 0.9, UnitedHealth: 0.9, Costco: 0.9, Netflix: 0.9, Walmart: 0.8, 'Procter & Gamble': 0.8, 'Home Depot': 0.7, 'Johnson & Johnson': 0.7, Oracle: 0.7, AMD: 0.6, Palantir: 0.6, 'Coca-Cola': 0.6, 'Bank of America': 0.6, Chevron: 0.5, Merck: 0.5, Cisco: 0.5, 'Wells Fargo': 0.5 } },
  'FR0011550193': { themes: { ia: 5, dc: 3, sc: 3 }, geo: { Europe: 100 }, secteurs: { Finance: 22, Industrie: 17, 'Santé': 14, 'Conso.': 12, Tech: 8, 'Conso. discr.': 7, 'Énergie': 5, Communication: 3, Autres: 12 }, top: { ASML: 2.6, SAP: 2.4, 'Novo Nordisk': 1.9, 'Nestlé': 1.8, AstraZeneca: 1.7, Novartis: 1.6, Shell: 1.5, Roche: 1.5, LVMH: 1.3, HSBC: 1.3, Siemens: 1.2, TotalEnergies: 1.1, Allianz: 1.1, 'Schneider Electric': 1.0, Unilever: 1.0, Sanofi: 0.9, Airbus: 0.9, 'BNP Paribas': 0.8, Richemont: 0.8, Safran: 0.8, "L'Oréal": 0.8, 'Deutsche Telekom': 0.8, 'Air Liquide': 0.7, Iberdrola: 0.7, 'Banco Santander': 0.7, UBS: 0.7, AXA: 0.6, GSK: 0.6, BP: 0.6, Glencore: 0.5 } },
  'FR0013412020': { themes: { ia: 14, dc: 4, sc: 16 }, geo: { 'Émergents': 100 }, secteurs: { Tech: 24, Finance: 22, 'Conso. discr.': 13, Communication: 9, Industrie: 6, 'Conso.': 5, 'Énergie': 4, 'Santé': 3, Autres: 14 }, top: { TSMC: 10.5, Tencent: 4.5, Samsung: 3.5, Alibaba: 2.8, Xiaomi: 1.3, Meituan: 1.0, 'HDFC Bank': 1.0, Reliance: 0.9, BYD: 0.8, ICBC: 0.7, 'SK Hynix': 1.5, Pinduoduo: 0.7, Infosys: 0.6, NetEase: 0.6, Vale: 0.5, 'Hon Hai': 0.5, MediaTek: 0.5, 'JD.com': 0.4, 'Bank Central Asia': 0.4, 'Al Rajhi Bank': 0.3 } },
  'IE00BK5BQT80': { themes: { ia: 20, dc: 11, sc: 11 }, geo: { 'États-Unis': 62, Europe: 15, 'Émergents': 10, Japon: 6, Autres: 7 }, secteurs: { Tech: 28, Finance: 16, 'Conso. discr.': 11, 'Santé': 10, Industrie: 9, Communication: 8, 'Conso.': 5, 'Énergie': 4, Autres: 9 }, top: { Nvidia: 4.8, Apple: 4.6, Microsoft: 4.0, Alphabet: 2.7, Amazon: 2.5, Meta: 1.7, Broadcom: 1.6, TSMC: 1.3, Tesla: 1.2, 'Berkshire H.': 1.0, 'Eli Lilly': 0.9, JPMorgan: 0.9, Visa: 0.7, Exxon: 0.6, Tencent: 0.6, Samsung: 0.4, 'Novo Nordisk': 0.4, ASML: 0.4, 'Nestlé': 0.3, 'Home Depot': 0.4, 'Johnson & Johnson': 0.4, Walmart: 0.4, Mastercard: 0.4, Toyota: 0.3, 'Procter & Gamble': 0.3, Costco: 0.3, Netflix: 0.3, Oracle: 0.3, SAP: 0.3, Roche: 0.25, Shell: 0.25, AstraZeneca: 0.25 } },
  'IE00B53SZB19': { themes: { ia: 42, dc: 22, sc: 28 }, geo: { 'États-Unis': 97, Autres: 3 }, secteurs: { Tech: 60, 'Conso. discr.': 18, 'Santé': 6, Communication: 12, 'Conso.': 3, Autres: 1 }, top: { Nvidia: 9.5, Apple: 8.5, Microsoft: 7.8, Alphabet: 5.5, Amazon: 5.3, Broadcom: 5.0, Meta: 3.5, Tesla: 2.8, Netflix: 2.6, Costco: 2.4, AMD: 2.2, Palantir: 1.9, Cisco: 1.6, Linde: 1.2, Adobe: 1.2, PepsiCo: 1.1, Intuit: 1.1, Qualcomm: 1.0, 'Texas Instruments': 0.9, 'Booking Holdings': 0.9, Micron: 0.8, 'Applied Materials': 0.8, Amgen: 0.8, 'Intuitive Surgical': 0.7, 'Lam Research': 0.7, Comcast: 0.7, Honeywell: 0.7, Intel: 0.6, Starbucks: 0.6, Mondelez: 0.5 } },
  'FR0013416716': { geo: { Or: 100 }, secteurs: { 'Or physique': 100 }, top: {} },
  'cg:bitcoin': { geo: { Crypto: 100 }, secteurs: { Crypto: 100 }, top: {} },
  'generic:actions-euro': { themes: { ia: 2, dc: 1, sc: 7 }, geo: { Europe: 95, 'États-Unis': 5 }, secteurs: { Finance: 22, Industrie: 20, Tech: 13, 'Conso. discr.': 10, 'Santé': 7, 'Conso.': 7, 'Énergie': 5, Communication: 4, Autres: 12 }, top: { ASML: 6, Siemens: 5, Allianz: 4.5, 'Intesa Sanpaolo': 3.5, SAP: 3.5, TotalEnergies: 3, 'Schneider Electric': 3, 'Air Liquide': 2.5, LVMH: 2.5, Sanofi: 2.5 } },
  'generic:equilibre-solidaire': { themes: { ia: 2, dc: 1, sc: 2 }, geo: { Europe: 32, 'États-Unis': 8, 'Émergents': 2, Autres: 1, Obligations: 50, Solidaire: 7 }, secteurs: { Obligations: 50, Finance: 9, Industrie: 7, Tech: 6, 'Conso. discr.': 4, 'Santé': 4, 'Conso.': 3, Communication: 2, 'Énergie': 2, Solidaire: 7, Autres: 6 }, top: {} },
  'generic:linxea-spirit': { themes: { ia: 10, dc: 5.5, sc: 5.5 }, geo: { 'États-Unis': 31, Europe: 7.5, 'Émergents': 5, Japon: 3, Autres: 3.5, Obligations: 50 }, secteurs: { Obligations: 50, Tech: 14, Finance: 8, 'Conso. discr.': 5.5, 'Santé': 5, Industrie: 4.5, Communication: 4, 'Conso.': 2.5, 'Énergie': 2, Autres: 4.5 }, top: { Nvidia: 2.4, Apple: 2.3, Microsoft: 2.0, Alphabet: 1.4, Amazon: 1.3, Meta: 0.9 } },
  'generic:ls80': { themes: { ia: 16, dc: 9, sc: 9 }, geo: { 'États-Unis': 50, Europe: 12, 'Émergents': 8, Japon: 5, Autres: 5, Obligations: 20 }, secteurs: { Tech: 22, Finance: 13, 'Conso. discr.': 9, 'Santé': 8, Industrie: 7, Communication: 6, 'Conso.': 4, 'Énergie': 3, Autres: 8, Obligations: 20 }, top: { Nvidia: 3.8, Apple: 3.7, Microsoft: 3.2, Alphabet: 2.2, Amazon: 2.0, Meta: 1.4, Broadcom: 1.3, TSMC: 1.0, Tesla: 1.0 } },
};

// ISIN inconnu mais nom d'indice reconnaissable → appliquer la composition de l'indice
const EXPO_PAR_NOM = [
  [/linxea|spirit\s*2/i, 'generic:linxea-spirit'],
  [/[ée]quilibre.*solidaire/i, 'generic:equilibre-solidaire'],
  [/s[ée]lect\w*\s*euro|euro\s*s[ée]lect/i, 'generic:actions-euro'],
  [/lifestrategy\s*80/i, 'generic:ls80'],
  [/s\s*&\s*p\s*500|sp\s*500/i, 'FR0011550185'],
  [/nasdaq/i, 'IE00B53SZB19'],
  [/stoxx|europe\s*600/i, 'FR0011550193'],
  [/emerging|émergent|emergent/i, 'FR0013412020'],
  [/all[\s-]?world|msci\s*world|ftse\s*global/i, 'IE00BK5BQT80'],
  [/\bor\b|gold/i, 'FR0013416716'],
  [/bitcoin|\bbtc\b/i, 'cg:bitcoin'],
];
function expoDe(cle, nom) {
  if (EXPO[cle]) return EXPO[cle];
  const m = EXPO_PAR_NOM.find(([re]) => re.test(nom || ''));
  return m ? EXPO[m[1]] : null;
}
const _finExpo = null;

// Exposition reelle agregee de toutes les lignes valorisables (toi + enfants)
function expositionHtml(store, cache) {
  const lignes = store.get('perfLive')?.lignes || [];
  let total = 0;
  const parts = [];
  for (const l of lignes) {
    const v = valoriser(l, cache);
    if (!v.ok || !(v.valeur > 0)) continue;
    total += v.valeur;
    parts.push({ cle: cleCours(l), valeur: v.valeur, nom: l.nom });
  }
  if (!(total > 0)) return '';
  const geo = {}, secteurs = {}, top = {}; let themeIA = 0, themeDC = 0, themeSC = 0;
  let nonVentile = 0; const nonVentileNoms = [];
  for (const p of parts) {
    const e = expoDe(p.cle, p.nom);
    const w = p.valeur / total * 100;
    if (!e) { nonVentile += w; const lib = p.nom ? `${p.nom}${p.cle && !p.cle.startsWith('cg:') ? ' [' + p.cle + ']' : ''}` : ''; if (lib && !nonVentileNoms.includes(lib)) nonVentileNoms.push(lib); continue; }
    for (const [k, pct] of Object.entries(e.geo)) geo[k] = (geo[k] || 0) + w * pct / 100;
    for (const [k, pct] of Object.entries(e.secteurs)) secteurs[k] = (secteurs[k] || 0) + w * pct / 100;
    if (e.themes) { themeIA += w * (e.themes.ia || 0) / 100; themeDC += w * (e.themes.dc || 0) / 100; themeSC += w * (e.themes.sc || 0) / 100; }
    for (const [k, pct] of Object.entries(e.top)) top[k] = (top[k] || 0) + w * pct / 100;
  }
  if (nonVentile > 0.05) { geo['Non ventilé'] = nonVentile; secteurs['Non ventilé'] = nonVentile; }
  // --- Vraie carte du monde : chaque pays teinte selon le poids de sa region ---
  const PAYS_BUCKET = (() => {
    const b = {};
    const aff = (liste, k) => liste.split(' ').forEach(c => { b[c] = k; });
    aff('us', 'États-Unis');
    aff('jp', 'Japon');
    aff('fr de gb it es pt nl be lu ie at ch dk se no fi is pl cz sk hu si hr ro bg gr ee lv lt mt cy al ba mk me rs', 'Europe');
    aff('cn tw kr in id th my ph vn br mx cl co pe ar za eg ng tr sa ae qa kw pk bd kz', 'Émergents');
    return b;
  })();
  const carteMonde = (() => {
    const w = (k) => geo[k] || 0;
    const pMax = Math.max(1, ...['États-Unis', 'Europe', 'Émergents', 'Japon', 'Autres'].map(w));
    const opaciteDe = (k) => { const p = w(k); return p >= 0.5 ? Math.min(0.95, 0.22 + 0.73 * Math.sqrt(p / pMax)) : 0.09; };
    const svgPays = MONDE_PAYS.replace(/id="([a-z]{2})"/g, (m0, id) => {
      const bucket = PAYS_BUCKET[id] || 'Autres';
      const p = w(bucket);
      return `id="${id}" fill="${p > 0 ? '#1F3A5F' : '#9AA0AA'}" opacity="${opaciteDe(bucket)}"`;
    });
    const etiq = (k, x, y) => w(k) > 0.5 ? `<text x="${x}" y="${y}" text-anchor="middle" font-size="34" font-weight="700" fill="#1F242B" stroke="#FCFBF9" stroke-width="7" paint-order="stroke" font-family="Inter,sans-serif">${w(k).toFixed(0)}%</text>` : '';
    const etiquettes = etiq('États-Unis', 180, 320) + etiq('Europe', 496, 288) + etiq('Émergents', 752, 362) + etiq('Japon', 882, 345) + etiq('Autres', 850, 545);
    const horsCarte = ['Or', 'Crypto', 'Obligations', 'Solidaire', 'Non ventilé'].filter(k => w(k) > 0.05)
      .map(k => `<span class="text-[10.5px] px-2 py-0.5 rounded-full tabular-nums" style="background:rgba(185,160,92,.14);color:#8A702E"><b>${k}</b> ${w(k).toFixed(1).replace('.', ',')} %</span>`).join(' ');
    const legende = ['États-Unis', 'Europe', 'Émergents', 'Japon', 'Autres'].map(k => w(k) > 0.05 ? `<span class="text-[10px] text-gray-500 tabular-nums"><span class="inline-block w-2 h-2 rounded-sm mr-1" style="background:#1F3A5F;opacity:${opaciteDe(k)}"></span>${k} <b class="text-gray-300">${w(k).toFixed(1).replace('.', ',')} %</b></span>` : '').filter(Boolean).join(' <span class="text-gray-600">·</span> ');
    // --- Top pays : poids indicatif par pays (ventilation type des indices par region) ---
    const SPLITS = {
      'États-Unis': { us: 1 }, Japon: { jp: 1 },
      Europe: { gb: 0.22, fr: 0.17, de: 0.15, ch: 0.14, nl: 0.07, se: 0.05, dk: 0.04, it: 0.04, es: 0.04 },
      'Émergents': { cn: 0.26, tw: 0.21, in: 0.19, kr: 0.11, br: 0.05 },
      Autres: { ca: 0.45, au: 0.35 },
    };
    const NOMS_PAYS = { us: 'États-Unis', gb: 'Royaume-Uni', fr: 'France', de: 'Allemagne', ch: 'Suisse', nl: 'Pays-Bas', se: 'Suède', dk: 'Danemark', it: 'Italie', es: 'Espagne', cn: 'Chine', tw: 'Taïwan', in: 'Inde', kr: 'Corée du Sud', br: 'Brésil', ca: 'Canada', au: 'Australie', jp: 'Japon' };
    const FLAGS = {
      us: '<rect width="30" height="20" fill="#FFF"/><path d="M0 0h30v2.2H0zM0 4.4h30v2.2H0zM0 8.8h30v2.2H0zM0 13.2h30v2.2H0zM0 17.6h30v2.4H0z" fill="#B22234"/><rect width="13" height="9" fill="#3C3B6E"/>',
      gb: '<rect width="30" height="20" fill="#012169"/><path d="M0 0l30 20M30 0L0 20" stroke="#FFF" stroke-width="4"/><path d="M0 0l30 20M30 0L0 20" stroke="#C8102E" stroke-width="1.6"/><path d="M15 0v20M0 10h30" stroke="#FFF" stroke-width="6.5"/><path d="M15 0v20M0 10h30" stroke="#C8102E" stroke-width="3.6"/>',
      fr: '<rect width="10" height="20" fill="#002395"/><rect x="10" width="10" height="20" fill="#FFF"/><rect x="20" width="10" height="20" fill="#ED2939"/>',
      de: '<rect width="30" height="6.7" fill="#1F242B"/><rect y="6.7" width="30" height="6.6" fill="#DD0000"/><rect y="13.3" width="30" height="6.7" fill="#FFCE00"/>',
      ch: '<rect width="30" height="20" fill="#D52B1E"/><path d="M15 5.2v9.6M10.2 10h9.6" stroke="#FFF" stroke-width="3.2"/>',
      nl: '<rect width="30" height="6.7" fill="#AE1C28"/><rect y="6.7" width="30" height="6.6" fill="#FFF"/><rect y="13.3" width="30" height="6.7" fill="#21468B"/>',
      se: '<rect width="30" height="20" fill="#006AA7"/><path d="M11 0v20M0 10h30" stroke="#FECC00" stroke-width="3.4"/>',
      dk: '<rect width="30" height="20" fill="#C8102E"/><path d="M11 0v20M0 10h30" stroke="#FFF" stroke-width="3.2"/>',
      it: '<rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#FFF"/><rect x="20" width="10" height="20" fill="#CE2B37"/>',
      es: '<rect width="30" height="20" fill="#AA151B"/><rect y="5" width="30" height="10" fill="#F1BF00"/>',
      cn: '<rect width="30" height="20" fill="#DE2910"/><path d="M6 3l1.2 3.7h3.9l-3.1 2.3 1.2 3.7L6 10.4 2.8 12.7 4 9 0.9 6.7h3.9z" fill="#FFDE00"/>',
      tw: '<rect width="30" height="20" fill="#FE0000"/><rect width="15" height="10" fill="#000095"/><circle cx="7.5" cy="5" r="2.6" fill="#FFF"/>',
      in: '<rect width="30" height="6.7" fill="#FF9933"/><rect y="6.7" width="30" height="6.6" fill="#FFF"/><rect y="13.3" width="30" height="6.7" fill="#138808"/><circle cx="15" cy="10" r="2.3" fill="none" stroke="#000080" stroke-width="0.9"/>',
      kr: '<rect width="30" height="20" fill="#FFF"/><path d="M11.2 10a3.8 3.8 0 0 1 7.6 0z" fill="#CD2E3A"/><path d="M18.8 10a3.8 3.8 0 0 1-7.6 0z" fill="#0047A0"/>',
      br: '<rect width="30" height="20" fill="#009C3B"/><path d="M15 2.5L27 10 15 17.5 3 10z" fill="#FFDF00"/><circle cx="15" cy="10" r="3.6" fill="#002776"/>',
      ca: '<rect width="30" height="20" fill="#FFF"/><rect width="7.5" height="20" fill="#D52B1E"/><rect x="22.5" width="7.5" height="20" fill="#D52B1E"/><path d="M15 4.5l1.1 2.4 2.2-.6-.8 2.3 2.1 1.4-2.4.8.2 2.4-2.4-1.2-2.4 1.2.2-2.4-2.4-.8 2.1-1.4-.8-2.3 2.2.6z" fill="#D52B1E"/>',
      au: '<rect width="30" height="20" fill="#012169"/><path d="M0 0l13 8M13 0L0 8" stroke="#FFF" stroke-width="2"/><path d="M6.5 0v8M0 4h13" stroke="#FFF" stroke-width="2.6"/><path d="M6.5 0v8M0 4h13" stroke="#C8102E" stroke-width="1.2"/><circle cx="22" cy="6" r="1" fill="#FFF"/><circle cx="25.5" cy="10.5" r="1" fill="#FFF"/><circle cx="20" cy="13" r="1" fill="#FFF"/><circle cx="7" cy="15" r="1.2" fill="#FFF"/>',
      jp: '<rect width="30" height="20" fill="#FFF"/><circle cx="15" cy="10" r="5.3" fill="#BC002D"/>',
    };
    const paysPoids = [];
    for (const [region, split] of Object.entries(SPLITS)) {
      const pr = w(region);
      if (pr > 0) for (const [cc, part] of Object.entries(split)) paysPoids.push([cc, pr * part]);
    }
    const topPays = paysPoids.sort((a, b) => b[1] - a[1]).slice(0, 7).filter(([, p]) => p >= 0.05);
    const drapeau = (cc) => `<span data-nuit="non" class="inline-block w-[20px] h-[13px] rounded-[2px] overflow-hidden flex-shrink-0" style="box-shadow:0 0 0 1px rgba(31,36,43,.12);line-height:0"><svg viewBox="0 0 30 20" width="100%" height="100%" preserveAspectRatio="none">${FLAGS[cc] || '<rect width="30" height="20" fill="#ADAAA1"/>'}</svg></span>`;
    const lignesPays = topPays.map(([cc, p]) => `
      <div class="flex items-center gap-1.5">${drapeau(cc)}<span class="text-[9.5px] text-gray-400 flex-1 truncate">${NOMS_PAYS[cc] || cc.toUpperCase()}</span><span class="text-[9.5px] font-bold tabular-nums" style="color:#1F3A5F">${p.toFixed(1).replace('.', ',')} %</span></div>`).join('');
    const colonnePays = topPays.length ? `
        <p class="text-[9px] uppercase tracking-wider font-bold text-gray-500 mb-1">Top pays</p>
        <div class="space-y-[3px]">${lignesPays}</div>` : '';
    // --- Devises : 7 premieres vraies devises, derivees des poids par pays ---
    const DEV_PAYS = { us: 'USD', gb: 'GBP', fr: 'EUR', de: 'EUR', nl: 'EUR', it: 'EUR', es: 'EUR', ch: 'CHF', se: 'SEK', dk: 'DKK', cn: 'CNY', tw: 'TWD', in: 'INR', kr: 'KRW', br: 'BRL', ca: 'CAD', au: 'AUD', jp: 'JPY' };
    const SYMBOLE_DEVISE = { USD: '$', EUR: '€', GBP: '£', CHF: '₣', SEK: 'kr', DKK: 'kr', CNY: '¥', TWD: 'NT$', INR: '₹', KRW: '₩', BRL: 'R$', CAD: 'C$', AUD: 'A$', JPY: '¥' };
    const devPoids = {};
    paysPoids.forEach(([cc, p]) => { const d = DEV_PAYS[cc]; if (d) devPoids[d] = (devPoids[d] || 0) + p; });
    devPoids.USD = (devPoids.USD || 0) + w('Or');
    devPoids.EUR = (devPoids.EUR || 0) + w('Obligations') + w('Solidaire');
    const devises = Object.entries(devPoids).filter(([, p]) => p >= 0.1).sort((a, b) => b[1] - a[1]).slice(0, 7);
    const badgeDevise = (k) => { const sym = SYMBOLE_DEVISE[k] || '¤'; return `<span class="inline-block w-[20px] h-[13px] rounded-[2px] flex-shrink-0 text-center" style="background:rgba(31,58,95,.12);color:#1F3A5F;font-size:${sym.length > 1 ? 7.5 : 9.5}px;font-weight:700;line-height:13px">${sym}</span>`; };
    const colonneDevises = devises.length ? `
        <p class="text-[9px] uppercase tracking-wider font-bold text-gray-500 mb-1">Devises</p>
        <div class="space-y-[3px]">${devises.map(([k, p]) => `
          <div class="flex items-center gap-1.5">
            ${badgeDevise(k)}
            <span class="text-[9.5px] text-gray-400 w-[4.2rem] flex-shrink-0 truncate">${k}</span>
            <div class="flex-1 h-1.5 rounded-full overflow-hidden" style="background:rgba(173,170,161,.22)"><div class="h-full rounded-full" style="width:${Math.min(100, p).toFixed(1)}%;background:#1F3A5F"></div></div>
            <span class="text-[10px] font-bold tabular-nums w-12 text-right" style="color:#1F3A5F">${p.toFixed(1).replace('.', ',')} %</span>
          </div>`).join('')}</div>` : '';

    return `
      <svg viewBox="${MONDE_VIEWBOX}" class="w-full" style="max-height:280px">${svgPays}${etiquettes}</svg>
      <div class="flex flex-wrap gap-x-2 gap-y-1 mt-1 items-center">${legende}</div>
      ${horsCarte ? `<div class="flex flex-wrap gap-1.5 mt-2">${horsCarte}</div>` : ''}
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 mt-3 items-start">
        <div>${colonnePays}</div>
        <div>${colonneDevises}</div>
      </div>`;
  })();

  // --- Secteurs : pictos filaires monochromes + barres colorees ---
  const ico = (inner) => `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const SECT_META = {
    Tech: [ico('<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>'), '#1F3A5F'],
    Finance: [ico('<path d="M3 21h18M5 21v-9M9.5 21v-9M14.5 21v-9M19 21v-9M3 8l9-5.5L21 8z"/>'), '#2B6B7A'],
    'Santé': [ico('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8.5v7M8.5 12h7"/>'), '#2F6B4F'],
    Consommation: [ico('<circle cx="9.5" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/><path d="M3 4h2.2L7.6 16h10.9l1.9-8.5H6.5"/>'), '#7C94B5'],
    'Conso. discr.': [ico('<path d="M6.2 8h11.6l1 12.5H5.2z"/><path d="M9 8a3 3 0 0 1 6 0"/>'), '#7C94B5'],
    'Conso.': [ico('<circle cx="9.5" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/><path d="M3 4h2.2L7.6 16h10.9l1.9-8.5H6.5"/>'), '#7C94B5'],
    Industrie: [ico('<path d="M3 21v-9.5l5.5 3v-3l5.5 3v-3l7 3.8V21z"/><path d="M17.5 11V5.5h3V21"/>'), '#555E6B'],
    Communication: [ico('<path d="M3.5 10.5v3a1 1 0 0 0 1 1h2.2l4.8 3.8V5.7L6.7 9.5H4.5a1 1 0 0 0-1 1z"/><path d="M15 8.8a4.6 4.6 0 0 1 0 6.4M17.8 6.2a8.6 8.6 0 0 1 0 11.6"/>'), '#3A567A'],
    'Énergie': [ico('<path d="M13 2.5L5.5 13h4.5l-1.5 8.5L16 11h-4.5z"/>'), '#A85A2E'],
    'Or physique': [ico('<circle cx="9" cy="9.5" r="5.2"/><path d="M14.6 7.3a5.2 5.2 0 1 1-6.9 7"/>'), '#947A36'],
    Obligations: [ico('<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>'), '#7C94B5'],
    Solidaire: [ico('<path d="M12 20s-7.2-4.4-9.3-8.6C1.1 8.3 3 5.4 6 5.4c2 0 3.2 1 4 2.3.8-1.3 2-2.3 4-2.3 3 0 4.9 2.9 3.3 6-2.1 4.2-9.3 8.6-9.3 8.6z"/>'), '#8A702E'],
    Crypto: [ico('<path d="M9.5 6.5h4.2a2.6 2.6 0 0 1 0 5.2H9.5m0 0h5a2.6 2.6 0 0 1 0 5.2h-5M9.5 4.5v15M12.3 3v1.5M12.3 19.5V21"/>'), '#8A93A0'],
    Autres: [ico('<circle cx="8" cy="8" r="4"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>'), '#9AA0AA'],
    'Non ventilé': [ico('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.2a2.5 2.5 0 1 1 3.4 2.4c-.8.4-1 1-1 1.8"/><path d="M12 16.8h.01"/>'), '#ADAAA1'],
  };
  // Plus grosses entreprises par secteur (indicatif, coherent avec les indices detenus)
  const SECT_TOP = {
    Tech: 'Nvidia · Apple · Microsoft · TSMC · Broadcom · ASML · SAP',
    Finance: 'Berkshire · JPMorgan · Visa · Mastercard · HSBC · BNP',
    'Santé': 'Eli Lilly · Novo Nordisk · UnitedHealth · J&J · AstraZeneca',
    Consommation: 'Amazon · Tesla · LVMH · Nestlé · Procter & Gamble · Costco',
    'Conso. discr.': 'Amazon · Tesla · LVMH · Home Depot · McDonald\'s',
    'Conso.': 'Nestlé · Procter & Gamble · Costco · Walmart · Coca-Cola',
    Industrie: 'GE Aerospace · Siemens · Caterpillar · Airbus · Honeywell',
    Communication: 'Alphabet · Meta · Netflix · Tencent · Disney',
    'Énergie': 'Exxon · Chevron · Shell · TotalEnergies',
    Autres: 'Linde · BHP · Prologis · NextEra — matériaux, immobilier, services publics',
    Obligations: "Obligations d'États et d'entreprises",
    Solidaire: 'Entreprises solidaires — emploi, logement, santé, éducation',
  };
  const secteursAff = { ...secteurs };
  {
    const consoTot = (secteursAff['Conso. discr.'] || 0) + (secteursAff['Conso.'] || 0);
    if (consoTot > 0) { secteursAff['Consommation'] = consoTot; delete secteursAff['Conso. discr.']; delete secteursAff['Conso.']; }
  }
  const barresSecteurs = Object.entries(secteursAff).sort((a, b) => b[1] - a[1]).map(([k, pct]) => {
    const [pic, coul] = SECT_META[k] || [ico('<circle cx="12" cy="12" r="8"/>'), '#9AA0AA'];
    const sousTexte = k === 'Non ventilé' && nonVentileNoms.length ? `${nonVentileNoms.join(' · ')} — composition non renseignée` : SECT_TOP[k];
    const boites = sousTexte ? `<div class="text-[9px] text-gray-500 mt-0.5 leading-tight">${sousTexte}</div>` : '';
    return `
    <div class="flex items-center gap-2 py-1">
      <span class="w-5 flex-shrink-0 flex items-center justify-center" style="color:${coul}">${pic}</span>
      <span class="text-[10.5px] text-gray-400 w-28 flex-shrink-0 truncate">${k}</span>
      <div class="flex-1 min-w-0">
        <div class="h-2.5 rounded-full overflow-hidden" style="background:rgba(173,170,161,.22)"><div class="h-full rounded-full" style="width:${Math.min(100, pct).toFixed(1)}%;background:${coul}"></div></div>
        ${boites}
      </div>
      <span class="text-[11px] font-bold tabular-nums w-12 text-right" style="color:${coul}">${pct.toFixed(1).replace('.', ',')} %</span>
    </div>`;
  }).join('');

  const THEMES = [
    ['IA', ico('<rect x="5" y="8" width="14" height="11" rx="2.5"/><path d="M12 8V4.5M12 4.5h3"/><circle cx="12" cy="4" r="0.4"/><path d="M8.8 13v1.6M15.2 13v1.6M9.5 16.8h5"/>'), themeIA, '#1F3A5F', 'Nvidia · Microsoft · Alphabet · Meta · TSMC · Broadcom · Anthropic <span class="text-gray-600">— déjà comptés plus haut, surtout dans Tech &amp; Communication</span>'],
    ['Data centers', ico('<rect x="4" y="4" width="16" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="16" height="6.5" rx="1.5"/><path d="M7.2 7.2h.01M7.2 16.7h.01M10.2 7.2h4M10.2 16.7h4"/>'), themeDC, '#2B6B7A', 'Amazon · Microsoft · Alphabet · Oracle · Equinix <span class="text-gray-600">— déjà comptés plus haut dans Tech, Communication &amp; Consommation</span>'],
    ['Semi-conducteurs', ico('<circle cx="12" cy="12" r="8.5"/><path d="M4 12h16M12 3.5v17M6.5 7h11M6.5 17h11"/>'), themeSC, '#947A36', 'Nvidia · TSMC · Broadcom · ASML · AMD · Samsung · SK Hynix <span class="text-gray-600">— déjà comptés plus haut, surtout dans Tech</span>'],
  ].filter(([, , p]) => p > 0.1);
  const barresThemes = THEMES.length === 0 ? '' : `
    <p class="text-[9.5px] uppercase tracking-wider font-bold text-gray-500 mt-7 mb-1.5">Thèmes transverses <span class="font-normal normal-case tracking-normal">— un même titre peut compter dans plusieurs thèmes et dans son secteur</span></p>
    ${THEMES.map(([lbl, pic, pct, coul, noms]) => `
    <div class="flex items-center gap-2 py-1">
      <span class="w-5 flex-shrink-0 flex items-center justify-center" style="color:${coul}">${pic}</span>
      <span class="text-[10.5px] text-gray-400 w-28 flex-shrink-0 whitespace-nowrap">${lbl}</span>
      <div class="flex-1 min-w-0">
        <div class="h-2.5 rounded-full overflow-hidden" style="background:rgba(173,170,161,.22)"><div class="h-full rounded-full" style="width:${Math.min(100, pct).toFixed(1)}%;background:${coul}"></div></div>
        <div class="text-[9px] text-gray-500 mt-0.5 leading-tight">${noms}</div>
      </div>
      <span class="text-[11px] font-bold tabular-nums w-12 text-right" style="color:${coul}">${pct.toFixed(1).replace('.', ',')} %</span>
    </div>`).join('')}`;

  const topN = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 100).filter(([, p]) => p >= 0.05);
  const cumulTop = topN.reduce((sm, [, p]) => sm + p, 0);
  return `
    <details open class="card-dark rounded-2xl border border-dark-400/30 mt-4 overflow-hidden group/expo">
      <summary class="px-5 py-3.5 cursor-pointer select-none flex items-center justify-between" style="list-style:none">
        <span class="text-[11px] uppercase tracking-widest font-bold text-gray-500">🌍 Exposition réelle (look-through)</span>
        <svg class="w-3 h-3 text-gray-600 transition-transform group-open/expo:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
      </summary>
      <div class="px-5 pb-4 border-t border-dark-400/25 pt-3">
        <p class="text-[10.5px] text-gray-500 mb-3">Tes ETF décomposés : à quoi la famille est vraiment exposée, toutes lignes confondues, pondéré par les valorisations du jour. Compositions indicatives (réf. ${EXPO_REF}, ±1-2 pts).</p>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-x-5 gap-y-3 items-stretch">
          <div><p class="text-[9.5px] uppercase tracking-wider font-bold text-gray-500 mb-1">Géographie</p>${carteMonde}</div>
          <div class="lg:border-l lg:pl-7" style="border-color:rgba(31,36,43,.09)"><p class="text-[9.5px] uppercase tracking-wider font-bold text-gray-500 mb-1">Secteurs</p>${barresSecteurs}${barresThemes}</div>
        </div>
        ${topN.length ? (() => {
          const puce = ([k, p]) => `<span class="text-[10.5px] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap mr-1.5 inline-block" style="background:rgba(31,58,95,.08);color:#1F3A5F"><b>${k}</b> ${p.toFixed(1).replace('.', ',')} %</span>`;
          const serie = topN.map(puce).join('');
          return `
        <p class="text-[9.5px] uppercase tracking-wider font-bold text-gray-500 mt-3 mb-1">Top ${topN.length} positions réelles — ${cumulTop.toFixed(1).replace('.', ',')} % du portefeuille</p>
        <div class="hz-ticker-wrap overflow-hidden relative" style="-webkit-mask-image:linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent);mask-image:linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent)">
          <div class="hz-ticker w-max flex items-center py-0.5" style="animation-duration:${Math.max(20, topN.length * 2.4)}s"><span class="whitespace-nowrap">${serie}</span><span class="whitespace-nowrap">${serie}</span></div>
        </div>
        <style>
          .hz-ticker{animation-name:hz-ticker-defile;animation-timing-function:linear;animation-iteration-count:infinite}
          .hz-ticker-wrap:hover .hz-ticker{animation-play-state:paused}
          @keyframes hz-ticker-defile{from{transform:translateX(0)}to{transform:translateX(-50%)}}
          @media (prefers-reduced-motion: reduce){.hz-ticker{animation:none;flex-wrap:wrap;width:auto}}
        </style>`;
        })() : ''}
        <p class="text-[9.5px] uppercase tracking-wider font-bold text-gray-500 mt-3 mb-1">Actus marchés</p>
        <div id="hz-news-liste"><p class="text-[9.5px] text-gray-500">Chargement des actualités…</p></div>
        ${(() => { setTimeout(chargerNews, 0); return ''; })()}
      </div>
    </details>`;
}

// Taux annualise « pondere par les flux » : le r tel que chaque versement,
// capitalise a r depuis sa date, reconstitue la valeur actuelle. Null si
// moins de 3 mois d'historique ou pas de versements dates.
function tauxAnnualise(apports, valeur) {
  const now = Date.now();
  const flux = (apports || []).filter(a => a.date && Number(a.montant) > 0)
    .map(a => ({ t: Math.max(0, (now - new Date(a.date).getTime()) / (365.25 * 86400000)), m: Number(a.montant) }));
  if (!flux.length || !(valeur > 0)) return null;
  if (Math.max(...flux.map(f => f.t)) < 0.25) return null;
  const f = (r) => flux.reduce((sm, x) => sm + x.m * Math.pow(1 + r, x.t), 0) - valeur;
  let lo = -0.95, hi = 10;
  if (f(lo) > 0 || f(hi) < 0) return null;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) hi = mid; else lo = mid; }
  return ((lo + hi) / 2) * 100;
}

// Titulaire d'une ligne : '' = Moi (defaut), sinon le prenom d'un enfant.
// Les lignes des enfants vivent dans la meme page mais jamais dans les
// totaux « Tous » : chacun sa performance, agregat « Famille » sur demande.
function titulaireDe(l) { return (l.titulaire || '').trim(); }

// ---------- cache ----------
function lireCache(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } }
function ecrireCache(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* plein ou bloque */ } }
function cleCours(l) { return l.regime === 'crypto' ? 'cg:' + (l.coinId || '').toLowerCase() : (l.isin || '').toUpperCase(); }

// ---------- formats ----------
function fmtPct(v, dec = 1) {
  if (v == null || !isFinite(v)) return '—';
  const s = v.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  return (v > 0 ? '+' : '') + s.replace('-', '−') + ' %';
}
function fmtSigne(v) {
  if (v == null || !isFinite(v)) return '—';
  const s = formatCurrency(Math.abs(v));
  return v < 0 ? '−' + s : '+' + s;
}
function fmtQte(v) { return (Number(v) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 6 }); }
// Pour les gros chiffres en Fraunces : espace de milliers normal (l'espace
// fine insecable y est quasi invisible et colle les chiffres)
function fmtTuile(v) { return formatCurrency(v).replace(/[\u202f\u00a0 ]/g, '\u00a0'); }
function fmtTuileSigne(v) { return fmtSigne(v).replace(/[\u202f\u00a0 ]/g, '\u00a0'); }
// Date + heure absolues de la derniere mise a jour des cours (quasi reel :
// l'horodatage doit etre visible, pas seulement un relatif)
function fmtMajCours(ts) {
  const d = new Date(ts);
  return `${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}
function ilYA(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `il y a ${h} h` : `le ${new Date(ts).toLocaleDateString('fr-FR')}`;
}

// ---------- investi : somme des versements dates, sinon montant saisi ----------
// (la regle « DCA recurrent » a ete supprimee : avec des mensualites qui
// varient, elle fabriquait des investis faux ; toute regle residuelle
// enregistree est ignoree partout)
function investiCalcule(l) {
  const apports = (l.apports || []).filter(a => Number(a.montant) > 0);
  if (!apports.length) return Number(l.investi) || 0;
  return Math.round(apports.reduce((s, a) => s + Number(a.montant), 0) * 100) / 100;
}

// ---------- valorisation ----------
// Une ligne incomplete (quantite ou valeur manquante) ne vaut pas « 0 € et
// −100 % » : elle est marquee « à completer » et sort des totaux.
function valoriser(l, cache) {
  const investi = investiCalcule(l);
  if (l.regime === 'annuel') {
    const base = Number(l.valeurActuelle) || 0;
    if (!(base > 0)) return { valeur: null, investi, pv: null, varJour: null, cours: null, ok: false, manque: 'valeur' };
    // Fonds euros : si un taux annuel estimé est renseigné, la valeur grossit
    // au prorata des jours écoulés depuis la dernière valeur connue (≈ estimé).
    // La valeur SAISIE n'est jamais modifiée — seule la valeur affichée l'est.
    const taux = Number(l.tauxAnnuel) || 0;
    if (taux > 0 && l.valeurDate) {
      const jours = (Date.now() - new Date(l.valeurDate).getTime()) / 86400000;
      if (jours > 0.5) {
        const valeur = base * Math.pow(1 + taux / 100, jours / 365.25);
        return { valeur, investi, pv: valeur - investi, varJour: null, cours: null, ok: true, estime: true };
      }
    }
    return { valeur: base, investi, pv: base - investi, varJour: null, cours: null, ok: true };
  }
  if (l.regime === 'manuel') {
    const vl = Number(l.vl) || 0;
    const qty = Number(l.quantite) || 0;
    if (!(vl > 0)) return { valeur: null, investi, pv: null, varJour: null, cours: null, ok: false, manque: 'vl' };
    if (!(qty > 0)) return { valeur: null, investi, pv: null, varJour: null, cours: vl, ok: false, manque: 'quantite' };
    const valeur = qty * vl;
    return { valeur, investi, pv: valeur - investi, varJour: null, cours: vl, ok: true };
  }
  const q = cache[cleCours(l)];
  if (!q || !q.prix) return { valeur: null, investi, pv: null, varJour: null, cours: null, ok: false, manque: 'cours' };
  const qty = Number(l.quantite) || 0;
  if (!(qty > 0)) return { valeur: null, investi, pv: null, varJour: null, cours: q.prix, varPct: q.varPct, ts: q.ts, ok: false, manque: 'quantite' };
  const valeur = qty * q.prix;
  const varJour = q.veille ? qty * (q.prix - q.veille) : null;
  return { valeur, investi, pv: valeur - investi, varJour, cours: q.prix, varPct: q.varPct, date: q.date, ts: q.ts, ok: true };
}

// ---------- recuperation des cours ----------
async function fetchQuote(l) {
  if (l.regime === 'crypto') {
    const id = (l.coinId || '').toLowerCase();
    const r = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=eur&include_24hr_change=true`);
    const j = await r.json();
    const d = j[id];
    if (!d || d.eur == null) throw new Error('crypto inconnue');
    const pct = Number(d.eur_24h_change) || 0;
    return { prix: d.eur, veille: d.eur / (1 + pct / 100), varPct: pct, date: new Date().toISOString().slice(0, 10), ts: Date.now(), v: 2 };
  }
  // &t= par tranches de 10 min : déjoue le cache HTTP du navigateur (qui peut
  // resservir un vieux JSON) tout en laissant le cache CDN efficace
  const r = await fetch(`${RELAIS}/api/quote?isin=${encodeURIComponent((l.isin || '').toUpperCase())}&t=${Math.floor(Date.now() / 600000)}`);
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || 'source indisponible');
  return { prix: j.prix, veille: j.veille, varPct: j.varPct, date: j.date, ts: Date.now(), v: 2 };
}

// Cours daté d'avant la dernière séance de bourse attendue (week-ends exclus)
function coursEnRetard(q) {
  if (!q || !q.date) return false;
  const prec = new Date();
  do { prec.setDate(prec.getDate() - 1); } while (prec.getDay() === 0 || prec.getDay() === 6);
  return q.date < `${prec.getFullYear()}-${String(prec.getMonth() + 1).padStart(2, '0')}-${String(prec.getDate()).padStart(2, '0')}`;
}

async function rafraichir(store, { force = false } = {}) {
  if (_refreshEnCours) return;
  const lignes = (store.get('perfLive')?.lignes || []).filter(l => (l.regime === 'auto' && l.isin) || (l.regime === 'crypto' && l.coinId));
  if (!lignes.length) return;
  const cache = lireCache(CACHE_COURS);
  const aFaire = lignes.filter(l => {
    const q = cache[cleCours(l)];
    // Un cours en retard est redemandé à chaque cycle, sans attendre le TTL —
    // sinon une vieille réponse en cache bloquait la ligne 15 min de plus
    return force || !q || !q.v || coursEnRetard(q) || (Date.now() - (q.ts || 0)) > TTL_COURS;
  });
  if (!aFaire.length) return;
  _refreshEnCours = true;
  majPastille('maj');
  const resultats = await Promise.allSettled(aFaire.map(l => fetchQuote(l)));
  const frais = lireCache(CACHE_COURS);
  let erreurs = 0;
  resultats.forEach((res, i) => {
    if (res.status === 'fulfilled') frais[cleCours(aFaire[i])] = res.value;
    else erreurs++;
  });
  ecrireCache(CACHE_COURS, frais);
  _refreshEnCours = false;
  rerendre(store);
  if (erreurs) showToast(`${erreurs} cours n'ont pas pu être récupérés — derniers cours connus affichés.`, 'warning', 5000);
}

// ---------- historique annuel par ISIN ----------
async function chargerHisto(isin) {
  const cache = lireCache(CACHE_HISTO);
  const c = cache[isin];
  if (c && c.v === 4 && (Date.now() - (c.ts || 0)) < TTL_HISTO) return c;
  // 21 ans de profondeur : il faut la clôture de l'année N-21 pour la stat
  // sur 20 ans révolus (les barres, elles, couvrent 15 ans + l'année en cours)
  const depuis = `${new Date().getFullYear() - 21}-12-01`;
  const r = await fetch(`${RELAIS}/api/histo?isin=${encodeURIComponent(isin)}&from=${depuis}`);
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || 'historique indisponible');
  // Cloture de chaque annee = derniere valeur connue de l'annee
  const clotures = {};
  for (const [date, val] of j.serie) clotures[date.slice(0, 4)] = val;
  const anneeCourante = new Date().getFullYear();
  const annees = [];
  for (let a = anneeCourante - 15; a <= anneeCourante; a++) {
    const fin = clotures[String(a)], base = clotures[String(a - 1)];
    if (fin != null && base != null && base > 0) annees.push([a, (fin / base - 1) * 100]);
  }
  // Moyennes annualisees sur les 5 et 10 dernieres annees revolues
  const periode = (n) => {
    const vFin = clotures[String(anneeCourante - 1)], vDebut = clotures[String(anneeCourante - 1 - n)];
    if (vFin == null || vDebut == null || !(vDebut > 0)) return [null, null];
    return [(vFin / vDebut - 1) * 100, (Math.pow(vFin / vDebut, 1 / n) - 1) * 100];
  };
  const [cumul5, moyenne5] = periode(5);
  const [cumul10, moyenne10] = periode(10);
  const [cumul15, moyenne15] = periode(15);
  const [cumul20, moyenne20] = periode(20);
  const histo = { v: 4, annees, cumul5, moyenne5, cumul10, moyenne10, cumul15, moyenne15, cumul20, moyenne20, ts: Date.now() };
  cache[isin] = histo;
  ecrireCache(CACHE_HISTO, cache);
  return histo;
}

function histoHtml(h, anneeCourante) {
  if (!h.annees.length) return `<p class="text-xs text-gray-500">Pas assez d'historique public pour cet ISIN.</p>`;
  const derniers = h.annees.slice(-16); // 15 années révolues + l'année en cours
  const maxAbs = Math.max(...derniers.map(([, p]) => Math.abs(p)), 1);
  const barres = derniers.map(([annee, p]) => {
    const hauteur = Math.max(6, Math.round(Math.abs(p) / maxAbs * 80));
    const up = p >= 0;
    return `
      <div class="flex flex-col items-center shrink-0" style="width:56px">
        <div class="flex flex-col justify-end" style="height:96px">
          <div class="text-[10.5px] font-bold ${up ? 'text-accent-green' : 'text-red-400'} text-center mb-1 whitespace-nowrap">${fmtPct(p)}</div>
          ${up ? `<div class="rounded-t mx-auto" style="width:26px;height:${hauteur}px;background:rgba(47,107,79,.75)"></div>` : ''}
        </div>
        <div style="height:30px">${up ? '' : `<div class="rounded-b mx-auto" style="width:26px;height:${Math.min(hauteur, 26)}px;background:rgba(143,58,68,.75)"></div>`}</div>
        <div class="text-[10px] font-semibold text-gray-400 -mt-1">${annee}${annee === anneeCourante ? '<span class="block font-normal text-gray-600">en cours</span>' : ''}</div>
      </div>`;
  }).join('');
  const ligne = (cumul, moyenne, n) => (cumul != null)
    ? `<p class="text-[11px] text-gray-500 mt-1.5">Sur ${n} ans révolus : <span class="font-semibold" style="color:#947A36">${fmtPct(cumul)} cumulés</span>, soit <span class="font-semibold" style="color:#947A36">${fmtPct(moyenne)} par an</span> en moyenne.</p>`
    : '';
  return `
    <div class="flex items-end gap-2 overflow-x-auto pb-1" style="border-bottom:1px solid rgba(85,94,107,.35)">${barres}</div>
    ${ligne(h.cumul5, h.moyenne5, 5)}${ligne(h.cumul10, h.moyenne10, 10)}${ligne(h.cumul15, h.moyenne15, 15)}${ligne(h.cumul20, h.moyenne20, 20)}
    ${(h.cumul15 == null || h.cumul20 == null) && h.annees.length ? `<p class="text-[10px] text-gray-600 mt-1">Support coté depuis ${h.annees[0][0] - 1} : ${h.cumul15 == null ? 'les stats 15 et 20 ans' : 'la stat 20 ans'} apparaîtront quand son historique le permettra — aucun chiffre n'est reconstitué.</p>` : ''}
    <p class="text-[10px] text-gray-600 mt-1.5">Performance du support (cours publics, 31 déc. → 31 déc., en euros) — indépendante de tes versements.</p>`;
}

// ---------- reconstruction de MA performance (valeur vs investi) ----------
// A partir des versements dates et des series de cours quotidiennes,
// on rejoue le film : combien je detenais, ce que ca valait.
function versementsDe(l) {
  return (l.apports || [])
    .filter(a => a.date && Number(a.montant) > 0)
    .map(a => ({ date: a.date, montant: Number(a.montant) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

const CACHE_NEWS = 'patrimoine-slv-news';
let _newsEnCours = false;
function tempsRelatif(ts) {
  const m = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
}
// Faux-amis : « bourse » scolaire/d'etudes n'a rien a faire ici
const NEWS_EXCLUS = /bourse[sx]?\s+(scolaire|d'étude|détude|étudiante|au\s+mérite|départementale|communale|municipale)|cantine|collégien|lycéen|étudiant|crous/i;
function rendreNews(items) {
  const el = document.getElementById('hz-news-liste');
  if (!el) return;
  items = items.filter(n => !NEWS_EXCLUS.test(n.titre || ''));
  if (!items.length) { el.innerHTML = '<p class="text-[9.5px] text-gray-500">Actualités indisponibles pour le moment.</p>'; return; }
  const CAT_COUL = { Bourse: '#947A36', Business: '#1F3A5F', Tech: '#555E6B', IA: '#2B6B7A' };
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  el.innerHTML = '<style>.hz-news-item{background:rgba(31,58,95,.045);border:1px solid rgba(31,58,95,.09);transition:background .15s,border-color .15s}.hz-news-item:hover{background:rgba(31,58,95,.09);border-color:rgba(31,58,95,.18)}</style>'
    + '<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-1.5">'
    + items.slice(0, 9).map(n => `
    <a href="${esc(n.lien)}" target="_blank" rel="noopener" class="hz-news-item block rounded-xl px-3 py-2 group/n">
      <span class="flex items-center gap-1.5 mb-0.5 min-w-0">
        <span class="w-1.5 h-1.5 rounded-full flex-shrink-0" style="background:${CAT_COUL[n.cat] || '#B9A05C'}"></span>
        ${n.cat ? `<span class="text-[8.5px] font-bold uppercase tracking-wider flex-shrink-0" style="color:${CAT_COUL[n.cat] || '#8A702E'}">${esc(n.cat)}</span><span class="text-[8.5px] text-gray-600">·</span>` : ''}
        <span class="text-[8.5px] font-semibold uppercase tracking-wider truncate text-gray-500">${esc(n.source || 'Presse')}</span>
        <span class="text-[8.5px] text-gray-500 ml-auto flex-shrink-0 tabular-nums">${n.ts ? tempsRelatif(n.ts) : ''}</span>
      </span>
      <span class="block text-[10.5px] font-medium text-gray-300 leading-snug" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(n.titre)}</span>
    </a>`).join('')
    + '</div><p class="text-[8.5px] text-gray-600 mt-1.5">Google Actualités · s\'ouvre dans un nouvel onglet · rafraîchi toutes les 30 min</p>';
}
async function chargerNews() {
  const el = document.getElementById('hz-news-liste');
  if (!el) return;
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_NEWS) || 'null');
    if (c && Date.now() - c.ts < 30 * 60 * 1000 && c.items?.length) return rendreNews(c.items);
    if (_newsEnCours) return;
    _newsEnCours = true;
    const r = await fetch(RELAIS + '/api/news');
    const j = await r.json();
    if (!j.items?.length) throw new Error('vide');
    try { localStorage.setItem(CACHE_NEWS, JSON.stringify({ ts: Date.now(), items: j.items })); } catch (e) { /* plein */ }
    rendreNews(j.items);
  } catch (e) {
    const el2 = document.getElementById('hz-news-liste');
    if (el2) el2.innerHTML = '<p class="text-[9.5px] text-gray-500">Actualités indisponibles pour le moment.</p>';
  } finally { _newsEnCours = false; }
}

async function chargerSerie(l, fromDate) {
  // CoinGecko sans cle refuse au-dela de 365 jours (erreur 10012) : on borne la
  // fenetre crypto — avant cette date la courbe demarre a plat sur le premier
  // cours connu, ce qui evite surtout d'exclure la ligne du graphe en silence.
  if (l.regime === 'crypto') {
    const min365 = new Date(Date.now() - 364 * 86400000).toISOString().slice(0, 10);
    if (fromDate < min365) fromDate = min365;
  }
  const cle = cleCours(l);
  const cache = lireCache(CACHE_SERIES);
  const c = cache[cle];
  if (c && c.v === 2 && c.from <= fromDate && (Date.now() - (c.ts || 0)) < TTL_HISTO) return c.serie;
  let serie;
  if (l.regime === 'crypto') {
    const jours = Math.min(Math.ceil((Date.now() - new Date(fromDate).getTime()) / 86400000) + 2, 365);
    const r = await fetch(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(l.coinId)}/market_chart?vs_currency=eur&days=${jours}`);
    const j = await r.json();
    const m = {};
    for (const p of (j.prices || [])) m[new Date(p[0]).toISOString().slice(0, 10)] = p[1];
    serie = Object.entries(m).sort((a, b) => a[0].localeCompare(b[0]));
  } else {
    const r = await fetch(`${RELAIS}/api/histo?isin=${encodeURIComponent((l.isin || '').toUpperCase())}&from=${fromDate}`);
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || 'historique indisponible');
    serie = j.serie;
  }
  if (!serie || !serie.length) throw new Error('serie vide');
  cache[cle] = { v: 2, from: fromDate, serie, ts: Date.now() };
  ecrireCache(CACHE_SERIES, cache);
  return serie;
}

async function reconstituerHistorique(store) {
  const lignes = store.get('perfLive')?.lignes || [];
  const cache = lireCache(CACHE_COURS);
  // Toutes les lignes valorisables entrent au graphe : cours quotidien pour
  // auto/crypto ; pour annuel (fonds euros) et manuel (FCPE), pas de serie
  // publique — investi en escalier aux dates de versement, plus-value etalee
  // lineairement jusqu'a aujourd'hui.
  const eligibles = lignes.filter(l => valoriser(l, cache).ok);
  const quotidiennes = eligibles.filter(l => l.regime === 'auto' || l.regime === 'crypto');
  if (!quotidiennes.length) return null;
  const today = new Date().toISOString().slice(0, 10);
  const unAnAvant = new Date(Date.now() - 370 * 86400000).toISOString().slice(0, 10);
  const departsDates = eligibles.map(l => { const vs = versementsDe(l); return vs.length ? vs[0].date : null; }).filter(Boolean).sort();
  const globalFrom = departsDates.length && departsDates[0] < unAnAvant ? departsDates[0] : unAnAvant;

  const series = {};
  await Promise.all(quotidiennes.map(async (l) => {
    try { series[cleCours(l)] = await chargerSerie(l, globalFrom); } catch (e) { series[cleCours(l)] = null; }
  }));

  const jours = [];
  for (let t = new Date(globalFrom + 'T00:00:00Z'); t <= new Date(today + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1)) jours.push(t.toISOString().slice(0, 10));
  const totV = new Array(jours.length).fill(0);   // Moi seul (vue « Tous »)
  const totI = new Array(jours.length).fill(0);
  const totVF = new Array(jours.length).fill(0);  // Moi + enfants (vue « Famille »)
  const totIF = new Array(jours.length).fill(0);
  const parLigne = {};
  let note = false, couvertes = 0;

  for (const l of eligibles) {
    if (l.regime === 'annuel' || l.regime === 'manuel') {
      const r = valoriser(l, cache);
      const vs = versementsDe(l);
      const iArr = new Array(jours.length), vArr = new Array(jours.length);
      const invTotal = investiCalcule(l);
      let vi = 0, k = 0;
      for (let i = 0; i < jours.length; i++) {
        while (k < vs.length && vs[k].date <= jours[i]) { vi += vs[k].montant; k++; }
        iArr[i] = vs.length ? vi : invTotal;
      }
      let i0 = vs.length ? jours.indexOf(vs[0].date) : 0;
      if (i0 < 0) i0 = 0;
      const pv = r.valeur - invTotal;
      const span = Math.max(1, jours.length - 1 - i0);
      for (let i = 0; i < jours.length; i++) {
        vArr[i] = iArr[i] + (i <= i0 ? 0 : pv * ((i - i0) / span));
      }
      couvertes++;
      parLigne[l.id] = { nom: l.nom || 'Ligne', v: vArr, i: iArr };
      const mienne1 = !titulaireDe(l);
      for (let i = 0; i < jours.length; i++) { totVF[i] += vArr[i]; totIF[i] += iArr[i]; if (mienne1) { totV[i] += vArr[i]; totI[i] += iArr[i]; } }
      continue;
    }
    const s = series[cleCours(l)];
    if (!s || !s.length) continue;
    couvertes++;
    const prixMap = {};
    for (const [d, v] of s) prixMap[d] = v;
    let dernier = s[0][1];
    const prixArr = jours.map(d => { if (prixMap[d] != null) dernier = prixMap[d]; return dernier; });
    const vs = versementsDe(l);
    const vArr = new Array(jours.length), iArr = new Array(jours.length);
    if (vs.length) {
      let qty = 0, vi = 0, k = 0;
      const qtyArr = new Array(jours.length);
      for (let i = 0; i < jours.length; i++) {
        while (k < vs.length && vs[k].date <= jours[i]) { qty += vs[k].montant / (prixArr[i] || 1); vi += vs[k].montant; k++; }
        qtyArr[i] = qty; iArr[i] = vi;
      }
      // Calibration : si la quantite reelle est saisie, la courbe atterrit pile dessus
      const f = (Number(l.quantite) > 0 && qty > 0) ? Number(l.quantite) / qty : 1;
      for (let i = 0; i < jours.length; i++) vArr[i] = qtyArr[i] * f * prixArr[i];
    } else {
      note = true;
      const q = Number(l.quantite) || 0;
      const inv = investiCalcule(l);
      for (let i = 0; i < jours.length; i++) { vArr[i] = q * prixArr[i]; iArr[i] = inv; }
    }
    parLigne[l.id] = { nom: l.nom || 'Ligne', v: vArr, i: iArr };
    const mienne2 = !titulaireDe(l);
    for (let i = 0; i < jours.length; i++) { totVF[i] += vArr[i]; totIF[i] += iArr[i]; if (mienne2) { totV[i] += vArr[i]; totI[i] += iArr[i]; } }
  }
  if (!couvertes) return null;
  return { jours, totV, totI, totVF, totIF, parLigne, note };
}

// Rafraîchit les cours mémorisés, sans toucher à l'affichage : Patrimoine,
// Projection, la clôture et le bilan lisent ce cache même si Performance n'a pas
// été ouverte. Renvoie vrai si un cours a changé.
export async function actualiserCours(store) {
  if (_refreshEnCours) return false;
  const cache = lireCache(CACHE_COURS);
  const aFaire = (store.get('perfLive')?.lignes || []).filter(l => (l.regime === 'auto' && l.isin) || (l.regime === 'crypto' && l.coinId))
    .filter(l => { const q = cache[cleCours(l)]; return !q || !q.v || coursEnRetard(q) || (Date.now() - (q.ts || 0)) > TTL_COURS; });
  const uniques = [...new Map(aFaire.map(l => [cleCours(l), l])).values()];
  if (!uniques.length) return false;
  const lus = await Promise.allSettled(uniques.map(l => fetchQuote(l)));
  const frais = lireCache(CACHE_COURS);
  let change = false;
  lus.forEach((r, k) => {
    if (r.status !== 'fulfilled') return;
    const c = cleCours(uniques[k]);
    if (Number(frais[c]?.prix) !== Number(r.value.prix)) change = true;
    frais[c] = r.value;
  });
  ecrireCache(CACHE_COURS, frais);
  return change;
}

/** Dernier prix connu d'une ligne : { prix, date } — null pour un fonds euros ou sans cours. */
export function prixConnu(l) {
  if (!l || l.regime === 'annuel') return null;
  if (l.regime === 'manuel') return Number(l.vl) > 0 ? { prix: Number(l.vl), date: String(l.vlDate || '').slice(0, 10) || null } : null;
  const q = lireCache(CACHE_COURS)[cleCours(l)];
  return q && Number(q.prix) > 0 ? { prix: Number(q.prix), date: q.date || null } : null;
}

// Mes lignes telles qu'affichées dans Performance (valeur, investi, date du cours)
// pour un titulaire donné — '' : les miennes. Lecture seule.
export function lignesDuJour(store, titulaire = '') {
  const cache = lireCache(CACHE_COURS), net = (t) => String(t || '').trim().toLowerCase();
  return (store.get('perfLive')?.lignes || []).filter(l => net(titulaireDe(l)) === net(titulaire)).map(l => {
    const v = valoriser(l, cache);
    return { id: l.id, nom: l.nom || 'Ligne suivie', isin: l.isin || '', enveloppe: l.enveloppe || '', regime: l.regime, valeur: v.valeur, investi: v.investi, date: v.date || null, ok: v.ok, apports: l.apports || [] };
  });
}

// Pour le bilan de l'année : mes placements jour par jour (hors enfants), leur
// valeur et l'investi, exactement comme les tuiles de Performance.
export async function historiquePlacements(store) {
  const lignes = store.get('perfLive')?.lignes || [];
  if (!lignes.length) return null;
  await actualiserCours(store);
  const h = await reconstituerHistorique(store);
  if (!h) return null;
  const cache = lireCache(CACHE_COURS);
  let actuel = 0, investi = 0;
  for (const l of lignes.filter(x => !titulaireDe(x))) { const r = valoriser(l, cache); if (r.ok) { actuel += r.valeur; investi += r.investi; } }
  return { jours: h.jours, v: h.totV, i: h.totI, actuel, investi };
}

// Gain sur une periode (Infinity = depuis le debut) pour une paire de series v/i
function gainPeriode(jours, v, i, joursEnArriere) {
  const n = jours.length;
  if (n < 2) return null;
  let idx = 0;
  if (joursEnArriere !== Infinity) {
    const cible = new Date(Date.now() - joursEnArriere * 86400000).toISOString().slice(0, 10);
    if (jours[0] > cible) return null; // pas assez d'historique
    idx = jours.findIndex(d => d >= cible);
    if (idx < 0) idx = 0;
  }
  return (v[n - 1] - v[idx]) - (i[n - 1] - i[idx]);
}

// Fenetres des sparklines : fleches dans l'en-tete de colonne, un clic
// change toutes les mini-courbes d'un coup
const SPARK_FENETRES = [
  { id: 'achat', titre: "Depuis l'achat" },
  { id: '1an', titre: 'Évolution 1 an' },
  { id: '1mois', titre: 'Évolution 1 mois' },
];
let _sparkFenetre = '1an';

// Sparklines : evolution du support sur la fenetre choisie, collee a la colonne Cours.
// Trois reperes pour la rendre lisible : pointille au niveau de depart
// (au-dessus = le support a monte depuis un an), point sur le dernier cours,
// et % sur 1 an affiche en clair a cote — vert/rouge selon le signe.
// Reutilise les series deja en cache local (12 h), cout quasi nul.
async function majSparklines(store) {
  const svgs = [...document.querySelectorAll('svg[data-spark]')];
  if (!svgs.length) return;
  const lignes = store.get('perfLive')?.lignes || [];
  const fenetre = _sparkFenetre;
  const fen = SPARK_FENETRES.find(f => f.id === fenetre) || SPARK_FENETRES[1];
  const unAn = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const unMois = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  for (const svg of svgs) {
    const l = lignes.find(x => x.id === svg.dataset.spark);
    if (!l) continue;
    const pctEl = document.querySelector(`[data-spark-pct="${l.id}"]`);
    try {
      // Borne de la fenetre : 1 an, 1 mois, ou le premier versement de la ligne
      let depuis = unAn;
      if (fen.id === '1mois') depuis = unMois;
      else if (fen.id === 'achat') { const vs = versementsDe(l); if (vs.length) depuis = vs[0].date; }
      const serie = (await chargerSerie(l, depuis < unAn ? depuis : unAn)).filter(p => p[0] >= depuis);
      if (_sparkFenetre !== fenetre) continue; // l'utilisateur a rechange pendant le chargement
      if (serie.length < 2) { svg.remove(); if (pctEl) pctEl.remove(); continue; }
      const pas = Math.max(1, Math.ceil(serie.length / 70));
      const pts = serie.filter((_, i) => i % pas === 0 || i === serie.length - 1);
      const vals = pts.map(p => p[1]);
      const min = Math.min(...vals), max = Math.max(...vals);
      const amp = (max - min) || 1;
      const W = 110, H = 30, PAD = 3;
      const x = (i) => 1 + (i / (pts.length - 1)) * (W - 5);
      const y = (v) => PAD + (1 - (v - min) / amp) * (H - 2 * PAD);
      const chemin = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
      const up = vals[vals.length - 1] >= vals[0];
      const coul = up ? '#2F6B4F' : '#8F3A44';
      const pct1an = ((vals[vals.length - 1] / vals[0]) - 1) * 100;
      const y0 = y(vals[0]).toFixed(1);
      svg.innerHTML = `
        <title>${fen.titre} : ${pct1an >= 0 ? '+' : ''}${pct1an.toFixed(1)} % (pointillé = niveau de départ)</title>
        <line x1="0" y1="${y0}" x2="${W}" y2="${y0}" stroke="#555E6B" stroke-width="0.75" stroke-dasharray="2,3" opacity="0.55"/>
        <path d="${chemin}L${x(pts.length - 1).toFixed(1)},${H}L1,${H}Z" fill="${coul}" opacity="0.10"/>
        <path d="${chemin}" fill="none" stroke="${coul}" stroke-width="1.5"/>
        <circle cx="${x(pts.length - 1).toFixed(1)}" cy="${y(vals[vals.length - 1]).toFixed(1)}" r="2" fill="${coul}"/>`;
      if (pctEl) { pctEl.textContent = fmtPct(pct1an, 1); pctEl.style.color = coul; pctEl.title = fen.titre; }
    } catch (e) { svg.remove(); if (pctEl) pctEl.remove(); }
  }
}

let _perfEnCours = false;
let _perfH = null;        // dernier historique reconstruit
let _perfSelIds = new Set(); // ids des produits selectionnes (vide = Tous)
let _perfVue = 'tous';       // 'tous' (moi seul) | 'famille' (moi + enfants) | 'enfants' (eux seuls)

// Enveloppe d'une ligne pour le regroupement des pastilles
function envDeLigne(store, id) {
  const l = (store.get('perfLive')?.lignes || []).find(x => x.id === id);
  return (l && l.enveloppe) || 'Autre';
}

// Serie cumulee de la selection (vide = agregat complet)
function serieSelection(h, ids) {
  if (!ids.length) return { v: h.totV, i: h.totI };
  const n = h.jours.length;
  const v = new Array(n).fill(0);
  const i = new Array(n).fill(0);
  for (const id of ids) {
    const s = h.parLigne[id];
    if (!s) continue;
    for (let k = 0; k < n; k++) { v[k] += s.v[k]; i[k] += s.i[k]; }
  }
  return { v, i };
}

// Libelle de la selection : nom du produit, nom de l'enveloppe si elle est
// selectionnee en entier, sinon « Selection (n) » ; null = Tous
function libelleSelection(store, h, ids) {
  if (!ids.length) return null;
  if (ids.length === 1) return h.parLigne[ids[0]]?.nom || 'Sélection';
  const lignesAll = store.get('perfLive')?.lignes || [];
  const titDe = (id) => titulaireDe(lignesAll.find(x => x.id === id) || {});
  // Groupe entier d'un enfant selectionne → son prenom
  const tits = new Set(ids.map(titDe));
  if (tits.size === 1 && [...tits][0]) {
    const prenom = [...tits][0];
    const toutes = Object.keys(h.parLigne).filter(id => titDe(id) === prenom);
    if (toutes.length === ids.length) return prenom;
  }
  const envs = new Set(ids.map(id => envDeLigne(store, id)));
  if (envs.size === 1) {
    const env = [...envs][0];
    const toutes = Object.keys(h.parLigne).filter(id => envDeLigne(store, id) === env && !titDe(id));
    if (toutes.length === ids.length) return env;
  }
  return `Sélection (${ids.length})`;
}

// Le recap du haut (Valeur / Investi / PV / Variation du jour) suit la
// selection du bloc « Ma performance » : un produit choisi = ses chiffres.
function majRecap(store) {
  const elV = document.getElementById('pl-recap-valeur');
  if (!elV) return;
  const cache = lireCache(CACHE_COURS);
  const lignes = store.get('perfLive')?.lignes || [];
  let v = 0, i = 0, jour = 0, nom = null;
  const ids = [..._perfSelIds];
  if (ids.length) {
    const choisies = lignes.filter(l => _perfSelIds.has(l.id));
    for (const l of choisies) {
      const r = valoriser(l, cache);
      if (r.ok) { v += r.valeur; i += r.investi; if (r.varJour != null) jour += r.varJour; }
    }
    if (ids.length === 1) nom = choisies[0]?.nom || 'Sélection';
    else {
      const tits = new Set(choisies.map(l => titulaireDe(l)));
      const envs = new Set(choisies.map(l => l.enveloppe || 'Autre'));
      nom = (tits.size === 1 && [...tits][0]) ? [...tits][0]
        : envs.size === 1 ? [...envs][0] : `Sélection (${ids.length})`;
    }
  } else {
    // « Tous » = mes lignes ; « Famille » = moi + enfants ; « Enfants » = eux seuls
    for (const l of lignes) {
      const t = titulaireDe(l);
      if (_perfVue === 'tous' && t) continue;
      if (_perfVue === 'enfants' && !t) continue;
      const r = valoriser(l, cache);
      if (r.ok) { v += r.valeur; i += r.investi; if (r.varJour != null) jour += r.varJour; }
    }
    // Vue globale : versements nets (comme l'accueil TR) — les gains reinvestis
    // sont a moi, ils ne s'appliquent pas a la vue Enfants
    if (_perfVue !== 'enfants') i -= Number(store.get('perfLive')?.gainsRealises) || 0;
    if (_perfVue === 'famille') nom = 'Famille';
    if (_perfVue === 'enfants') nom = 'Enfants';
  }
  const pv = v - i;
  const pct = i > 0 ? pv / i * 100 : null;
  const titre = document.getElementById('pl-recap-titre');
  if (titre) titre.textContent = nom ? `Valeur — ${nom}` : 'Valeur totale';
  elV.textContent = fmtTuile(v);
  const elI = document.getElementById('pl-recap-investi');
  if (elI) elI.textContent = fmtTuile(i);
  const vert = (el, ok) => { if (el) { el.classList.toggle('text-accent-green', ok); el.classList.toggle('text-red-400', !ok); } };
  const elPv = document.getElementById('pl-recap-pv');
  if (elPv) { vert(elPv, pv >= 0); elPv.innerHTML = `${pv >= 0 ? '▲' : '▼'} ${fmtTuileSigne(pv)}`; }
  const elPct = document.getElementById('pl-recap-pv-pct');
  if (elPct) { vert(elPct, pv >= 0); elPct.textContent = pct != null ? fmtPct(pct, 2) : ''; }
  const elAn = document.getElementById('pl-recap-pv-an');
  if (elAn) {
    const portee = ids.length ? lignes.filter(l => _perfSelIds.has(l.id))
      : lignes.filter(l => _perfVue === 'famille' ? true : _perfVue === 'enfants' ? titulaireDe(l) : !titulaireDe(l));
    const tA = tauxAnnualise(portee.flatMap(l => l.apports || []), v);
    elAn.textContent = tA != null ? `soit ${fmtPct(tA, 2)}/an annualisé` : '';
  }
  const cartePv = document.getElementById('pl-recap-pv-carte');
  if (cartePv) cartePv.style.background = pv >= 0 ? 'rgba(47,107,79,.10)' : 'rgba(143,58,68,.10)';
  const sepPv = document.getElementById('pl-recap-pv-sep');
  if (sepPv) sepPv.style.background = pv >= 0 ? 'rgba(47,107,79,.4)' : 'rgba(143,58,68,.4)';
  const elJ = document.getElementById('pl-recap-jour');
  if (elJ) { vert(elJ, jour >= 0); elJ.innerHTML = `${jour >= 0 ? '▲' : '▼'} ${fmtTuileSigne(jour)}`; }
  const carteJour = document.getElementById('pl-recap-jour-carte');
  if (carteJour) carteJour.style.background = jour >= 0 ? 'rgba(47,107,79,.06)' : 'rgba(143,58,68,.06)';
}

// Affiche pastilles + graphique pour la selection courante.
// Multi-selection : cliquer des produits les cumule ; cliquer une etiquette
// d'enveloppe (PEA, AV…) selectionne/deselectionne tout le groupe.
function afficherPerf(store) {
  const h = _perfH;
  if (!h) return;
  for (const id of [..._perfSelIds]) if (!h.parLigne[id]) _perfSelIds.delete(id);
  const ids = [..._perfSelIds];
  let serie;
  if (ids.length) serie = serieSelection(h, ids);
  else if (_perfVue === 'famille') serie = { v: h.totVF || h.totV, i: h.totIF || h.totI };
  else if (_perfVue === 'enfants') serie = {
    v: (h.totVF || h.totV).map((x, k) => x - h.totV[k]),
    i: (h.totIF || h.totI).map((x, k) => x - h.totI[k]),
  };
  else serie = { v: h.totV, i: h.totI };
  const libelle = ids.length ? libelleSelection(store, h, ids)
    : (_perfVue === 'famille' ? 'Famille' : _perfVue === 'enfants' ? 'Enfants' : null);

  // Selecteur : « Tous » (moi), « Famille » (moi + enfants), puis mes produits
  // groupes par enveloppe, puis un groupe par enfant (etiquette a son prenom)
  const selEl = document.getElementById('pl-perf-sel');
  if (selEl) {
    const lignesAll = store.get('perfLive')?.lignes || [];
    const titulaireDeId = (id) => titulaireDe(lignesAll.find(x => x.id === id) || {});
    const parEnv = {};
    const parEnfant = {};
    for (const id of Object.keys(h.parLigne)) {
      const t = titulaireDeId(id);
      if (t) { (parEnfant[t] = parEnfant[t] || []).push(id); continue; }
      const env = envDeLigne(store, id);
      (parEnv[env] = parEnv[env] || []).push(id);
    }
    const ordreEnv = ['PEA', 'AV', 'PEE', 'CTO', 'Crypto', 'Autre'].filter(e => parEnv[e]);
    for (const e of Object.keys(parEnv)) if (!ordreEnv.includes(e)) ordreEnv.push(e);
    const nomsEnfants = Object.keys(parEnfant).sort();
    const pilule = (actif) => actif
      ? 'background:#1F3A5F;color:#F7F1E8;border-color:#1F3A5F;box-shadow:0 2px 6px rgba(31,58,95,.25)'
      : 'background:#FCFBF9;color:#39414C;border-color:rgba(85,94,107,.45)';
    const groupeHtml = (cle, attr, idsGrp) => {
      const toutPris = idsGrp.every(id => _perfSelIds.has(id));
      return `
        <div class="flex items-center gap-1 pl-1.5 border-l flex-shrink-0" style="border-color:rgba(85,94,107,.3)">
          <button ${attr}="${cle}" title="Tout ${cle}" class="text-[8.5px] font-bold uppercase tracking-wider px-1.5 py-1 rounded-md transition whitespace-nowrap"
            style="${toutPris && ids.length ? 'background:#947A36;color:#FCFBF9' : 'background:rgba(185,160,92,.14);color:#8A702E'}">${cle}</button>
          ${idsGrp.map(id => `
          <button data-perf-sel="${id}" class="text-[11px] font-semibold px-2 py-1 rounded-full border transition whitespace-nowrap" style="${pilule(_perfSelIds.has(id))}">${h.parLigne[id].nom}</button>`).join('')}
        </div>`;
    };
    const prenomPilule = (store.get('userInfo')?.prenom || '').trim() || 'Moi';
    selEl.innerHTML = `
      <button data-perf-vue="tous" class="text-[11px] font-semibold px-2 py-1 rounded-full border transition whitespace-nowrap" style="${pilule(!ids.length && _perfVue === 'tous')}">${prenomPilule}</button>
      ${nomsEnfants.length ? `
      <button data-perf-vue="famille" class="text-[11px] font-semibold px-2 py-1 rounded-full border transition whitespace-nowrap" style="${pilule(!ids.length && _perfVue === 'famille')}">Famille</button>
      <button data-perf-vue="enfants" class="text-[11px] font-semibold px-2 py-1 rounded-full border transition whitespace-nowrap" style="${pilule(!ids.length && _perfVue === 'enfants')}">Enfants</button>` : ''}
      ${ordreEnv.map(env => groupeHtml(env, 'data-perf-env', parEnv[env])).join('')}
      ${nomsEnfants.map(p => groupeHtml(p, 'data-perf-enf', parEnfant[p])).join('')}`;
    selEl.querySelectorAll('[data-perf-vue]').forEach(b => b.addEventListener('click', () => {
      _perfSelIds.clear(); _perfVue = b.dataset.perfVue; afficherPerf(store);
    }));
    selEl.querySelectorAll('[data-perf-sel]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.perfSel;
      if (_perfSelIds.has(id)) _perfSelIds.delete(id); else _perfSelIds.add(id);
      _perfVue = 'tous';
      afficherPerf(store);
    }));
    const basculeGroupe = (idsGrp) => {
      if (idsGrp.every(id => _perfSelIds.has(id))) idsGrp.forEach(id => _perfSelIds.delete(id));
      else idsGrp.forEach(id => _perfSelIds.add(id));
      _perfVue = 'tous';
      afficherPerf(store);
    };
    selEl.querySelectorAll('[data-perf-env]').forEach(b => b.addEventListener('click', () => basculeGroupe(parEnv[b.dataset.perfEnv] || [])));
    selEl.querySelectorAll('[data-perf-enf]').forEach(b => b.addEventListener('click', () => basculeGroupe(parEnfant[b.dataset.perfEnf] || [])));
    // Barre masquee : fondu sur le bord droit + chevrons cliquables quand le
    // contenu depasse (acces souris), molette = defilement horizontal
    const majFondu = () => {
      const deborde = selEl.scrollWidth > selEl.clientWidth + 4;
      const fin = selEl.scrollLeft + selEl.clientWidth >= selEl.scrollWidth - 4;
      selEl.classList.toggle('hz-fade-droite', deborde && !fin);
      const g = document.getElementById('pl-sel-gauche');
      const d = document.getElementById('pl-sel-droite');
      if (g) { g.classList.toggle('hidden', !(deborde && selEl.scrollLeft > 4)); g.classList.toggle('flex', deborde && selEl.scrollLeft > 4); }
      if (d) { d.classList.toggle('hidden', !(deborde && !fin)); d.classList.toggle('flex', deborde && !fin); }
    };
    selEl.addEventListener('scroll', majFondu, { passive: true });
    document.getElementById('pl-sel-gauche')?.addEventListener('click', () => selEl.scrollBy({ left: -260, behavior: 'smooth' }));
    document.getElementById('pl-sel-droite')?.addEventListener('click', () => selEl.scrollBy({ left: 260, behavior: 'smooth' }));
    selEl.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && selEl.scrollWidth > selEl.clientWidth + 4) {
        e.preventDefault();
        selEl.scrollLeft += e.deltaY;
      }
    }, { passive: false });
    majFondu();
  }
  majRecap(store);

  // Pastilles : du jour, periodes, et globale (depuis le debut).
  // Sur « Tous », la pastille Début inclut les gains deja realises.
  const gainsRealises = (!ids.length && _perfVue !== 'enfants') ? (Number(store.get('perfLive')?.gainsRealises) || 0) : 0;
  const periodes = [['Auj.', 1], ['7 j', 7], ['1 mois', 30], ['6 mois', 182], ['1 an', 365], ['Début', Infinity]];
  const chips = periodes.map(([lbl, j]) => {
    let g = gainPeriode(h.jours, serie.v, serie.i, j);
    if (g != null && j === Infinity) g += gainsRealises;
    const up = g != null && g >= 0;
    const coul = g == null ? 'text-gray-600' : up ? 'text-accent-green' : 'text-red-400';
    const fond = g == null ? 'rgba(240,238,233,.8)' : up ? 'rgba(47,107,79,.08)' : 'rgba(143,58,68,.10)';
    return `
      <span class="inline-flex flex-col items-center px-3 py-1 rounded-lg" style="background:${fond}">
        <span class="text-[8px] uppercase tracking-wider font-semibold text-gray-500 leading-tight">${lbl}</span>
        <span class="text-[11.5px] font-bold ${coul} tabular-nums leading-tight">${g == null ? '—' : `${up ? '▲' : '▼'} ${fmtSigne(g)}`}</span>
      </span>`;
  }).join('');
  const elChips = document.getElementById('pl-periodes');
  if (elChips) elChips.innerHTML = chips;

  document.querySelectorAll('#pl-perf-mode [data-perf-mode]').forEach(b => {
    const actif = b.dataset.perfMode === _perfMode;
    b.style.cssText = actif ? 'background:#1F3A5F;color:#F7F1E8' : 'background:#FCFBF9;color:#555E6B';
    b.setAttribute('aria-pressed', String(actif));
    b.onclick = () => {
      _perfMode = b.dataset.perfMode;
      try { localStorage.setItem('patrimoine-slv-perf-vue', _perfMode); } catch (e) { /* stockage indisponible */ }
      afficherPerf(store);
    };
  });

  // Graphique : position actuelle (investi + gains) vs investi seul.
  // On demarre au premier jour ou la serie existe (pas de plat a zero avant).
  let debut = serie.v.findIndex((x, i2) => x > 0 || serie.i[i2] > 0);
  if (debut < 0) debut = 0;
  debut = Math.max(0, debut - 1);
  const nUtil = h.jours.length - debut;
  const pas = Math.max(1, Math.ceil(nUtil / 240));
  const idxs = [];
  for (let i = debut; i < h.jours.length; i += pas) idxs.push(i);
  if (idxs[idxs.length - 1] !== h.jours.length - 1) idxs.push(h.jours.length - 1);
  const labels = idxs.map(i => new Date(h.jours[i]).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }));

  // Marqueurs DCA : un trait pointille vertical a chaque versement date de la
  // selection, avec le montant verse inscrit le long du trait (et repris dans
  // l'infobulle au survol de ce jour-la).
  const lignesSel = (store.get('perfLive')?.lignes || []).filter(l =>
    ids.length ? _perfSelIds.has(l.id)
      : _perfVue === 'famille' ? true
      : _perfVue === 'enfants' ? !!titulaireDe(l)
      : !titulaireDe(l));
  const versParJour = {};
  for (const l of lignesSel) {
    for (const a of (l.apports || [])) {
      if (a.date && Number(a.montant) > 0) versParJour[a.date] = (versParJour[a.date] || 0) + Number(a.montant);
    }
  }
  const marques = [];
  let kM = 0;
  for (const d of Object.keys(versParJour).sort()) {
    while (kM < idxs.length && h.jours[idxs[kM]] < d) kM++;
    if (kM >= idxs.length) break;
    const prev = marques[marques.length - 1];
    if (prev && prev.pos === kM) prev.montant += versParJour[d];
    else marques.push({ pos: kM, montant: versParJour[d] });
  }
  const marqueursDca = {
    id: 'marqueursDca',
    afterDatasetsDraw(chart) {
      const area = chart.chartArea, xs = chart.scales.x;
      if (!area || !xs || !marques.length) return;
      const c = chart.ctx;
      c.save();
      // Les traits d'abord
      c.strokeStyle = 'rgba(148,122,54,.45)';
      c.lineWidth = 1;
      c.setLineDash([2, 4]);
      for (const m of marques) {
        const px = xs.getPixelForValue(m.pos);
        if (px < area.left - 1 || px > area.right + 1) continue;
        c.beginPath();
        c.moveTo(px, area.top);
        c.lineTo(px, area.bottom);
        c.stroke();
      }
      // Puis un simple point or en haut de chaque trait — le montant du
      // versement n'apparait qu'au survol, dans l'infobulle du jour.
      c.setLineDash([]);
      c.fillStyle = '#947A36';
      for (const m of marques) {
        const px = xs.getPixelForValue(m.pos);
        if (px < area.left - 1 || px > area.right + 1) continue;
        c.beginPath();
        c.arc(px, area.top + 5, 2.5, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    },
  };

  // Couleur de la courbe : vert si la selection est en gain aujourd'hui
  // (valeur >= investi), rouge charte si elle est en perte — comme les tuiles
  const n9 = h.jours.length - 1;
  const enPerte = (serie.v[n9] || 0) < (serie.i[n9] || 0);
  const coulCourbe = enPerte ? '#8F3A44' : '#2F6B4F';
  const euro2 = (v) => Math.abs(v).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

  // « Gain seul » : valeur moins versements. L'escalier des apports disparaît,
  // il ne reste que ce que les marchés ont donné (vert) ou repris (rouge).
  if (_perfMode === 'gain') {
    const gains = idxs.map(i => Math.round((serie.v[i] - serie.i[i]) * 100) / 100);
    const dernier = gains.length - 1;
    const coulDe = (v) => (v < 0 ? '#8F3A44' : '#2F6B4F');
    createChart('pl-chart-perf', {
      plugins: [etiquettesFin([{ nom: 'aujourd’hui', valeur: gains[dernier], texte: `${gains[dernier] >= 0 ? '+' : '−'}${Math.round(Math.abs(gains[dernier])).toLocaleString('fr-FR')} €`, index: dernier, couleur: coulDe(gains[dernier]), fort: true }])],
      type: 'line',
      data: { labels, datasets: [{
        label: libelle ? `${libelle} — gain` : 'Gain', data: gains, borderWidth: 2.25, tension: 0, pointRadius: 0, pointHitRadius: 8,
        borderColor: coulDe(gains[dernier]), segment: { borderColor: (c) => coulDe((c.p0.parsed.y + c.p1.parsed.y) / 2) },
        fill: { target: 'origin', above: 'rgba(47,107,79,.13)', below: 'rgba(143,58,68,.14)' },
      }] },
      options: {
        layout: { padding: (c) => ({ top: 6, right: c.chart.width >= 560 ? 88 : 8 }) },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#7C828C', font: { size: 11 }, maxTicksLimit: window.innerWidth < 640 ? 5 : 8, maxRotation: 0 } },
          y: { grace: '8%', grid: { color: (c) => (c.tick?.value === 0 ? 'rgba(85,94,107,.75)' : 'rgba(173,170,161,.25)') },
            ticks: { color: '#7C828C', font: { size: 11 }, maxTicksLimit: 6, callback: v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtAxeEuro(Math.abs(v)) } },
        },
        plugins: {
          legend: { display: false },
          tooltip: { ...INFOBULLE, callbacks: {
            title: (its) => its.length ? new Date(h.jours[idxs[its[0].dataIndex]]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '',
            label: (it) => `Gain : ${it.parsed.y >= 0 ? '+' : '−'}${euro2(it.parsed.y)}`,
            afterLabel: (it) => { const i = idxs[it.dataIndex]; return `Valeur : ${euro2(serie.v[i])}\nInvesti : ${euro2(serie.i[i])}`; },
            footer: (its) => { const m = its.length ? marques.find(x => x.pos === its[0].dataIndex) : null; return m ? `Versement : +${euro2(m.montant)}` : ''; },
          } },
        },
        interaction: { mode: 'index', intersect: false },
      },
    });
    return;
  }

  createChart('pl-chart-perf', {
    plugins: [marqueursDca],
    type: 'line',
    data: {
      labels,
      datasets: [
        // Valeur : aire pleine en degrade jusqu'en bas (facon TR) ;
        // Investi : escalier ardoise bien visible par-dessus.
        { label: libelle ? `${libelle} — valeur` : 'Valeur (investi + gains)', data: idxs.map(i => Math.round(serie.v[i] * 100) / 100), borderColor: coulCourbe, borderWidth: 2.5, fill: 'origin', backgroundColor: (ctx2) => createVerticalGradient(ctx2.chart.ctx, coulCourbe, 0.32, 0.02), tension: 0.25, pointRadius: 0, pointHitRadius: 8 },
        { label: 'Investi', data: idxs.map(i => Math.round(serie.i[i] * 100) / 100), borderColor: '#555E6B', borderDash: [6, 4], borderWidth: 2, stepped: true, fill: false, pointRadius: 0, pointHitRadius: 8 },
      ],
    },
    options: {
      scales: {
        x: { grid: { display: false }, ticks: { color: '#9AA0AA', font: { size: 9 }, maxTicksLimit: 8, maxRotation: 0 } },
        y: { min: 0, grace: '10%', grid: { color: 'rgba(173,170,161,.25)' }, ticks: { color: '#9AA0AA', font: { size: 9 }, callback: v => v >= 1000 ? (Math.round(v / 100) / 10).toLocaleString('fr-FR') + ' k€' : Math.round(v) + ' €' } },
      },
      plugins: {
        legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 7, boxHeight: 7, color: '#39414C', font: { size: 10, family: 'Inter' }, padding: 10 } },
        tooltip: { callbacks: { footer: (items) => {
          const out = [];
          if (items.length >= 2) {
            const ecart = items[0].parsed.y - items[1].parsed.y;
            out.push(`Gain : ${ecart >= 0 ? '+' : '−'}${Math.abs(ecart).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
          }
          const m = items.length ? marques.find(x => x.pos === items[0].dataIndex) : null;
          if (m) out.push(`Versement : +${m.montant.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
          return out.join('\n');
        } } },
      },
      interaction: { mode: 'index', intersect: false },
    },
  });
}

async function majPerf(store) {
  const zone = document.getElementById('pl-perf');
  if (!zone || _perfEnCours) return;
  _perfEnCours = true;
  try {
    const h = await reconstituerHistorique(store);
    const zone2 = document.getElementById('pl-perf'); // le DOM a pu etre re-rendu
    if (!zone2) return;
    if (!h) {
      // Pas encore de ligne valorisable : au lieu de disparaitre, on explique quoi faire
      const lignesTot = store.get('perfLive')?.lignes || [];
      if (lignesTot.some(l => l.regime === 'auto' || l.regime === 'crypto')) {
        zone2.classList.remove('hidden');
        zone2.innerHTML = `
          <p class="text-[11.5px] text-gray-500 leading-relaxed">📈 <span class="font-semibold text-gray-300">Ta courbe de performance et tes gains (jour, 7 j, 1 mois, 6 mois, 1 an) apparaîtront ici</span>
          dès qu'au moins une ligne à cours automatique aura sa <span class="text-amber-400 font-semibold">quantité renseignée (✎)</span> —
          et avec tes versements datés, l'historique sera exact depuis le premier jour.</p>`;
      } else {
        zone2.classList.add('hidden');
      }
      return;
    }
    zone2.classList.remove('hidden');

    const note = document.getElementById('pl-perf-note');
    if (note) note.classList.toggle('hidden', !h.note);

    _perfH = h;
    afficherPerf(store);
  } finally {
    _perfEnCours = false;
  }
}

// ---------- rendu ----------
const BADGES = {
  auto: '<span class="text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-accent-green/10 text-accent-green">auto</span>',
  crypto: '<span class="text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-accent-green/10 text-accent-green">auto</span>',
  annuel: '<span class="text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-blue-500/10 text-accent-blue">revalo annuelle</span>',
  manuel: '<span class="text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400">vl manuelle</span>',
};

// Pastille de variation du jour : ▲ 0,62 % / ▼ 0,79 %
function pastilleVar(pct) {
  if (pct == null || !isFinite(pct)) return '';
  const up = pct >= 0;
  const s = Math.abs(pct).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `<span class="inline-flex items-center gap-0.5 text-[9.5px] font-bold px-1.5 py-[1px] rounded-md ${up ? 'text-accent-green' : 'text-red-400'}" style="background:${up ? 'rgba(47,107,79,.1)' : 'rgba(143,58,68,.12)'}">${up ? '▲' : '▼'} ${s} %</span>`;
}
function flechePv(v) { return v == null ? '' : v >= 0 ? '▲ ' : '▼ '; }
const MANQUE_TXT = { quantite: 'quantité à renseigner', vl: 'VL à saisir', valeur: 'valeur à saisir', cours: 'cours indisponible' };

function infosLigne(l, cache) {
  const v = valoriser(l, cache);
  return {
    v,
    pvCls: v.pv == null ? 'text-gray-500' : (v.pv >= 0 ? 'text-accent-green' : 'text-red-400'),
    pvPct: (v.pv != null && v.investi > 0) ? (v.pv / v.investi * 100) : null,
    sousTitre: (l.regime === 'crypto' ? (l.coinId || '') : (l.isin || '')) + (l.enveloppe ? ((l.isin || l.coinId) ? ' · ' : '') + l.enveloppe : ''),
    cliquable: l.regime === 'auto' && l.isin,
    deplie: _histoOuverts.has(l.id),
    aCompleter: !v.ok && v.manque !== 'cours',
  };
}

function coursHtml(l, v) {
  if (l.regime === 'manuel') return v.cours ? `${formatCurrency(v.cours)} <span class="text-[9px] text-gray-600">VL du ${l.vlDate ? new Date(l.vlDate).toLocaleDateString('fr-FR') : '—'}</span>` : '<span class="text-gray-600">VL à saisir</span>';
  if (l.regime === 'annuel') {
    if (v.estime) return `<span style="color:#947A36">≈ estimé ${(Number(l.tauxAnnuel) || 0).toLocaleString('fr-FR')} %/an</span> <span class="text-[9px] text-gray-600">depuis le ${l.valeurDate ? new Date(l.valeurDate).toLocaleDateString('fr-FR') : '—'}</span>`;
    return '<span class="text-gray-600">saisie annuelle</span>';
  }
  if (v.cours != null) {
    // Date du cours : visible sur chaque ligne, et teintée bronze quand la
    // source retarde (≥ 2 jours — les week-ends ne déclenchent pas l'alerte)
    let horodatage = '';
    if (l.regime === 'crypto' && v.ts) {
      horodatage = `à ${new Date(v.ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
    } else if (v.date) {
      // En retard = plus vieux que la dernière séance de bourse attendue
      // (la clôture de la veille est normale ; le vendredi l'est un lundi)
      const prec = new Date();
      do { prec.setDate(prec.getDate() - 1); } while (prec.getDay() === 0 || prec.getDay() === 6);
      const retarde = v.date < `${prec.getFullYear()}-${String(prec.getMonth() + 1).padStart(2, '0')}-${String(prec.getDate()).padStart(2, '0')}`;
      // « clôture du … » : justETF publie les cours de clôture — en journée,
      // la dernière clôture est celle de la veille, c'est normal (pas un retard)
      const aujourdHui = new Date().toISOString().slice(0, 10);
      const libelle = v.date === aujourdHui ? 'cours du' : 'clôture du';
      horodatage = `<span${retarde ? ' style="color:#947A36" title="La place de cotation suivie n\u2019a pas coté depuis — l\u2019écart avec ton courtier peut être plus grand que d\u2019habitude"' : ' title="Date de la dernière cotation publiée par la source — la clôture de la veille est le rythme normal de justETF"'}>${libelle} ${new Date(v.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}</span>`;
    }
    return `${formatCurrency(v.cours)} ${pastilleVar(v.varPct)}${horodatage ? ` <span class="text-[9px] text-gray-600">${horodatage}</span>` : ''}`;
  }
  return `<span class="text-amber-400">cours indisponible</span>`;
}

function ligneHtml(l, cache) {
  const { v, pvCls, pvPct, sousTitre, cliquable, deplie } = infosLigne(l, cache);
  const incomplet = !v.ok;
  return `
    <tr class="border-b border-dark-400/20 hover:bg-dark-600/30 transition ${cliquable ? 'cursor-pointer' : ''}" data-ligne="${l.id}" ${cliquable ? `data-histo="${l.isin}"` : ''}>
      <td class="py-2.5 pl-4 pr-2 text-left">
        <div class="flex items-center gap-2">
          ${cliquable ? `<span class="text-[9px] text-accent-blue transition-transform ${deplie ? 'rotate-90' : ''}" style="display:inline-block">▶</span>` : '<span class="w-2"></span>'}
          <div>
            <div class="flex items-center gap-2"><span class="text-[13px] font-semibold text-gray-100">${l.nom}</span>${BADGES[l.regime] || ''}</div>
            <div class="text-[10px] text-gray-600">${sousTitre}</div>
          </div>
        </div>
      </td>
      <td class="py-2.5 px-2 text-right text-xs text-gray-400 tabular-nums">${l.regime === 'annuel' ? '—' : (Number(l.quantite) > 0 ? fmtQte(l.quantite) : '—')}</td>
      <td class="py-2.5 px-2 text-right text-xs text-gray-400 tabular-nums">${formatCurrency(v.investi)}</td>
      <td class="py-1.5 px-2 text-center">
        ${(l.regime === 'auto' && l.isin) || (l.regime === 'crypto' && l.coinId) ? `
        <div class="inline-flex items-center gap-1.5 align-middle">
          <span data-spark-pct="${l.id}" class="text-[9px] font-bold tabular-nums whitespace-nowrap"></span>
          <svg data-spark="${l.id}" width="110" height="30" viewBox="0 0 110 30" class="inline-block flex-shrink-0"></svg>
        </div>` : ''}
      </td>
      <td class="py-2.5 pl-4 pr-2 text-left text-xs text-gray-300 tabular-nums whitespace-nowrap">${coursHtml(l, v)}</td>
      ${incomplet
        ? `<td colspan="2" class="py-2.5 px-2 text-right"><button data-edit="${l.id}" class="text-[11px] font-semibold text-amber-400 hover:opacity-70 transition">✎ ${MANQUE_TXT[v.manque] || 'à compléter'}</button></td>`
        : `<td class="py-2.5 px-2 text-right text-[13px] font-bold text-gray-100 tabular-nums">${v.estime ? '<span style="color:#947A36">≈</span> ' : ''}${formatCurrency(v.valeur)}</td>
      <td class="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
        <div class="text-xs font-bold ${pvCls}">${flechePv(v.pv)}${fmtSigne(v.pv)}</div>
        ${pvPct != null ? `<div class="text-[10px] ${pvCls} opacity-75">${fmtPct(pvPct, 2)}</div>` : ''}
        ${(() => { const tA = v.ok ? tauxAnnualise(l.apports, v.valeur) : null; return tA != null ? `<div class="text-[9px] text-gray-500 tabular-nums">${fmtPct(tA, 1)}/an</div>` : ''; })()}
      </td>`}
      <td class="py-2.5 pl-1 pr-3 text-right w-8">
        <button data-edit="${l.id}" class="text-gray-600 hover:text-gray-300 transition p-1" title="Modifier">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
        </button>
      </td>
    </tr>
    ${deplie ? `<tr data-panneau="${l.id}"><td colspan="8" class="px-6 py-4" style="background:rgba(240,238,233,.5)"><div data-histo-corps="${l.isin}" class="text-xs text-gray-500">Chargement de l'historique…</div></td></tr>` : ''}`;
}

// Carte mobile : lecture en deux lignes, sans tableau
function carteHtml(l, cache) {
  const { v, pvCls, pvPct, sousTitre, cliquable, deplie } = infosLigne(l, cache);
  const droite = v.ok
    ? `<div class="text-[15px] font-bold text-gray-100 tabular-nums">${v.estime ? '<span style="color:#947A36">≈</span> ' : ''}${formatCurrency(v.valeur)}</div>
       <div class="text-[11px] font-bold ${pvCls} tabular-nums">${flechePv(v.pv)}${fmtSigne(v.pv)}${pvPct != null ? ` <span class="font-semibold opacity-75">· ${fmtPct(pvPct, 2)}</span>` : ''}</div>`
    : `<button data-edit="${l.id}" class="text-[11px] font-semibold ${v.manque === 'cours' ? 'text-amber-400' : 'text-amber-400'}">✎ ${MANQUE_TXT[v.manque] || 'à compléter'}</button>`;
  return `
    <div class="px-4 py-3 ${cliquable ? 'cursor-pointer active:bg-dark-600/30' : ''}" data-ligne="${l.id}" ${cliquable ? `data-histo="${l.isin}"` : ''}>
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap"><span class="text-[13px] font-semibold text-gray-100">${l.nom}</span>${BADGES[l.regime] || ''}</div>
          <div class="text-[10px] text-gray-600 truncate">${sousTitre}</div>
        </div>
        <div class="text-right flex-shrink-0">${droite}</div>
      </div>
      <div class="flex items-center justify-between mt-1.5 text-[11px] text-gray-500 tabular-nums">
        <span class="whitespace-nowrap">${coursHtml(l, v)}</span>
        <span class="flex items-center gap-1.5">${l.regime === 'annuel' ? '' : (Number(l.quantite) > 0 ? `${fmtQte(l.quantite)} × · ` : '')}investi ${formatCurrency(v.investi)}
          <button data-edit="${l.id}" class="text-gray-600 hover:text-gray-300 transition p-0.5" title="Modifier">
            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
        </span>
      </div>
    </div>
    ${deplie ? `<div class="px-4 py-3" style="background:rgba(240,238,233,.5)"><div data-histo-corps="${l.isin}" class="text-xs text-gray-500">Chargement de l'historique…</div></div>` : ''}`;
}

function contenuHtml(store) {
  const lignes = store.get('perfLive')?.lignes || [];
  const cache = lireCache(CACHE_COURS);

  if (!lignes.length) {
    return `
      <div class="card-dark rounded-2xl p-10 border border-dark-400/30 text-center">
        <div class="text-4xl mb-3">📈</div>
        <h3 class="text-lg font-semibold text-gray-100 mb-2">Aucune ligne suivie pour l'instant</h3>
        <p class="text-sm text-gray-500 max-w-md mx-auto mb-5">Ajoute chaque ligne de placement une seule fois (nom, ISIN, quantité détenue, montant investi) — ensuite Horizon récupère les cours tout seul, à chaque ouverture de cette page.</p>
        <div class="flex items-center justify-center gap-3 flex-wrap">
          <button data-import class="px-5 py-2.5 btn-or rounded-xl text-sm font-medium">⬇ Importer mes placements de Projection</button>
          <button data-add-ligne class="px-4 py-2.5 rounded-xl text-sm font-medium text-accent-green bg-accent-green/10 hover:bg-accent-green/20 transition">+ Ajouter à la main</button>
        </div>
      </div>`;
  }

  // Recap — uniquement sur MES lignes completes (les enfants ont leurs
  // sections et leur vue a eux, jamais melanges aux tuiles du haut)
  let totV = 0, totI = 0, totJour = 0, aCompleter = 0, sansCours = 0, tsMin = null;
  for (const l of lignes) {
    const v = valoriser(l, cache);
    if (v.ts) tsMin = tsMin == null ? v.ts : Math.min(tsMin, v.ts);
    if (!v.ok) {
      if (v.manque === 'cours') sansCours++; else aCompleter++;
      continue;
    }
    if (titulaireDe(l)) continue;
    totV += v.valeur;
    totI += v.investi;
    if (v.varJour != null) totJour += v.varJour;
  }
  // Comme TR : les lignes vivent sur le COUT d'acquisition (+values par
  // position identiques a TR), le recap global sur les VERSEMENTS NETS —
  // gainsRealises = plus-values deja encaissees sur des ventes et reinvesties.
  const gainsRealises = Number(store.get('perfLive')?.gainsRealises) || 0;
  const totNet = totI - gainsRealises;
  const pvAffiche = totV - totNet;
  const pvPct = totNet > 0 ? pvAffiche / totNet * 100 : null;

  // Sections par plateforme, avec sous-total et detail par enveloppe
  // (pour comparer d'un coup d'oeil avec le total affiche par chaque appli)
  const enTeteSection = (pf, ls) => {
    const parEnv = {};
    let tot = 0;
    for (const l of ls) {
      const v = valoriser(l, cache);
      if (!v.ok) continue;
      tot += v.valeur;
      const env = l.enveloppe || 'Autre';
      parEnv[env] = (parEnv[env] || 0) + v.valeur;
    }
    if (!(tot > 0)) return pf;
    const envs = Object.entries(parEnv).sort((a, b) => b[1] - a[1]);
    const detail = envs.length > 1 ? ` <span class="font-semibold normal-case tracking-normal text-gray-600">(${envs.map(([e, v]) => `${e} ${formatCurrency(v)}`).join(' · ')})</span>` : '';
    return `<span class="flex items-center justify-between gap-2 flex-wrap"><span>${pf}</span><span class="font-bold normal-case tracking-normal text-gray-400 tabular-nums">${formatCurrency(tot)}${detail}</span></span>`;
  };
  // Mes sections par plateforme, puis une section par enfant (titulaire)
  const miennes = lignes.filter(l => !titulaireDe(l));
  const enfantsNoms = [...new Set(lignes.filter(l => titulaireDe(l)).map(l => titulaireDe(l)))].sort();
  const ordre = [...PLATEFORMES.slice(0, 3), ...[...new Set(miennes.map(l => l.plateforme || 'Autre'))].filter(p => !PLATEFORMES.slice(0, 3).includes(p)).sort()];
  const monPrenom = (store.get('userInfo')?.prenom || '').trim() || 'Moi';
  // Une seule banniere a mon nom (fond or, comme les enfants), puis les
  // plateformes en sous-titres neutres — sans repeter le prenom
  const FOND_PERSONNE = 'rgba(185,160,92,.14)';
  const FOND_PLATEFORME = 'rgba(240,238,233,.75)';
  const teteTr = (contenu, fond) => `
      <tr><td colspan="8" class="text-left text-[10px] uppercase tracking-widest font-bold text-gray-500 px-4 py-1.5" style="background:${fond}">${contenu}</td></tr>`;
  const teteDiv = (contenu, fond) => `
      <div class="text-[10px] uppercase tracking-widest font-bold text-gray-500 px-4 py-1.5" style="background:${fond}">${contenu}</div>`;
  const blocs = [];
  if (miennes.length) {
    blocs.push({ tete: enTeteSection(`👤 ${monPrenom}`, miennes), fond: FOND_PERSONNE, ls: [] });
    for (const pf of ordre) {
      const ls = miennes.filter(l => (l.plateforme || 'Autre') === pf);
      if (ls.length) blocs.push({ tete: enTeteSection(pf, ls), fond: FOND_PLATEFORME, ls });
    }
  }
  for (const prenom of enfantsNoms) {
    const ls = lignes.filter(l => titulaireDe(l) === prenom);
    blocs.push({ tete: enTeteSection(`👤 ${prenom}`, ls), fond: FOND_PERSONNE, ls });
  }
  const sections = blocs.map(b => teteTr(b.tete, b.fond) + b.ls.map(l => ligneHtml(l, cache)).join('')).join('');
  const cartes = blocs.map(b => teteDiv(b.tete, b.fond) + (b.ls.length ? `<div class="divide-y divide-dark-400/15">${b.ls.map(l => carteHtml(l, cache)).join('')}</div>` : '')).join('');

  return `
    <div class="card-dark rounded-2xl border border-dark-400/30 overflow-hidden">
      <div class="px-5 py-3.5 border-b border-dark-400/30 flex items-center justify-between flex-wrap gap-2">
        <div class="flex items-center gap-3">
          <span id="pl-fraicheur" class="text-[11px] text-gray-500">${_refreshEnCours ? '⟳ mise à jour…' : (tsMin ? `<span class="hz-badge-live"><span class="hz-dot-live"></span><span class="text-[11.5px] font-bold" style="color:#2F6B4F">Cours mis à jour le ${fmtMajCours(tsMin)}</span><span class="text-[10.5px]" style="color:#4F7A63">(${ilYA(tsMin)})</span></span>` : 'cours non chargés')}${sansCours ? ` · <span class="text-amber-400">${sansCours} sans cours</span>` : ''}</span>
          <button data-refresh class="text-[11.5px] font-semibold transition hover:opacity-70 whitespace-nowrap" style="color:#B9A05C">↻ Actualiser</button>
        </div>
        <div class="flex items-center gap-4">
          <button data-import class="text-[11.5px] font-semibold text-accent-blue hover:opacity-70 transition">⬇ Importer</button>
          <button data-add-ligne class="text-[11.5px] font-semibold text-accent-green hover:opacity-70 transition">+ Ajouter une ligne</button>
        </div>
      </div>
      <div class="px-4 sm:px-5 py-4 border-b border-dark-400/30 grid grid-cols-2 lg:grid-cols-[1fr_1fr_1.5fr_0.9fr] gap-2.5">
        <div class="rounded-xl px-4 py-3" style="background:rgba(240,238,233,.65)">
          <div id="pl-recap-titre" class="text-[9px] uppercase tracking-widest font-semibold text-gray-500 mb-0.5">Valeur totale</div>
          <div id="pl-recap-valeur" class="font-bold text-gray-100 tabular-nums" style="font-family:'Fraunces',Georgia,serif;font-size:clamp(1.05rem,4vw,1.5rem);line-height:1.25">${fmtTuile(totV)}</div>
        </div>
        <div class="rounded-xl px-4 py-3" style="background:rgba(240,238,233,.65)">
          <div class="text-[9px] uppercase tracking-widest font-semibold text-gray-500 mb-0.5">Investi <button data-gains-realises class="text-accent-blue normal-case tracking-normal text-[11px] px-1" title="Gains réalisés réinvestis">✎</button></div>
          <div id="pl-recap-investi" class="font-bold text-gray-200 tabular-nums" style="font-family:'Fraunces',Georgia,serif;font-size:clamp(1.05rem,4vw,1.5rem);line-height:1.25">${fmtTuile(totNet)}</div>
          ${gainsRealises > 0 ? `<div id="pl-recap-investi-note" class="text-[9px] text-gray-600 tabular-nums">+ ${formatCurrency(gainsRealises)} de gains réinvestis</div>` : '<div id="pl-recap-investi-note" class="hidden"></div>'}
        </div>
        <div id="pl-recap-pv-carte" class="rounded-xl px-4 py-3" style="background:${pvAffiche >= 0 ? 'rgba(47,107,79,.10)' : 'rgba(143,58,68,.10)'}">
          <div class="text-[9px] uppercase tracking-widest font-semibold ${pvAffiche >= 0 ? 'text-accent-green' : 'text-red-400'} opacity-80 mb-0.5">Plus-value${gainsRealises > 0 ? '' : ' latente'}</div>
          <div class="flex items-center gap-2 flex-wrap">
            <div id="pl-recap-pv" class="font-bold ${pvAffiche >= 0 ? 'text-accent-green' : 'text-red-400'} tabular-nums whitespace-nowrap" style="font-family:'Fraunces',Georgia,serif;font-size:clamp(1rem,3.6vw,1.4rem);line-height:1.3">${pvAffiche >= 0 ? '▲' : '▼'} ${fmtTuileSigne(pvAffiche)}</div>
            <div id="pl-recap-pv-sep" class="w-px self-stretch" style="background:${pvAffiche >= 0 ? 'rgba(47,107,79,.4)' : 'rgba(143,58,68,.4)'}"></div>
            <div id="pl-recap-pv-pct" class="font-bold ${pvAffiche >= 0 ? 'text-accent-green' : 'text-red-400'} tabular-nums whitespace-nowrap" style="font-family:'Fraunces',Georgia,serif;font-size:clamp(0.9rem,3.1vw,1.2rem);line-height:1.3">${pvPct != null ? fmtPct(pvPct, 2) : ''}</div>
          </div>
          <div id="pl-recap-pv-an" class="text-[10px] text-gray-500 tabular-nums mt-0.5">${(() => { const tA = tauxAnnualise(lignes.filter(l => !titulaireDe(l)).flatMap(l => l.apports || []), totV); return tA != null ? `soit ${fmtPct(tA, 2)}/an annualisé` : ''; })()}
          </div>
        </div>
        <div id="pl-recap-jour-carte" class="rounded-xl px-4 py-3" style="background:${totJour >= 0 ? 'rgba(47,107,79,.06)' : 'rgba(143,58,68,.06)'}">
          <div class="text-[9px] uppercase tracking-widest font-semibold text-gray-500 mb-0.5">Aujourd'hui</div>
          <div id="pl-recap-jour" class="font-bold ${totJour >= 0 ? 'text-accent-green' : 'text-red-400'} tabular-nums" style="font-family:'Fraunces',Georgia,serif;font-size:clamp(1.05rem,4vw,1.5rem);line-height:1.25">${totJour >= 0 ? '▲' : '▼'} ${fmtTuileSigne(totJour)}</div>
        </div>
      </div>
      <div id="pl-perf" class="px-5 py-4 border-b border-dark-400/30 hidden">
        <div class="flex items-center justify-between flex-wrap gap-2 mb-2.5">
          <div class="flex items-center gap-3 flex-wrap">
            <span class="text-[10px] uppercase tracking-widest font-semibold text-gray-500">Ma performance</span>
            <div class="inline-flex rounded-lg overflow-hidden border shrink-0" style="border-color:#CFCBC0" id="pl-perf-mode">
              <button data-perf-mode="valeur" class="px-3 py-1.5 text-[12px] font-semibold transition" title="La valeur de tes placements et ce que tu as versé">Valeur et investi</button>
              <button data-perf-mode="gain" class="px-3 py-1.5 text-[12px] font-semibold transition" title="Seulement ce que tes placements ont gagné ou perdu, sans les versements">Gain seul</button>
            </div>
          </div>
          <div id="pl-periodes" class="flex gap-1.5 flex-wrap"></div>
        </div>
        <div class="relative mb-1.5">
          <div id="pl-perf-sel" class="flex items-center gap-1 overflow-x-auto hz-scroll-sans-barre pb-1"></div>
          <button id="pl-sel-gauche" class="hidden absolute -left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full shadow-md items-center justify-center text-[13px] text-gray-400 hover:text-gray-100 transition" style="background:#FCFBF9;border:1px solid rgba(173,170,161,.5)">◂</button>
          <button id="pl-sel-droite" class="hidden absolute -right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full shadow-md items-center justify-center text-[13px] text-gray-400 hover:text-gray-100 transition" style="background:#FCFBF9;border:1px solid rgba(173,170,161,.5)">▸</button>
        </div>
        <div class="relative" style="height:200px"><canvas id="pl-chart-perf"></canvas></div>
        <p id="pl-perf-note" class="text-[9.5px] text-gray-600 mt-1.5 hidden">Lignes sans versements datés : quantité supposée constante sur la période — date tes versements (✎) pour un historique exact.</p>
      </div>
      <div class="sm:hidden">${cartes}</div>
      <div class="overflow-x-auto hidden sm:block">
        <table class="w-full" style="min-width:680px">
          <thead><tr class="border-b border-dark-400/40">
            <th class="text-left text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 pl-4 pr-2">Ligne</th>
            <th class="text-right text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 px-2">Quantité</th>
            <th class="text-right text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 px-2">Investi</th>
            <th class="text-center text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 px-2" title="Fenêtre des mini-graphes — change toutes les lignes d'un coup">
              <span class="inline-flex items-center gap-1 whitespace-nowrap">
                <button data-spark-prev class="px-1 text-[10px] text-gray-500 hover:text-gray-200 transition">◂</button>
                <span id="pl-spark-fen">${(SPARK_FENETRES.find(f => f.id === _sparkFenetre) || SPARK_FENETRES[1]).titre}</span>
                <button data-spark-next class="px-1 text-[10px] text-gray-500 hover:text-gray-200 transition">▸</button>
              </span>
            </th>
            <th class="text-left text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 pl-4 pr-2 whitespace-nowrap" title="Cours à l'instant">Cours du jour</th>
            <th class="text-right text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 px-2">Valeur</th>
            <th class="text-right text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 px-2">+/- value</th>
            <th class="py-2 pl-1 pr-3"></th>
          </tr></thead>
          <tbody>${sections}</tbody>
        </table>
      </div>
    </div>
    ${expositionHtml(store, cache)}
    ${(() => {
      // Frais annuels estimes : % deja renseignes dans les fiches placements
      // (fraisAnnuels), appliques aux valorisations du jour — zero double saisie
      const placTous = [...(store.get('actifs.placements') || []).map(p => ({ p, tit: '' })),
        ...((store.get('donationConfig') || {}).enfants || []).flatMap(e => (e.placements || []).map(p => ({ p, tit: (e.prenom || '').trim() })))];
      const detailFrais = [];
      const sansFrais = [];
      let frais = 0;
      for (const l of lignes) {
        const v = valoriser(l, cache);
        if (!v.ok || !(v.valeur > 0)) continue;
        const isinL = (l.isin || '').toUpperCase();
        const nomL = (l.nom || '').trim().toLowerCase();
        const m = placTous.find(x => x.tit === titulaireDe(l) && ((isinL && String(x.p.isin || x.p.ticker || '').toUpperCase() === isinL) || (x.p.nom || '').trim().toLowerCase() === nomL));
        const pct = Number(m?.p?.fraisAnnuels) || 0;
        if (pct > 0) {
          const e = v.valeur * pct / 100;
          frais += e;
          detailFrais.push({ nom: l.nom, tit: titulaireDe(l), pct, eur: e, valeur: v.valeur });
        } else if (l.regime !== 'crypto') {
          sansFrais.push(l.nom + (titulaireDe(l) ? ` (${titulaireDe(l)})` : ''));
        }
      }
      if (!(frais > 0.5)) return '';
      detailFrais.sort((a, b) => b.eur - a.eur);
      return `
    <details class="card-dark rounded-2xl border border-dark-400/30 mt-3 overflow-hidden group/frais">
      <summary class="px-5 py-3.5 cursor-pointer select-none flex items-center justify-between gap-3" style="list-style:none">
        <span class="text-[11px] uppercase tracking-widest font-bold text-gray-500">💸 Frais annuels estimés</span>
        <span class="flex items-center gap-3">
          <span class="text-[13px] font-bold tabular-nums" style="color:#8A702E">${formatCurrency(frais)} / an</span>
          <svg class="w-3 h-3 text-gray-600 transition-transform group-open/frais:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
        </span>
      </summary>
      <div class="px-5 pb-4 border-t border-dark-400/25 pt-3">
        <p class="text-[10.5px] text-gray-500 mb-2.5">Ce que tes supports te coûtent chaque année en frais de gestion : les % renseignés dans la fiche de chaque placement (Projection), appliqués aux valorisations du jour. Invisibles sur ton relevé — déjà déduits des cours — mais bien réels sur 30 ans.</p>
        ${detailFrais.map(d => `
        <div class="flex items-center gap-2 py-1 border-b border-dark-400/15">
          <span class="text-[11.5px] text-gray-300 font-medium flex-1 truncate">${d.nom}${d.tit ? ` <span class="text-[9px] font-bold" style="color:#947A36">👤 ${d.tit}</span>` : ''}</span>
          <span class="text-[10.5px] text-gray-500 tabular-nums w-14 text-right">${String(d.pct).replace('.', ',')} %</span>
          <span class="text-[11.5px] font-semibold tabular-nums w-20 text-right" style="color:#8A702E">${formatCurrency(d.eur)}</span>
        </div>`).join('')}
        <div class="flex items-center gap-2 py-1.5">
          <span class="text-[11.5px] text-gray-200 font-bold flex-1">Total</span>
          <span class="text-[12px] font-bold tabular-nums" style="color:#8A702E">${formatCurrency(frais)} / an</span>
        </div>
        ${sansFrais.length ? `<p class="text-[10px] text-gray-600 mt-2">Sans frais renseignés : ${sansFrais.join(' · ')} — ajoute leur « Frais annuels (%) » dans la fiche du placement pour les compter.</p>` : ''}
      </div>
    </details>`;
    })()}
    <div class="mt-4 px-4 py-3 rounded-xl border border-dark-400/30 text-[11.5px] text-gray-500 leading-relaxed" style="background:rgba(240,238,233,.65)">
      <span class="font-semibold text-gray-300">Tes valorisations saisies restent la référence d'Horizon.</span>
      Cette page est informative : rien n'est modifié automatiquement dans tes placements, ta projection ou ta répartition.
      Touche une ligne à cours automatique pour dérouler sa performance annuelle des années passées.
    </div>`;
}

function majPastille(etat) {
  const el = document.getElementById('pl-fraicheur');
  if (el && etat === 'maj') el.innerHTML = '⟳ mise à jour…';
}

function rerendre(store) {
  const zone = document.getElementById('pl-zone');
  if (!zone) return;
  zone.innerHTML = contenuHtml(store);
  cablerZone(store);
}

export function render(store) {
  return `
    <div class="space-y-6">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="text-2xl font-bold text-gray-100 flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
              <svg class="w-5 h-5 text-indigo-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M22 12h-4l-3 9L9 3l-3 9H2"/>
              </svg>
            </div>
            Performance
          </h2>
          <p class="text-gray-500 text-sm mt-1">Tes placements au cours du jour — valeur réelle, plus-value, historique</p>
        </div>
      </div>
      <div id="pl-zone">${contenuHtml(store)}</div>
    </div>`;
}

// ---------- versements dates (sous-formulaire du modal) ----------
function nombre(v) { return Math.round((parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')) || 0) * 100) / 100; }

function ligneApportHtml(a = {}) {
  return `
    <div class="flex items-center gap-2" data-apport>
      <input type="date" data-ap-date value="${a.date || ''}" class="flex-1 px-2 py-1.5 bg-dark-800 border border-dark-400/50 rounded-lg text-gray-200 text-xs">
      <input type="text" inputmode="decimal" data-ap-montant value="${a.montant ?? ''}" placeholder="Montant €" class="w-24 px-2 py-1.5 bg-dark-800 border border-dark-400/50 rounded-lg text-gray-200 text-xs text-right">
      <button type="button" data-ap-suppr class="text-gray-600 hover:text-red-400 transition text-sm leading-none px-1">×</button>
    </div>`;
}

// Parse un texte colle : une ligne par versement, « JJ/MM/AAAA montant » ou
// « AAAA-MM-JJ montant » (virgule ou point, espaces toleres dans le montant).
function parseColle(texte) {
  const resultat = [];
  for (const brut of String(texte || '').split('\n')) {
    const ligne = brut.trim();
    if (!ligne) continue;
    let date = null;
    let m = ligne.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) date = `${m[3]}-${m[2]}-${m[1]}`;
    else { m = ligne.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) date = m[0]; }
    if (!date) continue;
    const apresDate = ligne.slice(ligne.indexOf(m[0]) + m[0].length);
    const mnt = apresDate.match(/-?\d[\d\s  ]*(?:[.,]\d{1,2})?/);
    if (!mnt) continue;
    const montant = Math.round(parseFloat(mnt[0].replace(/[\s  ]/g, '').replace(',', '.')) * 100) / 100;
    if (montant > 0) resultat.push({ date, montant });
  }
  return resultat;
}

function lireVersements(body) {
  const lignes = [...body.querySelectorAll('[data-apport]')].map(r => ({
    date: r.querySelector('[data-ap-date]').value,
    montant: nombre(r.querySelector('[data-ap-montant]').value),
  }));
  // Le texte encore present dans la zone de collage compte AUSSI : oublier
  // « ✓ Ajouter ces versements » ne fait plus perdre la saisie.
  const colle = parseColle(body.querySelector('#pl-coller-texte')?.value);
  const apports = [...lignes, ...colle].filter(a => a.date && a.montant > 0).sort((x, y) => x.date.localeCompare(y.date));
  return { apports };
}

function cablerVersements(body, l) {
  const zone = body.querySelector('#pl-apports');
  if (!zone) return;
  zone.innerHTML = (l.apports || []).map(a => ligneApportHtml(a)).join('');

  const recalc = () => {
    const { apports } = lireVersements(body);
    const champInvesti = body.querySelector('#field-investi');
    const note = body.querySelector('#pl-investi-note');
    if (apports.length > 0) {
      const total = investiCalcule({ apports });
      if (champInvesti) { champInvesti.value = total; champInvesti.disabled = true; champInvesti.classList.add('opacity-60'); }
      if (note) {
        note.textContent = `Investi calculé automatiquement : ${formatCurrency(total)} (${apports.length} versement${apports.length > 1 ? 's' : ''}).`;
        note.classList.remove('hidden');
      }
    } else {
      if (champInvesti) { champInvesti.disabled = false; champInvesti.classList.remove('opacity-60'); }
      if (note) note.classList.add('hidden');
    }
  };

  const cablerLigne = (row) => {
    row.querySelector('[data-ap-suppr]').addEventListener('click', () => { row.remove(); recalc(); });
    row.querySelectorAll('input').forEach(i => i.addEventListener('input', recalc));
  };
  zone.querySelectorAll('[data-apport]').forEach(cablerLigne);

  body.querySelector('#pl-add-apport')?.addEventListener('click', () => {
    zone.insertAdjacentHTML('beforeend', ligneApportHtml({ date: new Date().toISOString().slice(0, 10) }));
    const row = zone.lastElementChild;
    cablerLigne(row);
    row.querySelector('[data-ap-montant]').focus();
    recalc();
  });

  // Collage d'un historique : une ligne par versement, « JJ/MM/AAAA montant »
  // ou « AAAA-MM-JJ montant » (virgule ou point), le reste de la ligne est ignore.
  body.querySelector('#pl-coller-toggle')?.addEventListener('click', () => {
    body.querySelector('#pl-coller-zone')?.classList.toggle('hidden');
    body.querySelector('#pl-coller-texte')?.focus();
  });
  body.querySelector('#pl-coller-ok')?.addEventListener('click', () => {
    const verses = parseColle(body.querySelector('#pl-coller-texte')?.value);
    for (const v of verses) {
      zone.insertAdjacentHTML('beforeend', ligneApportHtml(v));
      cablerLigne(zone.lastElementChild);
    }
    if (verses.length) {
      body.querySelector('#pl-coller-texte').value = '';
      body.querySelector('#pl-coller-zone').classList.add('hidden');
      showToast(`${verses.length} versement${verses.length > 1 ? 's' : ''} ajouté${verses.length > 1 ? 's' : ''} ✓ — vérifie la liste puis Confirmer`, 'success', 4000);
    } else {
      showToast('Aucune ligne reconnue — format attendu : 02/12/2026 346,35 (une ligne par versement)', 'warning', 6000);
    }
    recalc();
  });
  // La note et l'investi se mettent a jour PENDANT le collage, meme sans
  // toucher « ✓ Ajouter ces versements » : le texte colle compte deja.
  body.querySelector('#pl-coller-texte')?.addEventListener('input', recalc);

  recalc();
}

// ---------- import depuis les placements (Projection / Repartition) ----------
const ISIN_RX = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
function normEnveloppe(p) {
  const e = (p.enveloppe || '').toUpperCase();
  if (e.startsWith('PEA')) return 'PEA';
  if (e.startsWith('CTO')) return 'CTO';
  if (e === 'AV') return 'AV';
  if (e === 'PEE') return 'PEE';
  if (e === 'CRYPTO' || (p.categorie || '') === 'Crypto') return 'Crypto';
  return 'Autre';
}
function devinePlateforme(env) { return env === 'AV' ? 'Linxea' : env === 'PEE' ? 'Amundi' : 'Trade Republic'; }
function devineCoin(nom) {
  const n = (nom || '').toLowerCase();
  if (/bitcoin|btc/.test(n)) return 'bitcoin';
  if (/ethereum|\beth\b/.test(n)) return 'ethereum';
  if (/solana|\bsol\b/.test(n)) return 'solana';
  if (/xrp|ripple/.test(n)) return 'ripple';
  return 'bitcoin';
}

// Quel regime pour un placement importe ? auto (ISIN), crypto, annuel (AV sans
// cours) ou manuel (PEE, lignes sans ISIN) — tout est importable, rien de grise.
function regimeImport(c) {
  const env = normEnveloppe(c.p);
  if (env === 'Crypto') return { regime: 'crypto', detail: 'cours auto CoinGecko' };
  if (c.valide) return { regime: 'auto', detail: c.isin };
  if (env === 'AV') return { regime: 'annuel', detail: 'sans ISIN → revalo annuelle' };
  return { regime: 'manuel', detail: 'sans ISIN → VL manuelle (ISIN ajoutable dans la fiche)' };
}

function ouvrirModalImport(store) {
  const placements = store.get('actifs.placements') || [];
  const lignes = store.get('perfLive')?.lignes || [];
  // Deduplication PAR TITULAIRE : le meme ETF peut exister chez moi et chez
  // un enfant — ce sont des lignes distinctes
  const dejaIsin = new Set(lignes.map(x => titulaireDe(x) + '|' + (x.isin || '').toUpperCase()).filter(k => !k.endsWith('|')));
  const dejaNom = new Set(lignes.map(x => titulaireDe(x) + '|' + (x.nom || '').trim().toLowerCase()).filter(k => !k.endsWith('|')));
  const sources = [
    ...placements.map(p => ({ p, titulaire: '' })),
    // Placements declares au nom des enfants (onglets enfants de Projection)
    ...((store.get('donationConfig') || {}).enfants || []).flatMap(e => {
      const prenom = (e.prenom || '').trim();
      return prenom ? (e.placements || []).map(pl => ({ p: { enveloppe: 'CTO', ...pl, nom: pl.nom || pl.type || `CTO ${prenom}` }, titulaire: prenom })) : [];
    }),
  ];
  const candidats = sources.map(({ p, titulaire }) => {
    const isin = String(p.isin || p.ticker || '').trim().toUpperCase();
    const valide = ISIN_RX.test(isin);
    const c = { p, isin, valide, titulaire, investi: Number(p.apport) || Number(p.valeur) || 0 };
    const r = regimeImport(c);
    c.regime = r.regime; c.detail = r.detail;
    c.deja = (valide && dejaIsin.has(titulaire + '|' + isin)) || dejaNom.has(titulaire + '|' + (p.nom || '').trim().toLowerCase());
    return c;
  });
  if (!candidats.length) { showToast('Aucun placement trouvé dans Projection.', 'info', 4000); return; }

  const BADGE_REG = { auto: 'AUTO', crypto: 'CRYPTO', annuel: 'REVALO', manuel: 'VL MANUELLE' };
  const rows = candidats.map((c, i) => `
    <label class="flex items-center gap-3 px-3 py-2 rounded-lg ${c.deja ? 'opacity-50' : 'hover:bg-dark-600/40 cursor-pointer'} transition">
      <input type="checkbox" data-imp="${i}" ${c.deja ? 'disabled' : (c.regime === 'auto' || c.regime === 'crypto') ? 'checked' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900">
      <div class="flex-1 min-w-0">
        <div class="text-xs font-semibold text-gray-200 truncate">${c.p.nom || 'Placement'} <span class="text-[8px] font-bold tracking-wider px-1.5 py-0.5 rounded-full ${c.regime === 'auto' || c.regime === 'crypto' ? 'bg-accent-green/10 text-accent-green' : c.regime === 'annuel' ? 'bg-blue-500/10 text-accent-blue' : 'bg-amber-500/10 text-amber-400'}">${BADGE_REG[c.regime]}</span></div>
        <div class="text-[10px] text-gray-600">${c.detail} · ${normEnveloppe(c.p)}${c.titulaire ? ` · <span class="font-semibold" style="color:#947A36">👤 ${c.titulaire}</span>` : ''}${Number(c.p.dcaMensuel) > 0 ? ` · DCA ${formatCurrency(Number(c.p.dcaMensuel))}/mois à dater` : ''}</div>
      </div>
      <div class="text-xs text-gray-400 tabular-nums">${formatCurrency(c.investi)}</div>
      ${c.deja ? '<span class="text-[9px] text-accent-green font-semibold uppercase">déjà suivi</span>' : ''}
    </label>`).join('');

  openModal('Importer depuis Projection', `
    <p class="text-xs text-gray-500 mb-3">Tout est importable : chaque ligne arrive dans le bon régime (cours auto par ISIN, crypto via CoinGecko, revalo annuelle ou VL manuelle). Il te restera à renseigner les <span class="text-gray-300 font-medium">quantités</span> — et à dater tes versements pour l'historique.</p>
    <div class="space-y-0.5 -mx-1">${rows}</div>
  `, () => {
    const body = document.getElementById('modal-body');
    const choisis = [...body.querySelectorAll('[data-imp]:checked')].map(cb => candidats[Number(cb.dataset.imp)]);
    if (!choisis.length) { showModalError('Coche au moins un placement (ou Annuler).'); return false; }
    const perf = store.get('perfLive') || {};
    const nouvelles = [...(perf.lignes || [])];
    for (const c of choisis) {
      const env = normEnveloppe(c.p);
      nouvelles.push({
        id: 'pl' + Date.now() + Math.random().toString(36).slice(2, 6),
        nom: c.p.nom || 'Placement', plateforme: devinePlateforme(env), enveloppe: env,
        titulaire: c.titulaire || '',
        regime: c.regime,
        isin: c.regime === 'auto' ? c.isin : '',
        coinId: c.regime === 'crypto' ? devineCoin(c.p.nom) : '',
        quantite: 0, investi: c.investi, apports: [], dca: null,
        vl: 0, vlDate: '',
        valeurActuelle: c.regime === 'annuel' ? (Number(c.p.valeur) || c.investi) : 0,
      });
    }
    store.set('perfLive', { ...perf, lignes: nouvelles });
    rerendre(store);
    rafraichir(store, { force: false });
    showToast(`${choisis.length} ligne${choisis.length > 1 ? 's' : ''} importée${choisis.length > 1 ? 's' : ''} — complète les quantités ✎`, 'success', 6000);
  });
}

// ---------- modal ajout / edition ----------
function ouvrirModalLigne(store, ligne) {
  const l = ligne || { regime: 'auto', plateforme: 'Trade Republic', enveloppe: 'PEA' };
  const edition = !!ligne;
  // Titulaire : Moi, ou un des enfants declares (page Enfants)
  const prenomsEnfants = ((store.get('donationConfig') || {}).enfants || []).map(e => (e.prenom || '').trim()).filter(Boolean);
  const titulaires = ['Moi', ...prenomsEnfants];
  if (l.titulaire && !titulaires.includes(l.titulaire)) titulaires.push(l.titulaire);
  openModal(edition ? 'Modifier la ligne' : 'Ajouter une ligne', `
    ${inputField('nom', 'Nom de la ligne', l.nom || '', 'text', 'placeholder="ETF S&P 500 (Acc)"')}
    <div class="grid ${titulaires.length > 1 ? 'grid-cols-3' : 'grid-cols-2'} gap-3">
      ${selectField('plateforme', 'Plateforme', PLATEFORMES, l.plateforme || 'Trade Republic')}
      ${selectField('enveloppe', 'Enveloppe', ENVELOPPES, l.enveloppe || 'PEA')}
      ${titulaires.length > 1 ? selectField('titulaire', 'Titulaire', titulaires, l.titulaire || 'Moi') : ''}
    </div>
    ${selectField('regime', 'Récupération du cours', REGIMES, l.regime || 'auto')}
    <div data-champ="auto">${inputField('isin', 'ISIN', l.isin || '', 'text', 'placeholder="IE00B5BMR087" style="text-transform:uppercase"')}</div>
    <div data-champ="crypto" class="hidden">${inputField('coinId', 'Identifiant CoinGecko', l.coinId || 'bitcoin', 'text', 'placeholder="bitcoin, ethereum…"')}</div>
    <div class="grid grid-cols-2 gap-3">
      <div data-champ="qte">${inputField('quantite', 'Quantité détenue', l.quantite ?? '', 'number', 'step="any" placeholder="24,18"')}</div>
      ${inputField('investi', 'Montant investi (€)', l.investi ?? '', 'number', 'step="any" placeholder="12 460"')}
    </div>
    <div class="mb-4 rounded-xl border border-dark-400/30 p-3" style="background:rgba(240,238,233,.5)">
      <div class="flex items-center justify-between mb-1">
        <p class="text-xs font-semibold text-gray-300">Versements datés <span class="text-gray-600 font-normal">(recommandé)</span></p>
        <div class="flex items-center gap-3">
          <button type="button" id="pl-coller-toggle" class="text-[11px] font-semibold text-accent-blue hover:opacity-70 transition">📋 coller un historique</button>
          <button type="button" id="pl-add-apport" class="text-[11px] font-semibold text-accent-green hover:opacity-70 transition">+ versement</button>
        </div>
      </div>
      <p class="text-[10px] text-gray-500 mb-2">Date chaque versement (DCA, apports ponctuels) : l'investi se calcule tout seul, et ton historique de performance se reconstruit jour par jour.</p>
      <div id="pl-coller-zone" class="hidden mb-2">
        <textarea id="pl-coller-texte" rows="5" placeholder="Une ligne par versement :&#10;02/04/2026 371,87&#10;08/04/2026 3294,47&#10;04/05/2026 374,80" class="w-full px-2.5 py-2 bg-dark-800 border border-dark-400/50 rounded-lg text-gray-200 text-xs font-mono"></textarea>
        <button type="button" id="pl-coller-ok" class="mt-1 text-[11px] font-semibold text-accent-green hover:opacity-70 transition">✓ Ajouter ces versements</button>
      </div>
      <div id="pl-apports" class="space-y-1.5"></div>
      <p id="pl-investi-note" class="text-[10px] mt-2 hidden" style="color:#947A36"></p>
    </div>
    <div data-champ="manuel" class="hidden">${inputField('vl', 'VL actuelle (€)', l.vl ?? '', 'number', 'step="any"')}</div>
    <div data-champ="annuel" class="hidden">
      ${inputField('valeurActuelle', 'Valeur actuelle totale (€)', l.valeurActuelle ?? '', 'number', 'step="any"')}
      ${inputField('tauxAnnuel', 'Taux annuel estimé (%) — optionnel', l.tauxAnnuel ?? '', 'number', 'step="0.1" placeholder="2,6"')}
      <p class="text-[10px] text-gray-500 -mt-2 mb-4 leading-relaxed">Pour un fonds euros : renseigne le taux servi (ex. 2,6) et la valeur affichée grossira un peu chaque jour, au prorata, marquée <span style="color:#947A36">≈ estimé</span>. Ta valeur saisie n'est jamais modifiée — quand tu saisis la vraie valeur (revalo de janvier), le compteur repart de là. Laisse vide pour garder la valeur figée.</p>
    </div>
    ${edition ? '<button id="pl-suppr" class="mt-1 text-xs text-red-400/80 hover:text-red-400 transition">Supprimer cette ligne</button>' : ''}
  `, () => {
    const body = document.getElementById('modal-body');
    const d = getFormData(body);
    if (!d.nom || !String(d.nom).trim()) { showModalError('Donne un nom à la ligne.'); return false; }
    if (d.regime === 'auto' && !/^[A-Za-z]{2}[A-Za-z0-9]{9}[0-9]$/.test(String(d.isin || '').trim())) { showModalError('ISIN invalide (12 caractères, ex. IE00B5BMR087).'); return false; }
    if (d.regime === 'crypto' && !String(d.coinId || '').trim()) { showModalError('Indique l\'identifiant CoinGecko (ex. bitcoin).'); return false; }
    const { apports } = lireVersements(body);
    const perf = store.get('perfLive') || {};
    const lignes = [...(perf.lignes || [])];
    const nouvelle = {
      id: l.id || 'pl' + Date.now(),
      nom: String(d.nom).trim(),
      plateforme: d.plateforme, enveloppe: d.enveloppe, regime: d.regime,
      titulaire: d.titulaire !== undefined ? (d.titulaire !== 'Moi' ? String(d.titulaire).trim() : '') : (l.titulaire || ''),
      isin: d.regime === 'auto' ? String(d.isin).trim().toUpperCase() : (l.isin || ''),
      coinId: d.regime === 'crypto' ? String(d.coinId).trim().toLowerCase() : '',
      quantite: Number(d.quantite) || 0,
      investi: Number(d.investi) || 0,
      apports, dca: null, achatsDca: l.achatsDca || [],
      vl: d.regime === 'manuel' ? (Number(d.vl) || 0) : (l.vl || 0),
      vlDate: d.regime === 'manuel' && Number(d.vl) !== Number(l.vl) ? new Date().toISOString() : (l.vlDate || (d.regime === 'manuel' ? new Date().toISOString() : '')),
      valeurActuelle: d.regime === 'annuel' ? (Number(d.valeurActuelle) || 0) : (l.valeurActuelle || 0),
      tauxAnnuel: d.regime === 'annuel' ? (Number(d.tauxAnnuel) || 0) : (l.tauxAnnuel || 0),
      // La date de référence repart d'aujourd'hui quand la valeur saisie change
      // (nouvelle revalo) ; sinon elle est conservée pour que l'estimation continue.
      valeurDate: d.regime === 'annuel'
        ? (Number(d.valeurActuelle) !== Number(l.valeurActuelle) ? new Date().toISOString() : (l.valeurDate || new Date().toISOString()))
        : (l.valeurDate || ''),
    };
    const idx = lignes.findIndex(x => x.id === nouvelle.id);
    if (idx >= 0) lignes[idx] = nouvelle; else lignes.push(nouvelle);
    store.set('perfLive', { ...perf, lignes });
    rerendre(store);
    rafraichir(store, { force: false });
  });

  // Affichage conditionnel des champs selon le regime
  const body = document.getElementById('modal-body');
  cablerVersements(body, l);
  const applique = () => {
    const regime = body.querySelector('[name="regime"]').value;
    body.querySelector('[data-champ="auto"]').classList.toggle('hidden', regime !== 'auto');
    body.querySelector('[data-champ="crypto"]').classList.toggle('hidden', regime !== 'crypto');
    body.querySelector('[data-champ="manuel"]').classList.toggle('hidden', regime !== 'manuel');
    body.querySelector('[data-champ="annuel"]').classList.toggle('hidden', regime !== 'annuel');
    body.querySelector('[data-champ="qte"]').classList.toggle('hidden', regime === 'annuel');
  };
  body.querySelector('[name="regime"]').addEventListener('change', applique);
  // Enveloppe « Crypto » choisie → bascule d'office sur le regime CoinGecko
  // (le Bitcoin n'a pas d'ISIN ; evite le blocage « ISIN invalide »)
  body.querySelector('[name="enveloppe"]').addEventListener('change', (e) => {
    if (e.target.value === 'Crypto') {
      body.querySelector('[name="regime"]').value = 'crypto';
      applique();
    }
  });
  applique();

  document.getElementById('pl-suppr')?.addEventListener('click', () => {
    closeModal();
    confirmModal('Supprimer la ligne', `« ${l.nom} » sera retirée du suivi (tes placements Horizon ne bougent pas).`, () => {
      const perf = store.get('perfLive') || {};
      store.set('perfLive', { ...perf, lignes: (perf.lignes || []).filter(x => x.id !== l.id) });
      rerendre(store);
    });
  });
}

// ---------- cablage ----------
function cablerZone(store) {
  const zone = document.getElementById('pl-zone');
  if (!zone) return;
  zone.querySelectorAll('[data-add-ligne]').forEach(b => b.addEventListener('click', () => ouvrirModalLigne(store, null)));
  zone.querySelectorAll('[data-import]').forEach(b => b.addEventListener('click', () => ouvrirModalImport(store)));
  zone.querySelector('[data-refresh]')?.addEventListener('click', () => rafraichir(store, { force: true }));
  const cycleSpark = (dir) => {
    const i = SPARK_FENETRES.findIndex(f => f.id === _sparkFenetre);
    const fen = SPARK_FENETRES[(i + dir + SPARK_FENETRES.length) % SPARK_FENETRES.length];
    _sparkFenetre = fen.id;
    const lbl = document.getElementById('pl-spark-fen');
    if (lbl) lbl.textContent = fen.titre;
    majSparklines(store);
  };
  zone.querySelectorAll('[data-spark-prev]').forEach(b => b.addEventListener('click', () => cycleSpark(-1)));
  zone.querySelectorAll('[data-spark-next]').forEach(b => b.addEventListener('click', () => cycleSpark(1)));
  zone.querySelector('[data-gains-realises]')?.addEventListener('click', () => {
    const actuel = Number(store.get('perfLive')?.gainsRealises) || 0;
    promptModal('Gains réalisés réinvestis (€)', actuel ? String(actuel).replace('.', ',') : '', (val) => {
      const montant = Math.max(0, Math.round((parseFloat(String(val).replace(/\s/g, '').replace(',', '.')) || 0) * 100) / 100);
      const perf = store.get('perfLive') || {};
      store.set('perfLive', { ...perf, gainsRealises: montant });
      rerendre(store);
    }, { label: 'Plus-values déjà encaissées sur des ventes et réinvesties (ex. 235,99). L\'Investi global affichera tes versements nets, comme l\'accueil TR ; les lignes restent sur leur coût d\'achat.', placeholder: '235,99' });
  });
  zone.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const l = (store.get('perfLive')?.lignes || []).find(x => x.id === b.dataset.edit);
    if (l) ouvrirModalLigne(store, l);
  }));
  zone.querySelectorAll('[data-histo]').forEach(tr => tr.addEventListener('click', () => {
    const id = tr.dataset.ligne;
    if (_histoOuverts.has(id)) _histoOuverts.delete(id); else _histoOuverts.add(id);
    rerendre(store);
  }));
  // Bloc « Ma performance » (asynchrone : series de cours en cache 12 h)
  majPerf(store);
  // Mini-courbes 1 an sur chaque ligne du tableau
  majSparklines(store);
  // Chargement paresseux des panneaux d'historique ouverts
  zone.querySelectorAll('[data-histo-corps]').forEach(async (el) => {
    const isin = el.dataset.histoCorps;
    try {
      const h = await chargerHisto(isin);
      el.innerHTML = histoHtml(h, new Date().getFullYear());
    } catch (e) {
      el.innerHTML = `<span class="text-amber-400 text-[11px]">Historique indisponible pour le moment (${e.message}).</span>`;
    }
  });
}

export function mount(store) {
  _histoOuverts = new Set();
  cablerZone(store);
  rafraichir(store, { force: false });

  // Rafraîchissement automatique tant que la page Performance est affichée :
  // toutes les 15 min (le TTL du cache), et au retour sur l'onglet — sans ça,
  // un onglet laissé ouvert gardait les cours de l'ouverture de la page.
  if (_timerCours) { clearInterval(_timerCours); _timerCours = null; }
  if (_surVisibilite) { document.removeEventListener('visibilitychange', _surVisibilite); _surVisibilite = null; }
  const pageActive = () => !!document.getElementById('pl-zone');
  _timerCours = setInterval(() => {
    if (!pageActive()) { clearInterval(_timerCours); _timerCours = null; return; }
    if (document.visibilityState === 'visible') rafraichir(store, { force: false });
  }, TTL_COURS);
  _surVisibilite = () => {
    if (!pageActive()) { document.removeEventListener('visibilitychange', _surVisibilite); _surVisibilite = null; return; }
    if (document.visibilityState === 'visible') rafraichir(store, { force: false });
  };
  document.addEventListener('visibilitychange', _surVisibilite);
}
