// ============================================================
// ZÉNITH — exercices sans impact + moteur de silhouettes animées.
// Une pose = positions des articulations dans un carré 200 × 200 (sol à y = 182).
// L'animation passe d'une pose à l'autre (SVG natif, sans bibliothèque).
// ============================================================

const C = {
  peau: '#E2A988', torse: '#2F5D50', brasProche: '#3E7A68', brasLoin: '#9DBBAD',
  jambeProche: '#24352D', jambeLoin: '#72877C', chaussure: '#1E2B24', halteres: '#C2703F',
  cible: '#C2703F', sol: '#D5DDD0', meuble: '#C9D3C4', ombre: 'rgba(30,43,36,0.10)',
};

// ---------- Poses de base ----------
const DEBOUT = { h: [104, 36], s: [100, 58], p: [98, 110], e1: [102, 86], w1: [104, 110], e2: [96, 86], w2: [96, 110], k1: [102, 146], f1: [106, 182], k2: [96, 146], f2: [94, 182] };
const FACE = { h: [100, 34], s: [100, 56], p: [100, 108], e1: [84, 82], w1: [80, 106], e2: [116, 82], w2: [120, 106], k1: [92, 146], f1: [90, 182], k2: [108, 146], f2: [110, 182] };
const QUATRE = { h: [158, 118], s: [140, 130], p: [82, 140], e1: [140, 156], w1: [140, 182], e2: [136, 156], w2: [136, 182], k1: [84, 180], f1: [50, 182], k2: [80, 180], f2: [46, 182] };
const v = (base, modif) => ({ ...base, ...modif });

// ---------- Décors ----------
const chaise = `<g fill="${C.meuble}"><rect x="48" y="126" width="40" height="7" rx="3"/><rect x="48" y="88" width="6" height="45" rx="3"/><rect x="50" y="133" width="5" height="49" rx="2"/><rect x="82" y="133" width="5" height="49" rx="2"/></g>`;
const table = `<g fill="${C.meuble}"><rect x="150" y="108" width="48" height="7" rx="3"/><rect x="156" y="115" width="5" height="67" rx="2"/><rect x="188" y="115" width="5" height="67" rx="2"/></g>`;
const tapisSol = `<rect x="14" y="181" width="172" height="5" rx="2.5" fill="#B9CDBF"/>`;

// ---------- Bibliothèque ----------
// categorie : renfo | cardio | gainage | mobilite ; vue : cote | face
export const EXERCICES = [
  { id: 'squat-chaise', nom: 'Squat sur chaise', zone: 'Jambes · fessiers', categorie: 'renfo', vue: 'cote', famille: true,
    consignes: ['Pieds largeur de hanches, pointes légèrement ouvertes', 'Fesses en arrière, comme pour t\'asseoir', 'Effleure la chaise puis remonte en poussant dans les talons'],
    eviter: 'Les genoux qui rentrent vers l\'intérieur', respiration: 'Inspire en descendant, souffle en remontant',
    facile: 'Assieds-toi vraiment sur la chaise entre chaque répétition', difficile: 'Descends en 3 secondes, remonte en 1',
    decor: chaise, cible: 'p', duree: 3.2,
    poses: [DEBOUT, v(DEBOUT, { p: [72, 126], k1: [112, 140], f1: [106, 182], k2: [108, 142], f2: [96, 182], s: [92, 78], h: [100, 57], e1: [118, 84], w1: [142, 86], e2: [114, 86], w2: [138, 88] }), DEBOUT] },
  { id: 'jack-doux', nom: 'Jumping jack doux', zone: 'Cardio · sans saut', categorie: 'cardio', vue: 'face', famille: true,
    consignes: ['Ouvre un pied sur le côté au lieu de sauter', 'Lève les bras en même temps, épaules basses', 'Alterne droite et gauche, garde le rythme'],
    eviter: 'Sauter : ton genou n\'en a pas besoin', respiration: 'Respire librement, garde un rythme régulier',
    facile: 'Bras seulement jusqu\'aux épaules', difficile: 'Accélère le rythme, toujours sans sauter',
    cible: null, duree: 3.2,
    poses: [FACE, v(FACE, { e1: [78, 40], w1: [70, 16], e2: [122, 40], w2: [130, 16], k2: [118, 146], f2: [134, 182] }), FACE, v(FACE, { e1: [78, 40], w1: [70, 16], e2: [122, 40], w2: [130, 16], k1: [82, 146], f1: [66, 182] }), FACE] },
  { id: 'marche-genoux', nom: 'Marche genoux hauts', zone: 'Cardio · équilibre', categorie: 'cardio', vue: 'cote', famille: true,
    consignes: ['Monte le genou à hauteur de hanche', 'Bras opposé vers l\'avant', 'Pose le pied en douceur, sans taper'],
    eviter: 'Te pencher en arrière', respiration: 'Souffle à chaque montée de genou',
    facile: 'Genou moins haut, tiens-toi à un mur', difficile: 'Plus vite, en gardant la pose du pied douce',
    cible: null, duree: 1.6,
    poses: [
      v(DEBOUT, { k1: [128, 112], f1: [124, 148], e2: [112, 80], w2: [126, 70], e1: [92, 84], w1: [86, 104] }),
      v(DEBOUT, { k2: [126, 112], f2: [122, 148], k1: [100, 146], f1: [102, 182], e1: [112, 80], w1: [126, 70], e2: [90, 84], w2: [84, 104] }),
      v(DEBOUT, { k1: [128, 112], f1: [124, 148], e2: [112, 80], w2: [126, 70], e1: [92, 84], w1: [86, 104] })] },
  { id: 'boxe', nom: 'Boxe dans le vide', zone: 'Cardio · bras', categorie: 'cardio', vue: 'cote', famille: true,
    consignes: ['Garde haute, poings devant le menton', 'Frappe en tournant légèrement le buste', 'Ramène vite le poing en garde'],
    eviter: 'Verrouiller le coude en fin de coup', respiration: 'Souffle fort à chaque coup',
    facile: 'Coups lents et amples', difficile: 'Enchaîne 2 coups rapides, puis 1 lent',
    cible: null, duree: 1.8,
    poses: (() => {
      const garde = v(DEBOUT, { p: [96, 110], k1: [110, 146], f1: [118, 182], k2: [86, 146], f2: [78, 182], e1: [110, 80], w1: [118, 58], e2: [104, 82], w2: [112, 60] });
      return [garde, v(garde, { e1: [126, 64], w1: [152, 60], s: [102, 58], h: [106, 36] }), garde, v(garde, { e2: [124, 66], w2: [150, 62] }), garde];
    })() },
  { id: 'pont-fessier', nom: 'Pont fessier', zone: 'Fessiers · bas du dos', categorie: 'renfo', vue: 'cote', famille: true,
    consignes: ['Allongé, genoux pliés, pieds à plat', 'Pousse dans les talons et monte le bassin', 'Serre les fessiers 2 secondes en haut'],
    eviter: 'Creuser le dos en haut du mouvement', respiration: 'Souffle en montant, inspire en descendant',
    facile: 'Monte moins haut', difficile: 'Un pied décollé, 8 répétitions par côté',
    decor: tapisSol, cible: 'p', duree: 3.6,
    poses: (() => {
      const bas = { h: [30, 166], s: [48, 172], p: [104, 174], e1: [74, 178], w1: [96, 179], e2: [74, 176], w2: [96, 177], k1: [138, 140], f1: [150, 180], k2: [134, 142], f2: [146, 180] };
      const haut = v(bas, { p: [104, 144], k1: [140, 134], k2: [136, 136] });
      return [bas, haut, haut, bas];
    })() },
  { id: 'planche', nom: 'Planche sur avant-bras', zone: 'Gainage · abdos', categorie: 'gainage', vue: 'cote', famille: true,
    consignes: ['Coudes sous les épaules', 'Corps aligné de la tête aux talons', 'Rentre le nombril, respire calmement'],
    eviter: 'Les fesses trop hautes ou le dos creusé', respiration: 'Respiration lente et régulière, ne bloque pas',
    facile: 'Genoux au sol', difficile: 'Décolle un pied 5 secondes, puis l\'autre',
    decor: tapisSol, cible: 'm', duree: 3,
    poses: (() => {
      const a = { h: [38, 146], s: [56, 152], p: [116, 164], e1: [58, 178], w1: [84, 179], e2: [54, 178], w2: [80, 179], k1: [148, 171], f1: [180, 178], k2: [146, 170], f2: [178, 177] };
      return [a, v(a, { p: [116, 161], s: [56, 151] }), a];
    })() },
  { id: 'bird-dog', nom: 'Bird dog (chien d\'arrêt)', zone: 'Gainage · dos', categorie: 'gainage', vue: 'cote', famille: false,
    consignes: ['À quatre pattes, mains sous les épaules', 'Tends un bras devant et la jambe opposée derrière', 'Garde le dos plat comme une table'],
    eviter: 'Tourner le bassin sur le côté', respiration: 'Souffle en tendant, inspire en revenant',
    facile: 'Tends seulement la jambe', difficile: 'Tiens 5 secondes en extension',
    decor: tapisSol, cible: 'm', duree: 3.6,
    poses: [QUATRE, v(QUATRE, { e1: [164, 124], w1: [190, 120], k2: [48, 136], f2: [14, 132] }), v(QUATRE, { e1: [164, 124], w1: [190, 120], k2: [48, 136], f2: [14, 132] }), QUATRE] },
  { id: 'chat-vache', nom: 'Chat-vache', zone: 'Mobilité · dos', categorie: 'mobilite', vue: 'cote', famille: true,
    consignes: ['À quatre pattes, mains sous les épaules', 'Arrondis le dos en rentrant le menton', 'Puis creuse doucement en regardant devant'],
    eviter: 'Forcer dans les amplitudes', respiration: 'Souffle en arrondissant, inspire en creusant',
    facile: 'Petits mouvements', difficile: 'Ralentis : 4 secondes par mouvement',
    decor: tapisSol, cible: null, duree: 5,
    poses: [v(QUATRE, { m: [110, 112], h: [152, 136] }), v(QUATRE, { m: [110, 148], h: [160, 110] }), v(QUATRE, { m: [110, 112], h: [152, 136] })] },
  { id: 'pompes-table', nom: 'Pompes inclinées sur une table', zone: 'Pectoraux · bras', categorie: 'renfo', vue: 'cote', famille: false,
    consignes: ['Mains sur le bord d\'une table solide', 'Corps gainé, aligné de la tête aux pieds', 'Descends la poitrine vers la table, puis pousse'],
    eviter: 'Les coudes trop écartés', respiration: 'Inspire en descendant, souffle en poussant',
    facile: 'Mains contre un mur', difficile: 'Mains sur une chaise (plus bas)',
    decor: table, cible: 's', duree: 2.8,
    poses: (() => {
      const haut = { h: [130, 115], s: [112, 128], p: [76, 155], e1: [136, 122], w1: [158, 110], e2: [134, 124], w2: [156, 112], k1: [58, 168], f1: [40, 182], k2: [60, 167], f2: [44, 182] };
      const bas = v(haut, { h: [149, 124], s: [130, 134], p: [85, 158], k1: [62, 170], k2: [64, 169], e1: [146, 150], e2: [144, 152] });
      return [haut, bas, haut];
    })() },
  { id: 'curl', nom: 'Curl haltères', zone: 'Bras · biceps', categorie: 'renfo', vue: 'cote', famille: false, halteres: true,
    consignes: ['Coudes collés au corps', 'Monte en soufflant, sans balancer le dos', 'Redescends lentement, en 2 secondes'],
    eviter: 'Prendre de l\'élan avec le dos', respiration: 'Souffle en montant',
    facile: 'Haltères de 1 kg', difficile: 'Haltères de 3 kg, descente en 3 secondes',
    cible: 'e1', duree: 2.8,
    poses: [DEBOUT, v(DEBOUT, { w1: [116, 64], w2: [110, 66] }), DEBOUT] },
  { id: 'developpe', nom: 'Développé épaules', zone: 'Épaules · bras', categorie: 'renfo', vue: 'face', famille: false, halteres: true,
    consignes: ['Haltères à hauteur d\'épaules, paumes vers l\'avant', 'Pousse vers le plafond sans cambrer', 'Redescends en contrôlant'],
    eviter: 'Creuser le bas du dos', respiration: 'Souffle en poussant',
    facile: 'Un bras après l\'autre', difficile: 'Tiens 2 secondes bras tendus',
    cible: 's', duree: 3,
    poses: (() => {
      const bas = v(FACE, { e1: [78, 72], w1: [80, 48], e2: [122, 72], w2: [120, 48] });
      return [bas, v(FACE, { e1: [86, 34], w1: [88, 10], e2: [114, 34], w2: [112, 10] }), bas];
    })() },
];
export const EXERCICES_PAR_ID = Object.fromEntries(EXERCICES.map(e => [e.id, e]));

// ---------- Machines ----------
export const MACHINES = {
  zwift: { id: 'zwift', nom: 'Vélo Zwift', zone: 'Cardio · zéro impact' },
  tapis: { id: 'tapis', nom: 'Tapis de marche inclinée', zone: 'Cardio · zéro impact' },
};

// ---------- Moteur de dessin ----------
const r1 = (n) => Math.round(n * 10) / 10;
const pt = (p) => `${r1(p[0])} ${r1(p[1])}`;
const membre = (a, b, c) => `M${pt(a)} L${pt(b)} L${pt(c)}`;
const milieu = (pose) => pose.m || [(pose.s[0] + pose.p[0]) / 2, (pose.s[1] + pose.p[1]) / 2];
const torse = (pose) => `M${pt(pose.s)} Q${pt(milieu(pose))} ${pt(pose.p)}`;
const SPLINE = '.45 0 .55 1';

function animer(attr, valeurs, duree) {
  if (valeurs.length < 2 || valeurs.every(x => x === valeurs[0])) return '';
  const n = valeurs.length;
  const keyTimes = valeurs.map((_, i) => r1((i / (n - 1)) * 1000) / 1000).join(';');
  const splines = Array(n - 1).fill(SPLINE).join(';');
  return `<animate attributeName="${attr}" dur="${duree}s" repeatCount="indefinite" values="${valeurs.join(';')}" keyTimes="${keyTimes}" calcMode="spline" keySplines="${splines}"/>`;
}
function chemin(valeurs, duree, couleur, epaisseur) {
  return `<path d="${valeurs[0]}" fill="none" stroke="${couleur}" stroke-width="${epaisseur}" stroke-linecap="round" stroke-linejoin="round">${animer('d', valeurs, duree)}</path>`;
}
function rond(points, duree, rayon, couleur, extra = '') {
  return `<circle cx="${r1(points[0][0])}" cy="${r1(points[0][1])}" r="${rayon}" fill="${couleur}" ${extra}>${animer('cx', points.map(p => r1(p[0])), duree)}${animer('cy', points.map(p => r1(p[1])), duree)}</circle>`;
}

// Silhouette animée (ou figée si animee = false : première pose seulement)
export function silhouette(exo, { taille = 180, animee = true, etiquette = null } = {}) {
  const poses = animee ? exo.poses : [exo.poses[0]];
  const d = exo.duree || 3;
  const face = exo.vue === 'face';
  const get = (cle) => poses.map(p => p[cle]);
  const cible = exo.cible ? (exo.cible === 'm' ? poses.map(milieu) : get(exo.cible)) : null;
  const solX = r1((poses[0].f1[0] + poses[0].f2[0]) / 2);
  const parts = [
    `<ellipse cx="${solX}" cy="185" rx="42" ry="5" fill="${C.ombre}"/>`,
    `<line x1="8" y1="186" x2="192" y2="186" stroke="${C.sol}" stroke-width="3" stroke-linecap="round"/>`,
    exo.decor || '',
    cible ? rond(cible, d, 17, C.cible, 'class="zn-cible" opacity="0.22"') : '',
    chemin(poses.map(p => membre(p.s, p.e2, p.w2)), d, face ? C.brasProche : C.brasLoin, 9),
    chemin(poses.map(p => membre(p.p, p.k2, p.f2)), d, face ? C.jambeProche : C.jambeLoin, 12),
    rond(get('f2'), d, 5.5, C.chaussure),
    chemin(poses.map(torse), d, C.torse, 20),
    chemin(poses.map(p => membre(p.p, p.k1, p.f1)), d, C.jambeProche, 12),
    rond(get('f1'), d, 5.5, C.chaussure),
    chemin(poses.map(p => membre(p.s, p.e1, p.w1)), d, C.brasProche, 9),
    exo.halteres ? rond(get('w2'), d, 7, C.halteres) : rond(get('w2'), d, 4.5, C.peau),
    exo.halteres ? rond(get('w1'), d, 7, C.halteres) : rond(get('w1'), d, 4.5, C.peau),
    rond(get('h'), d, 13, C.peau),
  ];
  const label = etiquette || `Démonstration animée : ${exo.nom}`;
  return `<svg class="zn-figure" viewBox="0 0 200 200" width="${taille}" height="${taille}" role="img" aria-label="${label}">${parts.join('')}</svg>`;
}

// Machines : vélo et tapis, animés
export function illustrationMachine(id, { taille = 180, animee = true } = {}) {
  const tourne = (cx, cy, dur) => animee ? `<animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="${dur}s" repeatCount="indefinite"/>` : '';
  if (id === 'zwift') {
    const roue = (cx) => `<circle cx="${cx}" cy="150" r="30" fill="none" stroke="${C.jambeProche}" stroke-width="5"/><g stroke="${C.brasLoin}" stroke-width="2">${tourne(cx, 150, 1.1)}<line x1="${cx}" y1="122" x2="${cx}" y2="178"/><line x1="${cx - 28}" y1="150" x2="${cx + 28}" y2="150"/><line x1="${cx - 20}" y1="130" x2="${cx + 20}" y2="170"/></g>`;
    const pedale = (angle) => [96 + 14 * Math.cos(angle), 150 + 14 * Math.sin(angle)];
    const angles = [0, Math.PI / 2, Math.PI, 1.5 * Math.PI, 2 * Math.PI];
    const hanche = [80, 96];
    const genou = (f) => [(hanche[0] + f[0]) / 2 + 16, (hanche[1] + f[1]) / 2 - 12];
    const pose = (a) => { const f1 = pedale(a), f2 = pedale(a + Math.PI); return { h: [124, 50], s: [112, 66], p: hanche, e1: [128, 84], w1: [146, 96], e2: [124, 86], w2: [142, 98], k1: genou(f1), f1, k2: genou(f2), f2 }; };
    const exo = { nom: 'Vélo', duree: 1.1, poses: angles.map(pose), vue: 'cote',
      decor: `${roue(50)}${roue(152)}<path d="M50 150 L80 104 L140 104 L152 150 M80 104 L96 150 L140 104 M140 104 L146 90" fill="none" stroke="${C.torse}" stroke-width="5" stroke-linejoin="round"/><rect x="70" y="96" width="22" height="6" rx="3" fill="${C.jambeProche}"/>` };
    if (!animee) exo.poses = [exo.poses[0]];
    return silhouette(exo, { taille, animee, etiquette: 'Animation : une personne pédale sur un vélo d\'intérieur' });
  }
  // Tapis de marche inclinée
  const marcheA = v(DEBOUT, { k1: [110, 144], f1: [120, 176], k2: [92, 144], f2: [80, 172], e1: [92, 84], w1: [86, 106], e2: [108, 84], w2: [116, 104] });
  const marcheB = v(DEBOUT, { k2: [110, 144], f2: [120, 176], k1: [92, 144], f1: [80, 172], e2: [92, 84], w2: [86, 106], e1: [108, 84], w1: [116, 104] });
  const bande = `<path d="M20 186 L176 170" stroke="${C.jambeProche}" stroke-width="9" stroke-linecap="round"/><path d="M24 185 L172 170" stroke="${C.brasLoin}" stroke-width="2" stroke-dasharray="6 8">${animee ? '<animate attributeName="stroke-dashoffset" from="0" to="28" dur="0.6s" repeatCount="indefinite"/>' : ''}</path><path d="M170 170 L160 64 L136 64" fill="none" stroke="${C.torse}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  const exo = { nom: 'Tapis', duree: 1.2, vue: 'cote', poses: animee ? [marcheA, marcheB, marcheA] : [marcheA], decor: bande };
  return silhouette(exo, { taille, animee, etiquette: 'Animation : une personne marche sur un tapis incliné' });
}

// ---------- Construction d'une séance ----------
const CIRCUITS = {
  renfo: { titre: 'Renforcement en douceur', exos: ['squat-chaise', 'pompes-table', 'pont-fessier', 'curl', 'bird-dog', 'developpe', 'planche'], effort: 40, repos: 20 },
  cardio: { titre: 'Cardio sans impact', exos: ['jack-doux', 'boxe', 'marche-genoux', 'squat-chaise'], effort: 35, repos: 15 },
  famille: { titre: 'Défi en famille', exos: ['boxe', 'jack-doux', 'marche-genoux', 'pont-fessier', 'squat-chaise', 'planche'], effort: 30, repos: 20 },
  mobilite: { titre: 'Mobilité et dos', exos: ['chat-vache', 'bird-dog', 'pont-fessier', 'planche'], effort: 45, repos: 15 },
};
export const TYPES_SEANCE = [
  { id: 'renfo', label: 'Renfo', desc: 'Muscles et tonus' },
  { id: 'cardio', label: 'Cardio doux', desc: 'Sans saut, sans matériel' },
  { id: 'tapis', label: 'Tapis incliné', desc: 'Marche en côte' },
  { id: 'zwift', label: 'Zwift', desc: 'Vélo, zéro impact' },
  { id: 'mobilite', label: 'Mobilité', desc: 'Dos et souplesse' },
  { id: 'famille', label: 'En famille', desc: 'À faire avec les enfants' },
];
export const DUREES = [5, 10, 15, 20, 30];

function blocsMachine(type, minutes) {
  const etapes = [];
  const total = minutes * 60;
  const ajouter = (duree, titre, detail, intensite) => etapes.push({ kind: 'machine', machine: type, duree, titre, detail, intensite });
  if (type === 'tapis') {
    ajouter(Math.min(180, total * 0.25), 'Échauffement', 'Vitesse 4 km/h · pente 2 %', 'facile');
    let reste = total - etapes[0].duree - Math.min(120, total * 0.15);
    while (reste > 0) {
      const a = Math.min(180, reste); ajouter(a, 'Montée', 'Vitesse 4,5 km/h · pente 8 %', 'soutenu'); reste -= a;
      if (reste <= 0) break;
      const b = Math.min(120, reste); ajouter(b, 'Récupération', 'Vitesse 4 km/h · pente 4 %', 'facile'); reste -= b;
    }
    ajouter(Math.min(120, total * 0.15), 'Retour au calme', 'Vitesse 3,5 km/h · pente 0 %', 'facile');
  } else {
    ajouter(Math.min(180, total * 0.25), 'Échauffement', 'Cadence 85 tr/min · résistance facile', 'facile');
    let reste = total - etapes[0].duree - Math.min(120, total * 0.15);
    while (reste > 0) {
      const a = Math.min(180, reste); ajouter(a, 'Bloc soutenu', 'Tu peux parler en phrases courtes', 'soutenu'); reste -= a;
      if (reste <= 0) break;
      const b = Math.min(120, reste); ajouter(b, 'Récupération', 'Tout en souplesse, cadence 80', 'facile'); reste -= b;
    }
    ajouter(Math.min(120, total * 0.15), 'Retour au calme', 'Très facile, respire', 'facile');
  }
  return etapes.map(e => ({ ...e, duree: Math.round(e.duree) }));
}

export function genererSeance({ type = 'renfo', minutes = 15, aDesHalteres = true } = {}) {
  if (type === 'tapis' || type === 'zwift') {
    return { type, titre: type === 'tapis' ? 'Marche en côte' : 'Vélo en intervalles', minutes, etapes: blocsMachine(type, minutes) };
  }
  const c = CIRCUITS[type] || CIRCUITS.renfo;
  const exos = c.exos.filter(id => aDesHalteres || !EXERCICES_PAR_ID[id].halteres);
  const etapes = [];
  const total = minutes * 60;
  // échauffement
  etapes.push({ kind: 'exo', exo: 'marche-genoux', duree: minutes <= 5 ? 30 : 60, titre: 'Échauffement' });
  if (minutes > 5) etapes.push({ kind: 'exo', exo: 'chat-vache', duree: 40, titre: 'Échauffement' });
  const retour = minutes <= 5 ? 0 : 50;
  let utilise = etapes.reduce((a, e) => a + e.duree, 0) + retour;
  let i = 0;
  while (utilise + c.effort <= total) {
    etapes.push({ kind: 'repos', duree: c.repos });
    etapes.push({ kind: 'exo', exo: exos[i % exos.length], duree: c.effort });
    utilise += c.effort + c.repos;
    i++;
  }
  if (retour) etapes.push({ kind: 'exo', exo: 'chat-vache', duree: retour, titre: 'Retour au calme' });
  return { type, titre: c.titre, minutes, etapes, famille: type === 'famille' };
}
export function dureeSeance(seance) {
  return (seance?.etapes || []).reduce((a, e) => a + (e.duree || 0), 0);
}
