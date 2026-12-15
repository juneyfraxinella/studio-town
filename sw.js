// Studio Town service worker: lets the game run offline after the first visit.
// When you change app.js, styles.css or index.html, raise the number in CACHE
// so phones pick up the new files. content.json is always checked online first.
const CACHE = 'studio-town-v5';
const FILES = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './content.json',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  // content.json: try the network first so weekly edits show up, but:
  // - keep it only if it is real JSON (wifi login pages at airports and cafes are not)
  // - after 3 seconds on slow wifi, use the saved copy instead of waiting
  if (req.url.includes('content.json')) {
    e.respondWith((async () => {
      const saved = await caches.match('./content.json');
      const live = fetch(req).then(async res => {
        if (!res.ok || res.redirected) throw new Error('bad response');
        await res.clone().json();
        const c = await caches.open(CACHE);
        await c.put('./content.json', res.clone());
        return res;
      });
      if (!saved) return live;
      const slow = new Promise(done => setTimeout(() => done(saved.clone()), 3000));
      return Promise.race([live.catch(() => saved.clone()), slow]);
    })());
    return;
  }

  // everything else: cache first, then network
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok && !res.redirected) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => req.mode === 'navigate' ? caches.match('./index.html') : undefined))
  );
});
