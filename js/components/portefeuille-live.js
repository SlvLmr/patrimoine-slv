import { couleurEnveloppe } from '../charts/enveloppes.js?v=20261223a';
function fmt(v) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0);
}

function computeLiveSoldes(store) {
  return store.computeLiveSoldes();
}

// Valorisation live : si une ligne de « Performance live » correspond au
// placement (meme ISIN, sinon meme nom), on affiche quantite × dernier cours
// connu a la place de la valeur saisie. Et une ligne suivie SANS equivalent
// dans les placements (ex. BTC ou CTO ajoutes a la main dans Performance
// live) est ajoutee a l'affichage dans son enveloppe, pour que Patrimoine
// montre tout ce qui existe. Purement affichage — la valeur saisie n'est
// JAMAIS reecrite (regle d'or), et reste le repli sans cours ; rien n'est
// ecrit dans les placements.
function valeurLiveDe(l) {
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem('patrimoine-slv-cours')) || {}; } catch (e) { /* ignore */ }
  if (l.regime === 'annuel') return Number(l.valeurActuelle) > 0 ? Number(l.valeurActuelle) : null;
  const qty = Number(l.quantite) || 0;
  if (!(qty > 0)) return null;
  if (l.regime === 'manuel') return Number(l.vl) > 0 ? qty * Number(l.vl) : null;
  const cle = l.regime === 'crypto' ? 'cg:' + (l.coinId || '').toLowerCase() : (l.isin || '').toUpperCase();
  const q = cache[cle];
  return q && Number(q.prix) > 0 ? qty * Number(q.prix) : null;
}

// Surcouche d'affichage pour les lignes d'un enfant : si une ligne de
// Performance du meme enfant porte le meme nom, c'est SA valorisation au
// dernier cours qui s'affiche a la place de la valeur saisie — la saisie
// n'est JAMAIS reecrite (regle d'or), elle reste le repli sans cours. Les
// lignes live sans equivalent declare sont ajoutees a la suite.
export function appliquerValoLiveEnfant(store, prenom, lignesManuelles) {
  const live = (store.get('perfLive')?.lignes || []).filter(l => ((l.titulaire || '').trim()) === prenom);
  const parNom = {};
  for (const l of live) {
    const v = valeurLiveDe(l);
    if (v == null) continue;
    const cle = (l.nom || '').trim().toLowerCase();
    if (cle) parNom[cle] = v;
  }
  const decorees = lignesManuelles.map(x => {
    const v = parNom[(x.nom || '').trim().toLowerCase()];
    return v != null ? { ...x, montant: Math.round(v * 100) / 100 } : x;
  });
  decorees.push(...lignesLiveEnfant(store, prenom, lignesManuelles.map(x => x.nom)));
  return decorees;
}

// Lignes de Performance appartenant a un enfant (titulaire = prenom), valorisees
// au dernier cours — servies aux cartes Enfants (ici et dans patrimoine.js),
// en ecartant celles qui doublonneraient un avoir deja declare (nomsDeja).
export function lignesLiveEnfant(store, prenom, nomsDeja) {
  const lignes = (store.get('perfLive')?.lignes || []).filter(l => ((l.titulaire || '').trim()) === prenom);
  const deja = new Set([...(nomsDeja || [])].map(n => (n || '').trim().toLowerCase()));
  const out = [];
  for (const l of lignes) {
    const nomCle = (l.nom || '').trim().toLowerCase();
    if (deja.has(nomCle)) continue;
    const v = valeurLiveDe(l);
    if (v == null) continue;
    out.push({ nom: l.nom || 'Ligne suivie', montant: Math.round(v * 100) / 100 });
  }
  return out;
}

// Performance fait FOI par enveloppe : pour chaque enveloppe ayant au moins
// une ligne Performance valorisable (mes lignes, sans titulaire), l'affichage
// de Patrimoine montre CES lignes et rien d'autre — une seule source de
// vérité, zéro jeu de correspondance nom/ISIN. Une enveloppe sans suivi
// Performance garde les saisies (repli). Purement affichage : les saisies
// ne sont jamais réécrites (règle d'or).
export function placementsSelonPerformance(store, placements) {
  const lignes = (store.get('perfLive')?.lignes || []).filter(l => !((l.titulaire || '').trim()));
  if (!lignes.length) return placements;
  const envCle = (e, cat) => {
    const x = (e || '').toUpperCase();
    if (x.startsWith('PEA')) return 'PEA';
    if (x === 'AV') return 'AV';
    if (x === 'PEE') return 'PEE';
    if (x.startsWith('CTO')) return 'CTO';
    if (x === 'CRYPTO' || cat === 'Crypto') return 'CRYPTO';
    return 'AUTRES';
  };
  const liveParEnv = {};
  for (const l of lignes) {
    const v = valeurLiveDe(l);
    if (v == null) continue;
    const env = envCle(l.enveloppe, l.regime === 'crypto' ? 'Crypto' : '');
    (liveParEnv[env] = liveParEnv[env] || []).push({ l, v });
  }
  if (!Object.keys(liveParEnv).length) return placements;
  const out = placements.filter(p => !liveParEnv[envCle(p.enveloppe, p.categorie)]);
  for (const arr of Object.values(liveParEnv)) {
    for (const { l, v } of arr) {
      const investi = (l.apports || []).filter(a => Number(a.montant) > 0)
        .reduce((s, a) => s + Number(a.montant), 0) || Number(l.investi) || 0;
      out.push({
        id: 'perflive-' + l.id,
        nom: l.nom || 'Ligne suivie',
        isin: l.isin || '',
        enveloppe: l.enveloppe || 'Autre',
        categorie: l.regime === 'crypto' ? 'Crypto' : 'ETF',
        apport: Math.round(investi * 100) / 100,
        valeur: Math.round(v * 100) / 100,
      });
    }
  }
  return out;
}

export function placementsAvecValoLive(store, placements) {
  // Seules MES lignes (sans titulaire) alimentent mes enveloppes — celles des
  // enfants vont dans leur carte via lignesLiveEnfant
  const lignes = (store.get('perfLive')?.lignes || []).filter(l => !((l.titulaire || '').trim()));
  if (!lignes.length) return placements;
  const valeurDe = valeurLiveDe;
  const parIsin = {}, parNom = {};
  for (const l of lignes) {
    const v = valeurDe(l);
    if (v == null) continue;
    if (l.isin) parIsin[String(l.isin).trim().toUpperCase()] = v;
    const nomCle = (l.nom || '').trim().toLowerCase();
    if (nomCle) parNom[nomCle] = v;
  }
  const decorees = placements.map(p => {
    const isin = String(p.isin || p.ticker || '').trim().toUpperCase();
    let v = isin ? parIsin[isin] : undefined;
    if (v == null) v = parNom[(p.nom || '').trim().toLowerCase()];
    return v != null ? { ...p, valeur: Math.round(v * 100) / 100 } : p;
  });
  // Lignes suivies sans placement correspondant → ajoutees a l'affichage
  // (deduplication par ISIN puis par nom, pour ne jamais compter double)
  const isinsPlac = new Set(placements.map(p => String(p.isin || p.ticker || '').trim().toUpperCase()).filter(Boolean));
  const nomsPlac = new Set(placements.map(p => (p.nom || '').trim().toLowerCase()).filter(Boolean));
  for (const l of lignes) {
    const v = valeurDe(l);
    if (v == null) continue;
    const isinL = String(l.isin || '').trim().toUpperCase();
    const nomL = (l.nom || '').trim().toLowerCase();
    if ((isinL && isinsPlac.has(isinL)) || (nomL && nomsPlac.has(nomL))) continue;
    const investi = (l.apports || []).filter(a => Number(a.montant) > 0)
      .reduce((s, a) => s + Number(a.montant), 0) || Number(l.investi) || 0;
    decorees.push({
      id: 'perflive-' + l.id,
      nom: l.nom || 'Ligne suivie',
      isin: l.isin || '',
      enveloppe: l.enveloppe || 'Autre',
      categorie: l.regime === 'crypto' ? 'Crypto' : 'ETF',
      apport: Math.round(investi * 100) / 100,
      valeur: Math.round(v * 100) / 100,
    });
  }
  return decorees;
}

// prefs (coches de la page Patrimoine) : epargne / immo / enfants inclus ou
// non dans les totaux. Un element decoche reste visible mais sort du
// patrimoine net, et son trait de liaison passe en pointille.
export function render(store, prefs) {
  const inclEpargne = !prefs || prefs.epargne !== false;
  const inclImmo = !prefs || prefs.immo !== false;
  const inclEnfants = !!(prefs && prefs.enfants);
  const bankNames = store.getBankNames();
  const comptes = store.get('actifs.comptesCourants') || [];
  const epargne = store.get('actifs.epargne') || [];
  const placements = placementsSelonPerformance(store, store.get('actifs.placements') || []);
  const immobilier = store.get('actifs.immobilier') || [];
  const emprunts = store.get('passifs.emprunts') || [];

  const liveSoldes = computeLiveSoldes(store);
  const extraBanks = bankNames.extra || [];
  const comptesLive = comptes.map(c => {
    if (c.id === 'cc-cic') return { ...c, solde: liveSoldes.cic };
    if (c.id === 'cc-trade') return { ...c, solde: liveSoldes.tr };
    const extraId = c.id.replace('cc-', '');
    if (liveSoldes[extraId] !== undefined) return { ...c, solde: liveSoldes[extraId] };
    return { ...c, solde: Number(c.solde) || 0 };
  });

  // Build bank cards list: TR, CIC, then extra banks
  const bankCards = [
    { id: 'cc-trade', label: bankNames.secondary, solde: comptesLive.find(c => c.id === 'cc-trade')?.solde || 0 },
    { id: 'cc-cic', label: bankNames.primary, solde: comptesLive.find(c => c.id === 'cc-cic')?.solde || 0 },
    ...extraBanks.map(b => ({
      id: 'cc-' + b.id, label: b.name, solde: comptesLive.find(c => c.id === 'cc-' + b.id)?.solde || 0
    }))
  ];

  const totalCC = comptesLive.reduce((s, c) => s + c.solde, 0);
  const totalEpargne = epargne.reduce((s, e) => s + (Number(e.solde) || 0), 0);
  const totalPlac = placements.reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
  const totalImmo = immobilier.reduce((s, i) => s + (Number(i.valeurActuelle) || 0), 0);
  const totalDette = emprunts.reduce((s, e) => s + (Number(e.capitalRestant) || 0), 0);
  const totalLiquidites = totalCC + (inclEpargne ? totalEpargne : 0);
  let totalActifs = totalLiquidites + totalPlac + (inclImmo ? totalImmo : 0);
  let patrimoineNet = totalActifs - totalDette;

  // Enfants : cumul des avoirs de chaque enfant (livrets + placements
  // saisis dans la page Enfants / Compte — donationConfig.enfants)
  const enfantsCfg = (store.get('donationConfig') || {}).enfants || [];
  // Cumul des DCA versés : chaque mois archivé où la ligne a été cochée
  // (+ le mois en cours si déjà coché) additionne son montant
  const archivesPtf = store.get('archiveDepenses') || [];
  const nowPtf = new Date();
  const monthKeyPtf = `${nowPtf.getFullYear()}-${String(nowPtf.getMonth() + 1).padStart(2, '0')}`;
  const cumulDcaEnfant = (prenom) => {
    // Uniquement les lignes d'INVESTISSEMENT (PEA, CTO, ETF, crypto…) —
    // les livrets et abonnements au nom de l'enfant sont exclus
    const isInvest = (nom) => /(dca|cto|pea|etf|crypto|bourse|invest)/i.test(nom || '') && !/(livret|abo)/i.test(nom || '');
    const matches = (nom) => (nom || '').toLowerCase().includes(prenom.toLowerCase()) && isInvest(nom);
    const lines = {};
    const add = (nom, montant) => { lines[nom] = (lines[nom] || 0) + (Number(montant) || 0); };
    for (const a of archivesPtf) {
      const conf = a.trRecurringConfirmed || {};
      for (const d of (a.dcaTR || [])) if (matches(d.nom) && (conf.expenses || []).includes(d.id)) add(d.nom, d.montant);
      for (const d of (a.depMensuelles || [])) if (matches(d.nom) && (a.cochees || []).includes(d.id)) add(d.nom, d.montant);
    }
    if (!archivesPtf.some(a => a.mois === monthKeyPtf)) {
      const confNow = (store.get('trRecurringConfirmed') || {})[monthKeyPtf] || {};
      const cochNow = (store.get('cicMensuellesCochees') || {})[monthKeyPtf] || [];
      for (const d of (store.get('dcaMensuelsTR') || [])) if (matches(d.nom) && (confNow.expenses || []).includes(d.id)) add(d.nom, d.montant);
      for (const d of (store.get('depensesMensuellesCIC') || [])) if (matches(d.nom) && cochNow.includes(d.id)) add(d.nom, d.montant);
    }
    return Object.entries(lines).map(([nom, cumul]) => ({ nom, cumul }));
  };
  const enfantsParEnfant = enfantsCfg.map(e => {
    const prenom = (e.prenom || '').trim() || 'Enfant';
    // Valeurs saisies remplacees A L'AFFICHAGE par le dernier cours quand une
    // ligne Performance du meme enfant porte le meme nom (saisie jamais reecrite)
    const lignes = appliquerValoLiveEnfant(store, prenom, [
      ...(e.livrets || []).map(l => ({ nom: l.nom || 'Livret', montant: Number(l.montant) || 0 })),
      ...(e.placements || []).map(pl => ({ nom: pl.nom || pl.type || 'Placement', montant: Number(pl.valeur) || Number(pl.apport) || 0 })),
    ]).filter(d => d.montant > 0);
    // Le memo « DCA cumule » (coches mensuelles) ne s'affiche que tant que
    // l'enfant n'a pas de ligne live : des qu'elle existe, c'est un doublon
    const aLigneLive = (store.get('perfLive')?.lignes || []).some(l => ((l.titulaire || '').trim()) === prenom);
    const dcaCumul = (prenom !== 'Enfant' && !aLigneLive) ? cumulDcaEnfant(prenom) : [];
    return { prenom, lignes, dcaCumul, total: lignes.reduce((sum, d) => sum + d.montant, 0) };
  }).filter(e => e.lignes.length > 0 || e.dcaCumul.length > 0);
  const totalEnfants = enfantsParEnfant.reduce((sum, e) => sum + e.total, 0);
  if (inclEnfants) { totalActifs += totalEnfants; patrimoineNet += totalEnfants; }
  const tagHorsTotal = '<span class="text-[8px] normal-case tracking-normal font-semibold" style="color:#947A36">hors total</span>';

  // Group placements by envelope
  const peaPlac = placements.filter(p => (p.enveloppe || '').startsWith('PEA'));
  const ctoPlac = placements.filter(p => (p.enveloppe || '').startsWith('CTO'));
  const cryptoPlac = placements.filter(p => (p.categorie || '') === 'Crypto' || (p.enveloppe || '') === 'Crypto');
  const avPlac = placements.filter(p => (p.enveloppe || '') === 'AV');
  const peePlac = placements.filter(p => (p.enveloppe || '') === 'PEE');
  const categorizedEnv = new Set([...peaPlac, ...ctoPlac, ...cryptoPlac, ...avPlac, ...peePlac]);
  const otherPlac = placements.filter(p => !categorizedEnv.has(p));

  // Sub-groups under PEA
  const peaActions = peaPlac.filter(p => (p.categorie || '').includes('Action'));
  const peaETF = peaPlac.filter(p => (p.categorie || '').includes('ETF'));
  const peaOther = peaPlac.filter(p => !peaActions.includes(p) && !peaETF.includes(p));

  const totalPEA = peaPlac.reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
  const totalCTO = ctoPlac.reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
  const totalCrypto = cryptoPlac.reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
  const totalAV = avPlac.reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
  const totalPEE = peePlac.reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
  const totalOtherPlac = otherPlac.reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
  const totalPeaActions = peaActions.reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
  const totalPeaETF = peaETF.reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);
  const totalPeaOther = peaOther.reduce((s, p) => s + (Number(p.valeur) || Number(p.apport) || 0), 0);

  // Level 2 envelopes (PEA, CTO, Crypto, AV, PEE always visible; Autres only if > 0)
  const l2Envelopes = [
    { id: 'pea', label: 'PEA', total: totalPEA },
    { id: 'cto', label: 'CTO', total: totalCTO },
    { id: 'crypto', label: 'Crypto', total: totalCrypto },
    { id: 'av', label: 'Ass. Vie', total: totalAV },
    { id: 'pee', label: 'PEE', total: totalPEE },
    { id: 'enfants', label: 'Enfants', total: totalEnfants },
    { id: 'otherplac', label: 'Autres', total: totalOtherPlac },
  ].filter(e => ['pea', 'cto', 'crypto', 'av', 'pee'].includes(e.id) || e.total > 0);

  // Level 3 under PEA (only show if total > 0)
  const l3PEA = [
    { id: 'pea-actions', label: 'Actions', items: peaActions, total: totalPeaActions },
    { id: 'pea-etf', label: 'ETF', items: peaETF, total: totalPeaETF },
    { id: 'pea-other', label: 'Autres PEA', items: peaOther, total: totalPeaOther },
  ].filter(e => e.total > 0);

  function placList(items, color) {
    if (items.length === 0) return '<p class="text-[10px] text-gray-600">Aucun</p>';
    return items.map(p => `
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-1.5 min-w-0">
          <div class="w-1 h-1 rounded-full ${color} flex-shrink-0"></div>
          <span class="text-[10px] text-gray-400 truncate">${p.nom}</span>
        </div>
        <span class="text-[10px] text-gray-300 font-medium flex-shrink-0 ml-2">${fmt(Number(p.valeur) || Number(p.apport) || 0)}</span>
      </div>`).join('');
  }

  return `
    <div class="space-y-0">
      <div class="mb-4">
        <h2 class="text-xl sm:text-2xl font-bold text-gray-100 flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
            <svg class="w-5 h-5 text-accent-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/>
            </svg>
          </div>
          Portefeuille
        </h2>
        <p class="text-gray-500 text-sm mt-1">Vue détaillée de tous tes actifs et placements</p>
      </div>

      <!-- LEVEL 1 — Patrimoine net -->
      <div class="flex justify-center">
        <div class="card-dark rounded-xl px-4 sm:px-6 py-3 text-center inline-block">
          <p class="text-[10px] text-gray-500 uppercase tracking-widest mb-0.5">Patrimoine net</p>
          <p class="text-2xl sm:text-3xl font-extrabold text-accent-amber tracking-tight">${fmt(patrimoineNet)}</p>
          ${totalDette > 0 ? `
          <div class="flex items-center justify-center gap-3 sm:gap-4 mt-1">
            <span class="text-[10px] text-gray-500">Actifs <span class="text-gray-300 font-medium">${fmt(totalActifs)}</span></span>
            <span class="text-[10px] text-gray-500">Dettes <span class="text-red-400 font-medium">−${fmt(totalDette)}</span></span>
          </div>` : ''}
        </div>
      </div>

      <!-- SVG Level 1 → 2 -->
      <div id="ptf-svg-L1" class="hidden lg:block" style="height:40px;">
        <svg id="ptf-svg-L1-svg" class="w-full" style="height:40px;" fill="none">
          <defs>
            <filter id="glow-indigo" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="3"/></filter>
            <filter id="glow-amber" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="3"/></filter>
            <filter id="glow-brown" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="3"/></filter>
          </defs>
        </svg>
      </div>

      <!-- LEVEL 2 — Liquidités + Investissements + Immobilier -->
      <div id="ptf-L2" class="grid grid-cols-3 lg:grid-cols-[4fr_6fr_2fr] gap-2 sm:gap-3">

        <!-- Liquidités -->
        <div id="ptf-card-liq" class="card-dark rounded-xl sm:rounded-2xl p-2 sm:p-3">
          <div class="flex items-center gap-1.5 sm:gap-2 mb-1 sm:mb-2">
            <div class="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-indigo-500/15 flex items-center justify-center flex-shrink-0">
              <svg class="w-2.5 h-2.5 sm:w-3 sm:h-3 text-accent-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/>
              </svg>
            </div>
            <p class="text-[10px] sm:text-sm text-gray-500 uppercase tracking-wider font-bold">Liquidités</p>
          </div>
          <p class="text-base sm:text-xl font-bold text-accent-blue mb-1 text-center">${fmt(totalLiquidites)}</p>
        </div>

        <!-- Investissements -->
        <div id="ptf-card-inv" class="card-dark rounded-xl sm:rounded-2xl p-2 sm:p-3">
          <div class="flex items-center gap-1.5 sm:gap-2 mb-1 sm:mb-2">
            <div class="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-accent-amber/15 flex items-center justify-center flex-shrink-0">
              <svg class="w-2.5 h-2.5 sm:w-3 sm:h-3 text-accent-amber" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/>
              </svg>
            </div>
            <p class="text-[10px] sm:text-sm text-gray-500 uppercase tracking-wider font-bold">Invest.</p>
          </div>
          <p class="text-base sm:text-xl font-bold text-accent-amber mb-1 text-center">${fmt(totalPlac)}</p>
        </div>

        <!-- Immobilier (compact, includes details) -->
        <div id="ptf-card-immo" class="card-dark rounded-xl sm:rounded-2xl p-2 sm:p-3"${!inclImmo ? ' data-hors-total="1" style="opacity:.72"' : ''}>
          <div class="flex items-center gap-1 sm:gap-2 mb-1">
            <div class="w-4 h-4 sm:w-5 sm:h-5 rounded-lg bg-rose-700/15 flex items-center justify-center flex-shrink-0">
              <svg class="w-2 h-2 sm:w-2.5 sm:h-2.5 text-accent-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/>
              </svg>
            </div>
            <p class="text-[9px] sm:text-xs text-gray-500 uppercase tracking-wider font-bold">Immo.${!inclImmo ? ' ' + tagHorsTotal : ''}</p>
          </div>
          <p class="text-sm sm:text-lg font-bold text-accent-blue mb-1 text-center">${fmt(totalImmo)}</p>
          <div class="hidden sm:block space-y-1 mt-1 border-t border-dark-400/20 pt-1">
            ${immobilier.length > 0 ? immobilier.map(i => `
            <div class="flex items-center justify-center gap-1.5">
                <div class="w-1 h-1 rounded-full bg-rose-400/50 flex-shrink-0"></div>
                <span class="text-[9px] text-gray-400">${i.nom}</span>
            </div>`).join('') : '<p class="text-[9px] text-gray-600">Aucun bien</p>'}
          </div>
        </div>
      </div>

      <!-- SVG Level 2 → 3 -->
      <div class="hidden lg:grid lg:grid-cols-[4fr_6fr_2fr] gap-3">

        <!-- Left branch: Liquidités → Comptes Courants + Épargne → détails -->
        <div>
          <!-- SVG Liquidités → CC + Épargne -->
          <div id="ptf-svg-L2L" class="hidden lg:block" style="height:35px;">
            <svg id="ptf-svg-L2L-svg" class="w-full" style="height:35px;" fill="none">
              <defs>
                <filter id="glow-indigo2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="3"/></filter>
              </defs>
            </svg>
          </div>
          <!-- Ligne 2 : Comptes Courants + Épargne -->
          <div id="ptf-L3L" class="grid grid-cols-2 gap-2">
            <div id="ptf-card-cc" class="card-dark rounded-xl p-3">
              <div class="flex items-center gap-1.5 mb-1">
                <svg class="w-3 h-3 text-accent-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/></svg>
                <p class="text-[10px] text-gray-500 uppercase tracking-wider font-bold">Comptes courants</p>
              </div>
              <p class="text-base font-bold text-accent-blue text-center">${fmt(totalCC)}</p>
            </div>
            <div id="ptf-card-ep" class="card-dark rounded-xl p-3"${!inclEpargne ? ' data-hors-total="1" style="opacity:.72"' : ''}>
              <div class="flex items-center gap-1.5 mb-1">
                <svg class="w-3 h-3 text-accent-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"/></svg>
                <p class="text-[10px] text-gray-500 uppercase tracking-wider font-bold">Épargne${!inclEpargne ? ' ' + tagHorsTotal : ''}</p>
              </div>
              <p class="text-base font-bold text-accent-blue text-center">${fmt(totalEpargne)}</p>
            </div>
          </div>
          <!-- SVG CC → CIC + TR  |  Épargne → comptes épargne -->
          <div class="grid grid-cols-2 gap-2">
            <div id="ptf-svg-L3LL" class="hidden lg:block" style="height:30px;">
              <svg id="ptf-svg-L3LL-svg" class="w-full" style="height:30px;" fill="none">
                <defs><filter id="glow-indigo3a" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="3"/></filter></defs>
              </svg>
            </div>
            <div id="ptf-svg-L3LR" class="hidden lg:block" style="height:30px;">
              <svg id="ptf-svg-L3LR-svg" class="w-full" style="height:30px;" fill="none">
                <defs><filter id="glow-indigo3b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="3"/></filter></defs>
              </svg>
            </div>
          </div>
          <!-- Ligne 3 : CIC + TR | comptes épargne -->
          <div class="grid grid-cols-2 gap-2">
            <!-- Sous Comptes Courants -->
            <div class="grid grid-cols-${Math.min(bankCards.length, 2)} sm:grid-cols-${bankCards.length > 3 ? '3' : bankCards.length} gap-1">
              ${bankCards.map((b, i) => `
              <div id="ptf-card-bank-${i}" class="card-dark rounded-xl p-1.5 overflow-hidden">
                <p class="text-[9px] text-gray-500 uppercase tracking-wider mb-0.5 font-semibold truncate">${b.label}</p>
                <p class="ptf-montant text-xs font-bold text-accent-blue text-center whitespace-nowrap">${fmt(b.solde)}</p>
              </div>`).join('')}
            </div>
            <!-- Sous Épargne -->
            <div class="grid grid-cols-${epargne.length > 2 ? '3' : epargne.length || 1} gap-1.5">
              ${epargne.length > 0 ? epargne.map((e, idx) => `
              <div id="ptf-card-ep-${idx}" class="card-dark rounded-xl p-1.5 min-w-0">
                <p class="text-[9px] text-gray-500 uppercase tracking-wider mb-0.5 font-semibold truncate">${e.nom}</p>
                <p class="ptf-montant text-xs font-bold text-accent-blue text-center whitespace-nowrap">${fmt(Number(e.solde) || 0)}</p>
              </div>`).join('') : '<div class="card-dark rounded-xl p-2.5"><p class="text-[9px] text-gray-600">Aucun</p></div>'}
            </div>
          </div>
        </div>

        <!-- Center branch: Investissements → PEA + CTO + Crypto → sous-niveaux -->
        <div>
          <!-- SVG Investissements → enveloppes -->
          <div id="ptf-svg-L2C" class="hidden lg:block" style="height:35px;">
            <svg id="ptf-svg-L2C-svg" class="w-full" style="height:35px;" fill="none">
              <defs>
                <filter id="glow-amber2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="3"/></filter>
              </defs>
            </svg>
          </div>
          <!-- Ligne 2 investissements: enveloppes -->
          <div id="ptf-L3C" class="grid gap-1" style="grid-template-columns:repeat(${l2Envelopes.length || 1},minmax(min-content,1fr))">
            ${l2Envelopes.map(env => {
              const teinte = couleurEnveloppe(env.id === 'otherplac' ? 'Autre' : env.id);
              const anPEE = env.id === 'pee' && !(env.total > 0) ? peePlac.flatMap(p => p.peeContributions || []).filter(c => Number(c.montant) > 0).map(c => Number(c.year)).sort((x, y) => x - y)[0] : null;
              const part = env.id === 'enfants' ? (inclEnfants ? '' : 'hors total') : anPEE ? `dès ${anPEE}` : (totalPlac > 0 && env.total > 0 ? `${(env.total / totalPlac * 100).toLocaleString('fr-FR', { maximumFractionDigits: env.total / totalPlac < 0.1 ? 1 : 0 })}\u00a0%` : '');
              const partHtml = `<p class="text-[10px] text-gray-500 text-center whitespace-nowrap" style="min-height:15px"${env.id === 'enfants' ? '' : ' title="Part de tes investissements"'}>${part}</p>`;
              const envPlacMap = { cto: ctoPlac, crypto: cryptoPlac, av: avPlac, pee: peePlac, otherplac: otherPlac };
              if (env.id === 'enfants') return `
            <div id="ptf-card-enfants" class="card-dark rounded-xl p-2" style="border-top:3px solid ${teinte};${!inclEnfants ? 'opacity:.8' : ''}"${!inclEnfants ? ' data-hors-total="1"' : ''}>
              <div class="flex items-center justify-between mb-0.5">
                <p class="text-[9px] text-gray-500 uppercase tracking-wider font-semibold whitespace-nowrap">${env.label}</p>
              </div>
              <p class="ptf-montant text-sm font-bold text-center whitespace-nowrap text-gray-100">${fmt(env.total)}</p>
              ${partHtml}
            </div>`;
              return `
            <details id="ptf-card-${env.id}" class="card-dark rounded-xl p-2 group/env" style="border-top:3px solid ${teinte}" ${env.id === 'pea' ? 'open' : ''}>
              <summary class="cursor-pointer select-none" style="list-style:none">
                <div class="flex items-center justify-between mb-0.5">
                  <p class="text-[9px] text-gray-500 uppercase tracking-wider font-semibold whitespace-nowrap">${env.label}</p>
                  <svg class="w-2.5 h-2.5 text-gray-600 transition-transform group-open/env:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
                </div>
                <p class="ptf-montant text-sm font-bold text-center whitespace-nowrap text-gray-100">${fmt(env.total)}</p>
                ${partHtml}
              </summary>
              ${env.id !== 'pea' && envPlacMap[env.id] ? `<div class="space-y-1 mt-1">${placList(envPlacMap[env.id], 'bg-accent-amber/50')}</div>` : ''}
            </details>`;
            }).join('')}
          </div>
          ${(totalPEA > 0 && l3PEA.length > 0) || enfantsParEnfant.length > 0 ? `
          <!-- Ligne 3 partagée : sous-niveau PEA (gauche) + détail Enfants (droite) -->
          <div class="grid grid-cols-2 gap-1 items-start">
            <div>
              ${totalPEA > 0 && l3PEA.length > 0 ? `
              <div id="ptf-svg-L3C-pea" class="hidden lg:block" style="height:30px;">
                <svg id="ptf-svg-L3C-pea-svg" class="w-full" style="height:30px;" fill="none">
                  <defs><filter id="glow-amber3" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="3"/></filter></defs>
                </svg>
              </div>
              <div class="grid grid-cols-${l3PEA.length} gap-1">
                ${l3PEA.map(sub => `
                <details id="ptf-card-${sub.id}" class="card-dark rounded-xl p-2 group/sub">
                  <summary class="cursor-pointer select-none" style="list-style:none">
                    <div class="flex items-center justify-between mb-0.5">
                      <p class="text-[9px] text-gray-500 uppercase tracking-wider font-semibold">${sub.label}</p>
                      <svg class="w-2.5 h-2.5 text-gray-600 transition-transform group-open/sub:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
                    </div>
                    <p class="ptf-montant text-sm font-bold text-center whitespace-nowrap text-gray-100">${fmt(sub.total)}</p>
                  </summary>
                  <div class="space-y-1 mt-1">${placList(sub.items, 'bg-accent-amber/50')}</div>
                </details>`).join('')}
              </div>` : ''}
            </div>
            <div>
              ${enfantsParEnfant.length > 0 ? `
              <div id="ptf-svg-L3C-enf" class="hidden lg:block" style="height:30px;">
                <svg id="ptf-svg-L3C-enf-svg" class="w-full" style="height:30px;" fill="none">
                  <defs><filter id="glow-amber4" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="3"/></filter></defs>
                </svg>
              </div>
              <div class="grid grid-cols-${enfantsParEnfant.length} gap-1">
                ${enfantsParEnfant.map((e, i) => `
                <div id="ptf-card-enf-${i}" class="card-dark rounded-xl p-2">
                  <div class="flex items-center justify-between flex-wrap gap-x-2 mb-1">
                    <p class="text-[9px] text-gray-500 uppercase tracking-wider font-semibold">${e.prenom}</p>
                    <p class="text-sm font-bold whitespace-nowrap ml-auto text-gray-100">${fmt(e.total)}</p>
                  </div>
                  <div class="space-y-1 border-t border-dark-400/20 pt-1">
                    ${e.lignes.map(d => `
                    <div class="flex items-center justify-between">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <div class="w-1 h-1 rounded-full flex-shrink-0" style="background:#947A3655"></div>
                        <span class="text-[10px] text-gray-400 truncate">${d.nom}</span>
                      </div>
                      <span class="text-[10px] text-gray-300 font-medium flex-shrink-0 ml-2">${fmt(d.montant)}</span>
                    </div>`).join('')}
                  </div>
                  ${e.dcaCumul.length > 0 ? `
                  <div class="space-y-1 border-t border-dark-400/20 mt-1 pt-1">
                    <p class="text-[9px] text-gray-600 uppercase tracking-wider">DCA cumulé</p>
                    ${e.dcaCumul.map(d => `
                    <div class="flex items-center justify-between">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <div class="w-1 h-1 rounded-full flex-shrink-0" style="background:#947A3655"></div>
                        <span class="text-[10px] text-gray-400 truncate">${d.nom}</span>
                      </div>
                      <span class="text-[10px] font-medium flex-shrink-0 ml-2" style="color:#947A36">${fmt(d.cumul)}</span>
                    </div>`).join('')}
                  </div>` : ''}
                </div>`).join('')}
              </div>` : ''}
            </div>
          </div>` : ''}
        </div>

        <!-- Right: empty spacer for Immobilier (no sub-level) -->
        <div></div>

      </div>

      <!-- MOBILE DETAIL VIEW — replaces the tree structure on small screens -->
      <div class="lg:hidden space-y-2 mt-3">

        <!-- Liquidités detail -->
        <details class="card-dark rounded-xl overflow-hidden group/mob">
          <summary class="flex items-center justify-between px-3 py-2.5 cursor-pointer select-none" style="list-style:none">
            <div class="flex items-center gap-2">
              <div class="w-5 h-5 rounded-lg bg-indigo-500/15 flex items-center justify-center">
                <svg class="w-2.5 h-2.5 text-accent-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/></svg>
              </div>
              <span class="text-xs font-bold text-gray-400 uppercase tracking-wider">Liquidités</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-sm font-bold text-accent-blue">${fmt(totalLiquidites)}</span>
              <svg class="w-3 h-3 text-gray-600 transition-transform group-open/mob:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
            </div>
          </summary>
          <div class="px-3 pb-3 space-y-2">
            <div class="flex items-center justify-between text-xs text-gray-500 border-b border-dark-400/20 pb-1.5">
              <span>Comptes courants</span>
              <span class="text-accent-blue font-medium">${fmt(totalCC)}</span>
            </div>
            ${bankCards.map(b => `
            <div class="flex items-center justify-between pl-3">
              <span class="text-[10px] text-gray-500">${b.label}</span>
              <span class="text-[10px] text-gray-300 font-medium">${fmt(b.solde)}</span>
            </div>`).join('')}
            <div class="flex items-center justify-between text-xs text-gray-500 border-t border-dark-400/20 pt-1.5">
              <span>Épargne</span>
              <span class="text-accent-blue font-medium">${fmt(totalEpargne)}</span>
            </div>
            ${epargne.map(e => `
            <div class="flex items-center justify-between pl-3">
              <span class="text-[10px] text-gray-500">${e.nom}</span>
              <span class="text-[10px] text-gray-300 font-medium">${fmt(Number(e.solde) || 0)}</span>
            </div>`).join('')}
          </div>
        </details>

        <!-- Investissements detail -->
        <details class="card-dark rounded-xl overflow-hidden group/inv">
          <summary class="flex items-center justify-between px-3 py-2.5 cursor-pointer select-none" style="list-style:none">
            <div class="flex items-center gap-2">
              <div class="w-5 h-5 rounded-lg bg-accent-amber/15 flex items-center justify-center">
                <svg class="w-2.5 h-2.5 text-accent-amber" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/></svg>
              </div>
              <span class="text-xs font-bold text-gray-400 uppercase tracking-wider">Investissements</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-sm font-bold text-accent-amber">${fmt(totalPlac)}</span>
              <svg class="w-3 h-3 text-gray-600 transition-transform group-open/inv:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
            </div>
          </summary>
          <div class="px-3 pb-3 space-y-1.5">
            ${l2Envelopes.map(env => {
              const envPlacMap = { pea: peaPlac, cto: ctoPlac, crypto: cryptoPlac, av: avPlac, pee: peePlac, otherplac: otherPlac };
              const items = env.id === 'pea' ? [...peaActions, ...peaETF, ...peaOther] : (envPlacMap[env.id] || []);
              return `
            <div class="border-b border-dark-400/15 pb-1.5">
              <div class="flex items-center justify-between text-xs">
                <span class="text-gray-500 font-medium">${env.label}</span>
                <span class="text-accent-amber font-bold">${fmt(env.total)}${env.isMonthly ? '<span class="text-[9px] text-gray-500 font-normal">/mois</span>' : ''}</span>
              </div>
              ${env.id === 'enfants' ? enfantsParEnfant.map(e => `
              <div class="flex items-center justify-between pl-3 mt-0.5">
                <span class="text-[10px] text-gray-400 font-semibold">${e.prenom}</span>
                <span class="text-[10px] font-semibold" style="color:#947A36">${fmt(e.total)}</span>
              </div>
              ${e.lignes.map(d => `
              <div class="flex items-center justify-between pl-6 mt-0.5">
                <span class="text-[10px] text-gray-500 truncate mr-2">${d.nom}</span>
                <span class="text-[10px] text-gray-300 font-medium flex-shrink-0">${fmt(d.montant)}</span>
              </div>`).join('')}
              ${e.dcaCumul.map(d => `
              <div class="flex items-center justify-between pl-6 mt-0.5">
                <span class="text-[10px] text-gray-500 truncate mr-2">${d.nom} <span class="text-[9px] text-gray-600">(DCA cumulé)</span></span>
                <span class="text-[10px] font-medium flex-shrink-0" style="color:#947A36">${fmt(d.cumul)}</span>
              </div>`).join('')}`).join('') : items.length > 0 ? items.map(p => `
              <div class="flex items-center justify-between pl-3 mt-0.5">
                <span class="text-[10px] text-gray-500 truncate mr-2">${p.nom}</span>
                <span class="text-[10px] text-gray-300 font-medium flex-shrink-0">${fmt(Number(p.valeur) || Number(p.apport) || 0)}</span>
              </div>`).join('') : ''}
            </div>`;
            }).join('')}
          </div>
        </details>

        <!-- Immobilier detail (only if items) -->
        ${immobilier.length > 0 ? `
        <details class="card-dark rounded-xl overflow-hidden group/imm">
          <summary class="flex items-center justify-between px-3 py-2.5 cursor-pointer select-none" style="list-style:none">
            <div class="flex items-center gap-2">
              <div class="w-5 h-5 rounded-lg bg-rose-700/15 flex items-center justify-center">
                <svg class="w-2.5 h-2.5 text-accent-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/></svg>
              </div>
              <span class="text-xs font-bold text-gray-400 uppercase tracking-wider">Immobilier</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-sm font-bold text-accent-blue">${fmt(totalImmo)}</span>
              <svg class="w-3 h-3 text-gray-600 transition-transform group-open/imm:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
            </div>
          </summary>
          <div class="px-3 pb-3 space-y-1">
            ${immobilier.map(i => `
            <div class="flex items-center justify-between">
              <span class="text-[10px] text-gray-500">${i.nom}</span>
              <span class="text-[10px] text-gray-300 font-medium">${fmt(Number(i.valeurActuelle) || 0)}</span>
            </div>`).join('')}
          </div>
        </details>` : ''}

        ${totalDette > 0 ? `
        <!-- Dettes -->
        <div class="card-dark rounded-xl px-3 py-2.5 flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-5 h-5 rounded-lg bg-red-500/15 flex items-center justify-center">
              <svg class="w-2.5 h-2.5 text-accent-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5"/></svg>
            </div>
            <span class="text-xs font-bold text-gray-400 uppercase tracking-wider">Dettes</span>
          </div>
          <span class="text-sm font-bold text-red-400">−${fmt(totalDette)}</span>
        </div>` : ''}
      </div>

    </div>
  `;
}

function drawConnectors(svgId, wrapId, cardIds, colors, filterIds, sourceId) {
  const svg = document.getElementById(svgId);
  const wrap = document.getElementById(wrapId);
  if (!svg || !wrap) return;

  const cards = cardIds.map(id => document.getElementById(id)).filter(Boolean);
  if (cards.length === 0) return;

  const wrapRect = wrap.getBoundingClientRect();
  const w = wrapRect.width;
  if (w <= 0) return;
  const h = parseInt(svg.style.height) || 40;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

  let mid = w / 2;
  if (sourceId) {
    const srcEl = document.getElementById(sourceId);
    if (srcEl) {
      const srcRect = srcEl.getBoundingClientRect();
      mid = srcRect.left + srcRect.width / 2 - wrapRect.left;
    }
  }
  const centers = cards.map(card => {
    const r = card.getBoundingClientRect();
    return r.left + r.width / 2 - wrapRect.left;
  });

  svg.querySelectorAll('path, circle').forEach(el => el.remove());

  centers.forEach((cx, i) => {
    const color = colors[i % colors.length];
    const filter = filterIds[i % filterIds.length];
    const d = `M ${mid} 0 C ${mid} ${h * 0.55}, ${cx} ${h * 0.55}, ${cx} ${h}`;


    // Line — pointillee si la carte cible est hors total (coche decochee)
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d', d);
    line.setAttribute('stroke', color);
    line.setAttribute('stroke-width', '1');
    line.setAttribute('fill', 'none');
    line.setAttribute('opacity', '0.45');
    if (cards[i] && cards[i].dataset && cards[i].dataset.horsTotal) line.setAttribute('stroke-dasharray', '3,4');
    svg.appendChild(line);

  });

}

// Straight vertical connector (single child)
function drawStraightConnector(svgId, wrapId, cardId, color, filterId) {
  const svg = document.getElementById(svgId);
  const wrap = document.getElementById(wrapId);
  const card = document.getElementById(cardId);
  if (!svg || !wrap || !card) return;

  const wrapRect = wrap.getBoundingClientRect();
  const w = wrapRect.width;
  if (w <= 0) return;
  const h = parseInt(svg.style.height) || 35;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

  const mid = w / 2;
  const cardRect = card.getBoundingClientRect();
  const cx = cardRect.left + cardRect.width / 2 - wrapRect.left;

  svg.querySelectorAll('path, circle, line').forEach(el => el.remove());

  const d = `M ${mid} 0 C ${mid} ${h * 0.55}, ${cx} ${h * 0.55}, ${cx} ${h}`;



  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  line.setAttribute('d', d);
  line.setAttribute('stroke', color);
  line.setAttribute('stroke-width', '1');
  line.setAttribute('fill', 'none');
  line.setAttribute('opacity', '0.45');
  svg.appendChild(line);

}

// Un montant ne dépasse jamais de sa carte : on le réduit d'abord un peu,
// puis on retire les centimes si ça ne suffit pas (ils restent au survol).
function ajusterMontants() {
  // Enveloppes : chaque carte prend la place de son montant ; si l'ensemble ne
  // tient plus sur la ligne, retour à des largeurs égales
  const rangee = document.getElementById('ptf-L3C');
  if (rangee) {
    const n = rangee.children.length || 1;
    rangee.style.gridTemplateColumns = `repeat(${n},minmax(min-content,1fr))`;
    if (rangee.scrollWidth > rangee.clientWidth + 1) rangee.style.gridTemplateColumns = `repeat(${n},minmax(0,1fr))`;
  }
  document.querySelectorAll('.ptf-montant').forEach(el => {
    if (!el.clientWidth) return;
    if (el.dataset.plein) el.textContent = el.dataset.plein;
    el.style.fontSize = '';
    let t = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth && t > 11) { t -= 0.5; el.style.fontSize = t + 'px'; }
    if (el.scrollWidth > el.clientWidth) {
      el.dataset.plein = el.textContent; el.title = el.textContent;
      el.textContent = el.textContent.replace(/,\d{2}/, '');
    }
  });
}

export function mount() {
  function drawAll() {
    ajusterMontants();
    // Level 1 → 2: Patrimoine → Liquidités + Investissements + Immobilier
    drawConnectors('ptf-svg-L1-svg', 'ptf-svg-L1',
      ['ptf-card-liq', 'ptf-card-inv', 'ptf-card-immo'],
      ['#555E6B', '#555E6B', '#555E6B'],
      ['glow-indigo', 'glow-amber', 'glow-brown']
    );

    // Level 2 → 3 Left: Liquidités → Comptes Courants + Épargne
    drawConnectors('ptf-svg-L2L-svg', 'ptf-svg-L2L',
      ['ptf-card-cc', 'ptf-card-ep'],
      ['#555E6B', '#555E6B'],
      ['glow-indigo2', 'glow-indigo2']
    );

    // Level 3 → 4 Left-Left: Comptes Courants → bank cards (dynamic)
    const bankCardIds = [...document.querySelectorAll('[id^="ptf-card-bank-"]')].map(el => el.id);
    drawConnectors('ptf-svg-L3LL-svg', 'ptf-svg-L3LL',
      bankCardIds,
      bankCardIds.map(() => '#555E6B'),
      bankCardIds.map(() => 'glow-indigo3a')
    );

    // Level 3 → 4 Left-Right: Épargne → individual savings accounts
    const epCards = [...document.querySelectorAll('[id^="ptf-card-ep-"]')].map(el => el.id);
    if (epCards.length > 0) {
      drawConnectors('ptf-svg-L3LR-svg', 'ptf-svg-L3LR',
        epCards,
        epCards.map(() => '#555E6B'),
        epCards.map(() => 'glow-indigo3b')
      );
    }

    // Level 2 → 3 Center: Investissements → enveloppes (dynamic)
    const envCards = [...document.querySelectorAll('#ptf-L3C > [id^="ptf-card-"]')].map(el => el.id);
    if (envCards.length > 0) {
      drawConnectors('ptf-svg-L2C-svg', 'ptf-svg-L2C',
        envCards,
        envCards.map(() => '#555E6B'),
        envCards.map(() => 'glow-purple2')
      );
    }

    // Level 3 → 4 Center: PEA → Actions + ETF (dynamic)
    const peaSubCards = [...document.querySelectorAll('[id^="ptf-card-pea-"]')].map(el => el.id);
    if (peaSubCards.length > 0) {
      drawConnectors('ptf-svg-L3C-pea-svg', 'ptf-svg-L3C-pea',
        peaSubCards,
        peaSubCards.map(() => '#555E6B'),
        peaSubCards.map(() => 'glow-purple3'),
        'ptf-card-pea'
      );
    }

    // Level 3 → 4 Center: Enfants → une carte par enfant (dynamic)
    const enfSubCards = [...document.querySelectorAll('[id^="ptf-card-enf-"]')].map(el => el.id);
    if (enfSubCards.length > 0) {
      drawConnectors('ptf-svg-L3C-enf-svg', 'ptf-svg-L3C-enf',
        enfSubCards,
        enfSubCards.map(() => '#555E6B'),
        enfSubCards.map(() => 'glow-amber4'),
        'ptf-card-enfants'
      );
    }

    // Immobilier has no sub-level — details are inline
  }

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      drawAll();
    });
  });
  window.addEventListener('resize', drawAll);
}
