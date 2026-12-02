'use strict';
/* Intern charts: the model writes a ```chart block (JSON) and Intern draws it as SVG.
   Types: bar, line, area, pie, donut, funnel, pyramid, radar (spider), sankey, scatter, gauge. */
const PAL = ['#4e9f8a', '#d9825b', '#6b8fd6', '#c9a227', '#b5649e', '#5fa8c9', '#8a9a5b', '#d65f6b', '#7d6bd6', '#3f8f5f'];
const themeInk = () => { const cs = getComputedStyle(document.documentElement); return { text: cs.getPropertyValue('--text').trim() || '#222', muted: cs.getPropertyValue('--muted').trim() || '#777', grid: cs.getPropertyValue('--border').trim() || '#ddd', bg: cs.getPropertyValue('--surface').trim() || '#fff' }; };
const fmtNum = v => { const a = Math.abs(v); return a >= 1e9 ? (v / 1e9).toFixed(1).replace(/\.0$/, '') + 'B' : a >= 1e6 ? (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : a >= 1e4 ? (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : (Math.round(v * 100) / 100).toLocaleString(); };
const niceStep = max => { const raw = max / 5, p = Math.pow(10, Math.floor(Math.log10(raw || 1))), n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
const tx = (x, y, s, o = {}) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${o.fill || 'var(--c-text)'}" font-size="${o.size || 12}" text-anchor="${o.anchor || 'middle'}"${o.weight ? ` font-weight="${o.weight}"` : ''}${o.base ? ` dominant-baseline="${o.base}"` : ''}>${esc(String(s))}</text>`;

function normChart(spec) {
  const s = { ...spec, type: String(spec.type || 'bar').toLowerCase().replace(/[^a-z]/g, '') };
  if (s.type === 'spider') s.type = 'radar';
  if (s.type === 'doughnut') s.type = 'donut';
  if (!s.series && Array.isArray(s.values)) s.series = [{ name: s.title || '', data: s.values }];
  if (!s.series && Array.isArray(s.data) && typeof s.data[0] === 'number') s.series = [{ name: '', data: s.data }];
  if (!s.series && Array.isArray(s.data) && s.data[0] && typeof s.data[0] === 'object' && !Array.isArray(s.data[0])) {
    s.labels = s.data.map(d => d.label ?? d.name ?? d.x); s.series = [{ name: s.title || '', data: s.data.map(d => +(d.value ?? d.y ?? 0)) }];
  }
  s.series = (s.series || []).map((x, i) => ({ name: x.name || x.label || `Series ${i + 1}`, data: (x.data || x.values || []).map(v => Array.isArray(v) ? v.map(Number) : +v), color: x.color || PAL[i % PAL.length] }));
  s.labels = s.labels || s.categories || (s.series[0] ? s.series[0].data.map((_, i) => String(i + 1)) : []);
  return s;
}

function renderChart(spec) {
  const s = normChart(spec), W = 680, H = s.type === 'sankey' ? 400 : 380;
  const top = s.title ? 40 : 14;
  let body = '';
  const legend = (items, y) => { let x = 0; const parts = items.map(it => { const w = 22 + it.name.length * 6.6; const g = `<g transform="translate(${x},0)"><rect width="11" height="11" rx="3" fill="${it.color}" y="-9"/>${tx(16, 0, it.name, { anchor: 'start', fill: 'var(--c-muted)' })}</g>`; x += w + 14; return g; }); return `<g transform="translate(${Math.max(10, (W - x) / 2)},${y})">${parts.join('')}</g>`; };
  const T = s.type;
  if (['bar', 'column', 'line', 'area', 'stackedbar'].includes(T)) {
    const horiz = !!s.horizontal, stacked = !!s.stacked || T === 'stackedbar', multi = s.series.length > 1;
    const L = 56, R = 16, B = 46, Tp = top + (multi ? 26 : 6), pw = W - L - R, ph = H - Tp - B;
    const n = s.labels.length;
    const totals = s.labels.map((_, i) => stacked ? s.series.reduce((a, x) => a + (x.data[i] || 0), 0) : Math.max(...s.series.map(x => x.data[i] || 0)));
    const minV = Math.min(0, ...s.series.flatMap(x => x.data)), maxV = Math.max(...totals, 0) || 1, step = niceStep(maxV - minV), top_ = Math.ceil(maxV / step) * step, bot = Math.floor(minV / step) * step;
    const sc = v => (v - bot) / (top_ - bot);
    if (multi) body += legend(s.series, top + 12);
    for (let v = bot; v <= top_ + 1e-9; v += step) {
      if (horiz) { const x = L + sc(v) * pw; body += `<line x1="${x}" x2="${x}" y1="${Tp}" y2="${Tp + ph}" stroke="var(--c-grid)"/>` + tx(x, Tp + ph + 16, fmtNum(v), { fill: 'var(--c-muted)', size: 11 }); }
      else { const y = Tp + ph - sc(v) * ph; body += `<line x1="${L}" x2="${L + pw}" y1="${y}" y2="${y}" stroke="var(--c-grid)"/>` + tx(L - 8, y + 4, fmtNum(v), { anchor: 'end', fill: 'var(--c-muted)', size: 11 }); }
    }
    const band = (horiz ? ph : pw) / Math.max(n, 1);
    s.labels.forEach((lb, i) => {
      const c = horiz ? Tp + band * (i + .5) : L + band * (i + .5);
      const label = String(lb).length > 14 ? String(lb).slice(0, 13) + '…' : lb;
      body += horiz ? tx(L - 8, c + 4, label, { anchor: 'end', fill: 'var(--c-muted)', size: 11 }) : tx(c, Tp + ph + 18, label, { fill: 'var(--c-muted)', size: 11 });
    });
    if (T === 'line' || T === 'area') {
      s.series.forEach(x => {
        const pts = x.data.map((v, i) => [L + band * (i + .5), Tp + ph - sc(v) * ph]);
        if (T === 'area') body += `<path d="M${pts[0][0]},${Tp + ph - sc(0) * ph}L${pts.map(p => p.join(',')).join('L')}L${pts[pts.length - 1][0]},${Tp + ph - sc(0) * ph}Z" fill="${x.color}" opacity=".18"/>`;
        body += `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${x.color}" stroke-width="2.5" stroke-linejoin="round"/>` + pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${x.color}"/>`).join('');
      });
    } else {
      const k = stacked ? 1 : s.series.length, bw = band * .7 / k, base = new Array(n).fill(0);
      s.series.forEach((x, si) => x.data.forEach((v, i) => {
        const off = stacked ? 0 : si * bw, start = stacked ? base[i] : 0; base[i] += stacked ? v : 0;
        const a = sc(start), b = sc(start + v);
        if (horiz) body += `<rect x="${L + Math.min(a, b) * pw}" y="${Tp + band * i + band * .15 + off}" width="${Math.abs(b - a) * pw}" height="${bw}" rx="3" fill="${x.color}"/>`;
        else body += `<rect x="${L + band * i + band * .15 + off}" y="${Tp + ph - Math.max(a, b) * ph}" width="${bw}" height="${Math.abs(b - a) * ph}" rx="3" fill="${x.color}"/>`;
        if (!stacked && n * k <= 16) body += horiz ? tx(L + b * pw + 6, Tp + band * i + band * .15 + off + bw / 2 + 4, fmtNum(v), { anchor: 'start', size: 10.5, fill: 'var(--c-muted)' }) : tx(L + band * i + band * .15 + off + bw / 2, Tp + ph - b * ph - 5, fmtNum(v), { size: 10.5, fill: 'var(--c-muted)' });
      }));
    }
  } else if (T === 'pie' || T === 'donut') {
    const vals = s.series[0].data, sum = vals.reduce((a, b) => a + b, 0) || 1, cx = 230, cy = top + (H - top) / 2, r = Math.min(150, (H - top) / 2 - 16), ri = T === 'donut' ? r * .58 : 0;
    let ang = -Math.PI / 2;
    vals.forEach((v, i) => {
      const a2 = ang + v / sum * Math.PI * 2, large = a2 - ang > Math.PI ? 1 : 0, col = PAL[i % PAL.length];
      const p = (rr, a) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
      const [x1, y1] = p(r, ang), [x2, y2] = p(r, a2), [x3, y3] = p(ri, a2), [x4, y4] = p(ri, ang);
      body += vals.length === 1 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/>` : `<path d="M${x1},${y1}A${r},${r} 0 ${large} 1 ${x2},${y2}${ri ? `L${x3},${y3}A${ri},${ri} 0 ${large} 0 ${x4},${y4}` : `L${cx},${cy}`}Z" fill="${col}" stroke="var(--c-bg)" stroke-width="2"/>`;
      const mid = (ang + a2) / 2, [lx, ly] = p(ri ? (r + ri) / 2 : r * .62, mid);
      if (v / sum > .045) body += tx(lx, ly + 4, Math.round(v / sum * 100) + '%', { fill: '#fff', size: 12, weight: 600 });
      body += `<rect x="440" y="${top + 20 + i * 26}" width="12" height="12" rx="3" fill="${col}"/>` + tx(460, top + 31 + i * 26, `${s.labels[i] ?? ''}  ·  ${fmtNum(v)}`, { anchor: 'start', fill: 'var(--c-text)' });
      ang = a2;
    });
    if (ri && s.center) body += tx(cx, cy + 6, s.center, { size: 18, weight: 700 });
  } else if (T === 'funnel' || T === 'pyramid') {
    const vals = s.series[0].data, n = vals.length, maxV = Math.max(...vals) || 1, gap = 4, bandH = (H - top - 16 - gap * (n - 1)) / n, cx = W * .38, maxW = W * .62;
    vals.forEach((v, i) => {
      const y = top + 6 + i * (bandH + gap), col = PAL[i % PAL.length];
      let wTop, wBot;
      if (T === 'funnel') { wTop = Math.max(40, v / maxV * maxW); wBot = i < n - 1 ? Math.max(40, vals[i + 1] / maxV * maxW) : wTop * .82; }
      else { wTop = maxW * (i / n); wBot = maxW * ((i + 1) / n); }
      body += `<path d="M${cx - wTop / 2},${y}L${cx + wTop / 2},${y}L${cx + wBot / 2},${y + bandH}L${cx - wBot / 2},${y + bandH}Z" fill="${col}"/>`;
      const label = s.labels[i] ?? '', share = T === 'funnel' && i > 0 ? `  ·  ${Math.round(v / vals[0] * 100)}%` : '';
      body += tx(cx + maxW / 2 + 22, y + bandH / 2 + 4, `${label}${T === 'funnel' || s.showValues ? '  ·  ' + fmtNum(v) : ''}${share}`, { anchor: 'start' });
      body += `<line x1="${cx + Math.max(wTop, wBot) / 2 + 4}" x2="${cx + maxW / 2 + 16}" y1="${y + bandH / 2}" y2="${y + bandH / 2}" stroke="var(--c-grid)" stroke-dasharray="3 3"/>`;
    });
  } else if (T === 'radar') {
    const n = s.labels.length, cx = W / 2, cy = top + (H - top) / 2 + (s.series.length > 1 ? 10 : 0), r = Math.min(140, (H - top) / 2 - 34), maxV = s.max || Math.max(...s.series.flatMap(x => x.data)) || 1;
    const pt = (i, f) => [cx + r * f * Math.sin(i / n * Math.PI * 2), cy - r * f * Math.cos(i / n * Math.PI * 2)];
    if (s.series.length > 1) body += legend(s.series, top + 6);
    for (let k = 1; k <= 4; k++) body += `<polygon points="${s.labels.map((_, i) => pt(i, k / 4).join(',')).join(' ')}" fill="none" stroke="var(--c-grid)"/>`;
    s.labels.forEach((lb, i) => { const [x, y] = pt(i, 1), [lx, ly] = pt(i, 1.16); body += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--c-grid)"/>` + tx(lx, ly + 4, lb, { size: 11.5, fill: 'var(--c-muted)' }); });
    s.series.forEach(x => { const pts = x.data.map((v, i) => pt(i, v / maxV)); body += `<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="${x.color}" fill-opacity=".22" stroke="${x.color}" stroke-width="2"/>` + pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${x.color}"/>`).join(''); });
  } else if (T === 'sankey') {
    const links = (s.links || []).map(l => ({ s: String(l.source ?? l.from), t: String(l.target ?? l.to), v: +l.value || 0 })).filter(l => l.v > 0);
    const names = [...new Set(links.flatMap(l => [l.s, l.t]))], layer = {};
    names.forEach(nm => layer[nm] = 0);
    for (let it = 0; it < names.length; it++) links.forEach(l => { if (layer[l.t] <= layer[l.s]) layer[l.t] = layer[l.s] + 1; });
    const cols = Math.max(...Object.values(layer)) + 1, val = nm => Math.max(links.filter(l => l.t === nm).reduce((a, l) => a + l.v, 0), links.filter(l => l.s === nm).reduce((a, l) => a + l.v, 0));
    const colNodes = [...Array(cols)].map((_, c) => names.filter(nm => layer[nm] === c));
    const pad = 14, nodeW = 14, L = 20, Rm = 150, usableH = H - top - 16, colGap = (W - L - Rm - nodeW) / Math.max(cols - 1, 1);
    const scale = Math.min(...colNodes.map(ns => (usableH - pad * (ns.length - 1)) / ns.reduce((a, nm) => a + val(nm), 0)));
    const pos = {};
    colNodes.forEach((ns, c) => { const total = ns.reduce((a, nm) => a + val(nm), 0) * scale + pad * (ns.length - 1); let y = top + 6 + (usableH - total) / 2; ns.forEach((nm, i) => { const h = Math.max(2, val(nm) * scale); pos[nm] = { x: L + c * colGap, y, h, outY: y, inY: y, col: PAL[names.indexOf(nm) % PAL.length] }; y += h + pad; }); });
    links.forEach(l => { const a = pos[l.s], b = pos[l.t], h = l.v * scale, x1 = a.x + nodeW, x2 = b.x, y1 = a.outY + h / 2, y2 = b.inY + h / 2, mx = (x1 + x2) / 2; a.outY += h; b.inY += h;
      body += `<path d="M${x1},${y1}C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${a.col}" stroke-opacity=".35" stroke-width="${Math.max(1, h)}"/>`; });
    names.forEach(nm => { const p = pos[nm], last = layer[nm] === cols - 1; body += `<rect x="${p.x}" y="${p.y}" width="${nodeW}" height="${p.h}" rx="2" fill="${p.col}"/>` + tx(last ? p.x - 6 : p.x + nodeW + 6, p.y + p.h / 2 + 4, `${nm} (${fmtNum(val(nm))})`, { anchor: last ? 'end' : 'start', size: 11.5 }); });
  } else if (T === 'scatter' || T === 'bubble') {
    const pts = s.series.flatMap((x, si) => x.data.map(d => ({ x: d[0], y: d[1], r: d[2], c: x.color })));
    const L = 56, B = 46, Tp = top + (s.series.length > 1 ? 26 : 8), pw = W - L - 20, ph = H - Tp - B;
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x0 = Math.min(0, ...xs), x1 = Math.max(...xs) || 1, y0 = Math.min(0, ...ys), y1 = Math.max(...ys) || 1, sx = niceStep(x1 - x0), sy = niceStep(y1 - y0);
    const X = v => L + (v - x0) / (Math.ceil(x1 / sx) * sx - x0) * pw, Y = v => Tp + ph - (v - y0) / (Math.ceil(y1 / sy) * sy - y0) * ph;
    if (s.series.length > 1) body += legend(s.series, top + 12);
    for (let v = y0; v <= Math.ceil(y1 / sy) * sy + 1e-9; v += sy) body += `<line x1="${L}" x2="${L + pw}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--c-grid)"/>` + tx(L - 8, Y(v) + 4, fmtNum(v), { anchor: 'end', size: 11, fill: 'var(--c-muted)' });
    for (let v = x0; v <= Math.ceil(x1 / sx) * sx + 1e-9; v += sx) body += tx(X(v), Tp + ph + 18, fmtNum(v), { size: 11, fill: 'var(--c-muted)' });
    pts.forEach(p => body += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.r ? Math.max(3, Math.sqrt(p.r) * 2) : 5}" fill="${p.c}" fill-opacity=".75"/>`);
    if (s.xLabel) body += tx(L + pw / 2, H - 8, s.xLabel, { fill: 'var(--c-muted)' });
  } else if (T === 'gauge' || T === 'progress') {
    const v = +(s.value ?? s.series[0]?.data[0] ?? 0), max = +(s.max || 100), f = Math.max(0, Math.min(1, v / max)), cx = W / 2, cy = H - 70, r = 150;
    const arc = (a0, a1, col, w) => { const p = a => [cx + r * Math.cos(a), cy + r * Math.sin(a)], [x1, y1] = p(a0), [x2, y2] = p(a1); return `<path d="M${x1},${y1}A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x2},${y2}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`; };
    body += arc(Math.PI, 2 * Math.PI, 'var(--c-grid)', 26) + (f > 0 ? arc(Math.PI, Math.PI + f * Math.PI, PAL[0], 26) : '') + tx(cx, cy - 10, fmtNum(v) + (s.unit || ''), { size: 38, weight: 700 }) + tx(cx, cy + 22, s.label || `of ${fmtNum(max)}${s.unit || ''}`, { fill: 'var(--c-muted)' });
  } else throw new Error(`Unknown chart type "${s.type}". Use bar, line, area, pie, donut, funnel, pyramid, radar, sankey, scatter or gauge.`);
  const ink = themeInk();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="chart-svg" font-family="Segoe UI, system-ui, sans-serif" style="--c-text:${ink.text};--c-muted:${ink.muted};--c-grid:${ink.grid};--c-bg:${ink.bg}">${s.title ? tx(W / 2, 24, s.title, { size: 15, weight: 650 }) : ''}${body}</svg>`;
}
/* For PNG/SVG export the CSS variables must become real colors. */
function chartForExport(svg) {
  const ink = themeInk();
  return svg.replace(/var\(--c-text\)/g, ink.text).replace(/var\(--c-muted\)/g, ink.muted).replace(/var\(--c-grid\)/g, ink.grid).replace(/var\(--c-bg\)/g, ink.bg)
    .replace('<svg ', `<svg style="background:${ink.bg}" `);
}

/* ---------- Mermaid (flowcharts, mind maps, sequence, timeline, gantt, ER, state, quadrant, sankey, xy, radar…) ---------- */
let mermaidState = null;   // null = not tried, 'loading', 'ready', 'missing'
async function loadMermaid() {
  if (mermaidState === 'ready' || mermaidState === 'missing') return mermaidState;
  if (mermaidState === 'loading') { while (mermaidState === 'loading') await sleep(100); return mermaidState; }
  mermaidState = 'loading';
  const ok = await new Promise(res => { const sc = document.createElement('script'); sc.src = '/vendor/mermaid.min.js'; sc.onload = () => res(true); sc.onerror = () => res(false); document.head.appendChild(sc); });
  if (ok && window.mermaid) {
    const dark = settings.theme === 'dark' || (settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'neutral', fontFamily: 'Segoe UI, system-ui, sans-serif' });
    mermaidState = 'ready';
  } else mermaidState = 'missing';
  return mermaidState;
}
let mermaidSeq = 0;
async function hydrateDiagrams(root) {
  const boxes = [...root.querySelectorAll('.diagram[data-pending]')];
  if (!boxes.length) return;
  const st = await loadMermaid();
  for (const box of boxes) {
    box.removeAttribute('data-pending');
    const src = box.closest('.code').querySelector('pre code').textContent;
    const out = box.querySelector('.diagram-out');
    if (st !== 'ready') { out.innerHTML = `<div class="diagram-missing">Diagram support isn't installed yet. <button class="btn small" data-act="install-mermaid">Install diagram support (about 3 MB)</button></div>`; continue; }
    try { const { svg } = await window.mermaid.render('mmd' + (++mermaidSeq), src); out.innerHTML = svg; box.closest('.code').classList.add('rendered'); if (typeof makeZoomable === 'function') makeZoomable(out); }
    catch (e) { out.innerHTML = `<div class="diagram-missing">This diagram has a mistake: ${esc(String(e.message || e).split('\n')[0])}</div>`; }
  }
}
async function installMermaid(btn) {
  btn.disabled = true; btn.textContent = 'Downloading…';
  try { await api('POST', '/api/vendor/mermaid'); mermaidState = null; document.querySelectorAll('.diagram').forEach(d => d.setAttribute('data-pending', '')); hydrateDiagrams(document); toast('Diagram support installed'); }
  catch (e) { btn.disabled = false; btn.textContent = 'Try again'; toast('Could not download diagram support: ' + e.message, 5000); }
}
