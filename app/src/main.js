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
import { applyTheme, setRouter, S, X, openModal } from "./lib/store.js";
import { enableSwipe } from "./lib/swipe.js";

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
const app = createApp(App).use(IonicVue, { mode: "ios", swipeBackEnabled: true }).use(router);
router.isReady().then(async () => {
  app.mount("#app");
  await buildTabs().catch(() => {});
  window.hideSplash?.();
  openFromLink(router.currentRoute.value.fullPath);
  router.afterEach((to) => { if (to.query?.open && !S.premount) openFromLink(to.fullPath); });
});
// a link or a tapped notification can open a sheet: #/home?open=details
const SHEET_LINKS = new Set(["details", "docs", "maint", "settings", "reports", "insights", "medals", "notify", "share", "plan", "whatsnew", "about"]);
function openFromLink(path) {
  const q = new URLSearchParams(path.split("?")[1] || ""), name = q.get("open");
  if (name && SHEET_LINKS.has(name)) { openModal(name); router.replace(path.split("?")[0]); }
}
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => {
  if (e.data?.type !== "open" || typeof e.data.url !== "string") return;
  const path = e.data.url.replace(/^.*#/, "") || "/home";
  router.push(path).catch(() => {});
});
// Behind the splash, open each tab once so it's built: switching tabs afterwards is instant. While this runs
// (S.premount) pages don't ask for your location, load maps or fetch trips; that waits until you open them.
async function buildTabs() {
  const start = router.currentRoute.value.fullPath;
  if (!start.startsWith("/home")) return;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  S.premount = true;
  try {
    await wait(30);
    for (const p of ["/climate", "/charging", "/location", ...(X() ? ["/trips"] : [])]) { await router.replace(p); await wait(20); }
    await router.replace(start); await wait(20);
  } finally { S.premount = false; }
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
