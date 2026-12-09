// Tutos des pages — bouton 💡 en haut à droite, panneau guide, visite guidée
// pas à pas, et parcours « Découvrir Horizon ». Jamais bloquant : « Passer »
// est toujours là, et chaque visite se relance depuis le 💡.
import { guidePour } from './guides.js?v=20261212h';

const VUS_KEY = 'patrimoine-slv-tutos-vus';
function lireVus() { try { return JSON.parse(localStorage.getItem(VUS_KEY)) || {}; } catch (e) { return {}; } }
function ecrireVu(pageId) {
  try { const v = lireVus(); v[pageId] = true; localStorage.setItem(VUS_KEY, JSON.stringify(v)); } catch (e) { /* plein */ }
}

// Parcours « Découvrir Horizon » : l'ordre pédagogique des pages
const PARCOURS = ['compte', 'suivi-depenses', 'patrimoine', 'projection', 'performance-live'];
let _parcoursIdx = -1; // -1 = pas de parcours en cours
let _navigate = null;
let _etape = 0;
let _pageId = null;

function fermerTout() {
  document.getElementById('tuto-panneau')?.remove();
  document.getElementById('tuto-voile')?.remove();
  document.getElementById('tuto-halo')?.remove();
  document.getElementById('tuto-bulle')?.remove();
}

// ---------- panneau guide (cartes) ----------
function ouvrirPanneau(guide) {
  fermerTout();
  const voile = document.createElement('div');
  voile.id = 'tuto-voile';
  voile.className = 'fixed inset-0 z-[70]';
  voile.style.background = 'rgba(31,36,43,.35)';
  voile.addEventListener('click', fermerTout);
  document.body.appendChild(voile);

  const p = document.createElement('div');
  p.id = 'tuto-panneau';
  p.className = 'fixed top-0 right-0 bottom-0 z-[71] w-full max-w-sm overflow-y-auto shadow-2xl';
  p.style.background = '#FCFBF9';
  p.innerHTML = `
    <div class="px-5 py-4 border-b" style="border-color:rgba(173,170,161,.4);background:rgba(240,238,233,.7)">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2.5">
          <span class="text-xl">💡</span>
          <div>
            <div class="text-[15px] font-bold text-gray-100" style="font-family:'Fraunces',Georgia,serif">${guide.titre}</div>
            <div class="text-[11px] text-gray-500">Guide de la page</div>
          </div>
        </div>
        <button id="tuto-fermer" class="text-gray-500 hover:text-gray-200 text-lg px-1">✕</button>
      </div>
      <p class="text-[12.5px] text-gray-400 mt-2 leading-relaxed">${guide.accueil}</p>
    </div>
    <div class="p-4 space-y-2.5">
      ${(guide.cartes || []).map(c => `
      <div class="rounded-xl border p-3 flex gap-3 items-start" style="border-color:rgba(173,170,161,.4);background:#FCFBF9">
        <span class="text-lg flex-shrink-0">${c.pic}</span>
        <div>
          <div class="text-[12.5px] font-bold text-gray-200">${c.titre}</div>
          <div class="text-[12px] text-gray-500 leading-relaxed">${c.texte}</div>
        </div>
      </div>`).join('')}
    </div>
    <div class="px-4 pb-5 space-y-2">
      ${(guide.etapes || []).length ? `<button id="tuto-lancer" class="w-full btn-or rounded-xl py-2.5 text-sm font-semibold">▶ Lancer la visite guidée</button>` : ''}
      ${_pageId === 'performance-live' ? `<a href="aide-performance.html" target="_blank" rel="noopener" class="block text-center w-full rounded-xl py-2.5 text-sm font-semibold border transition hover:opacity-80" style="border-color:rgba(185,160,92,.5);color:#947A36">📖 Le guide détaillé pas à pas</a>` : ''}
      ${_pageId === 'compte' ? `<button id="tuto-parcours" class="w-full rounded-xl py-2.5 text-sm font-semibold border transition hover:opacity-80" style="border-color:rgba(31,58,95,.4);color:#1F3A5F">🚀 Découvrir Horizon (visite complète)</button>` : ''}
    </div>`;
  document.body.appendChild(p);
  p.querySelector('#tuto-fermer').addEventListener('click', fermerTout);
  p.querySelector('#tuto-lancer')?.addEventListener('click', () => { fermerTout(); lancerVisite(guide); });
  p.querySelector('#tuto-parcours')?.addEventListener('click', () => {
    fermerTout();
    _parcoursIdx = 0;
    if (_pageId === PARCOURS[0]) lancerVisite(guide);
    else if (_navigate) _navigate(PARCOURS[0]);
  });
}

// ---------- visite guidée (bulles ancrées) ----------
function lancerVisite(guide) {
  if (!(guide.etapes || []).length) return;
  _etape = 0;
  ecrireVu(_pageId);
  montrerEtape(guide);
}

function montrerEtape(guide) {
  document.getElementById('tuto-halo')?.remove();
  document.getElementById('tuto-bulle')?.remove();
  const et = guide.etapes[_etape];
  if (!et) { finVisite(); return; }

  let cible = null;
  for (const sel of et.cible.split(',')) {
    cible = document.querySelector(sel.trim());
    if (cible) break;
  }
  if (cible) cible.scrollIntoView({ behavior: 'smooth', block: 'center' });

  setTimeout(() => {
    let rect = null;
    if (cible) {
      const r = cible.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) rect = r;
    }
    // Halo : la zone montrée reste claire, le reste s'assombrit
    const halo = document.createElement('div');
    halo.id = 'tuto-halo';
    halo.className = 'fixed z-[70] rounded-xl pointer-events-none';
    if (rect) {
      halo.style.cssText += `top:${rect.top - 6}px;left:${rect.left - 6}px;width:${rect.width + 12}px;height:${rect.height + 12}px;box-shadow:0 0 0 9999px rgba(31,36,43,.45);border:2px solid #B9A05C;`;
    } else {
      halo.style.cssText += 'inset:0;background:rgba(31,36,43,.45);border-radius:0;';
    }
    document.body.appendChild(halo);

    const bulle = document.createElement('div');
    bulle.id = 'tuto-bulle';
    bulle.className = 'fixed z-[71] w-[300px] max-w-[88vw] rounded-2xl shadow-2xl p-4';
    bulle.style.background = '#FCFBF9';
    const dernier = _etape === guide.etapes.length - 1;
    const enParcours = _parcoursIdx >= 0 && _parcoursIdx < PARCOURS.length - 1;
    bulle.innerHTML = `
      <div class="text-[13px] font-bold text-gray-100 mb-1" style="font-family:'Fraunces',Georgia,serif">💡 ${et.titre}</div>
      <div class="text-[12.5px] text-gray-500 leading-relaxed mb-3">${et.texte}</div>
      <div class="flex items-center justify-between">
        <button id="tuto-passer" class="text-[11.5px] text-gray-500 hover:text-gray-300">Passer</button>
        <div class="flex items-center gap-2">
          <span class="text-[10.5px] text-gray-600 tabular-nums">${_etape + 1}/${guide.etapes.length}</span>
          <button id="tuto-suivant" class="btn-or rounded-lg px-4 py-1.5 text-[12px] font-semibold">${dernier ? (enParcours ? 'Page suivante ▸' : 'Terminer ✓') : 'Suivant ▸'}</button>
        </div>
      </div>`;
    document.body.appendChild(bulle);
    // Position : sous la zone si la place le permet, sinon au-dessus, sinon centré
    const bh = bulle.offsetHeight, bw = bulle.offsetWidth;
    if (rect) {
      let top = rect.bottom + 12;
      if (top + bh > window.innerHeight - 10) top = Math.max(10, rect.top - bh - 12);
      let left = Math.min(Math.max(10, rect.left + rect.width / 2 - bw / 2), window.innerWidth - bw - 10);
      bulle.style.top = top + 'px';
      bulle.style.left = left + 'px';
    } else {
      bulle.style.top = Math.max(10, (window.innerHeight - bh) / 2) + 'px';
      bulle.style.left = Math.max(10, (window.innerWidth - bw) / 2) + 'px';
    }
    bulle.querySelector('#tuto-passer').addEventListener('click', () => { _parcoursIdx = -1; fermerTout(); });
    bulle.querySelector('#tuto-suivant').addEventListener('click', () => {
      _etape++;
      if (_etape >= guide.etapes.length) finVisite();
      else montrerEtape(guide);
    });
  }, cible ? 420 : 0);
}

function finVisite() {
  fermerTout();
  if (_parcoursIdx >= 0) {
    _parcoursIdx++;
    if (_parcoursIdx < PARCOURS.length && _navigate) _navigate(PARCOURS[_parcoursIdx]);
    else _parcoursIdx = -1;
  }
}

// ---------- montage par page (appelé par app.js à chaque rendu) ----------
export function monter(pageId, store, navigate) {
  _navigate = navigate;
  _pageId = pageId;
  document.getElementById('tuto-btn')?.remove();
  // Preference du profil : mode tuto desactive = ni bouton ni visites
  if (store.get('parametres')?.tutosDesactives) { fermerTout(); _parcoursIdx = -1; return; }
  const guide = guidePour(pageId);
  if (!guide) { fermerTout(); return; }

  // Bouton 💡 — la norme : en haut à droite de la page
  const btn = document.createElement('button');
  btn.id = 'tuto-btn';
  btn.title = 'Guide de la page';
  btn.className = 'fixed z-[60] w-9 h-9 rounded-full shadow-lg flex items-center justify-center text-base transition hover:scale-110';
  btn.style.cssText = 'top:14px;right:16px;background:#FCFBF9;border:1px solid rgba(185,160,92,.5);';
  btn.textContent = '💡';
  btn.addEventListener('click', () => ouvrirPanneau(guide));
  document.body.appendChild(btn);

  // Parcours en cours : on enchaîne la visite de cette page
  if (_parcoursIdx >= 0 && PARCOURS[_parcoursIdx] === pageId) {
    setTimeout(() => lancerVisite(guide), 700);
    return;
  }
  // Première venue sur la page : la visite se lance toute seule (Passer la coupe)
  if ((guide.etapes || []).length && !lireVus()[pageId]) {
    setTimeout(() => { if (_pageId === pageId) lancerVisite(guide); }, 800);
  }
}
