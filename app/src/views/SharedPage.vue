<template>
  <ion-page>
    <ion-content>
      <div class="wrap shared">
        <div v-if="err" class="card center"><b>This link doesn't work any more.</b><p class="muted">{{ err }}</p></div>
        <div v-else-if="!d" class="skeleton" style="height:300px"></div>
        <template v-else>
          <section class="card hero" :class="socLevel(d.socPct)">
            <div class="muted small">Shared with you · read only</div>
            <h1>{{ d.name }}</h1>
            <div class="nums"><b class="pct">{{ d.socPct ?? "–" }}<small>%</small></b><span>{{ d.rangeKm != null ? `${d.rangeKm} km range` : "" }}</span></div>
            <div class="batt"><i :style="{ width: Math.max(2, d.socPct || 0) + '%' }"></i></div>
            <div class="chips c">
              <span v-if="d.charging" class="chip">Charging{{ d.powerKw ? ` · ${d.powerKw} kW` : "" }}{{ d.fullAt ? ` · ${d.targetPct || 100} % at ${time(d.fullAt)}` : "" }}</span>
              <span v-else-if="d.pluggedIn" class="chip off">Plugged in</span>
              <span v-if="d.locked != null" class="chip" :class="d.locked ? '' : 'warn'">{{ d.locked ? "Locked" : "Unlocked" }}</span>
              <span v-if="d.inMotion" class="chip acc">Driving</span>
              <span v-if="d.climateOn" class="chip acc">Climate on</span>
              <span v-for="o in d.open || []" :key="o" class="chip warn">{{ o }} open</span>
            </div>
          </section>
          <section v-if="d.trip" class="card tripcard">
            <div class="muted small">{{ Date.parse(d.trip.leave) > Date.now() ? `Leaving ${when(d.trip.leave)}` : `On the way since ${time(d.trip.leave)}` }}</div>
            <h2>To {{ d.trip.name }}</h2>
            <div class="eta"><b>{{ eta ? time(eta) : time(d.trip.arrive) }}</b><span class="muted">{{ eta ? "arriving about, from where the car is now" : "planned arrival" }}{{ left != null ? ` · ${left} km to go` : "" }}</span></div>
            <ol v-if="d.trip.stops.length" class="stops">
              <li v-for="(x, i) in d.trip.stops" :key="i" :class="{ done: passed(x) }"><span>{{ x.name }}</span><small class="muted">charging stop · km {{ x.km }}</small></li>
            </ol>
            <a v-if="d.trip.dest" class="small" :href="routeUrl" target="_blank" rel="noopener">The route in Google Maps ›</a>
          </section>
          <a v-if="d.lat != null" class="card place" :href="`https://maps.google.com/?q=${d.lat},${d.lon}`" target="_blank" rel="noopener">
            <span class="muted small">{{ d.inMotion ? "Last seen" : "Parked" }}</span><b>{{ d.address || `${d.lat.toFixed(4)}, ${d.lon.toFixed(4)}` }}</b><span class="muted small">Open in Maps ›</span>
          </a>
          <p class="muted small center">{{ d.updated ? `Car last reported ${new Date(d.updated).toLocaleString()}` : "" }}. mySkoda, works with Škoda Connect.</p>
          <ion-button class="btn soft" expand="block" @click="load">Refresh</ion-button>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>
<script setup>
import { socLevel } from "../lib/format.js";
import { ref, computed, onMounted } from "vue";
import { useRoute } from "vue-router";
import { IonPage, IonContent, IonButton } from "@ionic/vue";
const route = useRoute(), d = ref(null), err = ref("");
const bridge = String(route.query.b || "").replace(/\/+$/, "");
const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const when = (iso) => new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
// how far is left and when the car should get there, from where it is now (by road, roughly, at the trip's pace)
const dist = (a, b) => { const x = ((b.lon - a.lon) * Math.PI / 180) * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180), y = (b.lat - a.lat) * Math.PI / 180; return 6371 * Math.hypot(x, y) * 1.25; };
const left = computed(() => { const t = d.value?.trip; return t?.dest && d.value.lat != null && Date.parse(t.leave) < Date.now() ? Math.round(dist(d.value, t.dest)) : null; });
const eta = computed(() => {
  const t = d.value?.trip; if (left.value == null || !t?.km) return null;
  const total = Date.parse(t.arrive) - Date.parse(t.leave), pace = total / t.km; // ms per km, stops included
  return new Date(Date.now() + left.value * pace).toISOString();
});
const passed = (x) => x.lat != null && d.value?.trip?.dest && left.value != null && dist(x, d.value.trip.dest) > left.value + 2;
const routeUrl = computed(() => { const t = d.value?.trip; if (!t?.dest) return "#"; const u = new URL("https://www.google.com/maps/dir/"); u.searchParams.set("api", "1"); u.searchParams.set("destination", `${t.dest.lat},${t.dest.lon}`); const w = t.stops.filter((x) => x.lat != null && !passed(x)).map((x) => `${x.lat},${x.lon}`); if (w.length) u.searchParams.set("waypoints", w.join("|")); return u.href; });
async function load() {
  err.value = "";
  if (!/^https:\/\//.test(bridge)) { err.value = "The link is incomplete."; return; }
  try { const r = await fetch(`${bridge}/api/share/${route.params.token}`); const j = await r.json(); if (!r.ok) throw new Error(j.error || "Not found"); d.value = j; }
  catch (e) { err.value = e.message || "Couldn't reach the car."; }
}
onMounted(load);
</script>
<style scoped>
.shared { padding-top: calc(var(--ion-safe-area-top, 0px) + var(--s6)); }
.hero { display: grid; gap: var(--s3); }
.hero h1 { margin: 0; font-size: 26px; }
.nums { display: flex; align-items: baseline; justify-content: space-between; }
.nums b { font-size: 56px; font-weight: 700; line-height: 1; } .nums small { font-size: 22px; margin-left: 2px; color: var(--muted); }
.batt { height: 10px; border-radius: 5px; background: var(--surface2); overflow: hidden; } .batt i { display: block; height: 100%; background: currentColor; }
.place { display: grid; gap: 2px; text-decoration: none; color: inherit; }
.center { text-align: center; }
.tripcard { display: grid; gap: var(--s2); }
.tripcard h2 { margin: 0; font-size: 22px; }
.tripcard .eta { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; } .tripcard .eta b { font-size: 28px; }
.stops { margin: 0; padding-left: 20px; display: grid; gap: 6px; } .stops li { display: grid; } .stops li.done { opacity: .5; text-decoration: line-through; }
</style>
