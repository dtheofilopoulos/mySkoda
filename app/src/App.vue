<template>
  <ion-app>
    <ion-router-outlet />
    <Sheets />
    <div v-if="settings.faceLock && lock.locked" class="lockscreen">
      <img :src="iconUrl" alt="" />
      <b>mySkoda is locked</b>
      <ion-button class="btn" @click="unlock" :disabled="lock.busy">Unlock with Face ID</ion-button>
    </div>
  </ion-app>
</template>
<script setup>
import { IonApp, IonRouterOutlet, IonButton } from "@ionic/vue";
import { lock, unlock } from "./lib/device.js";
import Sheets from "./components/Sheets.vue";
import { watch } from "vue";
import { S, settings, checkForUpdate } from "./lib/store.js";
import { checkTripMode } from "./lib/extra.js";
import { calSoon } from "./lib/share.js";
import "./lib/sync.js";
checkForUpdate(true);
const iconUrl = new URL("icon-192.png", location.href.split("#")[0]).href;
// try Face ID as soon as the app opens
if (settings.faceLock) setTimeout(unlock, 400);
// after each refresh: a full charge for a trip goes back to the usual limit once the departure has passed
watch(() => S.rev, () => { if (S.data) checkTripMode(); if (settings.calToken) calSoon(); });
</script>
<style>
.lockscreen { position: fixed; inset: 0; z-index: 99999; background: var(--bg); display: grid; place-content: center; justify-items: center; gap: var(--s4); padding: var(--s6); text-align: center; }
.lockscreen img { width: 88px; height: 88px; border-radius: 20px; }
.lockscreen b { font-size: 20px; }
.privacy .pv { filter: blur(7px) !important; }
.privacy iframe.pv, .privacy img.pv { filter: blur(14px) !important; }
</style>
