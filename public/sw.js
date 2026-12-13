const CACHE_VERSION = 'vzshares-pwa-v1';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const PAGE_CACHE = `${CACHE_VERSION}-pages`;

const PRECACHE_ASSETS = [
  '/offline',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

function openShareDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('vzshares-pwa-share', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('pending_shares')) {
        db.createObjectStore('pending_shares', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveIncomingShare(payload) {
  const db = await openShareDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('pending_shares', 'readwrite');
    const store = tx.objectStore('pending_shares');
    store.put(payload);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('vzshares-pwa-') && k !== STATIC_CACHE && k !== PAGE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function handleShareTargetPost(request) {
  try {
    const formData = await request.formData();
    const rawFiles = [...formData.getAll('files'), ...formData.getAll('file')];
    const files = [];
    for (const item of rawFiles) {
      if (item instanceof File && item.size > 0) {
        const buffer = await item.arrayBuffer();
        files.push({
          name: item.name || 'shared-file',
          type: item.type || 'application/octet-stream',
          lastModified: item.lastModified || Date.now(),
          buffer,
        });
      }
    }

    const title = String(formData.get('title') || '').trim();
    const text = String(formData.get('text') || '').trim();
    const url = String(formData.get('url') || '').trim();
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    await saveIncomingShare({
      id,
      createdAt: Date.now(),
      title,
      text,
      url,
      files,
    });

    return Response.redirect(`/?shareTarget=${encodeURIComponent(id)}`, 303);
  } catch {
    return Response.redirect('/?shareTargetError=1', 303);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const reqUrl = new URL(request.url);

  if (reqUrl.origin !== self.location.origin) {
    return;
  }

  // Intercept Android/Desktop OS Share Target multipart POST
  if (request.method === 'POST' && reqUrl.pathname === '/share-target') {
    event.respondWith(handleShareTargetPost(request));
    return;
  }

  if (request.method !== 'GET') {
    return;
  }

  // Never cache live API endpoints or private share pages
  if (reqUrl.pathname.startsWith('/api/') || reqUrl.pathname.startsWith('/s/')) {
    return;
  }

  // Static immutable build assets & PWA icons: Cache-First
  if (
    reqUrl.pathname.startsWith('/_next/static/') ||
    PRECACHE_ASSETS.includes(reqUrl.pathname)
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const fresh = await fetch(request);
        if (fresh && fresh.ok) {
          cache.put(request, fresh.clone()).catch(() => {});
        }
        return fresh;
      })
    );
    return;
  }

  // Navigation requests: Network-First with Offline App Shell fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && reqUrl.pathname !== '/share-target') {
            const copy = response.clone();
            caches
              .open(PAGE_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const pageCache = await caches.open(PAGE_CACHE);
          const cachedPage = await pageCache.match(request);
          if (cachedPage) return cachedPage;
          const staticCache = await caches.open(STATIC_CACHE);
          const offlineFallback = await staticCache.match('/offline');
          return offlineFallback || Response.error();
        })
    );
  }
});
