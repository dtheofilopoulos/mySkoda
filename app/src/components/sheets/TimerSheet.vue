<template>
  <div class="sheet" v-if="t">
    <div class="field-label">Leave at</div>
    <input class="time-input" type="time" v-model="time" required />
    <ion-segment :value="type" @ionChange="(e) => (type = e.detail.value)">
      <ion-segment-button value="RECURRING"><ion-label>Repeat</ion-label></ion-segment-button>
      <ion-segment-button value="ONE_OFF"><ion-label>Once</ion-label></ion-segment-button>
    </ion-segment>
    <div class="daypick">
      <button v-for="dd in DAYS" :key="dd" type="button" :class="{ on: type === 'ONE_OFF' ? once === dd : days.includes(dd) }" @click="pick(dd)">{{ dayShort(dd) }}</button>
    </div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-icon slot="start" :icon="flashOutline" /><ion-label>Charge by then</ion-label><ion-toggle slot="end" v-model="charging" aria-label="Charge by then" /></ion-item>
      <div v-if="charging" class="seg-in">
        <ion-segment :value="String(soc)" @ionChange="(e) => (soc = Number(e.detail.value))">
          <ion-segment-button v-for="v in [50, 60, 70, 80, 90, 100]" :key="v" :value="String(v)"><ion-label>{{ v }} %</ion-label></ion-segment-button>
        </ion-segment>
      </div>
      <ion-item><ion-icon slot="start" :icon="snowOutline" /><ion-label>Warm or cool the cabin</ion-label><ion-toggle slot="end" v-model="climate" aria-label="Warm or cool the cabin" /></ion-item>
    </ion-list>
    <div class="btnrow">
      <ion-button class="btn soft" @click="S.modal = null">Cancel</ion-button>
      <ion-button class="btn" @click="saveIt">Save</ion-button>
    </div>
  </div>
</template>
<script setup>
import { computed, ref } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonToggle, IonSegment, IonSegmentButton, IonButton } from "@ionic/vue";
import { flashOutline, snowOutline } from "ionicons/icons";
import { S, act } from "../../lib/store.js";
import { DAYS, dayShort } from "../../lib/format.js";
const props = defineProps({ id: Number });
const t = computed(() => S.plans?.departure?.timers?.find((x) => x.id === props.id));
const time = ref(t.value?.time || "07:30");
const type = ref(t.value?.type === "ONE_OFF" ? "ONE_OFF" : "RECURRING");
const days = ref(t.value?.days?.length ? [...t.value.days] : ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]);
const once = ref(t.value?.oneOffDay || DAYS[(new Date().getDay() + 6) % 7]);
const soc = ref(t.value?.targetSoc ?? 80), charging = ref(!!t.value?.charging), climate = ref(!!t.value?.climatisation);
function pick(dd) {
  if (type.value === "ONE_OFF") once.value = dd;
  else if (days.value.includes(dd)) { if (days.value.length > 1) days.value = days.value.filter((x) => x !== dd); }
  else days.value = DAYS.filter((x) => x === dd || days.value.includes(x));
}
function saveIt() {
  const body = { id: props.id, enabled: true, time: time.value, type: type.value, charging: charging.value, climatisation: climate.value };
  if (type.value === "ONE_OFF") body.oneOffDay = once.value; else body.days = [...days.value];
  if (body.charging) body.targetSoc = soc.value;
  S.modal = null;
  act("departure_timer", body, `Timer ${body.time}`);
}
</script>
<style scoped>.seg-in { padding: 0 var(--s4) var(--s3); background: var(--surface); border-bottom: 1px solid var(--line); }</style>
