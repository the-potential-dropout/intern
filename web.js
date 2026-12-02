'use strict';
/* Intern web access in chat mode: the model decides when to search the web or read a page (tool calls),
   then answers with numbered, clickable sources. Searches go through OpenCode's search providers. */
const WEB_TOOLS = [
  { type: 'function', function: { name: 'web_search', description: 'Search the internet. Use it for current events, recent releases, prices, facts you are unsure of, documentation, or whenever the user asks you to look something up. Returns numbered sources with page text.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'A focused search query' } }, required: ['query'] } } },
  { type: 'function', function: { name: 'read_web_page', description: 'Read the full text of a web page, for example a link the user gave or a promising search result.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'The full http(s) address' } }, required: ['url'] } } },
];
const WEB_PROMPT = `You can use the internet: call web_search to look things up and read_web_page to read a page. Search when the question needs current or specific facts, or when the user asks; otherwise answer directly. After searching, cite sources inline as [1], [2] using the numbers in the tool results, and never invent sources.`;
const webOn = () => settings.web !== false && Agent.status === 'ready';
const PROVIDERS = ['exa', 'parallel', 'tavily', 'firecrawl', 'tinyfish'];

function addSource(msg, url, title) {
  msg.sources = msg.sources || [];
  let s = msg.sources.find(x => x.url === url);
  if (!s) { s = { n: msg.sources.length + 1, url, title: (title || url).slice(0, 160) }; msg.sources.push(s); }
  return s.n;
}
async function runWebTool(name, args, msg, signal) {
  msg.web = msg.web || [];
  if (name === 'web_search') {
    const q = String(args.query || '').trim(); if (!q) return 'Empty query.';
    const step = { kind: 'search', q, sources: [] }; msg.web.push(step);
    const start = Math.floor(Math.random() * PROVIDERS.length);
    for (let k = 0; k < PROVIDERS.length; k++) {
      if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const providerID = PROVIDERS[(start + k) % PROVIDERS.length];
      try {
        const r = await api('POST', '/oc/websearch', { query: q, providerID });
        const results = ((r.data || r).results || []).slice(0, 5);
        if (!results.length) continue;
        step.sources = results.map(x => addSource(msg, x.url, x.title));
        return results.map((x, i) => `[${step.sources[i]}] ${x.title}\n${x.url}\n${String(x.content || '').replace(/\s+/g, ' ').slice(0, 1400)}`).join('\n\n');
      } catch (e) { step.note = e.message; }
    }
    step.failed = true;
    return 'The web search failed (the search services did not answer). Tell the user you could not search right now.';
  }
  if (name === 'read_web_page') {
    const url = String(args.url || '').trim();
    const step = { kind: 'read', url, sources: [] }; msg.web.push(step);
    try {
      const j = await api('GET', '/api/web/fetch?url=' + encodeURIComponent(url));
      const n = addSource(msg, j.url, j.title); step.sources = [n]; step.title = j.title;
      return `[${n}] ${j.title}\n${j.url}\n${String(j.text || '').slice(0, 9000)}`;
    } catch (e) { step.failed = true; return 'Could not read that page: ' + e.message; }
  }
  return 'Unknown tool.';
}
function renderWebSteps(m) {
  if (!m.web || !m.web.length) return '';
  const src = n => (m.sources || []).find(s => s.n === n);
  return m.web.map(st => {
    if (st.kind === 'plugin') return `<details class="websteps"${st.failed ? ' open' : ''}><summary>${I.plug}<span>Used ${esc(st.q)}</span><span class="spacer"></span><span class="count">${st.failed ? 'failed' : 'done'}</span>${I.chev}</summary>${st.result ? `<pre class="plugin-result">${esc(st.result)}</pre>` : ''}</details>`;
    const label = st.kind === 'search' ? `Searched the web for “${esc(st.q)}”` : `Read ${esc(st.title || st.url)}`;
    const list = st.sources.map(n => { const s = src(n); return s ? `<li><a href="${esc(s.url)}" target="_blank" rel="noopener"><span class="num">${n}</span>${esc(s.title)}<span class="host">${esc(hostOf(s.url))}</span></a></li>` : ''; }).join('');
    return `<details class="websteps"${st.failed ? ' open' : ''}><summary>${I.globe}<span>${label}</span><span class="spacer"></span><span class="count">${st.failed ? 'failed' : st.sources.length + ' source' + (st.sources.length === 1 ? '' : 's')}</span>${I.chev}</summary>${list ? `<ol class="srcs">${list}</ol>` : ''}</details>`;
  }).join('');
}
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
/* Turn [1] style citations into links to the sources. */
function linkCitations(html, m) {
  if (!m.sources || !m.sources.length) return html;
  // If the model didn't cite with [n], list the sources it actually used under the answer.
  if (!/\[\d{1,2}\]/.test(m.content || '') && !(state.streaming && state.streaming.msg === m)) {
    const used = [...new Set((m.web || []).filter(s => !s.failed).flatMap(s => s.kind === 'read' ? s.sources : s.sources.slice(0, 3)))];
    const list = used.map(n => m.sources.find(s => s.n === n)).filter(Boolean);
    if (list.length) html += `<div class="src-footer"><span>Sources</span>${list.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.title)}">${esc(hostOf(s.url))}</a>`).join('')}</div>`;
    return html;
  }
  return html.replace(/\[(\d{1,2})\](?![(\w])/g, (all, n) => { const s = m.sources.find(x => x.n === +n); return s ? `<a class="cite" href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.title)}">${n}</a>` : all; });
}

/* wiring */
I.globe = S('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>');
function updateWebButton() {
  const b = $('#webBtn'); if (!b) return;
  const on = settings.web !== false;
  b.classList.toggle('on', on); b.innerHTML = `${I.globe}<span>${on ? 'Web' : ''}</span>`;
  b.title = on ? 'Web access on: the AI can search the internet and read pages when it helps (with sources). Click to turn off.' : 'Web access off: answers come only from the model and your files. Click to allow web search.';
  b.hidden = chatMode() === 'agent';
}
$('#webBtn').onclick = () => { settings.web = settings.web === false; saveSettings(); updateWebButton(); toast(settings.web !== false ? 'Web access on: the AI can search the internet when it helps' : 'Web access off'); };
window.addEventListener('DOMContentLoaded', updateWebButton);
