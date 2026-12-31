// ============================================================
// SENTINELLE IA — Couche données (Lot 1)
// Sources gratuites via le relais : Yahoo Finance (OHLC), justETF
// (ETF PEA réels), BCE Data Portal (taux, inflation).
// Fonctionne dans le navigateur (cache localStorage) et sous Node
// (tests / validation) : le cache y est simplement en mémoire.
// ============================================================

export const SENT_RELAIS = 'https://horizon-cours-slvlmrs-projects.vercel.app';

// ---------- Univers PEA v1 (grandes valeurs zone euro, cotées en EUR) ----------
// Biais du survivant assumé et affiché : cet univers est celui d'aujourd'hui.
export const UNIVERS_PEA_ACTIONS = [
  ['ASML.AS', 'ASML'], ['MC.PA', 'LVMH'], ['OR.PA', "L'Oréal"], ['AI.PA', 'Air Liquide'],
  ['SU.PA', 'Schneider Electric'], ['SAP.DE', 'SAP'], ['SIE.DE', 'Siemens'], ['ALV.DE', 'Allianz'],
  ['IFX.DE', 'Infineon'], ['AIR.PA', 'Airbus'], ['SAF.PA', 'Safran'], ['BNP.PA', 'BNP Paribas'],
  ['CS.PA', 'AXA'], ['SAN.PA', 'Sanofi'], ['EL.PA', 'EssilorLuxottica'], ['RMS.PA', 'Hermès'],
  ['TTE.PA', 'TotalEnergies'], ['DG.PA', 'Vinci'], ['CAP.PA', 'Capgemini'], ['HO.PA', 'Thales'],
  ['ML.PA', 'Michelin'], ['LR.PA', 'Legrand'], ['KER.PA', 'Kering'], ['RI.PA', 'Pernod Ricard'],
  ['BN.PA', 'Danone'], ['ACA.PA', 'Crédit Agricole'], ['GLE.PA', 'Société Générale'],
  ['ADS.DE', 'Adidas'], ['BAS.DE', 'BASF'], ['BAYN.DE', 'Bayer'], ['BMW.DE', 'BMW'],
  ['MBG.DE', 'Mercedes-Benz'], ['DTE.DE', 'Deutsche Telekom'], ['MUV2.DE', 'Munich Re'],
  ['RHM.DE', 'Rheinmetall'], ['INGA.AS', 'ING'], ['PHIA.AS', 'Philips'], ['HEIA.AS', 'Heineken'],
  ['PRX.AS', 'Prosus'], ['ISP.MI', 'Intesa Sanpaolo'], ['UCG.MI', 'UniCredit'], ['ENEL.MI', 'Enel'],
  ['ENI.MI', 'Eni'], ['RACE.MI', 'Ferrari'], ['IBE.MC', 'Iberdrola'], ['ITX.MC', 'Inditex'],
];

// Socle « rotation » : les 3 régions de ton DCA, tradées comme leurs ETF PEA
// (indice converti en EUR − frais de l'ETF ; après l'inception de l'ETF, cours réel justETF).
export const SOCLE_PEA = [
  { cle: 'sp500', nom: 'S&P 500 (ETF PEA)', indice: '^GSPC', deviseIndice: 'USD', isin: 'FR0011550185', ter: 0.0012 },
  { cle: 'stoxx', nom: 'Stoxx 600 (ETF PEA)', indice: '^STOXX', deviseIndice: 'EUR', isin: 'FR0011550193', ter: 0.0019 },
  { cle: 'em', nom: 'Émergents (ETF PEA)', indice: 'EEM', deviseIndice: 'USD', isin: 'FR0013412020', ter: 0.003 },
];

// Références PEA par défaut (modifiables par profil dans l'interface, Lot 2)
export const REFERENCES_PEA_DEFAUT = [
  { cle: 'mix', nom: 'Ton mix DCA', type: 'mix', parts: [['sp500', 375], ['stoxx', 80], ['em', 35]] },
  { cle: 'sp500', nom: 'S&P 500', type: 'socle' },
  { cle: 'stoxx', nom: 'Stoxx 600', type: 'socle' },
  { cle: 'em', nom: 'Émergents', type: 'socle' },
];

// ---------- Univers CTO (grandes capitalisations US/monde, converties en EUR) ----------
export const UNIVERS_CTO_ACTIONS = [
  ['NVDA', 'Nvidia'], ['AAPL', 'Apple'], ['MSFT', 'Microsoft'], ['GOOGL', 'Alphabet'],
  ['META', 'Meta'], ['AMZN', 'Amazon'], ['TSLA', 'Tesla'], ['AVGO', 'Broadcom'],
  ['ASML', 'ASML (US)'], ['TSM', 'TSMC'], ['V', 'Visa'], ['MA', 'Mastercard'],
  ['JPM', 'JPMorgan'], ['BRK-B', 'Berkshire Hathaway'], ['LLY', 'Eli Lilly'], ['UNH', 'UnitedHealth'],
  ['COST', 'Costco'], ['NFLX', 'Netflix'], ['AMD', 'AMD'], ['ORCL', 'Oracle'],
  ['CRM', 'Salesforce'], ['XOM', 'Exxon'], ['JNJ', 'Johnson & Johnson'], ['PG', 'Procter & Gamble'], ['HD', 'Home Depot'],
];

// Socle CTO : MSCI World (ETF réel en EUR depuis 2009), S&P 500 et Nasdaq 100
// (indices convertis en EUR, nets de frais d'ETF types).
export const SOCLE_CTO = [
  { cle: 'world', nom: 'MSCI World (ETF)', symbole: 'IWDA.AS', ter: 0 },
  { cle: 'sp500c', nom: 'S&P 500 (ETF)', indice: '^GSPC', deviseIndice: 'USD', ter: 0.0007 },
  { cle: 'nasdaq', nom: 'Nasdaq 100 (ETF)', indice: '^NDX', deviseIndice: 'USD', ter: 0.003 },
];

// ---------- Univers Crypto ----------
export const SOCLE_CRYPTO = [
  { cle: 'btc', nom: 'Bitcoin', symbole: 'BTC-EUR' },
  { cle: 'eth', nom: 'Ethereum', symbole: 'ETH-EUR' },
];

// Parking cash : ETF monétaire FR0013346681 (€STR capitalisé) — simulé par le
// taux de dépôt BCE − 0,10 % de frais annuels, capitalisé par jour ouvré.
export const MONETAIRE = { isin: 'FR0013346681', fraisAnnuels: 0.001 };

// ---------- Cache (IndexedDB, sinon mémoire de l'onglet) ----------
// Jamais dans localStorage : 20 ans de cours par valeur y saturaient la place
// réservée aux données de la personne.
const _mem = new Map();
const TTL = 12 * 3600 * 1000;
let _dbCache = null;
function ouvrirCache() {
  _dbCache = _dbCache || new Promise((ok) => {
    try {
      const r = indexedDB.open('horizon-cours', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('cours', { keyPath: 'cle' });
      r.onsuccess = () => {
        ok(r.result);
        // Ménage : ce qui est périmé ne reste pas
        try { const st = r.result.transaction('cours', 'readwrite').objectStore('cours'); st.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { if (Date.now() - c.value.ts > TTL) c.delete(); c.continue(); } }; } catch (e) { /* prochaine fois */ }
      };
      r.onerror = r.onblocked = () => ok(null);
    } catch (e) { ok(null); }
  });
  return _dbCache;
}
async function cacheGet(cle) {
  let m = _mem.get(cle);
  if (!m) {
    const db = await ouvrirCache();
    if (db) m = await new Promise((ok) => { try { const r = db.transaction('cours').objectStore('cours').get(cle); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); } catch (e) { ok(null); } });
  }
  return m && Date.now() - m.ts < TTL ? m.v : null;
}
function cacheSet(cle, v) {
  const entree = { cle, ts: Date.now(), v };
  _mem.set(cle, entree);
  ouvrirCache().then(db => { try { db?.transaction('cours', 'readwrite').objectStore('cours').put(entree); } catch (e) { /* reste en mémoire */ } });
}

async function fetchJson(url) {
  const r = await fetch(url);
  const j = await r.json();
  if (j && j.error) throw new Error(`${url.split('?')[0].split('/').pop()}: ${j.error}`);
  return j;
}

// ---------- Séries ----------
// Série OHLC d'un symbole Yahoo, en EUR (conversion EURUSD si besoin).
export async function chargerOHLC(symbole, from, devise = 'EUR') {
  const cle = `eod-${symbole}-${from}`;
  let j = await cacheGet(cle);
  if (!j) { j = await fetchJson(`${SENT_RELAIS}/api/eod?s=${encodeURIComponent(symbole)}&from=${from}`); cacheSet(cle, j); }
  let serie = { dates: j.dates, o: j.o, h: j.h, l: j.l, c: j.c, devise: j.devise || devise };
  if ((j.devise || devise) === 'USD') serie = await convertirEnEUR(serie, from);
  return serie;
}

let _eurusd = null;
async function chargerEURUSD(from) {
  if (_eurusd && _eurusd.from <= from) return _eurusd;
  const cle = `eod-EURUSD=X-${from}`;
  let j = await cacheGet(cle);
  if (!j) { j = await fetchJson(`${SENT_RELAIS}/api/eod?s=EURUSD%3DX&from=${from}`); cacheSet(cle, j); }
  const parDate = {};
  for (let i = 0; i < j.dates.length; i++) parDate[j.dates[i]] = j.c[i];
  _eurusd = { from, parDate, dates: j.dates, c: j.c };
  return _eurusd;
}

async function convertirEnEUR(serie, from) {
  const fx = await chargerEURUSD(from);
  const out = { dates: [], o: [], h: [], l: [], c: [], devise: 'EUR' };
  let dernierTaux = null;
  let fi = 0;
  for (let i = 0; i < serie.dates.length; i++) {
    const d = serie.dates[i];
    while (fi < fx.dates.length && fx.dates[fi] <= d) { dernierTaux = fx.c[fi]; fi++; }
    if (!dernierTaux) continue; // avant la 1re cote de change
    out.dates.push(d);
    out.o.push(serie.o[i] / dernierTaux);
    out.h.push(serie.h[i] / dernierTaux);
    out.l.push(serie.l[i] / dernierTaux);
    out.c.push(serie.c[i] / dernierTaux);
  }
  return out;
}

// Série de clôtures d'un ETF réel (justETF), EUR, frais inclus.
export async function chargerETF(isin, from) {
  const cle = `etf-${isin}-${from}`;
  let j = await cacheGet(cle);
  if (!j) { j = await fetchJson(`${SENT_RELAIS}/api/histo?isin=${isin}&from=${from}`); cacheSet(cle, j); }
  return j.serie; // [[date, prix], ...]
}

// Macro : BCE + courbe US. us10/us3m peuvent arriver en dixièmes selon la
// source : on renormalise pour que la dernière valeur ressemble à un taux en %.
export async function chargerMacro(from) {
  const cle = `macro-${from}`;
  let j = await cacheGet(cle);
  if (!j) { j = await fetchJson(`${SENT_RELAIS}/api/macro?from=${from}`); cacheSet(cle, j); }
  const normalise = (s) => {
    if (!s || !s.length) return s || [];
    const der = Math.abs(s[s.length - 1][1]);
    const k = der > 0 && der < 1.2 ? 10 : 1; // 0,48 → 4,8 %
    return k === 1 ? s : s.map(([d, v]) => [d, v * k]);
  };
  return { bceDepot: j.bceDepot || [], bceRefi: j.bceRefi || [], ipch: j.ipch || [], us10: normalise(j.us10), us3m: normalise(j.us3m || j.us2) };
}

// ---------- Reconstitution du cours d'un support du socle ----------
// Avant l'inception de l'ETF : indice en EUR × (1 − TER/an, prorata quotidien),
// recalé pour se raccorder au premier cours réel de l'ETF. Après : ETF réel.
// L'OHLC provient toujours de l'indice (proportions intraday identiques).
export async function chargerSupportSocle(socle, from) {
  const [idx, etf] = await Promise.all([
    chargerOHLC(socle.indice, from, socle.deviseIndice),
    chargerETF(socle.isin, from).catch(() => []),
  ]);
  const etfParDate = {};
  for (const [d, p] of etf) etfParDate[d] = p;
  const premierETF = etf.length ? etf[0] : null;
  const out = { dates: [], o: [], h: [], l: [], c: [], nom: socle.nom, cle: socle.cle, reconstitueAvant: premierETF ? premierETF[0] : null };
  // Facteur de raccord : cours ETF au jour J0 / indice EUR net de frais au jour J0
  let facteur = null;
  const terJour = socle.ter / 252;
  let fraisCumules = 1;
  for (let i = 0; i < idx.dates.length; i++) {
    const d = idx.dates[i];
    fraisCumules *= (1 - terJour);
    const brutC = idx.c[i] * fraisCumules;
    if (facteur === null && premierETF && d >= premierETF[0]) facteur = premierETF[1] / brutC;
    const reel = etfParDate[d];
    const k = (reel !== undefined && facteur !== null) ? reel / idx.c[i] / fraisCumules : (facteur ?? 1);
    const base = facteur ?? 1;
    const coef = reel !== undefined ? reel / brutC : base;
    out.dates.push(d);
    out.c.push(brutC * coef);
    out.o.push(idx.o[i] * fraisCumules * coef);
    out.h.push(idx.h[i] * fraisCumules * coef);
    out.l.push(idx.l[i] * fraisCumules * coef);
  }
  return out;
}

// Indice converti en EUR, net des frais annuels d'un ETF type (pour le CTO,
// pas de raccord justETF : la reference est l'indice investissable net de frais).
export async function chargerIndiceNetFrais({ indice, symbole, deviseIndice, ter = 0 }, from) {
  const brut = await chargerOHLC(symbole || indice, from, deviseIndice || 'EUR');
  if (!ter) return brut;
  const terJour = ter / 252;
  let f = 1;
  const out = { dates: brut.dates, o: [], h: [], l: [], c: [], devise: 'EUR' };
  for (let i = 0; i < brut.dates.length; i++) {
    f *= 1 - terJour;
    out.o.push(brut.o[i] * f); out.h.push(brut.h[i] * f); out.l.push(brut.l[i] * f); out.c.push(brut.c[i] * f);
  }
  return out;
}

// ---------- Taux quotidien du parking monétaire ----------
// bceDepot est une série « en escalier » [[date, taux %]] : on en déduit un taux
// par jour ouvré, net des frais de l'ETF monétaire.
export function tauxMonetaireQuotidien(bceDepot, fraisAnnuels = MONETAIRE.fraisAnnuels) {
  const etapes = (bceDepot || []).slice().sort((a, b) => a[0].localeCompare(b[0]));
  return (dateISO) => {
    let taux = 0;
    for (const [d, v] of etapes) { if (d <= dateISO) taux = v; else break; }
    return (taux / 100 - fraisAnnuels) / 252;
  };
}
