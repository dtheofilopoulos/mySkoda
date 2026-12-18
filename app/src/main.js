// the start-up rescue in index.html: the app's code is running
window.__started = true;
import { createApp } from "vue";
import { IonicVue } from "@ionic/vue";
import App from "./App.vue";
import router from "./router.js";

import "@ionic/vue/css/core.css";
import "@ionic/vue/css/normalize.css";
import "@ionic/vue/css/structure.css";
import "@ionic/vue/css/typography.css";
import "@ionic/vue/css/padding.css";
import "@ionic/vue/css/display.css";
import "@ionic/vue/css/palettes/dark.class.css";
import "@fontsource-variable/geist";
import "./theme.css";
import { applyTheme, setRouter, S, openModal } from "./lib/store.js";
import { enableSwipe } from "./lib/swipe.js";
import { longpress } from "./lib/longpress.js";
import { runShortcut } from "./lib/shortcuts.js";
import { trackBack } from "./lib/back.js";

applyTheme();
// hairline under a page's header while its content is scrolled
document.addEventListener("ionScroll", (e) => {
  const h = e.target.closest?.(".ion-page")?.querySelector(":scope > ion-header");
  h?.classList.toggle("scrolled", e.detail.scrollTop > 2);
});
// no zooming: Safari ignores user-scalable=no in the browser, so stop pinch and double-tap zoom here too
for (const ev of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
setRouter(router);
enableSwipe();
// a back button after a jump from one section to another (lib/back.js)
trackBack(router);
// #/do/climate-start?k=… : a Siri or Shortcuts link runs its action, then you're on the dashboard
router.beforeEach((to) => {
  // the catch-all route has already turned it into /home: look at where it came from
  const m = /^\/do\/([a-z0-9-]+)$/.exec((to.redirectedFrom || to).path);
  if (!m || to.query.k == null) return true;
  setTimeout(() => runShortcut(m[1], String(to.query.k || "")), 0);
  return { path: "/home", query: {} };
});
// Larger Text in the iPhone's settings: the app's content grows with it (within limits, so layouts hold)
function textSize() {
  const p = document.createElement("span"); p.style.font = "-apple-system-body"; p.style.position = "absolute"; p.style.visibility = "hidden"; document.body.appendChild(p);
  const ok = p.style.font !== "", px = parseFloat(getComputedStyle(p).fontSize); p.remove();
  const k = ok && px > 0 ? Math.min(1.3, Math.max(0.92, px / 17)) : 1;
  document.documentElement.style.setProperty("--ts", String(Math.round(k * 100) / 100));
}
textSize(); document.addEventListener("visibilitychange", () => { if (!document.hidden) textSize(); });
// the keyboard: Return goes to the next field, and closes the keyboard on the last one
document.addEventListener("focusin", (e) => {
  const i = e.target; if (i?.tagName !== "INPUT" || !i.closest("ion-input")) return;
  const all = [...(i.closest(".sheet, .wrap, ion-content") || document).querySelectorAll("ion-input input")].filter((x) => x.offsetParent);
  i.setAttribute("enterkeyhint", all.indexOf(i) < all.length - 1 ? "next" : "done");
});
document.addEventListener("keydown", (e) => {
  const i = e.target; if (e.key !== "Enter" || i?.tagName !== "INPUT" || !i.closest("ion-input")) return;
  const all = [...(i.closest(".sheet, .wrap, ion-content") || document).querySelectorAll("ion-input input")].filter((x) => x.offsetParent);
  const n = all[all.indexOf(i) + 1];
  e.preventDefault(); n ? n.focus() : i.blur();
});
// the iPhone's Reduce Motion: no page animations
const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const app = createApp(App).use(IonicVue, { mode: "ios", swipeBackEnabled: false, animated: !still }).use(router);
app.directive("longpress", longpress);
// a part of the app that won't load (the phone running an older copy than the one on the web): start again, fresh
// (once for each version of the page, so it can't go round in circles)
function reloadFresh() {
  const k = "myskoda.reloaded." + (document.querySelector('script[type="module"]')?.src || "");
  try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch { return; }
  window.__booted = false; window.__rescue?.(true);
}
window.addEventListener("vite:preloadError", (e) => { e.preventDefault?.(); reloadFresh(); });
router.onError((err) => { if (/dynamically imported module|Importing a module script failed|Failed to fetch/i.test(String(err?.message || err))) reloadFresh(); });
router.isReady().catch(() => {}).then(async () => {
  app.mount("#app");
  // Icons are decoration next to words that already say it: hidden from VoiceOver unless an icon is given a name
  // of its own (an icon-only button carries the name on the button). Kept up as screens change.
  const quiet = (root) => root.querySelectorAll?.("ion-icon:not([aria-label]):not([aria-hidden])").forEach((i) => i.setAttribute("aria-hidden", "true"));
  quiet(document);
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.tagName === "ION-ICON" && !n.hasAttribute("aria-label")) n.setAttribute("aria-hidden", "true"); else quiet(n); } })
    .observe(document.body, { childList: true, subtree: true });
  // it started: the start-up rescue in index.html stands down
  window.__booted = true; try { sessionStorage.removeItem("myskoda.rescued"); } catch { /* private mode */ }
  await buildTabs().catch(() => {});
  window.hideSplash?.();
  openFromLink(router.currentRoute.value.fullPath);
  router.afterEach((to) => { if (to.query?.open && !S.premount) openFromLink(to.fullPath); });
});
// a link or a tapped notification can open a sheet: #/home?open=details
const SHEET_LINKS = new Set(["find", "club", "account", "limits", "cars", "sync", "shortcuts", "details", "docs", "maint", "settings", "reports", "insights", "medals", "notify", "share", "plan", "whatsnew", "about"]);
function openFromLink(path) {
  const q = new URLSearchParams(path.split("?")[1] || ""), name = q.get("open");
  if (name && SHEET_LINKS.has(name)) { openModal(name); router.push(path.split("?")[0]); }
}
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => {
  if (e.data?.type !== "open" || typeof e.data.url !== "string") return;
  const path = e.data.url.replace(/^.*#/, "") || "/home";
  router.push(path).catch(() => {});
});
// Behind the splash, open each tab once so it's built: switching tabs afterwards is instant. While this runs
// (S.premount) pages don't ask for your location, load maps or fetch trips; that waits until you open them.
async function buildTabs() {
  // a reload in the middle of this (an update, say) would otherwise open on whichever tab it was building
  try { if (sessionStorage.getItem("myskoda.building") && !router.currentRoute.value.path.startsWith("/home")) await router.replace("/home"); } catch { /* private mode */ }
  const start = router.currentRoute.value.fullPath;
  if (!start.startsWith("/home")) return;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  S.premount = true;
  try { sessionStorage.setItem("myskoda.building", "1"); } catch { /* private mode */ }
  try {
    await wait(30);
    // through the tab buttons, the way you would: Ionic keeps each tab's page once it has been shown
    // (so switching, and swiping, has the next tab ready)
    const bs = () => [...document.querySelectorAll("ion-tab-bar ion-tab-button")];
    const built = () => new Set([...document.querySelectorAll("ion-tabs ion-router-outlet > .ion-page[data-tab]")].map((p) => p.dataset.tab));
    for (let round = 0; round < 3; round++) {
      for (const b of bs().slice(1)) if (!built().has(b.tab)) { b.click(); await wait(60); }
      if (bs().every((b) => built().has(b.tab))) break;
    }
    bs()[0]?.click(); await wait(40);
    if (router.currentRoute.value.fullPath !== start) await router.push(start);
  } finally { S.premount = false; try { sessionStorage.removeItem("myskoda.building"); } catch { /* private mode */ } }
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
