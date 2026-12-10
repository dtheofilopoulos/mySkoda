<template>
  <div class="sheet" v-if="x">
    <div class="field-label">Charge to</div>
    <ion-segment :value="String(target)" @ionChange="(e) => (target = Number(e.detail.value))">
      <ion-segment-button v-for="v in [50, 60, 70, 80, 90, 100]" :key="v" :value="String(v)"><ion-label>{{ v }}%</ion-label></ion-segment-button>
    </ion-segment>
    <div class="field-label">Charge right away (ignoring the hours below) up to</div>
    <ion-segment :value="String(min)" @ionChange="(e) => (min = Number(e.detail.value))">
      <ion-segment-button v-for="v in [0, 10, 20, 30, 40, 50]" :key="v" :value="String(v)"><ion-label>{{ v }}%</ion-label></ion-segment-button>
    </ion-segment>
    <ion-list class="inset" lines="full">
      <ion-item><ion-icon slot="start" :icon="speedometerOutline" /><ion-label>Reduced current</ion-label><ion-toggle slot="end" v-model="reduced" aria-label="Reduced current" /></ion-item>
      <ion-item><ion-icon slot="start" :icon="unlinkOutline" /><ion-label>Release cable when charged</ion-label><ion-toggle slot="end" v-model="unlock" aria-label="Release cable when charged" /></ion-item>
    </ion-list>
    <template v-if="times.length">
      <div class="field-label">Cheaper-rate hours</div>
      <div class="card">
        <div v-for="s in times" :key="s.id" class="slot">
          <ion-toggle v-model="s.enabled" aria-label="Use these hours" />
          <input type="time" v-model="s.start" /><span class="muted">–</span><input type="time" v-model="s.end" />
        </div>
      </div>
    </template>
    <div class="btnrow">
      <ion-button class="btn soft" @click="S.modal = null">Cancel</ion-button>
      <ion-button class="btn" @click="saveIt">Save</ion-button>
    </div>
  </div>
</template>
<script setup>
import { computed, ref } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonToggle, IonSegment, IonSegmentButton, IonButton } from "@ionic/vue";
import { speedometerOutline, unlinkOutline } from "ionicons/icons";
import { S, act } from "../../lib/store.js";
const props = defineProps({ id: Number });
const x = computed(() => (S.plans?.profiles || S.data?.profiles)?.profiles?.find((p) => p.id === props.id));
const target = ref(x.value?.targetSoc ?? 80), min = ref(x.value?.minSoc ?? 0);
const reduced = ref(x.value?.maxCurrent === "REDUCED"), unlock = ref(!!x.value?.autoUnlock && x.value.autoUnlock !== "OFF");
const times = ref((x.value?.times || []).map((t) => ({ ...t })));
function saveIt() {
  const body = { id: props.id, targetSoc: target.value, minSoc: min.value, maxCurrent: reduced.value ? "REDUCED" : "MAXIMUM",
    autoUnlock: unlock.value ? (x.value.autoUnlock && x.value.autoUnlock !== "OFF" ? x.value.autoUnlock : "PERMANENT") : "OFF" };
  if (times.value.length) body.times = times.value.map((t) => ({ id: t.id, enabled: t.enabled, start: t.start, end: t.end }));
  S.modal = null;
  act("charging_profile", body, `${x.value.name} settings`);
}
</script>
<style scoped>.slot ion-toggle { padding: 0; flex: none; }</style>
