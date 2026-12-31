// Horizon — « Du temps gagné » : la carte de la page Liberté financière et la
// feuille qui s'ouvre après une clôture. Le calcul est dans js/temps-gagne.js.
import { promptModal, showToast } from '../utils.js?v=20261231a';
import { dateLiberte, moisGagnesAvec, resumeAnnee, corrigerMois } from '../temps-gagne.js?v=20261231a';

const E = (v) => `${Math.round(v).toLocaleString('fr-FR')}\u00a0€`;
const J = (n) => `${Math.abs(n)}\u00a0jour${Math.abs(n) > 1 ? 's' : ''}`;
const jourDe = (iso) => new Date(iso + 'T12:00:00');
const longue = (iso) => jourDe(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const nomMois = (m) => jourDe(m + '-01').toLocaleDateString('fr-FR', { month: 'long' });
const maj = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const OR = '#7C6527', FR = "font-family:'Fraunces',Georgia,serif;font-weight:600";

// Un soleil sur sa ligne d'horizon : plus le mois a compté, plus il avance
const soleil = (x) => `<svg viewBox="0 0 330 70" class="w-full my-2" aria-hidden="true"><path d="M8 54H322" stroke="#C9C4B8" stroke-width="1.5"/><path d="M8 54H${x}" stroke="#B9A05C" stroke-width="3" stroke-linecap="round"/><path d="M${x - 17} 54a17 17 0 0134 0z" fill="#B9A05C"/><path d="M${x} 28v-9M${x - 20} 36l-6-6M${x + 20} 36l6-6" stroke="#B9A05C" stroke-width="2.4" stroke-linecap="round"/></svg>`;

function phrase(m) {
  const ecart = m.investi - m.prevu, valent = Math.round(m.investi * m.jpe);
  if (m.jours > 0) return `Tu as investi ${E(m.investi)}, soit ${E(ecart)} de plus que prévu.`;
  if (m.jours < 0) return `Tu as investi ${E(m.investi)} sur les ${E(m.prevu)} prévus.`;
  return `Tu as investi ${E(m.investi)}, comme prévu. ${valent > 0 ? `Ce versement compte pour ${J(valent)} de liberté dans ta projection.` : ''}`;
}

// ── Après la clôture ──
export function ouvrirFeuille(store, mois, { voirMois } = {}) {
  const m = (store.get('tempsGagne') || {})[mois], r = resumeAnnee(store.getAll(), Number(mois.slice(0, 4)));
  if (!m || !r) { voirMois?.(); return; }
  document.getElementById('app-modal')?.remove();
  const titre = m.jours > 0 ? `${J(m.jours)}<br>de liberté gagné${m.jours > 1 ? 's' : ''}` : m.jours < 0 ? `${J(m.jours)}<br>de plus à parcourir` : 'Cap tenu';
  // Un mois en dessous : la plus grosse dépense ponctuelle, en simple constat
  const grosse = m.jours < 0 ? ((store.get('archiveDepenses') || []).find(a => a.mois === mois)?.operations || [])
    .filter(o => !/^(virement|investissement|ndf)$/i.test(o.categorie || '')).sort((a, b) => Number(b.montant) - Number(a.montant))[0] : null;
  const el = document.createElement('div');
  el.id = 'app-modal';
  el.className = 'fixed inset-0 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 sm:p-4';
  el.innerHTML = `
    <div class="bg-dark-700 rounded-t-3xl sm:rounded-3xl shadow-2xl w-full max-w-md border border-dark-400/50 px-7 pt-8 pb-6" role="dialog" aria-modal="true" aria-label="Temps gagné">
      <p class="text-sm text-gray-400">${maj(nomMois(mois))} est clôturé</p>
      <p class="mt-1.5 ${m.jours < 0 ? 'text-gray-100' : ''}" style="${FR};font-size:${m.jours < 0 ? 'clamp(27px,8vw,34px)' : 'clamp(32px,9.6vw,40px)'};line-height:1.14;${m.jours < 0 ? '' : `color:${OR}`}">${titre}</p>
      ${soleil(Math.max(120, Math.min(290, 225 + m.jours * 3)))}
      <p class="text-base text-gray-300 leading-relaxed">${phrase(m)}</p>
      ${m.jours < 0 ? `<p class="text-base text-gray-300 leading-relaxed mt-2">Ça arrive, et ton cap tient : ${r.date.slice(0, 4)}.</p>` : ''}
      ${grosse && Number(grosse.montant) >= 150 ? `<p class="text-sm text-gray-400 mt-2" data-grosse></p>` : ''}
      ${m.jours ? `<p class="text-sm text-gray-400 mt-2">Ta date estimée : ${longue(r.date)}.</p>` : ''}
      <button type="button" data-tg="mois" class="btn-or w-full rounded-xl py-3.5 mt-6 text-base font-semibold">Voir le bilan ${/^[ao]/.test(nomMois(mois)) ? 'd’' : 'de '}${nomMois(mois)}</button>
      <button type="button" data-tg="fermer" class="w-full py-3 mt-1 text-sm text-gray-400 hover:text-gray-200 transition">Fermer</button>
    </div>`;
  const texte = el.querySelector('[data-grosse]');
  if (texte) texte.textContent = `Ta plus grosse dépense du mois : ${grosse.description || grosse.categorie}, ${E(Number(grosse.montant))}.`;
  document.body.append(el);
  const fermer = () => { document.removeEventListener('keydown', echap); el.remove(); };
  const echap = (e) => { if (e.key === 'Escape') fermer(); };
  document.addEventListener('keydown', echap);
  el.addEventListener('click', (e) => {
    const q = e.target.closest('[data-tg]')?.dataset.tg;
    if (q === 'mois') { fermer(); voirMois?.(); } else if (q === 'fermer' || e.target === el) fermer();
  });
}

// ── Page Liberté financière ──
let _choisi = null; // mois affiché sous les barres

function barres(r) {
  const v = Array.from({ length: 12 }, (_, i) => r.mois.find(m => Number(m.mois.slice(5)) === i + 1) || null);
  const max = Math.max(...r.mois.map(m => m.jours), 0), min = Math.min(...r.mois.map(m => m.jours), 0), px = (n) => Math.abs(n) / Math.max(max - min, 1) * 96;
  const choisi = r.mois.find(m => m.mois === _choisi) || r.mois[r.mois.length - 1];
  return `
    <div class="flex mt-3" role="group" aria-label="Jours gagnés par mois">
      ${v.map((m, i) => {
        const la = m && m.mois === choisi.mois, lettre = 'JFMAMJJASOND'[i];
        const lab = m ? `<span class="block text-xs font-semibold tabular-nums ${la ? 'text-gray-100' : 'text-gray-400'}">${m.jours > 0 ? '+' : m.jours < 0 ? '−' : ''}${Math.abs(m.jours)}</span>` : '';
        const h = `<span class="flex flex-col justify-end px-0.5 sm:px-1.5" style="height:${px(max) + 20}px;border-bottom:1.5px solid #C9C4B8">${m && m.jours >= 0 ? lab + `<span class="block rounded-t" style="height:${Math.max(m.jours ? 3 : 0, px(m.jours))}px;background:${la ? '#B9A05C' : '#CDBB88'}"></span>` : ''}</span>`;
        const b = min < 0 ? `<span class="block px-0.5 sm:px-1.5" style="height:${px(min) + 20}px">${m && m.jours < 0 ? `<span class="block rounded-b" style="height:${Math.max(3, px(m.jours))}px;background:#8FA0B8"></span>` + lab : ''}</span>` : '';
        const pied = `<span class="block text-[11px] text-gray-500 mt-1">${lettre}</span>`;
        return m ? `<button type="button" class="flex-1 min-w-0 text-center" data-tg-mois="${m.mois}" aria-pressed="${la}" aria-label="${maj(nomMois(m.mois))} : ${m.jours} jours">${h}${b}${pied}</button>` : `<span class="flex-1 min-w-0 text-center">${h}${b}${pied}</span>`;
      }).join('')}
    </div>
    <div class="flex items-start justify-between gap-3 mt-3">
      <p class="text-sm text-gray-300 leading-relaxed"><b class="text-gray-100">${maj(nomMois(choisi.mois))}.</b> ${phrase(choisi)}</p>
      <button type="button" data-tg-corriger="${choisi.mois}" class="btn-ghost flex-shrink-0">Corriger</button>
    </div>`;
}

export function carte(store) {
  const vif = dateLiberte(store);
  if (!vif) return ''; // liberté hors de portée de la projection, ou déjà atteinte
  const an = new Date().getFullYear(), etat = store.getAll();
  const r = resumeAnnee(etat, an) || resumeAnnee(etat, an - 1);
  const mois = moisGagnesAvec(store, 50);
  const siPlus = mois > 0 ? `<p class="text-sm text-gray-300 leading-relaxed rounded-xl px-4 py-3 mt-4" style="background:rgba(185,160,92,.12);max-width:560px"><b class="text-gray-100">Et si ?</b> Avec ${E(50)} de plus chaque mois, ta liberté arriverait ${mois >= 24 ? `${(mois / 12).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}\u00a0ans` : `${mois}\u00a0mois`} plus tôt.</p>` : '';
  const comment = `
    <details class="mt-3"><summary class="text-xs text-gray-500 cursor-pointer select-none">Comment c'est calculé</summary>
      <p class="text-xs text-gray-500 leading-relaxed mt-2" style="max-width:640px">À chaque clôture, Horizon compare ce que tu as investi au versement prévu par ton plan, puis refait ta projection avec cette différence. L'écart entre les deux dates, ce sont tes jours. La bourse n'entre jamais dans ce compte : elle peut baisser et toi gagner du temps. La date est une estimation, elle suit tes hypothèses de rendement et de dépenses.</p>
    </details>`;
  const cadre = (g, d) => `<div class="card-dark rounded-xl p-5" id="temps-gagne"><div class="grid gap-x-10 gap-y-4 ${d ? 'md:grid-cols-[minmax(220px,300px)_1fr]' : ''}">${g}${d || ''}</div>${comment}</div>`;
  if (!r) {
    return cadre(`<div>
        <p class="text-sm text-gray-400">Ta date de liberté, estimée aujourd'hui</p>
        <p class="text-gray-100 mt-1" style="${FR};font-size:clamp(26px,7vw,34px);line-height:1.2">${longue(vif)}</p>
        <p class="text-sm text-gray-400 leading-relaxed mt-2" style="max-width:560px">Dès ta clôture de janvier, chaque mois te dira de combien de jours tu t'en es rapproché, selon ce que tu as investi par rapport à ton plan.</p>
        ${siPlus}
      </div>`);
  }
  const autreAnnee = vif.slice(0, 4) !== r.date.slice(0, 4);
  return cadre(`<div>
      <p class="text-sm text-gray-400">Ta date de liberté</p>
      <p class="text-gray-100 mt-1" style="${FR};font-size:clamp(26px,7vw,34px);line-height:1.2">${longue(r.date)}</p>
      <p class="text-sm text-gray-400 mt-1.5">Au 1<sup>er</sup> janvier ${r.annee}, c'était le ${longue(r.depart)}.</p>
      ${autreAnnee ? `<p class="text-xs text-gray-500 leading-relaxed mt-2">Ta projection du jour donne ${vif.slice(0, 4)} : elle suit aussi la bourse et tes réglages. Ce compteur ne mesure que ton effort.</p>` : ''}
      ${siPlus}
    </div>`, `<div>
      <p class="text-sm text-gray-400">${r.jours < 0 ? 'À rattraper' : r.jours > 1 ? 'Gagnés' : 'Gagné'} en ${r.annee}</p>
      <p style="${FR};font-size:clamp(28px,8vw,38px);line-height:1.15;${r.jours > 0 ? `color:${OR}` : ''}" class="${r.jours > 0 ? '' : 'text-gray-100'} mt-0.5">${J(r.jours)}</p>
      ${barres(r)}
    </div>`);
}

export function brancher(store, navigate) {
  const zone = document.getElementById('temps-gagne');
  if (!zone) return;
  zone.addEventListener('click', (e) => {
    const m = e.target.closest('[data-tg-mois]')?.dataset.tgMois, c = e.target.closest('[data-tg-corriger]')?.dataset.tgCorriger;
    if (m) { _choisi = m; navigate('liberte'); }
    if (c) {
      promptModal(`Investi en ${nomMois(c)} (€)`, String(store.get('tempsGagne')[c].investi).replace('.', ','), (val) => {
        const v = parseFloat(String(val).replace(/[\s\u202f\u00a0]/g, '').replace(',', '.'));
        if (!(v >= 0)) { showToast('Indique un montant en euros.', 'error', 3000); return; }
        corrigerMois(store, c, v);
        navigate('liberte');
      });
    }
  });
}
