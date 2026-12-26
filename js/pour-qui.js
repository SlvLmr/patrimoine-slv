// « Pour qui ? » — rattache une dépense ponctuelle à un enfant ou à soi-même,
// pour savoir plus tard ce qui a été dépensé pour chacun.
// Sur l'opération : op.pour = 'moi' ou identifiant de l'enfant, op.pourNom = le
// prénom au moment de la saisie (relisible même si la fiche change ensuite).
// Champ facultatif : absent = non précisé. Les prénoms viennent de la page Compte.
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Teintes proposées : assez denses pour se lire sur la crème, et traduites par
// js/theme.js en mode sombre. Un nom de teinte est enregistré, jamais un code.
export const TEINTES = {
  or: '#6B561C', bleu: '#1F5FA8', rose: '#A83268', vert: '#2A6B45',
  violet: '#6D3FA3', orange: '#A34A12', turquoise: '#0A6A6E', rouge: '#A3302A',
};
const ORDRE_ENFANTS = ['bleu', 'rose', 'vert', 'violet', 'orange', 'turquoise', 'rouge'];

const idEnfant = (e) => String(e.id || 'enfant-' + (e.prenom || '').trim().toLowerCase());

// « Moi » porte le prénom de la page Compte (même règle que Performance)
const monNom = (store) => (store.get('userInfo')?.prenom || '').trim() || 'Moi';

export function ciblesPourQui(store) {
  const enfants = (store.get('donationConfig')?.enfants || []).filter(e => (e.prenom || '').trim());
  if (!enfants.length) return []; // sans enfant, la question ne se pose pas
  const cibles = [
    ...enfants.map(e => ({ id: idEnfant(e), nom: e.prenom.trim(), teinte: TEINTES[e.couleur] ? e.couleur : null })),
    { id: 'moi', nom: monNom(store), teinte: TEINTES[store.get('userInfo')?.couleur] ? store.get('userInfo').couleur : null },
  ];
  // Teinte d'office tant que rien n'est choisi : jamais deux fois la même
  const prises = new Set(cibles.map(c => c.teinte).filter(Boolean));
  for (const c of cibles) {
    if (c.teinte) continue;
    const libres = (c.id === 'moi' ? ['or', ...ORDRE_ENFANTS] : ORDRE_ENFANTS).filter(t => !prises.has(t));
    c.teinte = libres[0] || 'or';
    prises.add(c.teinte);
  }
  return cibles;
}

const couleurDe = (store, id) => TEINTES[ciblesPourQui(store).find(c => c.id === id)?.teinte] || TEINTES.or;
const voile = (hex) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',')},.15)`;

// ── Page Compte : un point de couleur à côté du prénom, mini-palette au toucher ──
// « qui » : 'moi' ou le rang de l'enfant dans la fiche (son prénom peut changer).
function cibleDe(store, qui) {
  const e = qui === 'moi' ? null : (store.get('donationConfig')?.enfants || [])[Number(qui)];
  const id = qui === 'moi' ? 'moi' : e && idEnfant(e);
  return ciblesPourQui(store).find(c => c.id === id) || null; // rien tant qu'aucun enfant n'est nommé
}

export function pointCouleurHtml(store, qui) {
  const c = cibleDe(store, qui);
  return `
    <span class="relative flex-shrink-0 ${c ? '' : 'hidden'}" data-couleur-qui="${qui}">
      <button type="button" class="w-8 h-8 -my-2 -ml-1 flex items-center justify-center rounded-full" aria-haspopup="true" aria-expanded="false" aria-label="Couleur de ${esc(c?.nom)}" title="Sa couleur dans Vie quotidienne">
        <span class="w-2.5 h-2.5 rounded-full" style="background:${TEINTES[c?.teinte] || TEINTES.or}"></span>
      </button>
    </span>`;
}

let fermerPalette = null;
export function brancherCouleurs(store, apres) {
  fermerPalette?.();
  document.querySelectorAll('[data-couleur-qui]').forEach(zone => {
    const bouton = zone.querySelector('button');
    bouton.addEventListener('click', () => {
      const dejaOuverte = bouton.getAttribute('aria-expanded') === 'true';
      fermerPalette?.();
      const c = cibleDe(store, zone.dataset.couleurQui);
      if (dejaOuverte || !c) return;
      const pal = document.createElement('div');
      pal.className = 'absolute top-7 left-0 z-30 w-max grid grid-cols-4 gap-0.5 p-1.5 rounded-xl bg-dark-800 border border-dark-400/40 shadow-lg';
      pal.setAttribute('role', 'radiogroup');
      pal.setAttribute('aria-label', `Couleur de ${c.nom}`);
      pal.innerHTML = Object.entries(TEINTES).map(([t, hex]) => `
        <button type="button" role="radio" aria-checked="${t === c.teinte}" aria-label="${t}" title="${t}" data-teinte="${t}" class="w-8 h-8 flex items-center justify-center rounded-full">
          <span class="w-4 h-4 rounded-full" style="background:${hex};${t === c.teinte ? `outline:1.5px solid ${hex};outline-offset:2px` : ''}"></span>
        </button>`).join('');
      zone.append(pal);
      const r = pal.getBoundingClientRect(), trop = r.right - (document.documentElement.clientWidth - 12);
      if (trop > 0) pal.style.left = `${-trop}px`;
      bouton.setAttribute('aria-expanded', 'true');
      const dehors = (e) => { if (!zone.contains(e.target)) fermerPalette?.(); };
      const touche = (e) => { if (e.key === 'Escape') { fermerPalette?.(); bouton.focus({ preventScroll: true }); } };
      document.addEventListener('pointerdown', dehors);
      document.addEventListener('keydown', touche);
      fermerPalette = () => {
        pal.remove();
        bouton.setAttribute('aria-expanded', 'false');
        document.removeEventListener('pointerdown', dehors);
        document.removeEventListener('keydown', touche);
        fermerPalette = null;
      };
      pal.addEventListener('click', (e) => {
        const b = e.target.closest('[data-teinte]');
        if (!b) return;
        choisirTeinte(store, c.id, b.dataset.teinte);
        fermerPalette?.();
        majPoints(store);
        apres?.();
      });
    });
  });
}

// Prénom modifié ou couleur choisie : les points suivent, sans recharger la page
export function majPoints(store) {
  document.querySelectorAll('[data-couleur-qui]').forEach(zone => {
    const c = cibleDe(store, zone.dataset.couleurQui);
    zone.classList.toggle('hidden', !c);
    if (!c) return;
    zone.querySelector('button > span').style.background = TEINTES[c.teinte];
    zone.querySelector('button').setAttribute('aria-label', `Couleur de ${c.nom}`);
  });
}

export function choisirTeinte(store, id, teinte) {
  if (!TEINTES[teinte]) return;
  const cibles = ciblesPourQui(store);
  if (!cibles.some(c => c.id === id)) return;
  // On fige aussi les teintes d'office des autres : elles ne bougeront plus
  const choix = Object.fromEntries(cibles.map(c => [c.id, c.id === id ? teinte : c.teinte]));
  const cfg = store.get('donationConfig') || {};
  store.set('donationConfig', { ...cfg, enfants: (cfg.enfants || []).map(e => (choix[idEnfant(e)] ? { ...e, couleur: choix[idEnfant(e)] } : e)) });
  store.set('userInfo', { ...(store.get('userInfo') || {}), couleur: choix.moi });
}

export function champPourQui(store, op = {}) {
  const cibles = ciblesPourQui(store);
  if (!cibles.length) return '';
  // Enfant retiré de la fiche depuis : on garde son choix visible
  if (op.pour && !cibles.some(c => c.id === op.pour)) cibles.unshift({ id: op.pour, nom: op.pourNom || 'Ancien choix' });
  const choix = [{ id: '', nom: 'Non précisé' }, ...cibles];
  const point = (c) => (c.id ? `<span class="w-2 h-2 rounded-full flex-shrink-0" style="background:${TEINTES[c.teinte] || TEINTES.or}"></span>` : '');
  return `
    <div class="mb-4" id="pour-qui-wrap">
      <p class="block text-sm font-medium text-gray-300 mb-1.5" id="pour-qui-label">Pour qui ? <span class="text-xs font-normal text-gray-500">facultatif, pour les dépenses ponctuelles</span></p>
      <div class="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="pour-qui-label">
        ${choix.map(c => `
          <label class="flex items-center gap-1.5 cursor-pointer px-2.5 py-2 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-accent-blue/40 transition has-[:checked]:border-accent-blue has-[:checked]:bg-accent-blue/10">
            <input type="radio" name="pour" value="${esc(c.id)}" data-nom="${esc(c.nom)}" ${c.id === (op.pour || '') ? 'checked' : ''} class="w-3.5 h-3.5 text-accent-blue bg-dark-800 border-dark-400 focus:ring-accent-blue/40">
            ${point(c)}<span class="text-xs text-gray-200">${esc(c.nom)}</span>
          </label>`).join('')}
      </div>
    </div>`;
}

// Reporte le choix de la fenêtre sur l'opération. Rien n'est écrit quand la
// question n'est pas posée ou reste sur « Non précisé » (jamais d'undefined :
// la synchronisation le refuse).
export function appliquerPourQui(op, { actif = true } = {}) {
  const champ = document.getElementById('pour-qui-wrap');
  if (!champ) { return op; }
  const sel = actif ? champ.querySelector('input[name="pour"]:checked') : null;
  if (sel && sel.value) { op.pour = sel.value; op.pourNom = sel.dataset.nom; }
  else { delete op.pour; delete op.pourNom; }
  return op;
}

// Une NDF, un virement ou un investissement n'est « pour » personne
export const affectationPourQui = (aff) => aff === 'depense' || aff === 'autre';

export function brancherPourQui() {
  const champ = document.getElementById('pour-qui-wrap');
  if (!champ) return;
  const maj = () => {
    const aff = document.querySelector('#modal-body input[name="affectation"]:checked')?.value;
    champ.classList.toggle('hidden', !!aff && !affectationPourQui(aff));
  };
  document.querySelectorAll('#modal-body input[name="affectation"]').forEach(r => r.addEventListener('change', maj));
  maj();
}

export function nomPourQui(store, op) {
  if (!op || !op.pour) return '';
  return ciblesPourQui(store).find(c => c.id === op.pour)?.nom || op.pourNom || '';
}

function pastille(nom, hex) {
  return `<span class="text-[9px] px-1.5 py-px inline-block font-semibold flex-shrink-0 rounded-full whitespace-nowrap" style="background:${voile(hex)};color:${hex}">${esc(nom)}</span>`;
}

export function pastillePourQui(store, op) {
  const nom = nomPourQui(store, op);
  return nom ? pastille(nom, couleurDe(store, op.pour)) : '';
}
