/*
 * Keeps the trip pages usable without a connection. Pages under /t/ carry no
 * trip data (that lives in the browser's own storage), so their shell can be
 * kept safely. Server calls, uploaded photos, and shared links are never kept.
 */
const CACHE = 'trip-pages-1';
const NEVER = /^\/(api\/|_server|r\/|invite\/|sign-|forgot|confirm)/;

const keepable = (url) => url.origin === location.origin && !NEVER.test(url.pathname) && !url.pathname.includes('_serverFn');
const isTrip = (url) => url.pathname.startsWith('/t/');

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('trip-pages-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);

async function keep(urls) {
  const cache = await caches.open(CACHE);
  await Promise.all(
    [...new Set(urls)].map(async (u) => {
      const url = new URL(u, location.origin);
      if (!keepable(url)) return;
      if (url.pathname.startsWith('/assets/') && (await cache.match(url))) return;
      const response = await fetch(url).catch(() => null);
      if (response?.ok) await cache.put(url, response);
    })
  );
}
self.addEventListener('message', (e) => {
  if (e.data?.type === 'keep') e.waitUntil(keep(e.data.urls));
});

async function answer(request, url) {
  const cache = await caches.open(CACHE);
  // Built files have a hash in their name, so a kept copy is always right.
  if (url.pathname.startsWith('/assets/')) {
    const kept = await cache.match(url);
    if (kept) return kept;
  }
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic' && (request.mode !== 'navigate' || isTrip(url))) await cache.put(url, response.clone());
    return response;
  } catch (error) {
    const kept = (await cache.match(url)) ?? (await cache.match(url, { ignoreSearch: true }));
    if (kept) return kept;
    if (request.mode === 'navigate' && isTrip(url)) {
      const shell = await cache.match(url.pathname.split('/').slice(0, 3).join('/'));
      if (shell) return shell;
    }
    throw error;
  }
}
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !keepable(url)) return;
  if (request.mode === 'navigate' && !isTrip(url)) return;
  e.respondWith(answer(request, url));
});
