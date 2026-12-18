<template>
  <div v-if="!c" class="card empty"><ion-icon :icon="flashOutline" /><div>Charging data isn't available for this car.</div><div class="small">{{ S.data.errors?.charging }}</div></div>
  <template v-else>
    <div class="card center" :class="[lvl, { charging }]">
      <h3>Battery <small>{{ c.updated ? ago(c.updated) : "" }}</small></h3>
      <div class="ring lvc">
        <svg viewBox="0 0 200 200">
          <circle class="track" cx="100" cy="100" r="88" />
          <circle class="bar" cx="100" cy="100" r="88" :stroke-dasharray="C" :stroke-dashoffset="C * (1 - soc / 100)" />
          <line v-if="c.targetPct && c.targetPct < 100" class="lim" :x1="100 + 80 * Math.cos(ang)" :y1="100 + 80 * Math.sin(ang)" :x2="100 + 96 * Math.cos(ang)" :y2="100 + 96 * Math.sin(ang)" />
        </svg>
        <div class="inner"><b>{{ num(soc) }} %</b><span>{{ num(c.rangeKm ?? S.data.range?.totalKm) }} km</span></div>
      </div>
      <span class="state" :class="{ on: charging }"><ion-icon :icon="flashOutline" />{{ nice(c.state || "Unknown") }}{{ charging && c.powerKw ? ` · ${num(c.powerKw, 1)} kW` : "" }}</span>
      <div v-if="liveChips.length" class="chips c" style="margin-top:var(--s3)"><span v-for="t in liveChips" :key="t" class="chip off">{{ t }}</span></div>
      <p v-if="c.errorReason && c.errorReason !== 'OFF'" class="notice" style="margin-top:var(--s3)">{{ nice(c.errorReason) }}</p>
      <div style="margin-top:var(--s4)">
        <ion-button v-if="charging" class="btn" expand="block" color="danger" @click="act('charge_stop', {}, 'Stop charging')" :disabled="!!busy('charging')">{{ busy("charging") ? "Sending…" : "Stop charging" }}</ion-button>
        <ion-button v-else class="btn" expand="block" color="success" @click="act('charge_start', {}, 'Start charging')" :disabled="!!busy('charging') || !plugged">{{ busy("charging") ? "Sending…" : plugged ? "Start charging" : "Plug in to charge" }}</ion-button>
      </div>
    </div>

    <div class="h">Charge limit</div>
    <div class="card">
      <ion-segment :key="'l' + S.rev" :value="String(c.targetPct)" @ionChange="(e) => setLimit(Number(e.detail.value))" :disabled="!!busy('charge_limit')">
        <ion-segment-button v-for="l in [50, 60, 70, 80, 90, 100]" :key="l" :value="String(l)"><ion-label>{{ l }}</ion-label></ion-segment-button>
      </ion-segment>
      <p class="muted small" style="margin:var(--s3) 0 0">80 % is best for everyday driving. Go higher before a long trip.</p>
    </div>
    <ion-list v-if="tripMode.v.until || (nt && c.targetPct && c.targetPct < nt.limit)" class="inset" lines="full" style="margin-top:calc(-1 * var(--s2))">
      <ion-item v-if="tripMode.v.until">
        <ion-icon slot="start" :icon="rocketOutline" />
        <ion-label class="ion-text-wrap">{{ tripMode.v.limit && tripMode.v.limit < 100 ? `${tripMode.v.limit} % for the next trip` : "Full charge for the next trip" }}<span class="sub">{{ tripMode.v.limit || 100 }} % until {{ whenShort(tripMode.v.until) }}, then back to {{ tripMode.v.revertTo }} %</span></ion-label>
        <ion-button slot="end" class="soft" size="small" @click="cancelTripMode(true)">Cancel</ion-button>
      </ion-item>
      <ion-item v-else-if="nt && c.targetPct && c.targetPct < nt.limit" button :detail="false" @click="fullForTrip">
        <ion-icon slot="start" :icon="rocketOutline" />
        <ion-label class="ion-text-wrap">{{ nt.limit < 100 ? `${nt.limit} % for ${nt.name}` : "Full charge for the next trip" }}<span class="sub">{{ nt.limit }} % until {{ whenShort(nt.until) }}{{ nt.limit < 100 ? ", what the trip needs" : "" }}, then back to {{ c.targetPct }} %</span></ion-label>
      </ion-item>
    </ion-list>

    <template v-if="(c.modes || []).length > 1 && op('setChargeMode')">
      <div class="h">When to charge</div>
      <ion-list class="inset" lines="full">
        <ion-item v-for="m in c.modes" :key="m" button :detail="false" @click="c.mode !== m && act('charge_mode', { mode: m }, `Charge: ${MODE_LABEL[m] || nice(m)}`)">
          <ion-label>{{ MODE_LABEL[m] || nice(m) }}</ion-label>
          <ion-icon v-if="c.mode === m" slot="end" :icon="checkmark" color="primary" />
        </ion-item>
      </ion-list>
    </template>

    <LiveCharge v-if="charging" />



    <div class="h">Charging settings in the car</div>
    <ion-list class="inset" lines="full">
      <ion-item v-if="c.batteryCare != null">
        <ion-icon slot="start" :icon="leafOutline" /><ion-label>Battery care<span v-if="c.careTargetPct" class="sub">Holds at {{ c.careTargetPct }} %</span></ion-label>
        <Toggle v-if="X()" slot="end" :on="c.batteryCare === 'ACTIVATED'" group="battery_care" label="Battery care" @change="(v) => act('battery_care', { enabled: v }, `Battery care ${v ? 'on' : 'off'}`)" />
        <span v-else slot="end" class="chip" :class="{ off: c.batteryCare !== 'ACTIVATED' }">{{ c.batteryCare === "ACTIVATED" ? "On" : "Off" }}</span>
      </ion-item>
      <ion-item v-if="amps" lines="full" class="col">
        <ion-icon slot="start" :icon="speedometerOutline" />
        <ion-label>AC current</ion-label>
      </ion-item>
      <div v-if="amps" class="seg-in" role="listitem">
        <ion-segment :key="'a' + S.rev" :value="String(c.maxAmpere)" @ionChange="(e) => act('charge_current', { ampere: Number(e.detail.value) }, `AC current ${e.detail.value} A`)">
          <ion-segment-button v-for="a in [5, 10, 13, 32]" :key="a" :value="String(a)"><ion-label>{{ a }} A</ion-label></ion-segment-button>
        </ion-segment>
      </div>
      <ion-item v-else-if="c.maxCurrent != null">
        <ion-icon slot="start" :icon="speedometerOutline" /><ion-label>Reduced AC current</ion-label>
        <Toggle slot="end" :on="c.maxCurrent === 'REDUCED'" group="reduced_current" label="Reduced AC current" @change="(v) => act('reduced_current', { enabled: v }, `Reduced current ${v ? 'on' : 'off'}`)" />
      </ion-item>
      <ion-item v-if="c.autoUnlockPlug != null">
        <ion-icon slot="start" :icon="unlinkOutline" /><ion-label>Release cable when charged</ion-label>
        <Toggle v-if="X()" slot="end" :on="c.autoUnlockPlug !== 'OFF'" group="auto_unlock_plug" label="Release cable when charged" @change="(v) => act('auto_unlock_plug', { enabled: v }, `Cable release ${v ? 'on' : 'off'}`)" />
        <span v-else slot="end" class="chip" :class="{ off: c.autoUnlockPlug === 'OFF' }">{{ c.autoUnlockPlug !== "OFF" ? "On" : "Off" }}</span>
      </ion-item>
      <ion-item v-if="c.plug"><ion-icon slot="start" :icon="batteryChargingOutline" /><ion-label>Cable</ion-label>
        <span slot="end" class="chip" :class="{ off: c.plug !== 'CONNECTED' }">{{ c.plug === "CONNECTED" ? "Plugged in" : "Unplugged" }}{{ c.plugLock ? (c.plugLock === "LOCKED" ? " · locked" : " · released") : "" }}</span></ion-item>
      <ion-item><ion-icon slot="start" :icon="flashOutline" /><ion-label>Charger type</ion-label>
        <span slot="end" class="chip" :class="c.type === 'DC' ? 'warn' : c.type && c.type !== 'OFF' ? '' : 'off'">{{ c.type && c.type !== "OFF" ? c.type : "None" }}</span></ion-item>
      <ion-item v-if="c.atSavedLocation != null"><ion-icon slot="start" :icon="locationOutline" /><ion-label>At a saved charging location</ion-label>
        <span slot="end" class="chip" :class="{ off: !c.atSavedLocation }">{{ c.atSavedLocation ? S.data.profiles?.currentName || "Yes" : "No" }}</span></ion-item>
    </ion-list>

    <template v-if="insights.length">
      <div class="h">Charging insights</div>
      <ion-list class="inset" lines="full">
        <ion-item v-for="r in insights" :key="r.l" class="ins"><ion-icon slot="start" :icon="r.icon" /><ion-label>{{ r.l }}</ion-label><span class="val">{{ r.v }}</span></ion-item>
        <ion-item v-if="!pr" button detail @click="openModal('settings')"><ion-icon slot="start" :icon="pricetagOutline" /><ion-label color="primary">Add your price per kWh</ion-label></ion-item>
      </ion-list>
    </template>
  </template>
</template>

<script setup>
import LiveCharge from "./LiveCharge.vue";
import { computed } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonButton, IonSegment, IonSegmentButton } from "@ionic/vue";
import { flashOutline, leafOutline, speedometerOutline, unlinkOutline, batteryChargingOutline, locationOutline, pricetagOutline, checkmark, timeOutline, navigateOutline, trendingUpOutline, batteryFullOutline, rocketOutline } from "ionicons/icons";
import Toggle from "../Toggle.vue";
import { S, act, busy, X, op, ago, openModal, batteryKwh, price, money, chargeSessions, settings, dec } from "../../lib/store.js";
import { sessionCost, hasNightTariff, tripMode, startTripMode, cancelTripMode, nextDeparture } from "../../lib/extra.js";
import { nextTripCharge } from "../../lib/plans.js";
import { num, nice, hhmmOf, minutes, when, MODE_LABEL, socLevel } from "../../lib/format.js";

const c = computed(() => S.data?.charging);
const soc = computed(() => c.value?.socPct ?? 0);
const charging = computed(() => c.value?.state === "CHARGING");
const plugged = computed(() => charging.value || c.value?.plug === "CONNECTED" || S.data?.climate?.plug === "CONNECTED" || ["READY_FOR_CHARGING", "CONSERVING"].includes(c.value?.state));
const lvl = computed(() => socLevel(soc.value));
const C = 2 * Math.PI * 88;
const ang = computed(() => (2 * Math.PI * (c.value?.targetPct || 0)) / 100);
const amps = computed(() => op("setChargingCurrent")?.params?.includes("maxChargingCurrentAmpere"));
const pr = computed(() => price(c.value?.type === "DC" ? "DC" : "AC") ?? (hasNightTariff() ? dec(settings.nightPrice) : null));
const whenShort = (t) => new Date(t).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
// a saved trip coming up decides how much (only what it needs); otherwise full for your usual departure
const nt = computed(() => { S.tick; S.rev; return nextTripCharge(nextDeparture().at); });
function fullForTrip() { startTripMode(nt.value.until, nt.value.limit, nt.value.name); }
const liveChips = computed(() => {
  const x = c.value; if (!charging.value) return [];
  return [x.fullAt ? `${num(x.targetPct)} % at ${hhmmOf(x.fullAt)}` : null, x.minutesToFull != null ? `${minutes(x.minutesToFull)} left` : null, x.rateKmh ? `+${num(x.rateKmh)} km/h` : null].filter(Boolean);
});
function setLimit(l) { if (l && l !== c.value.targetPct) act("charge_limit", { limit: l }, `Charge limit ${l} %`); }

const sCost = (sess, cap, added) => (cap && added > 0 ? sessionCost({ kwh: (cap.kwh * added) / 100, type: sess.type || c.value.type,
  start: new Date(sess.start).toISOString(), minutes: Math.max(1, Math.round(((sess.end || Date.now()) - sess.start) / 60000)) }) : null);
/** Everything we can work out about the current or last charge (Škoda only reports the moment). */
const cap1 = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const insights = computed(() => {
  const x = c.value, target = x.targetPct, cap = batteryKwh(), p = pr.value, out = [];
  const kmPerPct = soc.value ? (x.rangeKm ?? S.data.range?.totalKm) / soc.value : null;
  const toLimitPct = target != null && x.socPct != null ? Math.max(0, target - x.socPct) : null;
  const toLimitKwh = cap && toLimitPct != null ? (cap.kwh * toLimitPct) / 100 : null;
  const ss = chargeSessions(), sess = ss[ss.length - 1];
  const recent = sess && (charging.value || (sess.end && Date.now() - sess.end < 12 * 3600e3));
  const added = recent && sess.soc0 != null ? (charging.value ? x.socPct : sess.socEnd ?? x.socPct) - sess.soc0 : null;
  const kws = recent ? sess.samples.map((s) => s.kw).filter((k) => k > 0) : [];
  const avg = kws.length ? kws.reduce((a, b) => a + b, 0) / kws.length : null, peak = kws.length ? Math.max(...kws) : null;
  if (recent && added > 0 && !charging.value) out.push({ icon: flashOutline, l: charging.value ? "This session" : "Last session",
    v: `+${num(added)} %${cap ? ` · ≈${num((cap.kwh * added) / 100, 1)} kWh` : ""}${sCost(sess, cap, added) != null ? ` · ≈${money(sCost(sess, cap, added))}` : ""}` });
  if (recent && !charging.value) out.push({ icon: timeOutline, l: charging.value ? "Tracked since" : "Charged",
    v: `${cap1(when(new Date(sess.start).toISOString()))}${!charging.value && sess.end ? ` – ${hhmmOf(new Date(sess.end).toISOString())}` : ""}` });
  if (avg) out.push({ icon: trendingUpOutline, l: "Average power", v: `${num(avg, 1)} kW${peak > avg + 0.5 ? ` · peak ${num(peak, 1)} kW` : ""}` });
  if (toLimitPct) out.push({ icon: leafOutline, l: `To ${target} %`, v: [`+${num(toLimitPct)} %`, toLimitKwh ? `≈${num(toLimitKwh, 1)} kWh` : null, p && toLimitKwh ? `≈${money(toLimitKwh * p)}` : null].filter(Boolean).join(" · ") });
  if (kmPerPct && target) out.push({ icon: navigateOutline, l: `Range at ${target} %`, v: `≈${num(kmPerPct * target)} km` });
  if (kmPerPct) out.push({ icon: navigateOutline, l: "Range per 1 %", v: `${num(kmPerPct, 1)} km` });
  if (cap) out.push({ icon: batteryFullOutline, l: "Usable battery", v: `${cap.est ? "≈" : ""}${num(cap.kwh)} kWh` });
  return out;
});
</script>
<style scoped>
.seg-in { padding: 0 var(--s4) var(--s3); background: var(--surface); border-bottom: 1px solid var(--line); }
ion-item.col { --border-width: 0; --inner-border-width: 0; }
.state ion-icon { font-size: 15px; }
.ins ion-label { flex: 0 0 auto; margin-inline-end: var(--s3); white-space: nowrap; }
.ins .val { flex: 0 1 auto; margin-left: auto; max-width: 64%; white-space: normal; text-align: right; line-height: 1.35; padding: var(--s2) 0; }
</style>
