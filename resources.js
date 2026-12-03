'use strict';
/* Intern resources help: the "?" next to Memory, Graphics memory, Processor and Graphics card in the Session panel.
   Explains what each one is and what it handles, and lists live what is using it right now. */
const RES_INFO = {
  ram: {
    title: 'Memory (RAM)',
    what: 'Your computer\'s working memory: the fast, temporary space where every open program keeps what it\'s working on. It empties when you restart.',
    does: 'Holds open programs, browser tabs and files you\'re editing. For Intern, it holds the AI model\'s "brain" (its weights) when they don\'t fit on the graphics card, plus the conversation the model is keeping in mind (its context window).',
    full: 'When it\'s nearly full, Windows starts swapping to the disk and everything slows down a lot. Keep a few GB free: close unused apps or tabs, choose a smaller model, or lower the context window in Settings.',
  },
  vram: {
    title: 'Graphics memory (VRAM)',
    what: 'Memory built into the graphics card. It\'s much faster for the graphics chip to use than normal RAM, but there\'s far less of it.',
    does: 'Holds the parts of the AI model that run on the graphics card, the image generator while it draws, and what your screen shows. The more of a model that fits here, the faster it answers.',
    full: 'When it\'s full, the rest of the model runs from RAM on the processor instead. That still works, just slower. Big models only partly fit on small cards, and that\'s normal.',
  },
  cpu: {
    title: 'Processor (CPU)',
    what: 'The computer\'s main chip. It runs every program and does general-purpose work.',
    does: 'Runs Windows and your apps, reads files and PDFs, and does the AI model\'s math for every part that isn\'t on the graphics card. When a big model is answering, high processor use is expected.',
    full: 'If it stays near 100%, everything feels sluggish. Wait for the answer to finish, close heavy apps, or use a smaller or faster model (the Fast replies profile).',
  },
  gpu: {
    title: 'Graphics card (GPU)',
    what: 'How busy the graphics chip is. It\'s built to do huge amounts of math in parallel.',
    does: 'Computes the layers of the AI model that sit in graphics memory, draws images with Z-Image Turbo, and draws your screen. Spikes while answering or making pictures are normal.',
    full: 'Sustained 100% while making an image or answering is fine: it just means the card is doing the work. Games or video apps running at the same time will slow both down.',
  },
};
const Res = { open: null, top: {}, loading: {}, at: {} };

async function loadResTop(kind) {
  if (Res.loading[kind]) return; Res.loading[kind] = true;
  try { Res.top[kind] = await api('GET', '/api/system/top?kind=' + kind); Res.at[kind] = Date.now(); }
  catch (e) { Res.top[kind] = { error: e.message || 'Could not read what\'s using it.' }; }
  Res.loading[kind] = false;
  if (Res.open === kind) schedulePanel();
}
function toggleResHelp(kind) {
  Res.open = Res.open === kind ? null : kind;
  if (Res.open && (!Res.top[kind] || Date.now() - (Res.at[kind] || 0) > 3000)) loadResTop(kind);
  schedulePanel();
}
/* Keep the open list live while the panel is visible. */
setInterval(() => { if (Res.open && $('#app').classList.contains('panel-open') && !document.hidden) loadResTop(Res.open); }, 4000);

function resInfoHtml(kind, sy) {
  const i = RES_INFO[kind]; if (!i) return '';
  const gb = b => (b / 1073741824).toFixed(b >= 1073741824 * 10 ? 0 : 1) + ' GB', mb = b => b >= 1073741824 ? gb(b) : Math.round(b / 1048576) + ' MB';
  const yours = kind === 'ram' && sy.ramTotal ? `This computer has ${gb(sy.ramTotal)}.`
    : kind === 'vram' && sy.vramTotal ? `Your ${esc(sy.gpuName || 'graphics card')} has ${gb(sy.vramTotal)}.`
    : kind === 'cpu' && sy.cpuName ? `${esc(sy.cpuName)}, ${sy.cpuThreads || '?'} threads.`
    : kind === 'gpu' && sy.gpuName ? esc(sy.gpuName) + '.' : '';
  const t = Res.top[kind];
  const loaded = (Agent.bg.loaded || []).map(m => m.name.replace('-agent:', ':'));
  let list;
  if (!t) list = '<div class="res-wait"><span class="spinner"></span> Checking what\'s using it…</div>';
  else if (t.error) list = `<div class="res-wait">${esc(t.error)}</div>`;
  else if (!t.items.length) list = '<div class="res-wait">Nothing is using it right now.</div>';
  else {
    const total = kind === 'ram' ? sy.ramTotal : kind === 'vram' ? sy.vramTotal : 100;
    const max = Math.max(...t.items.map(x => x.value), 1);
    list = `<ul class="res-list">${t.items.map(x => {
      const detail = x.role === 'model' && loaded.length ? `${loaded.join(', ')} · ${x.detail}` : x.detail;
      const val = t.unit === 'percent' ? `${x.value < 0.1 ? '<0.1' : x.value.toFixed(x.value < 10 ? 1 : 0)}%` : `${mb(x.value)}${total ? ` · ${Math.round(x.value / total * 100)}%` : ''}`;
      return `<li class="role-${esc(x.role)}"><div class="res-li-top"><span class="res-name">${esc(x.label)}${x.count > 1 ? ` <span class="res-count">×${x.count}</span>` : ''}</span><span class="res-val">${val}</span></div>${detail ? `<div class="res-detail">${esc(detail)}</div>` : ''}<div class="res-mini"><i style="width:${Math.max(2, Math.round(x.value / max * 100))}%"></i></div></li>`;
    }).join('')}</ul>`;
  }
  return `<div class="res-info">
    <p>${i.what} ${yours}</p>
    <p><b>Takes care of:</b> ${i.does}</p>
    <p><b>When it fills up:</b> ${i.full}</p>
    <div class="res-live"><span>Using it right now</span><span class="res-live-dot" title="Updates every few seconds"></span></div>
    ${list}
    <div class="res-foot">Intern's own parts are highlighted. Programs with several processes are grouped (×n).</div>
  </div>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-res]'); if (b) { e.preventDefault(); e.stopPropagation(); toggleResHelp(b.dataset.res); } });
