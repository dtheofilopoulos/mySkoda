<template>
  <div class="sheet">
    <ion-segment :value="tab" @ionChange="(e) => (tab = e.detail.value)">
      <ion-segment-button value="due"><ion-label>Reminders</ion-label></ion-segment-button>
      <ion-segment-button value="log"><ion-label>Log</ion-label></ion-segment-button>
    </ion-segment>

    <template v-if="tab === 'due'">
      <ion-list v-if="m.reminders.length" class="inset" lines="full">
        <SwipeRow v-for="r in m.reminders" :key="r.id" :label="`Delete ${r.what}`" @delete="dropReminder(r)"><ion-item>
          <ion-icon slot="start" :icon="alarmOutline" :color="dueOf(r).over ? 'danger' : dueOf(r).soon ? 'warning' : undefined" />
          <ion-label class="ion-text-wrap">{{ r.what }}<span class="sub">{{ every(r) }} · {{ dueTxt(r) }}</span></ion-label>
          <span slot="end" class="end"><ion-button size="small" class="soft" @click="done(r)">Done</ion-button></span>
        </ion-item></SwipeRow>
      </ion-list>
      <div v-else class="empty" style="padding:var(--s2) 0"><Illus name="calendar" /><div>Reminders by date or km, whichever comes first, like tyres every 6 months. Škoda's own service date is in Car details.</div></div>
      <div class="field-label">Add a reminder</div>
      <div class="chips"><button v-for="p in PRESETS.filter((p) => !m.reminders.some((r) => r.what === p.what))" :key="p.what" class="chip off" @click="addPreset(p)">{{ p.what }}</button></div>
      <ion-list class="inset" lines="full">
        <ion-item><ion-input v-model="nr.what" label="What" label-placement="stacked" placeholder="Like Wheel alignment" maxlength="60" /></ion-item>
        <ion-item><ion-input v-model="nr.everyMonths" type="text" inputmode="numeric" label="Every … months" label-placement="stacked" placeholder="12" /></ion-item>
        <ion-item><ion-input v-model="nr.everyKm" type="text" inputmode="numeric" label="or every … km" label-placement="stacked" placeholder="15000" /></ion-item>
      </ion-list>
      <ion-button class="btn soft" expand="block" :disabled="!nr.what.trim() || !(Number(nr.everyMonths) || Number(nr.everyKm))" @click="addReminder">Add reminder</ion-button>
    </template>

    <template v-else>
      <ion-list v-if="m.log.length" class="inset" lines="full">
        <SwipeRow v-for="e in m.log" :key="e.id" :label="`Delete ${e.what || 'service'}`" @delete="dropService(e)"><ion-item>
          <ion-icon slot="start" :icon="constructOutline" />
          <ion-label class="ion-text-wrap">{{ e.what || "Service" }}<span class="sub">{{ [day(e.date), e.km != null ? num(e.km) + " km" : null, e.note || null].filter(Boolean).join(" · ") }}</span></ion-label>
          <span slot="end" class="end"><span class="val">{{ e.cost != null ? money(e.cost) : "" }}</span></span>
        </ion-item></SwipeRow>
      </ion-list>
      <p v-if="m.log.length && total" class="muted small" style="margin:0 var(--s1)">{{ money(total) }} in total.</p>
      <div class="field-label">Log a visit or a job</div>
      <ion-list class="inset" lines="full">
        <ion-item><ion-input v-model="ne.what" label="What was done" label-placement="stacked" placeholder="Like New tyres" maxlength="80" /></ion-item>
        <ion-item><ion-label>Date</ion-label><input slot="end" class="dt" type="date" v-model="ne.date" aria-label="Date" /></ion-item>
        <ion-item><ion-input v-model="ne.km" type="text" inputmode="numeric" label="Odometer (km)" label-placement="stacked" :placeholder="S.data?.odometer?.km != null ? String(S.data.odometer.km) : ''" /></ion-item>
        <ion-item><ion-input v-model="ne.cost" type="text" inputmode="decimal" label="Cost (optional)" label-placement="stacked" /></ion-item>
        <ion-item><ion-input v-model="ne.note" label="Note (optional)" label-placement="stacked" maxlength="300" /></ion-item>
      </ion-list>
      <ion-button class="btn" expand="block" :disabled="!ne.what.trim()" @click="addLog">Add to the log</ion-button>
    </template>
  </div>
</template>
<script setup>
import Illus from "../Illus.vue";
import { ref, reactive, computed } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonButton, IonInput, IonSegment, IonSegmentButton } from "@ionic/vue";
import { alarmOutline, constructOutline } from "ionicons/icons";
import { S, toast, money, undoToast } from "../../lib/store.js";
import { num, day } from "../../lib/format.js";
import { maint, garage, saveReminder, logService, dueOf, PRESETS, deleteReminder, deleteService, restoreService } from "../../lib/garage.js";
import SwipeRow from "../SwipeRow.vue";

const tab = ref("due");
const m = computed(() => (garage.maint, maint()));
const nr = reactive({ what: "", everyMonths: "", everyKm: "" });
const ne = reactive({ what: "", date: new Date().toISOString().slice(0, 10), km: "", cost: "", note: "" });
const total = computed(() => m.value.log.reduce((a, e) => a + (e.cost || 0), 0));
const every = (r) => [r.everyMonths ? `every ${r.everyMonths} month${r.everyMonths > 1 ? "s" : ""}` : null, r.everyKm ? `every ${num(r.everyKm)} km` : null].filter(Boolean).join(" or ");
function dueTxt(r) {
  const u = dueOf(r);
  const parts = [u.days != null ? (u.days < 0 ? `${-u.days} days overdue` : `in ${u.days} days`) : null, u.kmLeft != null ? (u.kmLeft < 0 ? `${num(-u.kmLeft)} km overdue` : `in ${num(u.kmLeft)} km`) : null];
  return parts.filter(Boolean).join(" or ") || "–";
}
function addPreset(p) { saveReminder(p); toast(`${p.what}: reminder added`, "ok"); }
function addReminder() { saveReminder({ what: nr.what.trim(), everyMonths: nr.everyMonths, everyKm: nr.everyKm }); Object.assign(nr, { what: "", everyMonths: "", everyKm: "" }); toast("Reminder added", "ok"); }
// swiped away: gone, with Undo for a few seconds
function dropReminder(r) { const keep = { ...r }; deleteReminder(r.id); undoToast(`${r.what} deleted`, () => saveReminder(keep)); }
function dropService(e) { const keep = { ...e }; deleteService(e.id); undoToast(`${e.what || "Service"} deleted`, () => restoreService(keep)); }
function done(r) { logService({ what: r.what }); toast(`${r.what}: logged today, next one counted from now`, "ok"); }
function addLog() { logService({ ...ne, what: ne.what.trim() }); Object.assign(ne, { what: "", km: "", cost: "", note: "" }); toast("Added to the log", "ok"); }
</script>
<style scoped>
.dt { background: var(--surface2); color: var(--text); border: 0; border-radius: 10px; height: 34px; padding: 0 8px; font: inherit; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; } .chips .chip { border: 0; cursor: pointer; }
.end { display: inline-flex; align-items: center; gap: var(--s2); }
.x { background: none; border: 0; color: var(--muted); font-size: 20px; cursor: pointer; padding: 0 2px; }
</style>
