const CACHE_NAME = 'voicecast-shell-v1';
const scopeUrl = self.registration.scope;
const indexUrl = new URL('index.html', scopeUrl).toString();
const APP_SHELL = [
  'index.html',
  'manifest.webmanifest',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-180.png'
].map(path => new URL(path, scopeUrl).toString());

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith('voicecast-') && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== 'GET'
    || url.origin !== self.location.origin
    || url.pathname.includes('/api/')
    || url.pathname.endsWith('/runtime-config.js')) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async response => {
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(indexUrl, response.clone());
          }
          return response;
        })
        .catch(async () => (await caches.match(indexUrl)) || Response.error())
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(async cached => {
      if (cached) {
        return cached;
      }

      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    })
  );
});
