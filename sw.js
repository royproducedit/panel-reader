const CACHE = 'panel-reader-v1';
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
e.waitUntil((async () => {
for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
await self.clients.claim();
})());
});
self.addEventListener('fetch', (e) => {
const req = e.request;
if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // only our own files
e.respondWith((async () => {
try {
const res = await fetch(req);
if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
return res;
} catch {
return (await caches.match(req)) || (await caches.match('./index.html')) || Response.error();
}
})());
});
