var __d=window.__d=window.__d||{};
__d['engine/reader/src/adapters/head-input.js']=function(exports,__r){
const {GestureDetector}=__r('engine/core/src/index.js');
function createHeadInput(assets) {
let stream = null;
let video = null;
let running = false;
return {
supported: typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia,
async start(onEvent, onError) {
const { FaceLandmarker, FilesetResolver } = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm');
const fileset = await FilesetResolver.forVisionTasks(assets.wasmBase);
const landmarker = await FaceLandmarker.createFromOptions(fileset, {
baseOptions: { modelAssetPath: assets.modelUrl, delegate: 'GPU' },
runningMode: 'VIDEO',
numFaces: 1,
outputFaceBlendshapes: true,
});
try {
stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 320, height: 240 } });
}
catch {
return onError('Camera access was blocked');
}
video = document.createElement('video');
video.playsInline = true;
video.muted = true;
video.srcObject = stream;
await video.play();
const gestures = new GestureDetector();
running = true;
let lastVideoTime = -1;
const loop = () => {
if (!running || !video) {
landmarker.close();
return;
}
if (video.currentTime !== lastVideoTime) {
lastVideoTime = video.currentTime;
const res = landmarker.detectForVideo(video, performance.now());
const face = res.faceLandmarks[0];
if (face) {
const a = face[33], b = face[263];
const rollDeg = -Math.atan2(b.y - a.y, b.x - a.x) * (180 / Math.PI);
const shapes = res.faceBlendshapes?.[0]?.categories ?? [];
const score = (n) => shapes.find((c) => c.categoryName === n)?.score ?? 0;
const blink = (score('eyeBlinkLeft') + score('eyeBlinkRight')) / 2;
const e = gestures.update(rollDeg, blink, performance.now());
if (e)
onEvent(e);
}
}
requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
},
stop() {
running = false;
stream?.getTracks().forEach((t) => t.stop());
stream = null;
video = null;
},
};
}
exports.createHeadInput=createHeadInput;
};
__d['engine/reader/src/adapters/voice-input.js']=function(exports,__r){
function createVoiceInput() {
const w = window;
const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
let active = null;
return {
supported: !!SR,
start(onText, onError) {
if (!SR)
return onError('Voice commands are not supported in this browser');
const r = new SR();
r.continuous = true;
r.interimResults = false;
r.lang = 'en-US';
r.onresult = (e) => {
for (let i = e.resultIndex; i < e.results.length; i++)
if (e.results[i].isFinal)
onText(e.results[i][0].transcript);
};
r.onend = () => { if (active === r) {
try {
r.start();
}
catch { /* already running */ }
} }; // keep listening
r.onerror = (e) => {
if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
active = null;
onError('Microphone access was blocked');
}
};
active = r;
try {
r.start();
}
catch { /* ignore */ }
},
stop() {
const r = active;
active = null;
r?.stop();
},
};
}
exports.createVoiceInput=createVoiceInput;
};
__d['engine/reader/src/adapters/webspeech.js']=function(exports,__r){
const {chunk, rankVoice}=__r('engine/core/src/index.js');
function createWebSpeechTts() {
const synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
let gen = 0;
const list = () => synth
? synth.getVoices().filter((v) => /^en/i.test(v.lang)).sort((a, b) => rankVoice(b.name, b.lang) - rankVoice(a.name, a.lang))
: [];
return {
supported: !!synth,
voices: async () => list().map((v) => ({ id: v.voiceURI, name: v.name.replace(/^Microsoft /, ''), lang: v.lang })),
onVoicesChanged: (cb) => synth?.addEventListener('voiceschanged', cb),
speak(text, opts, done) {
if (!synth)
return done();
this.stop();
const my = gen;
const parts = chunk(text);
const voices = list();
const voice = voices.find((v) => v.voiceURI === opts.voiceId) ?? voices[0];
let n = 0;
const next = () => {
if (my !== gen)
return;
if (n >= parts.length)
return done();
const u = new SpeechSynthesisUtterance(parts[n++]);
if (voice) {
u.voice = voice;
u.lang = voice.lang;
}
u.rate = opts.rate;
u.onend = next;
u.onerror = (e) => { if (e.error !== 'canceled' && e.error !== 'interrupted')
next(); };
synth.speak(u);
};
next();
},
stop() { gen++; synth?.cancel(); },
};
}
exports.createWebSpeechTts=createWebSpeechTts;
};
__d['engine/reader/src/controller.js']=function(exports,__r){
const {cameraFor, holdMs, moveDuration, naturalCompare, parseCommand, readZipImages, ruleDetector, toSpeech}=__r('engine/core/src/index.js');
const pagesLabel = (n) => `${n} ${n === 1 ? 'page' : 'pages'}`;
class Reader {
p;
opts;
s = {
hasBook: false, pageCount: 0, page: 0, idx: 0, panelCount: 0,
pageUrl: '', pageW: 1, pageH: 1, camera: { s: 1, tx: 0, ty: 0, ms: 0 },
playing: true, speed: 1, rtl: true, read: false, speaking: false, voices: [], voiceId: '',
switchMode: false, voiceCmd: false, head: false, message: '', messageSeq: 0,
};
subs = new Set();
pages = [];
key = '';
web = false;
panels = [];
vw = 1280;
vh = 720;
moveMs = 0;
timer;
token = 0; // newest page load wins
nt = 0; // newest narration wins
fails = 0;
objectUrl = '';
cache = new Map();
textCache = new Map();
extending = null;
constructor(p, opts = {}) {
this.p = p;
this.opts = opts;
void this.boot();
}
getState() { return this.s; }
subscribe(fn) {
this.subs.add(fn);
return () => this.subs.delete(fn);
}
set(patch) {
this.s = { ...this.s, ...patch };
for (const fn of this.subs)
fn(this.s);
}
say(message) {
this.set({ message, messageSeq: this.s.messageSeq + 1 });
}
async boot() {
const cfg = await this.p.store.get('pr:cfg', { speed: 1, rtl: true, voiceId: '' });
this.set({ speed: cfg.speed, rtl: cfg.rtl, voiceId: cfg.voiceId });
this.p.tts.onVoicesChanged(() => void this.loadVoices());
await this.loadVoices();
}
async loadVoices() {
const voices = await this.p.tts.voices();
const keep = voices.find((v) => v.id === this.s.voiceId) ?? voices[0];
this.set({ voices, voiceId: keep ? keep.id : '' });
}
saveCfg() {
void this.p.store.set('pr:cfg', { speed: this.s.speed, rtl: this.s.rtl, voiceId: this.s.voiceId });
}
setViewport(w, h) {
this.vw = w;
this.vh = h;
if (this.panels.length)
this.applyCamera(false);
}
async pickAndOpen() {
await this.openFiles(await this.p.pickFiles());
}
async openFiles(files) {
if (!files.length)
return;
try {
const zip = files.find((f) => /\.(cbz|zip)$/i.test(f.name));
let pages = null;
if (zip)
pages = await readZipImages(await zip.arrayBuffer());
else if (files.length === 1 && this.p.openArchive)
pages = await this.p.openArchive(files[0]);
if (!pages) {
pages = files
.filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(f.name))
.sort((a, b) => naturalCompare(a.name, b.name))
.map((f) => ({ name: f.name, blob: async () => f }));
}
if (!pages.length)
throw new Error('No images found. CBZ, ZIP, PDF and image files work; CBR does not yet.');
const first = zip ?? files[0];
this.web = false;
await this.openPages(pages, first.name + ':' + first.size);
}
catch (e) {
this.say(e instanceof Error ? e.message : 'Could not open that file');
}
}
async openWebBook() {
const book = await this.p.getWebBook?.();
if (!book || !book.urls.length)
return this.say('No pages found on this tab');
this.web = true;
await this.openPages(book.urls.map((u) => ({ name: u, blob: () => this.p.fetchPage(u) })), book.pageUrl, book.start);
}
async openPages(pages, key, startPage = 0) {
this.cache.clear();
this.textCache.clear();
this.pages = pages;
this.key = key;
this.fails = 0;
this.set({ hasBook: true, pageCount: pages.length });
const saved = await this.p.store.get('pr:' + key, { page: startPage, idx: 'first' });
this.say(pagesLabel(pages.length));
await this.showPage(Math.min(saved.page, pages.length - 1), saved.idx);
}
analyze(i) {
let a = this.cache.get(i);
if (!a) {
a = this.analyzeNow(i);
this.cache.set(i, a);
}
return a;
}
async analyzeNow(i) {
const blob = await this.pages[i].blob();
const bmp = await createImageBitmap(blob);
const nw = bmp.width, nh = bmp.height;
const cached = await this.p.panelCache?.get(this.key, i, this.s.rtl);
if (cached) {
bmp.close();
return { blob, nw, nh, panels: cached };
}
const k = Math.min(1, 640 / nw, 5000 / nh); // tall webtoon strips keep their width resolution
const w = Math.max(1, Math.round(nw * k)), h = Math.max(1, Math.round(nh * k));
const c = document.createElement('canvas');
c.width = w;
c.height = h;
const ctx = c.getContext('2d', { willReadFrequently: true });
ctx.fillStyle = '#fff';
ctx.fillRect(0, 0, w, h); // transparent PNGs read as white paper
ctx.drawImage(bmp, 0, 0, w, h);
bmp.close();
const img = ctx.getImageData(0, 0, w, h);
const o = { rtl: this.s.rtl, tall: nh / nw > 2.5 };
let found = [];
const ml = await this.p.detector?.();
if (ml) {
try {
found = await ml.detect(img, o);
}
catch {
found = [];
}
}
if (!found.length)
found = await ruleDetector.detect(img, o);
const panels = found.map((r) => ({ x: r.x / k, y: r.y / k, w: r.w / k, h: r.h / k }));
void this.p.panelCache?.set(this.key, i, this.s.rtl, panels);
return { blob, nw, nh, panels };
}
lowest() { return this.panels.length > 1 ? -1 : 0; }
currentBox() {
return this.s.idx < 0 ? { x: 0, y: 0, w: this.s.pageW, h: this.s.pageH } : this.panels[this.s.idx];
}
applyCamera(animate) {
this.moveMs = moveDuration(this.s.speed, animate, !!this.opts.reduceMotion);
const c = cameraFor(this.currentBox(), this.vw, this.vh, this.s.idx < 0);
this.set({ camera: { ...c, ms: this.moveMs } });
}
schedule() {
clearTimeout(this.timer);
this.nt++;
this.p.tts.stop();
if (this.s.speaking)
this.set({ speaking: false });
if (this.s.read && this.pages.length) {
void this.narrate();
return;
}
if (!this.s.playing || !this.pages.length)
return;
const b = this.currentBox();
this.timer = setTimeout(() => this.step(1), this.moveMs + holdMs(b, this.s.pageW, this.s.pageH, this.s.idx < 0, this.s.speed));
}
persist() {
void this.p.store.set('pr:' + this.key, { page: this.s.page, idx: this.s.idx });
}
async showPage(i, idx) {
const my = ++this.token;
clearTimeout(this.timer);
let a;
try {
a = await this.analyze(i);
}
catch {
this.cache.delete(i);
if (my !== this.token)
return;
if (++this.fails >= 3) {
this.setPlaying(false);
return this.say('Could not load the images (the site may block outside readers)');
}
this.say('Skipping page ' + (i + 1));
const next = idx === 'last' ? i - 1 : i + 1;
if (next >= 0 && next < this.pages.length)
return this.showPage(next, idx === 'last' ? 'last' : 'first');
return;
}
this.fails = 0;
if (my !== this.token)
return;
if (this.objectUrl)
URL.revokeObjectURL(this.objectUrl);
this.objectUrl = URL.createObjectURL(a.blob);
this.panels = a.panels;
const last = a.panels.length - 1;
const low = this.lowest();
const n = idx === 'first' ? low : idx === 'last' ? last : Math.min(Math.max(idx, low), last);
this.set({ page: i, idx: n, panelCount: a.panels.length, pageUrl: this.objectUrl, pageW: a.nw, pageH: a.nh });
this.applyCamera(false);
this.persist();
this.schedule();
for (const k of this.cache.keys())
if (Math.abs(k - i) > 3)
this.cache.delete(k); // bound memory on long chapters
if (this.pages.length - i <= 3)
void this.extend(); // near the end: see whether the site loaded more
if (i + 1 < this.pages.length)
this.analyze(i + 1).catch(() => { }); // warm the next page
}
extend() {
if (!this.web || !this.p.moreWebPages)
return Promise.resolve(0);
if (!this.extending) {
this.extending = this.p.moreWebPages()
.then((urls) => {
const have = new Set(this.pages.map((pg) => pg.name));
let added = 0;
for (const u of urls) {
if (have.has(u))
continue;
this.pages.push({ name: u, blob: () => this.p.fetchPage(u) });
added++;
}
if (added)
this.set({ pageCount: this.pages.length });
return added;
})
.catch(() => 0)
.finally(() => { this.extending = null; });
}
return this.extending;
}
step(d) {
if (!this.pages.length)
return;
const idx = this.s.idx + d;
if (idx > this.panels.length - 1) {
if (this.s.page + 1 >= this.pages.length) {
clearTimeout(this.timer);
void this.extend().then((n) => {
if (n)
return this.showPage(this.s.page + 1, 'first');
this.setPlaying(false);
this.say('End of book');
});
return;
}
void this.showPage(this.s.page + 1, 'first');
return;
}
if (idx < this.lowest()) {
if (this.s.page === 0) {
this.say('Start of book');
this.schedule();
return;
}
void this.showPage(this.s.page - 1, 'last');
return;
}
this.set({ idx });
this.applyCamera(true);
this.persist();
this.schedule();
}
setPlaying(v) {
this.set({ playing: v });
if (v)
this.schedule();
else {
clearTimeout(this.timer);
this.nt++;
this.p.tts.stop();
if (this.s.speaking)
this.set({ speaking: false });
}
this.say(v ? 'Playing' : 'Paused');
}
togglePlay() { this.setPlaying(!this.s.playing); }
changeSpeed(delta) {
this.setSpeed(this.s.speed + delta);
}
setSpeed(v) {
const speed = Math.min(2, Math.max(0.5, Math.round(v * 100) / 100));
this.set({ speed });
this.saveCfg();
this.say('Speed ' + speed + 'x');
this.schedule();
}
async toggleDirection() {
this.set({ rtl: !this.s.rtl });
this.saveCfg();
if (this.pages.length) {
this.cache.clear();
this.textCache.clear();
await this.showPage(this.s.page, 'first');
}
}
panelText(i, idx) {
const k = `${i}:${idx}:${this.s.rtl}`;
let t = this.textCache.get(k);
if (!t) {
if (this.textCache.size > 60)
this.textCache.delete(this.textCache.keys().next().value);
t = this.readPanel(i, idx);
this.textCache.set(k, t);
}
return t;
}
async readPanel(i, idx) {
const a = await this.analyze(i);
const box = a.panels[idx];
const ocr = box ? await this.p.ocr() : null;
if (!box || !ocr)
return '';
const bx = Math.max(0, Math.floor(box.x)), by = Math.max(0, Math.floor(box.y));
const bw = Math.min(a.nw - bx, Math.ceil(box.w)), bh = Math.min(a.nh - by, Math.ceil(box.h));
if (bw < 20 || bh < 20)
return '';
const bmp = await createImageBitmap(a.blob, bx, by, bw, bh);
const s = Math.min(3, Math.max(1, 1600 / Math.max(bw, bh))); // small lettering reads better enlarged
const c = document.createElement('canvas');
c.width = Math.round(bw * s);
c.height = Math.round(bh * s);
const ctx = c.getContext('2d');
ctx.fillStyle = '#fff';
ctx.fillRect(0, 0, c.width, c.height);
ctx.drawImage(bmp, 0, 0, c.width, c.height);
bmp.close();
return toSpeech(await ocr.read(c), this.s.rtl, c.height);
}
async narrate() {
const my = ++this.nt;
const { page, idx } = this.s;
const advance = (ms) => {
if (my === this.nt && this.s.playing)
this.timer = setTimeout(() => this.step(1), ms / this.s.speed);
};
if (idx < 0)
return advance(900); // whole-page overview: nothing to read
const t0 = Date.now();
let text = '';
try {
text = await this.panelText(page, idx);
}
catch {
text = '';
}
if (my !== this.nt)
return;
if (idx + 1 < this.panels.length)
this.panelText(page, idx + 1).catch(() => { }); // read ahead while speaking
await new Promise((r) => setTimeout(r, Math.max(0, this.moveMs * 0.7 - (Date.now() - t0)))); // let the camera arrive first
if (my !== this.nt)
return;
if (!text)
return advance(this.moveMs + 1000); // nothing to say here: normal pacing
this.set({ speaking: true });
this.p.tts.speak(text, { rate: Math.min(1.4, Math.max(0.8, this.s.speed)), voiceId: this.s.voiceId }, () => {
if (my !== this.nt)
return;
this.set({ speaking: false });
advance(600);
});
}
async setRead(on) {
if (on) {
if (!this.p.tts.supported)
return this.say('This device has no speech voices');
this.say('Preparing narration...');
if (!(await this.p.ocr()))
return this.say('Read aloud needs the text-recognition add-on. See the README.');
}
this.set({ read: on });
this.say(on ? 'Read aloud on' : 'Read aloud off');
if (this.pages.length)
this.schedule();
}
toggleRead() { return this.setRead(!this.s.read); }
setVoice(id) {
this.set({ voiceId: id });
this.saveCfg();
this.say('Voice changed');
if (this.s.read)
this.schedule();
}
command(c) {
switch (c) {
case 'next': return this.step(1);
case 'back': return this.step(-1);
case 'pause': return this.setPlaying(false);
case 'play': return this.setPlaying(true);
case 'faster': return this.changeSpeed(0.25);
case 'slower': return this.changeSpeed(-0.25);
case 'readOn':
void this.setRead(true);
return;
case 'readOff':
void this.setRead(false);
return;
}
}
toggleVoiceCommands() {
const v = this.p.voiceInput;
if (!v || !v.supported)
return this.say('Voice commands are not supported here');
if (this.s.voiceCmd) {
v.stop();
this.set({ voiceCmd: false });
return this.say('Voice commands off');
}
v.start((text) => { const c = parseCommand(text, this.s.speaking); if (c)
this.command(c); }, (m) => { this.set({ voiceCmd: false }); this.say(m); });
this.set({ voiceCmd: true });
this.say('Voice commands on: say next, back, pause, play, faster or slower');
}
async toggleHead() {
const h = this.p.headInput;
if (!h || !h.supported)
return this.say('Head control is not supported here');
if (this.s.head) {
h.stop();
this.set({ head: false });
return this.say('Head control off');
}
try {
await h.start((e) => this.command(e), (m) => { this.set({ head: false }); this.say(m); });
this.set({ head: true });
this.say('Head control on: tilt to move, long blink to pause');
}
catch {
this.say('Could not start the camera');
}
}
toggleSwitchMode() {
const on = !this.s.switchMode;
this.set({ switchMode: on });
if (on)
this.setPlaying(false);
this.say(on ? 'Switch mode: any key moves to the next panel' : 'Switch mode off');
}
dispose() {
clearTimeout(this.timer);
this.nt++;
this.p.tts.stop();
this.p.voiceInput?.stop();
this.p.headInput?.stop();
if (this.objectUrl)
URL.revokeObjectURL(this.objectUrl);
this.subs.clear();
}
}
exports.Reader=Reader;
};
__d['engine/reader/src/keys.js']=function(exports,__r){
const MODIFIERS = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape', 'CapsLock']);
function handleKey(e, r, ui) {
const target = e.target;
if (target?.matches('input, select'))
return;
const k = e.key;
if (k === 'Escape') {
if (ui.close && !document.fullscreenElement)
ui.close();
return;
}
if (target?.closest('button') && (k === ' ' || k === 'Enter'))
return; // the focused button acts
const key = k.toLowerCase();
if (k === ' ' || key === 'k') {
e.preventDefault();
r.togglePlay();
}
else if (k === 'ArrowRight' || k === 'ArrowDown')
r.step(1);
else if (k === 'ArrowLeft' || k === 'ArrowUp')
r.step(-1);
else if (k === '+' || k === '=')
r.changeSpeed(0.25);
else if (k === '-')
r.changeSpeed(-0.25);
else if (key === 'o')
ui.openFile();
else if (key === 'r')
void r.toggleRead();
else if (key === 'f')
ui.fullscreen();
else if (r.getState().switchMode && !MODIFIERS.has(k)) {
e.preventDefault();
r.step(1);
} // any key = next
}
exports.handleKey=handleKey;
};
