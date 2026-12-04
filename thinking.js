'use strict';
/* Intern thinking: an animated "thinking" header and a live estimate of how long until the answer starts.

   How the estimate works
   1. Before the first word: time to load the model (if it isn't loaded) + time to read the new part of the
      prompt, from this computer's measured speeds (perf.js), plus the expected thinking time below.
   2. How long it will think: learned per model from past replies on this computer. Each question is described by
      its length and a complexity score (maths, code, "why/compare/design", puzzles, attachments); the most similar
      past questions (nearest neighbours) predict the thinking length, blended with a sensible default while there
      is little history. Their spread gives the uncertainty, modelled as a log-normal distribution.
   3. While it thinks: the estimate is the median of that distribution *given how far it has already got*
      (a question that's run long is likely to run longer), divided by the thinking speed measured live.
      Phrases in the latest thoughts adjust it: "let me write the answer" shortens it, "wait, let me re-check"
      lengthens it.
   4. The number shown counts down smoothly and eases toward each new estimate, so it doesn't jump around.
   After each reply the actual thinking length is saved, so estimates improve with use. */

const CH_PER_TOK = 3.8;
const thinkStats = JSON.parse(localStorage.getItem('thinkStats') || '{}');   // model -> [{p, s, c, r}]
const ETA = new WeakMap();   // msg -> estimator state (not saved with the chat)

/* ---------- maths: normal distribution ---------- */
function normCdf(x) {   // Abramowitz & Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}
function normInv(p) {   // Acklam's rational approximation
  p = Math.min(1 - 1e-9, Math.max(1e-9, p));
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155211881];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - lo) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
/* Median of a log-normal(mu, sigma) given that the value is already above c. */
function condMedian(mu, sigma, c) {
  if (c <= 0) return Math.exp(mu);
  const p0 = normCdf((Math.log(c) - mu) / sigma);
  return Math.max(c * 1.02, Math.exp(mu + sigma * normInv(p0 + (1 - p0) / 2)));
}
const medianOf = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };

/* ---------- describing a question ---------- */
function thinkComplexity(text, docs) {
  const t = (text || '').toLowerCase(); let s = 0;
  if (/\$|\\frac|\\int|\b(solve|prove|derive|derivation|integral|equation|calculate|compute|theorem|matrix|eigen)\b|\d+\s*[\^*/]\s*\d+/.test(t)) s += 1.5;
  if (/```|\b(code|function|bug|debug|implement|refactor|regex|sql|python|javascript|typescript|c#|algorithm)\b/.test(t)) s += 1.2;
  if (/\b(why|explain|compare|analy[sz]e|design|plan|step[- ]by[- ]step|pros and cons|optimi[sz]e|strategy|trade-?offs?|evaluate)\b/.test(t)) s += 0.8;
  if (/\b(puzzle|riddle|logic|probability|how many|combinations?|paradox)\b/.test(t)) s += 1;
  if ((t.match(/\?/g) || []).length > 2) s += 0.4;
  if (docs) s += 0.5;
  if (t.length < 40 && s === 0) s -= 0.5;
  return s;
}

/* ---------- prediction ---------- */
function thinkPrior(model, text, docs) {
  const p = Math.log((text || '').length + 50), s = thinkComplexity(text, docs);
  const base = Math.log(1500) + 0.45 * s + 0.15 * (p - Math.log(250));   // default: ~1,500 characters of thinking
  const hist = thinkStats[model] || [];
  if (!hist.length) return { mu: base, sigma: 0.75, p, s, n: 0 };
  let W = 0, M = 0;
  const near = hist.map(h => ({ h, w: Math.exp(-(Math.abs(h.p - p) * 0.6 + Math.abs(h.s - s))) }));
  near.forEach(({ h, w }) => { W += w; M += w * Math.log(h.c); });
  const knn = M / W;
  let V = 0; near.forEach(({ h, w }) => { V += w * (Math.log(h.c) - knn) ** 2; });
  const nEff = W * W / near.reduce((a, x) => a + x.w * x.w, 0);   // how many similar questions we really have
  const k = nEff / (nEff + 2);
  return { mu: k * knn + (1 - k) * base, sigma: Math.min(1.2, Math.max(0.35, Math.sqrt(V / W + 0.05) * (1 + 1 / (nEff + 1)))), p, s, n: hist.length };
}
function thinkRatePrior(model) {
  const h = (thinkStats[model] || []).map(x => x.r).filter(Boolean);
  if (h.length) return medianOf(h);
  const ps = typeof perfSummary === 'function' ? perfSummary(model) : null;
  return ps && ps.tps ? ps.tps * CH_PER_TOK : 40;
}

/* Called when a request is sent. */
function etaStart(msg, model, body, thinkOn) {
  if (ETA.has(msg)) { const e = ETA.get(msg); e.sent = performance.now(); e.model = model; return; }   // web rounds / steering: keep learning
  const msgs = (body && body.messages) || [];
  const last = [...msgs].reverse().find(m => m.role === 'user') || {};
  const prior = thinkPrior(model, last.content || '', /<document|\[Attached/i.test(last.content || ''));
  const inst = (state.ollama || []).find(m => ollamaRunName(m.name) === model);
  const loaded = !Jobs.ps || Jobs.ps.some(m => m.name === model || m.model === model);
  const ps = typeof perfSummary === 'function' ? perfSummary(model) : null;
  const newTok = (last.content || '').length / CH_PER_TOK + 30;
  const allTok = msgs.reduce((a, m) => a + (m.content || '').length, 0) / CH_PER_TOK;
  const prefill = (ps && ps.prefill) || 300;
  const read = ps && ps.ttft != null ? Math.max(ps.ttft, newTok / prefill) : allTok / prefill + 0.5;
  const load = loaded ? 0 : (ps && ps.load) || (inst ? inst.size / 1073741824 * 4 : 30);
  ETA.set(msg, { model, sent: performance.now(), thinkOn: !!thinkOn, prior, mu0: prior.mu, rate0: thinkRatePrior(model),
    first: load + read, loading: load > 0, samples: [], shown: null, at: 0, cue: 1, startMed: Math.exp(prior.mu) });
}

/* The current estimate: seconds until the answer starts, and how far along we are (0..1). */
function etaNow(msg) {
  const e = ETA.get(msg); if (!e) return null;
  const now = performance.now(), c = (msg.thinking || '').length;
  if (msg.content) return null;
  // phase 1: nothing yet (loading the model / reading the prompt)
  if (!c) {
    const el = (now - e.sent) / 1000;
    const first = el > e.first ? el * 1.25 + 1 : e.first;
    const thinkSecs = e.thinkOn ? e.startMed / e.rate0 : 0;
    return { secs: first - el + thinkSecs, frac: Math.min(0.12, el / (first + thinkSecs) * 0.5), phase: e.loading && el < e.first ? 'load' : 'read' };
  }
  // phase 2: thinking
  e.samples.push([now, c]); while (e.samples.length > 2 && now - e.samples[0][0] > 6000) e.samples.shift();
  const [t0, c0] = e.samples[0], span = (now - t0) / 1000;
  let rate = e.rate0;
  if (span >= 1.5 && c > c0) { const live = (c - c0) / span, w = Math.min(1, span / 4); rate = w * live + (1 - w) * e.rate0; }
  e.rate = rate;
  // what the latest thoughts say
  const tail = msg.thinking.slice(-320);
  const wrapAt = tail.search(/(let me (now )?(write|draft|compose|put together|formulate|structure)|final answer|so the answer is|i('ll| will) (now )?(write|answer|respond|structure|present|draft)|now,? (let me )?(write|answer|respond)|draft (the|an?) (answer|response|reply)|that should (cover|be) (it|enough)|i think (that|this) covers|ready to (write|answer|respond))/i);
  const doubtAt = tail.search(/\b(wait|hmm+|but actually|let me (re-?check|double[- ]check|reconsider|verify)|on second thought|that'?s not right|i made a mistake)\b/i);
  const target = wrapAt >= 0 && wrapAt > doubtAt ? 0.35 : doubtAt >= 0 ? 1.3 : 1;
  e.cue += (target - e.cue) * 0.3;
  const total = condMedian(e.mu0, e.prior.sigma, c);
  e.long = c > e.startMed * 1.6;
  const left = Math.max(0, total - c) * e.cue;
  return { secs: left / rate, frac: c / (c + left), phase: 'think' };
}
function etaShown(msg) {
  const e = ETA.get(msg), r = etaNow(msg); if (!e || !r) return null;
  const now = performance.now(), dt = e.at ? (now - e.at) / 1000 : 0; e.at = now;
  if (e.shown == null) e.shown = r.secs;
  else { const down = Math.max(0, e.shown - dt); e.shown = down + (r.secs - down) * (1 - Math.exp(-dt / 1.5)); }   // count down, ease toward the new estimate
  e.frac = e.frac == null ? r.frac : Math.max(e.frac, r.frac * 0.98);   // the bar never runs backwards much
  return { secs: e.shown, frac: Math.min(0.97, e.frac), phase: r.phase, long: e.long };
}
function fmtEta(s) {
  if (s < 1.5) return 'any moment';
  if (s < 10) return `~${Math.round(s)} s`;
  if (s < 60) return `~${Math.round(s / 5) * 5} s`;
  if (s < 3600) { const m = s / 60; return `~${m < 2.5 ? (Math.round(m * 2) / 2).toString().replace('.5', '½') : Math.round(m)} min`; }
  return 'a while';
}

/* After the reply: remember how long it actually thought, so the next estimate is better. */
function etaDone(msg) {
  const e = ETA.get(msg); if (!e) return;
  const c = (msg.thinking || '').length;
  if (c > 40 && msg.content && msg.thinkSecs > 0.5) {
    const h = thinkStats[e.model] = thinkStats[e.model] || [];
    h.push({ p: +e.prior.p.toFixed(3), s: e.prior.s, c, r: +(c / msg.thinkSecs).toFixed(1) });
    if (h.length > 80) h.shift();
    localStorage.setItem('thinkStats', JSON.stringify(thinkStats));
    msg.thinkEst = Math.round(e.startMed / e.rate0);
  }
  ETA.delete(msg);
}

/* ---------- drawing ---------- */
/* The latest complete thought, for the one-line ticker beside "Thinking". */
function latestThought(t) {
  const clean = t.slice(-600).replace(/[*_`#>$\\]/g, '').replace(/\s+/g, ' ').trim();
  const parts = clean.split(/(?<=[.!?:])\s+/).filter(x => x.length > 8);
  let s = parts.length > 1 && parts[parts.length - 1].length < 30 ? parts[parts.length - 2] : parts[parts.length - 1] || '';
  return s.length > 90 ? s.slice(0, 88) + '…' : s;
}
function paintEta(el, m) {
  const r = etaShown(m);
  const det = el.querySelector('.think'), wait = el.querySelector('.wait-eta');
  if (det && !det.hidden && det.classList.contains('live')) {
    const eta = det.querySelector('.think-eta'), bar = det.querySelector('.think-bar i'), tick = det.querySelector('.think-tick');
    if (r) {
      eta.textContent = r.secs < 1.5 ? 'answer any moment' : `answer in ${fmtEta(r.secs)}`;
      eta.title = `Estimated from how long ${m.modelName || 'this model'} usually thinks about questions like this on this computer, the thinking speed right now, and what the latest thoughts say.${r.long ? '\nThis one is taking longer than usual.' : ''}`;
      eta.classList.toggle('long', !!r.long);
      bar.style.width = (r.frac * 100).toFixed(1) + '%';
    } else { eta.textContent = ''; bar.style.width = '0'; }
    const s = latestThought(m.thinking || '');
    if (s && tick.dataset.s !== s) { tick.dataset.s = s; tick.textContent = s; tick.classList.remove('in'); void tick.offsetWidth; tick.classList.add('in'); }
  }
  if (wait) {
    if (r && r.phase !== 'think') {
      wait.textContent = `${r.phase === 'load' ? 'Loading the model' : 'Reading your message'} · ${r.secs < 1.5 ? 'answer any moment' : 'answer in ' + fmtEta(r.secs)}`;
      wait.title = r.phase === 'load' ? 'The model has to be loaded into memory first. This estimate comes from how long it took before on this computer.' : 'Estimated from this computer\'s measured reading speed and, if thinking is on, how long this model usually thinks.';
    } else wait.textContent = '';
  }
}
/* Keep the countdown moving between tokens (and while loading, when no tokens arrive at all). */
setInterval(() => {
  const chat = typeof current === 'function' && current(); if (!chat) return;
  const run = state.runs && state.runs.get(chat.id); if (!run || !run.msg || run.msg.content || !ETA.has(run.msg)) return;
  const el = $('#thread').querySelector(`.msg[data-i="${chat.messages.indexOf(run.msg)}"]`);
  if (el) paintEta(el, run.msg);
}, 400);
