var __d=window.__d=window.__d||{};
__d['reader-view.js']=function(exports,__r){
const {Reader}=__r('engine/reader/src/controller.js');
const {handleKey}=__r('engine/reader/src/keys.js');
const {createPlatform}=__r('platform.js');
const {h, icon}=__r('util.js');
const host = () => document.getElementById('reader');
async function openReader(opts) {
const web = { book: null, more: null };
const reader = new Reader(createPlatform(web), { reduceMotion: matchMedia('(prefers-reduced-motion: reduce)').matches });
const el = host();
el.replaceChildren();
el.hidden = false;
document.body.classList.add('reading');
const img = h('img', { class: 'rd-page', alt: 'Manga page', draggable: 'false' });
const stage = h('main', { class: 'rd-stage' }, img);
const titleEl = h('div', { class: 'rd-title' }, opts.title || '');
const subEl = h('div', { class: 'rd-sub' }, '');
const top = h('header', { class: 'rd-top' }, h('button', { class: 'ib', 'aria-label': 'Close reader', onclick: () => history.back() }, icon('back')), h('div', { class: 'rd-head' }, titleEl, subEl));
const btnPlay = h('button', { class: 'ib big', 'aria-label': 'Play or pause', onclick: () => reader.togglePlay() });
const btnRead = h('button', { class: 'chip', onclick: () => void reader.toggleRead() }, 'Read aloud');
const bottom = h('footer', { class: 'rd-bottom' },
h('button', { class: 'ib', 'aria-label': 'Previous', onclick: () => reader.step(-1) }, icon('back')),
btnPlay,
h('button', { class: 'ib', 'aria-label': 'Next', onclick: () => reader.step(1) }, icon('next')),
btnRead,
h('button', { class: 'ib', 'aria-label': 'Reader settings', onclick: () => sheet.classList.toggle('on') }, icon('sliders')));
const speed = h('input', { type: 'range', min: '0.5', max: '2', step: '0.25', 'aria-label': 'Reading speed', oninput: (e) => reader.setSpeed(Number(e.target.value)) });
const voiceSel = h('select', { 'aria-label': 'Narration voice', onchange: (e) => reader.setVoice(e.target.value) });
const toggle = (label, fn) => { const b = h('button', { class: 'row-toggle', onclick: fn }, h('span', {}, label), h('span', { class: 'sw' })); return b; };
const tDir = toggle('Right to left (manga)', () => void reader.toggleDirection());
const tVoice = toggle('Voice commands', () => reader.toggleVoiceCommands());
const tHead = toggle('Head control (tilt to turn, long blink to pause)', () => void reader.toggleHead());
const tSwitch = toggle('Switch mode (any key = next)', () => reader.toggleSwitchMode());
const sheet = h('section', { class: 'rd-sheet' },
h('h3', {}, 'Reading'),
h('label', { class: 'field' }, h('span', {}, 'Speed'), speed),
h('label', { class: 'field' }, h('span', {}, 'Voice'), voiceSel),
tDir, tVoice, tHead, tSwitch,
h('button', { class: 'chip wide', onclick: () => (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.()) }, 'Full screen'),
h('button', { class: 'chip wide', onclick: () => sheet.classList.remove('on') }, 'Done'));
const toastEl = h('div', { class: 'rd-toast', role: 'status', 'aria-live': 'polite' });
el.append(stage, top, bottom, sheet, toastEl);
let chromeTimer;
const wake = () => {
el.classList.add('chrome');
clearTimeout(chromeTimer);
chromeTimer = setTimeout(() => { if (reader.getState().playing && !sheet.classList.contains('on')) el.classList.remove('chrome'); }, 2600);
};
wake();
stage.addEventListener('click', (e) => {
const x = e.clientX / stage.clientWidth;
const rtl = reader.getState().rtl;
if (x < 0.28) reader.step(rtl ? 1 : -1);
else if (x > 0.72) reader.step(rtl ? -1 : 1);
else el.classList.toggle('chrome');
if (el.classList.contains('chrome')) wake();
});
const fit = () => reader.setViewport(stage.clientWidth, stage.clientHeight);
addEventListener('resize', fit);
fit();
let toastTimer, lastSeq = 0, loaded = '';
const setToggle = (b, on) => b.classList.toggle('on', !!on);
const unsub = reader.subscribe((s) => {
if (s.pageUrl !== img.dataset.src) {
img.dataset.src = s.pageUrl;
img.style.opacity = 0;
img.onload = () => { loaded = s.pageUrl; img.style.opacity = 1; };
img.src = s.pageUrl;
}
const c = s.camera;
img.style.width = s.pageW + 'px';
img.style.height = s.pageH + 'px';
img.style.transition = `transform ${c.ms}ms cubic-bezier(.45,0,.2,1), opacity .25s`;
img.style.transform = `translate3d(${c.tx}px,${c.ty}px,0) scale(${c.s})`;
btnPlay.replaceChildren(icon(s.playing ? 'pause' : 'play', 28));
btnRead.classList.toggle('on', s.read);
speed.value = s.speed;
setToggle(tDir, s.rtl); setToggle(tVoice, s.voiceCmd); setToggle(tHead, s.head); setToggle(tSwitch, s.switchMode);
if (voiceSel.options.length !== s.voices.length) {
voiceSel.replaceChildren(...s.voices.map((v) => h('option', { value: v.id }, v.name)));
}
voiceSel.value = s.voiceId;
subEl.textContent = s.hasBook ? `${chapterLabel(s.page)}Page ${s.page + 1} of ${s.pageCount}` : '';
if (s.messageSeq !== lastSeq && s.message) {
lastSeq = s.messageSeq;
toastEl.textContent = s.message;
toastEl.classList.add('on');
clearTimeout(toastTimer);
toastTimer = setTimeout(() => toastEl.classList.remove('on'), 1800);
}
trackChapters(s.page);
});
const ranges = []; // { idx, start, len }
let nextIdx = 0, total = 0, doneIdx = -1;
const chapterLabel = (page) => {
const r = ranges.find((x) => page >= x.start && page < x.start + x.len);
return r && opts.chapters ? opts.chapters[r.idx].name + ' \u00b7 ' : '';
};
function trackChapters(page) {
if (!opts.onChapter) return;
for (const r of ranges) {
const inside = page >= r.start && page < r.start + r.len;
const finished = page >= r.start + r.len - 1 || page >= r.start + r.len;
if (inside || page >= r.start + r.len) {
if (finished && r.idx > doneIdx) { doneIdx = r.idx; opts.onChapter(r.idx, true); }
else if (inside && r.idx !== trackChapters.cur) { trackChapters.cur = r.idx; opts.onChapter(r.idx, false); }
}
}
}
trackChapters.cur = -1;
const onKey = (e) => { wake(); handleKey(e, reader, { openFile() {}, fullscreen: () => (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.()), close: () => history.back() }); };
addEventListener('keydown', onKey);
const close = () => {
clearTimeout(chromeTimer); clearTimeout(toastTimer);
removeEventListener('keydown', onKey); removeEventListener('resize', fit);
unsub(); reader.dispose();
if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
el.hidden = true; el.replaceChildren(); el.classList.remove('chrome');
document.body.classList.remove('reading');
};
try {
if (opts.local) {
await reader.openFiles([opts.local]);
} else {
const first = await opts.pages(opts.chapters[opts.index].id);
if (!first.length) throw new Error('This chapter has no pages');
nextIdx = opts.index + 1;
ranges.push({ idx: opts.index, start: 0, len: first.length });
total = first.length;
web.book = { urls: first, start: 0, pageUrl: opts.key + ':' + opts.chapters[opts.index].id };
web.more = async () => {
if (nextIdx >= opts.chapters.length) return [];
const idx = nextIdx++;
const urls = await opts.pages(opts.chapters[idx].id);
ranges.push({ idx, start: total, len: urls.length });
total += urls.length;
return urls;
};
await reader.openWebBook();
}
} catch (e) {
el.append(h('div', { class: 'rd-error' }, e instanceof Error ? e.message : 'Could not open this chapter'));
}
return close;
}
exports.openReader=openReader;
};
