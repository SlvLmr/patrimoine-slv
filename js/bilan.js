// Horizon — bilans : un mois archivé, puis une année entière.
// Calcul pur (aucun affichage, rien n'est écrit) : testé dans tests/bilan.test.mjs.

// ============================================================
// BILAN DE CLÔTURE — agrégats d'un mois archivé
// Hors virements internes entre comptes ; l'investi est séparé des dépenses.
// ============================================================
// ── Classement : dépense, placement, virement entre comptes, note de frais ──
// Les lignes mensuelles n'ont un moyen de paiement que depuis fin août 2026 :
// avant, un versement en bourse passait pour une charge fixe. On se fie donc
// aussi au nom (mots du placement, noms de TES placements, de TES banques), et
// le choix fait à la main dans le bilan l'emporte toujours.
export const cleNom = (nom) => String(nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim();
const MOTS_PLACEMENT = /\b(pea|pee|perco|percol|cto|etf|dca|scpi|ldds|lep|livrets?|bourse|bitcoin|btc|ethereum|crypto|cryptos|nasdaq|s&p|sp500|msci|stoxx|emerging|linxea|amundi|physical gold|assurance vie|invest|investissements?|placements?|epargne)\b/;

export function reglesClassement(store) {
  const etat = store?.getAll?.() || {};
  const noms = [...(etat.perfLive?.lignes || []), ...(etat.actifs?.placements || [])].map(l => cleNom(l.nom)).filter(n => n.length >= 4);
  let banques = [];
  try { const b = store.getBankNames(); banques = [b.primary, b.secondary, ...(b.extra || []).map(x => x.name)].map(cleNom).filter(n => n.length >= 3); } catch (e) { /* noms de banque indisponibles */ }
  // « Quotidien /TR » : la destination en initiales est une façon courante de noter un virement
  const initiales = banques.filter(n => n.includes(' ')).map(n => n.split(' ').map(m => m[0]).join(''));
  return { choix: etat.bilanClasses || {}, noms: new Set(noms), banques: new Set(banques), initiales: new Set(initiales) };
}

export function classer({ nom, categorie, paiement, mensuelle }, regles) {
  const n = cleNom(nom), cat = cleNom(categorie);
  const choix = regles?.choix?.[n];
  if (choix) return choix;
  if (cat === 'investissement' || paiement === 'investissement') return 'placement';
  if (cat === 'virement') return 'virement';
  if (cat === 'ndf') return 'ndf';
  if (mensuelle && !/\blivret/.test(n)) {
    // « Virement Invest. TR » alimente le compte d'où part l'achat : le compter
    // comme placement le compterait deux fois (le DCA l'est déjà)
    const vers = String(nom || '').match(/\/\s*([a-z]{2,4})\s*$/i)?.[1]?.toLowerCase();
    if (paiement === 'virement' || /\bvirement/.test(n) || regles?.banques?.has(n) || (vers && regles?.initiales?.has(vers))) return 'virement';
  }
  if (MOTS_PLACEMENT.test(n) || regles?.noms?.has(n)) return 'placement';
  return 'depense';
}

export function bilanBucketsArchive(a, regles = null) {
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
  // Un remboursement de note de frais n'est pas un revenu (l'avance n'est pas une dépense)
  const remboursementNdf = (r) => r.pocket === 'ndf' || /\b(ndf|notes? de frais)\b/.test(`${cleNom(r.categorie)} ${cleNom(r.description)}`);
  const revenus = (a.revenus || []).filter(r => (r.categorie || '') !== 'Virement' && !remboursementNdf(r)).reduce((s, r) => s + num(r.montant), 0)
    + num(meta.trInterets) + apportsReels;

  // Toutes les sorties du mois, chacune avec sa classe
  const sorties = [];
  const ajouter = (l, poste, mensuelle) => sorties.push({ nom: l.nom || l.description || poste, poste, montant: num(l.montant), classe: classer({ nom: l.nom || l.description, categorie: l.categorie, paiement: mensuelle ? l.paiement : null, mensuelle }, regles) });
  (a.operations || []).forEach(o => ajouter(o, o.categorie || 'Autre', false));
  mensuellesCochees.forEach(d => ajouter(d, 'Charges fixes', true));
  Object.entries(meta.mensuellesExtra || {}).forEach(([bid, lignes]) => {
    (lignes || []).filter(d => ((meta.extraMensCochees || {})[bid] || []).includes(d.id)).forEach(d => ajouter(d, 'Charges fixes', true));
  });
  (a.prelevTR || []).filter(p => (conf.prelevements || []).includes(p.id)).forEach(p => ajouter(p, 'Abonnements', true));

  const total = (classe) => sorties.filter(x => x.classe === classe).reduce((t, x) => t + x.montant, 0);
  // Investi : DCA confirmés + tout ce qui est classé placement + Saveback + Round-up
  const dcaConf = (a.dcaTR || []).filter(d => (conf.expenses || []).includes(d.id)).reduce((s, d) => s + num(d.montant), 0);
  const investi = dcaConf + total('placement') + num(meta.trSaveback) + num(meta.trRoundup);
  const depenses = total('depense');

  const reste = revenus - depenses;
  const taux = revenus > 0 ? (reste / revenus) * 100 : null;

  // Dépenses par catégorie
  const cats = {};
  sorties.filter(x => x.classe === 'depense').forEach(x => { cats[x.poste] = (cats[x.poste] || 0) + x.montant; });

  return { revenus, depenses, investi, reste, taux, cats, sorties };
}

// ============================================================
// BILAN DE L'ANNÉE — somme des bilans mensuels, donc toujours cohérent avec eux.
// Un mois absent ou archivé sans le détail des opérations n'est JAMAIS estimé :
// il est signalé et ne compte pas.
// ============================================================
const cle = (annee, m) => `${annee}-${String(m).padStart(2, '0')}`;
export const moisDetaille = (a) => !!a && Array.isArray(a.operations);

// Regroupe des sorties par nom, sans le montant écrit dedans (« Taxe foncière 180 € »)
export function parNom(sorties) {
  const g = {};
  for (const x of sorties) {
    const nom = String(x.nom || '').replace(/\s*[-–:]?\s*\d+([.,]\d+)?\s*€/g, '').trim() || x.poste || 'Autre';
    const c = cleNom(nom) || nom;
    g[c] = g[c] || { nom, montant: 0, fois: 0 };
    g[c].montant += x.montant; g[c].fois++;
  }
  return Object.values(g).filter(x => x.montant > 0).sort((x, y) => y.montant - x.montant);
}

export function bilanAnnee(archives, annee, regles = null) {
  const parMois = Object.fromEntries((archives || []).filter(a => String(a.mois || '').startsWith(`${annee}-`)).map(a => [a.mois, a]));
  const comptes = Object.keys(parMois).filter(k => moisDetaille(parMois[k])).sort();
  if (!comptes.length) return null;
  const premier = Number(comptes[0].slice(5)), dernier = Number(comptes[comptes.length - 1].slice(5));
  const mois = [], cats = {}, lignes = {}, depensees = [];
  let revenus = 0, depenses = 0, investi = 0;
  for (let m = premier; m <= dernier; m++) {
    const a = parMois[cle(annee, m)];
    if (!moisDetaille(a)) { mois.push({ mois: cle(annee, m), reste: null }); continue; }
    const b = bilanBucketsArchive(a, regles);
    for (const x of b.sorties) { const c = cleNom(x.nom) || cleNom(x.poste), l = lignes[x.classe + c] = lignes[x.classe + c] || { cle: c, nom: x.nom, poste: x.poste, classe: x.classe, montant: 0, fois: 0 }; l.montant += x.montant; l.fois++; }
    depensees.push(...b.sorties.filter(x => x.classe === 'depense'));
    revenus += b.revenus; depenses += b.depenses; investi += b.investi;
    for (const [c, v] of Object.entries(b.cats)) cats[c] = (cats[c] || 0) + v;
    mois.push({ mois: cle(annee, m), revenus: b.revenus, depenses: b.depenses, investi: b.investi, reste: b.reste });
  }
  const vus = mois.filter(x => x.reste != null);
  const triees = Object.entries(cats).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
  const tete = triees.length > 5 ? triees.slice(0, 4) : triees;
  const autres = triees.slice(tete.length).reduce((t, [, v]) => t + v, 0);
  return {
    annee, mois, nb: vus.length, premier: comptes[0], dernier: comptes[comptes.length - 1],
    complet: dernier === 12,
    manquants: mois.filter(x => x.reste == null).map(x => x.mois),
    sansDetail: Object.keys(parMois).filter(k => !moisDetaille(parMois[k])).sort(),
    revenus, depenses, investi, reste: revenus - depenses,
    lignes: Object.values(lignes).sort((x, y) => y.montant - x.montant),
    categories: autres > 0 ? [...tete, ['Le reste', autres]] : tete,
    autres: triees.slice(tete.length),
    postes: Object.fromEntries(triees.map(([c]) => [c, parNom(depensees.filter(x => x.poste === c))])),
  };
}

/** Années pour lesquelles un bilan a du sens (au moins deux mois détaillés). */
export function anneesAvecBilan(archives) {
  const n = {};
  (archives || []).filter(moisDetaille).forEach(a => { const y = String(a.mois).slice(0, 4); n[y] = (n[y] || 0) + 1; });
  return Object.keys(n).filter(y => n[y] >= 2).map(Number);
}

/** Gains déjà encaissés sur des ventes puis réinvestis pendant l'année : ils sont
 *  dans les versements mais viennent des marchés (même règle que Performance).
 *  La photo de clôture de décembre donne le cumul de l'année d'avant. */
export function gainsReinvestis(etat, annee) {
  const cumul = Number(etat.perfLive?.gainsRealises) || 0;
  if (!cumul) return 0;
  const photo = (etat.histoPatrimoine || []).find(h => h.mois === `${annee - 1}-12`);
  if (photo && photo.gainsRealises != null) return cumul - (Number(photo.gainsRealises) || 0);
  const avant = (etat.perfLive?.lignes || []).some(l => (l.apports || []).some(a => a.date && a.date < `${annee}-01-01`));
  return avant ? 0 : cumul; // sans repère, on ne devine pas l'année d'une vente ancienne
}

/** Ce que j'ai mis de côté : mes versements datés de Performance (hors enfants),
 *  sinon ce que les clôtures mensuelles ont vu partir en placements. */
export function misDeCoteAnnee(etat, annee, bilan = null) {
  const parMois = {};
  for (const l of etat.perfLive?.lignes || []) {
    if ((l.titulaire || '').trim()) continue;
    for (const a of l.apports || []) if (String(a.date || '').startsWith(`${annee}-`) && Number(a.montant) > 0) parMois[a.date.slice(0, 7)] = (parMois[a.date.slice(0, 7)] || 0) + Number(a.montant);
  }
  let source = 'versements';
  if (!Object.keys(parMois).length) {
    source = 'clotures';
    (bilan?.mois || []).forEach(m => { if (m.investi > 0) parMois[m.mois] = m.investi; });
  }
  const cles = Object.keys(parMois).sort();
  if (!cles.length) return null;
  const mois = [];
  for (let m = Number(cles[0].slice(5)); m <= Number(cles[cles.length - 1].slice(5)); m++) mois.push({ mois: cle(annee, m), v: parMois[cle(annee, m)] || 0 });
  const brut = mois.reduce((t, x) => t + x.v, 0);
  const total = brut - (source === 'versements' ? gainsReinvestis(etat, annee) : 0);
  if (!(total > 0)) return null;
  return { mois, total, source, fort: mois.reduce((x, y) => (y.v > x.v ? y : x)) };
}

/** Mes placements sur l'année : ce que j'ai versé, ce que les marchés ont fait.
 *  serie : { jours, v: valeurs, i: versé cumulé, actuel, investi } — « actuel » et
 *  « investi » sont les totaux de Performance, pour afficher les mêmes chiffres. */
export function placementsAnnee(serie, annee, { gains = 0 } = {}) {
  if (!serie || !serie.jours?.length) return null;
  const { jours, v, i, actuel, investi } = serie;
  let a = -1, z = -1;
  jours.forEach((d, k) => { if (d < `${annee}-01-01`) a = k; if (d <= `${annee}-12-31`) z = k; });
  if (z < 0 || z <= a) return null;
  const enCours = z === jours.length - 1;
  const fin = enCours && actuel > 0 ? actuel : v[z], iFin = enCours && investi > 0 ? investi : i[z];
  if (!(fin > 0)) return null;
  const debut = a >= 0 ? v[a] : 0, verse = iFin - (a >= 0 ? i[a] : 0) - gains;
  const pts = [], nb = z - Math.max(a, 0), pas = Math.max(1, Math.floor(nb / 60));
  for (let k = Math.max(a, 0); k < z; k += pas) pts.push(v[k]);
  pts.push(fin);
  return { debut, fin, verse, marches: fin - debut - verse, points: pts };
}

/** Dépenses rattachées à quelqu'un (« Pour qui ? »), par personne : mois clos et
 *  mois en cours, pour que ce soit visible dès le premier achat tagué. */
export function pourQuiAnnee(etat, annee, regles = null) {
  const archives = (etat.archiveDepenses || []).filter(a => String(a.mois || '').startsWith(`${annee}-`));
  const clos = new Set(archives.map(a => a.mois));
  const enCours = (etat.suiviDepenses || []).filter(o => String(o.date || '').startsWith(`${annee}-`) && !clos.has(String(o.date).slice(0, 7)));
  const ops = [...archives.flatMap(a => (a.operations || []).map(o => ({ ...o, _m: a.mois }))), ...enCours.map(o => ({ ...o, _m: String(o.date).slice(0, 7) }))]
    .filter(o => o.pour && Number(o.montant) > 0 && classer({ nom: o.description, categorie: o.categorie }, regles) === 'depense');
  if (!ops.length) return null;
  const parQui = {};
  for (const o of ops) (parQui[o.pour] = parQui[o.pour] || { id: o.pour, nom: o.pourNom || '', ops: [] }).ops.push(o);
  const personnes = Object.values(parQui).map(x => ({
    id: x.id, nom: x.nom,
    total: x.ops.reduce((t, o) => t + Number(o.montant), 0),
    lignes: parNom(x.ops.map(o => ({ nom: o.description, poste: o.categorie, montant: Number(o.montant) }))),
  })).sort((x, y) => y.total - x.total);
  return { personnes, total: personnes.reduce((t, x) => t + x.total, 0), depuis: ops.map(o => o._m).sort()[0] };
}
