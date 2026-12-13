<template>
  <ion-page data-tab="planner">
    <AppHeader />
    <ion-content :scroll-events="true">
      <Refresher @refresh="S.trips = null" />
      <div class="wrap">
        <!-- plan first; the trips you've driven (from Škoda's trip log, with the Škoda ID sign-in) next to them -->
        <ion-segment v-if="X()" :value="tab" @ionChange="(e) => (tab = e.detail.value)">
          <ion-segment-button value="planned"><ion-label>Plan</ion-label></ion-segment-button>
          <ion-segment-button value="driven"><ion-label>Driven</ion-label></ion-segment-button>
        </ion-segment>

        <template v-if="tab === 'planned' || !X()">
          <button class="card where" @click="openModal('plan')">
            <span class="w-ic"><ion-icon :icon="navigateOutline" /></span>
            <span class="grow"><b>Where to?</b><span class="muted small">How much charge you need, where to stop, when to plug in</span></span>
            <ion-icon :icon="chevronForward" class="muted" />
          </button>
          <template v-if="planned.upcoming.length">
            <div class="h">Coming up</div>
            <ion-list class="inset" lines="full">
              <SwipeRow v-for="p in planned.upcoming" :key="p.id" :label="`Delete ${p.name}`" @delete="dropTrip(p)"><ion-item button :detail="false" @click="openModal('plan', p.id)" v-longpress="() => tripMenu(p)">
                <ion-icon slot="start" :icon="calendarOutline" color="primary" />
                <ion-label class="ion-text-wrap">{{ p.name }}<span class="sub">{{ whenText(p.when) }} · {{ num(p.km * (p.round ? 2 : 1)) }} km{{ p.round ? " return" : "" }}{{ tollBit(p) }}{{ p.auto ? " · charges automatically" : "" }}</span></ion-label>
                <span slot="end" class="end"><span class="chip" :class="statusOf(planFor(p)).cls">{{ statusOf(planFor(p)).text }}</span>
                  <a v-if="p.lat != null" class="nav" :href="mapsUrl(p)" target="_blank" rel="noopener" @click.stop :aria-label="`Directions to ${p.name}`"><ion-icon :icon="navigateOutline" /></a></span>
              </ion-item></SwipeRow>
            </ion-list>
          </template>
          <template v-if="planned.favourites.length">
            <div class="h">Favourites</div>
            <ion-list class="inset" lines="full">
              <SwipeRow v-for="p in planned.favourites" :key="p.id" :label="`Delete ${p.name}`" @delete="dropTrip(p)"><ion-item button :detail="false" @click="openModal('plan', p.id)" v-longpress="() => tripMenu(p)">
                <ion-icon slot="start" :icon="bookmarkOutline" />
                <ion-label class="ion-text-wrap">{{ p.name }}<span class="sub">{{ num(p.km * (p.round ? 2 : 1)) }} km{{ p.round ? " return" : "" }}{{ tollBit(p) }}</span></ion-label>
                <span slot="end" class="end"><span class="chip" :class="statusOf(planFor(p)).cls">{{ statusOf(planFor(p)).text }}</span>
                  <a v-if="p.lat != null" class="nav" :href="mapsUrl(p)" target="_blank" rel="noopener" @click.stop :aria-label="`Directions to ${p.name}`"><ion-icon :icon="navigateOutline" /></a></span>
              </ion-item></SwipeRow>
            </ion-list>
          </template>
          <div v-if="!planned.upcoming.length && !planned.favourites.length" class="empty" style="padding-top:var(--s4)"><Illus name="road" /><div>Plan a trip and save it, with a date or as a favourite. It shows here with whether the car is ready.</div></div>
        </template>

        <template v-else>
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
              <ion-label class="ion-text-wrap"><span class="trip-when">{{ tripWhen(x) }}</span><span class="sub">{{ tripRoute(x) }}</span><span class="sub">{{ tripExtra(x) }}</span><span v-if="scoreOf(x)" class="sub tipline"><b :class="scoreOf(x).score >= 75 ? 'good' : scoreOf(x).score >= 50 ? 'mid' : 'low'">{{ scoreOf(x).score }}</b> {{ scoreOf(x).tip }}</span>
                <span class="trip-acts">
                  <button class="chip" :class="markOf(x) === 'business' ? 'acc' : 'off'" @click="toggleMark(x)">{{ markOf(x) === "business" ? "Business" : "Private" }}</button>
                  <button v-if="tripCost(x) != null" class="chip off" @click="openModal('split', { route: tripRoute(x), when: tripWhen(x), km: x.km, cost: tripCost(x) })" aria-label="Split the cost">Split {{ money(tripCost(x)) }}</button>
                </span></ion-label>
              <b slot="end" class="trip-km">{{ x.km ? num(x.km) + " km" : "–" }}</b>
            </ion-item>
          </ion-list>
          <p class="muted small" style="margin:0 var(--s1)">Tap Private or Business on a trip to tag it for your logbook. Tags stay on this phone.</p>
          <div class="chips" v-if="bizKm"><span class="chip acc">Business {{ num(bizKm) }} km</span><span class="chip off">Private {{ num(totalListKm - bizKm) }} km</span></div>
          <div class="btnrow">
            <ion-button class="btn soft" @click="printLog"><ion-icon slot="start" :icon="documentTextOutline" />Logbook as PDF</ion-button>
          </div>
        </template>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>
<script setup>
import { useRoute } from "vue-router";
import Illus from "../components/Illus.vue";
import { computed, ref, watch } from "vue";
import { onIonViewWillEnter } from "@ionic/vue";
import { IonPage, IonContent, IonList, IonItem, IonLabel, IonIcon, IonButton, IonSegment, IonSegmentButton } from "@ionic/vue";
import { chevronBack, chevronForward, warningOutline, documentTextOutline, calendarOutline, bookmarkOutline, navigateOutline } from "ionicons/icons";
import { savedTrips, planFor, statusOf, whenText, deleteTrip, restoreTrip, saveTrip, speedOf } from "../lib/plans.js";
import SwipeRow from "../components/SwipeRow.vue";
import { actionSheetController } from "@ionic/vue";
import { syncNotify } from "../lib/notify.js";
import { A } from "../lib/achieveRun.js";
import { tripScore } from "../lib/achieve.js";
import { markOf, toggleMark, sessionCost, mapsUrl } from "../lib/extra.js";
import { openReport } from "../lib/report.js";
import AppHeader from "../components/AppHeader.vue";
import Refresher from "../components/Refresher.vue";
import { S, api, settings, X, weekDistance, openModal, money, price, toast, undoToast, carName } from "../lib/store.js";
import { num, minutes, weekKm, parseWhen } from "../lib/format.js";
const period = ref("week"), offset = ref(0), loading = ref(false), err = ref("");
async function load() {
  const key = `${settings.vin}|${period.value}|${offset.value}`;
  if (S.trips?.key === key || !X()) return;
  loading.value = true; err.value = "";
  try { S.trips = { key, data: await api.trips(settings.vin, period.value, offset.value) }; }
  catch (e) { err.value = e.message; }
  finally { loading.value = false; }
}
const move = (n) => { offset.value = Math.max(0, offset.value + n); load(); };
// load when you open the tab, not when the app builds it ahead of time
onIonViewWillEnter(() => { if (!S.premount && !loaded) { loaded = true; load(); } });
let loaded = false;
const t = computed(() => S.trips?.data);
// saved trips, rechecked whenever the car's data or the sheet changes
const planned = computed(() => (S.rev, S.modal, savedTrips()));
const route = useRoute();
const tab = ref(route.query.view === "driven" ? "driven" : "planned");
watch(() => route.query.view, (v) => { if (v) tab.value = v === "driven" ? "driven" : "planned"; });
const maxD = computed(() => Math.max(1, ...(t.value?.days || []).map((d) => d.km || 0)));
const dist = computed(() => (offset.value === 0 && period.value === "week" ? weekDistance(t.value) : { km: weekKm(t.value) || (t.value?.totalMinutes ? null : 0) }));
const tripCount = computed(() => (t.value?.days || []).reduce((a, d) => a + (d.trips || 0), 0));
const fmtDay = (iso) => { const d = new Date(iso + "T12:00:00"); return period.value === "week" ? d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2) : d.getDate(); };
const rangeTxt = computed(() => { const ds = t.value?.days || []; if (!ds.length) return ""; const f = (x) => new Date(x).toLocaleDateString(undefined, { day: "numeric", month: "short" }); return `${f(ds[0].date)} – ${f(ds[ds.length - 1].date)}`; });
const tripWhen = (x) => { const w = parseWhen(x.start, x.date); return w ? w.d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + (w.hasTime ? " · " + w.d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "") : "Trip"; };
const tripRoute = (x) => (x.from && x.to ? `${x.from} → ${x.to}` : x.to ? `To ${x.to}` : x.from ? `From ${x.from}` : "");
// the tolls saved with a trip (both ways for a return trip)
const tollBit = (p) => (p.tolls?.total > 0 ? ` · ${money(p.tolls.total * (p.round ? 2 : 1))} tolls` : "");
// saved trips: swipe to delete (with Undo), hold for more
function dropTrip(p) { const keep = JSON.parse(JSON.stringify(p)); deleteTrip(p.id); syncNotify(); undoToast(`${p.name} deleted`, () => { restoreTrip(keep); syncNotify(); }); }
async function shareTrip(p) {
  const km = Math.round(p.km * (p.round ? 2 : 1)), leave = p.when ? new Date(p.when) : null, mins = p.mins || (speedOf(p) ? p.km / speedOf(p) * 60 : null);
  const t = (d) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const lines = [`${p.name}${leave ? ` · ${leave.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}` : ""}`,
    leave ? `Leaving ${t(leave)}${mins ? `, arriving about ${t(new Date(leave.getTime() + mins * 60e3))}` : ""}` : null,
    `${km} km${p.round ? " there and back" : ""}${p.stop ? `, charging at ${p.stop.name} on the way` : ""}`, p.tolls?.total > 0 ? `Tolls about ${money(p.tolls.total * (p.round ? 2 : 1))}` : null, `In ${carName()}`].filter(Boolean);
  const url = p.lat != null ? mapsUrl(p) : undefined;
  try { if (navigator.share) return await navigator.share({ title: p.name, text: lines.join("\n"), url }); } catch (e) { if (e?.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(lines.join("\n") + (url ? "\n" + url : "")); toast("Trip copied", "ok"); } catch { toast("Couldn't share the trip", "bad"); }
}
function duplicate(p) {
  const next = p.when ? new Date(Date.parse(p.when) + 7 * 864e5).toISOString() : null;
  const c = saveTrip({ ...JSON.parse(JSON.stringify(p)), id: undefined, when: next, name: p.when ? p.name : `${p.name} (copy)` }); syncNotify();
  toast(p.when ? `Copied to ${whenText(next)}` : "Copied", "ok"); openModal("plan", c.id);
}
async function tripMenu(p) {
  const a = await actionSheetController.create({ header: p.name, buttons: [
    { text: "Edit", handler: () => openModal("plan", p.id) },
    { text: p.when ? "Same trip next week" : "Duplicate", handler: () => duplicate(p) },
    ...(p.lat != null ? [{ text: "Directions", handler: () => window.open(mapsUrl(p), "_blank") }] : []),
    { text: "Share", handler: () => { shareTrip(p); } },
    { text: "Delete", role: "destructive", handler: () => dropTrip(p) },
    { text: "Cancel", role: "cancel" } ] });
  await a.present();
}
// trip logbook: business / private marks stay on this phone
const totalListKm = computed(() => (t.value?.tripList || []).reduce((a, x) => a + (x.km || 0), 0));
const bizKm = computed(() => (t.value?.tripList || []).filter((x) => markOf(x) === "business").reduce((a, x) => a + (x.km || 0), 0));
function printLog() {
  const list = t.value?.tripList || [], dash = (v) => (v == null || v === "" ? "–" : v);
  const rowsP = list.map((x) => { const w = parseWhen(x.start, x.date), c = tripCost(x), m = markOf(x);
    return [w ? w.d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : dash(x.date), w?.hasTime ? w.d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "–",
      dash(x.from), dash(x.to), x.km ? num(x.km) : "–", x.minutes != null ? minutes(x.minutes) : "–", x.electric != null ? num(x.electric, 1) : "–", m === "business" ? "Business" : "Private", c != null ? money(c) : "–"]; });
  const costs = list.map(tripCost).filter((c) => c != null), mins = list.reduce((a, x) => a + (x.minutes || 0), 0);
  openReport({ title: "Trip logbook", period: rangeTxt.value, file: `Trip logbook ${rangeTxt.value.replace(/\s*[–-]\s*/g, " to ").replace(/[^\w ]+/g, "").replace(/\s+/g, " ").trim()}.html`,
    stats: [["Trips", num(list.length)], ["Distance", `${num(Math.round(totalListKm.value))} km`], ["Business", `${num(Math.round(bizKm.value))} km`], ["Private", `${num(Math.round(totalListKm.value - bizKm.value))} km`],
      ...(mins ? [["Driving", minutes(mins)]] : []), ...(costs.length ? [["Energy", money(costs.reduce((a, c) => a + c, 0))]] : [])],
    head: [["Date"], ["Time"], ["From"], ["To"], ["km", 1], ["Time driven", 1], ["kWh/100", 1], ["Purpose"], ["Cost", 1]], rows: rowsP,
    foot: ["Total", "", "", "", num(Math.round(totalListKm.value)), mins ? minutes(mins) : "", "", "", costs.length ? money(costs.reduce((a, c) => a + c, 0)) : ""],
    source: "Trips as recorded by Škoda. Costs at your average price per kWh." });
}
const tripExtra = (x) => [x.minutes != null ? minutes(x.minutes) : null, x.electric != null ? `${num(x.electric, 1)} kWh/100` : x.fuel != null ? `${num(x.fuel, 1)} l/100` : null,
  x.socStart != null && x.socEnd != null ? `${x.socStart}→${x.socEnd} %` : null, tripCost(x) != null ? `≈${money(tripCost(x))}` : null].filter(Boolean).join(" · ");
// each trip's eco score (against what you usually use in that weather and at that speed) and one tip
const scoreOf = (x) => (A.o ? tripScore(x, A.o) : null);
// a trip's energy cost: its kWh at your average price per kWh (from your charging, else your AC price)
const kwhPrice = computed(() => { const h = S.history?.data?.sessions || []; const k = h.reduce((a, x) => a + (x.kwh || 0), 0), cs = h.map(sessionCost).filter((c) => c != null);
  return cs.length && k ? cs.reduce((a, c) => a + c, 0) / k : price("AC"); });
const tripCost = (x) => (x.km && x.electric > 3 && kwhPrice.value ? (x.km * x.electric * kwhPrice.value) / 100 : null);
</script>

<style scoped>
.tipline b { display: inline-block; min-width: 26px; text-align: center; border-radius: 6px; padding: 0 4px; margin-right: 4px; color: #04140f; }
.tipline b.good { background: var(--ok); } .tipline b.mid { background: var(--warn); } .tipline b.low { background: var(--bad); color: #fff; }
.end { display: inline-flex; align-items: center; gap: var(--s2); }
.nav { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 17px; background: var(--surface2); color: var(--accent); font-size: 18px; }
.chip { border: 0; }
.where { display: flex; align-items: center; gap: var(--s3); width: 100%; text-align: left; border: 0; color: inherit; font: inherit; cursor: pointer; padding: var(--s4); }
.where .w-ic { width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; background: var(--grad); color: #fff; font-size: 22px; flex: none; }
.where .grow { flex: 1; display: grid; gap: 2px; }
.where b { font-size: 18px; }
.trip-acts { display: flex; gap: var(--s2); margin-top: var(--s2); flex-wrap: wrap; }
.trip-km { align-self: flex-start; margin-top: 12px; white-space: nowrap; }
.trip-when { white-space: nowrap; }
</style>
