<template>
  <!-- the e-passes you have: discounts only come with the motorway's own pass, so only those show their options -->
  <ion-item>
    <ion-icon slot="start" :icon="cardOutline" />
    <ion-select label="Your e-pass" :value="passes" multiple interface="alert" :interface-options="{ header: 'Your e-pass', subHeader: 'Pick each one you have' }" placeholder="None" @ionChange="setPasses($event.detail.value)">
      <ion-select-option v-for="p in PASSES" :key="p.id" :value="p.id">{{ p.name }}</ion-select-option>
    </ion-select>
  </ion-item>
  <ion-item v-if="passes.includes('nea') || passes.includes('kentriki')"><ion-icon slot="start" :icon="leafOutline" />
    <ion-label class="ion-text-wrap">DrivEV Green<span class="sub">The electric-car Fast Pass: 20 % off at Nea Odos and Kentriki Odos</span></ion-label>
    <ion-toggle slot="end" v-model="settings.drivEV" @ionChange="save" aria-label="DrivEV Green" /></ion-item>
  <ion-item v-if="passes.includes('bridge')"><ion-icon slot="start" :icon="leafOutline" />
    <ion-label class="ion-text-wrap">Green e-pass<span class="sub">Rio–Antirrio bridge for electric cars: €12 a crossing instead of €15.90</span></ion-label>
    <ion-toggle slot="end" v-model="settings.rioGreen" @ionChange="save" aria-label="Green e-pass" /></ion-item>
</template>
<script setup>
import { computed } from "vue";
import { IonItem, IonIcon, IonLabel, IonToggle, IonSelect, IonSelectOption } from "@ionic/vue";
import { cardOutline, leafOutline } from "ionicons/icons";
import { settings, save } from "../lib/store.js";
import { PASSES, myPasses } from "../lib/tolls.js";

const passes = computed(() => myPasses());
function setPasses(v) {
  settings.tollPasses = Array.isArray(v) ? v : [];
  // a discount only counts with its own pass
  if (!settings.tollPasses.includes("nea") && !settings.tollPasses.includes("kentriki")) settings.drivEV = false;
  if (!settings.tollPasses.includes("bridge")) settings.rioGreen = false;
  save();
}
</script>
