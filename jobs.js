'use strict';
/* Intern jobs: several chats, podcasts and videos can work at the same time, with queued messages and steering.
   A resource governor admits each job only if this computer has room for it: it checks free RAM and graphics
   memory against what the job's model (or voice / picture engine) needs, keeps a safety reserve so Windows never
   runs out, and limits how many jobs share one model to Ollama's parallel slots. Everything else waits in a queue
   in order. Jobs on the same model split its speed (two at once ≈ half speed each), instead of freezing the PC. */
const Jobs = { list: [], seq: 0, sys: null, ps: null, at: 0 };
const GB_ = 1073741824;

/* ---------- per-chat runs (replaces the old single "streaming" slot) ---------- */
state.runs = new Map();
Object.defineProperty(state, 'streaming', {
  configurable: true,
  get() { return state.runs.get(state.currentId) || null; },
  set(v) { if (v) state.runs.set(v.chatId, v); else state.runs.delete(state.currentId); },
});
const runOf = chatId => state.runs.get(chatId) || null;
const isLive = m => { for (const r of state.runs.values()) if (r.msg === m) return true; return false; };
function startRun(chat, run) { run.chatId = chat.id; run.steering = []; state.runs.set(chat.id, run); renderSidebar(); updateChrome(); schedulePanel(); return run; }
function endRun(chatId, run) {
  if (run && state.runs.get(chatId) !== run) return;   // a newer run already took its place
  state.runs.delete(chatId); renderSidebar(); updateChrome(); schedulePanel();
  setTimeout(() => runNextQueued(chatId), 60);
}

/* ---------- the resource governor ---------- */
async function jobsRefresh(force) {
  if (!force && Date.now() - Jobs.at < 1500 && Jobs.sys) return;
  Jobs.at = Date.now();
  try { Jobs.sys = await api('GET', '/api/system'); } catch {}
  try { Jobs.ps = ((await (await fetch(OLLAMA + '/api/ps')).json()).models || []); } catch { Jobs.ps = Jobs.ps || []; }
  if (!Jobs.parAt || Date.now() - Jobs.parAt > 60000) { Jobs.parAt = Date.now(); try { Jobs.ollamaParallel = +(await api('GET', '/api/ollama/parallel')).parallel || 1; } catch { Jobs.ollamaParallel = 1; } }
}
const reserveBytes = () => Math.max(3 * GB_, ((Jobs.sys || {}).ramTotal || 16 * GB_) * 0.1);
/* Parallel slots per model: how many jobs share one loaded model at the same time. This follows Ollama's own
   setting (Settings → Simultaneous generations); with 1, jobs on the same model take turns in the queue. */
const parallelSlots = () => Math.max(1, Jobs.ollamaParallel || 1);
function recommendedParallel() {
  const ram = ((Jobs.sys || {}).ramTotal || 16 * GB_) / GB_;
  return ram >= 48 ? 3 : ram >= 24 ? 2 : 1;
}
/* What a job needs in memory, beyond what's already loaded. */
function jobCost(spec) {
  const ps = Jobs.ps || [], name = spec.model ? ollamaRunName(spec.model.replace(/^ollama:/, '')) : null;
  const ctx = (typeof Agent !== 'undefined' && Agent.context) || 32768, kvSlot = ctx / 32768 * 0.35 * GB_;   // measured: gemma4 KV cache (q8_0) is small per slot
  if (spec.kind === 'image') return 7.5 * GB_;
  if (spec.kind === 'export') return 1.2 * GB_;
  if (!name) return 0.5 * GB_;
  const loaded = ps.find(m => m.name === name || m.model === name);
  if (loaded) return 0;   // Ollama reserves memory for all its parallel slots when it loads a model
  const inst = (state.ollama || []).find(m => m.name === name || variantOf(m.name) === name);
  return (inst ? inst.size * 1.12 : 6 * GB_) + kvSlot * parallelSlots();
}
function canAdmit(job) {
  const sys = Jobs.sys || {}, free = sys.ramFree != null ? sys.ramFree : 8 * GB_;
  const running = Jobs.list.filter(j => j.state === 'running');
  // memory already promised to jobs that are still loading their model
  const loadedNow = name => (Jobs.ps || []).some(m => name && (m.name === ollamaRunName(name.replace(/^ollama:/, '')) || m.model === ollamaRunName(name.replace(/^ollama:/, ''))));
  const promised = running.filter(j => Date.now() - j.startedAt < 90000 && !(j.model && loadedNow(j.model))).reduce((s, j) => s + j.cost, 0);
  if (job.kind === 'image' && running.some(j => j.kind === 'image')) return false;      // the picture engine draws one at a time
  if (job.model) { const same = running.filter(j => j.model === job.model).length; if (same >= parallelSlots()) return false; }
  if (!running.length) return true;    // never block the only job: Ollama manages memory for a single request itself
  if (job.cost <= 0) return true;      // shares a model that's already loaded: no new memory, just a share of the processor
  return free - promised - job.cost >= reserveBytes();
}
/* Waits until the job may start. While waiting, onWait gets its place in the queue. */
async function jobAcquire(spec, signal, onWait) {
  const job = { id: ++Jobs.seq, state: 'queued', queuedAt: Date.now(), ...spec, cost: 0 };
  Jobs.list.push(job); schedulePanel();
  try {
    for (;;) {
      if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
      await jobsRefresh();
      job.cost = jobCost(job);
      const ahead = Jobs.list.filter(j => j.state === 'queued' && j.id < job.id);
      if (!ahead.length && canAdmit(job)) break;
      if (onWait) onWait(ahead.length + 1, job);
      await sleep(1200);
    }
    job.state = 'running'; job.startedAt = Date.now(); schedulePanel();
    return job;
  } catch (e) { jobRelease(job); throw e; }
}
function jobRelease(job) { if (!job) return; const i = Jobs.list.indexOf(job); if (i >= 0) Jobs.list.splice(i, 1); Jobs.at = 0; schedulePanel(); }
const waitText = (n, job) => `Waiting for room on this computer… ${n === 1 ? 'next in line' : `${n - 1} ahead`} (${job.model ? job.model.replace(/^ollama:/, '') + ' is busy or memory is full' : 'memory is full'})`;

/* ---------- steering ---------- */
/* Long jobs (podcasts, videos) read pending steering notes before each writing step. */
const takeSteer = run => run && run.steering && run.steering.length ? run.steering.splice(0) : [];
function steerNote(notes) { return notes.length ? `\n\nThe user just steered this, follow it from here on: ${notes.join(' / ')}` : ''; }
/* Runs an LLM step; if steering arrives mid-step, stops it and runs it again with the note. */
async function withSteer(run, fn) {
  let notes = takeSteer(run);
  for (;;) {
    const ctrl = new AbortController(), outer = run.ctrl; run.stepCtrl = ctrl;
    const onAbort = () => ctrl.abort(); outer.signal.addEventListener('abort', onAbort);
    try { return await fn(ctrl.signal, notes); }
    catch (e) { if (e.name === 'AbortError' && !outer.signal.aborted && run.steering.length) { notes = notes.concat(takeSteer(run)); continue; } throw e; }
    finally { outer.signal.removeEventListener('abort', onAbort); run.stepCtrl = null; }
  }
}
function steerRun(chatId, text) {
  const run = runOf(chatId); if (!run || !text) return false;
  if (run.agent) { queueMessage(state.chats.find(c => c.id === chatId), text, []); return true; }   // agent tasks: the note becomes the next instruction
  run.steering = run.steering || []; run.steering.push(text);
  run.msg.steers = (run.msg.steers || []).concat(text);
  if (run.onSteer) run.onSteer(); else if (run.stepCtrl) run.stepCtrl.abort();
  const chat = state.chats.find(c => c.id === chatId); if (chat) schedulePaint(chat, run.msg);
  toast(run.steerable === false ? 'Noted. It will apply to the next step that writes text.' : 'Steering… adjusting the answer');
  return true;
}

/* ---------- queued messages per chat ---------- */
state.queues = new Map();
function queueMessage(chat, text, atts) {
  const q = state.queues.get(chat.id) || []; q.push({ text, atts, at: Date.now() }); state.queues.set(chat.id, q);
  renderQueue(); toast(`Queued. It will be sent when the current ${chat.mode === 'agent' ? 'task' : 'reply'} finishes.`);
}
function runNextQueued(chatId) {
  if (runOf(chatId)) return;
  const q = state.queues.get(chatId); if (!q || !q.length) { renderQueue(); return; }
  const next = q.shift(); if (!q.length) state.queues.delete(chatId);
  const chat = state.chats.find(c => c.id === chatId); if (!chat) return;
  renderQueue(); sendTo(chat, next.text, next.atts || []);
}
function renderQueue() {
  const box = $('#queueBar'); if (!box) return;
  const q = state.queues.get(state.currentId) || [], run = state.streaming;
  box.hidden = !q.length && !(run && run.msg && run.msg.steers && run.msg.steers.length && isLive(run.msg));
  box.innerHTML = q.map((x, i) => `<div class="qi"><span class="ql">Queued ${i + 1}</span><span class="qt">${esc(x.text.slice(0, 160))}</span><button data-q="steer" data-i="${i}" title="Use it to steer the current reply instead">Steer now</button><button data-q="del" data-i="${i}" title="Remove">✕</button></div>`).join('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('#queueBar [data-q]'); if (!b) return;
  const q = state.queues.get(state.currentId) || [], i = +b.dataset.i, item = q[i]; if (!item) return;
  q.splice(i, 1); if (!q.length) state.queues.delete(state.currentId);
  if (b.dataset.q === 'steer') steerRun(state.currentId, item.text);
  renderQueue();
});

/* ---------- Settings → Simultaneous generations ---------- */
async function setParallel(n) {
  settings.parallel = n; saveSettings();
  const slots = n || recommendedParallel(); Jobs.ollamaParallel = slots; Jobs.parAt = Date.now();
  try { await api('POST', '/api/ollama/parallel?n=' + slots); toast(`Up to ${slots} generation${slots > 1 ? 's' : ''} per model at once. Ollama restarted to apply it.`); }
  catch (e) { toast('Couldn\'t apply it to Ollama: ' + e.message); }
}
/* Settings UI */
function renderParallelSetting() {
  const sel = $('#parSel'); if (!sel) return;
  const rec = recommendedParallel(), cur = settings.parallel || 0;
  sel.innerHTML = `<option value="0">Auto: ${rec} at once on this computer (recommended)</option>` + [1, 2, 3, 4].map(n => `<option value="${n}">${n} at once${n === 1 ? ' (one after another, fastest each)' : ` (each about 1/${n} speed)`}</option>`).join('');
  sel.value = String(cur);
}
window.addEventListener('DOMContentLoaded', () => {
  const sel = $('#parSel'); if (!sel) return;
  jobsRefresh(true).then(renderParallelSetting);
  sel.onchange = () => {
    if (state.runs.size && !confirm('Applying this restarts Ollama, which stops what is generating right now. Continue?')) { renderParallelSetting(); return; }
    setParallel(+sel.value);
  };
});
