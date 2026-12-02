'use strict';
/* Intern demo mode: open http://localhost:47821/#demo (or #demo=agent, chat, visuals, math, editor, modelmenu, models, plugins, guide, setup).
   Loads made-up example sessions so you can see everything Intern does. Nothing is saved. */
const DEMO = (location.hash.match(/#demo(?:=(\w+))?/) || [])[0] ? (location.hash.match(/#demo=(\w+)/) || [, 'agent'])[1] : null;

function demoChats() {
  const now = Date.now(), min = 60000, day = 864e5;
  const csv = 'month,revenue,costs,profit\nJuly,131200,88400,42800\nAugust,139800,90100,49700\nSeptember,141300,92700,48600';
  const chatDemo = {
    id: 'demochat', mode: 'chat', title: 'Q3 report: totals and spreadsheet', created: now - 40 * min, updated: now - 30 * min,
    messages: [
      { role: 'user', content: 'Summarize this report and give me the monthly numbers as a spreadsheet with a profit column.', docs: [{ name: 'lakeside-bakery-annual-report.pdf', pages: 48, condensed: 4 }] },
      { role: 'assistant', modelName: 'gemma4:26b', stats: { tps: 11.6 }, thinking: 'The notes cover all 48 pages. Revenue by month is in the Q3 table on page 12…', thinkSecs: 9,
        content: `**Lakeside Bakery: Q3 2026 in brief**\n\n- Revenue grew **18%** to **$412,300**. The new sourdough line was the best seller (p. 12).\n- Costs rose more slowly (+6%), mostly because flour prices went up 9% (p. 21).\n- Plan: open a second shop in Westport in Q1 2027 (p. 37).\n\n| Month | Revenue | Costs | Profit |\n|---|---:|---:|---:|\n| July | 131,200 | 88,400 | 42,800 |\n| August | 139,800 | 90,100 | 49,700 |\n| September | 141,300 | 92,700 | 48,600 |\n\nHere's the spreadsheet:\n\n\`\`\`csv filename=q3-monthly.csv\n${csv}\n\`\`\`` },
    ] };
  const agentMsg = { role: 'assistant', agent: true, model: 'ollama/gemma4-agent:26b', modelName: 'gemma4:26b', started: now - 74000, status: 'running', activity: 'Run npm test', parts: [
    { kind: 'reasoning', key: 'r1', text: 'The date shows a day early for users west of UTC. `formatDate` builds a Date from an ISO string without a time, which JavaScript treats as UTC midnight…' },
    { kind: 'tool', id: 't1', name: 'todowrite', status: 'done', input: { todos: [
      { content: 'Find where recipe dates are formatted', status: 'completed' }, { content: 'Fix the time zone bug in formatDate', status: 'completed' },
      { content: 'Add a test for dates near midnight', status: 'completed' }, { content: 'Run the test suite', status: 'in_progress' } ] } },
    { kind: 'tool', id: 't2', name: 'task', status: 'done', input: { description: 'Find every place dates are parsed', subagent_type: 'explore' }, output: 'Found 3 call sites: src/date.js, src/recipe-card.js, src/feed.js' },
    { kind: 'tool', id: 't3', name: 'read', status: 'done', input: { filePath: 'C:\\Projects\\recipe-site\\src\\date.js' }, output: 'export function formatDate(iso) {\n  return new Date(iso).toLocaleDateString();\n}' },
    { kind: 'tool', id: 't4', name: 'edit', status: 'done', input: { filePath: 'C:\\Projects\\recipe-site\\src\\date.js', oldString: '  return new Date(iso).toLocaleDateString();', newString: '  const [y, m, d] = iso.split("-").map(Number);\n  return new Date(y, m - 1, d).toLocaleDateString();' }, output: 'Edited src/date.js' },
    { kind: 'tool', id: 't5', name: 'write', status: 'done', input: { filePath: 'C:\\Projects\\recipe-site\\test\\date.test.js', content: 'import { formatDate } from "../src/date.js";\n\ntest("keeps the calendar day", () => {\n  expect(formatDate("2026-03-01")).toContain("1");\n});' }, output: 'Created test/date.test.js' },
    { kind: 'text', key: 'x1', text: 'Fixed: `formatDate` now reads the date as a local calendar day, so it no longer shifts a day back. I added a test for it.' },
    { kind: 'permission', id: 'p1', action: 'bash', resources: ['npm test'], status: 'pending' },
  ] };
  const agentDemo = {
    id: 'demoagent', mode: 'agent', title: 'Fix the recipe date bug', dir: 'C:\\Projects\\recipe-site', permMode: 'ask', sessionId: 'demo',
    created: now - 3 * min, updated: now, ctxUsed: 14600,
    plan: agentMsg.parts[1].input.todos,
    outputs: [{ path: 'C:\\Projects\\recipe-site\\test\\date.test.js', action: 'Created', at: now }, { path: 'C:\\Projects\\recipe-site\\src\\date.js', action: 'Edited', at: now }],
    messages: [{ role: 'user', content: 'Recipe pages show the publish date one day early for some readers. Find the bug, fix it, and add a test.' }, agentMsg] };
  const filler = [
    ['Draft a landing page for the bakery as HTML', 'chat', now - 2 * day], ['Explain how this repo is organized', 'agent', now - 3 * day],
    ['Logo ideas as SVG', 'chat', now - 5 * day], ['Read lease-agreement.pdf: what are the key dates?', 'chat', now - 9 * day],
    ['Refactor the checkout module', 'agent', now - 12 * day],
  ].map(([title, mode, t], i) => ({ id: 'demof' + i, mode, title, created: t, updated: t, messages: [{ role: 'user', content: title }] }));
  const F = '```';
  const visDemo = { id: 'demovis', mode: 'chat', title: 'Sales dashboard with charts', created: now - 20 * min, updated: now - 19 * min, messages: [
    { role: 'user', content: 'Show our Q3 sales funnel and channel mix, and build me a little discount calculator app.' },
    { role: 'assistant', modelName: 'gemma4:26b', stats: { tps: 12.1 }, content: [
      'Here is the funnel and where the money came from:',
      F + 'chart', JSON.stringify({ type: 'funnel', title: 'Q3 sales funnel', labels: ['Website visitors', 'Signed up', 'Started a trial', 'Became customers'], values: [12000, 3400, 1100, 420] }), F,
      F + 'chart', JSON.stringify({ type: 'sankey', title: 'Revenue by channel ($K)', links: [{ source: 'Online', target: 'Bread', value: 120 }, { source: 'Online', target: 'Pastries', value: 60 }, { source: 'Shop', target: 'Bread', value: 140 }, { source: 'Shop', target: 'Coffee', value: 92 }] }), F,
      'And the calculator, running right here (switch to **Code** to see it):',
      F + 'html filename=discount-calculator.html', '<!doctype html><html><body style="font-family:Segoe UI,system-ui;margin:0;padding:22px;background:#f7f5f0;color:#222"><h2 style="margin:0 0 14px">Discount calculator</h2><label>Price $ <input id=p type=number value=48 style="width:90px;padding:6px"></label> <label style="margin-left:14px">Discount % <input id=d type=range min=0 max=60 value=15></label> <b id=dv>15%</b><p style="font-size:26px;margin:16px 0 0">You pay <b id=o style="color:#2f7a68"></b></p><script>function u(){dv.textContent=d.value+"%";o.textContent="$"+(p.value*(1-d.value/100)).toFixed(2)}p.oninput=d.oninput=u;u()</script></body></html>', F,
    ].join('\n') }] };
  const mathDemo = { id: 'demomath', mode: 'chat', title: 'Beam bending, explained', created: now - 60 * min, updated: now - 58 * min, messages: [
    { role: 'user', content: 'How much does a simply supported beam bend under a uniform load?' },
    { role: 'assistant', modelName: 'Auto → gemma4:26b', route: 'a complex request, so the strongest model', perf: { ttft: 2.4, load: 0, loaded: false, promptTok: 1830, prefillTps: 210, genTok: 412, tps: 12.3, total: 36.1 },
      content: String.raw`For a simply supported beam of length $L$ under a uniform load $w$, the maximum deflection happens at midspan:

$$\delta_{max} = \frac{5 w L^4}{384 E I}$$

where $E$ is Young's modulus and $I$ is the second moment of area. For a rectangular section $b \times h$:

$$I = \frac{b h^3}{12}$$

The bending moment along the beam is $M(x) = \frac{w x}{2}(L - x)$, peaking at $M_{max} = \frac{w L^2}{8}$, so the largest stress is

$$\sigma_{max} = \frac{M_{max}\, c}{I}, \qquad c = \frac{h}{2}$$

| Quantity | Formula |
|---|---|
| Max deflection | $\frac{5wL^4}{384EI}$ |
| Max moment | $\frac{wL^2}{8}$ |
| Support reactions | $\frac{wL}{2}$ |

Click any formula to copy its LaTeX.` }] };
  return [agentDemo, chatDemo, visDemo, mathDemo, ...filler];
}

if (DEMO) {
  Store.put = Store.del = Store.clear = async () => {};
  Store.all = async () => demoChats();
  localStorage.setItem('guideSeen', '1');
  const m = location.hash.match(/theme=(\w+)/); if (m) { settings.theme = m[1]; }
  window.addEventListener('DOMContentLoaded', () => setTimeout(async () => {
    setSidebar(true); setPanel(true);
    Agent.status = 'ready';
    if (!(Agent.models || []).length) Agent.models = [{ providerID: 'ollama', id: 'gemma4-agent:26b', name: 'gemma4:26b', source: 'Ollama', vision: true }];
    Agent.bg = { loaded: [{ name: 'gemma4-agent:26b', size: 19.2e9, size_vram: 3.1e9 }] };
    Agent.mcp = [{ name: 'github', status: 'connected' }, { name: 'playwright', status: 'connected' }];
    Agent.mcpAt = Date.now();
    const pick = DEMO === 'chat' ? 'demochat' : DEMO === 'visuals' ? 'demovis' : (DEMO === 'math' || DEMO === 'editor' || DEMO === 'modelmenu') ? 'demomath' : 'demoagent';
    if (pick === 'demoagent') { const c = state.chats.find(x => x.id === pick); state.streaming = { chatId: pick, msg: c.messages[1], agent: true }; }
    openChat(pick);
    if (DEMO === 'guide') openGuide('tour');
    if (DEMO === 'setup') openGuide('setup');
    if (DEMO === 'models') openModels();
    if (DEMO === 'plugins') openConnectors();
    if (DEMO === 'modelmenu') { settings.chatModel = 'ollama:gemma4:26b'; updateChrome(); setTimeout(() => { closeMenus(); $('#modelBtn').click(); }, 2500); }
    if (DEMO === 'editor') {   // full-screen math editor with the symbol picker open
      input.value = String.raw`Check my work:

$$\int_0^{\pi} \sin^2 x \, dx = \frac{\pi}{2}$$

$$\lambda^2 - 4\lambda + 3 = 0 \implies \lambda \in \{1, 3\}$$

`;
      setComposerFull(true); input.setSelectionRange(input.value.length, input.value.length);
      setTimeout(() => openSymPicker('squiggly line'), 300);
    }
    $('#bannerSlot').innerHTML = `<div class="banner demo"><div class="grow"><b>Demo mode.</b> These are example sessions so you can see what Intern does. Nothing here is saved.</div><button class="btn" id="exitDemo">Exit demo</button></div>`;
    $('#exitDemo').onclick = () => { location.hash = ''; location.reload(); };
  }, 400));
}
