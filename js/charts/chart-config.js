const chartInstances = new Map();

// Plugin to draw strikethrough on hidden legend labels (used per-chart, not globally)
export const legendStrikethroughPlugin = {
  id: 'legendStrikethrough',
  afterDraw(chart) {
    const legend = chart.legend;
    if (!legend || !legend.legendItems) return;
    const ctx = chart.ctx;
    legend.legendItems.forEach((item, i) => {
      const meta = chart.getDatasetMeta(i);
      if (!meta.hidden) return;
      const hitBox = legend.legendHitBoxes[i];
      if (!hitBox) return;
      const textX = hitBox.left + 14;
      const textEndX = hitBox.left + hitBox.width;
      const y = hitBox.top + hitBox.height / 2;
      ctx.save();
      ctx.strokeStyle = '#666';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(textX, y);
      ctx.lineTo(textEndX, y);
      ctx.stroke();
      ctx.restore();
    });
  }
};


// Palette canonique des actifs — UNIQUE source de vérité pour associer
// un support (PEA ETF, CTO, Crypto…) à sa couleur, partout dans l'app.
// Teintes vérifiées : distinctes entre voisines, y compris en vision daltonienne.
// `text` est une version plus dense, lisible en petit corps sur fond crème.
export const ASSET_COLORS = {
  'PEA ETF':        { color: '#1D5FAE', text: 'text-[#1D5FAE]', bg: 'bg-[#1D5FAE]/15', bgSoft: 'bg-[#1D5FAE]/5', border: 'border-[#1D5FAE]/30', borderSoft: 'border-[#1D5FAE]/25', dot: 'bg-[#1D5FAE]' },
  'PEA Actions':    { color: '#6B5BD6', text: 'text-[#5546B8]', bg: 'bg-[#6B5BD6]/15', bgSoft: 'bg-[#6B5BD6]/5', border: 'border-[#6B5BD6]/30', borderSoft: 'border-[#6B5BD6]/25', dot: 'bg-[#6B5BD6]' },
  'PEA Autre':      { color: '#7D8CA3', text: 'text-[#566379]', bg: 'bg-[#7D8CA3]/15', bgSoft: 'bg-[#7D8CA3]/5', border: 'border-[#7D8CA3]/30', borderSoft: 'border-[#7D8CA3]/25', dot: 'bg-[#7D8CA3]' },
  'Assurance Vie':  { color: '#C08F00', text: 'text-[#7D5A05]', bg: 'bg-[#C08F00]/15', bgSoft: 'bg-[#C08F00]/5', border: 'border-[#C08F00]/30', borderSoft: 'border-[#C08F00]/25', dot: 'bg-[#C08F00]' },
  'CTO':            { color: '#0C8F7E', text: 'text-[#0A6F62]', bg: 'bg-[#0C8F7E]/15', bgSoft: 'bg-[#0C8F7E]/5', border: 'border-[#0C8F7E]/30', borderSoft: 'border-[#0C8F7E]/25', dot: 'bg-[#0C8F7E]' },
  'CTO TR':         { color: '#0C8F7E', text: 'text-[#0A6F62]', bg: 'bg-[#0C8F7E]/15', bgSoft: 'bg-[#0C8F7E]/5', border: 'border-[#0C8F7E]/30', borderSoft: 'border-[#0C8F7E]/25', dot: 'bg-[#0C8F7E]' },
  'CTO BB':         { color: '#7AB035', text: 'text-[#4B7520]', bg: 'bg-[#7AB035]/15', bgSoft: 'bg-[#7AB035]/5', border: 'border-[#7AB035]/30', borderSoft: 'border-[#7AB035]/25', dot: 'bg-[#7AB035]' },
  'Crypto':         { color: '#C0402F', text: 'text-[#A33A2A]', bg: 'bg-[#C0402F]/15', bgSoft: 'bg-[#C0402F]/5', border: 'border-[#C0402F]/30', borderSoft: 'border-[#C0402F]/25', dot: 'bg-[#C0402F]' },
  'PEE':            { color: '#8450BC', text: 'text-[#6D3FA3]', bg: 'bg-[#8450BC]/15', bgSoft: 'bg-[#8450BC]/5', border: 'border-[#8450BC]/30', borderSoft: 'border-[#8450BC]/25', dot: 'bg-[#8450BC]' },
  'PER':            { color: '#B0417F', text: 'text-[#96396F]', bg: 'bg-[#B0417F]/15', bgSoft: 'bg-[#B0417F]/5', border: 'border-[#B0417F]/30', borderSoft: 'border-[#B0417F]/25', dot: 'bg-[#B0417F]' },
  'Or':             { color: '#9A7B2E', text: 'text-[#7A5F1E]', bg: 'bg-[#9A7B2E]/15', bgSoft: 'bg-[#9A7B2E]/5', border: 'border-[#9A7B2E]/30', borderSoft: 'border-[#9A7B2E]/25', dot: 'bg-[#9A7B2E]' },
  'Argent':         { color: '#94A3B8', text: 'text-[#555E6B]', bg: 'bg-[#94A3B8]/15', bgSoft: 'bg-[#94A3B8]/5', border: 'border-[#94A3B8]/30', borderSoft: 'border-[#94A3B8]/25', dot: 'bg-[#94A3B8]' },
  'Livrets':        { color: '#4A9AD4', text: 'text-[#24689A]', bg: 'bg-[#4A9AD4]/15', bgSoft: 'bg-[#4A9AD4]/5', border: 'border-[#4A9AD4]/30', borderSoft: 'border-[#4A9AD4]/25', dot: 'bg-[#4A9AD4]' },
  'Autre':          { color: '#8A93A0', text: 'text-[#555E6B]', bg: 'bg-[#8A93A0]/15', bgSoft: 'bg-[#8A93A0]/5', border: 'border-[#8A93A0]/30', borderSoft: 'border-[#8A93A0]/25', dot: 'bg-[#8A93A0]' },
};

// Horizon Crème : camaïeu de bleus encre + or, structure beige discrète
export const COLORS = {
  immobilier: '#3A567A',
  placements: '#5C7899',
  epargne: '#8FA3B8',
  dette: '#8F3A44',
  patrimoine: '#3A567A',
  revenus: '#2F6B4F',
  depenses: '#8F3A44',
  primary: '#3A567A',
  secondary: '#947A36',
  grid: 'rgba(80, 80, 70, 0.12)',
  gridText: '#7C828C',
  actions: '#947A36',
  etf: '#5C7899',
  crypto: '#A85A2E',
  obligations: '#2B6B7A'
};

// Warm gradient pairs for charts
export const GRADIENT_PAIRS = [
  ['#3b82f6', '#60a5fa'],   // blue
  ['#f59e0b', '#fbbf24'],   // amber
  ['#a855f7', '#c084fc'],   // purple
  ['#06b6d4', '#22d3ee'],   // cyan
  ['#ec4899', '#f472b6'],   // pink
  ['#f97316', '#fb923c'],   // orange
  ['#6366f1', '#818cf8'],   // indigo
  ['#14b8a6', '#2dd4bf'],   // teal
];

export const PALETTE = [
  '#3A567A', '#5C7899', '#8FA3B8', '#947A36', '#2B6B7A',
  '#2F6B4F', '#5C4C8A', '#9C4668', '#A85A2E', '#555E6B'
];

// Vivid, high-contrast palette for multi-line charts (no green/red)
export const VIVID_PALETTE = [
  '#3b82f6', // blue
  '#f59e0b', // amber
  '#a855f7', // purple
  '#06b6d4', // cyan
  '#ec4899', // pink
  '#f97316', // orange
  '#6366f1', // indigo
  '#14b8a6', // teal
  '#a16207', // jaune foncé (lisible sur crème)
  '#8b5cf6', // violet
];

// Create vertical gradient for line/area fills
export function createVerticalGradient(ctx, color, alphaTop = 0.4, alphaBottom = 0.0) {
  const canvas = ctx.canvas || ctx;
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height || 300);
  const r = parseInt(color.slice(1, 3), 16);
  const g = parseInt(color.slice(3, 5), 16);
  const b = parseInt(color.slice(5, 7), 16);
  gradient.addColorStop(0, `rgba(${r},${g},${b},${alphaTop})`);
  gradient.addColorStop(1, `rgba(${r},${g},${b},${alphaBottom})`);
  return gradient;
}

// Create gradient between two colors for pie/doughnut slices
export function createSliceGradient(ctx, color1, color2) {
  const canvas = ctx.canvas || ctx;
  const gradient = ctx.createLinearGradient(0, 0, canvas.width || 300, canvas.height || 300);
  gradient.addColorStop(0, color1);
  gradient.addColorStop(1, color2);
  return gradient;
}

export function createChart(canvasId, config) {
  if (chartInstances.has(canvasId)) {
    chartInstances.get(canvasId).destroy();
    chartInstances.delete(canvasId);
  }

  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;

  const defaults = {
    responsive: true,
    maintainAspectRatio: false,
    animation: {
      duration: 1000,
      easing: 'easeInOutQuart'
    },
    interaction: {
      intersect: false,
      mode: 'index'
    },
    plugins: {
      legend: {
        position: 'bottom',
        labels: {
          padding: 16,
          usePointStyle: true,
          pointStyle: 'circle',
          boxWidth: 8,
          boxHeight: 8,
          color: '#39414C',
          font: { size: 12, family: 'Inter' }
        }
      },
      tooltip: {
        backgroundColor: 'rgba(252, 251, 249, 0.97)',
        titleColor: '#1F242B',
        bodyColor: '#555E6B',
        borderColor: 'rgba(185, 160, 92, 0.4)',
        borderWidth: 1,
        titleFont: { size: 13, family: 'Inter', weight: '600' },
        bodyFont: { size: 12, family: 'Inter' },
        padding: 12,
        cornerRadius: 10,
        displayColors: true,
        callbacks: {
          label: function(ctx) {
            const value = ctx.parsed.y ?? ctx.parsed ?? ctx.raw;
            return ` ${ctx.dataset.label || ctx.label}: ${new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(value)}`;
          }
        }
      }
    }
  };

  const mergedConfig = {
    ...config,
    options: {
      ...defaults,
      ...config.options,
      plugins: {
        ...defaults.plugins,
        ...(config.options?.plugins || {})
      }
    }
  };

  const instance = new Chart(canvas, mergedConfig);
  chartInstances.set(canvasId, instance);
  return instance;
}

export function destroyChart(canvasId) {
  if (chartInstances.has(canvasId)) {
    chartInstances.get(canvasId).destroy();
    chartInstances.delete(canvasId);
  }
}

export function destroyAllCharts() {
  chartInstances.forEach(instance => instance.destroy());
  chartInstances.clear();
}
