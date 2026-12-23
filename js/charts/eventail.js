// Horizon — graphe « éventail » : la projection en trait plein, l'écart entre
// tes scénarios en zone claire, et les étapes du plan posées sur la courbe.
// Partagé par la vue adulte et la vue enfants de Projection.
import { createChart, COLORS } from './chart-config.js';

const MARINE = '#1F3A5F', BRONZE = '#8A702E', ENCRE = '#1F242B', ARDOISE = '#555E6B', FOND = '#FCFBF9';
const NB = '\u00a0';

// Axe des euros : jamais deux graduations identiques (« 1 M€ » trois fois)
export function fmtAxeEuro(v) {
  const n = Number(v) || 0, a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + NB + 'M€';
  if (a >= 1e3) return (n / 1e3).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + NB + 'k€';
  return Math.round(n).toLocaleString('fr-FR') + NB + '€';
}
// Montant court pour une étiquette : « 864 k€ », « 1,93 M€ »
export function fmtCourt(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 999500) return (n / 1e6).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + NB + 'M€';
  if (Math.abs(n) >= 1e4) return Math.round(n / 1e3).toLocaleString('fr-FR') + NB + 'k€';
  return Math.round(n).toLocaleString('fr-FR') + NB + '€';
}
export const fmtPlein = (v) => Math.round(Number(v) || 0).toLocaleString('fr-FR').replace(/\u202f/g, NB) + NB + '€';

// Infobulle claire, aux couleurs de l'app
export const INFOBULLE = {
  backgroundColor: 'rgba(252,251,249,.98)', titleColor: ENCRE, bodyColor: '#39414C', footerColor: BRONZE,
  borderColor: 'rgba(185,160,92,.45)', borderWidth: 1, padding: 12, cornerRadius: 10, displayColors: false,
  titleFont: { size: 13, family: 'Inter', weight: '700' }, bodyFont: { size: 12.5, family: 'Inter' },
  footerFont: { size: 12, family: 'Inter', weight: '600' }, bodySpacing: 5,
};

// Infobulle accrochée en haut du graphe : elle ne cache jamais la courbe
if (typeof window !== 'undefined' && window.Chart?.Tooltip?.positioners) {
  window.Chart.Tooltip.positioners.haut = function (elements) {
    if (!elements.length) return false;
    const x = elements[0].element.x; // du côté libre, à l'écart du trait
    return { x: x + (x > this.chart.width * 0.55 ? -14 : 14), y: this.chart.chartArea.top + 4, yAlign: 'top' };
  };
}

// Étiquettes en bout de courbe, écartées si elles se touchent
export function etiquettesFin(items) {
  return {
    id: 'etiquettesFin',
    afterDatasetsDraw(chart) {
      const { right, top, bottom } = chart.chartArea;
      if (chart.width - right < 60) return;
      const c = chart.ctx, y = chart.scales.y;
      const pos = items.map(e => ({ ...e, y0: y.getPixelForValue(e.valeur) })).sort((a, b) => a.y0 - b.y0);
      const H = 34;
      pos.forEach((e, i) => { e.y = i ? Math.max(e.y0, pos[i - 1].y + H) : Math.max(e.y0, top + 6); });
      for (let i = pos.length - 1; i >= 0; i--) pos[i].y = Math.min(pos[i].y, i === pos.length - 1 ? bottom - 8 : pos[i + 1].y - H);
      c.save();
      c.textBaseline = 'middle';
      for (const e of pos) {
        const x = chart.scales.x.getPixelForValue(e.index);
        c.beginPath(); c.arc(x, e.y0, e.fort ? 5 : 4, 0, Math.PI * 2);
        c.fillStyle = e.couleur || MARINE; c.fill(); c.lineWidth = 2; c.strokeStyle = FOND; c.stroke();
        c.fillStyle = ENCRE; c.font = '700 14px Inter, sans-serif'; c.fillText(e.texte, right + 12, e.y - 6);
        c.fillStyle = ARDOISE; c.font = `${e.fort ? 600 : 400} 11.5px Inter, sans-serif`; c.fillText(e.nom, right + 12, e.y + 9);
      }
      c.restore();
    },
  };
}

// Place les légendes d'étapes sous l'axe sans qu'aucune ne se chevauche ni ne
// soit traversée par le trait d'une autre.
function placerEtapes(zone, chart, etapes) {
  const { left } = chart.chartArea;
  const maxX = chart.width - 4;
  const mes = chart.ctx;
  mes.save();
  const items = [...etapes].sort((a, b) => a.index - b.index).map(e => {
    mes.font = '700 12px Inter, sans-serif'; const l1 = mes.measureText(`${e.annee} · ${e.titre}`).width;
    mes.font = '400 11.5px Inter, sans-serif'; const w = Math.ceil(Math.max(l1, mes.measureText(e.detail || '').width)) + 4;
    return { e, w, x: chart.scales.x.getPixelForValue(e.index) };
  });
  const compatible = (n, p) => (p.rang === n.rang ? n.g > p.g + p.w + 12 || n.g + n.w < p.g - 12
    : p.rang > n.rang ? p.x < n.g - 5 || p.x > n.g + n.w + 5   // le trait de l'autre traverserait mon texte
    : n.x < p.g - 5 || n.x > p.g + p.w + 5);                    // mon trait traverserait le sien
  // Recherche complète, en commençant par le moins de lignes possible
  const chercher = (i, pris, max) => {
    if (i === items.length) return pris;
    const { x, w, e } = items[i];
    for (let rang = 0; rang < max; rang++) for (const align of ['center', 'right', 'left']) {
      const g = align === 'center' ? x - w / 2 : align === 'right' ? x - w - 5 : x + 5;
      const n = { e, w, x, g, rang, align };
      if (g < left - 46 || g + w > maxX || !pris.every(p => compatible(n, p))) continue;
      const fini = chercher(i + 1, [...pris, n], max);
      if (fini) return fini;
    }
    return null;
  };
  let pris = null;
  for (let max = 1; max <= 4 && !pris; max++) pris = chercher(0, [], max);
  // Cas extrême (beaucoup d'étapes au même endroit) : une ligne chacune
  if (!pris) pris = items.map((n, i) => ({ ...n, rang: i, align: 'center', g: Math.min(Math.max(left - 46, n.x - n.w / 2), maxX - n.w) }));
  mes.restore();
  const RANG = 43, rangs = pris.length ? Math.max(...pris.map(p => p.rang)) + 1 : 0;
  zone.style.height = `${rangs * RANG + (rangs ? 6 : 0)}px`;
  const ech = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  zone.innerHTML = pris.map(p => `
    <span style="position:absolute;left:${p.x.toFixed(1)}px;top:0;width:1px;height:${p.rang * RANG + (p.align === 'center' ? 5 : 38)}px;background:#D8CBA0"></span>
    <span style="position:absolute;left:${p.g.toFixed(1)}px;top:${p.rang * RANG + 7}px;width:${p.w}px;text-align:${p.align};line-height:1.35;white-space:nowrap">
      <b style="display:block;font-size:12px;color:${ENCRE}">${p.e.annee} · ${ech(p.e.titre)}</b>
      <span style="display:block;font-size:11.5px;color:${ARDOISE}">${ech(p.e.detail)}</span>
    </span>`).join('');
}

/**
 * courbe    : { nom, valeurs }          — la projection affichée (trait plein)
 * scenarios : [{ nom, valeurs }]        — les autres scénarios mémorisés
 * annees, ages : une valeur par point
 * etapes    : [{ index, annee, titre, detail }]
 * lecture   : { titre, valeur, detail } — éléments mis à jour au doigt (mobile)
 */
export function dessinerEventail({ canvasId, courbe, scenarios = [], annees, ages = [], etapes = [], zoneEtapes, lecture, indexInitial = 0, onIndex }) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;
  const n = annees.length - 1;
  const etroit = () => (canvas.parentElement?.clientWidth || 0) < 560;
  const toutes = [courbe, ...scenarios];
  const haut = annees.map((_, i) => Math.max(...toutes.map(s => s.valeurs[i] ?? 0)));
  const bas = annees.map((_, i) => Math.min(...toutes.map(s => s.valeurs[i] ?? 0)));
  let courant = Math.max(0, Math.min(n, indexInitial));

  const lire = (i) => {
    if (i == null || i < 0 || i > n) return;
    courant = i;
    onIndex?.(i);
    if (!lecture?.valeur) return;
    lecture.titre.textContent = `Fin ${annees[i]}${ages[i] != null ? ` · ${ages[i]} ans` : ''}`;
    lecture.valeur.textContent = fmtPlein(courbe.valeurs[i]);
    lecture.detail.textContent = scenarios.length ? `entre ${fmtCourt(bas[i])} et ${fmtCourt(haut[i])}` : '';
  };
  lire(courant);

  const reperes = {
    id: 'reperes',
    beforeDatasetsDraw(chart) {
      const c = chart.ctx, { bottom } = chart.chartArea;
      c.save(); c.strokeStyle = '#B9A05C'; c.lineWidth = 1;
      for (const e of etapes) {
        const x = Math.round(chart.scales.x.getPixelForValue(e.index)) + 0.5;
        c.beginPath(); c.moveTo(x, chart.scales.y.getPixelForValue(courbe.valeurs[e.index])); c.lineTo(x, bottom); c.stroke();
      }
      c.restore();
    },
    afterDatasetsDraw(chart) {
      const c = chart.ctx, { top, bottom } = chart.chartArea;
      const point = (i, r, coul) => {
        c.beginPath(); c.arc(chart.scales.x.getPixelForValue(i), chart.scales.y.getPixelForValue(courbe.valeurs[i]), r, 0, Math.PI * 2);
        c.fillStyle = coul; c.fill(); c.lineWidth = 2; c.strokeStyle = FOND; c.stroke();
      };
      c.save();
      etapes.forEach(e => point(e.index, 5, BRONZE));
      const actifs = chart.getActiveElements();
      const i = actifs.length ? actifs[0].index : (etroit() ? courant : null);
      if (i != null) {
        const x = Math.round(chart.scales.x.getPixelForValue(i)) + 0.5; // trait net
        c.strokeStyle = ENCRE; c.lineWidth = 1;
        c.beginPath(); c.moveTo(x, top); c.lineTo(x, bottom); c.stroke();
        point(i, 5.5, MARINE);
      }
      c.restore();
    },
    afterLayout(chart) {
      const zone = zoneEtapes && document.getElementById(zoneEtapes);
      if (!zone) return;
      if (etroit() || !etapes.length) { zone.innerHTML = ''; zone.style.height = '0px'; return; }
      placerEtapes(zone, chart, etapes);
    },
  };

  const noms = [...scenarios.map(s => ({ nom: s.nom, valeur: s.valeurs[n], texte: fmtCourt(s.valeurs[n]), index: n })),
    { nom: courbe.nom, valeur: courbe.valeurs[n], texte: fmtCourt(courbe.valeurs[n]), index: n, fort: true }];

  const graphe = createChart(canvasId, {
    type: 'line',
    plugins: [reperes, etiquettesFin(noms)],
    data: {
      labels: annees,
      datasets: [
        { label: '_haut', data: haut, borderWidth: 0, pointRadius: 0, pointHoverRadius: 0, backgroundColor: 'rgba(31,58,95,.10)', fill: scenarios.length ? 1 : false, tension: 0.25 },
        { label: '_bas', data: bas, borderWidth: 0, pointRadius: 0, pointHoverRadius: 0, fill: false, tension: 0.25 },
        ...scenarios.map(s => ({ label: s.nom, data: s.valeurs, borderColor: 'rgba(31,58,95,.45)', borderWidth: 1.25, pointRadius: 0, pointHoverRadius: 0, fill: false, tension: 0.25 })),
        { label: courbe.nom, data: courbe.valeurs, borderColor: MARINE, borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 0, fill: false, tension: 0.25 },
      ],
    },
    options: {
      layout: { padding: (ctx) => ({ top: 8, right: ctx.chart.width >= 560 ? 104 : 14 }) },
      interaction: { intersect: false, mode: 'index' },
      onHover: (_e, els) => { if (els.length) lire(els[0].index); },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...INFOBULLE,
          enabled: () => !etroit(),
          position: window.Chart?.Tooltip?.positioners?.haut ? 'haut' : 'average', caretSize: 0, caretPadding: 12, yAlign: 'top', xAlign: (c) => ((c.tooltip?.caretX || 0) > c.chart.width * 0.55 ? 'right' : 'left'),
          filter: (it) => !it.dataset.label.startsWith('_'),
          itemSort: (a, b) => b.parsed.y - a.parsed.y,
          callbacks: {
            title: (its) => its.length ? `Fin ${annees[its[0].dataIndex]}${ages[its[0].dataIndex] != null ? ` · ${ages[its[0].dataIndex]} ans` : ''}` : '',
            label: (it) => `${it.dataset.label === courbe.nom ? '● ' : ''}${it.dataset.label} : ${fmtPlein(it.parsed.y)}`,
            footer: (its) => etapes.filter(e => its.length && e.index === its[0].dataIndex).map(e => `${e.titre}${e.detail ? ` (${e.detail})` : ''}`).join('\n'),
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: ARDOISE, maxRotation: 0, autoSkip: false, font: { size: 11.5 },
          callback(v, i) { const pas = etroit() ? 10 : (n > 40 ? 10 : 5); return i % pas === 0 ? annees[i] : null; } } },
        y: { beginAtZero: true, grid: { color: COLORS.grid }, ticks: { color: ARDOISE, maxTicksLimit: 6, font: { size: 11.5 }, callback: fmtAxeEuro } },
      },
    },
  });
  return graphe;
}
