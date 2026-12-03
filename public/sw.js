/* Personal Life OS service worker.
 *
 * Caching rules (privacy first):
 *  - Hashed build assets (/_next/static) and icons: cache-first.
 *  - App page shells (HTML with no user data — data is fetched client-side
 *    under RLS): network-first, cached copy used only when offline.
 *  - Anything cross-origin (Supabase REST/Storage/Functions, signed URLs,
 *    vault files, news images) and any non-GET request is NEVER cached.
 *  - All caches are cleared on sign-out via a CLEAR_PRIVATE_CACHES message.
 *
 * OneSignal: when OneSignal registers this file (it adds ?appId=…), its
 * push handlers are imported so a single worker controls the scope.
 */

const VERSION = "plos-v1";
const STATIC_CACHE = `${VERSION}-static`;
const PAGES_CACHE = `${VERSION}-pages`;
const OFFLINE_URL = "/offline";
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];
const APP_ROUTES = [
  "/overview",
  "/finance",
  "/bills",
  "/savings",
  "/debts",
  "/vault",
  "/library",
  "/news",
  "/ai-news",
  "/bible",
  "/assistant",
  "/settings",
];

try {
  if (new URL(self.location.href).searchParams.has("appId")) {
    importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");
  }
} catch (error) {
  // Push stays unavailable until the next successful update; caching still works.
  console.warn("[sw] OneSignal worker unavailable", error);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith("plos-") && !key.startsWith(VERSION)).map((key) => caches.delete(key)),
      );
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
      await self.clients.claim();
    })(),
  );
});

function isAppRoute(pathname) {
  return APP_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never touch Supabase or third-party traffic
  if (url.pathname.startsWith("/auth/") || url.pathname.startsWith("/api/")) return;
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(event));
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
  }
});

async function handleNavigation(event) {
  const { request } = event;
  const url = new URL(request.url);
  try {
    const preloaded = await event.preloadResponse;
    const response = preloaded || (await fetch(request));
    if (
      response.ok &&
      !response.redirected &&
      response.type === "basic" &&
      isAppRoute(url.pathname)
    ) {
      const cache = await caches.open(PAGES_CACHE);
      await cache.put(url.pathname, response.clone());
    }
    return response;
  } catch {
    const cache = await caches.open(PAGES_CACHE);
    const cachedPage = await cache.match(url.pathname);
    if (cachedPage) return cachedPage;
    const offline = await caches.match(OFFLINE_URL);
    return offline || new Response("You are offline.", { status: 503, headers: { "Content-Type": "text/plain" } });
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    const cache = await caches.open(STATIC_CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  if (type === "SKIP_WAITING") self.skipWaiting();
  if (type === "CLEAR_PRIVATE_CACHES") {
    event.waitUntil(caches.delete(PAGES_CACHE));
  }
});

// Background Sync: wake open clients so they flush the IndexedDB outbox
// using their own authenticated Supabase session.
self.addEventListener("sync", (event) => {
  if (event.tag === "plos-outbox") {
    event.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        for (const client of clients) client.postMessage({ type: "FLUSH_OUTBOX" });
      }),
    );
  }
});

// Fallback click handler for notifications not shown by OneSignal.
self.addEventListener("notificationclick", (event) => {
  const target = (event.notification.data && event.notification.data.url) || "/overview";
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
