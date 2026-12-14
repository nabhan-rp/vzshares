const CACHE_VERSION = 'vzshares-pwa-v3';
const STATIC_CACHE = `${CACHE_VERSION}-static`;

const PRECACHE_ASSETS = [
  '/offline',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

function isDevOrPreviewHost(hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.run.app') ||
    hostname.endsWith('.local')
  );
}

// Only cache hashed Next.js production chunks so unhashed dev bundles never cause hydration mismatches
function isImmutableHashedNextAsset(pathname) {
  if (!pathname.startsWith('/_next/static/')) return false;
  if (pathname.includes('/webpack/') || pathname.includes('hot-update')) return false;
  return /-[a-f0-9]{8,}\.[a-z0-9]+$/i.test(pathname) || pathname.startsWith('/_next/static/media/');
}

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
  if (isDevOrPreviewHost(self.location.hostname)) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const isDev = isDevOrPreviewHost(self.location.hostname);
  if (isDev) {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        const hadStaleCaches = keys.length > 0;
        await Promise.all(keys.map((k) => caches.delete(k)));
        await self.registration.unregister().catch(() => {});
        if (hadStaleCaches) {
          const clients = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
          });
          await Promise.all(
            clients.map((client) => ('navigate' in client ? client.navigate(client.url) : null))
          ).catch(() => {});
        }
      })()
    );
    return;
  }

  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('vzshares-pwa-') && k !== STATIC_CACHE)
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

  // Never intercept or cache assets/pages on dev or preview hosts
  if (isDevOrPreviewHost(reqUrl.hostname)) {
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

  // Only cache immutable hashed Next.js production chunks and static PWA icons
  if (isImmutableHashedNextAsset(reqUrl.pathname) || PRECACHE_ASSETS.includes(reqUrl.pathname)) {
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

  // Navigation requests: always fetch fresh HTML from network; only fall back to /offline when offline
  // (avoids serving stale cached SSR HTML referencing old chunk hashes after a new Cloudflare deploy)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const staticCache = await caches.open(STATIC_CACHE);
        const offlineFallback = await staticCache.match('/offline');
        return offlineFallback || Response.error();
      })
    );
  }
});
