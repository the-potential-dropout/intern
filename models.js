'use strict';
/* Intern model catalog: what each model does, what it can see/hear/say, what your computer needs to run it,
   how fast it is on THIS computer, and what you lose without it. Download one at a time, right here. */
const GB = 1e9;
const CATALOG = [
  { id: 'gemma4:26b', group: 'Brains', name: 'Gemma 4 26B', by: 'Google', in: ['text', 'image'], out: ['text'], size: 18 * GB, ram: 32, minRam: 24, vram: '4 GB+ helps',
    does: 'The main brain. Strong at writing, reasoning, coding and agent work (tools), reads images and PDF pages, can think before answering. Context up to 256K tokens.',
    serves: 'Chat answers, Agent mode, Best quality profile, long documents, image understanding.',
    without: 'Without a big model like this, answers are less thorough and the agent makes more mistakes.', card: 'https://ollama.com/library/gemma4' },
  { id: 'qwen3:8b', group: 'Brains', name: 'Qwen3 8B', by: 'Alibaba', in: ['text'], out: ['text'], size: 5.2 * GB, ram: 16, minRam: 12, vram: '4 GB+ helps',
    does: 'Fast, capable all-rounder with tool use and optional thinking. Much quicker to its first word than the big model.',
    serves: 'Fast replies profile, quick questions in Auto, agent helper roles when they fit in memory.',
    without: 'Without a fast model, quick questions wait for the big model (slower first word).', card: 'https://ollama.com/library/qwen3' },
  { id: 'qwen3:4b', group: 'Brains', name: 'Qwen3 4B', by: 'Alibaba', in: ['text'], out: ['text'], size: 2.5 * GB, ram: 8, minRam: 8, vram: 'optional',
    does: 'The smallest capable brain. Good for simple chat and light agent work on 8 GB laptops.',
    serves: 'Main brain on low-memory computers, fastest replies.', without: 'Only needed if your computer can\'t run the bigger models.', card: 'https://ollama.com/library/qwen3' },
  { id: 'gemma4:e4b', group: 'Brains', name: 'Gemma 4 E4B', by: 'Google', in: ['text', 'image', 'audio'], out: ['text'], size: 9.5 * GB, ram: 16, minRam: 12, vram: '4 GB+ helps',
    does: 'A lighter Gemma 4 that can also listen to audio directly, plus text and images.',
    serves: 'A middle option between speed and quality, audio understanding.', without: 'Optional. gemma4:26b and lfm3-audio cover the same ground.', card: 'https://ollama.com/library/gemma4' },
  { id: 'qwen3-vl:4b', group: 'Eyes', name: 'Qwen3-VL 4B', by: 'Alibaba', in: ['text', 'image'], out: ['text'], size: 3.3 * GB, ram: 12, minRam: 8, vram: '4 GB fits most of it',
    does: 'Quick eyes: describes photos, reads screenshots, charts and handwriting. Small enough to run mostly on a 4 GB graphics card.',
    serves: 'Quick image questions in Auto, routing for vision helpers.', without: 'Without it, image questions go to the big model (slower).', card: 'https://ollama.com/library/qwen3-vl' },
  { id: 'qwen3-coder:30b', group: 'Specialists', name: 'Qwen3 Coder 30B', by: 'Alibaba', in: ['text'], out: ['text'], size: 19 * GB, ram: 32, minRam: 32, vram: '4 GB+ helps',
    does: 'A coding specialist built for agent work in codebases, with a 256K context.',
    serves: 'Agent mode for programming tasks. Can\'t stay loaded together with gemma4:26b on 32 GB.', without: 'Optional. gemma4 handles coding too.', card: 'https://ollama.com/library/qwen3-coder' },
  { id: 'lfm3-audio:2b', group: 'Ears & voice', name: 'LFM3 Audio 2B', by: 'Liquid AI', in: ['audio', 'text'], out: ['speech', 'text'], size: 2.1 * GB, ram: 8, minRam: 8, vram: 'optional',
    does: 'Understands speech (19 languages) and speaks with natural male and female voices.',
    serves: 'Mic button, voice chat, natural read-aloud, two-host audiobooks.', without: 'Without it: no mic or voice chat, no audiobooks, and read-aloud uses the robotic Windows voices.', card: 'https://ollama.com/library/lfm3-audio' },
  { id: 'qwen3-embedding:0.6b', group: 'Memory & search', name: 'Qwen3 Embedding 0.6B', by: 'Alibaba', in: ['text'], out: ['meaning vectors'], size: 0.64 * GB, ram: 4, minRam: 4, vram: 'optional',
    does: 'Turns text into "meaning" so Intern can find relevant passages and similar chats, even with different wording.',
    serves: 'Searching huge files and folders, finding old chats by topic.', without: 'Without it, big files are always condensed in full (slower) and chat search only matches exact words.', card: 'https://ollama.com/library/qwen3-embedding' },
  { id: 'image-engine', group: 'Pictures', name: 'Z-Image Turbo', by: 'Tongyi Lab (Alibaba), via stable-diffusion.cpp', in: ['text'], out: ['image'], size: 7.6 * GB, ram: 16, minRam: 12, vram: '4 GB+ (NVIDIA best)',
    does: 'Draws photos, illustrations and artwork from a description, on your graphics card. About 4 minutes per 768×768 image on a 4 GB laptop GPU.',
    serves: 'The Image button and pictures the AI decides to make.', without: 'Without it, Intern can\'t make photos or artwork (SVG drawings and charts still work).', card: 'https://huggingface.co/leejet/Z-Image-Turbo-GGUF' },
];
const APPS = [
  { name: 'Ollama', role: 'Runs the models (required)', link: 'https://ollama.com/download', part: 'Ollama app' },
  { name: 'OpenCode', role: 'Agent engine (needed for Agent mode)', link: 'https://opencode.ai', part: 'OpenCode' },
  { name: 'LM Studio', role: 'Optional second way to get and run models', link: 'https://lmstudio.ai/download', part: 'LM Studio app' },
];
const Models = { storage: null, sys: null, pulling: {} };
const fmtGB = b => b >= 1e9 ? (b / 1e9).toFixed(b >= 1e10 ? 0 : 1) + ' GB' : Math.round(b / 1e6) + ' MB';
const isInstalled = c => c.id === 'image-engine' ? !!(ImgGen.status && ImgGen.status.installed) : (state.ollamaNames || []).includes(c.id) || (state.ollamaNames || []).includes(c.id + ':latest');
function fitOf(c) {
  const sys = Models.sys || {}, ram = Math.round((sys.ramTotal || 0) / 1073741824), free = (Models.storage || {}).diskFree || 0;
  if (!ram) return { cls: '', text: 'Checking your computer…' };
  if (!isInstalled(c) && free && c.size > free) return { cls: 'no', text: `Not enough disk space (${fmtGB(free)} free)` };
  if (ram >= c.ram) return { cls: 'ok', text: `Runs well on this computer (${Math.round(ram)} GB RAM)` };
  if (ram >= c.minRam) return { cls: 'mid', text: `Works, but slower (${c.ram} GB RAM recommended, you have ${Math.round(ram)})` };
  return { cls: 'no', text: `Too big for this computer (needs ${c.minRam}+ GB RAM, you have ${Math.round(ram)})` };
}
function speedOf(c) {
  if (c.id === 'image-engine') return 'For reference: about 4 min per 768×768 image on a 4 GB NVIDIA T1200 laptop GPU';
  const s = perfSummary(ollamaRunName(c.id)) || perfSummary(c.id);
  if (!s) return isInstalled(c) ? 'Not measured yet: use it once and its speed shows here' : '';
  return [s.ttft != null ? `first word ~${s.ttft < 10 ? s.ttft.toFixed(1) : Math.round(s.ttft)}s` : '', s.tps ? `~${s.tps.toFixed(0)} tokens/s writing` : '', s.prefill ? `~${Math.round(s.prefill)} tokens/s reading` : '', s.load ? `~${Math.round(s.load)}s to load` : ''].filter(Boolean).join(' · ') + ' (measured here)';
}
const MOD_ICON = { text: 'T', image: '🖼', audio: '🎙', speech: '🔊', 'meaning vectors': '◇' };
async function openModels() {
  $('#modelsBox').classList.add('show'); renderModels();
  try { [Models.storage, Models.sys] = await Promise.all([api('GET', '/api/storage'), api('GET', '/api/system')]); } catch {}
  renderModels();
}
function renderModels() {
  const st = Models.storage, missing = CATALOG.filter(c => !isInstalled(c));
  const head = st ? `<div class="mstats">
    <div><b>${fmtGB(st.total)}</b><span>used by Intern, its models and helper apps now</span></div>
    <div><b>${fmtGB(missing.reduce((s, c) => s + c.size, 0))}</b><span>more if you add everything below</span></div>
    <div><b>${fmtGB(st.diskFree)}</b><span>free on your drive</span></div></div>
    <details class="mparts"><summary>What's using the space</summary><ul>${st.parts.map(p => `<li><span>${esc(p.name)}</span><span>${p.installed ? fmtGB(p.bytes) : 'not installed'}</span></li>`).join('')}</ul></details>` : '<div class="pempty">Measuring storage…</div>';
  const apps = `<div class="mapps">${APPS.map(a => { const p = st && st.parts.find(x => x.name === a.part); const ok = p && p.installed; return `<div class="mapp ${ok ? 'ok' : ''}"><b>${a.name}</b><span>${a.role}</span><span class="tag">${ok ? 'installed · ' + fmtGB(p.bytes) : `<a href="${a.link}" target="_blank" rel="noopener">get it</a>`}</span></div>`; }).join('')}</div>`;
  const groups = [...new Set(CATALOG.map(c => c.group))];
  const cards = groups.map(g => `<h4 class="mgroup">${g}</h4>` + CATALOG.filter(c => c.group === g).map(c => {
    const inst = isInstalled(c), fit = fitOf(c), pull = Models.pulling[c.id], sp = speedOf(c);
    const action = inst ? `<span class="minst">${I.check} Installed</span>`
      : pull ? `<div class="mprog"><div class="ig-bar"><i style="width:${pull.pct || 0}%"></i></div><span>${esc(pull.text || 'Starting…')}</span></div>`
      : `<button class="btn small primary" data-pull="${c.id}"${fit.cls === 'no' ? ' disabled' : ''}>${I.download}<span>Download ${fmtGB(c.size)}</span></button>`;
    return `<div class="mcard ${inst ? 'inst' : ''}"><div class="mtop"><div><div class="mname">${c.name} <span class="mby">${esc(c.by)}</span></div><code class="mid">${c.id === 'image-engine' ? 'image engine' : c.id}</code></div>${action}</div>
      <div class="mmod"><span>In:</span>${c.in.map(x => `<i>${MOD_ICON[x] || ''} ${x}</i>`).join('')}<span>Out:</span>${c.out.map(x => `<i>${MOD_ICON[x] || ''} ${x}</i>`).join('')}</div>
      <p>${c.does}</p><p class="msub"><b>Serves you in:</b> ${c.serves}</p>
      <div class="mspecs"><span>${fmtGB(c.size)} download</span><span>${c.ram} GB RAM recommended</span><span>GPU: ${c.vram}</span></div>
      <div class="mfit ${fit.cls}">${fit.text}</div>${sp ? `<div class="mspeed">${sp}</div>` : ''}
      ${inst ? '' : `<div class="mwithout">${c.without}</div>`}
      <a class="mcardlink" href="${c.card}" target="_blank" rel="noopener">Model card &amp; official benchmarks ↗</a></div>`;
  }).join('')).join('');
  $('#modelsBody').innerHTML = head + `<h4 class="mgroup">Apps Intern uses</h4>` + apps + cards +
    `<p class="help">Speeds are measured on this computer as you use each model. Benchmark scores come from each model's official page; they compare quality, while the speeds here show what you'll actually feel. Download sizes come from Ollama's library and Hugging Face.</p>`;
}
async function pullModel(id) {
  if (id === 'image-engine') return installImageEngine();
  Models.pulling[id] = { pct: 0, text: 'Starting…' }; renderModels();
  try {
    const r = await fetch(OLLAMA + '/api/pull', { method: 'POST', body: JSON.stringify({ model: id, stream: true }) });
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) {
        if (!l.trim()) continue; const j = JSON.parse(l);
        if (j.error) throw new Error(j.error);
        Models.pulling[id] = { pct: j.total ? Math.round(j.completed / j.total * 100) : Models.pulling[id].pct, text: j.total ? `${j.status.replace(/pulling [0-9a-f]+/, 'Downloading')} · ${fmtGB(j.completed || 0)} of ${fmtGB(j.total)}` : j.status };
      }
      renderModels();
    }
    toast(`${id} is ready`);
  } catch (e) { toast(`Couldn't download ${id}: ${e.message}`, 5000); }
  delete Models.pulling[id];
  await loadModels(); reloadAgent(); renderModels();
}
async function installImageEngine() {
  Models.pulling['image-engine'] = { pct: 0, text: 'Starting…' }; renderModels();
  try {
    await api('POST', '/api/image/install');
    for (;;) {
      await sleep(1500);
      const j = await api('GET', '/api/image/install');
      Models.pulling['image-engine'] = { pct: j.total ? Math.round(j.done / j.total * 100) : 0, text: `${j.step || 'Downloading'} · ${fmtGB(j.done || 0)} of ${fmtGB(j.total || 0)}` }; renderModels();
      if (j.status === 'done') break;
      if (j.status === 'error') throw new Error(j.error || 'install failed');
    }
    toast('Image generation is ready');
  } catch (e) { toast('Couldn\'t install image generation: ' + e.message, 5000); }
  delete Models.pulling['image-engine'];
  await loadImageStatus(); renderModels();
}
$('#modelsBody').addEventListener('click', e => { const b = e.target.closest('[data-pull]'); if (b && !b.disabled) pullModel(b.dataset.pull); });
$('#openModels').onclick = openModels;
$('#closeModels').onclick = () => $('#modelsBox').classList.remove('show');
$('#modelsBox').onclick = e => { if (e.target.id === 'modelsBox') $('#modelsBox').classList.remove('show'); };
I.cube = S('<path d="M12 2 3 7v10l9 5 9-5V7Z"/><path d="M3 7l9 5 9-5M12 12v10"/>');
window.addEventListener('DOMContentLoaded', () => { $('#openModels').innerHTML = `${I.cube}<span>Models</span>`; $('#closeModels').innerHTML = I.x; });
