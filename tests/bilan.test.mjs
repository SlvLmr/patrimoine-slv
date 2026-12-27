import test from 'node:test';
import assert from 'node:assert/strict';
import { bilanBucketsArchive, bilanAnnee, anneesAvecBilan, placementsAnnee, pourQuiAnnee, misDeCoteAnnee, gainsReinvestis, classer, reglesClassement } from '../js/bilan.js';

const mois = (m, salaire, ops = [], plus = {}) => ({ mois: m, operations: ops, revenus: salaire ? [{ montant: salaire, categorie: 'Salaire' }] : [], ...plus });
const op = (montant, categorie = 'Quotidien', plus = {}) => ({ montant, categorie, ...plus });
const pres = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} ≠ ${b}`);

test('l\'année est la somme exacte des bilans mensuels', () => {
  const ar = [
    mois('2026-03', 2500, [op(900), op(300, 'Vacances'), op(200, 'Virement'), op(150, 'Investissement')], { depMensuelles: [{ id: 'l', nom: 'Loyer', montant: 700 }], cochees: ['l'] }),
    mois('2026-04', 2500, [op(800.55)], { prelevTR: [{ id: 'f', montant: 20 }], trRecurringConfirmed: { expenses: [], revenues: [], prelevements: ['f'] } }),
  ];
  const b = bilanAnnee(ar, 2026), m = ar.map(bilanBucketsArchive);
  pres(b.revenus, m[0].revenus + m[1].revenus);
  pres(b.depenses, m[0].depenses + m[1].depenses);
  pres(b.reste, m[0].reste + m[1].reste);
  pres(b.depenses, 900 + 300 + 700 + 800.55 + 20); // ni le virement ni l'investissement
  pres(b.categories.reduce((t, [, v]) => t + v, 0), b.depenses); // les postes redonnent le total
});

test('un mois absent ou sans détail est signalé, jamais compté', () => {
  const b = bilanAnnee([{ mois: '2026-02', total: 999, categories: { X: 999 } }, mois('2026-03', 1000, [op(400)]), { mois: '2026-04', total: 500 }, mois('2026-06', 1000, [op(500)])], 2026);
  assert.equal(b.nb, 2);
  assert.deepEqual(b.manquants, ['2026-04', '2026-05']);
  assert.deepEqual(b.sansDetail, ['2026-02', '2026-04']);
  pres(b.reste, 1100);
  assert.equal(b.complet, false);
  assert.equal(bilanAnnee([], 2026), null);
});

test('une autre année n\'entre pas dans le compte', () => {
  const ar = [mois('2025-12', 9000), mois('2026-01', 1000), mois('2026-12', 1000), mois('2027-01', 9000)];
  const b = bilanAnnee(ar, 2026);
  pres(b.revenus, 2000);
  assert.equal(b.complet, true);
  assert.deepEqual(anneesAvecBilan(ar), [2026]);
});

test('au-delà de cinq postes, le reste est regroupé sans rien perdre', () => {
  const b = bilanAnnee([mois('2026-03', 5000, [700, 600, 500, 400, 300, 200, 100].map((v, i) => op(v, 'P' + i))), mois('2026-04', 1)], 2026);
  assert.deepEqual(b.categories.map(([c]) => c), ['P0', 'P1', 'P2', 'P3', 'Le reste']);
  pres(b.categories.at(-1)[1], 600);
});

const etat = (plus = {}) => ({ getAll: () => ({ perfLive: { lignes: [{ nom: 'S&P 500 USA' }] }, actifs: { placements: [{ nom: 'Mon Fonds Vert' }] }, ...plus }), getBankNames: () => ({ primary: 'CIC', secondary: 'Trade Republic', extra: [{ name: 'Bourso' }] }) });

test('classement : les investissements et virements ne sont pas des dépenses', () => {
  const r = reglesClassement(etat()), c = (nom, plus = {}) => classer({ nom, mensuelle: true, ...plus }, r);
  for (const n of ['PEA', 'DCA S&P', 'Assurance vie Linxea', 'Épargne enfants', 'Livret A', 'Virement Livret A', 's&p 500 usa', 'MON FONDS VERT', 'Bitcoin']) assert.equal(c(n), 'placement', n);
  for (const n of ['Virement Invest. TR /TR', 'Virement Quotidien /TR', 'Quotidien /TR', 'Trade Republic', 'Bourso']) assert.equal(c(n), 'virement', n);
  for (const n of ['Loyer', 'Gaz Engie', 'Argent de poche Gaspard /BB', 'Taxe foncière 180 €', 'Assurance auto', 'Peage', 'Croquettes /CHAT']) assert.equal(c(n), 'depense', n);
  assert.equal(c('Prêt', { paiement: 'investissement' }), 'placement');
  assert.equal(classer({ nom: 'Plombier', categorie: 'Autre' }, r), 'depense');
  assert.equal(classer({ nom: 'Restaurant client', categorie: 'NDF' }, r), 'ndf');
  assert.equal(classer({ nom: 'Leclerc', categorie: 'Alimentation' }, r), 'depense');
});

test('classement : le choix fait à la main l\'emporte, sans casse ni accent', () => {
  const r = reglesClassement(etat({ bilanClasses: { 'pea enfants': 'depense', 'pret maison': 'placement' } }));
  assert.equal(classer({ nom: 'PEA Enfants', mensuelle: true }, r), 'depense');
  assert.equal(classer({ nom: 'Prêt  maison', mensuelle: true }, r), 'placement');
});

test('avant septembre, un versement en bourse sans moyen de paiement sort des dépenses', () => {
  const a = mois('2026-04', 3000, [op(400, 'Alimentation'), op(300, 'NDF', { description: 'Hôtel' })], { depMensuelles: [{ id: 'l', nom: 'Loyer', montant: 700 }, { id: 'p', nom: 'PEA', montant: 460 }, { id: 'q', nom: 'Quotidien /TR', montant: 850 }], cochees: ['l', 'p', 'q'] });
  const b = bilanBucketsArchive(a, reglesClassement(etat()));
  pres(b.depenses, 1100);
  pres(b.investi, 460);
  assert.deepEqual(b.cats, { Alimentation: 400, 'Charges fixes': 700 });
  pres(b.sorties.reduce((t, x) => t + x.montant, 0), 2710); // rien ne disparaît
});

test('un remboursement de note de frais n\'est pas un revenu', () => {
  const a = { mois: '2026-04', operations: [], revenus: [{ montant: 2000, categorie: 'Salaire' }, { montant: 300, categorie: 'Autre', pocket: 'ndf' }, { montant: 50, categorie: 'Remboursement', description: 'Note de frais mars' }, { montant: 40, categorie: 'Remboursement', description: 'Mutuelle' }] };
  pres(bilanBucketsArchive(a).revenus, 2040);
});

const L = (apports, plus = {}) => ({ nom: 'x', apports, ...plus });
test('mis de côté = mes versements datés, sans les enfants ni les gains réinvestis', () => {
  const e = { perfLive: { gainsRealises: 100, lignes: [L([{ date: '2026-02-10', montant: 500 }, { date: '2026-04-02', montant: 6600 }]), L([{ date: '2026-04-20', montant: 400 }]), L([{ date: '2026-04-20', montant: 999 }], { titulaire: 'Alice' })] } };
  const m = misDeCoteAnnee(e, 2026);
  pres(m.total, 7400);
  assert.deepEqual(m.mois.map(x => [x.mois, x.v]), [['2026-02', 500], ['2026-03', 0], ['2026-04', 7000]]);
  assert.equal(m.fort.mois, '2026-04');
  assert.equal(misDeCoteAnnee({ perfLive: { lignes: [] } }, 2026), null);
});

test('gains réinvestis : jamais attribués au hasard à une année', () => {
  const lignes = [L([{ date: '2025-05-01', montant: 1 }, { date: '2026-05-01', montant: 1 }])];
  assert.equal(gainsReinvestis({ perfLive: { gainsRealises: 300, lignes } }, 2026), 0);
  assert.equal(gainsReinvestis({ perfLive: { gainsRealises: 300, lignes }, histoPatrimoine: [{ mois: '2025-12', gainsRealises: 120 }] }, 2026), 180);
  assert.equal(gainsReinvestis({ perfLive: { gainsRealises: 300, lignes: [L([{ date: '2026-05-01', montant: 1 }])] } }, 2026), 300);
});

test('placements : mêmes totaux que Performance, versé + marchés = valeur', () => {
  const jours = ['2025-12-31', '2026-01-10', '2026-06-30', '2026-12-27'];
  const p = placementsAnnee({ jours, v: [0, 200, 9000, 12700], i: [0, 200, 8800, 11561], actuel: 12784, investi: 11561 }, 2026, { gains: 269 });
  assert.deepEqual([p.debut, p.fin, p.verse, p.marches], [0, 12784, 11292, 1492]);
  assert.equal(p.verse + p.marches + p.debut, p.fin);
  const q = placementsAnnee({ jours: ['2025-12-31', '2026-12-31', '2027-02-01'], v: [1000, 5000, 9999], i: [900, 4600, 6000], actuel: 12345, investi: 6000 }, 2026);
  assert.deepEqual([q.debut, q.fin, q.verse, q.marches], [1000, 5000, 3700, 300]);
  assert.equal(placementsAnnee(null, 2026), null);
});

test('pour qui : mois clos et mois en cours, toi compris, sans doublon ni note de frais', () => {
  const o = (m, qui, desc, plus = {}) => op(m, 'Sport', { pour: qui, pourNom: qui, description: desc, ...plus });
  const e = { archiveDepenses: [mois('2026-11', 1, [o(60, 'b', 'Foot'), o(40, 'a', 'Poney', { date: '2026-11-03' })])],
    suiviDepenses: [o(110, 'a', 'Poney', { date: '2026-12-26' }), o(80, 'moi', 'Concert', { date: '2026-12-26' }), o(500, 'a', 'Hôtel', { date: '2026-12-02', categorie: 'NDF' }), o(9, 'a', 'Déjà clos', { date: '2026-11-30' }), op(31, 'Alimentation', { date: '2026-12-24' })] };
  const q = pourQuiAnnee(e, 2026);
  assert.deepEqual(q.personnes.map(x => [x.id, x.total]), [['a', 150], ['moi', 80], ['b', 60]]);
  assert.deepEqual(q.personnes[0].lignes, [{ nom: 'Poney', montant: 150, fois: 2 }]);
  assert.equal(q.total, 290);
  assert.equal(q.depuis, '2026-11');
  assert.equal(pourQuiAnnee({ archiveDepenses: [], suiviDepenses: [op(3, 'X', { date: '2026-12-01' })] }, 2026), null);
});

test('détail d\'un poste : les lignes redonnent le total, les noms avec montant sont réunis', () => {
  const dep = (nom, montant) => ({ id: nom, nom, montant });
  const a = (m, l) => mois(m, 3000, [op(100, 'Alimentation', { description: 'Leclerc' }), op(50, 'Alimentation', { description: 'LECLERC' }), ...['A', 'B', 'C', 'D'].map((c, i) => op(10 * (i + 1), c, { description: 'x' }))], { depMensuelles: l, cochees: l.map(x => x.id) });
  const b = bilanAnnee([a('2026-04', [dep('Prêt maison', 720), dep('Taxe foncière 180 €', 180)]), a('2026-05', [dep('Prêt maison', 720), dep('Taxe foncière', 200)])], 2026);
  assert.deepEqual(b.postes['Charges fixes'], [{ nom: 'Prêt maison', montant: 1440, fois: 2 }, { nom: 'Taxe foncière', montant: 380, fois: 2 }]);
  assert.deepEqual(b.postes.Alimentation, [{ nom: 'Leclerc', montant: 300, fois: 4 }]);
  for (const [c, v] of [...b.categories.filter(([c]) => c !== 'Le reste'), ...b.autres]) pres(b.postes[c].reduce((t, x) => t + x.montant, 0), v);
  pres(b.categories.at(-1)[1], b.autres.reduce((t, [, v]) => t + v, 0));
});
