<template>
  <div class="card">
    <div class="pager">
      <span class="muted small">Last</span>
      <ion-segment :value="String(months)" @ionChange="(e) => { months = Number(e.detail.value); showAll = false; load(); }">
        <ion-segment-button v-for="m in [3, 6, 12]" :key="m" :value="String(m)"><ion-label>{{ m }} months</ion-label></ion-segment-button>
      </ion-segment>
    </div>
    <div v-if="loading" class="skeleton" style="margin-top:var(--s4)"></div>
    <div v-else-if="err" class="empty"><ion-icon :icon="warningOutline" /><div>{{ err }}</div>
      <ion-button class="btn soft" size="small" style="margin-top:var(--s3)" @click="load(true)">Try again</ion-button></div>
    <div v-else-if="!ss.length" class="empty"><Illus name="charger" /><div>No charging sessions in this period.</div></div>
    <template v-else>
      <div class="stats" style="margin-top:var(--s4)">
        <div class="stat"><b>{{ num(tot) }}<small>kWh</small></b><span>charged</span></div>
        <div class="stat"><b>{{ ss.length }}</b><span>sessions</span></div>
        <div class="stat"><b>{{ num(tot ? (100 * dc) / tot : 0) }}<small>%</small></b><span>fast (DC)</span></div>
      </div>
      <div class="chips" style="margin-top:var(--s3)">
        <span class="chip off">{{ num(tot / ss.length, 1) }} kWh per session</span>
        <span v-if="avgKw('AC')" class="chip off">AC avg {{ num(avgKw("AC"), 1) }} kW</span>
        <span v-if="avgKw('DC')" class="chip warn">DC avg {{ num(avgKw("DC")) }} kW</span>
        <span v-if="biggest" class="chip off">Biggest {{ num(biggest.kwh, 1) }} kWh</span>
        <span v-if="cap" class="chip off">≈{{ num((100 * tot) / cap.kwh) }} % of a full battery</span>
        <span v-if="cost" class="chip">≈{{ money(cost) }} total</span>
        <button v-else class="chip acc" @click="openModal('settings')">Add your price per kWh</button>
        <span v-if="cost && hasNightTariff()" class="chip off">Night rate applied</span>
      </div>
      <div class="bars">
        <div v-for="m in hist.months" :key="m.month" class="b" :title="`${m.month}: ${num(m.kwh, 1)} kWh in ${m.sessions} sessions`">
          <i :style="{ height: (100 * m.kwh) / maxM + '%' }"><i class="dc" :style="{ height: m.kwh ? (100 * m.dc) / m.kwh + '%' : 0 }"></i></i>
          <span>{{ new Date(m.month + "-15").toLocaleDateString(undefined, { month: "short" }) }}</span>
        </div>
      </div>
      <div class="legend small muted"><span><i class="sw"></i>AC</span><span><i class="sw dc"></i>DC</span></div>
    </template>
  </div>
  <template v-if="ss.length && !loading">
    <div class="h">Sessions</div>
    <ion-list class="inset" lines="full">
      <ion-item v-for="x in list" :key="x.start">
        <ion-label>{{ fmt(x.start) }}<span class="sub">{{ [x.socStart != null && x.socEnd != null ? `${num(x.socStart)} → ${num(x.socEnd)} %` : null, minutes(x.minutes), kwOf(x) ? `avg ${num(kwOf(x), 1)} kW` : null, costOf(x) ? `≈${money(costOf(x))}` : null].filter(Boolean).join(" · ") }}</span></ion-label>
        <span slot="end" class="end"><span class="chip" :class="x.type === 'DC' ? 'warn' : ''">{{ x.type || "?" }}</span><b>{{ num(x.kwh, 1) }} kWh</b></span>
      </ion-item>
    </ion-list>
    <div class="btnrow">
      <ion-button v-if="ss.length > 8" class="btn soft" @click="showAll = !showAll">{{ showAll ? "Show fewer" : `Show all ${ss.length}` }}</ion-button>
      <ion-button class="btn soft" @click="pdf"><ion-icon slot="start" :icon="documentTextOutline" />History as PDF</ion-button>
    </div>
  </template>
  <div class="h">Battery health</div>
  <div class="card">
    <template v-if="health">
      <div class="hrow">
        <div><b class="big" :class="health.pct >= 90 ? 'ok' : health.pct >= 80 ? 'warn' : 'bad'">{{ num(health.pct) }} %</b><span class="muted small">≈{{ num(health.kwh, 1) }} of {{ num(health.rated) }} kWh usable</span></div>
        <span class="chip off">{{ health.n }} charge{{ health.n > 1 ? "s" : "" }} measured</span>
      </div>
      <svg v-if="caps.length > 1" class="spark" viewBox="0 0 300 60" preserveAspectRatio="none">
        <polyline :points="caps.map((e, i) => `${(i / (caps.length - 1)) * 300},${55 - ((e.kwh - capMin) / Math.max(1, capMax - capMin)) * 50}`).join(' ')" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke" />
      </svg>
      <p class="muted small" style="margin:var(--s2) 0 0">An estimate from charges of 20 % or more. It settles as more charges are measured; small swings are normal.</p>
    </template>
    <div v-else class="empty" style="padding:var(--s4)"><ion-icon :icon="pulseOutline" /><div>Not enough data yet.</div>
      <div class="small">Charges of 30 % or more in your history, or that the app sees start and end, are compared with Škoda's kWh to estimate your battery's real capacity.</div></div>
  </div>
</template>

<script setup>
import Illus from "../Illus.vue";
import { computed, ref, onMounted, watch } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonButton, IonSegment, IonSegmentButton } from "@ionic/vue";
import { warningOutline, flashOutline, documentTextOutline, pulseOutline } from "ionicons/icons";
import { S, api, settings, price, money, batteryKwh, openModal } from "../../lib/store.js";
import { sessionCost, hasNightTariff, capacityEstimates, batteryHealth } from "../../lib/extra.js";
import { num, minutes } from "../../lib/format.js";
import { openReport } from "../../lib/report.js";

const months = ref(S.history?.months || 6), showAll = ref(false), loading = ref(false), err = ref("");
async function load(again = false) {
  const key = `${settings.vin}|${months.value}`;
  if (S.history?.key === key && !again) return;
  loading.value = true; err.value = "";
  try { S.history = { key, months: months.value, data: await api.history(settings.vin, months.value) }; }
  catch (e) { err.value = e.message; }
  finally { loading.value = false; }
}
onMounted(load);
// battery health: Škoda's kWh per session matched with the charge levels this app logged
const caps = ref([]);
watch(() => S.history?.data, (d) => { caps.value = capacityEstimates(d?.sessions || []); }, { immediate: true });
const health = computed(() => batteryHealth(caps.value));
const capMax = computed(() => Math.max(...caps.value.map((e) => e.kwh), 1));
const capMin = computed(() => Math.min(...caps.value.map((e) => e.kwh), capMax.value));
const hist = computed(() => S.history?.data || { sessions: [], months: [] });
const ss = computed(() => hist.value.sessions || []);
const tot = computed(() => ss.value.reduce((a, x) => a + (x.kwh || 0), 0));
const dc = computed(() => ss.value.filter((x) => x.type === "DC").reduce((a, x) => a + (x.kwh || 0), 0));
// average power over the time it was really charging (Škoda's newer data has it), else over the whole session
const chargeMin = (x) => x.activeMinutes || x.minutes;
const kwOf = (x) => (x.kwh && chargeMin(x) ? x.kwh / (chargeMin(x) / 60) : null);
function avgKw(t) { const xs = ss.value.filter((x) => x.type === t && kwOf(x)); const k = xs.reduce((a, x) => a + x.kwh, 0), h = xs.reduce((a, x) => a + chargeMin(x) / 60, 0); return h ? k / h : null; }
const costOf = (x) => sessionCost(x);
const cost = computed(() => ss.value.reduce((a, x) => a + (costOf(x) || 0), 0));
const biggest = computed(() => ss.value.reduce((a, x) => ((x.kwh || 0) > (a?.kwh || 0) ? x : a), null));
const cap = computed(() => batteryKwh());
const maxM = computed(() => Math.max(1, ...(hist.value.months || []).map((m) => m.kwh)));
const list = computed(() => (showAll.value ? ss.value : ss.value.slice(0, 8)));
const fmt = (iso) => `${new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · ${new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
function pdf() {
  const xs = ss.value, kwh = xs.reduce((a, x) => a + (x.kwh || 0), 0), costs = xs.map(costOf).filter((c) => c != null);
  const d = (iso) => new Date(iso), dates = xs.map((x) => d(x.start)).sort((a, b) => a - b);
  const f = (x) => x.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const period = dates.length ? `${f(dates[0])} – ${f(dates[dates.length - 1])}` : "";
  const ac = xs.filter((x) => x.type !== "DC").reduce((a, x) => a + (x.kwh || 0), 0);
  openReport({ title: "Charging history", period, file: `Charging history ${new Date().toISOString().slice(0, 10)}.html`,
    stats: [["Sessions", num(xs.length)], ["Energy", `${num(kwh, 1)} kWh`], ["AC", `${num(ac, 1)} kWh`], ["DC", `${num(kwh - ac, 1)} kWh`], ...(costs.length ? [["Cost", money(costs.reduce((a, c) => a + c, 0))]] : [])],
    head: [["Date"], ["Start"], ["Type"], ["kWh", 1], ["Battery", 1], ["Time", 1], ["Average kW", 1], ["Cost", 1]],
    rows: xs.map((x) => [d(x.start).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }), d(x.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), x.type || "AC",
      num(x.kwh || 0, 1), x.socStart != null && x.socEnd != null ? `${x.socStart} → ${x.socEnd} %` : "–", chargeMin(x) ? minutes(chargeMin(x)) : "–", kwOf(x) ? num(kwOf(x), 1) : "–", costOf(x) != null ? money(costOf(x)) : "–"]),
    foot: ["Total", "", "", num(kwh, 1), "", "", "", costs.length ? money(costs.reduce((a, c) => a + c, 0)) : ""],
    source: "Sessions as recorded by Škoda. Costs use your prices per kWh." });
}
</script>
<style scoped>
.hrow { display: flex; align-items: center; justify-content: space-between; gap: var(--s2); }
.hrow > div { display: grid; }
.big { font-size: 34px; font-weight: 700; letter-spacing: -.02em; }
.big.ok { color: var(--ok); } .big.warn { color: var(--warn); } .big.bad { color: var(--bad); }
.spark { width: 100%; height: 60px; margin-top: var(--s3); }
.end { display: inline-flex; align-items: center; gap: var(--s2); }
.end b { font-size: 15px; }
.pager ion-segment-button { min-width: 0; }
</style>
