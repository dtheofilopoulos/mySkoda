<template>
  <!-- "Where to?", typed right where you are: suggestions as you type, then the plan for the one you pick -->
  <!-- on a page: a card with a real search field in it, so it's plain where to type -->
  <div v-if="!pill" class="card where">
    <div class="w-top">
      <span class="w-ic"><ion-icon :icon="navigateOutline" /></span>
      <span class="grow"><b>Where to?</b><span class="muted small">How much charge you need, where to stop, when to plug in</span></span>
    </div>
    <label class="field">
      <ion-icon :icon="searchOutline" class="w-s" />
      <input v-model="q" class="wq" type="search" enterkeyhint="search" placeholder="Search a town or address" autocomplete="off" aria-label="Where to? Search a town or address" @input="find" @keyup.enter="find(true)" />
      <button v-if="q" class="wx" @click.prevent="q = ''; res = []" aria-label="Clear"><ion-icon :icon="closeCircle" /></button>
    </label>
  </div>
  <!-- over the map: the search pill itself -->
  <label v-else class="float">
    <ion-icon :icon="searchOutline" class="w-s" />
    <input v-model="q" class="wq" type="search" enterkeyhint="search" placeholder="Where to? Search a place" autocomplete="off" aria-label="Where to? Search a place" @input="find" @keyup.enter="find(true)" />
    <button v-if="q" class="wx" @click.prevent="q = ''; res = []" aria-label="Clear"><ion-icon :icon="closeCircle" /></button>
  </label>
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
.where, .field, .float { box-sizing: border-box; min-width: 0; }
.where { display: grid; gap: var(--s3); width: 100%; padding: var(--s4); }
.w-top { display: flex; align-items: center; gap: var(--s3); }
.w-ic { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px; background: linear-gradient(135deg, var(--accent), #0ea5e9); color: #fff; font-size: 26px; flex: none; }
.grow { flex: 1; min-width: 0; display: grid; gap: 2px; }
.grow b { font-size: 20px; }
.field, .float { display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 14px; border-radius: 14px; cursor: text;
  border: 1.5px solid color-mix(in srgb, var(--accent) 55%, transparent); background: color-mix(in srgb, var(--accent) 7%, var(--surface)); }
.field:focus-within, .float:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
.w-s { font-size: 20px; color: var(--accent); flex: none; }
.wq { all: unset; flex: 1; min-width: 0; font-size: 17px; color: var(--text); }
.wq::placeholder { color: var(--muted); opacity: 1; }
.wq::-webkit-search-cancel-button { display: none; }
.wx { all: unset; cursor: pointer; color: var(--muted); font-size: 22px; display: grid; }
.float { height: 48px; border-radius: 999px; background: color-mix(in srgb, var(--surface) 92%, transparent); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); box-shadow: var(--shadow); }
.wt-res.over { margin: 0; border-radius: 18px; box-shadow: var(--shadow); }
</style>
