// Horizon — « Ton wrap 2026 » : le bilan de l'année, raconté en quelques écrans.
// La nuit au premier écran, le soleil se lève à mesure qu'on avance.
// Les montants viennent des bilans mensuels (js/bilan.js) et de Performance ; ce
// qui manque est dit, jamais estimé. Seule écriture possible : le classement
// d'une ligne (bilanClasses), quand on le corrige à la main dans le détail.
import { bilanAnnee, placementsAnnee, pourQuiAnnee, misDeCoteAnnee, gainsReinvestis, reglesClassement } from '../bilan.js?v=20261231c';
import { lirePlans } from '../plan.js?v=20261231c';
import { planPropose } from './plan-reel.js?v=20261231c';
import { historiquePlacements } from './performance-live.js?v=20261231c';
import { ciblesPourQui, TEINTES } from '../pour-qui.js?v=20261231c';
import { showToast } from '../utils.js?v=20261231c';
import { resumeAnnee } from '../temps-gagne.js?v=20261231c';

const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const E = (v) => `${Math.abs(Math.round(v)).toLocaleString('fr-FR')}\u00a0€`;
const S = (v) => `${v < 0 ? '−' : '+'}${E(v)}`;
const nomMois = (cle, opt = { month: 'long' }) => new Date(Number(cle.slice(0, 4)), Number(cle.slice(5, 7)) - 1, 1).toLocaleDateString('fr-FR', opt);
const enListe = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);
const elision = (mois) => (/^[aeiouéèêyh]/i.test(mois) ? `d’${mois}` : `de ${mois}`);

// ── Lumière : du bout de la nuit au plein jour (6 ciels, soleil et collines assortis) ──
const CIELS = [
  { ciel: '#101D30 0%,#233654 46%,#6A4C52 76%,#C98458 100%', nuit: true, y: 205, disque: '#F6C27A', loin: '#1B2A40', pres: '#0F1B2C' },
  { ciel: '#1B2E4B 0%,#3A4A69 50%,#8E6460 78%,#DD9C68 100%', nuit: true, y: 150, disque: '#F6C27A', loin: '#3B3A4C', pres: '#232B3F' },
  { ciel: '#C3D0DC 0%,#EEDCC6 52%,#F8D9AE 100%', y: 118, disque: '#FFF4DA', loin: '#C79A72', pres: '#9C7355' },
  { ciel: '#D3DEE6 0%,#F5E9D8 56%,#FBE3BE 100%', y: 84, disque: '#FFF4DA', loin: '#C9A77C', pres: '#94795A' },
  { ciel: '#DEE8ED 0%,#F9F1E4 58%,#FDEBCD 100%', y: 50, disque: '#FFF4DA', loin: '#B9B08A', pres: '#7E8468' },
  { ciel: '#E6EFF2 0%,#FCF7EE 60%,#FFF1D8 100%', y: 18, disque: '#FFF4DA', loin: '#9FB18C', pres: '#66805F' },
];
const LOIN = 'M0 176 C70 150 118 166 176 158 S300 122 390 146 V230 H0Z';
const PRES = 'M0 204 C84 184 150 208 224 196 S338 178 390 188 V230 H0Z';
const cielDe = (k, n) => (k < 2 ? k : Math.round(2 + (k - 2) * 3 / Math.max(1, n - 3)));

// ── Jauges et pictos ──
const PLUS = '<svg class="ba-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const jauge = (part, i = 0, coul = '#1F3A5F') => `<span class="ba-jauge"><i style="width:${Math.max(2, part * 100).toFixed(1)}%;background:${coul};animation-delay:${120 + i * 70}ms"></i></span>`;
const PICTOS = [
  [/loyer|pret|credit|emprunt|maison|logement|appart|immo|copro|habitation|hypothe/, 'M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5'],
  [/electri|edf|enedis|\belec/, 'M13 3L5 14h6l-1 7 8-11h-6l1-7z'],
  [/\bgaz\b|chauffage|fioul|engie/, 'M12 3c1 4 5 5.5 5 10a5 5 0 01-10 0c0-2 1-3.5 2.2-4.5C9.500 10.500 11 10 12 3z'],
  [/\beau\b|veolia|suez|saur/, 'M12 3.500s6 6.300 6 10.500a6 6 0 01-12 0c0-4.200 6-10.500 6-10.500z'],
  [/internet|fibre|\bbox\b|\bfree\b|orange|sfr|bouygues|sosh|mobile|telephon|forfait/, 'M4 9.500a12 12 0 0116 0M7 13a7.500 7.500 0 0110 0M10 16.500a3 3 0 014 0M12 19.500h.01'],
  [/voiture|auto|essence|carburant|garage|parking|peage|total|transport|train|sncf|navigo|metro/, 'M4 16v-3l2-5h12l2 5v3zM4 16v2M20 16v2M7.500 13h.01M16.500 13h.01'],
  [/assurance|mutuelle|maif|macif|\baxa\b|garantie|prevoyance/, 'M12 3l7 3v5c0 4.500-3 8-7 10-4-2-7-5.500-7-10V6z'],
  [/taxe|impot|tresor|amende|fonciere/, 'M4 9l8-5 8 5M5 9h14M6 9v8M10 9v8M14 9v8M18 9v8M4 20h16'],
  [/enfant|argent de poche|cantine|ecole|creche|garderie|jouet|poney|foot|sport|judo|danse|piscine/, 'M12 4a3 3 0 110 6 3 3 0 010-6zM5 20c0-4 3-7 7-7s7 3 7 7'],
  [/pharmacie|docteur|medecin|sante|dentiste|hopital|kine|opti/, 'M12 5v14M5 12h14'],
  [/netflix|spotify|disney|prime|canal|abonnement|icloud|apple|google|youtube|deezer/, 'M4 6h16v11H4zM9 20h6M10.500 9.500l4 2-4 2z'],
  [/resto|restaurant|mcdo|burger|pizza|sushi|kebab|brasserie|\bbar\b|cafe/, 'M7 4v7M5 4v4a2 2 0 004 0V4M7 11v9M16 4c-2 2-2.500 5-1 8h2v8M17 4v16'],
  [/vacance|hotel|voyage|airbnb|booking|avion|vol\b|camping|angleterre/, 'M3 13l18-7-5 14-4-6zM12 14l4-4'],
  [/cadeau|noel|anniversaire/, 'M4 10h16v10H4zM12 10v10M3 7h18v3H3zM12 7c-3 0-5-1-4-3s4 0 4 3c0-3 3-5 4-3s-1 3-4 3'],
  [/courses|leclerc|carrefour|lidl|auchan|intermarche|monoprix|alimentation|boulangerie|marche|super|casino|aldi|picard/, 'M4 5h2l2.500 10h9L20 8H7M10 19h.01M17 19h.01'],
  [/vetement|zara|h&m|chaussure|kiabi|vinted|decathlon|manteau/, 'M8 4l4 2 4-2 4 4-3 2v10H7V10L4 8z'],
];
const sansAccent = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const picto = (nom, coul = '#1F3A5F') => `<span class="ba-picto" style="color:${coul}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${(PICTOS.find(([r]) => r.test(sansAccent(nom))) || [0, 'M4 12V5h7l9 9-7 7zM8 9h.01'])[1]}"/></svg></span>`;

/** Zoom sur un poste ou une personne : chaque ligne, sa jauge, ce que ça fait à chaque fois. */
function zoom({ titre, total, sous, rangs, coul, retour }) {
  const max = Math.max(...rangs.map(r => r.montant), 1);
  return `
    <div class="ba-zoom" role="dialog" aria-label="${esc(titre)}">
      <button type="button" class="ba-retour" data-ba="zoom-retour"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>${esc(retour)}</button>
      <h3>${esc(titre)}</h3>
      <h2 data-compte="${Math.round(total)}">${E(total)}</h2>
      <p class="sous">${esc(sous)}</p>
      <div class="ba-rangs">${rangs.map((r, i) => {
        const corps = `${picto(r.nom, coul)}<span class="corps"><span class="tete"><b>${esc(r.nom)}</b><em>${E(r.montant)}${r.poste ? PLUS : ''}</em></span>${jauge(r.montant / max, Math.min(i, 12), coul)}<i>${esc(r.note || (r.fois > 1 ? `${r.fois} fois, ${E(r.montant / r.fois)} en moyenne` : 'une fois'))}</i></span>`;
        return r.poste ? `<button type="button" class="ba-rang" data-poste="${esc(r.poste)}">${corps}</button>` : `<div class="ba-rang">${corps}</div>`;
      }).join('')}</div>
    </div>`;
}

// Les montants montent en une demi-seconde (sauf si l'appareil demande moins d'animations)
function compter(racine) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  racine.querySelectorAll('[data-compte]').forEach(el => {
    const fin = Number(el.dataset.compte), t0 = performance.now(), prefixe = el.dataset.prefixe || '';
    const pas = (t) => {
      const k = Math.min(1, (t - t0) / 650), v = fin * (1 - (1 - k) ** 3);
      el.textContent = prefixe + E(v);
      if (k < 1 && el.isConnected) requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  });
}

// ── Écrans ──
function ouverture(b) {
  const de = nomMois(b.premier), a = nomMois(b.dernier);
  const trous = b.manquants.map(m => nomMois(m)), sans = b.sansDetail.filter(m => !b.manquants.includes(m)).map(m => nomMois(m));
  return `
    <h2 class="geant">Ton wrap<br>${b.annee}</h2>
    <p>${b.nb} mois clôturés, ${elision(de)} à ${a}.<br>Voilà ce que ça donne.</p>
    ${!b.complet ? `<p class="menu">${b.dernier.endsWith('-11') ? 'Décembre s’ajoutera à la clôture.' : 'Les mois suivants s’ajouteront à chaque clôture.'}</p>` : ''}
    ${trous.length ? `<p class="menu">Il manque ${enListe(trous)}, sans détail dans tes archives : ${trous.length > 1 ? 'je ne les ai pas comptés' : 'je ne l’ai pas compté'}.</p>` : ''}
    ${sans.length ? `<p class="menu">${enListe(sans).replace(/^./, c => c.toUpperCase())} : archivé${sans.length > 1 ? 's' : ''} sans détail, donc non compté${sans.length > 1 ? 's' : ''}.</p>` : ''}`;
}

function misDeCote(m) {
  if (!m) return null;
  const max = Math.max(...m.mois.map(x => x.v), 1), H = 128;
  const barres = m.mois.map((x, i) => `
    <div class="${x.mois === m.fort.mois ? 'top' : ''}" title="${esc(nomMois(x.mois))} : ${E(x.v)}">
      <div class="haut" style="height:${H}px">${x.v > 0 ? `<b style="height:${Math.max(3, x.v / max * H).toFixed(0)}px;animation-delay:${i * 45}ms"></b>` : ''}</div>
      <span>${esc(nomMois(x.mois).charAt(0).toUpperCase())}</span>
    </div>`).join('');
  return `
    <h3>Tu as mis de côté</h3>
    <h2 data-compte="${Math.round(m.total)}">${E(m.total)}</h2>
    <p>${m.source === 'versements' ? 'Tout ce que tu as versé sur tes placements.' : 'Ce que tu as investi, d’après tes clôtures.'}</p>
    <div class="ba-mois">${barres}</div>
    ${m.mois.length > 1 ? `<p class="note">Ton plus gros mois : ${esc(nomMois(m.fort.mois))}, avec ${E(m.fort.v)}.</p>` : ''}`;
}

function depense(b) {
  if (!(b.depenses > 0)) return null;
  const max = Math.max(...b.categories.map(([, v]) => v), 1);
  return `
    <h3>Tu as dépensé</h3>
    <h2 data-compte="${Math.round(b.depenses)}">${E(b.depenses)}</h2>
    <div class="ba-cats">${b.categories.map(([c, v], i) => `
      <button type="button" class="ba-cat" data-poste="${esc(c)}" aria-label="${esc(c)}, ${E(v)}, voir le détail"><p><span>${esc(c)}</span><b>${E(v)}${PLUS}</b></p>${jauge(v / max, i)}</button>`).join('')}</div>
    <p class="note">Soit ${E(b.depenses / b.nb)} par mois en moyenne, sans tes investissements.</p>
    <button type="button" class="ba-discret" data-ba="detail">Vérifier ce qui est compté</button>`;
}

// ── Le détail : chaque ligne, son classement, et de quoi le corriger ──
const CLASSES = [
  ['depense', 'Compté comme dépense'],
  ['placement', 'Investi, pas compté'],
  ['virement', 'Virement entre tes comptes, pas compté'],
  ['ndf', 'Note de frais, pas comptée'],
];
const COURT = { depense: 'Dépense', placement: 'Investi', virement: 'Virement', ndf: 'Note de frais' };
function detail(b) {
  return `
    <div class="ba-feuille" role="dialog" aria-label="Ce qui est compté">
      <div class="ba-fh"><h3>Ce qui est compté</h3><button type="button" class="ba-lien court" data-ba="detail-fermer">Terminé</button></div>
      <p class="menu">Une ligne est mal rangée ? Change-la ici, le total se refait tout de suite. Ton choix sert aussi aux bilans de chaque mois.</p>
      ${CLASSES.map(([c, titre]) => {
        const l = b.lignes.filter(x => x.classe === c);
        if (!l.length) return '';
        return `<section><p class="ba-ft"><span>${titre}</span><b>${E(l.reduce((t, x) => t + x.montant, 0))}</b></p>
          ${l.map(x => `<label class="ba-fl"><span><b>${esc(x.nom)}</b><i>${esc(x.poste)}, ${x.fois} fois</i></span><em>${E(x.montant)}</em>
            <select data-classe="${esc(x.cle)}" aria-label="Classement de ${esc(x.nom)}">${CLASSES.map(([k]) => `<option value="${k}" ${k === c ? 'selected' : ''}>${COURT[k]}</option>`).join('')}</select></label>`).join('')}</section>`;
      }).join('')}
    </div>`;
}

function courbe(points) {
  const W = 326, H = 150, max = Math.max(...points), min = Math.min(...points), d = max - min || 1;
  const xy = points.map((v, k) => [k / Math.max(1, points.length - 1) * W, H - 6 - (v - min) / d * (H - 18)]);
  const t = 'M' + xy.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');
  const [fx, fy] = xy[xy.length - 1];
  return `<svg class="ba-courbe" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${t} L${W} ${H} L0 ${H}Z" fill="#1F3A5F" opacity=".1"/><path d="${t}" fill="none" stroke="#1F3A5F" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/><path d="M${fx - .01} ${fy} h.01" stroke="#FCFBF9" stroke-width="13" stroke-linecap="round" vector-effect="non-scaling-stroke"/><path d="M${fx - .01} ${fy} h.01" stroke="#B9A05C" stroke-width="9" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}

function placements(etat) {
  if (etat.enCours) return `<h3>Tes placements</h3><div class="ba-attente">Je lis les cours…</div>`;
  const p = etat.p;
  if (!p) return `<h3>Tes placements</h3><p style="margin-top:14px">Les cours ne répondent pas pour le moment. Tu retrouveras le détail dans Performance.</p>`;
  const part = p.verse > 0 && p.marches >= 0;
  return `
    <h3>${p.marches >= 0 ? 'Les marchés t’ont rapporté' : 'Les marchés t’ont repris'}</h3>
    <h2 data-compte="${Math.abs(Math.round(p.marches))}" data-prefixe="${p.marches >= 0 ? '+' : ''}">${p.marches >= 0 ? S(p.marches) : E(p.marches)}</h2>
    <p>Tes placements valent ${E(p.fin)}.</p>
    ${courbe(p.points)}
    ${part ? `<div class="ba-part"><i style="flex:${Math.max(p.verse + p.debut, 1)};background:#1F3A5F"></i><i style="flex:${Math.max(p.marches, 0)};background:#B9A05C"></i></div>` : '<div style="height:14px"></div>'}
    <div class="ba-parts"><span><b>${E(p.verse)}</b> versés${p.debut > 0 ? ' cette année' : ''}</span><span><b>${p.marches < 0 ? '−' : ''}${E(p.marches)}</b> ${p.marches < 0 ? 'de baisse' : 'gagnés'}</span></div>`;
}

const personne = (store, x) => {
  const c = ciblesPourQui(store).find(y => y.id === x.id);
  return { nom: c?.nom || x.nom || 'Quelqu’un', coul: TEINTES[c?.teinte] || TEINTES.or };
};
function pourQui(store, q) {
  const max = Math.max(...q.personnes.map(x => x.total), 1);
  return `
    <h3>Et pour qui ?</h3>
    <h2 data-compte="${Math.round(q.total)}">${E(q.total)}</h2>
    <p>de dépenses à ton nom ou à celui des enfants, depuis ${esc(nomMois(q.depuis))}.</p>
    <div class="ba-cats">${q.personnes.slice(0, 6).map((x, i) => {
      const { nom, coul } = personne(store, x);
      return `<button type="button" class="ba-cat" data-qui="${esc(x.id)}" aria-label="${esc(nom)}, ${E(x.total)}, voir le détail"><p><em style="color:${coul};background:${coul}24">${esc(nom)}</em><b>${E(x.total)}${PLUS}</b></p>${jauge(x.total / max, i, coul)}</button>`;
    }).join('')}</div>
    <p class="note">Touche un prénom pour voir le détail.</p>`;
}

function cap(b, objectif, voirMois) {
  const suivante = b.annee + 1;
  return `
    <h3>${objectif ? `Cap sur ${suivante}` : 'Voilà pour'}</h3>
    <h2 ${objectif ? `data-compte="${Math.round(objectif)}"` : ''}>${objectif ? E(objectif) : b.annee}</h2>
    <p>${objectif ? 'C’est ton plan pour la fin de l’année, hors immobilier.' : 'Merci d’avoir tenu tes comptes toute l’année.'}</p>
    ${objectif ? `<div class="ba-carte"><b>Premier point d’étape</b>La clôture de janvier. Tu verras si tu es en avance.</div>` : ''}
    <button type="button" class="ba-or" data-ba="image">Garder cette image</button>
    <button type="button" class="ba-lien" data-ba="${voirMois ? 'mois' : 'fermer'}">${voirMois ? 'Voir le bilan de décembre' : 'Fermer'}</button>`;
}

function objectifDe(store, annee) {
  try {
    const plan = lirePlans(store)[annee] || planPropose(store);
    if (!plan || plan.annee !== annee) return null;
    const v = plan.points[plan.points.length - 1].v;
    return v > 0 ? v : null;
  } catch (e) { return null; }
}

// ── Image à garder : 1080 × 1920, dessinée sur l'appareil, jamais envoyée ──
async function imageBilan(b, m, p) {
  await Promise.allSettled(['600 40px Fraunces', 'italic 600 40px Fraunces', '500 40px Inter', '600 40px Inter'].map(f => document.fonts.load(f)));
  const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1920;
  const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 1920);
  CIELS[3].ciel.split(/,(?=#)/).forEach(t => { const [c, pos] = t.split(' '); g.addColorStop(parseFloat(pos) / 100, c); });
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
  const h = x.createRadialGradient(790, 1380, 20, 790, 1380, 380); h.addColorStop(0, 'rgba(255,233,190,.95)'); h.addColorStop(1, 'rgba(255,213,145,0)');
  x.fillStyle = h; x.fillRect(300, 950, 780, 900);
  x.fillStyle = '#FFF4DA'; x.beginPath(); x.arc(790, 1380, 88, 0, 7); x.fill();
  x.save(); x.translate(0, 1920 - 230 * 2.77); x.scale(2.77, 2.77); x.fillStyle = CIELS[3].loin; x.fill(new Path2D(LOIN)); x.fillStyle = CIELS[3].pres; x.fill(new Path2D(PRES)); x.restore();
  const ecrire = (t, y, police, coul = '#1F242B', px = 96) => { x.font = police; x.fillStyle = coul; x.fillText(t, px, y); return px + x.measureText(t).width; };
  const F = "Fraunces, Georgia, serif", I = 'Inter, sans-serif';
  let fx = ecrire('Hor', 150, `600 58px ${F}`); fx = ecrire('i', 150, `italic 600 58px ${F}`, '#947A36', fx); ecrire('zon', 150, `600 58px ${F}`, '#1F242B', fx);
  ecrire(`Ton wrap ${b.annee}`, 360, `600 132px ${F}`);
  ecrire(`${b.nb} mois, ${elision(nomMois(b.premier))} à ${nomMois(b.dernier)}`, 446, `500 40px ${I}`, '#39414C');
  let y = 610;
  const bloc = (titre, val, sous) => { ecrire(titre, y, `500 40px ${I}`, '#39414C'); ecrire(val, y + 110, `600 112px ${F}`); if (sous) ecrire(sous, y + 168, `500 36px ${I}`, '#39414C'); y += 290; };
  if (m) bloc('Mis de côté', E(m.total), 'versés sur mes placements');
  if (p) bloc('Gagné sur les marchés', `${p.marches < 0 ? '−' : '+'}${E(p.marches)}`, `${E(p.fin)} de placements`);
  if (y < 1200) bloc('Dépensé', E(b.depenses), `${E(b.depenses / b.nb)} par mois`);
  return new Promise(r => cv.toBlob(r, 'image/png'));
}

// ── Le récit ──
export function ouvrirBilanAnnee(store, annee, { voirMois = null } = {}) {
  const archives = store.get('archiveDepenses') || [];
  let b = bilanAnnee(archives, annee, reglesClassement(store));
  if (!b || document.querySelector('.ba')) return;
  const m = misDeCoteAnnee(store.getAll(), annee, b);
  const etatP = { enCours: true, p: null };
  const ecrans = [() => ouverture(b)];
  if (m) ecrans.push(() => misDeCote(m));
  if (depense(b)) ecrans.push(() => depense(b));
  let ecranP = -1;
  if ((store.get('perfLive')?.lignes || []).length) { ecranP = ecrans.length; ecrans.push(() => placements(etatP)); }
  const qui = pourQuiAnnee(store.getAll(), annee, reglesClassement(store));
  if (qui) ecrans.push(() => pourQui(store, qui));
  const temps = resumeAnnee(store.getAll(), annee);
  if (temps && temps.jours > 0) ecrans.push(() => `
    <h3>Tu as gagné</h3>
    <h2>${temps.jours} jour${temps.jours > 1 ? 's' : ''}</h2>
    <p>de liberté, en investissant plus que prévu.</p>
    <div class="ba-carte"><b>${new Date(temps.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</b>C’est ta nouvelle date estimée. En janvier, c’était le ${new Date(temps.depart + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.</div>`);
  const objectif = objectifDe(store, annee + 1);
  ecrans.push(() => cap(b, objectif, voirMois));
  const n = ecrans.length;

  const el = document.createElement('div');
  el.className = 'ba';
  el.dataset.nuit = 'non'; // sa propre lumière : le mode sombre ne le recolore pas
  const chevron = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  el.innerHTML = `
    <button type="button" class="ba-fleche" data-ba="prec" aria-label="Écran précédent">${chevron('M15 5l-7 7 7 7')}</button>
    <div class="ba-cadre" role="dialog" aria-modal="true" aria-label="Ton wrap ${annee}" tabindex="-1">
      ${CIELS.map(c => `<div class="ba-ciel" style="background:linear-gradient(180deg,${c.ciel})"></div>`).join('')}
      <svg class="ba-sol" viewBox="0 0 390 230" preserveAspectRatio="none" aria-hidden="true">
        <defs><radialGradient id="ba-halo"><stop offset="0" stop-color="#FFE9BE" stop-opacity=".95"/><stop offset="1" stop-color="#FFD591" stop-opacity="0"/></radialGradient></defs>
        <g class="soleil"><circle cx="286" cy="0" r="110" fill="url(#ba-halo)"/><circle class="disque" cx="286" cy="0" r="31"/></g>
        <path class="loin" d="${LOIN}"/><path class="pres" d="${PRES}"/>
      </svg>
      <div class="ba-pas" aria-hidden="true">${ecrans.map(() => '<i></i>').join('')}</div>
      <button type="button" class="ba-zone prec" data-ba="prec" aria-label="Écran précédent" tabindex="-1"></button>
      <button type="button" class="ba-zone suiv" data-ba="suiv" aria-label="Écran suivant"></button>
      <button type="button" class="ba-x" data-ba="fermer" aria-label="Fermer">${chevron('M6 6l12 12M18 6L6 18')}</button>
      <div class="ba-ecran" aria-live="polite"></div>
    </div>
    <button type="button" class="ba-fleche" data-ba="suiv" aria-label="Écran suivant">${chevron('M9 5l7 7-7 7')}</button>`;
  document.body.append(el);

  const cadre = el.querySelector('.ba-cadre'), avantFocus = document.activeElement;
  const barre = document.querySelector('meta[name="theme-color"]'), teinteBarre = barre?.content;
  const defile = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  let k = 0;

  const montrer = (cible) => {
    k = Math.max(0, Math.min(n - 1, cible));
    const c = CIELS[k === n - 1 ? 5 : cielDe(k, n)];
    el.querySelectorAll('.ba-ciel').forEach((x, i) => x.classList.toggle('la', CIELS[i] === c));
    el.querySelector('.soleil').style.transform = `translateY(${c.y}px)`;
    for (const q of ['disque', 'loin', 'pres']) el.querySelector('.' + q).setAttribute('fill', c[q]);
    cadre.classList.toggle('nuit', !!c.nuit);
    el.querySelectorAll('.ba-pas i').forEach((x, i) => x.classList.toggle('fait', i <= k));
    el.querySelectorAll('[data-ba="prec"]').forEach(x => { x.disabled = k === 0; });
    el.querySelectorAll('[data-ba="suiv"]').forEach(x => { x.disabled = k === n - 1; });
    if (barre) barre.content = c.ciel.slice(0, 7);
    const vieux = el.querySelector('.ba-ecran'), neuf = vieux.cloneNode(false); // relance l'apparition
    neuf.innerHTML = ecrans[k]();
    vieux.replaceWith(neuf);
    compter(neuf);
  };

  let ferme = false;
  const fermer = (parRetour) => {
    if (ferme) return;
    ferme = true;
    document.removeEventListener('keydown', touches, true);
    window.removeEventListener('popstate', retour);
    if (!parRetour && history.state?.ba) history.back();
    document.body.style.overflow = defile;
    if (barre && teinteBarre) barre.content = teinteBarre;
    el.classList.remove('ouvert');
    setTimeout(() => el.remove(), 260);
    avantFocus?.focus?.({ preventScroll: true });
  };
  const retour = () => fermer(true); // bouton « retour » du téléphone
  // Zoom : on empile, « retour » dépile (Le reste → Santé → retour au reste)
  const pile = [];
  const ouvrirZoom = (z) => {
    el.querySelector('.ba-zoom')?.remove();
    cadre.insertAdjacentHTML('beforeend', zoom(z));
    const f = el.querySelector('.ba-zoom');
    compter(f);
    f.querySelector('.ba-retour').focus({ preventScroll: true });
  };
  const zoomPoste = (nom) => {
    const total = (b.categories.find(([c]) => c === nom) || b.autres.find(([c]) => c === nom) || [0, 0])[1];
    const rangs = nom === 'Le reste' && !b.postes[nom]
      ? b.autres.map(([c, v]) => ({ nom: c, montant: v, poste: c, note: `${b.postes[c].length} ligne${b.postes[c].length > 1 ? 's' : ''}` }))
      : b.postes[nom] || [];
    pile.push({ titre: nom, total, sous: `${E(total / b.nb)} par mois en moyenne`, rangs, retour: pile.length ? pile[pile.length - 1].titre : 'Tes dépenses' });
    ouvrirZoom(pile[pile.length - 1]);
  };
  const zoomQui = (id) => {
    const x = qui.personnes.find(y => y.id === id), { nom, coul } = personne(store, x);
    pile.push({ titre: nom, total: x.total, sous: `depuis ${nomMois(qui.depuis)}`, rangs: x.lignes, coul, retour: 'Et pour qui ?' });
    ouvrirZoom(pile[pile.length - 1]);
  };
  const retourZoom = () => {
    if (!pile.length) return false;
    pile.pop();
    if (pile.length) ouvrirZoom(pile[pile.length - 1]);
    else { el.querySelector('.ba-zoom')?.remove(); cadre.focus({ preventScroll: true }); }
    return true;
  };
  const fermerDetail = () => { const f = el.querySelector('.ba-feuille'); if (!f) return false; f.remove(); montrer(k); return true; };
  const touches = (e) => {
    if (e.key === 'Escape') { if (!retourZoom() && !fermerDetail()) fermer(); }
    else if (el.querySelector('.ba-feuille, .ba-zoom')) return;
    else if (e.key === 'ArrowRight') montrer(k + 1);
    else if (e.key === 'ArrowLeft') montrer(k - 1);
    else if (e.key === 'Tab') { // le focus reste dans le récit
      const f = [...el.querySelectorAll('button:not([disabled]):not([tabindex="-1"])')].filter(x => x.offsetParent);
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
    } else return;
    e.stopPropagation();
  };
  history.pushState({ ba: 1 }, '');
  window.addEventListener('popstate', retour);
  document.addEventListener('keydown', touches, true);

  let x0 = null, glisse = false;
  cadre.addEventListener('pointerdown', (e) => { x0 = e.target.closest('.ba-feuille, .ba-zoom') ? null : e.clientX; glisse = false; });
  cadre.addEventListener('pointerup', (e) => {
    const d = x0 == null ? 0 : e.clientX - x0; x0 = null;
    if (Math.abs(d) > 45) { glisse = true; montrer(k + (d < 0 ? 1 : -1)); }
  });
  el.addEventListener('click', async (e) => {
    if (glisse) { glisse = false; return; }
    const quoi = e.target.closest('[data-ba]')?.dataset.ba;
    const carte = e.target.closest('[data-poste], [data-qui]');
    if (carte) { if (carte.dataset.qui) zoomQui(carte.dataset.qui); else zoomPoste(carte.dataset.poste); }
    else if (quoi === 'zoom-retour') retourZoom();
    else if (quoi === 'detail') cadre.insertAdjacentHTML('beforeend', detail(b));
    else if (quoi === 'detail-fermer') fermerDetail();
    else if (quoi === 'suiv') montrer(k + 1);
    else if (quoi === 'prec') montrer(k - 1);
    else if (quoi === 'fermer' || e.target === el) fermer();
    else if (quoi === 'mois') { fermer(); voirMois(); }
    else if (quoi === 'image') {
      const blob = await imageBilan(b, m, etatP.p).catch(() => null);
      if (!blob) { showToast('L’image n’a pas pu être créée.', 'error'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `Horizon-wrap-${annee}.png`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      showToast('Image enregistrée sur ton appareil ✓', 'success', 3000);
    }
  });

  // Classement corrigé à la main : retenu par nom, recalculé aussitôt
  el.addEventListener('change', (e) => {
    const s = e.target.closest('[data-classe]');
    if (!s) return;
    store.set('bilanClasses', { ...(store.get('bilanClasses') || {}), [s.dataset.classe]: s.value });
    b = bilanAnnee(archives, annee, reglesClassement(store));
    const f = el.querySelector('.ba-feuille'), y = f.scrollTop;
    f.outerHTML = detail(b);
    el.querySelector('.ba-feuille').scrollTop = y;
  });

  montrer(0);
  requestAnimationFrame(() => { el.classList.add('ouvert'); cadre.focus({ preventScroll: true }); });

  // Les cours se lisent pendant l'ouverture ; l'écran se complète tout seul
  if (ecranP >= 0) {
    Promise.race([historiquePlacements(store), new Promise(r => setTimeout(r, 15000, null))])
      .then(h => { etatP.p = h ? placementsAnnee(h, annee, { gains: gainsReinvestis(store.getAll(), annee) }) : null; })
      .catch(() => { etatP.p = null; })
      .finally(() => { etatP.enCours = false; if (!ferme && k === ecranP) montrer(k); });
  }
}
