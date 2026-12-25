/* Keeps a copy of the app so it opens without a connection.
   The app's own files always come from the network first, so an update shows up
   on the next visit. Invoices never pass through here; they stay in localStorage. */
const CACHE = 'billsheet-1';
const APP = [
  './', 'css/app.css', 'css/invoice.css',
  'js/core.js', 'js/rules.js', 'js/pdf.js', 'js/templates.js', 'js/app.js',
  'manifest.webmanifest', 'icons/icon-192.png',
];
const LIBRARIES = [
  'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js',
];
const CDN_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(APP.map((u) => new Request(u, { cache: 'reload' })));
    await Promise.all(LIBRARIES.map((u) => cache.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith('billsheet-') && k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request.url, { cache: 'no-cache', signal: AbortSignal.timeout(6000) });
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(request, { ignoreSearch: true })
      || (request.mode === 'navigate' && await cache.match('./'));
    if (hit) return hit;
    throw err;
  }
}

/* Versioned libraries and fonts don't change, so one download is enough. */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === self.location.origin) e.respondWith(networkFirst(e.request));
  else if (CDN_HOSTS.includes(url.hostname)) e.respondWith(cacheFirst(e.request));
});
