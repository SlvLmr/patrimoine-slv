import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateLiberte, rangLiberte, fireEnregistre, joursParEuro, moisGagnesAvec, versementPrevu, investiVu, moisComptable, enregistrerMois, corrigerMois, oublierMois, resumeAnnee, pourUnEnfant } from '../js/temps-gagne.js';
import { calculerPlan } from '../js/plan.js';

const an = new Date().getFullYear();
const plac = (id, enveloppe, valeur, dca, plus = {}) => ({ id, nom: id, enveloppe, categorie: 'ETF', valeur, apport: valeur * 0.9, dcaMensuel: dca, dateOuverture: '2024-01-01', ...plus });
function faireStore({ placements, params = {}, ...plus } = {}) {
  const etat = {
    userInfo: { dateNaissance: '1983-11-03' },
    actifs: { placements: placements || [plac('pea', 'PEA', 11000, 460), plac('av', 'AV', 527, 100), plac('pee', 'PEE', 8000, 90)], immobilier: [], epargne: [{ id: 'e', solde: 5000, tauxInteret: 0.02 }], comptesCourants: [] },
    passifs: { emprunts: [] }, revenus: [], depenses: [{ montantMensuel: 1500 }], heritage: [], histoPatrimoine: [], perfLive: { lignes: [] },
    parametres: { projectionYears: 40, ageRetraite: 64, swr: 4, inflationRate: 0.02, rendementPlacements: { pea: 0.08, av: 0.04, pee: 0.06 }, ...params }, ...plus };
  return { etat, getAll: () => etat, get: (k) => k.split('.').reduce((o, c) => o?.[c], etat), set: (k, v) => { etat[k] = v; } };
}
const m1 = `${an}-01`, m2 = `${an}-02`;
const avecPlan = (st) => { st.set('plansFiges', { [an]: calculerPlan(st, { annee: an, moisDepart: `${an - 1}-12`, depart: 20000 }) || { annee: an, points: [] } }); return st; };

test('la date tombe dans l\'année de liberté affichée par la page', () => {
  const st = faireStore(), f = fireEnregistre(st);
  assert.ok(f.firstIdx > 1);
  assert.equal(Number(dateLiberte(st).slice(0, 4)), an + f.firstIdx);
});

test('un versement en plus donne les mêmes jours qu\'une projection refaite', () => {
  const st = faireStore(), jpe = joursParEuro(st), base = rangLiberte(fireEnregistre(st));
  assert.ok(jpe > 0);
  for (const x of [150, 1000, 6600]) {
    const autre = faireStore({ placements: st.etat.actifs.placements.map(p => (p.id === 'pee' ? p : { ...p, cashInjections: [{ year: an, montant: x * (p.id === 'pea' ? 460 : 100) / 560 }] })) });
    const vrais = (base - rangLiberte(fireEnregistre(autre))) * 365.25;
    assert.ok(Math.abs(vrais - x * jpe) <= Math.max(1, vrais * (x > 2000 ? 0.08 : 0.02)), `${x} € : ${vrais.toFixed(1)} jours refaits, ${(x * jpe).toFixed(1)} annoncés`);
  }
});

test('pile dans le plan : zéro jour ; au-dessus : gagnés ; en dessous : à parcourir', () => {
  const st = avecPlan(faireStore());
  assert.equal(moisComptable(st, m1).prevu, 560);
  assert.equal(enregistrerMois(st, m1, 560).jours, 0);
  assert.ok(enregistrerMois(st, m1, 760).jours > 0);
  assert.ok(enregistrerMois(st, m2, 300).jours < 0);
});

test('la bourse ne compte pas : même effort, mêmes jours enregistrés', () => {
  const st = avecPlan(faireStore());
  enregistrerMois(st, m1, 760);
  const avant = resumeAnnee(st.getAll(), an);
  st.etat.actifs.placements[0] = { ...st.etat.actifs.placements[0], valeur: 7000 }; // krach
  assert.deepEqual(resumeAnnee(st.getAll(), an), avant);
});

test('la date avance exactement du total des jours, et la correction se répercute', () => {
  const st = avecPlan(faireStore());
  enregistrerMois(st, m1, 900); enregistrerMois(st, m2, 400);
  const r = resumeAnnee(st.getAll(), an);
  assert.equal(r.jours, r.mois[0].jours + r.mois[1].jours);
  assert.equal(Math.round((Date.parse(r.depart) - Date.parse(r.date)) / 86400000), r.jours);
  corrigerMois(st, m2, 560);
  assert.equal(resumeAnnee(st.getAll(), an).jours, r.mois[0].jours);
  oublierMois(st, m1); oublierMois(st, m2);
  assert.equal(resumeAnnee(st.getAll(), an), null);
});

test('versement prévu : montants de l\'année, PEE seulement s\'il est suivi', () => {
  const st = faireStore({ placements: [plac('pea', 'PEA', 1, 460, { dcaOverrides: [{ fromYear: an + 1, dcaMensuel: 585 }] }), plac('av', 'AV', 1, 0, { dcaOverrides: [{ fromYear: an + 1, dcaMensuel: 100 }] }), plac('pee', 'PEE', 1, 90)] });
  assert.equal(versementPrevu(st.etat, an), 460);
  assert.equal(versementPrevu(st.etat, an + 1), 685);
  st.etat.perfLive.lignes = [{ enveloppe: 'PEE', apports: [{ date: `${an}-01-02`, montant: 1 }] }];
  assert.equal(versementPrevu(st.etat, an), 550);
});

test('investi vu : le plus complet des deux relevés, sans les enfants', () => {
  const etat = { perfLive: { lignes: [{ apports: [{ date: `${m1}-05`, montant: 460 }, { date: `${m2}-05`, montant: 9 }] }, { titulaire: 'Alice', apports: [{ date: `${m1}-05`, montant: 999 }] }] } };
  assert.equal(investiVu(etat, m1, 560), 560);
  assert.equal(investiVu(etat, m1, 0), 460);
  assert.equal(investiVu(etat, `${an}-03`, 0), 0);
});

test('un plan figé avant cette fonction est complété sans toucher au reste', () => {
  const st = faireStore(), vieux = { annee: an, points: [{ mois: `${an - 1}-12`, v: 20000 }], figeLe: 'x' };
  st.set('plansFiges', { [an]: vieux });
  enregistrerMois(st, m1, 600);
  const p = st.etat.plansFiges[an];
  assert.equal(p.versementMensuel, 560);
  assert.match(p.liberte, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual([p.points, p.figeLe], [vieux.points, 'x']);
});

test('sans plan, sans versement prévu ou sans date en vue : on ne compte rien', () => {
  assert.equal(moisComptable(faireStore(), m2), null);
  const loin = faireStore({ params: { projectionYears: 3 } });
  assert.equal(dateLiberte(loin), null);
  assert.equal(joursParEuro(loin), null);
  assert.equal(moisComptable(avecPlan(loin), m1), null);
  assert.equal(moisComptable(avecPlan(faireStore({ placements: [plac('pea', 'PEA', 9000, 0)] })), m1), null);
});

test('le calcul n\'écrit rien dans les données', () => {
  const st = faireStore(), avant = JSON.stringify(st.etat);
  joursParEuro(st); moisGagnesAvec(st, 50); dateLiberte(st);
  assert.equal(JSON.stringify(st.etat), avant);
  assert.ok(moisGagnesAvec(st, 50) > 0);
});

test('versement au nom d\'un enfant : pas compté dans ton effort', () => {
  const etat = { donationConfig: { enfants: [{ prenom: 'Agnès' }, { prenom: 'Max' }] } };
  assert.deepEqual(['DCA CTO Agnes', 'DCA CTO Max', 'DCA MSCI Maximum', 'DCA ETF PEA S&P 500'].map(nom => pourUnEnfant(etat, { nom })), [true, true, false, false]);
  assert.ok(pourUnEnfant(etat, { description: 'Livret', pour: 'k1' })); assert.ok(!pourUnEnfant(etat, { description: 'PEA', pour: 'moi' })); assert.ok(!pourUnEnfant({}, { nom: 'Agnès' }));
});
