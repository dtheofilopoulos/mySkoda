<template>
  <div v-if="loading" class="skeleton"></div>
  <div v-else-if="err" class="card empty"><ion-icon :icon="warningOutline" /><div>{{ err }}</div></div>
  <div v-else-if="!pr || !pr.profiles?.length" class="card empty"><ion-icon :icon="locationOutline" /><div>No charging locations yet. Save one in the car when it's parked at a charger.</div><div class="small">{{ S.plans?.errors?.profiles }}</div></div>
  <template v-else>
    <template v-for="x in pr.profiles" :key="x.id">
      <div class="h">{{ x.name }} <span v-if="x.id === pr.currentId" class="chip" style="margin-left:6px;vertical-align:1px">Car is here</span></div>
      <ion-list class="inset" lines="full">
        <ion-item><ion-icon slot="start" :icon="flashOutline" /><ion-label>Charge to</ion-label><span slot="end" class="val">{{ num(x.targetSoc) }} %</span></ion-item>
        <ion-item><ion-icon slot="start" :icon="leafOutline" /><ion-label>Charge right away up to</ion-label><span slot="end" class="val">{{ x.minSocOn === false ? "Off" : num(x.minSoc) + " %" }}</span></ion-item>
        <ion-item><ion-icon slot="start" :icon="speedometerOutline" /><ion-label>Current</ion-label>
          <span slot="end" class="chips"><span class="chip off">{{ x.maxCurrent === "REDUCED" ? "Reduced" : "Maximum" }}</span><span v-if="x.autoUnlock && x.autoUnlock !== 'OFF'" class="chip off">Cable released</span></span></ion-item>
        <ion-item><ion-icon slot="start" :icon="moonOutline" /><ion-label>Cheaper-rate hours</ion-label><span slot="end" class="val">{{ (x.times || []).filter((t) => t.enabled).map((t) => `${t.start}–${t.end}`).join(", ") || "Any time" }}</span></ion-item>
        <ion-item v-if="night && (x.times || []).length && !(x.times[0].enabled && x.times[0].start === settings.nightStart && x.times[0].end === settings.nightEnd)" button :detail="false"
          @click="act('charging_profile', { id: x.id, times: [{ id: x.times[0].id, enabled: true, start: settings.nightStart, end: settings.nightEnd }] }, `Night hours at ${x.name}`)">
          <ion-icon slot="start" :icon="moonOutline" color="primary" /><ion-label color="primary" class="ion-text-wrap">Use my night hours here ({{ settings.nightStart }}–{{ settings.nightEnd }})<span class="sub">From your night price in Settings</span></ion-label>
        </ion-item>
        <ion-item v-for="t in x.timers || []" :key="t.id + ':' + S.rev">
          <ion-icon slot="start" :icon="timeOutline" />
          <ion-label>{{ t.time || "–" }}<span class="sub">{{ t.type === "ONE_OFF" ? nice(t.oneOffDay || "Once") : daysText({ days: t.days, type: "RECURRING" }) }}</span></ion-label>
          <Toggle slot="end" :on="t.enabled" group="charging_profile" label="Charging timer" @change="(v) => act('charging_profile', { id: x.id, timers: [{ id: t.id, enabled: v }] }, `Charging timer ${v ? 'on' : 'off'}`)" />
        </ion-item>
        <ion-item v-if="x.id === pr.currentId && pr.nextChargingTime"><ion-icon slot="start" :icon="alarmOutline" /><ion-label>Next charging</ion-label><span slot="end" class="val">{{ pr.nextChargingTime }}</span></ion-item>
        <ion-item button detail @click="openModal('profile', x.id)"><ion-label color="primary">Edit {{ x.name }}</ion-label></ion-item>
      </ion-list>
    </template>
  </template>
</template>
<script setup>
import { computed, ref, onMounted } from "vue";
import { IonList, IonItem, IonLabel, IonIcon } from "@ionic/vue";
import { warningOutline, locationOutline, flashOutline, leafOutline, speedometerOutline, moonOutline, timeOutline, alarmOutline } from "ionicons/icons";
import Toggle from "../Toggle.vue";
import { S, act, openModal, loadPlans, settings, dec } from "../../lib/store.js";
import { num, nice, daysText } from "../../lib/format.js";
const loading = ref(!S.plans), err = ref("");
const pr = computed(() => S.plans?.profiles || S.data?.profiles);
const night = computed(() => dec(settings.nightPrice) > 0 && settings.nightStart && settings.nightEnd);
onMounted(() => loadPlans().catch((e) => (err.value = e.message)).finally(() => (loading.value = false)));
</script>
