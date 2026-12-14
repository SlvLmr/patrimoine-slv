// ============================================================
// SENTINELLE IA — Backtest walk-forward PEA (Lot 1)
// Entraînement 2005-2018 (petite grille de réglages), paramètres
// figés, puis évaluation 2019 → aujourd'hui, jamais vue.
// Décisions à la clôture → exécution sur l'OHLC du LENDEMAIN.
// Frais 1 €/ordre, actions entières, cash au taux BCE dépôt.
// ============================================================

import { deciderOrdres, executerJournee, thermostatMacro, adapterAuMontant, GARDE_FOUS_DEFAUT } from './moteur.js?v=20261214s';
import { tauxMonetaireQuotidien } from './donnees.js?v=20261214s';
import { creerFiscCTO, creerFiscCrypto, PFU_DEFAUT } from './fiscalite.js?v=20261214s';

function etatCashAvant(res) { return res.cash; } // la valeur de la veille sert d'assiette (pas quotidien : écart négligeable)

// Cadence des décisions : socle re-évalué chaque fin de mois, satellite chaque
// semaine (vendredi soir). `dureeSatellite` module la vitesse de rotation via
// le seuil de score (plus courte durée = seuil de sortie plus réactif).
export function backtestPEA({ series, noms, macroSeries, montant, debut, fin, params, gardeFous = GARDE_FOUS_DEFAUT }) {
  // Calendrier maître : dates de l'actif le plus couvert (le socle S&P)
  const maitre = series[params.socleCles[0]];
  const dates = maitre.dates;
  const idxDebut = dates.findIndex(d => d >= debut);
  let idxFin = dates.length - 1;
  if (fin) { const f = dates.findIndex(d => d > fin); if (f > 0) idxFin = f - 1; }
  if (idxDebut < 0 || idxDebut > idxFin) throw new Error('période introuvable dans les données'); // une seule séance = valide (simulation qui vient de démarrer)

  // Index par date et par actif (les places n'ont pas les mêmes jours fériés)
  const indexPar = {};
  for (const [cle, s] of Object.entries(series)) {
    const m = new Map();
    s.dates.forEach((d, i) => m.set(d, i));
    indexPar[cle] = m;
  }
  const tauxJour = tauxMonetaireQuotidien(macroSeries.bceDepot);
  const adapt = adapterAuMontant(montant, gardeFous);
  const regles = params.regles || {};          // { fractions, spread, fiscalite: 'cto'|'crypto'|null, tauxPFU }
  const fisc = regles.fiscalite === 'cto' ? creerFiscCTO(regles.tauxPFU ?? PFU_DEFAUT)
    : regles.fiscalite === 'crypto' ? creerFiscCrypto(regles.tauxPFU ?? PFU_DEFAUT) : null;
  let impotsPayes = 0;

  let etat = { cash: montant, positions: {} };
  let ordresEnAttente = [];
  const sortiesStop = {};
  let plusHaut = montant;
  const courbe = [];
  const journal = [];
  const compositions = [];
  let nbOrdresExecutes = 0;
  let enPause = false;

  const indicesDuJour = (d) => {
    const i = {};
    for (const cle of Object.keys(series)) {
      const k = indexPar[cle].get(d);
      if (k !== undefined) i[cle] = k;
      else {
        // dernier index connu ≤ d (jour férié local)
        const sDates = series[cle].dates;
        let lo = 0, hi = sDates.length - 1, res = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (sDates[mid] <= d) { res = mid; lo = mid + 1; } else hi = mid - 1; }
        if (res >= 0) i[cle] = res;
      }
    }
    return i;
  };

  const valeurDuJour = (i) => {
    let v = etat.cash;
    for (const [cle, pos] of Object.entries(etat.positions)) {
      const k = i[cle];
      if (k !== undefined) v += pos.qte * series[cle].c[k];
    }
    return v;
  };

  for (let t = idxDebut; t <= idxFin; t++) {
    const d = dates[t];
    const i = indicesDuJour(d);

    // 1. Rémunération du cash (parking monétaire)
    etat.cash *= 1 + tauxJour(d);

    // 2. Exécution des ordres posés la veille, sur l'OHLC du jour
    if (ordresEnAttente.length || Object.keys(etat.positions).length) {
      const barres = {};
      for (const cle of new Set([...ordresEnAttente.map(o => o.cle), ...Object.keys(etat.positions)])) {
        const k = indexPar[cle].get(d);
        if (k !== undefined) {
          const s = series[cle];
          barres[cle] = { o: s.o[k], h: s.h[k], l: s.l[k], c: s.c[k] };
        }
      }
      const valeurVeille = courbe.length ? courbe[courbe.length - 1][1] : montant;
      const res = executerJournee({ etatPortefeuille: etat, ordres: ordresEnAttente, barres, spread: regles.spread || 0 });
      for (const ex of res.executions) {
        nbOrdresExecutes++;
        journal.push({ date: d, ...ex, nom: noms[ex.cle] || ex.cle });
        if (ex.type === 'achat' && res.positions[ex.cle] && res.positions[ex.cle].entree === undefined) {
          res.positions[ex.cle] = { ...res.positions[ex.cle], entree: t };
        }
        if (ex.type === 'vente' && ex.raison === 'stop') sortiesStop[ex.cle] = t;
        if (fisc) {
          const annee = Number(d.slice(0, 4));
          if (regles.fiscalite === 'cto') {
            if (ex.type === 'vente') fisc.onVente(annee, ex.pv);
          } else if (regles.fiscalite === 'crypto') {
            if (ex.type === 'achat') fisc.onAchat(ex.qte * ex.prix);
            if (ex.type === 'vente') fisc.onCession(annee, ex.qte * ex.prix, Math.max(ex.qte * ex.prix, valeurVeille - etat.cash));
          }
        }
      }
      etat = { cash: res.cash, positions: res.positions };
      ordresEnAttente = [];
    }

    // Clôture fiscale au passage d'année
    if (fisc && t > idxDebut) {
      const anneePrec = dates[t - 1].slice(0, 4);
      if (d.slice(0, 4) !== anneePrec) {
        const impot = fisc.cloturerAnnee(Number(anneePrec));
        if (impot > 0) { etat.cash -= impot; impotsPayes += impot; journal.push({ date: d, type: 'impot', nom: 'Impôt (PFU)', montant: Math.round(impot) }); }
      }
    }

    const valeur = valeurDuJour(i);
    plusHaut = Math.max(plusHaut, valeur);
    courbe.push([d, Math.round(valeur * 100) / 100]);

    // 3. Décisions du soir (fin de semaine, ou fin de mois pour le socle seul)
    const estVendredi = new Date(d + 'T12:00:00Z').getUTCDay() === 5;
    const estFinDeMois = t + 1 <= idxFin && dates[t + 1].slice(0, 7) !== d.slice(0, 7);
    if (estFinDeMois) {
      const parts = { monetaire: etat.cash / valeur };
      for (const [cle, pos] of Object.entries(etat.positions)) {
        const k = i[cle];
        if (k !== undefined && pos.qte > 0) {
          const groupe = params.socleCles.includes(cle) ? cle : 'actions';
          parts[groupe] = (parts[groupe] || 0) + pos.qte * series[cle].c[k] / valeur;
        }
      }
      compositions.push({ date: d, parts });
    }
    if (!estVendredi && !estFinDeMois) continue;

    const macro = thermostatMacro(macroSeries, d);
    // Ré-entrée après pause : seulement quand le climat redevient au moins « plutôt favorable »
    if (enPause && macro.exposition < 0.75) continue;
    enPause = false;

    const decision = deciderOrdres({
      etatPortefeuille: etat,
      marche: { series, i, noms },
      macro,
      params: { ...params, ...adapt, tailleMin: adapt.tailleMin, sortiesStop },
      gardeFous,
      valeurTotale: valeur,
      plusHautEnveloppe: plusHaut,
      contexte: { finDeMois: estFinDeMois, vendredi: estVendredi, t },
    });
    if (decision.pause) enPause = true;
    ordresEnAttente = decision.ordres;
  }

  // Ordres du jour : ce que le moteur poserait pour la prochaine séance
  const dFinal = dates[idxFin];
  const iFinal = indicesDuJour(dFinal);
  const valeurFinaleBrute = valeurDuJour(iFinal);
  const decisionFinale = deciderOrdres({
    etatPortefeuille: etat,
    marche: { series, i: iFinal, noms },
    macro: thermostatMacro(macroSeries, dFinal),
    params: { ...params, ...adapt, tailleMin: adapt.tailleMin, sortiesStop },
    gardeFous,
    valeurTotale: valeurFinaleBrute,
    plusHautEnveloppe: plusHaut,
    contexte: { finDeMois: true, vendredi: true, t: idxFin },
  });

  // Mesures finales
  const valeurFinale = courbe[courbe.length - 1][1];
  let pic = -Infinity, pireBaisse = 0;
  for (const [, v] of courbe) { pic = Math.max(pic, v); pireBaisse = Math.min(pireBaisse, v / pic - 1); }
  let impotLiquidation = 0;
  if (fisc) {
    const anneeFin = Number(dFinal.slice(0, 4));
    if (regles.fiscalite === 'cto') {
      let gainsLatents = 0;
      for (const [cle, pos] of Object.entries(etat.positions)) {
        const k = iFinal[cle];
        if (k !== undefined) gainsLatents += (series[cle].c[k] - pos.pru) * pos.qte;
      }
      impotLiquidation = fisc.impotLiquidation(anneeFin, gainsLatents);
    } else {
      let valeurCrypto = 0;
      for (const [cle, pos] of Object.entries(etat.positions)) {
        const k = iFinal[cle];
        if (k !== undefined) valeurCrypto += series[cle].c[k] * pos.qte;
      }
      impotLiquidation = fisc.impotLiquidation(anneeFin, valeurCrypto);
    }
  }
  return {
    courbe, journal, valeurFinale, pireBaisse, nbOrdresExecutes, alerte: adapt.alerte,
    compositions, ordresDuJour: decisionFinale.ordres, macroFinale: decisionFinale.macroEtat,
    positionsFinales: etat.positions, derniereDate: dFinal,
    impotsPayes, impotLiquidation, valeurFinaleNette: Math.round((valeurFinale - impotLiquidation) * 100) / 100,
  };
}

// ---------- Références ----------
// Versement unique au départ (ou DCA mensuel en option), actions entières,
// 1 € par ordre, même capital, même période.
export function referenceVersementUnique({ serie, montant, debut, fin, fractions = false }) {
  const dates = serie.dates;
  const i0 = dates.findIndex(d => d >= debut);
  if (i0 < 0) throw new Error('début hors historique');
  let iFin = dates.length - 1;
  if (fin) { const f = dates.findIndex(d => d > fin); if (f > 0) iFin = f - 1; }
  const prix0 = serie.c[i0];
  const qte = fractions ? (montant - 1) / prix0 : Math.floor((montant - 1) / prix0); // frais de 1 € ; parts entières en PEA
  let cash = montant - 1 - qte * prix0;
  const courbe = [];
  let pic = -Infinity, pire = 0;
  for (let t = i0; t <= iFin; t++) {
    const v = qte * serie.c[t] + cash;
    courbe.push([dates[t], Math.round(v * 100) / 100]);
    pic = Math.max(pic, v); pire = Math.min(pire, v / pic - 1);
  }
  return { courbe, valeurFinale: courbe[courbe.length - 1][1], pireBaisse: pire };
}

// Mix pondéré (ton DCA 375/80/35) : versement unique réparti au prorata.
export function referenceMix({ seriesParCle, parts, montant, debut, fin, fractions = false }) {
  const total = parts.reduce((s, [, p]) => s + p, 0);
  const jambes = parts.map(([cle, p]) => referenceVersementUnique({ serie: seriesParCle[cle], montant: montant * p / total, debut, fin, fractions }));
  // Alignement sur la 1re jambe
  const courbe = jambes[0].courbe.map(([d], idx) => {
    let v = 0;
    for (const j of jambes) v += (j.courbe[idx] ? j.courbe[idx][1] : j.courbe[j.courbe.length - 1][1]);
    return [d, Math.round(v * 100) / 100];
  });
  let pic = -Infinity, pire = 0;
  for (const [, v] of courbe) { pic = Math.max(pic, v); pire = Math.min(pire, v / pic - 1); }
  return { courbe, valeurFinale: courbe[courbe.length - 1][1], pireBaisse: pire };
}

// ---------- Walk-forward ----------
// Petite grille honnête : durée satellite (10/21/63 j) × poids socle (0,5/0,6/0,7).
// Sélection sur l'ENTRAÎNEMENT uniquement (meilleur rendement/pire-baisse),
// puis UNE SEULE évaluation sur la période de test avec les réglages figés.
export const GRILLE_WALK_FORWARD = [];
for (const duree of [10, 21, 63]) for (const poids of [0.5, 0.6, 0.7]) GRILLE_WALK_FORWARD.push({ dureeSatellite: duree, poidsSocle: poids });

export function walkForward({ series, noms, macroSeries, montant, finEntrainement = '2018-12-31', debutEntrainement = '2005-01-01', finTest, paramsBase, gardeFous, grille = GRILLE_WALK_FORWARD }) {
  const resultatsTrain = grille.map(g => {
    const r = backtestPEA({ series, noms, macroSeries, montant, debut: debutEntrainement, fin: finEntrainement, params: { ...paramsBase, ...g }, gardeFous });
    const rendement = r.valeurFinale / montant - 1;
    const note = rendement / Math.max(0.05, -r.pireBaisse); // rendement rapporté à la pire baisse
    return { ...g, rendement, pireBaisse: r.pireBaisse, note };
  }).sort((a, b) => b.note - a.note);
  const retenu = resultatsTrain[0];
  const paramsRetenus = { ...paramsBase, dureeSatellite: retenu.dureeSatellite, poidsSocle: retenu.poidsSocle };
  const test = backtestPEA({ series, noms, macroSeries, montant, debut: incrementeJour(finEntrainement), fin: finTest, params: paramsRetenus, gardeFous });
  const entrainement = backtestPEA({ series, noms, macroSeries, montant, debut: debutEntrainement, fin: finEntrainement, params: paramsRetenus, gardeFous });
  return { retenu, resultatsTrain, test, entrainement };
}

function incrementeJour(dISO) {
  const d = new Date(dISO + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
