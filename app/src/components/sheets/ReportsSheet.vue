<template>
  <div class="sheet">
    <ion-segment :value="view" @ionChange="(e) => (view = e.detail.value)">
      <ion-segment-button value="month"><ion-label>Month</ion-label></ion-segment-button>
      <ion-segment-button value="year"><ion-label>Last 12 months</ion-label></ion-segment-button>
    </ion-segment>

    <!-- one month -->
    <template v-if="view === 'month'">
      <div class="pager">
        <ion-button fill="clear" @click="off = Math.min(11, off + 1)" :disabled="off >= 11" aria-label="Earlier"><ion-icon slot="icon-only" :icon="chevronBack" /></ion-button>
        <b class="grow center">{{ monthName(off) }}</b>
        <ion-button fill="clear" @click="off = Math.max(0, off - 1)" :disabled="off === 0" aria-label="Later"><ion-icon slot="icon-only" :icon="chevronForward" /></ion-button>
      </div>
      <div v-if="loading && !cur" class="skeleton"></div>
      <template v-else>
        <div class="stats">
          <div class="stat"><b>{{ cur.km == null ? "–" : num(cur.km) }}</b><span>km</span></div>
          <div class="stat"><b>{{ num(cur.kwh) }}<small>kWh</small></b><span>charged</span></div>
          <div class="stat"><b>{{ cur.cost == null ? "–" : money(cur.cost) }}</b><span>energy cost</span></div>
        </div>
        <div v-if="cmp.length" class="card cmp">
          <div class="cmp-h"><span></span><span>vs {{ prevName }}</span><span>vs {{ lastYearName }}</span></div>
          <div v-for="r in cmp" :key="r.l" class="cmp-r"><span>{{ r.l }}</span>
            <span v-for="(d, i) in [r.d1, r.d2]" :key="i" :class="d == null ? 'muted' : (r.good(d) ? 'ok' : 'bad')">{{ d == null ? "–" : `${d > 0 ? "▲" : d < 0 ? "▼" : "="} ${Math.abs(d) < 0.05 ? "same" : r.f(Math.abs(d))}` }}</span></div>
        </div>
        <div v-if="budget && cur.cost != null" class="card budget">
          <div class="row"><b>{{ money(cur.cost) }}</b><span class="muted">of your {{ money(budget) }} budget</span><span class="chip" :class="cur.cost > budget ? 'bad' : cur.cost > budget * 0.8 ? 'warn' : ''">{{ num((100 * cur.cost) / budget) }} %</span></div>
          <div class="track"><i :style="{ width: Math.min(100, (100 * cur.cost) / budget) + '%' }" :class="{ over: cur.cost > budget }"></i></div>
          <p v-if="off === 0 && pace" class="muted small" style="margin:0">At this pace, about {{ money(pace) }} by the end of the month.</p>
        </div>
        <ion-list class="inset" lines="full">
          <ion-item v-if="cur.cons"><ion-icon slot="start" :icon="speedometerOutline" /><ion-label>Consumption</ion-label><span slot="end" class="val">{{ num(cur.cons, 1) }} kWh/100 km</span></ion-item>
          <ion-item v-if="cur.per100 != null"><ion-icon slot="start" :icon="cashOutline" /><ion-label>Cost per 100 km</ion-label><span slot="end" class="val">{{ money(cur.per100) }}</span></ion-item>
          <ion-item v-if="cur.minutes"><ion-icon slot="start" :icon="timeOutline" /><ion-label>Driving time</ion-label><span slot="end" class="val">{{ minutes(cur.minutes) }}</span></ion-item>
          <ion-item><ion-icon slot="start" :icon="flashOutline" /><ion-label>Charging sessions</ion-label><span slot="end" class="val">{{ cur.sessions }}{{ cur.dcShare ? ` · ${num(cur.dcShare)} % fast` : "" }}</span></ion-item>
          <ion-item v-if="cur.petrol != null"><ion-icon slot="start" :icon="walletOutline" /><ion-label class="ion-text-wrap">{{ cur.petrol >= (cur.cost || 0) ? "Saved vs " + fuelType() : "Cost more than " + fuelType() }}<span class="sub">A {{ fuelType() }} car would have cost {{ money(cur.petrol) }}</span></ion-label><span slot="end" class="val" :class="cur.petrol >= (cur.cost || 0) ? 'ok' : 'warn'">{{ cur.petrol >= (cur.cost || 0) ? money(cur.petrol - (cur.cost || 0)) : money((cur.cost || 0) - cur.petrol) }}</span></ion-item>
          <ion-item v-if="cur.co2"><ion-icon slot="start" :icon="leafOutline" /><ion-label>CO₂ saved</ion-label><span slot="end" class="val ok">≈{{ num(cur.co2) }} kg</span></ion-item>
        </ion-list>
        <template v-if="spend?.list.length">
          <div class="h">Where your charging money went</div>
          <ion-list class="inset" lines="full">
            <ion-item v-for="g in spend.list" :key="g.id">
              <ion-icon slot="start" :icon="g.id === 'home' ? homeOutline : g.id === 'unknown' || g.id === 'fast' ? helpCircleOutline : flashOutline" :color="g.id === 'unknown' || g.id === 'fast' ? 'medium' : undefined" />
              <ion-label class="ion-text-wrap">{{ g.label }}<span class="sub">{{ g.n }} session{{ g.n === 1 ? "" : "s" }} · {{ num(g.kwh) }} kWh{{ g.perKwh != null ? ` · ${money(g.perKwh)}/kWh${g.priced ? "" : " (your price)"}` : "" }}</span></ion-label>
              <span slot="end" class="val">{{ g.cost != null ? money(g.cost) : "–" }}</span>
            </ion-item>
          </ion-list>
          <p class="muted small" style="margin:0 var(--s1)">{{ spend.placed < spend.total ? `${spend.total - spend.placed} of ${spend.total} sessions have no place: the bridge notes where the car charges only while notifications are on. ` : "" }}Public prices come from Greece's charger registry, as the operators declare them; home and unknown places use your prices from Settings.</p>
        </template>
        <ion-button v-if="off >= 1 && X()" class="btn soft" expand="block" @click="openModal('story', off)"><ion-icon slot="start" :icon="bookOutline" />{{ monthName(off) }} as a story</ion-button>
        <ion-button v-if="homeSessions.length" class="btn soft" expand="block" @click="expenseReport"><ion-icon slot="start" :icon="documentTextOutline" />Home charging statement (PDF)</ion-button>
        <p v-if="!X()" class="muted small" style="margin:0 var(--s1)">Distances come from the app's own odometer log and charging from charges it saw. Switch on Extras in Settings for Škoda's full trip and charging history.</p>
      </template>
    </template>

    <!-- the year -->
    <template v-else>
      <div v-if="loading" class="skeleton"></div>
      <template v-else>
        <div class="stats">
          <div class="stat"><b>{{ num(year.km) }}</b><span>km</span></div>
          <div class="stat"><b>{{ num(year.kwh) }}<small>kWh</small></b><span>charged</span></div>
          <div class="stat"><b>{{ year.cost ? money(year.cost) : "–" }}</b><span>energy cost</span></div>
        </div>
        <div class="card">
          <h3>Kilometres per month</h3>
          <div class="bars">
            <div v-for="m in months" :key="m.key" class="b" :title="`${m.label}: ${num(m.km)} km`">
              <i :style="{ height: (100 * (m.km || 0)) / maxKm + '%' }" :class="{ top: m.key === year.busiest?.key }"></i><span>{{ m.label.slice(0, 1) }}</span>
            </div>
          </div>
        </div>
        <div v-if="months.some((m) => m.cons)" class="card">
          <h3>Consumption <small>kWh/100 km</small></h3>
          <div class="bars">
            <div v-for="m in months" :key="m.key" class="b" :title="`${m.label}: ${m.cons ? num(m.cons, 1) : '–'} kWh/100 km`">
              <i class="eff" :style="{ height: m.cons ? (100 * m.cons) / maxCons + '%' : '0' }"></i><span>{{ m.label.slice(0, 1) }}</span>
            </div>
          </div>
          <p v-if="year.winter && year.summer" class="muted small" style="margin:0">Winter {{ num(year.winter, 1) }} vs summer {{ num(year.summer, 1) }} kWh/100 km: heating the cabin and a cold battery cost range.</p>
        </div>
        <div class="h">Highlights</div>
        <ion-list class="inset" lines="full">
          <ion-item v-if="year.busiest"><ion-icon slot="start" :icon="trophyOutline" /><ion-label>Busiest month</ion-label><span slot="end" class="val">{{ year.busiest.label }} · {{ num(year.busiest.km) }} km</span></ion-item>
          <ion-item v-if="year.longest"><ion-icon slot="start" :icon="navigateOutline" /><ion-label class="ion-text-wrap">Longest trip<span class="sub">{{ year.longest.where }}</span></ion-label><span slot="end" class="val">{{ num(year.longest.km) }} km</span></ion-item>
          <ion-item><ion-icon slot="start" :icon="flashOutline" /><ion-label>Charging sessions</ion-label><span slot="end" class="val">{{ year.sessions }}{{ year.dcShare ? ` · ${num(year.dcShare)} % fast` : "" }}</span></ion-item>
          <ion-item v-if="year.petrol != null"><ion-icon slot="start" :icon="walletOutline" /><ion-label>{{ year.petrol >= (year.cost || 0) ? "Saved vs " + fuelType() : "Cost more than " + fuelType() }}</ion-label><span slot="end" class="val" :class="year.petrol >= (year.cost || 0) ? 'ok' : 'warn'">{{ year.petrol >= (year.cost || 0) ? money(year.petrol - (year.cost || 0)) : money((year.cost || 0) - year.petrol) }}</span></ion-item>
          <ion-item v-if="year.co2"><ion-icon slot="start" :icon="leafOutline" /><ion-label>CO₂ saved</ion-label><span slot="end" class="val ok">≈{{ num(year.co2) }} kg</span></ion-item>
        </ion-list>
      </template>
    </template>

    <div class="h">Compared with a {{ fuelType() }} car</div>
    <ion-list class="inset" lines="full">
      <ion-item>
        <ion-label>The other car runs on</ion-label>
        <ion-segment slot="end" class="seg2" :value="fuelType()" @ionChange="setFuel($event.detail.value)">
          <ion-segment-button value="petrol"><ion-label>Petrol</ion-label></ion-segment-button>
          <ion-segment-button value="diesel"><ion-label>Diesel</ion-label></ion-segment-button>
        </ion-segment>
      </ion-item>
      <ion-item>
        <ion-label class="ion-text-wrap">This week's price where the car is<span class="sub">{{ liveText }}</span></ion-label>
        <ion-toggle slot="end" :checked="settings.fuelAuto !== false" @ionChange="settings.fuelAuto = $event.detail.checked; save()" aria-label="Use this week's price where the car is" />
      </ion-item>
      <ion-item v-if="!fuelNow().live"><ion-input v-model="settings.petrolPrice" type="text" inputmode="decimal" :label="`${fuelType() === 'diesel' ? 'Diesel' : 'Petrol'} price per litre`" label-placement="stacked" @ionChange="save" /></ion-item>
      <ion-item><ion-input v-model="settings.petrolL100" type="text" inputmode="decimal" :label="`The ${fuelType()} car's litres per 100 km`" label-placement="stacked" @ionChange="save" /></ion-item>
    </ion-list>
    <p class="muted small" style="margin:0 var(--s1)">CO₂ counts {{ fuelType() === "diesel" ? "2.68 kg per litre of diesel" : "2.31 kg per litre of petrol" }} and 0.3 kg per kWh of electricity (a European grid average). Charging costs use your prices in Settings.</p>
  </div>
</template>
<script setup>
import { fuelPrice, co2PerLitre, fuelNow, fuelType, countryName, F, loadFuel } from "../../lib/fuel.js";
import { computed, ref, onMounted, watch } from "vue";
import { IonSegment, IonSegmentButton, IonLabel, IonButton, IonIcon, IonList, IonItem, IonInput, IonToggle } from "@ionic/vue";
import { chevronBack, chevronForward, speedometerOutline, cashOutline, timeOutline, flashOutline, walletOutline, leafOutline, trophyOutline, navigateOutline, documentTextOutline, bookOutline, homeOutline, helpCircleOutline } from "ionicons/icons";
import { S, api, settings, save, X, money, safeJson, chargeSessions, batteryKwh, dec, price, carName, carPlate, openModal } from "../../lib/store.js";
import { sessionCost, shareFile } from "../../lib/extra.js";
import { spendBy } from "../../lib/spend.js";
import { num, minutes } from "../../lib/format.js";
import { loadTripMonths } from "../../lib/insights.js";

const view = ref("month"), off = ref(0), loading = ref(true), hist = ref([]), trips = ref({});
const monthStart = (o) => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() - o); return d; };
const keyOf = (o) => { const d = monthStart(o); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const monthName = (o) => monthStart(o).toLocaleDateString(undefined, { month: "long", year: "numeric" });

// Škoda's trips per month (extras), cached on the phone: past months don't change
async function loadTrips() { trips.value = await loadTripMonths(); }
onMounted(async () => {
  try {
    if (X()) {
      const h = S.history?.months >= 13 ? S.history.data : await api.history(settings.vin, 13);
      if (!(S.history?.months >= 13)) S.history = { key: `${settings.vin}|13`, months: 13, data: h };
      hist.value = h.sessions || [];
      await loadTrips();
    } else {
      // without extras: the app's own charging log, sized with the battery capacity
      const cap = batteryKwh();
      hist.value = chargeSessions().filter((s) => s.end && s.socEnd > s.soc0 && cap).map((s) => ({
        start: new Date(s.start).toISOString(), minutes: Math.round((s.end - s.start) / 60000), type: s.type || "AC", kwh: ((s.socEnd - s.soc0) * cap.kwh) / 100 }));
    }
  } finally { loading.value = false; }
});

// kilometres per month from the app's odometer log (used when Škoda has no trip data)
function odoKm(o) {
  const log = safeJson(localStorage.getItem("myskoda.odo." + settings.vin)).log || [];
  const a = monthStart(o).getTime(), b = monthStart(o - 1).getTime();
  const inside = log.filter((e) => e.t >= a && e.t < b), before = [...log].reverse().find((e) => e.t < a);
  if (!inside.length) return null;
  return Math.max(0, inside[inside.length - 1].km - (before || inside[0]).km);
}
function monthData(o) {
  const k = keyOf(o), t = trips.value[k];
  const ss = hist.value.filter((x) => String(x.start).slice(0, 7) === k || keyOfDate(x.start) === k);
  const kwh = ss.reduce((a, x) => a + (x.kwh || 0), 0), dcK = ss.filter((x) => x.type === "DC").reduce((a, x) => a + (x.kwh || 0), 0);
  const costs = ss.map(sessionCost), cost = costs.some((c) => c != null) ? costs.reduce((a, c) => a + (c || 0), 0) : null;
  const tKm = t ? Math.max(Number(t.totalKm) || 0, (t.days || []).reduce((a, d) => a + (Number(d.km) || 0), 0)) : 0;
  const km = tKm || odoKm(o);
  const cons = t?.avgElectric > 3 ? t.avgElectric : km && kwh ? (100 * kwh) / km : null;
  const pp = fuelPrice(), pl = dec(settings.petrolL100);
  const petrol = km && pp > 0 && pl > 0 ? (km * pl * pp) / 100 : null;
  const co2 = km && pl > 0 ? (km * pl * co2PerLitre()) / 100 - kwh * 0.3 : null;
  const longest = (t?.tripList || []).reduce((a, x) => ((x.km || 0) > (a?.km || 0) ? x : a), null);
  return { key: k, label: monthStart(o).toLocaleDateString(undefined, { month: "short" }), km, kwh, cost, sessions: ss.length, dcShare: kwh ? (100 * dcK) / kwh : 0,
    cons, per100: cost != null && km ? (100 * cost) / km : null, petrol, co2: co2 != null ? Math.max(0, co2) : null, minutes: t?.totalMinutes || null, longest, month: monthStart(o).getMonth() };
}
const keyOfDate = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
// spending by network for the month on screen
const spend = ref(null);
watch([off, hist], async () => {
  const k = keyOf(off.value), ss = hist.value.filter((x) => String(x.start).slice(0, 7) === k || keyOfDate(x.start) === k);
  spend.value = ss.length ? await spendBy(ss).catch(() => null) : null;
}, { immediate: true });
// the fuel car to compare with: petrol or diesel, at this week's price where the car is (EU countries) or your own
loadFuel();
const liveText = computed(() => {
  const f = fuelNow();
  if (settings.fuelAuto === false) return "Off: your own price below";
  if (f.live) return `${money(f.price)} a litre in ${countryName(f.country)} · EU Weekly Oil Bulletin${f.date ? ", " + new Date(f.date).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""}`;
  return F.country && F.table ? `No EU figure for ${countryName(F.country)}: your own price below` : "Not available yet: your own price below";
});
function setFuel(v) {
  const was = fuelType(); settings.fuelType = v;
  // a typical figure for the other kind of car, unless you've set your own
  if (v !== was && String(settings.petrolL100) === (was === "diesel" ? "5.5" : "6.5")) settings.petrolL100 = v === "diesel" ? "5.5" : "6.5";
  save();
}
const cur = computed(() => {
  if (loading.value) return null;
  const m = monthData(off.value), sp = spend.value;
  // with the real price of each charger where it's known
  if (sp?.list.some((g) => g.cost != null)) { m.cost = sp.list.reduce((a, g) => a + (g.cost || 0), 0); m.per100 = m.km ? (100 * m.cost) / m.km : null; }
  return m;
});
// home charging statement: the month's AC sessions at your home price (with the night rate where it applies)
const homeSessions = computed(() => { if (loading.value) return []; const k = keyOf(off.value); return hist.value.filter((x) => (x.type || "AC") !== "DC" && (String(x.start).slice(0, 7) === k || keyOfDate(x.start) === k) && x.kwh > 0).sort((a, b) => String(a.start).localeCompare(String(b.start))); });
function expenseReport() {
  const esc = (v) => String(v ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const rows = homeSessions.value.map((x) => { const c = sessionCost(x); return { d: new Date(x.start), kwh: x.kwh, c, unit: c != null ? c / x.kwh : null }; });
  const kwh = rows.reduce((a, r) => a + r.kwh, 0), eur = rows.every((r) => r.c != null) ? rows.reduce((a, r) => a + r.c, 0) : null;
  const f2 = (v) => (v == null ? "" : v.toFixed(2)), f3 = (v) => (v == null ? "" : v.toFixed(3));
  const tariff = [price("AC") ? `Day ${f3(price("AC"))} ${settings.currency || "EUR"}/kWh` : null, dec(settings.nightPrice) > 0 ? `night ${f3(dec(settings.nightPrice))} (${settings.nightStart}–${settings.nightEnd})` : null].filter(Boolean).join(", ");
  const html = `<!DOCTYPE html><meta charset="utf-8"><title>Home charging ${esc(monthName(off.value))}</title><style>body{font:13px -apple-system,system-ui,sans-serif;margin:28px;color:#111}h1{font-size:19px;margin:0 0 4px}p{color:#444;margin:0 0 4px}table{border-collapse:collapse;width:100%;margin-top:16px}th,td{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left}th{font-size:11px;text-transform:uppercase;color:#666}td.n,th.n{text-align:right}tfoot td{font-weight:700;border-top:2px solid #111}.sig{margin-top:40px;display:flex;gap:60px}.sig div{border-top:1px solid #999;padding-top:4px;width:200px;color:#666}</style>
<h1>Home charging statement · ${esc(monthName(off.value))}</h1><p>${esc(carName())}${carPlate() ? " · " + esc(carPlate()) : ""}${settings.vin ? " · VIN " + esc(settings.vin) : ""}</p><p>Tariff: ${esc(tariff || "not set")}</p>
<table><thead><tr><th>Date</th><th>Start</th><th class="n">kWh</th><th class="n">Price/kWh</th><th class="n">Cost</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r.d.toLocaleDateString()}</td><td>${r.d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</td><td class="n">${r.kwh.toFixed(1)}</td><td class="n">${f3(r.unit)}</td><td class="n">${f2(r.c)}</td></tr>`).join("")}</tbody>
<tfoot><tr><td colspan="2">Total, ${rows.length} sessions</td><td class="n">${kwh.toFixed(1)}</td><td></td><td class="n">${eur != null ? f2(eur) + " " + esc(settings.currency || "EUR") : ""}</td></tr></tfoot></table>
<p style="margin-top:16px;color:#666">kWh per session as recorded by Škoda for AC charging. Costs use the tariff above.</p><div class="sig"><div>Date</div><div>Signature</div></div><script>onload=()=>print()<\/script>`;
  const w = window.open("", "_blank");
  if (w) { w.document.write(html); w.document.close(); } else shareFile(`home-charging-${keyOf(off.value)}.html`, html, "text/html");
}
// this month against the one before and the same month last year
const prevName = computed(() => monthStart(off.value + 1).toLocaleDateString(undefined, { month: "short" }));
const lastYearName = computed(() => monthStart(off.value + 12).toLocaleDateString(undefined, { month: "short", year: "2-digit" }));
const cmp = computed(() => {
  if (!cur.value) return [];
  const a = cur.value, b = off.value < 12 ? monthData(off.value + 1) : null, c = monthData(off.value + 12);
  const diff = (f, x) => (x && f(a) != null && f(x) != null && f(x) !== 0 ? f(a) - f(x) : null);
  const pct = (f, x) => { const d = diff(f, x); return d == null ? null : (100 * d) / f(x); };
  return [
    { l: "Distance", d1: pct((m) => m.km || null, b), d2: pct((m) => m.km || null, c), f: (v) => `${num(v)} %`, good: () => true },
    { l: "kWh/100 km", d1: diff((m) => m.cons, b), d2: diff((m) => m.cons, c), f: (v) => num(v, 1), good: (d) => d <= 0 },
    { l: "Cost/100 km", d1: diff((m) => m.per100, b), d2: diff((m) => m.per100, c), f: (v) => money(v), good: (d) => d <= 0 },
  ].filter((r) => r.d1 != null || r.d2 != null);
});
const budget = computed(() => dec(settings.monthBudget) || null);
const pace = computed(() => { if (!cur.value?.cost) return null; const d = new Date(), days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return (cur.value.cost / d.getDate()) * days; });
const months = computed(() => [...Array(12).keys()].reverse().map(monthData));
const maxKm = computed(() => Math.max(1, ...months.value.map((m) => m.km || 0)));
const maxCons = computed(() => Math.max(1, ...months.value.map((m) => m.cons || 0)));
const year = computed(() => {
  const ms = months.value, sum = (f) => ms.reduce((a, m) => a + (m[f] || 0), 0);
  const kwh = sum("kwh"), dcK = ms.reduce((a, m) => a + (m.kwh * m.dcShare) / 100, 0);
  const busiest = ms.reduce((a, m) => ((m.km || 0) > (a?.km || 0) ? m : a), null);
  const longestM = ms.filter((m) => m.longest).reduce((a, m) => ((m.longest.km || 0) > (a?.longest.km || 0) ? m : a), null);
  const avg = (sel) => { const xs = ms.filter((m) => sel(m.month) && m.cons); return xs.length ? xs.reduce((a, m) => a + m.cons, 0) / xs.length : null; };
  const anyPetrol = ms.some((m) => m.petrol != null), anyCost = ms.some((m) => m.cost != null);
  return { km: sum("km"), kwh, cost: anyCost ? sum("cost") : null, sessions: sum("sessions"), dcShare: kwh ? (100 * dcK) / kwh : 0,
    busiest: busiest?.km ? busiest : null, petrol: anyPetrol ? sum("petrol") : null, co2: ms.some((m) => m.co2 != null) ? sum("co2") : null,
    longest: longestM ? { km: longestM.longest.km, where: [longestM.longest.from, longestM.longest.to].filter(Boolean).join(" → ") || longestM.label } : null,
    winter: avg((m) => m === 11 || m <= 1), summer: avg((m) => m >= 5 && m <= 7) };
});
</script>
<style scoped>
.pager { display: flex; align-items: center; }
.grow { flex: 1; }
.val.ok { color: var(--ok); font-weight: 600; }
.bars .b i.top { background: var(--grad-ok); }
.bars .b i.eff { background: linear-gradient(180deg, var(--warn), var(--accent)); }
.cmp { display: grid; gap: 6px; font-size: 14px; }
.cmp-h, .cmp-r { display: grid; grid-template-columns: 1.2fr 1fr 1fr; gap: var(--s2); }
.cmp-h { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .05em; }
.cmp .ok { color: var(--ok); } .cmp .bad { color: var(--warn); }
.budget { display: grid; gap: var(--s2); }
.budget .row { display: flex; align-items: center; gap: var(--s2); }
.budget .row .chip { margin-left: auto; }
.track { height: 10px; background: var(--surface2); border-radius: 5px; overflow: hidden; }
.track i { display: block; height: 100%; background: var(--grad); border-radius: 5px; }
.track i.over { background: var(--bad); }
</style>
