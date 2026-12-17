// Tests de Zénith : logique (garde, poids, menus, séances) et étanchéité avec Horizon.
// Lancer : node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from '../js/zenith/logique.js';
import { RECETTES, RECETTES_PAR_ID } from '../js/zenith/recettes.js';
import { EXERCICES, genererSeance, dureeSeance, silhouette, illustrationMachine } from '../js/zenith/exercices.js';
import { astuceDuJour, messageCoach } from '../js/zenith/coach.js';

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const GARDE = { ref: '2026-12-13', heure: 18, avecAuRef: true, exceptions: [] }; // dimanche 13/12 à 18 h : les enfants arrivent
const t = (j, h) => L.depuisIso(j, h);

// ---------- Garde ----------
test('garde : alternance une semaine sur deux, bascule le dimanche à 18 h', () => {
  assert.equal(L.avecEnfants(GARDE, t('2026-12-13', 17)), false);
  assert.equal(L.avecEnfants(GARDE, t('2026-12-13', 19)), true);
  assert.equal(L.avecEnfants(GARDE, t('2026-12-16', 12)), true);
  assert.equal(L.avecEnfants(GARDE, t('2026-12-20', 17)), true);
  assert.equal(L.avecEnfants(GARDE, t('2026-12-20', 19)), false);
  assert.equal(L.avecEnfants(GARDE, t('2026-12-27', 19)), true);
  assert.equal(L.avecEnfants(GARDE, t('2027-03-01', 12)), L.avecEnfants(GARDE, t('2027-03-15', 12)));
});
test('garde : les exceptions priment', () => {
  const g = { ...GARDE, exceptions: [{ du: '2026-12-21', au: '2026-12-27', avec: true }] };
  assert.equal(L.avecEnfants(g, t('2026-12-22', 12)), true);
  assert.equal(L.avecEnfants(GARDE, t('2026-12-22', 12)), false);
});
test('garde : référence calculée depuis « les enfants sont avec moi »', () => {
  const g = L.referenceGarde(new Date(2026, 11, 15, 10), 0, 18, true);
  assert.equal(g.ref, '2026-12-13');
  assert.equal(L.avecEnfants(g, new Date(2026, 11, 15, 10)), true);
  const g2 = L.referenceGarde(new Date(2026, 11, 13, 17), 0, 18, false); // dimanche avant la bascule
  assert.equal(g2.ref, '2026-12-06');
  assert.equal(L.avecEnfants(g2, new Date(2026, 11, 13, 17)), false);
});
test('garde : prochaine bascule', () => {
  const b = L.prochaineBascule(GARDE, t('2026-12-15', 12));
  assert.equal(b.jour, '2026-12-20');
  assert.equal(b.avecApres, false);
  assert.equal(b.joursRestants, 5);
});

// ---------- Poids ----------
const pesees = [];
for (let i = 0; i < 28; i++) pesees.push({ date: L.ajouterJours('2026-11-01', i), kg: 92 - i * 0.1 + (i % 3 === 0 ? 0.4 : 0) });
test('poids : moyenne lissée sur 7 jours', () => {
  const v = L.poidsLisse(pesees, '2026-11-07');
  const attendu = pesees.slice(0, 7).reduce((a, p) => a + p.kg, 0) / 7;
  assert.ok(Math.abs(v - attendu) < 1e-9);
  assert.equal(L.poidsLisse(pesees, '2026-10-01'), null);
});
test('poids : tendance, projection et rythme nécessaire', () => {
  const profil = { objectif: { depart: 92, cible: 76, date: '2027-06-15' } };
  const b = L.bilanPoids(profil, pesees, '2026-11-28');
  assert.ok(b.pente < -0.08 && b.pente > -0.12, `pente ${b.pente}`);
  assert.ok(b.perdu > 2 && b.perdu < 3);
  assert.ok(b.projection > '2026-11-28');
  assert.ok(b.rythmeNecessaire > 0.4 && b.rythmeNecessaire < 0.8);
  assert.ok(b.pourcent > 0 && b.pourcent < 0.2);
});
test('poids : paliers', () => {
  const p = L.paliersAtteints(5.2);
  assert.deepEqual(p.filter(x => x.atteint).map(x => x.kg), [1, 2, 5]);
});

// ---------- Menus ----------
const PREFS = { aime: [], aimePas: [], ingredientsEvites: [], materiel: ['four', 'airfryer', 'micro-ondes'], objectif: 'perte', sante: ['proteines'], enfantsValides: [], nbEnfants: 2 };
test('menus : semaine complète, adaptée à la garde, sans doublon', () => {
  const s = L.genererSemaine(RECETTES, PREFS, GARDE, '2026-12-14', { graine: 42 });
  assert.equal(s.jours.length, 7);
  const ids = [];
  for (const j of s.jours) {
    for (const m of ['midi', 'soir']) {
      const r = RECETTES_PAR_ID[j[m].id];
      assert.ok(r, `${j.date} ${m} vide`);
      assert.ok(r.types.includes(L.typeCreneau(j.date, m, L.avecCreneau(j, m))), `${r.id} pas adapté à ${j.date} ${m}`);
      ids.push(r.id);
    }
  }
  // la semaine du 14/12 est avec les enfants jusqu'au dimanche 18 h
  assert.equal(s.jours[0].avec, true);
  assert.equal(s.jours[6].avec, false);
  assert.equal(s.jours[6].avecMidi, true); // dimanche midi : encore là
  assert.ok(RECETTES_PAR_ID[s.jours[6].midi.id].types.includes('famille'));
  const soirsFamille = s.jours.filter(j => j.avec).map(j => RECETTES_PAR_ID[j.soir.id]);
  assert.ok(soirsFamille.every(r => r.types.includes('famille')));
  // très peu de doublons (seulement si les candidats manquent)
  assert.ok(new Set(ids).size >= ids.length - 2, `trop de doublons : ${ids.join(',')}`);
});
test('menus : matériel, plats écartés, ingrédients évités', () => {
  const prefs = { ...PREFS, materiel: [], aimePas: ['bolo-lentilles'], ingredientsEvites: ['saumon'] };
  for (let g = 1; g < 15; g++) {
    const s = L.genererSemaine(RECETTES, prefs, GARDE, '2026-12-14', { graine: g });
    for (const j of s.jours) for (const m of ['midi', 'soir']) {
      const r = RECETTES_PAR_ID[j[m].id];
      if (!r) continue;
      assert.equal(r.materiel.length, 0, `${r.id} demande du matériel`);
      assert.notEqual(r.id, 'bolo-lentilles');
      assert.ok(!r.ingredients.some(([n]) => n.toLowerCase().includes('saumon')));
    }
  }
});
test('menus : les plats validés par les enfants sortent plus souvent', () => {
  const prefs = { ...PREFS, enfantsValides: ['tacos-maison'] };
  let avec = 0, sans = 0;
  for (let g = 1; g <= 60; g++) {
    if (L.genererSemaine(RECETTES, prefs, GARDE, '2026-12-14', { graine: g }).jours.some(j => j.soir.id === 'tacos-maison' || j.midi.id === 'tacos-maison')) avec++;
    if (L.genererSemaine(RECETTES, PREFS, GARDE, '2026-12-14', { graine: g }).jours.some(j => j.soir.id === 'tacos-maison' || j.midi.id === 'tacos-maison')) sans++;
  }
  assert.ok(avec > sans, `${avec} vs ${sans}`);
});
test('menus : un repas épinglé est conservé', () => {
  const s1 = L.genererSemaine(RECETTES, PREFS, GARDE, '2026-12-14', { graine: 1 });
  s1.jours[2].soir = { id: 'pizza-maison', verrou: true };
  const s2 = L.genererSemaine(RECETTES, PREFS, GARDE, '2026-12-14', { graine: 99, existant: s1 });
  assert.equal(s2.jours[2].soir.id, 'pizza-maison');
  assert.equal(s2.jours[2].soir.verrou, true);
});
test('menus : alternatives différentes du plat actuel', () => {
  const alts = L.alternatives(RECETTES, PREFS, { jour: '2026-12-15', moment: 'soir', avec: true, actuel: 'pizza-maison' });
  assert.equal(alts.length, 3);
  assert.ok(!alts.includes('pizza-maison'));
});
test('courses : quantités cumulées avec les portions enfants', () => {
  const semaine = { jours: [
    { date: '2026-12-15', avec: true, midi: { id: 'restes' }, soir: { id: 'bolo-lentilles' } },
    { date: '2026-12-22', avec: false, midi: { id: 'restes' }, soir: { id: 'bolo-lentilles' } },
  ] };
  const liste = L.listeCourses(semaine, RECETTES_PAR_ID, 2);
  const spaghetti = liste.flatMap(r => r.articles).find(a => a.nom === 'Spaghetti');
  // 80 g × (1 + 2 × 0,75) + 80 g × 1 = 280 g, arrondi à 300 g
  assert.equal(spaghetti.qte, 300);
  const oignon = liste.flatMap(r => r.articles).find(a => a.nom === 'Oignon');
  assert.ok(Number.isInteger(oignon.qte));
  assert.equal(L.formatQte(1550, 'g'), '1,6 kg');
  assert.equal(L.formatQte(3, 'tranche'), '3 tranches');
  assert.equal(liste[0].rayon, 'Fruits et légumes');
});

// ---------- Sport ----------
test('séances : durée respectée et matériel pris en compte', () => {
  for (const type of ['renfo', 'cardio', 'famille', 'mobilite', 'tapis', 'zwift']) {
    for (const minutes of [5, 10, 15, 20, 30]) {
      const s = genererSeance({ type, minutes, aDesHalteres: false });
      const d = dureeSeance(s);
      assert.ok(d <= minutes * 60 + 5 && d >= minutes * 60 - 75, `${type} ${minutes} min : ${d} s`);
      assert.ok(!s.etapes.some(e => e.exo === 'curl' || e.exo === 'developpe'), 'haltères proposés sans haltères');
    }
  }
});
test('séances : série de semaines', () => {
  const seances = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-08', '2026-12-09', '2026-12-10'].map(date => ({ date }));
  assert.equal(L.serieSemaines(seances, '2026-12-15', 3), 2);
  assert.equal(L.serieSemaines(seances, '2026-12-22', 3), 0);
});
test('exercices : poses complètes et dessins valides', () => {
  const cles = ['h', 's', 'p', 'e1', 'w1', 'e2', 'w2', 'k1', 'f1', 'k2', 'f2'];
  for (const e of EXERCICES) {
    assert.ok(e.poses.length >= 2, e.id);
    for (const p of e.poses) for (const k of cles) assert.ok(Array.isArray(p[k]) && p[k].length === 2, `${e.id} ${k}`);
    const svg = silhouette(e);
    assert.ok(svg.startsWith('<svg') && svg.includes('role="img"') && !svg.includes('NaN'), e.id);
    assert.equal(e.consignes.length, 3, e.id);
  }
  assert.ok(!illustrationMachine('zwift').includes('NaN'));
  assert.ok(!illustrationMachine('tapis').includes('NaN'));
});
test('coach : astuce et message', () => {
  assert.ok(astuceDuJour('2026-12-15').texte.length > 20);
  assert.equal(messageCoach({ joursDepuisSeance: 8, nbSeancesSemaine: 0, objectifSemaine: 3, jourSemaine: 1 }).ton, 'ferme');
  assert.equal(messageCoach({ joursDepuisSeance: 1, nbSeancesSemaine: 3, objectifSemaine: 3, jourSemaine: 5, heure: 10 }).ton, 'doux');
});

// ---------- Étanchéité Horizon / Zénith ----------
function fichiersJs(dossier) {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap(d => {
    const p = path.join(dossier, d.name);
    if (d.isDirectory()) return d.name === 'lib' ? [] : fichiersJs(p);
    return d.name.endsWith('.js') ? [p] : [];
  });
}
const imports = (src) => [...src.matchAll(/(?:import\s[^'"]*?from\s*|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)].map(m => m[1]);
test('étanchéité : Zénith n\'importe rien d\'Horizon (sauf la connexion Firebase)', () => {
  const dossier = path.join(RACINE, 'js', 'zenith');
  for (const f of fichiersJs(dossier)) {
    for (const imp of imports(fs.readFileSync(f, 'utf8'))) {
      const ok = imp.startsWith('./') || imp === '../firebase-config.js' || imp.startsWith('https://www.gstatic.com/firebasejs/');
      assert.ok(ok, `${path.relative(RACINE, f)} importe ${imp}`);
    }
  }
});
test('étanchéité : Horizon n\'importe Zénith qu\'à un seul endroit (le routeur)', () => {
  for (const f of fichiersJs(path.join(RACINE, 'js'))) {
    if (f.includes(`${path.sep}zenith${path.sep}`)) continue;
    const zen = imports(fs.readFileSync(f, 'utf8')).filter(i => i.includes('zenith'));
    if (path.relative(RACINE, f) === path.join('js', 'app.js')) assert.deepEqual(zen.map(z => z.split('?')[0]), ['./zenith/zenith.js']);
    else assert.equal(zen.length, 0, `${path.relative(RACINE, f)} importe Zénith`);
  }
});
test('étanchéité : la feuille de style de Zénith ne cible que .zenith', () => {
  const css = fs.readFileSync(path.join(RACINE, 'css', 'zenith.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const selecteurs = [];
  const re = /([^{}@]+)\{/g;
  let m;
  const sansKeyframes = css.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').replace(/@media[^{]+\{/g, '');
  while ((m = re.exec(sansKeyframes))) selecteurs.push(...m[1].split(',').map(s => s.trim()).filter(Boolean));
  for (const s of selecteurs) assert.ok(s.startsWith('.zenith'), `sélecteur hors Zénith : ${s}`);
  assert.ok(!fs.readFileSync(path.join(RACINE, 'css', 'custom.css'), 'utf8').includes('zenith'), 'custom.css (Horizon) parle de Zénith');
});
test('étanchéité : Zénith n\'écrit que sous users/{uid}/zenith et dans des clés « zenith: »', () => {
  const src = fs.readFileSync(path.join(RACINE, 'js', 'zenith', 'donnees.js'), 'utf8');
  const chemins = [...src.matchAll(/sdk\.doc\(([^)]*)\)/g)].map(m => m[1]);
  assert.ok(chemins.length >= 2);
  for (const c of chemins) assert.match(c, /'users',\s*fs\.uid,\s*'zenith',\s*dom/);
  assert.ok(!src.includes("'shared'") && !src.includes("'profiles'"));
  assert.match(src, /`zenith:\$\{/);
});
