'use strict';
/* Intern diagram viewer: shows a diagram at a readable size that fits the chat, and lets you move around
   (drag), zoom (Ctrl+scroll, pinch, double-click or the + / − buttons) and open it full screen.
   Used for Mermaid diagrams; works for any element holding one <svg>. */
const DZ_ICON = {
  plus: S('<path d="M12 5v14M5 12h14"/>'),
  minus: S('<path d="M5 12h14"/>'),
  fit: S('<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>'),
  full: S('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'),
  exit: S('<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>'),
};
const DZ_PAD = 14;
const dzMaxH = () => Math.max(260, Math.min(640, Math.round(window.innerHeight * 0.68)));

function makeZoomable(out) {
  const svg = out.querySelector('svg'); if (!svg || out._dz) return;
  // The diagram's natural size, from its viewBox (Mermaid sets one), else from its drawn contents.
  let w = 0, h = 0; const vb = svg.viewBox && svg.viewBox.baseVal;
  if (vb && vb.width) { w = vb.width; h = vb.height; }
  else { try { const r = svg.getBBox(); w = r.width; h = r.height; } catch {} }
  if (!w || !h) return;
  svg.removeAttribute('style'); svg.setAttribute('width', w); svg.setAttribute('height', h);
  svg.style.width = w + 'px'; svg.style.height = h + 'px';   // beat the app-wide icon-size svg rule
  const stage = document.createElement('div'); stage.className = 'dz-stage'; stage.appendChild(svg);
  out.innerHTML = ''; out.appendChild(stage); out.classList.add('dz');
  out.insertAdjacentHTML('beforeend', `<div class="dz-hint">Drag to move · Ctrl+scroll or pinch to zoom · double-click to zoom in</div>
    <div class="dz-ctrl"><button data-dz="out" title="Zoom out (−)">${DZ_ICON.minus}</button><button class="dz-pct" data-dz="fit" title="Fit to view (0)">100%</button><button data-dz="in" title="Zoom in (+)">${DZ_ICON.plus}</button><button data-dz="fit" title="Fit to view (0)">${DZ_ICON.fit}</button><button data-dz="full" title="Full screen (Esc to exit)">${DZ_ICON.full}</button></div>`);
  const st = out._dz = { w, h, s: 1, x: 0, y: 0, touched: false, stage };
  dzFit(out);
  // Refit when the chat width changes (or when the diagram first becomes visible), unless you've zoomed or moved it.
  new ResizeObserver(() => { if (!out.clientWidth) return; if (!st.touched || !st.fitted) dzFit(out); else { dzClamp(out); dzApply(out); } }).observe(out.parentElement || out);
  dzWire(out);
}

function dzFit(out) {
  const st = out._dz, full = out.classList.contains('dz-full');
  const vw = out.clientWidth || out.parentElement.clientWidth; if (!vw) return;
  const aw = vw - DZ_PAD * 2;
  let s;
  if (full) { s = Math.min(aw / st.w, (out.clientHeight - DZ_PAD * 2 - 40) / st.h, 3); }
  else {
    // Fit the whole diagram if that keeps it readable; otherwise keep a readable scale and let you move around.
    const maxH = dzMaxH(), sWidth = Math.min(aw / st.w, 1.5), sAll = Math.min(sWidth, (maxH - DZ_PAD * 2) / st.h);
    s = Math.max(sAll, Math.min(sWidth, 0.8));
    out.style.height = Math.round(Math.min(st.h * s + DZ_PAD * 2, maxH)) + 'px';
  }
  st.s = s; st.x = (vw - st.w * s) / 2; st.y = DZ_PAD;
  const vh = out.clientHeight; if (st.h * s < vh - DZ_PAD * 2) st.y = (vh - st.h * s) / 2;
  st.touched = false; st.fitted = true;
  dzClamp(out); dzApply(out);
}
function dzClamp(out) {
  const st = out._dz, vw = out.clientWidth, vh = out.clientHeight, cw = st.w * st.s, ch = st.h * st.s;
  st.x = cw + DZ_PAD * 2 <= vw ? (vw - cw) / 2 : Math.min(DZ_PAD, Math.max(vw - cw - DZ_PAD, st.x));
  st.y = ch + DZ_PAD * 2 <= vh ? (vh - ch) / 2 : Math.min(DZ_PAD, Math.max(vh - ch - DZ_PAD, st.y));
}
function dzApply(out) {
  const st = out._dz;
  st.stage.style.transform = `translate(${st.x}px, ${st.y}px) scale(${st.s})`;
  const pct = out.querySelector('.dz-pct'); if (pct) pct.textContent = Math.round(st.s * 100) + '%';
  out.classList.toggle('dz-pannable', st.w * st.s + DZ_PAD * 2 > out.clientWidth || st.h * st.s + DZ_PAD * 2 > out.clientHeight);
}
function dzZoom(out, factor, cx, cy) {
  const st = out._dz, ns = Math.min(8, Math.max(0.1, st.s * factor));
  if (cx == null) { cx = out.clientWidth / 2; cy = out.clientHeight / 2; }
  st.x = cx - (cx - st.x) * (ns / st.s); st.y = cy - (cy - st.y) * (ns / st.s); st.s = ns;
  st.touched = true; dzClamp(out); dzApply(out);
}
function dzFull(out, on) {
  out.classList.toggle('dz-full', on);
  document.body.classList.toggle('dz-open', on);
  out.querySelector('[data-dz="full"]').innerHTML = on ? DZ_ICON.exit : DZ_ICON.full;
  out.querySelector('[data-dz="full"]').title = on ? 'Exit full screen (Esc)' : 'Full screen (Esc to exit)';
  out.querySelector('.dz-hint').textContent = on ? 'Drag to move · scroll or pinch to zoom · + / − / 0 keys · Esc to exit' : 'Drag to move · Ctrl+scroll or pinch to zoom · double-click to zoom in';
  if (!on) out.style.height = '';
  requestAnimationFrame(() => dzFit(out));
  if (on) out.focus();
}
function dzWire(out) {
  out.tabIndex = -1;
  out.addEventListener('click', e => {
    const b = e.target.closest('[data-dz]'); if (!b) return;
    e.stopPropagation();
    const a = b.dataset.dz;
    if (a === 'in') dzZoom(out, 1.25); else if (a === 'out') dzZoom(out, 0.8);
    else if (a === 'fit') dzFit(out); else if (a === 'full') dzFull(out, !out.classList.contains('dz-full'));
  });
  out.addEventListener('wheel', e => {
    const full = out.classList.contains('dz-full'), st = out._dz, r = out.getBoundingClientRect();
    if (full || e.ctrlKey) {   // pinch on a touchpad arrives as Ctrl+wheel
      e.preventDefault();
      dzZoom(out, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - r.left, e.clientY - r.top);
      return;
    }
    // Plain scrolling moves through a tall diagram, then hands over to the chat at the top or bottom.
    const before = st.y; st.y -= e.deltaY; st.x -= e.shiftKey ? e.deltaY : e.deltaX; dzClamp(out);
    if (st.y !== before) { e.preventDefault(); st.touched = true; dzApply(out); }
  }, { passive: false });
  let drag = null;
  out.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.dz-ctrl')) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: out._dz.x, sy: out._dz.y, moved: false };
    out.setPointerCapture(e.pointerId);
  });
  out.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true; out.classList.add('dragging');
    const st = out._dz; st.x = drag.sx + dx; st.y = drag.sy + dy; st.touched = true; dzClamp(out); dzApply(out);
  });
  const end = e => { if (drag && e.pointerId === drag.id) { drag = null; out.classList.remove('dragging'); } };
  out.addEventListener('pointerup', end); out.addEventListener('pointercancel', end);
  out.addEventListener('dblclick', e => {
    if (e.target.closest('.dz-ctrl')) return;
    const r = out.getBoundingClientRect(); dzZoom(out, e.shiftKey ? 0.6 : 1.6, e.clientX - r.left, e.clientY - r.top);
  });
  out.addEventListener('keydown', e => {
    if (!out.classList.contains('dz-full')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dzFull(out, false); }
    else if (e.key === '+' || e.key === '=') dzZoom(out, 1.25);
    else if (e.key === '-') dzZoom(out, 0.8);
    else if (e.key === '0') dzFit(out);
  });
}
/* Esc closes a full-screen diagram even if focus moved elsewhere. */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const f = document.querySelector('.dz.dz-full'); if (f) { e.preventDefault(); e.stopPropagation(); dzFull(f, false); }
}, true);
