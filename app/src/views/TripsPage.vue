<template>
  <ion-page>
    <AppHeader />
    <ion-content :scroll-events="true">
      <Refresher @refresh="S.trips = null" />
      <div class="wrap">
        <div class="card">
          <div class="pager">
            <ion-button fill="clear" @click="move(1)" aria-label="Earlier"><ion-icon slot="icon-only" :icon="chevronBack" /></ion-button>
            <ion-segment :value="period" @ionChange="(e) => { period = e.detail.value; offset = 0; load(); }">
              <ion-segment-button value="week"><ion-label>Week</ion-label></ion-segment-button>
              <ion-segment-button value="month"><ion-label>Month</ion-label></ion-segment-button>
            </ion-segment>
            <ion-button fill="clear" @click="move(-1)" :disabled="offset === 0" aria-label="Later"><ion-icon slot="icon-only" :icon="chevronForward" /></ion-button>
          </div>
          <div v-if="loading" class="skeleton" style="margin-top:var(--s4)"></div>
          <div v-else-if="err" class="empty"><ion-icon :icon="warningOutline" /><div>{{ err }}</div></div>
          <template v-else-if="t">
            <p class="muted small center" style="margin:var(--s3) 0">{{ rangeTxt }}</p>
            <div class="stats">
              <div class="stat"><b>{{ dist.km == null ? "–" : num(dist.km) }}</b><span>km</span></div>
              <div class="stat"><b>{{ minutes(t.totalMinutes) }}</b><span>driving</span></div>
              <div class="stat"><b>{{ t.avgElectric != null ? num(t.avgElectric, 1) : t.avgFuel != null ? num(t.avgFuel, 1) : "–" }}<small>{{ t.avgElectric != null ? "kWh" : t.avgFuel != null ? "l" : "" }}</small></b><span>per 100 km</span></div>
            </div>
            <p v-if="!(weekKm(t) > 0) && t.totalMinutes" class="notice" style="margin-top:var(--s3)">Škoda recorded {{ minutes(t.totalMinutes) }} with the car in use but no distance. This can happen when the car's data-sharing or privacy settings limit trip data.{{ offset === 0 && period === "week" ? " The app keeps its own odometer log, so this week's distance fills in as you drive." : "" }}</p>
            <div class="bars">
              <div v-for="dd in t.days" :key="dd.date" class="b" :title="`${dd.date}: ${num(dd.km)} km${dd.trips ? `, ${dd.trips} trips` : ''}`">
                <i :style="{ height: (100 * (dd.km || 0)) / maxD + '%' }"></i>
                <span>{{ period === "week" || t.days.length <= 10 || new Date(dd.date).getDate() % 5 === 1 ? fmtDay(dd.date) : " " }}</span>
              </div>
            </div>
            <div class="chips c">
              <span v-if="t.avgSpeed != null" class="chip off">Average {{ num(t.avgSpeed) }} km/h</span>
              <span v-if="t.cost != null" class="chip off">≈{{ num(t.cost, 2) }} {{ t.currency || "" }}</span>
              <span v-if="tripCount" class="chip off">{{ tripCount }} trips</span>
            </div>
          </template>
        </div>
        <template v-if="!loading && t && (t.tripList || []).length">
          <div class="h">Trips</div>
          <ion-list class="inset" lines="full">
            <ion-item v-for="(x, i) in t.tripList" :key="i">
              <ion-label class="ion-text-wrap"><span class="trip-when">{{ tripWhen(x) }}</span><span class="sub">{{ tripRoute(x) }}</span><span class="sub">{{ tripExtra(x) }}</span></ion-label>
              <b slot="end">{{ x.km ? num(x.km) + " km" : "–" }}</b>
            </ion-item>
          </ion-list>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>
<script setup>
import { computed, ref, onMounted } from "vue";
import { IonPage, IonContent, IonList, IonItem, IonLabel, IonIcon, IonButton, IonSegment, IonSegmentButton } from "@ionic/vue";
import { chevronBack, chevronForward, warningOutline } from "ionicons/icons";
import AppHeader from "../components/AppHeader.vue";
import Refresher from "../components/Refresher.vue";
import { S, api, settings, weekDistance } from "../lib/store.js";
import { num, minutes, weekKm, parseWhen } from "../lib/format.js";
const period = ref("week"), offset = ref(0), loading = ref(false), err = ref("");
async function load() {
  const key = `${settings.vin}|${period.value}|${offset.value}`;
  if (S.trips?.key === key) return;
  loading.value = true; err.value = "";
  try { S.trips = { key, data: await api.trips(settings.vin, period.value, offset.value) }; }
  catch (e) { err.value = e.message; }
  finally { loading.value = false; }
}
const move = (n) => { offset.value = Math.max(0, offset.value + n); load(); };
onMounted(load);
const t = computed(() => S.trips?.data);
const maxD = computed(() => Math.max(1, ...(t.value?.days || []).map((d) => d.km || 0)));
const dist = computed(() => (offset.value === 0 && period.value === "week" ? weekDistance(t.value) : { km: weekKm(t.value) || (t.value?.totalMinutes ? null : 0) }));
const tripCount = computed(() => (t.value?.days || []).reduce((a, d) => a + (d.trips || 0), 0));
const fmtDay = (iso) => { const d = new Date(iso + "T12:00:00"); return period.value === "week" ? d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2) : d.getDate(); };
const rangeTxt = computed(() => { const ds = t.value?.days || []; if (!ds.length) return ""; const f = (x) => new Date(x).toLocaleDateString(undefined, { day: "numeric", month: "short" }); return `${f(ds[0].date)} – ${f(ds[ds.length - 1].date)}`; });
const tripWhen = (x) => { const w = parseWhen(x.start, x.date); return w ? w.d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + (w.hasTime ? " · " + w.d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "") : "Trip"; };
const tripRoute = (x) => (x.from && x.to ? `${x.from} → ${x.to}` : x.to ? `To ${x.to}` : x.from ? `From ${x.from}` : "");
const tripExtra = (x) => [x.minutes != null ? minutes(x.minutes) : null, x.electric != null ? `${num(x.electric, 1)} kWh/100` : x.fuel != null ? `${num(x.fuel, 1)} l/100` : null,
  x.socStart != null && x.socEnd != null ? `${x.socStart}→${x.socEnd}%` : null].filter(Boolean).join(" · ");
</script>
