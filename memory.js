'use strict';
/* Intern memory: things that are always true about you, included in every chat and agent task.
   Saved in memory.json next to the app. Quick add: start a message with "remember:" or "/remember". */
const Memory = { about: '', items: [], loaded: false };

async function loadMemory() {
  try { const j = await api('GET', '/api/memory'); Memory.about = j.about || ''; Memory.items = Array.isArray(j.items) ? j.items : []; } catch {}
  Memory.loaded = true; updateMemoryButton();
}
async function saveMemory() {
  try { await fetch('/api/memory', { method: 'PUT', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ about: Memory.about, items: Memory.items }) }); }
  catch (e) { toast('Could not save memory: ' + e.message); }
  updateMemoryButton(); schedulePanel();
}
const activeMemories = () => Memory.items.filter(m => m.on !== false && m.text.trim());
function memoryPrompt() {
  const facts = activeMemories(), about = Memory.about.trim();
  if (!facts.length && !about) return '';
  return `What you know about the user. They saved this themselves, so treat it as true unless they say otherwise. Use it when it's relevant; don't recite it.\n` +
    (about ? `About them: ${about}\n` : '') + facts.map(m => `- ${m.text.trim()}`).join('\n');
}
/* A short fingerprint, so agent sessions get the memory again only after it changes. */
const memoryHash = () => { const s = memoryPrompt(); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return s ? String(h) : ''; };
function rememberQuick(text) {
  const m = text.match(/^\s*(?:\/remember|remember\s*:)\s*([\s\S]+)$/i);
  if (!m) return false;
  Memory.items.unshift({ id: uid(), text: m[1].trim(), on: true, added: Date.now() });
  saveMemory(); toast('Saved to memory. Intern will keep this in mind in every chat.', 3500);
  return true;
}
function updateMemoryButton() {
  const n = activeMemories().length + (Memory.about.trim() ? 1 : 0);
  $('#openMemory').innerHTML = `${I.brain}<span>Memory</span>${n ? `<span class="count">${activeMemories().length + (Memory.about.trim() ? 1 : 0)}</span>` : ''}`;
}

function openMemory() {
  $('#memAbout').value = Memory.about;
  renderMemoryList();
  $('#memoryBox').classList.add('show');
  setTimeout(() => $('#memNew').focus(), 50);
}
function closeMemory() {
  if (Memory.about !== $('#memAbout').value) { Memory.about = $('#memAbout').value; saveMemory(); }
  $('#memoryBox').classList.remove('show'); input.focus();
}
function renderMemoryList() {
  const list = $('#memList');
  list.innerHTML = Memory.items.length ? Memory.items.map((m, i) => `
    <li class="${m.on === false ? 'off' : ''}" data-i="${i}">
      <label class="switch" title="${m.on === false ? 'Off: not used in chats' : 'On: used in every chat'}"><input type="checkbox" ${m.on === false ? '' : 'checked'} data-act="mem-toggle"><span></span></label>
      <div class="mem-text" contenteditable="true" spellcheck="true" data-act="mem-edit">${esc(m.text)}</div>
      <button class="mini" data-act="mem-del" title="Forget this">${I.trash}</button>
    </li>`).join('') : '<li class="empty">Nothing saved yet. Add facts like your name, your job, how you like answers, or projects you\'re working on.</li>';
  $('#memCount').textContent = `${activeMemories().length} active`;
}
$('#memList').addEventListener('click', e => {
  const li = e.target.closest('li[data-i]'); if (!li) return;
  const i = +li.dataset.i, act = e.target.closest('[data-act]') && e.target.closest('[data-act]').dataset.act;
  if (act === 'mem-del') { Memory.items.splice(i, 1); saveMemory(); renderMemoryList(); }
});
$('#memList').addEventListener('change', e => {
  const li = e.target.closest('li[data-i]'); if (!li || e.target.dataset.act !== 'mem-toggle') return;
  Memory.items[+li.dataset.i].on = e.target.checked; saveMemory(); renderMemoryList();
});
$('#memList').addEventListener('focusout', e => {
  const li = e.target.closest('li[data-i]'); if (!li || e.target.dataset.act !== 'mem-edit') return;
  const t = e.target.textContent.trim(), m = Memory.items[+li.dataset.i];
  if (!t) { Memory.items.splice(+li.dataset.i, 1); saveMemory(); renderMemoryList(); }
  else if (t !== m.text) { m.text = t; saveMemory(); }
});
$('#memList').addEventListener('keydown', e => { if (e.target.dataset.act === 'mem-edit' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
function addMemory() {
  const t = $('#memNew').value.trim(); if (!t) return;
  Memory.items.unshift({ id: uid(), text: t, on: true, added: Date.now() });
  $('#memNew').value = ''; saveMemory(); renderMemoryList(); $('#memNew').focus();
}
$('#memAdd').onclick = addMemory;
$('#memNew').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addMemory(); } };
$('#memAbout').onchange = () => { Memory.about = $('#memAbout').value; saveMemory(); };
$('#openMemory').onclick = openMemory;
$('#closeMemory').onclick = $('#memDone').onclick = closeMemory;
$('#memoryBox').onclick = e => { if (e.target.id === 'memoryBox') closeMemory(); };
$('#memReveal').onclick = e => { e.preventDefault(); fetch('/api/memory?reveal=1', { method: 'POST', headers: H }).catch(() => {}); };
