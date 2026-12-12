<template>
  <div ref="root" class="card live">
    <div class="top">
      <span class="dot"></span><b>This session</b>

    </div>
    <svg viewBox="0 0 320 120" class="chart" role="img" :aria-label="`Power and battery % since ${start}`">
      <line v-for="g in [0, 0.5, 1]" :key="g" x1="0" x2="320" :y1="10 + g * 100" :y2="10 + g * 100" class="grid" />
      <path v-if="pts.length > 1" :d="area" class="kwArea" />
      <path v-if="pts.length > 1" :d="kwLine" class="kw" />
      <path v-if="pts.length > 1" :d="socLine" class="soc" />
      <text v-if="pts.length < 2" x="160" y="64" text-anchor="middle" class="lbl">The chart fills in as the car reports</text>
    </svg>
    <div class="legend"><span><i class="k"></i>Power, up to {{ num(maxKw, 1) }} kW</span><span><i class="s"></i>Battery {{ first }} → {{ num(c.socPct) }} %</span></div>
    <div class="stats">
      <div class="stat"><b>{{ num(c.powerKw ?? 0, 1) }}<small>kW</small></b><span>now</span></div>
      <div class="stat"><b>{{ added != null ? num(added, 1) : "–" }}<small>kWh</small></b><span>added</span></div>
      <div class="stat"><b>{{ gained != null ? "+" + num(gained) : "–" }}<small>%</small></b><span>since {{ start }}</span></div>
    </div>
    <p class="muted small" style="margin:0">Updates every 10 minutes while this screen is open (one of Škoda's hourly requests each time).</p>
  </div>
</template>
<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from "vue";
import { S, chargeSessions, batteryKwh, refresh } from "../../lib/store.js";
import { num } from "../../lib/format.js";
const c = computed(() => S.data?.charging || {});
const session = computed(() => (S.rev, chargeSessions().filter((s) => !s.end).pop() || null));
const pts = computed(() => (session.value?.samples || []).filter((x) => x.soc != null));
const t0 = computed(() => pts.value[0]?.t ?? Date.now()), t1 = computed(() => Math.max(Date.now(), pts.value.at(-1)?.t ?? 0));
const maxKw = computed(() => Math.max(1, ...pts.value.map((x) => x.kw || 0), c.value.powerKw || 0));
const X = (t) => ((t - t0.value) / Math.max(1, t1.value - t0.value)) * 320;
const line = (f) => pts.value.map((p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)},${f(p).toFixed(1)}`).join("");
const kwLine = computed(() => line((p) => 110 - ((p.kw || 0) / maxKw.value) * 100));
const area = computed(() => `${kwLine.value}L${X(pts.value.at(-1).t).toFixed(1)},110L${X(pts.value[0].t).toFixed(1)},110Z`);
const socLine = computed(() => line((p) => 110 - p.soc));
const first = computed(() => num(session.value?.soc0 ?? pts.value[0]?.soc ?? c.value.socPct));
const gained = computed(() => { const a = session.value?.soc0 ?? pts.value[0]?.soc; return a != null && c.value.socPct != null ? Math.max(0, c.value.socPct - a) : null; });
const added = computed(() => { const cap = batteryKwh()?.kwh, a = session.value?.soc0; return cap && a != null && c.value.socPct != null ? ((c.value.socPct - a) * cap) / 100 : null; });
const start = computed(() => new Date(t0.value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
let timer = null;
// only while this screen is the one you're looking at (the tab stays in memory when you switch away)
const root = ref(null);
const onScreen = () => !document.hidden && !root.value?.closest(".ion-page")?.classList.contains("ion-page-hidden");
onMounted(() => { timer = setInterval(() => { if (onScreen() && S.data?.charging?.state === "CHARGING") refresh(); }, 10 * 60e3); });
onBeforeUnmount(() => clearInterval(timer));
</script>
<style scoped>
.live { display: grid; gap: var(--s3); }
.top { display: flex; align-items: center; gap: var(--s2); }
.top .grow { flex: 1; }
.dot { width: 10px; height: 10px; border-radius: 5px; background: var(--ok); box-shadow: 0 0 0 0 var(--ok); animation: pulse 1.6s infinite; }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(47, 214, 160, .6); } 100% { box-shadow: 0 0 0 10px rgba(47, 214, 160, 0); } }
.chart { width: 100%; height: auto; }
.grid { stroke: var(--border); stroke-width: 1; }
.kw { fill: none; stroke: var(--warn); stroke-width: 2.5; stroke-linejoin: round; }
.kwArea { fill: var(--warn); opacity: .12; }
.soc { fill: none; stroke: var(--ok); stroke-width: 2.5; stroke-dasharray: 5 4; }
.lbl { fill: var(--muted); font-size: 12px; }
.legend { display: flex; gap: var(--s4); flex-wrap: wrap; font-size: 13px; }
.legend i { display: inline-block; width: 14px; height: 3px; border-radius: 2px; margin-right: 6px; vertical-align: middle; }
.legend .k { background: var(--warn); } .legend .s { background: var(--ok); }
</style>
