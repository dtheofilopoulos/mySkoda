// Keeps the app available offline. Car data is never cached.
const CACHE = "myskoda-3.0.2";
const SHELL = ["./", "index.html", "config.js", "icon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "manifest.webmanifest"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith("/version.json")) return; // always fresh
  const put = (r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; };
  if (url.pathname.includes("/assets/")) {
    // file names carry a hash, so they never change: cache first
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then(put)));
    return;
  }
  // the page, config and icons: ask GitHub first (cheap "not modified"), cached copy when offline
  e.respondWith(fetch(url.href, { cache: "no-cache", credentials: "same-origin" }).then(put).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
