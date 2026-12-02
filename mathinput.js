'use strict';
/* Intern math input: turn a photo or screenshot of math (handwritten or typed) into editable LaTeX in the
   message box, preview it live, and edit in a full-screen composer. No TeX installation needed: rendering
   uses Intern's built-in LaTeX→MathML code and transcription uses a vision model you already have. */
const MathIn = { busy: {} };

/* Pick a vision model: the strongest one already loaded, else the best installed one. */
async function ocrModel() {
  const cands = typeof chatCandidates === 'function' ? (await chatCandidates()).filter(m => m.vision) : [];
  if (!cands.length) return null;
  let loaded = []; try { loaded = ((await (await fetch(OLLAMA + '/api/ps')).json()).models || []).map(m => m.name.replace('-agent:', ':')); } catch {}
  const prefer = settings.ocrModel && cands.find(m => m.name === settings.ocrModel);
  if (prefer) return prefer.name;
  const warm = cands.filter(m => loaded.includes(m.name)).sort((a, b) => b.params - a.params)[0];
  // gemma4 reads handwriting best; qwen3-vl is smaller but tends to over-think.
  return (warm || cands.find(m => /gemma/i.test(m.name)) || cands.sort((a, b) => b.params - a.params)[0]).name;
}
const OCR_PROMPT = `Transcribe the math in this image into LaTeX so it can be edited.
Rules:
- Output Markdown only: normal words stay as text, each standalone equation goes on its own line as $$...$$, math inside a sentence as $...$.
- Use standard LaTeX (amsmath): \\frac, \\sqrt, ^{}, _{}, \\int, \\sum, \\lim, \\begin{pmatrix}, \\begin{cases}, \\begin{aligned} with & and \\\\ for multi-line work.
- Copy exactly what is written, including mistakes. Do not solve, simplify or explain anything.
- Keep line breaks and the order of steps. If a symbol is unreadable, write \\text{?}.`;
async function imageToLatex(index) {
  const a = state.attachments[index]; if (!a || a.kind !== 'image' || MathIn.busy[index]) return;
  const model = await ocrModel();
  if (!model) { toast('Turning images into LaTeX needs a model that can see images. Open Models and download qwen3-vl:4b (3.3 GB) or gemma4:26b.', 7000); openModels(); return; }
  MathIn.busy[index] = true; a.ocr = 'Reading the math…'; renderAttachments();
  try {
    const r = await fetch(OLLAMA + '/api/chat', { method: 'POST', body: JSON.stringify({ model: ollamaRunName(model), stream: false, think: false, keep_alive: KEEP_ALIVE, options: { temperature: 0 },
      messages: [{ role: 'system', content: 'You are a precise math transcriber.' }, { role: 'user', content: OCR_PROMPT, images: [a.data] }] }) });
    const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || 'the model did not answer');
    let tex = (j.message && j.message.content || '').trim().replace(/^```(?:latex|markdown|md)?\s*\n?|```\s*$/g, '').trim();
    if (!tex) throw new Error('no math found');
    // Put it in the message box where the cursor is, and drop the picture (it's now text you can edit).
    const pos = input.selectionStart ?? input.value.length, before = input.value.slice(0, pos), after = input.value.slice(pos);
    input.value = before + (before && !before.endsWith('\n') ? '\n' : '') + tex + (after ? '\n' : '') + after;
    state.attachments.splice(state.attachments.indexOf(a), 1);
    autoGrow(); updateChrome(); updateMathPreview(); input.focus();
    toast(`Converted with ${model}. Edit the LaTeX in the box; the preview shows how it looks.`, 4500);
  } catch (e) { a.ocr = ''; toast('Couldn\'t read the math: ' + e.message, 5000); }
  delete MathIn.busy[index]; delete a.ocr; renderAttachments();
}

/* ---------- live preview of math in the message box ---------- */
const hasMath = t => /\$[^$\s]|\\\(|\\\[|\\(frac|sqrt|int|sum|begin)\b/.test(t);
let previewTimer = null;
function updateMathPreview() {
  const pv = $('#mathPreview'), full = $('#main').classList.contains('composer-full');
  const show = full ? !!input.value.trim() : hasMath(input.value);
  pv.hidden = !show; if (!show) return;
  pv.innerHTML = `<div class="pv-label">Preview · click a formula to copy it</div><div class="md">${md(input.value)}</div>`;
}
input.addEventListener('input', () => { clearTimeout(previewTimer); previewTimer = setTimeout(updateMathPreview, 120); });

/* ---------- full-screen composer ---------- */
function setComposerFull(on) {
  $('#main').classList.toggle('composer-full', on);
  $('#expandBtn').innerHTML = on ? I.shrink : I.expand;
  $('#expandBtn').title = on ? 'Back to normal size (Esc)' : 'Full-screen editor for long messages and math (Ctrl+Shift+E)';
  autoGrow(); updateMathPreview(); input.focus();
}
I.expand = S('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>');
I.shrink = S('<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>');
$('#expandBtn').onclick = () => setComposerFull(!$('#main').classList.contains('composer-full'));
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'e') { e.preventDefault(); setComposerFull(!$('#main').classList.contains('composer-full')); }
  if (e.key === 'Escape' && $('#main').classList.contains('composer-full') && !document.querySelector('.overlay.show')) setComposerFull(false);
}, true);
/* Sending shrinks the editor back so the chat shows again. */
const _sendForMath = send;
send = function () { if ($('#main').classList.contains('composer-full')) setComposerFull(false); const r = _sendForMath.apply(this, arguments); updateMathPreview(); return r; };
window.addEventListener('DOMContentLoaded', () => { $('#expandBtn').innerHTML = I.expand; $('#expandBtn').title = 'Full-screen editor for long messages and math (Ctrl+Shift+E)'; });
