'use strict';
/* Intern image generation: Z-Image Turbo running locally through Intern.exe (stable-diffusion.cpp).
   The model asks for a picture with an ```image block; the Image button sends your message straight to it. */
const ImgGen = { status: null, live: {} };   // live: key -> { id, job }

async function loadImageStatus() {
  try { ImgGen.status = await api('GET', '/api/image/status'); } catch { ImgGen.status = { installed: false, missing: ['engine'] }; }
  const s = ImgGen.status, el = $('#imgStatus');
  if (el) el.textContent = s.installed ? `Ready · ${s.model}` : `Not installed (missing: ${s.missing.join(', ')}). See the Setup guide.`;
  $('#imageBtn').hidden = !s.installed;
  schedulePanel();
}
const imgKey = spec => { const s = JSON.stringify([spec.prompt, spec.width || 0, spec.height || 0, spec.seed || 0]); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
function parseImageSpec(code) {
  try { const j = JSON.parse(code); if (j && j.prompt) return { prompt: String(j.prompt), width: j.width, height: j.height, seed: j.seed }; } catch {}
  return { prompt: String(code).trim() };
}
function imageCard(code) {
  const spec = parseImageSpec(code), key = imgKey(spec);
  return `<div class="imagegen" data-key="${key}" data-pending><div class="ig-out"><span class="spinner"></span></div><div class="ig-prompt"><span class="ai-tag" title="Made by an AI model on this computer. Disclose this where required when sharing.">AI-generated</span>${esc(spec.prompt)}</div></div>`;
}
const msgOf = el => { const node = el.closest('.msg'), chat = current(); return node && chat ? { chat, m: chat.messages[+node.dataset.i] } : {}; };

function hydrateImages(root) {
  root.querySelectorAll('.imagegen[data-pending]').forEach(card => {
    card.removeAttribute('data-pending');
    const { chat, m } = msgOf(card); if (!m) return;
    paintCard(card, m, card.dataset.key);
  });
}
function paintCard(card, m, key) {
  const out = card.querySelector('.ig-out'), done = m.genImages && m.genImages[key], live = ImgGen.live[key];
  const box = card.closest('.code');
  if (done) {
    out.innerHTML = `<img src="${done.url}" alt="${esc(card.querySelector('.ig-prompt').textContent)}" class="gen-img">`;
    if (box) { box.dataset.genUrl = done.url; box.dataset.genFile = done.file; }
    const info = card.querySelector('.ig-info') || card.appendChild(Object.assign(document.createElement('div'), { className: 'ig-info' }));
    info.textContent = `Made on this computer in ${done.seconds}s · ${done.width}×${done.height} · seed ${done.seed}`;
  } else if (live) {
    const j = live.job || {}, pct = j.steps ? Math.round((j.step || 0) / j.steps * 100) : 0;
    const secs = Math.round((Date.now() - live.started) / 1000);
    out.innerHTML = `<div class="ig-progress"><div class="ig-bar"><i style="width:${j.status === 'queued' ? 0 : Math.max(pct, 3)}%"></i></div><div class="ig-row"><span class="shimmer">${esc(j.status === 'queued' ? 'Waiting for the image engine…' : (j.phase || 'Starting') + (j.step ? ` · step ${j.step} of ${j.steps}` : ''))}</span><span>${secs}s</span></div></div>`;
  } else if (m.genErrors && m.genErrors[key]) {
    out.innerHTML = `<div class="diagram-missing">${esc(m.genErrors[key])} <button class="btn small" data-act="gen-image">Try again</button></div>`;
  } else if (ImgGen.status && !ImgGen.status.installed) {
    out.innerHTML = `<div class="diagram-missing">Image generation isn't installed on this computer yet. <button class="btn small" data-act="open-setup">How to set it up</button></div>`;
  } else {
    out.innerHTML = `<button class="btn primary" data-act="gen-image">Create this image</button>`;
  }
}
function repaintCards(key) {
  document.querySelectorAll(`.imagegen[data-key="${key}"]`).forEach(card => { const { m } = msgOf(card); if (m) paintCard(card, m, key); });
}
async function startImage(chat, m, spec) {
  const key = imgKey(spec);
  if (ImgGen.live[key] || (m.genImages && m.genImages[key])) return;
  if (m.genErrors) delete m.genErrors[key];
  ImgGen.live[key] = { started: Date.now(), job: { status: 'queued' } }; repaintCards(key); schedulePanel();
  try {
    ImgGen.live[key].gate = await jobAcquire({ kind: 'image', chatId: chat.id }, null, n => { ImgGen.live[key].job = { status: 'queued' }; repaintCards(key); });   // only when there's memory for the picture engine
    const { id } = await api('POST', '/api/image/generate', { prompt: spec.prompt, width: spec.width, height: spec.height, seed: spec.seed });
    ImgGen.live[key].id = id;
    for (;;) {
      await sleep(1000);
      const j = await api('GET', '/api/image/job?id=' + id); ImgGen.live[key].job = j; repaintCards(key); schedulePanel();
      if (j.status === 'done') { m.genImages = m.genImages || {}; m.genImages[key] = { url: j.url, file: j.file, seconds: j.seconds, seed: j.seed, width: j.width, height: j.height }; break; }
      if (j.status === 'error') throw new Error(j.error || 'Image generation failed');
    }
  } catch (e) { m.genErrors = m.genErrors || {}; m.genErrors[key] = e.message; }
  if (ImgGen.live[key]) jobRelease(ImgGen.live[key].gate);
  delete ImgGen.live[key];
  await Store.put(chat); repaintCards(key); schedulePanel();
}
/* After a reply finishes, draw any pictures the model asked for. */
function autoGenerateImages(chat, m) {
  if (!ImgGen.status || !ImgGen.status.installed || !m.content) return;
  const re = /```\s*image[^\n]*\n([\s\S]*?)```/gi; let x;
  while ((x = re.exec(m.content))) startImage(chat, m, parseImageSpec(x[1]));
}
/* The Image button: the next message goes straight to the image engine. */
function sendImage(chat, text) {
  const spec = { prompt: text };
  const user = { role: 'user', content: text };
  const reply = { role: 'assistant', content: '```image\n' + text + '\n```', modelName: 'Z-Image Turbo (local)', started: Date.now() };
  if (!chat.messages.length) chat.title = makeTitle(text);
  chat.messages.push(user, reply); chat.updated = Date.now();
  Store.put(chat); renderSidebar(); renderThread();
  startImage(chat, reply, spec);
}
function handleImageAction(act, btn) {
  if (act === 'gen-image') { const card = btn.closest('.imagegen'), { chat, m } = msgOf(card); if (m) startImage(chat, m, parseImageSpec(card.closest('.code').querySelector('pre code').textContent)); return true; }
  if (act === 'open-setup') { openGuide('setup'); return true; }
  const box = btn.closest('.code');
  if (act === 'dl-gen') { if (!box || !box.dataset.genUrl) { toast('The image isn\'t ready yet'); return true; } fetch(box.dataset.genUrl).then(r => r.blob()).then(b => download(b, box.dataset.genFile)); return true; }
  if (act === 'reveal-gen') { api('POST', '/api/image/reveal?file=' + encodeURIComponent((box && box.dataset.genFile) || '')).catch(() => {}); return true; }
  return false;
}

/* wiring */
I.image = S('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>');
VISUAL.image = 'Picture';
const _hydrateDiagrams = hydrateDiagrams;
hydrateDiagrams = async root => { hydrateImages(root); return _hydrateDiagrams(root); };
$('#imageBtn').onclick = () => {
  state.imageMode = !state.imageMode;
  $('#imageBtn').classList.toggle('on', !!state.imageMode);
  $('#imageBtn').innerHTML = `${I.image}<span>${state.imageMode ? 'Image mode' : ''}</span>`;
  input.placeholder = state.imageMode ? 'Describe the image to create (subject, style, lighting)…' : 'Reply…';
  input.focus();
};
window.addEventListener('DOMContentLoaded', () => { $('#imageBtn').innerHTML = I.image; $('#imageBtn').hidden = true; loadImageStatus(); });
