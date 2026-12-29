// Always shows the newest version when there is internet, and the saved copy when there is none.
const CACHE = 'my-piano-9';
const FILES = ['./', 'index.html', 'sound.js', 'music/index.html', 'draw/index.html', 'draw/pages.js', 'draw/pictures.js', 'draw/voice.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => {
  // 'reload' skips the browser's own store, which could hand back an old copy
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k.startsWith('my-piano-') && k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    // an older version is open on the screen: refresh it (not awaited, or it would wait on itself)
    if (old.length) for (const w of await self.clients.matchAll({ type: 'window' })) if (w.frameType !== 'nested') w.navigate(w.url).catch(() => {});
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const saved = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request.url, { cache: 'no-cache' }).then(async r => { if (r.ok) await c.put(e.request.url, r.clone()); return r; });
    if (!saved) return net;
    e.waitUntil(net.catch(() => {}));
    if (e.request.mode !== 'navigate') return saved;
    // wait up to 3 seconds for the newest page, then use the saved one
    const late = new Promise(r => setTimeout(() => r(saved), 3000));
    return Promise.race([net.then(r => r.ok ? r : saved).catch(() => saved), late]);
  })());
});
