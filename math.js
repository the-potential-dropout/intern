'use strict';
/* Intern math: renders LaTeX ($...$, $$...$$, \(...\), \[...\]) as native MathML, no download needed.
   Hover a formula to highlight it; click to copy its LaTeX. */
const TEX_SYMBOLS = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  infty: '∞', partial: '∂', nabla: '∇', hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃', nexists: '∄', neg: '¬', lnot: '¬', top: '⊤', bot: '⊥', angle: '∠', degree: '°', prime: '′', dagger: '†', ldots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱', dots: '…',
};
const TEX_OPS = {
  cdot: '⋅', times: '×', div: '÷', pm: '±', mp: '∓', ast: '∗', star: '⋆', circ: '∘', bullet: '∙', oplus: '⊕', otimes: '⊗', odot: '⊙', wedge: '∧', land: '∧', vee: '∨', lor: '∨', cap: '∩', cup: '∪', setminus: '∖',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', sim: '∼', simeq: '≃', cong: '≅', equiv: '≡', propto: '∝', ll: '≪', gg: '≫', prec: '≺', succ: '≻', mid: '∣', parallel: '∥', perp: '⊥',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', supset: '⊃', subseteq: '⊆', supseteq: '⊇',
  to: '→', rightarrow: '→', leftarrow: '←', gets: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', implies: '⟹', iff: '⟺', mapsto: '↦', uparrow: '↑', downarrow: '↓', longrightarrow: '⟶', longleftarrow: '⟵',
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', vert: '|', Vert: '‖', lbrace: '{', rbrace: '}', '{': '{', '}': '}', '|': '‖',
  colon: ':', therefore: '∴', because: '∵',
};
const TEX_BIG = { sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂', bigoplus: '⨁', bigotimes: '⨂', bigvee: '⋁', bigwedge: '⋀', bigsqcup: '⨆', bigodot: '⨀', biguplus: '⨄' };
// More amssymb symbols, so everything the symbol picker (symbols.js) offers renders here too.
Object.assign(TEX_SYMBOLS, { square: '□', Box: '□', blacksquare: '∎', triangle: '△', lozenge: '◊', ddagger: '‡', checkmark: '✓', sharp: '♯', flat: '♭', natural: '♮', wp: '℘', complement: '∁', beth: 'ℶ', gimel: 'ℷ', imath: 'ı', jmath: 'ȷ', mho: '℧', eth: 'ð', measuredangle: '∡', sphericalangle: '∢', clubsuit: '♣', diamondsuit: '♢', heartsuit: '♡', spadesuit: '♠', S: '§', P: '¶', copyright: '©', pounds: '£', bigstar: '★', varkappa: 'ϰ', digamma: 'ϝ', backprime: '‵', circledR: '®', Finv: 'Ⅎ', Game: '⅁' });
Object.assign(TEX_OPS, { coloneqq: '≔', eqqcolon: '≕', subsetneq: '⊊', supsetneq: '⊋', nsubseteq: '⊈', nsupseteq: '⊉', sqsubseteq: '⊑', sqsupseteq: '⊒', owns: '∋', nmid: '∤', nparallel: '∦', nsim: '≁', ncong: '≇', nleq: '≰', ngeq: '≱', nless: '≮', ngtr: '≯', lesssim: '≲', gtrsim: '≳', leqslant: '⩽', geqslant: '⩾', asymp: '≍', doteq: '≐', triangleq: '≜', approxeq: '≊', backsim: '∽', preceq: '⪯', succeq: '⪰', vdash: '⊢', dashv: '⊣', models: '⊨', vDash: '⊨', Vdash: '⊩', bowtie: '⋈', lhd: '⊲', rhd: '⊳', unlhd: '⊴', unrhd: '⊵',
  updownarrow: '↕', Uparrow: '⇑', Downarrow: '⇓', Updownarrow: '⇕', nearrow: '↗', searrow: '↘', swarrow: '↙', nwarrow: '↖', hookrightarrow: '↪', hookleftarrow: '↩', rightleftharpoons: '⇌', leftrightharpoons: '⇋', rightharpoonup: '⇀', leftharpoonup: '↼', rightleftarrows: '⇄', leftrightarrows: '⇆', longleftrightarrow: '⟷', Longrightarrow: '⟹', Longleftarrow: '⟸', Longleftrightarrow: '⟺', longmapsto: '⟼', leadsto: '⇝', twoheadrightarrow: '↠', curvearrowright: '↷', circlearrowleft: '↺', circlearrowright: '↻', nrightarrow: '↛', nRightarrow: '⇏',
  uplus: '⊎', sqcup: '⊔', sqcap: '⊓', amalg: '⨿', ominus: '⊖', oslash: '⊘', diamond: '⋄', bigcirc: '◯', triangleleft: '◁', triangleright: '▷', dotplus: '∔', ltimes: '⋉', rtimes: '⋊', wr: '≀', intercal: '⊺', barwedge: '⊼', veebar: '⊻', divideontimes: '⋇', smallsetminus: '∖', Join: '⨝', lvert: '|', rvert: '|', lVert: '‖', rVert: '‖', ulcorner: '⌜', urcorner: '⌝', llbracket: '⟦', rrbracket: '⟧' });
const TEX_FUNCS = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'det', 'dim', 'ker', 'deg', 'arg', 'gcd', 'max', 'min', 'sup', 'inf', 'lim', 'limsup', 'liminf', 'Pr', 'mod'];
const TEX_ACCENTS = { hat: '^', widehat: '^', bar: '¯', overline: '¯', vec: '→', overrightarrow: '→', dot: '˙', ddot: '¨', tilde: '~', widetilde: '~', check: 'ˇ', breve: '˘', acute: '´', grave: '`' };
const TEX_COLORS = { teal: '#2fb39a', accent: '#2fb39a', red: '#e5604f', orange: '#f0a04b', amber: '#f0a04b', yellow: '#e8c547', green: '#4cb963', blue: '#4f8fe5', purple: '#9b7be8', violet: '#9b7be8', pink: '#e56fa6', gray: '#8a877f', grey: '#8a877f', black: 'inherit', white: '#fff' };
const TEX_SPACES = { ',': '0.17em', ':': '0.22em', ';': '0.28em', ' ': '0.25em', quad: '1em', qquad: '2em', '!': '-0.17em', enspace: '0.5em' };
const xmlEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function texTokens(src) {
  const t = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') {
      const m = src.slice(i + 1).match(/^([A-Za-z]+|.)/); if (!m) { i++; continue; }
      const s0 = i; i += 1 + m[1].length; t.push({ k: 'cmd', v: m[1], s: s0, e: i });
      if (/^[A-Za-z]/.test(m[1])) while (src[i] === ' ') i++;
    } else if (/\s/.test(c)) i++;
    else if (/[0-9.]/.test(c)) { const m = src.slice(i).match(/^[0-9]*\.?[0-9]+|^[0-9]+/); const v = m ? m[0] : c; t.push({ k: 'num', v, s: i, e: i + v.length }); i += v.length; }
    else { t.push({ k: 'ch', v: c, s: i, e: i + 1 }); i++; }
  }
  return t;
}
function tex2mml(tex, display) {
  const toks = texTokens(tex); let p = 0;
  const peek = () => toks[p], next = () => toks[p++];
  const mo = (v, a = '') => `<mo${a}>${xmlEsc(v)}</mo>`;
  const group = () => {   // a {...} group or a single atom, as one mrow
    const t = peek(); if (!t) return '<mrow></mrow>';
    if (t.k === 'ch' && t.v === '{') { p++; const r = seq('}'); p++; return `<mrow>${r}</mrow>`; }
    return atom();
  };
  const rawGroup = () => {   // text inside {...} exactly as written (spaces included)
    const t = peek(); if (!t || t.v !== '{') { const x = next(); return x ? x.v : ''; }
    p++; let depth = 1, end = t.e;
    while (p < toks.length) { const x = next(); if (x.v === '{' && x.k === 'ch') depth++; if (x.v === '}' && x.k === 'ch' && --depth === 0) { end = x.s; break; } end = x.e; }
    return tex.slice(t.e, end);
  };
  const optArg = () => { if (peek() && peek().v === '[') { p++; const r = seq(']'); p++; return `<mrow>${r}</mrow>`; } return null; };
  const delim = () => { const t = next(); if (!t) return ''; if (t.k === 'cmd') return TEX_OPS[t.v] || (t.v === '.' ? '' : t.v); return t.v === '.' ? '' : t.v; };
  function env(name) {
    const rows = [[]]; let cell = '';
    const endAt = () => { const t = peek(); return t && t.k === 'cmd' && t.v === 'end'; };
    if (name === 'array') rawGroup();
    while (p < toks.length && !endAt()) {
      const t = peek();
      if (t.k === 'ch' && t.v === '&') { p++; rows[rows.length - 1].push(cell); cell = ''; continue; }
      if (t.k === 'cmd' && t.v === '\\') { p++; if (peek() && peek().v === '[') { while (p < toks.length && next().v !== ']'); } rows[rows.length - 1].push(cell); cell = ''; rows.push([]); continue; }
      cell += scripted();
    }
    rows[rows.length - 1].push(cell);
    if (endAt()) { p++; rawGroup(); }
    const body = rows.filter(r => r.some(c => c)).map(r => `<mtr>${r.map((c, i) => `<mtd${/align/.test(name) ? ` style="text-align:${i % 2 ? 'left' : 'right'}"` : name === 'cases' ? ' style="text-align:left"' : ''}>${c}</mtd>`).join('')}</mtr>`).join('');
    const table = `<mtable${/align|cases/.test(name) ? ' columnalign="left"' : ''}>${body}</mtable>`;
    const wrap = { pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], cases: ['{', ''] }[name];
    return wrap ? `<mrow>${mo(wrap[0], ' stretchy="true"')}${table}${wrap[1] ? mo(wrap[1], ' stretchy="true"') : ''}</mrow>` : table;
  }
  function atom() {
    const t = next(); if (!t) return '';
    if (t.k === 'num') return `<mn>${xmlEsc(t.v)}</mn>`;
    if (t.k === 'ch') {
      if (t.v === '{') { const r = seq('}'); p++; return `<mrow>${r}</mrow>`; }
      if (/[A-Za-z]/.test(t.v)) return `<mi>${t.v}</mi>`;
      if (t.v === "'") return mo('′');
      if (t.v === '~') return '<mspace width="0.25em"/>';
      return mo(t.v === '-' ? '−' : t.v, /[()[\]|]/.test(t.v) ? ' stretchy="false"' : '');
    }
    const c = t.v;
    if (TEX_SPACES[c]) return `<mspace width="${TEX_SPACES[c]}"/>`;
    if (c === 'frac' || c === 'dfrac' || c === 'tfrac' || c === 'cfrac') { const a = group(), b = group(); return `<mfrac>${a}${b}</mfrac>`; }
    if (c === 'binom' || c === 'dbinom') { const a = group(), b = group(); return `<mrow>${mo('(')}<mfrac linethickness="0">${a}${b}</mfrac>${mo(')')}</mrow>`; }
    if (c === 'sqrt') { const n = optArg(), a = group(); return n ? `<mroot>${a}${n}</mroot>` : `<msqrt>${a}</msqrt>`; }
    if (TEX_SYMBOLS[c]) return /^[A-Z]/.test(c) && c.length > 1 && /[Α-Ω]/.test(TEX_SYMBOLS[c]) ? `<mi mathvariant="normal">${TEX_SYMBOLS[c]}</mi>` : `<mi>${TEX_SYMBOLS[c]}</mi>`;
    if (TEX_OPS[c]) return mo(TEX_OPS[c]);
    if (TEX_BIG[c]) return mo(TEX_BIG[c], ' largeop="true"' + (/int/.test(c) ? '' : ' movablelimits="true"'));
    if (TEX_FUNCS.includes(c)) return `<mi mathvariant="normal">${c}</mi><mo>&#x2061;</mo><mspace width="0.17em"/>`;   // function name + thin space before its argument
    if (c === 'operatorname') return `<mi mathvariant="normal">${xmlEsc(rawGroup())}</mi>`;
    if (c === 'text' || c === 'textrm' || c === 'mbox' || c === 'textit' || c === 'textbf') return `<mtext${c === 'textbf' ? ' mathvariant="bold"' : c === 'textit' ? ' mathvariant="italic"' : ''}>${xmlEsc(rawGroup()).replace(/^ | $/g, '&#160;')}</mtext>`;   // keep edge spaces in text
    const variants = { mathbf: 'bold', boldsymbol: 'bold-italic', bm: 'bold-italic', mathrm: 'normal', mathit: 'italic', mathbb: 'double-struck', mathcal: 'script', mathscr: 'script', mathfrak: 'fraktur', mathsf: 'sans-serif', mathtt: 'monospace' };
    if (variants[c]) { const inner = group(); return inner.replace(/<mi>/g, `<mi mathvariant="${variants[c]}">`).replace(/<mn>/g, `<mn mathvariant="${variants[c]}">`); }
    if (TEX_ACCENTS[c]) { const a = group(); return `<mover accent="true">${a}${mo(TEX_ACCENTS[c], ' stretchy="true"')}</mover>`; }
    // Emphasis used in derivations: \color{teal}{x}, \textcolor{c}{x}, \boxed{x}, \cancel{x}, \bcancel{x}, \highlight{x}
    if (c === 'color' || c === 'textcolor') { const col = rawGroup().replace(/[^#\w]/g, ''); return `<mrow style="color:${TEX_COLORS[col] || col}">${group()}</mrow>`; }
    if (c === 'boxed' || c === 'fbox') return `<mrow class="tex-boxed" style="border:2px solid currentColor;padding:.15em .3em;border-radius:.2em">${group()}</mrow>`;
    if (c === 'cancel' || c === 'bcancel' || c === 'xcancel') return `<mrow class="tex-cancel ${c}">${group()}</mrow>`;
    if (c === 'highlight' || c === 'colorbox') { if (c === 'colorbox') rawGroup(); return `<mrow class="tex-hl">${group()}</mrow>`; }
    if (c === 'underline') return `<munder>${group()}${mo('_')}</munder>`;
    if (c === 'overbrace' || c === 'underbrace') { const a = group(); return c === 'overbrace' ? `<mover>${a}${mo('⏞', ' stretchy="true"')}</mover>` : `<munder>${a}${mo('⏟', ' stretchy="true"')}</munder>`; }
    if (c === 'left') { const o = delim(); const r = seq('\\right'); p++; const cl = delim(); return `<mrow>${o ? mo(o, ' stretchy="true"') : ''}${r}${cl ? mo(cl, ' stretchy="true"') : ''}</mrow>`; }
    if (/^(big|Big|bigg|Bigg)[lr]?$/.test(c)) { const d = delim(); return mo(d, ' stretchy="true" symmetric="true"'); }
    if (c === 'begin') { const name = rawGroup(); return env(name.replace('*', '')); }
    if (c === 'mod' || c === 'bmod') return mo('mod');
    if (c === 'pmod') return `<mrow>${mo('(')}<mi mathvariant="normal">mod</mi>${group()}${mo(')')}</mrow>`;
    if (/^(displaystyle|textstyle|limits|nolimits|nonumber|notag|label)$/.test(c)) { if (c === 'label') rawGroup(); return ''; }
    if (c === '\\') return '';
    if (c === '%' || c === '$' || c === '#' || c === '&' || c === '_') return mo(c);
    return `<mi mathvariant="normal">${xmlEsc(c)}</mi>`;
  }
  function scripted() {
    const t = peek();
    const big = t && t.k === 'cmd' && (TEX_BIG[t.v] || t.v === 'lim' || t.v === 'max' || t.v === 'min' || t.v === 'sup' || t.v === 'inf');
    // Function names (sin, log, lim…): scripts attach to the name itself (\sin^2 x → sin² x), then the thin space follows.
    const APPLY = '<mo>&#x2061;</mo><mspace width="0.17em"/>';
    const fn = t && t.k === 'cmd' && TEX_FUNCS.includes(t.v);
    let base = atom(), sub = null, sup = null;
    if (fn) base = base.replace(APPLY, '');
    while (peek() && peek().k === 'ch' && (peek().v === '_' || peek().v === '^')) {
      const op = next().v, g = group();
      if (op === '_') sub = g; else sup = g;
    }
    if (peek() && peek().k === 'ch' && peek().v === "'") { while (peek() && peek().v === "'") { p++; sup = (sup || '') + mo('′'); } }
    const under = big && display && !(t && /int/.test(t.v));
    let out = base;
    if (sub && sup) out = under ? `<munderover>${base}${sub}${sup}</munderover>` : `<msubsup>${base}${sub}${sup}</msubsup>`;
    else if (sub) out = under ? `<munder>${base}${sub}</munder>` : `<msub>${base}${sub}</msub>`;
    else if (sup) out = `<msup>${base}${sup.startsWith('<mo') ? `<mrow>${sup}</mrow>` : sup}</msup>`;
    return fn ? out + APPLY : out;
  }
  function seq(end) {
    let out = '';
    while (p < toks.length) {
      const t = peek();
      if (end === '}' && t.k === 'ch' && t.v === '}') break;
      if (end === ']' && t.k === 'ch' && t.v === ']') break;
      if (end === '\\right' && t.k === 'cmd' && t.v === 'right') break;
      if (t.k === 'cmd' && t.v === 'end') break;
      out += scripted();
    }
    return out;
  }
  const body = seq(null);
  return `<math xmlns="http://www.w3.org/1998/Math/MathML"${display ? ' display="block"' : ''}><mrow>${body}</mrow></math>`;
}
function renderMath(tex, display) {
  tex = String(tex).trim();
  let mml; try { mml = tex2mml(tex, display); } catch (e) { return `<code>${esc(tex)}</code>`; }
  return display ? `<div class="math math-block" data-tex="${esc(tex)}" title="Click to copy the LaTeX">${mml}</div>`
                 : `<span class="math" data-tex="${esc(tex)}" title="Click to copy the LaTeX">${mml}</span>`;
}
document.addEventListener('click', e => {
  const m = e.target.closest('.math'); if (!m) return;
  copyText(m.dataset.tex); m.classList.add('copied'); setTimeout(() => m.classList.remove('copied'), 900);
  toast('LaTeX copied');
});
