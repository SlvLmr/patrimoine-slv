// ============================================================
// SENTINELLE IA — Radar à pépites (Lot 4)
// Critères mécaniques uniquement (momentum, moyenne 200 j,
// proximité du plus haut 52 semaines, choc de publication récent).
// Les critères fondamentaux (croissance du CA, marges, dette)
// s'activeront quand la clé gratuite Financial Modeling Prep sera
// posée sur le relais — l'interface l'affiche honnêtement.
// Biais du survivant NON éliminable en données gratuites : les
// résultats historiques du panier sont surestimés et affichés comme tels.
// ============================================================
import { scoreTendance, scoreResultats, sma, plusHaut, momentum12_1 } from './moteur.js?v=20261222d';

// Valeurs moyennes européennes éligibles PEA (liquides, cotées en EUR)
export const UNIVERS_RADAR_PEA = [
  ['SOI.PA', 'Soitec'], ['ATE.PA', 'Alten'], ['SOP.PA', 'Sopra Steria'], ['VIRP.PA', 'Virbac'],
  ['GTT.PA', 'Gaztransport (GTT)'], ['DIM.PA', 'Sartorius Stedim'], ['ERF.PA', 'Eurofins'],
  ['BIM.PA', 'bioMérieux'], ['NEX.PA', 'Nexans'], ['RXL.PA', 'Rexel'], ['SPIE.PA', 'Spie'],
  ['ELIS.PA', 'Elis'], ['TRI.PA', 'Trigano'], ['IDL.PA', 'ID Logistics'], ['MRN.PA', 'Mersen'],
  ['VU.PA', 'VusionGroup'], ['NEM.DE', 'Nemetschek'], ['EVD.DE', 'CTS Eventim'],
  ['RAA.DE', 'Rational'], ['JEN.DE', 'Jenoptik'], ['BESI.AS', 'BE Semiconductor'],
];

// Valeurs US/monde de taille moyenne et introductions récentes (CTO)
export const UNIVERS_RADAR_CTO = [
  ['PLTR', 'Palantir'], ['APP', 'AppLovin'], ['CRWD', 'CrowdStrike'], ['NET', 'Cloudflare'],
  ['DDOG', 'Datadog'], ['SNOW', 'Snowflake'], ['HIMS', 'Hims & Hers'], ['SOFI', 'SoFi'],
  ['RKLB', 'Rocket Lab'], ['VRT', 'Vertiv'], ['SMCI', 'Supermicro'], ['TOST', 'Toast'],
  ['DUOL', 'Duolingo'], ['CAVA', 'Cava'], ['RDDT', 'Reddit'], ['ANT', 'Anthropic'],
];

export const THEMES_RADAR = { 'SOI.PA': 'semi-conducteurs', 'BESI.AS': 'semi-conducteurs', 'SMCI': 'data centers', 'VRT': 'data centers', 'PLTR': 'IA', 'ANT': 'IA', 'CRWD': 'IA', 'NET': 'infrastructures', 'GTT.PA': 'énergie', 'NEX.PA': 'énergie', 'RKLB': 'infrastructures', 'DIM.PA': 'santé', 'ERF.PA': 'santé' };

// Score d'une candidate à l'indice i. Null si historique < 1 an (sauf IPO
// récente : score partiel avec mention « historique trop court »).
export function evaluerCandidate(serie, i) {
  if (!serie || i === undefined) return null;
  const histoCourte = serie.dates.length < 260;
  const m12 = histoCourte ? null : momentum12_1(serie.c, i);
  const mm200 = histoCourte ? null : sma(serie.c, i, 200);
  const haut52 = plusHaut(serie.h, i, Math.min(i, 252));
  const prix = serie.c[i];
  const distSommet = haut52 ? prix / haut52 - 1 : null;           // 0 = au plus haut
  const choc = scoreResultats(serie, i);
  if (histoCourte) {
    // IPO récente : seuls le choc et la distance au sommet sont mesurables
    const score = (choc.score || 0) + (distSommet !== null && distSommet > -0.15 ? 0.03 : 0);
    return { score, m12: null, distSommet, choc, histoCourte: true, auDessusMM200: null };
  }
  if (m12 === null || mm200 === null) return null;
  const auDessusMM200 = prix > mm200;
  let score = 0.6 * m12 + (auDessusMM200 ? 0.03 : -0.05) + (choc.score || 0);
  if (distSommet !== null && distSommet > -0.15) score += 0.03;   // proche de son sommet
  return { score, m12, distSommet, choc, histoCourte: false, auDessusMM200 };
}

// Scan : classe l'univers, renvoie les 5 à 10 meilleures candidates.
export function scanner({ series, noms, indexDuJour, max = 8 }) {
  const candidates = [];
  for (const cle of Object.keys(series)) {
    const i = indexDuJour(cle);
    if (i === undefined) continue;
    const e = evaluerCandidate(series[cle], i);
    if (!e || e.score <= 0.03) continue;
    candidates.push({ cle, nom: noms[cle] || cle, prix: series[cle].c[i], ...e });
  }
  return candidates.sort((a, b) => b.score - a.score).slice(0, Math.max(5, Math.min(10, max)));
}

// Panier pépites simulé : top-5 à parts égales, re-classé toutes les 4 semaines,
// frais 1 €/ordre. AVERTISSEMENT : univers d'aujourd'hui → survivants seulement,
// la courbe historique est SURESTIMÉE (affiché dans l'interface).
export function courbePanier({ series, montant, debut, fractions = false }) {
  const maitre = Object.values(series).reduce((a, b) => (a.dates.length > b.dates.length ? a : b));
  const dates = maitre.dates;
  const i0 = dates.findIndex(d => d >= debut);
  if (i0 < 0) return null;
  const idx = {};
  for (const [cle, s] of Object.entries(series)) { const m = new Map(); s.dates.forEach((d, j) => m.set(d, j)); idx[cle] = m; }
  let cash = montant;
  let positions = {};
  const courbe = [];
  let dernierRebal = -99;
  for (let t = i0; t < dates.length; t++) {
    const d = dates[t];
    const iDe = (cle) => idx[cle].get(d);
    let valeur = cash;
    for (const [cle, q] of Object.entries(positions)) { const k = iDe(cle); if (k !== undefined) valeur += q * series[cle].c[k]; }
    courbe.push([d, Math.round(valeur * 100) / 100]);
    if (t - dernierRebal < 20) continue;
    dernierRebal = t;
    const top = scanner({ series, noms: {}, indexDuJour: iDe, max: 5 }).slice(0, 5);
    const cibles = new Set(top.map(x => x.cle));
    for (const [cle, q] of Object.entries(positions)) {
      const k = iDe(cle);
      if (!cibles.has(cle) && k !== undefined && q > 0) { cash += q * series[cle].c[k] - 1; delete positions[cle]; }
    }
    const nb = top.length;
    if (!nb) continue;
    let valeurCour = cash;
    for (const [cle, q] of Object.entries(positions)) { const k = iDe(cle); if (k !== undefined) valeurCour += q * series[cle].c[k]; }
    const parLigne = valeurCour / nb;
    for (const x of top) {
      const k = iDe(x.cle);
      if (k === undefined) continue;
      const prix = series[x.cle].c[k];
      const detenu = (positions[x.cle] || 0) * prix;
      const ecart = parLigne - detenu;
      if (ecart < Math.max(prix * (fractions ? 0 : 1), parLigne * 0.25)) continue;
      const q = fractions ? ecart / prix : Math.floor(ecart / prix);
      if (q <= 0) continue;
      const cout = q * prix + 1;
      if (cout > cash) continue;
      cash -= cout;
      positions[x.cle] = (positions[x.cle] || 0) + q;
    }
  }
  return { courbe, valeurFinale: courbe[courbe.length - 1][1] };
}
