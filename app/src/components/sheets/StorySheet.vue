<template>
  <div class="sheet story">
    <div v-if="!st" class="skeleton" style="height:420px"></div>
    <template v-else>
      <div ref="deck" class="deck" @scroll="onScroll">
        <section class="slide s1"><img v-if="pic" class="car" :src="pic" alt="" @error="pic = null" /><span class="eyebrow">Your {{ st.month }}</span><b class="huge">{{ num(st.km) }}<small> km</small></b><span>with {{ carName() }}{{ st.minutes ? `, ${minutes(st.minutes)} at the wheel` : "" }}</span><span class="muted">{{ st.trips }} trips on {{ st.daysDriven }} days</span></section>
        <section class="slide s2"><span class="eyebrow">Energy</span><b class="huge">{{ st.cons ? num(st.cons, 1) : "–" }}<small> kWh/100</small></b><span>{{ num(st.kwh) }} kWh charged{{ st.cost != null ? ` for ${money(st.cost)}` : "" }}</span>
          <span v-if="st.vsPrev != null" :class="st.vsPrev <= 0 ? 'ok' : 'warn'">{{ st.vsPrev <= 0 ? "▼" : "▲" }} {{ num(Math.abs(st.vsPrev), 1) }} kWh/100 on the month before</span></section>
        <section v-if="st.best" class="slide s3"><span class="eyebrow">Your best trip</span><b class="big">{{ st.best.route }}</b><span>{{ num(st.best.km, 1) }} km at {{ num(st.best.electric, 1) }} kWh/100</span><span class="muted">{{ day(st.best.start || st.best.date) }}</span>
          <span v-if="st.longest && st.longest !== st.best" class="muted">Longest: {{ num(st.longest.km) }} km, {{ st.longest.route }}</span></section>
        <section class="slide s4"><span class="eyebrow">Badges this month</span>
          <div v-if="st.medals.length" class="mrow"><div v-for="(f, i) in st.medals.slice(0, 6)" :key="i" class="mm"><Medal :icon="f.icon" :tier="f.tier" :size="64" /><small>{{ f.title }}</small></div></div>
          <span v-else class="muted">None this month. {{ A.m?.nextUp?.[0] ? `Closest: ${togoText(A.m.nextUp[0])}.` : "" }}</span>
          <span v-if="A.m">Level {{ A.m.level }} · {{ A.m.title }}</span></section>
        <section class="slide s5"><span class="eyebrow">For the planet</span><b class="huge">{{ st.co2 != null ? num(st.co2) : "–" }}<small> kg CO₂</small></b><span>saved against a {{ fuelType() }} car</span>
          <span v-if="st.petrolSaved != null" class="ok">and {{ money(st.petrolSaved) }} kept in your pocket</span></section>
      </div>
      <div class="dots"><i v-for="i in 5" :key="i" :class="{ on: i - 1 === idx }"></i></div>
      <ion-button class="btn" expand="block" @click="share"><ion-icon slot="start" :icon="shareOutline" />Share your {{ st.month }}</ion-button>
    </template>
  </div>
</template>
<script setup>
import { carPicture } from "../../lib/report.js";
import { fuelPrice, co2PerLitre, fuelType } from "../../lib/fuel.js";
import { ref, computed, onMounted } from "vue";
import { IonButton, IonIcon } from "@ionic/vue";
import { shareOutline } from "ionicons/icons";
import { S, settings, money, carName, dec, safeJson, toast } from "../../lib/store.js";
import { num, day, minutes } from "../../lib/format.js";
import { sessionCost } from "../../lib/extra.js";
import Medal from "../Medal.vue";
import { A, runAchievements } from "../../lib/achieveRun.js";
import { togoText } from "../../lib/achieve.js";

const off = S.modalArg ?? 1, deck = ref(null), idx = ref(0);
const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0); start.setMonth(start.getMonth() - off);
const end = new Date(start); end.setMonth(end.getMonth() + 1);
const key = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`;
const st = computed(() => {
  const o = A.o; if (!o) return null;
  const ds = o.days.filter((d) => d.date.startsWith(key)), ts = o.trips.filter((t) => String(t.start || t.date).slice(0, 7) === key);
  const km = ds.reduce((a, d) => a + (d.km || 0), 0), e = ds.reduce((a, d) => a + (d.electric > 3 ? d.electric * (d.km || 0) : 0), 0), cons = km && e ? e / km : null;
  const pk = new Date(start); pk.setMonth(pk.getMonth() - 1); const pkey = `${pk.getFullYear()}-${String(pk.getMonth() + 1).padStart(2, "0")}`;
  const pds = o.days.filter((d) => d.date.startsWith(pkey)), pkm = pds.reduce((a, d) => a + (d.km || 0), 0), pe = pds.reduce((a, d) => a + (d.electric > 3 ? d.electric * (d.km || 0) : 0), 0);
  const hs = (S.history?.data?.sessions || []).filter((x) => String(x.start).slice(0, 7) === key), kwh = hs.reduce((a, x) => a + (x.kwh || 0), 0);
  const cs = hs.map(sessionCost).filter((c) => c != null), cost = cs.length ? cs.reduce((a, c) => a + c, 0) : null;
  const best = ts.filter((t) => t.km >= 10 && t.electric > 5).sort((a, b) => a.electric - b.electric)[0], longest = ts.reduce((a, t) => ((t.km || 0) > (a?.km || 0) ? t : a), null);
  const route = (t) => t && ([t.from, t.to].filter(Boolean).join(" → ") || "A drive");
  const pl = dec(settings.petrolL100), pp = fuelPrice();
  const medals = (safeJson(localStorage.getItem("myskoda.medallog." + settings.vin)).list || []).filter((m) => m.at >= start.getTime() && m.at < end.getTime());
  return { month: start.toLocaleDateString(undefined, { month: "long" }), km, minutes: ds.reduce((a, d) => a + (d.minutes || 0), 0), trips: ts.length, daysDriven: ds.filter((d) => d.km > 0).length,
    cons, kwh, cost, vsPrev: cons && pkm && pe ? cons - pe / pkm : null, best: best && { ...best, route: route(best) }, longest: longest && { ...longest, route: route(longest) }, medals,
    co2: pl > 0 && km ? Math.max(0, (km * pl * co2PerLitre()) / 100 - kwh * 0.3) : null, petrolSaved: pl > 0 && pp > 0 && cost != null && km ? Math.max(0, (km * pl * pp) / 100 - cost) : null };
});
function onScroll() { const el = deck.value; if (el) idx.value = Math.round(el.scrollLeft / el.clientWidth); }
async function share() {
  const s = st.value, c = Object.assign(document.createElement("canvas"), { width: 1080, height: 1350 }), g = c.getContext("2d");
  const bg = g.createLinearGradient(0, 0, 1080, 1350); bg.addColorStop(0, "#0b1424"); bg.addColorStop(1, "#1d3a6e"); g.fillStyle = bg; g.fillRect(0, 0, 1080, 1350);
  g.textAlign = "left"; g.fillStyle = "#8fb3ff"; g.font = "600 44px -apple-system, system-ui, sans-serif"; g.fillText(`My ${s.month} with ${carName()}`, 90, 170);
  const line = (label, value, y) => { g.fillStyle = "#9fb0c8"; g.font = "500 40px -apple-system, system-ui, sans-serif"; g.fillText(label, 90, y); g.fillStyle = "#fff"; g.font = "700 96px -apple-system, system-ui, sans-serif"; g.fillText(value, 90, y + 100); };
  line("Driven", `${num(s.km)} km`, 320); line("Efficiency", s.cons ? `${num(s.cons, 1)} kWh/100` : "–", 560);
  line(s.co2 != null ? "CO₂ saved" : "Charged", s.co2 != null ? `${num(s.co2)} kg` : `${num(s.kwh)} kWh`, 800);
  // the car from the dashboard, top right (only when it's readable here, so the picture can still be shared)
  if (pic.value?.startsWith("data:")) { try { const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = pic.value; }); const w = 470, h = (im.height / im.width) * w; g.drawImage(im, 1080 - 60 - w, 250 - h / 2 + 40, w, h); } catch {} }
  if (A.m) { g.fillStyle = "#ffd760"; g.font = "600 44px -apple-system, system-ui, sans-serif"; g.fillText(`Level ${A.m.level} · ${A.m.title} · ${s.medals.length} new badge${s.medals.length === 1 ? "" : "s"}`, 90, 1080); }
  g.fillStyle = "#6f7f99"; g.font = "500 36px -apple-system, system-ui, sans-serif"; g.fillText("mySkoda", 90, 1260);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/png")), file = new File([blob], `my-${s.month}.png`, { type: "image/png" });
  try { if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }); else { const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: file.name }); a.click(); } }
  catch (e) { if (e?.name !== "AbortError") toast("Couldn't share", "bad"); }
}
const pic = ref(null);
onMounted(() => { if (!A.o) runAchievements(true); carPicture().then((d) => { pic.value = d; }); });
</script>
<style scoped>
.s1 .car { width: 78%; justify-self: center; margin: calc(-1 * var(--s3)) 0 var(--s2); filter: drop-shadow(0 12px 18px rgba(0,0,0,.35)); }
.deck { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; gap: var(--s3); scrollbar-width: none; }
.deck::-webkit-scrollbar { display: none; }
.slide { flex: 0 0 100%; scroll-snap-align: center; min-height: 400px; border-radius: 24px; padding: var(--s6) var(--s5); display: grid; align-content: center; gap: var(--s3); color: #fff; }
.s1 { background: linear-gradient(160deg, var(--c1), color-mix(in srgb, var(--c1) 30%, #050a18)); } .s2 { background: linear-gradient(160deg, var(--c2), color-mix(in srgb, var(--c2) 30%, #050a18)); } .s3 { background: linear-gradient(160deg, var(--c3), color-mix(in srgb, var(--c3) 30%, #050a18)); }
.s4 { background: linear-gradient(160deg, var(--c4), color-mix(in srgb, var(--c4) 30%, #050a18)); } .s5 { background: linear-gradient(160deg, var(--c5), color-mix(in srgb, var(--c5) 30%, #050a18)); }
.eyebrow { font-size: 13px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; opacity: .85; }
.huge { font-size: 64px; line-height: 1; letter-spacing: -.02em; } .huge small { font-size: 22px; opacity: .8; } .big { font-size: 28px; line-height: 1.15; }
.slide .muted { color: rgba(255, 255, 255, .7); } .slide .ok { color: color-mix(in srgb, var(--ok) 45%, #fff); } .slide .warn { color: color-mix(in srgb, var(--warn) 45%, #fff); }
.mrow { display: flex; flex-wrap: wrap; gap: var(--s3); } .mm { display: grid; justify-items: center; gap: 4px; width: 80px; } .mm small { font-size: 11px; text-align: center; }
.dots { display: flex; justify-content: center; gap: 6px; } .dots i { width: 7px; height: 7px; border-radius: 4px; background: var(--surface2); } .dots i.on { background: var(--accent); width: 18px; }
</style>
