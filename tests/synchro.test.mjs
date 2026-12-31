import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerSynchro, vide } from '../js/synchro.js';
import { egal } from '../js/fusion.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const op = (id, montant) => ({ id, montant });
const depart = () => ({ userInfo: { prenom: 'A' }, suiviDepenses: [op('o1', 10)], parametres: { budgetQuotidien: 300 } });
const pause = (n = 0) => new Promise(r => setTimeout(r, n));

function nuage(doc = null) {
  let v = doc ? 1 : 0; const S = { doc, id: doc ? 'v1' : null, lignee: doc ? undefined : [], ecritures: 0 };
  S.lire = () => (S.doc ? { id: S.id, etat: clone(S.doc), quand: v, lignee: S.lignee && [...S.lignee] } : null);
  S.ecrire = (json, attendu, id) => { if (attendu !== S.id) return { conflit: true }; S.doc = JSON.parse(json); S.lignee = [id, ...(S.lignee?.length ? S.lignee : [S.id])]; S.id = id; v++; S.ecritures++; return {}; };
  S.aveugle = (etat) => { S.doc = clone(etat); S.id = 'vieux' + (++v); S.lignee = undefined; }; // ancienne Horizon
  return S;
}
let numero = 0;
function appareil(S, etat = null, { delai = () => 0, panne = () => false } = {}) {
  const A = { etat, base: null, attentes: [], photos: [], occupe: false, videVoulu: false };
  A.io = {
    lire: async () => { await pause(delai()); if (panne()) throw new Error('hors ligne'); const r = S.lire(); await pause(delai()); return r; },
    nouvelId: () => `e${++numero}`,
    ecrire: async (_, json, attendu, id) => { await pause(delai()); if (panne()) throw new Error('hors ligne'); const r = S.ecrire(json, attendu, id); await pause(delai()); if (panne()) throw new Error('réponse perdue'); return r; },
    base: () => A.base, poserBase: (_, b) => { A.base = b; }, attentes: () => A.attentes, poserAttente: async (_, a) => { A.attentes = [...A.attentes, a]; }, lever: (_, ids) => { A.attentes = A.attentes.filter(a => !ids.includes(a.id)); }, preparer: async () => {}, videVoulu: () => A.videVoulu, local: () => A.etat,
    appliquer: (_, e) => { A.photos.push(clone(A.etat)); A.etat = clone(e); }, occupe: () => A.occupe, plusRecent: () => true,
  };
  A.moteur = creerSynchro(A.io); A.sync = () => A.moteur.lancer('p');
  A.depenser = (id, m) => { A.etat.suiviDepenses.unshift(op(id, m)); A.etat.parametres.budgetQuotidien -= m; A.moteur.signaler('p'); };
  return A;
}
const ids = (e) => e.suiviDepenses.map(o => o.id).sort();

test('l\'incident du 31/12 : un vieux PC s\'ouvre après des dépenses au téléphone, rien n\'est écrasé', async () => {
  const S = nuage(depart()), tel = appareil(S), pc = appareil(S);
  await tel.sync(); await pc.sync();
  tel.depenser('t1', 80); await tel.sync(); tel.depenser('t2', 6); await tel.sync();
  pc.etat.parametres._drapeau = true; // ce que l'ouverture d'une page enregistrait toute seule
  assert.equal(await pc.sync(), 'reuni');
  await tel.sync();
  for (const e of [S.doc, tel.etat, pc.etat]) { assert.deepEqual(ids(e), ['o1', 't1', 't2']); assert.equal(e.parametres.budgetQuotidien, 214); }
});

test('un PC sans repère (première ouverture de cette version) ne pousse rien et garde une photo', async () => {
  const S = nuage({ ...depart(), suiviDepenses: [op('t2', 6), op('t1', 80), op('o1', 10)] }), pc = appareil(S, depart());
  const avant = S.ecritures;
  await pc.sync();
  assert.equal(S.ecritures, avant);
  assert.deepEqual(ids(pc.etat), ['o1', 't1', 't2']);
  assert.deepEqual(pc.photos, [depart()]);
});

test('cloud illisible : rien n\'est envoyé ni remplacé', async () => {
  const S = nuage(depart()); let hs = false; const pc = appareil(S, null, { panne: () => hs });
  await pc.sync(); pc.depenser('p', 5); hs = true; const n = S.ecritures;
  await assert.rejects(pc.sync()); assert.equal(S.ecritures, n); assert.deepEqual(ids(pc.etat), ['o1', 'p']);
  hs = false; await pc.sync(); assert.deepEqual(ids(S.doc), ['o1', 'p']);
});

test('stockage vidé sur un appareil : ce n\'est pas une suppression', async () => {
  const S = nuage(depart()), pc = appareil(S); await pc.sync();
  pc.etat = { suiviDepenses: [], actifs: { placements: [] }, userInfo: { prenom: '' } };
  assert.ok(vide(pc.etat)); await pc.sync();
  assert.deepEqual(ids(S.doc), ['o1']); assert.deepEqual(ids(pc.etat), ['o1']);
});

test('données effacées exprès : l\'effacement est bien envoyé', async () => {
  const S = nuage(depart()), pc = appareil(S); await pc.sync();
  pc.etat = { suiviDepenses: [] }; pc.videVoulu = true; await pc.sync(); assert.deepEqual(ids(S.doc), []);
});

test('clôture au téléphone, puis vieil onglet PC qui renvoie le mois entier : il ne ressuscite pas', async () => {
  const S = nuage(depart()), tel = appareil(S); await tel.sync(); const vieux = clone(tel.etat);
  tel.etat.archiveDepenses = [{ mois: '2026-12', operations: tel.etat.suiviDepenses }]; tel.etat.suiviDepenses = []; await tel.sync();
  S.aveugle(vieux); await tel.sync();
  assert.deepEqual(ids(S.doc), []); assert.equal(S.doc.archiveDepenses.length, 1);
});

test('saisie ouverte : l\'arrivée d\'un autre appareil attend', async () => {
  const S = nuage(depart()), tel = appareil(S), pc = appareil(S); await tel.sync(); await pc.sync();
  tel.depenser('t', 1); await tel.sync(); pc.occupe = true; const items = pc.etat.suiviDepenses;
  assert.equal(await pc.sync(), 'reporte'); assert.equal(pc.etat.suiviDepenses, items);
  pc.occupe = false; pc.depenser('p', 2); await pc.sync(); assert.deepEqual(ids(S.doc), ['o1', 'p', 't']);
});

test('saisie pendant un envoi : elle part aussi', async () => {
  const S = nuage(depart()), pc = appareil(S, null, { delai: () => 3 }); await pc.sync();
  pc.depenser('a', 1); const p = pc.sync(); await pause(8); pc.depenser('b', 1); await p; await pc.sync();
  assert.deepEqual(ids(S.doc), ['a', 'b', 'o1']); assert.equal(S.doc.parametres.budgetQuotidien, 298);
});

test('envoi reçu par le cloud mais réponse perdue : la dépense n\'est pas déduite deux fois', async () => {
  const S = nuage(depart()); let perdue = false, n = 0; const pc = appareil(S, null, { panne: () => perdue && ++n === 2 }); await pc.sync();
  pc.depenser('a', 10); perdue = true; await assert.rejects(pc.sync()); perdue = false;
  assert.deepEqual(ids(S.doc), ['a', 'o1']); pc.depenser('b', 5); await pc.sync();
  assert.deepEqual(ids(S.doc), ['a', 'b', 'o1']); assert.equal(S.doc.parametres.budgetQuotidien, 285);
});

test('un onglet resté sur l\'ancienne Horizon renvoie du vieux : rien ne disparaît', async () => {
  const S = nuage(depart()), tel = appareil(S); await tel.sync(); const vieux = clone(tel.etat);
  tel.depenser('t1', 80); await tel.sync(); vieux.suiviDepenses.unshift(op('pc', 5));
  S.aveugle(vieux); await tel.sync();
  for (const e of [tel.etat, S.doc]) assert.deepEqual(ids(e), ['o1', 'pc', 't1']);
  assert.equal(tel.etat.parametres.budgetQuotidien, 220);
});

test('clôture au PC pendant que le téléphone dort : les dépenses du mois clos ne reviennent pas', async () => {
  const S = nuage(depart()), tel = appareil(S), pc = appareil(S); await tel.sync(); await pc.sync();
  pc.etat.archiveDepenses = [{ mois: '2026-12', operations: pc.etat.suiviDepenses }]; pc.etat.suiviDepenses = []; await pc.sync();
  for (let i = 0; i < 80; i++) { pc.depenser('j' + i, 1); await pc.sync(); }
  tel.depenser('t', 3); await tel.sync(); await pc.sync();
  assert.ok(egal(tel.etat, pc.etat)); assert.ok(!ids(tel.etat).includes('o1')); assert.equal(tel.etat.suiviDepenses.length, 81);
});

test('sans changement, ouvrir n\'écrit rien', async () => {
  const S = nuage(depart()), pc = appareil(S); await pc.sync(); const n = S.ecritures;
  for (let i = 0; i < 5; i++) await pc.sync(); assert.equal(S.ecritures, n);
});

test('trois appareils, réseau capricieux, veilles : tout le monde finit d\'accord et rien ne manque', async () => {
  for (let essai = 0; essai < 60; essai++) {
    let g = essai * 7919 + 13; const r = (n) => (g = (g * 1103515245 + 12345) % 2147483648) % n;
    const S = nuage(depart()), D = Array.from({ length: 3 }, () => appareil(S, null, { delai: () => r(4), panne: () => r(5) === 0 }));
    const surement = async (d) => { for (let i = 0; i < 60; i++) { try { await d.sync(); return; } catch (e) { /* on réessaie */ } } throw new Error('jamais synchronisé'); };
    for (const d of D) await surement(d);
    const ajoutes = ['o1'], retires = new Set(), vols = []; let somme = 0;
    for (let k = 0; k < 25; k++) {
      const d = D[r(3)], a = r(10);
      if (a < 5) { const id = `d${D.indexOf(d)}-${k}`, m = 1 + r(20); d.depenser(id, m); ajoutes.push(id); somme += m; }
      else if (a === 5 && d.etat.suiviDepenses.length) { const j = r(d.etat.suiviDepenses.length), x = d.etat.suiviDepenses.splice(j, 1)[0]; retires.add(x.id); d.moteur.signaler('p'); }
      else if (a < 9) vols.push(d.sync().catch(() => {}));
      else await pause(r(5));
    }
    await Promise.all(vols);
    for (let t = 0; t < 3; t++) for (const d of D) await surement(d);
    const attendu = ajoutes.filter(i => !retires.has(i)).sort();
    for (const d of D) { assert.ok(egal(d.etat, S.doc), `essai ${essai} : appareils d'accord`); assert.deepEqual(ids(d.etat), attendu, `essai ${essai}`); assert.equal(d.etat.parametres.budgetQuotidien, 300 - somme, `essai ${essai} : pocket`); }
  }
});
