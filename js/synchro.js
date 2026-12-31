// Horizon — moteur de synchronisation entre appareils.
// Règle unique : on n'écrit JAMAIS dans le cloud sans avoir intégré ce qui s'y
// trouve. Chaque écriture annonce la version sur laquelle elle s'appuie ; si le
// cloud a bougé entre-temps, elle est refusée et on recommence après réunion.
// Un appareil resté des jours en veille ne peut donc plus rien écraser.
//
// Le moteur ne connaît ni Firebase ni l'écran : tout passe par « io », ce qui
// permet de le tester en simulant plusieurs appareils (tests/synchro.test.mjs).
//   io.lire(pid)            → { id, etat, quand, lignee } | null (absent) ; lève une erreur si
//                             illisible. lignee = identifiants des versions dont elle descend
//                             (absente si elle vient d'un onglet resté sur une ancienne Horizon)
//   io.nouvelId()           → identifiant de la prochaine écriture
//   io.ecrire(pid, json, attendu, id) → {} | { conflit: true } ; attendu = id lu, ou null
//   io.base(pid) / io.poserBase(pid, { id, etat })   dernier état commun connu
//   io.attentes(pid)        → [{ id, etat }]  envois dont on ne connaît pas encore la réponse
//   io.poserAttente(pid, {id, etat}) (promesse) / io.lever(pid, ids)
//   io.preparer(pid)        charge les repères en mémoire (promesse)
//   io.videVoulu(pid)       vrai si la personne vient d'effacer elle-même ses données
//   io.local(pid)           → état de cet appareil, ou null
//   io.appliquer(pid, etat, comment)  remplace l'état local (après photographie)
//   io.occupe()             vrai si une saisie est ouverte : on n'y touche pas
import { reunir, egal } from './fusion.js?v=20261231d';

const net = (x) => JSON.parse(JSON.stringify(x));
const nb = (l) => (Array.isArray(l) ? l.length : 0);

/** Un état sans aucun contenu : appareil neuf, ou stockage vidé. Il ne vaut jamais une suppression. */
export function vide(e) {
  return !e || !(nb(e.suiviDepenses) || nb(e.suiviRevenus) || nb(e.archiveDepenses) || nb(e.revenus) || nb(e.depenses)
    || nb(e.actifs?.placements) || nb(e.actifs?.epargne) || nb(e.actifs?.immobilier) || nb(e.depensesMensuellesCIC)
    || nb(e.perfLive?.lignes) || nb(e.surplusAnnuel) || (e.userInfo?.prenom || '').trim());
}

export function creerSynchro(io) {
  const enCours = new Map(), encore = new Set();
  // L'envoi est noté AVANT de partir : si la réponse se perd (réseau, app fermée), on
  // reconnaît notre travail à la lecture suivante, même si un autre a écrit par-dessus
  async function ecrire(pid, local, attendu) {
    const id = io.nouvelId();
    await io.poserAttente(pid, { id, etat: local });
    const r = await io.ecrire(pid, JSON.stringify(local), attendu, id);
    if (r.conflit) return false; // on garde la trace : l'envoi a pu arriver malgré tout
    io.poserBase(pid, { id, etat: local });
    io.lever(pid, io.attentes(pid).map(a => a.id)); // tout ce qui précède est dépassé
    return true;
  }

  async function passer(pid) {
    let recu = false;
    await io.preparer(pid);
    const neuf = (e) => vide(e) && !io.videVoulu(pid);
    // Chemin court : rien en suspens et une saisie à envoyer. L'écriture vérifie
    // elle-même que le cloud est bien celui qu'on connaît ; sinon on le relit.
    {
      const base = io.base(pid), brut = io.local(pid);
      if (base && brut && !io.attentes(pid).length) {
        const local = net(brut);
        encore.delete(pid);
        if (!neuf(local) && !egal(local, base.etat) && await ecrire(pid, local, base.id) && !encore.has(pid)) return 'envoye';
      }
    }
    for (let essai = 0; essai < 12; essai++) {
      const d = await io.lire(pid);
      // À partir d'ici et jusqu'au prochain « await », rien ne peut s'intercaler
      encore.delete(pid);
      // Un envoi dont la réponse s'était perdue est-il arrivé ? Le plus récent fait repère
      const attentes = io.attentes(pid);
      let douteux = false;
      if (attentes.length && d) {
        const suite = [d.id, ...(d.lignee || [])], arrive = suite.map(id => attentes.find(a => a.id === id)).find(Boolean);
        if (arrive) { io.poserBase(pid, arrive); io.lever(pid, attentes.slice(0, attentes.indexOf(arrive) + 1).map(a => a.id)); }
        else douteux = !!d.lignee && !d.lignee.includes(io.base(pid)?.id); // impossible à savoir
      }
      const base = io.base(pid), brut = io.local(pid), local = brut ? net(brut) : null;

      if (!d) {
        if (neuf(local)) return recu ? 'recu' : 'rien';
        if (!await ecrire(pid, local, null)) continue;
        return 'envoye';
      }

      if (base && d.id === base.id && !neuf(local)) {
        if (egal(local, base.etat)) return recu ? 'recu' : 'rien';
        if (!await ecrire(pid, local, d.id)) continue;
        if (encore.has(pid)) continue; // une saisie est arrivée pendant l'envoi
        return recu ? 'reuni' : 'envoye';
      }

      if (io.occupe()) return 'reporte';
      const distant = net(d.etat);
      const descend = base && d.lignee?.includes(base.id);
      if (neuf(local) || (descend && egal(local, base.etat)) || egal(local, distant)) {
        if (!egal(local, distant)) { io.appliquer(pid, distant, 'recu', d); recu = true; }
        io.poserBase(pid, { id: d.id, etat: distant });
        return recu ? 'recu' : 'rien';
      }
      if (base && !d.lignee) {
        // Écrit par un onglet resté sur une ancienne version, qui envoie sans regarder :
        // ce qui lui manque n'est pas une suppression. On garde tout, des deux côtés.
        const tout = reunir({}, local, distant, { localRecent: true });
        if (!egal(tout, local)) { io.appliquer(pid, tout, 'reuni', d); recu = true; }
        io.poserBase(pid, { id: d.id, etat: distant });
        continue;
      }
      if (!base || douteux) {
        // Aucun repère commun (première ouverture depuis cette version) : impossible de
        // savoir ce qui manque de ce qui a été supprimé. Le cloud fait foi, et l'état
        // d'ici est photographié avant : il reste récupérable.
        io.appliquer(pid, distant, 'remplace', d);
        io.poserBase(pid, { id: d.id, etat: distant });
        return 'recu';
      }
      // Les deux ont changé : on réunit, puis la boucle envoie le résultat
      io.appliquer(pid, reunir(base.etat, local, distant, { localRecent: io.plusRecent(pid, d) }), 'reuni', d);
      io.poserBase(pid, { id: d.id, etat: distant });
      recu = true;
    }
    throw new Error('synchronisation : trop de versions concurrentes');
  }

  /** Une seule passe à la fois par profil ; une demande pendant une passe en relance une autre. */
  function lancer(pid) {
    if (enCours.has(pid)) { encore.add(pid); return enCours.get(pid).then(() => (encore.has(pid) ? lancer(pid) : 'rien')); }
    const p = passer(pid).finally(() => enCours.delete(pid));
    enCours.set(pid, p);
    return p;
  }

  return { lancer, signaler: (pid) => encore.add(pid), actif: (pid) => enCours.has(pid) };
}
