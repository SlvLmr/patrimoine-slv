// Horizon — bilans : un mois archivé, puis une année entière.
// Calcul pur (aucun affichage, rien n'est écrit) : testé dans tests/bilan.test.mjs.

// ============================================================
// BILAN DE CLÔTURE — agrégats d'un mois archivé
// Hors virements internes entre comptes ; l'investi est séparé des dépenses.
// ============================================================
export function bilanBucketsArchive(a) {
  if (!a) return null;
  const num = (v) => Number(v) || 0;
  const meta = a.meta || {};
  const conf = a.trRecurringConfirmed || {};
  const estTransfertNom = (nom) => /virement|livret/i.test(nom || '');
  const mensuellesCochees = (a.depMensuelles || []).filter(d => (a.cochees || []).includes(d.id));

  // Revenus réels : opérations revenus (hors virements) + intérêts TR.
  // Les apports mensuels récurrents sont des transferts entre tes comptes par défaut : ils ne comptent
  // en revenus que si leur moyen de paiement dit explicitement autre chose qu'un virement.
  const apportReel = (d) => d.paiement && d.paiement !== 'virement' && !estTransfertNom(d.nom);
  let apportsReels = ((a.revMensuelsTR || []).filter(r => (conf.revenues || []).includes(r.id) && apportReel(r))).reduce((s, r) => s + num(r.montant), 0);
  apportsReels += (meta.apportsCIC || []).filter(x => (meta.apportsCICCoches || []).includes(x.id) && apportReel(x)).reduce((s, x) => s + num(x.montant), 0);
  Object.entries(meta.apportsExtra || {}).forEach(([bid, lignes]) => {
    apportsReels += (lignes || []).filter(x => ((meta.extraApCochees || {})[bid] || []).includes(x.id) && apportReel(x)).reduce((s, x) => s + num(x.montant), 0);
  });
  const revenus = (a.revenus || []).filter(r => (r.categorie || '') !== 'Virement').reduce((s, r) => s + num(r.montant), 0)
    + num(meta.trInterets) + apportsReels;

  // Investi : DCA confirmés + opérations « Investissement » + lignes livret/invest CIC + Saveback + Round-up
  const dcaConf = (a.dcaTR || []).filter(d => (conf.expenses || []).includes(d.id)).reduce((s, d) => s + num(d.montant), 0);
  const opsInvest = (a.operations || []).filter(o => (o.categorie || '') === 'Investissement').reduce((s, o) => s + num(o.montant), 0);
  const mensInvest = mensuellesCochees.filter(d => d.paiement === 'investissement' || /livret/i.test(d.nom || '')).reduce((s, d) => s + num(d.montant), 0);
  let investi = dcaConf + opsInvest + mensInvest + num(meta.trSaveback) + num(meta.trRoundup);

  // Dépenses réelles : opérations (hors Virement/Investissement) + mensuelles CIC cochées (hors transferts) + abonnements TR confirmés
  const opsDep = (a.operations || []).filter(o => !/^(virement|investissement)$/i.test(o.categorie || '')).reduce((s, o) => s + num(o.montant), 0);
  let mensDep = mensuellesCochees.filter(d => d.paiement !== 'investissement' && d.paiement !== 'virement' && !estTransfertNom(d.nom)).reduce((s, d) => s + num(d.montant), 0);
  // Mensuelles cochées des banques supplémentaires (archivées dans meta)
  let mensXInv = 0;
  Object.entries(meta.mensuellesExtra || {}).forEach(([bid, lignes]) => {
    (lignes || []).filter(d => ((meta.extraMensCochees || {})[bid] || []).includes(d.id)).forEach(d => {
      if (d.paiement === 'investissement' || /livret/i.test(d.nom || '')) mensXInv += num(d.montant);
      else if (d.paiement !== 'virement' && !estTransfertNom(d.nom)) mensDep += num(d.montant);
    });
  });
  const abosConf = (a.prelevTR || []).filter(p => (conf.prelevements || []).includes(p.id)).reduce((s, p) => s + num(p.montant), 0);
  const depenses = opsDep + mensDep + abosConf;
  investi += mensXInv;

  const reste = revenus - depenses;
  const taux = revenus > 0 ? (reste / revenus) * 100 : null;

  // Dépenses par catégorie
  const cats = {};
  (a.operations || []).forEach(o => {
    const c = o.categorie || 'Autre';
    if (/^(virement|investissement)$/i.test(c)) return;
    cats[c] = (cats[c] || 0) + num(o.montant);
  });
  if (mensDep > 0) cats['Charges fixes'] = (cats['Charges fixes'] || 0) + mensDep;
  if (abosConf > 0) cats['Abonnements'] = (cats['Abonnements'] || 0) + abosConf;

  return { revenus, depenses, investi, reste, taux, cats };
}

// ============================================================
// BILAN DE L'ANNÉE — somme des bilans mensuels, donc toujours cohérent avec eux.
// Un mois absent ou archivé sans le détail des opérations n'est JAMAIS estimé :
// il est signalé et ne compte pas.
// ============================================================
const cle = (annee, m) => `${annee}-${String(m).padStart(2, '0')}`;
export const moisDetaille = (a) => !!a && Array.isArray(a.operations);

export function bilanAnnee(archives, annee) {
  const parMois = Object.fromEntries((archives || []).filter(a => String(a.mois || '').startsWith(`${annee}-`)).map(a => [a.mois, a]));
  const comptes = Object.keys(parMois).filter(k => moisDetaille(parMois[k])).sort();
  if (!comptes.length) return null;
  const premier = Number(comptes[0].slice(5)), dernier = Number(comptes[comptes.length - 1].slice(5));
  const mois = [], cats = {};
  let revenus = 0, depenses = 0, investi = 0;
  for (let m = premier; m <= dernier; m++) {
    const a = parMois[cle(annee, m)];
    if (!moisDetaille(a)) { mois.push({ mois: cle(annee, m), reste: null }); continue; }
    const b = bilanBucketsArchive(a);
    revenus += b.revenus; depenses += b.depenses; investi += b.investi;
    for (const [c, v] of Object.entries(b.cats)) cats[c] = (cats[c] || 0) + v;
    mois.push({ mois: cle(annee, m), revenus: b.revenus, depenses: b.depenses, reste: b.reste });
  }
  const vus = mois.filter(x => x.reste != null);
  const meilleur = vus.reduce((x, y) => (y.reste > x.reste ? y : x));
  const triees = Object.entries(cats).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
  const tete = triees.length > 5 ? triees.slice(0, 4) : triees;
  const autres = triees.slice(tete.length).reduce((t, [, v]) => t + v, 0);
  return {
    annee, mois, nb: vus.length, premier: comptes[0], dernier: comptes[comptes.length - 1],
    complet: dernier === 12,
    manquants: mois.filter(x => x.reste == null).map(x => x.mois),
    sansDetail: Object.keys(parMois).filter(k => !moisDetaille(parMois[k])).sort(),
    revenus, depenses, investi, reste: revenus - depenses,
    taux: revenus > 0 ? (revenus - depenses) / revenus * 100 : null,
    meilleur: meilleur.reste > 0 ? meilleur : null,
    categories: autres > 0 ? [...tete, ['Le reste', autres]] : tete,
  };
}

/** Années pour lesquelles un bilan a du sens (au moins deux mois détaillés). */
export function anneesAvecBilan(archives) {
  const n = {};
  (archives || []).filter(moisDetaille).forEach(a => { const y = String(a.mois).slice(0, 4); n[y] = (n[y] || 0) + 1; });
  return Object.keys(n).filter(y => n[y] >= 2).map(Number);
}

/** Évolution des placements sur l'année : ce qui a été versé, ce que les marchés ont fait.
 *  serie : { jours: ['AAAA-MM-JJ'…], v: valeurs, i: versé cumulé } ; actuel : valeur du jour. */
export function placementsAnnee(serie, annee, { actuel = null } = {}) {
  if (!serie || !serie.jours?.length) return null;
  const { jours, v, i } = serie;
  let a = -1, z = -1;
  jours.forEach((d, k) => { if (d < `${annee}-01-01`) a = k; if (d <= `${annee}-12-31`) z = k; });
  if (z < 0 || z <= a) return null;
  const debut = a >= 0 ? v[a] : 0, verseAvant = a >= 0 ? i[a] : 0;
  const enCours = z === jours.length - 1 && jours[z] < `${annee}-12-31`;
  const fin = enCours && actuel > 0 ? actuel : v[z];
  if (!(fin > 0)) return null;
  const evolution = Math.round(fin) - Math.round(debut), verse = Math.round(i[z] - verseAvant);
  const pts = [], nb = z - Math.max(a, 0), pas = Math.max(1, Math.floor(nb / 60));
  for (let k = Math.max(a, 0); k < z; k += pas) pts.push(v[k]);
  pts.push(fin);
  return { debut: Math.round(debut), fin: Math.round(fin), evolution, verse, marches: evolution - verse, points: pts };
}

/** Dépenses ponctuelles rattachées aux enfants (« Pour qui ? »). Rien avant deux
 *  mois d'usage : un seul achat ne fait pas un bilan. */
export function enfantsAnnee(archives, annee) {
  const parQui = {}, cats = {}, mois = new Set();
  for (const a of archives || []) {
    if (!String(a.mois || '').startsWith(`${annee}-`)) continue;
    for (const o of a.operations || []) {
      if (!o.pour || o.pour === 'moi' || /^(virement|investissement|ndf)$/i.test(o.categorie || '')) continue;
      const m = Number(o.montant) || 0;
      parQui[o.pour] = { id: o.pour, nom: o.pourNom || '', total: (parQui[o.pour]?.total || 0) + m };
      cats[o.categorie || 'Autre'] = (cats[o.categorie || 'Autre'] || 0) + m;
      mois.add(a.mois);
    }
  }
  if (mois.size < 2) return null;
  const enfants = Object.values(parQui).sort((x, y) => y.total - x.total);
  return { enfants, total: enfants.reduce((t, e) => t + e.total, 0), categories: Object.entries(cats).sort((x, y) => y[1] - x[1]).slice(0, 4) };
}
