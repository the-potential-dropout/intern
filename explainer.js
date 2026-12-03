'use strict';
/* Intern explainer videos: pick a format and length, and your local model writes an animated, narrated explainer:
   equations in LaTeX, derivations step by step, graphs, charts, physics, diagrams and pictures, voiced with the
   audiobook voices. The result opens in an edit board, and exports to a 1080p MP4. Rendering: explainer.html. */
const Ex = { board: null, sel: 0, dirtyAudio: false, saveTimer: null, previewTimer: null, recording: false };
const EX_LENGTHS = [[30, '30 s'], [60, '1 min'], [120, '2 min'], [180, '3 min'], [300, '5 min']];
const EX_LEVELS = { kid: 'Curious beginner', student: 'Student', expert: 'Expert' };
const exStrip = p => JSON.parse(JSON.stringify(p, (k, v) => (k.startsWith('_') || k === 'el') ? undefined : v));
const exNewId = () => new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 10);
const exVoiceOptions = sel => ['female', 'male'].flatMap(g => VOICE_LANGS.map(l => `${g}-${l}`)).map(v => `<option value="${v}"${v === sel ? ' selected' : ''}>${v.replace(/-/g, ' ').replace(/^(\w)/, c => c.toUpperCase())}</option>`).join('');

/* ---------- setup dialog ---------- */
async function openExplainer(prefill, opts = {}) {
  Ex.fromBook = opts.fromBook || null;
  const book = !!Ex.fromBook;
  $('#exTitleH').textContent = book ? 'Turn this episode into a video' : 'Explainer video';
  document.querySelectorAll('#exBox .ex-only-new').forEach(el => { el.hidden = book; });
  $('#exGo').textContent = book ? 'Make the video' : 'Create video';
  if (book) $('#exBookNote').innerHTML = `The video is timed to <b>${exEsc(Ex.fromBook.book.title)}</b> (${Math.round((Ex.fromBook.book.seconds || 0) / 60)} min). Your model storyboards it, scene by scene, to match what's being said.`;
  $('#exBookNote').hidden = !book;
  if (!book && !speechModel()) { toast('Explainer videos are narrated by the lfm3-audio voice model. Open Models and download lfm3-audio:2b (2.1 GB), or run: ollama pull lfm3-audio:2b', 7000); return; }
  const s = settings.explainer || {}, box = $('#exBox');
  $('#exTopic').value = prefill || s.lastTopic || '';
  const hasChat = !!(current() && current().messages.length && current().mode !== 'agent');
  $('#exUseChat').checked = hasChat; $('#exUseChat').closest('label').hidden = !hasChat;
  $('#exWeb').checked = s.web !== false && Agent.status === 'ready'; $('#exWeb').closest('label').hidden = Agent.status !== 'ready';
  document.querySelectorAll('#exFormat button').forEach(b => b.classList.toggle('on', b.dataset.v === (s.format || 'h')));
  $('#exLen').innerHTML = EX_LENGTHS.map(([v, l]) => `<button data-v="${v}" class="${v === (s.seconds || 120) ? 'on' : ''}">${l}</button>`).join('');
  $('#exLevel').innerHTML = Object.entries(EX_LEVELS).map(([k, v]) => `<option value="${k}"${(s.level || 'student') === k ? ' selected' : ''}>${v}</option>`).join('');
  $('#exTheme').innerHTML = Object.entries(EX_THEMES).map(([k, v]) => `<option value="${k}"${(s.theme || 'ink') === k ? ' selected' : ''}>${v}</option>`).join('');
  $('#exVoice').innerHTML = exVoiceOptions(s.voice || 'female-american-english');
  // Narration: one narrator, or two hosts in any of the podcast styles
  $('#exNarr').innerHTML = `<option value="solo">Solo narrator: one clear explainer voice</option>` + Object.entries(STYLES).filter(([k]) => k !== 'solo').map(([k, v]) => `<option value="${k}">Two hosts · ${v.label}: ${v.desc}</option>`).join('');
  $('#exNarr').value = s.narration || 'solo';
  $('#exVoiceA').innerHTML = exVoiceOptions(s.voiceA || 'female-american-english'); $('#exVoiceB').innerHTML = exVoiceOptions(s.voiceB || 'male-british-english');
  $('#exNameA').value = s.nameA || 'Maya'; $('#exNameB').value = s.nameB || 'Leo';
  exNarrToggle();
  $('#exCaptions').checked = s.captions !== false;
  if (typeof exStyleInDialog === 'function') exStyleInDialog();
  if (!ImgGen.status) await loadImageStatus().catch(() => {});
  const imgOk = ImgGen.status && ImgGen.status.installed;
  $('#exPics').innerHTML = [0, 1, 2, 3].map(n => `<button data-v="${n}" class="${n === (imgOk ? (s.pics ?? 1) : 0) ? 'on' : ''}"${n && !imgOk ? ' disabled' : ''}>${n || 'None'}</button>`).join('');
  $('#exPicsHelp').textContent = imgOk ? 'Drawn on your graphics card, about 3 to 4 minutes each. Charts, graphs, equations and diagrams are always included.' : 'Picture generation isn\'t installed (Models page → Image engine). Charts, graphs, equations, diagrams and vector animations are always included.';
  box.classList.add('show'); setTimeout(() => $('#exTopic').focus(), 50);
}
const closeExplainerDlg = () => $('#exBox').classList.remove('show');
['#exFormat', '#exLen', '#exPics'].forEach(sel => $(sel).addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; $(sel).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); }));
$('#closeEx').onclick = closeExplainerDlg;
$('#exBox').onclick = e => { if (e.target.id === 'exBox') closeExplainerDlg(); };
function exNarrToggle() { const duo = $('#exNarr').value !== 'solo'; $('#exBox .ex-solo').hidden = duo; $('#exBox .ex-duo').hidden = !duo; }
$('#exNarr').onchange = exNarrToggle;
$('#exVoicePreview').onclick = async e => {
  e.preventDefault();
  try {
    if ($('#exNarr').value === 'solo') await playWav(await ttsLine('Here is the idea, step by step.', $('#exVoice').value));
    else for (const [v, n] of [[$('#exVoiceA').value, $('#exNameA').value], [$('#exVoiceB').value, $('#exNameB').value]]) await playWav(await ttsLine(`Hi, I'm ${n}. Let's figure this out together.`, v));
  } catch (err) { toast(err.message); }
};
$('#exGo').onclick = () => {
  const topic = $('#exTopic').value.trim(), useChat = $('#exUseChat').checked && !$('#exUseChat').closest('label').hidden;
  const sty = exReadStyle($('#exStyleBox'));
  if (Ex.fromBook) {
    const cfg = { format: $('#exFormat .on').dataset.v, theme: $('#exTheme').value, captions: sty.captions, background: sty.background, a11y: sty.a11y, pics: +($('#exPics .on') || { dataset: { v: 0 } }).dataset.v, level: $('#exLevel').value };
    closeExplainerDlg(); exFromBook(cfg, Ex.fromBook); return;
  }
  if (!topic && !useChat) { toast('Tell me what the video should explain'); return; }
  const cfg = { topic, useChat, web: $('#exWeb').checked && !$('#exWeb').closest('label').hidden, format: $('#exFormat .on').dataset.v, seconds: +$('#exLen .on').dataset.v,
    level: $('#exLevel').value, theme: $('#exTheme').value, voice: $('#exVoice').value, captions: sty.captions, background: sty.background, a11y: sty.a11y, pics: +($('#exPics .on') || { dataset: { v: 0 } }).dataset.v,
    narration: $('#exNarr').value, voiceA: $('#exVoiceA').value, voiceB: $('#exVoiceB').value, nameA: $('#exNameA').value.trim() || 'Maya', nameB: $('#exNameB').value.trim() || 'Leo' };
  settings.explainer = { ...cfg, lastTopic: topic }; saveSettings();
  closeExplainerDlg(); makeExplainer(cfg);
};

/* ---------- writing the script (JSON scenes) ---------- */
function exScriptPrompt(cfg, title, source, research) {
  const n = Math.max(4, Math.min(30, Math.round(cfg.seconds / 11))), words = Math.round(cfg.seconds * 2.35), vert = cfg.format === 'v';
  return `Write a narrated, animated explainer video about: ${title}
Audience: ${EX_LEVELS[cfg.level]}. Length: about ${cfg.seconds} seconds, so about ${words} spoken words in total across about ${n} scenes. Format: ${vert ? 'vertical 9:16 phone video (keep on-screen lists to at most 4 items, short labels)' : cfg.format === 's' ? 'square 1:1 social video (at most 4 items per list, short labels)' : 'horizontal 16:9'}.
${source ? `\nBase it on this material:\n${source.slice(0, 9000)}\n` : ''}${research ? `\nFacts from web research (use them, don't invent others):\n${research.slice(0, 6000)}\n` : ''}
Return ONE JSON object: {"title": "...",${cfg.background === 'auto' ? ` "background": the background that best fits the topic's mood, one of ${[...Object.keys(EX_BACKGROUNDS.solid), ...Object.keys(EX_BACKGROUNDS.gradient)].join(', ')},` : ''} "scenes": [ ... ]}. Every scene has "type", optional "kicker" (2-3 word label), optional "transition": {"type": one of ${Object.keys(EX_TRANSITIONS).join(', ')}}, and "say" (narration spoken while the scene is on screen). Scene types:
- title: {"title" (wrap one key word in *asterisks* to highlight it), "subtitle", "say"}
- bullets: {"heading", "items": [{"text" (max 8 words), "icon", "say" (spoken when this item appears)}]}
- equation: {"heading", "tex" (LaTeX), "caption", "say"}
- derivation: {"heading", "say" (short intro), "steps": [{"tex", "note" (max 5 words), "say"}]}  (3 to 7 steps, one change per step)
- plot: {"heading", "functions": [{"expr" (in x, e.g. "sin(x)", "x^2/2", "exp(-x)"), "tex" (LaTeX label)}], "x": [min,max], "y": [min,max] (optional), "xLabel", "yLabel", "markers": [{"x", "label"}], "shade": {"from", "to", "label"} (optional area), "vars": {"k": 2} (optional constants), "say"}
- motion: physics animation {"heading", "x": "expression in t", "y": "expression in t", "t": [start,end], "vars": {"g": 9.8, "v0": 20}, "object": "ball|planet|car|rocket|particle", "vectors": [{"dx": "expr in t", "dy": "expr in t", "label"}], "ground": true|false, "say"}
- chart: {"heading", "kind": "bar|hbar|line|area|pie|donut", "labels": [...], "values": [...] or "series": [{"name", "values": [...]}], "unit", "highlight" (index, optional), "say"}
- stats: {"heading", "items": [{"value" (number), "unit", "label", "say"}]}
- diagram: {"heading", "layout": "flow|cycle|hub|tree", "nodes": [{"id", "label" (max 4 words), "icon", "say"}], "edges": [{"from", "to", "label"}] (optional; flow and cycle connect in order)}
- timeline: {"heading", "events": [{"date", "label", "say"}]}
- compare: {"heading", "left": {"title", "icon"}, "right": {"title", "icon"}, "rows": [{"left", "right", "say"}]}
- definition: {"term", "definition" (one sentence), "tex" (optional), "say"}
- image: {"heading", "prompt" (a vivid illustration description, no text in the picture), "caption", "icon", "say"}
- vector: {"heading", "svg" (a complete <svg viewBox="0 0 1600 640"> drawing animated with CSS @keyframes inside a <style>; use var(--accent), var(--accent2), var(--accent3), var(--text), var(--muted) as colours; no scripts, no external links), "caption", "say"}
- code: {"heading", "language", "code", "say"}
- summary: {"heading", "items": [{"text", "say"}]}
Icons: ${Object.keys(EX_ICONS).join(', ')}.
Rules:
- Start with a title scene and end with a summary scene. Vary scene types and transitions; avoid two scenes of the same type in a row.
- Show, don't tell: use equation and derivation scenes for maths and physics, plot for functions and relationships, motion for anything that moves, chart or stats whenever there are numbers to compare, diagram for processes and causes, timeline for history, compare for contrasts.${cfg.pics ? ` Include ${cfg.pics} image scene${cfg.pics > 1 ? 's' : ''}.` : ' Do not use image scenes.'}
- All maths in LaTeX (in JSON strings, write backslashes as \\\\, e.g. "\\\\frac{a}{b}"). In derivations highlight what changed with \\\\color{teal}{...}, cross out with \\\\cancel{...}, and put the final result in \\\\boxed{...}.
${cfg.narration && cfg.narration !== 'solo' ? `- The narration is a conversation between two hosts, ${cfg.nameA} and ${cfg.nameB}. Style: ${STYLES[cfg.narration].desc} Write every "say" as one or more turns, each starting with the speaker's name and a colon, for example "say": "${cfg.nameA}: So what actually makes it blue? ${cfg.nameB}: It's all about how light scatters." Hand the conversation back and forth naturally, with quick reactions now and then. ${cfg.nameA} opens the video.` : '- One narrator speaks the whole video.'}
- Narration ("say") is natural spoken English: short sentences, friendly and precise, no markdown, no LaTeX, say symbols in words ("v squared over r"). On-screen text stays short; the narration carries the detail.
- Use the motion type only for real movement described by equations (projectiles, orbits, oscillations); never for abstract ideas.
- Use only real, correct facts and formulas. Use chart and stats scenes only with real, well-known numbers; never invent data. If there are no real numbers to show, pick another scene type.`;
}
async function exPickModel() {
  const k = settings.chatModel;
  if (k && k.startsWith('ollama:')) return k.slice(7);
  const c = typeof chatCandidates === 'function' ? await chatCandidates() : [];
  const best = c.filter(m => !/vl|embed|audio/i.test(m.name)).sort((a, b) => b.params - a.params)[0] || c[0];
  if (!best) throw new Error('No chat model is installed. Open Models to download one.');
  return best.name;
}
async function exLLMJson(system, prompt, signal, onTokens) {
  const model = await exPickModel();
  const r = await fetch(OLLAMA + '/api/chat', { method: 'POST', signal, body: JSON.stringify({ model: ollamaRunName(model), stream: true, think: false, format: 'json', keep_alive: KEEP_ALIVE,
    options: { temperature: 0.55, num_predict: 9000 }, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }) });
  if (!r.ok) throw new Error('The model didn\'t answer (' + r.status + ')');
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', out = '', n = 0;
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue; const j = JSON.parse(line); if (j.error) throw new Error(j.error); if (j.message && j.message.content) { out += j.message.content; n++; if (onTokens) onTokens(n, out); } }
  }
  try { return JSON.parse(out); } catch { const m = out.match(/\{[\s\S]*\}/); if (m) return JSON.parse(m[0]); throw new Error('The model\'s script wasn\'t valid JSON. Try again.'); }
}
/* Make whatever the model wrote safe to render: known types, lists where lists belong, varied transitions. */
function exNormalize(p, cfg) {
  const tr = ['push', 'zoom', 'wipe', 'rise', 'iris', 'blur', 'slide', 'diagonal', 'zoomout', 'split', 'flip'];
  const arr = v => Array.isArray(v) ? v : v ? [v] : [];
  p.scenes = arr(p.scenes).filter(s => s && typeof s === 'object').map((s, i) => {
    if (!EX_TYPES[s.type]) s.type = s.items ? 'bullets' : s.tex ? 'equation' : 'bullets';
    const it = EX_TYPES[s.type].items; if (it) s[it] = arr(s[it]).map(x => typeof x === 'string' ? { text: x, label: x, tex: x } : x);
    if (s.type === 'plot') s.functions = arr(s.functions || s.fn).map(f => typeof f === 'string' ? { expr: f } : f);
    if (s.type === 'chart' && !s.series && s.values) s.values = arr(s.values).map(Number);
    if (typeof s.say !== 'string') s.say = Array.isArray(s.say) ? s.say.join(' ') : '';
    if (i > 0 && !(s.transition && EX_TRANSITIONS[s.transition.type])) s.transition = { type: tr[(i * 7) % tr.length] };
    return s;
  });
  if (!p.scenes.length) throw new Error('The model didn\'t write any scenes. Try again, or pick a stronger model.');
  p.title = String(p.title || cfg.topic).replace(/\*/g, ''); p.format = cfg.format; p.theme = cfg.theme; p.captions = cfg.captions; p.voice = cfg.voice; p.outro = true;
  // Background: chosen preset, the AI's pick ("auto"), or the look's own. Accessibility settings ride along.
  const aiBg = typeof p.background === 'string' ? p.background : null;
  if (cfg.background && typeof cfg.background === 'object') p.background = cfg.background;
  else if (cfg.background === 'auto' && aiBg) p.background = EX_BACKGROUNDS.solid[aiBg] ? { kind: 'solid', id: aiBg } : EX_BACKGROUNDS.gradient[aiBg] ? { kind: 'gradient', id: aiBg } : null;
  else p.background = null;
  if (cfg.a11y) p.a11y = cfg.a11y;
  if (cfg.narration && cfg.narration !== 'solo') { p.mode = 'duo'; p.style = cfg.narration; p.hosts = { A: { name: cfg.nameA, voice: cfg.voiceA }, B: { name: cfg.nameB, voice: cfg.voiceB } }; }
  return p;
}

/* ---------- narration ---------- */
const exClipName = (s, b) => `v-${s.uid}-${b.key}-${Math.abs([...exSig(b)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36)}.wav`;
async function exWavDuration(buf) { const ctx = new AudioContext(), a = await ctx.decodeAudioData(buf.slice(0)); ctx.close(); return a.duration; }
/* Records every narration piece that's new or changed. */
async function exRecord(p, signal, progress) {
  exLayout(p);
  if (p.timing === 'fixed') return 0;   // made from a podcast: the audio already exists
  const todo = [];
  p.scenes.forEach(s => { s.uid = s.uid || Math.random().toString(36).slice(2, 8); s.audio = s.audio || {}; s._beats.forEach(b => { if (b.say && !(s.audio[b.key] && s.audio[b.key].text === exSig(b))) todo.push([s, b]); }); });
  for (let i = 0; i < todo.length; i++) {
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const [s, b] = todo[i]; progress && progress(i + 1, todo.length);
    const voice = exDuo(p) ? (p.hosts[b.who || 'A'] || p.hosts.A).voice : p.voice;
    const wav = await ttsLine(b.say, voice || 'female-american-english', signal), name = exClipName(s, b);
    await fetch(`/api/explainer/file?id=${p.id}&name=${name}`, { method: 'POST', headers: H, body: wav });
    s.audio[b.key] = { file: name, dur: Math.round((await exWavDuration(wav)) * 1000) / 1000, text: exSig(b) };
  }
  // drop clips for narration that no longer exists
  p.scenes.forEach(s => { const keys = new Set(s._beats.map(b => b.key)); for (const k of Object.keys(s.audio || {})) if (!keys.has(k)) delete s.audio[k]; });
  return todo.length;
}
/* Places every clip at its time on the timeline and uploads one narration track. */
async function exMix(p) {
  exLayout(p); if (p.timing === 'fixed') return;
  const rate = 24000, ctx = new AudioContext({ sampleRate: rate }), total = Math.ceil(p._dur * rate) + rate, pcm = new Float32Array(total);
  for (const s of p.scenes) for (const b of s._beats) {
    const a = s.audio && s.audio[b.key]; if (!a || a.text !== exSig(b)) continue;
    try { const buf = await (await fetch(`/explainers/${p.id}/${a.file}`)).arrayBuffer(); const ch = (await ctx.decodeAudioData(buf)).getChannelData(0); pcm.set(ch.subarray(0, Math.max(0, total - Math.round(b.at * rate))), Math.round(b.at * rate)); } catch {}
  }
  ctx.close();
  const out = new DataView(new ArrayBuffer(44 + total * 2)), w = (o, s) => [...s].forEach((c, k) => out.setUint8(o + k, c.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + total * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, total * 2, true);
  for (let i = 0; i < total; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  await fetch(`/api/explainer/file?id=${p.id}&name=narration.wav`, { method: 'POST', headers: H, body: out.buffer });
  p.narration = true; p.narrationVersion = (p.narrationVersion || 0) + 1;
}
const exSave = p => fetch(`/api/explainer/project?id=${p.id}`, { method: 'PUT', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify(exStrip(p)) });
const exLoad = async id => { const r = await fetch(`/explainers/${id}/project.json?ts=${Date.now()}`); if (!r.ok) throw new Error('This video\'s files are missing.'); return r.json(); };

/* ---------- pictures ---------- */
async function exPictures(p, max, signal, progress) {
  const scenes = p.scenes.filter(s => s.type === 'image' && !s.image && s.prompt).slice(0, max);
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i], vert = p.format === 'v';
    progress && progress(i + 1, scenes.length, 0);
    try {
      const { id } = await api('POST', '/api/image/generate', { prompt: s.prompt + ', clean editorial illustration, soft cinematic light, rich detail, no text, no letters', width: vert ? 576 : 1024, height: vert ? 1024 : 576 });
      for (;;) {
        if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
        await sleep(1500); const j = await api('GET', '/api/image/job?id=' + id);
        progress && progress(i + 1, scenes.length, j.step && j.steps ? j.step / j.steps : 0);
        if (j.status === 'done') { const r = await api('POST', `/api/explainer/import-image?id=${p.id}&from=${encodeURIComponent(j.file)}&name=pic-${s.uid || i}.png`); s.image = r.url; break; }
        if (j.status === 'error') throw new Error(j.error || 'failed');
      }
    } catch (e) { if (e.name === 'AbortError') throw e; s.caption = s.caption || ''; }
  }
}

/* ---------- the pipeline ---------- */
async function makeExplainer(cfg) {
  let chat = current(); if (!chat || chat.mode === 'agent' || runOf(chat.id)) { newChat('chat'); chat = current(); }   // runs alongside other chats
  const source = cfg.useChat ? chatSourceText(chat) : '', title = cfg.topic || chat.title;
  const fmtLabel = cfg.format === 'v' ? 'vertical' : cfg.format === 's' ? 'square' : 'horizontal', lenLabel = (EX_LENGTHS.find(x => x[0] === cfg.seconds) || [0, cfg.seconds + ' s'])[1];
  const user = { role: 'user', content: `🎬 Make a ${lenLabel} ${fmtLabel} explainer video: ${title}` };
  const id = exNewId();
  const m = { role: 'assistant', content: '', explainer: { id, title, status: 'writing', format: cfg.format, seconds: cfg.seconds }, modelName: 'Explainer video', started: Date.now() };
  if (!chat.messages.length) chat.title = 'Explainer: ' + title.slice(0, 40);
  chat.messages.push(user, m); chat.updated = Date.now();
  const ctrl = new AbortController(), run = startRun(chat, { msg: m, ctrl });
  renderSidebar(); renderThread();
  const paint = (txt, pct) => { m.progress = txt; if (pct != null) m.explainer.pct = pct; schedulePaint(chat, m); };
  let job = null;
  const wait = (spec, pct) => jobAcquire({ ...spec, chatId: chat.id }, ctrl.signal, (n, j) => paint(waitText(n, j), pct));
  try {
    job = await wait({ kind: 'video', model: 'ollama:' + await exPickModel() }, 4);
    let research = '';
    if (cfg.web) { paint('Researching the topic on the web…', 3); research = (await runWebTool('web_search', { query: title }, m, ctrl.signal)).slice(0, 6000); }
    paint('Writing the script and storyboard…', 6);
    const words = Math.round(cfg.seconds * 2.35);
    let p = await withSteer(run, (sig, notes) => exLLMJson('You are an award-winning educator and motion designer. You write narrated, animated explainer videos as structured JSON storyboards. Output JSON only.',
      exScriptPrompt(cfg, title, source, research) + steerNote(notes), sig, (n, txt) => { const said = (txt.match(/"say"\s*:\s*"([^"]*)/g) || []).join(' ').split(/\s+/).length; if (n % 20 === 0) paint(`Writing the script and storyboard… about ${Math.min(said, words)} of ${words} words`, 6 + 34 * Math.min(1, said / words)); }));
    p = exNormalize(p, cfg); p.id = id; m.explainer.title = p.title;
    p.scenes.forEach(s => { s.uid = Math.random().toString(36).slice(2, 8); });
    await exSave(p);
    jobRelease(job); job = null; run.steerable = false;
    if (cfg.pics) { job = await wait({ kind: 'image' }, 40); await exPictures(p, cfg.pics, ctrl.signal, (i, n, f) => paint(`Drawing picture ${i} of ${n}…`, 40 + 15 * ((i - 1 + f) / n))); jobRelease(job); job = null; }
    m.explainer.status = 'recording';
    job = await wait({ kind: 'voice', model: speechModel() ? 'ollama:' + speechModel() : null }, 55);
    await exRecord(p, ctrl.signal, (i, n) => paint(`Recording the narration: ${i} of ${n}…`, 55 + 40 * i / n));
    paint('Timing the animation to the voice…', 97);
    await exMix(p); await exSave(p);
    Object.assign(m.explainer, { status: 'ready', seconds: Math.round(exLayout(p)._dur), scenes: p.scenes.length });
    m.content = `**${p.title}**\n\n` + p.scenes.map((s, i) => `${i + 1}. ${s.heading || s.title || s.term || EX_TYPES[s.type].label}`).join('\n');
  } catch (e) {
    if (e.name === 'AbortError') m.stopped = true; else m.error = 'Couldn\'t make the explainer: ' + e.message;
    m.explainer.status = 'failed';
  } finally {
    jobRelease(job);
    m.progress = ''; chat.updated = Date.now(); endRun(chat.id, run);
    await Store.put(chat); repaint(chat, m); renderSidebar(); updateChrome();
  }
}

/* ---------- podcast → video: storyboard an existing episode, timed to its audio ---------- */
function exBookPrompt(cfg, title, chunk, first, last, hosts) {
  const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const catalog = exScriptPrompt({ seconds: 60, level: cfg.level || 'student', format: cfg.format, pics: cfg.pics }, title, '', '').split('Return ONE JSON object')[1].split('Rules:')[0];
  return `You are storyboarding an animated video for an existing podcast episode called "${title}". The audio is already recorded; you design what's on screen while each line is spoken.
Transcript (line number, time, speaker):
${chunk.map(l => `[${l.n}] (${fmt(l.at)}) ${hosts[l.who] || l.who}: ${l.say}`).join('\n')}

Return ONE JSON object: {"scenes": [ ... ]}. Each scene has "from": the line number where it starts, plus the visual fields of its type (no "say": the narration already exists). In list types, give each item a "line": the line number at which it should appear.${catalog}
Rules:
- Cover these lines from [${chunk[0].n}] to [${chunk[chunk.length - 1].n}]: the first scene starts at line ${chunk[0].n}, and start a new scene every 3 to 6 lines (about 15 to 35 seconds), whenever the topic shifts.
- Each scene illustrates exactly what is being said during its lines: equations and derivations in LaTeX for maths, plots and charts for numbers and relationships, diagrams for processes, timelines, comparisons, definitions, big stats. Keep on-screen text short.
- ${first ? 'The first scene is a title scene for the episode.' : 'Do not add a title scene.'}${last ? ' The last scene is a summary of the key takeaways.' : ''}${cfg.pics ? ' You may use up to ' + cfg.pics + ' image scene(s).' : ' Do not use image scenes.'}
- In JSON strings write LaTeX backslashes as \\\\, e.g. "\\\\frac{a}{b}". Vary scene types and transitions.`;
}
async function exFromBook(cfg, bm) {
  if (runOf(current().id)) { toast('This chat is busy. Wait for it to finish, or stop it first.'); return; }
  const chat = current(), b = bm.book, bc = b.cfg || {}, solo = bc.style === 'solo';
  const id = exNewId(), title = b.title;
  const m = { role: 'assistant', content: '', explainer: { id, title, status: 'writing', format: cfg.format, seconds: b.seconds || 0, fromBook: true }, modelName: 'Explainer video', started: Date.now() };
  chat.messages.push({ role: 'user', content: `🎬 Turn this audiobook into a ${cfg.format === 'v' ? 'vertical' : cfg.format === 's' ? 'square' : 'horizontal'} video: ${title}` }, m); chat.updated = Date.now();
  const ctrl = new AbortController(), run = startRun(chat, { msg: m, ctrl });
  renderSidebar(); renderThread();
  const paint = (txt, pct) => { m.progress = txt; if (pct != null) m.explainer.pct = pct; schedulePaint(chat, m); };
  let job = null; const steerAll = [];
  try {
    job = await jobAcquire({ kind: 'video', model: 'ollama:' + await exPickModel(), chatId: chat.id }, ctrl.signal, (n, j) => paint(waitText(n, j), 2));
    paint('Preparing the episode audio…', 2);
    const { dur } = await api('POST', `/api/explainer/import-audio?id=${id}&from=${encodeURIComponent(b.file)}`);
    const lines = b.lines.filter(l => l.at != null).map((l, n, all) => ({ n, who: l.who, say: l.text, at: l.at, dur: Math.max(0.4, ((all[n + 1] ? all[n + 1].at : dur) - l.at) - 0.15) }));
    if (!lines.length) throw new Error('This episode has no timing information. Make it again to turn it into a video.');
    const hosts = { A: bc.nameA || 'Host 1', B: bc.nameB || 'Host 2' };
    let scenes = [];
    const size = 34, chunks = Math.ceil(lines.length / size);
    for (let c = 0; c < chunks; c++) {
      const chunk = lines.slice(c * size, (c + 1) * size);
      paint(`Storyboarding the video: part ${c + 1} of ${chunks}…`, 4 + 70 * c / chunks);
      const v = await withSteer(run, async (sig, notes) => { const r = await exLLMJson('You are an award-winning educator and motion designer. You storyboard animated videos for podcast episodes as structured JSON. Output JSON only.',
        exBookPrompt(cfg, title, chunk, c === 0, c === chunks - 1, hosts) + steerNote(steerAll.concat(notes)), sig); steerAll.push(...notes); return r; });
      const got = (Array.isArray(v.scenes) ? v.scenes : []).filter(s => s && s.type).map(s => ({ ...s, from: Math.max(chunk[0].n, Math.min(chunk[chunk.length - 1].n, Math.round(+s.from) || chunk[0].n)) }));
      if (!got.length) got.push({ type: 'bullets', heading: title, from: chunk[0].n, items: [] });
      scenes.push(...got);
    }
    scenes.sort((a, z) => a.from - z.from); scenes = scenes.filter((s, i) => i === 0 || s.from !== scenes[i - 1].from); scenes[0].from = 0;
    scenes.forEach((s, i) => { const end = i < scenes.length - 1 ? scenes[i + 1].from : lines.length; s.lines = lines.slice(s.from, end); delete s.say; });
    let p = exNormalize({ title, scenes }, { ...cfg, topic: title, narration: solo ? 'solo' : 'deep', nameA: hosts.A, nameB: hosts.B, voiceA: bc.voiceA, voiceB: bc.voiceB, voice: bc.voiceA });
    p.scenes.forEach((s, i) => { s.uid = Math.random().toString(36).slice(2, 8); s.say = ''; s.lines = scenes[i].lines; });
    Object.assign(p, { id, timing: 'fixed', audioDur: dur, narration: true, narrationVersion: 1, fromBook: b.file });
    if (solo) { delete p.mode; delete p.hosts; }
    await exSave(p);
    jobRelease(job); job = null; run.steerable = false;
    if (cfg.pics) { job = await jobAcquire({ kind: 'image', chatId: chat.id }, ctrl.signal, (n, j) => paint(waitText(n, j), 75)); await exPictures(p, cfg.pics, ctrl.signal, (i, n, f) => paint(`Drawing picture ${i} of ${n}…`, 75 + 20 * ((i - 1 + f) / n))); }
    await exSave(p);
    Object.assign(m.explainer, { status: 'ready', seconds: Math.round(exLayout(p)._dur), scenes: p.scenes.length });
    m.content = `**${title}** (video)\n\n` + p.scenes.map((s, i) => `${i + 1}. ${s.heading || s.title || s.term || EX_TYPES[s.type].label}`).join('\n');
  } catch (e) {
    if (e.name === 'AbortError') m.stopped = true; else m.error = 'Couldn\'t make the video: ' + e.message;
    m.explainer.status = 'failed';
  } finally {
    jobRelease(job);
    m.progress = ''; chat.updated = Date.now(); endRun(chat.id, run);
    await Store.put(chat); repaint(chat, m); renderSidebar(); updateChrome();
  }
}

/* ---------- the card in the chat ---------- */
// What the card shows besides the player; when only progress changes, the playing preview isn't reloaded.
const exCardState = m => { const x = m.explainer; return [x.status, x.id, x.format].join('|'); };
function renderExplainerCard(m) {
  const x = m.explainer, live = isLive(m), vert = x.format === 'v';
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let html = `<div class="exc${vert ? ' vert' : x.format === 's' ? ' sq' : ''}" data-ex="${exEsc(x.id)}"><div class="exc-head"><div class="exc-art">${I.film}</div><div class="grow"><div class="exc-title">${exEsc(String(x.title).replace(/\*/g, ''))}</div><div class="exc-meta">${(EX_FORMATS[x.format] || EX_FORMATS.h).label} · ${x.status === 'ready' && x.seconds ? fmt(x.seconds) : '~' + fmt(x.seconds)}${x.scenes ? ` · ${x.scenes} scenes` : ''} · <span class="ai-tag" title="Script, narration and visuals made by AI models. Disclose this where required when sharing.">AI-generated</span></div></div></div>`;
  if (x.status === 'ready') {
    html += `<div class="exc-frame"><iframe src="/explainer.html?id=${encodeURIComponent(x.id)}&embed=1" title="Explainer preview" loading="lazy" allow="fullscreen"></iframe></div>`;
    const job = x.job;
    html += `<div class="exc-actions"><button class="btn small primary" data-act="ex-edit">${I.pen || I.edit || ''}<span>Edit board</span></button>`;
    if (job && !job.done) html += `<div class="exc-export"><div class="ig-bar"><i style="width:${job.frames ? Math.round(job.frame / job.frames * 100) : 2}%"></i></div><span>${exEsc(job.phase)}${job.frames ? ` ${job.frame} / ${job.frames} frames` : ''}</span><button class="btn small" data-act="ex-cancel">Stop</button></div>`;
    else if (x.video) html += `<button class="btn small" data-act="ex-download">${I.download}<span>Download MP4</span></button><button class="btn small" data-act="ex-export">${I.retry}<span>Export again</span></button>`;
    else html += `<button class="btn small" data-act="ex-export">${I.download}<span>Export MP4 (1080p)</span></button>`;
    html += `<button class="btn small" data-act="ex-folder">${I.folder}<span>Files</span></button></div>`;
    if (job && job.error) html += `<div class="err">${exEsc(job.error)}${/ffmpeg/.test(job.error) ? ' <button class="btn small" data-act="ex-ffmpeg">Install ffmpeg</button>' : ''}</div>`;
  } else if (live) html += `<div class="ig-progress"><div class="ig-bar"><i style="width:${Math.round(x.pct || 2)}%"></i></div><div class="ig-row"><span class="shimmer">${esc(m.progress || 'Working…')}</span><span>${Math.round((Date.now() - m.started) / 1000)}s</span></div></div>`;
  return html + '</div>';
}
function exMsgOf(btn) { const node = btn.closest('.msg'), chat = current(); return node && chat ? { chat, m: chat.messages[+node.dataset.i] } : {}; }
async function exExport(chat, m) {
  const x = m.explainer;
  try {
    const p = await exLoad(x.id);
    if (p.timing !== 'fixed' && p.scenes.some(s => exBeats(s, p).some(b => b.say && !(s.audio && s.audio[b.key] && s.audio[b.key].text === exSig(b))))) { toast('Recording changed narration first…'); await exRecord(p); await exMix(p); await exSave(p); }
    const st = await api('GET', '/api/explainer/ffmpeg');
    if (!st.found) { x.job = { done: true, error: 'Exporting MP4 needs ffmpeg, a free video encoder (about 90 MB download, 200 MB installed). Click Install ffmpeg, then export again.' }; repaint(chat, m); return; }
    x.job = { done: false, phase: 'Waiting for room on this computer…', frame: 0, frames: 0 }; repaint(chat, m);
    var ejob = await jobAcquire({ kind: 'export', chatId: chat.id }, null, (n) => { x.job.phase = `Waiting for room on this computer… ${n === 1 ? 'next in line' : (n - 1) + ' ahead'}`; repaint(chat, m); });
    x.job = await api('POST', '/api/explainer/export?id=' + x.id); repaint(chat, m);
    for (;;) {
      await sleep(1000); const j = await api('GET', '/api/explainer/job?id=' + x.id); x.job = j; repaint(chat, m); schedulePanel();
      if (j.done) { if (!j.error) { x.video = { file: j.file, url: j.url }; toast('Your MP4 is ready'); } break; }
    }
  } catch (e) { x.job = { done: true, error: e.message }; }
  jobRelease(typeof ejob !== 'undefined' ? ejob : null);
  await Store.put(chat); repaint(chat, m);
}
async function exInstallFfmpeg(chat, m) {
  await api('POST', '/api/explainer/ffmpeg');
  for (;;) { await sleep(1000); const s = await api('GET', '/api/explainer/ffmpeg'); if (m) { m.explainer.job = { done: false, phase: s.installing || 'Installing ffmpeg…', frame: 0, frames: 0 }; repaint(chat, m); }
    if (s.found) { if (m) { m.explainer.job = null; repaint(chat, m); } toast('ffmpeg is installed'); return true; }
    if (/^failed/.test(s.installing)) { if (m) { m.explainer.job = { done: true, error: 'Installing ffmpeg ' + s.installing }; repaint(chat, m); } return false; } }
}
function handleExplainerAction(act, btn) {
  if (!act.startsWith('ex-')) return false;
  const { chat, m } = exMsgOf(btn); if (!m || !m.explainer) return true;
  if (act === 'ex-edit') openExBoard(chat, m);
  if (act === 'ex-export') exExport(chat, m);
  if (act === 'ex-cancel') api('POST', '/api/explainer/cancel?id=' + m.explainer.id).catch(() => {});
  if (act === 'ex-download') api('POST', `/api/explainer/download?id=${m.explainer.id}&file=${encodeURIComponent(m.explainer.video.file)}`).then(() => toast('Saved to Downloads')).catch(e => toast(e.message));
  if (act === 'ex-folder') api('POST', '/api/explainer/reveal?id=' + m.explainer.id).catch(() => {});
  if (act === 'ex-ffmpeg') exInstallFfmpeg(chat, m);
  return true;
}

/* ---------- the edit board ---------- */
async function openExBoard(chat, m) {
  let p; try { p = await exLoad(m.explainer.id); } catch (e) { toast(e.message); return; }
  Ex.board = { chat, m, p }; Ex.sel = 0;
  $('#exBoard').classList.add('show');
  $('#exbTitle').value = p.title || '';
  $('#exbTheme').innerHTML = Object.entries(EX_THEMES).map(([k, v]) => `<option value="${k}"${p.theme === k ? ' selected' : ''}>${v}</option>`).join('');
  $('#exbFormat').innerHTML = Object.entries(EX_FORMATS).map(([k, v]) => `<option value="${k}"${p.format === k ? ' selected' : ''}>${v.label}</option>`).join('');
  const duo = exDuo(p), fixed = p.timing === 'fixed';
  $('#exbVoice').innerHTML = exVoiceOptions(duo ? p.hosts.A.voice : p.voice || 'female-american-english');
  $('#exbVoiceB').innerHTML = duo ? exVoiceOptions(p.hosts.B.voice) : ''; $('#exbVoiceB').hidden = !duo;
  $('#exbVoice').title = duo ? p.hosts.A.name : 'Narrator'; $('#exbVoiceB').title = duo ? p.hosts.B.name : '';
  $('#exbVoice').closest('label').hidden = fixed;
  $('#exBoard').classList.toggle('fixed', fixed); $('#exbAdd').hidden = fixed;
  $('#exbCaptions').checked = p.captions !== false; $('#exbOutro').checked = p.outro !== false;
  $('#exbAdd').innerHTML = '<option value="">+ Add scene…</option>' + Object.entries(EX_TYPES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  const fr = $('#exbFrame'); fr.classList.toggle('vert', p.format === 'v'); fr.classList.toggle('sq', p.format === 's'); Ex.stylePanel = false;
  fr.innerHTML = `<iframe id="exbPlayer" src="/explainer.html?embed=1" title="Preview" allow="fullscreen"></iframe>`;
  $('#exbPlayer').onload = () => exPreview(true);
  exRenderList(); exRenderInspector(); exStatus();
}
function exCloseBoard() { const b = Ex.board; if (!b) return; clearTimeout(Ex.saveTimer); exSave(b.p); $('#exBoard').classList.remove('show'); $('#exbFrame').innerHTML = ''; Ex.board = null;
  repaint(b.chat, b.m); }
function exPreview(seekToSel) {
  const b = Ex.board, fr = $('#exbPlayer'); if (!b || !fr || !fr.contentWindow) return;
  const p = exLayout(JSON.parse(JSON.stringify(exStrip(b.p)))), s = p.scenes[Ex.sel];
  fr.contentWindow.postMessage({ cmd: 'load', project: p, t: seekToSel && s ? s._start + s._tr + 0.6 : undefined }, location.origin);
}
function exChanged(opts = {}) {
  const b = Ex.board; if (!b) return;
  exStatus(); if (opts.list !== false) exRenderList();
  clearTimeout(Ex.previewTimer); Ex.previewTimer = setTimeout(() => exPreview(opts.seek), 250);
  clearTimeout(Ex.saveTimer); Ex.saveTimer = setTimeout(() => exSave(b.p), 1200);
}
function exStatus() {
  const b = Ex.board; if (!b) return; const p = b.p; exLayout(p);
  const dirty = p.timing === 'fixed' ? 0 : p.scenes.reduce((n, s) => n + s._beats.filter(x => x.say && !(s.audio && s.audio[x.key] && s.audio[x.key].text === exSig(x))).length, 0);
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  $('#exbInfo').textContent = `${p.scenes.length} scenes · ${fmt(p._dur)}`;
  const rb = $('#exbRecord'); rb.hidden = !dirty; rb.querySelector('span').textContent = Ex.recording ? 'Recording…' : `Record ${dirty} changed line${dirty === 1 ? '' : 's'}`;
}
function exRenderList() {
  const p = Ex.board.p; exLayout(p);
  $('#exbList').innerHTML = p.scenes.map((s, i) => {
    const t = EX_TYPES[s.type] || EX_TYPES.bullets, name = s.heading || s.title || s.term || t.label;
    return `<div class="exb-scene${i === Ex.sel ? ' on' : ''}" data-i="${i}"><span class="n">${i + 1}</span><span class="ic">${exIcon(t.icon)}</span><span class="grow"><b>${exEsc(name.replace(/\*/g, ''))}</b><small>${t.label} · ${(s._end - s._start).toFixed(1)} s${s.transition ? ' · ' + (EX_TRANSITIONS[s.transition.type] || '') : ''}</small></span>
      <span class="tools"><button data-sa="up" title="Move up">↑</button><button data-sa="down" title="Move down">↓</button><button data-sa="dup" title="Duplicate">⧉</button><button data-sa="del" title="Delete">✕</button></span></div>`;
  }).join('');
}
/* Inspector: fields for the selected scene, built from its type's field list. */
function exField(path, kind, val, label) {
  const v = val == null ? '' : val, id = 'f' + Math.random().toString(36).slice(2, 7);
  const L = `<label for="${id}">${exEsc(label)}</label>`;
  if (kind === 'textarea' || kind === 'code' || kind === 'tex') return `<div class="exf ${kind}">${L}<textarea id="${id}" data-path="${path}" data-kind="${kind}" rows="${kind === 'code' ? 8 : kind === 'tex' ? 2 : 3}" spellcheck="${kind === 'textarea'}">${exEsc(v)}</textarea>${kind === 'tex' ? `<div class="texpv">${v ? renderMath(v, true) : ''}</div>` : ''}</div>`;
  if (kind === 'bool') return `<div class="exf bool"><label><input type="checkbox" data-path="${path}" data-kind="bool"${v ? ' checked' : ''}> ${exEsc(label)}</label></div>`;
  if (kind === 'icon') return `<div class="exf">${L}<select id="${id}" data-path="${path}" data-kind="text"><option value=""></option>${Object.keys(EX_ICONS).map(k => `<option${k === v ? ' selected' : ''}>${k}</option>`).join('')}</select></div>`;
  if (kind.startsWith('select:')) return `<div class="exf">${L}<select id="${id}" data-path="${path}" data-kind="text">${kind.slice(7).split(',').map(o => `<option${o === v ? ' selected' : ''}>${o}</option>`).join('')}</select></div>`;
  if (kind === 'range' || kind === 'list') return `<div class="exf">${L}<input id="${id}" data-path="${path}" data-kind="${kind}" value="${exEsc(Array.isArray(v) ? v.join(', ') : v)}" placeholder="${kind === 'range' ? 'min, max' : 'comma separated'}"></div>`;
  if (kind === 'number') return `<div class="exf">${L}<input id="${id}" type="number" step="any" data-path="${path}" data-kind="number" value="${exEsc(v)}"></div>`;
  return `<div class="exf">${L}<input id="${id}" data-path="${path}" data-kind="text" value="${exEsc(v)}"></div>`;
}
const EX_ROWS = { functions: [['expr', 'expr', 'Formula in x'], ['tex', 'tex', 'Label (LaTeX)']], markers: [['x', 'number', 'x'], ['label', 'text', 'Label']], vectors: [['dx', 'expr', 'dx (in t)'], ['dy', 'expr', 'dy (in t)'], ['label', 'text', 'Label']],
  series: [['name', 'text', 'Series name'], ['values', 'list', 'Values']], edges: [['from', 'text', 'From node id'], ['to', 'text', 'To node id'], ['label', 'text', 'Label']] };
const EX_OBJ = { side: [['title', 'text', 'Title'], ['icon', 'icon', 'Icon']], shade: [['from', 'number', 'Shade from x'], ['to', 'number', 'to x'], ['label', 'text', 'Label']] };
function exRenderInspector() {
  const p = Ex.board.p, s = p.scenes[Ex.sel], box = $('#exbInspector');
  if (!s) { box.innerHTML = '<div class="pempty">No scenes yet. Add one with + Add scene.</div>'; return; }
  const t = EX_TYPES[s.type] || EX_TYPES.bullets, cap = k => k.replace(/([A-Z])/g, ' $1').replace(/^\w/, c => c.toUpperCase());
  let h = `<div class="exi-row"><div class="exf"><label>Scene type</label><select data-act2="type">${Object.entries(EX_TYPES).map(([k, v]) => `<option value="${k}"${k === s.type ? ' selected' : ''}>${v.label}</option>`).join('')}</select></div>
    <div class="exf"><label>Transition in</label><select data-path="transition.type" data-kind="text">${Object.entries(EX_TRANSITIONS).map(([k, v]) => `<option value="${k}"${(s.transition || {}).type === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
    <div class="exf narrow"><label>Speed (s)</label><input type="number" step="0.05" min="0.25" max="1.6" data-path="transition.dur" data-kind="number" value="${(s.transition || {}).dur || 0.75}"></div></div>`;
  h += exField('kicker', 'text', s.kicker, 'Small label above the heading');
  for (const [k, kind] of t.fields) {
    if (EX_ROWS[kind]) h += exRows(k, kind, s[k], cap(k));
    else if (EX_OBJ[kind]) h += `<fieldset class="exobj"><legend>${cap(k)}</legend>${EX_OBJ[kind].map(([f, fk, fl]) => exField(`${k}.${f}`, fk, (s[k] || {})[f], fl)).join('')}</fieldset>`;
    else h += exField(k, kind, s[k], cap(k));
  }
  if (s.type === 'image') h += `<button class="btn small" data-act2="pic"${ImgGen.status && ImgGen.status.installed ? '' : ' disabled title="Install the image engine from the Models page"'}>${I.image || ''}<span>${s.image ? 'Draw a new picture' : 'Draw this picture'} (about 4 min)</span></button>`;
  if (s.type === 'plot' || s.type === 'motion') h += exField('vars', 'text', s.vars ? JSON.stringify(s.vars) : '', 'Constants, e.g. {"g": 9.8, "v0": 20}').replace('data-kind="text"', 'data-kind="json"');
  const fixed = p.timing === 'fixed', hostName = w => exDuo(p) ? p.hosts[w || 'A'].name : (p.hosts && p.hosts[w || 'A'] ? p.hosts[w || 'A'].name : '');
  if (fixed) h += `<div class="exf narration"><label>Spoken during this scene <small>(from the podcast, timed to its audio)</small></label><div class="exlines">${(s.lines || []).map(l => `<p><span class="ln">${l.n}</span>${hostName(l.who) ? `<b>${exEsc(hostName(l.who))}:</b> ` : ''}${exEsc(l.say)}</p>`).join('')}</div></div>`;
  else h += `<div class="exf narration"><label>Narration for this scene <small>(spoken first${exDuo(p) ? `; start each turn with "${exEsc(p.hosts.A.name)}:" or "${exEsc(p.hosts.B.name)}:"` : ''})</small></label><textarea data-path="say" data-kind="textarea" rows="4">${exEsc(s.say || '')}</textarea></div>`;
  if (t.items) {
    const items = s[t.items] || [];
    h += `<div class="exitems"><div class="exitems-head"><b>${cap(t.items)}</b><span>each appears as its narration is spoken</span></div>` + items.map((it, i) => `<div class="exitem"><div class="exitem-top"><span>${i + 1}</span><span class="grow"></span><button data-ia="up" data-ii="${i}" title="Move up">↑</button><button data-ia="down" data-ii="${i}" title="Move down">↓</button><button data-ia="del" data-ii="${i}" title="Remove">✕</button></div>` +
      t.itemFields.map(([f, fk]) => exField(`${t.items}.${i}.${f}`, fk, it[f], cap(f))).join('') + (fixed ? exField(`${t.items}.${i}.line`, 'number', it.line, 'Appears at line #') : exField(`${t.items}.${i}.say`, 'textarea', it.say, 'Narration')) + `</div>`).join('') + `<button class="btn small" data-act2="additem">+ Add ${t.items === 'steps' ? 'step' : 'item'}</button></div>`;
  }
  h += `<div class="exai"><label>Ask AI to change this scene</label><div class="exai-row"><input id="exbAsk" placeholder="e.g. turn this into a bar chart, add a step, simpler words…"><button class="btn small primary" data-act2="ai">Change</button></div></div>`;
  h += `<details class="exjson"><summary>Advanced: edit this scene as JSON</summary><textarea id="exbJson" rows="12" spellcheck="false">${exEsc(JSON.stringify(exStrip(s), null, 2))}</textarea><button class="btn small" data-act2="json">Apply JSON</button></details>`;
  box.innerHTML = h;
}
function exRows(key, kind, rows, label) {
  rows = Array.isArray(rows) ? rows : [];
  return `<fieldset class="exrows"><legend>${exEsc(label)}</legend>${rows.map((r, i) => `<div class="exrow">${EX_ROWS[kind].map(([f, fk, fl]) => exField(`${key}.${i}.${f}`, fk === 'expr' ? 'text' : fk, Array.isArray(r[f]) ? r[f].join(', ') : r[f], fl)).join('')}<button data-ra="del" data-rk="${key}" data-ri="${i}" title="Remove">✕</button></div>`).join('')}<button class="btn small" data-ra="add" data-rk="${key}" data-kind="${kind}">+ Add</button></fieldset>`;
}
function exSetPath(obj, path, val) { const ks = path.split('.'); let o = obj; ks.slice(0, -1).forEach((k, i) => { if (o[k] == null) o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k]; }); o[ks[ks.length - 1]] = val; }
function exParse(kind, el) {
  if (kind === 'bool') return el.checked;
  if (kind === 'number') return el.value === '' ? undefined : +el.value;
  if (kind === 'range') { const a = el.value.split(/[,;\s]+/).filter(Boolean).map(Number); return a.length === 2 && a.every(Number.isFinite) ? a : undefined; }
  if (kind === 'list') { const a = el.value.split(',').map(x => x.trim()).filter(Boolean); return a.every(x => !isNaN(+x)) ? a.map(Number) : a; }
  if (kind === 'json') { try { return el.value.trim() ? JSON.parse(el.value) : undefined; } catch { return undefined; } }
  return el.value;
}
$('#exbInspector').addEventListener('input', e => {
  const el = e.target.closest('[data-path]'); if (!el || !Ex.board) return;
  const s = Ex.board.p.scenes[Ex.sel]; exSetPath(s, el.dataset.path, exParse(el.dataset.kind, el));
  if (el.dataset.kind === 'tex') { const pv = el.parentElement.querySelector('.texpv'); if (pv) pv.innerHTML = el.value ? renderMath(el.value, true) : ''; }
  exChanged({ list: /heading|title|term|transition/.test(el.dataset.path) });
});
$('#exbInspector').addEventListener('click', async e => {
  const b = e.target.closest('[data-act2],[data-ia],[data-ra]'); if (!b || !Ex.board) return;
  const p = Ex.board.p, s = p.scenes[Ex.sel], t = EX_TYPES[s.type];
  if (b.dataset.ia) { const list = s[t.items], i = +b.dataset.ii; if (b.dataset.ia === 'del') list.splice(i, 1); else { const j = b.dataset.ia === 'up' ? i - 1 : i + 1; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; } exRenderInspector(); exChanged(); return; }
  if (b.dataset.ra) { const k = b.dataset.rk; s[k] = Array.isArray(s[k]) ? s[k] : []; if (b.dataset.ra === 'del') s[k].splice(+b.dataset.ri, 1); else s[k].push({}); exRenderInspector(); exChanged(); return; }
  const a = b.dataset.act2;
  if (a === 'additem') { s[t.items] = s[t.items] || []; s[t.items].push({ say: '' }); exRenderInspector(); exChanged(); }
  if (a === 'json') { try { const v = JSON.parse($('#exbJson').value); p.scenes[Ex.sel] = { ...v, uid: s.uid, audio: s.audio }; exRenderInspector(); exChanged(); toast('Scene updated'); } catch (err) { toast('That JSON isn\'t valid: ' + err.message); } }
  if (a === 'pic') { b.disabled = true; b.querySelector('span').textContent = 'Drawing… (about 4 min)'; s.image = null; try { await exPictures(p, 1); } catch (err) { toast(err.message); } exRenderInspector(); exChanged(); }
  if (a === 'ai') {
    const ask = $('#exbAsk').value.trim(); if (!ask) { toast('Say what to change'); return; }
    b.disabled = true; b.textContent = 'Working…';
    try {
      const v = await exLLMJson('You edit one scene of an animated explainer video storyboard. Output the complete updated scene as JSON only, keeping the same JSON format.',
        `Scene types and fields:\n${exScriptPrompt({ seconds: 60, level: 'student', format: p.format, pics: 1 }, p.title, '', '').split('Return ONE JSON object')[1]}\n\nCurrent scene:\n${JSON.stringify(exStrip({ ...s, audio: undefined }))}\n\nChange requested: ${ask}`);
      const n = exNormalize({ scenes: [v.scene || v] }, { format: p.format, theme: p.theme, captions: p.captions, voice: p.voice }).scenes[0];
      p.scenes[Ex.sel] = { ...n, uid: s.uid, audio: s.audio, transition: n.transition || s.transition };
      exRenderInspector(); exChanged({ seek: true }); toast('Scene changed. Record the new narration when you\'re happy with it.');
    } catch (err) { toast('Couldn\'t change the scene: ' + err.message); }
    b.disabled = false; b.textContent = 'Change';
  }
});
$('#exbInspector').addEventListener('change', e => {
  const el = e.target; if (!Ex.board || el.dataset.act2 !== 'type') return;
  const s = Ex.board.p.scenes[Ex.sel], t = EX_TYPES[el.value]; s.type = el.value;
  if (t.items && !s[t.items]) { const old = ['items', 'steps', 'nodes', 'events', 'rows'].find(k => Array.isArray(s[k])); s[t.items] = old ? s[old].map(x => ({ ...x, text: x.text || x.label || x.note || '', label: x.label || x.text || '' })) : []; }
  exRenderInspector(); exChanged({ seek: true });
});
$('#exbList').addEventListener('click', e => {
  const row = e.target.closest('.exb-scene'); if (!row || !Ex.board) return;
  const p = Ex.board.p, i = +row.dataset.i, a = e.target.closest('[data-sa]');
  if (a) {
    const sa = a.dataset.sa;
    if (sa === 'del') { if (!confirm('Delete this scene?')) return; p.scenes.splice(i, 1); Ex.sel = Math.min(Ex.sel, p.scenes.length - 1); }
    if (sa === 'dup') { const c = JSON.parse(JSON.stringify(exStrip(p.scenes[i]))); c.uid = Math.random().toString(36).slice(2, 8); c.audio = {}; p.scenes.splice(i + 1, 0, c); Ex.sel = i + 1; }
    if (sa === 'up' && i > 0) { [p.scenes[i - 1], p.scenes[i]] = [p.scenes[i], p.scenes[i - 1]]; Ex.sel = i - 1; }
    if (sa === 'down' && i < p.scenes.length - 1) { [p.scenes[i + 1], p.scenes[i]] = [p.scenes[i], p.scenes[i + 1]]; Ex.sel = i + 1; }
    exRenderInspector(); exChanged({ seek: true }); return;
  }
  Ex.sel = i; exRenderList(); exRenderInspector(); exPreview(true);
});
$('#exbAdd').onchange = e => {
  const type = e.target.value; e.target.value = ''; if (!type || !Ex.board) return;
  const p = Ex.board.p, t = EX_TYPES[type], s = { type, uid: Math.random().toString(36).slice(2, 8), heading: t.label, say: '', transition: { type: 'fade' }, audio: {} };
  if (t.items) s[t.items] = [{ say: '' }];
  if (type === 'plot') Object.assign(s, { functions: [{ expr: 'sin(x)', tex: 'y = \\sin x' }], x: [-6.3, 6.3] });
  if (type === 'equation') s.tex = 'E = mc^2';
  if (type === 'chart') Object.assign(s, { kind: 'bar', labels: ['A', 'B', 'C'], values: [3, 5, 2] });
  if (type === 'motion') Object.assign(s, { x: '10*t', y: '15*t - 4.9*t^2', t: [0, 3], ground: true });
  if (type === 'title') s.title = 'New title';
  p.scenes.splice(Ex.sel + 1, 0, s); Ex.sel++;
  exRenderInspector(); exChanged({ seek: true });
};
['#exbTitle', '#exbTheme', '#exbFormat', '#exbVoice', '#exbVoiceB', '#exbCaptions', '#exbOutro'].forEach(sel => $(sel).addEventListener(sel === '#exbTitle' ? 'input' : 'change', () => {
  const b = Ex.board; if (!b) return; const p = b.p;
  p.title = $('#exbTitle').value; p.theme = $('#exbTheme').value; p.captions = $('#exbCaptions').checked; p.outro = $('#exbOutro').checked;
  if (p.format !== $('#exbFormat').value) { p.format = $('#exbFormat').value; $('#exbFrame').classList.toggle('vert', p.format === 'v'); $('#exbFrame').classList.toggle('sq', p.format === 's'); b.m.explainer.format = p.format; }
  if (exDuo(p)) {
    if (p.hosts.A.voice !== $('#exbVoice').value || p.hosts.B.voice !== $('#exbVoiceB').value) { p.hosts.A.voice = $('#exbVoice').value; p.hosts.B.voice = $('#exbVoiceB').value; p.scenes.forEach(s => { s.audio = {}; }); toast('New voices: every line will be re-recorded'); }
  } else if (p.timing !== 'fixed' && p.voice !== $('#exbVoice').value) { p.voice = $('#exbVoice').value; p.scenes.forEach(s => { s.audio = {}; }); toast('New voice: every line will be re-recorded'); }
  b.m.explainer.title = p.title; exChanged();
}));
$('#exbRecord').onclick = async () => {
  const b = Ex.board; if (!b || Ex.recording) return; Ex.recording = true; exStatus();
  const btn = $('#exbRecord span');
  try { await exRecord(b.p, null, (i, n) => { btn.textContent = `Recording ${i} of ${n}…`; }); btn.textContent = 'Mixing…'; await exMix(b.p); await exSave(b.p); toast('Narration updated'); }
  catch (e) { toast('Recording failed: ' + e.message); }
  Ex.recording = false; exStatus(); exRenderList(); exPreview(true);
  b.m.explainer.seconds = Math.round(b.p._dur); b.m.explainer.scenes = b.p.scenes.length; b.m.explainer.video = null;
};
$('#exbExport').onclick = async () => { const b = Ex.board; if (!b) return; await exSave(b.p); const { chat, m } = b; exCloseBoard(); m.explainer.seconds = Math.round(exLayout(b.p)._dur); m.explainer.scenes = b.p.scenes.length; exExport(chat, m); };
$('#exbClose').onclick = exCloseBoard;
$('#exbStyleBtn').onclick = () => Ex.stylePanel ? (Ex.stylePanel = false, $('#exbStyleBtn').classList.remove('on'), exRenderInspector()) : exShowStylePanel();
document.addEventListener('keydown', e => { if (e.key === 'Escape' && Ex.board && !e.target.closest('input,textarea,select')) exCloseBoard(); });

/* ---------- wiring ---------- */
I.film = S('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/><path d="m10.5 9.5 4 2.5-4 2.5z" fill="currentColor" stroke="none"/>');
$('#openExplainer').onclick = () => openExplainer();
window.addEventListener('DOMContentLoaded', () => { $('#openExplainer').innerHTML = `${I.film}<span>Explainer video</span>`; $('#exbClose').innerHTML = I.x; $('#closeEx').innerHTML = I.x; });
