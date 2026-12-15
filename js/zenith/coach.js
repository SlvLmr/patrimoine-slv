// ============================================================
// ZÉNITH — coach : astuce du jour et message adapté à la situation.
// Ton : doux par défaut, plus ferme quand tu décroches. Conseils de bien-être,
// pas des avis médicaux.
// ============================================================
import { ecartJours } from './logique.js?v=z2';

export const ASTUCES = [
  { theme: 'Sommeil', texte: 'Ce soir, pose le téléphone hors de la chambre 30 minutes avant de dormir. Un vrai réveil coûte moins de 10 €.' },
  { theme: 'Sommeil', texte: 'Réveillé à 4 h ? Ne regarde pas l\'heure ni l\'écran. Respire en 4-7-8 : inspire 4 s, retiens 7 s, souffle 8 s, cinq fois.' },
  { theme: 'Sommeil', texte: 'Même heure de lever, même le week-end (à une heure près) : c\'est le réglage le plus efficace pour l\'horloge interne.' },
  { theme: 'Sommeil', texte: 'Pas de café après 14 h : la caféine reste active 6 à 8 heures.' },
  { theme: 'Sommeil', texte: 'Chambre fraîche (17-19 °C) et noire : le corps s\'endort plus vite quand il refroidit.' },
  { theme: 'Écrans', texte: 'Le matin, 10 minutes sans écran au réveil : lumière du jour, un verre d\'eau, puis le téléphone.' },
  { theme: 'Écrans', texte: 'Active le mode « Ne pas déranger » automatique de 22 h à 7 h. Tes nuits te diront merci.' },
  { theme: 'Stress', texte: 'Charge mentale : vide ta tête sur papier en 3 minutes, puis entoure les 3 choses vraiment importantes aujourd\'hui.' },
  { theme: 'Stress', texte: 'Entre le travail et la maison, prends 2 minutes dans la voiture ou dans l\'escalier : 6 respirations lentes. Un vrai sas.' },
  { theme: 'Stress', texte: 'Une marche de 10 minutes après le repas fait baisser le stress et la glycémie. Double gain.' },
  { theme: 'Motivation', texte: 'Règle des 2 minutes : promets-toi juste de monter sur le vélo 2 minutes. Le plus dur, c\'est de commencer.' },
  { theme: 'Motivation', texte: 'Prépare ta tenue de sport la veille, bien en vue. La décision est déjà prise quand tu la vois.' },
  { theme: 'Motivation', texte: 'Ne rate jamais deux fois de suite. Une séance manquée, c\'est la vie. Deux, ça devient une habitude.' },
  { theme: 'Confiance', texte: 'Note ce soir une chose que tu as bien faite aujourd\'hui, même petite. La confiance se construit sur des preuves.' },
  { theme: 'Confiance', texte: 'Compare-toi à toi d\'il y a un mois, jamais aux autres. Regarde ta courbe : elle raconte ton histoire.' },
  { theme: 'Confiance', texte: 'Tiens-toi droit 2 minutes, épaules ouvertes, avant un moment important. Le corps influence la tête.' },
  { theme: 'Humeur', texte: 'Lumière du jour dans la première heure : 15 minutes dehors règlent l\'humeur et le sommeil du soir.' },
  { theme: 'Humeur', texte: 'Appelle ou écris à quelqu\'un que tu apprécies aujourd\'hui. Le lien social est un des meilleurs antidépresseurs naturels.' },
  { theme: 'Temps pour soi', texte: 'Bloque un créneau rien qu\'à toi cette semaine, comme un rendez-vous. Lecture, balade, musique : non négociable.' },
  { theme: 'Alimentation', texte: 'Commence le repas par les légumes : tu manges naturellement moins du reste, sans compter.' },
  { theme: 'Alimentation', texte: 'Un grand verre d\'eau avant chaque repas : simple et efficace pour la satiété.' },
  { theme: 'Alimentation', texte: 'Semaine avec les enfants : sers-toi en premier une assiette « à ta mesure », avant de servir la tablée.' },
];

export function astuceDuJour(jourIso) {
  const n = Math.abs(ecartJours('2026-01-01', jourIso));
  return ASTUCES[n % ASTUCES.length];
}

// Message du coach selon la situation (doux par défaut, plus ferme si décrochage)
export function messageCoach({ heure, avec, nbSeancesSemaine, objectifSemaine, joursDepuisSeance, joursDepuisPesee, bilan, jourSemaine }) {
  if (joursDepuisSeance != null && joursDepuisSeance >= 6) {
    return { ton: 'ferme', titre: 'On ne lâche pas', texte: `${joursDepuisSeance} jours sans séance. Pas de culpabilité, mais pas d'excuse non plus : 5 minutes aujourd'hui, c'est tout ce que je te demande.` };
  }
  if (jourSemaine >= 4 && nbSeancesSemaine < objectifSemaine - 1) {
    return { ton: 'ferme', titre: 'La semaine file', texte: `${nbSeancesSemaine} séance${nbSeancesSemaine > 1 ? 's' : ''} sur ${objectifSemaine}. Il reste quelques jours : une séance courte ce soir et c'est rattrapable.` };
  }
  if (joursDepuisPesee != null && joursDepuisPesee >= 7) {
    return { ton: 'doux', titre: 'Petite pesée ?', texte: 'Une semaine sans pesée. Le matin, à jeun, après les toilettes : 5 secondes pour garder le cap.' };
  }
  if (bilan?.ecartJours != null && bilan.ecartJours > 0) {
    return { ton: 'doux', titre: 'Tu es en avance', texte: `À ce rythme, tu atteins ton objectif ${bilan.ecartJours} jours avant la date prévue. Continue exactement comme ça.` };
  }
  if (nbSeancesSemaine >= objectifSemaine) {
    return { ton: 'doux', titre: 'Objectif de la semaine atteint', texte: 'Bravo. Tout ce qui vient en plus est du bonus : une marche, une séance mobilité, ou du repos bien mérité.' };
  }
  if (heure >= 21) {
    return { ton: 'doux', titre: 'Cap sur la nuit', texte: 'Il est tard : écrans en mode nuit, lumière douce. Ton sommeil prépare la séance de demain.' };
  }
  if (avec) {
    return { ton: 'doux', titre: 'Semaine avec les enfants', texte: 'Séances courtes et défis en famille : ça compte autant. 15 minutes, et ils peuvent participer.' };
  }
  return { ton: 'doux', titre: 'Semaine pour toi', texte: 'C\'est le moment de poser de belles séances. Choisis ton créneau et tiens-le comme un rendez-vous.' };
}
