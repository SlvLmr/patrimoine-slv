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

// ── Page Compte : une ligne de pastilles par personne ──
export function couleursPrenomsHtml(store) {
  return ciblesPourQui(store).map(c => `
    <div class="row-item flex flex-wrap items-center gap-x-3 gap-y-2" role="radiogroup" aria-label="Couleur de ${esc(c.nom)}">
      <span class="w-28 flex-shrink-0">${pastille(c.nom, TEINTES[c.teinte], 'text-[11px] px-2 py-0.5')}</span>
      <span class="flex flex-wrap gap-1.5">
        ${Object.entries(TEINTES).map(([t, hex]) => `
          <button type="button" role="radio" aria-checked="${t === c.teinte}" aria-label="${t}" title="${t}" data-teinte="${t}" data-qui="${esc(c.id)}"
            class="w-8 h-8 rounded-full flex items-center justify-center transition hover:opacity-80">
            <span class="w-[22px] h-[22px] rounded-full flex items-center justify-center" style="background:${hex};${t === c.teinte ? `box-shadow:0 0 0 2px #FCFBF9,0 0 0 4px ${hex}` : ''}">${t === c.teinte ? '<svg viewBox="0 0 24 24" class="w-3 h-3" fill="none" stroke="#FCFBF9" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>' : ''}</span>
          </button>`).join('')}
      </span>
    </div>`).join('');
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

function pastille(nom, hex, taille = 'text-[9px] px-1.5 py-px') {
  return `<span class="${taille} inline-block font-semibold flex-shrink-0 rounded-full whitespace-nowrap" style="background:${voile(hex)};color:${hex}">${esc(nom)}</span>`;
}

export function pastillePourQui(store, op) {
  const nom = nomPourQui(store, op);
  return nom ? pastille(nom, couleurDe(store, op.pour)) : '';
}
