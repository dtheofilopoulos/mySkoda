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
setRouter(router);
const app = createApp(App).use(IonicVue, { mode: "ios", swipeBackEnabled: true }).use(router);
router.isReady().then(() => app.mount("#app"));

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
