var __d=window.__d=window.__d||{};
__d['app.js']=function(exports,__r){
const {h, icon, toast, ago}=__r('util.js');
const {db, kv}=__r('db.js');
const {allSources, sourceById, loadInstalled, installSource, removeSource, installedDefs, fetchRepo, fetchSourceDef, setProxy}=__r('sources.js');
const {openReader}=__r('reader-view.js');
const {pickFilesDialog}=__r('platform.js');
const view = document.getElementById('view');
const nav = document.getElementById('nav');
const TABS = [['library', 'Library'], ['updates', 'Updates'], ['history', 'History'], ['browse', 'Browse'], ['more', 'More']];
const readSet = new Set(); // `${mangaId}|${chapterId}`
let closeReader = null;
let opening = false;
const browseState = { tab: 'sources', repos: [] };
const sourceState = new Map(); // sourceId -> { mode, query, items, page, hasNext }
const enc = encodeURIComponent;
const mangaKey = (sid, mid) => `${sid}:${mid}`;
const getManga = (id) => db.get('manga', id);
const saveManga = (m) => db.put('manga', m);
const unreadCount = (m) => (m.chapters || []).filter((c) => !readSet.has(`${m.id}|${c.id}`)).length;
function appBar(title, ...actions) {
return h('header', { class: 'appbar' }, h('h1', {}, title), h('div', { class: 'actions' }, ...actions));
}
const iconBtn = (name, label, fn) => h('button', { class: 'ib', 'aria-label': label, onclick: fn }, icon(name));
function empty(title, text, ...btns) {
return h('div', { class: 'empty' }, h('h2', {}, title), h('p', {}, text), h('div', { class: 'row' }, ...btns));
}
function card(m, { badge, onclick, inLibrary } = {}) {
return h('button', { class: 'card', onclick },
h('div', { class: 'cover' },
m.cover ? h('img', { src: m.cover, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('div', { class: 'nocover' }, (m.title || '?')[0]),
badge ? h('span', { class: 'badge' }, badge) : null,
inLibrary ? h('span', { class: 'inlib' }, 'In library') : null,
h('div', { class: 'ttl' }, m.title)));
}
const grid = (...cards) => h('div', { class: 'grid' }, ...cards);
const go = (hash) => { location.hash = hash; };
async function libraryScreen() {
const all = (await db.all('manga')).filter((m) => m.inLibrary).sort((a, b) => (b.lastRead || b.addedAt || 0) - (a.lastRead || a.addedAt || 0));
let filter = '';
const gridEl = h('div');
const draw = () => {
const list = all.filter((m) => m.title.toLowerCase().includes(filter));
gridEl.replaceChildren(list.length
? grid(...list.map((m) => card(m, { badge: unreadCount(m) || '', onclick: () => go('#manga/' + enc(m.id)) })))
: all.length ? h('p', { class: 'muted pad' }, 'No matches') : empty('Your library is empty', 'Add manga from Browse, or open a file from your phone.',
h('button', { class: 'btn', onclick: () => go('#browse') }, 'Browse sources'),
h('button', { class: 'btn ghost', onclick: addLocal }, 'Open a file')));
};
const search = h('input', { class: 'search', type: 'search', placeholder: 'Search library', 'aria-label': 'Search library', oninput: (e) => { filter = e.target.value.toLowerCase(); draw(); } });
draw();
view.replaceChildren(appBar('Library', iconBtn('file', 'Open a file from this device', addLocal)), h('div', { class: 'pad-x' }, search), gridEl);
}
async function addLocal() {
const files = await pickFilesDialog();
if (!files.length) return;
const f = files[0];
const id = mangaKey('local', Date.now().toString(36));
const title = f.name.replace(/\.(cbz|zip|pdf)$/i, '');
await db.put('files', { id, blob: files.length === 1 ? f : null, files: files.length === 1 ? null : files });
await saveManga({ id, sourceId: 'local', mangaId: id, title, cover: '', inLibrary: true, addedAt: Date.now(), chapters: [{ id: 'file', name: title, date: Date.now() }], description: 'Imported from this device.' });
toast('Added to library');
go('#manga/' + enc(id));
}
async function mangaScreen(id) {
let m = await getManga(id);
if (!m) return go('#library');
const body = h('div');
const load = async () => {
const src = sourceById(m.sourceId);
if (!src) return;
try {
const d = await src.details(m.mangaId);
m = { ...m, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v)) };
draw();
const ch = await src.chapters(m.mangaId);
if (ch.length) { m.chapters = ch; m.chaptersAt = Date.now(); }
await saveManga(m);
draw();
} catch (e) { if (!(m.chapters || []).length) toast('Could not load: ' + (e.message || 'offline')); }
};
const order = () => [...(m.chapters || [])].sort((a, b) => (a.number ?? 0) - (b.number ?? 0) || a.date - b.date);
const readOrder = () => (m.sourceId === 'local' ? m.chapters : order());
function draw() {
const chapters = m.chapters || [];
const ordered = readOrder();
const next = ordered.find((c) => !readSet.has(`${m.id}|${c.id}`)) || ordered[0];
const anyRead = ordered.some((c) => readSet.has(`${m.id}|${c.id}`));
const desc = h('p', { class: 'desc clamp', onclick: (e) => e.currentTarget.classList.toggle('clamp') }, m.description || '');
body.replaceChildren(
h('section', { class: 'hero' },
h('div', { class: 'hero-bg', style: { backgroundImage: m.cover ? `url("${m.cover}")` : 'none' } }),
h('div', { class: 'hero-row' },
h('div', { class: 'hero-cover' }, m.cover ? h('img', { src: m.cover, alt: '', referrerpolicy: 'no-referrer' }) : null),
h('div', { class: 'hero-meta' }, h('h2', {}, m.title), m.author ? h('p', {}, m.author) : null, h('p', { class: 'muted' }, [m.status, sourceById(m.sourceId)?.name || (m.sourceId === 'local' ? 'This device' : m.sourceId)].filter(Boolean).join(' \u00b7 '))))),
h('div', { class: 'actions-row' },
h('button', { class: 'btn' + (m.inLibrary ? ' tonal' : ' ghost'), onclick: async () => { m.inLibrary = !m.inLibrary; m.addedAt ||= Date.now(); await saveManga(m); toast(m.inLibrary ? 'Added to library' : 'Removed'); draw(); } },
icon('bookmark', 20), m.inLibrary ? 'In library' : 'Add to library'),
h('button', { class: 'btn', disabled: !chapters.length, onclick: () => readChapter(m, readOrder(), readOrder().indexOf(next)) }, icon('play', 20), anyRead ? 'Continue' : 'Start reading'),
m.sourceId === 'local' ? h('button', { class: 'ib', 'aria-label': 'Delete', onclick: async () => { await db.del('manga', m.id); await db.del('files', m.id); history.back(); } }, icon('trash')) : null),
desc,
h('h3', { class: 'section' }, `${chapters.length} chapters`),
h('ul', { class: 'chapters' }, ...[...chapters].map((c) => {
const isRead = readSet.has(`${m.id}|${c.id}`);
return h('li', { class: isRead ? 'read' : '' },
h('button', { class: 'ch', onclick: () => readChapter(m, readOrder(), readOrder().findIndex((x) => x.id === c.id)) },
h('span', { class: 'ch-name' }, c.name), c.date ? h('span', { class: 'ch-date' }, ago(c.date)) : null),
h('button', { class: 'ib sm', 'aria-label': isRead ? 'Mark unread' : 'Mark read', onclick: async () => { await setRead(m.id, c.id, !isRead); draw(); } }, icon('check', 20)));
})));
}
view.replaceChildren(h('header', { class: 'appbar' }, iconBtn('back', 'Back', () => history.back()), h('h1', {}, ''), h('div', { class: 'actions' })), body);
draw();
void load();
}
async function setRead(mangaId, chId, on) {
const k = `${mangaId}|${chId}`;
if (on) { readSet.add(k); await db.put('read', { id: k }); } else { readSet.delete(k); await db.del('read', k); }
}
async function readChapter(m, ordered, index) {
if (index < 0) index = 0;
const done = async (idx, finished) => {
const c = ordered[idx];
if (!c) return;
await setRead(m.id, c.id, finished || readSet.has(`${m.id}|${c.id}`));
m.lastRead = Date.now();
await saveManga(m);
await db.put('history', { id: m.id, ts: Date.now(), chapterId: c.id, chapterName: c.name, title: m.title, cover: m.cover });
};
opening = true;
location.hash = '#read';
if (m.sourceId === 'local') {
const rec = await db.get('files', m.id);
const file = rec?.blob;
closeReader = await openReader({ title: m.title, local: file, onChapter: (i, f) => done(0, f) });
opening = false;
await done(0, false);
return;
}
const src = sourceById(m.sourceId);
closeReader = await openReader({
title: m.title, chapters: ordered, index, key: m.id,
pages: (chId) => src.pages(chId),
onChapter: done,
});
opening = false;
}
async function updatesScreen() {
const list = h('div');
const draw = async () => {
const ups = (await db.all('updates')).sort((a, b) => b.ts - a.ts).slice(0, 100);
list.replaceChildren(ups.length ? h('ul', { class: 'rows' }, ...ups.map((u) =>
h('li', {}, h('button', { class: 'row', onclick: () => go('#manga/' + enc(u.mangaId)) },
u.cover ? h('img', { class: 'thumb', src: u.cover, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('div', { class: 'thumb' }),
h('div', { class: 'row-text' }, h('strong', {}, u.title), h('span', { class: 'muted' }, u.chapterName)),
h('span', { class: 'muted small' }, ago(u.ts)))))) : empty('No new chapters yet', 'Check your library for new chapters. Local files are skipped.'));
};
const check = async () => {
const lib = (await db.all('manga')).filter((m) => m.inLibrary && m.sourceId !== 'local');
if (!lib.length) return toast('Add manga from a source first');
toast(`Checking ${lib.length} titles\u2026`);
let found = 0;
for (const m of lib) {
const src = sourceById(m.sourceId);
if (!src) continue;
try {
const ch = await src.chapters(m.mangaId);
const had = new Set((m.chapters || []).map((c) => c.id));
if (had.size) for (const c of ch) if (!had.has(c.id)) { found++; await db.put('updates', { id: `${m.id}|${c.id}`, mangaId: m.id, title: m.title, cover: m.cover, chapterName: c.name, ts: Date.now() }); }
m.chapters = ch; await saveManga(m);
} catch { /* skip this title */ }
}
toast(found ? `${found} new chapters` : 'Everything is up to date');
await kv.set('lastCheck', Date.now());
draw();
};
view.replaceChildren(appBar('Updates', iconBtn('updates', 'Check for updates', check)), list);
draw();
}
async function historyScreen() {
const rows = (await db.all('history')).sort((a, b) => b.ts - a.ts);
view.replaceChildren(appBar('History'), rows.length ? h('ul', { class: 'rows' }, ...rows.map((r) =>
h('li', {}, h('button', { class: 'row', onclick: () => go('#manga/' + enc(r.id)) },
r.cover ? h('img', { class: 'thumb', src: r.cover, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('div', { class: 'thumb' }),
h('div', { class: 'row-text' }, h('strong', {}, r.title), h('span', { class: 'muted' }, r.chapterName)),
h('span', { class: 'muted small' }, ago(r.ts)))))) : empty('Nothing read yet', 'Chapters you open show up here.'));
}
async function browseScreen() {
const body = h('div');
const tabs = h('div', { class: 'seg' }, ...[['sources', 'Sources'], ['repos', 'Extensions']].map(([k, label]) =>
h('button', { class: browseState.tab === k ? 'on' : '', onclick: () => { browseState.tab = k; browseScreen(); } }, label)));
view.replaceChildren(appBar('Browse'), tabs, body);
if (browseState.tab === 'sources') {
body.append(h('ul', { class: 'rows' }, ...allSources().map((s) =>
h('li', {}, h('button', { class: 'row', onclick: () => go('#source/' + enc(s.id)) },
h('div', { class: 'thumb letter' }, s.name[0]),
h('div', { class: 'row-text' }, h('strong', {}, s.name), h('span', { class: 'muted' }, (s.lang || 'all').toUpperCase() + (s.builtin ? ' \u00b7 built in' : ' \u00b7 from repo'))),
icon('next', 20))))));
return;
}
const urlIn = h('input', { class: 'search', type: 'url', placeholder: 'Repo link (https://\u2026/index.json)', 'aria-label': 'Repo link' });
const repoBox = h('div');
const drawRepos = async () => {
const installedIds = new Set(installedDefs().map((d) => d.id));
repoBox.replaceChildren(...[
installedDefs().length ? h('h3', { class: 'section' }, 'Installed') : null,
h('ul', { class: 'rows' }, ...installedDefs().map((d) => h('li', {}, h('div', { class: 'row' },
h('div', { class: 'thumb letter' }, d.name[0]), h('div', { class: 'row-text' }, h('strong', {}, d.name), h('span', { class: 'muted' }, d.baseUrl)),
h('button', { class: 'btn small ghost', onclick: async () => { await removeSource(d.id); drawRepos(); } }, 'Remove'))))),
...browseState.repos.map((r) => h('div', {},
h('h3', { class: 'section' }, r.name),
h('ul', { class: 'rows' }, ...r.sources.map((s) => h('li', {}, h('div', { class: 'row' },
h('div', { class: 'thumb letter' }, (s.name || '?')[0]),
h('div', { class: 'row-text' }, h('strong', {}, s.name), h('span', { class: 'muted' }, (s.lang || 'all').toUpperCase())),
installedIds.has(s.id) ? h('span', { class: 'muted small' }, 'Installed') : h('button', { class: 'btn small', onclick: async () => {
try { await installSource(await fetchSourceDef(s)); toast('Installed ' + s.name); drawRepos(); } catch (e) { toast(e.message || 'Install failed'); }
} }, 'Install')))))))].filter(Boolean));
};
const add = async () => {
const url = urlIn.value.trim();
if (!url) return;
try {
const sw = await __r('suwayomi-ext.js').addStore(url); if (sw) { toast(sw); urlIn.value = ''; return; } const repo = await fetchRepo(url);
browseState.repos = [repo, ...browseState.repos.filter((r) => r.url !== repo.url)];
const saved = await kv.get('repos', []);
await kv.set('repos', [url, ...saved.filter((u) => u !== url)]);
urlIn.value = '';
drawRepos();
} catch (e) { toast('Could not load that repo: ' + (e.message || 'error')); }
};
body.append(
h('p', { class: 'muted pad' }, 'Add a repo link to install extra sources. Only add repos you trust: a source decides what site this app contacts and what it shows.'),
h('div', { class: 'pad-x add-row' }, urlIn, h('button', { class: 'btn', onclick: add }, 'Add')),
repoBox, __r('suwayomi-ext.js').panel(h, toast));
if (!browseState.repos.length) {
const saved = await kv.get('repos', []);
browseState.repos = (await Promise.all(saved.map((u) => fetchRepo(u).catch(() => null)))).filter(Boolean);
}
drawRepos();
}
async function sourceScreen(sid) {
const src = sourceById(sid);
if (!src) return go('#browse');
const st = sourceState.get(sid) || { mode: 'popular', query: '', items: [], page: 0, hasNext: true };
sourceState.set(sid, st);
const results = h('div');
const more = h('button', { class: 'btn ghost wide', onclick: () => fetchMore() }, 'Load more');
let busy = false;
const library = new Map((await db.all('manga')).filter((m) => m.inLibrary).map((m) => [m.id, true]));
const open = async (it) => {
const id = mangaKey(sid, it.mangaId);
const prev = await getManga(id);
await saveManga({ ...(prev || { chapters: [], inLibrary: false }), id, sourceId: sid, mangaId: it.mangaId, title: it.title, cover: it.cover || prev?.cover || '' });
go('#manga/' + enc(id));
};
const paint = () => {
results.replaceChildren(st.items.length ? grid(...st.items.map((it) => card(it, { onclick: () => open(it), inLibrary: library.has(mangaKey(sid, it.mangaId)) }))) : (busy ? h('p', { class: 'muted pad' }, 'Loading\u2026') : h('p', { class: 'muted pad' }, 'Nothing found')));
more.hidden = !st.hasNext || !st.items.length;
};
async function fetchMore(reset) {
if (busy) return;
if (reset) { st.items = []; st.page = 0; st.hasNext = true; }
busy = true; paint();
try {
const page = st.page + 1;
const r = st.mode === 'search' ? await src.search(st.query, page) : await src[st.mode](page);
st.items = st.items.concat(r.items); st.page = page; st.hasNext = r.hasNext;
} catch (e) { toast('Could not load: ' + (e.message || 'offline')); st.hasNext = false; }
busy = false; paint();
}
const chips = h('div', { class: 'seg' }, ...['popular', 'latest'].map((m) => h('button', { class: st.mode === m ? 'on' : '', onclick: () => { st.mode = m; st.query = ''; st.items = []; st.page = 0; st.hasNext = true; sourceScreen(sid); } }, m[0].toUpperCase() + m.slice(1))));
const search = h('input', { class: 'search', type: 'search', placeholder: `Search ${src.name}`, value: st.query, 'aria-label': 'Search source',
onkeydown: (e) => { if (e.key === 'Enter' && e.target.value.trim()) { st.mode = 'search'; st.query = e.target.value.trim(); fetchMore(true); chips.querySelectorAll('button').forEach((b) => b.classList.remove('on')); } } });
view.replaceChildren(h('header', { class: 'appbar' }, iconBtn('back', 'Back', () => history.back()), h('h1', {}, src.name), h('div', { class: 'actions' })), h('div', { class: 'pad-x' }, search), chips, results, h('div', { class: 'pad-x' }, more));
paint();
if (!st.items.length) fetchMore(true);
}
async function moreScreen() {
const theme = await kv.get('theme', 'auto');
const proxy = await kv.get('proxy', '');
const seg = (cur, opts, fn) => h('div', { class: 'seg tight' }, ...opts.map(([k, l]) => h('button', { class: cur === k ? 'on' : '', onclick: () => fn(k) }, l)));
const proxyIn = h('input', { class: 'search', type: 'url', value: proxy, placeholder: 'https://proxy.example/?url={url}', 'aria-label': 'Proxy URL template' });
view.replaceChildren(appBar('More'),
h('section', { class: 'pad' },
h('h3', { class: 'section flush' }, 'Theme'),
seg(theme, [['auto', 'System'], ['dark', 'Dark'], ['light', 'Light']], async (k) => { await kv.set('theme', k); applyTheme(k); moreScreen(); }),
h('h3', { class: 'section flush' }, 'Proxy for sources'),
h('p', { class: 'muted' }, 'Some sites block requests from a web app. If you run your own CORS proxy, put its address here with {url} where the target goes. Leave empty for none.'),
proxyIn,
h('button', { class: 'btn', onclick: async () => { await kv.set('proxy', proxyIn.value.trim()); setProxy(proxyIn.value); toast('Saved'); } }, 'Save'),
h('h3', { class: 'section flush' }, 'Hands-free reading'),
h('p', { class: 'muted' }, 'Open any chapter, then tap the sliders icon: auto panning, read aloud (OCR of speech bubbles), voice commands, head tilt and blink control, switch mode.'),
h('h3', { class: 'section flush' }, 'Data'),
h('button', { class: 'btn ghost', onclick: async () => { for (const s of ['history', 'updates']) await db.clear(s); toast('History and updates cleared'); } }, 'Clear history and updates')));
}
function applyTheme(t) { document.documentElement.dataset.theme = t === 'auto' ? '' : t; }
async function route() {
const hash = location.hash.slice(1) || 'library';
const [name, ...rest] = hash.split('/');
const arg = decodeURIComponent(rest.join('/'));
if (name !== 'read' && closeReader) { const c = closeReader; closeReader = null; c(); }
if (name === 'read') { if (!closeReader && !opening && document.getElementById('reader').hidden) return go('#library'); return; }
const tab = TABS.find(([k]) => k === name) ? name : name === 'manga' ? 'library' : name === 'source' ? 'browse' : 'library';
nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
nav.hidden = ['manga', 'source'].includes(name);
view.scrollTo?.(0, 0); window.scrollTo(0, 0);
const screens = { library: libraryScreen, updates: updatesScreen, history: historyScreen, browse: browseScreen, more: moreScreen, manga: () => mangaScreen(arg), source: () => sourceScreen(arg) };
await (screens[name] || libraryScreen)();
}
async function init() {
nav.append(...TABS.map(([k, l]) => h('button', { 'data-tab': k, onclick: () => go('#' + k) }, icon(k), h('span', {}, l))));
applyTheme(await kv.get('theme', 'auto'));
setProxy(await kv.get('proxy', ''));
for (const r of await db.all('read')) readSet.add(r.id);
await loadInstalled();
addEventListener('hashchange', route);
await route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}
init();

};
