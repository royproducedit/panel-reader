export default async function handler(req, res) {
res.setHeader('Access-Control-Allow-Origin', '*');
res.setHeader('Access-Control-Allow-Headers', '*');
if (req.method === 'OPTIONS') return res.status(204).end();
let u;
try { u = new URL(String(req.query.url || '')); } catch (e) { return res.status(400).send('bad url'); }
const h = u.hostname;
if (u.protocol !== 'https:' || !(h === 'mangadex.org' || h.endsWith('.mangadex.org') || h.endsWith('.mangadex.network'))) return res.status(403).send('host not allowed');
try {
const r = await fetch(u.toString(), { headers: { 'User-Agent': 'PanelReader/1.0' } });
const buf = Buffer.from(await r.arrayBuffer());
res.setHeader('Content-Type', r.headers.get('content-type') || 'application/json');
res.setHeader('Cache-Control', 's-maxage=60');
return res.status(r.status).send(buf);
} catch (e) { return res.status(502).send('upstream error'); }
}
