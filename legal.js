'use strict';
/* Intern legal: Terms of Use, Privacy notice and Third-party notices, readable offline inside the app (the same
   files as on GitHub), plus a one-time agreement on first run and again whenever the terms change. */
const LEGAL_VERSION = 1;            // bump when TERMS.md or PRIVACY.md change meaningfully; users are asked again
const APP_VERSION = '0.5.0';
const LEGAL_DOCS = [['TERMS.md', 'Terms of Use'], ['PRIVACY.md', 'Privacy'], ['THIRD_PARTY_NOTICES.md', 'Third-party notices'], ['SECURITY.md', 'Security']];

async function openLegal(doc = 'TERMS.md') {
  const box = $('#legalBox');
  $('#legalTabs').innerHTML = LEGAL_DOCS.map(([f, label]) => `<button data-doc="${f}" class="${f === doc ? 'on' : ''}">${label}</button>`).join('');
  $('#legalBody').innerHTML = '<div class="pempty">Loading…</div>';
  box.classList.add('show');
  try {
    const r = await fetch('/' + doc); if (!r.ok) throw new Error('missing');
    $('#legalBody').innerHTML = `<div class="md legal-doc">${md(await r.text())}</div>`;
  } catch { $('#legalBody').innerHTML = `<div class="pempty">This document isn't in Intern's folder. Read it on <a href="https://github.com/the-potential-dropout/intern/blob/main/${doc}" target="_blank" rel="noopener">GitHub</a>.</div>`; }
  $('#legalBody').scrollTop = 0;
}

/* First run (and after the terms change): a short summary and an explicit "I agree". Resolves once accepted. */
function ensureTerms() {
  if (typeof DEMO !== 'undefined' && DEMO) return Promise.resolve();
  if (+localStorage.getItem('termsAccepted') >= LEGAL_VERSION) return Promise.resolve();
  return new Promise(resolve => {
    const updated = !!localStorage.getItem('termsAccepted');
    const ov = document.createElement('div'); ov.className = 'overlay show terms-gate'; ov.id = 'termsGate';
    ov.innerHTML = `<div class="modal terms-modal" role="dialog" aria-labelledby="termsTitle">
      <div class="modal-head"><h2 id="termsTitle">${updated ? 'Our terms have changed' : 'Before you start'}</h2></div>
      <div class="modal-body">
        <p>Intern runs AI models on your computer. Please read and accept the terms to continue.</p>
        <ul class="terms-points">
          <li><b>AI can be wrong.</b> Answers can be inaccurate or made up. Check anything important. Nothing here is medical, legal, financial or other professional advice.</li>
          <li><b>The agent can change files and run commands</b> in the folder you choose. You decide how much it may do without asking. Keep backups, and use <b>Bypass</b> with care.</li>
          <li><b>Your data stays on your computer.</b> No accounts, analytics or telemetry. Web search, downloads, plugins and connectors contact outside services only when you use them.</li>
          <li><b>Models, plugins and services have their own licenses</b>, which you agree to follow. Disclose AI-generated images and voices where required.</li>
          <li><b>Free for noncommercial use</b> (PolyForm Noncommercial). Commercial use needs a license.</li>
          <li>Intern is provided <b>as is, without warranty</b>, and our liability is limited as the Terms explain.</li>
        </ul>
        <p class="terms-links"><a href="#" data-doc="TERMS.md">Terms of Use &amp; disclaimer</a> · <a href="#" data-doc="PRIVACY.md">Privacy notice</a> · <a href="#" data-doc="THIRD_PARTY_NOTICES.md">Third-party notices</a></p>
        <label class="terms-check"><input type="checkbox" id="termsAgree"> I have read and agree to the Terms of Use and the Privacy notice, and I am old enough to agree to them where I live.</label>
        <div class="modal-foot"><button class="btn" id="termsQuit">Quit</button><button class="btn primary" id="termsOk" disabled>Agree and continue</button></div>
      </div></div>`;
    document.body.appendChild(ov);
    ov.querySelectorAll('[data-doc]').forEach(a => a.onclick = e => { e.preventDefault(); openLegal(a.dataset.doc); });
    $('#termsAgree').onchange = e => { $('#termsOk').disabled = !e.target.checked; };
    $('#termsOk').onclick = () => {
      localStorage.setItem('termsAccepted', String(LEGAL_VERSION)); localStorage.setItem('termsAcceptedAt', new Date().toISOString());
      ov.remove(); resolve();
    };
    $('#termsQuit').onclick = () => { window.close(); setTimeout(() => toast('You can close this window. Intern needs the terms accepted to run.', 6000), 300); };
  });
}

/* Settings → About & legal */
function renderAbout() {
  const el = $('#aboutLegal'); if (!el) return;
  const at = localStorage.getItem('termsAcceptedAt');
  el.innerHTML = `<div class="about-row"><b>Intern ${APP_VERSION}</b> · © 2026 The Potential Dropout · <a href="https://github.com/the-potential-dropout/intern" target="_blank" rel="noopener">GitHub</a></div>
    <div class="about-row">Free for noncommercial use under the PolyForm Noncommercial License 1.0.0. Commercial licenses: <a href="mailto:thepotentialdropout@gmail.com">thepotentialdropout@gmail.com</a></div>
    <div class="about-links">${LEGAL_DOCS.map(([f, label]) => `<button class="btn small" data-legal="${f}">${label}</button>`).join('')}</div>
    <div class="help">AI output can be wrong and isn't professional advice. ${at ? `You accepted the terms (version ${localStorage.getItem('termsAccepted')}) on ${new Date(at).toLocaleDateString()}.` : ''}</div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-legal]'); if (b) { e.preventDefault(); openLegal(b.dataset.legal); }
});
window.addEventListener('DOMContentLoaded', () => {
  $('#closeLegal').innerHTML = I.x; $('#closeLegal').onclick = () => $('#legalBox').classList.remove('show');
  $('#legalTabs').onclick = e => { const b = e.target.closest('[data-doc]'); if (b) openLegal(b.dataset.doc); };
  renderAbout();
});
