// Horizon — un DCA coché dans Vie quotidienne devient un achat dans Performance, après
// validation. Calcul pur (aucun écran, aucune écriture), testé dans tests/achat-dca.test.mjs.
import { enveloppeDe, motsUtiles } from './fin-annee.js?v=20270101e';

const net = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const jetons = (t) => net(t).split(/[^a-z0-9]+/).filter(Boolean);
const arr = (v, n) => { const k = 10 ** n; return Math.round((v + Number.EPSILON) * k) / k; };

export const cleAchat = (dcaId, mois) => `${dcaId}|${mois}`;
/** Achat déjà passé dans Performance pour ce DCA et ce mois ? */
export const achatFait = (perf, cle) => (perf?.lignes || []).some(l => (l.achatsDca || []).some(a => a.cle === cle));

/** Prénom visé par un DCA (« DCA CTO Alice ») parmi les titulaires connus, sinon ''. */
function titulaireVise(etat, nom) {
  const m = new Set(jetons(nom)), noms = [...(etat.donationConfig?.enfants || []).map(e => e.prenom), ...(etat.perfLive?.lignes || []).map(l => l.titulaire)];
  return noms.find(p => { const j = jetons(p); return j.length && j.every(x => m.has(x)); }) || '';
}

/** Ligne de Performance la plus probable pour un DCA ; null s'il y a un doute. */
export function ligneProbable(etat, dca) {
  const qui = net(titulaireVise(etat, dca.nom));
  let c = (etat.perfLive?.lignes || []).filter(l => net(l.titulaire) === qui);
  if (c.length === 1 && qui) return c[0].id;
  const j = new Set(jetons(dca.nom)), env = j.has('pea') ? 'PEA' : j.has('av') ? 'AV' : j.has('pee') ? 'PEE' : j.has('per') ? 'PER' : j.has('cto') ? 'CTO' : null;
  const nomme = !!env && c.some(l => enveloppeDe(l) === env);
  if (nomme) c = c.filter(l => enveloppeDe(l) === env);
  const m = motsUtiles(dca.nom), notes = c.map(l => { const n = motsUtiles(`${l.nom} ${l.plateforme || ''} ${l.coinId || ''}`); return [l.id, [...m].filter(x => n.has(x)).length]; }).sort((a, b) => b[1] - a[1]);
  if (notes.length && notes[0][1] > 0 && (notes.length === 1 || notes[0][1] > notes[1][1])) return notes[0][0];
  // Une seule ligne dans l'enveloppe citée, et le DCA ne désigne aucun autre support
  return nomme && c.length === 1 && ![...m].some(x => x !== 'dca' && !motsUtiles(c[0].plateforme).has(x)) ? c[0].id : null;
}

/** Répartition proposée : celle validée la dernière fois, sinon la ligne probable. */
export function repartition(etat, dca) {
  const ids = new Set((etat.perfLive?.lignes || []).map(l => l.id)), montant = Number(dca.montant) || 0;
  const liens = (dca.perfLiens || []).filter(x => ids.has(x.id));
  if (!liens.length || liens.length !== (dca.perfLiens || []).length) return [{ id: ligneProbable(etat, dca), montant }];
  let reste = montant;
  return liens.map((x, i) => { const m = i === liens.length - 1 ? arr(reste, 2) : arr(montant * x.part, 2); reste -= m; return { id: x.id, montant: m }; });
}

export const partsPour = (montant, prix) => (Number(prix) > 0 ? arr(Number(montant) / Number(prix), Number(prix) > 1000 ? 8 : 6) : null);

/** Ajoute l'achat. lignes : [{ id, montant, parts }]. Retourne un nouveau perfLive. */
export function ajouterAchat(perf, cle, date, achats, maintenant = new Date()) {
  const par = new Map();
  for (const a of achats) if (a.id && a.montant > 0) { const x = par.get(a.id) || { montant: 0, parts: 0 }; par.set(a.id, { montant: arr(x.montant + a.montant, 2), parts: arr(x.parts + (Number(a.parts) || 0), 8) }); }
  return { ...perf, lignes: (perf.lignes || []).map(l => {
    const a = par.get(l.id);
    if (!a) return l;
    // Versé saisi en bloc, sans dates : on augmente ce total (une seule date le remplacerait)
    const enBloc = !(l.apports || []).some(x => Number(x.montant) > 0) && Number(l.investi) > 0;
    const n = { ...l, achatsDca: [...(l.achatsDca || []), { cle, date, montant: a.montant, parts: a.parts, enBloc }] };
    if (enBloc) n.investi = arr(Number(l.investi) + a.montant, 2);
    else n.apports = [...(l.apports || []), { date, montant: a.montant }].sort((x, y) => String(x.date).localeCompare(String(y.date)));
    if (l.regime === 'annuel') {
      // Fonds euros : la valeur du jour (estimée si un taux est renseigné) plus le versement
      const base = Number(l.valeurActuelle) || 0, jours = l.valeurDate ? Math.max(0, (maintenant - new Date(l.valeurDate)) / 86400000) : 0;
      n.valeurActuelle = arr(base * Math.pow(1 + (Number(l.tauxAnnuel) || 0) / 100, jours / 365.25) + a.montant, 2);
      n.valeurDate = maintenant.toISOString();
    } else n.quantite = arr((Number(l.quantite) || 0) + a.parts, 8);
    return n;
  }) };
}

/** Défait l'achat d'un DCA décoché. */
export function retirerAchat(perf, cle) {
  return { ...perf, lignes: (perf.lignes || []).map(l => {
    const faits = (l.achatsDca || []).filter(a => a.cle === cle);
    if (!faits.length) return l;
    const n = { ...l, achatsDca: l.achatsDca.filter(a => a.cle !== cle), apports: [...(l.apports || [])] };
    for (const a of faits) {
      if (a.enBloc) n.investi = arr(Math.max(0, (Number(n.investi) || 0) - a.montant), 2);
      else { const i = n.apports.findIndex(x => x.date === a.date && Math.abs(Number(x.montant) - a.montant) < 0.005); if (i >= 0) n.apports.splice(i, 1); }
      if (l.regime === 'annuel') n.valeurActuelle = arr(Math.max(0, (Number(n.valeurActuelle) || 0) - a.montant), 2);
      else n.quantite = arr(Math.max(0, (Number(n.quantite) || 0) - a.parts), 8);
    }
    return n;
  }) };
}
