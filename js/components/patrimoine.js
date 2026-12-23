// Patrimoine — fusion de Portefeuille + Répartition en 4 chapitres :
// 1. Ce que je possède (net, allocation, inventaire par classe)
// 2. Ce que j'investis chaque mois (DCA)
// 3. Où ça va (curseur année, évolution, répartition projetée, score)
// 4. Détail par placement (l'unique table, éditable)
// Les anciennes pages (portefeuille-live.js, repartition.js) restent dans le
// code, non branchées — retour arrière possible (base : commit d6030db).
import { ageFinAnneeDepuis, formatCurrency, formatPercent, computeProjection, getPlacementGroupKey, getDcaForYear, confirmModal } from '../utils.js?v=20261223a';
import { createChart, ASSET_COLORS, legendStrikethroughPlugin } from '../charts/chart-config.js';
import { couleurEnveloppe } from '../charts/enveloppes.js?v=20261223a';
import { fmtAxeEuro } from '../charts/eventail.js?v=20261223a';
import { openAddPlacementModal, openEditPlacementModal } from './placement-form.js?v=20261223a';
// L'organigramme hierarchique (cartes + connecteurs) de l'ancien Portefeuille,
// reutilise tel quel comme inventaire du chapitre « Ce que je possede »
import * as Organigramme from './portefeuille-live.js?v=20261223a';

const DEFAULT_GROUP = { color: '#3A567A', bg: 'bg-blue-500/10', text: 'text-accent-blue' };
function getGroupStyle(gk) { return ASSET_COLORS[gk] || DEFAULT_GROUP; }

// Couleurs des segments de la barre d'allocation (palette Horizon)
// Même teinte que partout ailleurs dans l'app (charts/enveloppes.js)
const SEG_COLORS = Object.fromEntries(['Comptes', 'Épargne', 'PEA', 'Ass. vie', 'PEE', 'CTO', 'Crypto', 'Enfants', 'Autres', 'Immobilier'].map(n => [n, couleurEnveloppe(n)]));

const PREFS_KEY = 'patrimoine-slv-prefs-patrimoine';
function lirePrefs() {
  try { return { immo: false, epargne: true, enfants: false, enfantsInv: false, ...(JSON.parse(localStorage.getItem(PREFS_KEY)) || {}) }; }
  catch (e) { return { immo: false, epargne: true, enfants: false, enfantsInv: false }; }
}
function ecrirePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch (e) { /* no-op */ } }

function normEnv(p) {
  const e = (p.enveloppe || '').toUpperCase();
  if (e.startsWith('PEA')) return 'PEA';
  if (e === 'AV') return 'Ass. vie';
  if (e === 'PEE') return 'PEE';
  if (e.startsWith('CTO')) return 'CTO';
  if (e === 'CRYPTO' || (p.categorie || '') === 'Crypto') return 'Crypto';
  return 'Autres';
}
const valPlac = (p) => Number(p.valeur) || Number(p.apport) || 0;

// ---------- donnees du jour (chapitre 1) ----------
function donneesJour(store) {
  const bankNames = store.getBankNames();
  const liveSoldes = store.computeLiveSoldes();
  const comptes = store.get('actifs.comptesCourants') || [];
  const soldeDe = (id) => {
    if (id === 'cc-cic') return liveSoldes.cic;
    if (id === 'cc-trade') return liveSoldes.tr;
    const x = id.replace('cc-', '');
    if (liveSoldes[x] !== undefined) return liveSoldes[x];
    return Number(comptes.find(c => c.id === id)?.solde) || 0;
  };
  const banques = [
    { label: bankNames.secondary, solde: soldeDe('cc-trade') },
    { label: bankNames.primary, solde: soldeDe('cc-cic') },
    ...(bankNames.extra || []).map(b => ({ label: b.name, solde: soldeDe('cc-' + b.id) })),
  ];
  const totalCC = banques.reduce((s, b) => s + b.solde, 0);
  const epargne = store.get('actifs.epargne') || [];
  const totalEpargne = epargne.reduce((s, e) => s + (Number(e.solde) || 0), 0);

  // Performance fait foi : chaque enveloppe suivie dans Performance affiche
  // SES lignes au dernier cours, et rien d'autre ; une enveloppe sans suivi
  // garde les saisies (repli). Affichage seulement, saisies jamais réécrites.
  const placements = Organigramme.placementsSelonPerformance(store, store.get('actifs.placements') || []);
  const parEnv = {};
  for (const p of placements) {
    const env = normEnv(p);
    (parEnv[env] = parEnv[env] || []).push(p);
  }
  const totalEnv = (env) => (parEnv[env] || []).reduce((s, p) => s + valPlac(p), 0);
  const totalPlac = placements.reduce((s, p) => s + valPlac(p), 0);
  const totalApports = placements.reduce((s, p) => s + (Number(p.apport) || 0), 0);

  const immobilier = store.get('actifs.immobilier') || [];
  const totalImmo = immobilier.reduce((s, i) => s + (Number(i.valeurActuelle) || 0), 0);
  const emprunts = store.get('passifs.emprunts') || [];
  const totalDette = emprunts.reduce((s, e) => s + (Number(e.capitalRestant) || 0), 0);

  // Enfants : livrets + placements saisis dans donationConfig, + DCA cumules
  const enfantsCfg = (store.get('donationConfig') || {}).enfants || [];
  const archives = store.get('archiveDepenses') || [];
  const now = new Date();
  const moisCle = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const cumulDcaEnfant = (prenom) => {
    const isInvest = (nom) => /(dca|cto|pea|etf|crypto|bourse|invest)/i.test(nom || '') && !/(livret|abo)/i.test(nom || '');
    const matches = (nom) => (nom || '').toLowerCase().includes(prenom.toLowerCase()) && isInvest(nom);
    const lignes = {};
    const add = (nom, m) => { lignes[nom] = (lignes[nom] || 0) + (Number(m) || 0); };
    for (const a of archives) {
      const conf = a.trRecurringConfirmed || {};
      for (const d of (a.dcaTR || [])) if (matches(d.nom) && (conf.expenses || []).includes(d.id)) add(d.nom, d.montant);
      for (const d of (a.depMensuelles || [])) if (matches(d.nom) && (a.cochees || []).includes(d.id)) add(d.nom, d.montant);
    }
    if (!archives.some(a => a.mois === moisCle)) {
      const confNow = (store.get('trRecurringConfirmed') || {})[moisCle] || {};
      const cochNow = (store.get('cicMensuellesCochees') || {})[moisCle] || [];
      for (const d of (store.get('dcaMensuelsTR') || [])) if (matches(d.nom) && (confNow.expenses || []).includes(d.id)) add(d.nom, d.montant);
      for (const d of (store.get('depensesMensuellesCIC') || [])) if (matches(d.nom) && cochNow.includes(d.id)) add(d.nom, d.montant);
    }
    return Object.entries(lignes).map(([nom, cumul]) => ({ nom, cumul }));
  };
  const enfants = enfantsCfg.map(e => {
    const prenom = (e.prenom || '').trim() || 'Enfant';
    // Valeurs saisies remplacees A L'AFFICHAGE par le dernier cours quand une
    // ligne Performance du meme enfant porte le meme nom (saisie jamais reecrite)
    const lignes = Organigramme.appliquerValoLiveEnfant(store, prenom, [
      ...(e.livrets || []).map(l => ({ nom: l.nom || 'Livret', montant: Number(l.montant) || 0 })),
      ...(e.placements || []).map(pl => ({ nom: pl.nom || pl.type || 'Placement', montant: valPlac(pl) })),
    ]).filter(d => d.montant > 0);
    const aLigneLive = (store.get('perfLive')?.lignes || []).some(l => ((l.titulaire || '').trim()) === prenom);
    const dcaCumul = (prenom !== 'Enfant' && !aLigneLive) ? cumulDcaEnfant(prenom) : [];
    return { prenom, lignes, dcaCumul, total: lignes.reduce((s, d) => s + d.montant, 0) };
  }).filter(e => e.lignes.length > 0 || e.dcaCumul.length > 0);
  const totalEnfants = enfants.reduce((s, e) => s + e.total, 0);

  const totalActifs = totalCC + totalEpargne + totalPlac + totalEnfants + totalImmo;
  return {
    banques, totalCC, epargne, totalEpargne,
    placements, parEnv, totalEnv, totalPlac, totalApports,
    immobilier, totalImmo, emprunts, totalDette,
    enfants, totalEnfants, totalActifs, patrimoineNet: totalActifs - totalDette,
  };
}

// ---------- barre d'allocation ----------
function segments(d, prefs) {
  const seg = [];
  if (d.totalCC > 0) seg.push(['Comptes', d.totalCC]);
  if (prefs.epargne && d.totalEpargne > 0) seg.push(['Épargne', d.totalEpargne]);
  for (const env of ['PEA', 'Ass. vie', 'PEE', 'CTO', 'Crypto', 'Autres']) {
    const t = d.totalEnv(env);
    if (t > 0) seg.push([env, t]);
  }
  if (prefs.enfants && d.totalEnfants > 0) seg.push(['Enfants', d.totalEnfants]);
  if (prefs.immo && d.totalImmo > 0) seg.push(['Immobilier', d.totalImmo]);
  const total = seg.reduce((s, [, v]) => s + v, 0);
  return { seg, total };
}

function barreHtml(d, prefs) {
  const { seg, total } = segments(d, prefs);
  if (!total) return '<p class="text-xs text-gray-600 px-6 pb-4">Aucun actif saisi pour l\'instant.</p>';
  const barre = seg.map(([nom, v]) => `<div style="width:${(v / total * 100).toFixed(2)}%;background:${SEG_COLORS[nom]}" title="${nom}"></div>`).join('');
  const legende = seg.map(([nom, v]) => `
    <span class="inline-flex items-center gap-1.5 text-[11px] text-gray-400 tabular-nums">
      <span class="w-2 h-2 rounded-sm flex-shrink-0" style="background:${SEG_COLORS[nom]}"></span>${nom} ${formatCurrency(v)} · ${Math.round(v / total * 100)} %
    </span>`).join('');
  return `
    <div class="flex h-6 rounded-lg overflow-hidden mx-5 sm:mx-6 mt-3">${barre}</div>
    <div class="flex flex-wrap gap-x-4 gap-y-1.5 mx-5 sm:mx-6 mt-2.5 mb-4">${legende}</div>`;
}

// ---------- chapitre 1 : html ----------
// lien: 'milieu' (filet vertical continu + coude) ou 'fin' (dernier enfant,
// le filet s'arrete au coude) — les liens hierarchiques de l'ancien arbre.
function sRow(label, val, { chef = false, couleur = '', lien = '' } = {}) {
  const lienCls = lien ? ` pat-lien${lien === 'fin' ? ' pat-lien-fin' : ''}` : '';
  return `
    <div class="flex items-center justify-between py-1 text-xs${lienCls} ${chef ? 'font-semibold text-gray-200 border-b border-dark-400/25 mt-1' : ''}">
      <span class="${chef ? '' : (lien ? 'text-gray-500' : 'pl-4 text-gray-500')}">${label}</span>
      <span class="font-semibold tabular-nums ${couleur || (chef ? 'text-gray-200' : 'text-gray-300')}">${formatCurrency(val)}</span>
    </div>`;
}

// Applique les flags de lien a une liste d'enfants (dernier = coude final)
function avecLiens(items, rendu) {
  return items.map((x, i) => rendu(x, i === items.length - 1 ? 'fin' : 'milieu')).join('');
}

function classeCarte(id, icone, iconeBg, nom, total, corpsHtml, { ouvert = false, sousTitre = '', couleurTotal = 'text-gray-100' } = {}) {
  return `
    <details class="card-dark rounded-2xl overflow-hidden group/cl" ${ouvert ? 'open' : ''} id="cl-${id}">
      <summary class="flex items-center justify-between px-4 sm:px-5 py-3 cursor-pointer select-none" style="list-style:none">
        <div class="flex items-center gap-3">
          <div class="w-7 h-7 rounded-lg flex items-center justify-center text-sm" style="background:${iconeBg}">${icone}</div>
          <div>
            <span class="text-[13px] font-bold text-gray-100">${nom}</span>
            ${sousTitre ? `<div class="text-[10px] text-gray-500 tabular-nums">${sousTitre}</div>` : ''}
          </div>
        </div>
        <div class="flex items-center gap-2.5">
          <span class="text-[15px] font-bold tabular-nums ${couleurTotal}">${formatCurrency(total)}</span>
          <svg class="w-3 h-3 text-gray-600 transition-transform group-open/cl:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
        </div>
      </summary>
      <div class="border-t border-dark-400/25 px-4 sm:px-5 py-2.5" style="background:rgba(240,238,233,.45)">${corpsHtml}</div>
    </details>`;
}

function chapitre1Html(store, d, prefs) {
  const gains = d.totalApports > 0 ? d.totalPlac - d.totalApports : null;
  const corpsLiq = `
    ${sRow('Comptes courants', d.totalCC, { chef: true })}
    ${avecLiens(d.banques, (b, lien) => sRow(b.label, b.solde, { lien }))}
    ${d.totalEpargne > 0 || (d.epargne || []).length ? sRow('Épargne', d.totalEpargne, { chef: true }) : ''}
    ${avecLiens(d.epargne || [], (e, lien) => sRow(e.nom, Number(e.solde) || 0, { lien }))}`;

  const ordreEnv = ['PEA', 'Ass. vie', 'PEE', 'CTO', 'Crypto', 'Autres'];
  const corpsInv = ordreEnv.filter(env => (d.parEnv[env] || []).length).map(env => `
    ${sRow(env, d.totalEnv(env), { chef: true })}
    ${avecLiens((d.parEnv[env] || []).slice().sort((a, b) => valPlac(b) - valPlac(a)), (p, lien) => sRow(p.nom || 'Placement', valPlac(p), { lien }))}
  `).join('') + (d.enfants.length ? `
    <label class="flex items-center gap-2 pt-2 pb-1 mt-1 text-[11px] text-gray-400 cursor-pointer border-t border-dark-400/25">
      <input type="checkbox" id="pat-coche-enfants" ${prefs.enfantsInv ? 'checked' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900">
      Inclure les enfants <span class="tabular-nums" style="color:#947A36">(${formatCurrency(d.totalEnfants)})</span>
    </label>` : '') + (d.enfants.length && prefs.enfantsInv ? `
    ${sRow(`Enfants (${d.enfants.length})`, d.totalEnfants, { chef: true, couleur: 'text-[#947A36]' })}
    ${d.enfants.map((e, i) => `
      <details class="py-0.5 pat-lien pat-lien-bloc${i === d.enfants.length - 1 ? ' pat-lien-fin' : ''}">
        <summary class="flex items-center justify-between cursor-pointer select-none text-xs" style="list-style:none">
          <span class="text-gray-400 font-medium">▸ ${e.prenom}</span>
          <span class="font-semibold tabular-nums" style="color:#947A36">${formatCurrency(e.total)}</span>
        </summary>
        <div class="pl-3 pb-1">
          ${avecLiens(e.lignes, (l, lien) => sRow(l.nom, l.montant, { lien }))}
          ${e.dcaCumul.length ? `<p class="text-[9px] text-gray-600 uppercase tracking-wider mt-1 pl-4">DCA cumulés</p>${avecLiens(e.dcaCumul, (l, lien) => sRow(l.nom, l.cumul, { couleur: 'text-[#947A36]', lien }))}` : ''}
        </div>
      </details>`).join('')}` : '');

  // (corpsLiq / corpsInv conserves pour un eventuel retour aux accordeons)
  void corpsLiq; void corpsInv; void gains;

  return `
    <div class="card-dark rounded-2xl overflow-hidden mb-3">
      <div class="flex items-start justify-between px-5 sm:px-6 pt-4 flex-wrap gap-3">
        <p class="text-[10px] text-gray-500 uppercase tracking-widest font-semibold">Répartition</p>
        <div class="flex items-center gap-4 text-[11px] text-gray-400">
          <label class="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="pat-coche-immo" ${prefs.immo ? 'checked' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900">Immobilier inclus</label>
          <label class="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="pat-coche-epargne" ${prefs.epargne ? 'checked' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900">Épargne incluse</label>
          <label class="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="pat-coche-enftot" ${prefs.enfants ? 'checked' : ''} class="w-3.5 h-3.5 rounded border-dark-400 bg-dark-900">Enfants inclus</label>
        </div>
      </div>
      <div id="pat-barre">${barreHtml(d, prefs)}</div>
    </div>
    <!-- L'organigramme hierarchique de l'ancien Portefeuille — il suit les
         coches ci-dessus (totaux et traits : pointille = hors total) -->
    <div id="pat-arbre">${Organigramme.render(store, prefs)}</div>
    ${(() => {
      const histo = store.get('histoPatrimoine') || [];
      if (!histo.length) return '';
      if (histo.length === 1) {
        return `<div class="card-dark rounded-2xl p-4 mt-3 text-[11.5px] text-gray-500">📈 <span class="font-semibold text-gray-300">Trajectoire réelle :</span> premier point enregistré (${histo[0].mois}, ${formatCurrency(histo[0].net)}) — la courbe se dessine dès ta prochaine clôture mensuelle.</div>`;
      }
      const dernier = histo[histo.length - 1];
      const premier = histo[0];
      const evol = dernier.net - premier.net;
      return `
      <div class="card-dark rounded-2xl p-4 sm:p-5 mt-3">
        <div class="flex items-baseline justify-between flex-wrap gap-2 mb-2">
          <p class="text-[10px] text-gray-500 uppercase tracking-widest font-semibold">📈 Trajectoire réelle — ton patrimoine net vécu, clôture après clôture</p>
          <p class="text-[11px] tabular-nums ${evol >= 0 ? 'text-accent-green' : 'text-red-400'} font-semibold">${evol >= 0 ? '▲ +' : '▼ −'}${formatCurrency(Math.abs(evol))} depuis ${premier.mois}</p>
        </div>
        <div class="relative" style="height:180px"><canvas id="pat-chart-reel"></canvas></div>
      </div>`;
    })()}`;
}

// ---------- chapitre 2 : DCA ----------
function chapitre2Html(store, d) {
  const annee = new Date().getFullYear();
  const parEnvDca = {};
  // Le DCA vit dans les FICHES saisies (c'est là qu'il s'édite, table en bas) —
  // pas dans les lignes Performance qui remplacent l'affichage des valeurs.
  // Les hausses programmées (dcaOverrides) pour l'an prochain s'affichent
  // en « dès janvier N+1 » sans gonfler le total du mois courant.
  for (const p of (store.get('actifs.placements') || [])) {
    const dca = getDcaForYear(p, annee);
    const dcaProchain = getDcaForYear(p, annee + 1);
    if (dca > 0 || dcaProchain > 0) {
      const env = normEnv(p);
      (parEnvDca[env] = parEnvDca[env] || { total: 0, aVenir: 0, noms: [] });
      parEnvDca[env].total += dca;
      if (dcaProchain > dca) parEnvDca[env].aVenir += dcaProchain - dca;
      parEnvDca[env].noms.push(p.nom || 'Placement');
    }
  }
  const enfantsCfg = (store.get('donationConfig') || {}).enfants || [];
  let dcaEnfants = 0;
  for (const e of enfantsCfg) for (const pl of (e.placements || [])) dcaEnfants += getDcaForYear(pl, annee);
  const totalDCA = Object.values(parEnvDca).reduce((s, g) => s + g.total, 0) + dcaEnfants;
  const totalAVenir = Object.values(parEnvDca).reduce((s, g) => s + g.aVenir, 0);

  if (totalDCA <= 0 && totalAVenir <= 0) return `<p class="text-xs text-gray-600 px-1">Aucun DCA mensuel saisi — les versements se règlent dans la table « Détail » en bas.</p>`;

  const cartes = [...Object.entries(parEnvDca).sort((a, b) => b[1].total - a[1].total).map(([env, g]) => `
    <div class="card-dark rounded-xl px-4 py-3" style="border-top:3px solid ${SEG_COLORS[env] || '#9AA0AA'}">
      <p class="text-[9.5px] uppercase tracking-widest font-bold text-gray-500">${env}</p>
      <p class="text-base font-bold text-gray-100 tabular-nums mt-0.5">${formatCurrency(g.total)}</p>
      ${g.aVenir > 0 ? `<p class="text-[10px] font-semibold tabular-nums" style="color:#947A36">+${formatCurrency(g.aVenir)} dès janv. ${annee + 1}</p>` : ''}
      <p class="text-[10px] text-gray-600 truncate">${g.noms.join(' · ')}</p>
    </div>`),
  ...(dcaEnfants > 0 ? [`
    <div class="card-dark rounded-xl px-4 py-3" style="border-top:3px solid ${SEG_COLORS.Enfants}">
      <p class="text-[9.5px] uppercase tracking-widest font-bold text-gray-500">Enfants</p>
      <p class="text-base font-bold text-gray-100 tabular-nums mt-0.5">${formatCurrency(dcaEnfants)}</p>
      <p class="text-[10px] text-gray-600">${enfantsCfg.length} enfant${enfantsCfg.length > 1 ? 's' : ''}</p>
    </div>`] : [])].join('');

  return `
    <div class="card-dark rounded-xl flex items-baseline gap-3 px-5 py-3 mb-2.5 flex-wrap">
      <span class="text-[10px] text-gray-500 uppercase tracking-widest font-semibold">DCA mensuel total</span>
      <span class="text-xl font-bold tabular-nums" style="color:#947A36">${formatCurrency(totalDCA)}</span>
      <span class="text-[11px] text-gray-500 tabular-nums">soit ${formatCurrency(totalDCA * 12)} par an</span>
      ${totalAVenir > 0 ? `<span class="text-[11px] font-semibold tabular-nums" style="color:#947A36">+${formatCurrency(totalAVenir)}/mois dès janvier ${annee + 1} → ${formatCurrency(totalDCA + totalAVenir)}</span>` : ''}
    </div>
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5">${cartes}</div>`;
}

// ---------- rendu ----------
export function render(store) {
  const d = donneesJour(store);
  const prefs = lirePrefs();
  const params = store.get('parametres') || {};
  const years = params.projectionYears || 30;
  const annee = new Date().getFullYear();

  return `
    <div class="space-y-5">
      <div class="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 class="text-2xl font-bold text-gray-100 flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
              <svg class="w-5 h-5 text-indigo-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z"/></svg>
            </div>
            Patrimoine
          </h2>
          <p class="text-gray-500 text-sm mt-1">Ce que tu possèdes, ce que tu investis, et où ça va</p>
        </div>
        <button id="pat-add-placement" class="px-4 py-2 btn-or rounded-xl text-sm font-medium">+ Ajouter un placement</button>
      </div>

      <div class="sticky top-2 z-20 flex gap-1.5 overflow-x-auto pb-0.5" id="pat-ancres">
        ${[['possede', 'Je possède'], ['investis', "J'investis"], ['futur', 'Où ça va'], ['detail', 'Détail']].map(([id, lbl], i) => `
          <button data-ancre="${id}" class="text-[11px] font-semibold px-3.5 py-1.5 rounded-full border transition whitespace-nowrap ${i === 0 ? 'pat-ancre-on' : ''}" style="${i === 0 ? 'background:#1F3A5F;color:#F7F1E8;border-color:#1F3A5F' : 'background:rgba(252,251,249,.92);color:#555E6B;border-color:rgba(173,170,161,.55)'}">${lbl}</button>`).join('')}
      </div>

      <section id="pat-possede">${chapitre1Html(store, d, prefs)}</section>

      <section id="pat-investis">
        <h3 class="font-bold text-gray-100 mb-2.5" style="font-family:'Fraunces',Georgia,serif;font-size:1.05rem">Ce que j'investis chaque mois <span class="text-[11px] text-gray-500 font-normal" style="font-family:'Inter',sans-serif">— s'édite dans la table en bas</span></h3>
        ${chapitre2Html(store, d)}
      </section>

      <section id="pat-futur">
        <h3 class="font-bold text-gray-100 mb-2.5" style="font-family:'Fraunces',Georgia,serif;font-size:1.05rem">Où ça va <span class="text-[11px] text-gray-500 font-normal" style="font-family:'Inter',sans-serif">— un seul curseur pilote la courbe, la répartition projetée et la table</span></h3>
        <div class="grid grid-cols-1 lg:grid-cols-[7fr_5fr] gap-3 items-stretch">
          <div class="card-dark rounded-2xl p-4 sm:p-5 min-w-0">
            <div class="flex items-center gap-3 mb-3">
              <span class="text-[11px] text-gray-500 tabular-nums">${annee}</span>
              <input type="range" id="pat-slider" min="0" max="${years}" value="0" step="1" class="flex-1 accent-[#B9A05C]" style="accent-color:#B9A05C">
              <span class="text-[11px] text-gray-500 tabular-nums">${annee + years}</span>
              <span class="tabular-nums font-bold" style="font-family:'Fraunces',Georgia,serif;font-size:1.05rem;color:#947A36"><span id="pat-annee">${annee}</span> <span class="text-[11px] text-gray-500 font-normal" style="font-family:'Inter',sans-serif">(<span id="pat-age">${ageFinAnneeDepuis(store.get('userInfo'), params)}</span> ans)</span></span>
            </div>
            <div class="relative" style="height:260px"><canvas id="pat-chart-area"></canvas></div>
          </div>
          <!-- Colonne droite : les 2 cartes se partagent exactement la hauteur du bloc de gauche -->
          <div class="flex flex-col gap-3 min-w-0">
            <div class="card-dark rounded-2xl p-4 sm:p-5 flex-1 min-h-0" id="pat-futur-bloc"></div>
            <div id="pat-score" class="flex-1 min-h-0"></div>
          </div>
        </div>
      </section>

      <section id="pat-detail">
        <h3 class="font-bold text-gray-100 mb-2.5" style="font-family:'Fraunces',Georgia,serif;font-size:1.05rem">Détail par placement <span id="pat-table-annee" class="text-[11px] text-gray-500 font-normal" style="font-family:'Inter',sans-serif"></span></h3>
        <div class="card-dark rounded-2xl overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full" style="min-width:640px">
              <thead><tr class="border-b border-dark-400/40">
                <th class="text-left text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 pl-4 pr-2">Placement</th>
                <th class="text-left text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 px-2">Enveloppe</th>
                <th class="text-right text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 px-2">Valeur <span id="pat-th-annee"></span></th>
                <th class="text-right text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 px-2">DCA / mois</th>
                <th class="text-right text-[9px] uppercase tracking-widest font-semibold text-gray-500 py-2 px-2 pr-4">% du total</th>
                <th class="py-2 pr-3"></th>
              </tr></thead>
              <tbody id="pat-table-corps"></tbody>
            </table>
          </div>
        </div>
        <p class="text-[10.5px] text-gray-600 mt-2">La pastille <span class="text-[8.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-accent-green/10 text-accent-green">● live</span> signale une ligne aussi suivie dans Performance live (cours du jour).</p>
      </section>
    </div>`;
}

// ---------- mount ----------
export function mount(store, navigate) {
  let snapshots = computeProjection(store);
  let groupKeys = snapshots.groupKeys || [];
  let placements = store.get('actifs.placements') || [];
  const params = store.get('parametres') || {};
  const anneeCourante = new Date().getFullYear();
  const ageFinAnnee = ageFinAnneeDepuis(store.get('userInfo'), params);
  let prefs = lirePrefs();
  let idxCourant = 0;

  const isinsLive = new Set((store.get('perfLive')?.lignes || []).map(l => (l.isin || '').toUpperCase()).filter(Boolean));

  // ---- barre + coches ----
  const recalcBarre = () => {
    const d = donneesJour(store);
    const el = document.getElementById('pat-barre');
    if (el) el.innerHTML = barreHtml(d, prefs);
  };
  function rerendreChap1() {
    const sec = document.getElementById('pat-possede');
    if (!sec) return;
    sec.innerHTML = chapitre1Html(store, donneesJour(store), prefs);
    cablerChap1();
    Organigramme.mount(); // redessine les connecteurs de l'organigramme
    dessinerTrajectoire();
  }
  function dessinerTrajectoire() {
    const histo = store.get('histoPatrimoine') || [];
    if (histo.length < 2 || !document.getElementById('pat-chart-reel')) return;
    const labels = histo.map(h => { const [a, m] = h.mois.split('-'); return new Date(Number(a), Number(m) - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }); });
    createChart('pat-chart-reel', {
      type: 'line',
      data: { labels, datasets: [{ label: 'Patrimoine net réel', data: histo.map(h => h.net), borderColor: '#2F6B4F', borderWidth: 2, pointRadius: 3, pointBackgroundColor: '#2F6B4F', tension: 0.25, fill: false }] },
      options: {
        scales: {
          x: { grid: { display: false }, ticks: { color: '#9AA0AA', font: { size: 9 }, maxRotation: 0 } },
          y: { grace: '8%', grid: { color: 'rgba(173,170,161,.25)' }, ticks: { color: '#9AA0AA', font: { size: 9 }, callback: v => v >= 1000 ? (Math.round(v / 100) / 10).toLocaleString('fr-FR') + ' k€' : Math.round(v) + ' €' } },
        },
        plugins: { legend: { display: false } },
      },
    });
  }

  function cablerChap1() {
    document.getElementById('pat-coche-immo')?.addEventListener('change', (e) => { prefs = { ...prefs, immo: e.target.checked }; ecrirePrefs(prefs); rerendreChap1(); majFutur(idxCourant); });
    document.getElementById('pat-coche-epargne')?.addEventListener('change', (e) => { prefs = { ...prefs, epargne: e.target.checked }; ecrirePrefs(prefs); rerendreChap1(); majFutur(idxCourant); });
    document.getElementById('pat-coche-enftot')?.addEventListener('change', (e) => { prefs = { ...prefs, enfants: e.target.checked }; ecrirePrefs(prefs); rerendreChap1(); });
    document.getElementById('pat-coche-enfants')?.addEventListener('change', (e) => { prefs = { ...prefs, enfantsInv: e.target.checked }; ecrirePrefs(prefs); rerendreChap1(); });
  }
  cablerChap1();
  Organigramme.mount(); // connecteurs de l'organigramme du chapitre 1
  dessinerTrajectoire();

  // ---- ancres ----
  document.querySelectorAll('#pat-ancres [data-ancre]').forEach(b => b.addEventListener('click', () => {
    document.getElementById('pat-' + b.dataset.ancre)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.querySelectorAll('#pat-ancres [data-ancre]').forEach(x => { x.style.cssText = 'background:rgba(252,251,249,.92);color:#555E6B;border-color:rgba(173,170,161,.55)'; });
    b.style.cssText = 'background:#1F3A5F;color:#F7F1E8;border-color:#1F3A5F';
  }));

  // ---- ajout placement ----
  document.getElementById('pat-add-placement')?.addEventListener('click', () => openAddPlacementModal(store, navigate, 'patrimoine'));

  // ---- courbe d'evolution (ligne verticale = annee du curseur) ----
  const marqueur = {
    id: 'patMarqueurAnnee',
    afterDatasetsDraw(chart) {
      const x = chart.scales.x;
      if (!x) return;
      const px = x.getPixelForValue(idxCourant);
      if (!isFinite(px)) return;
      const { top, bottom } = chart.chartArea;
      const ctx = chart.ctx;
      ctx.save();
      ctx.strokeStyle = '#947A36';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, bottom); ctx.stroke();
      ctx.restore();
    },
  };

  function construireCourbe() {
    const labels = snapshots.map(s => s.calendarYear);
    const datasets = groupKeys.map((gk, i) => {
      const style = getGroupStyle(gk);
      return {
        label: gk, data: snapshots.map(s => (s.placementDetail || {})[gk] || 0),
        backgroundColor: style.color + '59', borderColor: style.color, borderWidth: 1.5,
        fill: 'stack', tension: 0.4, pointRadius: 0, pointHitRadius: 10, order: groupKeys.length - i,
      };
    });
    datasets.push({ label: 'Épargne', data: snapshots.map(s => s.epargne || 0), backgroundColor: SEG_COLORS['Épargne'] + '59', borderColor: SEG_COLORS['Épargne'], borderWidth: 1.5, fill: 'stack', tension: 0.4, pointRadius: 0, pointHitRadius: 10, order: 0 });
    createChart('pat-chart-area', {
      type: 'line',
      data: { labels, datasets },
      plugins: [legendStrikethroughPlugin, marqueur],
      options: {
        scales: {
          x: { grid: { color: 'rgba(56,56,63,0.2)' }, ticks: { color: '#6b6b75', font: { size: 10 }, maxTicksLimit: 10 } },
          y: { stacked: true, grid: { color: 'rgba(56,56,63,0.2)' }, ticks: { color: '#6b6b75', font: { size: 10 }, callback: fmtAxeEuro } },
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { padding: 12, usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, color: '#39414C', font: { size: 10, family: 'Inter' } },
          },
        },
      },
    });
  }

  // ---- bloc « En <annee> » + deltas ----
  function allocation(snap) {
    const items = [];
    Object.entries(snap.placementDetail || {}).forEach(([gk, v]) => { if (v > 0) items.push({ label: gk, value: v, color: getGroupStyle(gk).color }); });
    if (prefs.epargne && (snap.epargne || 0) > 0) items.push({ label: 'Épargne', value: snap.epargne, color: SEG_COLORS['Épargne'] });
    if (prefs.immo && (snap.immobilier || 0) > 0) items.push({ label: 'Immobilier', value: snap.immobilier, color: SEG_COLORS.Immobilier });
    const total = items.reduce((s, i) => s + i.value, 0);
    return { items: items.sort((a, b) => b.value - a.value), total };
  }

  function majFutur(idx) {
    const bloc = document.getElementById('pat-futur-bloc');
    const snap = snapshots[idx];
    if (!bloc || !snap) return;
    const now = allocation(snapshots[0]);
    const fut = allocation(snap);
    const pctNow = Object.fromEntries(now.items.map(i => [i.label, now.total ? i.value / now.total * 100 : 0]));
    const lignes = fut.items.slice(0, 7).map(i => {
      const pct = fut.total ? i.value / fut.total * 100 : 0;
      const delta = Math.round(pct - (pctNow[i.label] || 0));
      const dHtml = idx === 0 ? '' : delta > 0 ? `<span class="text-accent-green">(+${delta} pts)</span>` : delta < 0 ? `<span class="text-red-400">(−${Math.abs(delta)} pts)</span>` : `<span class="text-gray-600">(=)</span>`;
      return `
        <div class="flex items-center justify-between py-0.5 text-[11.5px] tabular-nums">
          <span class="flex items-center gap-2 text-gray-300"><span class="w-2 h-2 rounded-sm flex-shrink-0" style="background:${i.color}"></span><b>${i.label}</b></span>
          <span class="text-gray-400">${Math.round(pct)} % ${dHtml}</span>
        </div>`;
    }).join('');
    bloc.innerHTML = `
      <div class="flex items-baseline justify-between mb-2.5">
        <span class="text-[10px] text-gray-500 uppercase tracking-widest font-semibold">En ${snap.calendarYear}</span>
        <span class="font-bold text-gray-100 tabular-nums" style="font-family:'Fraunces',Georgia,serif;font-size:1.25rem">${formatCurrency(fut.total)}</span>
      </div>
      ${lignes}
      ${idx > 0 ? '<p class="text-[10px] text-gray-600 mt-2">Les écarts (±pts) comparent à ta répartition d\'aujourd\'hui.</p>' : '<p class="text-[10px] text-gray-600 mt-2">Déplace le curseur pour projeter cette répartition.</p>'}`;
  }

  // ---- score de diversification (repris de Répartition, inchangé) ----
  function majScore(snap) {
    const widget = document.getElementById('pat-score');
    if (!widget) return;
    const envelopeTotals = {}; const allPlacements = []; const assetClasses = new Set();
    placements.forEach(p => {
      const env = p.enveloppe || p.type || 'Autre';
      const val = snap.placementById?.[p.id] || valPlac(p);
      if (val <= 0) return;
      envelopeTotals[env] = (envelopeTotals[env] || 0) + val;
      allPlacements.push({ nom: p.nom || 'Sans nom', val, categorie: p.categorie || '' });
      const cat = p.categorie || ''; const envLc = env.toLowerCase();
      if (cat === 'ETF') assetClasses.add('ETF');
      else if (cat === 'Action') assetClasses.add('Actions');
      else if (cat === 'Obligation' || cat === 'OPCVM') assetClasses.add('Obligations');
      else if (cat === 'SCPI') assetClasses.add('Immobilier');
      else if (cat === 'Crypto' || envLc === 'crypto') assetClasses.add('Crypto');
      else if (envLc === 'livrets') assetClasses.add('Epargne');
      else assetClasses.add('Autre');
    });
    const eparTotal = (store.get('actifs.epargne') || []).reduce((s, e) => s + (Number(e.solde) || 0), 0);
    if (eparTotal > 0) { envelopeTotals['Epargne'] = eparTotal; assetClasses.add('Epargne'); }
    const totalAll = Object.values(envelopeTotals).reduce((s, v) => s + v, 0);
    if (totalAll <= 0) { widget.innerHTML = ''; return; }
    const envelopeCount = Object.keys(envelopeTotals).filter(k => envelopeTotals[k] > 0).length;
    let scoreEnv = 30, maxEnvPct = 0, maxEnvName = '';
    Object.entries(envelopeTotals).forEach(([env, val]) => { const pct = val / totalAll; if (pct > maxEnvPct) { maxEnvPct = pct; maxEnvName = env; } });
    if (maxEnvPct > 0.6) scoreEnv = Math.round(30 * (1 - (maxEnvPct - 0.6) / 0.4));
    else if (maxEnvPct > 0.4) scoreEnv = Math.round(30 * (0.7 + 0.3 * (1 - (maxEnvPct - 0.4) / 0.2)));
    scoreEnv = Math.max(0, Math.min(30, scoreEnv));
    let scorePlac = 30, maxPlac = { nom: '', val: 0, categorie: '' };
    allPlacements.forEach(pl => { if (pl.val > maxPlac.val) maxPlac = pl; });
    const maxPlacPct = allPlacements.length > 0 ? maxPlac.val / totalAll : 0;
    if (allPlacements.length > 0) {
      if (maxPlacPct > 0.5) scorePlac = Math.round(30 * (1 - (maxPlacPct - 0.5) / 0.5));
      else if (maxPlacPct > 0.25) scorePlac = Math.round(30 * (0.6 + 0.4 * (1 - (maxPlacPct - 0.25) / 0.25)));
    } else { scorePlac = 0; }
    scorePlac = Math.max(0, Math.min(30, scorePlac));
    const numCl = assetClasses.size;
    const scoreAsset = numCl >= 5 ? 25 : numCl === 4 ? 20 : numCl === 3 ? 15 : numCl === 2 ? 10 : numCl === 1 ? 5 : 0;
    const scoreEnvCnt = envelopeCount >= 4 ? 15 : envelopeCount === 3 ? 12 : envelopeCount === 2 ? 8 : envelopeCount === 1 ? 4 : 0;
    const total = scoreEnv + scorePlac + scoreAsset + scoreEnvCnt;
    const color = total > 70 ? 'text-emerald-400' : total >= 40 ? 'text-amber-400' : 'text-red-400';
    const ringCol = total > 70 ? '#2F6B4F' : total >= 40 ? '#B9A05C' : '#8F3A44';
    const R = 32, C = 2 * Math.PI * R, off = C - total / 100 * C;
    const eparPct = eparTotal / totalAll;
    const cryptoPct = (envelopeTotals['Crypto'] || 0) / totalAll;
    const flags = [];
    if (maxPlacPct > 0.25 && maxPlac.categorie !== 'ETF') flags.push({ tone: 'warn', texte: `<b>${maxPlac.nom}</b> pèse ${formatPercent(maxPlacPct)} du total — une seule ligne fait la pluie et le beau temps.` });
    if (eparPct > 0.5) flags.push({ tone: 'warn', texte: `${formatPercent(eparPct)} en épargne : au-delà de 6 mois de dépenses, cet argent perd face à l'inflation.` });
    if (cryptoPct > 0.15) flags.push({ tone: 'warn', texte: `Crypto à ${formatPercent(cryptoPct)} — les allocations prudentes la limitent à 5-10 %.` });
    if (maxEnvPct > 0.6 && maxEnvName !== 'Epargne') flags.push({ tone: 'info', texte: `L'enveloppe ${maxEnvName} concentre ${formatPercent(maxEnvPct)} — pas un défaut si le contenu est diversifié (ETF monde).` });
    if (flags.length === 0) flags.push({ tone: 'ok', texte: 'Aucun point de concentration majeur : répartition équilibrée.' });
    const toneCls = (t) => t === 'warn' ? 'text-amber-400' : t === 'ok' ? 'text-emerald-400' : 'text-blue-400';
    const toneIcon = (t) => t === 'warn' ? '&#9888;' : t === 'ok' ? '&#10003;' : '&#8505;';
    widget.innerHTML = `
      <div class="card-dark rounded-2xl p-4">
        <h4 class="text-[10px] text-gray-500 uppercase tracking-widest font-semibold mb-3">Score de diversification</h4>
        <div class="flex items-center gap-4">
          <div class="relative flex-shrink-0">
            <svg width="76" height="76" viewBox="0 0 80 80">
              <circle cx="40" cy="40" r="${R}" fill="none" stroke="rgba(173,170,161,.4)" stroke-width="7"/>
              <circle cx="40" cy="40" r="${R}" fill="none" stroke="${ringCol}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${off}" transform="rotate(-90 40 40)"/>
            </svg>
            <div class="absolute inset-0 flex items-center justify-center"><span class="${color} text-xl font-bold tabular-nums">${total}</span></div>
          </div>
          <div class="flex-1 min-w-0 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-gray-500 tabular-nums">
            <span>Conc. enveloppe</span><span class="text-right text-gray-400">${scoreEnv}/30</span>
            <span>Conc. placement</span><span class="text-right text-gray-400">${scorePlac}/30</span>
            <span>Classes d'actifs</span><span class="text-right text-gray-400">${scoreAsset}/25</span>
            <span>Nb enveloppes</span><span class="text-right text-gray-400">${scoreEnvCnt}/15</span>
          </div>
        </div>
        <div class="space-y-1 border-t border-dark-400/30 pt-2 mt-2.5">
          ${flags.slice(0, 3).map(f => `<p class="text-[11px] text-gray-400 leading-snug"><span class="${toneCls(f.tone)}">${toneIcon(f.tone)}</span> ${f.texte}</p>`).join('')}
        </div>
      </div>`;
  }

  // ---- table detail ----
  function majTable(idx) {
    const snap = snapshots[idx];
    const tbody = document.getElementById('pat-table-corps');
    if (!tbody || !snap) return;
    const calYear = anneeCourante + idx;
    const lblAnnee = document.getElementById('pat-table-annee');
    if (lblAnnee) lblAnnee.textContent = idx === 0 ? "— aujourd'hui, le DCA s'édite directement ici" : `— valeurs projetées en ${calYear}`;
    const thAnnee = document.getElementById('pat-th-annee');
    if (thAnnee) thAnnee.textContent = String(calYear);
    const totalPlacements = snap.placements || 0;
    const rows = placements.map(p => ({
      id: p.id, nom: p.nom || 'Placement', isin: (p.isin || p.ticker || '').toUpperCase(),
      gk: getPlacementGroupKey(p), dca: getDcaForYear(p, calYear),
      value: (snap.placementById || {})[p.id] || 0, style: getGroupStyle(getPlacementGroupKey(p)),
    })).sort((a, b) => b.value - a.value);
    tbody.innerHTML = rows.map(r => {
      const pct = totalPlacements > 0 ? (r.value / totalPlacements * 100).toFixed(1) : 0;
      return `
      <tr class="border-b border-dark-400/15 hover:bg-dark-700/30 transition group/row">
        <td class="py-1.5 pl-4 pr-2">
          <div class="flex items-center gap-2 cursor-pointer" data-edit-plac="${r.id}">
            <span class="text-xs text-gray-200 font-medium hover:text-accent-blue transition">${r.nom}</span>
            ${isinsLive.has(r.isin) ? '<span class="text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-accent-green/10 text-accent-green">● live</span>' : ''}
          </div>
          ${r.isin ? `<div class="text-[9px] text-gray-600">${r.isin}</div>` : ''}
        </td>
        <td class="py-1.5 px-2"><span class="text-[10px] px-2 py-0.5 rounded-full ${r.style.bg} ${r.style.text}">${r.gk}</span></td>
        <td class="py-1.5 px-2 text-right text-xs text-gray-200 font-semibold tabular-nums">${formatCurrency(r.value)}</td>
        <td class="py-1.5 px-2 text-right"><input type="number" class="pat-dca input-field w-20 text-right ${r.dca > 0 ? '' : 'text-gray-600'}" style="${r.dca > 0 ? 'color:#947A36;font-weight:600' : ''}" value="${r.dca}" min="0" step="10" data-dca-id="${r.id}"></td>
        <td class="py-1.5 px-2 pr-4 text-right">
          <div class="flex items-center justify-end gap-1.5">
            <div class="w-14 h-1.5 rounded-full overflow-hidden" style="background:rgba(173,170,161,.35)"><div class="h-full rounded-full" style="width:${Math.min(pct, 100)}%;background:${r.style.color}"></div></div>
            <span class="text-[10px] text-gray-400 w-9 text-right tabular-nums">${pct}%</span>
          </div>
        </td>
        <td class="py-1.5 pr-3 text-right">
          <button class="pat-del text-gray-600 hover:text-red-400 transition opacity-0 group-hover/row:opacity-100" data-id="${r.id}" title="Supprimer">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
        </td>
      </tr>`;
    }).join('') + `
      <tr class="border-t border-dark-400/40">
        <td class="py-2 pl-4 text-xs text-gray-300 font-semibold" colspan="2">Total</td>
        <td class="py-2 px-2 text-right text-xs font-bold text-gray-100 tabular-nums">${formatCurrency(totalPlacements)}</td>
        <td class="py-2 px-2 text-right text-xs font-bold tabular-nums" style="color:#947A36">${formatCurrency(rows.reduce((s, r) => s + r.dca, 0))}</td>
        <td class="py-2 px-2 pr-4 text-right text-[10px] text-gray-500">100%</td><td></td>
      </tr>`;

    tbody.querySelectorAll('.pat-dca').forEach(input => input.addEventListener('change', () => {
      store.updateItem('actifs.placements', input.dataset.dcaId, { dcaMensuel: parseFloat(input.value) || 0 });
      refresh();
    }));
    tbody.querySelectorAll('[data-edit-plac]').forEach(el => el.addEventListener('click', () => openEditPlacementModal(store, navigate, 'patrimoine', el.dataset.editPlac)));
    tbody.querySelectorAll('.pat-del').forEach(btn => btn.addEventListener('click', () => {
      const p = placements.find(x => x.id === btn.dataset.id);
      confirmModal('Supprimer le placement', `« ${p?.nom || ''} » sera retiré de ton patrimoine et de la projection.`, () => {
        store.removeItem('actifs.placements', btn.dataset.id);
        navigate('patrimoine');
      });
    }));
  }

  function majAnnee(idx) {
    idxCourant = idx;
    const snap = snapshots[idx];
    if (!snap) return;
    const a = document.getElementById('pat-annee'); if (a) a.textContent = snap.calendarYear;
    const g = document.getElementById('pat-age'); if (g) g.textContent = ageFinAnnee + idx;
    majFutur(idx);
    majScore(snap);
    majTable(idx);
    const chart = window.Chart?.getChart?.('pat-chart-area');
    if (chart) chart.draw();
  }

  function refresh() {
    snapshots = computeProjection(store);
    groupKeys = snapshots.groupKeys || [];
    placements = store.get('actifs.placements') || [];
    construireCourbe();
    rerendreChap1();
    majAnnee(idxCourant);
  }

  construireCourbe();
  majAnnee(0);
  document.getElementById('pat-slider')?.addEventListener('input', (e) => majAnnee(parseInt(e.target.value)));
}
