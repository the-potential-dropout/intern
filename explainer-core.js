'use strict';
/* Intern explainer core: shared by the renderer (explainer.html) and the app (explainer.js).
   Scene types and their fields, narration "beats", the timeline, a safe formula evaluator for plots and
   physics, a vector icon set, and a sanitizer for AI-written vector/HTML animations. */

/* ---------- scene types: what each one shows, its fields (for the editor) and which list it reveals ---------- */
const EX_TYPES = {
  title:      { label: 'Title',            icon: 'star',   items: null,     fields: [['title', 'text'], ['subtitle', 'text']] },
  bullets:    { label: 'Key points',       icon: 'list',   items: 'items',  fields: [['heading', 'text']], itemFields: [['text', 'text'], ['icon', 'icon']] },
  equation:   { label: 'Equation',         icon: 'sigma',  items: null,     fields: [['heading', 'text'], ['tex', 'tex'], ['caption', 'text']] },
  derivation: { label: 'Derivation',       icon: 'steps',  items: 'steps',  fields: [['heading', 'text']], itemFields: [['tex', 'tex'], ['note', 'text']] },
  plot:       { label: 'Graph',            icon: 'graph',  items: null,     fields: [['heading', 'text'], ['functions', 'functions'], ['x', 'range'], ['y', 'range'], ['xLabel', 'text'], ['yLabel', 'text'], ['markers', 'markers'], ['shade', 'shade']] },
  motion:     { label: 'Physics motion',   icon: 'orbit',  items: null,     fields: [['heading', 'text'], ['x', 'expr'], ['y', 'expr'], ['t', 'range'], ['xRange', 'range'], ['yRange', 'range'], ['object', 'select:ball,planet,car,rocket,particle'], ['vectors', 'vectors'], ['trail', 'bool'], ['ground', 'bool']] },
  chart:      { label: 'Chart',            icon: 'chart',  items: null,     fields: [['heading', 'text'], ['kind', 'select:bar,hbar,line,area,pie,donut'], ['labels', 'list'], ['series', 'series'], ['unit', 'text'], ['highlight', 'number']] },
  stats:      { label: 'Big numbers',      icon: 'hash',   items: 'items',  fields: [['heading', 'text']], itemFields: [['value', 'number'], ['unit', 'text'], ['label', 'text']] },
  diagram:    { label: 'Diagram',          icon: 'nodes',  items: 'nodes',  fields: [['heading', 'text'], ['layout', 'select:flow,cycle,hub,tree'], ['edges', 'edges']], itemFields: [['id', 'text'], ['label', 'text'], ['icon', 'icon']] },
  timeline:   { label: 'Timeline',         icon: 'clock',  items: 'events', fields: [['heading', 'text']], itemFields: [['date', 'text'], ['label', 'text']] },
  compare:    { label: 'Comparison',       icon: 'split',  items: 'rows',   fields: [['heading', 'text'], ['left', 'side'], ['right', 'side']], itemFields: [['left', 'text'], ['right', 'text']] },
  definition: { label: 'Definition',       icon: 'book',   items: null,     fields: [['term', 'text'], ['definition', 'textarea'], ['tex', 'tex']] },
  image:      { label: 'Picture',          icon: 'image',  items: null,     fields: [['heading', 'text'], ['prompt', 'textarea'], ['caption', 'text'], ['icon', 'icon']] },
  vector:     { label: 'Vector animation', icon: 'pen',    items: null,     fields: [['heading', 'text'], ['svg', 'code'], ['caption', 'text']] },
  html:       { label: 'HTML animation',   icon: 'code',   items: null,     fields: [['heading', 'text'], ['html', 'code'], ['css', 'code'], ['caption', 'text']] },
  code:       { label: 'Code',             icon: 'code',   items: null,     fields: [['heading', 'text'], ['language', 'text'], ['code', 'code']] },
  summary:    { label: 'Summary',          icon: 'check',  items: 'items',  fields: [['heading', 'text']], itemFields: [['text', 'text']] },
};
const EX_TRANSITIONS = {
  fade: 'Fade', push: 'Push left', rise: 'Push up', zoom: 'Zoom in', zoomout: 'Zoom out', wipe: 'Wipe', iris: 'Circle reveal',
  blur: 'Blur', flip: 'Flip', slide: 'Slide over', split: 'Split', diagonal: 'Diagonal wipe',
};
const EX_THEMES = { ink: 'Ink (dark)', paper: 'Paper (light)', chalk: 'Chalkboard', midnight: 'Midnight', blueprint: 'Blueprint' };
const EX_FORMATS = { h: { w: 1920, h: 1080, label: 'Horizontal 16:9' }, v: { w: 1080, h: 1920, label: 'Vertical 9:16' }, s: { w: 1080, h: 1080, label: 'Square 1:1' } };
const exFmt = p => EX_FORMATS[p && p.format] ? p.format : 'h';

/* ---------- narration beats: each spoken piece, who says it, and what it reveals ---------- */
const splitSentences = s => String(s || '').replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [];
const exDuo = p => !!(p && p.mode === 'duo' && p.hosts && p.hosts.A && p.hosts.B);
/* "Maya: So why? Leo: Because…" → [{who:'A', say:'So why?'}, {who:'B', say:'Because…'}] (two-host narration). */
function exTurns(text, p) {
  text = String(text || '').trim(); if (!text) return [];
  if (!exDuo(p)) return [{ who: 'A', say: text }];
  const esc = n => String(n || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[\\s"'])(${esc(p.hosts.A.name)}|${esc(p.hosts.B.name)}|Host\\s?[12AB]|[AB])\\s*:\\s*`, 'gi');
  const out = []; let m, last = 0, who = 'A';
  while ((m = re.exec(text))) {
    const before = text.slice(last, m.index).trim(); if (before) out.push({ who, say: before });
    const n = m[1].toLowerCase(); who = n === p.hosts.B.name.toLowerCase() || /^(host\s?(2|b)|b)$/.test(n) ? 'B' : 'A'; last = re.lastIndex;
  }
  const rest = text.slice(last).trim(); if (rest) out.push({ who, say: rest });
  return out;
}
/* Splits long narration into clips of whole sentences (one voice clip each). */
function exChunks(say) {
  const out = []; let chunk = '';
  for (const sent of splitSentences(say)) { if (chunk && (chunk + ' ' + sent).length > 320) { out.push(chunk.trim()); chunk = ''; } chunk += ' ' + sent; }
  if (chunk.trim()) out.push(chunk.trim());
  return out;
}
function exBeats(s, p) {
  const out = [], duo = exDuo(p);
  if (p && p.timing === 'fixed') return exFixedBeats(s, p);
  let n = 0;
  for (const t of exTurns(s.say, p)) for (const c of exChunks(t.say)) out.push({ key: 'say' + n++, who: t.who, say: c, duo });
  const ty = EX_TYPES[s.type], list = ty && ty.items ? s[ty.items] || [] : [];
  list.forEach((it, i) => {
    const parts = exTurns(it.say, p).flatMap(t => exChunks(t.say).map(c => ({ who: t.who, say: c })));
    if (!parts.length) out.push({ key: 'item' + i, item: i, say: '', duo });
    parts.forEach((pt, k) => out.push({ key: k ? `item${i}_${k}` : 'item' + i, item: i, who: pt.who, say: pt.say, duo }));
  });
  return out;
}
/* Videos made from a podcast: the audio already exists, so beats come from its lines and their recorded times. */
function exFixedBeats(s, p) {
  const L = s.lines || [], out = L.map((l, k) => ({ key: 'say' + k, who: l.who, say: l.say, at: l.at, dur: l.dur, fixed: true }));
  const ty = EX_TYPES[s.type], list = ty && ty.items ? s[ty.items] || [] : [];
  const t0 = (L[0] ? L[0].at : s._start || 0) + 0.6, t1 = Math.max(t0 + 1, (s._end || t0 + list.length * 2) - 1.2);
  list.forEach((it, i) => {
    const line = it.line != null ? L.find(l => l.n === +it.line) : null;
    out.push({ key: 'item' + i, item: i, say: '', at: line ? line.at : t0 + (t1 - t0) * i / Math.max(1, list.length), dur: 1, fixed: true });
  });
  return out;
}
const exSig = b => b.duo ? `${b.who}|${b.say}` : b.say;   // what a recorded clip must match to be reused
const wordsOf = s => (String(s || '').match(/\S+/g) || []).length;

/* ---------- timeline ---------- */
const EX_T = { gap: 0.32, tail: 0.9, outro: 3.2, intro: 0.5 };
function exTransitionDur(s, i) { return i === 0 ? 0.6 : Math.max(0.25, Math.min(1.6, +((s.transition || {}).dur) || 0.75)); }
/* Works out when every scene and narration beat starts. Clip lengths come from the recorded audio, or are
   estimated from the word count before recording. */
function exLayout(p) {
  if (p.timing === 'fixed') return exLayoutFixed(p);
  let t = 0;
  (p.scenes || []).forEach((s, i) => {
    const tr = exTransitionDur(s, i), beats = exBeats(s, p), audio = s.audio || {};
    s._start = t; s._tr = tr; s._index = i;
    let cur = t + tr + 0.25, prevWho = null;
    for (const b of beats) {
      const a = audio[b.key];
      b.dur = a && a.dur && a.text === exSig(b) ? a.dur : (b.say ? Math.max(0.8, wordsOf(b.say) / 2.55 + 0.2) : 1.4);
      if (b.duo && prevWho && b.who !== prevWho) cur -= 0.1;   // quicker hand-offs between the two hosts
      b.at = cur; cur += b.dur + EX_T.gap; if (b.say) prevWho = b.who;
    }
    s._beats = beats;
    const minDur = { title: 3.8, equation: 4.5, plot: 6, motion: 7, chart: 5, image: 5, vector: 5, html: 5 }[s.type] || 3.5;
    s._end = Math.max(cur - EX_T.gap + EX_T.tail, t + minDur + (s.extra || 0));
    t = s._end;
  });
  p._outroStart = t;
  p._dur = t + (p.outro === false ? 0.6 : EX_T.outro);
  return p;
}
function exLayoutFixed(p) {
  const S = p.scenes || [], end = +p.audioDur || 0;
  S.forEach((s, i) => { const L = s.lines || []; s._index = i; s._tr = exTransitionDur(s, i); s._start = i === 0 ? 0 : Math.max(0, (L[0] ? L[0].at : 0) - 0.45); });
  S.forEach((s, i) => { s._end = i < S.length - 1 ? S[i + 1]._start : Math.max(end, s._start + 3); s._beats = exBeats(s, p); });
  p._outroStart = S.length ? S[S.length - 1]._end : end;
  p._dur = p._outroStart + (p.outro === false ? 0.6 : EX_T.outro);
  return p;
}
const beatTime = (s, key) => { const b = (s._beats || []).find(x => x.key === key); return b ? b.at : s._start + s._tr + 0.25; };

/* ---------- safe formula evaluator (plots, physics). No eval: + - * / ^, functions, x, t, pi, e ---------- */
const EX_FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  exp: Math.exp, ln: Math.log, log: Math.log10, log2: Math.log2, sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, sign: Math.sign, min: Math.min, max: Math.max, pow: Math.pow };
function exCompile(src) {
  const toks = String(src).replace(/\*\*/g, '^').replace(/·|×/g, '*').replace(/π/g, 'pi').match(/\d*\.?\d+(?:e[+-]?\d+)?|[a-zA-Z_][a-zA-Z_0-9]*|[-+*/^(),]/g) || [];
  let i = 0;
  const peek = () => toks[i], take = () => toks[i++];
  function expr() { let f = term(); while (peek() === '+' || peek() === '-') { const op = take(), g = term(), a = f; f = op === '+' ? v => a(v) + g(v) : v => a(v) - g(v); } return f; }
  function term() {
    let f = unary();
    while (peek() === '*' || peek() === '/' || (peek() && /^[\d.a-zA-Z(]/.test(peek()) && !EX_STOP.has(peek()))) {   // implicit multiplication: 2x, 3sin(x)
      const op = peek() === '*' || peek() === '/' ? take() : '*', g = unary(), a = f;
      f = op === '*' ? v => a(v) * g(v) : v => a(v) / g(v);
    }
    return f;
  }
  function unary() { if (peek() === '-') { take(); const g = unary(); return v => -g(v); } if (peek() === '+') { take(); return unary(); } return power(); }
  function power() { const b = atom(); if (peek() === '^') { take(); const e = unary(); return v => Math.pow(b(v), e(v)); } return b; }
  function atom() {
    const t = take(); if (t === undefined) throw new Error('unexpected end');
    if (t === '(') { const f = expr(); if (take() !== ')') throw new Error('missing )'); return f; }
    if (/^[\d.]/.test(t)) { const n = parseFloat(t); return () => n; }
    if (t === 'pi') return () => Math.PI;
    if (t === 'e' && peek() !== '(') return () => Math.E;
    if (EX_FUNCS[t]) {
      if (take() !== '(') throw new Error(t + ' needs ( )');
      const args = [expr()]; while (peek() === ',') { take(); args.push(expr()); }
      if (take() !== ')') throw new Error('missing )');
      const fn = EX_FUNCS[t]; return v => fn(...args.map(a => a(v)));
    }
    if (/^[a-zA-Z_]\w*$/.test(t)) return v => (t in v ? v[t] : NaN);
    throw new Error('unexpected "' + t + '"');
  }
  const f = expr(); if (i < toks.length) throw new Error('unexpected "' + toks[i] + '"');
  return v => { try { const r = f(v || {}); return Number.isFinite(r) ? r : NaN; } catch { return NaN; } };
}
const EX_STOP = new Set(['+', '-', '*', '/', '^', ')', ',']);

/* ---------- vector icons (24×24, stroke) ---------- */
const EX_ICONS = {
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  atom: '<circle cx="12" cy="12" r="1.6"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  check: '<path d="M4 12.5 9.5 18 20 6.5"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', graph: '<path d="M3 3v18h18"/><path d="M6 15c3-8 6-8 8-3s4 5 7-4"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  heart: '<path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z"/>', leaf: '<path d="M5 21c0-9 5-15 15-16-1 10-7 15-15 16z"/><path d="M5 21 14 12"/>',
  rocket: '<path d="M5 15c-1 1-2 4-2 6 2 0 5-1 6-2M9 15l-3-3c2-6 7-9 14-9 0 7-3 12-9 14z"/><circle cx="15" cy="9" r="1.6"/>',
  magnet: '<path d="M6 3v8a6 6 0 0 0 12 0V3M6 7h4M14 7h4"/>', wave: '<path d="M2 12c2.5-5 5-5 7.5 0s5 5 7.5 0 3.5-3.5 5-2"/>',
  flask: '<path d="M9 3h6M10 3v6L4.5 19a1.4 1.4 0 0 0 1.2 2h12.6a1.4 1.4 0 0 0 1.2-2L14 9V3"/><path d="M7 15h10"/>',
  brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>',
  arrow: '<path d="M4 12h16M14 6l6 6-6 6"/>', alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',
  question: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17v.5"/>', dollar: '<path d="M12 2v20M17 6.5C16 5 14.3 4.5 12 4.5c-3 0-4.5 1.4-4.5 3.2 0 4.3 9.5 2.2 9.5 6.8 0 2-1.8 3.5-5 3.5-2.4 0-4.3-.8-5.2-2.3"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.6 3.3-6 6.5-6s6 2.4 6.5 6M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14c2 .7 3.3 2.9 3.5 6"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>', cloud: '<path d="M7 18a5 5 0 0 1-.6-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>', flame: '<path d="M12 22c4 0 7-2.7 7-6.6 0-4.4-4-6.4-4-11.4-3 2-4.6 4.6-4.8 7.6C9 10.5 8.6 9.2 8.5 8 6 10 5 12.6 5 15.4 5 19.3 8 22 12 22z"/>',
  drop: '<path d="M12 3s7 7.3 7 12a7 7 0 0 1-14 0c0-4.7 7-12 7-12z"/>', cube: '<path d="m12 2 9 5v10l-9 5-9-5V7z"/><path d="m3 7 9 5 9-5M12 12v10"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>', link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', code: '<path d="m8 6-6 6 6 6M16 6l6 6-6 6M14 4l-4 16"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  sigma: '<path d="M18 4H6l7 8-7 8h12"/>', steps: '<path d="M4 20h5v-5h5v-5h5V5"/>', orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="5"/><circle cx="21" cy="11" r="1.4"/>',
  hash: '<path d="M5 9h15M4 15h15M10 3 8 21M16 3l-2 18"/>', nodes: '<circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="5" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M7.3 11 16.7 6M7.3 13l9.4 5"/>',
  split: '<path d="M12 3v18M4 7h5M4 12h5M4 17h5M15 7h5M15 12h5M15 17h5"/>', image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  pen: '<path d="M4 20l4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/><path d="M14 7l3 3"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.5M4.5 12h.5M4.5 18h.5"/>',
  planet: '<circle cx="12" cy="12" r="5"/><ellipse cx="12" cy="12" rx="10.5" ry="3.4" transform="rotate(-20 12 12)"/>', music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>', home: '<path d="M3 11 12 4l9 7M5 10v10h14V10"/>', car: '<path d="M3 16v-4l2-5h14l2 5v4z"/><circle cx="7" cy="16.5" r="2"/><circle cx="17" cy="16.5" r="2"/>',
  dna: '<path d="M7 3c0 6 10 6 10 12s-10 3-10 6M17 3c0 6-10 6-10 12s10 3 10 6M8 7h8M8 17h8"/>', microscope: '<path d="M6 21h12M9 17h6M12 17v-3M10 4l4 0 0 6-4 0zM14 10a5 5 0 0 1 2 7"/>',
};
const exIcon = (name, cls = '') => `<svg class="exi ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${EX_ICONS[name] || EX_ICONS.star}</svg>`;

/* ---------- sanitizer for AI-written vector / HTML animations: no scripts, no outside links ---------- */
function exSanitize(markup, kind) {
  const doc = new DOMParser().parseFromString(kind === 'svg' ? `<div>${markup}</div>` : `<div>${markup}</div>`, 'text/html');
  doc.querySelectorAll('script,iframe,object,embed,link,meta,base,form,input,button,textarea,select,audio,video').forEach(n => n.remove());
  doc.querySelectorAll('*').forEach(n => {
    for (const a of [...n.attributes]) {
      const name = a.name.toLowerCase(), v = a.value.trim().toLowerCase();
      if (name.startsWith('on')) n.removeAttribute(a.name);
      else if ((name === 'href' || name === 'xlink:href' || name === 'src') && !(v.startsWith('#') || v.startsWith('data:image/'))) n.removeAttribute(a.name);
      else if (name === 'style' && /url\s*\(\s*['"]?(?!#|data:image)/i.test(a.value)) n.removeAttribute(a.name);
    }
  });
  doc.querySelectorAll('style').forEach(st => { st.textContent = st.textContent.replace(/@import[^;]*;?/gi, '').replace(/url\s*\(\s*['"]?(?!#|data:image)[^)]*\)/gi, 'none'); });
  return doc.body.firstChild.innerHTML;
}
const exEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
