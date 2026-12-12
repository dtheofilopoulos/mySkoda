import HomePage from "./views/HomePage.vue";
import { createRouter, createWebHashHistory } from "@ionic/vue-router";
import TabsPage from "./views/TabsPage.vue";
import { settings, bridgeUrl } from "./lib/store.js";

// Same addresses as 2.x (#/home, #/charging/history…), so saved links and the back gesture keep working.
const routes = [
  { path: "/", redirect: "/home" },
  { path: "/welcome", component: () => import("./views/WelcomePage.vue") },
  // a read-only link someone shared with you: no sign-in needed
  { path: "/shared/:token", component: () => import("./views/SharedPage.vue") },
  {
    path: "/",
    component: TabsPage,
    children: [
      { path: "home", component: HomePage }, // the first screen: no extra round trip
      { path: "climate", component: () => import("./views/ClimatePage.vue") },
      { path: "charging/:view?", component: () => import("./views/ChargingPage.vue") },
      { path: "location", component: () => import("./views/LocationPage.vue") },
      { path: "trips", component: () => import("./views/TripsPage.vue") },
    ],
  },
  { path: "/:pathMatch(.*)*", redirect: "/home" },
];

const router = createRouter({ history: createWebHashHistory(), routes });
router.beforeEach((to) => {
  const signedIn = bridgeUrl() && (settings.refresh || (settings.apiKey && settings.vin));
  if (!signedIn && to.path !== "/welcome" && !to.path.startsWith("/shared/")) return "/welcome";
});
export default router;
