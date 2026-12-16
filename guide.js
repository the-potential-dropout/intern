'use strict';
/* Intern: the in-app guide. "What Intern does" is a short demo tour; "Set up your computer" has live status + download links. */
const LINKS = {
  ollama: 'https://ollama.com/download',
  ollamaLib: 'https://ollama.com/search',
  gemma4: 'https://ollama.com/library/gemma4',
  qwen3: 'https://ollama.com/library/qwen3',
  lmstudio: 'https://lmstudio.ai/download',
  opencode: 'https://opencode.ai',
  edge: 'https://www.microsoft.com/edge/download',
  repo: 'https://github.com/the-potential-dropout/intern',
  patreon: 'https://www.patreon.com/cw/ThePotentialDropout',
  site: 'https://thepotentialdropout.com',
};

const ARCH = `<svg class="arch" viewBox="0 0 640 250" role="img" aria-label="How Intern works">
  <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>
  <g font-family="Segoe UI, sans-serif" font-size="13" text-anchor="middle">
    <rect x="10" y="95" width="110" height="60" rx="12" class="n"/><text x="65" y="122" class="t">You</text><text x="65" y="140" class="s">chat · files · tasks</text>
    <rect x="170" y="80" width="140" height="90" rx="14" class="n hl"/><text x="240" y="112" class="t">Intern</text><text x="240" y="132" class="s">window + local server</text><text x="240" y="150" class="s">PDF reader · file maker</text>
    <rect x="370" y="20" width="250" height="56" rx="12" class="n"/><text x="495" y="45" class="t">OpenCode (agent engine)</text><text x="495" y="63" class="s">reads/edits files · runs commands · subagents</text>
    <rect x="370" y="104" width="120" height="56" rx="12" class="n"/><text x="430" y="129" class="t">Ollama</text><text x="430" y="147" class="s">gemma4, qwen3, yours…</text>
    <rect x="500" y="104" width="120" height="56" rx="12" class="n"/><text x="560" y="129" class="t">LM Studio</text><text x="560" y="147" class="s">any GGUF model</text>
    <rect x="370" y="188" width="250" height="50" rx="12" class="n"/><text x="495" y="210" class="t">Your project folder</text><text x="495" y="227" class="s">one per chat</text>
    <g class="e" fill="none" stroke-width="1.6"><path d="M120 125H166" marker-end="url(#ah)"/><path d="M310 105L366 55" marker-end="url(#ah)"/><path d="M310 125H366" marker-end="url(#ah)"/>
    <path d="M495 76V100" marker-end="url(#ah)"/><path d="M560 76V100" marker-end="url(#ah)" /><path d="M495 160V184" marker-end="url(#ah)" stroke-dasharray="4 3"/></g>
  </g></svg>`;

const TOUR = [
  { title: 'Your own private AI workspace', body: `
    <p>Intern is a desktop app that brings together <b>chat</b>, <b>files</b> and an <b>agent that does real work on your computer</b>. The "brain" is a model running on your own machine, like gemma4 or any other model you download or train. Nothing goes to the cloud.</p>
    ${ARCH}
    <ul class="g-list"><li><b>Ollama</b> and <b>LM Studio</b> run the models.</li><li><b>OpenCode</b> is the agent engine: it plans, reads and edits files, runs commands and starts subagents.</li><li><b>Intern</b> ties it all together in one window, and adds PDF reading, big-file handling and file downloads.</li></ul>` },
  { title: 'Chat mode: talk, attach, download', try: ['chat', 'Try chat mode'], body: `
    <div class="g-demo"><div class="g-bubble u">Summarize this report and make me a spreadsheet of the costs <span class="g-file">📄 annual-report.pdf · 140 pages</span></div>
    <div class="g-step"><span class="spinner"></span> Reading annual-report.pdf: part 3 of 9…</div>
    <div class="g-bubble a">Here's the summary… <div class="g-code"><b>costs.csv</b><span>.csv</span><span>Excel</span><span>Copy</span></div></div></div>
    <ul class="g-list">
      <li><b>Attach anything:</b> PDFs, images, text and code. Drag them in or paste them. For PDFs, Intern pulls out the text <i>and</i> turns each page into an image, so the model sees charts, tables and scans.</li>
      <li><b>Files bigger than the model's memory</b> are split into parts. Each part is condensed into notes, then the notes are combined, so the model understands the whole thing.</li>
      <li><b>Get real files back:</b> HTML pages, PDFs, CSV, Excel (also opens in Google Sheets) and images (SVG/PNG). Download buttons appear on every file, every table and every answer.</li></ul>` },
  { title: 'Agent mode: your own Claude Code', try: ['agent', 'Try agent mode'], body: `
    <div class="g-demo">
      <div class="g-tool"><span class="ok">✓</span><b>Read</b><code>src/app.js</code></div>
      <div class="g-plan"><b>Plan</b> 1/3 done<div>✓ Find the bug</div><div><span class="spinner"></span> Fix the date parser</div><div>○ Run the tests</div></div>
      <div class="g-perm">🔒 The agent wants to run a command<code>npm test</code><span class="btn small primary">Allow once</span><span class="btn small">Always allow</span><span class="btn small danger">Deny</span></div>
      <div class="g-step"><span class="spinner"></span> <span class="shimmer">Edit src/date.js…</span> <span class="g-time">1m 12s</span></div></div>
    <ul class="g-list">
      <li><b>Pick a folder per chat.</b> The agent works only there.</li>
      <li><b>Build mode</b> makes changes. <b>Plan mode</b> only investigates and proposes.</li>
      <li>It <b>asks before</b> editing files or running commands, unless you switch on <b>auto-approve</b> for that chat.</li>
      <li>You see every step live: thinking, each tool call with its input and result, its plan, and the elapsed time.</li></ul>` },
  { title: 'The session panel', body: `
    <div class="g-demo g-panel"><div><b>Running now</b><span>Agent: Edit src/date.js · 1m 12s</span><span>Model in memory: gemma4:26b</span></div><div><b>Context window</b><span class="g-bar"><i style="width:42%"></i></span><span>13.8K of 32K tokens</span></div><div><b>Subagents</b><span>⟳ Find all date helpers · explore</span></div><div><b>Outputs</b><span>📄 src/date.js · Edited</span></div><div><b>Connectors</b><span>● Ollama · ● LM Studio · ● OpenCode · MCP servers</span></div></div>
    <p>Open it with the panel button at the top right, or <kbd>Ctrl</kbd>+<kbd>.</kbd>. It shows what's running in the background, how full the model's memory is, the agent's plan, active subagents, every file it produced, the connected engines and MCP servers, and the environment (folder, model, mode).</p>` },
  { title: 'Talk, listen, search the web, make pictures and audiobooks', body: `
    <ul class="g-list">
      <li><b>Voice:</b> tap the mic (or Ctrl+M) and talk; turn on <b>voice chat</b> and Intern answers out loud. Speech never leaves your computer.</li>
      <li><b>Web:</b> with <b>Web</b> on, the AI decides when to search the internet or read a page, and shows its sources. The agent can research too. <b>Safety:</b> once a chat has read anything from the web, the agent always asks before running a command, even in Bypass mode, because pages can hide instructions.</li>
      <li><b>Pictures:</b> ask for an image, or use the <b>Image</b> button. It's drawn on your graphics card.</li>
      <li><b>Audiobooks:</b> click <b>Audiobook</b> in the sidebar. Two hosts talk through any topic (or this chat and its files) for 2 to 20 minutes, with different voices.</li>
      <li><b>Smart routing:</b> pick <b>Auto</b> as the model and each message goes to the right model: fast for quick questions, a vision model for images, the strongest for big jobs. The agent's helpers are routed the same way, only when your RAM and graphics memory have room.</li>
      <li><b>Big context:</b> choose up to 256K tokens in Settings. Beyond that, Intern searches by meaning, condenses and compacts, so files and chats of any size still fit.</li></ul>` },
  { title: 'Math, symbols and plugins', body: `
    <ul class="g-list">
      <li><b>Photo of math → LaTeX:</b> attach or paste a picture of handwritten or typed math and click <b>To LaTeX</b>. It lands in the message box as editable LaTeX with a live preview.</li>
      <li><b>Full-screen editor:</b> the expand button (or <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd>) shows your LaTeX and the result side by side. Sending shrinks it back.</li>
      <li><b>Symbol picker:</b> the <b>Σ</b> button (or <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>). Search by name (lambda), meaning (for all) or shape (squiggly line, sideways 8, upside down A). Templates have empty slots: press <kbd>Tab</kbd> to jump to the next one.</li>
      <li><b>Plugins:</b> <b>Connectors &amp; plugins</b> in the sidebar. Plugins add AI tools and <code>/commands</code> (try <code>/calc 2^10</code> or <code>/weather Paris</code>) and run in a sandbox. Build your own with <b>Build a plugin with AI</b>.</li>
      <li><b>Comparing models:</b> the model menu shows each model's benchmark scores relative to the one you're using.</li></ul>` },
  { title: 'Any model, now and later', body: `
    <ul class="g-list">
      <li><b>Download a model:</b> <code>ollama pull qwen3:8b</code>, or click Download in LM Studio. Then choose <b>Refresh models</b> in the model menu. Intern finds it automatically, and if it can use tools, it works in agent mode too.</li>
      <li><b>Your own fine-tuned or custom models:</b> export a GGUF file, then either load it in LM Studio, or run <code>ollama create my-model -f Modelfile</code> (with <code>FROM ./my-model.gguf</code>). It shows up like any other model.</li>
      <li>Intern gives agent-capable Ollama models a bigger memory window (32K tokens) automatically, with no extra disk space.</li></ul>` },
  { title: 'Private, free for noncommercial use', body: `
    <ul class="g-list"><li><b>Memory:</b> save facts about yourself in the <b>Memory</b> window (sidebar), or start a message with <code>remember:</code>. Intern keeps them in mind in every chat.</li><li>Your chats are plain <code>.json</code> files in Intern's <b>chats</b> folder (the folder button in the sidebar). Nothing is uploaded.</li>
    <li>Intern is <b>free for personal, educational and other noncommercial use</b> (PolyForm Noncommercial 1.0.0). Commercial use needs a license: <a href="mailto:thepotentialdropout@gmail.com">thepotentialdropout@gmail.com</a>.</li></ul>
    <a class="support big" href="${LINKS.patreon}" target="_blank" rel="noopener"><span class="heart">&#9829;</span><span><b>Support Intern on Patreon</b><small>It's free and independently made. Support keeps it that way and funds new features.</small></span></a>` },
];

let tourStep = 0;
function openGuide(tab) {
  $('#guide').classList.add('show');
  showGuideTab(tab || 'tour');
  localStorage.setItem('guideSeen', '1');
}
function showGuideTab(tab) {
  document.querySelectorAll('#guideTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'tour') renderTour(); else renderSetup();
}
function renderTour() {
  const s = TOUR[tourStep];
  $('#guideBody').innerHTML = `<div class="tour"><div class="tour-step">Step ${tourStep + 1} of ${TOUR.length}</div><h3>${s.title}</h3>${s.body}</div>
    <div class="guide-foot"><div class="dots-nav">${TOUR.map((_, i) => `<button class="${i === tourStep ? 'on' : ''}" data-step="${i}" aria-label="Step ${i + 1}"></button>`).join('')}</div>
    <div class="spacer"></div>${tourStep === 0 ? '<button class="btn" data-demo>See a live demo</button>' : ''}${s.try ? `<button class="btn" data-try="${s.try[0]}">${s.try[1]}</button>` : ''}
    ${tourStep > 0 ? '<button class="btn" data-nav="-1">Back</button>' : ''}${tourStep < TOUR.length - 1 ? '<button class="btn primary" data-nav="1">Next</button>' : '<button class="btn primary" data-tab="setup">Set up my computer</button>'}</div>`;
}
const okIcon = ok => ok === true ? '<span class="sdot ok">✓</span>' : ok === false ? '<span class="sdot off">!</span>' : '<span class="sdot wait"><span class="spinner"></span></span>';
const cmd = c => `<span class="cmd"><code>${esc(c)}</code><button data-copy="${esc(c)}" title="Copy">${I.copy}</button></span>`;
function renderSetup() {
  const hasOllama = state.ollama.length > 0 || (state.ollamaNames || []).length > 0, ollamaUp = state.ollamaNames !== undefined && $('#bannerSlot').textContent.indexOf('reach Ollama') < 0;
  const agentOk = Agent.status === 'ready' ? true : Agent.status === 'error' ? false : null;
  const steps = [
    { ok: ollamaUp, title: 'Install Ollama', body: `Ollama runs AI models on your computer. <a href="${LINKS.ollama}" target="_blank" rel="noopener">Download Ollama for Windows</a>, install it, and it starts on its own in the system tray.` },
    { ok: hasOllama, title: 'Download a model', body: `Open a terminal (Start → type <b>Terminal</b>) and run one of these. Pick by your computer's memory:
      <table class="g-table"><tr><th>Your RAM</th><th>Command</th><th>Good for</th></tr>
      <tr><td>8 GB</td><td>${cmd('ollama pull qwen3:4b')}</td><td>chat + agent, fast</td></tr>
      <tr><td>16 GB</td><td>${cmd('ollama pull qwen3:8b')}</td><td>chat + agent, better</td></tr>
      <tr><td>32 GB+</td><td>${cmd('ollama pull gemma4:26b')}</td><td>chat, agent, reads images and PDFs</td></tr></table>
      Browse every model at <a href="${LINKS.ollamaLib}" target="_blank" rel="noopener">ollama.com/search</a> (<a href="${LINKS.gemma4}" target="_blank" rel="noopener">gemma4</a>, <a href="${LINKS.qwen3}" target="_blank" rel="noopener">qwen3</a>…). For agent mode, pick a model tagged <b>tools</b>.` },
    { ok: agentOk, title: 'Install OpenCode (for agent mode)', body: `OpenCode is the engine that lets the model read and edit files and run commands. Install it with ${cmd('winget install Anomaly.OpenCode')} or from <a href="${LINKS.opencode}" target="_blank" rel="noopener">opencode.ai</a>. Intern starts it for you in the background and points it at your local models, so there's no account or API key to set up.` },
    { ok: state.lms.some(m => m.id !== LOYAL) ? true : null, optional: true, title: 'Optional: install LM Studio', body: `<a href="${LINKS.lmstudio}" target="_blank" rel="noopener">LM Studio</a> is another way to download and run models, with a friendly model browser. Install it, download a model in its Discover tab, and Intern turns on LM Studio's local server and lists its models automatically.` },
    { ok: !!(typeof speechModel === 'function' && speechModel()) || null, optional: true, title: 'Optional: voice (talk and listen, audiobooks)', body: `A small local speech model that understands what you say and reads answers aloud in natural voices, and powers two-host audiobooks. ${cmd('ollama pull lfm3-audio:2b')} (about 2 GB, <a href="https://ollama.com/library/lfm3-audio" target="_blank" rel="noopener">model page</a>).` },
    { ok: !!(typeof embedModel === 'function' && embedModel()) || null, optional: true, title: 'Optional: search by meaning', body: `Lets Intern find the right passages in huge files and folders, and find old chats by topic. ${cmd('ollama pull qwen3-embedding:0.6b')} (about 0.6 GB).` },
    { ok: !!(typeof ImgGen !== 'undefined' && ImgGen.status && ImgGen.status.installed) || null, optional: true, title: 'Optional: image generation', body: `Intern draws pictures with Z-Image Turbo through <a href="https://github.com/leejet/stable-diffusion.cpp/releases" target="_blank" rel="noopener">stable-diffusion.cpp</a> (works on 4 GB graphics cards). Put these in Intern's <b>imagegen</b> folder:
      <ul class="g-list"><li><b>imagegen\\bin</b>: unzip the <code>bin-win-cuda12-x64</code> and <code>cudart-sd-bin-win-cu12-x64</code> files from the latest release (NVIDIA), or <code>bin-win-vulkan-x64</code> (any graphics card)</li>
      <li><b>imagegen\\models</b>: <a href="https://huggingface.co/leejet/Z-Image-Turbo-GGUF/tree/main" target="_blank" rel="noopener">z_image_turbo-Q4_K.gguf</a>, <a href="https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/main" target="_blank" rel="noopener">Qwen3-4B-Instruct-2507-Q4_K_M.gguf</a> (rename to start with <code>qwen3-4b</code>) and <a href="https://huggingface.co/Comfy-Org/z_image_turbo/tree/main/split_files/vae" target="_blank" rel="noopener">ae.safetensors</a></li></ul>` },
    { ok: true, title: 'Microsoft Edge (already on Windows)', body: `Intern opens in an Edge app window and uses Edge to make PDFs. It comes with Windows 10/11. If it's missing, <a href="${LINKS.edge}" target="_blank" rel="noopener">download Edge</a>.` },
  ];
  $('#guideBody').innerHTML = `<div class="setup"><p class="lead">Intern needs a model runner and at least one model. Green ticks mean that part is ready on this computer.</p>
    <ol class="steps">${steps.map(s => `<li>${okIcon(s.ok)}<div><h4>${s.title}${s.optional ? ' <span class="tag">optional</span>' : ''}</h4><div>${s.body}</div></div></li>`).join('')}</ol>
    <p class="lead">When you're done, click <b>Re-check</b>. Intern also checks again every time it starts. Source code and updates: <a href="${LINKS.repo}" target="_blank" rel="noopener">github.com/the-potential-dropout/intern</a>.</p></div>
    <div class="guide-foot"><a class="support" href="${LINKS.patreon}" target="_blank" rel="noopener"><span class="heart">&#9829;</span><span><b>Support on Patreon</b></span></a><div class="spacer"></div><button class="btn" id="recheck">Re-check</button><button class="btn primary" data-close>Start using Intern</button></div>`;
  $('#recheck').onclick = async () => { $('#recheck').textContent = 'Checking…'; await loadModels(); reloadAgent(); setTimeout(renderSetup, 2500); };
}
$('#guide').addEventListener('click', e => {
  if (e.target.id === 'guide' || e.target.closest('[data-close]')) return $('#guide').classList.remove('show');
  const t = e.target.closest('[data-tab]'); if (t) return showGuideTab(t.dataset.tab);
  const n = e.target.closest('[data-nav]'); if (n) { tourStep = Math.max(0, Math.min(TOUR.length - 1, tourStep + +n.dataset.nav)); return renderTour(); }
  const d = e.target.closest('[data-step]'); if (d) { tourStep = +d.dataset.step; return renderTour(); }
  const tr = e.target.closest('[data-try]'); if (tr) { $('#guide').classList.remove('show'); if (chatMode() !== tr.dataset.try) { setMode(tr.dataset.try); refreshCaps(); } input.focus(); return; }
  if (e.target.closest('[data-demo]')) { location.hash = '#demo=agent'; location.reload(); return; }
  const c = e.target.closest('[data-copy]'); if (c) copyText(c.dataset.copy, c);
});
$('#closeGuide').onclick = () => $('#guide').classList.remove('show');
$('#guideTabs').onclick = e => { const b = e.target.closest('button'); if (b) showGuideTab(b.dataset.tab); };
