// Optional standalone fallback for a public, dedicated root origin.
// Adapt the namespace and explicit PUBLIC_ROUTES before use. No runtime writes.
const PREFIX = 'reading-example:offline:';
const CURRENT = PREFIX + '2';
const FILE = '/offline.html';
const PUBLIC_ROUTES = new Set(['/', '/read/']);
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const page = await fetch(FILE, {credentials:'omit', cache:'no-store', redirect:'error'});
    if (page.status !== 200 || !/^text\/html(?:;|$)/i.test(page.headers.get('Content-Type') || '') ||
        page.headers.get('X-Offline-Page') !== 'public-v1') throw new Error('Public fallback unavailable');
    await (await caches.open(CURRENT)).put(FILE, page);
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CURRENT).map(k=>caches.delete(k)));
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || req.mode !== 'navigate' || url.origin !== location.origin ||
      url.search || !PUBLIC_ROUTES.has(url.pathname)) return;
  event.respondWith(fetch(req).catch(async () =>
    (await caches.match(FILE, {cacheName:CURRENT})) || Response.error()));
});
