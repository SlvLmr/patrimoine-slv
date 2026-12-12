// ============================================================
// SENTINELLE IA — Moteur fiscal (Lot 3)
// CTO : PFU (31,4 % par défaut, paramétrable) sur les plus-values
//   réalisées, année par année. Les moins-values s'imputent sur les
//   plus-values de l'année ; l'excédent est reportable 10 ans.
// Crypto : PFU sur les cessions contre euros, méthode française du
//   prix d'acquisition global (PAG). Exonération si le total des
//   cessions de l'année reste sous 305 € (paramètre). Moins-values
//   compensables dans l'année uniquement, sans report.
// ============================================================

export const PFU_DEFAUT = 0.314;
export const SEUIL_CESSIONS_CRYPTO = 305;

// ---------- CTO ----------
export function creerFiscCTO(taux = PFU_DEFAUT) {
  const resultatParAnnee = {};      // année → PV nettes réalisées (peut être négatif)
  let reports = [];                 // [{annee, montant}] moins-values reportables (10 ans)
  let impotsPayes = 0;

  return {
    taux,
    onVente(annee, plusValue) {
      resultatParAnnee[annee] = (resultatParAnnee[annee] || 0) + plusValue;
    },
    // À la fin de l'année : impôt dû (les moins-values de l'année se sont déjà
    // imputées via le cumul signé ; l'excédent négatif part en report).
    cloturerAnnee(annee) {
      const net = resultatParAnnee[annee] || 0;
      if (net <= 0) {
        if (net < 0) reports.push({ annee, montant: -net });
        return 0;
      }
      let imposable = net;
      reports = reports.filter(r => annee - r.annee <= 10); // reports périmés après 10 ans
      for (const r of reports) {
        if (imposable <= 0) break;
        const utilise = Math.min(r.montant, imposable);
        r.montant -= utilise;
        imposable -= utilise;
      }
      reports = reports.filter(r => r.montant > 0.005);
      const impot = imposable * taux;
      impotsPayes += impot;
      return impot;
    },
    // Impôt si tout était liquidé aujourd'hui : gains latents nets des reports restants.
    impotLiquidation(annee, gainsLatents) {
      const enCours = resultatParAnnee[annee] || 0;
      let base = enCours + gainsLatents;
      if (base <= 0) return 0;
      for (const r of reports.filter(r => annee - r.annee <= 10)) base -= r.montant;
      return Math.max(0, base) * taux;
    },
    etat() { return { resultatParAnnee: { ...resultatParAnnee }, reports: reports.map(r => ({ ...r })), impotsPayes }; },
  };
}

// ---------- Crypto (prix d'acquisition global) ----------
export function creerFiscCrypto(taux = PFU_DEFAUT, seuil = SEUIL_CESSIONS_CRYPTO) {
  let pag = 0;                       // prix d'acquisition global du portefeuille
  const pvParAnnee = {};             // année → PV nettes de cession (signées)
  const cessionsParAnnee = {};       // année → total des cessions en €
  let impotsPayes = 0;

  return {
    taux, seuil,
    onAchat(montantEUR) { pag += montantEUR; },
    // Cession contre euros : la fraction du PAG consommée est proportionnelle
    // à la part du portefeuille cédée (valeur AVANT la cession).
    onCession(annee, montantEUR, valeurPortefeuilleAvant) {
      if (valeurPortefeuilleAvant <= 0) return;
      const fraction = Math.min(1, montantEUR / valeurPortefeuilleAvant);
      const coutAcquisition = pag * fraction;
      pag -= coutAcquisition;
      pvParAnnee[annee] = (pvParAnnee[annee] || 0) + (montantEUR - coutAcquisition);
      cessionsParAnnee[annee] = (cessionsParAnnee[annee] || 0) + montantEUR;
    },
    cloturerAnnee(annee) {
      const cessions = cessionsParAnnee[annee] || 0;
      const pv = pvParAnnee[annee] || 0;
      if (cessions <= seuil) return 0;        // exonération totale sous le seuil
      if (pv <= 0) return 0;                  // moins-value nette : rien à payer, rien à reporter
      const impot = pv * taux;
      impotsPayes += impot;
      return impot;
    },
    impotLiquidation(annee, valeurPortefeuille) {
      // Si tout était cédé aujourd'hui : PV = valeur − PAG restant, ajoutée à l'année en cours.
      const pvTotale = (pvParAnnee[annee] || 0) + Math.max(0, valeurPortefeuille - pag);
      const cessions = (cessionsParAnnee[annee] || 0) + valeurPortefeuille;
      if (cessions <= seuil) return 0;
      return Math.max(0, pvTotale) * taux;
    },
    etat() { return { pag, pvParAnnee: { ...pvParAnnee }, cessionsParAnnee: { ...cessionsParAnnee }, impotsPayes }; },
  };
}

// ---------- Références nettes d'impôt ----------
// « La référence est aussi taxée » : valeur nette si tout était liquidé ce
// jour-là. Pour un versement unique, la PV latente = valeur − capital investi.
export function courbeNetteLiquidation(courbe, montantInitial, taux) {
  return courbe.map(([d, v]) => [d, Math.round((v - Math.max(0, v - montantInitial) * taux) * 100) / 100]);
}
