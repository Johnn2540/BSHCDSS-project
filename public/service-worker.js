// Shows a friendly page when the connection drops. Nothing else is stored on the device: pages carry
// sign-in state, form tokens and live content, so they always come from the network.
// Change VERSION whenever the offline page or its icon changes. See docs/pwa.md.
'use strict';

const VERSION = '1';
const CACHE = 'bshcdss-offline-' + VERSION;
const OFFLINE_PAGE = '/offline';
const OFFLINE_ICON = '/images/brand/app-icon-192.png';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll([OFFLINE_PAGE, OFFLINE_ICON].map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('bshcdss-offline-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === OFFLINE_ICON) {
    event.respondWith(caches.match(OFFLINE_ICON).then((saved) => saved || fetch(request)));
    return;
  }

  // Page visits only. Downloads, form posts, styles, scripts, photos and API calls are left to the browser.
  if (request.mode !== 'navigate' || /^\/(documents|api)\//.test(url.pathname)) return;
  event.respondWith(
    fetch(request).catch(async () => (await caches.match(OFFLINE_PAGE)) || Response.error())
  );
});
