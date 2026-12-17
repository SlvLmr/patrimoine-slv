// ============================================================
// ZÉNITH — lecteur de séance guidée (plein écran).
// Minuteur visuel, voix (optionnelle), bips, écran maintenu allumé,
// pause / passer / précédent, célébration et ressenti à la fin.
// ============================================================
import { EXERCICES_PAR_ID, silhouette, illustrationMachine, dureeSeance } from './exercices.js?v=z4';
import { iso, momentDe } from './logique.js?v=z4';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s); };

let _audio = null;
function bip(freq = 880, duree = 0.12) {
  try {
    _audio = _audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = _audio.createOscillator(), g = _audio.createGain();
    o.frequency.value = freq; o.type = 'sine';
    g.gain.setValueAtTime(0.0001, _audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, _audio.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, _audio.currentTime + duree);
    o.connect(g).connect(_audio.destination); o.start(); o.stop(_audio.currentTime + duree + 0.02);
  } catch { /* son indisponible */ }
}
function parler(texte) {
  try {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = 'fr-FR'; u.rate = 1.02;
    const voix = window.speechSynthesis.getVoices().find(v => v.lang?.startsWith('fr'));
    if (voix) u.voice = voix;
    window.speechSynthesis.speak(u);
  } catch { /* voix indisponible */ }
}

function nomEtape(e) {
  if (!e) return '';
  if (e.kind === 'repos') return 'Récupération';
  if (e.kind === 'machine') return e.titre;
  return EXERCICES_PAR_ID[e.exo]?.nom || '';
}

export function lancerSeance(seance, { racine, voix = true, sons = true, animations = true, onFin }) {
  const etapes = seance.etapes;
  const debut = new Date();
  let i = 0, restant = etapes[0].duree, pause = false, dernier = performance.now(), ecoule = 0, astuce = 0, verrou = null, timer = null, termine = false;

  const el = document.createElement('div');
  el.className = 'zn-lecteur';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `Séance : ${seance.titre}`);
  el.tabIndex = -1;
  racine.appendChild(el);

  async function garderEcran() {
    try { if ('wakeLock' in navigator) verrou = await navigator.wakeLock.request('screen'); } catch { /* non supporté */ }
  }
  garderEcran();
  const surVisibilite = () => { if (document.visibilityState === 'visible' && !termine) garderEcran(); };
  document.addEventListener('visibilitychange', surVisibilite);

  function annoncer() {
    const e = etapes[i];
    if (!voix) return;
    if (e.kind === 'repos') {
      const suiv = etapes[i + 1];
      parler(`Récupère. Ensuite : ${nomEtape(suiv)}.`);
    } else if (e.kind === 'machine') {
      parler(`${e.titre}. ${e.detail}.`);
    } else {
      parler(`${nomEtape(e)}. ${fmt(e.duree)} secondes.`);
    }
  }

  function vueEtape() {
    const e = etapes[i];
    const suiv = etapes[i + 1];
    const exo = e.kind === 'exo' ? EXERCICES_PAR_ID[e.exo] : null;
    const total = etapes.length;
    const segments = etapes.map((x, k) => `<span class="zn-seg ${k < i ? 'fait' : k === i ? 'encours' : ''} ${x.kind === 'repos' ? 'repos' : ''}"></span>`).join('');
    let visuel = '', titre = '', sousTitre = '', consigne = '';
    if (e.kind === 'repos') {
      const prochain = suiv?.kind === 'exo' ? EXERCICES_PAR_ID[suiv.exo] : null;
      titre = 'Récupère';
      sousTitre = prochain ? `Ensuite : ${prochain.nom}` : 'Respire profondément';
      visuel = prochain ? `<div class="zn-lecteur-apercu">${silhouette(prochain, { taille: 220, animee: animations })}</div>` : '';
      consigne = prochain ? prochain.consignes[0] : 'Bois une gorgée d\'eau.';
    } else if (e.kind === 'machine') {
      titre = e.titre;
      sousTitre = e.detail;
      visuel = illustrationMachine(e.machine, { taille: 260, animee: animations });
      consigne = e.intensite === 'soutenu' ? 'Effort soutenu : tu peux encore parler en phrases courtes.' : 'Effort facile : respiration tranquille.';
    } else {
      titre = exo.nom;
      sousTitre = e.titre ? `${e.titre} · ${exo.zone}` : exo.zone;
      visuel = silhouette(exo, { taille: 260, animee: animations });
      consigne = exo.consignes[astuce % exo.consignes.length];
    }
    el.innerHTML = `
      <div class="zn-lecteur-haut">
        <button type="button" class="zn-btn-icone" data-l="stop" aria-label="Arrêter la séance"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <div class="zn-lecteur-titre">${esc(seance.titre)} <span>· étape ${i + 1}/${total}</span></div>
        <div class="zn-segments" aria-hidden="true">${segments}</div>
      </div>
      <div class="zn-lecteur-corps ${e.kind === 'repos' ? 'est-repos' : ''}">
        <div class="zn-lecteur-visuel">${visuel}</div>
        <div class="zn-lecteur-infos">
          <h2>${esc(titre)}</h2>
          <p class="zn-lecteur-sous">${esc(sousTitre)}</p>
          <div class="zn-anneau-grand" aria-live="off">
            <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="fond"/><circle cx="60" cy="60" r="52" class="plein" id="zn-anneau" stroke-dasharray="326.7" stroke-dashoffset="0" transform="rotate(-90 60 60)"/></svg>
            <div class="zn-compte" id="zn-compte">${fmt(restant)}</div>
          </div>
          <p class="zn-lecteur-consigne" id="zn-consigne">${esc(consigne)}</p>
          ${exo ? `<p class="zn-lecteur-resp">${esc(exo.respiration)}</p>` : ''}
          ${suiv && e.kind !== 'repos' ? `<p class="zn-lecteur-suivant">Ensuite : <strong>${esc(nomEtape(suiv))}</strong></p>` : ''}
        </div>
      </div>
      <div class="zn-lecteur-bas">
        <button type="button" class="zn-btn zn-btn-clair" data-l="prec" ${i === 0 ? 'disabled' : ''}>Précédent</button>
        <button type="button" class="zn-btn zn-btn-grand" data-l="pause" aria-pressed="${pause}">${pause ? 'Reprendre' : 'Pause'}</button>
        <button type="button" class="zn-btn zn-btn-clair" data-l="suiv">Passer</button>
      </div>
      <div class="zn-sr" aria-live="polite" id="zn-annonce">${esc(titre)}</div>`;
    majCompte();
  }

  function majCompte() {
    const e = etapes[i];
    const c = el.querySelector('#zn-compte');
    const a = el.querySelector('#zn-anneau');
    if (c) c.textContent = fmt(restant);
    if (a) a.setAttribute('stroke-dashoffset', String(326.7 * (1 - restant / e.duree)));
  }

  function aller(k) {
    if (k >= etapes.length) return finir();
    i = Math.max(0, k);
    restant = etapes[i].duree;
    astuce = 0;
    vueEtape();
    annoncer();
    if (sons) bip(1320, 0.18);
  }

  function tic() {
    const maintenant = performance.now();
    const dt = (maintenant - dernier) / 1000;
    dernier = maintenant;
    if (pause || termine) return;
    ecoule += dt;
    const avant = restant;
    restant -= dt;
    if (sons && Math.ceil(avant) !== Math.ceil(restant) && Math.ceil(restant) <= 3 && Math.ceil(restant) >= 1) bip(880);
    // consignes qui tournent toutes les 6 s
    const e = etapes[i];
    if (e.kind === 'exo' && Math.floor((e.duree - restant) / 6) !== astuce) {
      astuce = Math.floor((e.duree - restant) / 6);
      const exo = EXERCICES_PAR_ID[e.exo];
      const p = el.querySelector('#zn-consigne');
      if (p && exo) p.textContent = exo.consignes[astuce % exo.consignes.length];
    }
    if (restant <= 0) aller(i + 1); else majCompte();
  }

  function finir() {
    termine = true;
    clearInterval(timer);
    if (voix) parler('Séance terminée. Bravo !');
    if (sons) { bip(988, 0.15); setTimeout(() => bip(1319, 0.3), 160); }
    const minutes = Math.max(1, Math.round(ecoule / 60));
    const confettis = animations ? Array.from({ length: 36 }, (_, k) => `<i style="--x:${(k * 37) % 100}%;--d:${(k % 7) * 0.12}s;--c:${['#2F5D50', '#C2703F', '#F2C9A8', '#9DBBAD'][k % 4]}"></i>`).join('') : '';
    el.innerHTML = `
      <div class="zn-confettis" aria-hidden="true">${confettis}</div>
      <div class="zn-fin">
        <svg width="84" height="84" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l3 6 6 1-4.5 4.5L18 20l-6-3-6 3 1.5-6.5L3 9l6-1z"/></svg>
        <h2>Séance terminée !</h2>
        <p>${minutes} minute${minutes > 1 ? 's' : ''} pour toi. C'est exactement comme ça qu'on avance.</p>
        <fieldset class="zn-ressenti"><legend>Comment tu te sens ?</legend>
          <button type="button" class="zn-chip" data-r="1">Fatigué</button>
          <button type="button" class="zn-chip" data-r="2">Bien</button>
          <button type="button" class="zn-chip" data-r="3">En forme</button>
        </fieldset>
        <div class="zn-fin-actions">
          <button type="button" class="zn-btn zn-btn-grand" data-l="enregistrer">Enregistrer ma séance</button>
          <button type="button" class="zn-btn zn-btn-clair" data-l="fermer">Fermer sans enregistrer</button>
        </div>
      </div>`;
    el.focus();
  }

  let ressenti = 0;
  function fermer() {
    termine = true;
    clearInterval(timer);
    try { window.speechSynthesis?.cancel(); } catch { /* */ }
    try { verrou?.release(); } catch { /* */ }
    document.removeEventListener('visibilitychange', surVisibilite);
    el.removeEventListener('keydown', clavier);
    const parent = el.parentElement;
    el.remove();
    if (parent?.classList.contains('zn-lecteur-racine')) parent.remove();
  }
  function clavier(ev) {
    if (termine) { if (ev.key === 'Escape') fermer(); return; }
    if (ev.key === ' ') { ev.preventDefault(); basculerPause(); }
    else if (ev.key === 'ArrowRight') aller(i + 1);
    else if (ev.key === 'ArrowLeft') aller(i - 1);
    else if (ev.key === 'Escape') demanderStop();
  }
  function basculerPause() {
    pause = !pause;
    const b = el.querySelector('[data-l="pause"]');
    if (b) { b.textContent = pause ? 'Reprendre' : 'Pause'; b.setAttribute('aria-pressed', String(pause)); }
    el.querySelectorAll('svg.zn-figure').forEach(s => { try { pause ? s.pauseAnimations() : s.unpauseAnimations(); } catch { /* */ } });
    if (voix && pause) parler('Pause.');
  }
  function demanderStop() {
    if (ecoule < 60 || window.confirm('Arrêter la séance ? Ce que tu as fait est déjà enregistrable.')) {
      if (ecoule >= 60) finir(); else fermer();
    }
  }
  el.addEventListener('keydown', clavier);
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-l],[data-r]');
    if (!b) return;
    if (b.dataset.r) {
      ressenti = Number(b.dataset.r);
      el.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      return;
    }
    const a = b.dataset.l;
    if (a === 'pause') basculerPause();
    else if (a === 'suiv') aller(i + 1);
    else if (a === 'prec') aller(i - 1);
    else if (a === 'stop') demanderStop();
    else if (a === 'fermer') fermer();
    else if (a === 'enregistrer') {
      onFin?.({ id: `s${Date.now()}`, date: iso(debut), heure: debut.getHours(), moment: momentDe(debut.getHours()), duree: Math.round(ecoule), prevue: dureeSeance(seance), type: seance.type, titre: seance.titre, ressenti, famille: !!seance.famille });
      fermer();
    }
  });

  vueEtape();
  el.focus();
  annoncer();
  timer = setInterval(tic, 200);
  return { fermer };
}
