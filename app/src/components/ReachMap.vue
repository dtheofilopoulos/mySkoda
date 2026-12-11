<template>
  <div class="card reach">
    <div ref="el" class="map pv" role="img" :aria-label="`Reach map: about ${num(back)} km there and back, ${num(oneWay)} km one way`"></div>
    <div class="legend">
      <span><i class="r1"></i>There and back · {{ num(back) }} km</span>
      <span><i class="r2"></i>One way · {{ num(oneWay) }} km</span>
    </div>
    <p class="muted small" style="margin:0">By road, roughly, from {{ num(soc) }} % and keeping {{ spare }} % to spare. Hills, speed and cold shrink it.</p>
  </div>
</template>
<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from "vue";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { S, settings } from "../lib/store.js";
import { num } from "../lib/format.js";

const el = ref(null);
let map = null, rings = [];
const p = computed(() => S.data?.position);
const soc = computed(() => S.data?.charging?.socPct ?? S.data?.range?.primary?.socPct ?? null);
const spare = computed(() => Number(settings.reservePct) || 15);
// range left above the spare, then straight-line distance (roads are ~25 % longer)
const usable = computed(() => { const r = S.data?.range?.totalKm ?? S.data?.charging?.rangeKm; if (r == null || !soc.value) return 0; return Math.max(0, r * (1 - spare.value / Math.max(soc.value, 1))); });
const oneWay = computed(() => usable.value), back = computed(() => usable.value / 2);
function draw() {
  if (!map || !p.value?.lat) return;
  for (const r of rings) r.remove();
  const c = [p.value.lat, p.value.lon], css = getComputedStyle(document.documentElement);
  const acc = css.getPropertyValue("--accent").trim() || "#4d8dff", ok = css.getPropertyValue("--ok").trim() || "#2fd6a0";
  rings = [
    L.circle(c, { radius: (oneWay.value / 1.25) * 1000, color: acc, weight: 2, fillOpacity: 0.06, dashArray: "6 6" }).addTo(map),
    L.circle(c, { radius: (back.value / 1.25) * 1000, color: ok, weight: 2.5, fillOpacity: 0.12 }).addTo(map),
    L.circleMarker(c, { radius: 7, color: "#fff", weight: 2, fillColor: acc, fillOpacity: 1 }).addTo(map),
  ];
  map.fitBounds(rings[0].getBounds(), { padding: [8, 8] });
}
onMounted(() => {
  if (!p.value?.lat) return;
  map = L.map(el.value, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: "© OpenStreetMap" }).addTo(map);
  draw();
});
watch([() => p.value?.lat, usable], draw);
onBeforeUnmount(() => { map?.remove(); map = null; });
</script>
<style scoped>
.reach { display: grid; gap: var(--s3); }
.map { height: 260px; border-radius: 12px; overflow: hidden; background: var(--surface2); z-index: 0; }
.legend { display: flex; flex-wrap: wrap; gap: var(--s4); font-size: 13px; }
.legend i { display: inline-block; width: 14px; height: 14px; border-radius: 7px; margin-right: 6px; vertical-align: -2px; }
.legend .r1 { background: var(--ok); opacity: .7; } .legend .r2 { border: 2px dashed var(--accent); width: 10px; height: 10px; }
</style>
