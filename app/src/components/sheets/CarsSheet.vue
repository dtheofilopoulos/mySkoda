<template>
  <div class="sheet">
    <ion-list class="inset" lines="full">
      <ion-item><ion-icon slot="start" :icon="carSportOutline" color="primary" /><ion-label class="ion-text-wrap"><b>{{ carName() }}</b><span class="sub">{{ [carPlate(), settings.vin].filter(Boolean).join(" · ") }}</span></ion-label><span slot="end" class="chip">This one</span></ion-item>
      <ion-item v-for="v in others" :key="v.vin" button :detail="false" @click="switchTo(v)">
        <ion-icon slot="start" :icon="carSportOutline" /><ion-label class="ion-text-wrap">{{ v.name || v.vin }}<span class="sub">{{ [v.plate, v.vin].filter(Boolean).join(" · ") }}{{ v.fromId ? " · on your Škoda ID" : "" }}</span></ion-label>
        <span slot="end" class="end"><ion-button size="small" class="soft">Switch</ion-button><button v-if="!v.fromId" class="x" @click.stop="remove(v)" :aria-label="`Remove ${v.name || v.vin}`">×</button></span>
      </ion-item>
    </ion-list>

    <div class="field-label">Add another car</div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-input v-model="n.name" label="Name" label-placement="stacked" placeholder="Like Maria's Enyaq" maxlength="40" /></ion-item>
      <ion-item><ion-input v-model="n.vin" label="VIN" label-placement="stacked" :maxlength="17" autocapitalize="characters" spellcheck="false" /></ion-item>
      <ion-item><ion-input v-model="n.key" type="password" label="Its API key" label-placement="stacked" placeholder="From the MyŠkoda app, for that car" autocomplete="off" /></ion-item>
    </ion-list>
    <ion-button class="btn" expand="block" :disabled="!/^[A-Za-z0-9]{17}$/.test(n.vin.trim()) || !n.key.trim()" @click="add">Add and switch to it</ion-button>
    <p class="muted small" style="margin:0 var(--s1)">Each car keeps its own logs, trips, notes and settings on this phone. Notifications follow the car you switch to.</p>
  </div>
</template>
<script setup>
import { reactive, computed } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonButton, IonInput } from "@ionic/vue";
import { carSportOutline } from "ionicons/icons";
import { S, settings, save, toast, carName, carPlate, makeApi, start } from "../../lib/store.js";
import { syncNotify } from "../../lib/notify.js";

const n = reactive({ name: "", vin: "", key: "" });
const others = computed(() => {
  const list = (settings.cars || []).filter((c) => c.vin !== settings.vin);
  for (const v of S.vehicles || []) if (v.vin !== settings.vin && !list.some((c) => c.vin === v.vin)) list.push({ vin: v.vin, name: v.name || v.title, fromId: true });
  return list;
});
function current() { return { vin: settings.vin, apiKey: settings.apiKey, name: settings.carName || carName(), plate: settings.plate }; }
function switchTo(v) {
  const cars = (settings.cars || []).filter((c) => c.vin !== v.vin && c.vin !== settings.vin);
  if (settings.vin) cars.push(current());
  Object.assign(settings, { vin: v.vin, carName: v.name || "", plate: v.plate || "", ...(v.apiKey ? { apiKey: v.apiKey } : {}), cars });
  save(); S.modal = null;
  S.data = null; S.trips = null; S.week = null; S.history = null; S.plans = null; S.software = undefined;
  makeApi(); start(); syncNotify();
  toast(`Switched to ${v.name || v.vin}`, "ok");
}
function add() { switchTo({ vin: n.vin.trim().toUpperCase(), apiKey: n.key.trim(), name: n.name.trim() }); }
function remove(v) { settings.cars = (settings.cars || []).filter((c) => c.vin !== v.vin); save(); }
</script>
<style scoped>
.end { display: inline-flex; align-items: center; gap: var(--s2); }
.x { background: none; border: 0; color: var(--muted); font-size: 22px; cursor: pointer; padding: 0 4px; }
</style>
