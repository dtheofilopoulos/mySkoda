// Keeps the app available offline. Car data is never cached.
const CACHE = "myskoda-2.3.0";
const SHELL = ["./", "index.html", "config.js", "icon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "manifest.webmanifest", "manifest-bolt.webmanifest", "bolt-icon.svg", "bolt-apple-touch-icon.png", "bolt-icon-192.png", "bolt-icon-512.png", "bolt-icon-maskable-512.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  // old app versions only ("myskoda-1.9.2"); your photos, preferences and the car's picture stay
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^myskoda-\d/.test(k) && k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
// App files no longer named by any recent build (assets.json, written at each release) leave the phone
async function prune() {
  const r = await fetch("assets.json", { cache: "no-cache" });
  if (!r.ok) return;
  const keep = new Set((await r.json()).builds.flatMap((b) => b.files));
  if (!keep.size) return;
  const c = await caches.open(CACHE);
  for (const req of await c.keys()) {
    const path = new URL(req.url).pathname;
    if (path.includes("/assets/") && !keep.has(path.split("/").pop())) await c.delete(req);
  }
}
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith("/version.json") || url.pathname.endsWith("/build.json")) return; // always fresh
  // the car's photo kept from the last time Škoda's picture loaded, for when the link has expired or is missing
  if (url.pathname.endsWith("/car-photo")) {
    e.respondWith(caches.open("myskoda-car").then((c) => c.match("photo-" + (url.searchParams.get("vin") || ""))).then((hit) => hit || new Response("", { status: 404 })));
    return;
  }
  const mine = (req) => caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true })); // only this version's copies
  const put = (r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; };
  if (url.pathname.includes("/assets/")) {
    // file names carry a hash, so they never change: cache first
    e.respondWith(mine(e.request).then((hit) => hit || fetch(e.request).then(put)));
    return;
  }
  // the page itself: from the web first (it names the app's files, which change with every version), the copy on
  // the phone only when offline or after 4 seconds without an answer
  if (e.request.mode === "navigate" || /\/(index\.html)?$/.test(url.pathname)) {
    const net = fetch(url.href, { cache: "no-cache", credentials: "same-origin" }).then(put);
    e.waitUntil(net.then(prune).catch(() => {}));
    e.respondWith(new Promise((resolve) => {
      const late = setTimeout(() => mine(e.request).then((hit) => hit && resolve(hit)), 4000);
      net.then((r) => { clearTimeout(late); resolve(r); }).catch(() => { clearTimeout(late); mine(e.request).then((hit) => resolve(hit || mine("index.html").then((x) => x || Response.error()))); });
    }));
    return;
  }
  // config and icons: the copy on the phone right away, refreshed in the background
  const fresh = fetch(url.href, { cache: "no-cache", credentials: "same-origin" }).then(put);
  e.respondWith(mine(e.request).then((hit) => {
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh;
  }));
});

// keep a copy of the car's photo (an opaque copy is fine: it's only ever shown in an <img>)
self.addEventListener("message", (e) => {
  const m = e.data || {};
  if (m.type === "car-photo" && m.url && m.vin) e.waitUntil(fetch(m.url, { mode: "no-cors" }).then((r) => caches.open("myskoda-car").then((c) => c.put("photo-" + m.vin, r))).catch(() => {}));
});

// Opt-in notifications from the bridge (charged, charging stopped, left unlocked, battery low)
// where a tap on a notification takes you
const OPEN = { charge: "/charging", limit: "/charging", plug: "/charging", low: "/charging", climate: "/climate", storm: "/home", leave: "/home",
  lock: "/home", open: "/home", moved: "/location", far: "/location", parking: "/location", trip: "/planner", weekly: "/planner",
  docs: "/home?open=docs", service: "/home?open=details", key: "/home?open=settings" };
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { body: e.data && e.data.text() }; }
  // the number of notifications you haven't seen yet on the app icon (cleared when you open the app)
  const badge = self.navigator.setAppBadge ? caches.open("myskoda-prefs").then(async (c) => {
    if ((await c.match("badge").then((r) => (r ? r.text() : "1"))) !== "1") return;
    const n = Number(await c.match("unseen").then((r) => (r ? r.text() : "0"))) + 1;
    await c.put("unseen", new Response(String(n)));
    await self.navigator.setAppBadge(n);
  }).catch(() => {}) : Promise.resolve();
  // the icon picked in Settings (bolt or car)
  const icon = caches.open("myskoda-prefs").then((c) => c.match("icon")).then((r) => (r ? r.text() : "")).catch(() => "")
    .then((v) => (v === "bolt" ? "bolt-icon-192.png" : "icon-192.png"));
  e.waitUntil(Promise.all([badge, icon.then((ic) => self.registration.showNotification(m.title || "mySkoda", { body: m.body || "", tag: m.tag || "myskoda", renotify: !!m.tag,
    icon: ic, badge: ic, data: { url: "./#" + (OPEN[m.tag] || "/home") } }))]));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    const w = ws.find((c) => c.url.startsWith(self.registration.scope)), url = e.notification.data?.url || "./";
    // the app is open: it goes to the right screen itself; otherwise it opens there
    if (w) { w.postMessage({ type: "open", url }); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
