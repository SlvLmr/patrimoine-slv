import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fusionner, manquantes, egal } from '../js/fusion.js';

const op = (id, montant, plus = {}) => ({ id, description: id, montant, ...plus });
const clone = (x) => JSON.parse(JSON.stringify(x));
const etat = () => ({ suiviDepenses: [op('b', 20), op('a', 10)], parametres: { budgetQuotidien: 300, swr: 4 }, budgetPockets: { tr: [{ id: 'p1', label: 'Vacances', amount: 150 }] }, coches: ['x'], archiveDepenses: [{ mois: '2026-11', total: 5 }], perfLive: { lignes: [{ id: 'l', apports: [{ date: '2026-01-01', montant: 5 }] }] }, userInfo: { prenom: 'A' } });

test('le PC n\'a rien changé : le téléphone est repris en entier', () => {
  const b = etat(), t = clone(b); t.suiviDepenses.unshift(op('t', 80)); t.parametres.budgetQuotidien = 220;
  assert.deepEqual(fusionner(b, clone(b), t), t);
});

test('une dépense sur chaque appareil : les deux restent, les deux sont déduites', () => {
  const b = etat(), pc = clone(b), t = clone(b);
  pc.suiviDepenses.unshift(op('pc', 30)); pc.parametres.budgetQuotidien -= 30;
  t.suiviDepenses.unshift(op('t1', 80)); t.suiviDepenses.unshift(op('t2', 6.46)); t.parametres.budgetQuotidien = 213.54; t.budgetPockets.tr[0].amount = 100;
  const f = fusionner(b, pc, t);
  assert.deepEqual(f.suiviDepenses.map(x => x.id).sort(), ['a', 'b', 'pc', 't1', 't2']);
  assert.deepEqual(f.suiviDepenses.slice(-2).map(x => x.id), ['b', 'a']); // les nouvelles restent devant
  assert.equal(f.parametres.budgetQuotidien, 183.54);
  assert.equal(f.budgetPockets.tr[0].amount, 100);
});

test('le résultat ne dépend pas de l\'appareil qui fusionne', () => {
  const b = etat(), x = clone(b), y = clone(b);
  x.suiviDepenses[0].montant = 25; x.coches.push('y'); y.suiviDepenses.pop(); y.coches = []; y.userInfo.nom = 'N';
  const f = fusionner(b, x, y, { localRecent: true }), g = fusionner(b, y, x, { localRecent: false });
  assert.ok(egal(f, g));
  assert.deepEqual(f.suiviDepenses, [op('b', 25)]);
  assert.deepEqual(f.coches, ['y']);
  assert.deepEqual(f.userInfo, { prenom: 'A', nom: 'N' });
});

test('supprimé d\'un côté, modifié de l\'autre : la donnée est gardée', () => {
  const b = etat(), x = clone(b), y = clone(b);
  x.suiviDepenses = x.suiviDepenses.filter(o => o.id !== 'a'); y.suiviDepenses[1].montant = 11;
  assert.deepEqual(fusionner(b, x, y).suiviDepenses.map(o => [o.id, o.montant]), [['b', 20], ['a', 11]]);
});

test('clôture sur un appareil, dépense sur l\'autre : l\'archive et la dépense restent', () => {
  const b = etat(), pc = clone(b), t = clone(b);
  pc.archiveDepenses.push({ mois: '2026-12', total: 30, operations: pc.suiviDepenses }); pc.suiviDepenses = [];
  t.suiviDepenses.unshift(op('t', 80));
  const f = fusionner(b, pc, t);
  assert.deepEqual(f.archiveDepenses.map(a => a.mois), ['2026-11', '2026-12']);
  assert.deepEqual(f.suiviDepenses.map(o => o.id), ['t']);
});

test('versements sans identifiant : ajoutés des deux côtés, doublons voulus respectés', () => {
  const b = etat(), x = clone(b), y = clone(b), v = { date: '2026-02-01', montant: 7 };
  x.perfLive.lignes[0].apports.push(v, v); y.perfLive.lignes[0].apports.push({ date: '2026-03-01', montant: 9 });
  assert.equal(fusionner(b, x, y).perfLive.lignes[0].apports.length, 4);
  y.perfLive.lignes[0].apports.push(v, v); // le même ajout reçu des deux côtés ne compte qu'une fois
  assert.equal(fusionner(b, x, y).perfLive.lignes[0].apports.filter(a => a.montant === 7).length, 2);
});

test('même réglage changé des deux côtés : le plus récent l\'emporte', () => {
  const b = etat(), x = clone(b), y = clone(b); x.parametres.swr = 3; y.parametres.swr = 3.5;
  assert.equal(fusionner(b, x, y, { localRecent: true }).parametres.swr, 3);
  assert.equal(fusionner(b, x, y, { localRecent: false }).parametres.swr, 3.5);
});

test('deux dépenses de même montant sur deux appareils : déduites deux fois ; compteurs remis à zéro : zéro', () => {
  const b = { parametres: { budgetQuotidien: 100 }, trFeatures: { saveback: 8 } }, x = { parametres: { budgetQuotidien: 90 }, trFeatures: { saveback: 0 } };
  assert.deepEqual(fusionner(b, clone(x), clone(x)), { parametres: { budgetQuotidien: 80 }, trFeatures: { saveback: 0 } });
});

test('ordre changé à la main sur un appareil : respecté', () => {
  const b = etat(), x = clone(b), y = clone(b); x.suiviDepenses.reverse(); y.suiviDepenses.unshift(op('n', 1));
  assert.deepEqual(fusionner(b, x, y).suiviDepenses.map(o => o.id), ['a', 'n', 'b']);
});

test('hasard : rien de ce qui a été ajouté ne se perd, rien ne revient de ce qui a été supprimé', () => {
  let g = 7; const r = (n) => (g = (g * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 400; k++) {
    const b = Array.from({ length: r(8) }, (_, i) => op('b' + i, r(50))), moi = clone(b), lui = clone(b), ajoutes = [], retires = new Set(), touches = new Set();
    for (const [l, nom] of [[moi, 'm'], [lui, 'l']]) for (let i = 0; i < r(5); i++) {
      const a = r(3);
      if (a === 0) { const o = op(nom + i, r(50)); l.splice(r(l.length + 1), 0, o); ajoutes.push(o.id); }
      else if (l.length && a === 1) { const o = l[r(l.length)]; if (o.id[0] === 'b') { o.montant += 1000; touches.add(o.id); } }
      else if (l.length) { const j = r(l.length); if (l[j].id[0] === 'b') retires.add(l.splice(j, 1)[0].id); }
    }
    const f = fusionner({ s: b }, { s: moi }, { s: lui }).s.map(o => o.id);
    assert.equal(new Set(f).size, f.length, 'aucun doublon');
    for (const id of ajoutes) assert.ok(f.includes(id));
    for (const id of retires) if (!touches.has(id)) assert.ok(!f.includes(id));
  }
});

test('opérations manquantes : ni les archivées, ni celles déjà là', () => {
  const ancien = { suiviDepenses: [op('a', 1), op('b', 2), op('c', 3)], suiviRevenus: [op('r', 9)] };
  assert.deepEqual(manquantes(ancien, { suiviDepenses: [op('a', 1)], archiveDepenses: [{ mois: 'm', operations: [op('b', 2)] }] }).map(o => o.id), ['c', 'r']);
  assert.deepEqual(manquantes(ancien, ancien), []);
});
