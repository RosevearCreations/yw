/* File: server-worker.js
   Brief description: Schema 163 Shared Core service worker.
   Pre-caches only the Core/public shell, now including the read-only Core Data browser service
   and the current workspace-organization layer. Safety, Finance, Jobs, and Admin JavaScript are
   fetched and cached only after the permission-driven browser runtime requests them.
   Auth callback, POST, and Supabase/API traffic remain uncached.
*/

'use strict';

// Build 361 cache provenance: const CACHE_NAME = 'ywi-shell-v2026-09-30b361';
// Build 374 cache provenance: const CACHE_NAME = 'ywi-shell-v2026-10-08b374';
// Build 388 cache provenance: const CACHE_NAME = 'ywi-shell-v2026-10-12b388';
const CACHE_NAME = 'ywi-shell-v20261206b611';
const APP_SHELL = [
  '/',
  '/index.html',
  '/help.html',
  '/style.css',
  '/it-readiness.css',
  '/app.js',
  '/manifest.json',
  '/favicon.ico',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/js/security.js',
  '/js/router.js',
  '/js/module-nav.js',
  '/js/mobile-menu.js',
  '/js/mobile-today.js?v=20261206b611',
  '/js/yw611-property-protection.js?v=20261206b611',
  '/js/yw602-property-portal.js?v=20261206b611',
  '/js/mobile-form-helper.js',
  '/js/app-config.js',
  '/js/workspace-organization.js',
  '/js/api.js',
  '/js/core-data-service.js',
  '/js/customer-portal.js',
  '/js/public-routes.js',
  '/js/account-ui.js',
  '/js/bootstrap.js',
  '/js/auth.js',
  '/js/ui-auth.js',
  '/js/profile-ui.js',
  '/js/reference-data.js',
  '/js/module-runtime.js',
  '/js/outbox.js'
];

async function cacheAppShellWithFallback() {
  const cache = await caches.open(CACHE_NAME);
  const attempts = await Promise.allSettled(
    APP_SHELL.map(async (assetUrl) => {
      try {
        const response = await fetch(assetUrl, { cache: 'reload' });
        if (response && response.ok) {
          await cache.put(assetUrl, response.clone());
        }
      } catch (error) {
        // Keep installing the repaired worker even when one optional/static asset is stale.
      }
    })
  );
  return attempts;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    cacheAppShellWithFallback().then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return Promise.resolve();
        })
      )
    ).then(() => self.clients.claim())
  );
});

function isSupabaseRequest(url) {
  return url.origin.includes('supabase.co');
}

function isRuntimeConfigRequest(url) {
  return url.pathname === '/js/app-config.js';
}

function isShellAssetRequest(url) {
  return url.origin === self.location.origin && (
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname === '/help.html' ||
    url.pathname === '/style.css' ||
    url.pathname === '/it-readiness.css' ||
    url.pathname === '/app.js' ||
    url.pathname === '/manifest.json' ||
    url.pathname.startsWith('/js/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/favicon.ico'
  );
}

function isApiLikeRequest(url) {
  return isSupabaseRequest(url) ||
    url.pathname.includes('/functions/v1/') ||
    url.pathname.includes('/auth/v1/') ||
    url.pathname.includes('/storage/v1/') ||
    url.pathname.includes('/rest/v1/');
}

function isAuthCallbackUrl(url) {
  const hash = url.hash || '';
  const search = url.search || '';
  const combined = `${search}${hash}`;
  return /(access_token|refresh_token|expires_at|expires_in|token_type|error|error_code|error_description|code)=/i.test(combined);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method !== 'GET') {
    return;
  }

  if (isApiLikeRequest(url) || isAuthCallbackUrl(url)) {
    return;
  }

  if (isRuntimeConfigRequest(url)) {
    event.respondWith(
      fetch(req)
        .then((response) => {
          const copy = response.clone();
          if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((response) => {
          if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', response.clone())).catch(() => {});
          return response;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('/index.html')))
    );
    return;
  }

  if (isShellAssetRequest(url)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const network = fetch(req)
          .then((response) => {
            if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(req, response.clone())).catch(() => {});
            return response;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(network.then(() => undefined));
          return cached;
        }
        return network.then((response) => response || Response.error());
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;

      return fetch(req).then((response) => {
        const responseClone = response.clone();

        if (response.ok && url.origin === self.location.origin) {
          caches.open(CACHE_NAME).then((cache) => cache.put(req, responseClone)).catch(() => {});
        }

        return response;
      });
    })
  );
});