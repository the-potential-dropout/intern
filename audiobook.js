'use strict';
/* Intern audiobooks: two hosts talk through any topic, NotebookLM-style, written by your local model and
   voiced by a local speech model (lfm3-audio). Choose the length; optional web research and your files as sources. */
const VOICE_LANGS = ['american-english', 'british-english', 'english', 'french', 'german', 'spanish', 'italian', 'portuguese', 'dutch', 'swedish', 'danish', 'finnish', 'polish', 'greek', 'turkish', 'arabic', 'hebrew', 'chinese', 'japanese', 'korean'];
const STYLES = {
  deep: { label: 'Deep dive', desc: 'Curious and explanatory: one host leads, the other asks the questions listeners would ask.' },
  casual: { label: 'Casual chat', desc: 'Relaxed and funny, lots of banter, everyday examples.' },
  debate: { label: 'Friendly debate', desc: 'The hosts take different sides, push back on each other, then find common ground.' },
  story: { label: 'Storytelling', desc: 'Told as a story with suspense, scenes and vivid details.' },
  solo: { label: 'Solo narrator', desc: 'One narrator explains it clearly and warmly, like a documentary or an explainer video.' },
};
const bookSolo = cfg => cfg && cfg.style === 'solo';
function bookHostsToggle() { const solo = $('#bookStyle').value === 'solo'; const hosts = document.querySelectorAll('#bookBox .hosts > div'); if (hosts[1]) hosts[1].hidden = solo; const lb = $('#bookBox .hosts').closest('.field').querySelector('label'); if (lb) lb.textContent = solo ? 'Narrator' : 'Hosts'; }
const Book = { running: null };
const speechModel = () => (state.ollamaNames || []).find(n => /^lfm3-audio/.test(n)) || null;

function openAudiobook(prefill) {
  if (!speechModel()) { toast('Audiobooks need the lfm3-audio voice model. In a terminal run: ollama pull lfm3-audio:2b', 6000); return; }
  const s = settings.book || {};
  $('#bookTopic').value = prefill || s.lastTopic || '';
  $('#bookUseChat').checked = !!(current() && current().messages.length);
  $('#bookUseChat').closest('label').hidden = !(current() && current().messages.length);
  $('#bookWeb').checked = s.web !== false && Agent.status === 'ready';
  $('#bookWeb').closest('label').hidden = Agent.status !== 'ready';
  document.querySelectorAll('#bookLen button').forEach(b => b.classList.toggle('on', +b.dataset.min === (s.minutes || 5)));
  $('#bookStyle').innerHTML = Object.entries(STYLES).map(([k, v]) => `<option value="${k}"${(s.style || 'deep') === k ? ' selected' : ''}>${v.label}: ${v.desc}</option>`).join('');
  const opts = sel => ['female', 'male'].flatMap(g => VOICE_LANGS.map(l => `${g}-${l}`)).map(v => `<option value="${v}"${v === sel ? ' selected' : ''}>${v.replace(/-/g, ' ').replace(/^(\w)/, c => c.toUpperCase())}</option>`).join('');
  $('#bookVoiceA').innerHTML = opts(s.voiceA || 'female-american-english'); $('#bookVoiceB').innerHTML = opts(s.voiceB || 'male-british-english');
  $('#bookNameA').value = s.nameA || 'Maya'; $('#bookNameB').value = s.nameB || 'Leo';
  $('#bookStyle').onchange = bookHostsToggle; bookHostsToggle();
  $('#bookBox').classList.add('show'); setTimeout(() => $('#bookTopic').focus(), 50);
}
const closeAudiobook = () => $('#bookBox').classList.remove('show');
$('#bookLen').onclick = e => { const b = e.target.closest('button'); if (!b) return; document.querySelectorAll('#bookLen button').forEach(x => x.classList.toggle('on', x === b)); };
$('#closeBook').onclick = closeAudiobook;
$('#bookBox').onclick = e => { if (e.target.id === 'bookBox') closeAudiobook(); };
$('#bookPreview').onclick = async e => {
  e.preventDefault();
  const b = $('#bookPreview'); if (b.dataset.busy) return; b.dataset.busy = '1';
  try {
    for (const [v, n] of [[$('#bookVoiceA').value, $('#bookNameA').value], [$('#bookVoiceB').value, $('#bookNameB').value]].slice(0, $('#bookStyle').value === 'solo' ? 1 : 2)) {
      const wav = await ttsLine(`Hi, I'm ${n}. Welcome to the show!`, v); await playWav(wav);
    }
  } catch (err) { toast(err.message); } finally { delete b.dataset.busy; }
};
$('#bookGo').onclick = () => {
  const topic = $('#bookTopic').value.trim(), useChat = $('#bookUseChat').checked && !$('#bookUseChat').closest('label').hidden;
  if (!topic && !useChat) { toast('Tell me what the audiobook should be about'); return; }
  const cfg = { topic, useChat, web: $('#bookWeb').checked && !$('#bookWeb').closest('label').hidden, minutes: +($('#bookLen .on') || {}).dataset?.min || 5,
    style: $('#bookStyle').value, voiceA: $('#bookVoiceA').value, voiceB: $('#bookVoiceB').value, nameA: $('#bookNameA').value.trim() || 'Maya', nameB: $('#bookNameB').value.trim() || 'Leo' };
  settings.book = { ...cfg, lastTopic: topic }; saveSettings();
  closeAudiobook(); makeAudiobook(cfg);
};

/* ---------- the pipeline ---------- */
async function makeAudiobook(cfg) {
  let chat = current(); if (!chat || chat.mode === 'agent' || runOf(chat.id)) { newChat('chat'); chat = current(); }   // runs alongside other chats
  const source = cfg.useChat ? chatSourceText(chat) : '';
  const title = cfg.topic || chat.title;
  const user = { role: 'user', content: `🎧 Make a ${cfg.minutes}-minute audiobook: ${title}` };
  const m = { role: 'assistant', content: '', book: { cfg, title, lines: [], status: 'writing' }, modelName: 'Audiobook', started: Date.now() };
  if (!chat.messages.length) chat.title = 'Audiobook: ' + title.slice(0, 40);
  chat.messages.push(user, m); chat.updated = Date.now();
  const ctrl = new AbortController();
  const run = startRun(chat, { msg: m, ctrl });
  renderSidebar(); renderThread();
  const key = settings.chatModel, paint = () => schedulePaint(chat, m);
  let job = null; const steerAll = [];
  // Each writing step uses the steering notes so far; a note sent mid-step redoes that step with it.
  const write = (system, prompt) => withSteer(run, async (sig, notes) => { const r = await llmComplete(key, [{ role: 'system', content: system }, { role: 'user', content: prompt() + steerNote(steerAll.concat(notes)) }], sig); steerAll.push(...notes); return r; });
  try {
    job = await jobAcquire({ kind: 'book', model: key && key.startsWith('ollama:') ? key : null, chatId: chat.id }, ctrl.signal, (n, j) => { m.progress = waitText(n, j); paint(); });
    // 1. Research
    let research = '';
    if (cfg.web) {
      m.progress = 'Researching the topic on the web…'; paint();
      const r = await runWebTool('web_search', { query: title }, m, ctrl.signal);
      research = r.slice(0, 7000);
    }
    // 2. Script, written section by section so long books stay coherent
    const words = cfg.minutes * 150, sections = Math.max(1, Math.round(cfg.minutes / 2.5));
    m.progress = 'Planning the episode…'; paint();
    const outline = await planOutline(cfg, title, source, research, sections, key, ctrl.signal);
    m.book.outline = outline;
    for (let i = 0; i < outline.length; i++) {
      m.progress = `Writing the script: part ${i + 1} of ${outline.length}…`; paint();
      const prev = m.book.lines.slice(-6).map(l => `${l.who === 'A' ? cfg.nameA : cfg.nameB}: ${l.text}`).join('\n');
      const raw = await write(scriptSystem(cfg), () => sectionPrompt(cfg, title, outline, i, Math.round(words / outline.length), prev, source, research));
      m.book.lines.push(...parseScript(raw, cfg));
      paint();
    }
    if (!m.book.lines.length) throw new Error('The model didn\'t write a usable script. Try again or pick another model.');
    // 3. Voices: hand the writing model's slot back, and wait for room for the voice model
    jobRelease(job); job = null; run.steerable = false;
    m.book.status = 'recording';
    job = await jobAcquire({ kind: 'voice', model: speechModel() ? 'ollama:' + speechModel() : null, chatId: chat.id }, ctrl.signal, (n, j) => { m.progress = waitText(n, j); paint(); });
    const clips = [];
    for (let i = 0; i < m.book.lines.length; i++) {
      if (ctrl.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const l = m.book.lines[i];
      m.progress = `Recording voices: line ${i + 1} of ${m.book.lines.length}…`; paint();
      clips.push({ who: l.who, text: l.text, wav: await ttsLine(l.text, l.who === 'A' ? cfg.voiceA : cfg.voiceB, ctrl.signal) });
    }
    // 4. Mix into one file with natural pauses
    m.progress = 'Mixing the episode…'; paint();
    const { blob, seconds, marks } = await mixEpisode(clips);
    m.book.lines.forEach((l, i) => { l.at = marks[i]; });
    const name = `${new Date().toISOString().slice(0, 10)} ${title.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60)}.wav`;
    const r = await fetch('/api/audiobook/save?name=' + encodeURIComponent(name), { method: 'POST', headers: H, body: blob });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Could not save the audio');
    Object.assign(m.book, { status: 'done', url: j.url, file: j.name, seconds: Math.round(seconds) });
    m.content = `**${title}**\n\n` + m.book.lines.map(l => `**${l.who === 'A' ? cfg.nameA : cfg.nameB}:** ${l.text}`).join('\n\n');
  } catch (e) {
    if (e.name === 'AbortError') m.stopped = true; else m.error = 'Couldn\'t make the audiobook: ' + e.message;
    m.book.status = 'failed';
  } finally {
    jobRelease(job);
    m.progress = ''; chat.updated = Date.now(); endRun(chat.id, run);
    await Store.put(chat); repaint(chat, m); renderSidebar(); updateChrome();
  }
}
function chatSourceText(chat) {
  return chat.messages.filter(x => !x.book).map(x => `${x.role === 'user' ? 'User' : 'Assistant'}: ${(x.docText ? x.docText + '\n' : '') + (x.content || '')}`).join('\n\n').slice(-24000);
}
async function planOutline(cfg, title, source, research, sections, key, signal) {
  if (sections === 1) return ['The whole topic, from hook to wrap-up'];
  const raw = await llmComplete(key, [{ role: 'system', content: 'You plan podcast episodes. Reply with a numbered list only.' }, { role: 'user', content:
    `Plan a ${cfg.minutes}-minute ${bookSolo(cfg) ? 'single-narrator' : 'two-host'} episode about: ${title}\nStyle: ${STYLES[cfg.style].desc}\nWrite exactly ${sections} parts as a numbered list. Part 1 opens with a hook, the last part wraps up with takeaways. One line each, describing what that part covers.` +
    (source ? `\n\nSource material to base it on:\n${source.slice(0, 9000)}` : '') + (research ? `\n\nWeb research:\n${research}` : '') }], signal);
  const items = raw.split('\n').map(l => l.replace(/^\s*\d+[.)]\s*/, '').replace(/\*\*/g, '').trim()).filter(l => l.length > 3).slice(0, sections);
  return items.length ? items : ['The whole topic, from hook to wrap-up'];
}
const scriptSystem = cfg => bookSolo(cfg) ? `You write narration for a one-narrator audio explainer, read by ${cfg.nameA}.
Write ONLY narration lines, each starting with "${cfg.nameA}:" and holding one to three sentences, for example:
${cfg.nameA}: Here's the surprising part.
Make it warm, vivid and easy to follow: speak directly to the listener, use concrete examples and analogies, vary sentence length, pose a question now and then and answer it.
- no stage directions, no brackets, no sound effects, no markdown, no lists, no second speaker
- the text is read aloud by a speech engine, so write numbers and abbreviations the way they are spoken.` : `You write scripts for a two-host audio show, like NotebookLM's audio overviews. The hosts are ${cfg.nameA} and ${cfg.nameB}.
Write ONLY dialogue lines, each starting with the speaker's name and a colon, for example:
${cfg.nameA}: Okay, so here's the thing that blew my mind.
${cfg.nameB}: Oh, I love this part.
Make it sound like a real, warm conversation:
- vary turn length: quick reactions ("Wait, really?", "Huh.", "Right!") between longer explanations
- show emotion with words and punctuation: excitement (!), surprise, curiosity (?), hesitation (...), dashes for interruptions, laughter written as "ha!" or "haha"
- use concrete examples, analogies and a few surprising facts; the hosts build on each other's ideas
- no stage directions, no brackets, no sound effects, no markdown, no lists, no narrator
- the text is read aloud by a speech engine, so write numbers and abbreviations the way they are spoken.`;
function sectionPrompt(cfg, title, outline, i, words, prev, source, research) {
  const first = i === 0, last = i === outline.length - 1;
  return `Episode topic: ${title}\nStyle: ${STYLES[cfg.style].desc}\nEpisode plan:\n${outline.map((o, k) => `${k + 1}. ${o}`).join('\n')}\n\n` +
    `Now write part ${i + 1}: "${outline[i]}". About ${words} words.` +
    (first ? (bookSolo(cfg) ? ` Open with a catchy hook and a short hello.` : ` Open with a catchy hook and a quick hello from both hosts.`) : ` Continue naturally from the previous lines; do not greet again.`) +
    (last ? ` End with the key takeaways and a warm goodbye.` : ` Do not wrap up the episode yet.`) +
    (prev ? `\n\nThe previous lines were:\n${prev}` : '') +
    (source ? `\n\nBase the facts on this material:\n${source.slice(0, 12000)}` : '') +
    (research ? `\n\nFacts from web research (use them, don't invent others):\n${research}` : '');
}
function parseScript(raw, cfg) {
  const a = cfg.nameA.toLowerCase(), b = cfg.nameB.toLowerCase(), out = [];
  for (let line of String(raw).split('\n')) {
    line = line.replace(/\*\*/g, '').replace(/^\s*[-*]\s*/, '').trim();
    const mm = line.match(/^([A-Za-zÀ-ÿ' .]{1,30})\s*:\s*(.+)$/);
    if (!mm) {
      if (bookSolo(cfg) && line && !/^#/.test(line)) out.push({ who: 'A', text: line });   // a solo narrator may skip the name
      else if (out.length && line && !/^#/.test(line)) out[out.length - 1].text += ' ' + line;
      continue;
    }
    const who = mm[1].trim().toLowerCase(), text = mm[2].replace(/\[[^\]]*\]|\([^)]*laugh[^)]*\)/gi, '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    out.push({ who: bookSolo(cfg) ? 'A' : who.startsWith(a) || who === 'host 1' || who === 'a' ? 'A' : who.startsWith(b) || who === 'host 2' || who === 'b' ? 'B' : (out.length % 2 ? 'B' : 'A'), text });
  }
  return out;
}
async function ttsLine(text, voice, signal) {
  const r = await fetch(OLLAMA + '/v1/audio/speech', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: speechModel(), input: text.slice(0, 900), voice, response_format: 'wav' }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.message) || `speech failed (${r.status})`); }
  return r.arrayBuffer();
}
async function playWav(buf) {
  const ctx = new AudioContext(), audio = await ctx.decodeAudioData(buf.slice(0));
  const src = ctx.createBufferSource(); src.buffer = audio; src.connect(ctx.destination); src.start();
  await new Promise(res => src.onended = res); ctx.close();
}
/* Join the clips: quick reactions follow fast, thoughtful lines get a longer pause. */
async function mixEpisode(clips) {
  const rate = 24000, ctx = new AudioContext({ sampleRate: rate }), parts = [], marks = [];
  for (const c of clips) parts.push((await ctx.decodeAudioData(c.wav.slice(0))).getChannelData(0));
  ctx.close();
  const gapFor = (c, i) => { if (i === 0) return 0.4; const t = c.text; if (/^(\w+[!?.,]?\s*){1,3}$/.test(t)) return 0.12; if (/^[—-]/.test(t)) return 0.05; if (c.who === clips[i - 1].who) return 0.35; return /\?$/.test(clips[i - 1].text) ? 0.28 : 0.45; };
  let total = 0; parts.forEach((p, i) => { total += Math.round(gapFor(clips[i], i) * rate) + p.length; }); total += Math.round(rate * 0.8);
  const pcm = new Float32Array(total); let pos = 0;
  parts.forEach((p, i) => { pos += Math.round(gapFor(clips[i], i) * rate); marks.push(pos / rate); pcm.set(p, pos); pos += p.length; });
  const out = new DataView(new ArrayBuffer(44 + total * 2)), w = (o, s) => [...s].forEach((ch, k) => out.setUint8(o + k, ch.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + total * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, total * 2, true);
  for (let i = 0; i < total; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return { blob: new Blob([out.buffer], { type: 'audio/wav' }), seconds: total / rate, marks };
}

/* ---------- showing an audiobook in the chat ---------- */
function renderBook(m) {
  const b = m.book, cfg = b.cfg, live = isLive(m);
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let html = `<div class="book"><div class="book-head"><div class="book-art">${I.book}</div><div><div class="book-title">${esc(b.title)}</div><div class="book-meta">${bookSolo(cfg) ? esc(cfg.nameA) : `${esc(cfg.nameA)} &amp; ${esc(cfg.nameB)}`} · ${esc(STYLES[cfg.style].label)} · ${b.seconds ? fmt(b.seconds) : `~${cfg.minutes} min`} · <span class="ai-tag" title="Synthetic voices made by an AI model. Disclose this where required when sharing.">AI-generated voices</span></div></div></div>`;
  if (b.status === 'done' && b.url) html += `<audio class="book-audio" controls preload="metadata" src="${esc(b.url)}"></audio><div class="book-actions"><button class="btn small primary" data-act="book-dl">${I.download}<span>Download</span></button><button class="btn small" data-act="book-reveal">${I.folder}<span>Show file</span></button><button class="btn small" data-act="book-video" title="Turn this episode into an animated explainer video, timed to this audio">${I.film || ''}<span>Make it a video</span></button></div>`;
  else if (live) html += `<div class="ig-progress"><div class="ig-bar"><i style="width:${bookPct(m)}%"></i></div><div class="ig-row"><span class="shimmer">${esc(m.progress || 'Working…')}</span><span>${Math.round((Date.now() - m.started) / 1000)}s</span></div></div>`;
  if (b.lines.length) html += `<details class="book-script"${live ? ' open' : ''}><summary>Script · ${b.lines.length} lines</summary><div class="book-lines">${b.lines.map((l, i) => `<p data-line="${i}"${l.at != null ? ` data-at="${l.at.toFixed(2)}"` : ''}><b class="${l.who}">${esc(l.who === 'A' ? cfg.nameA : cfg.nameB)}</b> ${esc(l.text)}</p>`).join('')}</div></details>`;
  return html + '</div>';
}
function bookPct(m) {
  const p = m.progress || '', mm = p.match(/(\d+) of (\d+)/);
  if (/Planning|Research/.test(p)) return 4;
  if (/Writing/.test(p) && mm) return 5 + 35 * (+mm[1] - 1) / +mm[2];
  if (/Recording/.test(p) && mm) return 40 + 55 * +mm[1] / +mm[2];
  if (/Mixing/.test(p)) return 97;
  return 2;
}
function handleBookAction(act, btn) {
  if (!act.startsWith('book-')) return false;
  const node = btn.closest('.msg'), m = current().messages[+node.dataset.i];
  if (act === 'book-dl') fetch(m.book.url).then(r => r.blob()).then(b => download(b, m.book.file));
  if (act === 'book-video') { if (typeof openExplainer === 'function') openExplainer('', { fromBook: m }); return true; }
  if (act === 'book-reveal') api('POST', '/api/audiobook/reveal?file=' + encodeURIComponent(m.book.file)).catch(() => {});
  return true;
}
/* Highlight the line being spoken, and click a line to jump to it. */
document.addEventListener('timeupdate', e => {
  if (!e.target.classList || !e.target.classList.contains('book-audio')) return;
  const t = e.target.currentTime, lines = e.target.closest('.book').querySelectorAll('[data-at]'); let cur = null;
  lines.forEach(p => { if (+p.dataset.at <= t + 0.05) cur = p; p.classList.remove('speaking'); });
  if (cur) cur.classList.add('speaking');
}, true);
document.addEventListener('click', e => {
  const p = e.target.closest('.book-lines [data-at]'); if (!p) return;
  const a = p.closest('.book').querySelector('.book-audio'); if (a) { a.currentTime = +p.dataset.at; a.play(); }
});

I.book = S('<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2Z"/><path d="M4 19V5M8 7h6M8 11h6"/><circle cx="17" cy="17" r="4" fill="currentColor" stroke="none" opacity=".25"/>');
$('#openBook').onclick = () => openAudiobook();
window.addEventListener('DOMContentLoaded', () => { $('#openBook').innerHTML = `${I.book}<span>Audiobook</span>`; });
