// « Pour qui ? » — rattache une dépense ponctuelle à un enfant ou à soi-même,
// pour savoir plus tard ce qui a été dépensé pour chacun.
// Sur l'opération : op.pour = 'moi' ou identifiant de l'enfant, op.pourNom = le
// prénom au moment de la saisie (relisible même si la fiche change ensuite).
// Champ facultatif : absent = non précisé. Les prénoms viennent de la page Compte.
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function ciblesPourQui(store) {
  const enfants = (store.get('donationConfig')?.enfants || [])
    .map(e => ({ nom: (e.prenom || '').trim(), id: e.id }))
    .filter(e => e.nom)
    .map(e => ({ id: String(e.id || 'enfant-' + e.nom.toLowerCase()), nom: e.nom }));
  return enfants.length ? [...enfants, { id: 'moi', nom: 'Moi' }] : []; // sans enfant, la question ne se pose pas
}

export function champPourQui(store, op = {}) {
  const cibles = ciblesPourQui(store);
  if (!cibles.length) return '';
  // Enfant retiré de la fiche depuis : on garde son choix visible
  if (op.pour && !cibles.some(c => c.id === op.pour)) cibles.unshift({ id: op.pour, nom: op.pourNom || 'Ancien choix' });
  const choix = [{ id: '', nom: 'Non précisé' }, ...cibles];
  return `
    <div class="mb-4" id="pour-qui-wrap">
      <p class="block text-sm font-medium text-gray-300 mb-1.5" id="pour-qui-label">Pour qui ? <span class="text-xs font-normal text-gray-500">facultatif, pour les dépenses ponctuelles</span></p>
      <div class="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="pour-qui-label">
        ${choix.map(c => `
          <label class="flex items-center gap-1.5 cursor-pointer px-2.5 py-2 rounded-lg border border-dark-400/50 bg-dark-800 hover:border-accent-blue/40 transition has-[:checked]:border-accent-blue has-[:checked]:bg-accent-blue/10">
            <input type="radio" name="pour" value="${esc(c.id)}" data-nom="${esc(c.nom)}" ${c.id === (op.pour || '') ? 'checked' : ''} class="w-3.5 h-3.5 text-accent-blue bg-dark-800 border-dark-400 focus:ring-accent-blue/40">
            <span class="text-xs text-gray-200">${esc(c.nom)}</span>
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

export function pastillePourQui(store, op) {
  const nom = nomPourQui(store, op);
  return nom ? `<span class="text-[9px] font-semibold flex-shrink-0 rounded-full px-1.5 py-px" style="background:rgba(185,160,92,.18);color:#6B561C" title="Dépense pour ${esc(nom)}">${esc(nom)}</span>` : '';
}
