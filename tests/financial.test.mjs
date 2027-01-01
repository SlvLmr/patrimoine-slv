// Tests des calculs financiers d'Horizon — sans build ni dépendance.
// Lancer :  node --test tests/
// Ces tests vérifient des INVARIANTS (relations toujours vraies), pas des
// valeurs absolues, pour rester stables quel que soit le mois d'exécution.
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeProjection, parseNumberInput, getDcaForYear } from '../js/utils.js';

const CUR_YEAR = new Date().getFullYear();

function makeStore(patch = {}) {
  const state = {
    parametres: {
      projectionYears: 10,
      inflationRate: 0.02,
      ageFinAnnee: 40,
      ageRetraite: 64,
      rendementImmobilier: 0.02,
      rendementPlacements: {},
      rendementGroupes: {},
      actualisations: {},
      ...(patch.parametres || {}),
    },
    actifs: {
      immobilier: [],
      placements: [],
      epargne: [],
      comptesCourants: [],
      ...(patch.actifs || {}),
    },
    passifs: { emprunts: [], ...(patch.passifs || {}) },
    revenus: patch.revenus || [],
    depenses: patch.depenses || [],
    heritage: patch.heritage || [],
    surplusAnnuel: patch.surplusAnnuel || [],
    mouvementsParAnnee: patch.mouvementsParAnnee || {},
    actualisationsMensuelles: {},
  };
  for (const k of Object.keys(patch)) {
    if (!['parametres', 'actifs', 'passifs'].includes(k)) state[k] = patch[k];
  }
  return { getAll: () => state };
}

// ---------- parseNumberInput ----------
test('parseNumberInput : formats français et cas limites', () => {
  assert.equal(parseNumberInput('1234,56'), 1234.56);
  assert.equal(parseNumberInput('1 234,56'), 1234.56);
  assert.equal(parseNumberInput('1000'), 1000);
  assert.equal(parseNumberInput(''), 0);
  assert.equal(parseNumberInput('abc'), 0);
  assert.equal(parseNumberInput(12.345), 12.345); // la precision est conservee
  assert.equal(parseNumberInput('0,008216'), 0.008216); // quantite crypto intacte
  assert.equal(parseNumberInput(0.1 + 0.2), 0.3); // bruit flottant gomme (8 dec.)
});

// ---------- getDcaForYear ----------
test('getDcaForYear : montant de base, fin de DCA, overrides', () => {
  const p = { dcaMensuel: 100 };
  assert.equal(getDcaForYear(p, CUR_YEAR), 100);
  const pFin = { dcaMensuel: 100, dcaFinAnnee: CUR_YEAR + 2 };
  assert.equal(getDcaForYear(pFin, CUR_YEAR + 1), 100);
  assert.equal(getDcaForYear(pFin, CUR_YEAR + 5), 0, 'après dcaFinAnnee le DCA doit être nul');
  const pOv = { dcaMensuel: 100, dcaOverrides: [{ fromYear: CUR_YEAR + 3, endYear: CUR_YEAR + 4, dcaMensuel: 250 }] };
  assert.equal(getDcaForYear(pOv, CUR_YEAR + 3), 250, "l'override doit s'appliquer dans sa fenêtre");
  // Comportement actuel du moteur : un override s'applique « à partir de fromYear »
  // et PERSISTE au-delà de son endYear (endYear n'est pas lu par getDcaForYear).
  assert.equal(getDcaForYear(pOv, CUR_YEAR + 6), 250, "comportement actuel : l'override persiste après endYear");
  assert.equal(getDcaForYear(pOv, CUR_YEAR + 1), 100, 'avant fromYear, DCA de base');
});

// ---------- computeProjection : invariants ----------
test('projection : sans DCA, aucun apport fantôme et croissance des valeurs', () => {
  const store = makeStore({
    actifs: {
      placements: [{ id: 'p1', nom: 'ETF Monde', enveloppe: 'PEA', categorie: 'ETF', valeur: 10000, dcaMensuel: 0 }],
      immobilier: [], epargne: [], comptesCourants: [],
    },
  });
  const snaps = computeProjection(store);
  assert.ok(snaps.length >= 10);
  const first = snaps[0];
  const last = snaps[snaps.length - 1];
  // Sans DCA ni injection, les apports restent constants (la valeur initiale compte comme apport)
  assert.equal(last.totalApports, first.totalApports, 'les apports ne doivent pas bouger sans DCA');
  assert.ok(last.placements > first.placements, 'les placements doivent croître avec le rendement');
});

test('projection : le plafond des apports PEA (150 000 €) est respecté', () => {
  const store = makeStore({
    actifs: {
      placements: [{ id: 'p1', nom: 'ETF PEA', enveloppe: 'PEA', categorie: 'ETF', valeur: 100000, dcaMensuel: 5000 }],
      immobilier: [], epargne: [], comptesCourants: [],
    },
    parametres: { projectionYears: 20 },
  });
  const snaps = computeProjection(store);
  const last = snaps[snaps.length - 1];
  // Apports PEA = valeur initiale (100k) + DCA versés, plafonnés à 150k au total
  const apportsPEA = last.placementApports['PEA ETF'] ?? Object.values(last.placementApports)[0];
  assert.ok(apportsPEA <= 150000 + 1, `apports PEA ${apportsPEA} > plafond 150 000`);
});

test("projection : l'Assurance Vie est taxée aux prélèvements sociaux seuls", () => {
  const store = makeStore({
    actifs: {
      placements: [{ id: 'av1', nom: 'AV Linxea', enveloppe: 'AV', categorie: 'Obligation', valeur: 50000, dcaMensuel: 0 }],
      immobilier: [], epargne: [], comptesCourants: [],
    },
    parametres: { projectionYears: 15, tauxPSAV: 0.186 },
  });
  const snaps = computeProjection(store);
  const last = snaps[snaps.length - 1];
  const key = Object.keys(last.placementDetail).find(k => k.includes('Assurance'));
  assert.ok(key, 'groupe Assurance Vie absent');
  const gains = last.placementGains[key];
  const taxes = last.placementTaxes[key];
  assert.ok(gains > 0, 'les gains AV doivent être positifs après 15 ans');
  // Taxe attendue = gains × 18,6 % (PS seuls, hypothèse transmission au décès)
  const attendu = gains * 0.186;
  assert.ok(Math.abs(taxes - attendu) <= Math.max(2, attendu * 0.01),
    `taxes AV ${taxes} ≠ gains × PS ${attendu.toFixed(0)}`);
});

test("projection : l'épargne croît à son taux et n'est jamais taxée", () => {
  const store = makeStore({
    actifs: {
      epargne: [{ id: 'e1', nom: 'Livret A', solde: 10000, tauxInteret: 0.03 }],
      placements: [], immobilier: [], comptesCourants: [],
    },
  });
  const snaps = computeProjection(store);
  assert.ok(snaps[snaps.length - 1].epargne > 10000, "l'épargne doit croître");
  assert.equal(snaps[snaps.length - 1].totalTaxes, 0, "aucune taxe sans gains de placement");
});

test('projection : un transfert de capital épargne → PEA débite et crédite', () => {
  const store = makeStore({
    actifs: {
      epargne: [{ id: 'e1', nom: 'Livret', solde: 50000, tauxInteret: 0 }],
      placements: [{ id: 'p1', nom: 'ETF PEA', enveloppe: 'PEA', categorie: 'ETF', valeur: 1000, dcaMensuel: 0 }],
      immobilier: [], comptesCourants: [],
    },
    parametres: {
      projectionYears: 5,
      capitalTransfers: [{ id: 't1', source: 'epargne', destinationId: '__cat_pea__', montant: 10000, frequency: 'once', startYear: CUR_YEAR + 1 }],
    },
  });
  const snaps = computeProjection(store);
  const before = snaps.find(s => s.calendarYear === CUR_YEAR);
  const after = snaps.find(s => s.calendarYear === CUR_YEAR + 1);
  assert.ok(before && after, 'snapshots introuvables');
  // Note : tauxInteret 0 retombe sur le défaut 2 % (0 est falsy dans le moteur) ;
  // on vérifie donc la relation : le débit de 10 000 € domine la croissance.
  assert.ok(after.epargne < before.epargne, `épargne ${before.epargne} → ${after.epargne} : le transfert doit la faire baisser`);
  assert.ok(before.epargne - after.epargne > 8000, 'environ 10 000 € doivent sortir de l\'épargne');
  assert.ok(after.totalApports >= 10000, 'les apports du placement doivent inclure le transfert');
});

test('projection : la dette est exposée dans le snapshot et s\'amortit', () => {
  const store = makeStore({
    actifs: {
      immobilier: [{ id: 'i1', nom: 'Maison', valeurActuelle: 300000 }],
      placements: [], epargne: [], comptesCourants: [],
    },
    passifs: { emprunts: [{ id: 'c1', capitalRestant: 100000, mensualite: 800, tauxAnnuel: 0.02, dureeRestanteMois: 240 }] },
  });
  const snaps = computeProjection(store);
  const first = snaps[0];
  // Convention actuelle du moteur de projection : patrimoineNet = immo + liquidités
  // nettes d'impôts, SANS déduire la dette (contrairement au patrimoineNet() du
  // dashboard, qui la déduit). totalDette est exposé séparément dans le snapshot.
  assert.equal(first.patrimoineNet, Math.round(first.immobilier + first.totalLiquiditesNettes));
  assert.ok(first.totalDette > 0, 'la dette doit être exposée dans le snapshot');
  const last = snaps[snaps.length - 1];
  assert.ok(last.totalDette < first.totalDette, "la dette doit s'amortir dans le temps");
});


// ---------- Recyclage PEE (déblocage glissant à 5 ans) ----------
function storeRecyclage(recyclagePEE) {
  const data = {
    userInfo: { dateNaissance: '1983-06-15' },
    parametres: { projectionYears: 8, inflationRate: 0.02, rendementPlacements: { pee1: 0.04, pea1: 0.06 }, ...(recyclagePEE ? { recyclagePEE } : {}) },
    actifs: {
      placements: [
        { id: 'pee1', nom: 'PEE Amundi', enveloppe: 'PEE', valeur: 10000, apport: 9000, dcaMensuel: 100 },
        { id: 'pea1', nom: 'PEA ETF', enveloppe: 'PEA ETF', valeur: 5000, apport: 5000 },
      ],
      comptesCourants: [], epargne: [{ id: 'e1', nom: 'Livret', montant: 1000, taux: 2 }], immobilier: [],
    },
    passifs: { emprunts: [] }, revenus: [], depenses: [],
  };
  return { get: (k) => k.split('.').reduce((o, p) => (o ? o[p] : undefined), data), getAll: () => data };
}

test('recyclage PEE : la tranche débloquée part vers l\'épargne, PS prélevés sur les gains', () => {
  const an = new Date().getFullYear();
  const sans = computeProjection(storeRecyclage(null));
  const avec = computeProjection(storeRecyclage({ actif: true, cible: 'Épargne', part: 1, delai: 5, debutAnnee: an + 1, etalerStock: true }));
  const s1 = avec.find(x => x.calendarYear === an + 1);
  assert.ok(s1.recyclage, 'un recyclage a eu lieu dès la première année (étalement du stock)');
  assert.ok(s1.recyclage.brut > 0 && s1.recyclage.net > 0);
  assert.ok(s1.recyclage.prelevements >= 0 && s1.recyclage.net <= s1.recyclage.brut);
  const sans1 = sans.find(x => x.calendarYear === an + 1);
  assert.ok(s1.epargne > sans1.epargne, 'l\'épargne reçoit le net recyclé');
  assert.ok(s1.placementById.pee1 < sans1.placementById.pee1, 'le PEE se vide de la tranche');
});

test('recyclage PEE vers PEA : les apports du PEA augmentent du net, total conservé (hors PS)', () => {
  const an = new Date().getFullYear();
  const sans = computeProjection(storeRecyclage(null));
  const avec = computeProjection(storeRecyclage({ actif: true, cible: 'PEA', part: 1, delai: 5, debutAnnee: an + 1, etalerStock: true }));
  const s1 = avec.find(x => x.calendarYear === an + 1);
  const sans1 = sans.find(x => x.calendarYear === an + 1);
  assert.ok(s1.apportById.pea1 > sans1.apportById.pea1, 'le PEA reçoit le net en apports');
  // Conservation du patrimoine : l'écart total = PS prélevés ± le différentiel de
  // rendement de l'année (la tranche vit dans la cible après le transfert).
  const totAvec = Object.values(s1.placementById).reduce((a, b) => a + b, 0) + s1.epargne;
  const totSans = Object.values(sans1.placementById).reduce((a, b) => a + b, 0) + sans1.epargne;
  assert.ok(Math.abs(totAvec - totSans) < s1.recyclage.brut * 0.06, `écart contenu (${totAvec - totSans} pour un brut de ${s1.recyclage.brut})`);
  assert.ok(s1.recyclage.prelevements > 0, 'des PS ont été prélevés sur les gains de la tranche');
});

test('recyclage PEE : part de 50 % et année de début respectées', () => {
  const an = new Date().getFullYear();
  const total = computeProjection(storeRecyclage({ actif: true, cible: 'Épargne', part: 1, delai: 5, debutAnnee: an + 1 }));
  const moitie = computeProjection(storeRecyclage({ actif: true, cible: 'Épargne', part: 0.5, delai: 5, debutAnnee: an + 1 }));
  const tard = computeProjection(storeRecyclage({ actif: true, cible: 'Épargne', part: 1, delai: 5, debutAnnee: an + 3 }));
  const s1t = total.find(x => x.calendarYear === an + 1);
  const s1m = moitie.find(x => x.calendarYear === an + 1);
  assert.ok(Math.abs(s1m.recyclage.brut * 2 - s1t.recyclage.brut) < 2, '50 % = moitié du brut');
  assert.equal(tard.find(x => x.calendarYear === an + 1).recyclage, null, 'rien avant l\'année de début');
  assert.ok(tard.find(x => x.calendarYear === an + 3).recyclage, 'démarre à l\'année choisie');
});


test('recyclage PEE : répartition multi-cibles, le reste demeure dans le PEE', () => {
  const an = new Date().getFullYear();
  const r = computeProjection(storeRecyclage({ actif: true, repartition: [{ cible: 'PEA', pct: 50 }, { cible: 'Épargne', pct: 30 }], delai: 5, debutAnnee: an + 1 }));
  const sans = computeProjection(storeRecyclage(null));
  const s1 = r.find(x => x.calendarYear === an + 1);
  const sans1 = sans.find(x => x.calendarYear === an + 1);
  assert.ok(s1.recyclage && s1.recyclage.cible.includes('PEA 50 %') && s1.recyclage.cible.includes('Épargne 30 %'));
  assert.ok(s1.apportById.pea1 > sans1.apportById.pea1, 'le PEA reçoit sa part');
  assert.ok(s1.epargne > sans1.epargne, "l'épargne reçoit la sienne");
  // 20 % non répartis : le PEE garde cette part de la tranche (il baisse moins qu'à 100 %)
  const total = computeProjection(storeRecyclage({ actif: true, repartition: [{ cible: 'PEA', pct: 100 }], delai: 5, debutAnnee: an + 1 }));
  const t1 = total.find(x => x.calendarYear === an + 1);
  assert.ok(s1.placementById.pee1 > t1.placementById.pee1, 'à 80 % répartis, le PEE conserve plus qu\'à 100 %');
});

test('recyclage PEE avant 5 ans : l\'impôt sur le revenu s\'ajoute aux prélèvements sociaux', () => {
  const an = new Date().getFullYear();
  const normal = computeProjection(storeRecyclage({ actif: true, repartition: [{ cible: 'Épargne', pct: 100 }], delai: 5, debutAnnee: an + 1 }));
  const anticipe = computeProjection(storeRecyclage({ actif: true, repartition: [{ cible: 'Épargne', pct: 100 }], delai: 3, debutAnnee: an + 1, tauxIRAvant5Ans: 0.30 }));
  const n1 = normal.find(x => x.calendarYear === an + 1).recyclage;
  const a1 = anticipe.find(x => x.calendarYear === an + 1).recyclage;
  assert.equal(n1.ir, 0, 'à 5 ans : pas d\'IR');
  assert.ok(a1.ir > 0 && a1.avant5Ans === true, 'avant 5 ans : IR prélevé et signalé');
  assert.ok(Math.abs(a1.ir - Math.round(a1.ps / 0.186 * 0.30)) <= 2, `IR ≈ gains × 30 % (${a1.ir} vs ${Math.round(a1.ps / 0.186 * 0.30)})`);
});

// ---------- Cascade de plafonds : rien ne se perd en route ----------
function storeCascade({ recyclagePEE = null, capitalTransfers = [], peaApport = 149000, epargne = 1000 } = {}) {
  const data = {
    userInfo: { dateNaissance: '1983-06-15' },
    parametres: {
      projectionYears: 8, inflationRate: 0.02,
      rendementPlacements: { pee1: 0.04, pea1: 0.06, av1: 0.05, ctobb1: 0.07 },
      peaOverflowTargets: [{ category: 'av', pct: 100 }],
      avOverflowTargets: [{ category: 'cto_bb', pct: 100 }],
      ...(recyclagePEE ? { recyclagePEE } : {}),
      ...(capitalTransfers.length ? { capitalTransfers } : {}),
    },
    actifs: {
      placements: [
        { id: 'pee1', nom: 'PEE Amundi', enveloppe: 'PEE', valeur: 10000, apport: 9000, dcaMensuel: 100 },
        { id: 'pea1', nom: 'PEA ETF', enveloppe: 'PEA ETF', valeur: peaApport, apport: peaApport },
        { id: 'av1', nom: 'Linxea', enveloppe: 'AV', valeur: 5000, apport: 5000 },
        { id: 'ctobb1', nom: 'CTO BB', enveloppe: 'CTO BB', valeur: 1000, apport: 1000 },
      ],
      comptesCourants: [], epargne: [{ id: 'e1', nom: 'Livret', solde: epargne, tauxInteret: 0.02 }], immobilier: [],
    },
    passifs: { emprunts: [] }, revenus: [], depenses: [],
  };
  return { get: (k) => k.split('.').reduce((o, p) => (o ? o[p] : undefined), data), getAll: () => data };
}

test('recyclage PEE : PEA plein → l\'excédent suit la carte « PEA plein » (AV), pas l\'épargne', () => {
  const an = new Date().getFullYear();
  const recy = { actif: true, repartition: [{ cible: 'PEA', pct: 100 }], delai: 5, debutAnnee: an + 1, etalerStock: true };
  const avec = computeProjection(storeCascade({ recyclagePEE: recy, peaApport: 149900 }));
  const sans = computeProjection(storeCascade({ peaApport: 149900 }));
  const s1 = avec.find(x => x.calendarYear === an + 1);
  const sans1 = sans.find(x => x.calendarYear === an + 1);
  assert.ok(s1.apportById.pea1 <= 150001, `plafond PEA respecté (${s1.apportById.pea1})`);
  assert.ok(s1.apportById.av1 > sans1.apportById.av1, 'l\'AV reçoit l\'excédent (carte PEA plein)');
  assert.ok(Math.abs(s1.epargne - sans1.epargne) < 50, `l'épargne ne reçoit pas l'excédent par défaut (${s1.epargne} vs ${sans1.epargne})`);
});

test('transfert vers un PEA plein : l\'excédent suit la cascade, aucun euro perdu', () => {
  const an = new Date().getFullYear();
  const transferts = [{ id: 't1', source: 'epargne', destinationId: '__cat_pea__', montant: 20000, startYear: an + 1, frequency: 'once' }];
  const avec = computeProjection(storeCascade({ capitalTransfers: transferts, peaApport: 140000, epargne: 25000 }));
  const sans = computeProjection(storeCascade({ peaApport: 140000, epargne: 25000 }));
  const s1 = avec.find(x => x.calendarYear === an + 1);
  const sans1 = sans.find(x => x.calendarYear === an + 1);
  const dPea = s1.apportById.pea1 - sans1.apportById.pea1;
  const dAv = s1.apportById.av1 - sans1.apportById.av1;
  assert.ok(s1.apportById.pea1 <= 150001, `plafond respecté (${s1.apportById.pea1})`);
  assert.ok(dAv > 9000, `l'AV reçoit ~10 000 € d'excédent (reçu : ${dAv})`);
  assert.ok(Math.abs(dPea + dAv - 20000) < 50, `rien ne se perd : ${dPea} + ${dAv} ≈ 20 000`);
});

test('retraite : le PEE restant est débloqué selon la carte Recyclage, visible et sans perte', () => {
  const an = new Date().getFullYear();
  // Retraite dans 3 ans exactement, quelle que soit l'année où le test tourne
  const mk = (recyclagePEE) => { const st = storeRecyclage(recyclagePEE), e = st.getAll(), ne = e.userInfo?.dateNaissance; e.parametres.ageRetraite = (ne ? an - new Date(ne).getFullYear() : Number(e.parametres.ageFinAnnee) || 43) + 3; return st; };
  const recy = { actif: true, repartition: [{ cible: 'PEA', pct: 60 }, { cible: 'Épargne', pct: 20 }], delai: 5, debutAnnee: an + 50, etalerStock: false };
  const snaps = computeProjection(mk(recy));
  const sR = snaps.find(x => x.calendarYear === an + 3);
  assert.ok(sR.peeRetraite && sR.peeRetraite.brut > 0, 'liquidation signalée sur la ligne retraite');
  assert.ok(sR.peeRetraite.ps > 0 && sR.peeRetraite.net < sR.peeRetraite.brut, 'PS prélevés sur les gains');
  assert.ok(sR.peeRetraite.cible.includes('PEA 60 %'), 'la répartition de la carte est suivie');
  const sApres = snaps.find(x => x.calendarYear === an + 4);
  assert.ok(sApres.placementById.pee1 > 0, 'la part non répartie (20 %) reste dans le PEE');
  assert.ok(sApres.apportById.pea1 > snaps.find(x => x.calendarYear === an + 2).apportById.pea1, 'le PEA reçoit sa part');
  const sansCarte = computeProjection(mk(null));
  const sR2 = sansCarte.find(x => x.calendarYear === an + 3);
  assert.ok(sR2.peeRetraite && sR2.peeRetraite.cible.includes('Épargne'), 'carte inactive → tout vers l\'épargne');
  assert.equal(sansCarte.find(x => x.calendarYear === an + 4).placementById.pee1, 0, 'carte inactive → PEE vidé');
});

test('AV pleine : valeur écrêtée à 300 k€ dans le tableau, les apports suivent l\'argent', () => {
  const st = storeCascade({ peaApport: 10000, epargne: 1000 });
  const av = st.getAll().actifs.placements.find(p => p.id === 'av1');
  av.valeur = 295000; av.apport = 250000; av.dcaMensuel = 1000;
  const snaps = computeProjection(st);
  for (const s of snaps.slice(1, 6)) {
    assert.ok(s.placementById.av1 <= 300001, `AV écrêtée en ${s.calendarYear} (${s.placementById.av1})`);
    assert.ok(s.apportById.av1 <= s.placementById.av1 + 1, `apports ≤ valeur en ${s.calendarYear} (${s.apportById.av1} vs ${s.placementById.av1})`);
  }
  assert.ok(snaps[3].placementById.ctobb1 > 1000, 'le CTO BB (carte AV pleine) reçoit l\'excédent');
  assert.ok(snaps[3].apportById.ctobb1 > 1000, 'avec sa part d\'apports');
});

test('recyclage PEE : le 5e cinquième du stock n\'est pas avalé par la tranche N-5', () => {
  const an = new Date().getFullYear();
  // Stock initial seul, aucun versement l'année courante : à an+5, seule la
  // part stock existe — elle doit être débloquée (avant le correctif, la
  // branche « tranche N-5 » vide prenait la main en exclusif et rendait 0).
  const avec = computeProjection(storeRecyclage({ actif: true, repartition: [{ cible: 'Épargne', pct: 100 }], delai: 5, debutAnnee: an + 1, etalerStock: true }));
  const s5 = avec.find(x => x.calendarYear === an + 5);
  assert.ok(s5.recyclage && s5.recyclage.brut > 0, `le 5e cinquième du stock est débloqué à an+5 (${s5.recyclage?.brut ?? 'rien'})`);
  // Et il contient AUSSI la tranche DCA versée l'année courante (100 €/mois × 12)
  const sans = computeProjection(storeRecyclage({ actif: true, repartition: [{ cible: 'Épargne', pct: 100 }], delai: 5, debutAnnee: an + 1, etalerStock: false }));
  const s5sans = sans.find(x => x.calendarYear === an + 5);
  assert.ok(s5.recyclage.brut > (s5sans.recyclage?.brut || 0), 'stock + tranche N-5 s\'additionnent');
});
