<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="end">
          <ion-button @click="setTheme(dark ? 'light' : 'dark')" :aria-label="dark ? 'Switch to light mode' : 'Switch to dark mode'"><ion-icon slot="icon-only" :icon="dark ? sunnyOutline : moonOutline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content :scroll-events="true">
      <form class="welcome" @submit.prevent="connect" autocomplete="on">
        <img class="logo" :src="'icon.svg'" alt="" />
        <h1>Connect your car</h1>
        <p class="muted">mySkoda uses Škoda's official API. In the MyŠkoda app (version 8.16 or later), create an API key for your car, then paste it here with the car's VIN.</p>
        <ion-button class="btn soft" expand="block" href="https://go.skoda.eu/api-keys" target="_blank"><ion-icon slot="start" :icon="keyOutline" />Create an API key in MyŠkoda</ion-button>
        <InstallHint />
        <p v-if="msg" class="notice bad">{{ msg }}</p>
        <p v-else-if="!hasBridge()" class="notice">Connecting isn't available right now: this copy of mySkoda isn't set up yet.</p>
        <ion-list class="inset" lines="full">
          <ion-item><ion-input v-model="key" label="API key" label-placement="stacked" placeholder="From the MyŠkoda app" autocomplete="off" autocapitalize="off" spellcheck="false" /></ion-item>
          <ion-item><ion-input v-model="vin" label="VIN" label-placement="stacked" placeholder="17 letters and numbers" :maxlength="17" autocapitalize="characters" spellcheck="false" /></ion-item>
        </ion-list>
        <ion-list class="inset" lines="full">
          <ion-item>
            <ion-icon slot="start" :icon="personCircleOutline" />
            <ion-label class="ion-text-wrap">Extras with your Škoda ID<span class="sub">Lock, honk, trips, history, timers, service</span></ion-label>
            <ion-toggle slot="end" v-model="extras" class="tone-accent" aria-label="Extras with your Škoda ID" />
          </ion-item>
          <template v-if="extras">
            <ion-item><ion-input v-model="email" type="email" label="Email" label-placement="stacked" autocomplete="username" /></ion-item>
            <ion-item><ion-input v-model="pw" type="password" label="Password" label-placement="stacked" autocomplete="current-password" /></ion-item>
            <ion-item lines="none"><ion-label class="ion-text-wrap small muted">These use the older app interface, which Škoda is switching off for unofficial apps. Your password goes only to Škoda and is never saved. If you sign in here, the VIN can stay empty.</ion-label></ion-item>
          </template>
        </ion-list>
        <ion-button class="btn" expand="block" type="submit" :disabled="busy">{{ busy ? "Connecting…" : "Connect" }}</ion-button>
        <div class="chips c"><span class="chip">Key stays on this device</span><span class="chip off">Limited requests per hour</span></div>
        <p class="works center">Works with Škoda Connect</p>
      </form>
    </ion-content>
  </ion-page>
</template>

<script setup>
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { IonPage, IonHeader, IonToolbar, IonButtons, IonButton, IonIcon, IonContent, IonList, IonItem, IonInput, IonLabel, IonToggle } from "@ionic/vue";
import { keyOutline, personCircleOutline, sunnyOutline, moonOutline } from "ionicons/icons";
import InstallHint from "../components/InstallHint.vue";
import { S, settings, save, toast, hasBridge, newApi, makeApi, saveLast, start, setTheme } from "../lib/store.js";

const router = useRouter();
const dark = computed(() => (settings.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "dark");
const msg = computed(() => S.welcomeMsg);
const key = ref(settings.apiKey), vin = ref(settings.vin), email = ref(settings.email), pw = ref("");
const extras = ref(!!settings.email && !settings.apiKey), busy = ref(false);

async function connect() {
  const k = (key.value || "").trim(), v = (vin.value || "").trim().toUpperCase().replace(/\s+/g, "");
  const e = extras.value ? (email.value || "").trim() : "", p = extras.value ? pw.value : "";
  if (!hasBridge()) return toast("This copy of mySkoda isn't set up yet.", "bad");
  if (!k && !(e && p)) return toast("Paste your API key, or switch on Extras and sign in with your Škoda ID.", "bad");
  if (k && v && !/^[A-Z0-9]{17}$/.test(v)) return toast("A VIN has 17 letters and numbers.", "bad");
  if (k && !v && !(e && p)) return toast("Enter the car's VIN too.", "bad");
  busy.value = true; S.welcomeMsg = "";
  try {
    settings.apiKey = ""; settings.access = ""; settings.refresh = "";
    const a = newApi();
    if (e && p) { settings.email = e; const r = await a.login(e, p); S.vehicles = r.vehicles || []; }
    settings.apiKey = k;
    settings.vin = v || (S.vehicles.some((x) => x.vin === settings.vin) ? settings.vin : S.vehicles[0]?.vin || "");
    save();
    S.data = null;
    if (k) { makeApi(); S.data = await a.overview(settings.vin, true); saveLast(); } // checks the key and the VIN
    pw.value = "";
    start();
    router.replace("/home");
  } catch (err) {
    if (!err.handled) toast(err.message, "bad");
  } finally { busy.value = false; }
}
</script>
