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
import { applyTheme, setRouter } from "./lib/store.js";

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
const app = createApp(App).use(IonicVue, { mode: "ios", swipeBackEnabled: true }).use(router);
router.isReady().then(() => app.mount("#app"));

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
