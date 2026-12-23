// ============================================================
// SENTINELLE IA — Simulation en direct (Lot 5)
// Principe 100 % gratuit, zéro serveur : les décisions du moteur ne
// dépendent que des cours de clôture (déterministe). La simulation
// « en direct » est donc un REJEU exact depuis sa date de départ,
// recalculé à chaque ouverture — strictement identique à ce qu'un
// traitement quotidien sur serveur aurait enregistré jour après jour.
// Les 3 profils tournent en parallèle. Changer le montant démarre une
// nouvelle simulation sans effacer l'historique de la précédente.
// La couche « actualités » est affichée à titre informatif (score
// mécanique du jour) : sans capture quotidienne garantie, elle
// n'influence pas les décisions — c'est écrit à l'écran.
// ============================================================
import { backtestPEA, walkForward, referenceVersementUnique, referenceMix } from './backtest.js?v=20261223b';

// ---------- Gestion des simulations ----------
export function demarrerSimulation({ series, noms, macroSeries, montant, env, profils, grilles, gardeFousParProfil, paramsBase, debutTrain, finTrain, derniereDate }) {
  // Calibrage figé AU DÉPART (walk-forward par profil) : la simulation en
  // direct n'a plus le droit de changer de réglages ensuite.
  const retenus = {};
  for (const [id, grille] of Object.entries(grilles)) {
    const wf = walkForward({
      series, noms, macroSeries, montant,
      paramsBase: { ...paramsBase, expositionMax: profils[id].expositionMax },
      gardeFous: gardeFousParProfil[id],
      debutEntrainement: debutTrain, finEntrainement: finTrain, grille,
    });
    retenus[id] = { dureeSatellite: wf.retenu.dureeSatellite, poidsSocle: wf.retenu.poidsSocle };
  }
  return { id: Date.now(), env, ancrage: derniereDate, montant, retenus, active: true };
}

// Rejoue une simulation depuis son ancrage, pour un profil donné.
export function rejouerSimulation({ sim, profilId, series, noms, macroSeries, paramsBase, gardeFous, expositionMax }) {
  const retenu = sim.retenus[profilId];
  if (!retenu) return null;
  return backtestPEA({
    series, noms, macroSeries,
    montant: sim.montant,
    debut: sim.ancrage,
    fin: null,
    params: { ...paramsBase, ...retenu, expositionMax },
    gardeFous,
  });
}

// ---------- Critères de passage en réel (point 9) ----------
export function criteresPassageReel({ replay, refCourbe, refPire, ancrage, derniereDate, impotLiquidation = 0 }) {
  const mois = (new Date(derniereDate) - new Date(ancrage)) / (30.44 * 86400000);
  const botNet = replay.valeurFinaleNette ?? replay.valeurFinale;
  const refNet = refCourbe[refCourbe.length - 1][1];
  return {
    moisEcoules: Math.floor(mois * 10) / 10,
    dureeOk: mois >= 6,
    batReference: botNet > refNet,
    botNet, refNet,
    chuteOk: replay.pireBaisse >= refPire,
    pireBot: replay.pireBaisse, pireRef: refPire,
    candidate: mois >= 6 && botNet > refNet && replay.pireBaisse >= refPire,
  };
}

// ---------- Couche actualités : score mécanique du jour ----------
const MOTS_POSITIFS = ['relève ses objectifs', 'dépasse les attentes', 'supérieur aux attentes', 'record', 'bond', 's\'envole', 'en forte hausse', 'contrat majeur', 'relèvement', 'accélère', 'rachat d\'actions', 'dividende en hausse', 'franchit un sommet', 'meilleur que prévu', 'optimiste', 'rebond'];
const MOTS_NEGATIFS = ['avertissement sur résultats', 'profit warning', 'abaisse ses prévisions', 'inférieur aux attentes', 'chute', 's\'effondre', 'en forte baisse', 'plonge', 'suppressions de postes', 'enquête', 'amende', 'sanction', 'récession', 'faillite', 'dégradation', 'décevant', 'krach'];

export function scorerNews(items, nomsActifs = []) {
  let global = 0, analyses = 0;
  const parActif = {};
  for (const n of items || []) {
    const titre = (n.titre || '').toLowerCase();
    let s = 0;
    for (const m of MOTS_POSITIFS) if (titre.includes(m)) s += 1;
    for (const m of MOTS_NEGATIFS) if (titre.includes(m)) s -= 1;
    if (s !== 0) { global += Math.sign(s); analyses++; }
    for (const nom of nomsActifs) {
      const cleNom = nom.toLowerCase();
      if (cleNom.length >= 4 && titre.includes(cleNom)) {
        parActif[nom] = (parActif[nom] || 0) + (s !== 0 ? Math.sign(s) : 0);
      }
    }
  }
  const climat = analyses === 0 ? 'neutre' : global > 1 ? 'plutôt positif' : global < -1 ? 'plutôt négatif' : 'neutre';
  return { climat, global, analyses, total: (items || []).length, parActif };
}
