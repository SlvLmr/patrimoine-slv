// Horizon — briques d'affichage communes à Projection adulte et enfants

// Préférences d'affichage : propres à l'appareil, jamais synchronisées
export const lirePref = (k, d) => { try { return localStorage.getItem('patrimoine-slv-' + k) || d; } catch (e) { return d; } };
export const ecrirePref = (k, v) => { try { localStorage.setItem('patrimoine-slv-' + k, v); } catch (e) { /* stockage indisponible */ } };

export const NOMS_SCN = { pessimiste: 'Pessimiste', neutre: 'Neutre', optimiste: 'Optimiste' };

// Bouton à deux positions (vue du graphe, vue du tableau)
export const bascule = (attr, actif, choix) => `<div class="inline-flex rounded-lg overflow-hidden border shrink-0" style="border-color:#CFCBC0">${choix.map(([id, lbl, title]) => `<button ${attr}="${id}" class="px-3 py-1.5 text-[12.5px] font-semibold transition whitespace-nowrap" title="${title || ''}" aria-pressed="${id === actif}" style="${id === actif ? 'background:#1F3A5F;color:#F7F1E8' : 'background:#FCFBF9;color:#555E6B'}">${lbl}</button>`).join('')}</div>`;

// En-tête de colonne avec infobulle maison
export const thT = (cls, label, tip) => `<th class="${cls} proj-tip-wrap proj-tip-below cursor-help">${label}<div class="proj-tip" style="white-space:normal;min-width:200px;max-width:260px;text-align:left;font-weight:400;text-transform:none;letter-spacing:normal;line-height:1.5">${tip}</div></th>`;

// Phrase sous le titre du graphe
export const legendeEventail = (nom, nbAutres) => nbAutres
  ? `Trait plein : ${nom}. Zone claire : l’écart entre tes scénarios.`
  : 'Mémorise un scénario pessimiste et un optimiste pour voir la fourchette autour de ta courbe.';

// Lecture au doigt (mobile) + canvas + étapes
export const zoneEventail = (prefixe) => `
          <div class="sm:hidden mb-1" aria-live="polite">
            <p class="text-[13px] text-gray-400" id="${prefixe}-lu-titre"></p>
            <p class="font-bold" style="font-family:'Fraunces',Georgia,serif;font-size:30px;line-height:1.2;color:#1F242B" id="${prefixe}-lu-valeur"></p>
            <p class="text-[13px] text-gray-400" id="${prefixe}-lu-detail"></p>
          </div>
          <div class="relative" style="height:clamp(270px,42vw,400px);touch-action:pan-y"><canvas id="${prefixe}-eventail"></canvas></div>
          <div id="${prefixe}-etapes" class="relative hidden sm:block"></div>
          <p class="sm:hidden text-center text-[12px] text-gray-500 mt-1">Glisse le doigt pour changer d’année</p>`;
export const elementsLecture = (prefixe) => ({ titre: document.getElementById(prefixe + '-lu-titre'), valeur: document.getElementById(prefixe + '-lu-valeur'), detail: document.getElementById(prefixe + '-lu-detail') });

// Barre « du plus bas au plus haut scénario », avec le détail au survol
export function barreFourchette({ min, max, valeur, nom, lignes, fmtCourt, fmtPlein }) {
  const pos = Math.max(3, Math.min(97, (valeur - min) / ((max - min) || 1) * 100));
  const ligne = (l, v) => `<div class="flex justify-between gap-3"><span class="text-gray-400">${l}</span><b>${fmtPlein(v)}</b></div>`;
  return `
          <div class="proj-tip-wrap cursor-help mt-3" tabindex="0">
            <div class="relative rounded-full" style="height:4px;background:rgba(31,58,95,.15)"><span class="absolute rounded-full" style="left:${pos.toFixed(1)}%;top:-4px;width:12px;height:12px;margin-left:-6px;background:#1F3A5F;border:2px solid #FCFBF9"></span></div>
            <div class="flex justify-between text-[12px] text-gray-400 tabular-nums mt-1.5"><span>${fmtCourt(min)}</span><span>${fmtCourt(max)}</span></div>
            <div class="proj-tip" style="white-space:normal;min-width:190px;text-align:left;line-height:1.55">
              ${ligne('Plus bas', min)}${ligne(nom, valeur)}${ligne('Plus haut', max)}
              <div class="border-t border-dark-400/30 my-1"></div>
              ${lignes.map(([l, v]) => ligne(l, v)).join('')}
            </div>
          </div>`;
}
