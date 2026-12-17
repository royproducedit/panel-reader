var __d=window.__d=window.__d||{};
__d['db.js']=function(exports,__r){
const NAMES = { kv: 'k', manga: 'id', read: 'id', history: 'id', updates: 'id', files: 'id', panels: 'id' };
let dbp;
function open() {
return (dbp ??= new Promise((ok, fail) => {
const r = indexedDB.open('panel-reader', 1);
r.onupgradeneeded = () => { for (const [n, k] of Object.entries(NAMES)) r.result.createObjectStore(n, { keyPath: k }); };
r.onsuccess = () => ok(r.result);
r.onerror = () => fail(r.error);
}));
}
async function run(store, mode, fn) {
const db = await open();
return new Promise((ok, fail) => {
const tx = db.transaction(store, mode);
const req = fn(tx.objectStore(store));
tx.oncomplete = () => ok(req?.result);
tx.onerror = () => fail(tx.error);
});
}
const db = {
get: (s, k) => run(s, 'readonly', (o) => o.get(k)),
put: (s, v) => run(s, 'readwrite', (o) => o.put(v)),
del: (s, k) => run(s, 'readwrite', (o) => o.delete(k)),
all: (s) => run(s, 'readonly', (o) => o.getAll()),
clear: (s) => run(s, 'readwrite', (o) => o.clear()),
};
const kv = {
async get(k, fallback) { try { const r = await db.get('kv', k); return r ? r.v : fallback; } catch { return fallback; } },
async set(k, v) { try { await db.put('kv', { k, v }); } catch { /* storage unavailable */ } },
};
exports.db=db;exports.kv=kv;
};
__d['platform.js']=function(exports,__r){
const {createWebSpeechTts}=__r('engine/reader/src/adapters/webspeech.js');
const {createVoiceInput}=__r('engine/reader/src/adapters/voice-input.js');
const {createHeadInput}=__r('engine/reader/src/adapters/head-input.js');
const {db, kv}=__r('db.js');
const {viaProxy}=__r('sources.js');
const loadScript = (src) => new Promise((ok, fail) => {
const s = document.createElement('script');
s.src = src; s.onload = ok; s.onerror = () => fail(new Error('Could not load ' + src));
document.head.append(s);
});
function ocrLoader() {
let p = null;
return () => (p ??= (async () => {
try {
if (!window.Tesseract) await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
const worker = await window.Tesseract.createWorker('eng');
let chain = Promise.resolve();
return {
name: 'tesseract',
read(image) {
const run = chain.then(async () => {
const { data } = await worker.recognize(image);
return (data.paragraphs || []).map((q) => ({ text: q.text, conf: q.confidence, x0: q.bbox.x0, y0: q.bbox.y0, x1: q.bbox.x1, y1: q.bbox.y1 }));
});
chain = run.catch(() => {});
return run;
},
};
} catch { p = null; return null; }
})());
}
async function openArchive(file) {
if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return null;
const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
return Array.from({ length: doc.numPages }, (_, n) => ({
name: 'page-' + (n + 1),
async blob() {
const page = await doc.getPage(n + 1);
const vp = page.getViewport({ scale: 2 });
const c = document.createElement('canvas');
c.width = Math.round(vp.width); c.height = Math.round(vp.height);
await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('PDF page failed'))), 'image/png'));
},
}));
}
function pickFilesDialog(accept = '.cbz,.zip,.pdf,image/*') {
return new Promise((resolve) => {
const i = document.createElement('input');
i.type = 'file'; i.accept = accept; i.multiple = true;
i.onchange = () => resolve([...i.files]);
i.addEventListener('cancel', () => resolve([]));
i.click();
});
}
function createPlatform(web) {
return {
kind: 'web',
tts: createWebSpeechTts(),
ocr: ocrLoader(),
pickFiles: () => pickFilesDialog(),
openArchive,
fetchPage: async (url) => {
let r;
try { r = await fetch(url); } catch { r = await fetch(viaProxy(url)); }
if (!r.ok) throw new Error('HTTP ' + r.status);
return r.blob();
},
store: {
get: (k, f) => kv.get(k, f),
set: (k, v) => kv.set(k, v),
},
panelCache: {
async get(book, page, rtl) { try { return (await db.get('panels', `${book}|${page}|${rtl ? 1 : 0}`))?.panels ?? null; } catch { return null; } },
async set(book, page, rtl, panels) { try { await db.put('panels', { id: `${book}|${page}|${rtl ? 1 : 0}`, panels }); } catch { /* ignore */ } },
},
voiceInput: createVoiceInput(),
headInput: createHeadInput({
wasmBase: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
modelUrl: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
}),
getWebBook: async () => web.book,
moreWebPages: async () => (web.more ? web.more() : []),
};
}
exports.pickFilesDialog=pickFilesDialog;exports.createPlatform=createPlatform;
};
__d['sources.js']=function(exports,__r){
const {kv}=__r('db.js');
let proxyTpl = '';
const setProxy = (t) => { proxyTpl = (t || '').trim(); };
const viaProxy = (url) => (proxyTpl && proxyTpl.includes('{url}') ? proxyTpl.replace('{url}', encodeURIComponent(url)) : url);
async function getJson(url, proxy = true) {
const r = await fetch(proxy ? viaProxy(url) : url);
if (!r.ok) throw new Error('HTTP ' + r.status);
return r.json();
}
const MD = 'https://api.mangadex.org';
const RATINGS = '&contentRating[]=safe&contentRating[]=suggestive';
function mdTitle(a) {
const t = a.title || {};
return t.en || Object.values(t)[0] || (a.altTitles || []).map((x) => x.en).find(Boolean) || 'Untitled';
}
function mdCover(m) {
const c = (m.relationships || []).find((r) => r.type === 'cover_art');
return c?.attributes?.fileName ? `https://uploads.mangadex.org/covers/${m.id}/${c.attributes.fileName}.256.jpg` : '';
}
function mdList(j, limit) {
return {
items: (j.data || []).map((m) => ({ mangaId: m.id, title: mdTitle(m.attributes), cover: mdCover(m) })),
hasNext: (j.offset || 0) + (j.data || []).length < (j.total || 0) && (j.data || []).length >= Math.min(limit, 1),
};
}
const mdPageUrl = (order, page, extra = '') =>
`${MD}/manga?limit=20&offset=${(page - 1) * 20}&includes[]=cover_art&availableTranslatedLanguage[]=en${RATINGS}&${order}${extra}`;
const mangadex = {
id: 'mangadex', name: 'MangaDex', lang: 'en', builtin: true,
popular: async (p) => mdList(await getJson(mdPageUrl('order[followedCount]=desc', p)), 20),
latest: async (p) => mdList(await getJson(mdPageUrl('order[latestUploadedChapter]=desc', p)), 20),
search: async (q, p) => mdList(await getJson(mdPageUrl('order[relevance]=desc', p, '&title=' + encodeURIComponent(q))), 20),
async details(id) {
const j = await getJson(`${MD}/manga/${id}?includes[]=cover_art&includes[]=author`);
const m = j.data, a = m.attributes;
const author = (m.relationships || []).filter((r) => r.type === 'author').map((r) => r.attributes?.name).filter(Boolean).join(', ');
return { title: mdTitle(a), cover: mdCover(m), author, description: (a.description?.en || '').trim(), status: a.status || '' };
},
async chapters(id) {
const out = [], seen = new Set();
for (let offset = 0; offset < 5000; offset += 500) {
const j = await getJson(`${MD}/manga/${id}/feed?limit=500&offset=${offset}&translatedLanguage[]=en&order[volume]=desc&order[chapter]=desc&includeExternalUrl=0${RATINGS}`);
for (const c of j.data || []) {
const a = c.attributes;
if (!a.pages) continue;
const dupKey = a.chapter ?? c.id;
if (seen.has(dupKey)) continue;
seen.add(dupKey);
out.push({
id: c.id,
number: a.chapter != null ? Number(a.chapter) : null,
name: (a.chapter != null ? 'Chapter ' + a.chapter : 'Oneshot') + (a.title ? ' \u2013 ' + a.title : ''),
date: Date.parse(a.publishAt || a.createdAt) || 0,
});
}
if (offset + 500 >= (j.total || 0)) break;
}
return out;
},
async pages(chapterId) {
const j = await getJson(`${MD}/at-home/server/${chapterId}`);
return j.chapter.data.map((f) => `${j.baseUrl}/data/${j.chapter.hash}/${f}`);
},
};
const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
function jsonPath(obj, path) {
if (path === '' || path === '.' || path == null) return obj;
return path.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean).reduce((o, k) => (o == null ? o : o[k]), obj);
}
function htmlGet(el, spec, base) {
if (!spec) return '';
const at = spec.lastIndexOf('@');
const sel = at >= 0 ? spec.slice(0, at) : spec;
const attr = at >= 0 ? spec.slice(at + 1) : '';
const node = sel ? el.querySelector(sel) : el;
if (!node) return '';
let v = attr ? node.getAttribute(attr) : node.textContent;
v = (v || '').trim();
if (/^(href|src|data-src|data-lazy-src|content)$/.test(attr) && v && !v.startsWith('data:')) {
try { v = new URL(v, base).href; } catch { /* keep as is */ }
}
return v;
}
async function runSpec(spec, vars, base) {
if (!spec || !spec.url) throw new Error('This source does not support that');
const url = new URL(fill(spec.url, vars), base).href;
const res = await fetch(viaProxy(url));
if (!res.ok) throw new Error('HTTP ' + res.status);
if (spec.type === 'html') {
const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
const docBase = url;
const items = spec.list ? [...doc.querySelectorAll(spec.list)] : [doc.documentElement];
return items.map((el) => Object.fromEntries(Object.entries(spec.fields || {}).map(([k, s]) => [k, htmlGet(el, s, docBase)])));
}
const json = await res.json();
const items = spec.list ? jsonPath(json, spec.list) : json;
const arr = Array.isArray(items) ? items : items ? [items] : [];
return arr.map((it) => Object.fromEntries(Object.entries(spec.fields || {}).map(([k, p]) => {
const v = jsonPath(it, p);
return [k, v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)];
})));
}
function makeJsonSource(def) {
const base = def.baseUrl;
const startPage = def.startPage ?? 1;
const list = (key) => async (q, p) => {
const spec = def[key];
const page = typeof q === 'number' ? q : p;
const rows = await runSpec(spec, { base, page: page - 1 + startPage, query: encodeURIComponent(typeof q === 'string' ? q : '') }, base);
const items = rows.filter((r) => r.id && r.title).map((r) => ({ mangaId: r.id, title: r.title, cover: r.cover || '' }));
return { items, hasNext: items.length > 0 && !spec.single };
};
return {
id: def.id, name: def.name, lang: def.lang || '', builtin: false,
popular: (p) => (def.popular ? list('popular')(p) : Promise.resolve({ items: [], hasNext: false })),
latest: (p) => (def.latest ? list('latest')(p) : Promise.resolve({ items: [], hasNext: false })),
search: (q, p) => list('search')(q, p),
async details(id) {
const r = (await runSpec(def.details, { base, id }, base))[0] || {};
return { title: r.title || '', cover: r.cover || '', author: r.author || '', description: r.description || '', status: r.status || '' };
},
async chapters(id) {
const rows = await runSpec(def.chapters, { base, id }, base);
const out = rows.filter((r) => r.id).map((r) => ({
id: r.id, name: r.name || 'Chapter ' + (r.number || ''), number: r.number ? Number(r.number) : null, date: r.date ? Date.parse(r.date) || 0 : 0,
}));
return def.chapters.reverse ? out.reverse() : out;
},
async pages(chId) {
const rows = await runSpec(def.pages, { base, id: chId }, base);
return rows.map((r) => r.url).filter(Boolean);
},
};
}
let suwa = []; const installed = new Map(); // id -> { def, source }
async function loadInstalled() {
installed.clear();
const defs = await kv.get('sources', {});
for (const def of Object.values(defs)) installed.set(def.id, { def, source: makeJsonSource(def) }); try { suwa = await __r('suwayomi.js').loadSuwayomi(); } catch { suwa = []; }
}
const allSources = () => [mangadex, ...suwa, ...[...installed.values()].map((v) => v.source)];
const sourceById = (id) => (id === 'mangadex' ? mangadex : suwa.find((s) => s.id === id) || installed.get(id)?.source);
const installedDefs = () => [...installed.values()].map((v) => v.def);
async function installSource(def) {
if (!def.id || !def.name || !def.baseUrl) throw new Error('Source file needs id, name and baseUrl');
if (def.id === 'mangadex' || def.id === 'local') throw new Error('That id is reserved');
const defs = await kv.get('sources', {});
defs[def.id] = def;
await kv.set('sources', defs);
await loadInstalled();
}
async function removeSource(id) {
const defs = await kv.get('sources', {});
delete defs[id];
await kv.set('sources', defs);
await loadInstalled();
}
async function fetchRepo(url) {
const j = await getJson(url, true);
const abs = (u) => new URL(u, url).href;
if (Array.isArray(j.sources)) {
return { name: j.name || new URL(url).hostname, url, sources: j.sources.map((s) => ({ ...s, url: abs(s.url) })) };
}
if (j.baseUrl && j.id) return { name: j.name, url, sources: [{ id: j.id, name: j.name, lang: j.lang, url, inline: j }] };
throw new Error('That link is not a source repo');
}
async function fetchSourceDef(entry) {
return entry.inline || (await getJson(entry.url, true));
}
exports.setProxy=setProxy;exports.viaProxy=viaProxy;exports.mangadex=mangadex;exports.makeJsonSource=makeJsonSource;exports.loadInstalled=loadInstalled;exports.allSources=allSources;exports.sourceById=sourceById;exports.installedDefs=installedDefs;exports.installSource=installSource;exports.removeSource=removeSource;exports.fetchRepo=fetchRepo;exports.fetchSourceDef=fetchSourceDef;
};
__d['util.js']=function(exports,__r){
function h(tag, props, ...kids) {
const el = document.createElement(tag);
for (const [k, v] of Object.entries(props || {})) {
if (v == null || v === false) continue;
if (k === 'class') el.className = v;
else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
else if (k === 'html') el.innerHTML = v;
else if (v === true) el.setAttribute(k, '');
else el.setAttribute(k, v);
}
for (const kid of kids.flat(Infinity)) {
if (kid == null || kid === false) continue;
el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
}
return el;
}
const P = {
library: '<rect x="4" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><path d="M16.5 5.2l3.4 1-3.6 13.6-3.4-1z"/>',
updates: '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v5h-5"/>',
history: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
browse: '<circle cx="12" cy="12" r="8"/><path d="M15.6 8.4l-2 5.2-5.2 2 2-5.2z"/>',
more: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.4-4.4"/>',
back: '<path d="M15 5l-7 7 7 7"/>',
bookmark: '<path d="M7 4h10v16l-5-4-5 4z"/>',
file: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/>',
check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
play: '<path d="M8 5l11 7-11 7z"/>',
pause: '<path d="M8 5v14M16 5v14"/>',
next: '<path d="M9 5l7 7-7 7"/>',
sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
close: '<path d="M6 6l12 12M18 6L6 18"/>',
plus: '<path d="M12 5v14M5 12h14"/>',
trash: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>',
};
function icon(name, size = 24) {
const s = document.createElement('span');
s.className = 'ico';
s.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
return s;
}
let toastTimer;
function toast(msg) {
const t = document.getElementById('toast');
t.textContent = msg;
t.classList.add('on');
clearTimeout(toastTimer);
toastTimer = setTimeout(() => t.classList.remove('on'), 2400);
}
const ago = (ts) => {
const d = (Date.now() - ts) / 1000;
if (d < 90) return 'Just now';
if (d < 3600) return Math.round(d / 60) + ' min ago';
if (d < 86400) return Math.round(d / 3600) + ' h ago';
if (d < 86400 * 30) return Math.round(d / 86400) + ' d ago';
return new Date(ts).toLocaleDateString();
};
exports.h=h;exports.icon=icon;exports.toast=toast;exports.ago=ago;
};
