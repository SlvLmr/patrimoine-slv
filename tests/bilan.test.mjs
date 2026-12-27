import test from 'node:test';
import assert from 'node:assert/strict';
import { bilanBucketsArchive, bilanAnnee, anneesAvecBilan, placementsAnnee, enfantsAnnee } from '../js/bilan.js';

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

test('meilleur mois : aucun si tout est dans le rouge', () => {
  const b = bilanAnnee([mois('2026-03', 100, [op(400)]), mois('2026-04', 100, [op(200)])], 2026);
  assert.equal(b.meilleur, null);
  pres(b.reste, -400);
});

test('au-delà de cinq postes, le reste est regroupé sans rien perdre', () => {
  const b = bilanAnnee([mois('2026-03', 5000, [700, 600, 500, 400, 300, 200, 100].map((v, i) => op(v, 'P' + i))), mois('2026-04', 1)], 2026);
  assert.deepEqual(b.categories.map(([c]) => c), ['P0', 'P1', 'P2', 'P3', 'Le reste']);
  pres(b.categories.at(-1)[1], 600);
});

test('placements : évolution = versé + marchés, à l\'euro près', () => {
  const jours = ['2025-12-30', '2025-12-31', '2026-01-01', '2026-06-30', '2026-12-27'];
  const p = placementsAnnee({ jours, v: [990, 1000.4, 1001, 3300, 6000], i: [900, 900, 900, 3000, 5400] }, 2026, { actuel: 6123.6 });
  assert.deepEqual([p.debut, p.fin, p.evolution, p.verse, p.marches], [1000, 6124, 5124, 4500, 624]);
  assert.equal(p.verse + p.marches, p.evolution);
  assert.equal(p.points.at(-1), 6123.6);
});

test('placements : année passée arrêtée au 31 décembre, début d\'historique dans l\'année', () => {
  const jours = ['2026-01-05', '2026-12-31', '2027-02-01'];
  const p = placementsAnnee({ jours, v: [100, 5000, 9999], i: [100, 4600, 6000] }, 2026, { actuel: 12345 });
  assert.deepEqual([p.debut, p.fin, p.verse, p.marches], [0, 5000, 4600, 400]);
  assert.equal(placementsAnnee(null, 2026), null);
  assert.equal(placementsAnnee({ jours, v: [0, 0, 0], i: [0, 0, 0] }, 2026), null);
});

test('enfants : à partir de deux mois d\'usage, sans « moi » ni notes de frais', () => {
  const o = (m, qui, cat = 'Sport') => op(m, cat, { pour: qui, pourNom: qui });
  assert.equal(enfantsAnnee([mois('2026-12', 1, [o(110, 'a'), o(80, 'moi')])], 2026), null);
  const e = enfantsAnnee([mois('2027-01', 1, [o(110, 'a'), o(80, 'moi')]), mois('2027-02', 1, [o(60, 'b', 'Vêtements'), o(40, 'a'), o(500, 'a', 'NDF')])], 2027);
  assert.deepEqual(e.enfants.map(x => [x.id, x.total]), [['a', 150], ['b', 60]]);
  assert.equal(e.total, 210);
  assert.deepEqual(e.categories, [['Sport', 150], ['Vêtements', 60]]);
});
