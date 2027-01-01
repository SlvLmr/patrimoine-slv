import { resteAnnee, promptModal, ageFinAnneeDepuis, formatCurrencyEuro as formatCurrency, formatPercent, computeProjection, computeMicroInvestMoyennes, findPlacementCible, pillulesScenario, nomAppareil, inputField, selectField, getFormData, getPlacementGroupKey, openModal, confirmModal, showToast } from '../utils.js?v=20270101c';
import { createChart, COLORS, createVerticalGradient, ASSET_COLORS } from '../charts/chart-config.js';
import { couleurEnveloppe } from '../charts/enveloppes.js?v=20270101c';
import { dessinerEventail, fmtAxeEuro, fmtCourt, fmtPlein, etiquettesFin, INFOBULLE } from '../charts/eventail.js?v=20270101c';
import { lirePref, ecrirePref, NOMS_SCN, bascule, thT, legendeEventail, zoneEventail, elementsLecture, barreFourchette } from './projection-commun.js?v=20270101c';
import { rattacher, autourDeLaFin, lignesPassees } from '../fin-annee.js?v=20270101c';
import { lignesDuJour, actualiserCours } from './performance-live.js?v=20270101c';
import * as PlanReel from './plan-reel.js?v=20270101c';
import { openAddPlacementModal, openEditPlacementModal } from './placement-form.js?v=20270101c';
import * as ProjectionEnfants from './projection-enfants.js?v=20270101c';
import { calculerFiscaliteDonation } from '../fiscal.js';

// Coche « micro-investissements » : remonte les moyennes Saveback / Round-up des mois clôturés dans la projection
// Etat UI du panneau Parametres (survit aux re-rendus de la page)
let _paramsOpen = false;
let _keepScroll = null;
let _flashRecalc = false;
// Dernier % modifié à la main : { pid, avant } — sert à montrer son effet
let _effet = null;
let _anneeLue = 15; // année pointée sur le graphe (lecture mobile)

const rendementDe = (params, p) => params.rendementPlacements?.[p.id] !== undefined ? params.rendementPlacements[p.id] : (Number(p.rendement) || 0.05);

// Vue du store avec d'autres rendements — lecture seule, rien n'est enregistré
function avecRendements(store, rendementPlacements) {
  const etat = store.getAll();
  const copie = { ...etat, parametres: { ...etat.parametres, rendementPlacements } };
  return { getAll: () => copie, get: (k) => k.split('.').reduce((o, c) => o?.[c], copie) };
}

// La projection affichée + les autres scénarios mémorisés, pour l'éventail.
// Si les % actuels sont exactement ceux d'un scénario, la courbe porte son nom.
function scenariosCompares(store) {
  const params = store.get('parametres') || {};
  const placements = store.getAll().actifs?.placements || [];
  const jeux = params.scenariosRendements || {};
  const actuels = Object.fromEntries(placements.map(p => [p.id, rendementDe(params, p)]));
  const egaux = [], autres = [];
  for (const id of ['pessimiste', 'neutre', 'optimiste']) {
    if (!jeux[id]) continue;
    const rend = { ...actuels };
    for (const [pid, pct] of Object.entries(jeux[id])) if (pid !== '__enfants' && pid in actuels) rend[pid] = (isNaN(parseFloat(pct)) ? 5 : parseFloat(pct)) / 100;
    if (placements.every(p => Math.abs(rend[p.id] - actuels[p.id]) < 0.0006)) egaux.push(id);
    else autres.push({ id, nom: NOMS_SCN[id], snaps: computeProjection(avecRendements(store, rend)) });
  }
  const nomId = egaux.includes(params.scenarioActif) ? params.scenarioActif : egaux[0];
  return { nom: nomId ? NOMS_SCN[nomId] : (Object.keys(jeux).length ? 'Réglages actuels' : 'Projection'), autres };
}

// Effet du dernier % modifié : la même projection, avec l'ancien taux
const pct1 = (v) => (v * 100).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '\u00a0%';
function effetCalcul(store) {
  if (!_effet) return null;
  const params = store.get('parametres') || {};
  const p = (store.getAll().actifs?.placements || []).find(x => x.id === _effet.pid);
  if (!p) return null;
  const apres = rendementDe(params, p);
  if (Math.abs(apres - _effet.avant) < 0.0006) return null;
  return { p, apres, avant: _effet.avant, snaps: computeProjection(avecRendements(store, { ...(params.rendementPlacements || {}), [p.id]: _effet.avant })) };
}
function effetHtml(store, snapshots) {
  const e = effetCalcul(store);
  if (!e) return '';
  const n = snapshots.length - 1;
  const jalons = [...new Set([5, 15, n].filter(i => i > 0 && i <= n))];
  const perte = snapshots[n].patrimoineNet < e.snaps[n].patrimoineNet;
  return `
                    <div class="col-span-full rounded-xl p-3 sm:p-4" id="proj-effet" style="background:#FCFBF9;border:1px solid rgba(31,58,95,.28)">
                      <div class="grid lg:grid-cols-[1.1fr_1fr] gap-x-6 gap-y-3 items-center">
                        <div>
                          <div class="flex items-start justify-between gap-3">
                            <p class="text-[13.5px] text-gray-200"><b>${e.p.nom}</b> passe de <b>${pct1(e.avant)}</b> à <b>${pct1(e.apres)}</b>. Ton patrimoine change de :</p>
                            <button id="proj-effet-fermer" class="text-[13px] text-gray-500 hover:text-gray-300 px-1" title="Fermer" aria-label="Fermer">✕</button>
                          </div>
                          <div class="flex flex-wrap gap-x-6 gap-y-2 mt-2.5">${jalons.map(i => { const d = snapshots[i].patrimoineNet - e.snaps[i].patrimoineNet; return `
                            <div><span class="block text-[12.5px] text-gray-400">Fin ${snapshots[i].calendarYear}</span><b class="text-[16px] tabular-nums whitespace-nowrap" style="color:${d >= 0 ? '#2F6B4F' : '#8F3A44'}">${d >= 0 ? '▲ +' : '▼ −'}${fmtPlein(Math.abs(d))}</b></div>`; }).join('')}
                          </div>
                          <button id="proj-effet-annuler" class="text-[13px] font-semibold underline underline-offset-4 mt-3 hover:opacity-70 transition" style="color:#1F3A5F">Revenir à ${pct1(e.avant)}</button>
                        </div>
                        <div class="relative" style="height:170px" title="${perte ? 'L’écart se creuse avec le temps' : 'L’écart grandit avec le temps'}"><canvas id="proj-effet-chart"></canvas></div>
                      </div>
                    </div>`;
}

// Étapes du plan posées sur la courbe : lues dans la vraie projection
const NOMS_CIBLES = { cto: 'CTO', cto_tr: 'CTO TR', cto_bb: 'CTO BB', av: 'ass. vie', bitcoin: 'Bitcoin', epargne: 'épargne', donation: 'donation' };
function etapesDuPlan(store, snapshots, fireIdx) {
  const params = store.get('parametres') || {};
  const placements = store.getAll().actifs?.placements || [];
  const env = (p) => (p.enveloppe || p.type || '').toUpperCase();
  const pea = placements.filter(p => env(p).startsWith('PEA')), av = placements.filter(p => env(p) === 'AV');
  const suite = (cibles) => { const n = (cibles || []).filter(t => Number(t.pct) > 0).map(t => NOMS_CIBLES[t.category] || t.category); return n.length ? `suite en ${n.join(' + ')}` : ''; };
  const out = [];
  const ajoute = (index, titre, detail) => { if (index >= 0 && index < snapshots.length) out.push({ index, annee: snapshots[index].calendarYear, titre, detail: detail || '' }); };
  const parAn = {};
  for (const h of (store.get('heritage') || [])) {
    const an = Number(String(h.dateInjection || '').slice(0, 4)), m = Number(h.montant) || 0;
    if (an && m) parAn[an] = (parAn[an] || 0) + m;
  }
  for (const [an, m] of Object.entries(parAn)) ajoute(snapshots.findIndex(s => s.calendarYear === Number(an)), 'Héritage', fmtPlein(m));
  const plein = (liste, champ, seuil) => {
    const i = snapshots.findIndex(s => liste.reduce((t, p) => t + (s[champ]?.[p.id] || 0), 0) >= seuil);
    return i > 0 ? i : -1; // déjà plein aujourd'hui : ce n'est plus une étape
  };
  if (pea.length) ajoute(plein(pea, 'apportById', 149999), 'PEA plein', suite(params.peaOverflowTargets));
  if (av.length) ajoute(plein(av, 'placementById', 299999), 'Ass. vie pleine', suite(params.avOverflowTargets));
  const iR = snapshots.findIndex(s => s.isRetraite);
  if (iR > 0) ajoute(iR, 'Retraite', `${snapshots[iR].age} ans`);
  if (fireIdx > 0) ajoute(fireIdx, 'FIRE', 'rente ≥ dépenses');
  const iC = params.cashOutYear ? snapshots.findIndex(s => s.calendarYear === Number(params.cashOutYear)) : -1;
  if (iC > 0) ajoute(iC, 'Cash out', '');
  return out.sort((a, b) => a.index - b.index);
}

// Notes d'une année, sous sa ligne — identiques dans les deux tableaux
function ligneNotes(store, annee, colonnes) {
  const visibles = lireNotesAnnee((store.get('notesAnnees') || {})[String(annee)]);
  if (!visibles.length) return '';
  return `
              <tr class="note-annee-ligne" data-year="${annee}">
                <td colspan="${colonnes}" class="px-3 py-0.5 text-[11px]" style="text-align:left;background:rgba(85,94,107,.07);border-left:2px solid #8A93A3">
                  <span class="inline-flex items-center gap-1.5 flex-wrap" style="color:#555E6B">
                    <span>💬 <b>${annee}</b></span>
                    ${visibles.map((n, i) => `${i > 0 ? '<span style="color:#C2C7CE">·</span>' : ''}<span class="inline-flex items-center gap-1">
                      <span class="note-edit cursor-pointer hover:underline underline-offset-2" data-year="${annee}" data-note-id="${n.id}" title="Modifier cette note">${String(n.texte).replace(/</g, '&lt;')}</span>
                      <button class="note-suppr px-0.5 hover:opacity-60 transition" style="color:#8F3A44" data-year="${annee}" data-note-id="${n.id}" title="Supprimer cette note">✕</button>
                    </span>`).join('')}
                  </span>
                </td>
              </tr>`;
}


// Échéance « plein » des cartes Scénarios : parle en années (et année
// calendaire), pas en mois — « ~24 ans · 2050 » ; sous un an, reste en mois ;
// au-delà de l'horizon de projection, le dit simplement.
function chipEcheance(mois, params) {
  if (!(mois > 0)) return '';
  if (mois < 12) return `~${Math.round(mois)} mois`;
  const ans = mois / 12;
  if (ans > (Number(params?.anneesProjection) || 30)) return 'au-delà de l\'horizon';
  const txt = ans < 10 ? (Math.round(ans * 10) / 10).toLocaleString('fr-FR') : String(Math.round(ans));
  return `~${txt} ${txt === '1' ? 'an' : 'ans'} · ${new Date().getFullYear() + Math.round(ans)}`;
}

// Notes d'année : plusieurs par ligne, chacune rattachée au scénario actif à
// sa création ('tous' pour les anciennes notes texte — rétro-compatibilité).
function lireNotesAnnee(brut) {
  if (!brut) return [];
  if (typeof brut === 'string') return [{ id: 'legacy', texte: brut, scn: 'tous' }];
  return Array.isArray(brut) ? brut.filter(n => n && n.texte) : [];
}

// Pilules de scénario (Pessimiste / Neutre / Optimiste) — affichées en haut
// de page ET dans le panneau Paramètres ; le gestionnaire [data-scn-charge]
// câble toutes les occurrences d'un coup.
// (pillulesScenario vit désormais dans utils.js — partagée avec la vue enfants)

// Montants compacts pour les cellules du tableau : au-delà du million,
// « 1,014 M€ » (précis au millier) pour ne plus déborder des colonnes ;
// les infobulles gardent le chiffre exact au centime.
function fmtM(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) < 1e6) return formatCurrency(n);
  // Au-delà du million : « 1 034 k€ » — même grammaire visuelle que les
  // montants pleins (groupes de 3 chiffres, pas de décimales), précis au
  // millier, insécable pour ne jamais se casser sur deux lignes ;
  // le chiffre exact reste dans les infobulles
  return `<span class="whitespace-nowrap">${Math.round(n / 1000).toLocaleString('fr-FR')} k€</span>`;
}

function microInvestToggleHtml(store) {
  const state = store.getAll();
  const trF = state.trFeatures || {};
  const micro = computeMicroInvestMoyennes(state);
  if (micro.sbMoy <= 0 && micro.ruMoy <= 0) return '';
  const cibleSb = findPlacementCible(state, trF.savebackIsin, trF.savebackProduit || 'bitcoin');
  const cibleRu = findPlacementCible(state, trF.roundupIsin, trF.roundupProduit || 'cto');
  const fmtE = (v) => v.toFixed(2).replace('.', ',');
  const details = [];
  if (micro.sbMoy > 0) details.push(`Saveback ${fmtE(micro.sbMoy)} €/mois${cibleSb ? ' → ' + cibleSb.nom : ' (cible introuvable : renseigne l\'ISIN dans Vie quotidienne)'}`);
  if (micro.ruMoy > 0) details.push(`Round-up ${fmtE(micro.ruMoy)} €/mois${cibleRu ? ' → ' + cibleRu.nom : ' (cible introuvable : renseigne l\'ISIN dans Vie quotidienne)'}`);
  const actif = !!(state.parametres || {}).inclureMicroInvest;
  return `
    <label class="flex items-start gap-2 mt-2 cursor-pointer select-none">
      <input type="checkbox" id="proj-micro-invest" ${actif ? 'checked' : ''} class="w-3.5 h-3.5 mt-0.5 rounded border-dark-400 bg-dark-900 text-amber-500 focus:ring-amber-500/40">
      <span class="text-[10px] sm:text-[11px] text-gray-500 leading-snug">💫 Inclure les micro-investissements — ${details.join(' · ')}${micro.nbMois > 0 ? ` <span class="text-gray-600">(moyenne des ${micro.nbMois} derniers mois clôturés)</span>` : ` <span class="text-gray-600">(estimation : mois en cours)</span>`}</span>
    </label>`;
}

function openHeritageModal(store, navigate, editItem = null, targetPage = 'projection') {
  const title = editItem ? 'Modifier l\'héritage' : 'Ajouter un héritage';
  const body = `
    ${inputField('nom', 'Nom / Description', editItem?.nom || '', 'text', 'placeholder="Ex: Maison familiale, Assurance-vie maman..."')}
    ${selectField('type', 'Type', [
      { value: 'Immobilier', label: 'Immobilier' },
      { value: 'Liquidité', label: 'Liquidité' }
    ], editItem?.type || 'Immobilier')}
    ${inputField('montant', 'Montant estimé (€)', editItem?.montant || '', 'number', 'min="0" step="1000" placeholder="150000"')}
    ${inputField('provenance', 'Provenance (personne)', editItem?.provenance || '', 'text', 'placeholder="Ex: Parents, Grand-mère..."')}
    ${inputField('dateInjection', 'Date estimée d\'injection', editItem?.dateInjection || '', 'date')}
    <div class="mb-4">
      <label for="field-description" class="block text-sm font-medium text-gray-300 mb-1.5">Notes (optionnel)</label>
      <textarea name="description" id="field-description" rows="2"
        class="input-field w-full px-3 py-2.5 text-left placeholder-gray-600"
        placeholder="Détails supplémentaires...">${editItem?.description || ''}</textarea>
    </div>
  `;
  openModal(title, body, () => {
    const modal = document.getElementById('app-modal');
    const data = getFormData(modal.querySelector('#modal-body'));
    const desc = modal.querySelector('#field-description')?.value || '';
    data.description = desc;
    if (!data.nom || !data.montant) return;
    if (editItem) {
      store.updateItem('heritage', editItem.id, data);
    } else {
      store.addItem('heritage', data);
    }
    navigate(targetPage);
  });
}
import { getEnfants, childAge, CHILD_COLORS } from './projection-enfants.js?v=20270101c';

// ─── Unified tab bar (Moi + enfants + Comparatif) ─────────────────────────

function renderProjTabs(store) {
  const activeTab = store.get('_projTab') || 'moi';
  const enfants = getEnfants(store);
  const userInfo = store.getAll().userInfo || {};
  const prenom = (userInfo.prenom || '').trim() || 'Moi';

  return `
    <div class="flex gap-1 bg-dark-800/50 rounded-xl p-1 border border-dark-400/15 mb-6 overflow-x-auto">
      <button class="proj-tab flex-1 min-w-0 px-2 sm:px-4 py-2.5 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap
        ${'moi' === activeTab ? 'bg-dark-600 text-gray-100 shadow-sm' : 'text-gray-500 hover:text-gray-300 hover:bg-dark-700/30'
      }" data-proj-tab="moi">
        <svg class="inline w-3.5 h-3.5 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
        ${prenom}
      </button>
      ${enfants.map((e, i) => `
      <button class="proj-tab flex-1 min-w-0 px-2 sm:px-4 py-2.5 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap
        ${'child-' + i === activeTab ? 'bg-dark-600 text-gray-100 shadow-sm' : 'text-gray-500 hover:text-gray-300 hover:bg-dark-700/30'
      }" data-proj-tab="child-${i}">
        <span class="inline-block w-2 h-2 rounded-full mr-1.5" style="background:${CHILD_COLORS[i % CHILD_COLORS.length]}"></span>
        ${e.prenom || 'Enfant ' + (i + 1)}${childAge(e.dateNaissance) !== null ? ' \u00b7 ' + childAge(e.dateNaissance) + ' ans' : ''}
      </button>`).join('')}
    </div>`;
}

// Derniere saisie de donnees (placements, hypotheses, actualisations) : la
// projection repose sur ce que l'utilisateur a renseigne — on affiche quand.
function majDonneesHtml() {
  let t = null;
  try { t = localStorage.getItem('patrimoine-slv-data-maj'); } catch (e) { /* ignore */ }
  if (!t) return '';
  const d = new Date(t);
  return `<p class="mt-1.5"><span class="hz-badge-saisie"><span class="text-[11.5px] font-bold" style="color:#947A36">✓ Dernière saisie le ${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span><span class="text-[10.5px]" style="color:#8A702E">${nomAppareil()} · placements · hypothèses · actualisations</span></span></p>`;
}

export function render(store) {
  const activeTab = store.get('_projTab') || 'moi';

  // Child tab → delegate to projection-enfants
  if (activeTab.startsWith('child-')) {
    // Sync _peActiveTab so projection-enfants renders the right child
    const peTab = activeTab.replace('child-', '');
    store.set('_peActiveTab', peTab);
    let childContent = ProjectionEnfants.render(store, { embedded: true });
    // Rangée Scénario insérée APRÈS le panneau Paramètres (seul <details> de
    // la vue enfant) — même position que sur la vue adulte
    const rangeeScn = `
      <div class="flex items-center justify-end gap-1.5 flex-wrap -mt-1 mb-3">
        <span class="text-[10px] uppercase tracking-wider font-semibold text-gray-500">Scénario</span>
        ${pillulesScenario(store, true)}
      </div>`;
    const finPanneau = childContent.indexOf('</details>');
    childContent = finPanneau >= 0
      ? childContent.slice(0, finPanneau + '</details>'.length) + rangeeScn + childContent.slice(finPanneau + '</details>'.length)
      : rangeeScn + childContent;
    // Strip the header and internal tabs from projection-enfants output,
    // replace with our unified header + tabs
    return `
    <div class="space-y-6">
      <div>
        <h2 class="text-xl sm:text-2xl font-bold text-gray-100 flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
            <svg class="w-5 h-5 text-indigo-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/>
            </svg>
          </div>
          Projection
        </h2>
        <p class="text-gray-500 text-sm mt-1">Simule l\u2019\u00e9volution de ton patrimoine dans le temps</p>
        ${majDonneesHtml()}
      </div>
      ${renderProjTabs(store)}
      <div id="proj-child-content">${childContent}</div>
    </div>`;
  }

  // "Moi" tab → original projection content
  const params = store.get('parametres');
  const snapshots = computeProjection(store);
  const groupKeys = snapshots.groupKeys || [];
  const rendementPlacements = params.rendementPlacements || {};
  const placements = (store.getAll().actifs?.placements || []);
  const PFU_RATE = params.tauxPFU || 0.314;
  const PS_RATE = params.tauxPS || 0.186;
  const AV_PS_RATE = params.tauxPSAV || 0.172;
  const AV_IR = params.tauxAVIR || 0.075;
  const heritageItems = store.get('heritage') || [];
  const capitalTransfers = params.capitalTransfers || [];
  const currentCalendarYear = new Date().getFullYear();

  // --- Migration: surplus + old mouvements → new mouvements array format ---
  let mouvementsParAnnee = store.get('mouvementsParAnnee') || {};
  let needsMigration = false;

  // Migrate old format (object {montant, note}) to new array format
  for (const yr of Object.keys(mouvementsParAnnee)) {
    if (!Array.isArray(mouvementsParAnnee[yr])) {
      const old = mouvementsParAnnee[yr];
      mouvementsParAnnee[yr] = [];
      if (old && old.montant != null && old.montant !== '') {
        const m = Number(old.montant);
        if (m !== 0) {
          mouvementsParAnnee[yr].push({
            id: 'mvt-m-' + yr, type: m > 0 ? 'entree' : 'depense',
            montant: Math.abs(m), source: m > 0 ? 'Autre' : 'Autre',
            destination: m > 0 ? 'Autre' : 'Autre', note: old.note || ''
          });
        }
      }
      if (mouvementsParAnnee[yr].length === 0) delete mouvementsParAnnee[yr];
      needsMigration = true;
    }
  }

  // Migrate surplusAnnuel → mouvements of type 'entree'
  const surplusAnnuel = store.get('surplusAnnuel') || [];
  if (surplusAnnuel.length > 0) {
    surplusAnnuel.forEach(s => {
      const yr = Number(s.year);
      const montant = Number(s.montant) || 0;
      if (montant > 0) {
        if (!mouvementsParAnnee[yr]) mouvementsParAnnee[yr] = [];
        mouvementsParAnnee[yr].push({
          id: 'mvt-s-' + yr, type: 'entree', montant,
          source: 'Autre', destination: 'Épargne', note: 'Surplus annuel'
        });
      }
    });
    store.set('surplusAnnuel', []);
    needsMigration = true;
  }

  if (needsMigration) store.set('mouvementsParAnnee', mouvementsParAnnee);

  // Available sources/destinations for mouvements modal
  const mouvSources = ['Autre', ...snapshots.groupKeys || [], 'Épargne', 'Héritage', 'Immo'];
  const mouvDests = [...mouvSources];
  const last = snapshots[snapshots.length - 1];

  // FIRE computation
  const fireSwr = (params.swr || 4) / 100;
  const fireDepBase = (params.fireDepensesMensuelles || 1750) * 12;
  const fireInflation = params.inflationRate || 0.02;
  const salairesParAnnee = store.get('salairesParAnnee') || {};
  const pensionsParAnnee = store.get('pensionsParAnnee') || {};
  const autresRevenusParAnnee = store.get('autresRevenusParAnnee') || {};
  let fireFirstIdx = -1;
  const passees = lignesPassees(store); // années déjà vécues : gardées en gris au-dessus du tableau
  const resteFire = resteAnnee();
  const fireDe = (s, idx) => {
    const depenses = fireDepBase * (s.passe ? 1 : Math.pow(1 + fireInflation, s.annee + resteFire)); // même calcul que Liberté financière
    const rente = s.totalLiquiditesNettes * fireSwr;
    const salaire = Number(salairesParAnnee[s.calendarYear]) || 0;
    const pension = Number(pensionsParAnnee[s.calendarYear]) || 0;
    const autre = Number(autresRevenusParAnnee[s.calendarYear]) || 0;
    const totalRevenu = rente + salaire + pension + autre;
    const couverture = depenses > 0 ? totalRevenu / depenses : 0;
    const couvertureFire = depenses > 0 ? rente / depenses : 0;
    const isFire = couvertureFire >= 1;
    if (isFire && idx !== undefined && fireFirstIdx === -1) fireFirstIdx = idx;
    return { rente, salaire, pension, autre, depenses, couverture, couvertureFire, isFire };
  };
  const fireData = snapshots.map(fireDe);
  const lignesTableau = [...passees, ...snapshots], fireTableau = [...passees.map(s => fireDe(s)), ...fireData];
  const repereAnnee = (s) => s.passe && !s.valide ? '<span class="hz-a-valider">à valider</span>' : '';
  const scn = scenariosCompares(store);
  const etapes = etapesDuPlan(store, snapshots, fireFirstIdx);
  const etapesParAn = {};
  etapes.forEach(e => { (etapesParAn[e.annee] = etapesParAn[e.annee] || []).push(e.titre); });
  const vueGraphe = lirePref('proj-graphe', 'net'), vueTable = lirePref('proj-tableau', 'essentiel');
  const fourchette = (i) => { const v = [snapshots[i], ...scn.autres.map(a => a.snaps[i])].map(s => s?.patrimoineNet || 0); return { min: Math.min(...v), max: Math.max(...v) }; };
  const first = snapshots[0];
  const evolution = (last?.patrimoineNet || 0) - (first?.patrimoineNet || 0);
  const evolutionPct = first?.patrimoineNet ? evolution / Math.abs(first.patrimoineNet) : 0;

  // Color map for placement groups
  // Couleur texte par groupe — dérivée de la palette canonique ASSET_COLORS
  const groupColors = Object.fromEntries(Object.entries(ASSET_COLORS).map(([k, v]) => [k, v.text]));
  const defaultGroupColor = 'text-gray-300';

  return `
    <div class="space-y-6">
      <div>
        <h2 class="text-xl sm:text-2xl font-bold text-gray-100 flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
            <svg class="w-5 h-5 text-indigo-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/>
            </svg>
          </div>
          Projection
          <div class="ml-auto flex items-center gap-2">
            <button id="btn-actualisation-mensuelle" class="flex items-center gap-1.5 px-3 py-1.5 bg-dark-700/60 text-gray-400 text-xs rounded-lg hover:bg-dark-600 hover:text-gray-200 transition font-medium border border-dark-400/20" title="Actualisation mensuelle">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              Actualiser
            </button>
            <button id="btn-export-pdf" class="flex items-center gap-1.5 px-3 py-1.5 bg-dark-700/60 text-gray-400 text-xs rounded-lg hover:bg-dark-600 hover:text-gray-200 transition font-medium border border-dark-400/20" title="Exporter en PDF">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
              PDF
            </button>
          </div>
        </h2>
        <p class="text-gray-500 text-sm mt-1">Simule l’évolution de ton patrimoine dans le temps</p>
        ${majDonneesHtml()}
      </div>
      ${renderProjTabs(store)}

      <!-- Parameters — collapsible -->
      <details id="proj-params" class="card-dark rounded-xl group" ${_paramsOpen ? 'open' : ''}>
        <summary class="flex items-center justify-between px-4 py-2 cursor-pointer select-none">
          <div class="flex items-center gap-2">
            <svg class="w-3.5 h-3.5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"/></svg>
            <h2 class="text-base font-bold text-gray-300 uppercase tracking-wide">Paramètres</h2>
          </div>
          <svg class="w-3.5 h-3.5 text-gray-600 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
        </summary>
        <div class="px-4 pb-3 space-y-2.5">
          <!-- Row 1: Simulation + Retraite inline -->
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <div class="flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-gray-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/></svg>
              ${[
                ['param-years', 'Horizon', params.projectionYears, '1', '50', '1', ''],
                ['param-age', 'Âge', ageFinAnneeDepuis(store.get('userInfo'), params), '18', '100', '1', ''],
                ['param-inflation', 'Inflation', ((params.inflationRate || 0) * 100).toFixed(1), '0', '20', 'any', '%'],
              ].map(([id, label, val, min, max, step, suffix]) => `
              <div class="flex items-center gap-1">
                <span class="text-xs text-gray-500">${label}</span>
                <input type="number" id="${id}" value="${val}" min="${min}" max="${max}" step="${step}"
                  class="param-input input-field w-14 text-center">
                ${suffix ? `<span class="text-xs text-gray-500">${suffix}</span>` : ''}
              </div>`).join('')}
            </div>
            <div class="w-px h-4 bg-dark-400/30 hidden sm:block"></div>
            <div class="flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-gray-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              <div class="flex items-center gap-1">
                <span class="text-xs text-gray-500">Retraite</span>
                <input type="number" id="param-retraite" value="${params.ageRetraite || 64}" min="55" max="70" step="1"
                  class="param-input input-field w-12 text-center">
              </div>
            </div>
          </div>

          <!-- Row 2: Placements as compact grid -->
          <div>
            <div class="flex items-center gap-1.5 mb-1 flex-wrap gap-y-1.5">
              <svg class="w-3 h-3 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/></svg>
              <span class="text-base font-bold text-gray-300 uppercase tracking-wide">Placements</span>
              <button id="proj-add-plac-global" class="ml-2 w-8 h-8 flex items-center justify-center rounded-lg bg-accent-green/25 text-accent-green hover:bg-accent-green/40 transition text-xl font-bold shadow-sm shadow-gray-500/20" title="Ajouter un placement">+</button>
              <span class="ml-0 sm:ml-3 text-[10px] uppercase tracking-wider font-semibold text-gray-500 basis-full sm:basis-auto mt-1 sm:mt-0">Scénario</span>
              ${pillulesScenario(store)}
              <button id="btn-scn-memoriser" class="text-[11px] font-semibold px-2 py-1 rounded-lg transition hover:opacity-80" style="color:#947A36;background:rgba(185,160,92,.14)" title="Mémoriser les % actuels dans un scénario">💾 Mémoriser sous…</button>
            </div>
            ${(() => {
                const groupIcons = {
                  'PEA Actions': '<svg class="w-2.5 h-2.5 text-accent-amber" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/></svg>',
                  'PEA ETF': '<svg class="w-2.5 h-2.5 text-accent-green" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>',
                  'Crypto': '<svg class="w-2.5 h-2.5 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
                  'Assurance Vie': '<svg class="w-2.5 h-2.5 text-accent-cyan" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>',
                  'PEE': '<svg class="w-2.5 h-2.5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/></svg>',
                  'CTO': '<svg class="w-2.5 h-2.5 text-accent-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9"/></svg>',
                  'CTO TR': '<svg class="w-2.5 h-2.5 text-accent-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9"/></svg>',
                  'CTO BB': '<svg class="w-2.5 h-2.5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9"/></svg>',
                };
                const defaultIcon = '<svg class="w-2.5 h-2.5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>';
                const stockColors = {
                  'air liquide': 'text-blue-400',
                  'schneider': 'text-emerald-400',
                  'legrand': 'text-orange-400',
                };
                const renderCard = (p) => {
                  const gk = getPlacementGroupKey(p);
                  const currentRend = rendementPlacements[p.id] !== undefined ? rendementPlacements[p.id] : (Number(p.rendement) || 0.05);
                  const nomLower = (p.nom || '').toLowerCase();
                  const stockColor = Object.entries(stockColors).find(([k]) => nomLower.includes(k));
                  let icon = groupIcons[gk] || defaultIcon;
                  if (stockColor) {
                    icon = icon.replace(/text-(?:accent-\w+|amber-\d+|emerald-\d+|sky-\d+|gray-\d+)/, stockColor[1]);
                  }
                  const dcaBase = Number(p.dcaMensuel) || 0;
                  const dcaMaxOv = (p.dcaOverrides || []).reduce((m, ov) => Math.max(m, Number(ov.dcaMensuel) || 0), 0);
                  const dcaEff = Math.max(dcaBase, dcaMaxOv);
                  const dcaLabel = dcaEff > 0 ? `<span class="text-[9px] text-gray-600">${dcaEff}€/m${dcaBase === 0 ? ' (prog.)' : ''}</span>` : '';
                  return `<div class="group/card flex items-center gap-1 px-2 py-0.5 hover:bg-dark-700/30 transition cursor-grab active:cursor-grabbing placement-row" draggable="true" data-placement-id="${p.id}">
                    <svg class="w-2.5 h-3.5 text-gray-600/40 flex-shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="currentColor">
                      <circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/>
                      <circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/>
                      <circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/>
                    </svg>
                    ${icon}
                    <span class="text-[11px] text-gray-100 whitespace-nowrap font-medium proj-edit-plac flex-1 min-w-0 truncate" data-id="${p.id}" title="${p.nom}">${p.nom}</span>
                    ${dcaLabel}
                    <input type="number" class="param-input plac-rend input-field w-14 text-center font-medium"
                      value="${(currentRend * 100).toFixed(1)}" min="-20" max="50" step="any" onclick="event.stopPropagation()"${_effet?.pid === p.id ? ' style="border:2px solid #1F3A5F"' : ''}>
                    <span class="text-[10px] text-gray-500">%</span>
                    <button class="proj-del-plac btn-delete" data-id="${p.id}" onclick="event.stopPropagation()" title="Supprimer">✕</button>
                  </div>`;
                };
                // Group placements by envelope
                const groups = {};
                const groupOrder = [];
                placements.forEach(p => {
                  const gk = getPlacementGroupKey(p);
                  if (!groups[gk]) { groups[gk] = []; groupOrder.push(gk); }
                  groups[gk].push(p);
                });
                // Force display order
                const forcedOrder = ['PEA ETF', 'PEA Actions', 'CTO TR', 'CTO BB', 'Crypto', 'Assurance Vie', 'PEE'];
                const sortedOrder = forcedOrder.filter(k => groups[k]);
                // Add any remaining groups not in forced order
                groupOrder.forEach(k => { if (!sortedOrder.includes(k)) sortedOrder.push(k); });

                // Cartes placements — palette canonique ASSET_COLORS
                const groupColors = Object.fromEntries(Object.entries(ASSET_COLORS).map(([k, v]) => [k, { border: v.borderSoft, bg: v.bgSoft, text: v.text, dot: v.dot }]));
                const defaultGroupColor = { border: 'border-gray-500/20', bg: 'bg-gray-500/5', text: 'text-gray-400', dot: 'bg-gray-400' };

                if (placements.length === 0) {
                  return `<p class="text-center text-gray-600 text-sm py-3">Aucun placement — cliquez sur + pour en ajouter</p>`;
                }

                // Add Épargne as last card in the placement grid
                const epargne = store.get('actifs.epargne') || [];
                const totalEpargne = epargne.reduce((s, e) => s + (Number(e.solde) || 0), 0);
                const epargneCard = epargne.length > 0 ? `<div class="rounded-lg border ${ASSET_COLORS.Livrets.borderSoft} ${ASSET_COLORS.Livrets.bgSoft} overflow-hidden">
                  <div class="flex items-center justify-between px-2 py-1 border-b ${ASSET_COLORS.Livrets.borderSoft}">
                    <div class="flex items-center gap-1.5">
                      <span class="w-1.5 h-1.5 rounded-full ${ASSET_COLORS.Livrets.dot}"></span>
                      <span class="text-[11px] font-semibold ${ASSET_COLORS.Livrets.text} uppercase tracking-wide">Épargne</span>
                    </div>
                    <span class="text-[11px] font-bold ${ASSET_COLORS.Livrets.text}">${formatCurrency(totalEpargne)}</span>
                  </div>
                  <div class="divide-y divide-dark-400/10">
                    ${epargne.map(e => `<div class="flex items-center gap-1.5 px-2 py-0.5">
                      <span class="text-[11px] text-gray-100 font-medium flex-1 min-w-0 truncate">${e.nom || 'Livret'}</span>
                      <span class="text-[9px] text-gray-500">${formatCurrency(e.solde)}</span>
                      <span class="text-[10px] text-gray-400">${((Number(e.tauxInteret) || 0) * 100).toFixed(1)}%</span>
                    </div>`).join('')}
                  </div>
                </div>` : '';

                return `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2" style="grid-auto-flow:row dense">
                  ${sortedOrder.map(gk => {
                    const gc = groupColors[gk] || defaultGroupColor;
                    const items = groups[gk];
                    const groupDCA = items.reduce((s, p) => s + Math.max(Number(p.dcaMensuel) || 0, (p.dcaOverrides || []).reduce((m, ov) => Math.max(m, Number(ov.dcaMensuel) || 0), 0)), 0);
                    return `<div class="rounded-lg border ${gc.border} ${gc.bg} overflow-hidden">
                      <div class="flex items-center justify-between px-2 py-1 border-b ${gc.border}">
                        <div class="flex items-center gap-1.5">
                          <span class="w-1.5 h-1.5 rounded-full ${gc.dot}"></span>
                          <span class="text-[11px] font-semibold ${gc.text} uppercase tracking-wide">${gk}</span>
                          <span class="text-[9px] text-gray-600">${items.length} placement${items.length > 1 ? 's' : ''}</span>
                        </div>
                        ${groupDCA > 0 ? `<span class="text-[10px] text-gray-500">${groupDCA} €/m</span>` : ''}
                      </div>
                      <div class="divide-y divide-dark-400/10">
                        ${items.map(p => renderCard(p)).join('')}
                      </div>
                    </div>${items.some(p => p.id === _effet?.pid) ? effetHtml(store, snapshots) : ''}`;
                  }).join('')}
                  ${epargneCard}
                </div>`;
              })()}
          </div>

          <!-- Scénarios -->
          <div>
            <div class="flex items-center gap-1.5 mb-1">
              <svg class="w-3 h-3 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg>
              <span class="text-base font-bold text-gray-300 uppercase tracking-wide">Scénarios</span>
            </div>
          <div id="proj-scn-grille" class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">

          <!-- Recyclage PEE -->
          ${(() => {
            const r = params.recyclagePEE || {};
            const rep = Array.isArray(r.repartition) && r.repartition.length ? r.repartition : (r.cible ? [{ cible: r.cible, pct: Math.round((r.part ?? 1) * 100) }] : [{ cible: 'PEA', pct: 100 }]);
            const somme = rep.reduce((a, x) => a + (Number(x.pct) || 0), 0);
            const reste = Math.max(0, 100 - somme);
            const delai = r.delai || 5;
            return `
          <div class="rounded-lg border overflow-hidden scn-carte" data-scn-carte="recyclage" draggable="true" style="border-color:rgba(185,160,92,.35)">
            <div class="scn-entete flex items-center gap-1.5 px-2 py-1.5 border-b cursor-grab active:cursor-grabbing" style="background:rgba(185,160,92,.07);border-color:rgba(185,160,92,.2)">
              <span class="w-1.5 h-1.5 rounded-full" style="background:#B9A05C"></span>
              <span class="text-[10px] font-semibold uppercase tracking-wide" style="color:#8A702E">♻ Recyclage PEE</span>
              <span class="text-[10px] text-gray-600">${delai} ans</span>
              <input type="checkbox" id="proj-recyclage-actif" ${r.actif ? 'checked' : ''} class="ml-auto" title="Activer / désactiver">
            </div>
            <div id="proj-recyclage-row" class="px-2 py-1.5 cursor-pointer hover:bg-dark-700/40 transition" title="Clique pour régler la répartition">
              ${r.actif ? `
              <div class="space-y-0.5">
                ${rep.filter(x => (Number(x.pct) || 0) > 0).map(x => `<div class="flex items-center justify-between text-[10px]"><span class="text-gray-200">→ ${x.cible}</span><span class="text-gray-400 tabular-nums">${Math.round(x.pct)} %</span></div>`).join('')}
                ${reste > 0 ? `<div class="flex items-center justify-between text-[10px]"><span class="text-gray-500">reste dans le PEE</span><span class="text-gray-600 tabular-nums">${Math.round(reste)} %</span></div>` : ''}
                <div class="text-[9px] text-gray-600 pt-0.5">dès ${r.debutAnnee || (new Date().getFullYear() + 1)} · tranches de 5 ans</div>
              </div>` : '<p class="text-center text-gray-600 text-[10px] py-1">Désactivé — clique pour régler</p>'}
            </div>
          </div>`;
          })()}

          <!-- Transferts -->
          <div class="rounded-lg border border-gray-500/20 overflow-hidden scn-carte" data-scn-carte="transferts" draggable="true">
            <div class="scn-entete flex items-center gap-1.5 px-2 py-1.5 bg-gray-500/5 border-b border-gray-500/15 cursor-grab active:cursor-grabbing">
              <span class="w-1.5 h-1.5 rounded-full bg-gray-400"></span>
              <span class="text-[10px] font-semibold text-gray-300 uppercase tracking-wide">Transferts</span>
              <span class="text-[10px] text-gray-600">${capitalTransfers.length}</span>
              <button id="proj-add-transfer" class="ml-auto w-5 h-5 flex items-center justify-center rounded bg-gray-500/20 text-gray-400 hover:bg-gray-500/35 transition text-xs font-bold" title="Ajouter un transfert">+</button>
            </div>
            <div class="divide-y divide-dark-400/10">
              ${capitalTransfers.length > 0 ? capitalTransfers.map(t => {
                const catDestNames = { '__cat_pea__': 'PEA', '__cat_cto__': 'CTO', '__cat_cto_tr__': 'CTO TR', '__cat_cto_bb__': 'CTO BB', '__cat_bitcoin__': 'Bitcoin', '__cat_av__': 'AV', '__cat_epargne__': 'Epargne', 'surplus': 'Surplus', '__donation__': 'Donation', '__cto_overflow__': 'CTO' };
                const destPlacement = placements.find(p => p.id === t.destinationId);
                const destName = catDestNames[t.destinationId] || (destPlacement ? destPlacement.nom : '(supprimé)');
                const catSrcNames = { '__cat_pea__': 'PEA', '__cat_cto__': 'CTO', '__cat_cto_tr__': 'CTO TR', '__cat_cto_bb__': 'CTO BB', '__cat_bitcoin__': 'Bitcoin', '__cat_av__': 'AV', '__cat_pee__': 'PEE', 'epargne': 'Epargne', 'surplus': 'Surplus', 'heritage': 'Héritage', '__donation__': 'Donation' };
                const sourceLabel = catSrcNames[t.source] || t.source;
                const sourceBg = t.source === 'heritage' ? 'bg-amber-400/10 text-amber-400' : t.source === 'epargne' ? 'bg-cyan-400/10 text-cyan-400' : 'bg-purple-500/10 text-purple-300';
                const freqLabels = { annual: '/an', monthly: '/m', once: '×1' };
                const freqLabel = freqLabels[t.frequency] || '×1';
                return `<div class="flex items-center gap-1 px-2 py-1 hover:bg-dark-700/40 transition cursor-pointer transfer-row" data-transfer-id="${t.id}">
                  <span class="text-[9px] px-1 py-0.5 rounded-full ${sourceBg}">${sourceLabel}</span>
                  <span class="text-gray-600 text-[9px]">→</span>
                  <span class="text-[10px] text-gray-200 font-medium truncate flex-1 min-w-0">${destName}</span>
                  <span class="text-[9px] text-gray-600">${formatCurrency(t.montant)} ${freqLabel}</span>
                  <span class="text-[9px] text-gray-500">${t.startYear}</span>
                  <button class="proj-del-transfer btn-delete text-[9px]" data-id="${t.id}" onclick="event.stopPropagation()">✕</button>
                </div>`;
              }).join('') : '<p class="text-center text-gray-600 text-[10px] py-2">Aucun</p>'}
            </div>
          </div>

          <!-- Héritage -->
          <div class="rounded-lg border border-gray-500/20 overflow-hidden scn-carte" data-scn-carte="heritage" draggable="true">
            <div class="scn-entete flex items-center gap-1.5 px-2 py-1.5 bg-gray-500/5 border-b border-gray-500/15 cursor-grab active:cursor-grabbing">
              <span class="w-1.5 h-1.5 rounded-full bg-gray-400"></span>
              <span class="text-[10px] font-semibold text-gray-300 uppercase tracking-wide">Héritage</span>
              <span class="text-[10px] text-gray-600">${heritageItems.length}</span>
              <button id="proj-add-heritage" class="ml-auto w-5 h-5 flex items-center justify-center rounded bg-gray-500/20 text-gray-400 hover:bg-gray-500/35 transition text-xs font-bold" title="Ajouter un héritage">+</button>
            </div>
            <div class="divide-y divide-dark-400/10">
              ${heritageItems.length > 0 ? heritageItems.map(h => {
                const yearLabel = h.dateInjection ? new Date(h.dateInjection).getFullYear() : '?';
                return `<div class="flex items-center gap-1 px-2 py-1 hover:bg-dark-700/40 transition cursor-pointer heritage-row" data-heritage-id="${h.id}">
                  <span class="text-[10px] text-gray-200 truncate flex-1 min-w-0 font-medium" title="${h.nom}">${h.nom}</span>
                  <span class="text-[9px] text-gray-600">${formatCurrency(h.montant)}</span>
                  <span class="text-[9px] text-gray-500">${yearLabel}</span>
                  <button class="proj-del-heritage btn-delete text-[9px]" data-id="${h.id}" onclick="event.stopPropagation()">✕</button>
                </div>`;
              }).join('') : '<p class="text-center text-gray-600 text-[10px] py-2">Aucun</p>'}
            </div>
          </div>

          <!-- PEA overflow -->
          ${(() => {
            const peaPlacements = placements.filter(p => {
              const env = (p.enveloppe || p.type || '').toUpperCase();
              return env.startsWith('PEA') && env !== 'PEE';
            });
            const peaDCA = peaPlacements.reduce((s, p) => {
              const base = Number(p.dcaMensuel) || 0;
              const maxOverride = (p.dcaOverrides || []).reduce((m, ov) => Math.max(m, Number(ov.dcaMensuel) || 0), 0);
              return s + Math.max(base, maxOverride);
            }, 0);
            if (peaDCA <= 0) return '';

            const peaApports = peaPlacements.reduce((s, p) => s + ((Number(p.pru) || 0) * (Number(p.quantite) || 0) || Number(p.apport) || Number(p.valeur) || 0), 0);
            const peaRestant = Math.max(0, 150000 - peaApports);
            // Échéance lue dans la VRAIE projection (DCA + recyclage + transferts +
            // héritage…), pas une règle de trois sur le seul DCA
            const anPleinPEA = snapshots.find(s => peaPlacements.reduce((t, p) => t + (s.apportById?.[p.id] || 0), 0) >= 149999)?.calendarYear || null;
            const chipPEA = peaRestant <= 0 ? 'Déjà plein'
              : !anPleinPEA ? 'au-delà de l\'horizon'
              : anPleinPEA <= new Date().getFullYear() ? 'cette année'
              : chipEcheance((anPleinPEA - new Date().getFullYear()) * 12, params);

            const ctoPlacs = placements.filter(p => (p.enveloppe || '').toUpperCase() === 'CTO');
            const avgCTORend = ctoPlacs.length > 0
              ? ctoPlacs.reduce((s, p) => s + (rendementPlacements[p.id] !== undefined ? rendementPlacements[p.id] : (Number(p.rendement) || 0.05)), 0) / ctoPlacs.length
              : 0.05;

            const overflowCategories = [
              { value: 'cto', label: 'CTO (tous)' },
              { value: 'cto_tr', label: 'CTO TR' },
              { value: 'cto_bb', label: 'CTO BB' },
              { value: 'av', label: 'Assurance Vie' },
              { value: 'bitcoin', label: 'Bitcoin' },
              { value: 'epargne', label: 'Épargne' },
              { value: 'donation', label: 'Donation' },
            ];

            const overflowTargets = params.peaOverflowTargets || [];
            const hasTargets = overflowTargets.length > 0;
            const totalPct = overflowTargets.reduce((s, t) => s + (Number(t.pct) || 0), 0);

            return `
          <div class="rounded-lg border border-gray-500/20 overflow-hidden scn-carte" data-scn-carte="peaplein" draggable="true">
            <div class="scn-entete flex items-center gap-1.5 px-2 py-1.5 bg-gray-500/5 border-b border-gray-500/15 cursor-grab active:cursor-grabbing">
              <span class="w-1.5 h-1.5 rounded-full bg-gray-400"></span>
              <span class="text-[10px] font-semibold text-gray-300 uppercase tracking-wide">PEA plein</span>
              <span class="text-[10px] text-gray-600 ml-auto">${chipPEA}</span>
            </div>
            <div class="px-2 py-1.5 space-y-1" id="pea-overflow-targets">
              ${hasTargets ? overflowTargets.map((t, idx) => `
              <div class="flex items-center gap-1 text-[11px] overflow-target-row" data-idx="${idx}">
                <select class="overflow-target-select input-field flex-1 text-[11px] py-0.5">
                  ${overflowCategories.map(c => `<option value="${c.value}" ${c.value === t.category ? 'selected' : ''}>${c.label}</option>`).join('')}
                </select>
                <input type="number" class="overflow-target-pct input-field w-12 text-center text-[11px] py-0.5" value="${t.pct || 100}" min="1" max="100" step="1">
                <span class="text-[9px] text-gray-600">%</span>
                <button class="overflow-target-delete btn-delete text-[9px]" data-idx="${idx}">✕</button>
              </div>`).join('') : `
              <div class="text-[10px] text-gray-500">→ CTO (${(avgCTORend * 100).toFixed(1)}%/an)</div>`}
              ${totalPct < 100 && hasTargets ? `<p class="text-[9px] text-gray-400">${totalPct}% alloué</p>` : ''}
            </div>
            <button id="btn-add-overflow-target" class="px-2 py-1 text-[10px] text-gray-400 hover:text-gray-300 transition flex items-center gap-0.5">
              <span>+ Cible</span>
            </button>
          </div>`;
          })()}

          <!-- AV overflow -->
          ${(() => {
            const avPlacements = placements.filter(p => {
              const env = (p.enveloppe || p.type || '').toUpperCase();
              return env === 'AV';
            });
            const avDCA = avPlacements.reduce((s, p) => {
              const base = Number(p.dcaMensuel) || 0;
              const maxOverride = (p.dcaOverrides || []).reduce((m, ov) => Math.max(m, Number(ov.dcaMensuel) || 0), 0);
              return s + Math.max(base, maxOverride);
            }, 0);
            if (avDCA <= 0) return '';

            const avApports = avPlacements.reduce((s, p) => s + ((Number(p.pru) || 0) * (Number(p.quantite) || 0) || Number(p.apport) || Number(p.valeur) || 0), 0);
            const avRestant = Math.max(0, 300000 - avApports);
            // Échéance lue dans la vraie projection — plafond AV sur la VALEUR totale
            const anPleineAV = snapshots.find(s => avPlacements.reduce((t, p) => t + (s.placementById?.[p.id] || 0), 0) >= 299999)?.calendarYear || null;
            const chipAV = avRestant <= 0 ? 'Déjà pleine'
              : !anPleineAV ? 'au-delà de l\'horizon'
              : anPleineAV <= new Date().getFullYear() ? 'cette année'
              : chipEcheance((anPleineAV - new Date().getFullYear()) * 12, params);

            const ctoPlacs = placements.filter(p => (p.enveloppe || '').toUpperCase() === 'CTO');
            const avgCTORendAV = ctoPlacs.length > 0
              ? ctoPlacs.reduce((s, p) => s + (rendementPlacements[p.id] !== undefined ? rendementPlacements[p.id] : (Number(p.rendement) || 0.05)), 0) / ctoPlacs.length
              : 0.05;

            const avOverflowCategories = [
              { value: 'cto', label: 'CTO (tous)' },
              { value: 'cto_tr', label: 'CTO TR' },
              { value: 'cto_bb', label: 'CTO BB' },
              { value: 'bitcoin', label: 'Bitcoin' },
              { value: 'epargne', label: 'Épargne' },
              { value: 'donation', label: 'Donation' },
            ];

            const avOverflowTargets = params.avOverflowTargets || [];
            const hasAVTargets = avOverflowTargets.length > 0;
            const totalAVPct = avOverflowTargets.reduce((s, t) => s + (Number(t.pct) || 0), 0);

            return `
          <div class="rounded-lg border border-gray-500/20 overflow-hidden scn-carte" data-scn-carte="avpleine" draggable="true">
            <div class="scn-entete flex items-center gap-1.5 px-2 py-1.5 bg-gray-500/5 border-b border-gray-500/15 cursor-grab active:cursor-grabbing">
              <span class="w-1.5 h-1.5 rounded-full bg-gray-400"></span>
              <span class="text-[10px] font-semibold text-gray-300 uppercase tracking-wide">AV pleine</span>
              <span class="text-[10px] text-gray-600 ml-auto">${chipAV}</span>
            </div>
            <div class="px-2 py-1.5 space-y-1" id="av-overflow-targets">
              ${hasAVTargets ? avOverflowTargets.map((t, idx) => `
              <div class="flex items-center gap-1 text-[11px] av-overflow-target-row" data-idx="${idx}">
                <select class="av-overflow-target-select input-field flex-1 text-[11px] py-0.5">
                  ${avOverflowCategories.map(c => `<option value="${c.value}" ${c.value === t.category ? 'selected' : ''}>${c.label}</option>`).join('')}
                </select>
                <input type="number" class="av-overflow-target-pct input-field w-12 text-center text-[11px] py-0.5" value="${t.pct || 100}" min="1" max="100" step="1">
                <span class="text-[9px] text-gray-600">%</span>
                <button class="av-overflow-target-delete btn-delete text-[9px]" data-idx="${idx}">✕</button>
              </div>`).join('') : `
              <div class="text-[10px] text-gray-500">→ CTO (${(avgCTORendAV * 100).toFixed(1)}%/an)</div>`}
              ${totalAVPct < 100 && hasAVTargets ? `<p class="text-[9px] text-gray-400">${totalAVPct}% alloué</p>` : ''}
            </div>
            <button id="btn-add-av-overflow-target" class="px-2 py-1 text-[10px] text-gray-400 hover:text-gray-300 transition flex items-center gap-0.5">
              <span>+ Cible</span>
            </button>
          </div>`;
          })()}

          </div><!-- end scenarios grid -->
          </div><!-- end Scénarios -->

          <!-- Actions -->
          <div class="flex flex-wrap items-center justify-end gap-3">
            <span class="text-[10px] text-gray-500">Recalcul automatique à la saisie</span>
            <span id="proj-recalc-flash" class="hidden text-[11px] font-bold" style="color:#2F6B4F">✓ Recalculé</span>
            <button id="btn-update-projection" class="btn-or px-5 py-2 text-sm font-semibold rounded-xl hover:opacity-90 transition">
              Recalculer
            </button>
          </div>
        </div>
      </details>

      <!-- Scénario actif -->
      <div class="flex items-center justify-end gap-1.5 flex-wrap -mt-1">
        <span class="text-[10px] uppercase tracking-wider font-semibold text-gray-500">Scénario</span>
        ${pillulesScenario(store, true)}
      </div>

      <!-- Graphe : trois scénarios (vue par défaut) ou détail par enveloppe -->
      <div class="card-dark rounded-xl p-3 sm:p-6">
        <div class="flex items-start justify-between gap-3 flex-wrap mb-3">
          <div class="${vueGraphe === 'net' ? 'hidden sm:block' : ''}" id="proj-graphe-titre">
            <h2 class="text-base font-semibold text-gray-200">${vueGraphe === 'net' ? `Patrimoine net jusqu’en ${last?.calendarYear}` : 'Répartition des actifs'}</h2>
            <p class="text-[13px] text-gray-400 mt-0.5">${vueGraphe !== 'net' ? 'Chaque enveloppe séparément. Clique un nom de la légende pour le masquer.' : legendeEventail(scn.nom, scn.autres.length)}</p>
          </div>
          ${bascule('data-proj-graphe', vueGraphe, [['net', 'Patrimoine net', 'La projection et l’écart entre tes scénarios'], ['enveloppe', 'Par enveloppe', 'Une courbe par enveloppe, comme avant']])}
        </div>
        <div class="${vueGraphe === 'net' ? '' : 'hidden'}">
          ${zoneEventail('proj')}
        </div>
        <div class="${vueGraphe === 'net' ? 'hidden' : ''}">
        <div class="flex justify-end gap-1 mb-1">
          <button id="chart-legend-all" class="px-2 py-0.5 text-[10px] font-medium rounded bg-dark-600 text-gray-400 hover:text-gray-200 hover:bg-dark-500 transition" title="Tout cocher">Tout</button>
          <button id="chart-legend-none" class="px-2 py-0.5 text-[10px] font-medium rounded bg-dark-600 text-gray-400 hover:text-gray-200 hover:bg-dark-500 transition" title="Tout décocher">Aucun</button>
        </div>
        <div class="relative">
          <div id="chart-slide-0" class="h-64 sm:h-80">
            <canvas id="chart-repartition-temps"></canvas>
          </div>
          <div id="chart-slide-1" class="h-64 sm:h-80 hidden">
            <canvas id="chart-repartition-stacked"></canvas>
          </div>
          <!-- Navigation arrows -->
          <button id="chart-prev" class="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-dark-700/80 border border-dark-400/30 text-gray-400 hover:text-gray-200 hover:bg-dark-600 transition flex items-center justify-center hidden">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/></svg>
          </button>
          <button id="chart-next" class="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-dark-700/80 border border-dark-400/30 text-gray-400 hover:text-gray-200 hover:bg-dark-600 transition flex items-center justify-center">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
          </button>
          <!-- Dots indicator -->
          <div class="flex justify-center gap-2 mt-2">
            <div id="chart-dot-0" class="w-2 h-2 rounded-full bg-accent-amber transition"></div>
            <div id="chart-dot-1" class="w-2 h-2 rounded-full bg-dark-400 transition"></div>
          </div>
        </div>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap mt-4 pt-3 border-t border-dark-400/20">
          <span class="text-[11px] font-semibold text-gray-500 shrink-0">Réglages</span>
          <div class="flex items-center gap-1 flex-1 min-w-0 flex-wrap gap-y-1">
            <div class="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-500/8 border border-red-500/25 shrink-0">
              <svg class="w-2.5 h-2.5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2z"/></svg>
              <span class="text-[10px] text-red-400 font-medium">Cash out</span>
              <input type="number" id="param-cashout-year" value="${params.cashOutYear || ''}" min="${currentCalendarYear}" max="${currentCalendarYear + 50}" step="1"
                class="param-input w-14 px-0.5 py-0 text-[11px] bg-transparent border-0 text-red-400 focus:ring-0 text-center font-semibold" placeholder="année">
            </div>
            <div class="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-500/8 border border-purple-500/25 shrink-0">
              <span class="text-[10px] text-purple-400">Souhaité</span>
              <input type="number" id="param-retraite-souhaitee" value="${params.ageRetraiteSouhaitee || 60}" min="40" max="70" step="1"
                class="param-input w-8 px-0 py-0 text-[11px] bg-transparent border-0 text-purple-400 focus:ring-0 text-center font-semibold">
              <input type="number" id="param-salaire" value="${params.salaireNet || 1650}" min="0" max="50000" step="10"
                class="param-input w-12 px-0 py-0 text-[11px] bg-transparent border-0 text-purple-400/80 focus:ring-0 text-center font-semibold">
              <span class="text-[9px] text-gray-500">€</span>
            </div>
            <div class="w-px h-3 bg-dark-400/30 shrink-0"></div>
            <div class="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-500/8 border border-orange-500/25 shrink-0">
              <span class="text-[10px] text-orange-400">🔥</span>
              <span class="text-[9px] text-gray-500">SWR</span>
              <input type="number" id="param-swr" value="${params.swr || 4}" min="1" max="10" step="any"
                class="param-input w-8 px-0 py-0 text-[11px] bg-transparent border-0 text-orange-400 focus:ring-0 text-center font-semibold">
              <span class="text-[9px] text-gray-500">%</span>
              <span class="text-[9px] text-gray-500" title="Dépenses mensuelles du foyer visées pour le FIRE">Dépenses</span>
              <input type="number" id="param-fire-depenses" value="${params.fireDepensesMensuelles || 1750}" min="0" max="50000" step="50"
                class="param-input w-12 px-0 py-0 text-[11px] bg-transparent border-0 text-orange-400/80 focus:ring-0 text-center font-semibold">
              <span class="text-[9px] text-gray-500">€/m</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Summary -->
      ${(() => {
        // Jalons éditables ET supprimables (défaut : 5, 10, 15, 20, 30 ans) +
        // la carte « Fin année courante » ; la grille s'adapte au nombre de
        // cartes. L'ancien réglage kpiYears reste intact en stockage.
        const targetYears = Array.isArray(params.kpiYears2)
          ? params.kpiYears2.slice(0, 5) : [5, 10, 15, 20, 30];
        const firstNet = first?.patrimoineNet || 0;
        const firstImmo = first?.immobilier || 0;
        const firstFin = first?.totalLiquiditesNettes || 0;
        const immoLiq = (im, li) => `<p class="text-[12px] mt-2 leading-snug"><span class="whitespace-nowrap" style="color:#8F4A22">Immo ${formatCurrency(im)}</span><br><span class="whitespace-nowrap" style="color:#3A567A">Liquidités ${formatCurrency(li)}</span></p>`;
        return `
      <div class="hz-jalons">
        <div class="card-dark rounded-xl px-4 py-3.5 kpi-card">
          <p class="text-[13px] text-gray-400 mb-1 whitespace-nowrap">${first?.label || 'Fin ' + new Date().getFullYear()}</p>
          <p class="font-bold whitespace-nowrap" style="font-size:22px;line-height:1.3;font-family:'Fraunces',Georgia,serif;color:#1F242B">${formatCurrency(firstNet).replace(/[\u202f\u00a0]/g, ' ')}</p>
          ${immoLiq(firstImmo, firstFin)}
        </div>
        ${targetYears.map((targetYr, i) => {
          const targetCalYear = currentCalendarYear + targetYr;
          const snap = snapshots.find(s => s.calendarYear === targetCalYear) || snapshots[snapshots.length - 1];
          const net = snap?.patrimoineNet || 0;
          const immo = snap?.immobilier || 0;
          const liq = snap?.totalLiquiditesNettes || 0;
          const evol = net - firstNet;
          const evolPct = firstNet ? evol / Math.abs(firstNet) : 0;
          const glows = ['glow-blue', 'glow-green', 'glow-blue'];
          return `
        <div class="card-dark rounded-xl px-4 py-3.5 kpi-card ${glows[i % 3]} relative group/kpi">
          <button class="kpi-del absolute top-2 right-2 text-[11px] opacity-0 group-hover/kpi:opacity-100 transition hover:opacity-70" style="color:#8F3A44" data-kpi-del="${i}" title="Supprimer ce jalon">✕</button>
          <p class="text-[13px] text-gray-400 mb-1 whitespace-nowrap">Fin ${targetCalYear} <span class="text-gray-600">(+<input type="number" class="kpi-year-input bg-transparent border-b border-dashed border-gray-600 w-8 text-center text-gray-400 focus:border-accent-cyan focus:text-gray-200 outline-none" value="${targetYr}" min="1" max="50" data-kpi-idx="${i}"> ans)</span></p>
          <p class="font-bold whitespace-nowrap" style="font-size:22px;line-height:1.3;font-family:'Fraunces',Georgia,serif;color:#8A702E">${formatCurrency(net).replace(/[\u202f\u00a0]/g, ' ')}</p>
          <p class="text-[13px] mt-1 whitespace-nowrap font-semibold ${evol >= 0 ? 'text-accent-green' : 'text-accent-red'}">${evol >= 0 ? '+' : ''}${formatCurrency(evol)} <span class="text-[11px] font-medium px-1.5 py-0.5 rounded-full ${evol >= 0 ? 'bg-accent-green/10' : 'bg-accent-red/10'}">${evol >= 0 ? '+' : ''}${(evolPct * 100).toFixed(0)}%</span></p>
          ${(() => {
            const f = fourchette(snapshots.indexOf(snap));
            if (f.max - f.min < 1) return immoLiq(immo, liq);
            return barreFourchette({ ...f, valeur: net, nom: scn.nom, lignes: [['Immobilier', immo], ['Liquidités', liq]], fmtCourt, fmtPlein });
          })()}
        </div>`;
        }).join('')}
        ${targetYears.length < 5 ? `
        <button id="kpi-add" class="rounded-xl border-2 border-dashed flex items-center justify-center text-[12px] font-semibold transition hover:bg-dark-700/30" style="border-color:rgba(173,170,161,.45);color:#9AA0AA;min-height:84px" title="Ajouter un jalon">+ jalon</button>` : ''}
      </div>`;
      })()}

      ${(() => {
        const lastFrais = last?.fraisCumules || 0;
        if (lastFrais <= 0) return '';
        return `
      <div class="card-dark rounded-xl p-4 flex items-center gap-3 border border-amber-400/15">
        <svg class="w-5 h-5 text-amber-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        <div>
          <p class="text-sm text-amber-400 font-medium">Frais cumulés estimés : ${formatCurrency(lastFrais)}</p>
          <p class="text-xs text-gray-500">Impact total des frais annuels sur ${snapshots.length > 1 ? snapshots.length - 1 : snapshots.length} ans de projection</p>
        </div>
      </div>`;
      })()}

      ${etapes.length ? `
      <div class="sm:hidden card-dark rounded-xl px-4 pt-3.5 pb-1.5">
        <h2 class="text-[15px] font-semibold text-gray-200 mb-2">Les étapes de ton plan</h2>
        ${etapes.map(e => `<div class="flex items-center gap-3 py-2 text-[13.5px] border-t border-dark-400/15"><span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:#8A702E"></span><b class="text-gray-100 tabular-nums">${e.annee}</b><span class="text-gray-200">${e.titre}</span><span class="ml-auto text-gray-400 text-right">${e.detail}</span></div>`).join('')}
      </div>` : ''}

      ${PlanReel.render(store)}

      <!-- Detailed Table -->
      <div class="card-dark rounded-xl overflow-hidden">
        <div class="p-3 sm:p-5 border-b border-dark-400/30">
          <div class="flex items-center justify-between gap-3 flex-wrap">
            <h2 class="text-base sm:text-lg font-semibold text-gray-200">Détail année par année</h2>
            ${bascule('data-proj-tableau', vueTable, [['essentiel', 'Essentiel', 'Les colonnes qui comptent, en grand'], ['complet', 'Complet', 'Toutes les colonnes, avec salaires et pensions modifiables']])}
          </div>
          <p class="text-[10px] sm:text-xs text-gray-600 mt-1 ${vueTable === 'complet' ? '' : 'hidden'}">Valeurs brutes. Survolez pour voir apports / gains / impôts. PEA &lt;5a: ${(PFU_RATE*100).toFixed(1)}% · PEA &gt;5a: ${(PS_RATE*100).toFixed(1)}% · AV (transmission): ${(AV_PS_RATE*100).toFixed(1)}% · CTO: ${(PFU_RATE*100).toFixed(1)}% · PEE: ${(PS_RATE*100).toFixed(1)}%</p>
          ${microInvestToggleHtml(store)}
        </div>
        <div class="overflow-x-auto ${vueTable === 'essentiel' ? '' : 'hidden'}">
          <table class="hz-essentiel w-full tabular-nums">
            <thead><tr>
              ${thT('', 'Année', 'Fin d\'année projetée. Les étiquettes signalent les grandes étapes de ton plan.')}
              ${thT('hz-large', 'Âge', 'Ton âge en fin d\'année.')}
              ${thT('', '<span class="hidden sm:inline">Placements nets</span><span class="sm:hidden">Placements</span>', 'Tous tes placements, impôts latents déjà déduits : ce qu\'il te resterait en vendant tout cette année-là.')}
              ${thT('hz-large', 'Épargne et comptes', 'Livrets, comptes courants et héritage pas encore replacé.')}
              ${thT('hz-large', 'Immobilier', 'Valeur projetée de l\'immobilier.')}
              ${thT('', '<span class="hidden sm:inline">Patrimoine net</span><span class="sm:hidden">Patrimoine</span>', 'Placements nets + épargne et comptes + immobilier.')}
              ${thT('hz-large', 'Rente possible /an', `Ce que tu pourrais retirer chaque année sans entamer le capital : ${(params.swr || 4).toLocaleString('fr-FR')} % de tes placements et de ton épargne.`)}
              ${thT('', '<span class="hidden sm:inline">Dépenses couvertes</span><span class="sm:hidden">FIRE</span>', 'Part de tes dépenses annuelles payée par cette rente. À 100 %, tu es financièrement indépendant (FIRE).')}
            </tr></thead>
            <tbody>
              ${lignesTableau.map((s, i) => {
                const f = fireTableau[i], tags = etapesParAn[s.calendarYear] || [];
                return `
              <tr class="group/row ${s.passe ? 'hz-passe' : ''}" ${tags.length ? 'style="background:#F7F3E7"' : ''}>
                <td><div class="hz-annee"><b>${s.calendarYear}</b>${repereAnnee(s)}${s.isActualise ? '<span style="color:#2F8F5B;font-weight:700" title="Année actualisée avec tes valeurs réelles">✓</span>' : ''}${tags.map(t => `<span class="hz-etape">${t}</span>`).join('')}<span class="hz-large-in">
                  <button class="btn-actualiser text-[11px] text-gray-500 hover:text-accent-cyan transition opacity-0 group-hover/row:opacity-100 ml-1" data-year="${s.calendarYear}" title="Actualiser avec les valeurs réelles">✎</button>
                  <button class="btn-note-annee text-[11px] transition opacity-0 group-hover/row:opacity-100" data-year="${s.calendarYear}" title="Ajouter une note sur cette année">💬</button></span></div></td>
                <td class="hz-large">${s.age} ans</td>
                <td>${fmtPlein(s.cashApresImpot)}</td>
                <td class="hz-large">${fmtPlein(s.totalLiquiditesNettes - s.cashApresImpot)}</td>
                <td class="hz-large">${fmtPlein(s.immobilier)}</td>
                <td><b>${fmtPlein(s.patrimoineNet)}</b></td>
                <td class="hz-large">${fmtPlein(f.rente)}</td>
                <td><b>${Math.round(f.couvertureFire * 100)}\u00a0%</b></td>
              </tr>${ligneNotes(store, s.calendarYear, 8)}`;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="overflow-x-auto ${vueTable === 'complet' ? '' : 'hidden'}">
          <table class="hz-complet w-full text-sm table-fixed tabular-nums min-w-[1000px]" style="--larg:${236 + (groupKeys.length + 12) * 62}px">
            <thead class="bg-dark-800/50 text-gray-500 text-[10px] leading-tight">
              <tr>
              ${(() => {
                // En-têtes avec infobulle maison (visible dès le survol, tap sur
                // mobile) — le title natif était trop discret pour être trouvé
                const shortName = { 'Assurance Vie': 'Ass. Vie' };
                // Micro-investissements inclus (case 💫 cochée) : le dire dans
                // l'infobulle de la colonne cible, sinon ça ressemble à un DCA fantôme
                const microTxt = {};
                if (params.inclureMicroInvest) {
                  const stM = store.getAll();
                  const m = computeMicroInvestMoyennes(stM);
                  const tfM = stM.trFeatures || {};
                  const fmtE = (v) => v.toFixed(2).replace('.', ',');
                  const cSb = m.sbMoy > 0 ? findPlacementCible(stM, tfM.savebackIsin, tfM.savebackProduit || 'bitcoin') : null;
                  const cRu = m.ruMoy > 0 ? findPlacementCible(stM, tfM.roundupIsin, tfM.roundupProduit || 'cto') : null;
                  if (cSb) { const g = getPlacementGroupKey(cSb); microTxt[g] = (microTxt[g] || '') + ` 💫 Inclut le Saveback TR : ${fmtE(m.sbMoy)} €/mois vers ${cSb.nom} (case « micro-investissements » au-dessus du tableau — décoche-la pour l'exclure).`; }
                  if (cRu) { const g = getPlacementGroupKey(cRu); microTxt[g] = (microTxt[g] || '') + ` 💫 Inclut les arrondis TR : ${fmtE(m.ruMoy)} €/mois vers ${cRu.nom} (case « micro-investissements » au-dessus du tableau — décoche-la pour l'exclure).`; }
                }
                return [
                  thT('w-[92px] px-1 py-1.5 text-center', 'Année', 'Fin d\'année projetée. Le R marque l\'année du départ à la retraite.'),
                  thT('w-[28px] px-0 py-1.5 text-center', 'An', 'Nombre d\'années écoulées depuis aujourd\'hui.'),
                  thT('w-[32px] px-0 py-1.5 text-center border-r-2 border-dark-300/40', 'Âge', 'Ton âge en fin d\'année.'),
                  ...groupKeys.map((gk, i) => {
                    const titreGk = gk === 'PEE'
                      ? 'Valeur projetée du PEE en fin d\'année ; en dessous, le cumul des versements. Chaque tranche versée est débloquable 5 ans plus tard (carte Recyclage ♻), et tout est débloqué à la retraite (🔓).'
                      : gk === 'Assurance Vie'
                      ? 'Valeur projetée de l\'assurance vie ; en dessous, le cumul des apports. Plafond modélisé à 300 000 € de VALEUR totale : au-delà, l\'excédent (et sa part d\'apports) part vers la cible de la carte « AV pleine ».'
                      : `Valeur projetée de ${gk} en fin d'année (apports + gains au rendement choisi) ; en dessous, le cumul de tes apports.`;
                    return thT(`px-1 py-1.5 text-center ${i === groupKeys.length - 1 ? 'border-r-2 border-dark-300/40' : ''}`, shortName[gk] || gk, titreGk + (microTxt[gk] || ''));
                  }),
                  thT('px-1 py-1.5 text-center font-semibold text-gray-400', 'Apports', 'Cumul de l\'argent réellement versé dans les placements (toutes enveloppes), hors gains.'),
                  thT('px-1 py-1.5 text-center font-semibold text-accent-green/70', 'Gain', 'Gains cumulés nets d\'impôts latents : Net imp. − Apports.'),
                  thT('px-1 py-1.5 text-center font-semibold border-r-2 border-dark-300/40', 'Net imp.', 'Ce qu\'il te resterait si tout était liquidé cette année-là : placements − impôts latents (PS ou PFU selon l\'enveloppe et son âge). Les sommes déjà taxées à la sortie (♻ recyclage, 🔓 retraite PEE) arrivent nettes dans leur cible et ne sont pas comptées deux fois.'),
                  thT('px-1 py-1.5 text-center', 'Épargne', 'Livrets et liquidités, intérêts compris. Reçoit aussi, en dernier recours, tout excédent qu\'aucune carte ne sait placer — rien ne se perd jamais en route.'),
                  thT('w-[42px] px-0 py-1.5 text-center', 'Hérit.', 'Héritage reçu (carte Héritage) pas encore réinvesti via les Transferts.'),
                  thT('px-1 py-1.5 text-center border-r-2 border-dark-300/40', 'Immo.', 'Valeur projetée de l\'immobilier.'),
                  thT('px-1 py-1.5 text-center font-semibold', 'Liq.', 'Liquidités totales nettes : Net imp. + Épargne + Héritage + comptes courants. C\'est ce que tu pourrais mobiliser, impôts déjà déduits.'),
                  thT('w-[42px] px-0 py-1.5 text-center text-pink-300/70', 'Mouv.', 'Mouvements de l\'année : ● transferts et rentrées, ★ donations, ♻ tranche PEE recyclée, 🔓 PEE débloqué intégralement à la retraite. Les montants du recyclage et du déblocage s\'affichent au survol de la cellule, pas dans la colonne.'),
                  thT('px-1 py-1.5 text-center border-l-2 border-dark-300/40 text-purple-400/70', 'Salaire net', 'Ton salaire NET annuel, modifiable directement dans la cellule, année par année.'),
                  thT('px-1 py-1.5 text-center', '<span style="color:rgb(163,190,100)">Autre</span>', 'Autres revenus nets annuels (loyers, activités…), modifiables dans la cellule.'),
                  thT('px-1 py-1.5 text-center text-amber-400/70', 'Pension nette', 'Ta pension de retraite NETTE annuelle, modifiable dans la cellule.'),
                  thT('px-1 py-1.5 text-center border-l-2 border-dark-300/40 text-orange-400/70', '🔥 Rente', 'Rente FIRE théorique : patrimoine liquide × SWR (taux de retrait réglé dans le bandeau 🔥). Ce que tu pourrais retirer chaque année sans entamer le capital.'),
                  thT('px-1 py-1.5 text-center text-orange-400/50', 'Dépenses', 'Dépenses annuelles du foyer, projetées avec l\'inflation.'),
                  thT('px-1 py-1.5 text-center text-orange-400/70', 'FIRE', 'Taux d\'autonomie : Rente ÷ Dépenses. 100 % = la rente couvre ton train de vie, indépendance financière atteinte.'),
                ].join('');
              })()}
              </tr>
            </thead>
            <tbody class="divide-y divide-dark-400/20">
              ${lignesTableau.map((s, sIdx) => {
                const fire = fireTableau[sIdx];
                const isRetirement = s.isRetraite;
                const isFireFirst = sIdx - passees.length === fireFirstIdx;
                const isFiveYear = (s.annee + 1) > 1 && (s.annee + 1) % 5 === 0;
                const rowClass = s.passe ? 'hz-passe' : isFireFirst
                  ? 'bg-orange-500/10 border-l-4 border-l-orange-400'
                  : isRetirement
                    ? 'bg-accent-amber/10 border-l-4 border-l-accent-amber'
                    : s.annee === 0
                      ? 'bg-accent-blue/5'
                      : '';
                const bt = isFiveYear ? 'border-t-2 border-t-dark-300/40' : '';
                const tipDir = s.annee === 0 ? 'proj-tip-below' : '';
                // Helper: render a placement cell with tooltip
                const placCell = (gk, extraClass = '') => {
                  const val = s.placementDetail[gk] || 0;
                  const ap = s.placementApports[gk] || 0;
                  const ga = s.placementGains[gk] || 0;
                  const tx = s.placementTaxes?.[gk] || 0;
                  const rate = s.placementTaxRates?.[gk] || 0;
                  const ratePct = rate * 100; const rateStr = rate > 0 ? ` <span class="text-gray-500">(${ratePct % 1 === 0 ? ratePct.toFixed(0) : ratePct.toFixed(1)}%)</span>` : '';
                  const tip = val > 0 ? `<div class="proj-tip"><div class="flex justify-between gap-3"><span class="text-gray-400">Apports</span><span class="text-gray-200">${formatCurrency(ap)}</span></div><div class="flex justify-between gap-3"><span class="text-gray-400">Gains</span><span class="${ga >= 0 ? 'text-accent-green' : 'text-red-400'}">${ga >= 0 ? '+' : ''}${formatCurrency(ga)}</span></div><div class="flex justify-between gap-3"><span class="text-gray-400">Impôts${rateStr}</span><span class="text-red-400">-${formatCurrency(tx)}</span></div><div class="border-t border-dark-400/40 mt-1 pt-1 flex justify-between gap-3"><span class="text-gray-300 font-medium">Net</span><span class="text-accent-cyan font-semibold">${formatCurrency(val - tx)}</span></div></div>` : '';
                  return `<td class="px-1 py-0.5 text-center text-[9px] text-gray-200 ${bt} ${extraClass} ${val > 0 ? `proj-tip-wrap ${tipDir}` : ''}">${val > 0 ? `${fmtM(val)}<div class="text-[9px] text-gray-500 leading-tight">${fmtM(ap)}</div>${tip}` : '<span class="text-gray-700">-</span>'}</td>`;
                };
                const totalGain = s.cashApresImpot - s.totalApports;
                return `
              <tr data-annee="${s.calendarYear}" class="hover:bg-dark-600/30 transition ${rowClass} text-[11px] group/row">
                <td class="px-1 py-1 text-center font-medium text-gray-200 truncate ${bt}">
                  <span class="inline-flex items-center gap-0.5">
                    ${s.label}${isRetirement ? ' <span class="text-[9px] text-accent-amber font-semibold">R</span>' : ''}
                    ${repereAnnee(s)}${s.isActualiseMensuel ? '<span class="text-[9px] text-cyan-400" title="Actualisé (mensuel)">&#9783;</span>' : s.isActualise ? '<span class="text-[11px] font-bold" style="color:#2F8F5B" title="Année actualisée avec tes valeurs réelles">&#10003;</span>' : ''}
                    <button class="btn-actualiser text-[9px] text-gray-600 hover:text-accent-cyan transition opacity-0 group-hover/row:opacity-100 ml-0.5" data-year="${s.calendarYear}" title="Actualiser avec les valeurs réelles">&#9998;</button>
                    <button class="btn-note-annee text-[10px] transition ml-0.5 opacity-0 group-hover/row:opacity-100" style="color:#9AA0AA" data-year="${s.calendarYear}" title="Ajouter une note sur cette année (scénario actif)">💬</button>
                  </span>
                </td>
                <td class="px-0 py-1 text-center text-gray-500 ${bt}">${s.passe ? '–' : s.annee + 1}</td>
                <td class="px-0 py-1 text-center border-r-2 border-dark-300/40 ${bt} ${isRetirement ? 'text-accent-amber font-bold' : 'text-gray-200'}">${s.age}</td>
                ${groupKeys.map((gk, i) => placCell(gk, i === groupKeys.length - 1 ? 'border-r-2 border-dark-300/40' : '')).join('')}
                <td class="px-1 py-0.5 text-center text-[9px] text-gray-400 font-semibold ${bt}">${fmtM(s.totalApports)}</td>
                <td class="px-1 py-0.5 text-center font-semibold text-[9px] ${bt} ${totalGain >= 0 ? 'text-accent-green/70' : 'text-red-400/70'}">${totalGain >= 0 ? '+' : ''}${fmtM(totalGain)}</td>
                <td class="px-1 py-0.5 text-center font-semibold text-accent-cyan border-r-2 border-dark-300/40 text-[9px] ${bt} proj-tip-wrap ${tipDir}">${fmtM(s.cashApresImpot)}<div class="text-[9px] text-gray-500 leading-tight font-normal">${fmtM(s.totalApports)}</div><div class="proj-tip"><div class="flex justify-between gap-3"><span class="text-gray-400">Placements</span><span class="text-gray-200">${formatCurrency(s.placements)}</span></div><div class="flex justify-between gap-3"><span class="text-gray-400">Apports</span><span class="text-gray-200">${formatCurrency(s.totalApports)}</span></div><div class="flex justify-between gap-3"><span class="text-gray-400">Impôts</span><span class="text-red-400">-${formatCurrency(s.totalTaxes)}</span></div><div class="border-t border-dark-400/40 mt-1 pt-1 flex justify-between gap-3"><span class="text-gray-300 font-medium">Net</span><span class="text-accent-cyan font-semibold">${formatCurrency(s.cashApresImpot)}</span></div></div></td>
                <td class="px-1 py-1 text-center text-[9px] text-gray-200 ${bt}">${fmtM(s.epargne)}</td>
                <td class="px-1 py-1 text-center text-[9px] text-gray-200 ${bt}">${fmtM(s.heritage)}</td>
                <td class="px-1 py-1 text-center text-[9px] text-gray-200 border-r-2 border-dark-300/40 ${bt}">${fmtM(s.immobilier)}</td>
                <td class="px-1 py-1 text-center font-semibold text-accent-green text-[9px] ${bt}">${fmtM(s.totalLiquiditesNettes)}</td>
                ${(() => {
                  const mvts = mouvementsParAnnee[s.calendarYear] || [];
                  const hasEntree = mvts.some(m => m.type === 'entree');
                  const hasDepense = mvts.some(m => m.type === 'depense');
                  const hasDonation = mvts.some(m => m.type === 'donation');
                  const netTotal = mvts.reduce((acc, m) => {
                    const v = Math.abs(Number(m.montant) || 0);
                    return acc + (m.type === 'depense' || m.type === 'donation' ? -v : v);
                  }, 0);
                  const rec = s.recyclage;
                  const ret = s.peeRetraite;
                  const indicators = [
                    hasDonation ? '<span class="text-yellow-400" title="Donation">&#9733;</span>' : '',
                    hasDepense ? '<span class="text-red-400" title="Dépense">&#9679;</span>' : '',
                    hasEntree ? '<span class="text-green-400" title="Rentrée">&#9679;</span>' : '',
                    rec ? '<span style="color:#B9A05C" title="Recyclage PEE">♻</span>' : '',
                    ret ? '<span style="color:#B9A05C" title="Retraite — PEE débloqué intégralement">🔓</span>' : ''
                  ].filter(Boolean).join('');
                  const tipContent = mvts.length > 0 ? mvts.map(m => {
                    const icon = m.type === 'donation' ? '⭐' : m.type === 'depense' ? '🔴' : '🟢';
                    const sign = m.type === 'depense' || m.type === 'donation' ? '-' : '+';
                    const src = m.source || '?';
                    const dst = m.destination || '?';
                    const note = m.note ? `<div class="text-cyan-400/80 text-[9px] italic ml-3">📝 ${m.note.replace(/</g, '&lt;')}</div>` : '';
                    const donInfo = m.type === 'donation' && m.donationType ? `<div class="text-yellow-400/60 text-[9px] ml-3">${{abattement_100k: 'Abattement 100k€', don_sarkozy: 'Don Sarkozy', demembrement: 'Démembrement NP', purge_pv_cto: 'Purge PV CTO', donation_av: 'Donation AV'}[m.donationType] || m.donationType}${m.beneficiaire ? ' → ' + m.beneficiaire : ''}</div>` : '';
                    return `<div class="flex justify-between gap-3"><span>${icon} ${sign}${formatCurrency(Math.abs(m.montant))}</span><span class="text-gray-500">${src} → ${dst}</span></div>${donInfo}${note}`;
                  }).join('<div class="border-t border-dark-400/30 my-1"></div>') : '';
                  let tipFinal = tipContent;
                  if (rec) {
                    const ligneRec = `<div class="flex justify-between gap-3"><span>♻ +${formatCurrency(rec.net)}</span><span class="text-gray-500">PEE → ${rec.cible}</span></div><div class="text-[9px] ml-3" style="color:#B9A05C">tranche débloquée ${formatCurrency(rec.brut)} − PS ${formatCurrency(rec.ps ?? rec.prelevements)}${rec.ir > 0 ? ` − IR ${formatCurrency(rec.ir)} <span style="color:#8F3A44">(retrait avant 5 ans)</span>` : ''}</div>`;
                    tipFinal = tipFinal ? tipFinal + '<div class="border-t border-dark-400/30 my-1"></div>' + ligneRec : ligneRec;
                  }
                  if (ret) {
                    const ligneRet = `<div class="flex justify-between gap-3"><span>🔓 +${formatCurrency(ret.net)}</span><span class="text-gray-500">PEE → ${ret.cible}</span></div><div class="text-[9px] ml-3" style="color:#B9A05C">retraite : PEE débloqué intégralement ${formatCurrency(ret.brut)} − PS ${formatCurrency(ret.ps)} · versé début ${s.calendarYear + 1}</div>`;
                    tipFinal = tipFinal ? tipFinal + '<div class="border-t border-dark-400/30 my-1"></div>' + ligneRet : ligneRet;
                  }
                  const affiche = mvts.length > 0 || rec || ret;
                  // Seuls les mouvements manuels affichent leur montant dans la
                  // colonne ; le ♻ recyclage et le 🔓 retraite restent des pictos
                  // dont le détail chiffré vit dans l'infobulle au survol
                  const totalAffiche = netTotal;
                  return `<td class="px-1 py-1 text-center text-[9px] ${bt} ${affiche ? 'proj-tip-wrap cursor-pointer' : ''} ${tipDir} mouv-cell" data-year="${s.calendarYear}"><div class="flex items-center justify-center gap-0.5"><span class="text-[9px] leading-none">${indicators}</span>${mvts.length > 0 ? `<span class="${totalAffiche > 0 ? 'text-green-400' : totalAffiche < 0 ? 'text-red-400' : 'text-gray-400'}">${totalAffiche > 0 ? '+' : ''}${formatCurrency(totalAffiche)}</span>` : (affiche ? '' : '<span class="text-gray-700">-</span>')}</div>${tipFinal ? `<div class="proj-tip" style="min-width:220px">${tipFinal}</div>` : ''}</td>`;
                })()}
                <td class="px-0 py-0 text-center text-[9px] border-l-2 border-dark-300/40 ${bt}"><input type="number" class="salaire-input w-full bg-transparent text-center text-[9px] ${salairesParAnnee[s.calendarYear] === 0 ? 'text-red-400' : 'text-purple-400'} border-0 outline-none focus:bg-dark-600/50 px-0 py-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" data-year="${s.calendarYear}" value="${salairesParAnnee[s.calendarYear] != null ? salairesParAnnee[s.calendarYear] : ''}" placeholder="-" step="100" min="0"></td>
                <td class="px-0 py-0 text-center text-[9px] ${bt}"><input type="number" class="autre-revenu-input w-full bg-transparent text-center text-[9px] ${autresRevenusParAnnee[s.calendarYear] === 0 ? 'text-red-400' : ''} border-0 outline-none focus:bg-dark-600/50 px-0 py-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" data-year="${s.calendarYear}" value="${autresRevenusParAnnee[s.calendarYear] != null ? autresRevenusParAnnee[s.calendarYear] : ''}" placeholder="-" step="100" style="${autresRevenusParAnnee[s.calendarYear] !== 0 ? 'color: rgb(163,190,100)' : ''}"></td>
                <td class="px-0 py-0 text-center text-[9px] ${bt}"><input type="number" class="pension-input w-full bg-transparent text-center text-[9px] ${pensionsParAnnee[s.calendarYear] === 0 ? 'text-red-400' : 'text-amber-400'} border-0 outline-none focus:bg-dark-600/50 px-0 py-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" data-year="${s.calendarYear}" value="${pensionsParAnnee[s.calendarYear] != null ? pensionsParAnnee[s.calendarYear] : ''}" placeholder="-" step="100" min="0"></td>
                <td class="px-1 py-1 text-center text-[9px] border-l-2 border-dark-300/40 ${bt} ${fire.isFire ? 'text-orange-400 font-semibold' : 'text-gray-400'}">${fire.rente > 0 ? fmtM(fire.rente) : '<span class="text-gray-700">-</span>'}</td>
                <td class="px-1 py-1 text-center text-[9px] text-gray-500 ${bt}">${fmtM(fire.depenses)}</td>
                <td class="px-1 py-1 text-center text-[9px] font-bold ${bt} ${fire.couvertureFire >= 1 ? 'text-orange-400' : fire.couvertureFire >= 0.8 ? 'text-yellow-400/80' : 'text-gray-500'}">${Math.round(fire.couvertureFire * 100)}%${isFireFirst ? ' 🔥' : ''}</td>
              </tr>
              ${ligneNotes(store, s.calendarYear, 18 + groupKeys.length)}`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Pour aller plus loin : quatre volets dans une seule carte accordéon -->
      <div class="card-dark rounded-xl overflow-hidden divide-y divide-dark-400/15">
      ${(() => {
        const fiscalSnap = snapshots[snapshots.length - 1];
        if (!fiscalSnap || groupKeys.length === 0) return '';

        const PFU = PFU_RATE;
        const PS = PS_RATE;
        const AV_ABAT = 4600;

        // Build fiscal rows from snapshot data
        const fiscalRows = groupKeys.map(gk => {
          const valeur = fiscalSnap.placementDetail[gk] || 0;
          const apports = fiscalSnap.placementApports[gk] || 0;
          const gains = fiscalSnap.placementGains[gk] || 0;
          const impot = fiscalSnap.placementTaxes?.[gk] || 0;
          const rate = fiscalSnap.placementTaxRates?.[gk] || 0;
          if (valeur === 0 && apports === 0) return null;

          // Determine regime label
          let regime = '';
          const gkLow = gk.toLowerCase();
          const psLabel = (PS * 100).toFixed(1).replace('.', ',') + '%';
          const pfuLabel = (PFU * 100).toFixed(1).replace('.', ',') + '%';
          if (gkLow.includes('pea')) {
            regime = rate <= PS + 0.01 ? `PS seul (${psLabel})` : `PFU (${pfuLabel})`;
          } else if (gkLow.includes('assurance') || gkLow === 'av') {
            regime = `PS seuls (${(AV_PS_RATE * 100).toFixed(1).replace('.', ',')}%) — transmission au décès`;
          } else if (gkLow.includes('pee')) {
            regime = `PS seul (${psLabel})`;
          } else if (gkLow.includes('livret') || gkLow.includes('épargne')) {
            regime = 'Exonéré';
          } else {
            regime = `PFU (${pfuLabel})`;
          }

          const net = valeur - impot;
          return { gk, valeur, apports, gains, regime, impot, net };
        }).filter(Boolean);

        // Totals
        const totVal = fiscalRows.reduce((s, r) => s + r.valeur, 0);
        const totAp = fiscalRows.reduce((s, r) => s + r.apports, 0);
        const totGains = fiscalRows.reduce((s, r) => s + r.gains, 0);
        const totImpot = fiscalRows.reduce((s, r) => s + r.impot, 0);
        const totNet = fiscalRows.reduce((s, r) => s + r.net, 0);

        return `
      <details class="group">
        <summary class="flex items-center justify-between gap-3 px-3 sm:px-5 py-3 cursor-pointer select-none hover:bg-dark-700/30 transition">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:rgba(31,58,95,.10)"><svg class="w-3.5 h-3.5" style="color:#1F3A5F" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2v16z"/></svg></span>
            <span class="text-sm font-semibold text-gray-200">Synth\u00e8se fiscale</span>
          </div>
          <div class="flex items-center gap-2.5 shrink-0">
            <span class="text-[10px] text-gray-500 tabular-nums hidden sm:inline">Net ${fmtM(totNet)} \u00b7 fin ${fiscalSnap.calendarYear} \u00b7 \u00e0 jour auto</span>
            <svg class="w-4 h-4 text-gray-500 shrink-0 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </div>
        </summary>
        <div class="px-3 sm:px-5 pb-5">
          <div class="overflow-x-auto">
            <table class="w-full text-sm min-w-[600px]">
              <thead class="bg-dark-800/50 text-gray-500 text-[10px] uppercase tracking-wider">
                <tr>
                  <th class="px-2 sm:px-3 py-1 text-left" title="Groupe de placements (PEA, CTO, AV, PEE, Crypto\u2026).">Enveloppe</th>
                  <th class="px-3 py-1 text-right" title="Valeur projet\u00e9e de l'enveloppe \u00e0 la fin de l'horizon.">Valeur</th>
                  <th class="px-3 py-1 text-right" title="Cumul des versements r\u00e9ellement effectu\u00e9s dans l'enveloppe.">Apports</th>
                  <th class="px-3 py-1 text-right" title="Gains latents : Valeur \u2212 Apports.">Plus-value</th>
                  <th class="px-3 py-1 text-center" title="Fiscalit\u00e9 applicable \u00e0 la sortie, selon l'enveloppe et son anciennet\u00e9 (PS seuls ou PFU).">R\u00e9gime fiscal</th>
                  <th class="px-3 py-1 text-right" title="Imp\u00f4t d\u00fb si tout \u00e9tait liquid\u00e9 \u00e0 cette date, au taux du r\u00e9gime affich\u00e9, sur la plus-value seulement.">Imp\u00f4t estim\u00e9</th>
                  <th class="px-3 py-1 text-right" title="Ce qu'il te resterait apr\u00e8s imp\u00f4t : Valeur \u2212 Imp\u00f4t estim\u00e9.">Net apr\u00e8s imp\u00f4t</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-dark-400/20">
                ${fiscalRows.map(r => `
                <tr class="hover:bg-dark-600/30 transition">
                  <td class="px-3 py-1 text-gray-200 font-medium text-[12px]">${r.gk}</td>
                  <td class="px-3 py-1 text-right text-gray-200 text-[12px]">${formatCurrency(r.valeur)}</td>
                  <td class="px-3 py-1 text-right text-gray-400 text-[12px]">${formatCurrency(r.apports)}</td>
                  <td class="px-3 py-1 text-right text-[12px] ${r.gains >= 0 ? 'text-gray-300' : 'text-red-400'}">${r.gains >= 0 ? '+' : ''}${formatCurrency(r.gains)}</td>
                  <td class="px-3 py-1 text-center text-[11px] text-gray-500">${r.regime}</td>
                  <td class="px-3 py-1 text-right text-red-400/80 text-[12px]">-${formatCurrency(r.impot)}</td>
                  <td class="px-3 py-1 text-right text-gray-200 font-semibold text-[12px]">${formatCurrency(r.net)}</td>
                </tr>`).join('')}
              </tbody>
              <tfoot class="border-t-2 border-dark-300/40">
                <tr class="font-semibold">
                  <td class="px-3 py-1.5 text-gray-300 uppercase text-[11px] tracking-wider">Total</td>
                  <td class="px-3 py-1.5 text-right text-gray-200 text-[12px]">${formatCurrency(totVal)}</td>
                  <td class="px-3 py-1.5 text-right text-gray-400 text-[12px]">${formatCurrency(totAp)}</td>
                  <td class="px-3 py-1.5 text-right text-[12px] ${totGains >= 0 ? 'text-gray-300' : 'text-red-400'}">${totGains >= 0 ? '+' : ''}${formatCurrency(totGains)}</td>
                  <td class="px-3 py-1.5 text-center text-gray-600 text-[11px]">\u2014</td>
                  <td class="px-3 py-1.5 text-right text-red-400 text-[12px]">-${formatCurrency(totImpot)}</td>
                  <td class="px-3 py-1.5 text-right text-gray-100 text-[13px]">${formatCurrency(totNet)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p class="text-[10px] text-gray-600 mt-3">Estimation bas\u00e9e sur les r\u00e8gles fiscales 2026, recalcul\u00e9e \u00e0 chaque projection. PFU\u00a0=\u00a0${(PFU * 100).toFixed(1).replace('.', ',')}\u00a0% (IR 12,8\u00a0% + PS ${(PS * 100).toFixed(1).replace('.', ',')}\u00a0%). AV &gt;8\u00a0ans\u00a0: abattement de 4\u00a0600\u00a0\u20ac (c\u00e9libataire) sur les gains avant IR \u00e0 7,5\u00a0%. Livrets r\u00e9glement\u00e9s exon\u00e9r\u00e9s.</p>
        </div>
      </details>`;
      })()}

      <!-- Stratégie FIRE — collapsible -->
      ${(() => {
        if (snapshots.length === 0) return '';
        const fireSnap = fireFirstIdx >= 0 ? snapshots[fireFirstIdx] : null;
        const fireFd = fireFirstIdx >= 0 ? fireData[fireFirstIdx] : null;
        const lastSnap = snapshots[snapshots.length - 1];
        const lastFire = fireData[fireData.length - 1];
        // Patrimoine nécessaire AT the FIRE year (with inflation), not at year 0
        const fireDepAtFire = fireFd ? fireFd.depenses : lastFire.depenses;
        const patrimoineNecessaire = fireDepAtFire / fireSwr;

        // Build withdrawal order from fiscal data at FIRE year (or last year)
        const refSnap = fireSnap || lastSnap;
        const withdrawalOrder = [];

        // 1. Épargne (livrets exonérés)
        const epar = refSnap.epargne || 0;
        if (epar > 0) {
          withdrawalOrder.push({ priority: 1, source: 'Épargne (Livrets)', valeur: epar, regime: 'Exonéré', taux: '0%', raison: 'Pas de plus-value, liquidité immédiate' });
        }

        // Group placements by fiscal regime for withdrawal ordering
        const gkData = groupKeys.map(gk => ({
          gk,
          valeur: refSnap.placementDetail[gk] || 0,
          apports: refSnap.placementApports[gk] || 0,
          gains: refSnap.placementGains[gk] || 0,
          taxes: refSnap.placementTaxes?.[gk] || 0,
          rate: refSnap.placementTaxRates?.[gk] || 0
        })).filter(d => d.valeur > 0);

        const psStr = (PS_RATE * 100).toFixed(1).replace('.', ',') + '%';
        const pfuStr = (PFU_RATE * 100).toFixed(1).replace('.', ',') + '%';
        const avStr = (PS_RATE * 100).toFixed(1).replace('.', ',') + '%';

        gkData.filter(d => d.gk === 'PEE').forEach(d => {
          withdrawalOrder.push({ priority: 2, source: d.gk, valeur: d.valeur, regime: 'PS seuls', taux: psStr, raison: 'Déblocable à la retraite, fiscalité réduite' });
        });

        gkData.filter(d => d.gk.startsWith('PEA')).forEach(d => {
          withdrawalOrder.push({ priority: 3, source: d.gk, valeur: d.valeur, regime: 'PS seuls (>5 ans)', taux: psStr, raison: 'PEA mature : seuls les PS s\'appliquent' });
        });

        gkData.filter(d => d.gk === 'Assurance Vie').forEach(d => {
          withdrawalOrder.push({ priority: 4, source: d.gk, valeur: d.valeur, regime: 'PS seuls', taux: avStr, raison: 'Transmission au décès : gains exonérés d\'IR, PS dus au dénouement' });
        });

        gkData.filter(d => d.gk.startsWith('CTO') || d.gk === 'Crypto').forEach(d => {
          withdrawalOrder.push({ priority: 5, source: d.gk, valeur: d.valeur, regime: 'PFU', taux: pfuStr, raison: 'Flat tax sur les plus-values' });
        });

        // Any remaining
        const coveredGks = new Set(withdrawalOrder.map(w => w.source));
        gkData.filter(d => !coveredGks.has(d.gk) && d.gk !== 'PEE').forEach(d => {
          withdrawalOrder.push({ priority: 6, source: d.gk, valeur: d.valeur, regime: 'Variable', taux: `${Math.round(d.rate * 100)}%`, raison: '' });
        });

        withdrawalOrder.sort((a, b) => a.priority - b.priority);

        // Apply user custom order if saved
        const savedOrder = params.fireWithdrawalOrder || [];
        if (savedOrder.length > 0) {
          withdrawalOrder.sort((a, b) => {
            const ia = savedOrder.indexOf(a.source);
            const ib = savedOrder.indexOf(b.source);
            if (ia === -1 && ib === -1) return 0;
            if (ia === -1) return 1;
            if (ib === -1) return -1;
            return ia - ib;
          });
        }

        const totalRetirable = withdrawalOrder.reduce((s, w) => s + w.valeur, 0);

        // Compute years of FIRE coverage by envelope
        const refDepenses = fireFd ? fireFd.depenses : fireDepBase;

        return `
      <details class="group">
        <summary class="flex items-center justify-between gap-3 px-3 sm:px-5 py-3 cursor-pointer select-none hover:bg-dark-700/30 transition">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-sm" style="background:rgba(168,90,46,.10)">🔥</span>
            <span class="text-sm font-semibold text-gray-200">Stratégie FIRE</span>
          </div>
          <div class="flex items-center gap-2.5 shrink-0">
            ${fireSnap ? `<span class="text-[10px] font-medium hidden sm:inline" style="color:#A85A2E">FIRE à ${fireSnap.age} ans (${fireSnap.calendarYear}) · à jour auto</span>` : '<span class="text-[10px] text-gray-500 hidden sm:inline">Non atteint sur l\'horizon · à jour auto</span>'}
            <svg class="w-4 h-4 text-gray-500 shrink-0 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </div>
        </summary>
        <div class="px-3 sm:px-5 pb-5 space-y-4">

          <!-- FIRE Summary -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div class="rounded-lg bg-dark-700/50 p-3 text-center">
              <p class="text-[10px] text-gray-500 uppercase tracking-wide mb-1">Date FIRE</p>
              <p class="text-lg font-bold ${fireSnap ? 'text-orange-400' : 'text-gray-500'}">${fireSnap ? `${fireSnap.calendarYear}` : '—'}</p>
              <p class="text-[10px] text-gray-500">${fireSnap ? `Âge ${fireSnap.age} · An ${fireSnap.annee + 1}` : 'Non atteint'}</p>
            </div>
            <div class="rounded-lg bg-dark-700/50 p-3 text-center">
              <p class="text-[10px] text-gray-500 uppercase tracking-wide mb-1">Patrimoine nécessaire</p>
              <p class="text-lg font-bold text-gray-200">${formatCurrency(patrimoineNecessaire)}</p>
              <p class="text-[10px] text-gray-500">Dép. ${formatCurrency(fireDepAtFire)}/an ÷ SWR ${(fireSwr * 100).toFixed(0)}%</p>
              ${fireDepAtFire > fireDepBase ? `<p class="text-[9px] text-gray-600">(${formatCurrency(fireDepBase)} + inflation)</p>` : ''}
            </div>
            <div class="rounded-lg bg-dark-700/50 p-3 text-center">
              <p class="text-[10px] text-gray-500 uppercase tracking-wide mb-1">Patrimoine au FIRE</p>
              <p class="text-lg font-bold text-accent-green">${fireSnap ? formatCurrency(fireSnap.totalLiquiditesNettes) : '—'}</p>
              <p class="text-[10px] text-gray-500">${fireSnap ? `Couverture FIRE ${Math.round(fireFd.couvertureFire * 100)}%` : ''}</p>
            </div>
            <div class="rounded-lg bg-dark-700/50 p-3 text-center">
              <p class="text-[10px] text-gray-500 uppercase tracking-wide mb-1">Revenus annuels</p>
              <p class="text-lg font-bold text-purple-400">${fireSnap ? formatCurrency(fireFd.rente + fireFd.salaire + fireFd.pension + fireFd.autre) : formatCurrency(lastFire.rente)}</p>
              <p class="text-[10px] text-gray-500">${fireSnap ? [fireFd.salaire > 0 ? `${formatCurrency(fireFd.salaire)} salaire` : '', fireFd.autre > 0 ? `${formatCurrency(fireFd.autre)} autre` : '', fireFd.pension > 0 ? `${formatCurrency(fireFd.pension)} pension` : '', `${formatCurrency(fireFd.rente)} rente`].filter(Boolean).join(' + ') : 'SWR uniquement'}</p>
            </div>
          </div>

          <!-- Withdrawal Order -->
          <div>
            <h3 class="text-sm font-semibold text-orange-400/80 mb-2 flex items-center gap-2">
              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3"/></svg>
              Ordre optimal de retrait
            </h3>
            <p class="text-[10px] text-gray-600 mb-2">Du moins taxé au plus taxé — à ${fireSnap ? `fin ${fireSnap.calendarYear}` : `fin ${lastSnap.calendarYear}`} (valeurs projetées)</p>
            <div class="overflow-x-auto">
              <table class="w-full text-sm min-w-[500px]">
                <thead class="bg-dark-800/50 text-gray-500 text-[10px] uppercase tracking-wider">
                  <tr>
                    <th class="px-2 py-1 text-center w-8" title="Ordre de retrait conseillé — glisse les lignes pour le changer.">#</th>
                    <th class="px-2 py-1 text-left" title="Enveloppe dans laquelle puiser la rente.">Source</th>
                    <th class="px-2 py-1 text-right" title="Valeur projetée de cette enveloppe au moment du FIRE.">Valeur</th>
                    <th class="px-2 py-1 text-center" title="Fiscalité applicable aux retraits de cette enveloppe.">Régime</th>
                    <th class="px-2 py-1 text-center" title="Taux d'imposition des gains retirés.">Taux</th>
                    <th class="px-2 py-1 text-left" title="Pourquoi cette enveloppe passe avant les suivantes.">Raison</th>
                  </tr>
                </thead>
                <tbody id="fire-withdrawal-tbody" class="divide-y divide-dark-400/20">
                  ${withdrawalOrder.map((w, i) => `
                  <tr class="hover:bg-dark-600/30 transition cursor-grab active:cursor-grabbing fire-wd-row" draggable="true" data-wd-source="${w.source}">
                    <td class="px-1 py-0.5 text-center text-orange-400/60 font-bold text-[11px]">
                      <svg class="w-3 h-3 text-gray-600/40 inline-block mr-0.5" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/></svg>${i + 1}
                    </td>
                    <td class="px-2 py-0.5 text-gray-200 font-medium text-[12px]">${w.source}</td>
                    <td class="px-2 py-0.5 text-right text-gray-200 text-[12px]">${formatCurrency(w.valeur)}</td>
                    <td class="px-2 py-0.5 text-center text-[11px] text-gray-400">${w.regime}</td>
                    <td class="px-2 py-0.5 text-center text-[11px] font-semibold ${w.taux === '0%' ? 'text-accent-green' : parseFloat(w.taux) <= 17.5 ? 'text-yellow-400' : 'text-red-400/70'}">${w.taux}</td>
                    <td class="px-2 py-0.5 text-[10px] text-gray-500">${w.raison}</td>
                  </tr>`).join('')}
                </tbody>
                <tfoot class="border-t-2 border-dark-300/40">
                  <tr class="font-semibold">
                    <td class="px-2 py-1.5"></td>
                    <td class="px-2 py-1.5 text-gray-300 uppercase text-[11px]">Total retirable</td>
                    <td class="px-2 py-1.5 text-right text-gray-100 text-[13px]">${formatCurrency(totalRetirable)}</td>
                    <td colspan="3" class="px-2 py-1.5 text-[11px] text-gray-500">≈ ${refDepenses > 0 ? Math.floor(totalRetirable / refDepenses) : '∞'} ans de dépenses</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <!-- Decumulation Simulation — disabled pending donation integration -->
          ${(() => { return ''; /* TODO: réactiver quand le plan de donation sera intégré */
            // Use FIRE year snapshot as starting point, or fall back to "retraite souhaitée" age
            const ageRetraiteSouhaitee = params.ageRetraiteSouhaitee || 60;
            const ageFinAnnee = ageFinAnneeDepuis(store.get('userInfo'), params);
            const startIdx = fireFirstIdx >= 0 ? fireFirstIdx : snapshots.findIndex(s => s.age >= ageRetraiteSouhaitee);
            if (startIdx < 0) return '<p class="text-[10px] text-gray-600">Aucun point de départ FIRE trouvé dans l\'horizon de projection.</p>';
            const startSnap = snapshots[startIdx];
            const endAge = 85;
            const yearsToSim = endAge - startSnap.age;
            if (yearsToSim <= 0) return '';

            // Compute average rendement per group from placements
            const placList = (store.getAll().actifs?.placements || []);
            const groupRend = {};
            const groupRendCount = {};
            placList.forEach(p => {
              const gk = getPlacementGroupKey(p);
              const rend = rendementPlacements[p.id] !== undefined ? rendementPlacements[p.id] : (Number(p.rendement) || 0.05);
              const frais = (Number(p.fraisAnnuels) || 0) / 100;
              groupRend[gk] = (groupRend[gk] || 0) + (rend - frais);
              groupRendCount[gk] = (groupRendCount[gk] || 0) + 1;
            });
            Object.keys(groupRend).forEach(k => { groupRend[k] = groupRend[k] / groupRendCount[k]; });
            const rendEpargne = (() => {
              const ep = store.get('actifs.epargne') || [];
              if (ep.length === 0) return 0.02;
              let wt = 0, ws = 0;
              ep.forEach(e => { const s = Number(e.solde)||0; wt += (Number(e.tauxInteret)||0.02)*s; ws += s; });
              return ws > 0 ? wt/ws : 0.02;
            })();

            // Withdrawal order: keys in priority (CTO BB excluded = reserved for donation)
            const withdrawKeys = ['Épargne', 'PEE', 'CTO TR', 'Crypto', 'PEA ETF', 'PEA Actions', 'Assurance Vie'];
            const reservedKeys = ['CTO BB']; // Reserved for donation, not withdrawn

            // Tax rates per group key
            const taxRates = {};
            groupKeys.forEach(gk => {
              const gkL = gk.toLowerCase();
              if (gkL.includes('pea')) taxRates[gk] = PS_RATE;
              else if (gkL.includes('assurance') || gkL === 'av') taxRates[gk] = PS_RATE;
              else if (gkL.includes('pee')) taxRates[gk] = PS_RATE;
              else if (gkL.includes('livret') || gkL.includes('épargne')) taxRates[gk] = 0;
              else taxRates[gk] = PFU_RATE;
            });
            taxRates['Épargne'] = 0;

            // Init balances from FIRE snapshot
            const balances = {};
            groupKeys.forEach(gk => {
              balances[gk] = startSnap.placementDetail[gk] || 0;
            });
            balances['Épargne'] = startSnap.epargne || 0;

            // All keys that exist with a balance
            const allKeys = ['Épargne', ...groupKeys];

            // Simulate year by year
            const simRows = [];
            for (let y = 0; y <= yearsToSim; y++) {
              const age = startSnap.age + y;
              const calYear = startSnap.calendarYear + y;
              const depenses = fireDepBase * Math.pow(1 + fireInflation, startSnap.annee + y + resteFire);

              // Salaire + Autre + Pension from year-based data
              const salaire = Number(salairesParAnnee[calYear]) || 0;
              const pension = Number(pensionsParAnnee[calYear]) || 0;
              const autre = Number(autresRevenusParAnnee[calYear]) || 0;

              let besoinNet = Math.max(0, depenses - salaire - pension - autre);
              const withdrawals = {};
              allKeys.forEach(k => { withdrawals[k] = 0; });

              // Withdraw in priority order
              const orderedKeys = [...withdrawKeys.filter(k => allKeys.includes(k))];
              // Add any remaining keys not in withdraw or reserved
              allKeys.forEach(k => {
                if (!orderedKeys.includes(k) && !reservedKeys.includes(k) && k !== 'Épargne') orderedKeys.push(k);
              });

              let remaining = besoinNet;
              for (const k of orderedKeys) {
                if (remaining <= 0) break;
                const available = balances[k] || 0;
                if (available <= 0) continue;
                // For taxed envelopes: need to withdraw more to get net amount
                const rate = taxRates[k] || 0;
                const apports = k !== 'Épargne' ? (startSnap.placementApports?.[k] || 0) : 0;
                const gainRatio = available > apports ? (available - apports) / available : 0;
                const effectiveTax = rate * gainRatio; // Tax only on gains portion
                const grossNeeded = remaining / (1 - effectiveTax);
                const withdrawal = Math.min(grossNeeded, available);
                const taxOnWithdrawal = withdrawal * gainRatio * rate;
                const netWithdrawal = withdrawal - taxOnWithdrawal;
                withdrawals[k] = withdrawal;
                balances[k] -= withdrawal;
                remaining -= netWithdrawal;
              }

              const totalPatrimoine = allKeys.reduce((s, k) => s + Math.max(0, balances[k]), 0);

              simRows.push({
                age, calYear, depenses, salaire, autre, pension, besoinNet,
                withdrawals: { ...withdrawals },
                balances: { ...balances },
                totalPatrimoine,
                depleted: totalPatrimoine <= 0
              });

              if (totalPatrimoine <= 0) break;

              // Apply growth for next year (remaining balances grow)
              allKeys.forEach(k => {
                if (balances[k] <= 0) return;
                const rend = k === 'Épargne' ? rendEpargne : (groupRend[k] || 0.05);
                balances[k] *= (1 + rend);
              });
            }

            // Determine which columns to show (only groups with balance > 0)
            const visibleKeys = allKeys.filter(k => {
              return simRows.some(r => (r.balances[k] || 0) > 0 || (r.withdrawals[k] || 0) > 0);
            });

            const depletedYear = simRows.find(r => r.depleted);

            // Build HTML with string concatenation to avoid nested template literal issues
            let simHtml = '<div class="mt-2">';
            simHtml += '<h3 class="text-sm font-semibold text-orange-400/80 mb-2 flex items-center gap-2">';
            simHtml += '<svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>';
            simHtml += 'Simulation de décumulation</h3>';
            simHtml += '<p class="text-[10px] text-gray-600 mb-1">Départ ' + (fireSnap ? 'FIRE' : 'souhaité') + ' à ' + startSnap.age + ' ans (' + startSnap.calendarYear + ') → 85 ans. CTO BB exclu (réservé donation). Enveloppes non consommées continuent de croître.</p>';
            if (depletedYear) {
              simHtml += '<p class="text-[10px] text-red-400 font-medium mb-2">⚠ Patrimoine épuisé à ' + depletedYear.age + ' ans (' + depletedYear.calYear + ')</p>';
            } else {
              simHtml += '<p class="text-[10px] text-accent-green font-medium mb-2">✓ Patrimoine suffisant jusqu\'à 85 ans — solde final : ' + formatCurrency(simRows[simRows.length-1].totalPatrimoine) + '</p>';
            }
            simHtml += '<div class="overflow-x-auto"><table class="w-full text-[9px] min-w-[700px]">';
            simHtml += '<thead class="bg-dark-800/50 text-gray-500 text-[9px] uppercase tracking-wider"><tr>';
            simHtml += '<th class="px-1.5 py-1.5 text-center">Année</th>';
            simHtml += '<th class="px-1.5 py-1.5 text-center">Âge</th>';
            simHtml += '<th class="px-1.5 py-1.5 text-right">Dépenses</th>';
            simHtml += '<th class="px-1.5 py-1.5 text-right">Salaire</th>';
            simHtml += '<th class="px-1.5 py-1.5 text-right" style="color:rgb(163,190,100)">Autre</th>';
            simHtml += '<th class="px-1.5 py-1.5 text-right">Pension</th>';
            simHtml += '<th class="px-1.5 py-1.5 text-right border-r border-dark-300/40">Besoin net</th>';
            visibleKeys.forEach(k => {
              simHtml += '<th class="px-1.5 py-1.5 text-right ' + (reservedKeys.includes(k) ? 'text-pink-400/60' : '') + '">' + k + '</th>';
            });
            simHtml += '<th class="px-1.5 py-1.5 text-right border-l border-dark-300/40 font-semibold">Total</th>';
            simHtml += '</tr></thead><tbody class="divide-y divide-dark-400/20">';

            const firstRevenueIdx = simRows.findIndex(x => (x.salaire > 0 || x.autre > 0 || x.pension > 0));
            simRows.forEach((r, i) => {
              const hasRevenue = r.salaire > 0 || r.autre > 0 || r.pension > 0;
              const isDepleted = r.depleted;
              const isFiveYear = i > 0 && i % 5 === 0;
              const rowCls = isDepleted ? 'bg-red-500/10' : (hasRevenue && i === firstRevenueIdx) ? 'bg-amber-500/5' : '';
              const bt = isFiveYear ? 'border-t border-dark-300/30' : '';
              simHtml += '<tr class="hover:bg-dark-600/30 transition ' + rowCls + '">';
              simHtml += '<td class="px-1.5 py-1 text-center text-gray-400 ' + bt + '">' + r.calYear + '</td>';
              simHtml += '<td class="px-1.5 py-1 text-center font-medium ' + bt + ' text-gray-200">' + r.age + '</td>';
              simHtml += '<td class="px-1.5 py-1 text-right text-gray-400 ' + bt + '">' + formatCurrency(r.depenses) + '</td>';
              simHtml += '<td class="px-1.5 py-1 text-right ' + bt + ' ' + (r.salaire > 0 ? 'text-purple-400/80' : 'text-gray-700') + '">' + (r.salaire > 0 ? formatCurrency(r.salaire) : '—') + '</td>';
              simHtml += '<td class="px-1.5 py-1 text-right ' + bt + '" style="' + (r.autre > 0 ? 'color:rgb(163,190,100)' : 'color:rgb(55,65,81)') + '">' + (r.autre > 0 ? formatCurrency(r.autre) : '—') + '</td>';
              simHtml += '<td class="px-1.5 py-1 text-right ' + bt + ' ' + (r.pension > 0 ? 'text-amber-400/80' : 'text-gray-700') + '">' + (r.pension > 0 ? formatCurrency(r.pension) : '—') + '</td>';
              simHtml += '<td class="px-1.5 py-1 text-right font-medium text-gray-300 border-r border-dark-300/40 ' + bt + '">' + formatCurrency(r.besoinNet) + '</td>';
              visibleKeys.forEach(k => {
                const bal = r.balances[k] || 0;
                const w = r.withdrawals[k] || 0;
                const isReserved = reservedKeys.includes(k);
                const cls = isReserved ? 'text-pink-300/50' : bal > 0 ? 'text-gray-300' : 'text-gray-700';
                simHtml += '<td class="px-1.5 py-1 text-right ' + bt + ' ' + cls + '">';
                simHtml += (bal > 0 || w > 0) ? formatCurrency(bal) : '—';
                if (w > 0) simHtml += '<div class="text-[9px] text-red-400/70">-' + formatCurrency(w) + '</div>';
                simHtml += '</td>';
              });
              simHtml += '<td class="px-1.5 py-1 text-right font-semibold border-l border-dark-300/40 ' + bt + ' ' + (isDepleted ? 'text-red-400' : 'text-accent-green') + '">' + formatCurrency(r.totalPatrimoine) + '</td>';
              simHtml += '</tr>';
            });

            simHtml += '</tbody></table></div></div>';
            return simHtml;
          })()}

        </div>
      </details>`;
      })()}

      <!-- Stratégie d'investissement — éditable -->
      ${(() => {
        // Compute real data for strategy defaults
        const state = store.getAll();
        const allPlac = state.actifs?.placements || [];
        const revenus = (state.revenus || []).reduce((s, i) => s + (Number(i.montantMensuel) || 0), 0);
        const depenses = (state.depenses || []).reduce((s, i) => s + (Number(i.montantMensuel) || 0), 0);
        const mensualitesEmprunt = (state.passifs?.emprunts || []).reduce((s, e) => s + (Number(e.mensualite) || 0), 0);
        const capaciteEpargne = revenus - depenses - mensualitesEmprunt;

        // Group DCA by group key
        const dcaByGroup = {};
        allPlac.forEach(p => {
          const gk = getPlacementGroupKey(p);
          const base = Number(p.dcaMensuel) || 0;
          const maxOverride = (p.dcaOverrides || []).reduce((m, ov) => Math.max(m, Number(ov.dcaMensuel) || 0), 0);
          const dca = Math.max(base, maxOverride);
          if (dca > 0) dcaByGroup[gk] = (dcaByGroup[gk] || 0) + dca;
        });

        // PEA total apports
        const peaApports = allPlac
          .filter(p => (p.enveloppe || p.type || '').startsWith('PEA'))
          .reduce((s, p) => s + ((Number(p.valeur) || 0) || (Number(p.apport) || 0)), 0);

        // Heritage total
        const hTotal = heritageItems.reduce((s, h) => s + (Number(h.montant) || 0), 0);
        const hYears = heritageItems.map(h => h.dateInjection ? new Date(h.dateInjection).getFullYear() : '?');

        return `
      <details class="group">
        <summary class="flex items-center justify-between gap-3 px-3 sm:px-5 py-3 cursor-pointer select-none hover:bg-dark-700/30 transition">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:rgba(185,160,92,.12)"><svg class="w-3.5 h-3.5" style="color:#8A702E" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg></span>
            <span class="text-sm font-semibold text-gray-200">Ma stratégie d'investissement</span>
          </div>
          <div class="flex items-center gap-2.5 shrink-0">
            <span class="text-[10px] text-gray-500 italic hidden sm:inline">tes notes libres — le seul volet à remplir toi-même</span>
            <svg class="w-4 h-4 text-gray-500 shrink-0 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </div>
        </summary>
        <div class="px-3 sm:px-5 pb-5 space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <h3 class="text-sm font-semibold text-teal-400 mb-2">Répartition investissements 2027</h3>
              <div id="strat-repinvest2027" contenteditable="true" class="editable-block min-h-[48px] p-2 sm:p-3 rounded-lg row-item text-xs text-gray-300 leading-snug whitespace-pre-wrap" data-placeholder="Saisir votre répartition 2027...">${(params.strategie?.repinvest2027 || '').replace(/</g, '&lt;') || '<span class=&quot;text-gray-600 italic pointer-events-none&quot;>Saisir votre répartition 2027...</span>'}</div>
            </div>
            <div>
              <h3 class="text-sm font-semibold text-orange-400 mb-2">Stratégie Donation</h3>
              <div id="strat-donation" contenteditable="true" class="editable-block min-h-[48px] p-2 sm:p-3 rounded-lg row-item text-xs text-gray-300 leading-snug whitespace-pre-wrap" data-placeholder="Saisir votre stratégie donation...">${(params.strategie?.donation || '').replace(/</g, '&lt;') || '<span class=&quot;text-gray-600 italic pointer-events-none&quot;>Saisir votre stratégie donation...</span>'}</div>
            </div>
            <div>
              <h3 class="text-sm font-semibold text-rose-400 mb-2">Stratégie FIRE</h3>
              <div id="strat-fire" contenteditable="true" class="editable-block min-h-[48px] p-2 sm:p-3 rounded-lg row-item text-xs text-gray-300 leading-snug whitespace-pre-wrap" data-placeholder="Saisir votre stratégie FIRE...">${(params.strategie?.fire || '').replace(/</g, '&lt;') || '<span class=&quot;text-gray-600 italic pointer-events-none&quot;>Saisir votre stratégie FIRE...</span>'}</div>
            </div>
          </div>
        </div>
      </details>`;
      })()}

      <!-- Formules de calcul -->
      <details class="group">
        <summary class="flex items-center justify-between gap-3 px-3 sm:px-5 py-3 cursor-pointer select-none hover:bg-dark-700/30 transition">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:rgba(47,107,79,.10)"><svg class="w-3.5 h-3.5" style="color:#2F6B4F" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg></span>
            <span class="text-sm font-semibold text-gray-200">Comment sont calculées les projections</span>
          </div>
          <div class="flex items-center gap-2.5 shrink-0">
            <span class="text-[10px] text-gray-500 hidden sm:inline">formules & fiscalité · à jour auto</span>
            <svg class="w-4 h-4 text-gray-500 shrink-0 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </div>
        </summary>
        <div class="px-3 sm:px-5 pb-5 space-y-4 text-sm text-gray-400 leading-relaxed">

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="p-3 rounded-lg bg-dark-800/30 border border-dark-400/15">
              <h3 class="text-accent-green font-semibold mb-1">Intérêts composés (placements)</h3>
              <p>Chaque mois : <code class="text-gray-300 bg-dark-900/60 px-1 rounded">valeur × (1 + rendement / 12)</code></p>
              <p class="mt-1 text-xs text-gray-500">Le DCA mensuel est ajouté <em>avant</em> la croissance du mois. L'effet boule de neige : les intérêts génèrent eux-mêmes des intérêts.</p>
            </div>

            <div class="p-3 rounded-lg bg-dark-800/30 border border-dark-400/15">
              <h3 class="text-accent-amber font-semibold mb-1">Plafond PEA (150 000 €)</h3>
              <p>Seuls les <em>versements</em> comptent (pas les gains). Quand le plafond est atteint, le DCA excédentaire bascule automatiquement vers le CTO.</p>
              <p class="mt-1 text-xs text-gray-500">Les gains dans le PEA ne sont pas plafonnés : votre PEA peut valoir bien plus que 150k€.</p>
            </div>

            <div class="p-3 rounded-lg bg-dark-800/30 border border-dark-400/15">
              <h3 class="text-accent-cyan font-semibold mb-1">Fiscalité PEA (après 5 ans)</h3>
              <p>Prélèvements sociaux seuls : <code class="text-gray-300 bg-dark-900/60 px-1 rounded">gains × ${(PS_RATE*100).toFixed(1)}%</code></p>
              <p class="mt-1 text-xs text-gray-500">Avant 5 ans, c'est la flat tax complète (${(PFU_RATE*100).toFixed(1)}%). Après 5 ans, exonération d'IR → seuls les PS (${(PS_RATE*100).toFixed(1)}%) s'appliquent.</p>
            </div>

            <div class="p-3 rounded-lg bg-dark-800/30 border border-dark-400/15">
              <h3 class="text-blue-400 font-semibold mb-1">Flat Tax CTO / Crypto (${(PFU_RATE*100).toFixed(1)}%)</h3>
              <p>Sur les plus-values : <code class="text-gray-300 bg-dark-900/60 px-1 rounded">gains × ${(PFU_RATE*100).toFixed(1)}%</code></p>
              <p class="mt-1 text-xs text-gray-500">Le PFU = 12,8% d'IR + ${(PS_RATE*100).toFixed(1)}% de prélèvements sociaux. Appliqué uniquement sur les gains, pas sur le capital investi.</p>
            </div>

            <div class="p-3 rounded-lg bg-dark-800/30 border border-dark-400/15">
              <h3 class="text-teal-400 font-semibold mb-1">Assurance Vie</h3>
              <p>Transmission au décès : <code class="text-gray-300 bg-dark-900/60 px-1 rounded">gains × ${(AV_PS_RATE*100).toFixed(1)}% (PS seuls)</code></p>
              <p class="mt-1 text-xs text-gray-500">Hypothèse : le contrat n'est jamais racheté et est transmis aux enfants au décès. Les gains sont exonérés d'IR ; seuls les prélèvements sociaux sont dus au dénouement. Abattement transmission : 152 500 € par bénéficiaire (versements avant 70 ans), puis 20%.</p>
            </div>

            <div class="p-3 rounded-lg bg-dark-800/30 border border-dark-400/15">
              <h3 class="text-emerald-400 font-semibold mb-1">PEE</h3>
              <p>Prélèvements sociaux uniquement : <code class="text-gray-300 bg-dark-900/60 px-1 rounded">gains × ${(PS_RATE*100).toFixed(1)}%</code></p>
              <p class="mt-1 text-xs text-gray-500">Le PEE est exonéré d'IR après 5 ans de blocage. Seuls les PS (${(PS_RATE*100).toFixed(1)}%) s'appliquent.</p>
            </div>

            <div class="p-3 rounded-lg bg-dark-800/30 border border-dark-400/15">
              <h3 class="text-pink-400 font-semibold mb-1">Immobilier</h3>
              <p>Croissance annuelle : <code class="text-gray-300 bg-dark-900/60 px-1 rounded">valeur × (1 + rendement immo)</code></p>
              <p class="mt-1 text-xs text-gray-500">Appliqué proportionnellement au nombre de mois restants la 1ère année.</p>
            </div>

            <div class="p-3 rounded-lg bg-dark-800/30 border border-dark-400/15">
              <h3 class="text-purple-400 font-semibold mb-1">Épargne (livrets)</h3>
              <p>Croissance annuelle : <code class="text-gray-300 bg-dark-900/60 px-1 rounded">solde × (1 + taux moyen pondéré)</code></p>
              <p class="mt-1 text-xs text-gray-500">Le taux est la moyenne pondérée par le solde de chaque livret. Les intérêts des livrets réglementés sont nets d'impôt.</p>
            </div>

            <div class="p-3 rounded-lg bg-dark-800/30 border border-dark-400/15">
              <h3 class="text-gray-300 font-semibold mb-1">Inflation</h3>
              <p>Les revenus et dépenses augmentent chaque année : <code class="text-gray-300 bg-dark-900/60 px-1 rounded">montant × (1 + inflation)</code></p>
              <p class="mt-1 text-xs text-gray-500">Simule la hausse du coût de la vie. Les placements ne sont pas ajustés (rendement nominal).</p>
            </div>

            <div class="p-3 rounded-lg bg-dark-800/30 border border-dark-400/15">
              <h3 class="text-gray-300 font-semibold mb-1">Net d'impôts (toutes enveloppes)</h3>
              <p><code class="text-gray-300 bg-dark-900/60 px-1 rounded">Σ valeur placements − Σ impôts sur gains (par enveloppe)</code></p>
              <p class="mt-1 text-xs text-gray-500">C'est ce que vous toucheriez si vous vendiez tout aujourd'hui. Chaque enveloppe est taxée selon sa fiscalité propre : PEA (${(PS_RATE*100).toFixed(1)}% ou ${(PFU_RATE*100).toFixed(1)}%), AV (${(PS_RATE*100).toFixed(1)}%), CTO/Crypto (${(PFU_RATE*100).toFixed(1)}%), PEE (${(PS_RATE*100).toFixed(1)}%).</p>
            </div>
          </div>

        </div>
      </details>
      </div>
    </div>
  `;
}

function openActualisationModal(store, navigate, calendarYear, snapshots) {
  const placements = store.get('actifs.placements') || [];
  const params = store.get('parametres') || {};
  const actualisations = params.actualisations || {};
  const existing = actualisations[String(calendarYear)] || {};
  const existingPlac = existing.placements || {};

  // Find the snapshot for this year to show projected values.
  // Annee deja ecoulee (cloture validee debut janvier) : le 1er snapshot sert de reference.
  const snapshot = snapshots.find(s => s.calendarYear === calendarYear)
    || (calendarYear < (snapshots[0]?.calendarYear ?? Infinity) ? snapshots[0] : null);
  if (!snapshot) return;

  // Sort placements by table column order (GROUP_KEY_ORDER)
  const GROUP_KEY_ORDER = ['PEA Actions', 'PEA ETF', 'PEA Autre', 'CTO TR', 'CTO BB', 'CTO', 'Crypto', 'Assurance Vie', 'PEE', 'PER', 'Livrets'];
  const sortedPlacements = [...placements].sort((a, b) => {
    const ga = getPlacementGroupKey(a);
    const gb = getPlacementGroupKey(b);
    const ia = GROUP_KEY_ORDER.indexOf(ga);
    const ib = GROUP_KEY_ORDER.indexOf(gb);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  const existingApports = existing.apports || {};
  const placementRows = sortedPlacements.map(p => {
    const projValue = snapshot.placementById?.[p.id] || 0;
    const projApport = snapshot.apportById?.[p.id] || 0;
    const realValue = existingPlac[p.id] !== undefined ? existingPlac[p.id] : '';
    const realApport = existingApports[p.id] !== undefined ? existingApports[p.id] : '';
    const env = p.enveloppe || '';
    const cat = p.categorie || '';
    const label = p.nom || `${env} ${cat}`.trim();
    return `
      <div class="py-2 border-b border-dark-400/20" data-actu-ligne="${p.id}">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-sm text-gray-200 truncate">${label}</div>
            <div class="text-[10px] text-gray-500">${getPlacementGroupKey(p)} · Projeté : ${formatCurrency(projValue)} (dont investi ${formatCurrency(projApport)})</div>
            <div class="text-[11px] mt-0.5" data-actu-origine="${p.id}"></div>
          </div>
          <span data-actu-gain="${p.id}" class="text-[11px] font-bold tabular-nums whitespace-nowrap"></span>
        </div>
        <div class="flex gap-2 mt-1.5">
          <div class="flex-1">
            <label class="block text-[9px] uppercase tracking-wider font-semibold text-gray-500 mb-0.5">Valeur au 31/12</label>
            <input type="number" name="plac-${p.id}" value="${realValue}"
              placeholder="projeté ${formatCurrency(projValue).replace(/[^\d\s]/g, '').trim()}"
              class="input-field w-full placeholder-gray-700" step="0.01">
          </div>
          <div class="flex-1">
            <label class="block text-[9px] uppercase tracking-wider font-semibold text-gray-500 mb-0.5">Investi cumulé (apports)</label>
            <input type="number" name="inv-${p.id}" value="${realApport}"
              placeholder="projeté ${formatCurrency(projApport).replace(/[^\d\s]/g, '').trim()}"
              class="input-field w-full placeholder-gray-700" step="0.01">
          </div>
        </div>
      </div>
    `;
  }).join('');

  const body = `
    <p class="text-xs text-gray-500 mb-4">Saisis les chiffres réels de fin ${calendarYear} : la <span class="text-gray-300 font-medium">valeur totale</span> de chaque ligne (mise + gains, le « Total » affiché par ton courtier) et ton <span class="text-gray-300 font-medium">investi cumulé</span> réel (tous tes apports depuis le début — DCA et versements exceptionnels). Le gain ou la perte se calcule tout seul, et les années suivantes se projettent depuis ces bases. Les champs vides conservent les valeurs projetées.</p>

    <div class="mb-4">
      <div class="flex items-center justify-between gap-2 mb-2">
        <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-wider">Placements</h4>
        ${autourDeLaFin(calendarYear) ? '<button type="button" id="actu-remplir" class="btn-ghost">Reprendre Performance</button>' : ''}
      </div>
      <div class="max-h-[40vh] overflow-y-auto pr-1">
        ${placementRows}
      </div>
      <div id="actu-controle" class="text-xs leading-relaxed mt-3"></div>
    </div>

    <div class="border-t border-dark-400/30 pt-4 space-y-3">
      <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Autres actifs</h4>
      <div class="flex items-center gap-2">
        <label class="text-sm text-gray-300 flex-1">Épargne</label>
        <input type="number" name="actu-epargne" value="${existing.epargne !== undefined ? existing.epargne : ''}"
          placeholder="${formatCurrency(snapshot.epargne).replace(/[^\d\s]/g, '').trim()}"
          class="input-field w-28 placeholder-gray-700"
          step="0.01">
      </div>
      <div class="flex items-center gap-2">
        <label class="text-sm text-gray-300 flex-1">Immobilier</label>
        <input type="number" name="actu-immobilier" value="${existing.immobilier !== undefined ? existing.immobilier : ''}"
          placeholder="${formatCurrency(snapshot.immobilier).replace(/[^\d\s]/g, '').trim()}"
          class="input-field w-28 placeholder-gray-700"
          step="0.01">
      </div>
      <div class="flex items-center gap-2">
        <label class="text-sm text-gray-300 flex-1">Héritage</label>
        <input type="number" name="actu-heritage" value="${existing.heritage !== undefined ? existing.heritage : ''}"
          placeholder="${formatCurrency(snapshot.heritage || 0).replace(/[^\d\s]/g, '').trim()}"
          class="input-field w-28 placeholder-gray-700"
          step="0.01">
      </div>
      <div class="flex items-center gap-2">
        <label class="text-sm text-gray-300 flex-1">Mouvements</label>
        <input type="number" name="actu-mouvements" value="${existing.mouvements !== undefined ? existing.mouvements : ''}"
          placeholder="0"
          class="input-field w-28 placeholder-gray-700"
          step="0.01">
      </div>
    </div>

    ${Object.keys(existingPlac).length > 0 || Object.keys(existingApports).length > 0 || existing.epargne !== undefined || existing.immobilier !== undefined || existing.heritage !== undefined || existing.mouvements !== undefined
      ? '<div class="mt-4 pt-3 border-t border-dark-400/30"><button id="actu-clear" class="text-xs text-red-400 hover:text-red-300 transition">Supprimer cette actualisation</button></div>'
      : ''}
  `;

  const modal = openModal(`Actualiser fin ${calendarYear}`, body, () => {
    const modalBody = document.getElementById('modal-body');
    const actu = { placements: {} };
    let hasAny = false;

    // Collect placement values + real invested amounts
    actu.apports = {};
    placements.forEach(p => {
      const input = modalBody.querySelector(`[name="plac-${p.id}"]`);
      if (input && input.value !== '') {
        actu.placements[p.id] = Number(input.value);
        hasAny = true;
      }
      const inv = modalBody.querySelector(`[name="inv-${p.id}"]`);
      if (inv && inv.value !== '') {
        actu.apports[p.id] = Number(inv.value);
        hasAny = true;
      }
    });

    // Collect épargne/immobilier
    const eparInput = modalBody.querySelector('[name="actu-epargne"]');
    if (eparInput && eparInput.value !== '') {
      actu.epargne = Number(eparInput.value);
      hasAny = true;
    }
    const immoInput = modalBody.querySelector('[name="actu-immobilier"]');
    if (immoInput && immoInput.value !== '') {
      actu.immobilier = Number(immoInput.value);
      hasAny = true;
    }
    const heritageInput = modalBody.querySelector('[name="actu-heritage"]');
    if (heritageInput && heritageInput.value !== '') {
      actu.heritage = Number(heritageInput.value);
      hasAny = true;
    }
    const mouvementsInput = modalBody.querySelector('[name="actu-mouvements"]');
    if (mouvementsInput && mouvementsInput.value !== '') {
      actu.mouvements = Number(mouvementsInput.value);
      hasAny = true;
    }

    // Save
    const allActu = { ...actualisations };
    if (hasAny) {
      if (Object.keys(actu.placements).length === 0) delete actu.placements;
      if (Object.keys(actu.apports).length === 0) delete actu.apports;
      allActu[String(calendarYear)] = actu;
    } else {
      delete allActu[String(calendarYear)];
    }
    store.set('parametres.actualisations', allActu);
    navigate('projection');
  });

  // Gain/perte en direct sur chaque ligne : valeur − investi (saisis, sinon projetés)
  const majGainsActu = () => {
    sortedPlacements.forEach(p => {
      const el = modal.querySelector(`[data-actu-gain="${p.id}"]`);
      if (!el) return;
      const vIn = modal.querySelector(`[name="plac-${p.id}"]`);
      const iIn = modal.querySelector(`[name="inv-${p.id}"]`);
      const v = vIn && vIn.value !== '' ? Number(vIn.value) : null;
      const inv = iIn && iIn.value !== '' ? Number(iIn.value) : null;
      if (v == null && inv == null) { el.textContent = ''; return; }
      const g = (v != null ? v : (snapshot.placementById?.[p.id] || 0)) - (inv != null ? inv : (snapshot.apportById?.[p.id] || 0));
      el.textContent = `${g >= 0 ? '▲ +' : '▼ −'}${Math.abs(g).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €`;
      el.style.color = g >= 0 ? '#2F6B4F' : '#8F3A44';
    });
  };
  modal.querySelectorAll('[name^="plac-"], [name^="inv-"]').forEach(i => i.addEventListener('input', majGainsActu));
  majGainsActu();

  // ── Préremplissage autour du 31 décembre : rien n'est enregistré avant validation ──
  if (autourDeLaFin(calendarYear)) {
    const ok = modal.querySelector('#modal-confirm');
    if (ok) ok.textContent = `Valider fin ${calendarYear}`;
    const eur = (v) => v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
    const champ = (n) => modal.querySelector(`[name="${n}"]`);
    const dejaSaisi = Object.keys(existing).length > 0; // une saisie validée ne bouge que sur demande
    // Un champ n'est rempli que s'il est vide ou s'il l'a déjà été par nous (sauf demande explicite)
    const poser = (n, v, force) => { const c = champ(n); if (c && (force || (!dejaSaisi && c.value === '') || c.dataset.auto === c.value)) { c.value = v.toFixed(2); c.dataset.auto = c.value; } };
    let lien = null;
    const controle = () => {
      const zone = modal.querySelector('#actu-controle');
      if (!zone || !lien) return;
      const val = (n) => Number(champ(n)?.value) || 0, somme = (l, pre) => l.reduce((s, p) => s + val(pre + p.id), 0);
      const suivis = sortedPlacements.filter(p => lien.parPlacement[p.id]?.valeur !== undefined);
      const vides = sortedPlacements.filter(p => champ('plac-' + p.id)?.value === '');
      const v = somme(sortedPlacements, 'plac-'), i = somme(sortedPlacements, 'inv-'), pv = lien.lignes.filter(l => l.ok).reduce((s, l) => s + l.valeur, 0);
      const gains = Number(store.get('perfLive')?.gainsRealises) || 0;
      zone.replaceChildren();
      const ligne = (t, coul) => { const d = document.createElement('p'); d.textContent = t; d.className = 'mt-1 ' + (coul ? '' : 'text-gray-400'); if (coul) d.style.color = coul; zone.append(d); };
      if (v || i) ligne(`Total saisi : ${eur(v)}, dont ${eur(i)} investis${gains > 0 ? ` (${eur(gains)} de gains réinvestis compris)` : ''}.`);
      if (pv > 0 && suivis.length) {
        const ecart = somme(suivis, 'plac-') - pv;
        if (Math.abs(ecart) < 0.05) ligne(`✓ Identique à Performance (${eur(pv)}).`, '#2F6B4F');
        else ligne(`Performance affiche ${eur(pv)}. Il y a ${eur(Math.abs(ecart))} de ${ecart > 0 ? 'plus' : 'moins'} ici.`, '#8A5A1C');
      }
      if (lien.seules.length) ligne(`Dans Performance, mais sans placement correspondant ici : ${lien.seules.map(l => `${l.nom}${l.ok ? ` (${eur(l.valeur)})` : ''}`).join(', ')}.`, '#8A5A1C');
      if (vides.length) ligne(`À compléter à la main : ${vides.map(p => p.nom || p.enveloppe).join(', ')}. Laissé vide, c'est la valeur projetée qui compte.`, '#8A5A1C');
    };
    const remplir = (force) => {
      const lignes = lignesDuJour(store);
      lien = { ...rattacher(placements, lignes), lignes };
      for (const p of sortedPlacements) {
        const r = lien.parPlacement[p.id], o = modal.querySelector(`[data-actu-origine="${p.id}"]`);
        if (r && !r.manque) { poser('plac-' + p.id, r.valeur, force); if (r.investi > 0) poser('inv-' + p.id, r.investi, force); }
        if (!o) continue;
        const noms = r ? r.lignes.map(l => l.nom).join(' + ') : '';
        o.textContent = !lignes.length ? '' : !r ? 'Pas trouvé dans Performance' : r.manque ? `Performance : ${noms}, valeur incomplète` : `Performance : ${noms}${r.date ? `, cours du ${r.date.slice(8)}/${r.date.slice(5, 7)}` : ''}${r.lien === 'proche' ? ' (nom proche, vérifie)' : ''}`;
        o.style.color = r && !r.manque && r.lien !== 'proche' ? '#2F6B4F' : '#8A5A1C';
      }
      const epargne = store.get('actifs.epargne') || [], immo = (store.get('actifs.immobilier') || []).reduce((s, x) => s + (Number(x.valeurActuelle) || 0), 0);
      if (epargne.length) poser('actu-epargne', epargne.reduce((s, e) => s + (Number(e.solde) || 0), 0), force);
      if (immo > 0) poser('actu-immobilier', immo, force);
      majGainsActu();
      controle();
    };
    modal.addEventListener('input', controle);
    modal.querySelector('#actu-remplir')?.addEventListener('click', () => remplir(true));
    remplir(false);
    // Cours rafraîchis en arrière-plan : seuls les champs que tu n'as pas touchés suivent
    actualiserCours(store).then(change => { if (change && modal.isConnected) remplir(false); }).catch(() => { /* les derniers cours connus restent */ });
  }

  // Clear button
  modal.querySelector('#actu-clear')?.addEventListener('click', () => {
    const allActu = { ...actualisations };
    delete allActu[String(calendarYear)];
    store.set('parametres.actualisations', allActu);
    modal.remove();
    navigate('projection');
  });
}

function openActualisationMensuelleModal(store, navigate, snapshots) {
  const MOIS_FR = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const now = new Date();
  const monthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  const monthLabel = MOIS_FR[now.getMonth()] + ' ' + now.getFullYear();

  const placements = store.get('actifs.placements') || [];
  const allMensuel = store.get('actualisationsMensuelles') || {};
  const existing = allMensuel[monthKey] || {};
  const existingPlac = existing.placements || {};

  const snapshot = snapshots.find(s => s.annee === 0);
  if (!snapshot) return;

  const params = store.get('parametres') || {};
  const hasYearlyActu = !!(params.actualisations || {})[String(now.getFullYear())];

  const GROUP_KEY_ORDER = ['PEA Actions', 'PEA ETF', 'PEA Autre', 'CTO TR', 'CTO BB', 'CTO', 'Crypto', 'Assurance Vie', 'PEE', 'PER', 'Livrets'];
  const sortedPlacements = [...placements].sort((a, b) => {
    const ga = getPlacementGroupKey(a);
    const gb = getPlacementGroupKey(b);
    const ia = GROUP_KEY_ORDER.indexOf(ga);
    const ib = GROUP_KEY_ORDER.indexOf(gb);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  const placementRows = sortedPlacements.map(p => {
    const projValue = snapshot.placementById?.[p.id] || 0;
    const realValue = existingPlac[p.id] !== undefined ? existingPlac[p.id] : '';
    const env = p.enveloppe || '';
    const cat = p.categorie || '';
    const label = p.nom || `${env} ${cat}`.trim();
    return `
      <div class="flex items-center gap-2 py-2 border-b border-dark-400/20">
        <div class="flex-1 min-w-0">
          <div class="text-sm text-gray-200 truncate">${label}</div>
          <div class="text-[10px] text-gray-500">${getPlacementGroupKey(p)} · Projeté : ${formatCurrency(projValue)}</div>
        </div>
        <input type="number" name="plac-${p.id}" value="${realValue}"
          placeholder="${formatCurrency(projValue).replace(/[^\d\s]/g, '').trim()}"
          class="input-field w-28 placeholder-gray-700"
          step="1">
      </div>
    `;
  }).join('');

  // Monthly history for context
  const pastMonths = Object.keys(allMensuel).filter(k => k < monthKey).sort().slice(-3);
  const historyHtml = pastMonths.length > 0 ? `
    <div class="mt-4 pt-3 border-t border-dark-400/30">
      <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Historique récent</h4>
      ${pastMonths.map(mk => {
        const m = allMensuel[mk];
        const mDate = mk.split('-');
        const mLabel = MOIS_FR[parseInt(mDate[1]) - 1] + ' ' + mDate[0];
        const total = Object.values(m.placements || {}).reduce((s, v) => s + (Number(v) || 0), 0);
        return `<div class="flex justify-between text-[11px] py-0.5"><span class="text-gray-500">${mLabel}</span><span class="text-gray-300">${formatCurrency(total)} (placements)</span></div>`;
      }).join('')}
    </div>` : '';

  const warningHtml = hasYearlyActu ? `
    <div class="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-gray-300 mb-4">
      Une actualisation annuelle existe pour ${now.getFullYear()}. Les valeurs mensuelles ne seront pas utilisées pour la projection tant qu'elle est en place.
    </div>` : '';

  const hasData = Object.keys(existingPlac).length > 0 || existing.epargne !== undefined || existing.immobilier !== undefined;
  const clearBtn = hasData
    ? '<div class="mt-4 pt-3 border-t border-dark-400/30"><button id="actu-mensuel-clear" class="text-xs text-red-400 hover:text-red-300 transition">Supprimer cette actualisation</button></div>'
    : '';

  const body = `
    ${warningHtml}
    <p class="text-xs text-gray-500 mb-4">Saisissez les valeurs réelles de vos placements pour ${monthLabel}. Les champs vides conservent la valeur projetée.</p>

    <div class="mb-4">
      <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Placements</h4>
      <div class="max-h-[40vh] overflow-y-auto pr-1">
        ${placementRows}
      </div>
    </div>

    <div class="border-t border-dark-400/30 pt-4 space-y-3">
      <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Autres actifs</h4>
      <div class="flex items-center gap-2">
        <label class="text-sm text-gray-300 flex-1">Épargne</label>
        <input type="number" name="actu-epargne" value="${existing.epargne !== undefined ? existing.epargne : ''}"
          placeholder="${formatCurrency(snapshot.epargne).replace(/[^\d\s]/g, '').trim()}"
          class="input-field w-28 placeholder-gray-700"
          step="1">
      </div>
      <div class="flex items-center gap-2">
        <label class="text-sm text-gray-300 flex-1">Immobilier</label>
        <input type="number" name="actu-immobilier" value="${existing.immobilier !== undefined ? existing.immobilier : ''}"
          placeholder="${formatCurrency(snapshot.immobilier).replace(/[^\d\s]/g, '').trim()}"
          class="input-field w-28 placeholder-gray-700"
          step="1">
      </div>
    </div>

    ${historyHtml}
    ${clearBtn}
  `;

  const modal = openModal(`Actualisation — ${monthLabel}`, body, () => {
    const modalBody = document.getElementById('modal-body');
    const actu = { placements: {} };
    let hasAny = false;

    placements.forEach(p => {
      const input = modalBody.querySelector(`[name="plac-${p.id}"]`);
      if (input && input.value !== '') {
        actu.placements[p.id] = Number(input.value);
        hasAny = true;
      }
    });

    const eparInput = modalBody.querySelector('[name="actu-epargne"]');
    if (eparInput && eparInput.value !== '') {
      actu.epargne = Number(eparInput.value);
      hasAny = true;
    }
    const immoInput = modalBody.querySelector('[name="actu-immobilier"]');
    if (immoInput && immoInput.value !== '') {
      actu.immobilier = Number(immoInput.value);
      hasAny = true;
    }

    const updated = { ...allMensuel };
    if (hasAny) {
      if (Object.keys(actu.placements).length === 0) delete actu.placements;
      actu.date = new Date().toISOString();
      updated[monthKey] = actu;
    } else {
      delete updated[monthKey];
    }
    store.set('actualisationsMensuelles', updated);
    navigate('projection');
  });

  modal.querySelector('#actu-mensuel-clear')?.addEventListener('click', () => {
    const updated = { ...allMensuel };
    delete updated[monthKey];
    store.set('actualisationsMensuelles', updated);
    modal.remove();
    navigate('projection');
  });
}

function openTransferModal(store, navigate, editItem = null) {
  const placements = store.get('actifs.placements') || [];
  const heritageItems = store.get('heritage') || [];
  const currentYear = new Date().getFullYear();

  // Build dynamic source options from all placements + épargne + héritage
  // Include CTO overflow (virtual placement for PEA ceiling overflow)
  const sourceOptions = [
    { value: '__cat_pea__', label: 'PEA' },
    { value: '__cat_cto__', label: 'CTO (tous)' },
    { value: '__cat_cto_tr__', label: 'CTO TR' },
    { value: '__cat_cto_bb__', label: 'CTO BB' },
    { value: '__cat_bitcoin__', label: 'Bitcoin' },
    { value: '__cat_av__', label: 'Assurance Vie' },
    { value: '__cat_pee__', label: 'PEE' },
    { value: 'epargne', label: 'Epargne' },
    { value: 'surplus', label: 'Surplus' },
    { value: 'heritage', label: 'Héritage' },
    { value: '__donation__', label: 'Donation' }
  ];

  const destOptions = [
    { value: '__cat_pea__', label: 'PEA' },
    { value: '__cat_cto__', label: 'CTO (tous)' },
    { value: '__cat_cto_tr__', label: 'CTO TR' },
    { value: '__cat_cto_bb__', label: 'CTO BB' },
    { value: '__cat_bitcoin__', label: 'Bitcoin' },
    { value: '__cat_av__', label: 'Assurance Vie' },
    { value: '__cat_epargne__', label: 'Epargne' },
    { value: 'surplus', label: 'Surplus' },
    { value: '__donation__', label: 'Donation' }
  ];

  const title = editItem ? 'Modifier le transfert' : 'Planifier un transfert de capital';
  const body = `
    ${selectField('source', 'Source du capital', sourceOptions, editItem?.source || 'epargne')}
    ${selectField('destinationId', 'Destination (placement)', destOptions, editItem?.destinationId || '')}
    ${inputField('montant', 'Montant (€)', editItem?.montant || '', 'number', 'min="0" step="100" placeholder="50000"')}
    ${selectField('frequency', 'Fréquence', [
      { value: 'once', label: 'Une seule fois' },
      { value: 'monthly', label: 'Mensuel' },
      { value: 'annual', label: 'Annuel' }
    ], editItem?.frequency || 'once')}
    ${inputField('startYear', 'Année de début', editItem?.startYear || currentYear + 1, 'number', `min="${currentYear}" max="${currentYear + 50}" step="1"`)}
    <div id="transfer-end-year-wrapper">
      ${inputField('endYear', 'Année de fin (si récurrent)', editItem?.endYear || '', 'number', `min="${currentYear}" max="${currentYear + 50}" step="1" placeholder="Optionnel"`)}
    </div>
    <div class="p-3 bg-dark-800/50 rounded-lg text-xs text-gray-500 space-y-1 mt-2">
      <p><strong class="text-gray-400">Comment ça marche :</strong></p>
      <p>Le montant est prélevé de la source et injecté dans le placement choisi.</p>
      <p>Mensuel : le montant est transféré chaque mois. Annuel : une fois par an. Les deux respectent la période début/fin.</p>
    </div>
  `;

  const modal = openModal(title, body, () => {
    const data = getFormData(document.getElementById('modal-body'));
    if (!data.destinationId || !data.montant || !data.startYear) return;
    data.montant = Number(data.montant);
    data.startYear = Number(data.startYear);
    if (data.endYear) data.endYear = Number(data.endYear);
    else delete data.endYear;

    const transfers = store.get('parametres')?.capitalTransfers || [];
    if (editItem) {
      const idx = transfers.findIndex(t => t.id === editItem.id);
      if (idx !== -1) transfers[idx] = { ...transfers[idx], ...data };
    } else {
      data.id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
      transfers.push(data);
    }
    store.set('parametres.capitalTransfers', transfers);
    navigate('projection');
  });

  // Toggle end year visibility based on frequency
  const freqSelect = modal.querySelector('#field-frequency');
  const endWrapper = modal.querySelector('#transfer-end-year-wrapper');
  if (freqSelect && endWrapper) {
    const toggle = () => endWrapper.style.display = (freqSelect.value === 'annual' || freqSelect.value === 'monthly') ? '' : 'none';
    toggle();
    freqSelect.addEventListener('change', toggle);
  }
}

export function mount(store, navigate) {
  // ── Rappel de clôture annuelle : en tout début d'année, tant que « fin N-1 » n'est pas validée
  {
    const now = new Date();
    const prec = now.getFullYear() - 1;
    const actus = (store.get('parametres') || {}).actualisations || {};
    const placOk = (store.get('actifs.placements') || []).length > 0;
    let rappel = '';
    try { rappel = localStorage.getItem('patrimoine-slv-rappel-cloture') || ''; } catch (e) { /* ignore */ }
    const aujourdhui = now.toISOString().slice(0, 10);
    const ignore = rappel === `${prec}:${aujourdhui}` || rappel === `${prec}:fait`;
    if (now.getMonth() <= 1 && placOk && !actus[String(prec)] && !ignore) {
      setTimeout(() => store.quandFrais(() => {
        if (location.hash.slice(1) !== 'projection' || document.querySelector('#app-modal')) return;
        const snapshotsRappel = computeProjection(store);
        const modal = openModal(`Clôture ${prec} à valider`, `
          <p class="text-sm text-gray-300 leading-relaxed">L'année <b>${prec}</b> est terminée, mais ses valeurs réelles n'ont pas encore été enregistrées dans la projection.</p>
          <p class="text-xs text-gray-500 mt-2 leading-relaxed">Saisis la valeur au 31/12 et l'investi cumulé de chaque placement (colonnes Valeur et Investi de la page Performance), plus l'épargne : toute la projection se recalera sur le réel.</p>
          <p class="text-[11px] mt-3"><button id="rappel-cloture-stop" class="text-gray-500 hover:text-gray-300 underline transition">Ne plus me le rappeler pour ${prec}</button></p>
        `, () => {
          openActualisationModal(store, navigate, prec, [...lignesPassees(store), ...snapshotsRappel]);
        });
        const btnOk = modal.querySelector('#modal-confirm');
        if (btnOk) btnOk.textContent = `Valider fin ${prec}`;
        const btnCancel = modal.querySelector('#modal-cancel');
        if (btnCancel) {
          btnCancel.textContent = 'Plus tard';
          btnCancel.addEventListener('click', () => { try { localStorage.setItem('patrimoine-slv-rappel-cloture', `${prec}:${aujourdhui}`); } catch (e) { /* ignore */ } });
        }
        modal.querySelector('#rappel-cloture-stop')?.addEventListener('click', () => {
          try { localStorage.setItem('patrimoine-slv-rappel-cloture', `${prec}:fait`); } catch (e) { /* ignore */ }
          btnCancel?.click();
        });
      }), 400);
    }
  }

  // ── Panneau Paramètres : état ouvert conservé, recalcul auto à la saisie, scroll préservé
  {
    const dP = document.getElementById('proj-params');
    if (dP) {
      dP.addEventListener('toggle', () => { _paramsOpen = dP.open; });
      let autoT = null;
      dP.addEventListener('input', (e) => {
        if (!(e.target instanceof HTMLInputElement) || e.target.type === 'checkbox') return;
        clearTimeout(autoT);
        autoT = setTimeout(() => { _flashRecalc = true; document.getElementById('btn-update-projection')?.click(); }, 900);
      });
    }
    if (_keepScroll != null) { const y = _keepScroll; _keepScroll = null; requestAnimationFrame(() => window.scrollTo(0, y)); }
    if (_flashRecalc) {
      _flashRecalc = false;
      const f = document.getElementById('proj-recalc-flash');
      if (f) { f.classList.remove('hidden'); setTimeout(() => f.classList.add('hidden'), 1800); }
    }
  }

  // Coche micro-investissements (Saveback + Round-up dans la projection)
  document.getElementById('proj-micro-invest')?.addEventListener('change', (e) => {
    const p = store.get('parametres') || {};
    p.inclureMicroInvest = e.target.checked;
    store.set('parametres', p);
    navigate('projection');
  });

  // Tooltips du tableau : rabattre l'infobulle à l'intérieur du cadre défilant
  // (sur les colonnes de bord, le centrage la ferait sortir et se faire couper)
  const rabattreTip = (el) => {
    const tip = el.querySelector(':scope > .proj-tip');
    if (!tip) return;
    tip.style.left = '50%';
    tip.style.transform = 'translateX(-50%)';
    const conteneur = el.closest('.overflow-x-auto') || document.body;
    const r = tip.getBoundingClientRect();
    const lim = conteneur.getBoundingClientRect();
    let decal = 0;
    if (r.left < lim.left + 6) decal = (lim.left + 6) - r.left;
    else if (r.right > lim.right - 6) decal = (lim.right - 6) - r.right;
    if (decal) tip.style.transform = `translateX(calc(-50% + ${Math.round(decal)}px))`;
  };
  // Tap-to-toggle sur écrans tactiles (le survol ne suffit pas)
  document.querySelectorAll('.proj-tip-wrap').forEach(el => {
    el.addEventListener('mouseenter', () => rabattreTip(el));
    el.addEventListener('click', () => {
      if (!window.matchMedia('(hover: none)').matches) return;
      document.querySelectorAll('.proj-tip-wrap.tip-open').forEach(o => { if (o !== el) o.classList.remove('tip-open'); });
      el.classList.toggle('tip-open');
      if (el.classList.contains('tip-open')) rabattreTip(el);
    });
  });

  document.querySelectorAll('[data-proj-graphe]').forEach(b => b.addEventListener('click', () => { ecrirePref('proj-graphe', b.dataset.projGraphe); _keepScroll = window.scrollY; navigate('projection'); }));
  document.querySelectorAll('[data-proj-tableau]').forEach(b => b.addEventListener('click', () => { ecrirePref('proj-tableau', b.dataset.projTableau); _keepScroll = window.scrollY; navigate('projection'); }));

  // ── Unified tab clicks
  document.querySelectorAll('.proj-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      store.set('_projTab', btn.dataset.projTab);
      const el = document.getElementById('app-content');
      if (el) { el.innerHTML = render(store); mount(store, navigate); }
    });
  });

  const activeTab = store.get('_projTab') || 'moi';

  // If child tab, delegate mount to projection-enfants
  if (activeTab.startsWith('child-')) {
    ProjectionEnfants.mount(store, navigate, { embedded: true });
    // Pilules de scénario en vue enfant : applique le jeu COMPLET mémorisé
    // (rendements adultes + enfants), comme la pilule adulte, mais sans
    // passer par les champs du panneau adulte qui n'existent pas ici
    document.querySelectorAll('[data-scn-charge]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.scnCharge;
        const jeu = (store.get('parametres')?.scenariosRendements || {})[id];
        if (!jeu) return;
        const rendAdultes = {};
        for (const [pid, pct] of Object.entries(jeu)) {
          if (pid !== '__enfants') rendAdultes[pid] = (isNaN(parseFloat(pct)) ? 5 : parseFloat(pct)) / 100;
        }
        store.set('parametres.rendementPlacements', { ...(store.get('parametres')?.rendementPlacements || {}), ...rendAdultes });
        const cfg = store.get('donationConfig') || {};
        (cfg.enfants || []).forEach((e, i) => {
          const sauve = (jeu.__enfants || {})[e.id || e.prenom || i];
          if (sauve) e.rendementPlacements = { ...sauve };
        });
        store.set('donationConfig', cfg);
        store.set('parametres.scenarioActif', id);
        navigate('projection');
      });
    });
    // 💾 Mémoriser depuis la vue enfant : capture depuis le store (les champs
    // du panneau adulte n'existent pas dans ce DOM), même format que l'adulte
    document.querySelectorAll('[data-scn-memoriser]').forEach(b => b.addEventListener('click', () => {
      openModal('Mémoriser les rendements actuels', `
        <p class="text-xs text-gray-500 mb-3">Les % actuels de tous les placements (les tiens et ceux des enfants) seront enregistrés dans le scénario choisi — rechargeable d'un clic sur sa pilule, depuis n'importe quel onglet.</p>
        ${selectField('scnCible', 'Scénario', [{ value: 'pessimiste', label: 'Pessimiste' }, { value: 'neutre', label: 'Neutre' }, { value: 'optimiste', label: 'Optimiste' }], store.get('parametres')?.scenarioActif || 'neutre')}
      `, () => {
        const cible = document.querySelector('#modal-body [name="scnCible"]')?.value || 'neutre';
        const rp = store.get('parametres')?.rendementPlacements || {};
        const adultes = {};
        (store.get('actifs.placements') || []).forEach(p => {
          const dec = rp[p.id] !== undefined ? rp[p.id] : (Number(p.rendement) || 0.05);
          adultes[p.id] = Math.round(dec * 1000) / 10; // en %, comme la capture adulte
        });
        const __enfants = {};
        (store.get('donationConfig')?.enfants || []).forEach((e, i) => {
          __enfants[e.id || e.prenom || i] = { ...(e.rendementPlacements || {}) };
        });
        const scn = { ...(store.get('parametres')?.scenariosRendements || {}) };
        scn[cible] = { ...adultes, __enfants };
        store.set('parametres.scenariosRendements', scn);
        store.set('parametres.scenarioActif', cible);
        showToast(`✓ Scénario « ${cible} » mémorisé — recharge-le d'un clic sur sa pilule.`, 'success', 4000);
        navigate('projection');
      });
    }));
    return;
  }

  // ── PDF export button
  document.getElementById('btn-export-pdf')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = '<svg class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg> PDF...';
    try {
      const { exportProjectionPDF } = await import('../export-pdf.js?v=20270101c');
      await exportProjectionPDF(store, computeProjection, formatCurrency, getPlacementGroupKey);
    } catch (err) {
      console.error('PDF export error:', err);
      showToast('Erreur lors de l\'export PDF : ' + err.message, 'error', 6000);
    }
    btn.disabled = false;
    btn.innerHTML = '<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg> PDF';
  });

  // ── "Moi" tab: original projection mount
  const snapshots = computeProjection(store);
  const groupKeys = snapshots.groupKeys || [];
  const labels = snapshots.map(s => s.label);


  // Graphe à trois scénarios
  if (lirePref('proj-graphe', 'net') === 'net') {
    const params = store.get('parametres') || {};
    const scn = scenariosCompares(store);
    const swr = (params.swr || 4) / 100, dep = (params.fireDepensesMensuelles || 1750) * 12, infl = params.inflationRate || 0.02;
    const fire = snapshots.findIndex(s => dep > 0 && s.totalLiquiditesNettes * swr >= dep * Math.pow(1 + infl, resteAnnee() + s.annee));
    dessinerEventail({
      canvasId: 'proj-eventail', zoneEtapes: 'proj-etapes',
      courbe: { nom: scn.nom, valeurs: snapshots.map(s => s.patrimoineNet) },
      scenarios: scn.autres.map(a => ({ nom: a.nom, valeurs: a.snaps.map(s => s.patrimoineNet) })),
      annees: snapshots.map(s => s.calendarYear), ages: snapshots.map(s => s.age),
      etapes: etapesDuPlan(store, snapshots, fire),
      lecture: elementsLecture('proj'),
      indexInitial: _anneeLue, onIndex: (i) => { _anneeLue = i; },
    });
  }
  PlanReel.mount(store, navigate);

  // Effet du dernier % modifié
  document.getElementById('proj-effet-fermer')?.addEventListener('click', () => { _effet = null; document.getElementById('proj-effet')?.remove(); });
  document.getElementById('proj-effet-annuler')?.addEventListener('click', () => {
    if (!_effet) return;
    store.set('parametres.rendementPlacements', { ...(store.get('parametres')?.rendementPlacements || {}), [_effet.pid]: _effet.avant });
    _effet = null; _keepScroll = window.scrollY;
    navigate('projection');
  });
  const eff = document.getElementById('proj-effet-chart') && effetCalcul(store);
  if (eff) {
    const n = snapshots.length - 1, avant = eff.snaps.map(s => s.patrimoineNet), apres = snapshots.map(s => s.patrimoineNet), perte = apres[n] < avant[n];
    createChart('proj-effet-chart', {
      type: 'line',
      plugins: [etiquettesFin([
        { nom: `à ${pct1(eff.avant)}`, valeur: avant[n], texte: fmtCourt(avant[n]), index: n, couleur: '#8A93A0' },
        { nom: `à ${pct1(eff.apres)}`, valeur: apres[n], texte: fmtCourt(apres[n]), index: n, fort: true }])],
      data: { labels: snapshots.map(s => s.calendarYear), datasets: [
        { label: `À ${pct1(eff.avant)}`, data: avant, borderColor: '#8A93A0', borderWidth: 2, pointRadius: 0, tension: 0.25, fill: { target: 1, above: 'rgba(143,58,68,.10)', below: 'rgba(47,107,79,.12)' } },
        { label: `À ${pct1(eff.apres)}`, data: apres, borderColor: '#1F3A5F', borderWidth: 2.5, pointRadius: 0, tension: 0.25, fill: false } ] },
      options: {
        animation: false,
        layout: { padding: { top: 8, right: 84 } }, interaction: { intersect: false, mode: 'index' },
        plugins: { legend: { display: false }, tooltip: { ...INFOBULLE, callbacks: { title: (t) => t.length ? `Fin ${t[0].label}` : '', label: (t) => `${t.dataset.label} : ${fmtPlein(t.parsed.y)}` } } },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#555E6B', maxRotation: 0, autoSkip: false, font: { size: 11 }, callback: (v, i) => i % 10 === 0 ? snapshots[i].calendarYear : null } },
          y: { beginAtZero: true, grid: { color: COLORS.grid }, ticks: { color: '#555E6B', maxTicksLimit: 4, font: { size: 11 }, callback: fmtAxeEuro } },
        },
      },
    });
  }

  // Asset breakdown chart with optional patrimoine net toggle
  if (document.getElementById('chart-repartition-temps')) {
    const canvas = document.getElementById('chart-repartition-temps');
    const ctx2d = canvas.getContext('2d');

    const datasets = [];

    // Immobilier
    const immColor = couleurEnveloppe('Immobilier');
    datasets.push({
      label: 'Immobilier',
      data: snapshots.map(s => s.immobilier),
      borderColor: immColor,
      backgroundColor: createVerticalGradient(ctx2d, immColor, 0.18, 0.02),
      fill: true,
      tension: 0.45,
      pointRadius: 0,
      borderWidth: 1.5,
      hidden: true
    });

    // Each placement group
    groupKeys.forEach((k) => {
      const color = couleurEnveloppe(k);
      datasets.push({
        label: k,
        data: snapshots.map(s => s.placementDetail[k] || 0),
        borderColor: color,
        backgroundColor: createVerticalGradient(ctx2d, color, 0.18, 0.02),
        fill: true,
        tension: 0.45,
        pointRadius: 0,
        borderWidth: 1.5
      });
    });

    // Épargne
    const epColor = couleurEnveloppe('Épargne');
    datasets.push({
      label: 'Épargne',
      data: snapshots.map(s => s.epargne),
      borderColor: epColor,
      backgroundColor: createVerticalGradient(ctx2d, epColor, 0.18, 0.02),
      fill: true,
      tension: 0.45,
      pointRadius: 0,
      borderWidth: 1.5
    });

    // Héritage (show if any heritage items are configured)
    const heritageItems = store.get('heritage') || [];
    if (heritageItems.length > 0) {
      const herColor = couleurEnveloppe('Héritage');
      datasets.push({
        label: 'Héritage',
        data: snapshots.map(s => s.heritage),
        borderColor: herColor,
        backgroundColor: createVerticalGradient(ctx2d, herColor, 0.18, 0.02),
        fill: true,
        tension: 0.45,
        pointRadius: 0,
        borderWidth: 1.5
      });
    }

    // Total liquidités nettes (hidden by default, toggle via legend)
    datasets.push({
      label: 'Total liquidités nettes',
      data: snapshots.map(s => s.totalLiquiditesNettes),
      borderColor: '#8FA3B8',
      backgroundColor: createVerticalGradient(ctx2d, '#8FA3B8', 0.25, 0.02),
      fill: true,
      tension: 0.45,
      pointRadius: 0,
      borderWidth: 1.5,
      borderDash: [6, 3],
      hidden: true
    });

    // Lecture des gains esperes, meme grammaire que Performance : trait fin
    // encre = total des placements, pointille ardoise = investi cumule —
    // l'ecart entre les deux, ce sont les gains esperes.
    datasets.push({
      label: 'Placements — total',
      data: snapshots.map(s => s.placements || 0),
      borderColor: '#1F242B',
      borderWidth: 1.5,
      borderDash: [2, 4],
      borderCapStyle: 'round',
      tension: 0.45,
      pointRadius: 0,
      fill: false
    });
    datasets.push({
      label: 'Investi cumulé',
      data: snapshots.map(s => Object.values(s.apportById || {}).reduce((a, b) => a + (Number(b) || 0), 0)),
      borderColor: '#555E6B',
      borderWidth: 1.5,
      borderDash: [6, 4],
      tension: 0,
      pointRadius: 0,
      fill: false
    });

    // Retirement milestones as vertical annotations
    const params = store.get('parametres');
    const currentYear = new Date().getFullYear();
    const ageFinAnnee = ageFinAnneeDepuis(store.get('userInfo'), params);

    const retraiteTauxPleinOffset = (Number(params.ageRetraiteTauxPlein) || 65) - ageFinAnnee;
    const retraiteTauxLegalOffset = (Number(params.ageRetraiteTauxLegal) || 64) - ageFinAnnee;
    const retraiteSouhaiteeOffset = (Number(params.ageRetraiteSouhaitee) || 60) - ageFinAnnee;

    const milestoneAnnotations = {};
    const projYears = params.projectionYears || 30;
    const inRange = (v) => v >= 0 && v <= projYears;
    const toLabel = (v) => `Fin ${currentYear + v}`;

    // Dashed vertical lines only (no labels to avoid overlap)
    if (inRange(retraiteSouhaiteeOffset)) {
      milestoneAnnotations.retraiteSouhaitee = {
        type: 'line',
        xMin: toLabel(retraiteSouhaiteeOffset),
        xMax: toLabel(retraiteSouhaiteeOffset),
        borderColor: 'rgba(168,85,247,0.4)',
        borderWidth: 1,
        borderDash: [6, 4]
      };
    }
    if (inRange(retraiteTauxLegalOffset)) {
      milestoneAnnotations.retraiteLegal = {
        type: 'line',
        xMin: toLabel(retraiteTauxLegalOffset),
        xMax: toLabel(retraiteTauxLegalOffset),
        borderColor: 'rgba(245,158,11,0.4)',
        borderWidth: 1,
        borderDash: [6, 4]
      };
    }
    if (inRange(retraiteTauxPleinOffset)) {
      milestoneAnnotations.retraitePlein = {
        type: 'line',
        xMin: toLabel(retraiteTauxPleinOffset),
        xMax: toLabel(retraiteTauxPleinOffset),
        borderColor: 'rgba(34,211,238,0.4)',
        borderWidth: 1,
        borderDash: [6, 4]
      };
    }

    createChart('chart-repartition-temps', {
      type: 'line',
      data: { labels, datasets },
      options: {
        interaction: { intersect: false, mode: 'index' },
        plugins: {
          annotation: {
            annotations: milestoneAnnotations
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: COLORS.gridText, maxRotation: 0, autoSkip: false, callback: (v, i) => i % (window.innerWidth < 640 ? 10 : 5) === 0 ? String(labels[i]).replace('Fin ', '') : null }
          },
          y: {
            stacked: false,
            grid: { color: COLORS.grid },
            ticks: {
              color: COLORS.gridText,
              callback: fmtAxeEuro
            }
          }
        }
      }
    });

    // Stacked area chart (second slide)
    if (document.getElementById('chart-repartition-stacked')) {
      const canvasStacked = document.getElementById('chart-repartition-stacked');
      const ctxStacked = canvasStacked.getContext('2d');

      const stackedDatasets = [];

      // Immobilier
      const sImmColor = couleurEnveloppe('Immobilier');
      stackedDatasets.push({
        label: 'Immobilier',
        data: snapshots.map(s => s.immobilier),
        borderColor: sImmColor,
        backgroundColor: sImmColor + '99',
        fill: true,
        tension: 0.35,
        pointRadius: 0,
        borderWidth: 1.5
      });

      // Each placement group
      groupKeys.forEach((k) => {
        const color = couleurEnveloppe(k);
        stackedDatasets.push({
          label: k,
          data: snapshots.map(s => s.placementDetail[k] || 0),
          borderColor: color,
          backgroundColor: color + '99',
          fill: true,
          tension: 0.35,
          pointRadius: 0,
          borderWidth: 1.5
        });
      });

      // Épargne
      const sEpColor = couleurEnveloppe('Épargne');
      stackedDatasets.push({
        label: 'Épargne',
        data: snapshots.map(s => s.epargne),
        borderColor: sEpColor,
        backgroundColor: sEpColor + '99',
        fill: true,
        tension: 0.35,
        pointRadius: 0,
        borderWidth: 1.5
      });

      // Héritage
      const sHeritageItems = store.get('heritage') || [];
      if (sHeritageItems.length > 0) {
        const sHerColor = couleurEnveloppe('Héritage');
        stackedDatasets.push({
          label: 'Héritage',
          data: snapshots.map(s => s.heritage),
          borderColor: sHerColor,
          backgroundColor: sHerColor + '99',
          fill: true,
          tension: 0.35,
          pointRadius: 0,
          borderWidth: 1.5
        });
      }

      createChart('chart-repartition-stacked', {
        type: 'line',
        data: { labels, datasets: stackedDatasets },
        options: {
          interaction: { intersect: false, mode: 'index' },
          plugins: {
            annotation: { annotations: milestoneAnnotations },
            tooltip: {
              callbacks: {
                footer: (items) => {
                  const total = items.reduce((s, i) => s + (i.parsed.y || 0), 0);
                  return 'Total : ' + new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(total);
                }
              }
            }
          },
          scales: {
            x: {
              stacked: true,
              grid: { display: false },
              ticks: { color: COLORS.gridText, maxRotation: 0, autoSkip: false, callback: (v, i) => i % (window.innerWidth < 640 ? 10 : 5) === 0 ? String(labels[i]).replace('Fin ', '') : null }
            },
            y: {
              stacked: true,
              grid: { color: COLORS.grid },
              ticks: {
                color: COLORS.gridText,
                callback: fmtAxeEuro
              }
            }
          }
        }
      });
    }

    // Chart slide navigation
    let currentSlide = 0;
    const slides = [document.getElementById('chart-slide-0'), document.getElementById('chart-slide-1')];
    const dots = [document.getElementById('chart-dot-0'), document.getElementById('chart-dot-1')];
    const prevBtn = document.getElementById('chart-prev');
    const nextBtn = document.getElementById('chart-next');

    function showSlide(idx) {
      slides.forEach((s, i) => { if (s) s.classList.toggle('hidden', i !== idx); });
      dots.forEach((d, i) => { if (d) { d.classList.toggle('bg-accent-amber', i === idx); d.classList.toggle('bg-dark-400', i !== idx); }});
      if (prevBtn) prevBtn.classList.toggle('hidden', idx === 0);
      if (nextBtn) nextBtn.classList.toggle('hidden', idx === slides.length - 1);
      currentSlide = idx;
    }

    prevBtn?.addEventListener('click', () => { if (currentSlide > 0) showSlide(currentSlide - 1); });
    nextBtn?.addEventListener('click', () => { if (currentSlide < slides.length - 1) showSlide(currentSlide + 1); });
  }

  // Legend toggle all / none
  function toggleAllDatasets(show) {
    const canvas = document.getElementById('chart-repartition-temps');
    if (!canvas) return;
    const chart = Chart.getChart(canvas);
    if (!chart) return;
    chart.data.datasets.forEach((_, i) => { chart.setDatasetVisibility(i, show); });
    chart.update();
  }
  document.getElementById('chart-legend-all')?.addEventListener('click', () => toggleAllDatasets(true));
  document.getElementById('chart-legend-none')?.addEventListener('click', () => toggleAllDatasets(false));

  // Enter key triggers Recalculer on any param input
  document.querySelectorAll('.param-input').forEach(input => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('btn-update-projection')?.click();
      }
    });
  });

  // KPI milestone year inputs — auto-save on change
  document.querySelectorAll('.kpi-year-input').forEach(input => {
    input.addEventListener('change', () => {
      const idx = parseInt(input.dataset.kpiIdx);
      const val = parseInt(input.value) || 1;
      const stocke = store.get('parametres.kpiYears2');
      const current = Array.isArray(stocke) ? [...stocke] : [5, 10, 15, 20, 30];
      current[idx] = Math.max(1, Math.min(50, val));
      store.set('parametres.kpiYears2', current);
      navigate('projection');
    });
  });
  // Jalons : suppression au ✕, ajout via la case « + jalon »
  document.querySelectorAll('[data-kpi-del]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const stocke = store.get('parametres.kpiYears2');
      const current = Array.isArray(stocke) ? [...stocke] : [5, 10, 15, 20, 30];
      current.splice(parseInt(btn.dataset.kpiDel), 1);
      store.set('parametres.kpiYears2', current);
      navigate('projection');
    });
  });
  document.getElementById('kpi-add')?.addEventListener('click', () => {
    const stocke = store.get('parametres.kpiYears2');
    const current = Array.isArray(stocke) ? [...stocke] : [5, 10, 15, 20, 30];
    const defauts = [5, 10, 15, 20, 30];
    const prochain = defauts.find(x => !current.includes(x)) ?? Math.min(50, (current[current.length - 1] || 0) + 5);
    current.push(prochain);
    current.sort((a, b) => a - b);
    store.set('parametres.kpiYears2', current.slice(0, 5));
    navigate('projection');
  });

  // Update params
  document.getElementById('btn-update-projection')?.addEventListener('click', () => {
    store.set('parametres.projectionYears', parseInt(document.getElementById('param-years').value) || 30);
    store.set('parametres.ageFinAnnee', parseInt(document.getElementById('param-age').value) || 43);
    store.set('parametres.ageRetraite', parseInt(document.getElementById('param-retraite').value) || 64);
    const inflVal = parseFloat(document.getElementById('param-inflation').value);
    store.set('parametres.inflationRate', (isNaN(inflVal) ? 2 : inflVal) / 100);
    // Global envelope rendements removed — now controlled per-placement via .plac-rend inputs

    // Per-placement rendement overrides
    const rendementPlacements = {};
    document.querySelectorAll('.placement-row').forEach(row => {
      const pid = row.dataset.placementId;
      const rendInput = row.querySelector('.plac-rend');
      if (rendInput) {
        const v = parseFloat(rendInput.value);
        rendementPlacements[pid] = (isNaN(v) ? 5 : v) / 100;
      }
    });
    // Un seul % changé à la main : on montrera son effet. Plusieurs (chargement
    // d'un scénario) : rien à isoler.
    {
      const avantP = store.get('parametres') || {};
      const changes = (store.get('actifs.placements') || []).filter(p => rendementPlacements[p.id] !== undefined
        && Math.round(rendementPlacements[p.id] * 1000) !== Math.round(rendementDe(avantP, p) * 1000));
      if (changes.length > 1) _effet = null;
      else if (changes.length === 1 && _effet?.pid !== changes[0].id) _effet = { pid: changes[0].id, avant: rendementDe(avantP, changes[0]) };
    }
    store.set('parametres.rendementPlacements', rendementPlacements);

    // Salaire
    store.set('parametres.salaireNet', parseInt(document.getElementById('param-salaire').value) || 1650);

    // Retirement
    store.set('parametres.ageRetraiteSouhaitee', parseInt(document.getElementById('param-retraite-souhaitee').value) || 60);

    const cashOutVal = document.getElementById('param-cashout-year')?.value;
    store.set('parametres.cashOutYear', cashOutVal ? parseInt(cashOutVal) : null);

    // FIRE params
    const swrVal = parseFloat(document.getElementById('param-swr')?.value);
    store.set('parametres.swr', isNaN(swrVal) ? 4 : swrVal);
    store.set('parametres.fireDepensesMensuelles', parseInt(document.getElementById('param-fire-depenses')?.value) || 1750);

    _keepScroll = window.scrollY;
    navigate('projection');
  });

  // --- FIRE withdrawal order drag & drop ---
  {
    const tbody = document.getElementById('fire-withdrawal-tbody');
    if (tbody) {
      let dragRow = null;
      tbody.addEventListener('dragstart', (e) => {
        dragRow = e.target.closest('.fire-wd-row');
        if (dragRow) {
          dragRow.style.opacity = '0.4';
          e.dataTransfer.effectAllowed = 'move';
        }
      });
      tbody.addEventListener('dragend', () => {
        if (dragRow) dragRow.style.opacity = '';
        dragRow = null;
        tbody.querySelectorAll('.fire-wd-row').forEach(r => r.classList.remove('bg-orange-500/10'));
      });
      tbody.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const target = e.target.closest('.fire-wd-row');
        tbody.querySelectorAll('.fire-wd-row').forEach(r => r.classList.remove('bg-orange-500/10'));
        if (target && target !== dragRow) target.classList.add('bg-orange-500/10');
      });
      tbody.addEventListener('drop', (e) => {
        e.preventDefault();
        const target = e.target.closest('.fire-wd-row');
        if (!target || !dragRow || target === dragRow) return;
        const rows = [...tbody.querySelectorAll('.fire-wd-row')];
        const fromIdx = rows.indexOf(dragRow);
        const toIdx = rows.indexOf(target);
        if (fromIdx < toIdx) target.after(dragRow);
        else target.before(dragRow);
        // Update numbering and save order
        const newRows = [...tbody.querySelectorAll('.fire-wd-row')];
        const newOrder = [];
        newRows.forEach((r, i) => {
          const numCell = r.querySelector('td');
          if (numCell) {
            // Update the text node after the SVG icon
            const textNodes = [...numCell.childNodes].filter(n => n.nodeType === 3);
            const lastText = textNodes[textNodes.length - 1];
            if (lastText) lastText.textContent = String(i + 1);
          }
          newOrder.push(r.dataset.wdSource);
        });
        store.set('parametres.fireWithdrawalOrder', newOrder);
      });
    }
  }

  // --- Placement CRUD from projection ---
  // Global add button
  document.getElementById('proj-add-plac-global')?.addEventListener('click', () => {
    openAddPlacementModal(store, navigate, 'projection', null);
  });

  // --- Actualisation rapide DCA ---
  // Click on placement card to edit
  document.querySelectorAll('.proj-edit-plac').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditPlacementModal(store, navigate, 'projection', el.dataset.id);
    });
  });

  // Also make the whole card clickable (except input/button)
  document.querySelectorAll('.placement-row[data-placement-id]').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
      openEditPlacementModal(store, navigate, 'projection', row.dataset.placementId);
    });
  });

  // Drag-and-drop reorder placements
  {
    let draggedId = null;
    const cards = document.querySelectorAll('.placement-row[data-placement-id]');
    cards.forEach(card => {
      card.addEventListener('dragstart', (e) => {
        draggedId = card.dataset.placementId;
        card.style.opacity = '0.4';
        e.dataTransfer.effectAllowed = 'move';
      });
      card.addEventListener('dragend', () => {
        card.style.opacity = '';
        document.querySelectorAll('.placement-row').forEach(c => c.classList.remove('drag-over'));
      });
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        card.classList.add('drag-over');
      });
      card.addEventListener('dragleave', () => {
        card.classList.remove('drag-over');
      });
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-over');
        const targetId = card.dataset.placementId;
        if (!draggedId || draggedId === targetId) return;
        const placements = store.get('actifs.placements');
        const fromIdx = placements.findIndex(p => p.id === draggedId);
        const toIdx = placements.findIndex(p => p.id === targetId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = placements.splice(fromIdx, 1);
        placements.splice(toIdx, 0, moved);
        store.set('actifs.placements', placements);
        navigate('projection');
      });
    });
  }

  // Delete placement from projection
  document.querySelectorAll('.proj-del-plac').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      confirmModal('Supprimer ce placement ?', '', () => {
        store.removeItem('actifs.placements', btn.dataset.id);
        navigate('projection');
      });
    });
  });

  // Actualisation buttons (enter real values for past years)
  // Notes d'annee : une vision, une intention, posee sur une annee precise
  // ---- Scenarios de rendements : pessimiste / neutre / optimiste ----
  const lireRendementsActuels = () => {
    const out = {};
    document.querySelectorAll('.placement-row').forEach(row => {
      const inp = row.querySelector('.plac-rend');
      if (inp) { const v = parseFloat(inp.value); out[row.dataset.placementId] = isNaN(v) ? 5 : v; }
    });
    return out;
  };
  // Rendements des enfants (stockés en décimal dans donationConfig) : capturés et restaurés avec le scénario
  const lireRendementsEnfants = () => {
    const out = {};
    (store.get('donationConfig')?.enfants || []).forEach((e, i) => {
      out[e.id || e.prenom || i] = { ...(e.rendementPlacements || {}) };
    });
    return out;
  };
  const appliquerRendementsEnfants = (jeu) => {
    if (!jeu || !jeu.__enfants) return;
    const cfg = store.get('donationConfig') || {};
    (cfg.enfants || []).forEach((e, i) => {
      const sauve = jeu.__enfants[e.id || e.prenom || i];
      if (sauve) e.rendementPlacements = { ...sauve };
    });
    store.set('donationConfig', cfg);
  };
  document.querySelectorAll('[data-scn-charge]').forEach(btn => btn.addEventListener('click', () => {
    const id = btn.dataset.scnCharge;
    const jeu = (store.get('parametres')?.scenariosRendements || {})[id];
    if (!jeu) return;
    document.querySelectorAll('.placement-row').forEach(row => {
      const inp = row.querySelector('.plac-rend');
      if (inp && jeu[row.dataset.placementId] !== undefined) inp.value = jeu[row.dataset.placementId];
    });
    appliquerRendementsEnfants(jeu);
    store.set('parametres.scenarioActif', id);
    document.getElementById('btn-update-projection')?.click();
  }));
  const ouvrirMemorisation = () => {
    openModal('Mémoriser les rendements actuels', `
      <p class="text-xs text-gray-500 mb-3">Les % affichés par placement seront enregistrés dans le scénario choisi — y compris les rendements des placements des enfants. Tu pourras tout recharger d'un clic, sans retaper.</p>
      ${selectField('scnCible', 'Scénario', [{ value: 'pessimiste', label: 'Pessimiste' }, { value: 'neutre', label: 'Neutre' }, { value: 'optimiste', label: 'Optimiste' }], store.get('parametres')?.scenarioActif || 'neutre')}
    `, () => {
      const cible = document.querySelector('#modal-body [name="scnCible"]')?.value || 'neutre';
      const scn = { ...(store.get('parametres')?.scenariosRendements || {}) };
      scn[cible] = { ...lireRendementsActuels(), __enfants: lireRendementsEnfants() };
      store.set('parametres.scenariosRendements', scn);
      store.set('parametres.scenarioActif', cible);
      showToast(`✓ Scénario « ${cible} » mémorisé — recharge-le d'un clic sur sa pilule.`, 'success', 4000);
      navigate('projection');
    });
  };
  document.getElementById('btn-scn-memoriser')?.addEventListener('click', ouvrirMemorisation);
  document.querySelectorAll('[data-scn-memoriser]').forEach(b => b.addEventListener('click', ouvrirMemorisation));

  // ---- Notes par cellule : double-clic sur un chiffre precis du tableau ----
  const tableAnnees = document.querySelector('tr[data-annee]')?.closest('table');
  const appliquerNotesCellules = () => {
    if (!tableAnnees) return;
    tableAnnees.querySelectorAll('.note-cellule-point').forEach(e => e.remove());
    const notes = store.get('notesCellules') || {};
    for (const [cle, note] of Object.entries(notes)) {
      const [annee, idx] = cle.split('|');
      const td = tableAnnees.querySelector(`tr[data-annee="${annee}"]`)?.cells?.[Number(idx)];
      if (!td) continue;
      td.title = note;
      const pt = document.createElement('span');
      pt.className = 'note-cellule-point';
      pt.style.cssText = 'color:#947A36;font-size:9px;vertical-align:super;margin-left:2px;cursor:help';
      pt.textContent = '●';
      td.appendChild(pt);
    }
  };
  if (tableAnnees) {
    appliquerNotesCellules();
    tableAnnees.addEventListener('dblclick', (e) => {
      const td = e.target.closest('td');
      const tr = e.target.closest('tr[data-annee]');
      if (!td || !tr || td.cellIndex === 0) return; // la colonne Annee a deja sa note de ligne
      const annee = tr.dataset.annee;
      const idx = td.cellIndex;
      const col = (tableAnnees.querySelectorAll('thead th')[idx]?.textContent || '').trim() || `colonne ${idx + 1}`;
      const cle = `${annee}|${idx}`;
      const notes = { ...(store.get('notesCellules') || {}) };
      promptModal(`Note — ${col} · ${annee}`, notes[cle] || '', (val) => {
        const texte = String(val || '').trim();
        if (texte) notes[cle] = texte; else { delete notes[cle]; td.removeAttribute('title'); }
        store.set('notesCellules', notes);
        appliquerNotesCellules();
      }, { label: 'Ton commentaire sur ce chiffre précis (double-clic pour rouvrir) — vide = supprimer.', placeholder: 'Ex. : seuil symbolique du million', allowEmpty: true });
    });
  }

  // Le colspan des bandeaux de note epouse exactement le nombre de colonnes
  // du tableau (un colspan trop grand cree des colonnes fantomes en
  // table-fixed et ecrase toute la mise en page)
  document.querySelectorAll('.note-annee-ligne td[colspan]').forEach(td => {
    const t = td.closest('table');
    if (t) td.setAttribute('colspan', t.querySelectorAll('thead th').length);
  });
  // Notes d'année : plusieurs par ligne, rattachées au scénario actif,
  // suppression directe au ✕, édition au clic sur le texte
  const majNotes = (annee, fn) => {
    const notes = { ...(store.get('notesAnnees') || {}) };
    const liste = lireNotesAnnee(notes[annee]).map(n => ({ ...n }));
    const nouvelle = fn(liste);
    if (nouvelle.length) notes[annee] = nouvelle; else delete notes[annee];
    store.set('notesAnnees', notes);
    navigate('projection');
  };
  document.querySelectorAll('.btn-note-annee').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const annee = btn.dataset.year;
      promptModal(`Note sur ${annee}`, '', (val) => {
        const texte = String(val || '').trim();
        if (!texte) return;
        majNotes(annee, (liste) => [...liste, { id: 'n' + Date.now(), texte, scn: 'tous' }]);
      }, { label: 'Ta vision du moment : un objectif, un évènement prévu, une décision à reprendre…', placeholder: 'Ex. : solde du crédit maison cette année-là', allowEmpty: true });
    });
  });
  document.querySelectorAll('.note-edit').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const annee = el.dataset.year;
      const id = el.dataset.noteId;
      const actuelle = lireNotesAnnee((store.get('notesAnnees') || {})[annee]).find(n => n.id === id);
      promptModal(`Note sur ${annee}`, actuelle?.texte || '', (val) => {
        const texte = String(val || '').trim();
        majNotes(annee, (liste) => texte
          ? liste.map(n => n.id === id ? { ...n, texte } : n)
          : liste.filter(n => n.id !== id));
      }, { label: 'Modifie ta note — vide le champ pour la supprimer.', placeholder: '', allowEmpty: true });
    });
  });
  document.querySelectorAll('.note-suppr').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      majNotes(btn.dataset.year, (liste) => liste.filter(n => n.id !== btn.dataset.noteId));
    });
  });

  document.querySelectorAll('.btn-actualiser').forEach(btn => {
    if (autourDeLaFin(parseInt(btn.dataset.year))) { btn.style.opacity = '1'; btn.style.color = '#947A36'; } // l'année à valider : visible sans survol
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const year = parseInt(btn.dataset.year);
      if (!store.donneesFraiches()) { showToast('Cet appareil n’est pas encore à jour. Attends la synchronisation avant d’actualiser.', 'warning', 6000); store.flushPendingSync(); return; }
      openActualisationModal(store, navigate, year, [...lignesPassees(store), ...snapshots]);
    });
  });

  // Monthly actualisation button
  document.getElementById('btn-actualisation-mensuelle')?.addEventListener('click', () => {
    openActualisationMensuelleModal(store, navigate, snapshots);
  });

  // --- Auto-save Souhaité fields on change ---
  document.getElementById('param-retraite-souhaitee')?.addEventListener('change', (e) => {
    store.set('parametres.ageRetraiteSouhaitee', parseInt(e.target.value) || 60);
    navigate('projection');
  });
  document.getElementById('param-salaire')?.addEventListener('change', (e) => {
    store.set('parametres.salaireNet', parseInt(e.target.value) || 1650);
    navigate('projection');
  });

  // --- Salaire par année inline editing ---
  document.querySelectorAll('.salaire-input').forEach(input => {
    input.addEventListener('change', () => {
      const year = parseInt(input.dataset.year);
      const raw = input.value.trim();
      const data = store.get('salairesParAnnee') || {};
      if (raw !== '') {
        data[year] = Number(raw) || 0;
      } else {
        delete data[year];
      }
      store.set('salairesParAnnee', data);
      navigate('projection');
    });
  });

  // --- Pension par année inline editing ---
  document.querySelectorAll('.pension-input').forEach(input => {
    input.addEventListener('change', () => {
      const year = parseInt(input.dataset.year);
      const raw = input.value.trim();
      const data = store.get('pensionsParAnnee') || {};
      if (raw !== '') {
        data[year] = Number(raw) || 0;
      } else {
        delete data[year];
      }
      store.set('pensionsParAnnee', data);
      navigate('projection');
    });
  });

  // --- Autre revenu par année inline editing ---
  document.querySelectorAll('.autre-revenu-input').forEach(input => {
    input.addEventListener('change', () => {
      const year = parseInt(input.dataset.year);
      const raw = input.value.trim();
      const data = store.get('autresRevenusParAnnee') || {};
      if (raw !== '') {
        data[year] = Number(raw) || 0;
      } else {
        delete data[year];
      }
      store.set('autresRevenusParAnnee', data);
      navigate('projection');
    });
  });

  // --- Scénarios : ordre des cartes mémorisé + drag and drop (poignée = en-tête) ---
  {
    const grille = document.getElementById('proj-scn-grille');
    if (grille) {
      const ordre = store.get('parametres')?.ordreScenarios;
      if (Array.isArray(ordre) && ordre.length) {
        for (const cle of ordre) {
          const carte = grille.querySelector(`[data-scn-carte="${cle}"]`);
          if (carte) grille.appendChild(carte);
        }
      }
      let carteTiree = null;
      grille.querySelectorAll('.scn-carte').forEach(carte => {
        carte.addEventListener('dragstart', (e) => {
          if (!e.target.closest || !carte.querySelector('.scn-entete').contains(e.target) && e.target !== carte) {
            // Autoriser uniquement depuis l'en-tête (les champs internes restent utilisables)
            if (!carte.querySelector('.scn-entete').matches(':hover')) { e.preventDefault(); return; }
          }
          carteTiree = carte;
          carte.style.opacity = '0.4';
          e.dataTransfer.effectAllowed = 'move';
        });
        carte.addEventListener('dragend', () => {
          if (carteTiree) carteTiree.style.opacity = '';
          carteTiree = null;
          grille.querySelectorAll('.scn-carte').forEach(c => c.classList.remove('ring-2'));
        });
        carte.addEventListener('dragover', (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          grille.querySelectorAll('.scn-carte').forEach(c => c.classList.remove('ring-2'));
          if (carte !== carteTiree) carte.classList.add('ring-2');
        });
        carte.addEventListener('drop', (e) => {
          e.preventDefault();
          if (!carteTiree || carte === carteTiree) return;
          const cartes = [...grille.querySelectorAll('.scn-carte')];
          if (cartes.indexOf(carteTiree) < cartes.indexOf(carte)) carte.after(carteTiree);
          else carte.before(carteTiree);
          store.set('parametres.ordreScenarios', [...grille.querySelectorAll('.scn-carte')].map(c => c.dataset.scnCarte));
        });
      });
    }
  }

  // --- Recyclage PEE : toggle + modal de réglage (répartition multi-cibles) ---
  document.getElementById('proj-recyclage-actif')?.addEventListener('change', (e) => {
    const r = store.get('parametres')?.recyclagePEE || {};
    store.set('parametres.recyclagePEE', { repartition: [{ cible: 'PEA', pct: 100 }], delai: 5, debutAnnee: new Date().getFullYear() + 1, etalerStock: true, ...r, actif: e.target.checked });
    _keepScroll = window.scrollY;
    document.getElementById('btn-update-projection')?.click();
  });
  document.getElementById('proj-recyclage-row')?.addEventListener('click', () => {
    const brutR = store.get('parametres')?.recyclagePEE || {};
    const r = { delai: 5, debutAnnee: new Date().getFullYear() + 1, etalerStock: true, actif: false, tauxIRAvant5Ans: 0.30, ...brutR };
    const rep = Array.isArray(r.repartition) && r.repartition.length ? r.repartition : (r.cible ? [{ cible: r.cible, pct: Math.round((r.part ?? 1) * 100) }] : [{ cible: 'PEA', pct: 100 }]);
    const cibles = ['—', 'PEA', 'CTO (tous)', 'CTO TR', 'CTO BB', 'Bitcoin', 'Assurance Vie', 'Épargne'];
    const ligne = (i) => {
      const x = rep[i] || { cible: '—', pct: 0 };
      return `<div class="flex items-center gap-2">
        <select name="recy-cible-${i}" class="input-field flex-1">${cibles.map(c => `<option value="${c}" ${x.cible === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
        <input type="number" name="recy-pct-${i}" value="${Math.round(x.pct) || 0}" min="0" max="100" step="5" class="input-field w-20 text-right recy-pct"> %
      </div>`;
    };
    const nbVisibles = Math.max(1, rep.filter(x => x.cible && x.cible !== '—' && (Number(x.pct) || 0) > 0).length);
    const modal = openModal('♻ Recyclage PEE', `
      <p class="text-xs text-gray-500 mb-3 leading-relaxed">Chaque année, l'argent versé dans le PEE <b>5 ans plus tôt</b> est débloqué (capital + gains) — c'est automatique, c'est la loi. Une seule question : <b>où l'envoyer ?</b></p>
      <div class="space-y-2">
        ${[0, 1, 2].map(i => `<div class="recy-ligne ${i >= nbVisibles ? 'hidden' : ''}" data-recy-ligne="${i}">${ligne(i)}</div>`).join('')}
        <button type="button" id="recy-ajouter" class="text-[11px] text-gray-500 hover:text-gray-300 underline underline-offset-2 ${nbVisibles >= 3 ? 'hidden' : ''}">+ ajouter une cible</button>
        <p class="text-[11px] text-gray-500">Reste dans le PEE : <b id="recy-reste">—</b></p>
        <label class="text-sm text-gray-300 block pt-2">À partir de<input type="number" name="recy-debut" value="${r.debutAnnee}" min="${new Date().getFullYear()}" max="2100" class="input-field w-28 mt-1"></label>
        <p class="text-[11px] text-gray-500 leading-relaxed pt-1">Tout est déjà pris en compte : l'argent présent aujourd'hui dans le PEE est débloqué par cinquièmes, et la fiscalité (18,6 % de prélèvements sociaux sur les gains, jamais d'impôt sur le revenu) est appliquée automatiquement. Valider active la règle ; l'interrupteur de la carte permet de la couper.</p>
      </div>`, () => {
      const mb = document.getElementById('modal-body');
      const repartition = [0, 1, 2].map(i => ({
        cible: mb.querySelector(`[name="recy-cible-${i}"]`).value,
        pct: Math.max(0, Number(mb.querySelector(`[name="recy-pct-${i}"]`).value) || 0),
      })).filter(x => x.cible !== '—' && x.pct > 0);
      store.set('parametres.recyclagePEE', {
        actif: true, // valider = activer ; l'interrupteur de la carte sert à couper
        repartition: repartition.length ? repartition : [{ cible: 'PEA', pct: 100 }],
        delai: 5, // la loi du PEE : pas un réglage
        debutAnnee: Number(mb.querySelector('[name="recy-debut"]').value) || (new Date().getFullYear() + 1),
        etalerStock: true, // le stock existant se débloque aussi, par cinquièmes
      });
      _keepScroll = window.scrollY;
      document.getElementById('btn-update-projection')?.click();
    });
    // Lignes supplémentaires à la demande
    modal.querySelector('#recy-ajouter')?.addEventListener('click', () => {
      const cachee = modal.querySelector('.recy-ligne.hidden');
      if (cachee) cachee.classList.remove('hidden');
      if (!modal.querySelector('.recy-ligne.hidden')) modal.querySelector('#recy-ajouter')?.classList.add('hidden');
    });
    // Reste dans le PEE (calcul en direct)
    const majReste = () => {
      const somme = [...modal.querySelectorAll('.recy-pct')].reduce((a, i2) => a + (Number(i2.value) || 0), 0);
      const el = modal.querySelector('#recy-reste');
      if (el) { el.textContent = `${Math.max(0, 100 - somme)} %`; el.style.color = somme > 100 ? '#8F3A44' : ''; if (somme > 100) el.textContent = 'répartition > 100 % (sera ramenée à 100)'; }
    };
    modal.querySelectorAll('.recy-pct').forEach(i2 => i2.addEventListener('input', majReste));
    majReste();
  });

  // --- Mouvements modal ---
  const mouvSourceOptions = ['Autre', ...(snapshots.groupKeys || []), 'Épargne', 'Héritage', 'Immo', 'Donation', 'Rente FIRE'];
  const mouvDestOptions = [...mouvSourceOptions];
  const donationTypes = [
    { value: 'abattement_100k', label: 'Abattement 100 000 € (ligne directe)' },
    { value: 'don_sarkozy', label: 'Don Sarkozy (+ abattement 31 865 €)' },
    { value: 'demembrement', label: 'Démembrement nue-propriété' },
    { value: 'purge_pv_cto', label: 'Don CTO avec purge PV' },
    { value: 'donation_av', label: 'Donation Assurance Vie' }
  ];

  function openMouvementModal(year) {
    const data = store.get('mouvementsParAnnee') || {};
    const mvts = data[year] || [];

    let editingIdx = -1; // Track which movement is being edited

    const listHtml = mvts.map((m, i) => {
      const icon = m.type === 'donation' ? '⭐' : m.type === 'depense' ? '🔴' : '🟢';
      const sign = m.type === 'depense' || m.type === 'donation' ? '-' : '+';
      return `<div class="flex items-center gap-2 py-1.5 border-b border-dark-400/20 text-sm">
        <span>${icon}</span>
        <span class="${m.type === 'entree' ? 'text-green-400' : 'text-red-400'} font-medium">${sign}${formatCurrency(Math.abs(m.montant))}</span>
        <span class="text-gray-500 text-[10px]">${m.source || '?'} → ${m.destination || '?'}</span>
        ${m.note ? `<span class="text-cyan-400/70 text-[10px] italic truncate max-w-[150px]">📝 ${m.note}</span>` : ''}
        <button class="ml-auto text-blue-400/50 hover:text-blue-400 text-sm mouv-edit-btn" data-idx="${i}" title="Modifier">✎</button>
        <button class="text-red-400/50 hover:text-red-400 text-sm mouv-del-btn" data-idx="${i}">&times;</button>
      </div>`;
    }).join('');

    const typeOptions = `<option value="entree">Rentrée</option><option value="depense">Dépense</option><option value="donation">Donation</option>`;
    const srcOptions = mouvSourceOptions.map(s => `<option value="${s}">${s}</option>`).join('');
    const dstOptions = mouvDestOptions.map(d => `<option value="${d}">${d}</option>`).join('');
    const donTypeOpts = donationTypes.map(d => `<option value="${d.value}">${d.label}</option>`).join('');

    const body = `
      <div class="mb-4">${mvts.length > 0 ? listHtml : '<p class="text-gray-600 text-sm italic">Aucun mouvement</p>'}</div>
      <div class="border-t border-dark-400/30 pt-4">
        <p id="mvt-form-title" class="text-xs text-gray-400 font-medium mb-3">Ajouter un mouvement</p>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="text-[10px] text-gray-500">Type</label>
            <select id="mvt-type" class="w-full bg-dark-600 border border-dark-400/50 rounded px-2 py-1.5 text-sm text-gray-200">${typeOptions}</select>
          </div>
          <div>
            <label class="text-[10px] text-gray-500">Montant (€/an)</label>
            <input type="number" id="mvt-montant" class="w-full bg-dark-600 border border-dark-400/50 rounded px-2 py-1.5 text-sm text-gray-200" step="100" min="0" placeholder="0">
          </div>
          <div>
            <label class="text-[10px] text-gray-500">Source</label>
            <select id="mvt-source" class="w-full bg-dark-600 border border-dark-400/50 rounded px-2 py-1.5 text-sm text-gray-200">${srcOptions}</select>
          </div>
          <div>
            <label class="text-[10px] text-gray-500">Destination</label>
            <select id="mvt-dest" class="w-full bg-dark-600 border border-dark-400/50 rounded px-2 py-1.5 text-sm text-gray-200">${dstOptions}</select>
          </div>
        </div>
        <div id="mvt-donation-fields" class="hidden mt-3 grid grid-cols-2 gap-3">
          <div>
            <label class="text-[10px] text-gray-500">Type de donation</label>
            <select id="mvt-don-type" class="w-full bg-dark-600 border border-dark-400/50 rounded px-2 py-1.5 text-sm text-yellow-400">${donTypeOpts}</select>
          </div>
          <div>
            <label class="text-[10px] text-gray-500">Bénéficiaire</label>
            <select id="mvt-beneficiaire" class="w-full bg-dark-600 border border-dark-400/50 rounded px-2 py-1.5 text-sm text-gray-200">${(() => {
              const enfants = (store.get('donationConfig') || {}).enfants || [];
              const opts = enfants.map((e, i) => `<option value="${e.prenom || 'Enfant ' + (i + 1)}">${e.prenom || 'Enfant ' + (i + 1)}</option>`);
              if (enfants.length >= 2) opts.push('<option value="Les deux">Les deux</option>');
              opts.push('<option value="">Autre...</option>');
              return opts.join('');
            })()}</select>
          </div>
        </div>
        <div class="mt-3">
          <label class="text-[10px] text-gray-500">Note</label>
          <input type="text" id="mvt-note" class="w-full bg-dark-600 border border-dark-400/50 rounded px-2 py-2.5 text-sm text-gray-200" placeholder="Optionnel...">
        </div>
      </div>`;

    const modal = openModal(`Mouvements — ${year}`, body, () => {
      const montant = Number(document.getElementById('mvt-montant')?.value) || 0;
      if (montant <= 0) return;
      const type = document.getElementById('mvt-type').value;
      const mvtData = {
        type,
        montant,
        source: document.getElementById('mvt-source').value,
        destination: document.getElementById('mvt-dest').value,
        note: document.getElementById('mvt-note')?.value?.trim() || ''
      };
      if (type === 'donation') {
        mvtData.donationType = document.getElementById('mvt-don-type')?.value || 'abattement_100k';
        mvtData.beneficiaire = document.getElementById('mvt-beneficiaire')?.value?.trim() || '';
      }
      const d = store.get('mouvementsParAnnee') || {};
      if (!d[year]) d[year] = [];
      if (editingIdx >= 0 && editingIdx < d[year].length) {
        // Update existing movement, preserve id
        mvtData.id = d[year][editingIdx].id;
        d[year][editingIdx] = mvtData;
      } else {
        mvtData.id = 'mvt-' + Date.now();
        d[year].push(mvtData);
      }
      store.set('mouvementsParAnnee', d);
      navigate('projection');
    });

    // Show/hide donation fields based on type
    const typeSelect = modal.querySelector('#mvt-type');
    const donFields = modal.querySelector('#mvt-donation-fields');
    typeSelect?.addEventListener('change', () => {
      donFields.classList.toggle('hidden', typeSelect.value !== 'donation');
    });

    // Auto-set source/destination based on type
    typeSelect?.addEventListener('change', () => {
      const src = modal.querySelector('#mvt-source');
      const dst = modal.querySelector('#mvt-dest');
      if (typeSelect.value === 'entree') { src.value = 'Autre'; }
      else if (typeSelect.value === 'depense') { dst.value = 'Autre'; }
      else if (typeSelect.value === 'donation') { dst.value = 'Autre'; }
    });

    // Edit buttons — pre-fill form with existing movement data
    modal.querySelectorAll('.mouv-edit-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.idx);
        const m = mvts[idx];
        if (!m) return;
        editingIdx = idx;
        modal.querySelector('#mvt-form-title').textContent = `Modifier le mouvement #${idx + 1}`;
        modal.querySelector('#mvt-type').value = m.type || 'entree';
        modal.querySelector('#mvt-montant').value = m.montant || 0;
        modal.querySelector('#mvt-source').value = m.source || 'Autre';
        modal.querySelector('#mvt-dest').value = m.destination || 'Autre';
        modal.querySelector('#mvt-note').value = m.note || '';
        // Show/hide donation fields
        const donFields = modal.querySelector('#mvt-donation-fields');
        donFields.classList.toggle('hidden', m.type !== 'donation');
        if (m.type === 'donation') {
          modal.querySelector('#mvt-don-type').value = m.donationType || 'abattement_100k';
          modal.querySelector('#mvt-beneficiaire').value = m.beneficiaire || '';
        }
        // Update confirm button text
        const confirmBtn = modal.querySelector('#modal-confirm');
        if (confirmBtn) confirmBtn.textContent = 'Modifier';
      });
    });

    // Delete buttons
    modal.querySelectorAll('.mouv-del-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.idx);
        const d = store.get('mouvementsParAnnee') || {};
        if (d[year] && Array.isArray(d[year])) {
          d[year].splice(idx, 1);
          if (d[year].length === 0) delete d[year];
          store.set('mouvementsParAnnee', d);
          navigate('projection');
        }
      });
    });
  }

  document.querySelectorAll('.mouv-cell').forEach(cell => {
    cell.addEventListener('click', (e) => {
      if (e.target.closest('.proj-tip')) return;
      openMouvementModal(parseInt(cell.dataset.year));
    });
  });

  // --- Heritage CRUD from projection ---
  document.getElementById('proj-add-heritage')?.addEventListener('click', () => {
    openHeritageModal(store, navigate, null, 'projection');
  });

  document.querySelectorAll('.heritage-row[data-heritage-id]').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      const item = (store.get('heritage') || []).find(h => h.id === row.dataset.heritageId);
      if (item) openHeritageModal(store, navigate, item, 'projection');
    });
  });

  document.querySelectorAll('.proj-del-heritage').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      confirmModal('Supprimer cet héritage ?', '', () => {
        store.removeItem('heritage', btn.dataset.id);
        navigate('projection');
      });
    });
  });

  // --- PEA Overflow Targets ---
  function saveOverflowTargets() {
    const rows = document.querySelectorAll('.overflow-target-row');
    const targets = [];
    rows.forEach(row => {
      const select = row.querySelector('.overflow-target-select');
      const pctInput = row.querySelector('.overflow-target-pct');
      if (select && pctInput) {
        targets.push({
          category: select.value,
          pct: Math.max(1, Math.min(100, parseInt(pctInput.value) || 100))
        });
      }
    });
    store.set('parametres.peaOverflowTargets', targets);
    navigate('projection');
  }

  document.querySelectorAll('.overflow-target-select, .overflow-target-pct').forEach(el => {
    el.addEventListener('change', saveOverflowTargets);
  });

  document.querySelectorAll('.overflow-target-delete').forEach(btn => {
    btn.addEventListener('click', () => {
      const targets = (store.get('parametres')?.peaOverflowTargets || []);
      const idx = parseInt(btn.dataset.idx);
      targets.splice(idx, 1);
      store.set('parametres.peaOverflowTargets', targets);
      navigate('projection');
    });
  });

  document.getElementById('btn-add-overflow-target')?.addEventListener('click', () => {
    const targets = store.get('parametres')?.peaOverflowTargets || [];
    const categories = ['cto', 'av', 'bitcoin', 'epargne'];
    // Find first category not already targeted
    const usedCats = new Set(targets.map(t => t.category));
    const available = categories.find(c => !usedCats.has(c));
    const remainingPct = Math.max(1, 100 - targets.reduce((s, t) => s + (t.pct || 0), 0));

    targets.push({
      category: available || 'cto',
      pct: remainingPct
    });
    store.set('parametres.peaOverflowTargets', targets);
    navigate('projection');
  });

  // --- AV Overflow Targets ---
  function saveAVOverflowTargets() {
    const rows = document.querySelectorAll('.av-overflow-target-row');
    const targets = [];
    rows.forEach(row => {
      const select = row.querySelector('.av-overflow-target-select');
      const pctInput = row.querySelector('.av-overflow-target-pct');
      if (select && pctInput) {
        targets.push({
          category: select.value,
          pct: Math.max(1, Math.min(100, parseInt(pctInput.value) || 100))
        });
      }
    });
    store.set('parametres.avOverflowTargets', targets);
    navigate('projection');
  }

  document.querySelectorAll('.av-overflow-target-select, .av-overflow-target-pct').forEach(el => {
    el.addEventListener('change', saveAVOverflowTargets);
  });

  document.querySelectorAll('.av-overflow-target-delete').forEach(btn => {
    btn.addEventListener('click', () => {
      const targets = (store.get('parametres')?.avOverflowTargets || []);
      const idx = parseInt(btn.dataset.idx);
      targets.splice(idx, 1);
      store.set('parametres.avOverflowTargets', targets);
      navigate('projection');
    });
  });

  document.getElementById('btn-add-av-overflow-target')?.addEventListener('click', () => {
    const targets = store.get('parametres')?.avOverflowTargets || [];
    const categories = ['cto', 'bitcoin', 'epargne'];
    const usedCats = new Set(targets.map(t => t.category));
    const available = categories.find(c => !usedCats.has(c));
    const remainingPct = Math.max(1, 100 - targets.reduce((s, t) => s + (t.pct || 0), 0));

    targets.push({
      category: available || 'cto',
      pct: remainingPct
    });
    store.set('parametres.avOverflowTargets', targets);
    navigate('projection');
  });

  // --- Capital Transfers CRUD ---
  document.getElementById('proj-add-transfer')?.addEventListener('click', () => {
    openTransferModal(store, navigate);
  });

  document.querySelectorAll('.transfer-row[data-transfer-id]').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      const transfers = store.get('parametres')?.capitalTransfers || [];
      const item = transfers.find(t => t.id === row.dataset.transferId);
      if (item) openTransferModal(store, navigate, item);
    });
  });

  document.querySelectorAll('.proj-del-transfer').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      confirmModal('Supprimer ce transfert ?', '', () => {
        const transfers = (store.get('parametres')?.capitalTransfers || []).filter(t => t.id !== btn.dataset.id);
        store.set('parametres.capitalTransfers', transfers);
        navigate('projection');
      });
    });
  });

  // Auto-save editable strategy blocks on blur
  const stratFields = [
    // 2026 retiré de l'UI à la demande ; le texte reste dans parametres.strategie.repinvest2026 (aucune donnée perdue)
    { id: 'strat-repinvest2027', key: 'repinvest2027' },
    { id: 'strat-donation', key: 'donation' },
    { id: 'strat-fire', key: 'fire' }
  ];
  stratFields.forEach(({ id, key }) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('focus', () => {
      // Only clear if it's showing the placeholder
      if (el.querySelector('.pointer-events-none')) el.innerHTML = '';
    });
    el.addEventListener('blur', () => {
      const text = el.innerText.trim();
      const params = store.get('parametres') || {};
      if (!params.strategie) params.strategie = {};
      if (text) {
        params.strategie[key] = text;
      } else {
        el.innerHTML = `<span class="text-gray-600 italic pointer-events-none">${el.dataset.placeholder}</span>`;
        delete params.strategie[key];
      }
      store.set('parametres', params);
    });
  });
}
