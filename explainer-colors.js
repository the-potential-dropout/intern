'use strict';
/* Intern explainer colours: background presets (solid and gradient), colour-vision-safe palettes, and a contrast
   guard. Whatever the background, text must reach 4.5:1 and accents/graphics 3:1 against every colour in it
   (WCAG 2.2); any colour that would blend in is pushed lighter or darker until it passes. */

/* Solid backgrounds: one colour. Gradients: a list of stops (the contrast check uses all of them). */
const EX_BACKGROUNDS = {
  solid: {
    ink: { label: 'Ink', c: ['#0e1413'] }, charcoal: { label: 'Charcoal', c: ['#18181b'] }, black: { label: 'Black', c: ['#000000'] }, slate: { label: 'Slate', c: ['#263040'] },
    navy: { label: 'Navy', c: ['#0d1b3a'] }, royal: { label: 'Royal blue', c: ['#1e3a8a'] }, teal: { label: 'Deep teal', c: ['#0b4a45'] }, forest: { label: 'Forest', c: ['#11291f'] },
    plum: { label: 'Plum', c: ['#2b1236'] }, burgundy: { label: 'Burgundy', c: ['#3d0d1a'] }, coral: { label: 'Coral', c: ['#ff7a5c'] }, sunshine: { label: 'Sunshine', c: ['#ffd54a'] },
    paper: { label: 'Paper', c: ['#f5f1e8'] }, white: { label: 'White', c: ['#ffffff'] }, sky: { label: 'Sky', c: ['#e6f0fb'] }, mint: { label: 'Mint', c: ['#e3f5ec'] },
    sand: { label: 'Sand', c: ['#f1e4cc'] }, blush: { label: 'Blush', c: ['#fbe7e7'] }, lavender: { label: 'Lavender', c: ['#ece8fb'] }, stone: { label: 'Stone', c: ['#d9d6cf'] },
  },
  gradient: {
    aurora: { label: 'Aurora', c: ['#062b2b', '#0f3d5c', '#2a1f5c'], angle: 135 }, ocean: { label: 'Ocean', c: ['#071a33', '#0b4f6c', '#0f766e'], angle: 160 },
    dusk: { label: 'Dusk', c: ['#1a1033', '#3b1d5a', '#6b2a5a'], angle: 145 }, sunset: { label: 'Sunset', c: ['#3a0f2e', '#8a2846', '#d9643a'], angle: 155 },
    nebula: { label: 'Nebula', c: ['#0a0718', '#2b0f4d', '#1b2a6b'], radial: true }, ember: { label: 'Ember', c: ['#1c0d08', '#4a1a0c', '#7a2e0e'], angle: 160 },
    forestmist: { label: 'Forest mist', c: ['#0d2018', '#18402e', '#2c5d43'], angle: 150 }, midnight: { label: 'Midnight', c: ['#05070f', '#111833', '#1d2b55'], angle: 180 },
    peach: { label: 'Peach', c: ['#fff1e6', '#ffd9c7', '#fbc4c4'], angle: 135 }, mintsky: { label: 'Mint to sky', c: ['#e8fbf2', '#dff1fb', '#e6e8fb'], angle: 135 },
    lemon: { label: 'Lemon', c: ['#fffbe0', '#fff1b8', '#ffe39a'], angle: 150 }, cotton: { label: 'Cotton candy', c: ['#fde7f3', '#efe4ff', '#dff0ff'], angle: 135 },
    paperwarm: { label: 'Warm paper', c: ['#fbf7ee', '#f1e6d2'], angle: 180 }, cloud: { label: 'Cloud', c: ['#ffffff', '#eef2f7'], angle: 180 },
  },
};
/* Base accent palettes of the looks (themes), before any contrast correction. */
const EX_THEME_COLORS = {
  ink: { bg: ['#0e1413'], acc: ['#3fd0b0', '#f3b25b', '#ef7a68', '#8fa8ff'] }, paper: { bg: ['#f5f1e8'], acc: ['#1f8a72', '#c9822a', '#c8543f', '#4a63c8'] },
  chalk: { bg: ['#17231f'], acc: ['#9be3c8', '#f6d27a', '#f29a8a', '#a9c4ff'] }, midnight: { bg: ['#0b0f1e', '#121935'], acc: ['#7aa2ff', '#c792ff', '#ff8fb3', '#5ee6c8'] },
  blueprint: { bg: ['#0d3a66'], acc: ['#ffd166', '#7fe0ff', '#ff9a7a', '#c3f584'] },
};
/* Colour vision: palettes built so the four accents stay distinguishable (Okabe & Ito, Paul Tol), plus patterns. */
const EX_VISION = {
  normal: { label: 'Typical colour vision', desc: 'The look\'s own colours.' },
  deuteranopia: { label: 'Deuteranopia (green-weak, most common)', desc: 'Blue, orange, sky and purple; no red/green pairs.', acc: ['#56b4e9', '#e69f00', '#cc79a7', '#f0e442'], patterns: true },
  protanopia: { label: 'Protanopia (red-weak)', desc: 'Blue, orange, sky and purple; reds avoided.', acc: ['#0072b2', '#e69f00', '#56b4e9', '#cc79a7'], patterns: true },
  tritanopia: { label: 'Tritanopia (blue-yellow)', desc: 'Red, teal, magenta and grey; no blue/yellow pairs.', acc: ['#e8524a', '#1aa39a', '#d6439b', '#8c8c8c'], patterns: true },
  achromatopsia: { label: 'Achromatopsia (no colour)', desc: 'Light and dark only, with patterns, dashes and shapes.', acc: ['#ffffff', '#b5b5b5', '#808080', '#d9d9d9'], mono: true, patterns: true },
  contrast: { label: 'High contrast', desc: 'Black and white with bright yellow and cyan.', acc: ['#ffe600', '#00e5ff', '#ff6bd6', '#ffffff'], bg: ['#000000'], patterns: true },
};

/* ---------- colour maths (WCAG relative luminance and contrast ratio) ---------- */
const hexRgb = h => { h = String(h).replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); const n = parseInt(h.slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbHex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const lum = h => { const [r, g, b] = hexRgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const worst = (c, bgs) => Math.min(...bgs.map(b => contrast(c, b)));
const mix = (a, b, t) => { const A = hexRgb(a), B = hexRgb(b); return rgbHex(A.map((v, i) => v + (B[i] - v) * t)); };
/* Push a colour toward white or black (whichever helps) until it reaches the ratio against every background stop. */
function fixContrast(c, bgs, min) {
  if (worst(c, bgs) >= min) return c;
  const towards = bgs.reduce((s, b) => s + lum(b), 0) / bgs.length < 0.4 ? '#ffffff' : '#000000';
  for (let t = 0.05; t <= 1.001; t += 0.05) { const m = mix(c, towards, t); if (worst(m, bgs) >= min) return m; }
  return towards;
}
const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; };

/* All the colours a video uses, from its look, background and colour-vision choice. */
function exColors(p) {
  const theme = EX_THEME_COLORS[p.theme] || EX_THEME_COLORS.ink, vis = EX_VISION[(p.a11y || {}).vision] || EX_VISION.normal;
  const bgSel = p.background || {}, preset = bgSel.kind && EX_BACKGROUNDS[bgSel.kind] && EX_BACKGROUNDS[bgSel.kind][bgSel.id];
  let stops = (vis.bg || (preset ? preset.c : theme.bg)).slice();
  if (bgSel.kind === 'custom' && /^#[0-9a-f]{6}$/i.test(bgSel.color || '')) stops = [bgSel.color];
  // Text: whichever of near-white or near-black reads best on every stop. If a gradient mixes very light and very
  // dark, a soft scrim evens it out so text can still reach 4.5:1.
  const light = '#f6f7f5', dark = '#141517';
  let text = worst(light, stops) >= worst(dark, stops) ? light : dark, scrim = null;
  if (worst(text, stops) < 4.5) {
    const toward = text === light ? '#000000' : '#ffffff';
    for (let a = 0.1; a <= 0.8; a += 0.05) { const eff = stops.map(s => mix(s, toward, a)); if (worst(text, eff) >= 4.5) { scrim = rgba(toward, +a.toFixed(2)); stops = eff; break; } }
  }
  const onDark = text === light;
  let acc = (vis.acc || theme.acc).slice();
  if (vis.mono) acc = onDark ? ['#ffffff', '#c4c4c4', '#9a9a9a', '#e0e0e0'] : ['#111111', '#4a4a4a', '#6e6e6e', '#2c2c2c'];
  acc = acc.map((c, i) => fixContrast(c, stops, i === 0 ? 4.5 : 3.6));   // the main accent is used for text too
  const muted = fixContrast(mix(text, stops[0], 0.32), stops, 4.5), faint = fixContrast(mix(text, stops[0], 0.55), stops, 3);
  const css = preset && preset.c.length > 1 && !vis.bg ? (preset.radial ? `radial-gradient(circle at 30% 25%, ${preset.c.join(', ')})` : `linear-gradient(${preset.angle || 135}deg, ${preset.c.join(', ')})`) : stops[0];
  return { bg: (vis.bg || (preset ? preset.c : theme.bg))[0], bgCss: css, scrim, stops, text, muted, faint, acc, onDark, patterns: !!(vis.patterns || (p.a11y || {}).patterns), mono: !!vis.mono,
    card: rgba(text, onDark ? 0.06 : 0.05), line: rgba(text, onDark ? 0.12 : 0.13), dot: rgba(text, onDark ? 0.08 : 0.1), bg2: mix(stops[0], text, 0.06), accText: onDark ? '#0b0d0c' : '#ffffff' };
}
/* A check you can show in the editor: the weakest contrast in the current colours. */
function exContrastReport(p) {
  const c = exColors(p), items = [['Text', c.text, 4.5], ['Secondary text', c.muted, 4.5], ...c.acc.map((a, i) => [`Accent ${i + 1}`, a, i ? 3 : 4.5])];
  return items.map(([n, col, min]) => ({ name: n, color: col, ratio: Math.round(worst(col, c.stops) * 10) / 10, ok: worst(col, c.stops) >= min - 0.01 }));
}
