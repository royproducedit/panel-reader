var __d=window.__d=window.__d||{};
__d['suwayomi.js']=function(exports,__r){
async function gql(query, variables) {
const r = await fetch('/api/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
if (!r.ok) throw new Error('HTTP ' + r.status);
const j = await r.json();
if (j.errors && j.errors.length) throw new Error(j.errors[0].message);
return j.data;
}
const abs = (u) => (u ? (/^https?:/i.test(u) ? u : location.origin + u) : '');
const toItem = (m) => ({ mangaId: String(m.id), title: m.title || 'Untitled', cover: abs(m.thumbnailUrl) });
const FETCH = 'mutation($i: FetchSourceMangaInput!){ fetchSourceManga(input:$i){ hasNextPage mangas{ id title thumbnailUrl } } }';
function makeSource(s) {
const run = async (type, page, query) => {
const d = await gql(FETCH, { i: { source: String(s.id), type, page, query: query || null } });
const p = d.fetchSourceManga;
return { items: p.mangas.map(toItem), hasNext: !!p.hasNextPage };
};
return {
id: 'sw-' + s.id, name: s.displayName || s.name, lang: s.lang || '', builtin: false,
popular: (p) => run('POPULAR', p),
latest: (p) => run('LATEST', p),
search: (q, p) => run('SEARCH', p, q),
async details(id) {
const d = await gql('mutation($i: FetchMangaInput!){ fetchManga(input:$i){ manga{ title author description status thumbnailUrl } } }', { i: { id: Number(id) } });
const m = d.fetchManga.manga;
return { title: m.title || '', cover: abs(m.thumbnailUrl), author: m.author || '', description: (m.description || '').trim(), status: (m.status || '').toLowerCase().replace(/_/g, ' ') };
},
async chapters(id) {
let nodes = [];
try {
nodes = (await gql('mutation($i: FetchChaptersInput!){ fetchChapters(input:$i){ chapters{ id name chapterNumber uploadDate sourceOrder } } }', { i: { mangaId: Number(id) } })).fetchChapters.chapters;
} catch {
nodes = (await gql('query($c: ChapterConditionInput){ chapters(condition:$c){ nodes{ id name chapterNumber uploadDate sourceOrder } } }', { c: { mangaId: Number(id) } })).chapters.nodes;
}
return nodes.slice().sort((a, b) => a.sourceOrder - b.sourceOrder).map((c) => ({
id: String(c.id), name: c.name || ('Chapter ' + c.chapterNumber), number: c.chapterNumber >= 0 ? c.chapterNumber : null, date: Number(c.uploadDate) || 0,
}));
},
async pages(chapterId) {
const d = await gql('mutation($i: FetchChapterPagesInput!){ fetchChapterPages(input:$i){ pages } }', { i: { chapterId: Number(chapterId) } });
return d.fetchChapterPages.pages.map(abs);
},
};
}
async function loadSuwayomi() {
const d = await gql('{ sources{ nodes{ id name lang displayName } } }');
return d.sources.nodes.filter((s) => String(s.id) !== '0').map(makeSource);
}
exports.loadSuwayomi=loadSuwayomi;
};
