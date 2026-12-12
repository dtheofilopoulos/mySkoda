import HomePage from "./views/HomePage.vue";
// the other tabs load separately, and are fetched once the app is idle, so switching to them doesn't wait
const ClimatePage = () => import("./views/ClimatePage.vue"), ChargingPage = () => import("./views/ChargingPage.vue");
const LocationPage = () => import("./views/LocationPage.vue"), TripsPage = () => import("./views/TripsPage.vue");
const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1200));
setTimeout(() => idle(() => [ClimatePage, ChargingPage, LocationPage, TripsPage].forEach((f) => f().catch(() => {}))), 2500);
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
      { path: "climate", component: ClimatePage },
      { path: "charging/:view?", component: ChargingPage },
      { path: "location", component: LocationPage },
      { path: "trips", component: TripsPage },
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
