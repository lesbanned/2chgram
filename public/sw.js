const SHELL = 'shell-v1';
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(SHELL);
  const html = await (await fetch('./', { cache: 'reload' })).text();
  const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
  await c.addAll(['./', ...assets]);
  self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));

async function cacheFirst(req, name) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200) c.put(req, res.clone()).catch(() => {});
  return res;
}
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || req.headers.has('range')) return;
  if (url.pathname.endsWith('/media/') && req.destination === 'image') e.respondWith(cacheFirst(req, 'media'));
  else if (req.mode === 'navigate') e.respondWith(fetch(req).catch(() => caches.match('./')));
  else if (url.origin === location.origin && !url.pathname.includes('/api/')) e.respondWith(cacheFirst(req, SHELL));
});
