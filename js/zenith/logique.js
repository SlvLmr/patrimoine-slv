// ============================================================
// ZÉNITH — logique pure (aucun accès au DOM ni au réseau).
// Testée par tests/zenith.test.mjs. Aucune dépendance Horizon.
// ============================================================

const JOUR_MS = 86400000;

// ---------- Dates (toujours en heure locale, format AAAA-MM-JJ) ----------
export function iso(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
export function depuisIso(s, heure = 12) {
  const [a, m, j] = String(s).split('-').map(Number);
  return new Date(a, m - 1, j, heure, 0, 0, 0);
}
export function ajouterJours(s, n) {
  const d = depuisIso(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export function lundiDe(s) {
  const d = depuisIso(s);
  const decal = (d.getDay() + 6) % 7; // lundi = 0
  d.setDate(d.getDate() - decal);
  return iso(d);
}
export function ecartJours(a, b) {
  return Math.round((depuisIso(b) - depuisIso(a)) / JOUR_MS);
}
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export function nomJour(s) { return JOURS[depuisIso(s).getDay()]; }
export function dateLongue(s) {
  const d = depuisIso(s);
  return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]}`;
}
export function dateCourte(s) {
  const d = depuisIso(s);
  const m = MOIS[d.getMonth()];
  return `${d.getDate()} ${m.length > 5 ? m.slice(0, 4) + '.' : m}`;
}

// ---------- Garde alternée ----------
// garde = { ref: 'AAAA-MM-JJ' (un jour de bascule), heure: 18, avecAuRef: true, exceptions: [{du, au, avec}] }
function instantRef(garde) {
  return depuisIso(garde.ref, garde.heure ?? 18).getTime();
}
export function gardeConfiguree(garde) {
  return !!(garde && garde.ref);
}
export function avecEnfants(garde, instant = new Date()) {
  if (!gardeConfiguree(garde)) return false;
  const t = new Date(instant).getTime();
  const jour = iso(t);
  for (const ex of garde.exceptions || []) {
    if (ex.du && ex.au && jour >= ex.du && jour <= ex.au) return !!ex.avec;
  }
  const semaines = Math.floor((t - instantRef(garde)) / (7 * JOUR_MS));
  const pair = ((semaines % 2) + 2) % 2 === 0;
  return pair ? !!garde.avecAuRef : !garde.avecAuRef;
}
// Pour un repas d'un jour donné : on regarde la situation à 19 h
export function avecEnfantsLeJour(garde, jourIso, heure = 19) {
  return avecEnfants(garde, depuisIso(jourIso, heure));
}
// Situation pour un créneau de repas : midi = à 12 h, soir = à 19 h
export function avecCreneau(j, moment) {
  return moment === 'midi' ? (j.avecMidi ?? j.avec) : j.avec;
}
export function prochaineBascule(garde, instant = new Date()) {
  if (!gardeConfiguree(garde)) return null;
  const t = new Date(instant).getTime();
  const ref = instantRef(garde);
  const semaines = Math.floor((t - ref) / (7 * JOUR_MS));
  const prochaine = new Date(ref + (semaines + 1) * 7 * JOUR_MS);
  const joursRestants = Math.max(0, ecartJours(iso(t), iso(prochaine)));
  return { date: prochaine, jour: iso(prochaine), joursRestants, avecApres: avecEnfants(garde, prochaine.getTime() + 3600000) };
}
// Calcule la référence à partir de la réponse « les enfants sont-ils avec moi en ce moment ? »
export function referenceGarde(aujourdhui, jourBascule = 0, heure = 18, avecMaintenant = true) {
  // jourBascule : 0 = dimanche … 6 = samedi. Référence = dernière bascule passée.
  const maintenant = new Date(aujourdhui);
  const d = new Date(maintenant);
  d.setHours(heure, 0, 0, 0);
  while (d.getDay() !== jourBascule || d > maintenant) d.setDate(d.getDate() - 1);
  return { ref: iso(d), heure, avecAuRef: !!avecMaintenant, exceptions: [] };
}

// ---------- Poids ----------
export function trierPesees(pesees) {
  return [...(pesees || [])].filter(p => p && p.date && isFinite(p.kg)).sort((a, b) => a.date.localeCompare(b.date));
}
// Moyenne des pesées des 7 derniers jours (jour inclus) : lisse l'eau, le sel…
export function poidsLisse(pesees, jour) {
  const debut = ajouterJours(jour, -6);
  const fen = trierPesees(pesees).filter(p => p.date >= debut && p.date <= jour);
  if (!fen.length) return null;
  return fen.reduce((s, p) => s + p.kg, 0) / fen.length;
}
export function serieLissee(pesees) {
  return trierPesees(pesees).map(p => ({ date: p.date, kg: p.kg, lisse: poidsLisse(pesees, p.date) }));
}
// Pente (kg/jour) par régression linéaire sur les pesées des `fenetre` derniers jours
export function tendance(pesees, jour, fenetre = 28) {
  const debut = ajouterJours(jour, -fenetre);
  const pts = trierPesees(pesees).filter(p => p.date >= debut && p.date <= jour);
  if (pts.length < 3 || ecartJours(pts[0].date, pts[pts.length - 1].date) < 6) return null;
  const xs = pts.map(p => ecartJours(debut, p.date));
  const ys = pts.map(p => p.kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  return den ? num / den : null;
}
export function bilanPoids(profil, pesees, jour) {
  const obj = profil?.objectif || {};
  const triees = trierPesees(pesees);
  const actuel = poidsLisse(triees, jour) ?? (triees.length ? triees[triees.length - 1].kg : null);
  const depart = isFinite(obj.depart) ? obj.depart : (triees[0]?.kg ?? null);
  const cible = isFinite(obj.cible) ? obj.cible : null;
  const res = { actuel, depart, cible, perdu: null, aPerdre: null, pourcent: 0, pente: tendance(triees, jour), projection: null, rythmeNecessaire: null, ecartJours: null, derniere: triees[triees.length - 1] || null };
  if (actuel == null || depart == null) return res;
  res.perdu = depart - actuel;
  if (cible != null) {
    res.aPerdre = Math.max(0, actuel - cible);
    const total = depart - cible;
    res.pourcent = total > 0 ? Math.max(0, Math.min(1, (depart - actuel) / total)) : 0;
    if (obj.date) {
      const semaines = Math.max(0.1, ecartJours(jour, obj.date) / 7);
      res.rythmeNecessaire = res.aPerdre / semaines; // kg / semaine
    }
    if (res.pente != null && res.pente < 0 && res.aPerdre > 0) {
      const jours = Math.ceil(res.aPerdre / -res.pente);
      res.projection = ajouterJours(jour, jours);
      if (obj.date) res.ecartJours = ecartJours(res.projection, obj.date); // > 0 : en avance
    }
  }
  return res;
}
export const PALIERS_KG = [1, 2, 5, 8, 10, 12, 15, 18, 20];
export function paliersAtteints(perdu) {
  return PALIERS_KG.map(kg => ({ kg, atteint: perdu != null && perdu >= kg }));
}

// ---------- Aléatoire reproductible ----------
export function aleaGraine(graine) {
  let a = (graine >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Menus ----------
// prefs = { aime:[id], aimePas:[id], ingredientsEvites:[texte], materiel:[clé], objectif:'perte'|'equilibre', sante:[clé], enfantsValides:[id], nbEnfants }
export function recetteCompatible(r, prefs) {
  const mat = new Set(prefs?.materiel || []);
  if ((r.materiel || []).some(m => !mat.has(m))) return false;
  if ((prefs?.aimePas || []).includes(r.id)) return false;
  const evites = (prefs?.ingredientsEvites || []).map(s => s.trim().toLowerCase()).filter(Boolean);
  if (evites.length && r.ingredients.some(([nom]) => evites.some(e => nom.toLowerCase().includes(e)))) return false;
  return true;
}
// Score d'une recette pour un créneau : plus c'est haut, plus elle est proposée
export function scoreRecette(r, prefs, contexte) {
  let s = 1;
  if ((prefs?.aime || []).includes(r.id)) s += 2;
  if (contexte.avecEnfants && (prefs?.enfantsValides || []).includes(r.id)) s += 3;
  if (contexte.avecEnfants && r.enfants) s += 1;
  const objectif = prefs?.objectif || 'perte';
  if (objectif === 'perte') {
    if (r.tags?.includes('leger')) s += 1.5;
    if (r.tags?.includes('proteines')) s += 1;
    if (r.tags?.includes('legumes')) s += 1;
  }
  for (const k of prefs?.sante || []) if (r.tags?.includes(k)) s += 0.8;
  if (contexte.semaine && r.temps <= 25) s += 0.7; // soirs de semaine : rapide
  if (contexte.dejaPris?.has(r.id)) s *= 0.05; // pas deux fois la même semaine
  return s;
}
function tirerPondere(liste, poids, alea) {
  const total = poids.reduce((a, b) => a + b, 0);
  if (!total) return null;
  let x = alea() * total;
  for (let i = 0; i < liste.length; i++) { x -= poids[i]; if (x <= 0) return liste[i]; }
  return liste[liste.length - 1];
}
// Type de repas attendu pour un créneau
export function typeCreneau(jourIso, moment, avec) {
  const d = depuisIso(jourIso).getDay();
  const weekend = d === 0 || d === 6;
  if (moment === 'midi' && !weekend) return 'boite'; // midi au travail
  return avec ? 'famille' : 'leger';
}
export function candidats(recettes, prefs, type) {
  return recettes.filter(r => r.types.includes(type) && recetteCompatible(r, prefs));
}
export function proposer(recettes, prefs, { jour, moment, avec, dejaPris = new Set(), alea = Math.random, exclure = [] }) {
  const type = typeCreneau(jour, moment, avec);
  const d = depuisIso(jour).getDay();
  const ctx = { avecEnfants: avec, semaine: d >= 1 && d <= 5 && moment === 'soir', dejaPris };
  const liste = candidats(recettes, prefs, type).filter(r => !exclure.includes(r.id));
  if (!liste.length) return null;
  return tirerPondere(liste, liste.map(r => scoreRecette(r, prefs, ctx)), alea)?.id || null;
}
// Les meilleures alternatives pour remplacer un repas (triées par score)
export function alternatives(recettes, prefs, { jour, moment, avec, actuel, n = 3, dejaPris = new Set() }) {
  const type = typeCreneau(jour, moment, avec);
  const d = depuisIso(jour).getDay();
  const ctx = { avecEnfants: avec, semaine: d >= 1 && d <= 5 && moment === 'soir', dejaPris };
  return candidats(recettes, prefs, type)
    .filter(r => r.id !== actuel)
    .map(r => ({ r, s: scoreRecette(r, prefs, ctx) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, n)
    .map(x => x.r.id);
}
// Génère (ou complète) une semaine : les repas verrouillés sont conservés
export function genererSemaine(recettes, prefs, garde, lundi, { graine = 1, existant = null } = {}) {
  const alea = aleaGraine(graine);
  const jours = [];
  const dejaPris = new Set();
  for (let i = 0; i < 7; i++) {
    const jour = ajouterJours(lundi, i);
    const avant = existant?.jours?.find(j => j.date === jour);
    const entree = { date: jour, avec: avecEnfantsLeJour(garde, jour, 19), avecMidi: avecEnfantsLeJour(garde, jour, 12) };
    for (const moment of ['midi', 'soir']) {
      const garde_ = avant?.[moment];
      if (garde_?.verrou && garde_.id) { entree[moment] = garde_; dejaPris.add(garde_.id); continue; }
      const id = proposer(recettes, prefs, { jour, moment, avec: avecCreneau(entree, moment), dejaPris, alea });
      if (id) dejaPris.add(id);
      entree[moment] = { id, verrou: false };
    }
    jours.push(entree);
  }
  return { lundi, jours, genereLe: new Date().toISOString() };
}
export function portionsRepas(jourIso, moment, avec, nbEnfants = 2) {
  if (typeCreneau(jourIso, moment, avec) === 'boite') return 1;
  return avec ? 1 + 0.75 * nbEnfants : 1; // une portion enfant ≈ 3/4 d'adulte
}
const ORDRE_RAYONS = ['Fruits et légumes', 'Boucherie et poisson', 'Frais', 'Épicerie', 'Surgelés', 'Boulangerie'];
function arrondir(q, unite) {
  if (unite === 'g' || unite === 'ml') return q >= 100 ? Math.ceil(q / 50) * 50 : Math.ceil(q / 10) * 10;
  if (unite === 'kg' || unite === 'l') return Math.ceil(q * 10) / 10;
  if (unite === 'botte') return Math.ceil(q * 2) / 2;
  return Math.ceil(q - 0.05); // pièces, tranches, gousses, boîtes : nombre entier
}
export function listeCourses(semaine, recettesParId, nbEnfants = 2) {
  const tot = new Map();
  for (const j of semaine?.jours || []) {
    for (const moment of ['midi', 'soir']) {
      const r = recettesParId[j[moment]?.id];
      if (!r) continue;
      const portions = portionsRepas(j.date, moment, avecCreneau(j, moment), nbEnfants);
      for (const [nom, qte, unite, rayon] of r.ingredients) {
        const cle = `${nom}|${unite}`;
        const prev = tot.get(cle) || { nom, unite, rayon, qte: 0, recettes: new Set() };
        prev.qte += (qte || 0) * portions;
        prev.recettes.add(r.nom);
        tot.set(cle, prev);
      }
    }
  }
  const parRayon = {};
  for (const it of tot.values()) {
    (parRayon[it.rayon] ||= []).push({ cle: `${it.nom}|${it.unite}`, nom: it.nom, unite: it.unite, qte: it.qte ? arrondir(it.qte, it.unite) : null, recettes: [...it.recettes] });
  }
  return ORDRE_RAYONS.filter(r => parRayon[r]).map(r => ({ rayon: r, articles: parRayon[r].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')) }))
    .concat(Object.keys(parRayon).filter(r => !ORDRE_RAYONS.includes(r)).map(r => ({ rayon: r, articles: parRayon[r] })));
}
export function formatQte(qte, unite) {
  if (qte == null) return '';
  if ((unite === 'g' || unite === 'ml') && qte >= 1000) return formatQte(Math.round(qte / 100) / 10, unite === 'g' ? 'kg' : 'l');
  const n = Number.isInteger(qte) ? String(qte) : String(qte).replace('.', ',');
  if (unite === 'pièce') return `${n}`;
  const pluriel = { tranche: 'tranches', gousse: 'gousses', 'boîte': 'boîtes', botte: 'bottes' };
  return `${n} ${qte > 1 && pluriel[unite] ? pluriel[unite] : unite}`;
}

// ---------- Sport ----------
export function seancesSemaine(seances, jour) {
  const lundi = lundiDe(jour);
  const fin = ajouterJours(lundi, 6);
  return (seances || []).filter(s => s.date >= lundi && s.date <= fin);
}
// Nombre de semaines consécutives (la semaine en cours compte si l'objectif y est déjà atteint)
export function serieSemaines(seances, jour, objectifParSemaine = 3) {
  let n = 0;
  let lundi = lundiDe(jour);
  if (seancesSemaine(seances, lundi).length >= objectifParSemaine) n++;
  lundi = ajouterJours(lundi, -7);
  while (seancesSemaine(seances, lundi).length >= objectifParSemaine) { n++; lundi = ajouterJours(lundi, -7); }
  return n;
}
export function momentDe(heure) {
  if (heure < 11) return 'matin';
  if (heure < 15) return 'midi';
  return 'soir';
}
export function bilanMoments(seances, jour, jours = 28) {
  const debut = ajouterJours(jour, -jours + 1);
  const res = { matin: { n: 0, minutes: 0, ressenti: 0 }, midi: { n: 0, minutes: 0, ressenti: 0 }, soir: { n: 0, minutes: 0, ressenti: 0 } };
  for (const s of seances || []) {
    if (s.date < debut || s.date > jour) continue;
    const m = res[s.moment] || res.soir;
    m.n++; m.minutes += Math.round((s.duree || 0) / 60);
    m.ressenti += s.ressenti || 0;
  }
  for (const k of Object.keys(res)) res[k].ressentiMoyen = res[k].n ? res[k].ressenti / res[k].n : null;
  return res;
}
export const BADGES_SPORT = [
  { id: 'premiere', titre: '1re séance', test: (s) => s.length >= 1 },
  { id: 'dix', titre: '10 séances', test: (s) => s.length >= 10 },
  { id: 'vingtcinq', titre: '25 séances', test: (s) => s.length >= 25 },
  { id: 'cinquante', titre: '50 séances', test: (s) => s.length >= 50 },
  { id: 'heures', titre: '10 heures', test: (s) => s.reduce((a, x) => a + (x.duree || 0), 0) >= 36000 },
  { id: 'matin', titre: 'Lève-tôt', test: (s) => s.filter(x => x.moment === 'matin').length >= 5 },
  { id: 'famille', titre: 'En famille', test: (s) => s.filter(x => x.famille).length >= 3 },
];
