var __d=window.__d=window.__d||{};
__d['engine/core/src/camera.js']=function(exports,__r){
function cameraFor(b, vw, vh, overview) {
const pad = overview ? 0.98 : 0.94;
const s = Math.min((vw * pad) / b.w, (vh * pad) / b.h, 6);
return { s, tx: vw / 2 - s * (b.x + b.w / 2), ty: vh / 2 - s * (b.y + b.h / 2) };
}
function holdMs(b, pageW, pageH, overview, speed) {
if (overview)
return 900 / speed;
const share = Math.sqrt((b.w * b.h) / (pageW * pageH));
return (1400 + 3000 * share) / speed;
}
function moveDuration(speed, animate, reduceMotion) {
return animate && !reduceMotion ? Math.round(700 / Math.sqrt(speed)) : 0;
}
exports.cameraFor=cameraFor;exports.holdMs=holdMs;exports.moveDuration=moveDuration;
};
__d['engine/core/src/collect.js']=function(exports,__r){
function collectImages() {
const MIN = 300; // shortest side in px: filters thumbnails, icons and banners
const LAZY = ['data-src', 'data-original', 'data-lazy-src', 'data-url', 'data-echo'];
const abs = (u) => { try {
return new URL(u, document.baseURI).href;
}
catch {
return '';
} };
const urls = [];
const seen = new Set();
let start = 0, found = false;
for (const img of Array.from(document.images)) {
let u = '', lazy = false;
for (const a of LAZY) {
const v = img.getAttribute(a);
if (v && v.trim()) {
u = v.trim();
lazy = true;
break;
}
}
if (!u)
u = img.currentSrc || img.src || '';
u = abs(u);
if (!/^(https?:|data:image\/)/i.test(u) || seen.has(u))
continue;
const r = img.getBoundingClientRect();
const w = Math.max(img.naturalWidth || 0, r.width), h = Math.max(img.naturalHeight || 0, r.height);
if (!(Math.min(w, h) >= MIN || (lazy && r.width >= MIN)))
continue;
seen.add(u);
if (!found && r.width > 0 && r.bottom > 0 && r.top < innerHeight) {
start = urls.length;
found = true;
}
urls.push(u);
}
return { urls, start, pageUrl: location.href.split('#')[0] };
}
exports.collectImages=collectImages;
};
__d['engine/core/src/commands.js']=function(exports,__r){
function parseCommand(text, speaking) {
let t = text.toLowerCase();
if (speaking) {
if (!/^\s*reader\b/.test(t))
return null;
t = t.replace(/^\s*reader\b/, '');
}
if (/\b(stop reading|stop narrating|mute|quiet)\b/.test(t))
return 'readOff';
if (/\b(read aloud|narrate|read to me)\b/.test(t))
return 'readOn';
if (/\b(next|forward|continue)\b/.test(t))
return 'next';
if (/\b(back|previous)\b/.test(t))
return 'back';
if (/\b(pause|stop|wait|hold)\b/.test(t))
return 'pause';
if (/\b(play|resume|start|read)\b/.test(t))
return 'play';
if (/\bfaster\b/.test(t))
return 'faster';
if (/\bslower\b/.test(t))
return 'slower';
return null;
}
exports.parseCommand=parseCommand;
};
__d['engine/core/src/detectors.js']=function(exports,__r){
const {detectPanels}=__r('engine/core/src/panels.js');
function toGray(img) {
const { data, width, height } = img;
const gray = new Uint8Array(width * height);
for (let p = 0, q = 0; p < gray.length; p++, q += 4) {
gray[p] = (data[q] * 77 + data[q + 1] * 150 + data[q + 2] * 29) >> 8;
}
return gray;
}
const ruleDetector = {
name: 'rules',
detect(img, o) {
return detectPanels(toGray(img), img.width, img.height, {
rtl: o.rtl,
...(o.tall ? { minArea: 0.0015, maxPanels: 60 } : {}),
});
},
};
exports.toGray=toGray;exports.ruleDetector=ruleDetector;
};
__d['engine/core/src/gestures.js']=function(exports,__r){
const DEFAULTS = { tiltDeg: 18, holdMs: 350, cooldownMs: 900, blinkThreshold: 0.6, blinkMs: 700 };
class GestureDetector {
cfg;
tiltDir = 0;
tiltSince = -1;
tiltArmed = true;
blinkSince = -1;
blinkArmed = true;
last = -Infinity;
constructor(cfg = {}) {
this.cfg = { ...DEFAULTS, ...cfg };
}
update(rollDeg, blink, t) {
const c = this.cfg;
if (blink >= c.blinkThreshold) {
if (this.blinkSince < 0)
this.blinkSince = t;
if (this.blinkArmed && t - this.blinkSince >= c.blinkMs && t - this.last >= c.cooldownMs) {
this.blinkArmed = false;
this.last = t;
return 'pause';
}
}
else {
this.blinkSince = -1;
this.blinkArmed = true;
}
const dir = rollDeg > c.tiltDeg ? 1 : rollDeg < -c.tiltDeg ? -1 : 0;
if (dir !== 0 && this.tiltArmed) {
if (dir !== this.tiltDir) {
this.tiltDir = dir;
this.tiltSince = t;
}
if (t - this.tiltSince >= c.holdMs && t - this.last >= c.cooldownMs) {
this.tiltArmed = false;
this.last = t;
return dir > 0 ? 'next' : 'back';
}
}
else if (dir === 0) {
this.tiltDir = 0;
this.tiltSince = -1;
if (Math.abs(rollDeg) < c.tiltDeg * 0.5)
this.tiltArmed = true;
}
return null;
}
}
exports.GestureDetector=GestureDetector;
};
__d['engine/core/src/index.js']=function(exports,__r){
Object.assign(exports,__r('engine/core/src/platform.js'));
Object.assign(exports,__r('engine/core/src/panels.js'));
Object.assign(exports,__r('engine/core/src/detectors.js'));
Object.assign(exports,__r('engine/core/src/zip.js'));
Object.assign(exports,__r('engine/core/src/camera.js'));
Object.assign(exports,__r('engine/core/src/speechText.js'));
Object.assign(exports,__r('engine/core/src/commands.js'));
Object.assign(exports,__r('engine/core/src/gestures.js'));
Object.assign(exports,__r('engine/core/src/yolo.js'));
Object.assign(exports,__r('engine/core/src/collect.js'));

};
__d['engine/core/src/panels.js']=function(exports,__r){
const DEFAULTS = { rtl: true, diff: 40, noise: 0.012, gutter: 0.014, minArea: 0.008, maxPanels: 16 };
function estimateBackground(g, w, h) {
const hist = new Uint32Array(256);
let n = 0;
const add = (i) => { hist[g[i]]++; n++; };
for (let x = 0; x < w; x++) {
add(x);
add((h - 1) * w + x);
}
for (let y = 1; y < h - 1; y++) {
add(y * w);
add(y * w + w - 1);
}
let acc = 0;
for (let v = 0; v < 256; v++) {
acc += hist[v];
if (acc >= n / 2)
return v;
}
return 255;
}
function detectPanels(gray, w, h, opts = {}) {
const o = { ...DEFAULTS, ...opts };
const bg = estimateBackground(gray, w, h);
const W1 = w + 1;
const ii = new Uint32Array(W1 * (h + 1));
for (let y = 0; y < h; y++) {
let row = 0;
for (let x = 0; x < w; x++) {
row += Math.abs(gray[y * w + x] - bg) > o.diff ? 1 : 0;
ii[(y + 1) * W1 + x + 1] = ii[y * W1 + x + 1] + row;
}
}
const count = (x0, y0, x1, y1) => ii[y1 * W1 + x1] - ii[y0 * W1 + x1] - ii[y1 * W1 + x0] + ii[y0 * W1 + x0];
function segments(r, axis) {
const vertical = axis === 'y';
const len = vertical ? r.h : r.w;
const cross = vertical ? r.w : r.h;
const minGap = Math.max(2, Math.round(o.gutter * Math.min(w, h)));
const limit = o.noise * cross;
const out = [];
let start = -1, last = -1, gap = 0;
for (let i = 0; i < len; i++) {
const c = vertical
? count(r.x, r.y + i, r.x + r.w, r.y + i + 1)
: count(r.x + i, r.y, r.x + i + 1, r.y + r.h);
if (c > limit) {
if (start < 0)
start = i;
last = i;
gap = 0;
}
else if (start >= 0 && ++gap >= minGap) {
out.push([start, last + 1]);
start = -1;
}
}
if (start >= 0)
out.push([start, last + 1]);
return out;
}
const found = [];
function cut(r) {
const ys = segments(r, 'y');
if (!ys.length)
return;
if (ys.length > 1) {
for (const [a, b] of ys)
cut({ x: r.x, y: r.y + a, w: r.w, h: b - a });
return;
}
const row = { x: r.x, y: r.y + ys[0][0], w: r.w, h: ys[0][1] - ys[0][0] };
let xs = segments(row, 'x');
if (!xs.length)
return;
if (xs.length > 1) {
if (o.rtl)
xs = xs.slice().reverse();
for (const [a, b] of xs)
cut({ x: row.x + a, y: row.y, w: b - a, h: row.h });
return;
}
found.push({ x: row.x + xs[0][0], y: row.y, w: xs[0][1] - xs[0][0], h: row.h });
}
cut({ x: 0, y: 0, w, h });
let out = found.filter((p) => p.w * p.h >= o.minArea * w * h);
if (!out.length || out.length > o.maxPanels)
out = [{ x: 0, y: 0, w, h }];
return out;
}
exports.detectPanels=detectPanels;
};
__d['engine/core/src/platform.js']=function(exports,__r){


};
__d['engine/core/src/speechText.js']=function(exports,__r){
function cleanText(raw) {
let s = String(raw || '')
.replace(/-\s*[\r\n]+\s*/g, '') // word broken across lines: WELL-\nKNOWN
.replace(/[\r\n]+/g, ' ')
.replace(/[^A-Za-z0-9\s.,!?'"\u2019\u201C\u201D:;\u2026()\-\u2014]/g, ' ') // OCR junk: | _ ~ ^ * # ...
.replace(/\s+/g, ' ')
.trim();
const letters = (s.match(/[A-Za-z]/g) || []).length;
if (letters < 2 || letters / s.length < 0.5)
return '';
if (!/[a-z]/.test(s)) {
s = s.toLowerCase()
.replace(/(^|[.!?\u2026]\s+)([a-z])/g, (_m, a, b) => a + b.toUpperCase())
.replace(/\bi\b/g, 'I');
}
return s;
}
function orderByReading(items, rtl, height) {
const band = 0.18 * height;
const list = items
.map((it) => ({ it, cx: (it.x0 + it.x1) / 2, cy: (it.y0 + it.y1) / 2 }))
.sort((a, b) => a.cy - b.cy);
const rows = [];
for (const entry of list) {
const row = rows[rows.length - 1];
if (row && entry.cy - row.top <= band)
row.items.push(entry);
else
rows.push({ top: entry.cy, items: [entry] });
}
return rows.flatMap((r) => r.items.sort((a, b) => (rtl ? b.cx - a.cx : a.cx - b.cx))).map((e) => e.it);
}
function toSpeech(items, rtl, height) {
const kept = items.filter((i) => i.conf == null || i.conf >= 50);
const parts = orderByReading(kept, rtl, height).map((i) => cleanText(i.text)).filter(Boolean);
return parts.filter((p, n) => p !== parts[n - 1]).join(' ');
}
function chunk(text, max = 180) {
const out = [];
let cur = '';
for (const sentence of String(text).split(/(?<=[.!?\u2026])\s+/)) {
const pieces = sentence.length > max
? sentence.match(new RegExp('.{1,' + max + '}(\\s|$)', 'g')) || [sentence]
: [sentence];
for (const piece of pieces) {
if (cur && (cur + ' ' + piece).length > max) {
out.push(cur);
cur = piece.trim();
}
else
cur = cur ? cur + ' ' + piece.trim() : piece.trim();
}
}
if (cur)
out.push(cur);
return out;
}
function rankVoice(name, lang) {
let s = 0;
if (/natural|neural/i.test(name))
s += 100;
if (/premium|enhanced|siri/i.test(name))
s += 80;
if (/google/i.test(name))
s += 30;
if (/online/i.test(name))
s += 20;
if (/^en[-_]US/i.test(lang))
s += 10;
if (/espeak|compact|novelty|albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|junior|kathy|pipe organ|ralph|trinoids|whisper|wobble|zarvox/i.test(name))
s -= 200;
return s;
}
exports.cleanText=cleanText;exports.orderByReading=orderByReading;exports.toSpeech=toSpeech;exports.chunk=chunk;exports.rankVoice=rankVoice;
};
__d['engine/core/src/yolo.js']=function(exports,__r){
function letterbox(w, h, size) {
const r = Math.min(size / w, size / h);
const nw = Math.round(w * r), nh = Math.round(h * r);
return { r, nw, nh, padX: (size - nw) / 2, padY: (size - nh) / 2 };
}
function decodeYolo(out, numBoxes, numClasses, lb, minScore, srcW, srcH) {
const dets = [];
const clamp = (v, hi) => Math.min(Math.max(v, 0), hi);
for (let i = 0; i < numBoxes; i++) {
let score = 0;
for (let c = 0; c < numClasses; c++)
score = Math.max(score, out[(4 + c) * numBoxes + i]);
if (score < minScore)
continue;
const cx = out[i], cy = out[numBoxes + i], w = out[2 * numBoxes + i], h = out[3 * numBoxes + i];
dets.push({
x0: clamp((cx - w / 2 - lb.padX) / lb.r, srcW),
y0: clamp((cy - h / 2 - lb.padY) / lb.r, srcH),
x1: clamp((cx + w / 2 - lb.padX) / lb.r, srcW),
y1: clamp((cy + h / 2 - lb.padY) / lb.r, srcH),
score,
});
}
return dets;
}
const iou = (a, b) => {
const iw = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
const ih = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
if (iw <= 0 || ih <= 0)
return 0;
const inter = iw * ih;
return inter / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - inter);
};
function nms(dets, iouThreshold) {
const kept = [];
for (const d of [...dets].sort((a, b) => b.score - a.score)) {
if (kept.every((k) => iou(k, d) < iouThreshold))
kept.push(d);
}
return kept;
}
exports.letterbox=letterbox;exports.decodeYolo=decodeYolo;exports.nms=nms;
};
__d['engine/core/src/zip.js']=function(exports,__r){
const IMG = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;
const JUNK = /(^|\/)(__MACOSX\/|\._)/;
const MIME = {
jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
gif: 'image/gif', avif: 'image/avif', bmp: 'image/bmp',
};
async function inflateRaw(bytes) {
const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
return new Uint8Array(await new Response(stream).arrayBuffer());
}
const naturalCompare = (a, b) => a.localeCompare(b, undefined, { numeric: true });
async function readZipImages(buffer) {
const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
let eocd = -1;
const lowest = Math.max(0, u8.length - 22 - 65535);
for (let i = u8.length - 22; i >= lowest; i--) {
if (dv.getUint32(i, true) === 0x06054b50) {
eocd = i;
break;
}
}
if (eocd < 0)
throw new Error('Not a ZIP or CBZ file');
const total = dv.getUint16(eocd + 10, true);
let p = dv.getUint32(eocd + 16, true);
const utf8 = new TextDecoder();
const entries = [];
for (let i = 0; i < total && dv.getUint32(p, true) === 0x02014b50; i++) {
const nlen = dv.getUint16(p + 28, true);
const elen = dv.getUint16(p + 30, true);
const clen = dv.getUint16(p + 32, true);
entries.push({
method: dv.getUint16(p + 10, true),
csize: dv.getUint32(p + 20, true),
lho: dv.getUint32(p + 42, true),
name: utf8.decode(u8.subarray(p + 46, p + 46 + nlen)),
});
p += 46 + nlen + elen + clen;
}
return entries
.filter((e) => IMG.test(e.name) && !JUNK.test(e.name))
.sort((a, b) => naturalCompare(a.name, b.name))
.map((e) => ({
name: e.name,
async blob() {
const start = e.lho + 30 + dv.getUint16(e.lho + 26, true) + dv.getUint16(e.lho + 28, true);
const raw = u8.subarray(start, start + e.csize);
let data;
if (e.method === 0)
data = raw;
else if (e.method === 8)
data = await inflateRaw(raw);
else
throw new Error('Unsupported ZIP compression in ' + e.name);
const ext = e.name.split('.').pop().toLowerCase();
return new Blob([data], { type: MIME[ext] || 'image/jpeg' });
},
}));
}
exports.naturalCompare=naturalCompare;exports.readZipImages=readZipImages;
};
