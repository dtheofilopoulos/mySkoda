<template>
  <div v-if="loading" class="skeleton"></div>
  <div v-else-if="err" class="card empty"><ion-icon :icon="warningOutline" /><div>{{ err }}</div></div>
  <div v-else-if="!dep" class="card empty"><ion-icon :icon="timeOutline" /><div>Departure timers aren't available for this car.</div><div class="small">{{ S.plans?.errors?.departure }}</div></div>
  <template v-else>
    <div class="h">Departure timers <span class="muted" style="float:right;text-transform:none;letter-spacing:0;font-weight:500">{{ dep.updated ? ago(dep.updated) : "" }}</span></div>
    <ion-list class="inset" lines="full">
      <ion-item v-for="t in dep.timers || []" :key="t.id + ':' + S.rev">
        <ion-label class="tap" @click="openModal('timer', t.id)">
          <b class="big">{{ t.time || "--:--" }}</b>
          <span class="sub">{{ daysText(t) }}{{ t.id === dep.firstTimerId && t.enabled ? " · next" : "" }}</span>
          <span class="chips" style="margin-top:6px">
            <span v-if="t.charging" class="chip">Charge{{ t.targetSoc != null ? " to " + t.targetSoc + " %" : "" }}</span>
            <span v-if="t.climatisation" class="chip acc">Climate</span>
            <span v-if="!t.charging && !t.climatisation" class="chip off">Reminder only</span>
          </span>
        </ion-label>
        <Toggle slot="end" :on="t.enabled" group="departure_timer" label="Timer" @change="(v) => act('departure_timer', { id: t.id, enabled: v }, v ? 'Timer on' : 'Timer off')" />
      </ion-item>
      <ion-item v-if="!(dep.timers || []).length"><ion-label class="muted">No timers.</ion-label></ion-item>
    </ion-list>
    <div class="h">Shared settings</div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-icon slot="start" :icon="thermometerOutline" /><ion-label>Cabin temperature</ion-label><span slot="end" class="val">{{ dep.targetC != null ? num(dep.targetC, 1) + " °C" : "–" }}</span></ion-item>
      <ion-item lines="none"><ion-icon slot="start" :icon="flashOutline" /><ion-label>Always charge to at least</ion-label></ion-item>
      <div class="seg-in">
        <ion-segment :key="'m' + S.rev" :value="String(dep.minSoc)" @ionChange="(e) => setMin(Number(e.detail.value))">
          <ion-segment-button v-for="v in [0, 10, 20, 30, 40, 50]" :key="v" :value="String(v)"><ion-label>{{ v }} %</ion-label></ion-segment-button>
        </ion-segment>
      </div>
    </ion-list>
  </template>
</template>
<script setup>
import { computed, ref, onMounted } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonSegment, IonSegmentButton } from "@ionic/vue";
import { warningOutline, timeOutline, thermometerOutline, flashOutline } from "ionicons/icons";
import Toggle from "../Toggle.vue";
import { S, act, ago, openModal, loadPlans } from "../../lib/store.js";
import { num, daysText } from "../../lib/format.js";
const loading = ref(!S.plans), err = ref("");
const dep = computed(() => S.plans?.departure);
onMounted(() => loadPlans().catch((e) => (err.value = e.message)).finally(() => (loading.value = false)));
function setMin(v) { if (v !== dep.value.minSoc) act("departure_min_soc", { minSoc: v }, `Minimum charge ${v} %`); }
</script>
<style scoped>
.tap { cursor: pointer; }
.big { font-size: 22px; font-weight: 700; letter-spacing: -.01em; }
.seg-in { padding: 0 var(--s4) var(--s4); background: var(--surface); }
</style>
