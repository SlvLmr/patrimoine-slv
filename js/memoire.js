// Horizon — la petite mémoire du navigateur (localStorage, environ 5 Mo pour TOUT
// le site) est réservée aux données de la personne. Ce qui peut se retélécharger
// lui cède la place dès qu'elle manque.
const RETELECHARGEABLE = [
  (k) => k.startsWith('patrimoine-slv-sent-'),                                            // cours de Sentinelle (anciens builds)
  (k) => /^patrimoine-slv-(histo|series|news)$/.test(k),                                  // historiques et actualités de Performance
  (k) => k === 'patrimoine-slv-journal',                                                  // journal technique
];
const cles = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
const manqueDePlace = (e) => e?.name === 'QuotaExceededError' || e?.code === 22 || e?.code === 1014 || /quota/i.test(e?.message || '');

function vider(est) {
  const l = cles().filter(est);
  l.forEach(k => localStorage.removeItem(k));
  return l.length > 0;
}

/** Enregistre ; libère de la place si besoin. false si c'est vraiment impossible. */
export function poser(cle, valeur) {
  try { localStorage.setItem(cle, valeur); return true; } catch (e) { if (!manqueDePlace(e)) return false; }
  for (const est of RETELECHARGEABLE) {
    if (cle === 'patrimoine-slv-journal' || !vider(est)) continue;
    try { localStorage.setItem(cle, valeur); return true; } catch (e) { /* étape suivante */ }
  }
  return false;
}

/** Plusieurs clés qui vont ensemble : toutes, ou aucune. */
export function poserEnsemble(paires) {
  const avant = paires.map(([k]) => localStorage.getItem(k));
  for (let i = 0; i < paires.length; i++) {
    if (poser(...paires[i])) continue;
    for (let j = 0; j < i; j++) { if (avant[j] === null) localStorage.removeItem(paires[j][0]); else { localStorage.removeItem(paires[j][0]); poser(paires[j][0], avant[j]); } }
    return false;
  }
  return true;
}

/** Ménage d'ouverture : les cours de Sentinelle n'ont plus rien à faire ici. */
export function menage() { try { return vider(RETELECHARGEABLE[0]); } catch (e) { return false; } }

/** Occupation, en caractères : total, part d'Horizon, plus grosses clés. */
export function occupation() {
  try {
    const l = cles().map(k => [k, k.length + (localStorage.getItem(k) || '').length]).sort((a, b) => b[1] - a[1]);
    const somme = (x) => x.reduce((s, [, n]) => s + n, 0);
    return { total: somme(l), horizon: somme(l.filter(([k]) => /^(patrimoine-slv|zenith|sidebar)/.test(k))), max: 5.2e6, grosses: l.slice(0, 5) };
  } catch (e) { return null; }
}
