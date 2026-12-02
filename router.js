'use strict';
/* Intern smart routing for chat ("Auto" model): picks the right local model for each message, by task,
   modality and what your computer can hold right now (RAM, GPU memory, already-loaded models). */
const Route = { system: null, at: 0 };
async function systemNow() {
  if (Date.now() - Route.at < 5000 && Route.system) return Route.system;
  try { Route.system = await api('GET', '/api/system'); Route.at = Date.now(); } catch { Route.system = Route.system || {}; }
  return Route.system;
}
const paramsOf = m => { const p = (m.details && m.details.parameter_size) || ''; const x = parseFloat(p); return /M/i.test(p) ? x / 1000 : x || m.size / 6e8; };
async function chatCandidates() {
  const caps = {};
  await Promise.all(state.ollama.map(async m => {
    try { const j = await (await fetch(OLLAMA + '/api/show', { method: 'POST', body: JSON.stringify({ model: m.name }) })).json(); caps[m.name] = j.capabilities || []; } catch { caps[m.name] = []; }
  }));
  return state.ollama.filter(m => (caps[m.name] || []).includes('completion')).map(m => ({ name: m.name, size: m.size, params: paramsOf(m), vision: (caps[m.name] || []).includes('vision'), tools: (caps[m.name] || []).includes('tools'), thinking: (caps[m.name] || []).includes('thinking') }));
}
const HEAVY = /\b(analy[sz]e|explain (why|how)|in detail|step by step|code|program|debug|refactor|essay|report|compare|research|plan|strategy|prove|derive|calculate|summari[sz]e|translate|write (a|an|me)|review|critique|design)\b/i;
/* Returns { key, why }. */
async function routeChat(chat) {
  const user = chat.messages[chat.messages.length - 2] || {}, text = user.content || '';
  const hasImages = (user.images || []).length > 0 || (user.pendingDocs || []).some(d => d.kind === 'pdf' || d.kind === 'image' || d.kind === 'folder');
  const hasDocs = (user.pendingDocs || []).length > 0 || !!user.docText;
  const cands = await chatCandidates(); if (!cands.length) return { key: settings.chatModel, why: '' };
  const sys = await systemNow();
  let loaded = []; try { loaded = ((await (await fetch(OLLAMA + '/api/ps')).json()).models || []).map(m => m.name.replace('-agent:', ':')); } catch {}
  const free = (sys.ramFree || 8e9) + Math.max(0, (sys.vramTotal || 0) - (sys.vramUsed || 0));
  const fits = m => loaded.includes(m.name) || m.size * 1.2 < free + loaded.reduce((s, n) => s + ((cands.find(c => c.name === n) || {}).size || 0) * 0.9, 0);
  const big = [...cands].sort((a, b) => b.params - a.params)[0];
  const small = [...cands].filter(m => m !== big && !/vl/i.test(m.name)).sort((a, b) => a.params - b.params).find(m => m.params >= 3) || [...cands].sort((a, b) => a.params - b.params)[0];
  const smallVision = [...cands].filter(m => m.vision && m !== big).sort((a, b) => a.params - b.params)[0];
  const prof = typeof profile === 'function' ? profile() : 'balanced';
  const heavy = prof === 'quality' || (prof !== 'fast' && (hasDocs || HEAVY.test(text) || text.length > 500 || chat.messages.length > 12));
  let pick, why;
  if (hasImages) { pick = !heavy && smallVision && fits(smallVision) ? smallVision : cands.filter(m => m.vision).sort((a, b) => b.params - a.params)[0] || big; why = 'images attached, so a model that can see'; }
  else if (heavy) { pick = big; why = prof === 'quality' ? 'Best quality is on, so the strongest model' : hasDocs ? 'documents attached, so the strongest model' : 'a complex request, so the strongest model'; }
  else { pick = small && fits(small) ? small : big; why = pick === small ? (prof === 'fast' ? 'Fast replies is on, so the fastest model' : 'a quick question, so a fast model') : 'the strong model is already loaded'; }
  // Never clog: if the pick isn't loaded and there's no room for it, use what is already loaded.
  if (!fits(pick)) { const already = cands.find(m => loaded.includes(m.name)); if (already) { pick = already; why += ' (using the loaded model to avoid running out of memory)'; } }
  return { key: 'ollama:' + pick.name, why };
}
