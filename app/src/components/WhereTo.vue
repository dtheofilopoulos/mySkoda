<template>
  <!-- "Where to?", typed right where you are: suggestions as you type, then the plan for the one you pick -->
  <div class="wt" :class="pill ? 'float' : 'card where'">
    <span v-if="!pill" class="w-ic"><ion-icon :icon="navigateOutline" /></span>
    <ion-icon v-else :icon="searchOutline" class="w-s" />
    <span class="grow">
      <input v-model="q" class="wq" type="search" enterkeyhint="search" placeholder="Where to?" autocomplete="off" aria-label="Where to?" @input="find" @keyup.enter="find(true)" />
      <span v-if="!pill" class="muted small">How much charge you need, where to stop, when to plug in</span>
    </span>
    <button v-if="q" class="wx" @click="q = ''; res = []" aria-label="Clear"><ion-icon :icon="closeCircle" /></button>
  </div>
  <ion-list v-if="res.length || busy" class="inset wt-res" :class="{ over: pill }" lines="full">
    <ion-item v-if="busy && !res.length"><ion-label class="muted">Looking…</ion-label></ion-item>
    <ion-item v-for="r in res" :key="r.place_id" button :detail="false" @click="pick(r)">
      <ion-icon slot="start" :icon="locationOutline" /><ion-label class="ion-text-wrap">{{ r.name || r.display_name.split(",")[0] }}<span class="sub">{{ r.display_name }}</span></ion-label>
    </ion-item>
    <ion-item button :detail="false" @click="openModal('plan')"><ion-icon slot="start" :icon="mapOutline" /><ion-label>Plan by distance instead</ion-label></ion-item>
  </ion-list>
</template>
<script setup>
import { ref } from "vue";
import { IonIcon, IonList, IonItem, IonLabel } from "@ionic/vue";
import { navigateOutline, searchOutline, closeCircle, locationOutline, mapOutline } from "ionicons/icons";
import { S, openModal } from "../lib/store.js";
defineProps({ pill: Boolean });
const q = ref(""), res = ref([]), busy = ref(false);
let t = 0, n = 0;
function find(now = false) {
  clearTimeout(t);
  const text = q.value.trim(); if (text.length < 3) { res.value = []; return; }
  t = setTimeout(async () => {
    const mine = ++n, p = S.data?.position; busy.value = true;
    const near = p?.lat ? `&viewbox=${p.lon - 3},${p.lat + 2},${p.lon + 3},${p.lat - 2}` : "";
    try { const r = (await (await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(text)}${near}`, { signal: AbortSignal.timeout(20000) })).json()).slice(0, 5); if (mine === n) res.value = r; }
    catch { /* offline: the list stays as it was */ } finally { if (mine === n) busy.value = false; }
  }, now === true ? 0 : 450);
}
function pick(r) { res.value = []; q.value = ""; openModal("plan", { pick: r }); }
</script>
<style scoped>
.where { display: flex; align-items: center; gap: var(--s3); width: 100%; padding: var(--s4); }
.w-ic { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px; background: linear-gradient(135deg, var(--accent), #0ea5e9); color: #fff; font-size: 26px; flex: none; }
.grow { flex: 1; min-width: 0; display: grid; gap: 2px; }
.wq { all: unset; display: block; width: 100%; font-size: 20px; font-weight: 700; color: var(--text); }
.wq::placeholder { color: var(--text); opacity: 1; }
.wq::-webkit-search-cancel-button { display: none; }
.wx { all: unset; cursor: pointer; color: var(--muted); font-size: 22px; display: grid; }
.float { display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 16px; border: 1px solid color-mix(in srgb, var(--text) 18%, transparent); border-radius: 999px;
  background: color-mix(in srgb, var(--surface) 88%, transparent); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); box-shadow: var(--shadow); }
.float .w-s { font-size: 20px; color: var(--text); flex: none; }
.float .wq { font-size: 16px; font-weight: 500; } .float .wq::placeholder { color: var(--muted); }
.wt-res.over { margin: 0; border-radius: 18px; box-shadow: var(--shadow); }
</style>
