'use strict';
/* RAM Guard button (top bar). The guard (tools\ram-guard.ps1) unloads local models before Windows runs out of
   memory and freezes. Click the shield to turn it on or off; hover for what it last did. */
const Guard = { on: true, running: false, installed: false, lastTrip: null };
I.shield = S('<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6Z"/>');
I.shieldOff = S('<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6Z"/><path d="M4 4l16 16"/>');
function renderGuard() {
  const b = $('#guardBtn'); if (!b) return;
  b.hidden = !Guard.installed;
  const active = Guard.on && Guard.running;
  b.className = 'guard-btn ' + (active ? 'on' : Guard.on ? 'starting' : 'off');
  b.innerHTML = `${Guard.on ? I.shield : I.shieldOff}<span>RAM guard ${Guard.on ? 'on' : 'off'}</span>`;
  const last = Guard.lastTrip ? `\nLast time it stepped in: ${Guard.lastTrip.replace(/^(\S+ \S+) TRIP: /, '$1, ')}` : '';
  b.title = (Guard.on
    ? 'RAM guard is on: if a model is about to use up your RAM and freeze Windows, it unloads the model first. Click to turn it off.'
    : 'RAM guard is off: models can use all your RAM, and Windows may freeze if they run out. Click to turn it on.') + last;
}
async function loadGuard(on) {
  try { Object.assign(Guard, await api(on == null ? 'GET' : 'POST', '/api/ramguard' + (on == null ? '' : '?on=' + (on ? 1 : 0)))); } catch {}
  renderGuard();
}
$('#guardBtn').onclick = async () => {
  if (Guard.on && !confirm('Turn off the RAM guard?\n\nWithout it, a big model that runs out of RAM can freeze Windows until you restart.')) return;
  await loadGuard(!Guard.on);
  toast(Guard.on ? 'RAM guard is on' : 'RAM guard is off');
};
window.addEventListener('DOMContentLoaded', () => { loadGuard(); setInterval(loadGuard, 30000); });
