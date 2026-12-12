// ============================================================
// SENTINELLE IA — Moteur de décision (Lot 1 : couches 1 Tendance
// et 2 Macro), génération d'ordres à 3 prix, garde-fous.
// Fonctions pures : aucune donnée réseau ici, tout est injecté.
// ============================================================

export const FRAIS_ORDRE = 1; // 1 € par ordre (achat comme vente)

export const GARDE_FOUS_DEFAUT = {
  stopLigne: 0.08,          // stop-loss par ligne : −8 %
  pauseEnveloppe: 0.15,     // pause : −15 % depuis le plus haut
  poidsMaxLigne: 0.30,      // poids max d'une ligne
  ordresMaxSemaine: 6,
  tailleMinPosition: 1000,  // € — pour que l'ordre à 1 € pèse ~0,1 %
  carenceApresStop: 10,     // séances sans rachat d'un titre sorti sur stop (anti ping-pong)
};

// ---------- Indicateurs (couche 1 : Tendance) ----------
export function sma(c, i, n) {
  if (i + 1 < n) return null;
  let s = 0;
  for (let k = i - n + 1; k <= i; k++) s += c[k];
  return s / n;
}

// Momentum « 12 mois hors dernier mois » : perf de J-252 à J-21.
export function momentum12_1(c, i) {
  if (i < 252) return null;
  const a = c[i - 252], b = c[i - 21];
  return a > 0 ? b / a - 1 : null;
}
export function momentum(c, i, n) {
  if (i < n) return null;
  const a = c[i - n];
  return a > 0 ? c[i] / a - 1 : null;
}

// Score de tendance d'un actif à l'indice i : combinaison momentum 12-1,
// 6 mois, 3 mois + position vs MM50/MM200. Null si historique insuffisant.
export function scoreTendance(c, i) {
  const m12 = momentum12_1(c, i);
  const m6 = momentum(c, i, 126);
  const m3 = momentum(c, i, 63);
  const mm50 = sma(c, i, 50);
  const mm200 = sma(c, i, 200);
  if (m12 === null || mm200 === null) return null;
  let score = 0.5 * m12 + 0.3 * (m6 ?? 0) + 0.2 * (m3 ?? 0);
  if (c[i] > mm200) score += 0.02; else score -= 0.04; // pénalité sous la MM200
  if (mm50 !== null && c[i] < mm50) score -= 0.01;
  return score;
}

// ---------- Couche 2 : thermostat macro ----------
// Entrées : dernières valeurs connues À LA DATE d (pas de triche).
// Sortie : exposition cible 0 → 1 (part actions du socle), et un état lisible.
export function thermostatMacro({ bceDepot, ipch, us10, us3m }, dateISO) {
  const derniere = (serie) => {
    let v = null, vPrec = null;
    for (const [d, x] of serie || []) {
      if (d <= dateISO || (d.length === 7 && d <= dateISO.slice(0, 7))) { vPrec = v; v = x; } else break;
    }
    return { v, vPrec };
  };
  const depot = derniere(bceDepot);
  const infl = derniere(ipch);
  const d10 = derniere(us10);
  const d3m = derniere(us3m);

  let points = 0, total = 0;
  // Direction des taux BCE : baisse ou stabilité = favorable
  if (depot.v !== null) { total++; if (depot.vPrec === null || depot.v <= depot.vPrec) points++; }
  // Inflation zone euro : sous 3 % = favorable
  if (infl.v !== null) { total++; if (infl.v < 3) points++; }
  // Courbe US : pente 10 ans − 3 mois positive = favorable (inversion = signal de tension)
  if (d10.v !== null && d3m.v !== null) { total++; if (d10.v - d3m.v > 0) points++; }
  // Taux réels BCE : dépôt sous inflation + 1 pt = encore accommodant
  if (depot.v !== null && infl.v !== null) { total++; if (depot.v < infl.v + 1) points++; }

  const ratio = total > 0 ? points / total : 0.5;
  const exposition = ratio >= 0.9 ? 1 : ratio >= 0.65 ? 0.75 : ratio >= 0.4 ? 0.5 : 0.25;
  const etat = exposition >= 1 ? 'favorable' : exposition >= 0.75 ? 'plutôt favorable' : exposition >= 0.5 ? 'tendu' : 'défavorable';
  return { exposition, etat, points, total };
}

// ---------- Adaptation au montant ----------
export function adapterAuMontant(montant, gardeFous = GARDE_FOUS_DEFAUT) {
  const satellites = montant >= 7500 ? 3 : montant >= 4000 ? 2 : montant >= 2000 ? 1 : 0;
  const lignesSocle = montant >= 3000 ? 2 : 1;
  const alerte = montant < 3000
    ? `Avec ${Math.round(montant).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, '\u00a0')} € et des actions entières, le moteur ne peut tenir que ${Math.max(1, satellites + lignesSocle)} ou ${Math.max(2, satellites + lignesSocle + 1)} lignes, et chaque ordre de 1 € pèse ${(100 / Math.max(montant, 1) * 1).toFixed(1).replace('.', ',')} à ${(200 / Math.max(montant, 1)).toFixed(1).replace('.', ',')} % : résultats peu représentatifs.`
    : null;
  return { satellites, lignesSocle, alerte, tailleMin: Math.min(gardeFous.tailleMinPosition, montant * 0.2) };
}

// ---------- Décisions du soir ----------
// Construit la cible du socle (rotation ETF) et du satellite (actions), puis
// les ordres à 3 prix. `etatPortefeuille` = { cash, positions: {cle: {qte, pru, stop}} }.
// `marche` = { series: {cle: {dates,o,h,l,c}}, i: {cle: index du jour}, noms: {cle: nom} }.
export function deciderOrdres({ etatPortefeuille, marche, macro, params, gardeFous = GARDE_FOUS_DEFAUT, valeurTotale, plusHautEnveloppe, contexte = { finDeMois: true, vendredi: true, t: Number.MAX_SAFE_INTEGER } }) {
  const ordres = [];
  const journal = [];
  const { socleCles, satelliteCles, poidsSocle = 0.6, dureeSatellite = 21 } = params;
  const estSocle = (cle) => socleCles.includes(cle);

  // Pause de l'enveloppe : −15 % depuis le plus haut → tout vendre, repli monétaire
  if (plusHautEnveloppe > 0 && valeurTotale < plusHautEnveloppe * (1 - gardeFous.pauseEnveloppe)) {
    for (const [cle, pos] of Object.entries(etatPortefeuille.positions)) {
      if (pos.qte > 0) ordres.push({ type: 'vente', cle, qte: pos.qte, mode: 'ouverture', raison: 'pause', phrase: `Enveloppe en baisse de plus de ${Math.round(gardeFous.pauseEnveloppe * 100)} % depuis son plus haut : tout passe à l'abri en monétaire.` });
    }
    return { ordres, journal: [{ type: 'pause', phrase: `Garde-fou déclenché : repli général en monétaire.` }], pause: true };
  }

  // --- Socle : classement des supports par score de tendance, filtré par la macro
  const scores = {};
  for (const cle of socleCles) {
    const s = marche.series[cle];
    const i = marche.i[cle];
    scores[cle] = (s && i !== undefined) ? scoreTendance(s.c, i) : null;
  }
  const expoEff = Math.min(macro.exposition, params.expositionMax ?? 1);
  const classes = socleCles.filter(k => scores[k] !== null).sort((a, b) => scores[b] - scores[a]);
  const nSocle = Math.max(1, params.lignesSocle || 2);
  const retenusSocle = classes.filter(k => scores[k] > 0).slice(0, nSocle);
  const poidsParSocle = {};
  if (retenusSocle.length) {
    const brut = [0.6, 0.4, 0.25].slice(0, retenusSocle.length);
    const somme = brut.reduce((s, x) => s + x, 0);
    retenusSocle.forEach((k, idx) => { poidsParSocle[k] = poidsSocle * expoEff * (brut[idx] / somme); });
  }

  // --- Satellite : top momentum parmi les actions au-dessus de leur MM200
  const nSat = params.satellites ?? 2;
  const sortiesStop = params.sortiesStop || {}; // {cle: index de la séance de sortie}
  const enCarence = (k) => sortiesStop[k] !== undefined && (contexte.t - sortiesStop[k]) < (gardeFous.carenceApresStop ?? 10);
  const candidats = satelliteCles
    .filter(k => !enCarence(k))
    .map(k => ({ k, i: marche.i[k], s: marche.series[k] }))
    .filter(x => x.s && x.i !== undefined)
    .map(x => ({ ...x, score: scoreTendance(x.s.c, x.i), mm200: sma(x.s.c, x.i, 200) }))
    .filter(x => x.score !== null && x.mm200 !== null && x.s.c[x.i] > x.mm200 && x.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, nSat);
  const poidsParSat = {};
  const poidsSat = (1 - poidsSocle) * expoEff;
  candidats.forEach(x => { poidsParSat[x.k] = Math.min(poidsSat / Math.max(nSat, 1), GARDE_FOUS_DEFAUT.poidsMaxLigne); });

  // --- Cibles consolidées et écarts → ordres
  const cibles = { ...poidsParSocle, ...poidsParSat };
  // Plafond de poids par ligne
  for (const k of Object.keys(cibles)) cibles[k] = Math.min(cibles[k], gardeFous.poidsMaxLigne);

  // Ventes : positions qui ne sont plus dans la cible (retournement) → sortie à l'ouverture.
  // Cadence : socle en fin de mois, satellite le vendredi et après sa durée de détention minimale.
  for (const [cle, pos] of Object.entries(etatPortefeuille.positions)) {
    if (pos.qte <= 0 || (cle in cibles)) continue;
    if (estSocle(cle) && !contexte.finDeMois) continue;
    if (!estSocle(cle)) {
      if (!contexte.vendredi) continue;
      const detenuDepuis = contexte.t - (pos.entree ?? 0);
      if (detenuDepuis < dureeSatellite) continue; // on laisse vivre la position
    }
    ordres.push({ type: 'vente', cle, qte: pos.qte, mode: 'ouverture', raison: 'signal', phrase: `Vendre ${marche.noms[cle] || cle} : la tendance s'est retournée.` });
  }

  // Réduction partielle du socle quand il dépasse nettement sa cible (fin de mois) :
  // c'est ainsi que l'exposition redescend quand le climat macro se tend.
  if (contexte.finDeMois) {
    for (const [cle, pos] of Object.entries(etatPortefeuille.positions)) {
      if (!estSocle(cle) || pos.qte <= 0 || !(cle in cibles)) continue;
      const sM = marche.series[cle]; const iM = marche.i[cle];
      if (!sM || iM === undefined) continue;
      const prix = sM.c[iM];
      const detenu = pos.qte * prix;
      const vise = valeurTotale * cibles[cle];
      if (detenu > vise * 1.25 && detenu - vise > prix) {
        const qte = Math.min(pos.qte, Math.floor((detenu - vise) / prix));
        if (qte >= 1) ordres.push({ type: 'vente', cle, qte, mode: 'ouverture', raison: 'allegement', phrase: `Alléger ${marche.noms[cle] || cle} : le climat s'est tendu, retour vers la cible.` });
      }
    }
  }

  // Achats / renforcements : écart cible − détenu, si ≥ taille minimale
  for (const [cle, poids] of Object.entries(cibles)) {
    if (estSocle(cle) && !contexte.finDeMois) continue;
    if (!estSocle(cle) && !contexte.vendredi) continue;
    if (enCarence(cle)) continue;
    const s = marche.series[cle];
    const i = marche.i[cle];
    const prix = s.c[i];
    const pos = etatPortefeuille.positions[cle];
    const detenu = pos ? pos.qte * prix : 0;
    const viseEUR = valeurTotale * poids;
    const ecart = viseEUR - detenu;
    const planchers = params.fractions ? [params.tailleMin || 0, viseEUR * 0.15] : [params.tailleMin || 0, prix, viseEUR * 0.15];
    if (ecart < Math.max(...planchers)) continue; // bande morte anti-frais
    const qte = params.fractions ? Math.round(ecart / prix * 1e6) / 1e6 : Math.floor(ecart / prix);
    if (params.fractions ? qte <= 0 : qte < 1) continue;
    const bas20 = plusBas(s.l, i, 20);
    const haut60 = plusHaut(s.h, i, 60);
    const stop = estSocle(cle)
      ? prix * (1 - gardeFous.stopLigne)
      : Math.max(bas20 ?? prix * (1 - gardeFous.stopLigne), prix * (1 - gardeFous.stopLigne));
    const objectif = Math.max(haut60 ?? prix * 1.1, prix * 1.05);
    const scoreInfo = estSocle(cle) ? scores[cle] : (candidats.find(x => x.k === cle)?.score ?? null);
    ordres.push({
      type: 'achat', cle, qte, mode: 'limite', limite: arrondiPrix(prix),
      stop: arrondiPrix(stop), objectif: arrondiPrix(objectif),
      engage: qte * prix, risque: Math.round(qte * (prix - stop)), vise: Math.round(qte * (objectif - prix)),
      pourquoi: {
        score: scoreInfo === null ? null : Math.round(scoreInfo * 1000) / 1000,
        macro: macro.etat,
        stopBase: bas20 !== null && !estSocle(cle) ? 'dernier point bas (20 séances)' : `garde-fou de ${Math.round(gardeFous.stopLigne * 100)} %`,
        objectifBase: haut60 !== null ? 'précédent sommet (60 séances)' : 'progression type de 10 %',
        socle: estSocle(cle),
      },
      phrase: `Acheter ${qte} ${marche.noms[cle] || cle} à ${fmtE(prix)} maximum — Objectif ${fmtE(objectif)} — Stop ${fmtE(stop)} — Risque ${Math.round(qte * (prix - stop))} € pour viser ${Math.round(qte * (objectif - prix))} €.`,
    });
  }

  // Stops remontés (jamais baissés) sur les positions gagnantes conservées
  for (const [cle, pos] of Object.entries(etatPortefeuille.positions)) {
    if (pos.qte <= 0 || !(cle in cibles)) continue;
    const s = marche.series[cle];
    const i = marche.i[cle];
    const prix = s.c[i];
    if (prix > pos.pru * 1.05) {
      const nouveau = Math.max(pos.stop || 0, arrondiPrix(Math.max(plusBas(s.l, i, 20) ?? 0, prix * (1 - gardeFous.stopLigne))));
      if (nouveau > (pos.stop || 0)) {
        ordres.push({ type: 'stop-maj', cle, stop: nouveau, phrase: `Stop remonté sur ${marche.noms[cle] || cle} : ${fmtE(nouveau)} (sécurise une partie du gain).` });
      }
    }
  }

  // Garde-fou : nombre maximal d'ordres (les mises à jour de stop ne comptent pas)
  const executables = ordres.filter(o => o.type !== 'stop-maj');
  if (executables.length > gardeFous.ordresMaxSemaine) {
    const garder = new Set(executables
      .sort((a, b) => (b.type === 'vente') - (a.type === 'vente') || (b.engage || 0) - (a.engage || 0))
      .slice(0, gardeFous.ordresMaxSemaine));
    for (let j = ordres.length - 1; j >= 0; j--) {
      if (ordres[j].type !== 'stop-maj' && !garder.has(ordres[j])) ordres.splice(j, 1);
    }
  }

  return { ordres, journal, pause: false, cibles, macroEtat: macro.etat };
}

export function plusBas(l, i, n) {
  if (i + 1 < n) return null;
  let v = Infinity;
  for (let k = i - n + 1; k <= i; k++) v = Math.min(v, l[k]);
  return isFinite(v) ? v : null;
}
export function plusHaut(h, i, n) {
  if (i + 1 < n) return null;
  let v = -Infinity;
  for (let k = i - n + 1; k <= i; k++) v = Math.max(v, h[k]);
  return isFinite(v) ? v : null;
}
export const arrondiPrix = (p) => p >= 100 ? Math.round(p * 10) / 10 : Math.round(p * 100) / 100;
const fmtE = (p) => `${arrondiPrix(p).toLocaleString('fr-FR')} €`;

// ---------- Exécution d'une journée (OHLC du lendemain) ----------
// Règle prudente : si le stop ET l'objectif sont touchés le même jour, le stop
// passe en premier. Frais : 1 € par ordre exécuté. Actions entières garanties
// par la génération d'ordres.
export function executerJournee({ etatPortefeuille, ordres, barres, fraisOrdre = FRAIS_ORDRE, spread = 0 }) {
  const executions = [];
  let cash = etatPortefeuille.cash;
  const positions = { ...etatPortefeuille.positions };

  const vendre = (cle, qte, prixBrut, raison) => {
    const pos = positions[cle];
    if (!pos || pos.qte < qte) return;
    const prix = prixBrut * (1 - spread);
    cash += qte * prix - fraisOrdre;
    const pv = (prix - pos.pru) * qte - fraisOrdre;
    positions[cle] = { ...pos, qte: pos.qte - qte };
    if (positions[cle].qte === 0) delete positions[cle];
    executions.push({ type: 'vente', cle, qte, prix, pv, raison });
  };

  // 1. Stops et objectifs des positions ouvertes (stop d'abord — règle prudente)
  for (const [cle, pos] of Object.entries({ ...positions })) {
    const b = barres[cle];
    if (!b || pos.qte <= 0) continue;
    if (pos.stop && b.l <= pos.stop) {
      const prixExec = Math.min(pos.stop, b.o); // gap baissier : exécuté à l'ouverture
      vendre(cle, pos.qte, prixExec, 'stop');
      continue;
    }
    if (pos.objectif && b.h >= pos.objectif) {
      const prixExec = Math.max(pos.objectif, b.o); // gap haussier : exécuté à l'ouverture
      vendre(cle, pos.qte, prixExec, 'objectif');
    }
  }

  // 2. Ordres du jour
  for (const o of ordres) {
    const b = barres[o.cle];
    if (o.type === 'stop-maj') {
      if (positions[o.cle]) positions[o.cle] = { ...positions[o.cle], stop: Math.max(positions[o.cle].stop || 0, o.stop) };
      continue;
    }
    if (!b) continue;
    if (o.type === 'vente' && positions[o.cle]) {
      vendre(o.cle, Math.min(o.qte, positions[o.cle].qte), b.o, o.raison || 'signal');
    } else if (o.type === 'achat') {
      // Ordre à cours limité : exécuté si le marché passe sous la limite
      if (b.l <= o.limite) {
        const prixExec = Math.min(o.limite, b.o) * (1 + spread); // gap favorable : prix d'ouverture (+ spread crypto)
        const cout = o.qte * prixExec + fraisOrdre;
        if (cout <= cash) {
          cash -= cout;
          const avant = positions[o.cle];
          const qteTot = (avant?.qte || 0) + o.qte;
          const pru = avant ? (avant.pru * avant.qte + prixExec * o.qte + fraisOrdre) / qteTot : (prixExec + fraisOrdre / o.qte);
          positions[o.cle] = { qte: qteTot, pru, stop: Math.max(avant?.stop || 0, o.stop || 0), objectif: o.objectif || avant?.objectif };
          executions.push({ type: 'achat', cle: o.cle, qte: o.qte, prix: prixExec });
        }
      }
    }
  }

  return { cash, positions, executions };
}
