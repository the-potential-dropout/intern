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
  // Ollama only runs Inkling on Apple silicon so far; on Windows it runs through LM Studio (Intern lists LM Studio models too).
  { id: 'inkling-2-mini', lms: /inkling-?2-mini/i, lmsGet: 'lmstudio://open_from_hf?model=unsloth/Inkling-2-Mini-GGUF', tools: true, group: 'Brains', name: 'Inkling 2 Mini', by: 'Thinking Machines Lab', in: ['text', 'image'], out: ['text'], size: 16.1 * GB, ram: 32, minRam: 24, vram: '4 GB+ helps',
    does: 'A newer, stronger brain for agent and coding work: 26B parameters, but only about 3.4B work on each word (a looped Mixture of Experts), so it stays usable on a laptop. Reads images, screenshots and documents very well, with a context of up to 1M tokens.',
    serves: 'Chat answers, Agent mode (coding, tool use, multi-step tasks), screenshots and document pages. Can\'t stay loaded together with gemma4:26b on 32 GB.',
    without: 'Optional. gemma4:26b covers the same ground with a little less skill at agent and coding work.', card: 'https://huggingface.co/thinkingmachines/Inkling-2-Mini' },
  // LM Studio doesn't flag Qwen4 for tool use, but it calls tools correctly, so `tools: true` turns web search and plugins on.
  { id: 'qwen4-35b-a3b', lms: /qwen4-?35b-a3b/i, lmsGet: 'lmstudio://open_from_hf?model=lmstudio-community/Qwen4-35B-A3B-GGUF', tools: true, group: 'Brains', name: 'Qwen4 35B-A3B', by: 'Alibaba', in: ['text', 'image'], out: ['text'], size: 31 * GB, ram: 32, minRam: 24, vram: '4 GB+ helps',
    does: 'A big Mixture of Experts brain: 35B parameters, but only about 3B work on each word, so a 3-bit copy runs on a 32 GB laptop at a few words a second. Thinks before answering, reads images and screenshots, and calls tools.',
    serves: 'Chat answers, web search, Agent mode and image questions. Can\'t stay loaded together with gemma4:26b or Inkling on 32 GB.',
    without: 'Optional. gemma4:26b covers the same ground; Qwen4 is stronger at reasoning.', card: 'https://huggingface.co/Qwen/Qwen4-35B-A3B' },
  // Needs its own patched llama.cpp, which Intern runs itself (src/Loyal.cs). Found in %USERPROFILE%\loyal-6gb.
  { id: 'loyal-6gb', lms: /^loyal-6gb$/, setup: 'https://huggingface.co/LoyalAI/loyal-6gb#quick-start', tools: true, group: 'Brains', name: 'Loyal 6GB', by: 'Loyal AI', in: ['text'], out: ['text'], size: 6.16 * GB, ram: 16, minRam: 12, vram: 'not used (runs on the processor)',
    does: 'A 27B model squeezed into 6 GB: almost every weight is just -1, 0 or +1. Built on Qwen 3.8 27B for following instructions and calling tools, with optional thinking. An early checkpoint that is still being trained.',
    serves: 'Chat answers, web search and plugins. Uses far less memory than the other big models. Not offered in Agent mode: without a big graphics card it reads the agent\'s long instructions too slowly.',
    without: 'Optional. It has to be set up by hand: its engine is a special build of llama.cpp, so Ollama and LM Studio can\'t run it.', card: 'https://huggingface.co/LoyalAI/loyal-6gb' },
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
/* Features that need nothing extra: listed so it's clear what's already there and what it relies on. */
const BUILTIN = [
  { name: 'Math rendering & LaTeX editing', does: 'Formulas in answers and in your messages render from LaTeX ($...$, $$...$$) with Intern\'s own LaTeX→MathML code, drawn natively by Edge. Click any formula to copy its LaTeX. No TeX distribution (MiKTeX, TeX Live) or LaTeX packages to install.', needs: 'Nothing. 0 MB.' },
  { name: 'Images of math → editable LaTeX', does: 'Attach or paste a photo or screenshot of math (handwritten or typed) and click "To LaTeX". The transcription is placed in the message box for you to edit, with a live preview.', needs: 'A model that can see images: gemma4:26b (best for handwriting) or qwen3-vl:4b (smaller). No other download.' },
  { name: 'Math symbol picker', does: 'The Σ button (Ctrl+Shift+S): 300+ symbols and templates, searchable by name, meaning or shape ("squiggly line" finds the integral).', needs: 'Nothing. 0 MB.' },
  { name: 'PDF reading', does: 'Text and page images from PDFs, including scanned pages.', needs: 'Windows\' built-in PDF engine and text recognition. 0 MB.' },
  { name: 'Charts, tables, live HTML apps, SVG', does: 'Bar, line, pie, funnel, pyramid, radar, sankey and more, drawn by Intern; HTML answers run as apps.', needs: 'Nothing. 0 MB.' },
  { name: 'Flowcharts & mind maps (Mermaid)', does: 'Optional add-on for diagrams like flowcharts, mind maps, timelines and Gantt charts.', needs: 'About 3 MB, installed with one click the first time a diagram appears.' },
];
const APPS = [
  { name: 'Ollama', role: 'Runs the models (required)', link: 'https://ollama.com/download', part: 'Ollama app' },
  { name: 'OpenCode', role: 'Agent engine (needed for Agent mode)', link: 'https://opencode.ai', part: 'OpenCode' },
  { name: 'LM Studio', role: 'Optional second way to get and run models', link: 'https://lmstudio.ai/download', part: 'LM Studio app' },
];
const Models = { storage: null, sys: null, pulling: {} };
const fmtGB = b => b >= 1e9 ? (b / 1e9).toFixed(b >= 1e10 ? 0 : 1) + ' GB' : Math.round(b / 1e6) + ' MB';
const isInstalled = c => c.id === 'image-engine' ? !!(ImgGen.status && ImgGen.status.installed)
  : c.lms ? (state.lms || []).some(m => c.lms.test(m.id))
  : (state.ollamaNames || []).includes(c.id) || (state.ollamaNames || []).includes(c.id + ':latest');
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
  const lm = c.lms && (state.lms || []).find(m => c.lms.test(m.id));
  const s = lm ? perfSummary('lms:' + lm.id) : perfSummary(ollamaRunName(c.id)) || perfSummary(c.id);
  if (!s && c.setup) return 'For reference: about 4 tokens/s writing and 5 tokens/s reading on an 8-core laptop processor. The first reply after loading takes 3–4 minutes, later ones start in seconds';
  if (!s && c.lms && !c.setup) return 'For reference: about 3–4 tokens/s writing on a 32 GB laptop with a 4 GB NVIDIA T1200 (LM Studio, 30% on the GPU)';
  if (!s) return isInstalled(c) ? 'Not measured yet: use it once and its speed shows here' : '';
  return [s.ttft != null ? `first word ~${s.ttft < 10 ? s.ttft.toFixed(1) : Math.round(s.ttft)}s` : '', s.tps ? `~${s.tps.toFixed(0)} tokens/s writing` : '', s.prefill ? `~${Math.round(s.prefill)} tokens/s reading` : '', s.load ? `~${Math.round(s.load)}s to load` : ''].filter(Boolean).join(' · ') + ' (measured here)';
}
/* Published benchmark scores (thinking mode), used to compare models in the model menu. Only benchmarks that
   both families report the same way are compared: MMLU-Pro (knowledge), GPQA Diamond (science reasoning) and
   LiveCodeBench v6 (coding). Sources: Gemma 4: ollama.com/library/gemma4 (Benchmark Results). Qwen3-8B,
   Qwen3-4B-Thinking-2507 and Qwen3-VL-4B-Thinking: Qwen3-VL Technical Report (arXiv 2511.21631, Table 7) and
   the Qwen3-4B-Thinking-2507 model card. Ollama's qwen3:4b is the Thinking-2507 build. */
const BENCH_KEYS = [['mmlu', 'Knowledge', 'MMLU-Pro'], ['gpqa', 'Reasoning', 'GPQA Diamond'], ['code', 'Coding', 'LiveCodeBench v6']];
const BENCH = {
  'gemma4:31b': { mmlu: 85.2, gpqa: 84.3, code: 80.0 },
  'gemma4:26b': { mmlu: 82.6, gpqa: 82.3, code: 77.1 },
  'gemma4:e4b': { mmlu: 69.4, gpqa: 58.6, code: 52.0 },
  'gemma4:e2b': { mmlu: 60.0, gpqa: 43.4, code: 44.0 },
  'qwen3:8b': { mmlu: 74.6, gpqa: 62.0, code: 51.0 },
  'qwen3:4b': { mmlu: 74.0, gpqa: 65.8, code: 55.2 },
  'qwen3-vl:4b': { mmlu: 73.6, gpqa: 64.1, code: 51.3 },
};
function benchOf(name) {
  let n = String(name || '').replace(/^(ollama|lms):/, '').replace(/^ollama\//, '').replace('-agent:', ':').replace(/:latest$/, '');
  if (!n.includes(':')) n = { gemma4: 'gemma4:e4b', qwen3: 'qwen3:8b', 'qwen3-vl': 'qwen3-vl:8b' }[n] || n;
  if (BENCH[n]) return BENCH[n];
  // LM Studio / Hugging Face names, e.g. google/gemma-4-26b-a4b or qwen/qwen3-4b-thinking-2507
  const h = n.toLowerCase().replace(/^[^/]*\//, '');
  const pats = [[/gemma-?4-31b/, 'gemma4:31b'], [/gemma-?4-26b/, 'gemma4:26b'], [/gemma-?4-e4b/, 'gemma4:e4b'], [/gemma-?4-e2b/, 'gemma4:e2b'],
    [/qwen3-vl-4b-thinking/, 'qwen3-vl:4b'], [/qwen3-4b-thinking-2507/, 'qwen3:4b'], [/^qwen3-8b/, 'qwen3:8b']];
  const hit = pats.find(([re]) => re.test(h));
  return hit ? BENCH[hit[1]] : null;
}
const benchKey = x => String(x || '').replace(/^(ollama|lms):/, '').replace('-agent:', ':').replace(/:latest$/, '');
/* One line for the model menu: how another model scores relative to the one you're using, in %. */
function benchLine(name, currentName) {
  const b = benchOf(name); if (!b) return '';
  const cur = benchOf(currentName);
  const tip = BENCH_KEYS.map(([k, , full]) => `${full}: ${b[k]}%`).join(' · ') + ' (published scores, thinking mode)';
  if (!cur || cur === b) return `<div class="bench" title="${esc(tip)}">${BENCH_KEYS.map(([k, label]) => `<span>${label} ${b[k]}</span>`).join('')}${cur === b ? `<span class="bench-cur">${benchKey(name) === benchKey(currentName) ? 'current' : 'same model'}</span>` : ''}</div>`;
  return `<div class="bench" title="${esc(tip)}">${BENCH_KEYS.map(([k, label]) => {
    const d = Math.round((b[k] / cur[k] - 1) * 100);
    return `<span class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${label} ${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)}%</span>`;
  }).join('')}</div>`;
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
      : c.setup ? `<a class="btn small" href="${c.setup}" target="_blank" rel="noopener">Setup steps ↗</a>`
      : c.lmsGet ? `<a class="btn small primary" href="${c.lmsGet}">${I.download}<span>Get in LM Studio · ${fmtGB(c.size)}</span></a>`
      : `<button class="btn small primary" data-pull="${c.id}"${fit.cls === 'no' ? ' disabled' : ''}>${I.download}<span>Download ${fmtGB(c.size)}</span></button>`;
    return `<div class="mcard ${inst ? 'inst' : ''}"><div class="mtop"><div><div class="mname">${c.name} <span class="mby">${esc(c.by)}</span></div><code class="mid">${c.id === 'image-engine' ? 'image engine' : c.id}</code></div>${action}</div>
      <div class="mmod"><span>In:</span>${c.in.map(x => `<i>${MOD_ICON[x] || ''} ${x}</i>`).join('')}<span>Out:</span>${c.out.map(x => `<i>${MOD_ICON[x] || ''} ${x}</i>`).join('')}</div>
      <p>${c.does}</p><p class="msub"><b>Serves you in:</b> ${c.serves}</p>
      <div class="mspecs"><span>${fmtGB(c.size)} download</span><span>${c.ram} GB RAM recommended</span><span>GPU: ${c.vram}</span></div>
      ${benchOf(c.id) ? `<div class="mbench">${BENCH_KEYS.map(([k, label, full]) => `<span title="${full}">${label} <b>${benchOf(c.id)[k]}%</b></span>`).join('')}<span class="msrc">published, thinking mode</span></div>` : ''}
      <div class="mfit ${fit.cls}">${fit.text}</div>${sp ? `<div class="mspeed">${sp}</div>` : ''}
      ${inst ? '' : `<div class="mwithout">${c.without}</div>`}
      <a class="mcardlink" href="${c.card}" target="_blank" rel="noopener">Model card &amp; official benchmarks ↗</a></div>`;
  }).join('')).join('');
  const built = `<h4 class="mgroup">Built in (no download)</h4><div class="mbuilt">${BUILTIN.map(b => `<div class="mapp ok"><b>${b.name}</b><span>${b.does}</span><span class="tag">${b.needs}</span></div>`).join('')}</div>`;
  $('#modelsBody').innerHTML = head + `<h4 class="mgroup">Apps Intern uses</h4>` + apps + built + cards +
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
