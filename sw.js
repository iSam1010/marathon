// Darts Marathon V2.3
// Service Worker
// Copyright © Sam Harper. All rights reserved.

const base = self.registration.scope;
const cacheName = 'darts-marathon-shell-' + base;

const app = new URL('darts.html', base).href;
const media = new URL('media/', base).href;
const manifest = new URL('manifest.json', base).href;

// Firebase SDK files
const sdk = new Set([
  'app',
  'firestore'
].map(name =>
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-' +
  name + '-compat.js'
));

// Save successful responses to cache
async function remember(key, response) {
  if (
    response.status !== 200 ||
    response.redirected ||
    /no-store/i.test(
      response.headers.get('Cache-Control') || ''
    )
  ) return;

  const cache = await caches.open(cacheName);
  await cache.put(key, response.clone());
}

// INSTALL
self.addEventListener('install', event => {
  event.waitUntil((async () => {

    // Missing optional files won't prevent installation
    await Promise.allSettled([
      app,
      manifest,
      media + 'images/logo.png',
      media + 'sounds/gameon.mp3',
      ...sdk
    ].map(async url => {
      const res = await fetch(url, {
        cache: 'no-cache'
      });

      await remember(url, res);
    }));

    await self.skipWaiting();

  })());
});

// ACTIVATE
self.addEventListener('activate', event => {
  event.waitUntil((async () => {

    await self.clients.claim();

    // Remove the legacy V1 cache only when
    // replacement HTML has been cached successfully
    const cache = await caches.open(cacheName);

    if (await cache.match(app)) {
      await caches.delete('darts-marathon-v1');
    }

  })());
});

// NETWORK FIRST
// Always attempt to retrieve the latest version.
// Fall back to cache if the network is unavailable.

async function networkFirst(req, key) {
  let response;

  try {
    response = await fetch(req, {
      cache: 'no-cache'
    });
  } catch {}

  // Network failure or server error
  if (!response || response.status >= 500) {
    try {
      const cache = await caches.open(cacheName);
      const saved = await cache.match(key);

      if (saved) return saved;
    } catch {}

    return response || Response.error();
  }

  // Update cached copy
  try {
    await remember(key, response);
  } catch {}

  return response;
}

// FETCH
self.addEventListener('fetch', event => {
  const req = event.request;

  // Ignore non-GET requests and media range requests
  if (
    req.method !== 'GET' ||
    req.headers.has('range')
  ) return;

  const url = new URL(req.url);

  // Support spectator and scorer QR links
  url.hash = '';

  const key = url.href;

  // App navigation
  if (req.mode === 'navigate') {
    url.search = '';

    if (url.href === app) {
      event.respondWith(
        networkFirst(req, app)
      );
    }

    return;
  }

  // Manifest, images, sounds and Firebase SDK
  if (
    key === manifest ||
    key.startsWith(media) ||
    sdk.has(key)
  ) {
    event.respondWith(
      networkFirst(req, key)
    );
  }

  // All other requests, including live Firestore
  // communication, pass through untouched.
});
