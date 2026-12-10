// Keeps the app shell (and its font and map library) available offline. Car data is never cached.
const CACHE = "myskoda-1.12.1";
const SHELL = ["./", "index.html", "app.css", "app.js", "config.js", "icon.svg", "apple-touch-icon.png",
  "icon-192.png", "icon-512.png", "icon-maskable-512.png", "manifest.webmanifest"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin && url.pathname.endsWith("/version.json")) return; // always fresh, never cached
  if (url.origin === location.origin) {
    // App files: always ask GitHub whether they changed (cheap "not modified" answers), so a
    // new version is never hidden behind the browser's 10-minute cache. Cached copy when offline.
    const fresh = fetch(url.href, { cache: "no-cache", credentials: "same-origin" });
    e.respondWith(fresh.then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else if (url.hostname === "cdn.jsdelivr.net") {
    // Font and map library: cache first (versioned URLs).
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
      const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r;
    })));
  }
});
