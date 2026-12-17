var __d=window.__d=window.__d||{};
__d['suwayomi-ext.js']=function(exports,__r){
async function gql(query, variables) {
const r = await fetch('/api/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
if (!r.ok) throw new Error('HTTP ' + r.status);
const j = await r.json();
if (j.errors && j.errors.length) throw new Error(j.errors[0].message);
return j.data;
}
let avail;
const available = () => (avail ??= gql('{ __typename }').then(() => true, () => false));
function normalize(raw) {
let u = String(raw || '').trim().replace(/^["'<]+|["'>]+$/g, '');
if (!u) throw new Error('Paste a link first');
if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
let m = u.match(/^https?:\/\/github\.com\/([^\/]+)\/([^\/#?]+?)(?:\.git)?\/?$/i);
if (m) return 'https://raw.githubusercontent.com/' + m[1] + '/' + m[2] + '/repo/index.min.json';
m = u.match(/^https?:\/\/github\.com\/([^\/]+)\/([^\/]+)\/(?:tree|blob)\/([^\/]+)\/?(.*)$/i);
if (m) {
const rest = m[4].replace(/\/$/, '');
const file = /\.(json|pb)$/i.test(rest) ? rest : (rest ? rest + '/' : '') + 'index.min.json';
return 'https://raw.githubusercontent.com/' + m[1] + '/' + m[2] + '/' + m[3] + '/' + file;
}
if (/^https?:\/\/[^?#]*\/$/.test(u)) return u + 'index.min.json';
return u;
}
async function storesField() {
for (const f of ['extensionStores', 'extensionRepos']) {
try { const d = await gql('{ settings { ' + f + ' } }'); return { f, list: d.settings[f] || [] }; } catch { /* try next name */ }
}
throw new Error('This Suwayomi version has no extension-store setting. Update Suwayomi and try again.');
}
const setStores = (f, list) => gql('mutation{ setSettings(input:{settings:{' + f + ': ' + JSON.stringify(list) + '}}){ settings{ ' + f + ' } } }');
const refresh = () => gql('mutation{ fetchExtensions(input:{}){ extensions{ pkgName } } }');
async function addStore(raw) {
if (!(await available())) return null;
const url = normalize(raw);
const { f, list } = await storesField();
const had = list.includes(url);
if (!had) await setStores(f, [...list, url]);
try {
const d = await refresh();
return 'Link added. ' + (d.fetchExtensions.extensions || []).length + ' extensions available below.';
} catch (e) {
if (!had) { try { await setStores(f, list); } catch { /* ignore */ } }
throw new Error('Suwayomi could not read that link (' + (e.message || 'error') + ')');
}
}
const LIST = '{ extensions(first: 3000){ nodes{ pkgName name lang versionName isInstalled hasUpdate isObsolete } } }';
const patch = (pkg, p) => gql('mutation($i: UpdateExtensionInput!){ updateExtension(input:$i){ extension{ pkgName isInstalled } } }', { i: { id: pkg, patch: p } });
function panel(h, toast) {
const box = h('div');
available().then(async (ok) => {
if (!ok) return;
let all = [];
const q = h('input', { class: 'search', type: 'search', placeholder: 'Search extensions (name or language)', 'aria-label': 'Search extensions' });
const status = h('p', { class: 'muted pad' });
const list = h('ul', { class: 'rows' });
const draw = () => {
const term = q.value.trim().toLowerCase();
const hits = all.filter((x) => !x.isObsolete && (!term || x.name.toLowerCase().includes(term) || x.lang.toLowerCase() === term)).sort((a, b) => (b.isInstalled - a.isInstalled) || a.name.localeCompare(b.name)).slice(0, 40);
status.textContent = all.length ? (hits.length ? '' : 'No match.') : 'No extensions yet. Add a repo link above.';
list.replaceChildren(...hits.map((x) => {
const btn = h('button', { class: 'btn small' + (x.isInstalled && !x.hasUpdate ? ' ghost' : ''), onclick: async () => {
btn.disabled = true;
try {
await patch(x.pkgName, x.isInstalled ? (x.hasUpdate ? { update: true } : { uninstall: true }) : { install: true });
await load();
await __r('sources.js').loadInstalled();
toast(x.isInstalled && !x.hasUpdate ? 'Removed ' + x.name : 'Ready: ' + x.name);
} catch (e) { toast(e.message || 'Failed'); btn.disabled = false; }
} }, x.isInstalled ? (x.hasUpdate ? 'Update' : 'Remove') : 'Install');
return h('li', {}, h('div', { class: 'row' }, h('div', { class: 'thumb letter' }, (x.name || '?').replace(/^[^:]*:\s*/, '')[0] || '?'),
h('div', { class: 'row-text' }, h('strong', {}, x.name.replace(/^[^:]*:\s*/, '')), h('span', { class: 'muted' }, x.lang.toUpperCase() + ' \u00b7 v' + x.versionName)), btn));
}));
};
const load = async () => { try { all = (await gql(LIST)).extensions.nodes; } catch (e) { status.textContent = 'Could not load extensions: ' + (e.message || 'error'); } draw(); };
q.addEventListener('input', draw);
box.append(h('h3', { class: 'section' }, 'Extensions on your PC'), h('div', { class: 'pad-x' }, q), status, list);
await load();
});
return box;
}
exports.addStore=addStore;exports.panel=panel;exports.normalize=normalize;
};
