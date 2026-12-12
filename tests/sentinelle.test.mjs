// Tests Sentinelle IA — Lot 1 : frais, actions entières, règle prudente du
// stop, plafonds, adaptation au montant. Lancer : node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  executerJournee, deciderOrdres, adapterAuMontant, thermostatMacro,
  scoreTendance, GARDE_FOUS_DEFAUT,
} from '../js/sentinelle/moteur.js';
import { referenceVersementUnique } from '../js/sentinelle/backtest.js';
import { tauxMonetaireQuotidien } from '../js/sentinelle/donnees.js';
import { creerFiscCTO, creerFiscCrypto } from '../js/sentinelle/fiscalite.js';

// ---------- outils ----------
const serieSynthetique = (n, depart = 100, pente = 0.001) => {
  const dates = [], o = [], h = [], l = [], c = [];
  let prix = depart;
  const d0 = new Date('2020-01-01T12:00:00Z');
  for (let i = 0; i < n; i++) {
    prix *= 1 + pente;
    const jour = new Date(d0); jour.setUTCDate(d0.getUTCDate() + i);
    dates.push(jour.toISOString().slice(0, 10));
    o.push(prix * 0.999); h.push(prix * 1.004); l.push(prix * 0.995); c.push(prix);
  }
  return { dates, o, h, l, c };
};

test('frais de 1 € prélevés à l\'achat ET à la vente', () => {
  // Achat : 10 actions à 50 € via limite
  const a = executerJournee({
    etatPortefeuille: { cash: 1000, positions: {} },
    ordres: [{ type: 'achat', cle: 'X', qte: 10, mode: 'limite', limite: 50, stop: 45, objectif: 60 }],
    barres: { X: { o: 50, h: 51, l: 49, c: 50 } },
  });
  assert.equal(a.executions.length, 1);
  assert.equal(a.cash, 1000 - 10 * 50 - 1); // 499 € : frais d'1 € comptés
  // Vente de la position au prix d'ouverture
  const b = executerJournee({
    etatPortefeuille: { cash: a.cash, positions: a.positions },
    ordres: [{ type: 'vente', cle: 'X', qte: 10, mode: 'ouverture' }],
    barres: { X: { o: 52, h: 53, l: 51, c: 52 } },
  });
  assert.equal(b.cash, 499 + 10 * 52 - 1); // frais d'1 € aussi à la vente
});

test('actions entières uniquement : jamais de quantité fractionnaire', () => {
  const s = serieSynthetique(300, 100, 0.002); // tendance haussière franche
  const marche = { series: { ACT: s, SOC: s }, i: { ACT: 299, SOC: 299 }, noms: { ACT: 'Test', SOC: 'Socle' } };
  const { ordres } = deciderOrdres({
    etatPortefeuille: { cash: 5000, positions: {} },
    marche,
    macro: { exposition: 1, etat: 'favorable' },
    params: { socleCles: ['SOC'], satelliteCles: ['ACT'], lignesSocle: 1, satellites: 1, poidsSocle: 0.6, tailleMin: 100 },
    valeurTotale: 5000, plusHautEnveloppe: 5000,
  });
  const achats = ordres.filter(o => o.type === 'achat');
  assert.ok(achats.length >= 1, 'au moins un achat généré');
  for (const o of achats) {
    assert.equal(o.qte, Math.floor(o.qte), `quantité entière pour ${o.cle}`);
    assert.ok(o.qte >= 1);
    assert.ok(o.stop < o.limite && o.objectif > o.limite, 'plan complet : stop < entrée < objectif');
  }
});

test('règle prudente : stop et objectif touchés le même jour → le stop passe en premier', () => {
  const r = executerJournee({
    etatPortefeuille: { cash: 0, positions: { X: { qte: 10, pru: 100, stop: 90, objectif: 110 } } },
    ordres: [],
    barres: { X: { o: 100, h: 115, l: 88, c: 112 } }, // les deux niveaux touchés
  });
  assert.equal(r.executions.length, 1);
  assert.equal(r.executions[0].raison, 'stop');
  assert.equal(r.executions[0].prix, 90); // exécuté au stop, pas à l'objectif
});

test('gap baissier : le stop s\'exécute au cours d\'ouverture, pas au niveau rêvé', () => {
  const r = executerJournee({
    etatPortefeuille: { cash: 0, positions: { X: { qte: 5, pru: 100, stop: 90 } } },
    ordres: [],
    barres: { X: { o: 80, h: 84, l: 78, c: 82 } }, // ouverture sous le stop
  });
  assert.equal(r.executions[0].prix, 80);
});

test('achat à cours limité NON exécuté si le marché reste au-dessus de la limite', () => {
  const r = executerJournee({
    etatPortefeuille: { cash: 1000, positions: {} },
    ordres: [{ type: 'achat', cle: 'X', qte: 5, mode: 'limite', limite: 50 }],
    barres: { X: { o: 55, h: 58, l: 52, c: 57 } },
  });
  assert.equal(r.executions.length, 0);
  assert.equal(r.cash, 1000);
});

test('le stop ne se baisse jamais (mise à jour ignorée si inférieure)', () => {
  const r = executerJournee({
    etatPortefeuille: { cash: 0, positions: { X: { qte: 5, pru: 100, stop: 95 } } },
    ordres: [{ type: 'stop-maj', cle: 'X', stop: 85 }],
    barres: { X: { o: 100, h: 101, l: 99, c: 100 } },
  });
  assert.equal(r.positions.X.stop, 95);
});

test('poids maximal d\'une ligne respecté (30 %)', () => {
  const s = serieSynthetique(300, 100, 0.002);
  const { ordres } = deciderOrdres({
    etatPortefeuille: { cash: 10000, positions: {} },
    marche: { series: { SOC: s }, i: { SOC: 299 }, noms: { SOC: 'Socle' } },
    macro: { exposition: 1, etat: 'favorable' },
    params: { socleCles: ['SOC'], satelliteCles: [], lignesSocle: 1, satellites: 0, poidsSocle: 0.9, tailleMin: 100 },
    valeurTotale: 10000, plusHautEnveloppe: 10000,
  });
  for (const o of ordres.filter(x => x.type === 'achat')) {
    assert.ok(o.engage <= 10000 * GARDE_FOUS_DEFAUT.poidsMaxLigne * 1.001, `${o.cle} ≤ 30 %`);
  }
});

test('pause de l\'enveloppe : −15 % depuis le plus haut → tout est vendu', () => {
  const s = serieSynthetique(300, 100, 0.001);
  const { ordres, pause } = deciderOrdres({
    etatPortefeuille: { cash: 100, positions: { SOC: { qte: 40, pru: 100, stop: 0 } } },
    marche: { series: { SOC: s }, i: { SOC: 299 }, noms: { SOC: 'Socle' } },
    macro: { exposition: 1, etat: 'favorable' },
    params: { socleCles: ['SOC'], satelliteCles: [], lignesSocle: 1, satellites: 0, poidsSocle: 0.6, tailleMin: 100 },
    valeurTotale: 8000, plusHautEnveloppe: 10000, // −20 % depuis le plus haut
  });
  assert.equal(pause, true);
  assert.ok(ordres.some(o => o.type === 'vente' && o.raison === 'pause'));
});

test('adaptation au montant : alerte chiffrée sous 3 000 €', () => {
  const petit = adapterAuMontant(1000);
  assert.ok(petit.alerte && /1[\s\u00a0\u202f]000/.test(petit.alerte), 'alerte chiffrée présente');
  assert.ok(petit.satellites === 0);
  const grand = adapterAuMontant(10000);
  assert.equal(grand.alerte, null);
  assert.equal(grand.satellites, 3);
});

test('thermostat macro : plus le climat est favorable, plus l\'exposition est haute', () => {
  const favorable = thermostatMacro({
    bceDepot: [['2024-01-01', 4], ['2025-06-01', 2.5]],
    ipch: [['2025-11', 1.9]],
    us10: [['2025-12-01', 4.5]],
    us3m: [['2025-12-01', 3.8]],
  }, '2026-01-15');
  assert.equal(favorable.exposition, 1);
  const tendu = thermostatMacro({
    bceDepot: [['2021-01-01', 0], ['2022-09-01', 1.5]], // taux en hausse
    ipch: [['2022-09', 9.9]],                            // inflation 10 %
    us10: [['2022-10-01', 4]],
    us3m: [['2022-10-01', 4.3]],                         // courbe inversée
  }, '2022-10-15');
  assert.ok(tendu.exposition <= 0.25, `exposition réduite (${tendu.exposition})`);
});

test('référence versement unique : parts entières, 1 € de frais, pire baisse mesurée', () => {
  const s = serieSynthetique(400, 87.3, 0.001);
  const r = referenceVersementUnique({ serie: s, montant: 5000, debut: s.dates[0] });
  const qte = Math.floor(4999 / s.c[0]);
  assert.ok(Math.abs(r.courbe[0][1] - (qte * s.c[0] + (4999 - qte * s.c[0]))) < 0.01);
  assert.ok(r.pireBaisse <= 0);
});

test('parking monétaire : taux BCE en escalier, net des frais, jamais appliqué avant sa date', () => {
  const taux = tauxMonetaireQuotidien([['2022-09-14', 0.75], ['2023-09-20', 4]]);
  assert.equal(taux('2022-01-01'), (0 - 0.001) / 252);         // avant toute étape
  assert.ok(Math.abs(taux('2023-01-01') - (0.0075 - 0.001) / 252) < 1e-12);
  assert.ok(Math.abs(taux('2024-01-01') - (0.04 - 0.001) / 252) < 1e-12);
});

test('score de tendance : null tant que l\'historique est insuffisant (pas de triche)', () => {
  const s = serieSynthetique(100);
  assert.equal(scoreTendance(s.c, 99), null); // moins de 252 jours
});


// ---------- Lot 3 : fiscalité, fractions, spread ----------

test('CTO : PFU sur les PV, moins-values imputées puis reportées 10 ans', () => {
  const f = creerFiscCTO(0.314);
  f.onVente(2020, 1000);
  assert.ok(Math.abs(f.cloturerAnnee(2020) - 314) < 0.01);
  f.onVente(2021, -500);
  assert.equal(f.cloturerAnnee(2021), 0); // moins-value : rien à payer, report créé
  f.onVente(2022, 800);
  assert.ok(Math.abs(f.cloturerAnnee(2022) - (800 - 500) * 0.314) < 0.01); // report imputé
});

test('CTO : un report de moins-value périme après 10 ans', () => {
  const f = creerFiscCTO(0.314);
  f.onVente(2010, -1000);
  f.cloturerAnnee(2010);
  f.onVente(2021, 1000); // 11 ans plus tard
  assert.ok(Math.abs(f.cloturerAnnee(2021) - 314) < 0.01); // plus d'imputation possible
});

test('Crypto : méthode du prix d\'acquisition global et seuil de 305 €', () => {
  const f = creerFiscCrypto(0.314, 305);
  f.onAchat(1000);
  // Cession de 500 € quand le portefeuille vaut 2000 € : 25 % du PAG consommé
  f.onCession(2024, 500, 2000);
  const etat = f.etat();
  assert.ok(Math.abs(etat.pag - 750) < 0.01);
  assert.ok(Math.abs(etat.pvParAnnee[2024] - 250) < 0.01);
  assert.ok(Math.abs(f.cloturerAnnee(2024) - 250 * 0.314) < 0.01);
  // Année suivante : cession sous le seuil → exonérée
  f.onAchat(0);
  f.onCession(2025, 300, 1500);
  assert.equal(f.cloturerAnnee(2025), 0);
});

test('Crypto : spread appliqué à l\'achat et à la vente', () => {
  const spread = 0.0035;
  const a = executerJournee({
    etatPortefeuille: { cash: 1000, positions: {} },
    ordres: [{ type: 'achat', cle: 'BTC', qte: 0.01, mode: 'limite', limite: 50000 }],
    barres: { BTC: { o: 50000, h: 50500, l: 49500, c: 50200 } },
    spread,
  });
  assert.ok(Math.abs(a.cash - (1000 - 0.01 * 50000 * (1 + spread) - 1)) < 0.01);
  const b = executerJournee({
    etatPortefeuille: { cash: 0, positions: a.positions },
    ordres: [{ type: 'vente', cle: 'BTC', qte: 0.01, mode: 'ouverture' }],
    barres: { BTC: { o: 52000, h: 52500, l: 51500, c: 52100 } },
    spread,
  });
  assert.ok(Math.abs(b.cash - (0.01 * 52000 * (1 - spread) - 1)) < 0.01);
});

test('fractions autorisées : quantité décimale en CTO/crypto, jamais en PEA', () => {
  const s = serieSynthetique(300, 50000, 0.002);
  const base = {
    etatPortefeuille: { cash: 5000, positions: {} },
    marche: { series: { BTC: s }, i: { BTC: 299 }, noms: { BTC: 'Bitcoin' } },
    macro: { exposition: 1, etat: 'favorable' },
    valeurTotale: 5000, plusHautEnveloppe: 5000,
  };
  const avec = deciderOrdres({ ...base, params: { socleCles: ['BTC'], satelliteCles: [], lignesSocle: 1, satellites: 0, poidsSocle: 1, tailleMin: 100, fractions: true } });
  const achat = avec.ordres.find(o => o.type === 'achat');
  assert.ok(achat && achat.qte > 0 && achat.qte < 1, `fraction possible (${achat?.qte})`);
  const sans = deciderOrdres({ ...base, params: { socleCles: ['BTC'], satelliteCles: [], lignesSocle: 1, satellites: 0, poidsSocle: 1, tailleMin: 100 } });
  assert.ok(!sans.ordres.some(o => o.type === 'achat'), 'actions entières : 1 action à 50 000 € ne rentre pas dans 5 000 €');
});


// ---------- Lot 5 : simulation en direct, criteres, news ----------
import { criteresPassageReel, scorerNews } from '../js/sentinelle/direct.js';

test('critères de passage en réel : les 3 conditions du point 9', () => {
  const replay = { valeurFinale: 5500, valeurFinaleNette: 5400, pireBaisse: -0.10 };
  const refCourbe = [['2026-01-02', 5000], ['2026-12-11', 5200]];
  const ok = criteresPassageReel({ replay, refCourbe, refPire: -0.15, ancrage: '2026-01-02', derniereDate: '2026-12-11' });
  assert.ok(ok.dureeOk && ok.batReference && ok.chuteOk && ok.candidate);
  const jeune = criteresPassageReel({ replay, refCourbe, refPire: -0.15, ancrage: '2026-10-01', derniereDate: '2026-12-11' });
  assert.ok(!jeune.dureeOk && !jeune.candidate, 'moins de 6 mois : jamais candidate');
  const pire = criteresPassageReel({ replay: { ...replay, pireBaisse: -0.30 }, refCourbe, refPire: -0.15, ancrage: '2026-01-02', derniereDate: '2026-12-11' });
  assert.ok(!pire.chuteOk && !pire.candidate, 'chute plus forte que la référence : pas candidate');
});

test('score de news mécanique : lexique, climat et score par actif', () => {
  const items = [
    { titre: 'Nvidia dépasse les attentes au troisième trimestre' },
    { titre: 'Bayer : avertissement sur résultats, le titre plonge' },
    { titre: 'Le CAC 40 en forte hausse après la Fed' },
    { titre: 'La météo de demain sera pluvieuse' },
  ];
  const sc = scorerNews(items, ['Nvidia', 'Bayer']);
  assert.equal(sc.total, 4);
  assert.equal(sc.analyses, 3);
  assert.ok(sc.parActif['Nvidia'] > 0 && sc.parActif['Bayer'] < 0);
});
