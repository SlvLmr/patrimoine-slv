import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ligneProbable, repartition, partsPour, ajouterAchat, retirerAchat, achatFait, cleAchat } from '../js/achat-dca.js';
const L = (id, nom, enveloppe, x = {}) => ({ id, nom, enveloppe, regime: 'auto', titulaire: '', quantite: 10, investi: 0, apports: [{ date: '2026-05-04', montant: 100 }], ...x });
const etat = (plus = []) => ({ donationConfig: { enfants: [{ prenom: 'Agnès' }, { prenom: 'Max' }] }, perfLive: { lignes: [L('sp', 'Amundi S&P 500 PEA', 'PEA'), L('st', 'Amundi Stoxx Europe 600', 'PEA'), L('em', 'Amundi PEA MSCI Emerging Markets', 'PEA'), L('av', 'ETF World', 'AV', { plateforme: 'Linxea' }), L('btc', 'Bitcoin', 'Crypto', { regime: 'crypto', coinId: 'bitcoin' }), L('ka', 'Vanguard FTSE All-World', 'CTO', { titulaire: 'Agnes' }), L('km', 'Vanguard FTSE All-World', 'CTO', { titulaire: 'Max' }), ...plus] } });

test('chaque DCA retrouve sa ligne', () => {
  const e = etat(), l = (nom) => ligneProbable(e, { nom });
  assert.deepEqual(['DCA ETF PEA S&P 500', 'DCA ETF PEA Stoxx 600', 'DCA ETF PEA Emerging', 'DCA AV Linxea', 'DCA Bitcoin', 'DCA CTO Agnès', 'DCA CTO Max'].map(l), ['sp', 'st', 'em', 'av', 'btc', 'ka', 'km']);
});
test('doute : aucune ligne choisie à la place de la personne', () => {
  assert.equal(ligneProbable(etat(), { nom: 'DCA Or' }), null);
  assert.equal(ligneProbable(etat([L('av2', 'Fonds euros', 'AV', { plateforme: 'Linxea', regime: 'annuel' })]), { nom: 'DCA AV Linxea' }), null);
  assert.equal(ligneProbable({ perfLive: { lignes: [L('sp', 'S&P 500', 'PEA')] } }, { nom: 'DCA PEA Nasdaq' }), null);
});
test('achat ajouté : versement daté, parts, et rien d\'autre ne bouge', () => {
  const p = etat().perfLive, avant = JSON.stringify(p), c = cleAchat('d1', '2027-01'), n = ajouterAchat(p, c, '2027-01-04', [{ id: 'ka', montant: 50, parts: partsPour(50, 173.1) }]);
  const k = n.lignes.find(l => l.id === 'ka'); assert.equal(k.quantite, 10.28885); assert.deepEqual(k.apports.at(-1), { date: '2027-01-04', montant: 50 }); assert.ok(achatFait(n, c)); assert.ok(!achatFait(n, cleAchat('d1', '2027-02')));
  assert.equal(JSON.stringify(p), avant); assert.deepEqual(n.lignes.filter(l => l.id !== 'ka'), p.lignes.filter(l => l.id !== 'ka'));
  const r = retirerAchat(n, c).lignes.find(l => l.id === 'ka'); assert.equal(r.quantite, 10); assert.deepEqual(r.apports, p.lignes.find(l => l.id === 'ka').apports);
});
test('versé saisi en bloc : le total augmente, il n\'est pas remplacé', () => {
  const p = { lignes: [L('k', 'FTSE', 'CTO', { apports: [], investi: 550, quantite: 3.428 })] }, n = ajouterAchat(p, 'c', '2027-01-04', [{ id: 'k', montant: 50, parts: 0.2889 }]).lignes[0];
  assert.deepEqual([n.investi, n.apports, n.quantite], [600, [], 3.7169]); const r = retirerAchat({ lignes: [n] }, 'c').lignes[0]; assert.deepEqual([r.investi, r.quantite], [550, 3.428]);
});
test('fonds euros : la valeur augmente du versement, sans parts', () => {
  const t = new Date('2027-01-04T10:00:00Z'), p = { lignes: [L('f', 'Fonds euros', 'AV', { regime: 'annuel', valeurActuelle: 1000, tauxAnnuel: 3.6525, valeurDate: '2026-12-25T10:00:00Z', quantite: 0 })] };
  const n = ajouterAchat(p, 'c', '2027-01-04', [{ id: 'f', montant: 40 }], t).lignes[0]; assert.ok(Math.abs(n.valeurActuelle - 1040.98) < 0.02, n.valeurActuelle); assert.equal(n.quantite, 0); assert.equal(n.valeurDate, t.toISOString());
});
test('répartition retenue d\'un mois sur l\'autre, au centime', () => {
  const e = etat([L('av2', 'Fonds euros', 'AV', { regime: 'annuel' })]), d = { nom: 'DCA AV Linxea', montant: 100, perfLiens: [{ id: 'av', part: 2 / 3 }, { id: 'av2', part: 1 / 3 }] };
  assert.deepEqual(repartition(e, d), [{ id: 'av', montant: 66.67 }, { id: 'av2', montant: 33.33 }]);
  assert.deepEqual(repartition(e, { ...d, perfLiens: [{ id: 'disparue', part: 1 }] }), [{ id: 'av', montant: 100 }]);
});
