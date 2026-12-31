import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rattacher, autourDeLaFin } from '../js/fin-annee.js';
const P = (id, nom, enveloppe, isin = '') => ({ id, nom, enveloppe, isin });
const L = (id, nom, enveloppe, valeur, investi, x = {}) => ({ id, nom, enveloppe, valeur, investi, ok: true, date: '2026-12-30', ...x });

test('ISIN, nom exact, nom proche', () => {
  const r = rattacher([P('a', 'Mon S&P', 'PEA', 'FR1'), P('b', 'Stoxx 600', 'PEA'), P('c', 'ETF Émergents', 'PEA')],
    [L('1', 'Amundi S&P 500', 'PEA', 100.123, 90, { isin: 'fr1' }), L('2', 'STOXX 600', 'PEA', 50, 40), L('3', 'Amundi PEA Emerging Markets', 'PEA', 20, 19)]);
  assert.deepEqual(['a', 'b', 'c'].map(i => [r.parPlacement[i].valeur, r.parPlacement[i].investi, r.parPlacement[i].lien]), [[100.12, 90, 'isin'], [50, 40, 'nom'], [20, 19, 'proche']]);
  assert.equal(r.seules.length, 0);
});
test('un PEE à plusieurs fonds : un seul placement les additionne', () => {
  const r = rattacher([P('e', 'Épargne salariale', 'PEE'), P('x', 'S&P', 'PEA')], [L('1', 'Fonds A', 'PEE', 10, 8), L('2', 'Fonds B', 'PEE', 5.5, 5)]);
  assert.equal(r.parPlacement.e.valeur, 15.5); assert.equal(r.parPlacement.x, undefined);
});
test('doute : on ne devine pas, on signale', () => {
  const r = rattacher([P('a', 'Air Liquide', 'PEA'), P('b', 'S&P 500', 'PEA', 'FR1')], [L('1', 'S&P 500', 'PEA', 1, 1, { isin: 'FR1' }), L('2', 'Emerging', 'PEA', 7, 7)]);
  assert.equal(r.parPlacement.a, undefined); assert.deepEqual(r.seules.map(l => l.id), ['2']);
  const d = rattacher([P('a', 'Monde A', 'CTO TR'), P('b', 'Monde B', 'CTO BB')], [L('1', 'World', 'CTO', 1, 1)]);
  assert.deepEqual([Object.keys(d.parPlacement).length, d.seules.length], [0, 1]);
});
test('même ISIN dans deux enveloppes : chacun le sien', () => {
  const r = rattacher([P('a', 'S&P', 'PEA', 'FR1'), P('b', 'S&P', 'CTO', 'FR1')], [L('1', 'S&P', 'CTO', 3, 3, { isin: 'FR1' }), L('2', 'S&P', 'PEA', 9, 9, { isin: 'FR1' })]);
  assert.deepEqual([r.parPlacement.a.valeur, r.parPlacement.b.valeur], [9, 3]);
});
test('cours manquant sur une ligne : pas de total partiel', () => {
  const r = rattacher([P('e', 'PEE', 'PEE')], [L('1', 'A', 'PEE', 10, 8), L('2', 'B', 'PEE', null, 5, { ok: false })]);
  assert.ok(r.parPlacement.e.manque); assert.equal(r.parPlacement.e.valeur, undefined);
});
test('seulement autour du 31 décembre', () => {
  assert.ok(autourDeLaFin(2026, new Date(2026, 11, 31))); assert.ok(autourDeLaFin(2026, new Date(2027, 0, 3)));
  assert.ok(!autourDeLaFin(2026, new Date(2026, 5, 1))); assert.ok(!autourDeLaFin(2027, new Date(2026, 11, 31)));
});
