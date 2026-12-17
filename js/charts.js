import { getLanguage } from './i18n.js';

const CHART_REGISTRY = {};

function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function theme() {
  return {
    grid:    cssVar('--chart-grid', '#e7e7e7'),
    ink:     cssVar('--text-secondary', '#666666'),
    primary: cssVar('--text-primary', '#191919'),
    surface: cssVar('--bg-card', '#ffffff'),
    font:    cssVar('--font-sans', 'system-ui, sans-serif'),
  };
}

export function compactCurrency(v) {
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (a >= 1e6) return `${sign}₪${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e3) { const k = a / 1e3; return `${sign}₪${k >= 100 || Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1)}K`; }
  return `${sign}₪${Math.round(a)}`;
}

function fullCurrency(v) {
  return (v < 0 ? '−' : '') + '₪' + Math.round(Math.abs(v)).toLocaleString('he-IL');
}

function hexToRgba(hex, alpha) {
  if (!hex || hex[0] !== '#') return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function prepare(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === 'undefined') return null;
  if (CHART_REGISTRY[canvasId]) CHART_REGISTRY[canvasId].destroy();
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) Chart.defaults.animation = false;
  return canvas;
}

function baseTooltip(th) {
  return {
    backgroundColor: th.surface,
    titleColor: th.primary,
    bodyColor: th.primary,
    borderColor: th.grid,
    borderWidth: 1,
    padding: 10,
    cornerRadius: 8,
    rtl: getLanguage() === 'he',
    textDirection: getLanguage() === 'he' ? 'rtl' : 'ltr',
    titleFont: { family: th.font, weight: '600' },
    bodyFont: { family: th.font },
  };
}

/**
 * Line chart over months from today.
 * datasets: [{ label, data: [{x: month, y}], color, fill, dashed, width, fillOpacity }]
 */
export function renderProjectionChart(canvasId, datasets, { months = 240 } = {}) {
  const canvas = prepare(canvasId);
  if (!canvas) return;
  const th = theme();
  const isRTL = getLanguage() === 'he';
  const labels = datasets[0]?.data.map(p => {
    const yr = p.x / 12;
    if (p.x === 0) return isRTL ? 'היום' : 'Today';
    return months <= 60 && !Number.isInteger(yr) ? `${yr.toFixed(1)}` : `${Math.round(yr)}`;
  }) ?? [];

  CHART_REGISTRY[canvasId] = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: datasets.map(ds => ({
        label:           ds.label,
        data:            ds.data.map(p => p.y),
        borderColor:     ds.color ?? '#257de0',
        backgroundColor: ds.fill ? hexToRgba(ds.fillColor ?? ds.color ?? '#257de0', ds.fillOpacity ?? 0.12) : 'transparent',
        fill:            ds.fill === true ? 'origin' : (ds.fill || false),
        borderDash:      ds.dashed ? [5, 6] : [],
        borderWidth:     ds.width ?? 2,
        pointRadius:     0,
        pointHoverRadius: 5,
        pointHoverBorderWidth: 2,
        pointHoverBorderColor: th.surface,
        pointHoverBackgroundColor: ds.color ?? '#257de0',
        tension:         0.3,
      }))
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { left: 10, right: 10 } },
      plugins: {
        legend: {
          display: datasets.length > 1,
          position: 'top',
          align: 'start',
          rtl: isRTL,
          labels: { color: th.ink, font: { family: th.font, size: 12 }, boxWidth: 12, boxHeight: 2, usePointStyle: false },
        },
        tooltip: {
          ...baseTooltip(th),
          callbacks: {
            title: items => {
              const m = datasets[0].data[items[0].dataIndex]?.x ?? 0;
              if (m === 0) return isRTL ? 'היום' : 'Today';
              const y = new Date().getFullYear() + Math.round(m / 12);
              return isRTL ? `בעוד ${(m / 12).toFixed(m % 12 ? 1 : 0)} שנים · ${y}` : `In ${(m / 12).toFixed(m % 12 ? 1 : 0)} years · ${y}`;
            },
            label: ctx => ` ${ctx.dataset.label ? ctx.dataset.label + ': ' : ''}${fullCurrency(ctx.parsed.y)}`,
          },
        },
      },
      scales: {
        x: {
          reverse: isRTL,
          grid: { display: false },
          border: { color: th.grid },
          ticks: { color: th.ink, font: { family: th.font, size: 11 }, maxTicksLimit: 7, maxRotation: 0 },
          title: { display: true, text: isRTL ? 'שנים מהיום' : 'Years from today', color: th.ink, font: { family: th.font, size: 11 } },
        },
        y: {
          position: isRTL ? 'right' : 'left',
          beginAtZero: true,
          grid: { color: th.grid },
          border: { display: false },
          ticks: { color: th.ink, font: { family: th.font, size: 11 }, maxTicksLimit: 5, callback: v => compactCurrency(v) },
        }
      }
    }
  });
}

/**
 * Donut. slices: [{ label, value, color }]. Legend is rendered in HTML by the caller
 * (values + % in text), so the chart itself shows no legend.
 */
export function renderAllocationChart(canvasId, slices, { onClick } = {}) {
  const canvas = prepare(canvasId);
  if (!canvas) return;
  const th = theme();
  const total = slices.reduce((s, x) => s + x.value, 0);

  CHART_REGISTRY[canvasId] = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: slices.map(s => s.label),
      datasets: [{
        data:            slices.map(s => s.value),
        backgroundColor: slices.map(s => s.color),
        borderWidth:     2,
        borderColor:     th.surface,
        hoverOffset:     6,
        borderRadius:    4,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '68%',
      onClick: onClick ? (_, els) => { if (els[0]) onClick(els[0].index); } : undefined,
      onHover: onClick ? (e, els) => { e.native.target.style.cursor = els.length ? 'pointer' : 'default'; } : undefined,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(th),
          callbacks: {
            label: ctx => {
              const pct = total ? ((ctx.parsed / total) * 100).toFixed(1) : 0;
              return ` ${ctx.label}: ${fullCurrency(ctx.parsed)} (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

/** Monthly net-worth history. history: [{ month: 'YYYY-MM', value }] */
export function renderHistoryChart(canvasId, history, { color = '#00b894', label = '' } = {}) {
  const canvas = prepare(canvasId);
  if (!canvas || history.length < 2) return;
  const th = theme();
  const isRTL = getLanguage() === 'he';

  CHART_REGISTRY[canvasId] = new Chart(canvas, {
    type: 'line',
    data: {
      labels: history.map(h => h.month || h.date),
      datasets: [{
        label,
        data:            history.map(h => h.value),
        borderColor:     color,
        backgroundColor: hexToRgba(color, 0.12),
        fill:            true,
        borderWidth:     2,
        pointRadius:     history.length > 24 ? 0 : 3,
        pointHoverRadius: 5,
        pointBackgroundColor: color,
        pointBorderColor: th.surface,
        pointBorderWidth: 2,
        tension:         0.3,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: { ...baseTooltip(th), callbacks: { label: ctx => ` ${fullCurrency(ctx.parsed.y)}` } },
      },
      scales: {
        x: { reverse: isRTL, grid: { display: false }, border: { color: th.grid }, ticks: { color: th.ink, font: { family: th.font, size: 11 }, maxTicksLimit: 6, maxRotation: 0 } },
        y: {
          position: isRTL ? 'right' : 'left',
          grid: { color: th.grid }, border: { display: false },
          ticks: { color: th.ink, font: { family: th.font, size: 11 }, maxTicksLimit: 5, callback: v => compactCurrency(v) }
        }
      }
    }
  });
}

/** Horizontal bar chart — e.g. fee cost per asset. bars: [{label, value, color}] */
export function renderBarChart(canvasId, bars) {
  const canvas = prepare(canvasId);
  if (!canvas) return;
  const th = theme();
  const isRTL = getLanguage() === 'he';
  CHART_REGISTRY[canvasId] = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: bars.map(b => b.label),
      datasets: [{ data: bars.map(b => b.value), backgroundColor: bars.map(b => b.color), borderRadius: 4, borderSkipped: false, barThickness: 18 }],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { ...baseTooltip(th), callbacks: { label: ctx => ` ${fullCurrency(ctx.parsed.x)}` } } },
      scales: {
        x: { reverse: isRTL, grid: { color: th.grid }, border: { display: false }, ticks: { color: th.ink, font: { family: th.font, size: 11 }, maxTicksLimit: 5, callback: v => compactCurrency(v) } },
        y: { position: isRTL ? 'right' : 'left', grid: { display: false }, ticks: { color: th.primary, font: { family: th.font, size: 12 } } },
      },
    },
  });
}

export function destroyChart(canvasId) {
  CHART_REGISTRY[canvasId]?.destroy();
  delete CHART_REGISTRY[canvasId];
}

export { hexToRgba };
