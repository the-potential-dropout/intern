'use strict';
/* Intern: files in (PDF, images, text) and files out (HTML, PDF, CSV, Excel, SVG/PNG). */
const IMG_TOKENS = 300;                       // rough cost of one image for the model
const estTokens = s => Math.ceil((s || '').length / 3.6);
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|html?|xml|ya?ml|log|ini|toml|py|jsx?|tsx?|java|c|cpp|h|cs|go|rs|rb|php|sql|sh|ps1|bat|css)$/i;

/* ---------- attachments ---------- */
function clearAttachments() { state.attachments = []; renderAttachments(); }
function renderAttachments() {
  $('#attachments').innerHTML = state.attachments.map((a, i) => {
    const x = `<button class="x" data-i="${i}" title="Remove">${I.x}</button>`;
    if (a.kind === 'image') return `<div class="att att-img"><img src="data:image/*;base64,${a.data}" alt="">${x}${a.status === 'ready' ? `<button class="att-ocr" data-ocr="${i}" title="Turn the math in this picture (handwritten or typed) into editable LaTeX">${a.ocr ? '<span class="spinner"></span>' : 'To LaTeX'}</button>` : ''}</div>`;
    if (a.kind === 'folder') {
      const ready = a.files.filter(f => f.status === 'ready').length, reading = a.files.some(f => f.status === 'reading');
      const meta = (reading ? `Reading ${ready} of ${a.files.length} files…` : `${a.files.length} files · ${fmtTokens(a)}`) + (a.skipped ? ` · ${a.skipped} skipped` : '');
      return `<div class="att"><div class="doc-chip"><div class="ic">${reading ? '<span class="spinner"></span>' : I.folder}</div><div><div class="nm">${esc(a.name)}/</div><div class="mt">${esc(meta)}</div></div></div>${x}</div>`;
    }
    const meta = a.status === 'reading' ? 'Reading…' : a.status === 'error' ? a.error : a.kind === 'pdf' ? `${a.pageCount} page${a.pageCount === 1 ? '' : 's'} · ${fmtTokens(a)}` : fmtTokens(a);
    return `<div class="att"><div class="doc-chip"><div class="ic${a.kind === 'pdf' ? ' pdf' : ''}">${a.status === 'reading' ? '<span class="spinner"></span>' : I.file}</div><div><div class="nm">${esc(a.name)}</div><div class="mt">${esc(meta)}</div></div></div>${x}</div>`;
  }).join('');
  updateChrome();
}
function fmtTokens(a) {
  const t = a.kind === 'folder' ? a.files.reduce((s, f) => s + (f.kind === 'image' ? IMG_TOKENS : estTokens(docText(f) || '')), 0) : estTokens(a.kind === 'pdf' ? (a.pages || []).map(p => p.text).join('\n') : a.text);
  return t > 1000 ? `~${Math.round(t / 1000)}K tokens` : `~${t} tokens`;
}
$('#attachments').onclick = e => { const o = e.target.closest('.att-ocr'); if (o) { imageToLatex(+o.dataset.ocr); return; } const b = e.target.closest('.x'); if (b) { state.attachments.splice(+b.dataset.i, 1); renderAttachments(); return; } const im = e.target.closest('.att img'); if (im) openLightbox(im.src); };
$('#attachBtn').onclick = () => $('#fileInput').click();
$('#attachFolderBtn').onclick = () => $('#folderInput').click();
$('#folderInput').onchange = e => { addFolder(e.target.files); e.target.value = ''; };
$('#fileInput').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
input.addEventListener('paste', e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); addFiles(f); } });
const comp = $('#composer');
['dragenter', 'dragover'].forEach(t => document.addEventListener(t, e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); comp.classList.add('drag'); } }));
['dragleave', 'drop'].forEach(t => document.addEventListener(t, e => { if (t === 'dragleave' && e.relatedTarget) return; comp.classList.remove('drag'); }));
document.addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } });

function addFiles(files, into) {
  for (const f of files) {
    const a = readFileInto(f, into);
    if (a && !into) state.attachments.push(a);
  }
  renderAttachments();
}
/* Read one file into an attachment object (image, PDF or text). Returns null for unsupported files. */
function readFileInto(f, quiet) {
    const a = { name: quiet ? (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name : f.name, status: 'reading' };
    if (f.type.startsWith('image/')) {
      if (!state.caps.vision) { if (!quiet) toast(`This model can't see images. Pick one that can (gemma4 can).`); return null; }
      a.kind = 'image';
      const r = new FileReader();
      r.onload = () => { a.data = String(r.result).split(',')[1]; a.status = 'ready'; renderAttachments(); };
      r.readAsDataURL(f);
    } else if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      a.kind = 'pdf'; readPdf(f, a);
    } else if (TEXT_EXT.test(f.name) || f.type.startsWith('text/')) {
      a.kind = 'text';
      if (f.size > 20e6) { a.status = 'error'; a.error = 'Too big (max 20 MB)'; }
      else f.text().then(t => { a.text = t; a.status = 'ready'; renderAttachments(); });
    } else {
      if (!quiet) toast(`Can't read ${f.name} yet. Save it as PDF or text and attach that.`); return null;
    }
    return a;
}

/* A whole folder: every readable file inside it (code, text, PDFs, images), skipping build and dependency folders. */
const SKIP_DIRS = /(^|\/)(node_modules|\.git|\.svn|\.hg|dist|build|out|bin|obj|\.next|\.venv|venv|env|__pycache__|\.idea|\.vscode|target|\.cache|coverage)(\/|$)/i;
function addFolder(fileList) {
  const all = [...fileList]; if (!all.length) return;
  const root = (all[0].webkitRelativePath || '').split('/')[0] || 'folder';
  const folder = { kind: 'folder', name: root, files: [], skipped: 0, status: 'reading' };
  let bytes = 0;
  for (const f of all) {
    const rel = f.webkitRelativePath || f.name;
    if (SKIP_DIRS.test(rel) || f.size > 30e6 || bytes > 400e6) { folder.skipped++; continue; }
    const a = readFileInto(f, true);
    if (!a) { folder.skipped++; continue; }
    bytes += f.size; folder.files.push(a);
  }
  if (!folder.files.length) { toast(`Nothing readable in ${root}`); return; }
  state.attachments.push(folder); renderAttachments();
  const tick = setInterval(() => { renderAttachments(); if (!folder.files.some(f => f.status === 'reading')) { clearInterval(tick); folder.status = 'ready'; renderAttachments(); } }, 700);
  toast(`Reading ${folder.files.length} files from ${root}${folder.skipped ? ` (${folder.skipped} skipped)` : ''}`);
}
async function readPdf(file, a) {
  try {
    const r = await fetch('/api/pdf/read?images=60', { method: 'POST', headers: H, body: file });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Could not read the PDF');
    a.pages = j.pages; a.pageCount = j.pageCount; a.status = 'ready';
    if (!a.pages.some(p => p.text.trim()) && !state.caps.vision) a.error = 'No readable text';
  } catch (e) { a.status = 'error'; a.error = e.message; }
  renderAttachments();
}

/* ---------- turning attachments into model input ---------- */
const docText = d => d.kind === 'pdf' ? d.pages.map(p => `--- Page ${p.page} ---\n${(p.text || '').trim() || '(no text on this page)'}`).join('\n\n') : d.text;
const wrapDoc = (name, body, note) => `<document name="${name}"${note ? ` note="${note}"` : ''}>\n${body}\n</document>`;

/* Fits the attached files into the model's memory. Small files go in whole (text plus page images).
   Files too big for one pass are split into parts, each part is condensed into notes, and the notes
   are merged (repeatedly if needed) until the whole document fits. */
async function prepareDocs(m, key, signal, progress) {
  const vision = !!state.caps.vision, pend = m.pendingDocs || []; delete m.pendingDocs;
  // Folders become their files (images from folders are only sent when there are a few and the model can see).
  const docs = pend.flatMap(a => a.kind === 'folder' ? a.files.filter(f => f.status === 'ready' && f.kind !== 'image').map(f => ({ ...f, name: a.name + '/' + f.name })) : [a]).filter(d => d.status !== 'error');
  const folderImgs = vision ? pend.filter(a => a.kind === 'folder').flatMap(a => a.files.filter(f => f.kind === 'image' && f.status === 'ready').map(f => f.data)) : [];
  if (folderImgs.length && folderImgs.length <= 8) m.images = [...(m.images || []), ...folderImgs];
  try {
    const ctx = modelContext(key), budget = Math.floor(ctx * 0.5);
    let remaining = budget - (m.images || []).length * IMG_TOKENS - estTokens(m.content);
    const out = [], extra = [];
    // Many files that don't fit together: read them all as one collection, condense in parts, then combine.
    const totalCost = docs.reduce((s, d) => s + estTokens(docText(d)), 0);
    if (docs.length > 3 && totalCost > remaining) {
      if (canSearch(m.content)) {
        const r = await searchDocuments(docs, m.content, signal, progress, remaining);
        if (r) { m.docText = r.text; extra.push(...r.images); m.docs.forEach(d => { d.searched = r.picked; }); if (extra.length) m.images = [...(m.images || []), ...extra]; return; }
      }
      const index = docs.map(d => `- ${d.name}${d.kind === 'pdf' ? ` (${d.pageCount} pages)` : ''}`).join('\n');
      const r = await condenseDocument({ kind: 'multi', name: `${docs.length} files`, docs }, m.content, key, signal, progress, Math.max(remaining - estTokens(index), 1500));
      m.docText = wrapDoc(`${docs.length} files`, `Files included:\n${index}\n\n${r.notes}`, `${docs.length} files were too much to read at once, so they were read in ${r.parts} parts and condensed into these notes, which cover all of them.`);
      m.docs.forEach(d => { d.condensed = r.parts; });
      return;
    }
    for (let di = 0; di < docs.length; di++) {
      const d = docs[di], text = docText(d), share = Math.max(Math.floor(remaining / (docs.length - di)), 1500);
      let imgs = vision && d.kind === 'pdf' ? d.pages.filter(p => p.image).map(p => p.image) : [];
      const textCost = estTokens(text);
      if (textCost + imgs.length * IMG_TOKENS > share && imgs.length) {
        // Keep pictures only for pages that are mostly visual (charts, photos, scans with little text).
        imgs = d.pages.filter(p => p.image && (p.text || '').trim().length < 400).slice(0, 8).map(p => p.image);
        if (textCost + imgs.length * IMG_TOKENS > share) imgs = [];
      }
      if (textCost + imgs.length * IMG_TOKENS <= share) {
        out.push(wrapDoc(d.name, text)); extra.push(...imgs);
        remaining -= textCost + imgs.length * IMG_TOKENS;
      } else {
        if (canSearch(m.content)) {
          const sr = await searchDocuments([d], m.content, signal, progress, share);
          if (sr) {
            out.push(sr.text); extra.push(...sr.images);
            const meta = m.docs.find(x => d.name === x.name || d.name.startsWith(x.name + '/')); if (meta) meta.searched = sr.picked;
            remaining -= estTokens(sr.text) + sr.images.length * IMG_TOKENS; continue;
          }
        }
        const r = await condenseDocument(d, m.content, key, signal, progress, share);
        out.push(wrapDoc(d.name, r.notes, `This document was too long to read in one go, so it was read in ${r.parts} parts and condensed into these notes, which cover all of it.`));
        const meta = m.docs.find(x => d.name === x.name || d.name.startsWith(x.name + '/')); if (meta) meta.condensed = r.parts;
        remaining -= estTokens(r.notes);
      }
    }
    m.docText = out.join('\n\n');
    if (extra.length) m.images = [...(m.images || []), ...extra];
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error('Couldn\'t read the attached file: ' + e.message);
  }
}

/* ---------- meaning-based search (local embeddings) ----------
   For a specific question about files that are too big to read whole, Intern finds the most relevant
   passages with an embedding model (e.g. qwen3-embedding) instead of condensing everything. */
const embedModel = () => { const n = state.ollamaNames || []; return n.find(x => /^qwen3-embedding/.test(x)) || n.find(x => /embeddinggemma|nomic-embed|mxbai-embed|bge-m3|embed/i.test(x)) || null; };
const wantsWhole = q => !q || !q.trim() || /\b(summar\w*|overview|whole|entire|everything|all of (it|them|this)|tl;?dr|outline|key (points|takeaways)|review (it|this|the)|go through)\b/i.test(q);
const canSearch = q => !!embedModel() && !wantsWhole(q) && profile() !== 'quality';   // Best quality reads whole documents
async function embedTexts(texts, signal, onBatch) {
  const out = [], model = embedModel(), B = 24;
  for (let i = 0; i < texts.length; i += B) {
    const r = await fetch(OLLAMA + '/api/embed', { method: 'POST', signal, body: JSON.stringify({ model, input: texts.slice(i, i + B).map(t => t.slice(0, 6000)), truncate: true, keep_alive: KEEP_ALIVE }) });
    const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || 'embedding failed');
    out.push(...j.embeddings); if (onBatch) onBatch(Math.min(i + B, texts.length), texts.length);
  }
  return out;
}
const cosine = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) || 1); };
async function searchDocuments(docs, question, signal, progress, budget) {
  try {
    const vision = !!state.caps.vision, chunks = [];
    for (const d of docs) {
      if (d.kind === 'pdf') d.pages.forEach(p => splitText((p.text || '').trim() || '(no text on this page)', 380).forEach((t, k) => chunks.push({ doc: d.name, label: `page ${p.page}`, text: t, image: k === 0 && vision && p.image && (p.text || '').trim().length < 400 ? p.image : null })));
      else splitText(d.text, 380).forEach((t, k, all) => chunks.push({ doc: d.name, label: all.length > 1 ? `part ${k + 1} of ${all.length}` : '', text: t }));
    }
    if (chunks.length < 3) return null;
    const name = docs.length === 1 ? docs[0].name : `${docs.length} files`;
    progress(`Searching ${name} by meaning: indexing…`);
    const vecs = await embedTexts(chunks.map(c => `${c.doc} ${c.label}\n${c.text}`), signal, (n, t) => progress(`Searching ${name} by meaning: ${Math.round(n / t * 100)}%`));
    const [qv] = await embedTexts([question], signal);
    chunks.forEach((c, i) => { c.score = cosine(qv, vecs[i]); c.i = i; });
    // Take the best passages (plus their neighbours for context) until the space is used.
    const ranked = [...chunks].sort((a, b) => b.score - a.score), picked = new Set(); let used = 0, imgs = [];
    for (const c of ranked) {
      for (const j of [c.i, c.i + 1, c.i - 1]) {
        const n = chunks[j]; if (!n || picked.has(j) || n.doc !== c.doc) continue;
        const cost = estTokens(n.text) + 20 + (n.image ? IMG_TOKENS : 0);
        if (used + cost > budget) continue;
        picked.add(j); used += cost; if (n.image && imgs.length < 6) imgs.push(n.image);
        if (j !== c.i) break;
      }
      if (used > budget * 0.95) break;
    }
    const body = [...picked].sort((a, b) => a - b).map(j => chunks[j]).map(c => `[${docs.length > 1 ? c.doc + ', ' : ''}${c.label || 'text'}]\n${c.text}`).join('\n\n');
    const pages = new Set([...picked].map(j => chunks[j].doc + chunks[j].label)).size;
    return { picked: pages, images: imgs, text: wrapDoc(name, body, `Too long to read whole, so these are the ${pages} most relevant passages to the question, found by searching all of it by meaning. If the answer isn't here, say so and suggest asking for a summary instead.`) };
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    console.warn('search failed, falling back to condensing', e); return null;
  }
}

const MAP_SYS = 'You turn one part of a long document into dense, faithful notes. Never invent anything. Write in the document\'s language.';
const REDUCE_SYS = 'You merge notes taken from consecutive parts of one document into a single set of notes. Never invent anything.';
async function condenseDocument(d, question, key, signal, progress, target) {
  const ctx = modelContext(key), chunkBudget = Math.max(1200, Math.floor(ctx * 0.42)), vision = !!state.caps.vision;
  // 1. Split into units (pages, or paragraphs for text files), then pack units into parts that fit.
  const unitsOf = (doc, prefix) => doc.kind === 'pdf'
    ? doc.pages.map(p => ({ label: `${prefix}page ${p.page}`, text: (p.text || '').trim(), image: vision && p.image && (p.text || '').trim().length < 400 ? p.image : null }))
    : splitText(doc.text, Math.floor(chunkBudget / 3)).map((t, i, all) => ({ label: all.length > 1 ? `${prefix}section ${i + 1}` : prefix.replace(/, $/, '') || 'text', text: t }));
  let units = d.kind === 'multi' ? d.docs.flatMap(doc => unitsOf(doc, doc.name + ', ')) : unitsOf(d, '');
  units = units.flatMap(u => estTokens(u.text) > chunkBudget * 0.9 ? splitText(u.text, Math.floor(chunkBudget * 0.8)).map((t, i) => ({ ...u, text: t, image: i ? null : u.image })) : [u]);
  const parts = []; let cur = null;
  for (const u of units) {
    const cost = estTokens(u.text) + (u.image ? IMG_TOKENS : 0);
    if (!cur || cur.cost + cost > chunkBudget || (u.image && cur.images.length >= 4)) { cur = { units: [], images: [], cost: 0 }; parts.push(cur); }
    cur.units.push(u); cur.cost += cost; if (u.image) cur.images.push(u.image);
  }
  // 2. Condense each part, steered by what the user asked.
  const ask = question ? `The user's request about this document: "${question}"` : 'The user wants to understand the whole document.';
  const notes = [];
  for (let i = 0; i < parts.length; i++) {
    progress(`Reading ${d.name}: part ${i + 1} of ${parts.length}…`);
    const p = parts[i], range = p.units[0].label + (p.units.length > 1 ? ' to ' + p.units[p.units.length - 1].label : '');
    const body = p.units.map(u => `[${u.label}]\n${u.text || '(no text, see image)'}`).join('\n\n');
    const n = await llmComplete(key, [{ role: 'system', content: MAP_SYS }, { role: 'user', content:
      `Document "${d.name}", part ${i + 1} of ${parts.length} (${range}).\n${ask}\n\nWrite compact bullet-point notes on this part. Keep every key fact, number, name, date, definition, table row and conclusion, plus anything relevant to the request. Briefly describe important charts, figures or images. Mention page numbers for important points. Only note what this part contains. Never write that something is missing or not mentioned; other parts are read separately.\n\n<part>\n${body}\n</part>`,
      images: p.images }], signal);
    notes.push(`## Part ${i + 1} (${range})\n${n.trim()}`);
  }
  // 3. Merge notes until they fit the space the document is allowed to take.
  let merged = notes, level = 0;
  while (estTokens(merged.join('\n\n')) > target && level < 4) {
    level++;
    const groups = []; let g = [], cost = 0;
    for (const n of merged) { const c = estTokens(n); if (g.length && cost + c > chunkBudget) { groups.push(g); g = []; cost = 0; } g.push(n); cost += c; }
    if (g.length) groups.push(g);
    const perGroup = Math.max(300, Math.floor(target / groups.length));
    const next = [];
    for (let i = 0; i < groups.length; i++) {
      progress(`Combining notes on ${d.name} (${i + 1} of ${groups.length})…`);
      const out = await llmComplete(key, [{ role: 'system', content: REDUCE_SYS }, { role: 'user', content:
        `${ask}\n\nMerge these notes into one organized set of notes, about ${Math.round(perGroup * 0.7)} words at most. Remove repetition but keep every distinct fact, number, name and date, and anything relevant to the request. Keep page references.\n\n${groups[i].join('\n\n')}` }], signal);
      next.push(groups.length > 1 ? `## Notes ${i + 1} of ${groups.length}\n${out.trim()}` : out.trim());
    }
    merged = next;
    if (groups.length === 1) break;
  }
  return { notes: merged.join('\n\n'), parts: parts.length };
}
function splitText(text, maxTokens) {
  const maxChars = Math.max(800, Math.floor(maxTokens * 3.6)), out = [];
  let buf = '';
  for (const para of String(text || '').split(/\n\s*\n/)) {
    if (buf && buf.length + para.length + 2 > maxChars) { out.push(buf); buf = ''; }
    if (para.length > maxChars) { for (let i = 0; i < para.length; i += maxChars) out.push(para.slice(i, i + maxChars)); continue; }
    buf += (buf ? '\n\n' : '') + para;
  }
  if (buf) out.push(buf);
  return out;
}
async function llmComplete(key, messages, signal) {
  if (key.startsWith('lms:')) {
    const id = key.slice(4), loyal = id === LOYAL;
    if (loyal) { await freeOllamaMemory(); await ensureLmsLoaded(id); }
    const r = await fetch(lmsBase(id) + '/v1/chat/completions', { method: 'POST', signal, headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({
      model: id, temperature: 0.2, ...(loyal ? { chat_template_kwargs: { enable_thinking: false } } : {}), messages: messages.map(m => ({ role: m.role, content: m.images && m.images.length
        ? [{ type: 'text', text: m.content }, ...m.images.map(b => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b } }))] : m.content })) }) });
    const j = await r.json(); if (!r.ok) throw new Error((j.error && (j.error.message || j.error)) || lmsApp(id) + ' error');
    return j.choices[0].message.content || '';
  }
  const r = await fetch(OLLAMA + '/api/chat', { method: 'POST', signal, body: JSON.stringify({
    model: ollamaRunName(key.slice(7)), stream: false, think: false, keep_alive: KEEP_ALIVE, options: { temperature: 0.2 },
    messages: messages.map(m => ({ role: m.role, content: m.content, ...(m.images && m.images.length ? { images: m.images } : {}) })) }) });
  const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || 'Ollama error');
  return (j.message && j.message.content) || '';
}

/* ---------- files out ---------- */
const EXT = { html: 'html', htm: 'html', csv: 'csv', tsv: 'tsv', svg: 'svg', json: 'json', markdown: 'md', md: 'md', python: 'py', py: 'py', javascript: 'js', js: 'js',
  typescript: 'ts', ts: 'ts', tsx: 'tsx', jsx: 'jsx', css: 'css', xml: 'xml', yaml: 'yml', yml: 'yml', sql: 'sql', sh: 'sh', bash: 'sh', shell: 'sh', powershell: 'ps1', ps1: 'ps1',
  bat: 'bat', java: 'java', c: 'c', cpp: 'cpp', 'c++': 'cpp', cs: 'cs', csharp: 'cs', go: 'go', rust: 'rs', rs: 'rs', ruby: 'rb', rb: 'rb', php: 'php', txt: 'txt', text: 'txt', plaintext: 'txt', mermaid: 'mmd', ini: 'ini', toml: 'toml' };
function fileButtons(lang) {
  if (lang === 'image') return `<button class="dl" data-act="dl-gen">${I.download}<span>PNG</span></button><button data-act="reveal-gen" title="Show in the images folder">${I.folder}</button>`;
  if (lang === 'chart' || lang === 'mermaid') return `<button class="dl" data-act="dl-vis-svg">${I.download}<span>SVG</span></button><button class="dl" data-act="dl-vis-png">${I.download}<span>PNG</span></button>`;
  const ext = EXT[lang] || (lang && /^[a-z0-9]{1,5}$/.test(lang) ? lang : 'txt');
  let b = `<button class="dl" data-act="dl" title="Download as .${ext}">${I.download}<span>.${ext}</span></button>`;
  if (ext === 'html' || ext === 'md') b += `<button class="dl" data-act="dl-pdf">${I.download}<span>PDF</span></button>`;
  if (ext === 'csv' || ext === 'tsv') b += `<button class="dl" data-act="dl-xlsx" title="Excel workbook (also opens in Google Sheets)">${I.table}<span>Excel</span></button>`;
  if (ext === 'svg') b += `<button class="dl" data-act="dl-png">${I.download}<span>PNG</span></button>`;
  return b;
}
/* Every file goes straight into your Downloads folder, and File Explorer opens with it selected. */
async function download(blob, name) {
  try {
    const r = await fetch('/api/save?name=' + encodeURIComponent(name), { method: 'POST', headers: H, body: blob });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || 'save failed');
    toast(`Saved ${j.name} to Downloads`);
  } catch (e) {
    // Fallback: the browser's own download.
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    toast(`Saved ${name} to your Downloads folder`);
  }
}
const stem = (filename, fallback) => (filename || fallback || 'intern-file').replace(/\.[A-Za-z0-9]{1,6}$/, '').replace(/[\\/:*?"<>|]+/g, '-');

function handleFileAction(act, btn) {
  const box = btn.closest('.code');
  const code = box ? box.querySelector('pre code').textContent : '';
  const lang = box ? box.dataset.lang : '', fname = box ? box.dataset.filename : '';
  const ext = EXT[lang] || (lang && /^[a-z0-9]{1,5}$/.test(lang) ? lang : 'txt');
  switch (act) {
    case 'copy-code': copyText(code, btn); return true;
    case 'view-preview': case 'view-code':
      box.classList.toggle('view-preview', act === 'view-preview'); box.classList.toggle('view-code', act === 'view-code');
      box.querySelectorAll('.seg.tiny button').forEach(b => b.classList.toggle('on', b === btn)); return true;
    case 'install-mermaid': installMermaid(btn); return true;
    case 'dl-vis-svg': case 'dl-vis-png': {
      const svgEl = box.querySelector('.visual-out svg'); if (!svgEl) { toast('Nothing to download yet'); return true; }
      let svg = svgEl.outerHTML; if (!/xmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      svg = chartForExport(svg); const name = stem(fname, lang === 'chart' ? 'chart' : 'diagram');
      if (act === 'dl-vis-svg') download(new Blob([svg], { type: 'image/svg+xml' }), name + '.svg');
      else svgToPng(svg).then(b => download(b, name + '.png')).catch(e => toast(e.message));
      return true;
    }
    case 'dl': {
      const type = { html: 'text/html', csv: 'text/csv', svg: 'image/svg+xml', json: 'application/json' }[ext] || 'text/plain';
      download(new Blob([ext === 'csv' ? '﻿' + code : code], { type: type + ';charset=utf-8' }), stem(fname, lang) + '.' + ext); return true;
    }
    case 'dl-xlsx': download(makeXlsx([{ name: stem(fname, 'Sheet1'), rows: parseCsv(code, ext === 'tsv' ? '\t' : null) }]), stem(fname, 'spreadsheet') + '.xlsx'); return true;
    case 'dl-pdf': {
      const html = ext === 'html' ? code : pdfDocument(stem(fname, 'document'), cleanForPdf(md(code)));
      makePdf(html, stem(fname, 'document') + '.pdf', btn); return true;
    }
    case 'dl-png': svgToPng(code).then(b => download(b, stem(fname, 'image') + '.png')).catch(e => toast(e.message)); return true;
    case 'preview': $('#previewTitle').textContent = fname || 'Preview'; $('#previewFrame').srcdoc = code; $('#previewBox').classList.add('show'); return true;
    case 'table-csv': case 'table-xlsx': {
      const rows = tableRows(btn.closest('.table-tools').previousElementSibling);
      if (act === 'table-csv') download(new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' }), 'table.csv');
      else download(makeXlsx([{ name: 'Table', rows }]), 'table.xlsx');
      return true;
    }
  }
  return false;
}
const tableRows = wrap => [...wrap.querySelectorAll('tr')].map(tr => [...tr.children].map(td => td.textContent.trim()));

function cleanForPdf(html) {
  const div = document.createElement('div'); div.innerHTML = html;
  div.querySelectorAll('.code-head button, .table-tools').forEach(n => n.remove());
  return div.innerHTML;
}
function pdfDocument(title, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{margin:18mm 16mm}body{font:11pt/1.6 "Segoe UI",system-ui,sans-serif;color:#1a1a1a;max-width:760px;margin:0 auto}
h1,h2,h3,h4{line-height:1.3;margin:1.2em 0 .5em}h1{font-size:20pt}h2{font-size:15pt}h3{font-size:12.5pt}
p{margin:0 0 .8em}code{font:9.5pt Consolas,monospace;background:#f3f2ef;padding:1px 4px;border-radius:3px}
.code{border:1px solid #ddd;border-radius:6px;margin:0 0 1em;break-inside:avoid}.code-head{font:9pt "Segoe UI";color:#666;padding:4px 10px;border-bottom:1px solid #ddd}
pre{margin:0;padding:10px;white-space:pre-wrap;font:9pt/1.5 Consolas,monospace}pre code{background:none;padding:0}
table{border-collapse:collapse;width:100%;margin:0 0 1em;font-size:10pt}th,td{border:1px solid #ccc;padding:5px 8px;text-align:left;vertical-align:top}th{background:#f0efeb}
blockquote{border-left:3px solid #ccc;margin:0 0 1em;padding-left:12px;color:#555}img{max-width:100%}a{color:#2f6f60}
</style></head><body>${body}</body></html>`;
}
async function makePdf(html, name, btn) {
  toast('Making the PDF…', 8000);
  try {
    const r = await fetch('/api/pdf/make', { method: 'POST', headers: H, body: html });
    if (!r.ok) { let t = await r.text(); try { t = JSON.parse(t).error; } catch {} throw new Error(t || 'PDF failed'); }
    download(await r.blob(), name);
  } catch (e) { toast('Could not make the PDF: ' + e.message, 5000); }
}
function saveMessagePdf(chat, m) {
  const content = m.agent ? agentText(m) : m.content;
  const title = chat.title || 'Intern answer';
  makePdf(pdfDocument(title, cleanForPdf(md(content))), stem(title.slice(0, 60), 'answer') + '.pdf');
}
function saveMessageXlsx(m) {
  const sheets = [];
  const re = /```\s*(csv|tsv)([^\n]*)\n([\s\S]*?)```/gi; let x;
  while ((x = re.exec(m.content))) { const info = parseInfo(x[1] + x[2]); sheets.push({ name: stem(info.filename, 'Sheet' + (sheets.length + 1)), rows: parseCsv(x[3], x[1].toLowerCase() === 'tsv' ? '\t' : null) }); }
  const div = document.createElement('div'); div.innerHTML = md(m.content.replace(/```[\s\S]*?```/g, ''));
  div.querySelectorAll('.table-wrap').forEach((w, i) => sheets.push({ name: 'Table ' + (i + 1), rows: tableRows(w) }));
  if (!sheets.length) { toast('No tables in this answer'); return; }
  download(makeXlsx(sheets), 'intern-tables.xlsx');
}

/* CSV */
function parseCsv(text, delim) {
  text = String(text || '').replace(/^﻿/, '');
  if (!delim) { const first = text.split('\n')[0]; delim = (first.split('\t').length > first.split(',').length) ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ','); }
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"' && f === '') q = true;
    else if (c === delim) { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.length > 1 || r[0].trim() !== '');
}
const toCsv = rows => rows.map(r => r.map(v => /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(',')).join('\r\n');

/* XLSX (Excel / Google Sheets): a minimal Office Open XML workbook, zipped right here. */
function makeXlsx(sheets) {
  const xmlEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const colName = n => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const used = new Set();
  sheets = sheets.map((s, i) => {
    let name = (s.name || 'Sheet' + (i + 1)).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31).trim() || 'Sheet' + (i + 1);
    while (used.has(name.toLowerCase())) name = name.slice(0, 28) + ' ' + (i + 1);
    used.add(name.toLowerCase()); return { name, rows: s.rows };
  });
  const sheetXml = rows => {
    const widths = [];
    rows.forEach(r => r.forEach((v, c) => { widths[c] = Math.min(60, Math.max(widths[c] || 8, String(v).length + 2)); }));
    const body = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => {
      const ref = colName(ci) + (ri + 1), st = ri === 0 ? ' s="1"' : '', t = String(v).trim();
      return /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(t) && ri > 0 ? `<c r="${ref}"${st}><v>${t}</v></c>` : `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    }).join('') + '</row>').join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${widths.length ? '<cols>' + widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>' : ''}<sheetData>${body}</sheetData></worksheet>`;
  };
  const NS = 'http://schemas.openxmlformats.org';
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS}/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${NS}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows)]),
  ];
  return new Blob([zipStore(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = []; let offset = 0;
  for (const [name, content] of files) {
    const nb = enc.encode(name), data = typeof content === 'string' ? enc.encode(content) : content, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true);
    h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nb, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, nb.length, true); c.setUint16(30, 0, true); c.setUint16(32, 0, true); c.setUint16(34, 0, true); c.setUint16(36, 0, true);
    c.setUint32(38, 0, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), nb);
    offset += 30 + nb.length + data.length;
  }
  const cdSize = central.reduce((s, a) => s + a.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)]);
}

/* SVG -> PNG */
async function svgToPng(svg) {
  if (!/xmlns=/.test(svg)) svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('This SVG could not be drawn as an image')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024, scale = Math.max(1, 1600 / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/png'));
}
