// Horizon — le temps gagné : de combien de jours un mois d'effort rapproche la
// liberté financière. Calcul pur, testé dans tests/temps-gagne.test.mjs.
//   - seul compte ce qui est INVESTI, comparé au versement prévu par le plan figé ;
//     la bourse et les réglages n'y entrent jamais ;
//   - la valeur d'un euro investi vient de la vraie projection (rendements, impôts,
//     plafonds compris) : on la refait avec 1 000 € de plus et on mesure l'écart.
import { computeProjection, getDcaForYear } from './utils.js?v=20261231g';

export function depensesReelles(store) {
  // Dépenses récurrentes des Flux mensuels + mensualités de crédit
  const dep = (store.get('depenses') || []).reduce((s, i) => {
    const m = Number(i.montantMensuel) || 0;
    return s + (i.frequence === 'Annuel' ? m / 12 : m);
  }, 0);
  return Math.round(dep);
}

export function computeFire(store, swrPct, depMensuel) {
  const params = (store.get('parametres') || {});
  const snapshots = computeProjection(store);
  const swr = swrPct / 100;
  const depBase = depMensuel * 12;
  const inflation = params.inflationRate || 0.02;
  const salaires = store.get('salairesParAnnee') || {};
  const pensions = store.get('pensionsParAnnee') || {};
  const autres = store.get('autresRevenusParAnnee') || {};
  // Dépenses d'aujourd'hui → fin de chaque année : on compte le temps réel qui reste,
  // sinon la date de liberté sauterait de plusieurs mois dans la nuit du 31 décembre
  const maintenant = new Date(), reste = Math.max(0, (new Date(maintenant.getFullYear() + 1, 0, 1) - maintenant) / (AN * JOUR));
  let firstIdx = -1;
  let firstIdxAvecRevenus = -1;
  const data = snapshots.map((s, idx) => {
    const depenses = depBase * Math.pow(1 + inflation, s.annee + reste);
    const rente = s.totalLiquiditesNettes * swr;
    const complements = (Number(salaires[s.calendarYear]) || 0) + (Number(pensions[s.calendarYear]) || 0) + (Number(autres[s.calendarYear]) || 0);
    const couvertureFire = depenses > 0 ? rente / depenses : 0;
    const couverture = depenses > 0 ? (rente + complements) / depenses : 0;
    if (couvertureFire >= 1 && firstIdx === -1) firstIdx = idx;
    if (couverture >= 1 && firstIdxAvecRevenus === -1) firstIdxAvecRevenus = idx;
    return { depenses, rente, complements, couvertureFire, couverture, necessaire: depenses / swr };
  });
  return { snapshots, data, firstIdx, firstIdxAvecRevenus, swr, depBase, inflation };
}

const AN = 365.25, JOUR = 86400000;

/** Hypothèses enregistrées de la page Liberté (jamais les réglages exploratoires). */
export function fireEnregistre(store) {
  const p = store.get('parametres') || {};
  return computeFire(store, p.swr || 4, p.fireDepensesMensuelles || depensesReelles(store) || 1750);
}

/** Moment du croisement, en années depuis la fin de l'année en cours (−1 à 0 = cette année). */
export function rangLiberte(fire) {
  const k = fire.firstIdx;
  if (!(k >= 1)) return null; // jamais, ou déjà atteint : il n'y a pas de date à rapprocher
  const ecart = (i) => fire.snapshots[i].totalLiquiditesNettes - fire.data[i].necessaire;
  const a = ecart(k - 1), b = ecart(k);
  return k - 1 + (b > a ? Math.min(1, Math.max(0, -a / (b - a))) : 1);
}

const isoDe = (rang, annee) => new Date(Date.UTC(annee, 11, 31) + rang * AN * JOUR).toISOString().slice(0, 10);
export const decaler = (iso, jours) => new Date(Date.parse(iso + 'T00:00:00Z') + jours * JOUR).toISOString().slice(0, 10);

export function dateLiberte(store, maintenant = new Date()) {
  const r = rangLiberte(fireEnregistre(store));
  return r == null ? null : isoDe(r, maintenant.getFullYear());
}

// Parts de chaque placement dans un versement : comme les versements mensuels, sinon les valeurs
function parts(etat, annee) {
  const l = (etat.actifs?.placements || []).filter(p => (p.enveloppe || p.type) !== 'PEE');
  for (const f of [p => getDcaForYear(p, annee), p => Number(p.valeur) || Number(p.apport) || 0, () => 1]) {
    const poids = l.map(p => Math.max(0, f(p))), somme = poids.reduce((a, b) => a + b, 0);
    if (somme > 0) return Object.fromEntries(l.map((p, i) => [p.id, poids[i] / somme]));
  }
  return {};
}

// Vue du store avec un effort en plus (une fois, ou chaque mois) ; rien n'est écrit
function avecEffort(store, { une = 0, parMois = 0, annee }) {
  const etat = store.getAll(), part = parts(etat, new Date().getFullYear()), inj = etat.parametres?.cashInjections || {};
  const placements = (etat.actifs?.placements || []).map(p => {
    const q = part[p.id];
    if (!q) return p;
    const n = { ...p };
    if (une) n.cashInjections = [...((p.cashInjections || []).length ? p.cashInjections : inj[p.id] || []), { year: annee, montant: une * q }];
    if (parMois) { n.dcaMensuel = (Number(p.dcaMensuel) || 0) + parMois * q; n.dcaOverrides = (p.dcaOverrides || []).map(o => ({ ...o, dcaMensuel: (Number(o.dcaMensuel) || 0) + parMois * q })); }
    return n;
  });
  const vue = { ...etat, actifs: { ...etat.actifs, placements } };
  return { getAll: () => vue, get: (k) => store.get(k) };
}

/** Jours gagnés par euro investi aujourd'hui (null si aucune date n'est en vue). */
export function joursParEuro(store) {
  const base = rangLiberte(fireEnregistre(store));
  if (base == null) return null;
  const an = new Date().getFullYear();
  // Une valeur réelle déjà saisie pour l'année en cours masque un versement de
  // cette année : on le place alors l'année suivante
  for (const annee of [an, an + 1]) {
    const r = rangLiberte(fireEnregistre(avecEffort(store, { une: 1000, annee })));
    if (r != null && base - r > 1e-6) return (base - r) * AN / 1000;
  }
  return null;
}

/** « Et si ? » : mois gagnés avec un versement mensuel plus élevé. */
export function moisGagnesAvec(store, parMois) {
  const a = rangLiberte(fireEnregistre(store)), b = rangLiberte(fireEnregistre(avecEffort(store, { parMois })));
  return a == null || b == null ? null : Math.round((a - b) * 12);
}

/** Versement mensuel prévu pour une année, réglé dans Patrimoine. Le PEE (épargne
 *  salariale) n'y entre que s'il est suivi dans Performance. */
export function versementPrevu(etat, annee) {
  const peeSuivi = (etat.perfLive?.lignes || []).some(l => l.enveloppe === 'PEE' && (l.apports || []).length);
  return Math.round((etat.actifs?.placements || []).filter(p => (p.enveloppe || p.type) !== 'PEE' || peeSuivi).reduce((t, p) => t + getDcaForYear(p, annee), 0) * 100) / 100;
}

/** Ce que l'app a vu partir en placements ce mois-ci : versements datés de
 *  Performance ou coches de Vie quotidienne (les deux décrivent le même argent :
 *  on retient le plus complet). Proposé à la clôture, corrigeable. */
export function investiVu(etat, mois, coches = 0) {
  let dates = 0;
  for (const l of etat.perfLive?.lignes || []) {
    if ((l.titulaire || '').trim()) continue;
    for (const a of l.apports || []) if (String(a.date || '').slice(0, 7) === mois) dates += Number(a.montant) || 0;
  }
  return Math.round(Math.max(dates, Number(coches) || 0) * 100) / 100;
}

const mots = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** Une ligne au nom d'un enfant (« DCA CTO Alice ») : épargné pour lui, pas pour ta liberté. */
export function pourUnEnfant(etat, l) {
  if (l.pour && l.pour !== 'moi') return true;
  const m = new Set(mots(l.nom || l.description));
  return (etat.donationConfig?.enfants || []).some(e => { const p = mots(e.prenom); return p.length > 0 && p.every(x => m.has(x)); });
}

const planDe = (etat, annee) => (etat.plansFiges || {})[annee] || null;

/** Peut-on compter ce mois ? Il faut un plan pour l'année et une date en vue. */
export function moisComptable(store, mois) {
  const etat = store.getAll(), annee = Number(mois.slice(0, 4)), plan = planDe(etat, annee);
  // La clôture de janvier peut figer le plan elle-même, si décembre a été manqué
  if (!plan && !mois.endsWith('-01')) return null;
  const prevu = plan?.versementMensuel ?? versementPrevu(etat, annee);
  return prevu > 0 && rangLiberte(fireEnregistre(store)) != null ? { prevu } : null;
}

const calculer = (investi, prevu, jpe) => Math.round((investi - prevu) * jpe) || 0;

/** À la clôture : enregistre l'effort du mois. Complète le plan s'il date d'avant cette fonction. */
export function enregistrerMois(store, mois, investi) {
  const annee = Number(mois.slice(0, 4)), etat = store.getAll(), plan = planDe(etat, annee), jpe = joursParEuro(store);
  if (!plan || jpe == null) return null;
  if (plan.versementMensuel == null || !plan.liberte) {
    store.set('plansFiges', { ...(store.get('plansFiges') || {}), [annee]: { ...plan, versementMensuel: plan.versementMensuel ?? versementPrevu(etat, annee), liberte: plan.liberte || dateLiberte(store) } });
  }
  const prevu = planDe(store.getAll(), annee).versementMensuel;
  const e = { investi, prevu, jpe, jours: calculer(investi, prevu, jpe) };
  store.set('tempsGagne', { ...(store.get('tempsGagne') || {}), [mois]: e });
  return e;
}

export function corrigerMois(store, mois, investi) {
  const tout = store.get('tempsGagne') || {}, e = tout[mois];
  if (!e) return null;
  const n = { ...e, investi, jours: calculer(investi, e.prevu, e.jpe) };
  store.set('tempsGagne', { ...tout, [mois]: n });
  return n;
}

export function oublierMois(store, mois) {
  const { [mois]: _, ...reste } = store.get('tempsGagne') || {};
  store.set('tempsGagne', reste);
}

/** Bilan d'une année : jours cumulés et date qui en découle. */
export function resumeAnnee(etat, annee) {
  const plan = planDe(etat, annee), t = etat.tempsGagne || {};
  const mois = Object.keys(t).filter(m => m.startsWith(`${annee}-`)).sort().map(m => ({ mois: m, ...t[m] }));
  if (!plan?.liberte || !mois.length) return null;
  const jours = mois.reduce((s, m) => s + m.jours, 0);
  return { annee, mois, jours, depart: plan.liberte, date: decaler(plan.liberte, -jours) };
}
