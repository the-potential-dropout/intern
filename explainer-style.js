'use strict';
/* Intern explainer style & accessibility controls, shared by the setup dialog and the edit board:
   background presets (solid, gradient, or chosen by the AI), colour vision palettes, patterns, larger text,
   reduced motion, and caption size/style. Every choice is checked for contrast (explainer-colors.js). */
const EX_CAP_SIZES = { normal: 'Normal', large: 'Large', xl: 'Extra large' };
const EX_CAP_STYLES = { pill: 'Soft pill', box: 'Solid black box (highest contrast)', outline: 'Outlined text, no box' };

function exSwatchCss(kind, b) { return kind === 'gradient' ? (b.radial ? `radial-gradient(circle at 30% 25%, ${b.c.join(', ')})` : `linear-gradient(${b.angle || 135}deg, ${b.c.join(', ')})`) : b.c[0]; }
/* v = { background: 'auto' | 'theme' | {kind, id}, a11y: {...}, captions } */
function exStyleHtml(v, opts = {}) {
  const bg = v.background || 'auto', A = v.a11y || {}, sel = (k, id) => typeof bg === 'object' && bg.kind === k && bg.id === id;
  const sw = kind => Object.entries(EX_BACKGROUNDS[kind]).map(([id, b]) => `<button class="exsw${sel(kind, id) ? ' on' : ''}" data-bg="${kind}:${id}" title="${exEsc(b.label)}" style="background:${exSwatchCss(kind, b)}"></button>`).join('');
  return `<div class="exst">
    <div class="field"><label>Background</label>
      <div class="exsw-row"><button class="exsw-chip${bg === 'auto' ? ' on' : ''}" data-bg="auto">✦ Auto: AI picks</button><button class="exsw-chip${bg === 'theme' ? ' on' : ''}" data-bg="theme">Look's own</button></div>
      <div class="exsw-lbl">Solid colours</div><div class="exsw-grid">${sw('solid')}</div>
      <div class="exsw-lbl">Gradients</div><div class="exsw-grid">${sw('gradient')}</div>
      <div class="help">Text, charts and animations always get colours that contrast with the background (at least 4.5:1 for text, 3:1 for graphics).</div></div>
    <details class="exa11y"${opts.openA11y ? ' open' : ''}><summary>Accessibility</summary>
      <div class="field"><label>Colour vision</label>
        <div class="exvis">${Object.entries(EX_VISION).map(([k, x]) => `<label class="exvis-opt${(A.vision || 'normal') === k ? ' on' : ''}"><input type="radio" name="exvis${opts.id || ''}" data-a11y="vision" value="${k}"${(A.vision || 'normal') === k ? ' checked' : ''}><span class="exvis-sw">${(x.acc || EX_THEME_COLORS.ink.acc).map(c => `<i style="background:${c}"></i>`).join('')}</span><span><b>${exEsc(x.label)}</b><small>${exEsc(x.desc)}</small></span></label>`).join('')}</div></div>
      <label class="exck"><input type="checkbox" data-a11y="patterns"${A.patterns ? ' checked' : ''}> Patterns and line styles in charts, so nothing depends on colour alone <small>(on automatically for the colour-vision options)</small></label>
      <label class="exck"><input type="checkbox" data-a11y="largeText"${A.largeText ? ' checked' : ''}> Larger text</label>
      <label class="exck"><input type="checkbox" data-a11y="reduceMotion"${A.reduceMotion ? ' checked' : ''}> Reduce motion (gentle fades instead of slides, zooms and blur)</label>
      <div class="field"><label class="exck"><input type="checkbox" data-st="captions"${v.captions !== false ? ' checked' : ''}> Captions on the video, for deaf and hard-of-hearing viewers</label>
        <div class="ex-grid2"><label class="exsel">Caption size <select data-a11y="captionSize">${Object.entries(EX_CAP_SIZES).map(([k, l]) => `<option value="${k}"${(A.captionSize || 'normal') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="exsel">Caption style <select data-a11y="captionStyle">${Object.entries(EX_CAP_STYLES).map(([k, l]) => `<option value="${k}"${(A.captionStyle || 'pill') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
        <div class="help">Every exported MP4 also comes with a subtitle file (.srt) and a built-in caption track that video players and sites can switch on.</div></div>
    </details>
    ${opts.report ? '<div class="excontrast" id="exContrast"></div>' : ''}
  </div>`;
}
function exReadStyle(root, prev = {}) {
  const v = { background: prev.background || 'auto', a11y: { ...(prev.a11y || {}) }, captions: prev.captions };
  const on = root.querySelector('[data-bg].on'); if (on) { const b = on.dataset.bg; v.background = b === 'auto' || b === 'theme' ? b : { kind: b.split(':')[0], id: b.split(':')[1] }; }
  root.querySelectorAll('[data-a11y]').forEach(el => { if (el.type === 'radio') { if (el.checked) v.a11y[el.dataset.a11y] = el.value; } else v.a11y[el.dataset.a11y] = el.type === 'checkbox' ? el.checked : el.value; });
  const cap = root.querySelector('[data-st="captions"]'); if (cap) v.captions = cap.checked;
  return v;
}
/* Clicking a swatch selects it; radio cards light up. */
function exWireStyle(root, onChange) {
  root.addEventListener('click', e => { const b = e.target.closest('[data-bg]'); if (!b) return; e.preventDefault(); root.querySelectorAll('[data-bg]').forEach(x => x.classList.toggle('on', x === b)); onChange && onChange(); });
  root.addEventListener('change', e => { if (e.target.dataset.a11y === 'vision') root.querySelectorAll('.exvis-opt').forEach(l => l.classList.toggle('on', l.querySelector('input').checked)); onChange && onChange(); });
}
const exBgToProject = bg => bg && typeof bg === 'object' ? bg : null;
function exContrastHtml(p) {
  const r = exContrastReport(p), bad = r.filter(x => !x.ok);
  return `<div class="exc-row"><b>${bad.length ? '⚠' : '✓'} Contrast check</b><span>${bad.length ? `${bad.length} colour${bad.length > 1 ? 's' : ''} adjusted below target` : 'all text and graphics pass'}</span></div>` +
    `<div class="exc-sw">${r.map(x => `<span title="${exEsc(x.name)}: ${x.ratio}:1"><i style="background:${x.color}"></i>${x.ratio}:1</span>`).join('')}</div>`;
}

/* ---------- in the setup dialog ---------- */
function exStyleInDialog() {
  const s = settings.explainer || {}, box = $('#exStyleBox');
  box.innerHTML = exStyleHtml({ background: s.background || 'auto', a11y: s.a11y || {}, captions: s.captions !== false }, { id: 'd' });
  exWireStyle(box);
}
/* ---------- in the edit board: a "Style" panel in place of the scene inspector ---------- */
function exShowStylePanel() {
  const b = Ex.board; if (!b) return; const p = b.p;
  Ex.stylePanel = true; $('#exbStyleBtn').classList.add('on');
  const box = $('#exbInspector');
  box.innerHTML = `<div class="exst-head"><b>Video style &amp; accessibility</b><button class="btn small" id="exbStyleDone">Back to scene</button></div>` +
    exStyleHtml({ background: p.background || 'theme', a11y: p.a11y || {}, captions: p.captions !== false }, { id: 'b', openA11y: true, report: true });
  $('#exContrast').innerHTML = exContrastHtml(p);
  $('#exbStyleDone').onclick = () => { Ex.stylePanel = false; $('#exbStyleBtn').classList.remove('on'); exRenderInspector(); };
  exWireStyle(box.querySelector('.exst'), () => {
    const v = exReadStyle(box, { background: p.background, a11y: p.a11y, captions: p.captions });
    p.background = v.background === 'theme' || v.background === 'auto' ? null : v.background; p.a11y = v.a11y; p.captions = v.captions;
    $('#exbCaptions').checked = p.captions !== false;
    $('#exContrast').innerHTML = exContrastHtml(p); exChanged();
  });
}
