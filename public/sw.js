const CACHE_NAME = 'iron-horizon-v5';
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/data/units.json',
  '/fonts/ChakraPetch-Bold.woff2',
  '/fonts/ShareTechMono-Regular.woff2',
  '/fonts/Vazirmatn-Regular.woff2',
  '/fonts/Vazirmatn-Bold.woff2',
  '/icons/icon.svg',
  '/manifest.webmanifest',
  '/draco/draco_decoder.wasm',
  '/draco/draco_wasm_wrapper.js',
  '/draco/draco_decoder.js',
  '/models/Fighter.glb',
  '/models/Tank.glb',
  '/models/Ship.glb'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] Pre-caching static game assets...');
      return cache.addAll(PRECACHE_URLS).catch(err => {
        console.warn('[SW] Some precache items skipped during install:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  
  // Only handle GET requests
  if (request.method !== 'GET') return;

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        // Return cached immediately, fetch in background to update cache
        fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            caches.open(CACHE_NAME).then((cache) => cache.put(request, networkResponse));
          }
        }).catch(() => {
          // Offline, ignore network error
        });
        return cachedResponse;
      }

      // If not in cache, try network
      return fetch(request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }

        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(request, responseToCache);
        });

        return networkResponse;
      }).catch(async () => {
        // Fallback for navigation requests when offline
        if (request.mode === 'navigate') {
          const cache = await caches.open(CACHE_NAME);
          const cachedHome = await cache.match('/') || await cache.match('/index.html');
          if (cachedHome) return cachedHome;
        }
        return new Response('Offline: Asset not available', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: new Headers({ 'Content-Type': 'text/plain' })
        });
      });
    })
  );
});
