// ============================================================
// ZÉNITH — tableau de bord « vie quotidienne », univers séparé d'Horizon.
// Repas, poids, sport, garde des enfants, coach. Charte « Sauge ».
// Règle : ce fichier et tout js/zenith/ n'importent RIEN d'Horizon,
// sauf la connexion Firebase du socle (via donnees.js et ci-dessous).
// ============================================================
import { getCurrentUser } from '../firebase-config.js';
import * as D from './donnees.js?v=z4';
import * as L from './logique.js?v=z4';
import { RECETTES, RECETTES_PAR_ID, MATERIEL, OBJECTIFS_SANTE } from './recettes.js?v=z4';
import { EXERCICES, EXERCICES_PAR_ID, silhouette, illustrationMachine, genererSeance, TYPES_SEANCE, DUREES, dureeSeance } from './exercices.js?v=z4';
import { lancerSeance } from './seance.js?v=z4';
import { astuceDuJour, messageCoach } from './coach.js?v=z4';

export const ZENITH_FAVICON = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='#EEF1EA'/><circle cx='16' cy='17' r='6.5' fill='#2F5D50'/><g stroke='#C2703F' stroke-width='2' stroke-linecap='round'><path d='M16 4v3M6.5 8l2 2M25.5 8l-2 2M3.5 17h3M25.5 17h3'/></g><path d='M5 25h22' stroke='#2F5D50' stroke-width='2' stroke-linecap='round'/></svg>`);

// ---------- État d'interface (non sauvegardé) ----------
let onglet = 'aujourdhui';
let lundiAffiche = null;
let recetteOuverte = null;   // { id, jour, moment }
let alternativesOuvertes = null; // 'jour|moment'
let prefsOuvertes = false;
let choix = { type: null, minutes: null };
let uidCharge = undefined;
let desabonner = null;
let navigateHorizon = null;
let menuOuvert = false;      // tiroir du menu sur téléphone
let basculeOuverte = false;  // choix Horizon / Zénith sous le logo
let menuReplie = (() => { try { return localStorage.getItem('zenith:menu-replie') === '1'; } catch { return false; } })();

const ONGLETS = [
  { id: 'aujourdhui', label: 'Aujourd\'hui', icone: 'M12 3v2m0 14v2m9-9h-2M5 12H3m15.4-6.4l-1.4 1.4M7 17l-1.4 1.4m12.8 0L17 17M7 7L5.6 5.6M16 12a4 4 0 11-8 0 4 4 0 018 0z' },
  { id: 'repas', label: 'Repas', icone: 'M4 3v8a3 3 0 006 0V3M7 3v18M17 3c-2 0-3 2.5-3 6s1 5 3 5v7' },
  { id: 'poids', label: 'Poids', icone: 'M3 17l6-6 4 4 8-8M15 7h6v6' },
  { id: 'sport', label: 'Sport', icone: 'M6.5 6.5l11 11M4 9l5-5M15 20l5-5M2.5 11.5l2-2M19.5 14.5l2-2M9.5 2.5l-2 2M14.5 21.5l2-2' },
  { id: 'reglages', label: 'Réglages', icone: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z' },
];

// ---------- Outils ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kg = (x, d = 1) => x == null || !isFinite(x) ? '—' : x.toFixed(d).replace('.', ',');
const icone = (d, t = 20) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  maison: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5',
  coeur: 'M12 21s-7-4.4-9.3-9A5.2 5.2 0 0112 6.6 5.2 5.2 0 0121.3 12C19 16.6 12 21 12 21z',
  pouceH: 'M7 11v9H4v-9h3zm0 0l4-8a2 2 0 012 2v4h5.5a2 2 0 012 2.3l-1.2 6A2 2 0 0117.3 20H7',
  pouceB: 'M17 13V4h3v9h-3zm0 0l-4 8a2 2 0 01-2-2v-4H5.5a2 2 0 01-2-2.3l1.2-6A2 2 0 016.7 4H17',
  echange: 'M7 7h11l-3-3M17 17H6l3 3',
  epingle: 'M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v8',
  horloge: 'M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  play: 'M7 4l13 8-13 8V4z',
  plus: 'M12 5v14M5 12h14',
  poubelle: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  fermer: 'M6 6l12 12M18 6L6 18',
  gauche: 'M15 6l-6 6 6 6',
  droite: 'M9 6l6 6-6 6',
  etoile: 'M12 2l3 6 6 1-4.5 4.5L18 20l-6-3-6 3 1.5-6.5L3 9l6-1z',
  copier: 'M8 8h12v12H8zM4 16V4h12',
  check: 'M5 12l5 5L20 7',
  retour: 'M10 6l-6 6 6 6M4 12h16',
};
const aujourdhui = () => L.iso(new Date());
const reduireAnimations = () => !D.etat().profil.animations || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function cssCharge() {
  if (document.getElementById('zenith-css')) return;
  const l = document.createElement('link');
  l.id = 'zenith-css'; l.rel = 'stylesheet'; l.href = 'css/zenith.css?v=z4';
  document.head.appendChild(l);
}

// ---------- Calculs partagés entre les vues ----------
function contexte() {
  const e = D.etat();
  const jour = aujourdhui();
  const garde = e.profil.garde;
  const avec = L.avecEnfants(garde, new Date());
  const bascule = L.prochaineBascule(garde, new Date());
  const bilan = L.bilanPoids(e.profil, e.poids.pesees, jour);
  const semaine = L.seancesSemaine(e.sport.seances, jour);
  const objectifSemaine = e.profil.sportParSemaine || 3;
  const derniereSeance = [...e.sport.seances].sort((a, b) => b.date.localeCompare(a.date))[0];
  return {
    e, jour, garde, avec, bascule, bilan, semaine, objectifSemaine,
    serie: L.serieSemaines(e.sport.seances, jour, objectifSemaine),
    joursDepuisSeance: derniereSeance ? L.ecartJours(derniereSeance.date, jour) : null,
    joursDepuisPesee: bilan.derniere ? L.ecartJours(bilan.derniere.date, jour) : null,
  };
}
function seanceSuggeree(avec) {
  const d = new Date().getDay();
  const mat = D.etat().profil.materielSport || {};
  if (avec) return { type: d === 0 || d === 6 ? 'famille' : 'cardio', minutes: 15 };
  const rotation = [['mobilite', 15], ['renfo', 20], [mat.tapis ? 'tapis' : 'cardio', 30], [mat.zwift ? 'zwift' : 'cardio', 30], ['renfo', 20], [mat.zwift ? 'zwift' : 'cardio', 30], [mat.tapis ? 'tapis' : 'renfo', 30]];
  const [type, minutes] = rotation[d];
  return { type, minutes };
}
function planSemaine(lundi) { return D.etat().repas.semaines[lundi] || null; }
function prefsRepas() { const e = D.etat(); return { ...e.repas.prefs, nbEnfants: e.profil.nbEnfants }; }
function configure() { const p = D.etat().profil; return L.gardeConfiguree(p.garde) && isFinite(p.objectif?.cible); }

// ============================================================
// Enveloppe
// ============================================================
function titrePage(id, titre, sous) {
  const o = ONGLETS.find(x => x.id === id);
  return `<div><h1 class="zn-h1"><span class="zn-titre-icone">${icone(o.icone, 20)}</span>${titre}</h1><p class="zn-sous-titre">${sous}</p></div>`;
}
const NOM_ZENITH = 'Zén<span class="zn-logo-i">i</span>th';
function boutonLogo(lieu) {
  const petit = lieu === 'haut';
  const trait = `<svg class="zn-logo-trait" viewBox="0 0 140 12" fill="none" aria-hidden="true"><defs><linearGradient id="zn-lgtr-${lieu}" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#C2703F" stop-opacity="0"/><stop offset="30%" stop-color="#C2703F"/><stop offset="70%" stop-color="#C2703F"/><stop offset="100%" stop-color="#C2703F" stop-opacity="0"/></linearGradient></defs><rect x="2" y="8.6" width="136" height="1" rx="0.5" fill="url(#zn-lgtr-${lieu})"/></svg>`;
  return `<button type="button" class="zn-marque${petit ? ' zn-marque-sm' : ''}" data-a="bascule" data-v="${lieu}" aria-haspopup="menu" aria-expanded="${basculeOuverte === lieu}" aria-label="Zénith : changer d'univers"><span class="zn-marque-bloc"><span class="zn-marque-nom">${NOM_ZENITH}</span>${trait}</span><span class="zn-marque-lettre" aria-hidden="true">Z</span></button>`;
}
function menuBascule(lieu) {
  if (basculeOuverte !== lieu) return '';
  const coche = icone('M5 12l5 5 9-10', 18);
  return `<div class="zn-bascule" role="menu" aria-label="Changer d'univers">
    <button type="button" role="menuitemradio" aria-checked="false" class="zn-bascule-item" data-a="horizon">
      <span class="zn-bascule-textes"><span class="zn-bascule-nom zn-nom-horizon">Hor<span class="zn-i-horizon">i</span>zon</span><small>Finances et patrimoine</small></span><span class="zn-bascule-coche">${coche}</span></button>
    <button type="button" role="menuitemradio" aria-checked="true" class="zn-bascule-item actif" data-a="fermer-bascule">
      <span class="zn-bascule-textes"><span class="zn-bascule-nom">${NOM_ZENITH}</span><small>Repas, poids, sport</small></span><span class="zn-bascule-coche">${coche}</span></button>
  </div>`;
}
function enveloppe() {
  const st = D.statut();
  const libSync = { ok: 'Synchronisé', sync: 'Synchronisation…', erreur: 'Erreur de synchronisation', local: 'Sur cet appareil uniquement' }[st];
  const liens = ONGLETS.map(o => `<button type="button" class="zn-lien-menu" data-a="onglet" data-v="${o.id}" ${onglet === o.id ? 'aria-current="page"' : ''} title="${o.label}">${icone(o.icone, 22)}<span class="zn-lien-texte">${o.label}</span></button>`).join('');
  return `
  <aside class="zn-cote${menuReplie ? ' replie' : ''}${menuOuvert ? ' ouvert' : ''}" aria-label="Menu de Zénith">
    <div class="zn-cote-logo">${boutonLogo('cote')}${menuBascule('cote')}</div>
    <button type="button" class="zn-replier" data-a="replier" aria-label="${menuReplie ? 'Déplier le menu' : 'Replier le menu'}" title="${menuReplie ? 'Déplier le menu' : 'Replier le menu'}">${icone(menuReplie ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6', 14)}</button>
    <nav class="zn-liens">${liens}</nav>
    <div class="zn-cote-pied"><span class="zn-sync zn-sync-${st}" aria-hidden="true"></span><span class="zn-lien-texte">${libSync}</span></div>
  </aside>
  <div class="zn-voile${menuOuvert ? ' ouvert' : ''}" data-a="fermer-menu" aria-hidden="true"></div>
  <div class="zn-principal">
    <header class="zn-barre-haut">
      <button type="button" class="zn-btn-menu" data-a="menu" aria-label="Ouvrir le menu" aria-expanded="${menuOuvert}">${icone('M4 6h16M4 12h16M4 18h16', 24)}</button>
      <div class="zn-barre-logo">${boutonLogo('haut')}${menuBascule('haut')}</div>
      <span class="zn-sync zn-sync-${st}" title="${libSync}"><span class="zn-sr">${libSync}</span></span>
    </header>
    <main class="zn-contenu" id="zn-main" tabindex="-1">${vue()}</main>
  </div>`;
}
function vue() {
  switch (onglet) {
    case 'repas': return vueRepas();
    case 'poids': return vuePoids();
    case 'sport': return vueSport();
    case 'reglages': return vueReglages();
    default: return vueAujourdhui();
  }
}

// ============================================================
// Aujourd'hui
// ============================================================
function bandeauGarde(c) {
  if (!L.gardeConfiguree(c.garde)) {
    return `<div class="zn-bandeau zn-bandeau-neutre">${icone(I.maison, 24)}<div><strong>Calendrier de garde à configurer</strong><span>Pour adapter menus et séances à tes semaines.</span></div><button type="button" class="zn-btn zn-btn-petit" data-a="onglet" data-v="reglages">Configurer</button></div>`;
  }
  const b = c.bascule;
  const quand = b.joursRestants <= 0 ? 'aujourd\'hui' : b.joursRestants === 1 ? 'demain' : `dans ${b.joursRestants} jours`;
  const heure = `${c.garde.heure ?? 18} h`;
  return `<div class="zn-bandeau ${c.avec ? 'zn-bandeau-avec' : 'zn-bandeau-sans'}">${icone(I.maison, 24)}<div><strong>${c.avec ? 'Semaine avec les enfants' : 'Semaine pour toi'}</strong><span>${c.avec ? 'Ils repartent' : 'Ils arrivent'} ${L.nomJour(b.jour)} à ${heure} · ${quand}</span></div></div>`;
}
function anneau(valeur, max, { taille = 120, texte, sous, couleur = 'var(--zn-foret)' } = {}) {
  const r = 52, circ = 2 * Math.PI * r;
  const p = max > 0 ? Math.min(1, valeur / max) : 0;
  return `<svg class="zn-anneau" width="${taille}" height="${taille}" viewBox="0 0 120 120" role="img" aria-label="${esc(texte)} ${esc(sous || '')}"><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--zn-piste)" stroke-width="12"/><circle cx="60" cy="60" r="${r}" fill="none" stroke="${couleur}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${(circ * (1 - p)).toFixed(1)}" transform="rotate(-90 60 60)"/><text x="60" y="62" text-anchor="middle" class="zn-anneau-texte">${esc(texte)}</text>${sous ? `<text x="60" y="82" text-anchor="middle" class="zn-anneau-sous">${esc(sous)}</text>` : ''}</svg>`;
}
function salutation() {
  const h = new Date().getHours();
  const prenom = D.etat().profil.prenom;
  const mot = h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
  return prenom ? `${mot} ${esc(prenom)}` : mot;
}
function carteRepasDuJour(c) {
  const lundi = L.lundiDe(c.jour);
  const plan = planSemaine(lundi);
  const j = plan?.jours.find(x => x.date === c.jour);
  if (!j) {
    return `<section class="zn-carte"><h2 class="zn-h2">Repas du jour</h2><p class="zn-doux">Aucun menu pour cette semaine.</p><button type="button" class="zn-btn" data-a="generer" data-v="${lundi}">Proposer ma semaine</button></section>`;
  }
  const ligne = (moment) => {
    const r = RECETTES_PAR_ID[j[moment]?.id];
    return `<li><span class="zn-moment">${moment === 'midi' ? 'Midi' : 'Soir'}</span><button type="button" class="zn-lien" data-a="recette" data-id="${r?.id || ''}" data-jour="${j.date}" data-moment="${moment}">${esc(r?.nom || 'À choisir')}</button>${r && r.temps ? `<span class="zn-meta">${icone(I.horloge, 14)} ${r.temps} min</span>` : ''}</li>`;
  };
  return `<section class="zn-carte"><div class="zn-carte-tete"><h2 class="zn-h2">Repas du jour</h2><button type="button" class="zn-lien" data-a="onglet" data-v="repas">Toute la semaine</button></div><ul class="zn-liste-repas">${ligne('midi')}${ligne('soir')}</ul>${j.avec && RECETTES_PAR_ID[j.soir?.id]?.astuce ? `<p class="zn-astuce-portion">${esc(RECETTES_PAR_ID[j.soir.id].astuce)}</p>` : ''}</section>`;
}
function vueAujourdhui() {
  const c = contexte();
  const s = seanceSuggeree(c.avec);
  const seance = genererSeance({ type: s.type, minutes: s.minutes, aDesHalteres: c.e.profil.materielSport?.halteres !== false });
  const premierExo = seance.etapes.find(x => x.kind === 'exo' && x.exo !== 'marche-genoux' && x.exo !== 'chat-vache') || seance.etapes.find(x => x.kind === 'exo');
  const visuel = seance.etapes[0].kind === 'machine' ? illustrationMachine(s.type, { taille: 150, animee: !reduireAnimations() }) : silhouette(EXERCICES_PAR_ID[premierExo.exo], { taille: 150, animee: !reduireAnimations() });
  const msg = messageCoach({ heure: new Date().getHours(), avec: c.avec, nbSeancesSemaine: c.semaine.length, objectifSemaine: c.objectifSemaine, joursDepuisSeance: c.joursDepuisSeance, joursDepuisPesee: c.joursDepuisPesee, bilan: c.bilan, jourSemaine: (new Date().getDay() + 6) % 7 });
  const astuce = astuceDuJour(c.jour);
  const b = c.bilan;
  const accueil = !configure() ? `
    <section class="zn-carte zn-accueil">
      <h2 class="zn-h2">Bienvenue dans Zénith</h2>
      <p>Deux minutes de réglages et tout s'adapte à toi : tes semaines avec ou sans les enfants, ton objectif de poids, tes séances.</p>
      <button type="button" class="zn-btn" data-a="onglet" data-v="reglages">Configurer Zénith</button>
    </section>` : '';
  return `
  <div class="zn-page">
    <div class="zn-titre-page">${titrePage('aujourdhui', salutation(), esc(L.dateLongue(c.jour)))}</div>
    ${accueil}
    ${bandeauGarde(c)}
    <div class="zn-grille zn-grille-accueil">
      <section class="zn-carte zn-carte-poids">
        <div class="zn-carte-tete"><h2 class="zn-h2">Poids</h2><button type="button" class="zn-lien" data-a="onglet" data-v="poids">Détails</button></div>
        <div class="zn-poids-ligne">
          <div><div class="zn-chiffre">${kg(b.actuel)} <small>kg</small></div><div class="zn-doux">${b.perdu != null ? `${b.perdu >= 0 ? '−' : '+'}${kg(Math.abs(b.perdu))} kg depuis le départ` : 'Ajoute ta première pesée'}</div></div>
          ${b.cible != null ? anneau(b.pourcent * 100, 100, { taille: 96, texte: `${Math.round(b.pourcent * 100)} %`, sous: 'objectif' }) : ''}
        </div>
        <form class="zn-form-ligne" data-form="pesee-rapide">
          <label for="zn-pesee-rapide" class="zn-sr">Poids du jour en kilos</label>
          <input id="zn-pesee-rapide" name="kg" inputmode="decimal" autocomplete="off" placeholder="Poids du jour (kg)" required>
          <button type="submit" class="zn-btn">Noter</button>
        </form>
      </section>
      <section class="zn-carte zn-coach zn-coach-${msg.ton}">
        <p class="zn-surtitre">Ton coach</p>
        <h2 class="zn-h2">${esc(msg.titre)}</h2>
        <p>${esc(msg.texte)}</p>
      </section>
      <section class="zn-carte zn-carte-semaine">
        ${anneau(c.semaine.length, c.objectifSemaine, { taille: 110, texte: `${c.semaine.length}/${c.objectifSemaine}`, sous: 'séances' })}
        <div><h2 class="zn-h2">${c.serie ? `${c.serie} semaine${c.serie > 1 ? 's' : ''} de suite` : 'Ta série commence ici'}</h2><p class="zn-doux">${c.semaine.length >= c.objectifSemaine ? 'Objectif de la semaine atteint.' : `Encore ${c.objectifSemaine - c.semaine.length} séance${c.objectifSemaine - c.semaine.length > 1 ? 's' : ''} cette semaine.`}</p></div>
      </section>
      <section class="zn-carte zn-carte-seance">
        <div class="zn-seance-visuel" aria-hidden="false">${visuel}</div>
        <div>
          <p class="zn-surtitre">Séance du jour</p>
          <h2 class="zn-h2">${esc(seance.titre)} · ${s.minutes} min</h2>
          <p class="zn-doux">${c.avec ? 'Courte, faisable avec les enfants.' : 'Une vraie séance pour toi, sans impact pour le genou.'}</p>
          <div class="zn-actions"><button type="button" class="zn-btn zn-btn-grand" data-a="lancer" data-type="${s.type}" data-min="${s.minutes}">${icone(I.play, 18)} Lancer</button><button type="button" class="zn-btn zn-btn-clair" data-a="lancer" data-type="${s.type}" data-min="5">Version 5 min</button></div>
        </div>
      </section>
      ${carteRepasDuJour(c)}
      <section class="zn-carte zn-carte-astuce zn-pleine-largeur">
        <p class="zn-surtitre">Astuce du jour · ${esc(astuce.theme)}</p>
        <p class="zn-astuce">${esc(astuce.texte)}</p>
      </section>
    </div>
  </div>`;
}

// ============================================================
// Poids
// ============================================================
function graphiquePoids(c) {
  const pesees = L.trierPesees(c.e.poids.pesees);
  if (pesees.length < 2) return `<div class="zn-vide">Le graphique apparaît dès la deuxième pesée.</div>`;
  const obj = c.e.profil.objectif || {};
  const serie = L.serieLissee(pesees);
  const debut = pesees[0].date;
  let fin = L.ajouterJours(pesees[pesees.length - 1].date, 7);
  if (c.bilan.projection && c.bilan.projection > fin) fin = c.bilan.projection;
  if (obj.date && obj.date > fin) fin = obj.date;
  const nJours = Math.max(7, L.ecartJours(debut, fin));
  const valeurs = pesees.map(p => p.kg).concat(obj.cible != null ? [obj.cible] : []);
  const yMin = Math.floor(Math.min(...valeurs) - 1), yMax = Math.ceil(Math.max(...valeurs) + 1);
  const W = 800, H = 300, g = 48, d = 16, h = 16, b = 34;
  const X = (date) => g + (L.ecartJours(debut, date) / nJours) * (W - g - d);
  const Y = (v) => h + (1 - (v - yMin) / (yMax - yMin)) * (H - h - b);
  const lignesY = [];
  const pas = Math.max(1, Math.round((yMax - yMin) / 5));
  for (let v = yMin; v <= yMax; v += pas) lignesY.push(`<line x1="${g}" x2="${W - d}" y1="${Y(v)}" y2="${Y(v)}" class="zn-g-grille"/><text x="${g - 8}" y="${Y(v) + 4}" text-anchor="end" class="zn-g-axe">${v}</text>`);
  const lignesX = [];
  const pasX = nJours > 120 ? 30 : nJours > 45 ? 14 : 7;
  for (let k = 0; k <= nJours; k += pasX) { const dt = L.ajouterJours(debut, k); lignesX.push(`<text x="${X(dt)}" y="${H - 10}" text-anchor="middle" class="zn-g-axe">${esc(L.dateCourte(dt))}</text>`); }
  const chemin = serie.map((p, k) => `${k ? 'L' : 'M'}${X(p.date).toFixed(1)} ${Y(p.lisse).toFixed(1)}`).join(' ');
  const points = pesees.map(p => `<circle cx="${X(p.date).toFixed(1)}" cy="${Y(p.kg).toFixed(1)}" r="3.5" class="zn-g-point"><title>${esc(L.dateCourte(p.date))} : ${kg(p.kg)} kg</title></circle>`).join('');
  const cible = obj.cible != null ? `<line x1="${g}" x2="${W - d}" y1="${Y(obj.cible)}" y2="${Y(obj.cible)}" class="zn-g-cible"/><text x="${W - d}" y="${Y(obj.cible) - 6}" text-anchor="end" class="zn-g-etiquette">Objectif ${kg(obj.cible)} kg</text>` : '';
  const dernier = serie[serie.length - 1];
  const proj = c.bilan.projection && obj.cible != null ? `<line x1="${X(dernier.date)}" y1="${Y(dernier.lisse)}" x2="${X(c.bilan.projection)}" y2="${Y(obj.cible)}" class="zn-g-projection"/>` : '';
  const butDate = obj.date && obj.cible != null ? `<circle cx="${X(obj.date)}" cy="${Y(obj.cible)}" r="6" class="zn-g-but"/>` : '';
  return `<svg class="zn-graphique" viewBox="0 0 ${W} ${H}" role="img" aria-label="Courbe de poids : ${pesees.length} pesées, moyenne lissée actuelle ${kg(c.bilan.actuel)} kilos">${lignesY.join('')}${lignesX.join('')}${cible}${proj}<path d="${chemin}" class="zn-g-ligne"/>${points}${butDate}</svg>
  <div class="zn-legende"><span><i class="zn-l-ligne"></i>Moyenne sur 7 jours</span><span><i class="zn-l-point"></i>Pesée</span><span><i class="zn-l-proj"></i>Projection</span></div>`;
}
function vuePoids() {
  const c = contexte();
  const b = c.bilan;
  const obj = c.e.profil.objectif || {};
  const pesees = L.trierPesees(c.e.poids.pesees).reverse();
  const rythmeActuel = b.pente != null ? -b.pente * 7 : null;
  const projTxt = b.projection
    ? `Au rythme actuel, objectif atteint vers le <strong>${esc(L.dateLongue(b.projection))}</strong>${b.ecartJours != null ? (b.ecartJours >= 0 ? `, <strong>${b.ecartJours} jours d'avance</strong>.` : `, ${-b.ecartJours} jours après ta date. On garde le cap, sans pression.`) : '.'}`
    : 'La projection apparaît après une semaine de pesées.';
  const paliers = L.paliersAtteints(b.perdu).filter(p => obj.depart == null || obj.cible == null || p.kg <= Math.ceil(obj.depart - obj.cible));
  return `
  <div class="zn-page">
    <div class="zn-titre-page">${titrePage('poids', 'Poids', `Objectif ${obj.cible != null ? `${kg(obj.cible)} kg` : 'à définir'}${obj.date ? ` pour le ${esc(L.dateLongue(obj.date))}` : ''}`)}</div>
    ${obj.cible == null ? `<div class="zn-bandeau zn-bandeau-neutre"><div><strong>Fixe ton objectif</strong><span>Poids de départ, poids visé et date : Zénith calcule le reste.</span></div><button type="button" class="zn-btn zn-btn-petit" data-a="onglet" data-v="reglages">Définir</button></div>` : ''}
    <div class="zn-stats">
      <div class="zn-stat"><span>Aujourd'hui (lissé)</span><strong>${kg(b.actuel)} kg</strong></div>
      <div class="zn-stat"><span>Déjà perdu</span><strong>${b.perdu != null ? kg(Math.max(0, b.perdu)) : '—'} kg</strong></div>
      <div class="zn-stat"><span>Reste à perdre</span><strong>${b.aPerdre != null ? kg(b.aPerdre) : '—'} kg</strong></div>
      <div class="zn-stat"><span>Rythme nécessaire</span><strong>${b.rythmeNecessaire != null ? kg(b.rythmeNecessaire, 2) : '—'} kg/sem.</strong></div>
      <div class="zn-stat"><span>Ton rythme actuel</span><strong>${rythmeActuel != null ? kg(rythmeActuel, 2) : '—'} kg/sem.</strong></div>
    </div>
    <section class="zn-carte">
      <h2 class="zn-h2">Ta courbe</h2>
      ${graphiquePoids(c)}
      <p class="zn-doux">${projTxt}</p>
    </section>
    <div class="zn-grille zn-grille-2">
      <section class="zn-carte">
        <h2 class="zn-h2">Nouvelle pesée</h2>
        <p class="zn-doux">Le matin, à jeun, après les toilettes : c'est la mesure la plus fiable.</p>
        <form class="zn-form" data-form="pesee">
          <div class="zn-champs">
            <label>Date<input type="date" name="date" value="${c.jour}" max="${c.jour}" required></label>
            <label>Poids (kg)<input name="kg" inputmode="decimal" autocomplete="off" placeholder="ex. 84,6" required></label>
          </div>
          <button type="submit" class="zn-btn">Enregistrer</button>
        </form>
      </section>
      <section class="zn-carte">
        <h2 class="zn-h2">Paliers</h2>
        <div class="zn-badges">${paliers.map(p => `<div class="zn-badge ${p.atteint ? 'on' : ''}"><span>${icone(I.etoile, 26)}</span><strong>−${p.kg} kg</strong><small>${p.atteint ? 'Atteint' : `Encore ${kg(Math.max(0, p.kg - (b.perdu || 0)))} kg`}</small></div>`).join('')}</div>
      </section>
    </div>
    <section class="zn-carte">
      <h2 class="zn-h2">Historique</h2>
      ${pesees.length ? `<ul class="zn-historique">${pesees.slice(0, 7).map(ligneHisto).join('')}</ul>${pesees.length > 7 ? `<details class="zn-details"><summary>Voir les ${Math.min(pesees.length, 60) - 7} pesées précédentes</summary><ul class="zn-historique">${pesees.slice(7, 60).map(ligneHisto).join('')}</ul></details>` : ''}` : '<p class="zn-doux">Aucune pesée pour l\'instant.</p>'}
    </section>
  </div>`;
}
function ligneHisto(p) {
  return `<li><span>${esc(L.dateLongue(p.date))}</span><strong>${kg(p.kg)} kg</strong><button type="button" class="zn-btn-icone" data-a="suppr-pesee" data-v="${p.date}" aria-label="Supprimer la pesée du ${esc(L.dateLongue(p.date))}">${icone(I.poubelle, 18)}</button></li>`;
}

// ============================================================
// Repas
// ============================================================
function etiquettesRecette(r, avec) {
  const prefs = D.etat().repas.prefs;
  const t = [];
  if (avec && prefs.enfantsValides.includes(r.id)) t.push('<span class="zn-tag zn-tag-enfants">Validé par les enfants</span>');
  if (r.tags.includes('leger')) t.push('<span class="zn-tag">Léger</span>');
  if (r.tags.includes('proteines')) t.push('<span class="zn-tag">Protéines</span>');
  if (r.tags.includes('legumes')) t.push('<span class="zn-tag">Légumes</span>');
  if (r.tags.includes('omega3')) t.push('<span class="zn-tag">Oméga-3</span>');
  if (r.tags.includes('veggie')) t.push('<span class="zn-tag">Végé</span>');
  if (r.materiel.length) t.push(`<span class="zn-tag zn-tag-materiel">${esc(r.materiel.map(m => MATERIEL.find(x => x.id === m)?.label.split(' ')[0] || m).join(', '))}</span>`);
  return t.join('');
}
function creneau(j, moment) {
  const ref = j[moment] || {};
  const r = RECETTES_PAR_ID[ref.id];
  const prefs = D.etat().repas.prefs;
  const cle = `${j.date}|${moment}`;
  const avec = L.avecCreneau(j, moment);
  const type = L.typeCreneau(j.date, moment, avec);
  const libType = type === 'boite' ? 'Midi au travail' : moment === 'midi' ? 'Midi' : 'Soir';
  const alts = alternativesOuvertes === cle ? L.alternatives(RECETTES, prefsRepas(), { jour: j.date, moment, avec: L.avecCreneau(j, moment), actuel: ref.id, n: 3 }) : [];
  if (!r) {
    return `<div class="zn-creneau zn-creneau-vide"><span class="zn-moment">${libType}</span><p class="zn-doux">Aucune recette compatible avec tes préférences.</p><button type="button" class="zn-lien" data-a="prefs">Ajuster mes préférences</button></div>`;
  }
  const aime = prefs.aime.includes(r.id);
  return `
  <div class="zn-creneau ${ref.verrou ? 'verrou' : ''}">
    <div class="zn-creneau-tete"><span class="zn-moment">${libType}</span>${r.temps ? `<span class="zn-meta">${icone(I.horloge, 14)} ${r.temps} min</span>` : ''}</div>
    <button type="button" class="zn-creneau-nom" data-a="recette" data-id="${r.id}" data-jour="${j.date}" data-moment="${moment}">${esc(r.nom)}</button>
    <div class="zn-tags">${etiquettesRecette(r, avec)}</div>
    <div class="zn-creneau-actions">
      <button type="button" class="zn-btn-icone ${aime ? 'actif' : ''}" data-a="aime" data-id="${r.id}" aria-pressed="${aime}" aria-label="J'aime ${esc(r.nom)}" title="J'aime">${icone(I.pouceH, 18)}</button>
      <button type="button" class="zn-btn-icone" data-a="aimepas" data-id="${r.id}" data-jour="${j.date}" data-moment="${moment}" aria-label="Je n'aime pas ${esc(r.nom)} : ne plus le proposer" title="Je n'aime pas">${icone(I.pouceB, 18)}</button>
      ${type === 'famille' ? `<button type="button" class="zn-btn-icone ${prefs.enfantsValides.includes(r.id) ? 'actif-terre' : ''}" data-a="enfants" data-id="${r.id}" aria-pressed="${prefs.enfantsValides.includes(r.id)}" aria-label="Validé par les enfants" title="Validé par les enfants">${icone(I.coeur, 18)}</button>` : ''}
      <button type="button" class="zn-btn-icone ${ref.verrou ? 'actif' : ''}" data-a="verrou" data-jour="${j.date}" data-moment="${moment}" aria-pressed="${!!ref.verrou}" aria-label="Garder ce repas quand je regénère la semaine" title="Garder">${icone(I.epingle, 18)}</button>
      <button type="button" class="zn-btn zn-btn-petit zn-btn-clair" data-a="alternatives" data-v="${cle}" aria-expanded="${alternativesOuvertes === cle}">${icone(I.echange, 16)} Changer</button>
    </div>
    ${alternativesOuvertes === cle ? `<div class="zn-alternatives" role="group" aria-label="Autres idées">${alts.map(id => `<button type="button" class="zn-chip" data-a="remplacer" data-id="${id}" data-jour="${j.date}" data-moment="${moment}">${esc(RECETTES_PAR_ID[id].nom)}</button>`).join('') || '<span class="zn-doux">Pas d\'autre idée compatible.</span>'}</div>` : ''}
  </div>`;
}
function panneauRecette() {
  if (!recetteOuverte) return '';
  const r = RECETTES_PAR_ID[recetteOuverte.id];
  if (!r) return '';
  const e = D.etat();
  let portions = 1;
  if (recetteOuverte.jour) {
    const plan = planSemaine(L.lundiDe(recetteOuverte.jour));
    const j = plan?.jours.find(x => x.date === recetteOuverte.jour);
    portions = j ? L.portionsRepas(recetteOuverte.jour, recetteOuverte.moment, L.avecCreneau(j, recetteOuverte.moment), e.profil.nbEnfants) : 1;
  }
  const ing = r.ingredients.map(([nom, q, u]) => `<li><span>${esc(nom)}</span><strong>${esc(L.formatQte(Math.round(q * portions * 10) / 10, u))}</strong></li>`).join('');
  return `
  <div class="zn-panneau-fond" data-a="fermer-recette"></div>
  <aside class="zn-panneau" role="dialog" aria-modal="true" aria-labelledby="zn-recette-titre">
    <button type="button" class="zn-btn-icone zn-panneau-fermer" data-a="fermer-recette" aria-label="Fermer">${icone(I.fermer, 20)}</button>
    <p class="zn-surtitre">${r.temps ? `${r.temps} min · ` : ''}${portions > 1 ? `${String(Math.round(portions * 10) / 10).replace('.', ',')} portions (toi + ${e.profil.nbEnfants} enfants)` : '1 portion'}</p>
    <h2 id="zn-recette-titre">${esc(r.nom)}</h2>
    <div class="zn-tags">${etiquettesRecette(r, portions > 1)}</div>
    ${r.astuce ? `<p class="zn-astuce-portion">${esc(r.astuce)}</p>` : ''}
    ${ing ? `<h3>Ingrédients</h3><ul class="zn-ingredients">${ing}</ul>` : ''}
    <h3>Préparation</h3>
    <ol class="zn-etapes">${r.etapes.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
  </aside>`;
}
function panneauPrefs() {
  if (!prefsOuvertes) return '';
  const p = D.etat().repas.prefs;
  const coche = (nom, val, label, liste) => `<label class="zn-case"><input type="checkbox" data-c="${nom}" value="${val}" ${liste.includes(val) ? 'checked' : ''}><span>${esc(label)}</span></label>`;
  const nomsRecettes = (ids) => ids.map(id => RECETTES_PAR_ID[id]).filter(Boolean);
  return `
  <section class="zn-carte zn-prefs" id="zn-prefs">
    <div class="zn-carte-tete"><h2 class="zn-h2">Mes préférences</h2><button type="button" class="zn-btn-icone" data-a="prefs" aria-label="Fermer les préférences">${icone(I.fermer, 20)}</button></div>
    <div class="zn-grille zn-grille-2">
      <fieldset><legend>Mon objectif</legend>
        <label class="zn-case"><input type="radio" name="zn-obj" data-c="objectif" value="perte" ${p.objectif === 'perte' ? 'checked' : ''}><span>Perte de poids (plus léger, plus de protéines et de légumes)</span></label>
        <label class="zn-case"><input type="radio" name="zn-obj" data-c="objectif" value="equilibre" ${p.objectif === 'equilibre' ? 'checked' : ''}><span>Équilibre</span></label>
      </fieldset>
      <fieldset><legend>Santé : je veux privilégier</legend>${OBJECTIFS_SANTE.map(o => coche('sante', o.id, o.label, p.sante)).join('')}</fieldset>
      <fieldset><legend>Mon matériel de cuisine</legend><p class="zn-doux">Plaques de cuisson incluses d'office.</p>${MATERIEL.map(m => coche('materiel', m.id, m.label, p.materiel)).join('')}</fieldset>
      <fieldset><legend>Ingrédients à éviter</legend>
        <label class="zn-bloc">Séparés par des virgules<input data-c="evites" value="${esc(p.ingredientsEvites.join(', '))}" placeholder="ex. champignons, poivron"></label>
        ${p.aimePas.length ? `<p class="zn-doux">Recettes écartées :</p><div class="zn-tags">${nomsRecettes(p.aimePas).map(r => `<button type="button" class="zn-chip" data-a="reintegrer" data-id="${r.id}" aria-label="Proposer à nouveau ${esc(r.nom)}">${esc(r.nom)} ${icone(I.fermer, 14)}</button>`).join('')}</div>` : ''}
      </fieldset>
    </div>
    <p class="zn-doux">Les propositions tiennent compte de tout ça, de tes 👍 et des plats validés par les enfants.</p>
  </section>`;
}
function pastilleJour(j) {
  const midi = L.avecCreneau(j, 'midi'), soir = j.avec;
  if (midi === soir) return `<span class="zn-pastille ${soir ? 'avec' : 'sans'}">${soir ? 'Avec les enfants' : 'Seul'}</span>`;
  return `<span class="zn-pastille avec">${soir ? 'Ils arrivent ce soir' : 'Ils repartent ce soir'}</span>`;
}
function vueRepas() {
  const e = D.etat();
  const lundi = lundiAffiche || L.lundiDe(aujourdhui());
  const plan = planSemaine(lundi);
  const courses = plan ? L.listeCourses(plan, RECETTES_PAR_ID, e.profil.nbEnfants) : [];
  const coches = e.repas.coches[lundi] || {};
  const nbArticles = courses.reduce((a, r) => a + r.articles.length, 0);
  const nbCoches = courses.reduce((a, r) => a + r.articles.filter(x => coches[x.cle]).length, 0);
  const jours = plan ? plan.jours.map(j => `
    <article class="zn-jour ${j.date === aujourdhui() ? 'zn-jour-aujourdhui' : ''}">
      <header><h3>${esc(L.dateLongue(j.date))}</h3>${pastilleJour(j)}</header>
      ${creneau(j, 'midi')}
      ${creneau(j, 'soir')}
    </article>`).join('') : '';
  return `
  <div class="zn-page">
    <div class="zn-titre-page zn-titre-actions">
      ${titrePage('repas', 'Repas', `Semaine du ${esc(L.dateLongue(lundi))}`)}
      <div class="zn-actions">
        <button type="button" class="zn-btn-icone" data-a="semaine" data-v="-7" aria-label="Semaine précédente">${icone(I.gauche, 20)}</button>
        <button type="button" class="zn-btn-icone" data-a="semaine" data-v="7" aria-label="Semaine suivante">${icone(I.droite, 20)}</button>
        <button type="button" class="zn-btn zn-btn-clair" data-a="prefs" aria-expanded="${prefsOuvertes}">Mes préférences</button>
        <button type="button" class="zn-btn" data-a="generer" data-v="${lundi}">${plan ? 'Nouvelles propositions' : 'Proposer ma semaine'}</button>
      </div>
    </div>
    ${panneauPrefs()}
    ${plan ? `<p class="zn-doux">Touche un plat pour la recette. 👍 pour le revoir plus souvent, 👎 pour ne plus le voir, l'épingle pour le garder quand tu regénères.</p><div class="zn-semaine">${jours}</div>` : `
      <section class="zn-carte zn-vide-grand">
        <h2 class="zn-h2">Ta semaine en un clic</h2>
        <p>Zénith propose midi et soir selon ta garde : plats familiaux que les enfants aiment quand ils sont là, menus légers quand tu es seul, et des boîtes pour le midi au travail.</p>
        <button type="button" class="zn-btn zn-btn-grand" data-a="generer" data-v="${lundi}">Proposer ma semaine</button>
      </section>`}
    ${plan ? `
    <section class="zn-carte zn-courses">
      <div class="zn-carte-tete"><h2 class="zn-h2">Liste de courses <small>${nbCoches}/${nbArticles}</small></h2>
        <div class="zn-actions"><button type="button" class="zn-btn zn-btn-petit zn-btn-clair" data-a="copier-courses">${icone(I.copier, 16)} Copier</button>${nbCoches ? `<button type="button" class="zn-btn zn-btn-petit zn-btn-clair" data-a="decocher">Tout décocher</button>` : ''}</div></div>
      <p class="zn-doux">Quantités calculées pour la semaine${plan.jours.some(j => j.avec || j.avecMidi) ? `, avec les portions des ${e.profil.nbEnfants} enfants quand ils sont là` : ''}.</p>
      <div class="zn-rayons">${courses.map(r => `<div class="zn-rayon"><h3>${esc(r.rayon)}</h3><ul>${r.articles.map(a => `<li><label class="zn-case ${coches[a.cle] ? 'coche' : ''}"><input type="checkbox" data-c="course" value="${esc(a.cle)}" ${coches[a.cle] ? 'checked' : ''}><span>${esc(a.nom)}</span><strong>${esc(L.formatQte(a.qte, a.unite))}</strong></label></li>`).join('')}</ul></div>`).join('')}</div>
    </section>` : ''}
    ${panneauRecette()}
  </div>`;
}

// ============================================================
// Sport
// ============================================================
function vueSport() {
  const c = contexte();
  const sug = seanceSuggeree(c.avec);
  const type = choix.type || sug.type;
  const minutes = choix.minutes || sug.minutes;
  const mat = c.e.profil.materielSport || {};
  const types = TYPES_SEANCE.filter(t => (t.id !== 'tapis' || mat.tapis) && (t.id !== 'zwift' || mat.zwift));
  const seance = genererSeance({ type, minutes, aDesHalteres: mat.halteres !== false });
  const exosSeance = [...new Set(seance.etapes.filter(x => x.kind === 'exo').map(x => x.exo))];
  const anim = !reduireAnimations();
  const visuel = seance.etapes[0].kind === 'machine' ? illustrationMachine(type, { taille: 220, animee: anim }) : silhouette(EXERCICES_PAR_ID[exosSeance.find(x => x !== 'marche-genoux' && x !== 'chat-vache') || exosSeance[0]], { taille: 220, animee: anim });
  const moments = L.bilanMoments(c.e.sport.seances, c.jour);
  const maxM = Math.max(1, moments.matin.n, moments.midi.n, moments.soir.n);
  const meilleur = ['matin', 'soir', 'midi'].filter(k => moments[k].n > 0).sort((a, b) => (moments[b].n + (moments[b].ressentiMoyen || 0)) - (moments[a].n + (moments[a].ressentiMoyen || 0)))[0];
  const totalSeances = c.e.sport.seances.length;
  const histo = [...c.e.sport.seances].sort((a, b) => (b.date + String(b.heure).padStart(2, '0')).localeCompare(a.date + String(a.heure).padStart(2, '0'))).slice(0, 8);
  const exosAffiches = EXERCICES.filter(x => mat.halteres !== false || !x.halteres);
  return `
  <div class="zn-page">
    <div class="zn-titre-page">${titrePage('sport', 'Sport', 'Sans impact pour le genou : vélo, tapis, haltères légers')}</div>
    <section class="zn-carte zn-hero">
      <div class="zn-hero-visuel">${visuel}</div>
      <div class="zn-hero-texte">
        <p class="zn-surtitre">${choix.type ? 'Ta séance' : `Suggestion du jour · ${c.avec ? 'semaine avec les enfants' : 'semaine pour toi'}`}</p>
        <h2>${esc(seance.titre)} · ${minutes} min</h2>
        <div class="zn-choix" role="group" aria-label="Type de séance">${types.map(t => `<button type="button" class="zn-chip" data-a="choix-type" data-v="${t.id}" aria-pressed="${t.id === type}" title="${esc(t.desc)}">${esc(t.label)}</button>`).join('')}</div>
        <div class="zn-choix" role="group" aria-label="Durée">${DUREES.map(m => `<button type="button" class="zn-chip" data-a="choix-min" data-v="${m}" aria-pressed="${m === minutes}">${m} min</button>`).join('')}</div>
        <p class="zn-doux">${seance.etapes[0].kind === 'machine' ? `${seance.etapes.length} blocs guidés : la voix t'annonce vitesse et pente.` : `${exosSeance.length} exercices, ${seance.etapes.filter(x => x.kind === 'exo').length} passages : ${exosSeance.map(id => EXERCICES_PAR_ID[id].nom).join(', ')}.`}</p>
        <div class="zn-actions"><button type="button" class="zn-btn zn-btn-grand" data-a="lancer" data-type="${type}" data-min="${minutes}">${icone(I.play, 18)} Lancer la séance</button></div>
      </div>
    </section>
    <div class="zn-grille zn-grille-3">
      <section class="zn-carte zn-carte-semaine">
        ${anneau(c.semaine.length, c.objectifSemaine, { taille: 110, texte: `${c.semaine.length}/${c.objectifSemaine}`, sous: 'cette semaine' })}
        <div><h2 class="zn-h2">${c.serie ? `${c.serie} semaine${c.serie > 1 ? 's' : ''} de suite` : 'Ta série commence ici'}</h2><p class="zn-doux">${totalSeances} séance${totalSeances > 1 ? 's' : ''} au total.</p></div>
      </section>
      <section class="zn-carte">
        <h2 class="zn-h2">Matin ou soir ?</h2>
        <p class="zn-doux">Tes 4 dernières semaines. Essaie les deux : Zénith te dira ce qui marche pour toi.</p>
        <div class="zn-barres">${['matin', 'midi', 'soir'].map(k => `<div class="zn-barre"><span>${k[0].toUpperCase() + k.slice(1)}</span><div class="zn-barre-piste"><div style="width:${(moments[k].n / maxM) * 100}%"></div></div><strong>${moments[k].n}</strong></div>`).join('')}</div>
        ${totalSeances >= 4 && meilleur ? `<p class="zn-reco">Pour l'instant, c'est <strong>le ${meilleur}</strong> que tu tiens le mieux.</p>` : ''}
      </section>
      <section class="zn-carte">
        <h2 class="zn-h2">Badges</h2>
        <div class="zn-badges zn-badges-petits">${L.BADGES_SPORT.map(bd => { const ok = bd.test(c.e.sport.seances); return `<div class="zn-badge ${ok ? 'on' : ''}"><span>${icone(I.etoile, 22)}</span><small>${esc(bd.titre)}</small></div>`; }).join('')}</div>
      </section>
    </div>
    <section>
      <h2 class="zn-h2 zn-h2-section">Les exercices</h2>
      <p class="zn-doux">Tous sans saut ni choc pour le genou. Touche « Essayer » pour 30 secondes guidées.</p>
      <div class="zn-exos">${exosAffiches.map(x => `
        <article class="zn-exo">
          <div class="zn-exo-visuel">${silhouette(x, { taille: 170, animee: anim })}</div>
          <div class="zn-exo-corps">
            <h3>${esc(x.nom)}</h3>
            <p class="zn-meta">${esc(x.zone)}${x.famille ? ' · en famille' : ''}</p>
            <ul class="zn-consignes">${x.consignes.map(k => `<li>${icone(I.check, 16)}<span>${esc(k)}</span></li>`).join('')}</ul>
            <details><summary>À éviter et variantes</summary><p><strong>À éviter :</strong> ${esc(x.eviter)}</p><p><strong>Respiration :</strong> ${esc(x.respiration)}</p><p><strong>Plus facile :</strong> ${esc(x.facile)}</p><p><strong>Plus dur :</strong> ${esc(x.difficile)}</p></details>
            <button type="button" class="zn-btn zn-btn-petit zn-btn-clair" data-a="essayer" data-v="${x.id}">${icone(I.play, 14)} Essayer 30 s</button>
          </div>
        </article>`).join('')}</div>
    </section>
    <section class="zn-carte">
      <h2 class="zn-h2">Dernières séances</h2>
      ${histo.length ? `<ul class="zn-historique">${histo.map(s => `<li><span>${esc(L.dateLongue(s.date))} · ${esc(s.moment)}</span><strong>${esc(s.titre)} · ${Math.max(1, Math.round(s.duree / 60))} min</strong><button type="button" class="zn-btn-icone" data-a="suppr-seance" data-v="${s.id}" aria-label="Supprimer la séance du ${esc(L.dateLongue(s.date))}">${icone(I.poubelle, 18)}</button></li>`).join('')}</ul>` : '<p class="zn-doux">Ta première séance s\'affichera ici.</p>'}
    </section>
  </div>`;
}

// ============================================================
// Réglages
// ============================================================
function vueReglages() {
  const e = D.etat();
  const p = e.profil;
  const g = p.garde;
  const avecMaintenant = L.gardeConfiguree(g) ? L.avecEnfants(g, new Date()) : true;
  const jourBascule = g ? L.depuisIso(g.ref).getDay() : 0;
  const user = getCurrentUser?.();
  const jours = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  return `
  <div class="zn-page">
    <div class="zn-titre-page">${titrePage('reglages', 'Réglages', 'Tout Zénith s\'adapte à ces réponses')}</div>
    <div class="zn-grille zn-grille-2">
      <section class="zn-carte">
        <h2 class="zn-h2">Garde des enfants</h2>
        <form class="zn-form" data-form="garde">
          <div class="zn-champs">
            <label>Jour de bascule<select name="jour">${jours.map((j, k) => `<option value="${k}" ${k === jourBascule ? 'selected' : ''}>${j}</option>`).join('')}</select></label>
            <label>Heure<input type="number" name="heure" min="0" max="23" value="${g?.heure ?? 18}"></label>
            <label>Nombre d'enfants<input type="number" name="nb" min="0" max="8" value="${p.nbEnfants}"></label>
          </div>
          <fieldset><legend>En ce moment, les enfants sont…</legend>
            <label class="zn-case"><input type="radio" name="avec" value="1" ${avecMaintenant ? 'checked' : ''}><span>Avec moi</span></label>
            <label class="zn-case"><input type="radio" name="avec" value="0" ${!avecMaintenant ? 'checked' : ''}><span>Chez l'autre parent</span></label>
          </fieldset>
          <button type="submit" class="zn-btn">Enregistrer la garde</button>
        </form>
        ${L.gardeConfiguree(g) ? `
        <h3>Exceptions (vacances, échanges)</h3>
        ${(g.exceptions || []).length ? `<ul class="zn-historique">${g.exceptions.map((x, k) => `<li><span>Du ${esc(L.dateLongue(x.du))} au ${esc(L.dateLongue(x.au))}</span><strong>${x.avec ? 'Avec moi' : 'Sans les enfants'}</strong><button type="button" class="zn-btn-icone" data-a="suppr-exception" data-v="${k}" aria-label="Supprimer cette exception">${icone(I.poubelle, 18)}</button></li>`).join('')}</ul>` : ''}
        <form class="zn-form" data-form="exception">
          <div class="zn-champs">
            <label>Du<input type="date" name="du" required></label>
            <label>Au<input type="date" name="au" required></label>
            <label>Les enfants sont<select name="avec"><option value="1">Avec moi</option><option value="0">Chez l'autre parent</option></select></label>
          </div>
          <button type="submit" class="zn-btn zn-btn-clair">Ajouter l'exception</button>
        </form>` : ''}
      </section>
      <section class="zn-carte">
        <h2 class="zn-h2">Objectif de poids</h2>
        <form class="zn-form" data-form="objectif">
          <div class="zn-champs">
            <label>Poids de départ (kg)<input name="depart" inputmode="decimal" value="${p.objectif?.depart ?? ''}" placeholder="ex. 92" required></label>
            <label>Poids visé (kg)<input name="cible" inputmode="decimal" value="${p.objectif?.cible ?? ''}" placeholder="ex. 76" required></label>
            <label>Date visée<input type="date" name="date" value="${p.objectif?.date ?? L.ajouterJours(aujourdhui(), 182)}"></label>
          </div>
          <p class="zn-doux">Un rythme durable : 0,5 à 0,7 kg par semaine. Ce sont des repères de bien-être, pas un avis médical.</p>
          <button type="submit" class="zn-btn">Enregistrer l'objectif</button>
        </form>
        <h3>Toi</h3>
        <form class="zn-form" data-form="profil">
          <div class="zn-champs"><label>Prénom (pour le coach)<input name="prenom" value="${esc(p.prenom)}" autocomplete="given-name"></label></div>
          <button type="submit" class="zn-btn zn-btn-clair">Enregistrer</button>
        </form>
      </section>
      <section class="zn-carte">
        <h2 class="zn-h2">Sport</h2>
        <form class="zn-form" data-form="sport">
          <div class="zn-champs"><label>Séances par semaine<input type="number" name="parSemaine" min="1" max="7" value="${p.sportParSemaine}"></label></div>
          <fieldset><legend>Mon matériel</legend>
            <label class="zn-case"><input type="checkbox" name="halteres" ${p.materielSport?.halteres !== false ? 'checked' : ''}><span>Haltères (1, 2, 3 kg)</span></label>
            <label class="zn-case"><input type="checkbox" name="tapis" ${p.materielSport?.tapis ? 'checked' : ''}><span>Tapis de marche inclinable</span></label>
            <label class="zn-case"><input type="checkbox" name="zwift" ${p.materielSport?.zwift ? 'checked' : ''}><span>Vélo Zwift</span></label>
          </fieldset>
          <fieldset><legend>Pendant les séances</legend>
            <label class="zn-case"><input type="checkbox" name="voix" ${p.voix ? 'checked' : ''}><span>Voix qui guide</span></label>
            <label class="zn-case"><input type="checkbox" name="sons" ${p.sons ? 'checked' : ''}><span>Bips de décompte</span></label>
            <label class="zn-case"><input type="checkbox" name="animations" ${p.animations ? 'checked' : ''}><span>Animations</span></label>
          </fieldset>
          <button type="submit" class="zn-btn">Enregistrer</button>
        </form>
      </section>
      <section class="zn-carte">
        <h2 class="zn-h2">Tes données</h2>
        <p>${user ? 'Synchronisées sur ton compte, dans un espace Zénith séparé d\'Horizon. Personne d\'autre que toi n\'y a accès.' : 'Tu n\'es pas connecté : les données restent sur cet appareil uniquement.'}</p>
        <div class="zn-actions"><button type="button" class="zn-btn zn-btn-clair" data-a="exporter">Télécharger une sauvegarde</button><label class="zn-btn zn-btn-clair zn-fichier">Restaurer une sauvegarde<input type="file" accept="application/json,.json" data-c="importer"></label></div>
      </section>
    </div>
  </div>`;
}

// ============================================================
// Actions
// ============================================================
function nombre(v) { const n = parseFloat(String(v).replace(',', '.').replace(/\s/g, '')); return isFinite(n) ? n : null; }
function annoncer(texte) {
  const z = document.getElementById('zn-annonce-globale');
  if (z) { z.textContent = ''; setTimeout(() => { z.textContent = texte; }, 30); }
}
function ajouterPesee(date, valeur) {
  if (valeur == null || valeur < 30 || valeur > 300) { annoncer('Poids invalide'); window.alert('Entre un poids entre 30 et 300 kg.'); return false; }
  D.modifier('poids', (x) => {
    x.pesees = x.pesees.filter(p => p.date !== date);
    x.pesees.push({ date, kg: Math.round(valeur * 10) / 10 });
  });
  D.modifier('profil', (x) => { if (x.objectif.depart == null) x.objectif.depart = Math.round(valeur * 10) / 10; });
  annoncer(`Pesée enregistrée : ${kg(valeur)} kilos`);
  return true;
}
function generer(lundi) {
  const e = D.etat();
  const plan = L.genererSemaine(RECETTES, prefsRepas(), e.profil.garde, lundi, { graine: Date.now() % 100000, existant: e.repas.semaines[lundi] });
  D.modifier('repas', (x) => { x.semaines[lundi] = plan; });
  lundiAffiche = lundi;
  if (onglet !== 'repas') onglet = 'repas';
}
function majCreneau(jour, moment, fn) {
  const lundi = L.lundiDe(jour);
  D.modifier('repas', (x) => {
    const j = x.semaines[lundi]?.jours.find(y => y.date === jour);
    if (j) j[moment] = fn(j[moment] || {});
  });
}
function lancer(type, minutes, seanceToute = null) {
  const e = D.etat();
  const seance = seanceToute || genererSeance({ type, minutes, aDesHalteres: e.profil.materielSport?.halteres !== false });
  const racine = document.createElement('div');
  racine.className = 'zenith zn-lecteur-racine';
  document.body.appendChild(racine);
  lancerSeance(seance, {
    racine, voix: e.profil.voix, sons: e.profil.sons, animations: !reduireAnimations(),
    onFin: (s) => { D.modifier('sport', (x) => { x.seances.push(s); }); annoncer('Séance enregistrée'); },
  });
}
function action(a, el) {
  const v = el.dataset.v;
  switch (a) {
    case 'onglet': onglet = v; recetteOuverte = null; alternativesOuvertes = null; menuOuvert = false; basculeOuverte = false; rafraichir(true); return;
    case 'horizon': basculeOuverte = false; menuOuvert = false; navigateHorizon?.('suivi-depenses'); return;
    case 'bascule': basculeOuverte = basculeOuverte === v ? false : v; rafraichir(); if (basculeOuverte) document.querySelector('.zn-bascule [data-a="horizon"]')?.focus(); return;
    case 'fermer-bascule': basculeOuverte = false; rafraichir(); return;
    case 'menu': menuOuvert = true; basculeOuverte = false; rafraichir(); document.querySelector('.zn-cote .zn-lien-menu[aria-current="page"]')?.focus(); return;
    case 'fermer-menu': menuOuvert = false; basculeOuverte = false; rafraichir(); return;
    case 'replier': menuReplie = !menuReplie; basculeOuverte = false; try { localStorage.setItem('zenith:menu-replie', menuReplie ? '1' : '0'); } catch { /* */ } rafraichir(); return;
    case 'generer': generer(v); return;
    case 'semaine': lundiAffiche = L.ajouterJours(lundiAffiche || L.lundiDe(aujourdhui()), Number(v)); alternativesOuvertes = null; rafraichir(); return;
    case 'prefs': prefsOuvertes = !prefsOuvertes; rafraichir(); if (prefsOuvertes) document.getElementById('zn-prefs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return;
    case 'recette': if (el.dataset.id) { recetteOuverte = { id: el.dataset.id, jour: el.dataset.jour, moment: el.dataset.moment }; rafraichir(); document.querySelector('.zn-panneau .zn-panneau-fermer')?.focus(); } return;
    case 'fermer-recette': recetteOuverte = null; rafraichir(); return;
    case 'alternatives': alternativesOuvertes = alternativesOuvertes === v ? null : v; rafraichir(); return;
    case 'remplacer': majCreneau(el.dataset.jour, el.dataset.moment, () => ({ id: el.dataset.id, verrou: false })); alternativesOuvertes = null; rafraichir(); return;
    case 'verrou': majCreneau(el.dataset.jour, el.dataset.moment, (c) => ({ ...c, verrou: !c.verrou })); return;
    case 'aime': D.modifier('repas', (x) => { const id = el.dataset.id; x.prefs.aime = x.prefs.aime.includes(id) ? x.prefs.aime.filter(y => y !== id) : [...x.prefs.aime, id]; x.prefs.aimePas = x.prefs.aimePas.filter(y => y !== id); }); return;
    case 'aimepas': {
      const id = el.dataset.id, jour = el.dataset.jour, moment = el.dataset.moment;
      D.modifier('repas', (x) => { if (!x.prefs.aimePas.includes(id)) x.prefs.aimePas.push(id); x.prefs.aime = x.prefs.aime.filter(y => y !== id); });
      const jj = planSemaine(L.lundiDe(jour))?.jours.find(y => y.date === jour);
      const pris = new Set((planSemaine(L.lundiDe(jour))?.jours || []).flatMap(y => [y.midi?.id, y.soir?.id]).filter(Boolean));
      const nouveau = L.proposer(RECETTES, prefsRepas(), { jour, moment, avec: jj ? L.avecCreneau(jj, moment) : false, dejaPris: pris });
      majCreneau(jour, moment, () => ({ id: nouveau, verrou: false }));
      annoncer('Plat écarté, voici une autre idée');
      return;
    }
    case 'reintegrer': D.modifier('repas', (x) => { x.prefs.aimePas = x.prefs.aimePas.filter(y => y !== el.dataset.id); }); return;
    case 'enfants': D.modifier('repas', (x) => { const id = el.dataset.id; x.prefs.enfantsValides = x.prefs.enfantsValides.includes(id) ? x.prefs.enfantsValides.filter(y => y !== id) : [...x.prefs.enfantsValides, id]; }); return;
    case 'decocher': D.modifier('repas', (x) => { x.coches[lundiAffiche || L.lundiDe(aujourdhui())] = {}; }); return;
    case 'copier-courses': {
      const lundi = lundiAffiche || L.lundiDe(aujourdhui());
      const plan = planSemaine(lundi);
      const coches = D.etat().repas.coches[lundi] || {};
      const txt = L.listeCourses(plan, RECETTES_PAR_ID, D.etat().profil.nbEnfants).map(r => `${r.rayon}\n${r.articles.filter(a => !coches[a.cle]).map(a => `- ${a.nom}${a.qte ? ` : ${L.formatQte(a.qte, a.unite)}` : ''}`).join('\n')}`).join('\n\n');
      navigator.clipboard?.writeText(txt).then(() => { el.innerHTML = `${icone(I.check, 16)} Copiée`; annoncer('Liste copiée'); }).catch(() => window.prompt('Copie la liste :', txt));
      return;
    }
    case 'suppr-pesee': if (window.confirm('Supprimer cette pesée ?')) D.modifier('poids', (x) => { x.pesees = x.pesees.filter(p => p.date !== v); }); return;
    case 'suppr-seance': if (window.confirm('Supprimer cette séance ?')) D.modifier('sport', (x) => { x.seances = x.seances.filter(s => s.id !== v); }); return;
    case 'suppr-exception': D.modifier('profil', (x) => { x.garde.exceptions.splice(Number(v), 1); }); return;
    case 'choix-type': choix.type = v; rafraichir(); return;
    case 'choix-min': choix.minutes = Number(v); rafraichir(); return;
    case 'lancer': lancer(el.dataset.type, Number(el.dataset.min)); return;
    case 'essayer': lancer(null, null, { type: 'essai', titre: EXERCICES_PAR_ID[v].nom, etapes: [{ kind: 'exo', exo: v, duree: 30 }] }); return;
    case 'exporter': {
      const blob = new Blob([D.exporter()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const lien = document.createElement('a');
      lien.href = url; lien.download = `zenith-sauvegarde-${aujourdhui()}.json`; lien.click();
      URL.revokeObjectURL(url);
      return;
    }
  }
}
function soumettre(form) {
  const f = Object.fromEntries(new FormData(form).entries());
  const type = form.dataset.form;
  if (type === 'pesee-rapide') { if (ajouterPesee(aujourdhui(), nombre(f.kg))) form.reset(); return; }
  if (type === 'pesee') { if (ajouterPesee(f.date || aujourdhui(), nombre(f.kg))) form.reset(); return; }
  if (type === 'garde') {
    const g = L.referenceGarde(new Date(), Number(f.jour), Number(f.heure) || 18, f.avec === '1');
    D.modifier('profil', (x) => { g.exceptions = x.garde?.exceptions || []; x.garde = g; x.nbEnfants = Math.max(0, Number(f.nb) || 0); });
    // Les semaines déjà proposées gardent leurs plats, mais on recalcule « avec / sans » pour l'affichage
    D.modifier('repas', (x) => { for (const s of Object.values(x.semaines)) for (const j of s.jours) { j.avec = L.avecEnfantsLeJour(g, j.date, 19); j.avecMidi = L.avecEnfantsLeJour(g, j.date, 12); } });
    annoncer('Garde enregistrée'); return;
  }
  if (type === 'exception') {
    if (f.au < f.du) { window.alert('La date de fin doit être après la date de début.'); return; }
    D.modifier('profil', (x) => { x.garde.exceptions = [...(x.garde.exceptions || []), { du: f.du, au: f.au, avec: f.avec === '1' }]; });
    annoncer('Exception ajoutée'); return;
  }
  if (type === 'objectif') {
    const depart = nombre(f.depart), cible = nombre(f.cible);
    if (depart == null || cible == null || cible >= depart) { window.alert('Le poids visé doit être inférieur au poids de départ.'); return; }
    D.modifier('profil', (x) => { x.objectif = { depart, cible, date: f.date || null }; });
    annoncer('Objectif enregistré'); return;
  }
  if (type === 'profil') { D.modifier('profil', (x) => { x.prenom = String(f.prenom || '').trim().slice(0, 40); }); annoncer('Enregistré'); return; }
  if (type === 'sport') {
    D.modifier('profil', (x) => {
      x.sportParSemaine = Math.min(7, Math.max(1, Number(f.parSemaine) || 3));
      x.materielSport = { halteres: !!f.halteres, tapis: !!f.tapis, zwift: !!f.zwift };
      x.voix = !!f.voix; x.sons = !!f.sons; x.animations = !!f.animations;
    });
    annoncer('Réglages du sport enregistrés');
  }
}
function changement(input) {
  const c = input.dataset.c;
  if (c === 'course') {
    const lundi = lundiAffiche || L.lundiDe(aujourdhui());
    D.modifier('repas', (x) => { x.coches[lundi] = { ...(x.coches[lundi] || {}), [input.value]: input.checked }; });
  } else if (c === 'sante' || c === 'materiel') {
    D.modifier('repas', (x) => { const l = new Set(x.prefs[c]); input.checked ? l.add(input.value) : l.delete(input.value); x.prefs[c] = [...l]; });
  } else if (c === 'objectif') {
    D.modifier('repas', (x) => { x.prefs.objectif = input.value; });
  } else if (c === 'evites') {
    D.modifier('repas', (x) => { x.prefs.ingredientsEvites = input.value.split(',').map(s => s.trim()).filter(Boolean); });
  } else if (c === 'importer') {
    const fichier = input.files?.[0];
    if (!fichier) return;
    fichier.text().then(t => { try { D.importer(t); window.alert('Sauvegarde restaurée.'); } catch (e) { window.alert(e.message); } });
  }
}

// ============================================================
// Rendu et montage (interface attendue par le routeur d'Horizon)
// ============================================================
function figerSiBesoin(racine) {
  if (!reduireAnimations()) return;
  racine.querySelectorAll('svg.zn-figure').forEach(s => { try { s.pauseAnimations(); s.setCurrentTime(0); } catch { /* */ } });
}
function rafraichir(hautDePage = false) {
  const racine = document.getElementById('zenith');
  if (!racine) { desabonner?.(); desabonner = null; return; }
  const y = racine.scrollTop;
  const actif = document.activeElement;
  const cleFocus = actif && racine.contains(actif) ? (actif.id || (actif.dataset?.a ? `${actif.dataset.a}|${actif.dataset.v || ''}|${actif.dataset.id || ''}|${actif.dataset.jour || ''}|${actif.dataset.moment || ''}` : null)) : null;
  racine.innerHTML = enveloppe() + '<div class="zn-sr" aria-live="polite" id="zn-annonce-globale"></div>';
  racine.scrollTop = hautDePage ? 0 : y;
  figerSiBesoin(racine);
  if (hautDePage) document.getElementById('zn-main')?.focus({ preventScroll: true });
  else if (cleFocus) {
    const cible = cleFocus.includes('|')
      ? [...racine.querySelectorAll('[data-a]')].find(b => `${b.dataset.a}|${b.dataset.v || ''}|${b.dataset.id || ''}|${b.dataset.jour || ''}|${b.dataset.moment || ''}` === cleFocus)
      : document.getElementById(cleFocus);
    cible?.focus({ preventScroll: true });
  }
}

export function render() {
  return `<div class="zenith" id="zenith" lang="fr"><div class="zn-chargement">Zénith se prépare…</div></div>`;
}

export function mount(store, navigate) {
  navigateHorizon = navigate;
  cssCharge();
  const racine = document.getElementById('zenith');
  if (!racine) return;
  racine.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-a]');
    if (b && racine.contains(b)) { action(b.dataset.a, b); return; }
    if (basculeOuverte && !ev.target.closest('.zn-bascule')) { basculeOuverte = false; rafraichir(); }
  });
  racine.addEventListener('submit', (ev) => {
    const f = ev.target.closest('form[data-form]');
    if (f) { ev.preventDefault(); soumettre(f); }
  });
  racine.addEventListener('change', (ev) => {
    const i = ev.target.closest('[data-c]');
    if (i) changement(i);
  });
  racine.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (basculeOuverte) { const lieu = basculeOuverte; basculeOuverte = false; rafraichir(); document.querySelector(`.zn-marque[data-v="${lieu}"]`)?.focus(); }
    else if (menuOuvert) { menuOuvert = false; rafraichir(); document.querySelector('.zn-btn-menu')?.focus(); }
    else if (recetteOuverte) { recetteOuverte = null; rafraichir(); }
  });
  desabonner?.();
  desabonner = D.surChangement(() => rafraichir());
  const uid = getCurrentUser?.()?.uid || null;
  if (uid !== uidCharge) {
    uidCharge = uid;
    rafraichir();
    D.charger();
  } else {
    rafraichir();
  }
}
