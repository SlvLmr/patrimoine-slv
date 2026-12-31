// Horizon — réunir deux versions des mêmes données sans rien perdre.
// Fusion à trois : « base » est le dernier état commun aux deux appareils ;
// ce qui n'a bougé que d'un côté est repris tel quel, ce qui a bougé des deux
// côtés est réuni. Calcul pur, testé dans tests/fusion.test.mjs.
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function egal(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => egal(x, b[i]));
  if (!estObjet(a) || !estObjet(b)) return (a ?? null) === (b ?? null) && a !== null === (b !== null);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!egal(a[k], b[k])) return false;
  return true;
}

// Montants qui s'ajoutent (pockets, compteurs) : deux dépenses saisies chacune de
// son côté doivent être déduites toutes les deux, pas l'une ou l'autre.
const COMPTEUR = /^(parametres\.(budgetQuotidien|budgetNDF)|budgetNDF|budgetPockets\..+\.amount|restantPEA\..+|restantInvestissement\..+|soldeObligatoire\..+|trFeatures\.(saveback|roundup|interets))$/;
const CLES = ['id', 'mois', 'fromYear', 'year'];

function cleDe(listes) {
  const tous = listes.flat();
  if (!tous.length || !tous.every(estObjet)) return null;
  return CLES.find(c => tous.every(x => x[c] !== undefined && x[c] !== null) && listes.every(l => new Set(l.map(x => x[c])).size === l.length)) || null;
}

// Ordre : celui de l'appareil qui a réordonné, l'autre y glisse ses ajouts à leur place
function ordonner(cles, a, b) {
  const dans = new Set(cles), ordre = a.filter(k => dans.has(k)), vus = new Set(ordre);
  for (let i = b.length - 1; i >= 0; i--) {
    if (!dans.has(b[i]) || vus.has(b[i])) continue;
    const suivant = b.slice(i + 1).find(k => vus.has(k));
    ordre.splice(suivant === undefined ? ordre.length : ordre.indexOf(suivant), 0, b[i]);
    vus.add(b[i]);
  }
  return ordre;
}

function fusionListe(base, local, distant, ctx, chemin) {
  const c = cleDe([base, local, distant]);
  if (c) {
    const idx = (l) => new Map(l.map(x => [x[c], x]));
    const B = idx(base), L = idx(local), D = idx(distant), garde = new Map();
    for (const k of new Set([...L.keys(), ...D.keys()])) {
      const b = B.get(k), l = L.get(k), d = D.get(k);
      if (l && d) garde.set(k, fusionner(b, l, d, ctx, `${chemin}.${k}`));
      else if (!b) garde.set(k, l || d);              // ajouté d'un côté
      else if (!egal(l || d, b)) garde.set(k, l || d); // supprimé d'un côté mais modifié de l'autre : on garde
    }
    const kl = local.map(x => x[c]), kd = distant.map(x => x[c]), kb = base.map(x => x[c]);
    const localReordonne = !egal(kl.filter(k => B.has(k)), kb.filter(k => L.has(k)));
    return (localReordonne ? ordonner([...garde.keys()], kl, kd) : ordonner([...garde.keys()], kd, kl)).map(k => garde.get(k));
  }
  // Sans identifiant (coches, versements datés…) : ajouts et retraits comptés un par un
  const compte = (l) => { const m = new Map(); for (const x of l) { const j = JSON.stringify(x); m.set(j, (m.get(j) || 0) + 1); } return m; };
  const B = compte(base), L = compte(local), D = compte(distant), sortie = [];
  const voulu = new Map();
  for (const j of new Set([...L.keys(), ...D.keys()])) {
    const b = B.get(j) || 0, l = L.get(j) || 0, d = D.get(j) || 0;
    voulu.set(j, Math.max(0, l === b ? d : d === b ? l : l === d ? l : d + l - b));
  }
  for (const x of [...distant, ...local]) {
    const j = JSON.stringify(x), n = voulu.get(j) || 0;
    if (n > 0) { sortie.push(x); voulu.set(j, n - 1); }
  }
  return sortie;
}

export function fusionner(base, local, distant, ctx = { localRecent: true }, chemin = '') {
  if (egal(local, base)) return distant;
  if (egal(distant, base)) return local;
  if (Array.isArray(local) && Array.isArray(distant)) return fusionListe(Array.isArray(base) ? base : [], local, distant, ctx, chemin);
  if (estObjet(local) && estObjet(distant)) {
    const b = estObjet(base) ? base : {}, sortie = {};
    for (const k of new Set([...Object.keys(distant), ...Object.keys(local)])) {
      const v = fusionner(b[k], local[k], distant[k], ctx, chemin ? `${chemin}.${k}` : k);
      if (v !== undefined) sortie[k] = v;
    }
    return sortie;
  }
  if (typeof local === 'number' && typeof distant === 'number' && typeof base === 'number' && COMPTEUR.test(chemin)) {
    // Même valeur des deux côtés : deux dépenses égales… sauf une remise à zéro (clôture)
    return local === distant && local === 0 ? 0 : Math.round((distant + local - base) * 100) / 100;
  }
  if (egal(local, distant)) return local;
  if (local === undefined) return distant; // retiré d'un côté, modifié de l'autre : on garde
  if (distant === undefined) return local;
  return ctx.localRecent ? local : distant;
}

const idsArchives = (etat) => new Set((etat?.archiveDepenses || []).flatMap(a => [...(a.operations || []), ...(a.revenus || [])]).map(o => o?.id));

/** Fusion des données d'un profil : une opération déjà archivée par une clôture
 *  ne revient jamais dans le mois en cours. */
export function reunir(base, local, distant, ctx) {
  const f = fusionner(base, local, distant, ctx), faits = idsArchives(f);
  for (const k of ['suiviDepenses', 'suiviRevenus']) if (Array.isArray(f?.[k]) && f[k].some(o => faits.has(o?.id))) f[k] = f[k].filter(o => !faits.has(o?.id));
  return f;
}

/** Opérations présentes dans un état et introuvables dans l'autre (mois en cours et archives). */
export function manquantes(ancien, actuel) {
  const connus = idsArchives(actuel);
  for (const k of ['suiviDepenses', 'suiviRevenus']) for (const o of actuel?.[k] || []) connus.add(o?.id);
  return ['suiviDepenses', 'suiviRevenus'].flatMap(k => ancien?.[k] || []).filter(o => o?.id && !connus.has(o.id));
}
