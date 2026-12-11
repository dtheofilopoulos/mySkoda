<template>
  <div class="sheet">
    <div v-if="loading" class="skeleton"></div>
    <div v-if="loading" class="skeleton"></div>
    <template v-else-if="o">
      <!-- real range -->
      <div v-if="o.range" class="card hero">
        <div class="eyebrow">Your real range</div>
        <div class="big">{{ num(o.range.typical) }}<small> km</small></div>
        <div class="muted small">on a full battery, driving the way you drive ({{ num(o.range.cons, 1) }} kWh/100 km)</div>
        <div class="chips" style="margin-top:var(--s3)">
          <span v-if="o.range.cold" class="chip off">❄️ At 0 °C {{ num(o.range.cold) }} km</span>
          <span v-if="o.range.mild" class="chip ok">🌤 At {{ o.temp?.sweet != null ? Math.round(o.temp.sweet) : 20 }} °C {{ num(o.range.mild) }} km</span>
          <span v-if="o.range.hot" class="chip warn">☀️ At 32 °C {{ num(o.range.hot) }} km</span>
          <span v-if="o.range.bestTrip" class="chip acc">Best trip pace {{ num(o.range.bestTrip.range) }} km</span>
        </div>
      </div>

      <!-- headlines -->
      <ion-list v-if="lines.length" class="inset" lines="full">
        <ion-item v-for="(l, i) in lines" :key="i"><ion-icon slot="start" :icon="bulbOutline" color="warning" /><ion-label class="ion-text-wrap">{{ l }}</ion-label></ion-item>
      </ion-list>

      <!-- temperature -->
      <template v-if="o.temp">
        <div class="h">Temperature and consumption</div>
        <div class="card">
          <svg :viewBox="`0 0 ${W} ${H}`" class="chart" role="img" :aria-label="`Consumption against outside temperature, ${o.temp.pts.length} days`">
            <g class="grid">
              <line v-for="t in tTicks" :key="'x' + t" :x1="tx(t)" :x2="tx(t)" :y1="P" :y2="H - P2" />
              <line v-for="c in cTicks" :key="'y' + c" :x1="P2" :x2="W - P" :y1="cy(c)" :y2="cy(c)" />
            </g>
            <text v-for="t in tTicks" :key="'xl' + t" :x="tx(t)" :y="H - 6" class="lbl" text-anchor="middle">{{ t }}°</text>
            <text v-for="c in cTicks" :key="'yl' + c" :x="P2 - 6" :y="cy(c) + 4" class="lbl" text-anchor="end">{{ c }}</text>
            <circle v-for="p in o.temp.pts" :key="p.date" :cx="tx(p.x)" :cy="cy(p.y)" :r="2.5 + Math.min(4, p.km / 25)" class="dot" />
            <path :d="curve" class="fitline" />
            <g v-if="o.temp.sweet != null"><line :x1="tx(o.temp.sweet)" :x2="tx(o.temp.sweet)" :y1="P" :y2="H - P2" class="sweet" /><text :x="tx(o.temp.sweet)" :y="P + 10" class="lbl ok" text-anchor="middle">best</text></g>
          </svg>
          <p class="muted small cap">Each dot is a day you drove ({{ o.temp.pts.length }} days, bigger = more km), against that day's average temperature where the car is. kWh/100 km up, °C across.
            <template v-if="o.temp.per10 > 0"> 10 °C colder than {{ Math.round(o.temp.ref) }} °C adds about {{ num(o.temp.per10, 1) }} kWh/100 km.</template></p>
        </div>
      </template>

      <!-- speed -->
      <template v-if="o.speed">
        <div class="h">Speed sweet spot</div>
        <div class="card">
          <div class="hbars">
            <div v-for="b in o.speed.buckets" :key="b.label" class="hb">
              <span class="k">{{ b.label }}</span>
              <span class="bar"><i :style="{ width: (100 * (b.cons || 0)) / maxSpeedCons + '%' }" :class="{ best: b === o.speed.best }"></i></span>
              <span class="v">{{ b.cons ? num(b.cons, 1) : "–" }}</span>
            </div>
          </div>
          <p class="muted small cap">Average speed of a trip (km/h) against its consumption (kWh/100 km).<template v-if="o.speed.best"> You're most efficient at {{ o.speed.best.label }} km/h.</template></p>
        </div>
      </template>

      <!-- when -->
      <template v-if="o.when">
        <div class="h">When you drive</div>
        <div class="card">
          <div class="heat">
            <span></span><span v-for="b in blocks" :key="b" class="hl">{{ b }}</span>
            <template v-for="(row, d) in o.when.grid" :key="d">
              <span class="dl">{{ wd[d] }}</span>
              <i v-for="(v, h) in row" :key="h" :style="{ opacity: v ? 0.18 + (0.82 * v) / o.when.max : 0.06 }" :title="`${wd[d]} ${blocks[h]}: ${num(v)} km`"></i>
            </template>
          </div>
          <div class="chips" style="margin-top:var(--s3)">
            <span class="chip acc">Busiest: {{ wdLong[o.when.busiestDay] }}</span>
            <span class="chip off">Peak {{ hourTxt(o.when.peakHour) }}</span>
            <span class="chip off">Weekend {{ num(o.when.weekendPct) }} %</span>
            <span class="chip off">Rush hour {{ num(o.when.rushPct) }} %</span>
            <span v-if="o.when.nightPct >= 1" class="chip off">Night {{ num(o.when.nightPct) }} %</span>
          </div>
          <p class="muted small cap">Kilometres by day and time of day, from {{ o.when.n }} trips.</p>
        </div>
      </template>

      <!-- places -->
      <template v-if="o.routes?.length || o.places?.length">
        <div class="h">Your routes</div>
        <ion-list class="inset" lines="full">
          <ion-item v-for="(r, i) in o.routes" :key="'r' + i">
            <ion-icon slot="start" :icon="i === 0 ? homeOutline : swapHorizontalOutline" />
            <ion-label class="ion-text-wrap">{{ r.a }} ↔ {{ r.b }}<span class="sub">{{ r.n }} trips · {{ num(r.avgKm, 1) }} km{{ r.minutes ? ` · ${num(r.minutes)} min` : "" }}{{ r.cons ? ` · ${num(r.cons, 1)} kWh/100` : "" }}</span></ion-label>
            <span v-if="i === 0" slot="end" class="chip acc">Most driven</span>
          </ion-item>
          <ion-item v-for="p in o.places.filter((p) => !o.routes?.some((r) => r.a === p.name || r.b === p.name)).slice(0, 3)" :key="'p' + p.name">
            <ion-icon slot="start" :icon="locationOutline" /><ion-label class="ion-text-wrap">{{ p.name }}</ion-label><span slot="end" class="val">{{ p.n }}×</span>
          </ion-item>
        </ion-list>
      </template>

      <!-- trips -->
      <template v-if="o.shape || o.streak">
        <div class="h">Your trips</div>
        <div class="stats">
          <div v-if="o.shape" class="stat"><b>{{ num(o.shape.medianKm, 1) }}<small>km</small></b><span>typical trip</span></div>
          <div v-if="o.streak" class="stat"><b>{{ o.streak.best }}<small>days</small></b><span>longest streak</span></div>
          <div v-if="o.streak" class="stat"><b>{{ num(o.streak.pct) }}<small>%</small></b><span>of days driven</span></div>
        </div>
        <ion-list class="inset" lines="full" style="margin-top:var(--s3)">
          <ion-item v-if="o.shape?.shortPct != null"><ion-icon slot="start" :icon="footstepsOutline" /><ion-label class="ion-text-wrap">Short trips (under 5 km)<span v-if="o.shape.shortPenalty > 0" class="sub">Use {{ num(o.shape.shortPenalty) }} % more per km: warming up the cabin and battery</span></ion-label><span slot="end" class="val">{{ num(o.shape.shortPct) }} %</span></ion-item>
          <ion-item v-if="o.shape?.bestTrip"><ion-icon slot="start" :icon="leafOutline" /><ion-label class="ion-text-wrap">Most efficient trip<span class="sub">{{ tripLine(o.shape.bestTrip) }}</span></ion-label><span slot="end" class="val ok">{{ num(o.shape.bestTrip.electric, 1) }}<small class="u"> kWh/100</small></span></ion-item>
          <ion-item v-if="o.shape?.longest"><ion-icon slot="start" :icon="navigateOutline" /><ion-label class="ion-text-wrap">Longest trip<span class="sub">{{ tripLine(o.shape.longest) }}</span></ion-label><span slot="end" class="val">{{ num(o.shape.longest.km) }} km</span></ion-item>
          <ion-item v-if="o.shape?.batteryUsed"><ion-icon slot="start" :icon="batteryHalfOutline" /><ion-label>Battery per 100 km</ion-label><span slot="end" class="val">{{ num(o.shape.batteryUsed) }} %</span></ion-item>
          <ion-item v-if="o.streak?.bestRest >= 2"><ion-icon slot="start" :icon="bedOutline" /><ion-label>Longest the car stayed parked</ion-label><span slot="end" class="val">{{ o.streak.bestRest }} days</span></ion-item>
        </ion-list>
      </template>

      <!-- charging -->
      <template v-if="o.charging">
        <div class="h">How you charge</div>
        <div v-if="o.charging.nStart >= 2" class="card">
          <h3>Battery when you plug in</h3>
          <div class="bars short">
            <div v-for="b in o.charging.histo" :key="b.lo" class="b"><i :style="{ height: (100 * b.n) / maxHisto + '%' }"></i><span>{{ b.lo }}–{{ b.lo + 20 }}</span></div>
          </div>
          <p class="muted small cap">Average {{ num(o.charging.avgStart) }} % in, {{ o.charging.avgEnd != null ? num(o.charging.avgEnd) + " % out" : "" }}. A battery is happiest between about 20 and 80 %.</p>
        </div>
        <ion-list class="inset" lines="full">
          <ion-item v-if="o.charging.gap"><ion-icon slot="start" :icon="calendarOutline" /><ion-label>You charge every</ion-label><span slot="end" class="val">{{ o.charging.gap < 1.5 ? "day" : num(o.charging.gap, 1) + " days" }}</span></ion-item>
          <ion-item v-if="o.charging.perSession"><ion-icon slot="start" :icon="flashOutline" /><ion-label>Typical session</ion-label><span slot="end" class="val">{{ num(o.charging.perSession, 1) }} kWh</span></ion-item>
          <ion-item v-if="o.charging.dcPct != null"><ion-icon slot="start" :icon="rocketOutline" /><ion-label>Fast charging (DC)</ion-label><span slot="end" class="val">{{ num(o.charging.dcPct) }} % of kWh</span></ion-item>
          <ion-item v-if="o.charging.nightPct != null"><ion-icon slot="start" :icon="moonOutline" /><ion-label>Plugged in at night</ion-label><span slot="end" class="val">{{ num(o.charging.nightPct) }} %</span></ion-item>
          <ion-item v-if="o.charging.cycles"><ion-icon slot="start" :icon="syncOutline" /><ion-label class="ion-text-wrap">Full battery cycles<span class="sub">kWh charged ÷ battery size, this year. Batteries like this are built for well over 1,000</span></ion-label><span slot="end" class="val">{{ num(o.charging.cycles, 1) }}</span></ion-item>
          <ion-item v-if="o.charging.cheapest && o.charging.dearest && o.charging.cheapest !== o.charging.dearest"><ion-icon slot="start" :icon="cashOutline" /><ion-label class="ion-text-wrap">Cheapest and dearest kWh<span class="sub">{{ day(o.charging.cheapest.x.start) }} and {{ day(o.charging.dearest.x.start) }}</span></ion-label>
            <span slot="end" class="val">{{ money(o.charging.cheapest.c / o.charging.cheapest.x.kwh) }} – {{ money(o.charging.dearest.c / o.charging.dearest.x.kwh) }}</span></ion-item>
          <ion-item v-if="o.drain"><ion-icon slot="start" :icon="hourglassOutline" /><ion-label class="ion-text-wrap">Parked drain<span class="sub">Measured {{ o.drain.n }} times while the car stood still</span></ion-label><span slot="end" class="val">{{ o.drain.perDay < 0.1 ? "under 0.1" : num(o.drain.perDay, 1) }} %/day</span></ion-item>
        </ion-list>
      </template>

      <!-- pace -->
      <template v-if="o.pace">
        <div class="h">Your pace</div>
        <ion-list class="inset" lines="full">
          <ion-item><ion-icon slot="start" :icon="speedometerOutline" /><ion-label>Per year at this rate</ion-label><span slot="end" class="val">{{ num(Math.round(o.pace.perYear / 100) * 100) }} km</span></ion-item>
          <ion-item v-if="o.pace.next && o.pace.nextIn != null"><ion-icon slot="start" :icon="flagOutline" /><ion-label class="ion-text-wrap">{{ num(o.pace.next) }} km on the odometer<span class="sub">{{ num(o.pace.next - o.pace.odo) }} km to go</span></ion-label><span slot="end" class="val">{{ inDays(o.pace.nextIn) }}</span></ion-item>
          <ion-item v-if="o.pace.service"><ion-icon slot="start" :icon="constructOutline" /><ion-label class="ion-text-wrap">Next service<span class="sub">{{ o.pace.service.first === "km" ? `The ${num(o.pace.service.km)} km come first` : "The date comes first" }}</span></ion-label>
            <span slot="end" class="val">{{ inDays(o.pace.service.first === "km" ? o.pace.service.viaKm : o.pace.service.days) }}</span></ion-item>
        </ion-list>
      </template>

      <!-- money and planet -->
      <template v-if="o.money">
        <div class="h">Money and planet, last 12 months</div>
        <div class="stats">
          <div class="stat"><b>{{ o.money.kmPerEuro ? num(o.money.kmPerEuro) : "–" }}<small>km</small></b><span>per € of energy</span></div>
          <div class="stat"><b>{{ o.money.petrolKmPerEuro ? num(o.money.petrolKmPerEuro, 1) : "–" }}<small>km</small></b><span>per € of petrol</span></div>
          <div class="stat"><b>{{ o.money.co2 != null ? num(o.money.co2) : "–" }}<small>kg</small></b><span>CO₂ saved</span></div>
        </div>
        <div class="fun">
          <div><span>🌍</span><b>{{ num(o.money.earth, 1) }} %</b> of the way around the Earth</div>
          <div v-if="o.money.litres"><span>⛽️</span><b>{{ num(o.money.litres) }} litres</b> of petrol never burned</div>
          <div v-if="o.money.trees"><span>🌳</span>the CO₂ of <b>{{ num(o.money.trees, o.money.trees < 10 ? 1 : 0) }} trees</b> for a year</div>
          <div v-if="o.money.phones"><span>📱</span>enough energy for <b>{{ num(Math.round(o.money.phones / 100) * 100) }} phone charges</b></div>
          <div v-if="o.money.kettles"><span>🫖</span>or <b>{{ num(Math.round(o.money.kettles / 10) * 10) }} kettles</b> of tea</div>
        </div>
      </template>

      <!-- badges -->
      <div class="h">Achievements <span class="cnt">{{ o.badges.filter((b) => b.got).length }} of {{ o.badges.length }}</span></div>
      <div class="badges">
        <div v-for="b in o.badges" :key="b.id" class="badge" :class="{ got: b.got }">
          <span class="e">{{ b.icon }}</span><b>{{ b.title }}</b><small>{{ b.got ? "Earned" : b.how }}</small>
        </div>
      </div>

      <p class="muted small cap" style="margin-top:var(--s4)">
        Worked out on your phone from {{ o.extras ? "Škoda's trips and charging history for the last 12 months, the app's own logs" : "the app's own charging, parking and odometer logs" }} and past weather from Open-Meteo.
        <template v-if="!o.extras"> Switch on Extras in Settings for trips, routes, speeds and temperatures.</template>
        Battery {{ o.cap ? num(o.cap) + " kWh usable" : "size unknown: set it in Settings" }}.
      </p>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, onMounted } from "vue";
import { IonList, IonItem, IonLabel, IonIcon } from "@ionic/vue";
import { bulbOutline, homeOutline, swapHorizontalOutline, locationOutline, footstepsOutline, leafOutline, navigateOutline, batteryHalfOutline, bedOutline,
  calendarOutline, flashOutline, rocketOutline, moonOutline, syncOutline, cashOutline, hourglassOutline, speedometerOutline, flagOutline, constructOutline } from "ionicons/icons";
import { S, money } from "../../lib/store.js";
import { num, day } from "../../lib/format.js";
import { loadAll, flatten, pastTemps, compute, headlines } from "../../lib/insights.js";

const loading = ref(true), o = ref(null);
onMounted(async () => {
  try {
    const all = await loadAll();
    const { days } = flatten(all.months);
    const pos = S.data?.position;
    const temps = days.length ? await pastTemps(pos?.lat, pos?.lon, days[0].date) : {};
    o.value = { ...compute({ months: all.months, history: all.history, temps }), extras: all.extras };
  } finally { loading.value = false; }
});
const lines = computed(() => (o.value ? headlines(o.value) : []));

// temperature chart
const W = 340, H = 200, P = 10, P2 = 30;
const tr = computed(() => { const t = o.value?.temp; return t ? { x0: Math.floor(t.min / 5) * 5, x1: Math.ceil(t.max / 5) * 5 || 5, y0: Math.floor(t.yMin / 5) * 5, y1: Math.ceil(t.yMax / 5) * 5 } : null; });
const tx = (x) => P2 + ((x - tr.value.x0) / Math.max(1, tr.value.x1 - tr.value.x0)) * (W - P - P2);
const cy = (y) => H - P2 - ((y - tr.value.y0) / Math.max(1, tr.value.y1 - tr.value.y0)) * (H - P - P2);
const tTicks = computed(() => { const r = tr.value, out = []; if (!r) return out; const step = r.x1 - r.x0 > 25 ? 10 : 5; for (let t = r.x0; t <= r.x1; t += step) out.push(t); return out; });
const cTicks = computed(() => { const r = tr.value, out = []; if (!r) return out; for (let c = r.y0; c <= r.y1; c += 5) out.push(c); return out; });
const curve = computed(() => {
  const t = o.value?.temp; if (!t) return "";
  const m = t.model, pts = [];
  for (let i = 0; i <= 40; i++) { const x = t.min + ((t.max - t.min) * i) / 40, y = m[0] + m[1] * x + m[2] * x * x; pts.push(`${i ? "L" : "M"}${tx(x).toFixed(1)},${cy(Math.max(tr.value.y0, Math.min(tr.value.y1, y))).toFixed(1)}`); }
  return pts.join("");
});

const maxSpeedCons = computed(() => Math.max(1, ...(o.value?.speed?.buckets || []).map((b) => b.cons || 0)));
const maxHisto = computed(() => Math.max(1, ...(o.value?.charging?.histo || []).map((b) => b.n)));
const wd = ["M", "T", "W", "T", "F", "S", "S"];
const wdLong = [...Array(7).keys()].map((i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "long" }));
const blocks = ["0", "3", "6", "9", "12", "15", "18", "21"];
const hourTxt = (h) => new Date(2024, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });
const inDays = (d) => (d == null ? "–" : d <= 0 ? "now" : d < 45 ? `in ${d} days` : new Date(Date.now() + d * 864e5).toLocaleDateString(undefined, { month: "short", year: "numeric" }));
const tripLine = (t) => [t.start ? day(t.start) : t.date, [t.from, t.to].filter(Boolean).join(" → "), t.km ? num(t.km, 1) + " km" : null].filter(Boolean).join(" · ");
</script>

<style scoped>
.hero { text-align: center; padding: var(--s5) var(--s4); }
.eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.big { font-size: 56px; font-weight: 700; letter-spacing: -.03em; line-height: 1.05; margin: var(--s1) 0; background: var(--grad); -webkit-background-clip: text; background-clip: text; color: transparent; }
.big small { font-size: 22px; }
.hero .chips { justify-content: center; }
.card h3 { margin: 0 0 var(--s2); font-size: 15px; }
.cap { margin: var(--s2) 0 0; }
.chart { width: 100%; height: auto; display: block; }
.chart .grid line { stroke: var(--border); stroke-width: 1; }
.chart .lbl { font-size: 10px; fill: var(--muted); }
.chart .lbl.ok { fill: var(--ok); font-weight: 700; }
.chart .dot { fill: var(--accent); fill-opacity: .55; }
.chart .fitline { fill: none; stroke: var(--warn); stroke-width: 2.5; stroke-linecap: round; }
.chart .sweet { stroke: var(--ok); stroke-dasharray: 3 3; }
.hbars { display: grid; gap: 6px; }
.hb { display: grid; grid-template-columns: 58px 1fr 40px; align-items: center; gap: var(--s2); font-size: 13px; }
.hb .k { color: var(--muted); font-variant-numeric: tabular-nums; }
.hb .v { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
.hb .bar { height: 14px; background: var(--surface2); border-radius: 7px; overflow: hidden; }
.hb .bar i { display: block; height: 100%; border-radius: 7px; background: linear-gradient(90deg, var(--accent), var(--warn)); }
.hb .bar i.best { background: linear-gradient(90deg, var(--ok), #3fd0ff); }
.heat { display: grid; grid-template-columns: 18px repeat(8, 1fr); gap: 3px; }
.heat i { aspect-ratio: 1.6; border-radius: 4px; background: var(--accent); }
.heat .hl, .heat .dl { font-size: 10px; color: var(--muted); text-align: center; }
.heat .dl { align-self: center; }
.bars.short { height: 90px; }
.bars.short .b span { font-size: 10px; }
.fun { display: grid; gap: var(--s2); margin-top: var(--s3); padding: var(--s3) var(--s4); border-radius: var(--r); background: var(--surface); box-shadow: var(--shadow); font-size: 14px; }
.fun span { display: inline-block; width: 26px; }
.badges { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s2); }
.badge { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 2px; padding: var(--s3) var(--s2); border-radius: var(--r-sm); background: var(--surface); opacity: .55; }
.badge .e { font-size: 28px; filter: grayscale(1); }
.badge b { font-size: 12px; line-height: 1.2; }
.badge small { font-size: 10px; color: var(--muted); line-height: 1.25; }
.badge.got { opacity: 1; box-shadow: inset 0 0 0 1.5px var(--ok); }
.badge.got .e { filter: none; }
.badge.got small { color: var(--ok); font-weight: 600; }
.u { font-size: 11px; font-weight: 500; color: var(--muted); }
.cnt { margin-left: var(--s2); text-transform: none; letter-spacing: 0; color: var(--ok); }
</style>
