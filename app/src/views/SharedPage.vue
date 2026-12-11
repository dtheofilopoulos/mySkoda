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
import { ref, onMounted } from "vue";
import { useRoute } from "vue-router";
import { IonPage, IonContent, IonButton } from "@ionic/vue";
const route = useRoute(), d = ref(null), err = ref("");
const bridge = String(route.query.b || "").replace(/\/+$/, "");
const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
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
</style>
