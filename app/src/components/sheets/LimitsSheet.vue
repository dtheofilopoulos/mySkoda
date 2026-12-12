<template>
  <div class="sheet">
    <p class="muted" style="margin:0">Change the charge limit on set days, like 100 % on Friday evening for the weekend and back to 80 % on Monday. Your bridge does it, so it works with the app closed.</p>
    <div v-if="!N.on" class="notice">This needs Notifications on, because the bridge keeps your API key for it. <button class="linkish" @click="S.modal = 'notify'">Turn them on</button>.</div>

    <div v-for="(r, i) in rules" :key="r.id" class="card rule">
      <div class="days">
        <button v-for="(d, n) in dayNames" :key="n" class="chip" :class="r.days.includes(n) ? 'acc' : 'off'" @click="toggleDay(r, n)">{{ d }}</button>
      </div>
      <div class="row">
        <span class="muted">At</span><input type="time" v-model="r.time" @change="store" aria-label="Time" />
        <span class="muted">set the limit to</span>
      </div>
      <ion-segment :value="String(r.limit)" @ionChange="(e) => { r.limit = Number(e.detail.value); store(); }">
        <ion-segment-button v-for="v in [50, 60, 70, 80, 90, 100]" :key="v" :value="String(v)"><ion-label>{{ v }}</ion-label></ion-segment-button>
      </ion-segment>
      <div class="row end"><span class="muted small grow">{{ describe(r) }}</span><ion-button size="small" class="soft-danger" @click="remove(i)">Delete</ion-button></div>
    </div>

    <ion-button class="btn soft" expand="block" @click="add"><ion-icon slot="start" :icon="addOutline" />Add a rule</ion-button>
    <div v-if="!rules.length" class="empty" style="padding:var(--s2) 0 0"><Illus name="calendar" /><div>Start with one of these:</div></div>
    <div v-if="!rules.length" class="chips c">
      <button class="chip" @click="preset('weekend')">Weekend: 100 % Fri, 80 % Mon</button>
      <button class="chip" @click="preset('workweek')">Workdays 70 %, weekends 90 %</button>
    </div>
    <p class="muted small" style="margin:0 var(--s1)">Each change uses one of Škoda's hourly requests, and you get a notification when it's done. Saved trips can raise the limit by themselves too: switch on "Charge for it automatically" when you save one.</p>
  </div>
</template>
<script setup>
import Illus from "../Illus.vue";
import { ref } from "vue";
import { IonButton, IonIcon, IonSegment, IonSegmentButton, IonLabel } from "@ionic/vue";
import { addOutline } from "ionicons/icons";
import { S, settings, save } from "../../lib/store.js";
import { N, syncNotify } from "../../lib/notify.js";

// Monday first, as the bridge counts them
const dayNames = [...Array(7).keys()].map((i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }));
const rules = ref((settings.limitRules || []).map((r) => ({ ...r, days: [...r.days] })));
const id = () => "w" + Math.random().toString(36).slice(2, 8);
function store() { settings.limitRules = rules.value.filter((r) => r.days.length).map((r) => ({ ...r, label: describe(r) })); save(); syncNotify(); }
function add() { rules.value.push({ id: id(), days: [4], time: "18:00", limit: 100 }); store(); }
function remove(i) { rules.value.splice(i, 1); store(); }
function toggleDay(r, n) { r.days = r.days.includes(n) ? r.days.filter((d) => d !== n) : [...r.days, n].sort(); store(); }
function preset(k) {
  rules.value = k === "weekend" ? [{ id: id(), days: [4], time: "18:00", limit: 100 }, { id: id(), days: [0], time: "08:00", limit: 80 }]
    : [{ id: id(), days: [6], time: "20:00", limit: 70 }, { id: id(), days: [4], time: "20:00", limit: 90 }];
  store();
}
const describe = (r) => `${r.days.length === 7 ? "Every day" : r.days.map((d) => dayNames[d]).join(", ")} at ${r.time}: ${r.limit} %`;
</script>
<style scoped>
.rule { display: grid; gap: var(--s3); }
.days { display: flex; flex-wrap: wrap; gap: 6px; }
.days .chip { border: 0; cursor: pointer; }
.row { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
.row.end { justify-content: space-between; }
.grow { flex: 1; }
.row input { background: var(--surface2); color: var(--text); border: 0; border-radius: 10px; height: 34px; padding: 0 8px; font: inherit; }
.chips .chip { border: 0; cursor: pointer; }
</style>
