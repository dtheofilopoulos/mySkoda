<template>
  <ion-app>
    <ion-router-outlet />
    <Sheets />
    <Celebrate />
    <ReportViewer />
    <div v-if="settings.faceLock && lock.locked" class="lockscreen" @click="unlock">
      <img :src="iconUrl" alt="" />
      <b>mySkoda is locked</b>
      <ion-button class="btn" :disabled="lock.busy">Unlock with Face ID</ion-button>
    </div>
  </ion-app>
</template>
<script setup>
import { IonApp, IonRouterOutlet, IonButton } from "@ionic/vue";
import { lock, unlock } from "./lib/device.js";
import Sheets from "./components/Sheets.vue";
import Celebrate from "./components/Celebrate.vue";
import ReportViewer from "./components/ReportViewer.vue";
import { runAchievements } from "./lib/achieveRun.js";
import { watch, computed } from "vue";
import { S, settings, checkForUpdate, VERSION, iconFile, applyAppIcon } from "./lib/store.js";
import { checkTripMode } from "./lib/extra.js";
import { calSoon } from "./lib/share.js";
import "./lib/sync.js";
checkForUpdate(true);
applyAppIcon();
const iconUrl = computed(() => new URL(iconFile("icon-192.png"), location.href.split("#")[0]).href);
// try Face ID as soon as the app opens
if (settings.faceLock) setTimeout(unlock, 400);
// after each refresh: a full charge for a trip goes back to the usual limit once the departure has passed
watch(() => S.rev, () => { if (S.data) checkTripMode(); if (settings.calToken) calSoon(); });
// What's new: once, the first time a new major version opens. Not on a fresh install: someone coming from 1.x
// has the car's last data saved from before (checked now, before this session saves anything).
const seenBefore = localStorage.getItem("myskoda.seenversion") || (localStorage.getItem("myskoda.last." + settings.vin) ? "1.9.2" : null);
watch(() => !!S.data, (has) => {
  if (!has) return;
  const seen = seenBefore, major = (v) => String(v || "").split(".").slice(0, 2).join("."); // new features come with a new major or minor version
  if (seen && major(seen) !== major(VERSION)) setTimeout(() => { if (!S.modal) S.modal = "whatsnew"; }, 1200);
  localStorage.setItem("myskoda.seenversion", VERSION);
}, { immediate: true });
// this week's fuel price where the car is, for the "versus a petrol car" figures (once the car's position is known)
watch(() => S.data?.position?.lat != null, (ok) => { if (ok) import("./lib/fuel.js").then((m) => m.loadFuel()); }, { immediate: true });
// charger memory: a look at your saved chargers each time the app opens (in Greece's registry)
setTimeout(() => import("./lib/chargerMemory.js").then((m) => { m.sampleSaved(); document.addEventListener("visibilitychange", () => { if (!document.hidden) m.sampleSaved(); }); }), 5000);
// fresh weather along saved trips in the coming week (every 3 hours at most), then the bridge hears the new plans
const tripWx = () => import("./lib/plans.js").then(async (m) => { if (await m.refreshTripWeather()) (await import("./lib/notify.js")).syncNotify(); }).catch(() => {});
watch(() => !!S.data, (has) => { if (has) setTimeout(tripWx, 6000); }, { immediate: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.data) tripWx(); });
// medals in the background, a few seconds after the car's data first arrives
watch(() => !!S.data, (has) => { if (has) setTimeout(() => runAchievements(), 3000); }, { immediate: true });
// and again as soon as the Škoda ID extras (trips, charging history) become available
watch(() => S.data?.extras, (on, was) => { if (on && was === false) setTimeout(() => runAchievements(true, true), 1500); });
</script>
<style>
.lockscreen { position: fixed; inset: 0; z-index: 99999; background: var(--bg); display: grid; place-content: center; justify-items: center; gap: var(--s4); padding: var(--s6); text-align: center; }
.lockscreen img { width: 88px; height: 88px; border-radius: 20px; }
.lockscreen b { font-size: 20px; }
.privacy .pv { filter: blur(7px) !important; }
.privacy iframe.pv, .privacy img.pv { filter: blur(14px) !important; }
</style>
