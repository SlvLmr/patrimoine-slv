// Guides des pages — contenu des tutos (bouton 💡 et visites guidées).
// Ton : simple, concret, zéro jargon. Une idée par bulle, phrases courtes.
// `etapes[].cible` : sélecteur CSS de la zone montrée ; s'il est introuvable,
// la bulle s'affiche au centre (le texte reste utile sans la flèche).

export const GUIDES = {
  'suivi-depenses': {
    titre: 'Vie quotidienne',
    accueil: "Ton argent du mois : ce qui entre, ce qui sort, et ce qu'il te reste.",
    cartes: [
      { pic: '👛', titre: 'Les pockets', texte: "Des enveloppes virtuelles (courses, loisirs…). Chaque dépense pioche dedans, tu vois ce qu'il reste." },
      { pic: '➕', titre: 'Ajouter une opération', texte: "Dépense, revenu, virement… Tu choisis le pocket concerné — ou tu répartis sur plusieurs." },
      { pic: '🔔', titre: 'Les plafonds', texte: "Si un pocket déborde, Horizon te prévient — mais ne bloque jamais. C'est ton argent, tu décides." },
      { pic: '🔁', titre: 'Les transferts', texte: "Un transfert entre comptes crée deux lignes (débit et crédit) : rien ne disparaît, tout se suit." },
    ],
    etapes: [
      { cible: '#app-content h2', titre: 'Bienvenue', texte: "Cette page suit ton argent du quotidien, mois par mois." },
      { cible: '[data-pocket], .pocket-card', titre: 'Tes pockets', texte: "Chaque carte est une enveloppe avec son budget. Le solde se met à jour à chaque dépense." },
      { cible: '[data-add-op], #btn-add-operation', titre: 'Ajouter', texte: "Ici tu saisis une dépense ou un revenu en quelques secondes." },
    ],
  },

  'revenus-depenses': {
    titre: 'Flux mensuels',
    accueil: "Tes entrées et sorties qui reviennent chaque mois : salaires, DCA, abonnements.",
    cartes: [
      { pic: '📋', titre: 'La liste du mois', texte: "Tout ce qui doit passer ce mois-ci. Tu coches quand c'est passé sur ton compte." },
      { pic: '📈', titre: 'Les DCA', texte: "Tes investissements automatiques sont là aussi — les cocher alimente tes cumuls." },
      { pic: '🗃️', titre: "L'archive", texte: "Chaque mois terminé est archivé : tu peux revenir voir n'importe quel mois passé." },
    ],
    etapes: [
      { cible: '#app-content h2', titre: 'Les flux du mois', texte: "Ici, tout ce qui entre et sort automatiquement chaque mois." },
      { cible: 'input[type="checkbox"]', titre: 'Cocher', texte: "Une ligne passée en banque ? Coche-la. C'est ton pointage du mois." },
    ],
  },

  contrats: {
    titre: 'Contrats & garanties',
    accueil: "Tes assurances et contrats au même endroit : qui couvre quoi, jusqu'à quand.",
    cartes: [
      { pic: '🛡️', titre: 'Un contrat = une carte', texte: "Assurance habitation, auto, prévoyance… chaque contrat avec son échéance et son coût." },
      { pic: '📅', titre: 'Les échéances', texte: "Tu vois d'un coup d'œil ce qui arrive à renouvellement." },
    ],
    etapes: [],
  },

  sentinelle: {
    titre: 'Sentinelle IA',
    accueil: "Un robot d'investissement virtuel qui s'entraîne sur 20 ans de bourse — pour savoir, chiffres à l'appui, s'il ferait mieux que toi. Il ne passe JAMAIS d'ordre réel.",
    cartes: [
      { pic: '🧭', titre: 'Les Conseils', texte: "L'onglet d'accueil regarde TES vraies lignes : climat du jour, tendance de chaque support, et ce que le moteur ferait (renforcer, alléger, conserver) — en euros. C'est toi qui décides." },
      { pic: '🎛️', titre: 'Les réglages', texte: "Choisis un montant fictif et un profil (Prudent, Équilibré, Dynamique). Tout se recalcule tout seul." },
      { pic: '🚦', titre: 'Le verdict', texte: "Feu vert : le robot bat ta référence. Rouge : il fait moins bien. La phrase en euros dit tout en une ligne." },
      { pic: '📜', titre: 'Le journal', texte: "Chaque achat et chaque vente, expliqué en français simple. Le bouton « Pourquoi ? » détaille les raisons, les prix et la confiance." },
      { pic: '🔴', titre: 'La simulation en direct', texte: "Le vrai test : le robot joue à partir d'aujourd'hui, réglages figés. Au bout de 6 mois, s'il bat ta référence sans chuter plus fort, il devient « candidat au réel » — et c'est toujours toi qui décides." },
      { pic: '💎', titre: 'Le Radar', texte: "Chaque semaine, 5 à 10 entreprises moins connues à fort élan, suivies honnêtement : on affiche aussi celles qui baissent." },
    ],
    etapes: [
      { cible: '[data-sent-tab="pea"]', titre: 'Quatre onglets', texte: "PEA, CTO, Crypto : trois enveloppes simulées séparément, avec leurs vraies règles (frais, impôt). Et le Radar à pépites." },
      { cible: '#sent-reglages', titre: 'Tes réglages', texte: "Montant fictif et profil. Change-les librement : rien n'est réel ici." },
      { cible: '#sent-corps', titre: 'Le verdict et la suite', texte: "Verdict en 3 secondes, graphique face à tes références, journal, ordres du jour simulés et critères de passage en réel." },
    ],
  },
  'performance-live': {
    titre: 'Performance',
    accueil: "Tes placements au cours du jour : ce qu'ils valent vraiment, là, maintenant.",
    cartes: [
      { pic: '💶', titre: 'Les 4 tuiles', texte: "Valeur totale, ce que tu as mis, ce que tu as gagné (ou perdu), et la variation du jour." },
      { pic: '🎚️', titre: 'Le sélecteur', texte: "Ton prénom = toi seul. Famille = tout le monde. Enfants = eux seuls. Ou clique un produit pour le voir seul." },
      { pic: '➕', titre: 'Ajouter une ligne', texte: "Un produit = une ligne, saisie une seule fois : son code ISIN, ta quantité, tes achats datés. Ensuite tout est automatique." },
      { pic: '🔁', titre: 'Chaque mois', texte: "Après un achat : colle la ligne du mois dans la fiche et mets à jour la quantité. 2 minutes." },
      { pic: '📖', titre: 'Le guide détaillé', texte: "Un pas-à-pas complet existe : lien en bas de ce panneau." },
    ],
    etapes: [
      { cible: '#pl-fraicheur', titre: 'Le direct', texte: "Cette pastille verte te dit quand les cours ont été mis à jour. C'est du quasi temps réel." },
      { cible: '#pl-recap-valeur', titre: 'Tes chiffres', texte: "Valeur, investi, gains, aujourd'hui : l'essentiel en 4 tuiles." },
      { cible: '#pl-perf-sel', titre: 'Filtrer', texte: "Clique un nom pour voir sa courbe seule. Les tuiles suivent." },
      { cible: '#pl-chart-perf', titre: 'La courbe', texte: "Trait plein = la valeur. Pointillé = ce que tu as versé. L'écart entre les deux = tes gains." },
      { cible: '[data-add-ligne]', titre: 'Commencer', texte: "Ajoute ta première ligne ici. Le guide détaillé (💡 puis « pas à pas ») t'accompagne." },
    ],
  },

  patrimoine: {
    titre: 'Patrimoine',
    accueil: "Tout ce que tu possèdes, rangé en un organigramme clair.",
    cartes: [
      { pic: '🌳', titre: "L'organigramme", texte: "Ton patrimoine net en haut, puis liquidités, investissements et immobilier en dessous." },
      { pic: '☑️', titre: 'Les coches', texte: "Immobilier, épargne, enfants : tu choisis ce qui compte dans le total. Décoché = visible mais hors total, relié en pointillé." },
      { pic: '📊', titre: 'La barre', texte: "La répartition de ton patrimoine en couleurs : un segment = une famille d'actifs." },
      { pic: '🎯', titre: 'Où ça va', texte: "Plus bas, un curseur projette ta répartition dans le futur, année par année." },
    ],
    etapes: [
      { cible: '#pat-barre', titre: 'La répartition', texte: "Chaque couleur = une famille d'actifs. Les coches au-dessus incluent ou excluent l'immobilier, l'épargne, les enfants." },
      { cible: '#pat-arbre', titre: "L'organigramme", texte: "Ton patrimoine net, et tout ce qui le compose. Pointillé = affiché mais hors total." },
      { cible: '#pat-slider', titre: 'Le curseur', texte: "Fais-le glisser : la projection suit, année par année." },
    ],
  },

  projection: {
    titre: 'Projection',
    accueil: "Où va ton patrimoine dans 5, 10, 30 ans, selon tes versements et tes hypothèses.",
    cartes: [
      { pic: '🔭', titre: 'Les jalons', texte: "Sous le graphe : ton patrimoine estimé à 5, 10, 30 ans. La barre va du scénario le plus bas au plus haut." },
      { pic: '📈', titre: 'Le grand graphe', texte: "Trait plein = ta projection. Zone claire = l'écart entre tes scénarios. Points dorés = les étapes de ton plan. « Par enveloppe » montre le détail." },
      { pic: '📌', titre: 'Ton plan', texte: "On fige ta projection de l'année, puis chaque clôture mensuelle dit si tu es en avance ou en retard." },
      { pic: '🧒', titre: 'Les onglets enfants', texte: "Chaque enfant a sa propre projection, avec ses livrets et ses placements." },
      { pic: '🎯', titre: 'La fin d\'année', texte: "Chaque 31 décembre, tu saisis tes vrais chiffres (valeur + versé) : la projection repart du réel." },
    ],
    etapes: [
      { cible: '.kpi-card', titre: 'Les jalons', texte: "Ton patrimoine estimé dans 5, 10, 30 ans. C'est une simulation, pas une promesse." },
      { cible: 'canvas', titre: 'Le graphe', texte: "Trait plein = ta projection. Zone claire = l'écart entre tes scénarios. Passe dessus pour lire une année." },
      { cible: '.btn-actualiser', titre: 'Le réel', texte: "En fin d'année, clique ici pour saisir tes vrais chiffres. La suite se recalcule depuis la réalité." },
    ],
  },

  compte: {
    titre: 'Mon profil',
    accueil: "Tes infos, ta famille, tes comptes : la base de tout le reste.",
    cartes: [
      { pic: '👤', titre: 'Ton profil', texte: "Prénom, situation, âge : ces infos personnalisent toutes les pages." },
      { pic: '👨‍👧‍👦', titre: 'La famille', texte: "Ajoute tes enfants ici : ils auront leurs livrets, leurs placements, leur projection à eux." },
      { pic: '💾', titre: 'Sauvegarder', texte: "Tout s'enregistre automatiquement à chaque saisie. Le bouton en bas force l'envoi et te le confirme." },
      { pic: '🚀', titre: 'Découvrir Horizon', texte: "Nouveau ici ? Lance la visite complète : chaque page t'est présentée dans l'ordre." },
    ],
    etapes: [
      { cible: '#info-prenom', titre: 'Toi', texte: "Commence par ton prénom et tes infos : elles personnalisent tout l'outil." },
      { cible: '#btn-add-child', titre: 'Tes enfants', texte: "Ajoute-les ici : chacun aura ses livrets et sa propre projection." },
      { cible: '#btn-sauvegarder', titre: 'Serein', texte: "Tout s'enregistre tout seul — ce bouton force l'envoi si tu veux une confirmation." },
    ],
  },

  conseiller: {
    titre: 'Conseiller Horizon',
    accueil: "Un regard d'ensemble sur ta situation, avec des pistes concrètes.",
    cartes: [
      { pic: '🧭', titre: 'Le diagnostic', texte: "Le conseiller lit tes chiffres et met en avant ce qui mérite ton attention." },
      { pic: '💡', titre: 'Des pistes, pas des ordres', texte: "Ce sont des suggestions pour réfléchir — toi seul décides." },
    ],
    etapes: [],
  },

  hypotheses: {
    titre: 'Hypothèses',
    accueil: "Les réglages de ta projection : rendements, inflation, horizon.",
    cartes: [
      { pic: '⚙️', titre: 'Les rendements', texte: "Combien chaque famille de placements rapporte par an, en moyenne. Reste prudent : mieux vaut être surpris en bien." },
      { pic: '📉', titre: "L'inflation", texte: "Elle ronge le pouvoir d'achat. La projection en tient compte." },
    ],
    etapes: [],
  },

  liberte: {
    titre: 'Liberté financière',
    accueil: "À partir de quand tes placements pourraient payer ta vie.",
    cartes: [
      { pic: '🏖️', titre: 'Le principe', texte: "Si tes placements génèrent plus que tes dépenses, tu n'es plus obligé de travailler pour vivre." },
      { pic: '📅', titre: "L'horizon", texte: "La page estime l'année où ça devient possible, selon ton rythme actuel." },
    ],
    etapes: [],
  },

  'simulateur-succession': {
    titre: 'Transmission',
    accueil: "Ce que tu transmets, à qui, et ce que ça coûte en droits.",
    cartes: [
      { pic: '🎁', titre: 'Les abattements', texte: "Chaque parent peut donner 100 000 € par enfant tous les 15 ans, sans impôt. La page t'aide à l'anticiper." },
    ],
    etapes: [],
  },
};

// Simulateurs : une carte unique, meme gabarit
const SIMUS = {
  'simulateur-fire': ['🔥', 'Simulateur FIRE', "Estime quand tes placements pourraient couvrir tes dépenses — l'indépendance financière."],
  'simulateur-credit': ['🏠', 'Simulateur crédit', "Mensualités, coût total, impact d'un remboursement anticipé : ton crédit sous tous les angles."],
  'simulateur-interets': ['🪙', 'Intérêts composés', "Vois comme un versement régulier grossit avec le temps : les intérêts produisent des intérêts."],
  'simulateur-auto': ['🚗', 'Simulateur auto', "Achat, LOA, LLD : compare le vrai coût d'une voiture sur plusieurs années."],
  'simulateur-salaire': ['💼', 'Simulateur salaire', "Du brut au net, et ce que change une augmentation."],
};
for (const [id, [pic, titre, texte]] of Object.entries(SIMUS)) {
  GUIDES[id] = {
    titre,
    accueil: texte,
    cartes: [{ pic, titre: 'À quoi ça sert', texte }, { pic: '🎛️', titre: 'Comment', texte: "Change les curseurs et les montants : tout se recalcule instantanément. Rien n'est enregistré, c'est un bac à sable." }],
    etapes: [],
  };
}

export function guidePour(pageId) { return GUIDES[pageId] || null; }
