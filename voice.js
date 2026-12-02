'use strict';
/* Intern voice: talk to it (local speech-to-text) and hear answers (local text-to-speech).
   Nothing leaves your computer: transcription runs on a local model, speech uses local voices. */
const Voice = { rec: null, chunks: [], stream: null, started: 0, timer: null, busy: false, speaking: null, chat: false, engine: null };

/* ---------- recording ---------- */
async function toggleMic() {
  if (Voice.busy) return;
  if (Voice.rec) return stopRecording();
  try {
    Voice.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) { toast('Intern needs microphone access. Allow it in the prompt at the top of the window.', 5000); return; }
  stopSpeaking();
  Voice.chunks = [];
  Voice.rec = new MediaRecorder(Voice.stream);
  Voice.rec.ondataavailable = e => { if (e.data.size) Voice.chunks.push(e.data); };
  Voice.rec.onstop = onRecorded;
  Voice.rec.start(250);
  Voice.started = Date.now();
  Voice.timer = setInterval(updateMicButton, 250);
  updateMicButton();
}
function stopRecording() {
  if (!Voice.rec) return;
  Voice.rec.stop(); Voice.stream.getTracks().forEach(t => t.stop());
  clearInterval(Voice.timer);
}
async function onRecorded() {
  const blob = new Blob(Voice.chunks, { type: Voice.rec.mimeType || 'audio/webm' });
  Voice.rec = null; Voice.busy = true; updateMicButton();
  try {
    if (Date.now() - Voice.started < 600) throw new Error('That was too short. Hold the mic a little longer.');
    const wav = await toWav16k(blob);
    const text = (await transcribe(wav)).trim();
    if (!text) throw new Error('I didn\'t catch anything. Try again a bit closer to the mic.');
    input.value = (input.value.trim() ? input.value.trim() + ' ' : '') + text; autoGrow(); updateChrome(); input.focus();
    if (Voice.chat && !state.streaming) send();
  } catch (e) { toast(e.message, 5000); }
  finally { Voice.busy = false; updateMicButton(); }
}
/* Browser audio (webm/opus) -> 16 kHz mono 16-bit WAV, which speech models expect. */
async function toWav16k(blob) {
  const ctx = new AudioContext(); const buf = await ctx.decodeAudioData(await blob.arrayBuffer()); ctx.close();
  const rate = 16000, off = new OfflineAudioContext(1, Math.ceil(buf.duration * rate), rate);
  const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + pcm.length * 2)), w = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([out.buffer], { type: 'audio/wav' });
}
function updateMicButton() {
  const b = $('#micBtn'); if (!b) return;
  if (Voice.rec) { const s = Math.floor((Date.now() - Voice.started) / 1000); b.innerHTML = `<span class="rec-dot"></span><span>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · tap to stop</span>`; b.className = 'tool-btn recording'; b.title = 'Stop recording'; }
  else if (Voice.busy) { b.innerHTML = '<span class="spinner"></span><span>Listening…</span>'; b.className = 'tool-btn'; }
  else { b.innerHTML = I.mic; b.className = 'tool-btn'; b.title = 'Talk instead of typing (speech stays on this computer)'; }
  const vb = $('#voiceChatBtn'); if (vb) { vb.classList.toggle('on', Voice.chat); vb.innerHTML = `${I.headphones}<span>${Voice.chat ? 'Voice chat on' : ''}</span>`; vb.title = Voice.chat ? 'Voice chat is on: what you say is sent right away and answers are read aloud. Click to turn off.' : 'Voice chat: talk and hear answers read aloud'; }
}

/* ---------- speech to text: local model through Ollama, or the built-in engine in Intern.exe ---------- */
const sttModel = () => (state.ollamaNames || []).find(n => /^lfm3-audio/.test(n)) || null;
async function transcribe(wav) {
  const errs = [];
  // 1. Intern's own local engine (whisper), if installed.
  try {
    const r = await fetch('/api/voice/transcribe', { method: 'POST', headers: H, body: wav });
    if (r.ok) return (await r.json()).text || '';
    if (r.status !== 404) errs.push((await r.json().catch(() => ({}))).error || `engine ${r.status}`);
  } catch (e) { errs.push(e.message); }
  // 2. A speech model in Ollama (OpenAI-style transcription endpoint).
  const m = sttModel();
  if (m) {
    try {
      const fd = new FormData(); fd.append('file', wav, 'speech.wav'); fd.append('model', m);
      const r = await fetch(OLLAMA + '/v1/audio/transcriptions', { method: 'POST', body: fd });
      const j = await r.json().catch(() => ({}));
      if (r.ok && typeof j.text === 'string') return j.text;
      errs.push(j.error && (j.error.message || j.error) || `Ollama ${r.status}`);
    } catch (e) { errs.push(e.message); }
  }
  throw new Error('Speech-to-text isn\'t available yet' + (errs.length ? ` (${errs[0]})` : '') + '. See Settings → Voice.');
}

/* ---------- text to speech: local Windows voices ---------- */
function speakable(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' (code block) ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\|.*\|\s*$/gm, ' ')
    .replace(/[#*_`>~|]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function localVoices() {
  const all = speechSynthesis.getVoices(), lang = (navigator.language || 'en').slice(0, 2);
  const local = all.filter(v => v.localService);
  return { all: local.length ? local : all, best: local.find(v => v.name === settings.voice) || local.find(v => v.lang.startsWith(lang)) || local[0] || all[0] };
}
/* Natural local voice (lfm3-audio through Ollama): speaks a couple of sentences at a time,
   preparing the next part while the current one plays. Falls back to Windows voices. */
async function speakNatural(t, btn) {
  const token = {}; Voice.speaking = { btn, token };
  if (btn) { btn.classList.add('on'); btn.title = 'Stop reading'; }
  const parts = (t.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [t]).reduce((acc, s) => { const last = acc[acc.length - 1]; if (last && last.length + s.length < 260) acc[acc.length - 1] = last + s; else acc.push(s); return acc; }, []);
  const ctx = new AudioContext(); token.ctx = ctx;
  const fetchPart = i => i < parts.length ? ttsLine(parts[i].trim(), settings.naturalVoice || 'female-american-english').then(b => ctx.decodeAudioData(b)) : null;
  try {
    let next = fetchPart(0);
    for (let i = 0; i < parts.length; i++) {
      const buf = await next; if (!Voice.speaking || Voice.speaking.token !== token) return;
      next = fetchPart(i + 1);
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); token.src = src; src.start();
      await new Promise(r => src.onended = r);
      if (!Voice.speaking || Voice.speaking.token !== token) return;
    }
  } catch (e) { if (Voice.speaking && Voice.speaking.token === token) toast('Read aloud stopped: ' + e.message); }
  if (Voice.speaking && Voice.speaking.token === token) stopSpeaking();
}
function speak(text, btn) {
  stopSpeaking();
  const t = speakable(text); if (!t) return;
  if (typeof speechModel === 'function' && speechModel() && settings.voiceEngine !== 'windows') return speakNatural(t, btn);
  const { best } = localVoices();
  // Split into sentences so long answers start quickly and can be stopped.
  const parts = t.match(/[^.!?]+[.!?]*\s*/g) || [t];
  Voice.speaking = { btn };
  if (btn) { btn.classList.add('on'); btn.title = 'Stop reading'; }
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    if (best) u.voice = best; u.rate = +(settings.voiceRate || 1);
    if (i === parts.length - 1) u.onend = () => { if (Voice.speaking && Voice.speaking.btn === btn) stopSpeaking(); };
    speechSynthesis.speak(u);
  });
}
function stopSpeaking() {
  speechSynthesis.cancel();
  const tk = Voice.speaking && Voice.speaking.token;
  if (tk) { try { tk.src && tk.src.stop(); } catch {} try { tk.ctx && tk.ctx.close(); } catch {} }
  if (Voice.speaking && Voice.speaking.btn) { Voice.speaking.btn.classList.remove('on'); Voice.speaking.btn.title = 'Read aloud'; }
  Voice.speaking = null;
}
/* Called when a reply finishes: in voice chat, read it aloud. */
function onReplyDone(chat, m) {
  if (!Voice.chat || chat.id !== state.currentId) return;
  const text = m.agent ? agentText(m) : m.content;
  const el = $('#thread').querySelector(`.msg[data-i="${chat.messages.indexOf(m)}"] [data-act="speak"]`);
  speak(text, el);
}

/* ---------- wiring ---------- */
I.mic = S('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>');
I.headphones = S('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/>');
I.speaker = S('<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>');
$('#micBtn').onclick = toggleMic;
$('#voiceChatBtn').onclick = () => { Voice.chat = !Voice.chat; if (!Voice.chat) stopSpeaking(); updateMicButton(); toast(Voice.chat ? 'Voice chat on: tap the mic, talk, and Intern answers out loud' : 'Voice chat off', 3500); };
document.addEventListener('keydown', e => { if (e.ctrlKey && e.key.toLowerCase() === 'm') { e.preventDefault(); toggleMic(); } });
speechSynthesis.onvoiceschanged = () => fillVoiceSelect();
/* Voice picker: natural local voices (lfm3-audio) first, then the voices built into Windows. */
function fillVoiceSelect() {
  const sel = $('#voiceSel'); if (!sel) return;
  const { all, best } = localVoices();
  const natural = typeof speechModel === 'function' && speechModel();
  const cur = settings.voiceEngine === 'windows' || !natural ? 'win:' + (settings.voice || (best && best.name) || '') : 'nat:' + (settings.naturalVoice || 'female-american-english');
  const nat = natural ? ['female', 'male'].flatMap(g => ['american-english', 'british-english', 'french', 'german', 'spanish', 'italian', 'portuguese', 'chinese', 'japanese', 'korean'].map(l => `${g}-${l}`)) : [];
  sel.innerHTML = (nat.length ? `<optgroup label="Natural (local AI voice)">${nat.map(v => `<option value="nat:${v}"${cur === 'nat:' + v ? ' selected' : ''}>${v.replace(/-/g, ' ').replace(/^(\w)/, c => c.toUpperCase())}</option>`).join('')}</optgroup>` : '') +
    `<optgroup label="Windows voices">${all.map(v => `<option value="win:${esc(v.name)}"${cur === 'win:' + v.name ? ' selected' : ''}>${esc(v.name.replace(/^Microsoft /, ''))} (${esc(v.lang)})</option>`).join('')}</optgroup>`;
}
$('#voiceSel').onchange = e => {
  const v = e.target.value;
  if (v.startsWith('nat:')) { settings.voiceEngine = 'natural'; settings.naturalVoice = v.slice(4); } else { settings.voiceEngine = 'windows'; settings.voice = v.slice(4); }
  saveSettings(); speak('Hi, this is how I sound.');
};
$('#voiceRate').oninput = e => { settings.voiceRate = +e.target.value; saveSettings(); $('#voiceRateOut').textContent = (+e.target.value).toFixed(1) + '×'; };
window.addEventListener('DOMContentLoaded', () => {
  updateMicButton(); fillVoiceSelect();
  $('#voiceRate').value = settings.voiceRate || 1; $('#voiceRateOut').textContent = (+(settings.voiceRate || 1)).toFixed(1) + '×';
  if (!window.MediaRecorder || !navigator.mediaDevices) $('#micBtn').hidden = true;
});
