'use strict';
/* Intern performance: speed vs quality profiles, per-reply metrics (time to first token, reading and writing speed),
   keeping models warm, and pre-loading the model you're about to use. */
const KEEP_ALIVE = '30m';      // keep models loaded between messages: reloading gemma4 costs about a minute
const PROFILES = {
  fast: { label: 'Fast replies', icon: 'bolt', desc: 'Smallest capable model, no thinking, model kept warm. First words in about a second once loaded.', when: 'Voice chat, quick questions, brainstorming, rewording, simple lookups.' },
  balanced: { label: 'Balanced', icon: 'scale', desc: 'Auto routing: fast model for quick questions, strongest for big jobs, vision model for images.', when: 'Everyday use when you want both speed and good answers.' },
  quality: { label: 'Best quality', icon: 'spark', desc: 'Strongest model, thinking on, reads whole documents. Slower to start (and up to a minute if it has to load), better answers.', when: 'Hard reasoning, code, long documents, reports, anything where being right matters more than waiting.' },
};
const profile = () => (Voice && Voice.chat) ? 'fast' : (settings.profile || 'balanced');

/* ---------- metrics ---------- */
const perfStats = JSON.parse(localStorage.getItem('perfStats') || '{}');   // model -> { ttft:[], tps:[], prefill:[] }
function recordPerf(model, p) {
  const s = perfStats[model] = perfStats[model] || { ttft: [], tps: [], prefill: [], load: [] };
  const push = (a, v) => { if (v > 0 && isFinite(v)) { a.push(+v.toFixed(2)); if (a.length > 20) a.shift(); } };
  if (!p.loaded) push(s.ttft, p.ttft); else push(s.load, p.load);
  push(s.tps, p.tps); push(s.prefill, p.prefillTps);
  localStorage.setItem('perfStats', JSON.stringify(perfStats));
}
const median = a => { if (!a || !a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
function perfSummary(model) {
  const s = perfStats[model]; if (!s) return null;
  return { ttft: median(s.ttft), tps: median(s.tps), prefill: median(s.prefill), load: median(s.load) };
}
function perfLine(m) {
  const p = m.perf; if (!p) return '';
  return [p.loaded ? `loaded model ${p.load.toFixed(0)}s` : '', `first token ${p.ttft < 10 ? p.ttft.toFixed(1) : p.ttft.toFixed(0)}s`, p.tps ? `${p.tps.toFixed(1)} tok/s` : ''].filter(Boolean).join(' · ');
}
function perfTitle(m) {
  const p = m.perf; if (!p) return '';
  return `Time to first token: ${p.ttft.toFixed(2)}s${p.loaded ? ` (including ${p.load.toFixed(1)}s loading the model)` : ''}\nRead ${p.promptTok} tokens at ${p.prefillTps ? p.prefillTps.toFixed(0) : '?'} tok/s${p.cached ? ` (${p.cached} reused from cache)` : ''}\nWrote ${p.genTok} tokens at ${p.tps ? p.tps.toFixed(1) : '?'} tok/s\nTotal ${p.total.toFixed(1)}s`;
}

/* ---------- keeping models warm ---------- */
const warming = new Set(); let lastWarm = '';
async function warmModel(name) {
  if (!name || warming.has(name)) return;
  try { const ps = (await (await fetch(OLLAMA + '/api/ps')).json()).models || []; if (ps.some(m => m.name === name)) return; } catch {}
  warming.add(name); schedulePanel();
  try { await fetch(OLLAMA + '/api/generate', { method: 'POST', body: JSON.stringify({ model: name, keep_alive: KEEP_ALIVE }) }); } catch {}
  warming.delete(name); schedulePanel();
}
/* Pre-load whatever the next message is likely to use, as soon as you start typing. */
async function warmForTyping() {
  if (chatMode() === 'agent' || state.streaming) return;
  let key = settings.chatModel;
  if (key === 'auto' && typeof routeChat === 'function') {
    const fake = { messages: [...(current() ? current().messages : []), { role: 'user', content: input.value, images: state.attachments.filter(a => a.kind === 'image').map(() => 'x') }, { role: 'assistant' }] };
    try { key = (await routeChat(fake)).key; } catch {}
  }
  if (key && key.startsWith('ollama:')) { const n = ollamaRunName(key.slice(7)); if (n !== lastWarm) { lastWarm = n; warmModel(n); } }
}
let warmTimer = null;
input.addEventListener('input', () => { clearTimeout(warmTimer); if (input.value.trim().length >= 3) warmTimer = setTimeout(warmForTyping, 700); });

/* ---------- profile picker ---------- */
I.scale = S('<path d="M12 3v18M5 21h14M6 7h12M6 7l-3 7a3 3 0 0 0 6 0Zm12 0-3 7a3 3 0 0 0 6 0Z"/>');
I.spark = S('<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2Z"/>');
function updateProfileButton() {
  const b = $('#profileBtn'); if (!b) return;
  const k = profile(), p = PROFILES[k];
  b.innerHTML = `${I[p.icon]}<span>${p.label}</span>${I.chevDown}`;
  b.title = `${p.label}: ${p.desc}${Voice && Voice.chat ? '\n(Voice chat uses Fast replies automatically.)' : ''}`;
  b.classList.toggle('on', k !== 'balanced');
  b.hidden = chatMode() === 'agent';
}
function measuredFor(kind) {
  const names = state.ollama.map(m => m.name).filter(n => perfSummary(ollamaRunName(n)));
  if (!names.length) return '';
  const pick = kind === 'quality' ? [...names].sort((a, b) => paramsOfName(b) - paramsOfName(a))[0] : [...names].sort((a, b) => paramsOfName(a) - paramsOfName(b))[0];
  const s = perfSummary(ollamaRunName(pick)); if (!s) return '';
  return `Measured here with ${pick}: ${s.ttft != null ? `first word in ~${s.ttft < 10 ? s.ttft.toFixed(1) : Math.round(s.ttft)}s` : ''}${s.tps ? ` · ~${s.tps.toFixed(0)} tokens/s` : ''}${s.load ? ` · ~${Math.round(s.load)}s if it has to load` : ''}`;
}
const paramsOfName = n => { const m = state.ollama.find(x => x.name === n); return m ? paramsOf(m) : 0; };
$('#profileBtn').onclick = e => {
  e.stopPropagation();
  if (document.querySelector('.menu')) { closeMenus(); return; }
  const r = $('#profileBtn').getBoundingClientRect(), mr = $('#main').getBoundingClientRect(), cur = profile();
  const menu = document.createElement('div'); menu.className = 'menu perm-menu profile-menu';
  menu.style.left = Math.max(8, r.left - mr.left - 120) + 'px'; menu.style.bottom = (mr.bottom - r.top + 8) + 'px';
  menu.innerHTML = '<div class="head">Speed vs quality</div>' + Object.entries(PROFILES).map(([k, p]) => `<button class="item" data-p="${k}"><div class="grow"><div class="name">${I[p.icon]}${p.label}</div><div class="meta">${p.desc}</div><div class="meta when"><b>Use for:</b> ${p.when}</div>${measuredFor(k) ? `<div class="meta measured">${esc(measuredFor(k))}</div>` : ''}</div>${k === cur ? `<span class="check">${I.check}</span>` : ''}</button>`).join('') +
    `<div class="sep"></div><div class="hint"><b>Why it's a tradeoff:</b> "first token" time is mostly the model loading (once) and reading your message plus context. Small models read and write faster but reason less deeply. Thinking and bigger contexts add waiting before the first word, in exchange for better answers. Long documents cost reading time, which meaning-based search avoids by sending only the relevant parts.</div>`;
  menu.onclick = ev => { const b = ev.target.closest('.item'); if (!b) return; closeMenus(); settings.profile = b.dataset.p; saveSettings(); updateProfileButton(); toast(`${PROFILES[b.dataset.p].label}: ${PROFILES[b.dataset.p].desc}`, 3500); };
  $('#main').appendChild(menu);
};
window.addEventListener('DOMContentLoaded', () => {
  updateProfileButton();
  // Pre-load the default model shortly after start, so the first message doesn't wait for loading.
  setTimeout(() => { if (settings.preload !== false) warmForTyping(); }, 4000);
});
