import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculerPlan, comparerAuPlan, figerSiBesoin, brutHorsImmo } from '../js/plan.js';
import { computeProjection } from '../js/utils.js';

const an = new Date().getFullYear();
function faireStore(extra = {}) {
  const etat = {
    userInfo: { dateNaissance: '1983-06-15' },
    actifs: {
      placements: [{ id: 'p', nom: 'ETF', enveloppe: 'PEA', categorie: 'ETF', valeur: 10000, apport: 9000, dcaMensuel: 100, dateOuverture: '2020-01-01' }],
      immobilier: [], epargne: [{ id: 'e', solde: 5000, tauxInteret: 0.02 }], comptesCourants: [{ id: 'cc-cic', solde: 500 }] },
    passifs: { emprunts: [] }, revenus: [], depenses: [], heritage: [], histoPatrimoine: [],
    parametres: { projectionYears: 10, ageRetraite: 64, scenarioActif: 'neutre', rendementPlacements: { p: 0.06 } }, ...extra };
  return { etat, getAll: () => etat, get: (k) => k.split('.').reduce((o, c) => o?.[c], etat), set: (k, v) => { etat[k] = v; } };
}

test('plan de l\'an prochain : part du réel, gagne exactement la progression projetée', () => {
  const st = faireStore();
  const plan = calculerPlan(st, { annee: an + 1, moisDepart: `${an}-12`, depart: 16000 });
  const s = computeProjection(st);
  const attendu = brutHorsImmo(s[1]) - brutHorsImmo(s[0]);
  assert.equal(plan.points.length, 13);
  assert.equal(plan.points[0].v, 16000);
  assert.ok(Math.abs(plan.points[12].v - 16000 - attendu) < 0.02);
  assert.equal(plan.points[12].mois, `${an + 1}-12`);
  for (let i = 1; i < 13; i++) assert.ok(plan.points[i].v > plan.points[i - 1].v, 'progression régulière');
});

test('plan en cours d\'année : seulement les mois restants', () => {
  const plan = calculerPlan(faireStore(), { annee: an, moisDepart: `${an}-04`, depart: 15500 });
  assert.equal(plan.points.length, 9);
  assert.equal(plan.points[1].mois, `${an}-05`);
});

test('héritage : ajouté le mois prévu, pas étalé sur l\'année', () => {
  const st = faireStore({ heritage: [{ id: 'h', type: 'Liquidité', montant: 50000, dateInjection: `${an + 1}-06-15` }] });
  const pts = calculerPlan(st, { annee: an + 1, moisDepart: `${an}-12`, depart: 16000 }).points;
  assert.ok(pts[5].v < 20000, 'rien avant juin');
  assert.ok(pts[6].v - pts[5].v > 50000, 'saut en juin');
});

test('comparaison : écart = réel − prévu, hors immobilier, sur les seules clôtures faites', () => {
  const plan = { annee: 2027, points: [{ mois: '2026-12', v: 1000 }, { mois: '2027-01', v: 1100 }, { mois: '2027-02', v: 1200 }] };
  const c = comparerAuPlan(plan, [{ mois: '2027-01', cc: 100, epargne: 500, placements: 540, immo: 300000, net: 301140 }]);
  assert.equal(c[1].ecart, 40);
  assert.equal(c[2].reel, null);
  assert.equal(c[0].reel, 1000);
});

test('gel automatique : à la clôture de décembre, et jamais en écrasant un plan existant', () => {
  const photo = { mois: `${an}-12`, cc: 500, epargne: 5000, placements: 10500 };
  const st = faireStore({ histoPatrimoine: [photo, { ...photo, mois: `${an}-06` }] });
  assert.equal(figerSiBesoin(st, `${an}-06`), null);
  const plan = figerSiBesoin(st, `${an}-12`);
  assert.equal(plan.annee, an + 1);
  assert.equal(plan.points[0].v, 16000);
  assert.equal(st.etat.plansFiges[an + 1], plan);
  assert.equal(figerSiBesoin(st, `${an}-12`), null);
  assert.equal(st.etat.plansFiges[an + 1], plan);
});

test('changer les réglages ne modifie pas un plan figé', () => {
  const st = faireStore({ histoPatrimoine: [{ mois: `${an}-12`, cc: 0, epargne: 0, placements: 16000 }] });
  const fige = JSON.stringify(figerSiBesoin(st, `${an}-12`));
  st.etat.parametres.rendementPlacements.p = 0.01;
  assert.equal(JSON.stringify(st.get('plansFiges')[an + 1]), fige);
});
