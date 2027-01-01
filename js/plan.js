// Horizon — « Suis-je en avance sur mon plan ? »
// Le plan est une projection FIGÉE : il ne bouge plus quand les réglages
// changent. Le réel vient des photos prises à chaque clôture mensuelle
// (histoPatrimoine). Les deux sont comparés hors immobilier, en valeur brute.
import { computeProjection } from './utils.js?v=20270101d';
import { versementPrevu, dateLiberte } from './temps-gagne.js?v=20270101d';

const r2 = (v) => Math.round(v * 100) / 100;
const cleMois = (a, m) => `${a}-${String(m).padStart(2, '0')}`;

// Valeur brute hors immobilier d'une fin d'année projetée : placements avant
// impôts latents + épargne + héritage en attente + comptes courants
export const brutHorsImmo = (s) => s.totalLiquiditesNettes + (s.placements - s.cashApresImpot);
export const reelHorsImmo = (h) => (Number(h.cc) || 0) + (Number(h.epargne) || 0) + (Number(h.placements) || 0);

/** Progression prévue pour `annee`, répartie mois par mois depuis `depart`. */
export function calculerPlan(store, { annee, moisDepart, depart, maintenant = new Date() }) {
  const snaps = computeProjection(store);
  const fin = snaps.find(s => s.calendarYear === annee);
  if (!fin) return null;
  const avant = snaps.find(s => s.calendarYear === annee - 1);
  const etat = store.getAll();
  const somme = (l, f) => (l || []).reduce((t, x) => t + f(x), 0);
  // Base du calcul : la fin d'année précédente projetée, ou les valeurs saisies
  // d'aujourd'hui quand le plan porte sur l'année en cours
  // (les valeurs « fin d'année » enregistrées passent devant : la projection en part)
  const clos = etat.parametres?.actualisations?.[annee - 1] || {};
  const base = avant ? brutHorsImmo(avant)
    : somme(etat.actifs?.placements, p => Number(clos.placements?.[p.id] ?? (Number(p.valeur) || Number(p.apport))) || 0)
      + (clos.epargne !== undefined ? Number(clos.epargne) || 0 : somme(etat.actifs?.epargne, e => Number(e.solde) || 0))
      + somme(etat.actifs?.comptesCourants, c => Number(c.solde) || 0);
  const [aD, mD] = moisDepart.split('-').map(Number);
  const rangDepart = aD === annee ? mD : 0; // 0 = fin décembre précédente
  const heritages = (etat.heritage || []).filter(h => h.type !== 'Immobilier' && Number(h.montant) > 0
    && String(h.dateInjection || '').slice(0, 4) === String(annee));
  const totHer = somme(heritages, h => Number(h.montant) || 0);
  const nb = 12 - rangDepart;
  // Partie des valeurs du 31 décembre, l'année projetée compte 12 mois : un plan refait
  // en cours d'année n'en garde que les mois restants
  const progression = (brutHorsImmo(fin) - base - totHer) * (!avant && clos.placements ? nb / 12 : 1);
  if (nb <= 0) return null;
  const points = [{ mois: moisDepart, v: r2(depart) }];
  for (let m = rangDepart + 1; m <= 12; m++) {
    const her = somme(heritages.filter(h => Number(String(h.dateInjection).slice(5, 7)) <= m), h => Number(h.montant) || 0);
    points.push({ mois: cleMois(annee, m), v: r2(depart + progression * (m - rangDepart) / nb + her) });
  }
  return { annee, moisDepart, figeLe: maintenant.toISOString(), scenario: etat.parametres?.scenarioActif || null, points,
    versementMensuel: versementPrevu(etat, annee), liberte: dateLiberte(store) }; // repères du temps gagné
}

export const lirePlans = (store) => store.get('plansFiges') || {};

/** Plan à afficher : celui de l'année en cours, sinon celui de l'an prochain. */
export function planActif(store, maintenant = new Date()) {
  const p = lirePlans(store), a = maintenant.getFullYear();
  return p[a] || p[a + 1] || null;
}

/** Écart réel − prévu à chaque clôture couverte par le plan. */
export function comparerAuPlan(plan, histo) {
  const parMois = Object.fromEntries((histo || []).map(h => [h.mois, reelHorsImmo(h)]));
  return plan.points.map((p, i) => {
    const reel = parMois[p.mois];
    return { mois: p.mois, prevu: p.v, reel: reel == null ? (i === 0 ? p.v : null) : r2(reel), ecart: reel == null || i === 0 ? null : r2(reel - p.v) };
  });
}

/** À la clôture de décembre (ou de janvier si elle a été manquée), fige le plan
 *  de l'année s'il n'existe pas. Ne remplace jamais un plan existant. */
export function figerSiBesoin(store, moisClos, maintenant = new Date()) {
  const [a, m] = moisClos.split('-').map(Number);
  if (m !== 12 && m !== 1) return null;
  const annee = m === 12 ? a + 1 : a;
  const plans = lirePlans(store);
  if (plans[annee]) return null;
  const photo = (store.get('histoPatrimoine') || []).find(h => h.mois === moisClos);
  if (!photo) return null;
  const plan = calculerPlan(store, { annee, moisDepart: moisClos, depart: reelHorsImmo(photo), maintenant });
  if (!plan) return null;
  store.set('plansFiges', { ...plans, [annee]: plan });
  return plan;
}
