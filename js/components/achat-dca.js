// Horizon — fenêtre « Ajouter l'achat dans Performance », ouverte quand un DCA est
// coché dans Vie quotidienne. Une seule saisie : Performance suit, après validation.
import { openModal, confirmModal, showToast, showModalError, formatCurrency } from '../utils.js?v=20270101e';
import { prixConnu } from './performance-live.js?v=20270101e';
import { cleAchat, achatFait, repartition, partsPour, ajouterAchat, retirerAchat } from '../achat-dca.js?v=20270101e';

const propre = (t) => String(t ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const nombre = (t) => { const v = parseFloat(String(t ?? '').replace(/[\s\u202f\u00a0]/g, '').replace(',', '.')); return Number.isFinite(v) ? v : 0; };
const nbParts = (v) => (Number(v) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 6 });
const nomLigne = (l) => `${l.nom || 'Ligne'} · ${l.titulaire ? `${l.titulaire}, ` : ''}${l.enveloppe || ''}`;
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const lignesDe = (store) => store.get('perfLive')?.lignes || [];
const concerne = (store, dca) => !!dca && Number(dca.montant) > 0 && !dca.perfIgnore && lignesDe(store).length > 0;

/** Petite pastille sur la ligne du DCA : achat ajouté, ou à ajouter. */
export function pastilleAchat(store, dca, mois, coche) {
  if (!coche || !concerne(store, dca)) return '';
  return achatFait(store.get('perfLive'), cleAchat(dca.id, mois))
    ? '<span class="hz-perf hz-perf-fait" title="Achat ajouté dans Performance">✓<span class="hidden sm:inline"> Perf.</span></span>'
    : `<button type="button" class="hz-perf" data-dca-perf="${dca.id}" title="Ajouter cet achat dans Performance">+ Perf.</button>`;
}

/** Choix de la ligne liée, dans « Modifier le DCA ». */
export function champLien(store, dca) {
  const l = lignesDe(store);
  if (!l.length) return '';
  const actuel = dca.perfIgnore ? 'non' : (dca.perfLiens || []).length > 1 ? 'plusieurs' : dca.perfLiens?.[0]?.id || '';
  const o = [['', 'Me proposer la ligne'], ...(actuel === 'plusieurs' ? [['plusieurs', 'Plusieurs lignes (déjà réparties)']] : []), ...l.map(x => [x.id, nomLigne(x)]), ['non', 'Ne rien ajouter']];
  return `<div class="mb-4"><label for="field-perfLien" class="block text-sm font-medium text-gray-300 mb-1.5">Achat dans Performance</label><select id="field-perfLien" data-avant="${actuel}" class="input-field w-full">${o.map(([v, t]) => `<option value="${v}" ${v === actuel ? 'selected' : ''}>${propre(t)}</option>`).join('')}</select></div>`;
}
export function lireLien(dca) {
  const c = document.getElementById('field-perfLien');
  if (!c || c.value === c.dataset.avant) return;
  delete dca.perfIgnore;
  delete dca.perfLiens;
  if (c.value === 'non') dca.perfIgnore = true;
  else if (c.value) dca.perfLiens = [{ id: c.value, part: 1 }];
}

/** DCA décoché : l'achat ajouté ce mois-ci est-il à retirer aussi ? */
export function proposerRetrait(store, dca, mois, apres) {
  const cle = cleAchat(dca?.id, mois);
  if (!dca || !achatFait(store.get('perfLive'), cle)) return;
  confirmModal('Retirer aussi l’achat ?', `« ${propre(dca.nom)} » avait été ajouté dans Performance. Tu le retires là-bas aussi ?`, () => {
    store.set('perfLive', retirerAchat(store.get('perfLive'), cle));
    showToast('Achat retiré de Performance.', 'success', 3000);
    apres?.();
  }, { danger: false, okLabel: 'Le retirer' });
}

export function ouvrirAchat(store, dca, mois, apres) {
  if (!concerne(store, dca) || achatFait(store.get('perfLive'), cleAchat(dca.id, mois))) return;
  const lignes = lignesDe(store), par = Object.fromEntries(lignes.map(l => [l.id, l])), options = (id) => `<option value="">Choisis la ligne…</option>${lignes.map(l => `<option value="${propre(l.id)}" ${l.id === id ? 'selected' : ''}>${propre(nomLigne(l))}</option>`).join('')}`;
  const bloc = (r) => `
    <div class="rounded-xl border border-dark-400/40 p-3 mb-3" data-achat>
      <select data-a-ligne class="input-field w-full" aria-label="Ligne de Performance">${options(r.id)}</select>
      <div class="grid grid-cols-2 gap-3 mt-2.5">
        <label class="block text-xs text-gray-400">Montant versé (€)<input data-a-montant type="text" inputmode="decimal" value="${String(r.montant.toFixed(2)).replace('.', ',')}" class="input-field w-full mt-1"></label>
        <label class="block text-xs text-gray-400" data-a-zone-parts>Parts achetées<input data-a-parts type="text" inputmode="decimal" class="input-field w-full mt-1"></label>
      </div>
      <p class="text-xs text-gray-500 leading-relaxed mt-2" data-a-note></p>
    </div>`;
  const modal = openModal('Ajouter dans Performance', `
    <p class="text-sm text-gray-300 leading-relaxed mb-3"><b class="text-gray-100">${propre(dca.nom)}</b>, ${formatCurrency(dca.montant)}. Vérifie et valide : Performance se met à jour, rien d'autre à saisir.</p>
    <label class="block text-xs text-gray-400 mb-3">Date de l'achat<input data-a-date type="date" value="${aujourdhui()}" class="input-field w-full mt-1"></label>
    <div data-a-blocs>${repartition(store.getAll(), dca).map(bloc).join('')}</div>
    <p class="text-xs mb-2" data-a-ecart style="color:#8A5A1C"></p>
    <div class="flex items-center justify-between gap-3 flex-wrap">
      <button type="button" data-a-plus class="text-xs text-accent-blue font-semibold py-1">+ Répartir sur une autre ligne</button>
      <button type="button" data-a-jamais class="text-xs text-gray-500 underline underline-offset-2 py-1">Ne plus proposer pour ce DCA</button>
    </div>`, () => {
    const date = modal.querySelector('[data-a-date]').value, l = lire();
    if (!date) { showModalError('Indique la date de l’achat.'); return false; }
    if (!l.length) { showModalError('Indique au moins un montant.'); return false; }
    if (l.some(x => !x.id)) { showModalError('Choisis la ligne de Performance.'); return false; }
    if (l.some(x => par[x.id].regime !== 'annuel' && !(x.parts > 0))) { showModalError('Indique le nombre de parts achetées (il est dans l’activité de ton courtier).'); return false; }
    store.set('perfLive', ajouterAchat(store.get('perfLive'), cleAchat(dca.id, mois), date, l));
    // La répartition validée servira le mois prochain
    const total = l.reduce((t, x) => t + x.montant, 0);
    store.set('dcaMensuelsTR', (store.get('dcaMensuelsTR') || []).map(d => (d.id === dca.id ? { ...d, perfLiens: l.map(x => ({ id: x.id, part: x.montant / total })) } : d)));
    showToast('Achat ajouté dans Performance ✓', 'success', 3000);
    setTimeout(() => apres?.(), 0);
    return true;
  });
  modal.querySelector('#modal-confirm').textContent = 'Ajouter l’achat';
  modal.querySelector('#modal-cancel').textContent = 'Plus tard';

  const lire = () => [...modal.querySelectorAll('[data-achat]')].map(b => ({ id: b.querySelector('[data-a-ligne]').value, montant: nombre(b.querySelector('[data-a-montant]').value), parts: nombre(b.querySelector('[data-a-parts]').value) })).filter(x => x.montant > 0);
  const maj = (b, recalculer) => {
    const l = par[b.querySelector('[data-a-ligne]').value], p = prixConnu(l), parts = b.querySelector('[data-a-parts]'), note = b.querySelector('[data-a-note]'), fonds = l?.regime === 'annuel';
    b.querySelector('[data-a-zone-parts]').style.visibility = fonds ? 'hidden' : '';
    if (recalculer && parts.dataset.main !== '1') { const q = p ? partsPour(nombre(b.querySelector('[data-a-montant]').value), p.prix) : null; parts.value = q ? String(q).replace('.', ',') : ''; }
    note.textContent = !l ? '' : fonds ? 'Fonds euros : la valeur augmente du versement.'
      : `${p ? `Calculé au cours ${p.date ? `du ${p.date.slice(8)}/${p.date.slice(5, 7)}` : 'connu'} : ${formatCurrency(p.prix)}. Corrige avec le nombre exact de ton courtier si tu l'as. ` : 'Cours inconnu : recopie le nombre de parts de ton courtier. '}Total après achat : ${nbParts((Number(l.quantite) || 0) + nombre(parts.value))} parts.`;
    const e = lire().reduce((t, x) => t + x.montant, 0) - Number(dca.montant);
    modal.querySelector('[data-a-ecart]').textContent = Math.abs(e) >= 0.005 ? `Le total saisi fait ${formatCurrency(Math.abs(e))} de ${e > 0 ? 'plus' : 'moins'} que le DCA.` : '';
  };
  const brancher = (b) => {
    b.addEventListener('input', (e) => { if (e.target.matches('[data-a-parts]')) e.target.dataset.main = '1'; maj(b, !e.target.matches('[data-a-parts]')); });
    b.querySelector('[data-a-ligne]').addEventListener('change', () => { b.querySelector('[data-a-parts]').dataset.main = ''; maj(b, true); });
    maj(b, true);
  };
  modal.querySelectorAll('[data-achat]').forEach(brancher);
  modal.querySelector('[data-a-plus]').addEventListener('click', () => {
    const reste = Math.max(0, Number(dca.montant) - lire().reduce((t, x) => t + x.montant, 0)), z = modal.querySelector('[data-a-blocs]');
    z.insertAdjacentHTML('beforeend', bloc({ id: null, montant: Math.round(reste * 100) / 100 }));
    brancher(z.lastElementChild);
  });
  modal.querySelector('[data-a-jamais]').addEventListener('click', () => {
    store.set('dcaMensuelsTR', (store.get('dcaMensuelsTR') || []).map(d => (d.id === dca.id ? { ...d, perfIgnore: true } : d)));
    modal.close();
    showToast('D’accord. Pour changer d’avis, touche le nom du DCA.', 'info', 4500);
    apres?.();
  });
}
