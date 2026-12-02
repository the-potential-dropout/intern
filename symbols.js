'use strict';
/* Intern math symbols: a searchable picker for math symbols and LaTeX templates.
   Search by name ("lambda" shows λ, Λ, bold λ...), by meaning ("for all", "union") or by what it looks like
   ("squiggly line" → ∫, "sideways 8" → ∞, "upside down A" → ∀). Picking a symbol types its LaTeX where the
   cursor is, wrapped in $...$ when you're not already inside math. Open it with the Σ button or Ctrl+Shift+S. */
const SYM_CATS = [
  { id: 'greek', label: 'Greek' }, { id: 'ops', label: 'Operators' }, { id: 'rel', label: 'Relations' }, { id: 'arrows', label: 'Arrows' },
  { id: 'sets', label: 'Sets & logic' }, { id: 'calc', label: 'Calculus' }, { id: 'struct', label: 'Structures' }, { id: 'misc', label: 'Other' },
];
const SYMS = [];
/* add(category, latex, name, keywords, options). Options: ins = text to insert (‸ marks where the cursor goes,
   empty {} are slots you can Tab between), more = only shown when searching (variants). */
const symAdd = (cat, tex, name, kw = '', o = {}) => SYMS.push({ cat, tex, name, kw, ...o });

/* ---------- Greek: every letter with its capital, variant forms and bold version ---------- */
[
  ['alpha', 'A', 'fish, a, angle, alfa'], ['beta', 'B', 'b, ss, eszett'], ['gamma', 'Γ', 'y, gamma ray, upside down l (capital)'],
  ['delta', 'Δ', 'd, change, change in, difference, triangle (capital), discriminant'], ['epsilon', 'E', 'e, small number, backwards 3, euro', 'varepsilon'],
  ['zeta', 'Z', 'z, squiggle z, riemann zeta'], ['eta', 'H', 'n, efficiency, n with tail'], ['theta', 'Θ', 'angle, o with line, circle with line, zero with line', 'vartheta'],
  ['iota', 'I', 'i without dot'], ['kappa', 'K', 'k, curvature', 'varkappa'], ['lambda', 'Λ', 'wavelength, eigenvalue, upside down y, tent (capital), upside down v (capital)'],
  ['mu', 'M', 'u, micro, mean, friction coefficient, u with tail'], ['nu', 'N', 'v, frequency'], ['xi', 'Ξ', 'squiggle e, scribble, three lines (capital)'],
  ['omicron', 'O', 'o'], ['pi', 'Π', '3.14, circle constant, table, product (capital)', 'varpi'], ['rho', 'P', 'p, density, resistivity, correlation', 'varrho'],
  ['sigma', 'Σ', 'o with tail, standard deviation, sum (capital), sideways m (capital)', 'varsigma'], ['tau', 'T', 't, torque, time constant'],
  ['upsilon', 'Υ', 'u, y (capital)'], ['phi', 'Φ', 'o with slash, circle with line, golden ratio, flux, angle', 'varphi'], ['chi', 'X', 'x, chi squared'],
  ['psi', 'Ψ', 'trident, pitchfork, wave function, candelabra'], ['omega', 'Ω', 'w, angular velocity, ohm (capital), horseshoe (capital), headphones (capital)'],
].forEach(([n, cap, kw, variant]) => {
  if (n !== 'omicron') symAdd('greek', '\\' + n, 'lowercase ' + n, kw);
  else symAdd('greek', 'o', 'lowercase omicron (same as Latin o)', kw, { more: true });
  if (/^[Α-Ω]$/.test(cap)) symAdd('greek', '\\' + n[0].toUpperCase() + n.slice(1), 'capital ' + n, kw);
  else symAdd('greek', '\\mathrm{' + cap + '}', 'capital ' + n + ' (same as Latin ' + cap + ')', kw, { more: true });
  if (variant) symAdd('greek', '\\' + variant, 'variant ' + n, kw + ', curly, script, alternate');
  symAdd('greek', '\\boldsymbol{\\' + (n === 'omicron' ? 'mathrm{o}' : n) + '}', 'bold ' + n, kw + ', bold, vector', { more: true });
});
['hbar|h bar, planck constant reduced, h with line', 'ell|script l, curly l, cursive l, length', 'aleph|aleph, hebrew, cardinal, infinity size', 'beth|beth, hebrew', 'imath|dotless i', 'jmath|dotless j', 'eth|eth, d with line', 'digamma|digamma, f']
  .forEach(x => { const [n, kw] = x.split('|'); symAdd('greek', '\\' + n, n, kw, { more: n !== 'hbar' && n !== 'ell' && n !== 'aleph' }); });

/* ---------- operators ---------- */
[
  ['+', 'plus', 'add, plus sign, cross'], ['-', 'minus', 'subtract, dash, hyphen, negative'], ['\\pm', 'plus or minus', 'plus minus, plus over minus, both signs'],
  ['\\mp', 'minus or plus', 'minus plus'], ['\\times', 'times', 'multiply, multiplication, x, cross product, cross'], ['\\div', 'divide', 'division, obelus, dot line dot'],
  ['\\cdot', 'centered dot', 'dot, multiply, dot product, middle dot, times dot'], ['\\ast', 'asterisk', 'star, convolution, snowflake'], ['\\star', 'star', 'star operator, five point star'],
  ['\\circ', 'ring', 'compose, composition, small circle, function composition, o'], ['\\bullet', 'bullet', 'filled dot, big dot'], ['\\oplus', 'circled plus', 'xor, direct sum, plus in circle'],
  ['\\ominus', 'circled minus', 'minus in circle'], ['\\otimes', 'circled times', 'tensor product, x in circle'], ['\\odot', 'circled dot', 'hadamard, dot in circle'],
  ['\\oslash', 'circled slash', 'slash in circle'], ['\\wedge', 'wedge', 'and, logical and, caret, hat, roof, upside down v, wedge product'], ['\\vee', 'vee', 'or, logical or, v'],
  ['\\cap', 'intersection', 'cap, upside down u, n, and (sets), both'], ['\\cup', 'union', 'cup, u, or (sets), either'], ['\\setminus', 'set minus', 'difference, backslash, without'],
  ['\\uplus', 'multiset union', 'u with plus'], ['\\sqcup', 'square union', 'square cup, disjoint union'], ['\\sqcap', 'square intersection', 'square cap'],
  ['\\dagger', 'dagger', 'conjugate transpose, adjoint, cross, sword'], ['\\ddagger', 'double dagger', 'double cross'], ['\\amalg', 'amalgamation', 'coproduct'],
  ['\\ltimes', 'left semidirect product', ''], ['\\rtimes', 'right semidirect product', ''], ['\\wr', 'wreath product', 'squiggle'],
].forEach(([t, n, kw]) => symAdd('ops', t, n, kw));

/* ---------- relations ---------- */
[
  ['=', 'equals', 'equal sign, same'], ['\\neq', 'not equal', 'crossed equals, slash equals, unequal, different'], ['<', 'less than', 'smaller, fewer'], ['>', 'greater than', 'bigger, more than'],
  ['\\leq', 'less than or equal', 'at most, le, no more than'], ['\\geq', 'greater than or equal', 'at least, ge, no less than'], ['\\ll', 'much less than', 'double less'], ['\\gg', 'much greater than', 'double greater'],
  ['\\approx', 'approximately equal', 'wavy equals, squiggly equals, about, roughly, almost equal, around'], ['\\sim', 'similar', 'tilde, squiggle, wavy line, distributed as, ~, on the order of'],
  ['\\simeq', 'asymptotically equal', 'squiggle over line, homotopic'], ['\\cong', 'congruent', 'isomorphic, equals with squiggle, squiggle over equals'],
  ['\\equiv', 'equivalent', 'three lines, triple equals, identical, congruent modulo, defined as'], ['\\propto', 'proportional to', 'varies with, open infinity, fish, alpha-like'],
  ['\\doteq', 'approaches the limit', 'dot over equals'], ['\\triangleq', 'defined as', 'delta equals, triangle equals, definition'], ['\\coloneqq', 'assigned', 'colon equals, := , define'],
  ['\\lesssim', 'less than or about', 'less than squiggle'], ['\\gtrsim', 'greater than or about', 'greater than squiggle'], ['\\asymp', 'asymptotic', 'same order'],
  ['\\leqslant', 'less or equal (slanted)', 'slanted less equal'], ['\\geqslant', 'greater or equal (slanted)', 'slanted greater equal'],
  ['\\prec', 'precedes', 'curly less than'], ['\\succ', 'succeeds', 'curly greater than'], ['\\preceq', 'precedes or equals', ''], ['\\succeq', 'succeeds or equals', 'positive semidefinite'],
  ['\\perp', 'perpendicular', 'orthogonal, upside down t, right angle, independent'], ['\\parallel', 'parallel', 'two lines, double bar, ||'],
  ['\\mid', 'divides', 'vertical bar, given, such that, line, pipe'], ['\\nmid', 'does not divide', 'crossed bar'], ['\\nsim', 'not similar', ''], ['\\ncong', 'not congruent', ''],
  ['\\nleq', 'not less or equal', ''], ['\\ngeq', 'not greater or equal', ''], ['\\vdash', 'proves', 'turnstile, entails syntactically, sideways t'],
  ['\\models', 'models', 'double turnstile, satisfies, entails'], ['\\dashv', 'left turnstile', 'adjoint'], ['\\bowtie', 'natural join', 'bow tie'],
  ['\\lhd', 'normal subgroup', 'left triangle'], ['\\rhd', 'contains as normal subgroup', 'right triangle'],
].forEach(([t, n, kw]) => symAdd('rel', t, n, kw));

/* ---------- arrows ---------- */
[
  ['\\to', 'right arrow', 'to, tends to, goes to, approaches, maps to, function, arrow'], ['\\leftarrow', 'left arrow', 'gets, from, assign'], ['\\leftrightarrow', 'left right arrow', 'both ways, two way arrow'],
  ['\\Rightarrow', 'implies', 'double arrow, then, so, fat arrow, double right arrow'], ['\\Leftarrow', 'is implied by', 'double left arrow, if'], ['\\Leftrightarrow', 'if and only if', 'iff, double both ways, equivalent'],
  ['\\implies', 'implies (long)', 'long double arrow, then'], ['\\iff', 'if and only if (long)', 'iff, equivalent, long double both ways'],
  ['\\mapsto', 'maps to', 'bar arrow, function rule, goes to'], ['\\longmapsto', 'maps to (long)', 'long bar arrow'], ['\\longrightarrow', 'long right arrow', 'long arrow, converges'],
  ['\\longleftarrow', 'long left arrow', ''], ['\\longleftrightarrow', 'long left right arrow', ''], ['\\uparrow', 'up arrow', 'increase, rises'], ['\\downarrow', 'down arrow', 'decrease, falls'],
  ['\\updownarrow', 'up down arrow', ''], ['\\Uparrow', 'double up arrow', ''], ['\\Downarrow', 'double down arrow', ''], ['\\nearrow', 'up right arrow', 'increasing, diagonal arrow, northeast'],
  ['\\searrow', 'down right arrow', 'decreasing, southeast'], ['\\swarrow', 'down left arrow', 'southwest'], ['\\nwarrow', 'up left arrow', 'northwest'],
  ['\\hookrightarrow', 'hook arrow', 'injection, embedding, inclusion, one to one'], ['\\twoheadrightarrow', 'two-headed arrow', 'surjection, onto'],
  ['\\rightleftharpoons', 'equilibrium', 'reversible reaction, chemistry, harpoons, both directions'], ['\\rightleftarrows', 'two arrows', 'reversible, back and forth'],
  ['\\rightharpoonup', 'right harpoon', 'half arrow, vector'], ['\\leadsto', 'leads to', 'squiggly arrow, wavy arrow'], ['\\circlearrowright', 'clockwise arrow', 'rotate, circle arrow'],
  ['\\circlearrowleft', 'counterclockwise arrow', 'rotate, anticlockwise, circle arrow'], ['\\nrightarrow', 'does not map to', 'crossed arrow'], ['\\nRightarrow', 'does not imply', 'crossed double arrow'],
].forEach(([t, n, kw]) => symAdd('arrows', t, n, kw));

/* ---------- sets & logic ---------- */
[
  ['\\in', 'element of', 'in, belongs to, is in, member, e shape, epsilon (set)'], ['\\notin', 'not an element of', 'not in, does not belong, crossed e'], ['\\ni', 'contains as element', 'owns, backwards e (set), such that'],
  ['\\subset', 'subset', 'proper subset, contained in, sideways u, c shape'], ['\\supset', 'superset', 'contains, backwards c'], ['\\subseteq', 'subset or equal', 'subset equal, contained in or equal'],
  ['\\supseteq', 'superset or equal', ''], ['\\subsetneq', 'proper subset (strict)', 'subset not equal'], ['\\nsubseteq', 'not a subset', ''],
  ['\\emptyset', 'empty set', 'null set, zero with slash, nothing, o with slash, no elements'], ['\\varnothing', 'empty set (round)', 'null set, circle with slash, nothing'],
  ['\\forall', 'for all', 'upside down a, every, each, for every, universal'], ['\\exists', 'there exists', 'backwards e, reversed e, mirror e, some, there is, existential'],
  ['\\nexists', 'there does not exist', 'crossed backwards e, no such'], ['\\neg', 'not', 'negation, hook, logical not, corner'], ['\\land', 'and (logic)', 'wedge, conjunction, upside down v'],
  ['\\lor', 'or (logic)', 'vee, disjunction, v'], ['\\top', 'true', 'top, tautology, t'], ['\\bot', 'false', 'bottom, contradiction, upside down t'],
  ['\\therefore', 'therefore', 'three dots, triangle of dots, so, hence'], ['\\because', 'because', 'upside down three dots, since'],
  ['\\mathbb{N}', 'natural numbers', 'double n, blackboard n, counting numbers, positive integers'], ['\\mathbb{Z}', 'integers', 'double z, whole numbers, blackboard z'],
  ['\\mathbb{Q}', 'rational numbers', 'double q, fractions, rationals'], ['\\mathbb{R}', 'real numbers', 'double r, reals, blackboard r, number line'],
  ['\\mathbb{C}', 'complex numbers', 'double c, complex plane'], ['\\mathbb{P}', 'probability / primes', 'double p'], ['\\mathbb{E}', 'expected value', 'double e, expectation'],
  ['\\complement', 'complement', 'c superscript, set complement'], ['\\wp', 'power set', 'weierstrass p, script p, curly p'], ['\\mathcal{P}', 'power set (script)', 'curly p'],
  ['\\{\\,‸\\,\\}', 'set braces', 'curly braces, set of, set builder, curly brackets', { ins: '\\{ ‸ \\}' }],
  ['\\{x \\mid x > 0\\}', 'set builder', 'set of all, such that', { ins: '\\{ ‸ \\mid  \\}' }],
].forEach(([t, n, kw, o]) => symAdd('sets', t, n, kw, o));

/* ---------- calculus & analysis ---------- */
[
  ['\\int', 'integral', 'squiggly line, s shape, long s, snake, area under the curve, antiderivative, integrate'],
  ['\\int_{a}^{b}', 'definite integral', 'integral from a to b, bounds, limits of integration, squiggly line', { ins: '\\int_{‸}^{} \\, d' }],
  ['\\iint', 'double integral', 'two squiggles, area integral'], ['\\iiint', 'triple integral', 'three squiggles, volume integral'],
  ['\\oint', 'contour integral', 'loop integral, closed integral, integral with circle, line integral'],
  ['\\sum', 'sum', 'sigma, summation, add up, big e, sideways m, total, series'], ['\\sum_{i=1}^{n}', 'sum from i to n', 'summation with limits, series, sigma', { ins: '\\sum_{‸}^{}' }],
  ['\\prod', 'product', 'big pi, multiply all, product notation'], ['\\prod_{i=1}^{n}', 'product with limits', 'big pi', { ins: '\\prod_{‸}^{}' }],
  ['\\lim_{x \\to a}', 'limit', 'lim, approaches, tends to, goes to', { ins: '\\lim_{‸ \\to }' }], ['\\lim_{x \\to \\infty}', 'limit at infinity', 'lim, goes to infinity', { ins: '\\lim_{‸ \\to \\infty}' }],
  ['\\infty', 'infinity', 'sideways 8, lazy eight, forever, endless, infinite, unbounded, loop'], ['\\partial', 'partial', 'curly d, backwards 6, partial derivative, del'],
  ['\\nabla', 'nabla', 'gradient, del, upside down triangle, inverted triangle, divergence, curl'], ['\\Delta', 'Laplacian / change', 'triangle, delta, change in'],
  ['\\frac{d}{dx}', 'derivative', 'd by dx, differentiate, derivative operator, dy/dx', { ins: '\\frac{d‸}{dx}' }], ['\\frac{dy}{dx}', 'dy over dx', 'derivative, slope, rate of change', { ins: '\\frac{d‸}{d}' }],
  ['\\frac{\\partial f}{\\partial x}', 'partial derivative', 'curly d over curly d, partial fraction', { ins: '\\frac{\\partial ‸}{\\partial }' }],
  ['\\frac{d^{2}y}{dx^{2}}', 'second derivative', 'd squared', { ins: '\\frac{d^{2}‸}{d^{2}}' }], ["f'(x)", 'prime (derivative)', "apostrophe, dash, f prime, tick", { ins: "'" }],
  ['\\dot{x}', 'time derivative (dot)', 'dot on top, newton dot, velocity', { ins: '\\dot{‸}' }], ['\\ddot{x}', 'second time derivative', 'two dots on top, acceleration', { ins: '\\ddot{‸}' }],
  ['\\,dx', 'dx (with space)', 'differential, d x, integrate with respect to', { ins: '\\,d‸' }], ['\\log_{b}', 'logarithm base b', 'log, log base', { ins: '\\log_{‸}' }],
  ['\\ln', 'natural log', 'ln, log e'], ['\\exp', 'exponential', 'exp, e to the'], ['\\sin', 'sine', 'sin, trig'], ['\\cos', 'cosine', 'cos, trig'], ['\\tan', 'tangent', 'tan, trig'],
  ['\\max', 'maximum', 'max, biggest'], ['\\min', 'minimum', 'min, smallest'], ['\\sup', 'supremum', 'sup, least upper bound'], ['\\inf', 'infimum', 'inf, greatest lower bound'],
].forEach(([t, n, kw, o]) => symAdd('calc', t, n, kw, o));

/* ---------- structures: templates you fill in (Tab jumps to the next empty slot) ---------- */
[
  ['\\frac{a}{b}', 'fraction', 'over, divide, divided by, ratio, a over b, numerator denominator, stacked', '\\frac{‸}{}'],
  ['\\sqrt{x}', 'square root', 'root, radical, check mark, sqrt', '\\sqrt{‸}'], ['\\sqrt[n]{x}', 'nth root', 'cube root, root with index, radical', '\\sqrt[‸]{}'],
  ['x^{2}', 'power', 'exponent, squared, superscript, to the power, raised to', '^{‸}'], ['x_{i}', 'subscript', 'index, little number below, lower', '_{‸}'],
  ['x_{i}^{2}', 'subscript and power', 'both, sub and super', '_{‸}^{}'], ['e^{x}', 'e to the x', 'exponential, e power', 'e^{‸}'],
  ['\\binom{n}{k}', 'binomial', 'choose, combination, n choose k, nck', '\\binom{‸}{}'], ['\\vec{v}', 'vector arrow', 'arrow on top, vector', '\\vec{‸}'],
  ['\\hat{x}', 'hat', 'unit vector, caret, estimator, roof on top', '\\hat{‸}'], ['\\bar{x}', 'bar', 'mean, average, line on top, conjugate, overline', '\\bar{‸}'],
  ['\\overline{AB}', 'overline', 'line segment, long bar, complement', '\\overline{‸}'], ['\\tilde{x}', 'tilde accent', 'squiggle on top, wavy on top', '\\tilde{‸}'],
  ['\\mathbf{v}', 'bold', 'bold letter, vector bold, matrix', '\\mathbf{‸}'], ['\\left| x \\right|', 'absolute value', 'abs, modulus, bars, magnitude, vertical bars', '\\left| ‸ \\right|'],
  ['\\left\\| x \\right\\|', 'norm', 'double bars, length, magnitude', '\\left\\| ‸ \\right\\|'], ['\\left( x \\right)', 'parentheses (stretchy)', 'brackets, round brackets, big parentheses', '\\left( ‸ \\right)'],
  ['\\left[ x \\right]', 'square brackets (stretchy)', 'big brackets', '\\left[ ‸ \\right]'], ['\\left\\{ x \\right\\}', 'curly braces (stretchy)', 'big braces, set', '\\left\\{ ‸ \\right\\}'],
  ['\\lfloor x \\rfloor', 'floor', 'round down, greatest integer', '\\lfloor ‸ \\rfloor'], ['\\lceil x \\rceil', 'ceiling', 'round up', '\\lceil ‸ \\rceil'],
  ['\\langle x \\rangle', 'angle brackets', 'inner product, bra ket, expectation, chevrons', '\\langle ‸ \\rangle'],
  ['\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', 'matrix', 'grid, array, 2x2, parentheses matrix, table', '\\begin{pmatrix} ‸ &  \\\\  &  \\end{pmatrix}'],
  ['\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}', 'matrix (square brackets)', 'grid, array, bracket matrix', '\\begin{bmatrix} ‸ &  \\\\  &  \\end{bmatrix}'],
  ['\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}', 'determinant', 'det, bars matrix', '\\begin{vmatrix} ‸ &  \\\\  &  \\end{vmatrix}'],
  ['\\begin{pmatrix} x \\\\ y \\end{pmatrix}', 'column vector', 'vertical vector, column', '\\begin{pmatrix} ‸ \\\\  \\end{pmatrix}'],
  ['\\begin{cases} a & x > 0 \\\\ b & x \\le 0 \\end{cases}', 'piecewise', 'cases, curly brace, big brace, system, if otherwise', '\\begin{cases} ‸ & \\text{if }  \\\\  & \\text{otherwise} \\end{cases}'],
  ['\\begin{aligned} a &= b \\\\ &= c \\end{aligned}', 'aligned steps', 'align, multi-line, work, steps, line up equals', '\\begin{aligned} ‸ &=  \\\\ &=  \\end{aligned}'],
  ['\\overbrace{a+b}^{n}', 'overbrace', 'brace on top, curly brace above', '\\overbrace{‸}^{}'], ['\\underbrace{a+b}_{n}', 'underbrace', 'brace below, curly brace under', '\\underbrace{‸}_{}'],
  ['\\text{if}', 'text in math', 'words, text, plain text, label', '\\text{‸}'], ['a \\pmod{n}', 'mod', 'modulo, remainder, congruence', '\\pmod{‸}'],
].forEach(([t, n, kw, ins]) => symAdd('struct', t, n, kw, { ins }));

/* ---------- other ---------- */
[
  ['^{\\circ}', 'degree', 'degrees, temperature, small circle on top, angle degrees', { ins: '^{\\circ}' }], ['\\angle', 'angle', 'angle sign, less than corner'],
  ['\\measuredangle', 'measured angle', 'angle with arc'], ['\\triangle', 'triangle', 'triangle shape, delta shape'], ['\\square', 'square', 'box, empty box, end of proof'],
  ['\\blacksquare', 'end of proof', 'qed, filled square, tombstone, black box'], ['\\diamond', 'diamond', 'rhombus'], ['\\ldots', 'dots', 'ellipsis, three dots, and so on, dot dot dot, low dots'],
  ['\\cdots', 'centered dots', 'middle dots, three dots centered'], ['\\vdots', 'vertical dots', 'dots down, column dots'], ['\\ddots', 'diagonal dots', 'slanted dots, matrix dots'],
  ['\\prime', 'prime', 'apostrophe, tick, dash'], ['\\Re', 'real part', 'fraktur r, gothic r'], ['\\Im', 'imaginary part', 'fraktur i, gothic i'],
  ['\\checkmark', 'check mark', 'tick, correct, done, yes'], ['\\bigstar', 'big star', 'filled star'], ['\\sharp', 'sharp', 'music, hash'], ['\\flat', 'flat', 'music, b'],
  ['\\natural', 'natural', 'music'], ['\\clubsuit', 'club', 'cards'], ['\\heartsuit', 'heart', 'cards, love'], ['\\spadesuit', 'spade', 'cards'], ['\\diamondsuit', 'diamond suit', 'cards'],
  ['\\S', 'section', 'section sign, double s'], ['\\P', 'paragraph', 'pilcrow'], ['\\%', 'percent', 'percentage'], ['\\$', 'dollar', 'money, dollar sign'],
  ['\\quad', 'space', 'gap, wide space, quad', { glyph: '␣' }], ['\\,', 'thin space', 'small gap', { glyph: '·' }],
].forEach(([t, n, kw, o]) => symAdd('misc', t, n, kw, o));

/* ---------- search ---------- */
const symNorm = s => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const symCmds = tex => (String(tex).match(/\\([A-Za-z]+)/g) || []).map(c => c.slice(1).toLowerCase()).filter(c => !/^(boldsymbol|mathrm|mathbb|left|right|begin|end|text|frac)$/.test(c));
function symOneEdit(a, b) {   // true when a and b differ by at most one letter (typo tolerance)
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
SYMS.forEach((s, i) => {
  s.i = i; s._n = symNorm(s.name); s._k = s.kw.split(',').map(symNorm).filter(Boolean); s._c = symCmds(s.tex);
  s._words = [...new Set((s._n + ' ' + s._k.join(' ') + ' ' + s._c.join(' ')).split(' '))];
  const m = s.tex.match(/^\\([A-Za-z]+)$/);
  if (!s.glyph && m) s.glyph = TEX_SYMBOLS[m[1]] || TEX_OPS[m[1]] || TEX_BIG[m[1]] || '';
  if (!s.glyph && /^[-+=<>]$/.test(s.tex)) s.glyph = s.tex === '-' ? '−' : s.tex;
});
function symScore(s, q, words) {
  if (!q) return 0;
  if (s.glyph && s.glyph === q.trim()) return 1000;
  const nq = symNorm(q); if (!nq) return 0;
  let sc = 0;
  if (s._c.includes(nq) || s.tex.toLowerCase() === nq || s.tex.toLowerCase() === '\\' + nq) sc = 120;
  else if (s._c.some(c => c.startsWith(nq) && nq.length >= 2)) sc = 75;
  if (s._n === nq) sc = Math.max(sc, 110);
  if (s._k.includes(nq)) sc = Math.max(sc, 100);
  if (s._n.startsWith(nq) || s._n.split(' ').some(w => w.startsWith(nq))) sc = Math.max(sc, 70);
  if (s._k.some(k => k.startsWith(nq))) sc = Math.max(sc, 60);
  if (s._k.some(k => k.includes(nq))) sc = Math.max(sc, 40);
  if (!sc && words.every(w => s._words.some(h => h.startsWith(w)))) sc = 30;
  if (!sc && words.every(w => s._words.some(h => h.startsWith(w) || (w.length >= 4 && symOneEdit(w, h))))) sc = 15;
  return sc && s.more ? sc - 3 : sc;
}
function symSearch(q) {
  const words = symNorm(q).split(' ').filter(Boolean);
  return SYMS.map(s => [symScore(s, q, words), s]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0] || a[1].i - b[1].i).map(x => x[1]).slice(0, 96);
}

/* ---------- inserting into the message box ---------- */
function symInMath(before) {
  const t = before.replace(/\\\$/g, '');
  let open = null;
  for (const m of t.matchAll(/\$\$|\$/g)) { if (!open) open = m[0]; else if (m[0] === open) open = null; }
  if (open) return true;
  return t.lastIndexOf('\\(') > t.lastIndexOf('\\)') || t.lastIndexOf('\\[') > t.lastIndexOf('\\]') || /\\begin\{(equation|align|gather)\*?\}(?![\s\S]*\\end\{)/.test(t);
}
const Sym = { last: null };
const symRecent = () => { try { return JSON.parse(localStorage.getItem('symRecent') || '[]'); } catch { return []; } };
function insertSymbol(s) {
  const el = input, a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a;
  const before = el.value.slice(0, a), after = el.value.slice(b), selected = el.value.slice(a, b);
  let t = s.ins || s.tex;
  if (!t.includes('‸')) t += '‸';
  if (selected) t = t.replace('‸', selected + '‸');
  if (/\\[A-Za-z]+‸$/.test(t) && /^[A-Za-z]/.test(after)) t = t.replace('‸', ' ‸');   // \alpha followed by a letter needs a space
  const math = symInMath(before);
  if (!math) t = '$' + t + '$';
  const caret = before.length + t.indexOf('‸');
  t = t.replace('‸', '');
  el.focus();
  el.value = before + t + after;
  el.setSelectionRange(caret, caret);
  Sym.last = { start: before.length, end: before.length + t.length };
  el.dispatchEvent(new Event('input', { bubbles: true }));
  const rec = symRecent().filter(x => x !== s.tex); rec.unshift(s.tex); localStorage.setItem('symRecent', JSON.stringify(rec.slice(0, 16)));
}
/* Tab jumps to the next empty {} slot of the template you just inserted. */
input.addEventListener('keydown', e => {
  if (e.key !== 'Tab' || e.shiftKey || !Sym.last || !$('#slashMenu').hidden) return;
  const pos = input.selectionStart, next = input.value.indexOf('{}', pos);
  if (next >= 0 && next <= pos + 80) { e.preventDefault(); input.setSelectionRange(next + 1, next + 1); }
  else Sym.last = null;
});

/* ---------- the picker ---------- */
let symSel = 0, symList = [];
function symTile(s, idx) {
  let g = s.glyph;
  let html = g ? `<span class="g">${esc(g)}</span>` : (() => { try { return tex2mml(s.tex.replace(/‸/g, ''), false); } catch { return `<code>${esc(s.tex)}</code>`; } })();
  return `<button class="sym${idx === symSel ? ' sel' : ''}" data-i="${s.i}" data-idx="${idx}" title="${esc(s.name)}  ${esc(s.tex)}">${html}</button>`;
}
function renderSymPicker() {
  const box = $('#symPicker'), q = $('#symQ').value.trim();
  symList = [];
  let html = '';
  const section = (title, list, id) => {
    if (!list.length) return '';
    const start = symList.length; symList.push(...list);
    return `<div class="sym-sec"${id ? ` data-cat="${id}"` : ''}><div class="sym-head">${esc(title)}</div><div class="sym-grid">${list.map((s, k) => symTile(s, start + k)).join('')}</div></div>`;
  };
  if (q) {
    const res = symSearch(q);
    html = res.length ? section(`${res.length} match${res.length === 1 ? '' : 'es'} for “${q}”`, res)
      : `<div class="sym-empty">Nothing matches “${esc(q)}”. Try its name (lambda), what it means (for all, union) or what it looks like (squiggly line, upside down A, sideways 8).</div>`;
  } else {
    const rec = symRecent().map(t => SYMS.find(s => s.tex === t)).filter(Boolean);
    html = section('Recently used', rec, 'recent') + SYM_CATS.map(c => section(c.label, SYMS.filter(s => s.cat === c.id && !s.more), c.id)).join('');
  }
  if (symSel >= symList.length) symSel = Math.max(0, symList.length - 1);
  $('#symBody').innerHTML = html;
  $('#symBody').querySelectorAll('.sym').forEach(b => b.classList.toggle('sel', +b.dataset.idx === symSel));
  symFoot();
}
function symFoot() {
  const s = symList[symSel], f = $('#symFoot');
  if (!s) { f.innerHTML = '<span class="muted">Enter inserts · Shift+Enter keeps this open · Esc closes</span>'; return; }
  f.innerHTML = `<span class="name">${esc(s.name)}</span><code>${esc((s.ins || s.tex).replace(/‸/g, ''))}</code><span class="spacer"></span><span class="muted">Enter inserts · Shift+Enter keeps open</span>`;
}
function symSelect(i, scroll = true) {
  if (!symList.length) return;
  symSel = Math.max(0, Math.min(symList.length - 1, i));
  $('#symBody').querySelectorAll('.sym').forEach(b => b.classList.toggle('sel', +b.dataset.idx === symSel));
  const el = $('#symBody').querySelector('.sym.sel'); if (el && scroll) el.scrollIntoView({ block: 'nearest' });
  symFoot();
}
function placeSymPicker() {
  const box = $('#symPicker'), btn = $('#symBtn').getBoundingClientRect();
  const w = Math.min(500, window.innerWidth - 24), h = Math.min(460, Math.max(260, btn.top - 20));
  box.style.width = w + 'px'; box.style.height = h + 'px';
  box.style.left = Math.max(12, Math.min(window.innerWidth - w - 12, btn.right - w)) + 'px';
  box.style.top = Math.max(12, btn.top - h - 8) + 'px';
}
function openSymPicker(query = '') {
  const box = $('#symPicker');
  box.hidden = false; placeSymPicker();
  $('#symQ').value = query; symSel = 0; renderSymPicker();
  $('#symBody').scrollTop = 0; $('#symQ').focus(); $('#symQ').select();
}
function closeSymPicker(refocus = true) { $('#symPicker').hidden = true; if (refocus) input.focus(); }
function buildSymPicker() {
  const box = document.createElement('div');
  box.className = 'sym-picker'; box.id = 'symPicker'; box.hidden = true;
  box.innerHTML = `<div class="sym-top"><input id="symQ" type="text" spellcheck="false" autocomplete="off" placeholder="Search symbols: lambda, integral, squiggly line, upside down A…"><button class="icon-btn" id="symClose" title="Close (Esc)">✕</button></div>
    <div class="sym-cats">${SYM_CATS.map(c => `<button data-cat="${c.id}">${esc(c.label)}</button>`).join('')}</div>
    <div class="sym-body" id="symBody"></div><div class="sym-foot" id="symFoot"></div>`;
  document.body.appendChild(box);
  $('#symQ').addEventListener('input', () => { symSel = 0; renderSymPicker(); $('#symBody').scrollTop = 0; });
  $('#symQ').addEventListener('keydown', e => {
    const cols = Math.max(1, Math.floor(($('#symBody').querySelector('.sym-grid') || { clientWidth: 400 }).clientWidth / 46));
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSymPicker(); }
    else if (e.key === 'Enter') { e.preventDefault(); const s = symList[symSel]; if (s) { insertSymbol(s); if (e.shiftKey) { $('#symQ').focus(); renderSymPicker(); } else closeSymPicker(false); } }
    else if (e.key === 'ArrowRight' && !$('#symQ').value) { e.preventDefault(); symSelect(symSel + 1); }
    else if (e.key === 'ArrowLeft' && !$('#symQ').value) { e.preventDefault(); symSelect(symSel - 1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); symSelect(symSel + cols); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); symSelect(symSel - cols); }
    else if (e.key === 'Tab') { e.preventDefault(); symSelect(symSel + (e.shiftKey ? -1 : 1)); }
  });
  $('#symBody').addEventListener('mousedown', e => e.preventDefault());   // keep the search box focused
  $('#symBody').addEventListener('mouseover', e => { const b = e.target.closest('.sym'); if (b) symSelect(+b.dataset.idx, false); });
  $('#symBody').addEventListener('click', e => {
    const b = e.target.closest('.sym'); if (!b) return;
    insertSymbol(SYMS[+b.dataset.i]); toast('Inserted ' + SYMS[+b.dataset.i].name, 1200);
    $('#symQ').focus();
    if (!$('#symQ').value) renderSymPicker();
  });
  box.querySelector('.sym-cats').addEventListener('click', e => {
    const c = e.target.closest('[data-cat]'); if (!c) return;
    if ($('#symQ').value) { $('#symQ').value = ''; renderSymPicker(); }
    const sec = $('#symBody').querySelector(`.sym-sec[data-cat="${c.dataset.cat}"]`);
    if (sec) { $('#symBody').scrollTop = sec.offsetTop - $('#symBody').offsetTop; const first = sec.querySelector('.sym'); if (first) symSelect(+first.dataset.idx, false); }
    $('#symQ').focus();
  });
  $('#symClose').onclick = () => closeSymPicker();
  document.addEventListener('mousedown', e => { if (!box.hidden && !box.contains(e.target) && !e.target.closest('#symBtn')) closeSymPicker(false); });
  window.addEventListener('resize', () => { if (!box.hidden) placeSymPicker(); });
}
buildSymPicker();
$('#symBtn').innerHTML = '<span class="sym-btn-glyph">Σ</span>';
$('#symBtn').onclick = () => $('#symPicker').hidden ? openSymPicker() : closeSymPicker();
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); $('#symPicker').hidden ? openSymPicker() : closeSymPicker(); }
}, true);
