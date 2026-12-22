/* Precision Range X service worker. The build fills in version and file lists. */
const VERSION = '__VERSION__';
const SHELL = ['__SHELL__'];
const ASSETS = ['__ASSETS__'];
const CACHE = `prx-${VERSION}`;
const HOLD = 'prx-offline-choice';

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', ...SHELL.filter((f) => f !== 'index.html')]))); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith('prx-') && k !== CACHE && k !== HOLD);
    // Keep offline play working across updates if the player chose it.
    const had = (await caches.has(HOLD)); for (const k of old) await caches.delete(k); await self.clients.claim(); if (had) await cacheAll();
  })());
});
async function cacheAll(report) {
  const c = await caches.open(CACHE); let n = 0;
  for (const f of ASSETS) { if (!(await c.match(f, { ignoreVary: true }))) await c.add(f); report?.(++n / ASSETS.length); }
}
self.addEventListener('message', (e) => {
  const port = e.ports[0], d = e.data;
  if (d === 'skip') self.skipWaiting();
  if (d === 'cache') e.waitUntil(caches.open(HOLD).then(() => cacheAll((p) => port?.postMessage({ progress: p }))).then(() => port?.postMessage({ done: true }), (x) => port?.postMessage({ error: String(x) })));
  if (d === 'clear') e.waitUntil((async () => { await caches.delete(HOLD); const c = await caches.open(CACHE); for (const f of ASSETS) await c.delete(f); port?.postMessage({ done: true }); })());
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).catch(() => caches.match('./', { ignoreVary: true }))); return; }
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((r) => r ?? fetch(e.request)));
});
