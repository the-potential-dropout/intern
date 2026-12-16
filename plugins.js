'use strict';
/* Intern plugins & connectors (host side). Contract: plugins/PLUGINS.md.
   Each enabled plugin runs in its own sandboxed iframe (no access to the page, files, chats or local APIs) and talks
   to Intern only through postMessage calls: tools for the AI, slash commands, a guarded fetch, storage and toasts. */
const Plugins = { list: [], folder: '', frames: {}, pending: {}, seq: 0 };

/* The tiny SDK each plugin gets as the global `intern` (see PLUGINS.md, "The intern API"). */
const PLUGIN_SDK = `(function(){
  var handlers = { tool: {}, command: {} }, seq = 0, pending = {};
  function rpc(method, args) { return new Promise(function (res, rej) { var id = ++seq; pending[id] = { res: res, rej: rej }; parent.postMessage({ __intern: 1, type: 'rpc', id: id, method: method, args: args }, '*'); }); }
  window.intern = {
    plugin: null,
    tool: function (name, fn) { handlers.tool[name] = fn; },
    command: function (name, fn) { handlers.command[name] = fn; },
    fetch: function (url, init) { init = init || {}; return rpc('fetch', { url: String(url), method: init.method, headers: init.headers, body: init.body }); },
    storage: { get: function (k) { return rpc('storage.get', { k: k }); }, set: function (k, v) { return rpc('storage.set', { k: k, v: v }); } },
    toast: function (m) { return rpc('toast', { m: String(m) }); },
    insert: function (t) { return rpc('insert', { t: String(t) }); }
  };
  addEventListener('message', async function (e) {
    var d = e.data; if (!d || !d.__intern) return;
    if (d.type === 'init') window.intern.plugin = d.manifest;
    if (d.type === 'rpc-result') { var p = pending[d.id]; if (p) { delete pending[d.id]; d.error ? p.rej(new Error(d.error)) : p.res(d.result); } }
    if (d.type === 'call') {
      try { var h = handlers[d.kind][d.name]; if (!h) throw new Error('This plugin has no handler for ' + d.name); var r = await h(d.args);
        parent.postMessage({ __intern: 1, type: 'call-result', id: d.id, result: r === undefined ? null : r }, '*');
      } catch (err) { parent.postMessage({ __intern: 1, type: 'call-result', id: d.id, error: String((err && err.message) || err) }, '*'); }
    }
  });
})();`;

async function loadPlugins() {
  try { const j = await api('GET', '/api/plugins'); Plugins.list = j.plugins || []; Plugins.folder = j.folder; } catch { Plugins.list = []; }
  for (const id of Object.keys(Plugins.frames)) if (!Plugins.list.some(p => p.id === id && p.enabled)) stopPlugin(id);
  for (const p of Plugins.list) if (p.enabled && !Plugins.frames[p.id]) await startPlugin(p);
  schedulePanel();
}
async function startPlugin(p) {
  try {
    const code = await (await fetch('/api/plugins/code?id=' + encodeURIComponent(p.id), { headers: H })).text();
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts'); f.className = 'plugin-frame'; f.title = 'Plugin: ' + p.manifest.name;
    f.srcdoc = `<!doctype html><meta charset="utf-8"><script>${PLUGIN_SDK}<\/script><script>${code.replace(/<\/script/gi, '<\\/script')}\n<\/script>`;
    document.body.appendChild(f);
    await new Promise(r => { f.onload = r; setTimeout(r, 3000); });
    f.contentWindow.postMessage({ __intern: 1, type: 'init', manifest: p.manifest }, '*');
    Plugins.frames[p.id] = { frame: f, plugin: p };
  } catch (e) { toast(`Plugin ${p.id} failed to start: ${e.message}`, 5000); }
}
function stopPlugin(id) { const x = Plugins.frames[id]; if (x) x.frame.remove(); delete Plugins.frames[id]; }
function callPlugin(id, kind, name, args) {
  const x = Plugins.frames[id]; if (!x) return Promise.reject(new Error('plugin not running'));
  const callId = ++Plugins.seq;
  return new Promise((res, rej) => {
    Plugins.pending[callId] = { res, rej, id };
    x.frame.contentWindow.postMessage({ __intern: 1, type: 'call', id: callId, kind, name, args }, '*');
    setTimeout(() => { if (Plugins.pending[callId]) { delete Plugins.pending[callId]; rej(new Error('the plugin took longer than 60 seconds')); } }, 60000);
  });
}
/* Messages from plugin sandboxes: identify the plugin by its frame, never by what the message claims. */
addEventListener('message', async e => {
  const d = e.data; if (!d || !d.__intern) return;
  const entry = Object.values(Plugins.frames).find(x => x.frame.contentWindow === e.source); if (!entry) return;
  const id = entry.plugin.id, reply = (result, error) => e.source.postMessage({ __intern: 1, type: 'rpc-result', id: d.id, result, error }, '*');
  if (d.type === 'call-result') { const p = Plugins.pending[d.id]; if (p && p.id === id) { delete Plugins.pending[d.id]; d.error ? p.rej(new Error(d.error)) : p.res(d.result); } return; }
  if (d.type !== 'rpc') return;
  const a = d.args || {};
  try {
    if (d.method === 'fetch') {
      const r = await fetch('/api/plugins/fetch?id=' + encodeURIComponent(id), { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify(a) });
      const j = await r.json();
      if (!r.ok) return reply(null, j.error || 'request blocked');
      let json = null; try { json = JSON.parse(j.text); } catch {}
      return reply({ ok: j.status >= 200 && j.status < 300, status: j.status, text: j.text, json });
    }
    if (d.method === 'storage.get') { const v = localStorage.getItem(`plugin:${id}:${a.k}`); return reply(v == null ? null : JSON.parse(v)); }
    if (d.method === 'storage.set') { localStorage.setItem(`plugin:${id}:${a.k}`, JSON.stringify(a.v === undefined ? null : a.v)); return reply(true); }
    if (d.method === 'toast') { toast(`${entry.plugin.manifest.name}: ${String(a.m).slice(0, 200)}`); return reply(true); }
    if (d.method === 'insert') { input.value += (input.value && !input.value.endsWith(' ') ? ' ' : '') + String(a.t); autoGrow(); updateChrome(); return reply(true); }
    reply(null, 'unknown method ' + d.method);
  } catch (err) { reply(null, err.message); }
});

/* ---------- tools for the AI ---------- */
const toolKey = (pid, name) => `${pid.replace(/-/g, '_')}__${name}`;
function pluginToolDefs() {
  const out = [];
  for (const { plugin: p } of Object.values(Plugins.frames))
    for (const t of p.manifest.tools || []) out.push({ type: 'function', function: { name: toolKey(p.id, t.name), description: `[${p.manifest.name} plugin] ${t.description || ''}`, parameters: t.parameters || { type: 'object', properties: {} } } });
  return out;
}
function findPluginTool(fullName) {
  for (const { plugin: p } of Object.values(Plugins.frames)) for (const t of p.manifest.tools || []) if (toolKey(p.id, t.name) === fullName) return { p, t };
  return null;
}
async function runPluginTool(fullName, args, msg) {
  const hit = findPluginTool(fullName); if (!hit) return 'Unknown tool.';
  msg.web = msg.web || [];
  const step = { kind: 'plugin', q: `${hit.p.manifest.name}: ${hit.t.name}`, sources: [] }; msg.web.push(step);
  try { const r = await callPlugin(hit.p.id, 'tool', hit.t.name, args || {}); const text = typeof r === 'string' ? r : JSON.stringify(r); step.result = text.slice(0, 2000); return text.slice(0, 12000); }
  catch (e) { step.failed = true; step.result = e.message; return `The ${hit.p.manifest.name} plugin failed: ${e.message}`; }
}

/* ---------- slash commands ---------- */
const BUILTIN_COMMANDS = [
  { name: 'remember', usage: '/remember <fact>', description: 'Save something to Memory', plugin: 'Intern' },
  { name: 'image', usage: '/image <description>', description: 'Create a picture', plugin: 'Intern' },
  { name: 'audiobook', usage: '/audiobook <topic>', description: 'Make a two-host audiobook', plugin: 'Intern' },
  { name: 'web', usage: '/web on|off', description: 'Turn web access on or off', plugin: 'Intern' },
];
function allCommands() {
  return [...BUILTIN_COMMANDS, ...Object.values(Plugins.frames).flatMap(({ plugin: p }) => (p.manifest.commands || []).map(c => ({ ...c, plugin: p.manifest.name, pid: p.id })))];
}
function updateSlashMenu() {
  const m = input.value.match(/^\/([\w-]*)$/), box = $('#slashMenu');
  if (!m || chatMode() === 'agent') { box.hidden = true; return; }
  const list = allCommands().filter(c => c.name.startsWith(m[1].toLowerCase()));
  box.hidden = !list.length;
  box.innerHTML = list.map((c, i) => `<button class="item${i === 0 ? ' sel' : ''}" data-cmd="${esc(c.name)}"><span class="cmdname">/${esc(c.name)}</span><span class="grow meta">${esc(c.description || '')}</span><span class="tag">${esc(c.plugin)}</span></button>`).join('');
}
input.addEventListener('input', updateSlashMenu);
input.addEventListener('keydown', e => {
  const box = $('#slashMenu'); if (box.hidden) return;
  if (e.key === 'Tab' || (e.key === 'Enter' && /^\/[\w-]*$/.test(input.value))) { e.preventDefault(); e.stopImmediatePropagation(); const sel = box.querySelector('.sel'); if (sel) { input.value = '/' + sel.dataset.cmd + ' '; box.hidden = true; } }
  if (e.key === 'Escape') box.hidden = true;
}, true);
$('#slashMenu').onclick = e => { const b = e.target.closest('[data-cmd]'); if (b) { input.value = '/' + b.dataset.cmd + ' '; $('#slashMenu').hidden = true; input.focus(); } };
const _sendForPlugins = send;
send = async function () {
  const m = input.value.trim().match(/^\/([\w-]+)\s*([\s\S]*)$/);
  if (!m || state.streaming || chatMode() === 'agent') return _sendForPlugins.apply(this, arguments);
  const name = m[1].toLowerCase(), args = m[2].trim();
  if (name === 'remember') return _sendForPlugins.apply(this, arguments);
  if (name === 'image' && args) { input.value = ''; autoGrow(); let chat = current(); if (!chat) { newChat(); chat = current(); } return sendImage(chat, args); }
  if (name === 'audiobook') { input.value = ''; autoGrow(); return openAudiobook(args); }
  if (name === 'web') { settings.web = !/off|no|0/i.test(args); saveSettings(); updateWebButton(); input.value = ''; autoGrow(); return toast(settings.web ? 'Web access on' : 'Web access off'); }
  const cmd = allCommands().find(c => c.name === name && c.pid);
  if (!cmd) return _sendForPlugins.apply(this, arguments);
  input.value = ''; autoGrow(); $('#slashMenu').hidden = true;
  let chat = current(); if (!chat) { newChat(); chat = current(); }
  const user = { role: 'user', content: `/${name} ${args}`.trim() };
  const reply = { role: 'assistant', content: '', modelName: `${cmd.plugin} plugin`, started: Date.now(), progress: `Running /${name}…` };
  if (!chat.messages.length) chat.title = `/${name} ${args}`.slice(0, 48);
  chat.messages.push(user, reply); chat.updated = Date.now();
  state.streaming = { chatId: chat.id, msg: reply, ctrl: new AbortController() }; renderSidebar(); renderThread();
  try {
    const r = await callPlugin(cmd.pid, 'command', name, args);
    if (r && r.prompt) { chat.messages.pop(); chat.messages.pop(); state.runs.delete(chat.id); input.value = String(r.prompt); renderThread(); return _sendForPlugins.apply(this, arguments); }
    reply.content = r && r.reply != null ? String(r.reply) : typeof r === 'string' ? r : '```json\n' + JSON.stringify(r, null, 2) + '\n```';
  } catch (e) { reply.error = `/${name} failed: ${e.message}`; }
  reply.progress = ''; state.runs.delete(chat.id); await Store.put(chat); repaint(chat, reply); renderSidebar(); updateChrome();
};

/* ---------- Connectors & plugins page ---------- */
let connTab = 'plugins';
async function openConnectors(tab) {
  if (tab) connTab = tab;
  $('#connBox').classList.add('show'); await loadPlugins(); renderConnectors();
}
async function renderConnectors() {
  document.querySelectorAll('#connTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === connTab));
  const body = $('#connBody');
  if (connTab === 'plugins') {
    body.innerHTML = `<p class="lead">Plugins give the AI new tools and add <code>/commands</code>. Each one runs in a sandbox: it can't see your files or chats, and it can only reach the websites it lists.</p>
      <div class="conn-actions"><button class="btn primary" id="pgBuild">${I.spark}<span>Build a plugin with AI</span></button><button class="btn" id="pgGuide">${I.file}<span>Plugin guide (PLUGINS.md)</span></button><button class="btn" id="pgFolder">${I.folder}<span>Open plugins folder</span></button><button class="btn" id="pgReload">${I.retry}<span>Reload</span></button></div>
      ${Plugins.list.length ? Plugins.list.map(p => {
        const m = p.manifest || {}, net = ((m.permissions || {}).network || []), errs = p.errors || [];
        return `<div class="pcard ${p.enabled ? 'on' : ''}"><div class="ptop"><div><div class="mname">${esc(m.name || p.id)} <span class="mby">v${esc(m.version || '?')}${m.author ? ' · ' + esc(m.author) : ''}</span></div><div class="msub">${esc(m.description || '')}</div></div>
          <label class="switch" title="${p.enabled ? 'On' : 'Off'}"><input type="checkbox" data-plugin="${esc(p.id)}" ${p.enabled ? 'checked' : ''} ${errs.length ? 'disabled' : ''}><span></span></label></div>
          <div class="mspecs">${(m.tools || []).map(t => `<span>AI tool: ${esc(t.name)}</span>`).join('')}${(m.commands || []).map(c => `<span>/${esc(c.name)}</span>`).join('')}<span class="${net.length ? 'warnp' : ''}">${net.length ? 'Internet: ' + net.map(esc).join(', ') : 'No internet access'}</span></div>
          ${errs.length ? `<div class="err">${errs.map(esc).join('<br>')}</div>` : ''}<button class="mini" data-open-plugin="${esc(p.id)}" title="Open folder">${I.folder}</button></div>`;
      }).join('') : '<div class="pempty">No plugins yet. Build one with AI, or copy a plugin folder into the plugins folder.</div>'}`;
    $('#pgBuild').onclick = buildPluginWithAI;
    $('#pgGuide').onclick = showPluginGuide;
    $('#pgFolder').onclick = () => api('POST', '/api/plugins/open').catch(() => {});
    $('#pgReload').onclick = async () => { Object.keys(Plugins.frames).forEach(stopPlugin); await loadPlugins(); renderConnectors(); toast('Plugins reloaded'); };
  } else if (connTab === 'mcp') {
    let mcp = {}; try { mcp = await api('GET', '/api/connectors'); } catch {}
    const status = {}; (Agent.mcp || []).forEach(s => status[s.name || s.id] = s.status || s.state || '');
    body.innerHTML = `<p class="lead">Connectors give the <b>agent</b> extra tools through the Model Context Protocol (MCP): databases, GitHub, browsers, design tools and thousands more. Find servers in the <a href="https://github.com/modelcontextprotocol/servers" target="_blank" rel="noopener">MCP servers list</a>.</p>
      ${Object.keys(mcp).length ? Object.entries(mcp).map(([n, c]) => `<div class="pcard on"><div class="ptop"><div><div class="mname">${esc(n)} <span class="mby">${c.type === 'remote' ? 'remote' : 'local'}${status[n] ? ' · ' + esc(status[n]) : ''}</span></div><code class="mid">${esc(c.type === 'remote' ? c.url : (c.command || []).join(' '))}</code></div><button class="btn small danger" data-rm-mcp="${esc(n)}">Remove</button></div></div>`).join('') : '<div class="pempty">No connectors yet.</div>'}
      <div class="pcard"><div class="mname">Add a connector</div>
        <div class="mcp-form"><input id="mcpName" placeholder="Name, e.g. github"><select id="mcpType"><option value="local">Runs on this computer (command)</option><option value="remote">Remote server (URL)</option></select>
        <input id="mcpCmd" placeholder="Command, e.g. npx -y @modelcontextprotocol/server-filesystem C:\\Projects"><input id="mcpUrl" placeholder="https://example.com/mcp" hidden>
        <textarea id="mcpEnv" placeholder="Optional settings, one per line: KEY=value (environment variables, or headers for remote servers)"></textarea>
        <button class="btn primary" id="mcpAdd">Add connector</button></div>
        <div class="help">The agent engine restarts to load it (a few seconds). Connectors run with your permissions, so only add ones you trust. The agent still asks before acting, per its permission mode.</div></div>`;
    $('#mcpType').onchange = e => { $('#mcpCmd').hidden = e.target.value !== 'local'; $('#mcpUrl').hidden = e.target.value !== 'remote'; };
    $('#mcpAdd').onclick = async () => {
      const name = $('#mcpName').value.trim(), type = $('#mcpType').value, kv = Object.fromEntries($('#mcpEnv').value.split('\n').map(l => l.split('=')).filter(x => x[0] && x.length > 1).map(([k, ...v]) => [k.trim(), v.join('=').trim()]));
      const config = type === 'local' ? { type, command: ($('#mcpCmd').value.match(/"[^"]*"|\S+/g) || []).map(s => s.replace(/^"|"$/g, '')), ...(Object.keys(kv).length ? { environment: kv } : {}) } : { type, url: $('#mcpUrl').value.trim(), ...(Object.keys(kv).length ? { headers: kv } : {}) };
      if (!name || (type === 'local' ? !config.command.length : !config.url)) return toast('Give the connector a name and a command or URL');
      try { await api('POST', '/api/connectors', { name, config }); toast(`Connector ${name} added. Restarting the agent engine…`); reloadAgentSoon(); renderConnectors(); } catch (e) { toast(e.message); }
    };
    body.querySelectorAll('[data-rm-mcp]').forEach(b => b.onclick = async () => { if (!confirm(`Remove the ${b.dataset.rmMcp} connector?`)) return; await api('POST', '/api/connectors', { name: b.dataset.rmMcp, remove: true }); reloadAgentSoon(); renderConnectors(); });
  } else {
    const rows = [['Ollama', state.ollama.length > 0, `${state.ollama.length} models`], ['LM Studio', state.lms.some(m => m.id !== LOYAL), state.lms.filter(m => m.id !== LOYAL).length ? state.lms.filter(m => m.id !== LOYAL).length + ' models' : 'not running'], ['OpenCode agent engine', Agent.status === 'ready', Agent.status], ['Web search', Agent.status === 'ready', 'through OpenCode'], ['Image engine', !!(ImgGen.status && ImgGen.status.installed), ImgGen.status && ImgGen.status.installed ? 'Z-Image Turbo' : 'not installed'], ['Voice', !!speechModel(), speechModel() ? 'lfm3-audio' : 'not installed'], ['Search by meaning', !!embedModel(), embedModel() || 'not installed'], ['Phone upload', true, 'QR code, your Wi‑Fi'], ['Windows PDF + text recognition', true, 'built in']];
    body.innerHTML = `<p class="lead">What Intern is connected to right now.</p><ul class="plist conn">${rows.map(([n, ok, t]) => `<li><span class="cdot ${ok ? 'ok' : 'off'}"></span><span class="grow">${n}</span><span class="tag">${esc(String(t))}</span></li>`).join('')}</ul><p class="help">Missing something? See <a href="#" id="connModels">Models</a> to download it.</p>`;
    $('#connModels').onclick = e => { e.preventDefault(); $('#connBox').classList.remove('show'); openModels(); };
  }
}
function reloadAgentSoon() { Agent.status = 'starting'; setTimeout(pollAgent, 1500); }
$('#connBody').addEventListener('change', async e => {
  const t = e.target.closest('[data-plugin]'); if (!t) return;
  const p = Plugins.list.find(x => x.id === t.dataset.plugin), m = p.manifest || {}, net = (m.permissions || {}).network || [];
  if (t.checked && !confirm(`Turn on the ${m.name} plugin?\n\nIt will be able to:\n• give the AI these tools: ${(m.tools || []).map(x => x.name).join(', ') || 'none'}\n• add commands: ${(m.commands || []).map(x => '/' + x.name).join(', ') || 'none'}\n• reach the internet: ${net.length ? net.join(', ') : 'no'}\n\nIt can't read your files or chats.`)) { t.checked = false; return; }
  await api('POST', `/api/plugins/enable?id=${encodeURIComponent(p.id)}&on=${t.checked ? 1 : 0}`);
  await loadPlugins(); renderConnectors(); toast(`${m.name} ${t.checked ? 'on' : 'off'}`);
});
$('#connBody').addEventListener('click', e => { const b = e.target.closest('[data-open-plugin]'); if (b) api('POST', '/api/plugins/open?id=' + encodeURIComponent(b.dataset.openPlugin)).catch(() => {}); });
async function showPluginGuide() {
  const text = await (await fetch('/plugins/PLUGINS.md')).text();
  $('#connBody').innerHTML = `<button class="btn small" id="pgBack">← Back</button><div class="md guide-md">${md(text)}</div>`;
  $('#pgBack').onclick = () => renderConnectors();
}
function buildPluginWithAI() {
  $('#connBox').classList.remove('show');
  setMode('agent'); refreshCaps();
  const chat = current(); chat.dir = Plugins.folder; chat.permMode = 'edits';
  input.value = 'Read PLUGINS.md in this folder carefully, then create a new Intern plugin in a new subfolder here that: <describe what you want the plugin to do>. Follow the contract exactly (plugin.json + main.js), keep it small and readable, and finish by telling me what it does and that I can switch it on in Connectors & plugins.';
  autoGrow(); updateChrome(); input.focus();
  const s = input.value.indexOf('<describe'), e = input.value.indexOf('>', s) + 1; input.setSelectionRange(s, e);
  toast('Describe your plugin in the highlighted part, then send. The agent works in the plugins folder.', 6000);
}
$('#connTabs').onclick = e => { const b = e.target.closest('button'); if (b) { connTab = b.dataset.tab; renderConnectors(); } };
$('#openConn').onclick = () => openConnectors();
$('#closeConn').onclick = () => $('#connBox').classList.remove('show');
$('#connBox').onclick = e => { if (e.target.id === 'connBox') $('#connBox').classList.remove('show'); };
I.plug = S('<path d="M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0Z"/><path d="M12 17v4"/>');
window.addEventListener('DOMContentLoaded', () => { $('#openConn').innerHTML = `${I.plug}<span>Connectors &amp; plugins</span>`; $('#closeConn').innerHTML = I.x; setTimeout(loadPlugins, 1500); });
