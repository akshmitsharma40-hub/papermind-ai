/* Papermind AI service worker: keeps the app usable offline after the first full load. */
const CACHE = 'papermind-shell-v2';
const SCOPE = self.registration.scope;
const at = (path) => new URL(path, SCOPE).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll([at(''), at('index.html'), at('manifest.webmanifest'), at('icon-192.png'), at('icon-512.png')]),
      )
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Pages: try the network first so new builds show up, then fall back to the cache.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches
            .open(CACHE)
            .then((cache) => cache.put(at('index.html'), copy))
            .catch(() => undefined);
          return response;
        })
        .catch(() => caches.match(at('index.html')).then((cached) => cached || caches.match(at('')))),
    );
    return;
  }

  // Static files: serve from the cache when present, otherwise fetch and save.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches
            .open(CACHE)
            .then((cache) => cache.put(request, copy))
            .catch(() => undefined);
        }
        return response;
      });
    }),
  );
});
