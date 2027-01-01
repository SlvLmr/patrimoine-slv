// Horizon — préremplir « fin d'année » avec les valeurs de Performance.
// On ne rattache une ligne à un placement que si le lien est clair ; sinon le
// champ reste vide et c'est dit. Calcul pur, testé dans tests/fin-annee.test.mjs.
import { computeProjection } from './utils.js?v=20270101e';

const sansAccent = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nomNet = (t) => sansAccent(t).replace(/[^a-z0-9]+/g, ' ').trim();
const isinDe = (x) => String(x.isin || x.ticker || '').trim().toUpperCase();

export function enveloppeDe(x) {
  const e = sansAccent(x.enveloppe).toUpperCase().trim();
  if (e.startsWith('PEA')) return 'PEA';
  if (e === 'AV' || e.startsWith('ASSURANCE')) return 'AV';
  if (e.startsWith('PEE')) return 'PEE';
  if (e.startsWith('PER')) return 'PER';
  if (e.startsWith('CRYPTO') || x.categorie === 'Crypto' || x.regime === 'crypto') return 'CRYPTO';
  if (e.startsWith('CTO')) return 'CTO';
  return e || 'AUTRE';
}

// Mots qui désignent vraiment le support ; ceux qu'on retrouve partout sont ignorés
const VIDES = new Set('etf pea cto av pee per amundi ishares lyxor bnp vanguard spdr xtrackers invesco ucits acc dist cap eur usd msci fonds actions action de des du la le les the tr trade republic bourso boursobank boursorama cic ii iii plan compte ligne'.split(' '));
const PAREILS = { emergents: 'emergent', emerging: 'emergent', em: 'emergent', world: 'monde', mondial: 'monde', btc: 'bitcoin', euros: 'euro', usa: 'us', markets: '', market: '', marches: '', marche: '' };
export function motsUtiles(t) {
  const s = sansAccent(t).replace(/s\s*&\s*p/g, 'sp').split(/[^a-z0-9]+/).map(m => PAREILS[m] ?? m);
  return new Set(s.filter(m => m && m.length > 1 && !VIDES.has(m)));
}

/** placements : les miens ; lignes : [{ id, nom, isin, enveloppe, valeur, investi, date, ok }].
 *  → { parPlacement: { id: { valeur, investi, lignes, date, lien } | { manque, lignes } }, seules: [lignes] } */
export function rattacher(placements, lignes) {
  const liens = new Map(placements.map(p => [p.id, { lignes: [], lien: null }])), libres = new Set(lignes);
  const lier = (p, l, lien) => { const x = liens.get(p.id); x.lignes.push(l); x.lien = x.lien || lien; libres.delete(l); };
  const memeEnv = (p, l) => enveloppeDe(p) === enveloppeDe(l);
  const seul = (l, critere) => { const c = placements.filter(p => memeEnv(p, l) && critere(p)); return c.length === 1 ? c[0] : null; };
  for (const l of [...libres]) { const p = isinDe(l) && seul(l, x => isinDe(x) === isinDe(l)); if (p) lier(p, l, 'isin'); }
  for (const l of [...libres]) { const p = nomNet(l.nom) && seul(l, x => nomNet(x.nom) === nomNet(l.nom) && !(isinDe(x) && isinDe(l) && isinDe(x) !== isinDe(l))); if (p) lier(p, l, 'nom'); }
  // Un seul placement pour toute l'enveloppe (ex. un PEE à plusieurs fonds) : il les porte tous
  for (const l of [...libres]) { const p = seul(l, () => true); if (p) lier(p, l, 'enveloppe'); }
  // Nom proche : seulement si le rapprochement est unique dans les deux sens
  const vides = placements.filter(p => !liens.get(p.id).lignes.length), proches = [];
  for (const l of libres) for (const p of vides) if (memeEnv(p, l) && !(isinDe(p) && isinDe(l))) { const a = motsUtiles(p.nom), b = motsUtiles(l.nom), n = [...a].filter(m => b.has(m)).length; if (n) proches.push([l, p]); }
  for (const [l, p] of proches) if (proches.filter(x => x[0] === l).length === 1 && proches.filter(x => x[1] === p).length === 1) lier(p, l, 'proche');

  const r2 = (v) => Math.round(v * 100) / 100, parPlacement = {};
  for (const [id, { lignes: ls, lien }] of liens) {
    if (!ls.length) continue;
    parPlacement[id] = ls.every(l => l.ok)
      ? { valeur: r2(ls.reduce((s, l) => s + l.valeur, 0)), investi: r2(ls.reduce((s, l) => s + l.investi, 0)), lignes: ls, lien, date: ls.map(l => l.date).filter(Boolean).sort()[0] || null }
      : { manque: true, lignes: ls };
  }
  return { parPlacement, seules: [...libres] };
}

/** Le préremplissage n'a de sens qu'autour du 31 décembre de l'année concernée. */
export function autourDeLaFin(annee, maintenant = new Date()) {
  const a = maintenant.getFullYear(), m = maintenant.getMonth();
  return (annee === a && m === 11) || (annee === a - 1 && m <= 1);
}

/** Années à garder sous les yeux : celles validées, et celle qui vient de finir tant
 *  qu'elle reste à valider (janvier et février). */
export function anneesPassees(actualisations, maintenant = new Date()) {
  const a = maintenant.getFullYear(), faites = Object.keys(actualisations || {}).map(Number).filter(y => y >= 2000 && y < a);
  return [...new Set([...faites, ...(autourDeLaFin(a - 1, maintenant) ? [a - 1] : [])])].sort((x, y) => x - y);
}
export const le31Decembre = (annee) => new Date(annee, 11, 31, 12);

/** Lignes « fin d'année » déjà vécues, telles que la projection les donnait au 31 décembre
 *  avec les valeurs validées. Sans validation : les valeurs d'aujourd'hui, à valider. */
export function lignesPassees(store, maintenant = new Date()) {
  const etat = store.getAll(), params = etat.parametres || {}, actus = params.actualisations || {};
  return anneesPassees(actus, maintenant).map(annee => {
    const valide = !!actus[annee], valeur = (p) => Number(p.valeur) || Number(p.apport) || 0, l = etat.actifs?.placements || [];
    const actu = valide ? actus[annee] : { placements: Object.fromEntries(l.map(p => [p.id, valeur(p)])), apports: Object.fromEntries(l.map(p => [p.id, Number(p.apport) || 0])), epargne: (etat.actifs?.epargne || []).reduce((s, e) => s + (Number(e.solde) || 0), 0) };
    const vue = { ...etat, parametres: { ...params, actualisations: { ...actus, [annee]: actu } } };
    const s = computeProjection({ getAll: () => vue, get: (k) => k.split('.').reduce((o, c) => o?.[c], vue) }, { maintenant: le31Decembre(annee), projectionYears: 1 })[0];
    return { ...s, passe: true, valide, isActualise: valide };
  });
}
