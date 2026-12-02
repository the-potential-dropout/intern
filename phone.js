'use strict';
/* Intern: send files from your phone. Shows a QR code; files picked on the phone become attachments here. */
const Phone = { seq: 0, timer: null, open: false };
async function openPhone() {
  $('#phoneBox').classList.add('show'); Phone.open = true;
  $('#phoneQr').innerHTML = '<span class="spinner"></span>'; $('#phoneUrl').textContent = ''; $('#phoneNote').textContent = '';
  try {
    const j = await api('POST', '/api/phone/start');
    if (!j.urls || !j.urls.length) throw new Error(j.error || 'No network');
    const url = j.urls[0];
    $('#phoneQr').innerHTML = QR.svg(url, 232);
    $('#phoneUrl').textContent = url;
    $('#phoneNote').textContent = j.error ? 'Note: ' + j.error : '';
  } catch (e) { $('#phoneQr').innerHTML = ''; $('#phoneNote').textContent = 'Phone upload isn\'t available: ' + e.message; }
  pollPhone();
}
function closePhone() { $('#phoneBox').classList.remove('show'); Phone.open = false; }
async function pollPhone() {
  clearTimeout(Phone.timer);
  try {
    const files = await api('GET', '/api/phone/files?since=' + Phone.seq);
    for (const f of files) {
      Phone.seq = Math.max(Phone.seq, f.seq);
      const blob = await (await fetch('/api/phone/file?id=' + f.id, { headers: H })).blob();
      addFiles([new File([blob], f.name, { type: f.type || blob.type })]);
      $('#phoneGot').insertAdjacentHTML('afterbegin', `<li>${I.check}<span>${esc(f.name)}</span></li>`);
      toast(`${f.name} arrived from your phone`);
    }
  } catch {}
  // Keep listening for a while after the window closes, so late uploads still arrive.
  if (Phone.open || Date.now() - (Phone.closedAt || Date.now()) < 10 * 60000) Phone.timer = setTimeout(pollPhone, Phone.open ? 1500 : 4000);
}
$('#phoneBtn').onclick = openPhone;
$('#closePhone').onclick = () => { closePhone(); Phone.closedAt = Date.now(); };
$('#phoneBox').onclick = e => { if (e.target.id === 'phoneBox') { closePhone(); Phone.closedAt = Date.now(); } };
