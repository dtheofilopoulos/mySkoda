<template>
  <!-- the whole plan on one map: the road, where you charge, where you pay tolls -->
  <div class="card routemap">
    <ion-segment :value="view" @ionChange="view = $event.detail.value" class="no-swipe">
      <ion-segment-button value="google"><ion-label>Google Maps</ion-label></ion-segment-button>
      <ion-segment-button value="tolls"><ion-label>{{ tolls.length ? "With the tolls" : "Plan map" }}</ion-label></ion-segment-button>
    </ion-segment>
    <!-- Google's own map of the route with the stops (no key: Google's embed), or ours with the tolls on it -->
    <iframe v-if="view === 'google'" class="map gmap" :title="label" loading="lazy" referrerpolicy="no-referrer-when-downgrade" :src="googleSrc"></iframe>
    <div v-else ref="el" class="map" role="img" :aria-label="label"></div>
    <div v-if="view === 'tolls'" class="legend">
      <span><i class="dot start"></i>Car</span>
      <span v-if="stops.length"><i class="dot stop"></i>Charging {{ stops.length === 1 ? "stop" : "stops" }}</span>
      <span v-if="tolls.length"><i class="dot toll"></i>Tolls</span>
      <span><i class="dot end"></i>Destination</span>
    </div>
  </div>
</template>
<script setup>
import { ref, computed, onBeforeUnmount, watch, nextTick } from "vue";
import { IonSegment, IonSegmentButton, IonLabel } from "@ionic/vue";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { money } from "../lib/store.js";
import { num } from "../lib/format.js";

const props = defineProps({ line: { type: Object, default: null }, stops: { type: Array, default: () => [] }, tolls: { type: Array, default: () => [] }, dest: { type: Object, default: null } });
const el = ref(null), view = ref("google");
const ll = (p) => `${(+p.lat).toFixed(5)},${(+p.lon).toFixed(5)}`;
// the old maps.google.com directions embed: from the car, through each stop ("to:"), to the destination
const googleSrc = computed(() => {
  const pts = props.line?.pts || [], from = pts[0], to = props.dest || pts[pts.length - 1];
  if (!from || !to) return "about:blank";
  const daddr = [...props.stops, to].map(ll).join(" to:");
  return `https://maps.google.com/maps?saddr=${encodeURIComponent(ll(from))}&daddr=${encodeURIComponent(daddr)}&dirflg=d&hl=en&output=embed`;
});
let map = null, layer = null, ro = null, bounds = null;
const label = computed(() => `Map of the trip: ${num(props.line?.km || 0)} km, ${props.stops.length} charging stops, ${props.tolls.length} toll stations`);
const css = (v, d) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d;
const pin = (cls, html = "") => L.divIcon({ className: "", html: `<div class="rm-pin ${cls}">${html}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
function draw() {
  if (!map || !props.line?.pts?.length) return;
  layer?.remove(); layer = L.layerGroup().addTo(map);
  const pts = props.line.pts.filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 1500)) === 0 || i === a.length - 1).map((p) => [p.lat, p.lon]);
  L.polyline(pts, { color: "#fff", weight: 8, opacity: 0.6 }).addTo(layer);
  L.polyline(pts, { color: css("--accent", "#4d8dff"), weight: 5 }).addTo(layer);
  for (const t of props.tolls) L.marker([t.lat, t.lon], { icon: pin("toll", "€"), keyboard: false }).bindTooltip(`${t.name || "Toll"} · ${t.pay != null ? money(t.pay) : "no price"}`).addTo(layer);
  props.stops.forEach((s, i) => L.marker([s.lat, s.lon], { icon: pin("stop", String(i + 1)), zIndexOffset: 500 }).bindTooltip(`${i + 1}. ${s.name}`).addTo(layer));
  L.marker(pts[0], { icon: pin("start"), zIndexOffset: 600 }).addTo(layer);
  L.marker(props.dest ? [props.dest.lat, props.dest.lon] : pts[pts.length - 1], { icon: pin("end"), zIndexOffset: 600 }).addTo(layer);
  bounds = L.latLngBounds(pts);
  fit();
}
const fit = () => { if (map && bounds && el.value?.clientWidth) { map.invalidateSize(); map.fitBounds(bounds, { padding: [18, 18] }); } };
function start() {
  if (map || !el.value) return;
  map = L.map(el.value, { zoomControl: false, attributionControl: false, scrollWheelZoom: false });
  L.control.attribution({ prefix: false }).addTo(map);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(map);
  draw();
  ro = new ResizeObserver(fit); ro.observe(el.value);
}
function stop() { ro?.disconnect(); ro = null; map?.remove(); map = null; layer = null; }
watch(view, async (v) => { if (v === "tolls") { await nextTick(); start(); } else stop(); });
watch(() => [props.line, props.stops.map((s) => s.id).join(), props.tolls.length], draw);
onBeforeUnmount(stop);
</script>
<style scoped>
.routemap { display: grid; gap: var(--s3); padding: var(--s3); }
.routemap ion-segment { margin: 0; }
.map { height: 300px; width: 100%; border: 0; border-radius: 12px; overflow: hidden; background: var(--surface2); z-index: 0; }
.legend { display: flex; flex-wrap: wrap; gap: var(--s2) var(--s4); font-size: 13px; color: var(--muted); }
.dot { display: inline-block; width: 12px; height: 12px; border-radius: 6px; margin-right: 6px; vertical-align: -1px; border: 2px solid #fff; }
.dot.start { background: var(--accent); } .dot.stop { background: var(--ok); } .dot.toll { background: var(--warn); } .dot.end { background: var(--bad); }
:global(.rm-pin) { width: 26px; height: 26px; border-radius: 13px; border: 2px solid #fff; display: grid; place-items: center; font: 700 12px/1 -apple-system, system-ui, sans-serif; color: #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, .4); box-sizing: border-box; }
:global(.rm-pin.start) { background: var(--accent); width: 18px; height: 18px; margin: 4px; }
:global(.rm-pin.end) { background: var(--bad); }
:global(.rm-pin.stop) { background: var(--ok); color: var(--on-ok); }
:global(.rm-pin.toll) { background: var(--warn); color: #2b1d00; width: 18px; height: 18px; margin: 4px; font-size: 10px; }
</style>
