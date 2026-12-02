// Calculator plugin: a small, safe expression evaluator (no eval). See ../PLUGINS.md for the contract.
const FUNCS = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  log: Math.log10, ln: Math.log, exp: Math.exp, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max };
const CONSTS = { pi: Math.PI, e: Math.E };

function evaluate(src) {
  const toks = String(src).replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi').replace(/\*\*/g, '^')
    .match(/\d+(?:\.\d+)?(?:e[+-]?\d+)?|[a-z]+|[-+*/^%(),]/gi);
  if (!toks) throw new Error('empty expression');
  let i = 0;
  const peek = () => toks[i], take = () => toks[i++];
  function expr() { let v = term(); while (peek() === '+' || peek() === '-') { const op = take(), r = term(); v = op === '+' ? v + r : v - r; } return v; }
  function term() { let v = power(); while (peek() === '*' || peek() === '/' || peek() === '%') { const op = take(), r = power(); v = op === '*' ? v * r : op === '/' ? v / r : v % r; } return v; }
  function power() { const b = unary(); if (peek() === '^') { take(); return Math.pow(b, power()); } return b; }
  function unary() { if (peek() === '-') { take(); return -unary(); } if (peek() === '+') { take(); return unary(); } return atom(); }
  function atom() {
    const t = take();
    if (t === undefined) throw new Error('unexpected end');
    if (t === '(') { const v = expr(); if (take() !== ')') throw new Error('missing )'); return v; }
    if (/^\d/.test(t)) return parseFloat(t);
    const name = t.toLowerCase();
    if (name in CONSTS) return CONSTS[name];
    if (name in FUNCS) {
      if (take() !== '(') throw new Error(name + ' needs parentheses');
      const args = [expr()]; while (peek() === ',') { take(); args.push(expr()); }
      if (take() !== ')') throw new Error('missing )');
      return FUNCS[name](...args);
    }
    throw new Error('unknown "' + t + '"');
  }
  const v = expr();
  if (i < toks.length) throw new Error('unexpected "' + toks[i] + '"');
  return v;
}
const fmt = v => Number.isInteger(v) ? String(v) : String(+v.toPrecision(12));

intern.tool('calculate', async ({ expression }) => {
  try { return `${expression} = ${fmt(evaluate(expression))}`; }
  catch (e) { return `Could not calculate "${expression}": ${e.message}.`; }
});
intern.command('calc', async (args) => {
  // Show the expression as math: sqrt(x) → √x, * → ×, pi → π, then the exact result.
  const tex = String(args).replace(/sqrt\(([^()]*)\)/g, '\\sqrt{$1}').replace(/\*/g, '\\times ').replace(/\bpi\b/g, '\\pi ');
  try { return { reply: `$${tex} = ${fmt(evaluate(args))}$` }; }
  catch (e) { return { reply: `Couldn't calculate that: ${e.message}.` }; }
});
