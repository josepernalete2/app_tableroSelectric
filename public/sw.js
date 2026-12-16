// Service Worker para TableroSelectric PWA (Offline-First Campo)
// Versión: celectrik-v6 - Precache total __WB_MANIFEST + Cache-First assets + Network-First 2.5s SPA + Auto-refresh
const CACHE_NAME = 'celectrik-v6';

// Inyección de manifiesto de precache de Workbox (VitePWA injectManifest)
const wbManifest = self.__WB_MANIFEST || [];

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-192x192.png',
  '/pwa-maskable-512x512.png'
];

const STATIC_ASSET_RE = /\.(?:js|css|png|svg|woff2|ico|webp|json)$/i;

function normalizeManifestUrl(entry) {
  const raw = typeof entry === 'string' ? entry : (entry && entry.url ? String(entry.url) : '');
  if (!raw) return null;
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  return raw.startsWith('/') ? raw : `/${raw}`;
}

function isStaticAssetRequest(url) {
  return url.pathname.startsWith('/assets/') || STATIC_ASSET_RE.test(url.pathname);
}

async function fetchWithTimeout(request, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(request, { signal: controller.signal });
    return response;
  } finally {
    clearTimeout(timer);
  }
}

// 1. Instalación: precachear TODO el bundle (__WB_MANIFEST + STATIC_ASSETS)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const urlSet = new Set(STATIC_ASSETS);
      (Array.isArray(wbManifest) ? wbManifest : []).forEach((entry) => {
        const normalized = normalizeManifestUrl(entry);
        if (normalized) urlSet.add(normalized);
      });

      const urlsToPrecache = Array.from(urlSet);
      await Promise.allSettled(
        urlsToPrecache.map(async (assetUrl) => {
          try {
            const resp = await fetch(assetUrl, { cache: 'reload' });
            if (resp && resp.ok) {
              await cache.put(assetUrl, resp.clone());
              if (assetUrl === '/index.html') {
                await cache.put('/', resp.clone());
              }
            }
          } catch (err) {
            console.warn(`[SW] Aviso precaching ${assetUrl}:`, err?.message || err);
          }
        })
      );

      // Garantizar copia de /index.html bajo '/' y '/index.html'
      const cachedIndex = await cache.match('/index.html');
      if (cachedIndex) {
        await cache.put('/', cachedIndex.clone());
      } else {
        const cachedRoot = await cache.match('/');
        if (cachedRoot) {
          await cache.put('/index.html', cachedRoot.clone());
        }
      }
    }).then(() => self.skipWaiting())
  );
});

// 2. Activación: limpiar cachés antiguas, tomar control inmediato y notificar a pestañas abiertas
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
      .then(async () => {
        const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        allClients.forEach((client) => {
          try {
            client.postMessage({ type: 'SW_UPDATED', version: CACHE_NAME });
          } catch {
            // Ignorar si la pestaña no acepta mensajes
          }
        });
      })
  );
});

// 3. Estrategia de Fetch Offline-First:
// - /api/*, /socket.io y métodos != GET: NETWORK ONLY (bypass total)
// - /assets/* y estáticos (.js, .css, .woff2, .svg, .png, .ico): CACHE-FIRST (0 ms offline/señal débil)
// - Navegación SPA (mode === 'navigate'): NETWORK-FIRST con timeout 2.5s -> fallback inmediato a /index.html
self.addEventListener('fetch', (event) => {
  if (
    event.request.method !== 'GET' ||
    event.request.url.includes('/api/') ||
    event.request.url.includes('/socket.io')
  ) {
    return;
  }

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api')) {
    return;
  }

  // A. Assets versionados y estáticos -> Cache-First
  if (isStaticAssetRequest(url)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(event.request, { ignoreSearch: false });
        if (cached) return cached;

        const networkResponse = await fetch(event.request);
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          cache.put(event.request, networkResponse.clone()).catch(() => {});
        }
        return networkResponse;
      })
    );
    return;
  }

  // B. Navegación SPA -> Network-First con timeout de 2.5s y fallback garantizado a /index.html
  if (event.request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const networkResponse = await fetchWithTimeout(event.request, 2500);
          if (networkResponse && networkResponse.ok) {
            cache.put('/index.html', networkResponse.clone()).catch(() => {});
            cache.put('/', networkResponse.clone()).catch(() => {});
            return networkResponse;
          }
        } catch {
          // Red sin señal o lenta (>2.5s): entregar app shell inmediatamente desde caché
        }

        const cachedIndex =
          (await cache.match('/index.html', { ignoreSearch: true })) ||
          (await cache.match('/', { ignoreSearch: true })) ||
          (await caches.match('/index.html', { ignoreSearch: true }));

        if (cachedIndex) return cachedIndex;
        return new Response('Sin conexión y sin caché local disponible. Recargue con señal para inicializar.', {
          status: 503,
          statusText: 'Offline',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })()
    );
    return;
  }

  // C. Otros recursos GET same-origin -> Network-First sin falsos 503 cuando hay red
  event.respondWith(
    fetch(event.request).catch(async (err) => {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      if (self.navigator && self.navigator.onLine === false) {
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      }
      throw err;
    })
  );
});

// 4. Manejo de Notificaciones Push
self.addEventListener('push', (event) => {
  let data = { title: 'Selectric Alerta', body: 'Nueva actualización en tus inspecciones eléctricas.' };
  try {
    if (event.data) {
      data = event.data.json();
    }
  } catch {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  const options = {
    body: data.body || data.mensaje,
    icon: '/pwa-192x192.png',
    badge: '/favicon.svg',
    vibrate: [100, 50, 100],
    data: {
      url: data.url || '/'
    }
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'TableroSelectric', options)
  );
});

// 5. Clic en Notificación Push
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const urlToOpen = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url === urlToOpen && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
