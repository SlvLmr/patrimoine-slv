// Le passage du 31 décembre au 1er janvier ne doit rien changer tout seul.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const D0 = Date; let T = 0;
globalThis.Date = class extends D0 { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } };
const le = (s) => { T = new D0(s).getTime(); }; le('2026-12-31T19:00:00');
const { computeProjection } = await import('../js/utils.js');
const { calculerPlan } = await import('../js/plan.js');
const { dateLiberte, versementPrevu } = await import('../js/temps-gagne.js');
const { lignesPassees } = await import('../js/fin-annee.js');
const { computeChildProjection, lignesPasseesEnfant, versesEnfant } = await import('../js/components/projection-enfants.js');

const plac = (id, enveloppe, valeur, apport, dca) => ({ id, nom: id, enveloppe, categorie: 'ETF', valeur, apport, dcaMensuel: dca, dateOuverture: '2024-03-01' });
const etat = () => ({
  userInfo: { dateNaissance: '1983-11-03' }, passifs: { emprunts: [] }, revenus: [], depenses: [{ montantMensuel: 1500 }], heritage: [], perfLive: { lignes: [] },
  actifs: { placements: [plac('pea', 'PEA', 11000, 10000, 585), plac('cto', 'CTO', 3000, 2500, 60), plac('av', 'AV', 600, 600, 100)], immobilier: [], epargne: [{ id: 'e', solde: 5000, tauxInteret: 0.02 }], comptesCourants: [{ id: 'cc-cic', solde: 800 }] },
  parametres: { projectionYears: 40, ageRetraite: 64, swr: 4, inflationRate: 0.02, rendementPlacements: { pea: 0.08, cto: 0.07, av: 0.04 },
    actualisations: { 2026: { placements: { pea: 11432.57, cto: 3101.18, av: 604.33 }, apports: { pea: 10585, cto: 2560, av: 600 }, epargne: 5012.4 } } } });
const store = (e) => ({ getAll: () => e, get: k => k.split('.').reduce((o, c) => o?.[c], e), set: (k, v) => { e[k] = v; } });
const deuxJours = (f) => { le('2026-12-31T19:00:00'); const a = f(); le('2027-01-01T10:00:00'); return [a, f()]; };
const an = (l, y) => l.find(s => s.calendarYear === y);

test('valeurs de fin 2026 saisies : mêmes projections le 31 décembre et le 1er janvier', () => {
  const st = store(etat()), [a, b] = deuxJours(() => computeProjection(st));
  for (const y of [2027, 2030, 2040]) assert.ok(Math.abs(an(a, y).totalLiquiditesNettes - an(b, y).totalLiquiditesNettes) <= an(a, y).totalLiquiditesNettes * 0.0005, `${y}`);
});

test('plan 2027 identique, qu\'il soit figé le 31 décembre ou en janvier', () => {
  const st = store(etat()), [a, b] = deuxJours(() => calculerPlan(st, { annee: 2027, moisDepart: '2026-12', depart: 30000 }));
  assert.equal(a.points.length, 13); assert.ok(Math.abs(a.points[12].v - b.points[12].v) < 20, `${a.points[12].v} / ${b.points[12].v}`);
});

test('la date de liberté ne saute pas dans la nuit', () => {
  const st = store(etat()), [a, b] = deuxJours(() => dateLiberte(st));
  assert.ok(Math.abs(D0.parse(a) - D0.parse(b)) / 86400000 < 10, `${a} / ${b}`);
  const [v, w] = deuxJours(() => versementPrevu(st.getAll(), 2027)); assert.equal(v, w);
});

test('enfant : ses valeurs de fin 2026 sont prises en compte, avant et après minuit', () => {
  const enf = { id: 'k', dateNaissance: '2015-04-01', livrets: [{ montant: 300, taux: 3 }], placements: [plac('s', 'CTO', 1500, 1400, 50), plac('t', 'CTO', 500, 500, 0)], rendementPlacements: { s: 0.08, t: 0.08 } };
  const sans = computeChildProjection(enf, 15); enf.actualisations = { 2026: { placements: { s: 1622.4, t: 540 }, livrets: 310 } };
  const [a, b] = deuxJours(() => computeChildProjection(enf, 15));
  assert.equal(an(a, 2026).placements, 2162); assert.equal(an(a, 2026).livrets, 310); assert.ok(an(a, 2026).isActualise);
  for (const y of [2027, 2035]) assert.ok(Math.abs(an(a, y).total - an(b, y).total) <= 1, `${y} : ${an(a, y).total} / ${an(b, y).total}`);
  assert.notEqual(an(a, 2027).total, an(sans, 2027).total);
});

test('valeurs de fin 2026 saisies : « fin 2027 » ne fond pas au fil des mois', () => {
  const st = store(etat()), enf = { id: 'k', livrets: [{ montant: 300, taux: 3 }], placements: [plac('s', 'CTO', 1500, 1400, 50)], rendementPlacements: { s: 0.08 }, actualisations: { 2026: { placements: { s: 1500 }, livrets: 300 } } };
  const vues = ['2027-01-01', '2027-02-15', '2027-06-15', '2027-12-20'].map(d => { le(d + 'T10:00:00'); const s = computeProjection(st); return { a: an(s, 2027).totalLiquiditesNettes, b: an(s, 2040).totalLiquiditesNettes, dca: an(s, 2027).dcaMensuelEffectif['PEA ETF'], e: an(computeChildProjection(enf, 15), 2027).total, l: dateLiberte(st) }; });
  for (const v of vues) {
    assert.ok(Math.abs(v.a - vues[0].a) <= 2, `fin 2027 : ${vues.map(x => x.a)}`); assert.ok(Math.abs(v.b - vues[0].b) <= vues[0].b * 0.001, `fin 2040 : ${vues.map(x => x.b)}`);
    assert.equal(v.dca, 585); assert.equal(v.e, vues[0].e);
    assert.ok(Math.abs(D0.parse(v.l) - D0.parse(vues[0].l)) / 86400000 < 130, `liberté (dépenses inchangées en euros : elle se rapproche doucement) : ${vues.map(x => x.l)}`);
  }
});

test('sans valeurs de fin 2026 : la base reste Patrimoine, sur les mois restants', () => {
  const e = etat(); delete e.parametres.actualisations; const st = store(e);
  le('2027-10-15T10:00:00'); const v = an(computeProjection(st), 2027).totalLiquiditesNettes; le('2027-01-15T10:00:00');
  assert.ok(an(computeProjection(st), 2027).totalLiquiditesNettes - v > 6000);
});

test('plan refait en cours d\'année : seulement les mois restants', () => {
  const st = store(etat()); le('2027-01-05T10:00:00'); const a = calculerPlan(st, { annee: 2027, moisDepart: '2026-12', depart: 20000 });
  le('2027-07-05T10:00:00'); const b = calculerPlan(st, { annee: 2027, moisDepart: '2027-06', depart: a.points[6].v });
  assert.ok(Math.abs(a.points[12].v - b.points.at(-1).v) < 30, `${a.points[12].v} / ${b.points.at(-1).v}`);
});

test('fin 2026 reste affichée en 2027, identique au 31 décembre', () => {
  const st = store(etat()); le('2026-12-31T19:00:00'); const avant = an(computeProjection(st), 2026); assert.deepEqual(lignesPassees(st).map(s => s.calendarYear), []);
  for (const d of ['2027-01-01', '2027-08-15', '2028-03-01']) { le(d + 'T10:00:00'); const l = lignesPassees(st)[0]; assert.equal(l.calendarYear, 2026); assert.ok(l.valide && l.passe); for (const k of ['cashApresImpot', 'epargne', 'patrimoineNet', 'totalApports', 'age']) assert.equal(l[k], avant[k], `${d} ${k}`); }
});

test('année finie mais pas validée : montrée telle quelle en janvier et février, sans rien inventer', () => {
  const e = etat(); delete e.parametres.actualisations; const st = store(e), photo = JSON.stringify(e); le('2027-01-10T10:00:00');
  const l = lignesPassees(st)[0]; assert.deepEqual([l.calendarYear, l.valide, l.placementById.pea, l.epargne], [2026, false, 11000, 5000]);
  le('2027-03-10T10:00:00'); assert.equal(lignesPassees(st).length, 0); assert.equal(JSON.stringify(e), photo);
  const enf = { dateNaissance: '2015-04-01', livrets: [{ montant: 300, taux: 3 }], placements: [plac('s', 'CTO', 1500, 1400, 50)] }; le('2027-01-10T10:00:00');
  assert.deepEqual(lignesPasseesEnfant(enf).map(s => [s.calendarYear, s.placements, s.livrets, s.valide, s.age]), [[2026, 1500, 300, false, 11]]);
});

test('enfant sans montant versé dans sa fiche : repris des achats datés de Performance', () => {
  const ligne = (ap) => ({ id: 'l', nom: 'S&P 500', titulaire: 'Alice', enveloppe: 'CTO', regime: 'manuel', quantite: 10, vl: 62, apports: ap });
  const st = (ap) => ({ get: (k) => (k === 'perfLive' ? { lignes: [ligne(ap)] } : undefined) }), A26 = [{ date: '2026-03-05', montant: 300 }, { date: '2026-12-05', montant: 280 }], A27 = [...A26, { date: '2027-01-05', montant: 50 }];
  const enf = { prenom: 'Alice', livrets: [], placements: [{ id: 's', nom: 'S&P 500', enveloppe: 'CTO', categorie: 'ETF', valeur: 620, dcaMensuel: 50 }], rendementPlacements: { s: 0.08 }, actualisations: { 2026: { placements: { s: 596 } } } };
  assert.equal(versesEnfant(enf, st(A27))(enf.placements[0]), 630); assert.equal(versesEnfant(enf, st(A27))(enf.placements[0], 2026), 580);
  le('2027-01-10T10:00:00');
  for (const ap of [A26, A27]) { const l = lignesPasseesEnfant(enf, st(ap))[0]; assert.deepEqual([l.placements, l.totalApports, l.totalGains], [596, 580, 16]); assert.equal(an(computeChildProjection(enf, 5, st(ap)), 2027).totalApports, 1180, 'achat de janvier pas compté deux fois'); }
  const autre = { ...enf, placements: [{ ...enf.placements[0], nom: 'Investissement', enveloppe: 'PEA' }] }; assert.equal(versesEnfant(autre, st(A26))(autre.placements[0], 2026), 580, 'fiche à un seul montant global');
  enf.placements[0].apport = 400; assert.equal(versesEnfant(enf, st(A26))(enf.placements[0]), 400, 'la fiche passe devant'); assert.equal(versesEnfant({ ...enf, prenom: 'Bob' }, st(A26))(enf.placements[0]), 400);
});
