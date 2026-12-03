'use strict';
/* Intern explainer renderer. Builds every scene of a project as HTML/SVG/MathML and drives all motion from one
   clock: every animation is a paused Web Animation (or a "tick" function) set to the exact time, so the live
   preview and the exported MP4 frames are identical. Exposes window.EX: load(project), seek(t), seekAsync(t),
   play(), pause(), and talks to the app over postMessage. */
const EX = { p: null, anims: [], rel: [], ticks: [], svgClocks: [], t: 0, dur: 0, ready: false, playing: false, audio: null, flat: [] };
const EASE = 'cubic-bezier(.16,1,.3,1)', EASE_IO = 'cubic-bezier(.65,0,.35,1)', LINEAR = 'linear';
const PAL = ['var(--accent)', 'var(--accent2)', 'var(--accent3)', 'var(--accent4)'];
const qs = new URLSearchParams(location.search), RENDER = qs.has('render'), EMBED = qs.has('embed');
const stage = document.getElementById('stage');
const div = (cls, html = '') => { const d = document.createElement('div'); if (cls) d.className = cls; d.innerHTML = html; return d; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmtNum = v => { if (Math.abs(v) < 1e-9) v = 0; const a = Math.abs(v); const s = a >= 100 ? Math.round(v).toLocaleString('en-US') : a >= 10 ? (Math.round(v * 10) / 10).toLocaleString('en-US') : (Math.round(v * 100) / 100).toLocaleString('en-US'); return s; };
const svgEl = (tag, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

/* ---------- motion primitives (the house style) ---------- */
function anim(el, kf, start, dur, o = {}) {
  if (!el) return null;
  const a = el.animate(kf, { delay: start * 1000, duration: Math.max(1, dur * 1000), fill: o.fill || 'backwards', easing: o.easing || EASE });
  a.pause(); EX.anims.push(a); return a;
}
const REV = {
  rise: [{ opacity: 0, transform: 'translateY(36px)', filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }],
  fade: [{ opacity: 0 }, { opacity: 1 }],
  pop: [{ opacity: 0, transform: 'scale(.78)' }, { opacity: 1, transform: 'scale(1)' }],
  left: [{ opacity: 0, transform: 'translateX(-56px)' }, { opacity: 1, transform: 'none' }],
  right: [{ opacity: 0, transform: 'translateX(56px)' }, { opacity: 1, transform: 'none' }],
  drop: [{ opacity: 0, transform: 'translateY(-34px)' }, { opacity: 1, transform: 'none' }],
  wipe: [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }],
  blur: [{ opacity: 0, filter: 'blur(14px)' }, { opacity: 1, filter: 'blur(0px)' }],
};
const reveal = (el, kind, at, dur = 0.8) => anim(el, EX.reduce && kind !== 'wipe' ? REV.fade : REV[kind] || REV.rise, at, dur);   // reduced motion: gentle fades only
const draw = (el, at, dur, easing = EASE_IO) => { el.setAttribute('pathLength', '1'); el.style.strokeDasharray = '1'; return anim(el, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], at, dur, { easing }); };
const tick = fn => EX.ticks.push(fn);
/* Colour-blind support: series also differ by pattern (bars, slices) and dash style (lines). */
let patSeq = 0;
function patFill(svg, i, color) {
  if (!EX.C || !EX.C.patterns || i === 0) return color;
  const id = 'pt' + (++patSeq), k = (i - 1) % 4, bg = EX.C.stops[0];
  let defs = svg.querySelector('defs'); if (!defs) defs = svg.insertBefore(svgEl('defs'), svg.firstChild);
  const pt = svgEl('pattern', { id, patternUnits: 'userSpaceOnUse', width: 18, height: 18, patternTransform: `rotate(${[45, -45, 0, 0][k]})` });
  pt.appendChild(svgEl('rect', { width: 18, height: 18, fill: color }));
  if (k < 2) pt.appendChild(svgEl('rect', { width: 6, height: 18, fill: bg, opacity: 0.6 }));
  else if (k === 2) pt.appendChild(svgEl('circle', { cx: 9, cy: 9, r: 3.6, fill: bg, opacity: 0.65 }));
  else { pt.appendChild(svgEl('rect', { width: 18, height: 5, fill: bg, opacity: 0.6 })); pt.appendChild(svgEl('rect', { width: 5, height: 18, fill: bg, opacity: 0.6 })); }
  defs.appendChild(pt); return `url(#${id})`;
}
const dashFor = i => EX.C && EX.C.patterns ? ['none', '22 12', '5 11', '28 9 5 9'][i % 4] : 'none';
const swatchCss = (i, color) => EX.C && EX.C.patterns && i ? `background:repeating-linear-gradient(${[45, -45, 0, 90][(i - 1) % 4]}deg, ${color} 0 6px, transparent 6px 10px);outline:2px solid ${color}` : `background:${color}`;
const wordsHtml = text => String(text || '').split(/(\s+)/).map(w => /^\s+$/.test(w) ? w : w ? (/^\*.+\*$/.test(w) ? `<span class="w em">${exEsc(w.slice(1, -1))}</span>` : `<span class="w">${exEsc(w)}</span>`) : '').join('');
const texHtml = (tex, display = true) => { try { return tex2mml(String(tex || ''), display); } catch { return `<code>${exEsc(tex)}</code>`; } };
/* The parts of an equation, in reading order, to reveal one by one. */
function mathChunks(root) {
  const m = root.querySelector('math'); if (!m) return [];
  let row = m.firstElementChild;
  while (row && row.children.length === 1 && /^(mrow|mstyle)$/i.test(row.firstElementChild.tagName)) row = row.firstElementChild;
  let kids = row ? [...row.children] : [];
  if (kids.length === 1 && kids[0].children.length > 1 && !/tex-(boxed|hl|cancel)/.test(kids[0].getAttribute('class') || '')) kids = [...kids[0].children];
  return kids;
}
function revealMath(root, at, span) {
  const ch = mathChunks(root); if (!ch.length) { reveal(root, 'blur', at, 0.8); return at + 0.8; }
  const step = Math.min(0.22, span / ch.length);
  ch.forEach((c, i) => anim(c, [{ opacity: 0, filter: 'blur(10px)', transform: 'translateY(.22em)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], at + i * step, 0.7));
  return at + ch.length * step + 0.7;
}
/* Kicker + headline (word by word) + the signature underline. */
function header(el, s, at, kicker) {
  const k = div('kicker', exEsc(kicker)), h = document.createElement('h2'), u = div('uline');
  h.className = 'heading'; h.innerHTML = wordsHtml(s.heading || '');
  el.append(k); if (s.heading) el.append(h, u);
  reveal(k, 'left', at, 0.6);
  h.querySelectorAll('.w').forEach((w, i) => reveal(w, 'rise', at + 0.08 + i * 0.055, 0.85));
  anim(u, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], at + 0.3, 1.0, { easing: EASE });
}

/* ---------- transitions between scenes ---------- */
function transition(type) {
  if (EX.reduce) type = 'fade';
  const T = {
    fade: { i: [{ opacity: 0 }, { opacity: 1 }], o: [{ opacity: 1 }, { opacity: 0 }] },
    push: { i: [{ transform: 'translateX(100%)' }, { transform: 'none' }], o: [{ transform: 'none' }, { transform: 'translateX(-100%)' }], e: EASE_IO },
    rise: { i: [{ transform: 'translateY(100%)' }, { transform: 'none' }], o: [{ transform: 'none' }, { transform: 'translateY(-100%)' }], e: EASE_IO },
    zoom: { i: [{ opacity: 0, transform: 'scale(1.18)' }, { opacity: 1, transform: 'none' }], o: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.86)' }] },
    zoomout: { i: [{ opacity: 0, transform: 'scale(.84)' }, { opacity: 1, transform: 'none' }], o: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.16)' }] },
    wipe: { i: [{ clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0%)' }], o: [{ filter: 'brightness(1)' }, { filter: 'brightness(.55)' }], e: EASE_IO },
    iris: { i: [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }], o: [{ opacity: 1 }, { opacity: .4 }], e: EASE_IO },
    blur: { i: [{ opacity: 0, filter: 'blur(28px)' }, { opacity: 1, filter: 'blur(0px)' }], o: [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(28px)' }] },
    flip: { i: [{ opacity: 0, transform: 'perspective(2600px) rotateY(-75deg)' }, { opacity: 1, transform: 'perspective(2600px) rotateY(0deg)' }], o: [{ opacity: 1, transform: 'perspective(2600px) rotateY(0deg)' }, { opacity: 0, transform: 'perspective(2600px) rotateY(75deg)' }], e: EASE_IO },
    slide: { i: [{ transform: 'translateX(100%)', boxShadow: '-40px 0 80px rgba(0,0,0,.4)' }, { transform: 'none', boxShadow: '-40px 0 80px rgba(0,0,0,0)' }], o: [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'scale(.94)', filter: 'brightness(.5)' }], e: EASE_IO },
    split: { i: [{ clipPath: 'inset(50% 0 50% 0)' }, { clipPath: 'inset(0% 0 0% 0)' }], o: [{ opacity: 1 }, { opacity: .3 }], e: EASE_IO },
    diagonal: { i: [{ clipPath: 'polygon(0 0, 0 0, 0 0)' }, { clipPath: 'polygon(0 0, 220% 0, 0 220%)' }], o: [{ opacity: 1 }, { opacity: .35 }], e: EASE_IO },
  };
  return T[type] || T.fade;
}

/* ---------- scene builders ---------- */
const B = {};
B.title = (el, s, c) => {
  el.classList.add('sc-title');
  const k = div('kicker', exEsc(s.kicker || 'Explainer')), h = div('big', wordsHtml(s.title || EX.p.title || '')), sub = div('sub', exEsc(s.subtitle || ''));
  el.append(k, h, div('uline'), sub);
  const at = c.in;
  reveal(k, 'left', at, 0.7);
  h.querySelectorAll('.w').forEach((w, i) => anim(w, [{ opacity: 0, transform: 'translateY(60px) rotate(2deg)', filter: 'blur(10px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }], at + 0.15 + i * 0.08, 1.1));
  anim(el.querySelector('.uline'), [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], at + 0.6, 1.1);
  reveal(sub, 'rise', at + 0.9, 0.9);
  // Decorative orbit: rings draw, dots travel
  const d = svgEl('svg', { class: 'deco', viewBox: '0 0 520 520' });
  const rings = [230, 170, 110].map((r, i) => d.appendChild(svgEl('circle', { cx: 260, cy: 260, r, class: i === 1 ? 'd2' : '', opacity: 0.55 - i * 0.1 })));
  const dots = [0, 1, 2].map(i => d.appendChild(svgEl('circle', { r: 9 - i * 2, class: 'dot' })));
  el.appendChild(d);
  rings.forEach((r, i) => draw(r, at + 0.3 + i * 0.25, 1.6));
  reveal(d, 'fade', at, 1);
  tick(t => dots.forEach((dt, i) => { const r = [230, 170, 110][i], a = (t - at) * (0.35 + i * 0.22) + i * 2; dt.setAttribute('cx', 260 + r * Math.cos(a)); dt.setAttribute('cy', 260 + r * Math.sin(a)); }));
};
B.bullets = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'Key points');
  const box = div('content'), list = div('blist'); box.append(list); el.append(box);
  (s.items || []).forEach((it, i) => {
    const row = div('bitem', `<span class="bar"></span><span class="ib">${exIcon(it.icon || ['bulb', 'target', 'bolt', 'check', 'star', 'gear'][i % 6])}</span><span class="tx">${exEsc(it.text)}</span>`);
    list.append(row);
    const at = beatTime(s, 'item' + i);
    reveal(row, 'left', at, 0.8);
    anim(row.querySelector('.ib'), REV.pop, at + 0.15, 0.7);
    anim(row.querySelector('.bar'), [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], at + 0.2, 0.6);
    const next = (s._beats.find(b => b.key === 'item' + (i + 1)) || {}).at;
    if (next) anim(row, [{ opacity: 1 }, { opacity: 0.5 }], next, 0.6, { fill: 'forwards' });
  });
};
B.equation = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'The equation');
  const box = div('content'), wrap = div('eqwrap', texHtml(s.tex)); box.append(wrap);
  const rect = svgEl('svg', { class: 'eqbox', preserveAspectRatio: 'none' }); rect.appendChild(svgEl('rect', { x: 2, y: 2, width: 'calc(100% - 4px)', height: 'calc(100% - 4px)', rx: 28 }));
  wrap.appendChild(rect);
  const cap = div('eqcap', exEsc(s.caption || '')); if (s.caption) box.append(cap);
  el.append(box);
  const b0 = s._beats[0] || { at: c.in + 0.6, dur: 3 };
  const end = revealMath(wrap, b0.at, Math.min(2.6, b0.dur * 0.6));
  const r = rect.querySelector('rect'); r.setAttribute('width', '99.6%'); r.setAttribute('height', '99%');
  draw(r, end + 0.1, 1.2);
  reveal(cap, 'rise', end + 0.4, 0.9);
};
B.derivation = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'Derivation');
  const view = div('dview'), track = div('dtrack'); view.append(track); el.append(view);
  const row = exFmt(EX.p) === 'v' ? 230 : exFmt(EX.p) === 's' ? 140 : 150; el.style.setProperty('--row', row + 'px');
  const steps = s.steps || [];
  const visible = Math.max(2, Math.floor((view.clientHeight - 70) / row) || (exFmt(EX.p) === 'v' ? 5 : 4));
  steps.forEach((st, i) => {
    const r = div('dstep' + (i === steps.length - 1 && steps.length > 1 && !(st.tex || '').includes('boxed') ? ' final' : ''), `<span class="n">${i + 1}</span><span class="eq">${texHtml(st.tex)}</span>${st.note ? `<span class="note">${exEsc(st.note)}</span>` : ''}`);
    track.append(r);
    const at = beatTime(s, 'item' + i), b = s._beats.find(x => x.key === 'item' + i) || { dur: 1.5 };
    reveal(r, 'fade', at - 0.05, 0.3);   // nothing of a step shows before it's spoken
    anim(r.querySelector('.n'), REV.pop, at, 0.6);
    const end = revealMath(r.querySelector('.eq'), at + 0.1, Math.min(1.6, b.dur * 0.55));
    if (st.note) reveal(r.querySelector('.note'), 'right', Math.min(end, at + 1.2), 0.8);
    if (i >= visible) anim(track, [{ transform: `translateY(${-(i - visible) * row}px)` }, { transform: `translateY(${-(i - visible + 1) * row}px)` }], at - 0.1, 0.8, { fill: 'forwards', easing: EASE_IO });
    if (i > 0) anim(track.children[i - 1], [{ opacity: 1 }, { opacity: 0.42 }], at, 0.6, { fill: 'forwards' });
  });
};
/* Shared plot frame: axes, grid, ticks; returns world→screen mapping. */
function niceStep(span, n) { const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }
function plotFrame(svg, W, H, xr, yr, at, s, pad = { l: 96, r: 40, t: 30, b: 76 }) {
  const X = x => pad.l + (x - xr[0]) / (xr[1] - xr[0]) * (W - pad.l - pad.r), Y = y => H - pad.b - (y - yr[0]) / (yr[1] - yr[0]) * (H - pad.t - pad.b);
  const g = svgEl('g'); svg.appendChild(g);
  const xs = niceStep(xr[1] - xr[0], W > 1200 ? 10 : 6), ys = niceStep(yr[1] - yr[0], 6);
  let k = 0;
  for (let x = Math.ceil(xr[0] / xs) * xs; x <= xr[1] + 1e-9; x += xs) {
    const l = g.appendChild(svgEl('line', { x1: X(x), x2: X(x), y1: pad.t, y2: H - pad.b, class: 'grid' })); reveal(l, 'fade', at + 0.03 * k, 0.6);
    const tx = g.appendChild(svgEl('text', { x: X(x), y: H - pad.b + 40, 'text-anchor': 'middle', class: 'tick' })); tx.textContent = fmtNum(x); reveal(tx, 'fade', at + 0.03 * k++, 0.6);
  }
  for (let y = Math.ceil(yr[0] / ys) * ys; y <= yr[1] + 1e-9; y += ys) {
    const l = g.appendChild(svgEl('line', { x1: pad.l, x2: W - pad.r, y1: Y(y), y2: Y(y), class: 'grid' })); reveal(l, 'fade', at + 0.03 * k, 0.6);
    const ty = g.appendChild(svgEl('text', { x: pad.l - 18, y: Y(y) + 8, 'text-anchor': 'end', class: 'tick' })); ty.textContent = fmtNum(y); reveal(ty, 'fade', at + 0.03 * k++, 0.6);
  }
  const ax0 = clamp(Y(0), pad.t, H - pad.b), ay0 = clamp(X(0), pad.l, W - pad.r);
  draw(g.appendChild(svgEl('path', { d: `M${pad.l} ${ax0} H${W - pad.r}`, class: 'axis' })), at + 0.1, 0.9);
  draw(g.appendChild(svgEl('path', { d: `M${ay0} ${H - pad.b} V${pad.t}`, class: 'axis' })), at + 0.2, 0.9);
  if (s.xLabel) { const t = g.appendChild(svgEl('text', { x: W - pad.r, y: ax0 - 18, 'text-anchor': 'end', class: 'alabel' })); t.textContent = s.xLabel; reveal(t, 'fade', at + 0.7, 0.6); }
  if (s.yLabel) { const t = g.appendChild(svgEl('text', { x: ay0 + 18, y: pad.t + 26, class: 'alabel' })); t.textContent = s.yLabel; reveal(t, 'fade', at + 0.8, 0.6); }
  return { X, Y };
}
const cleanExpr = e => String(e || '').replace(/^\s*(y|f\s*\(\s*x\s*\)|[a-z]\s*\(\s*[xt]\s*\))\s*=\s*/i, '');
B.plot = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'Graph');
  const wrap = div('plotwrap'), legend = div('legend'); el.append(wrap); wrap.append(legend);
  const W = wrap.clientWidth || 1600, H = wrap.clientHeight || 700, svg = svgEl('svg', { class: 'plot', viewBox: `0 0 ${W} ${H}` }); wrap.prepend(svg);
  const vars = s.vars || {}, fns = (s.functions || (s.fn ? [{ expr: s.fn }] : [])).map((f, i) => ({ ...(typeof f === 'string' ? { expr: f } : f), f: exCompile(cleanExpr(typeof f === 'string' ? f : f.expr)), color: (f && f.color) || PAL[i % 4] }));
  const xr = (s.x && s.x.length === 2) ? s.x.map(Number) : [-5, 5];
  let yr = (s.y && s.y.length === 2) ? s.y.map(Number) : null;
  if (!yr) { const ys = []; fns.forEach(f => { for (let i = 0; i <= 200; i++) { const v = f.f({ ...vars, x: xr[0] + (xr[1] - xr[0]) * i / 200 }); if (Number.isFinite(v)) ys.push(v); } }); ys.sort((a, b) => a - b);
    const lo = ys[Math.floor(ys.length * 0.03)] ?? -1, hi = ys[Math.floor(ys.length * 0.97)] ?? 1, padv = (hi - lo || 2) * 0.15; yr = [Math.min(lo - padv, 0), Math.max(hi + padv, 0)]; }
  const at = c.in + 0.3, { X, Y } = plotFrame(svg, W, H, xr, yr, at, s);
  const sceneLen = s._end - at, drawDur = clamp(sceneLen * 0.3, 1.6, 3.6);
  fns.forEach((f, i) => {
    let d = '', pen = false, prevY = null; const N = 480;
    for (let k = 0; k <= N; k++) {
      const x = xr[0] + (xr[1] - xr[0]) * k / N, y = f.f({ ...vars, x });
      const ok = Number.isFinite(y) && y > yr[0] - (yr[1] - yr[0]) * 3 && y < yr[1] + (yr[1] - yr[0]) * 3 && !(prevY !== null && Math.abs(y - prevY) > (yr[1] - yr[0]) * 1.5);
      if (ok) { d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(clamp(y, yr[0] - (yr[1] - yr[0]), yr[1] + (yr[1] - yr[0]))).toFixed(1)} `; pen = true; } else pen = false;
      prevY = Number.isFinite(y) ? y : null;
    }
    const clip = svgEl('clipPath', { id: `cp${s._index}_${i}` }); clip.appendChild(svgEl('rect', { x: 96, y: 0, width: W - 136, height: H - 76 })); svg.appendChild(clip);
    const p = svg.appendChild(svgEl('path', { d, class: 'curve', stroke: f.color, 'clip-path': `url(#cp${s._index}_${i})` }));
    if (dashFor(i) !== 'none') { const dp = svg.appendChild(svgEl('path', { d, class: 'curve', stroke: EX.C.stops[0], 'stroke-dasharray': dashFor(i), 'stroke-width': 7, 'clip-path': `url(#cp${s._index}_${i})` })); draw(dp, at + 0.8 + i * 0.6, drawDur); }
    draw(p, at + 0.8 + i * 0.6, drawDur);
    const lab = f.label || f.tex || (f.expr ? 'y = ' + cleanExpr(f.expr) : '');
    if (lab) { const lg = div('lg', `<i style="${swatchCss(i, f.color)}"></i>${f.tex ? texHtml(f.tex, false) : exEsc(lab)}`); legend.append(lg); reveal(lg, 'right', at + 0.8 + i * 0.6, 0.8); }
  });
  if (s.shade && fns[s.shade.fn || 0]) {
    const f = fns[s.shade.fn || 0], a = +s.shade.from, b = +s.shade.to; let d = `M${X(a)} ${Y(0)} `;
    for (let k = 0; k <= 160; k++) { const x = a + (b - a) * k / 160, y = f.f({ ...vars, x }); if (Number.isFinite(y)) d += `L${X(x)} ${Y(clamp(y, yr[0], yr[1]))} `; }
    const ar = svg.appendChild(svgEl('path', { d: d + `L${X(b)} ${Y(0)} Z`, class: 'area', fill: f.color }));
    anim(ar, [{ clipPath: 'inset(0 100% 0 0)', opacity: 0 }, { clipPath: 'inset(0 0% 0 0)', opacity: 1 }], at + 1 + drawDur, 1.2);
    if (s.shade.label) { const t = svg.appendChild(svgEl('text', { x: X((a + b) / 2), y: Y(0) - 30, 'text-anchor': 'middle', class: 'mlabel' })); t.textContent = s.shade.label; reveal(t, 'fade', at + 1.8 + drawDur, 0.6); }
  }
  (s.markers || []).forEach((m, i) => {
    const f = fns[m.fn || 0]; if (!f) return; const y = m.y != null ? +m.y : f.f({ ...vars, x: +m.x });
    if (!Number.isFinite(y)) return;
    const g = svg.appendChild(svgEl('g')), cx = X(+m.x), cy = Y(y);
    g.appendChild(svgEl('circle', { cx, cy, r: 13, fill: PAL[(i + 1) % 4], class: 'marker' }));
    if (m.label) { const t = g.appendChild(svgEl('text', { x: cx + 22, y: cy - 22, class: 'mlabel' })); t.textContent = m.label; }
    g.style.transformOrigin = `${cx}px ${cy}px`; anim(g, REV.pop, at + 1 + drawDur + 0.3 + i * 0.35, 0.6);
  });
  // A tracer dot glides along the first curve once it's drawn.
  if (fns[0]) {
    const dot = svg.appendChild(svgEl('circle', { r: 14, fill: fns[0].color, class: 'tracer' })), t0 = at + 0.8 + drawDur, t1 = s._end - 0.4;
    tick(t => { const k = clamp((t - t0) / Math.max(0.5, t1 - t0), 0, 1), x = xr[0] + (xr[1] - xr[0]) * (0.5 - 0.5 * Math.cos(k * Math.PI)), y = fns[0].f({ ...vars, x });
      const ok = t > t0 && Number.isFinite(y) && y >= yr[0] && y <= yr[1]; dot.style.opacity = ok ? 1 : 0; if (ok) { dot.setAttribute('cx', X(x)); dot.setAttribute('cy', Y(y)); } });
  }
};
B.motion = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'Motion');
  const wrap = div('plotwrap'); el.append(wrap);
  const W = wrap.clientWidth || 1600, H = wrap.clientHeight || 700, svg = svgEl('svg', { class: 'plot', viewBox: `0 0 ${W} ${H}` }); wrap.append(svg);
  const vars = s.vars || {}, fx = exCompile(cleanExpr(s.x || 't')), fy = exCompile(cleanExpr(s.y || '0'));
  const tr = (s.t && s.t.length === 2) ? s.t.map(Number) : [0, 5];
  const pts = []; for (let k = 0; k <= 300; k++) { const tt = tr[0] + (tr[1] - tr[0]) * k / 300; pts.push([fx({ ...vars, t: tt }), fy({ ...vars, t: tt }), tt]); }
  const good = pts.filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const span = (a, b) => { const lo = Math.min(...a), hi = Math.max(...a), pd = (hi - lo || 2) * 0.12; return [lo - pd, hi + pd]; };
  const xr = s.xRange && s.xRange.length === 2 ? s.xRange.map(Number) : span(good.map(p => p[0]));
  let yr = s.yRange && s.yRange.length === 2 ? s.yRange.map(Number) : span(good.map(p => p[1])); if (s.ground !== false && yr[0] > 0) yr = [0 - (yr[1] - yr[0]) * 0.05, yr[1]];
  const at = c.in + 0.3, { X, Y } = plotFrame(svg, W, H, xr, yr, at, s);
  if (s.ground) draw(svg.appendChild(svgEl('path', { d: `M96 ${Y(0)} H${W - 40}`, class: 'ground' })), at + 0.3, 0.8);
  const trail = svg.appendChild(svgEl('polyline', { class: 'trail', stroke: 'var(--accent)' }));
  const vecs = (s.vectors || []).map((v, i) => ({ ...v, fdx: exCompile(cleanExpr(v.dx || '0')), fdy: exCompile(cleanExpr(v.dy || '0')), color: v.color || PAL[(i + 1) % 4],
    line: svg.appendChild(svgEl('path', { class: 'vec', stroke: v.color || PAL[(i + 1) % 4] })), lab: svg.appendChild(svgEl('text', { class: 'mlabel', fill: v.color || PAL[(i + 1) % 4] })) }));
  let vmax = 1e-9; vecs.forEach(v => good.forEach(p => { const m = Math.hypot(v.fdx({ ...vars, t: p[2] }), v.fdy({ ...vars, t: p[2] })); if (Number.isFinite(m)) vmax = Math.max(vmax, m); }));
  const vscale = (Math.min(W, H) * 0.22) / vmax;
  const kind = s.object || 'ball', obj = svg.appendChild(svgEl('g'));
  if (kind === 'planet') { obj.appendChild(svgEl('circle', { r: 26, fill: 'var(--accent2)' })); obj.appendChild(svgEl('ellipse', { rx: 44, ry: 12, fill: 'none', stroke: 'var(--text)', 'stroke-width': 3, transform: 'rotate(-20)' })); }
  else if (kind === 'car' || kind === 'rocket') { const ic = svgEl('g', { transform: 'translate(-28,-28) scale(2.35)', stroke: 'var(--accent)', fill: 'none', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); ic.innerHTML = EX_ICONS[kind]; obj.appendChild(ic); }
  else { obj.appendChild(svgEl('circle', { r: kind === 'particle' ? 12 : 24, fill: 'var(--accent)' })); obj.appendChild(svgEl('circle', { r: kind === 'particle' ? 22 : 40, fill: 'var(--accent)', opacity: 0.18 })); }
  const read = div('readout'); wrap.append(read); reveal(read, 'fade', at + 0.9, 0.6);
  if (s.center) { const cc = svg.appendChild(svgEl('circle', { cx: X(+s.center[0] || 0), cy: Y(+s.center[1] || 0), r: 30, fill: 'var(--accent2)' })); reveal(cc, 'fade', at + 0.5, 0.6); }
  const t0 = at + 1.1, t1 = Math.max(t0 + 2, s._end - 0.7);
  tick(t => {
    const k = clamp((t - t0) / (t1 - t0), 0, 1), simT = tr[0] + (tr[1] - tr[0]) * k, x = fx({ ...vars, t: simT }), y = fy({ ...vars, t: simT });
    const vis = t >= t0 - 0.4; obj.style.opacity = vis ? 1 : 0;
    if (Number.isFinite(x) && Number.isFinite(y)) obj.setAttribute('transform', `translate(${X(x)},${Y(y)})`);
    if (s.trail !== false) trail.setAttribute('points', good.filter(p => p[2] <= simT).map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' '));
    vecs.forEach(v => { const dx = v.fdx({ ...vars, t: simT }), dy = v.fdy({ ...vars, t: simT }), x1 = X(x), y1 = Y(y), x2 = x1 + dx * vscale, y2 = y1 - dy * vscale, a = Math.atan2(y2 - y1, x2 - x1);
      const ok = vis && Number.isFinite(x2) && Math.hypot(x2 - x1, y2 - y1) > 4;
      v.line.setAttribute('d', ok ? `M${x1} ${y1} L${x2} ${y2} M${x2} ${y2} L${x2 - 18 * Math.cos(a - 0.45)} ${y2 - 18 * Math.sin(a - 0.45)} M${x2} ${y2} L${x2 - 18 * Math.cos(a + 0.45)} ${y2 - 18 * Math.sin(a + 0.45)}` : '');
      v.lab.setAttribute('x', x2 + 12); v.lab.setAttribute('y', y2 - 10); v.lab.textContent = ok ? (v.label || '') : ''; });
    read.innerHTML = `t = <b>${simT.toFixed(2)}</b>${s.unitT ? ' ' + exEsc(s.unitT) : ' s'}<br>x = <b>${Number.isFinite(x) ? x.toFixed(2) : '–'}</b> · y = <b>${Number.isFinite(y) ? y.toFixed(2) : '–'}</b>`;
  });
};
B.chart = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'In numbers');
  const wrap = div('plotwrap chart'), legend = div('legend'); el.append(wrap); wrap.append(legend);
  const W = wrap.clientWidth || 1600, H = wrap.clientHeight || 700, svg = svgEl('svg', { class: 'plot chart', viewBox: `0 0 ${W} ${H}` }); wrap.prepend(svg);
  const labels = s.labels || [], series = (s.series && s.series.length ? s.series : [{ name: '', values: s.values || [] }]).map((x, i) => ({ ...x, values: (x.values || []).map(Number), color: x.color || PAL[i % 4] }));
  const kind = s.kind || 'bar', at = c.in + 0.4, unit = s.unit ? (/^[A-Za-z]/.test(s.unit) ? ' ' + s.unit : s.unit) : '', hl = s.highlight != null ? +s.highlight : -1;
  const countUp = (txt, v, start, dur = 1.2, suffix = unit) => tick(t => { const k = clamp((t - start) / dur, 0, 1), e = 1 - Math.pow(1 - k, 3); txt.textContent = t < start ? '' : fmtNum(v * e) + suffix; });
  if (series.length > 1) series.forEach((sr, i) => { const lg = div('lg', `<i style="${swatchCss(i, sr.color)}"></i>${exEsc(sr.name)}`); legend.append(lg); reveal(lg, 'right', at + 0.3 + i * 0.15, 0.7); });
  if (kind === 'pie' || kind === 'donut') {
    const vals = series[0].values, total = vals.reduce((a, b) => a + b, 0) || 1, cx = W * (exFmt(EX.p) !== 'h' ? 0.5 : 0.36), cy = H / 2, R = Math.min(W, H) * 0.36, sw = kind === 'donut' ? R * 0.42 : R, r = kind === 'donut' ? R - sw / 2 : R / 2;
    const C = 2 * Math.PI * r; let acc = 0;
    vals.forEach((v, i) => {
      const frac = v / total, col = series[0].colors ? series[0].colors[i] : PAL[i % 4];
      const circ = svg.appendChild(svgEl('circle', { cx, cy, r, class: 'slice', stroke: patFill(svg, i, col), 'stroke-width': sw, transform: `rotate(${-90 + acc * 360} ${cx} ${cy})`, 'stroke-dasharray': `0 ${C}` }));
      anim(circ, [{ strokeDasharray: `0 ${C}` }, { strokeDasharray: `${frac * C} ${C}` }], at + 0.3 + i * 0.35, 1.0, { easing: EASE_IO });
      const mid = (acc + frac / 2) * 2 * Math.PI - Math.PI / 2, lx = cx + (R + 60) * Math.cos(mid), ly = cy + (R + 60) * Math.sin(mid);
      const t = svg.appendChild(svgEl('text', { x: lx, y: ly, 'text-anchor': Math.cos(mid) > 0.1 ? 'start' : Math.cos(mid) < -0.1 ? 'end' : 'middle', class: 'lab' }));
      t.innerHTML = `<tspan class="val" x="${lx}">${Math.round(frac * 100)}%</tspan><tspan x="${lx}" dy="32">${exEsc(labels[i] || '')}</tspan>`;
      reveal(t, 'fade', at + 0.9 + i * 0.35, 0.6); acc += frac;
    });
    if (kind === 'donut') { const ct = svg.appendChild(svgEl('text', { x: cx, y: cy + 24, 'text-anchor': 'middle', class: 'ctr' })); countUp(ct, total, at + 0.4, 1.6); }
    return;
  }
  const horiz = kind === 'hbar', n = labels.length || series[0].values.length, all = series.flatMap(x => x.values);
  const maxV = Math.max(0, ...all), minV = Math.min(0, ...all), step = niceStep((maxV - minV) || 1, 5), top = Math.ceil(maxV / step) * step || step, bot = Math.floor(minV / step) * step;
  const pad = { l: horiz ? Math.min(380, W * 0.26) : 100, r: 70, t: 40, b: horiz ? 40 : 90 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const V = v => horiz ? pad.l + (v - bot) / (top - bot) * plotW : H - pad.b - (v - bot) / (top - bot) * plotH;
  for (let v = bot; v <= top + 1e-9; v += step) {
    const gl = svg.appendChild(svgEl('line', horiz ? { x1: V(v), x2: V(v), y1: pad.t, y2: H - pad.b, class: 'gl' } : { x1: pad.l, x2: W - pad.r, y1: V(v), y2: V(v), class: 'gl' })); reveal(gl, 'fade', at, 0.6);
    const tx = svg.appendChild(svgEl('text', horiz ? { x: V(v), y: H - 6, 'text-anchor': 'middle', class: 'lab' } : { x: pad.l - 16, y: V(v) + 8, 'text-anchor': 'end', class: 'lab' })); tx.textContent = fmtNum(v); reveal(tx, 'fade', at, 0.6);
  }
  draw(svg.appendChild(svgEl('path', { d: horiz ? `M${V(0)} ${pad.t} V${H - pad.b}` : `M${pad.l} ${V(0)} H${W - pad.r}`, class: 'base' })), at + 0.1, 0.8);
  const band = (horiz ? plotH : plotW) / n;
  labels.forEach((l, i) => { const t = svg.appendChild(svgEl('text', horiz ? { x: pad.l - 20, y: pad.t + band * (i + 0.5) + 9, 'text-anchor': 'end', class: 'lab' } : { x: pad.l + band * (i + 0.5), y: H - pad.b + 44, 'text-anchor': 'middle', class: 'lab' })); t.textContent = l; reveal(t, 'fade', at + 0.2 + i * 0.05, 0.6); });
  if (kind === 'line' || kind === 'area') {
    series.forEach((sr, si) => {
      const P = sr.values.map((v, i) => [pad.l + band * (i + 0.5), V(v)]), d = P.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
      if (kind === 'area') { const ar = svg.appendChild(svgEl('path', { d: d + ` L${P[P.length - 1][0]} ${V(0)} L${P[0][0]} ${V(0)} Z`, fill: sr.color, opacity: 0.16 })); anim(ar, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], at + 0.6 + si * 0.4, 2.0, { easing: EASE_IO }); }
      draw(svg.appendChild(svgEl('path', { d, class: 'curve', stroke: sr.color, 'stroke-dasharray': dashFor(si) === 'none' ? '' : dashFor(si) })), at + 0.6 + si * 0.4, 2.0);
      P.forEach((p, i) => { const g = svg.appendChild(svgEl('g')); g.appendChild(svgEl('circle', { cx: p[0], cy: p[1], r: i === hl ? 14 : 10, fill: sr.color, stroke: 'var(--bg)', 'stroke-width': 4 }));
        const vt = g.appendChild(svgEl('text', { x: p[0], y: p[1] - 26, 'text-anchor': 'middle', class: 'val' })); g.style.transformOrigin = `${p[0]}px ${p[1]}px`;
        const tt = at + 0.6 + si * 0.4 + 2.0 * (i / Math.max(1, P.length - 1)); anim(g, REV.pop, tt, 0.5); countUp(vt, sr.values[i], tt, 0.6); });
    });
    return;
  }
  const gw = band * 0.62, bw = gw / series.length;
  series.forEach((sr, si) => sr.values.forEach((v, i) => {
    const pos = (horiz ? pad.t : pad.l) + band * i + (band - gw) / 2 + bw * si, a = V(Math.max(0, Math.min(v, 0))), b2 = V(Math.max(v, 0)), col = hl >= 0 ? (i === hl ? 'var(--accent2)' : sr.color) : sr.color;
    const r = svg.appendChild(svgEl('rect', horiz ? { x: V(Math.min(v, 0)), y: pos, width: Math.abs(V(v) - V(0)), height: bw - 8, rx: 10, fill: series.length > 1 ? patFill(svg, si, col) : col, class: 'bar' } : { x: pos, y: Math.min(a, b2), width: bw - 8, height: Math.abs(V(v) - V(0)), rx: 10, fill: series.length > 1 ? patFill(svg, si, col) : col, class: 'bar' }));
    if (hl >= 0 && i !== hl) r.setAttribute('opacity', 0.55);
    r.style.transformOrigin = horiz ? 'left center' : (v >= 0 ? 'center bottom' : 'center top');
    const tt = at + 0.5 + i * 0.12 + si * 0.08;
    anim(r, [{ transform: horiz ? 'scaleX(0)' : 'scaleY(0)' }, { transform: 'none' }], tt, 1.0);
    const vt = svg.appendChild(svgEl('text', horiz ? { x: V(v) + 14, y: pos + (bw - 8) / 2 + 10, class: 'val' } : { x: pos + (bw - 8) / 2, y: V(v) - 16, 'text-anchor': 'middle', class: 'val' }));
    countUp(vt, v, tt, 1.0);
  }));
};
B.stats = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'By the numbers');
  const box = div('content'), grid = div('stats'); box.append(grid); el.append(box);
  (s.items || []).forEach((it, i) => {
    const card = div('stat card', `<div class="v"><span class="num"></span><small>${exEsc(it.unit || '')}</small></div><div class="l">${exEsc(it.label || '')}</div>`); grid.append(card);
    const at = beatTime(s, 'item' + i), num = card.querySelector('.num'), v = +it.value || 0;
    reveal(card, 'rise', at, 0.8);
    tick(t => { const k = clamp((t - at - 0.1) / 1.3, 0, 1), e = 1 - Math.pow(1 - k, 3); num.textContent = fmtNum(v * e); });
  });
};
B.diagram = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'How it fits together');
  const wrap = div('diag'); el.append(wrap);
  const W = wrap.clientWidth || 1600, H = wrap.clientHeight || 700, nodes = s.nodes || [], n = nodes.length, lay = s.layout || 'flow', vert = exFmt(EX.p) === 'v';
  const pos = [];
  if (lay === 'cycle' || lay === 'hub') {
    const hub = lay === 'hub', ring = hub ? nodes.slice(1) : nodes, R = Math.min(W, H) * 0.38;
    if (hub) pos.push([W / 2, H / 2]);
    ring.forEach((_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / ring.length; pos.push([W / 2 + R * Math.cos(a) * (vert ? 1 : 1.45), H / 2 + R * Math.sin(a)]); });
  } else if (lay === 'tree' && n > 1) {
    pos.push([W / 2, H * 0.2]); const kids = n - 1; for (let i = 0; i < kids; i++) pos.push([W * (i + 1) / (kids + 1), H * 0.78]);
  } else {
    const per = vert ? 1 : Math.min(n, 5), rows = Math.ceil(n / per);
    nodes.forEach((_, i) => { const r = Math.floor(i / per), k = i % per, cols = Math.min(per, n - r * per), kk = r % 2 && !vert ? cols - 1 - k : k;
      pos.push(vert ? [W / 2, H * (i + 0.5) / n] : [W * (kk + 0.5) / cols, H * (r + 0.5) / rows]); });
  }
  const svg = svgEl('svg', { class: 'edges', viewBox: `0 0 ${W} ${H}` }); wrap.append(svg);
  const mk = svgEl('marker', { id: 'ah' + s._index, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }); mk.appendChild(svgEl('path', { d: 'M0 0 L10 5 L0 10 z', fill: 'var(--muted)' }));
  const defs = svgEl('defs'); defs.appendChild(mk); svg.appendChild(defs);
  const at = {}, idx = {};
  nodes.forEach((nd, i) => {
    idx[nd.id || String(i)] = i; at[i] = beatTime(s, 'item' + i);
    const node = div('dnode', `<div class="disc">${exIcon(nd.icon || 'cube')}<span class="ring"></span></div><div class="lb">${exEsc(nd.label || nd.id || '')}</div>`);
    node.style.left = pos[i][0] + 'px'; node.style.top = pos[i][1] + 'px'; wrap.append(node);
    anim(node.querySelector('.disc'), REV.pop, at[i], 0.7); reveal(node.querySelector('.lb'), 'rise', at[i] + 0.15, 0.7);
    anim(node.querySelector('.ring'), [{ opacity: 0.9, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.35)' }], at[i] + 0.3, 1.4, { fill: 'none' });
  });
  let edges = s.edges || [];
  if (!edges.length && n > 1) edges = lay === 'hub' ? nodes.slice(1).map((nd, i) => ({ from: 0, to: i + 1 })) : nodes.slice(1).map((_, i) => ({ from: i, to: i + 1 })).concat(lay === 'cycle' ? [{ from: n - 1, to: 0 }] : []);
  edges.forEach(e => {
    const a = typeof e.from === 'number' ? e.from : idx[e.from], b = typeof e.to === 'number' ? e.to : idx[e.to]; if (a == null || b == null || !pos[a] || !pos[b]) return;
    const [x1, y1] = pos[a], [x2, y2] = pos[b], d = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / d, uy = (y2 - y1) / d, off = 92;
    const sx = x1 + ux * off, sy = y1 + uy * off, ex = x2 - ux * off, ey = y2 - uy * off, mx = (sx + ex) / 2 - uy * 40, my = (sy + ey) / 2 + ux * 40;
    const p = svg.appendChild(svgEl('path', { d: `M${sx} ${sy} Q${mx} ${my} ${ex} ${ey}`, class: 'edge', 'marker-end': `url(#ah${s._index})` }));
    const t = Math.max(at[a], at[b]) + 0.35; draw(p, t, 0.9);
    if (e.label) { const lt = svg.appendChild(svgEl('text', { x: mx, y: my - 10, 'text-anchor': 'middle', class: 'elabel' })); lt.textContent = e.label; reveal(lt, 'fade', t + 0.6, 0.6); }
  });
};
B.timeline = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'Timeline');
  const wrap = div('tl'), line = div('line'), fill = div('fill'); wrap.append(line, fill); el.append(wrap);
  const ev = s.events || [], n = ev.length, vert = exFmt(EX.p) === 'v';
  reveal(line, 'fade', c.in + 0.3, 0.8);
  ev.forEach((e, i) => {
    const frac = (i + 0.5) / n, d = div('tev' + (!vert && i % 2 ? ' up' : ''), `<span class="pt"></span><div><div class="dt">${exEsc(e.date || '')}</div><div class="lb">${exEsc(e.label || '')}</div></div>`);
    if (vert) d.style.top = frac * 100 + '%'; else { d.style.left = frac * 100 + '%'; d.style[i % 2 ? 'bottom' : 'top'] = 'calc(50% - 20px)'; }
    wrap.append(d);
    const at = beatTime(s, 'item' + i), prev = i ? (i - 0.5) / n : 0;
    anim(fill, [{ transform: `${vert ? 'scaleY' : 'scaleX'}(${prev})` }, { transform: `${vert ? 'scaleY' : 'scaleX'}(${frac})` }], at - 0.2, 0.9, { fill: i ? 'forwards' : 'both', easing: EASE_IO });
    anim(d.querySelector('.pt'), REV.pop, at + 0.3, 0.6); reveal(d.lastElementChild, vert ? 'right' : 'rise', at + 0.45, 0.8);
  });
};
B.compare = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'Side by side');
  const L = s.left || {}, R = s.right || {}, wrap = div('cmp');
  const lc = div('col card l', `<div class="ch">${exIcon(L.icon || 'cube')}<span>${exEsc(L.title || '')}</span></div>`), vs = div('vs', 'vs'), rc = div('col card r', `<div class="ch">${exIcon(R.icon || 'cube')}<span>${exEsc(R.title || '')}</span></div>`);
  wrap.append(lc, vs, rc); el.append(div('content')); el.lastChild.append(wrap);
  reveal(lc, 'left', c.in + 0.5, 0.8); reveal(rc, 'right', c.in + 0.6, 0.8); anim(vs, REV.pop, c.in + 0.8, 0.7);
  (s.rows || []).forEach((r, i) => { const a = div('row', exEsc(r.left || '')), b = div('row', exEsc(r.right || '')); lc.append(a); rc.append(b); const at = beatTime(s, 'item' + i); reveal(a, 'left', at, 0.7); reveal(b, 'right', at + 0.15, 0.7); });
};
B.definition = (el, s, c) => {
  el.classList.add('center');
  const d = div('def', `<div class="kicker">${exEsc(s.kicker || 'Definition')}</div><div class="term">${wordsHtml(s.term || '')}</div><div class="uline" style="margin:30px auto 0"></div><div class="dtext">${wordsHtml(s.definition || '')}</div>${s.tex ? texHtml(s.tex) : ''}`);
  el.append(d);
  const at = c.in + 0.2; reveal(d.querySelector('.kicker'), 'fade', at, 0.6);
  d.querySelectorAll('.term .w').forEach((w, i) => reveal(w, 'rise', at + 0.1 + i * 0.08, 0.9));
  anim(d.querySelector('.uline'), [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], at + 0.5, 1); d.querySelector('.uline').style.transformOrigin = 'center';
  const b0 = s._beats[0] || { at: at + 1, dur: 3 }, ws = d.querySelectorAll('.dtext .w'), span = Math.max(1, b0.dur * 0.75);
  ws.forEach((w, i) => anim(w, [{ opacity: 0.12 }, { opacity: 1 }], b0.at + span * i / ws.length, 0.35));
  if (s.tex) revealMath(d, b0.at + span, 1.4);
};
B.image = (el, s, c) => {
  if (s.heading) header(el, s, c.in, s.kicker || 'Picture this');
  const fr = div('imgframe'); el.append(fr);
  if (s.image) { const im = document.createElement('img'); im.src = s.image; im.decoding = 'sync'; fr.append(im);
    anim(im, [{ transform: 'scale(1.14) translate(1.5%, 1%)' }, { transform: 'scale(1.0) translate(-1%, -0.5%)' }], s._start, s._end - s._start + 1, { fill: 'both', easing: LINEAR }); }
  else { const ph = div('ph', exIcon(s.icon || 'image')); fr.append(ph); anim(ph.firstChild, [{ transform: 'scale(.9) rotate(-4deg)' }, { transform: 'scale(1.05) rotate(3deg)' }], s._start, s._end - s._start, { fill: 'both', easing: EASE_IO }); }
  reveal(fr, 'blur', c.in + 0.3, 1.0);
  if (s.caption) { const cp = div('imgcap', exEsc(s.caption)); el.append(cp); reveal(cp, 'rise', c.in + 0.9, 0.8); }
};
/* Model-written vector/HTML animation: sanitized, then its own CSS/SMIL animations run on our clock. */
function customAnims(host, t0) {
  const list = host.getAnimations({ subtree: true });
  list.forEach(a => { a.pause(); EX.rel.push({ a, t0 }); });
  host.querySelectorAll('svg').forEach(sv => { if (sv.pauseAnimations) { sv.pauseAnimations(); EX.svgClocks.push({ sv, t0 }); } });
  return list.length || host.querySelector('animate,animateTransform,animateMotion,set');
}
B.vector = (el, s, c) => {
  if (s.heading) header(el, s, c.in, s.kicker || 'Visual');
  const box = div('custom', exSanitize(s.svg || '', 'svg')); el.append(box);
  const sv = box.querySelector('svg'); if (sv) { if (!sv.getAttribute('viewBox') && sv.getAttribute('width')) sv.setAttribute('viewBox', `0 0 ${parseFloat(sv.getAttribute('width'))} ${parseFloat(sv.getAttribute('height')) || 600}`); sv.removeAttribute('width'); sv.removeAttribute('height'); }
  const t0 = c.in + 0.4;
  if (!customAnims(box, t0)) {   // no animation of its own: draw it on in our style
    box.querySelectorAll('path,line,polyline,polygon,circle,ellipse,rect').forEach((n, i) => {
      const st = getComputedStyle(n), at = t0 + Math.min(2.5, i * 0.06);
      if (st.stroke && st.stroke !== 'none') draw(n, at, 1.1); else reveal(n, 'fade', at, 0.6);
    });
  }
  reveal(box, 'fade', c.in + 0.2, 0.6);
  if (s.caption) { const cp = div('imgcap', exEsc(s.caption)); el.append(cp); reveal(cp, 'rise', c.in + 0.9, 0.8); }
};
B.html = (el, s, c) => {
  if (s.heading) header(el, s, c.in, s.kicker || 'Visual');
  const id = 'cx' + s._index, box = div('custom'); box.id = id;
  box.innerHTML = exSanitize(s.html || '', 'html') + (s.css ? `<style>@scope (#${id}) { ${exSanitize(`<style>${s.css}</style>`, 'html').replace(/^<style>|<\/style>$/g, '')} }</style>` : '');
  el.append(box); customAnims(box, c.in + 0.4); reveal(box, 'fade', c.in + 0.2, 0.6);
  if (s.caption) { const cp = div('imgcap', exEsc(s.caption)); el.append(cp); reveal(cp, 'rise', c.in + 0.9, 0.8); }
};
const hiCode = src => exEsc(src).replace(/(\/\/[^\n]*|#[^\n]*)|("[^"\n]*"|'[^'\n]*')|\b(\d+(?:\.\d+)?)\b|\b(def|return|if|else|elif|for|while|in|import|from|class|function|const|let|var|new|async|await|public|private|static|void|int|float|double|true|false|True|False|None|null|print)\b/g,
  (m, cm, st, nu, kw) => cm ? `<span class="c">${cm}</span>` : st ? `<span class="s">${st}</span>` : nu ? `<span class="n">${nu}</span>` : `<span class="k">${kw}</span>`);
B.code = (el, s, c) => {
  header(el, s, c.in, s.kicker || (s.language || 'Code'));
  const card = div('codecard card'); el.append(div('content')); el.lastChild.append(card); reveal(card, 'rise', c.in + 0.4, 0.8);
  const src = String(s.code || ''), at = c.in + 0.9, dur = clamp(src.length / 38, 1.2, Math.max(1.5, (s._end - at) * 0.7));
  let last = -1;
  tick(t => { const n = Math.round(clamp((t - at) / dur, 0, 1) * src.length); const blink = Math.floor(t * 2) % 2 === 0 || n < src.length;
    const key = n * 2 + (blink ? 1 : 0); if (key === last) return; last = key; card.innerHTML = hiCode(src.slice(0, n)) + (blink ? '<span class="caret"></span>' : ''); });
};
B.summary = (el, s, c) => {
  header(el, s, c.in, s.kicker || 'Recap');
  const box = div('content'), list = div('sumlist'); box.append(list); el.append(box);
  (s.items || []).forEach((it, i) => {
    const r = div('sumit', `<span class="ck">${exIcon('check')}</span><span>${exEsc(it.text || '')}</span>`); list.append(r);
    const at = beatTime(s, 'item' + i); anim(r.querySelector('.ck'), REV.pop, at, 0.6);
    const p = r.querySelector('.ck path'); if (p) draw(p, at + 0.25, 0.6); reveal(r.lastElementChild, 'left', at + 0.15, 0.7);
  });
};

/* ---------- building the whole video ---------- */
function build(p) {
  EX.anims.forEach(a => a.cancel()); EX.anims = []; EX.rel = []; EX.ticks = []; EX.svgClocks = [];
  exLayout(p); EX.p = p; EX.dur = p._dur;
  const fmt = exFmt(p), F = EX_FORMATS[fmt], A = p.a11y || {};
  EX.reduce = !!A.reduceMotion;
  stage.className = `fmt-${fmt} th-${EX_THEMES[p.theme] ? p.theme : 'ink'}${p.captions !== false ? ' caps' : ''}${A.largeText ? ' big' : ''} cap-${A.captionSize || 'normal'} capst-${A.captionStyle || 'pill'}`;
  // Colours: background preset, colour-vision palette, and every colour checked for contrast (explainer-colors.js)
  const C = EX.C = exColors(p), st = stage.style;
  st.setProperty('--bg', C.bg); st.setProperty('--bg2', C.bg2); st.setProperty('--text', C.text); st.setProperty('--muted', C.muted); st.setProperty('--faint', C.faint);
  C.acc.forEach((a, i) => st.setProperty(i ? `--accent${i + 1}` : '--accent', a));
  st.setProperty('--card', C.card); st.setProperty('--line', C.line); st.setProperty('--dot', C.dot); st.setProperty('--acc-text', C.accText);
  st.background = C.bgCss;
  stage.innerHTML = `<div class="ex-bg"><div class="ex-grid"></div><div class="ex-orb o1"></div><div class="ex-orb o2"></div></div><div class="ex-vignette"></div>
    <div class="ex-chip"><span class="mark">i</span><span class="num">01</span><span class="sep"></span><span class="lbl"></span></div><div class="ex-topic">${exEsc(p.title || '')}</div>
    <div class="ex-caption"></div><div class="ex-progress"></div>` +
    (exDuo(p) ? `<div class="ex-speakers">${['A', 'B'].map(w => `<div class="spk" data-w="${w}"><span class="av">${exEsc((p.hosts[w].name || w).slice(0, 1).toUpperCase())}</span><span class="nm">${exEsc(p.hosts[w].name || '')}</span><span class="eqz"><i></i><i></i><i></i><i></i></span></div>`).join('')}</div>` : '');
  if (exDuo(p)) { stage.querySelector('.ex-topic').style.display = 'none'; reveal(stage.querySelector('.ex-speakers'), 'fade', 0.4, 0.8); }
  // Ambient motion for the whole video
  if (C.scrim) { const sc = div('ex-scrim'); sc.style.background = C.scrim; stage.querySelector('.ex-bg').after(sc); }
  if (!EX.reduce) {
  anim(stage.querySelector('.ex-grid'), [{ transform: 'translate(0,0)' }, { transform: 'translate(-220px,-130px)' }], 0, EX.dur, { fill: 'both', easing: LINEAR });
  anim(stage.querySelector('.o1'), [{ transform: 'translate(0,0) scale(1)' }, { transform: 'translate(380px,260px) scale(1.25)' }, { transform: 'translate(120px,520px) scale(1)' }], 0, EX.dur, { fill: 'both', easing: LINEAR });
  anim(stage.querySelector('.o2'), [{ transform: 'translate(0,0)' }, { transform: 'translate(-420px,-200px)' }, { transform: 'translate(-160px,-460px)' }], 0, EX.dur, { fill: 'both', easing: LINEAR });
  }
  const chip = stage.querySelector('.ex-chip'); reveal(chip, 'left', 0.2, 0.8); reveal(stage.querySelector('.ex-topic'), 'fade', 0.5, 0.8);
  p.scenes.forEach((s, i) => {
    const el = div('scene sc-' + s.type); el.dataset.i = i; stage.insertBefore(el, stage.querySelector('.ex-chip')); s.el = el;
    const ctx = { in: s._start + s._tr * 0.55 };
    try { (B[s.type] || B.bullets)(el, s, ctx); } catch (e) { el.innerHTML = `<div class="kicker">Scene ${i + 1}</div><div class="body">This scene couldn't be drawn: ${exEsc(e.message)}</div>`; }
    const tr = transition(i === 0 ? 'fade' : (s.transition && s.transition.type) || 'fade');
    anim(el, tr.i, s._start, s._tr, { easing: tr.e || EASE });
    const next = p.scenes[i + 1], ntr = next ? transition((next.transition && next.transition.type) || 'fade') : transition('fade'), nd = next ? next._tr : 0.8;
    anim(el, ntr.o, s._end, nd, { fill: 'forwards', easing: ntr.e || EASE });
    s._vis = [s._start, s._end + nd];
  });
  if (p.outro !== false) {
    const o = div('outro', `<div class="mk">i</div><div class="ot">${exEsc(p.title || '')}</div><div class="uline"></div><div class="by">Made with Intern</div>`); stage.insertBefore(o, stage.querySelector('.ex-chip'));
    const at = p._outroStart; anim(o, [{ opacity: 0 }, { opacity: 1 }], at, 0.8); anim(o.querySelector('.mk'), REV.pop, at + 0.2, 0.8);
    reveal(o.querySelector('.ot'), 'rise', at + 0.45, 0.9); anim(o.querySelector('.uline'), [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], at + 0.8, 0.9); o.querySelector('.uline').style.transformOrigin = 'center';
    reveal(o.querySelector('.by'), 'fade', at + 1.1, 0.8); EX.outro = o;
    anim(chip, [{ opacity: 1 }, { opacity: 0 }], at, 0.6, { fill: 'forwards' }); anim(stage.querySelector('.ex-topic'), [{ opacity: 1 }, { opacity: 0 }], at, 0.6, { fill: 'forwards' });
  } else EX.outro = null;
  EX.flat = p.scenes.flatMap((s, i) => s._beats.filter(b => b.say).map(b => ({ ...b, scene: i })));
  fit(); EX.ready = true;
  // In the app's preview, show a poster frame (the title fully drawn) until you press play.
  const poster = EMBED && !EX.played && EX.t === 0 && p.scenes[0] ? Math.min(p.scenes[0]._end - 0.4, p.scenes[0]._start + 3.2) : null;
  seek(poster != null ? poster : EX.t > EX.dur ? 0 : EX.t);
}
function seek(t) {
  t = clamp(t, 0, EX.dur); EX.t = t;
  const ms = t * 1000;
  for (const a of EX.anims) a.currentTime = ms;
  for (const r of EX.rel) r.a.currentTime = Math.max(0, (t - r.t0) * 1000);
  for (const c of EX.svgClocks) c.sv.setCurrentTime(Math.max(0, t - c.t0));
  const p = EX.p; let cur = 0;
  p.scenes.forEach((s, i) => { const v = t >= s._vis[0] && t < s._vis[1]; s.el.style.visibility = v ? 'visible' : 'hidden'; if (t >= s._start) cur = i; });
  if (EX.outro) EX.outro.style.visibility = t >= p._outroStart ? 'visible' : 'hidden';
  for (const f of EX.ticks) { try { f(t); } catch {} }
  const s = p.scenes[cur];
  if (s) { stage.querySelector('.ex-chip .num').textContent = String(cur + 1).padStart(2, '0') + ' / ' + String(p.scenes.length).padStart(2, '0'); stage.querySelector('.ex-chip .lbl').textContent = s.kicker || (EX_TYPES[s.type] || {}).label || ''; }
  // Captions: the sentence being spoken, fading in and out
  const cap = stage.querySelector('.ex-caption');
  if (p.captions !== false) {
    const b = EX.flat.find(x => t >= x.at - 0.15 && t < x.at + x.dur + 0.2);
    if (b) { const html = (exDuo(p) ? `<b class="who w${b.who}">${exEsc(p.hosts[b.who || 'A'].name)}</b> ` : '') + exEsc(b.say); if (cap.dataset.k !== html) { cap.innerHTML = html; cap.dataset.k = html; } cap.style.opacity = clamp(Math.min((t - b.at + 0.15) / 0.25, (b.at + b.dur + 0.2 - t) / 0.25), 0, 1); }
    else { cap.textContent = ''; cap.dataset.k = ''; }
  } else cap.textContent = '';
  // Two hosts: light up whoever is speaking, with a small voice meter.
  if (exDuo(p)) {
    const sp = EX.flat.find(x => t >= x.at && t < x.at + x.dur);
    stage.querySelectorAll('.ex-speakers .spk').forEach(el => {
      const on = !!sp && sp.who === el.dataset.w; el.classList.toggle('on', on);
      el.querySelectorAll('.eqz i').forEach((bar, k) => { bar.style.transform = `scaleY(${on ? 0.35 + 0.65 * Math.abs(Math.sin(t * (7 + k * 2.3) + k)) : 0.25})`; });
    });
  }
  stage.querySelector('.ex-progress').style.width = (t / EX.dur * 100) + '%';
  if (EMBED) syncControls();
}
async function seekAsync(t) {
  seek(t);
  const imgs = [...stage.querySelectorAll('img')].filter(im => !im.complete); await Promise.all(imgs.map(im => im.decode().catch(() => {})));
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  return true;
}

/* ---------- playback (the app's preview) ---------- */
function audioUrl() { return EX.p && EX.p.id && EX.p.narration ? `/explainers/${EX.p.id}/narration.wav?v=${EX.p.narrationVersion || 0}` : null; }
function play() {
  if (!EX.ready) return; if (EX.t >= EX.dur - 0.05 || !EX.played) seek(0); EX.played = true;
  EX.playing = true; const url = audioUrl();
  if (url) { if (!EX.audio || EX.audio.dataset.src !== url) { EX.audio = new Audio(url); EX.audio.dataset.src = url; } EX.audio.currentTime = Math.min(EX.t, EX.audio.duration || EX.t); EX.audio.play().catch(() => {}); }
  const t0 = performance.now(), base = EX.t;
  const loop = () => {
    if (!EX.playing) return;
    const a = EX.audio, useAudio = a && !a.paused && !a.ended && a.currentTime > 0;
    const t = useAudio ? a.currentTime : base + (performance.now() - t0) / 1000;
    if (t >= EX.dur) { seek(EX.dur); pause(); return; }
    seek(t); requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop); syncControls();
}
function pause() { EX.playing = false; if (EX.audio) EX.audio.pause(); syncControls(); }

/* Scale the 1080p stage to the window (exact size when exporting). */
function fit() {
  const F = EX_FORMATS[exFmt(EX.p)], vw = innerWidth, vh = innerHeight - (EMBED ? 54 : 0);
  const k = RENDER ? 1 : Math.min(vw / F.w, vh / F.h);
  stage.style.transform = `scale(${k})`; stage.style.position = 'absolute';
  stage.style.left = Math.max(0, (vw - F.w * k) / 2) + 'px'; stage.style.top = Math.max(0, (vh - F.h * k) / 2) + 'px';
}
addEventListener('resize', () => { if (EX.p) fit(); });

/* Player controls inside the preview iframe */
let ctrl = null;
function syncControls() {
  if (!EMBED || !ctrl) return;
  ctrl.querySelector('.pp').innerHTML = EX.playing ? '<svg viewBox="0 0 24 24"><path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>';
  const r = ctrl.querySelector('input'); if (document.activeElement !== r) r.value = EX.t / (EX.dur || 1) * 1000;
  const f = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; ctrl.querySelector('.tm').textContent = `${f(EX.t)} / ${f(EX.dur)}`;
  if (parent !== window) parent.postMessage({ ev: 'time', t: EX.t, dur: EX.dur, playing: EX.playing }, location.origin);
}
if (EMBED) {
  ctrl = document.createElement('div'); ctrl.className = 'exctrl';
  ctrl.innerHTML = `<button class="pp" title="Play / pause (Space)"></button><input type="range" min="0" max="1000" step="1" value="0"><span class="tm"></span><button class="fs" title="Full screen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button>`;
  document.body.append(ctrl);
  ctrl.querySelector('.pp').onclick = () => EX.playing ? pause() : play();
  ctrl.querySelector('input').oninput = e => { const was = EX.playing; if (was) pause(); EX.played = true; seek(e.target.value / 1000 * EX.dur); };
  ctrl.querySelector('.fs').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  document.getElementById('viewport').onclick = () => EX.playing ? pause() : play();
  addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); EX.playing ? pause() : play(); } if (e.key === 'ArrowRight') seek(EX.t + 5); if (e.key === 'ArrowLeft') seek(EX.t - 5); });
}
addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data) return;
  const d = e.data;
  if (d.cmd === 'load') { const wasPlaying = EX.playing; pause(); if (d.t != null) EX.played = true; build(d.project); if (d.t != null) seek(d.t); if (wasPlaying && d.keepPlaying) play(); }
  if (d.cmd === 'seek') { pause(); EX.played = true; seek(d.t); }
  if (d.cmd === 'play') play();
  if (d.cmd === 'pause') pause();
});
/* Subtitles (.srt) from the narration, for players' caption tracks and for deaf and hard-of-hearing viewers. */
function srt() {
  const ts = t => { const ms = Math.round(t * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  const duo = exDuo(EX.p);
  const NL = String.fromCharCode(10);
  return EX.flat.map((b, i) => [i + 1, `${ts(b.at)} --> ${ts(b.at + b.dur)}`, (duo ? '[' + EX.p.hosts[b.who || 'A'].name + '] ' : '') + b.say, ''].join(NL)).join(NL);
}
window.EXAPI = { build, seek, seekAsync, play, pause, srt, get duration() { return EX.dur; }, get ready() { return EX.ready; } };

(async () => {
  await document.fonts.load('800 80px Fraunces'); await document.fonts.load('500 40px Inter'); await document.fonts.ready;
  const id = qs.get('id');
  if (id) { const r = await fetch(`/explainers/${encodeURIComponent(id)}/project.json?ts=${Date.now()}`); if (r.ok) build(await r.json()); }
  if (parent !== window) parent.postMessage({ ev: 'ready' }, location.origin);
})();
