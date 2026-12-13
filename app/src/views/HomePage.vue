<template>
  <ion-page data-tab="home">
    <AppHeader />
    <ion-content :scroll-events="true">
      <Refresher />
      <div class="wrap" v-if="d">
        <InstallHint />
        <section class="hero" :class="[lvl, { charging }]">
          <div class="hero-top">
            <button class="pill" :class="cs.k" @click="toast(cs.why)">{{ cs.t }}</button>
            <span class="fresh small" :class="fresh.k">{{ fresh.t }}</span>
            <button v-if="canSpeak" class="speak" @click="speak" :aria-label="speaking ? 'Stop reading' : 'Read the car\'s status aloud'"><ion-icon :icon="speaking ? stopCircleOutline : volumeHighOutline" /></button>
          </div>
          <div class="hero-img">
            <img v-if="photo" :src="photo" alt="" @load="keepPhoto" @error="photoFailed" />
            <Illus v-else name="car" />
          </div>
          <div class="hero-nums">
            <button class="pct tap" @click="router.push('/charging')" v-longpress="battMenu" :aria-label="`Battery ${num(pct)} percent, open Charging`">{{ num(pct) }}<small>%</small></button>
            <button class="rng tap" @click="router.push('/location')" :aria-label="`${num(range)} kilometres of range, see how far you can go`"><b>{{ num(range) }}</b><span>km {{ ev ? "range" : "" }}</span></button>
          </div>
          <button class="tap batt-tap" @click="router.push('/charging')" v-longpress="battMenu" :aria-label="`Battery ${num(pct)} percent${target ? `, limit ${target} percent` : ''}, open Charging`">
            <div class="batt">
              <i :style="{ width: Math.max(2, Math.min(100, pct || 0)) + '%' }"></i>
              <em v-if="target && target < 100" :style="{ left: target + '%' }" title="Charge limit"></em>
            </div>
            <div class="hero-sub">{{ heroSub }}</div>
          </button>
        </section>

        <button class="checks" :class="{ attn: attention }" @click="openModal('details')" aria-label="Car details">
          <span class="checks-h">
            <ion-icon :icon="attention ? warningOutline : checkmarkCircle" />
            {{ attention ? `${attention} thing${attention > 1 ? "s" : ""} to check` : "All good" }}
            <span class="more">Details<ion-icon :icon="chevronForward" /></span>
          </span>
          <span class="chips">
            <span v-for="c in checks.filter((c) => !c.quiet || attention)" :key="c.t" class="chip" :class="c.k === 'ok' ? '' : c.k === 'info' ? 'off' : c.k">{{ c.t }}</span>
          </span>
        </button>

        <p v-if="notice" class="notice">{{ notice.text }}<template v-if="notice.settings"> <button class="linkish" @click="openModal('settings')">Settings</button>.</template></p>

        <!-- on the way: the next charging stop of the trip you're on, with the charge you'd get there with now -->
        <div v-if="underway" class="card underway" :class="{ warn: underway.warn }">
          <div class="uw-head"><ion-icon :icon="navigateOutline" /><b>{{ underway.t.name }}</b><small>{{ num(underway.leftKm) }} km to go</small>
            <button class="mute" :aria-label="speakOn ? 'Mute spoken tips' : 'Speak tips'" @click="setSpeak(!speakOn)"><ion-icon :icon="speakOn ? volumeHighOutline : volumeMuteOutline" /></button></div>
          <div class="uw-line">{{ underway.next ? `Next stop: ${underway.next.name}, about ${num(underway.km)} km` : `About ${num(underway.km)} km to ${underway.t.name}` }}<span class="chip" :class="underway.warn ? 'bad' : underway.arrive < 25 ? 'warn' : ''">≈{{ underway.arrive }} % there</span></div>
          <div v-if="underway.next && underway.km <= 60" class="uw-tip">Set {{ underway.next.name }} as the destination in the car's own navigation now: the Elroq warms the battery on the way, so it fast-charges quicker.</div>
          <div v-if="underway.warn" class="uw-warn">At this rate you'd get there below {{ underway.floor }} %. Charge sooner:
            <ion-button size="small" class="btn" router-link="/location">Chargers near the car</ion-button></div>
          <div class="uw-btns"><ion-button v-if="underway.next" size="small" class="btn soft" :href="mapsUrl(underway.next)" target="_blank">Directions to the stop</ion-button>
            <ion-button size="small" class="btn soft" :href="mapsUrl({ lat: underway.t.lat, lon: underway.t.lon }, underway.t.stops?.filter((x) => underway.t.stops.indexOf(x) >= underway.t.stops.indexOf(underway.next)) || null)" target="_blank">Rest of the route</ion-button></div>
          <small class="muted">From where the car last reported, {{ ago(S.data?.position?.updated || S.data?.updated) }}.</small>
        </div>
        <button v-if="trip && !ready && !frost" class="card nexttrip" @click="openModal('plan', trip.t.id)">
          <span class="nt-head"><ion-icon :icon="calendarOutline" /><b>{{ trip.t.name }}</b><small>{{ whenText(trip.t.when) }}</small></span>
          <span class="nt-line">
            <span class="muted">{{ num(trip.t.km * (trip.t.round ? 2 : 1)) }} km{{ trip.t.round ? " return" : "" }}{{ trip.p ? ` · needs ${trip.p.tooFar ? "more than a full battery" : trip.p.needPct + " %"} · now ${num(trip.p.soc)} %` : "" }}</span>
            <span class="chip" :class="trip.s.cls">{{ trip.s.text }}</span>
          </span>
        </button>
        <ion-button v-if="trip && !ready && !frost && trip.p && !trip.p.enough && !trip.p.tooFar && S.data?.charging?.targetPct < trip.p.target" class="btn" expand="block" size="small"
          @click="act('charge_limit', { limit: trip.p.target }, `Charge limit ${trip.p.target} %`)">Set charge limit to {{ trip.p.target }} % for {{ trip.t.name }}</ion-button>

        <div v-if="frost && !ready" class="notice frost">
          <span><ion-icon :icon="snowOutline" class="inl" /> {{ frost.c != null ? `${num(frost.c, 0)} °C` : "Frost" }}{{ frost.frost ? ", frost likely," : "" }} at your {{ frost.time }} departure{{ frost.tomorrow ? " tomorrow" : "" }}, and climate is off for that timer.</span>
          <ion-button size="small" class="btn" @click="act('departure_timer', { id: frost.id, climatisation: true, enabled: true }, `Climate on the ${frost.time} timer`)">Warm the cabin for it</ion-button>
        </div>

        <button v-if="storyDue && !ready && !frost" class="card storyb" @click="openStory">
          <span class="ic-badge"><ion-icon :icon="bookOutline" /></span><span class="grow"><b>Your {{ storyMonth }} story</b><span class="muted small">Kilometres, best trip, badges and more. Swipe through.</span></span><span class="muted">›</span>
        </button>
        <div v-if="anniv && !ready && !frost && !trip" class="card anniv">
          <span class="ic-badge"><ion-icon :icon="giftOutline" /></span><div><b>{{ anniv.title }}</b><span class="muted small">{{ anniv.sub }}</span></div>
        </div>

        <button v-if="leave" class="card leave" @click="leaveNow">
          <span class="ic-badge"><ion-icon :icon="navigateOutline" /></span>
          <span class="grow"><b>Leave now</b><span class="muted small">{{ leave.text }}</span></span><ion-icon :icon="chevronForward" class="muted" />
        </button>

        <div v-if="ready" class="card ready">
          <h3><ion-icon :icon="alarmOutline" />Ready to leave? <small>{{ ready.label }}</small></h3>
          <div class="chips">
            <span v-for="c in ready.checks" :key="c.t" class="chip" :class="c.k">{{ c.t }}</span>
          </div>
          <p v-if="ready.wx" class="wx"><ion-icon :icon="ready.wx.sky === 'rain' ? rainyOutline : ready.wx.sky === 'snow' ? snowOutline : ready.wx.sky === 'clear' ? sunnyOutline : cloudOutline" />
            {{ num(ready.wx.c, 0) }} °C at departure{{ ready.wx.rain >= 40 ? ` · ${ready.wx.rain} % chance of rain` : "" }}{{ ready.wx.frost ? " · frost likely" : "" }}</p>
          <ion-button v-if="ready.wx?.advice && !climateOn && cl" class="btn" expand="block" size="small" @click="act('ac_start', { temperature: Number(temp) }, `Climate at ${deg(temp)}`)">
            {{ ready.wx.advice === "warm" ? "Warm" : "Cool" }} the cabin now
          </ion-button>
        </div>

        <div v-if="ctls.length || extraBtns" class="ctl">
          <ion-list class="inset" lines="full">
            <ion-item v-for="c in ctls" :key="c.name">
              <span class="ctl-badge" :class="c.tone" slot="start"><ion-icon :icon="c.icon" /></span>
              <ion-label><span class="ctl-title">{{ c.label }}</span><span class="sub">{{ busy(c.group) ? (busy(c.group) === "sending" ? "Sending…" : "Waiting for the car…") : c.sub }}</span></ion-label>
              <Toggle slot="end" :on="c.on" :group="c.group" :label="c.label" :disabled="c.disabled" @change="c.change" />
            </ion-item>
          </ion-list>
          <div v-if="extraBtns" class="ctl-extra">
            <template v-if="has('HONK_AND_FLASH')">
              <ion-button class="btn soft" @click="act('honk_flash', {}, 'Honk & flash')" :disabled="!!busy('honk_flash')"><ion-icon slot="start" :icon="megaphoneOutline" />Honk</ion-button>
              <ion-button class="btn soft" @click="act('flash', {}, 'Flash')" :disabled="!!busy('flash')"><ion-icon slot="start" :icon="bulbOutline" />Flash</ion-button>
            </template>
            <ion-button v-if="X()" class="btn soft" @click="act('wakeup', {}, 'Wake car')" :disabled="!!busy('wakeup')"><ion-icon slot="start" :icon="alarmOutline" />Wake</ion-button>
          </div>
        </div>

        <!-- set once for smarter trip plans: shown until done (or put off for a month) -->
        <div v-if="setup.left.length" class="card setup">
          <div class="su-head"><b>Make trip plans yours</b><small>{{ setup.done }} of {{ setup.all }} set</small></div>
          <button v-for="x in setup.left" :key="x.k" class="su-row" @click="openModal('settings')"><ion-icon :icon="x.icon" /><span>{{ x.t }}<small>{{ x.s }}</small></span><ion-icon :icon="chevronForward" class="chev" /></button>
          <button class="linkish small" @click="laterSetup">Not now</button>
        </div>
        <div v-if="sceneList.length" class="h">Quick actions</div>
        <div v-if="sceneList.length" class="scenes">
          <button v-for="sc in sceneList" :key="sc.id" class="scene" :disabled="!!sceneBusy" @click="go(sc)">
            <span class="sc-ic ic-badge"><ion-icon :icon="sc.icon" /></span><b>{{ sceneBusy === sc.id ? "Sending…" : sc.label }}</b><small>{{ sc.sub }}</small>
          </button>
        </div>

        <!-- the rest as grouped lists: the car now, then your driving. Each row: what it is, the number that matters, one line of detail -->
        <template v-for="g in groups" :key="g.h">
          <div class="h">{{ g.h }}</div>
          <ion-list class="inset more" lines="full">
            <ion-item v-for="w in g.items" :key="w.l" button :detail="true" @click="w.go()">
              <ion-icon slot="start" :icon="w.icon" />
              <ion-label class="ion-text-wrap"><span class="m-l">{{ w.l }}</span><b class="m-v">{{ w.v }}</b><span v-if="w.s" class="m-s">{{ w.s }}</span></ion-label>
            </ion-item>
          </ion-list>
        </template>
      </div>
      <div class="wrap" v-else><div class="skeleton" style="height:340px"></div><div class="skeleton"></div><div class="skeleton"></div></div>
    </ion-content>
  </ion-page>
</template>

<script setup>
import { fuelType } from "../lib/fuel.js";
import Illus from "../components/Illus.vue";
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { IonPage, IonContent, IonList, IonItem, IonLabel, IonIcon, IonButton, actionSheetController } from "@ionic/vue";
import { cashOutline, pricetagOutline, batteryHalfOutline, volumeMuteOutline, warningOutline, checkmarkCircle, chevronForward, lockClosed, lockOpen, snowOutline, flashOutline, megaphoneOutline, bulbOutline,
  alarmOutline, analyticsOutline, locationOutline, speedometerOutline, timeOutline, barChartOutline, sparklesOutline, calendarOutline, mapOutline, volumeHighOutline, stopCircleOutline, trophyOutline, rainyOutline, sunnyOutline, cloudOutline, bookOutline, giftOutline, navigateOutline } from "ionicons/icons";
import AppHeader from "../components/AppHeader.vue";
import Refresher from "../components/Refresher.vue";
import InstallHint from "../components/InstallHint.vue";
import Toggle from "../components/Toggle.vue";
import { S, act, busy, has, X, toast, carStatus, keyNotice, openModal, weekDistance, odoWeek, carName, money, settings, ago, safeJson, batteryKwh, price } from "../lib/store.js";
import { mapsUrl, mapsName } from "../lib/extra.js";
import { soonTrip, planFor, statusOf, whenText, savedTrips, tripUnderway } from "../lib/plans.js";
import { say, setSpeak, speaking as speechOn } from "../lib/speak.js";
import { scenes, runScene } from "../lib/scenes.js";
import { attention as garageAttention } from "../lib/garage.js";
import { A } from "../lib/achieveRun.js";
import { nextDeparture, weather, forecastAt, tripMode, consumption } from "../lib/extra.js";
import { num, nice, hhmmOf, minutes, daysText, MODE_LABEL, socLevel, deg } from "../lib/format.js";

const router = useRouter();
const d = computed(() => S.data);
// how new the numbers are: live when the car reported in the last 15 minutes, otherwise when it last did
const fresh = computed(() => {
  S.tick;
  if (S.offline) return { k: "old", t: `Offline${updated.value ? " · car reported " + ago(updated.value) : ""}` };
  if (S.loading && S.stale) return { k: "busy", t: "Checking the car…" };
  if (!updated.value) return { k: "", t: "" };
  return Date.now() - Date.parse(updated.value) < 15 * 60e3 ? { k: "live", t: "Live" } : { k: "", t: "Car reported " + ago(updated.value) };
});
// Leave now: one tap to warm or cool the cabin when it needs it, and directions to a trip in the next 12 hours
const leave = computed(() => {
  S.tick; S.rev;
  const out = cl.value?.outsideC, t = trip.value?.t;
  const climate = cl.value && !climateOn.value && out != null && (out < 12 || out > 26) && has("AIR_CONDITIONING") ? (out < 12 ? "warm" : "cool") : null;
  const go = t?.lat != null && Date.parse(t.when) - Date.now() < 12 * 36e5 ? t : null;
  if (!climate && !go) return null;
  return { climate, go, text: [climate ? `${climate === "warm" ? "Warms" : "Cools"} the cabin to ${deg(temp.value)}` : null, go ? `directions to ${go.name} in ${mapsName()}` : null].filter(Boolean).join(", then ").replace(/^d/, "D") };
});
function leaveNow() {
  const l = leave.value; if (!l) return;
  if (l.go) window.open(mapsUrl(l.go), "_blank"); // first, while it still counts as your tap
  if (l.climate) act("ac_start", { temperature: Number(temp.value) }, `Climate at ${deg(temp.value)}`);
}
// Škoda's picture of the car; a copy is kept, so the photo stays when Škoda's link expires or isn't sent
const imgStep = ref(0);
const savedPhoto = () => `car-photo?vin=${encodeURIComponent(settings.vin || "")}`;
const photo = computed(() => [d.value?.vehicle?.render, savedPhoto()].filter(Boolean)[imgStep.value] || null);
watch(() => d.value?.vehicle?.render, () => { imgStep.value = 0; });
function photoFailed() { imgStep.value = photo.value === savedPhoto() ? 99 : (d.value?.vehicle?.render ? 1 : 99); }
function keepPhoto() { const u = d.value?.vehicle?.render; if (u && photo.value === u) navigator.serviceWorker?.controller?.postMessage({ type: "car-photo", url: u, vin: settings.vin }); }
const st = computed(() => d.value?.status || {});
const ch = computed(() => d.value?.charging || {});
const cl = computed(() => d.value?.climate || null);
const m = computed(() => d.value?.maintenance || {});
const h = computed(() => d.value?.health || {});
const ev = computed(() => d.value?.range?.primary?.socPct != null || ch.value.socPct != null);
const pct = computed(() => (ev.value ? ch.value.socPct ?? d.value?.range?.primary?.socPct : d.value?.range?.primary?.fuelPct));
const range = computed(() => d.value?.range?.totalKm ?? ch.value.rangeKm ?? d.value?.range?.primary?.km);
const mileage = computed(() => d.value?.odometer?.km ?? h.value.mileageKm ?? m.value.mileageKm);
const charging = computed(() => ch.value.state === "CHARGING");
const plugged = computed(() => cl.value?.plug === "CONNECTED" || ch.value.plug === "CONNECTED" || ["READY_FOR_CHARGING", "CONSERVING", "CHARGING"].includes(ch.value.state));
const climateOn = computed(() => !!(cl.value?.state && !["OFF", "INVALID"].includes(cl.value.state)));
const target = computed(() => ch.value.targetPct ?? null);
const lvl = computed(() => socLevel(pct.value));
const cs = computed(() => carStatus(d.value));
const updated = computed(() => st.value.updated || d.value?.range?.updated || ch.value.updated);
const notice = computed(() => keyNotice());
const temp = computed(() => S.temp ?? cl.value?.targetC ?? 21);

const heroSub = computed(() => {
  const c = ch.value;
  const parts = charging.value
    ? [c.powerKw ? `${num(c.powerKw, 1)} kW` : null, c.fullAt ? `${num(target.value)} % at ${hhmmOf(c.fullAt)}` : c.minutesToFull != null ? `${num(target.value)} % in ${minutes(c.minutesToFull)}` : null, c.rateKmh ? `+${num(c.rateKmh)} km/h` : null]
    : [target.value ? `Limit ${target.value} %` : null, ev.value && plugged.value ? "Plugged in" : ev.value ? "Not plugged in" : null];
  return parts.filter(Boolean).join(" · ");
});

const checks = computed(() => {
  const s = st.value, out = [];
  const parts = [["doors", "doors"], ["windows", "windows"], ["trunk", "boot"], ["bonnet", "bonnet"], ["sunroof", "sunroof"]];
  const open = parts.filter(([k]) => s[k] === "OPEN").map(([, l]) => l);
  const warnings = (h.value.warnings || []).filter((w) => w.defects);
  const svcDue = m.value.inspectionDays != null ? `${num(m.value.inspectionDays)} days` : m.value.inspectionKm != null ? `${num(m.value.inspectionKm)} km` : null;
  if (s.locked != null) out.push({ k: s.locked ? "ok" : "warn", t: s.locked ? "Locked" : "Unlocked" });
  if (s.doors || open.length) out.push({ k: open.length ? "warn" : "ok", t: open.length ? `${open.join(", ")} open`.replace(/^\w/, (c) => c.toUpperCase()) : "All closed" });
  if (s.lights === "ON") out.push({ k: "warn", t: "Lights on" });
  if (ev.value && d.value?.charging) out.push({ k: "ok", t: plugged.value ? "Plugged in" : "Unplugged", quiet: !plugged.value });
  if (warnings.length) out.push({ k: "bad", t: `${warnings.length} warning light${warnings.length > 1 ? "s" : ""}` });
  if ((m.value.inspectionDays != null && m.value.inspectionDays <= 30) || (m.value.inspectionKm != null && m.value.inspectionKm <= 1000)) out.push({ k: "warn", t: "Service due " + svcDue });
  if (d.value?.connection?.softwareUpdate && /AVAILABLE|DOWNLOAD|INSTALL|READY/i.test(d.value.connection.softwareUpdate)) out.push({ k: "warn", t: "Software update" });
  if (S.software?.status === "UPDATE_AVAILABLE" && !out.some((c) => c.t === "Software update")) out.push({ k: "warn", t: "Software update" });
  for (const g of garageAttention()) out.push({ k: g.bad ? "bad" : "warn", t: g.t });
  if (cl.value?.outsideC != null) out.push({ k: "info", t: `${num(cl.value.outsideC, 0)} °C outside` });
  return out;
});
const attention = computed(() => checks.value.filter((c) => c.k === "warn" || c.k === "bad").length);

// controls as switches, like the official app: on = locked / running / charging
const ctls = computed(() => {
  const out = [], s = st.value, c = ch.value;
  if (has("ACCESS") && s.locked != null) out.push({ name: "lock", group: "lock", icon: s.locked ? lockClosed : lockOpen, tone: s.locked ? "safe" : "warn",
    label: s.locked ? "Locked" : "Unlocked", sub: s.locked ? "Doors and boot locked" : "Use the switch to lock", on: s.locked,
    change: (on) => act(on ? "lock" : "unlock", {}, on ? "Lock" : "Unlock") });
  if (cl.value) out.push({ name: "climate", group: "climate", icon: snowOutline, tone: climateOn.value ? "on" : "",
    label: climateOn.value ? nice(cl.value.state) : "Climate",
    sub: climateOn.value ? (cl.value.readyAt ? `Ready ${hhmmOf(cl.value.readyAt)}` : "Running") : `Target ${deg(temp.value)}${cl.value.outsideC != null ? ` · ${num(cl.value.outsideC, 0)} °C outside` : ""}`,
    on: climateOn.value, change: (on) => act(on ? "ac_start" : "ac_stop", on ? { temperature: Number(temp.value) } : {}, on ? `Climate at ${deg(temp.value)}` : "Stop climate") });
  if (d.value?.charging) out.push({ name: "charging", group: "charging", icon: flashOutline, tone: charging.value ? "on" : "",
    label: charging.value ? "Charging" : "Charging off", sub: plugged.value ? (charging.value ? `${num(c.powerKw, 1)} kW` : "Plugged in") : "Not plugged in",
    on: charging.value, disabled: !plugged.value && !charging.value, change: (on) => act(on ? "charge_start" : "charge_stop", {}, on ? "Start charging" : "Stop charging") });
  return out;
});
const extraBtns = computed(() => has("HONK_AND_FLASH") || X());

// widgets: equal tiles that open their section; an odd one out ("Parked") spans the row
const monthName = new Date().toLocaleDateString(undefined, { month: "long" });

// frost-ready: the next departure timer is cold and doesn't warm the cabin
const frost = computed(() => {
  S.tick; if (!X() || !S.plans) return null;
  const nd = nextDeparture(); if (nd.assumed || !nd.timer || nd.timer.climatisation) return null;
  const h = (nd.at - Date.now()) / 36e5; if (h < 0.5 || h > 24) return null;
  const f = forecastAt(hourly.value, nd.at); if (!f || f.advice !== "warm") return null;
  return { id: nd.timer.id, time: nd.at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), tomorrow: nd.at.toDateString() !== new Date().toDateString(), c: f.c, frost: f.frost };
});

// read the car's status aloud
const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;
const speaking = ref(false);
function speak() {
  if (speaking.value) { speechSynthesis.cancel(); speaking.value = false; return; }
  const c = ch.value || {}, s2 = st.value || {};
  const parts = [`${carName()} is at ${num(pct.value)} percent, with ${num(range.value)} kilometres of range.`,
    s2.locked === true ? "It's locked." : s2.locked === false ? "It's unlocked." : "",
    charging.value ? `It's charging${c.powerKw ? ` at ${num(c.powerKw, 1)} kilowatts` : ""}${c.fullAt ? `, reaching ${c.targetPct || 100} percent at ${new Date(c.fullAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}.` : plugged.value ? "It's plugged in." : "",
    climateOn.value ? "Climate is on." : "", checks.value.filter((x) => x.k === "warn" || x.k === "bad").map((x) => x.t).join(". ")];
  const u = new SpeechSynthesisUtterance(parts.filter(Boolean).join(" "));
  u.lang = "en-GB"; u.rate = 1; u.onend = u.onerror = () => { speaking.value = false; };
  speechSynthesis.cancel(); speechSynthesis.speak(u); speaking.value = true;
}

// the monthly story: offered in the first week of a month until you open it
const storyMonth = (() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return d.toLocaleDateString(undefined, { month: "long" }); })();
const storyKey = () => `myskoda.storyseen.${settings.vin}.${new Date().getFullYear()}-${new Date().getMonth()}`;
const storyDue = computed(() => (S.tick, new Date().getDate() <= 7 && !!A.o && !localStorage.getItem(storyKey())));
// hold the battery: the charging shortcuts
async function battMenu() {
  const c = d.value?.charging || {}, on = charging.value;
  const lim = (l) => ({ text: `Charge limit ${l} %${c.targetPct === l ? " (now)" : ""}`, handler: () => { if (c.targetPct !== l) act("charge_limit", { limit: l }, `Charge limit ${l} %`); } });
  const a = await actionSheetController.create({ header: `${num(pct.value)} %${c.targetPct ? ` · limit ${c.targetPct} %` : ""}`, buttons: [
    on ? { text: "Stop charging", role: "destructive", handler: () => act("charge_stop", {}, "Stop charging") }
      : { text: "Start charging", handler: () => act("charge_start", {}, "Start charging") },
    lim(80), lim(100),
    { text: "Open Charging", handler: () => router.push("/charging") },
    { text: "Cancel", role: "cancel" } ] });
  await a.present();
}
function openStory() { localStorage.setItem(storyKey(), "1"); openModal("story", 1); }

// fact of the day (changes daily), and anniversaries with the car
const factOfDay = computed(() => {
  const o = A.o; if (!o) return "";
  const f = [o.money?.petrol && o.money?.energy != null && o.money.petrol > o.money.energy ? `Saved ${money(o.money.petrol - o.money.energy)} vs ${fuelType()} this year` : null,
    o.money?.trees >= 1 ? `CO₂ of ${num(o.money.trees, 0)} trees saved` : null, o.money?.earth ? `${num(o.money.earth, 1)} % of the way round the Earth` : null,
    o.routes?.[0]?.best ? `Best ${o.routes[0].a.split(",")[0]} run: ${num(o.routes[0].best.electric, 1)} kWh/100` : null,
    o.temp?.sweet != null ? `Most efficient at about ${Math.round(o.temp.sweet)} °C` : null, o.charging?.gap ? `You charge every ${num(o.charging.gap, 1)} days` : null].filter(Boolean);
  return f.length ? f[Math.floor(Date.now() / 864e5) % f.length] : "";
});
const anniv = computed(() => {
  const odo = safeJson(localStorage.getItem("myskoda.odo." + settings.vin)).log || [];
  const firstT = Math.min(odo[0]?.t || Infinity, ...((A.o?.days || []).slice(0, 1).map((x) => Date.parse(x.date)))); if (!isFinite(firstT)) return null;
  const start = new Date(firstT), now = new Date(), yrs = now.getFullYear() - start.getFullYear();
  if (yrs < 1) return null;
  const ann = new Date(start); ann.setFullYear(now.getFullYear());
  if (Math.abs(now - ann) > 3 * 864e5) return null;
  return { title: `${yrs} year${yrs > 1 ? "s" : ""} with ${carName()}`, sub: `${mileage.value != null ? num(mileage.value) + " km together" : ""}${A.summary ? ` · ${A.summary.count} badges` : ""}` };
});

// one-tap scenes
const sceneList = computed(() => (S.rev, S.data ? scenes() : []));
const sceneBusy = ref(null);
async function go(sc) { sceneBusy.value = sc.id; try { await runScene(sc); } finally { sceneBusy.value = null; } }

// the next saved trip (Trips › Planned) within a day and a half
// a trip you're on: how the battery is doing for the next stop, said out loud when it matters
const speakOn = computed(() => { settings.speak; return speechOn(); });
const underway = computed(() => {
  S.tick; S.rev; const cap = batteryKwh()?.kwh, soc = S.data?.charging?.socPct;
  return tripUnderway(S.data?.position, soc, cap, consumption().v, Number(settings.reservePct) || 15, Number(settings.stopMinPct) || 20);
});
watch(underway, (u) => {
  if (!u) return;
  const where = u.next ? u.next.name : u.t.name;
  if (u.warn) say(`Careful: at this rate you'd reach ${where} with about ${u.arrive} percent, below your ${u.floor} percent minimum. Charge sooner. Chargers near the car are under Location.`, `warn:${u.t.id}:${where}`, 1);
  if (u.next && u.km <= 60) say(`Set ${where} as the destination in the car's navigation now, so the battery warms up for fast charging.`, `precond:${u.t.id}:${where}`, 6);
  else say(u.next ? `Next charging stop: ${where}, in about ${u.km} kilometres. You'll get there with about ${u.arrive} percent.` : `About ${u.km} kilometres to ${where}. You'll arrive with about ${u.arrive} percent.`, `next:${u.t.id}:${where}`, 2);
}, { immediate: true });
// the few settings that make trip plans fit you (networks, e-pass, prices, battery, notifications)
const setupLater = ref(Number(localStorage.getItem("myskoda.setupLater") || 0));
const setup = computed(() => {
  settings.networks; settings.tollPasses; settings.priceAc; settings.priceDc; settings.batteryKwh; S.rev;
  const items = [
    { k: "net", ok: (settings.networks || []).length > 0, icon: flashOutline, t: "Your charging networks", s: "Trip stops use them first" },
    { k: "pass", ok: Array.isArray(settings.tollPasses), icon: cashOutline, t: "Your e-pass", s: "Tolls with the right discounts" },
    { k: "price", ok: !!price("AC") && !!price("DC"), icon: pricetagOutline, t: "What you pay for electricity", s: "Trip and charging costs" },
    { k: "batt", ok: !!settings.batteryKwh, icon: batteryHalfOutline, t: "Your usable battery size", s: "How far each charge goes" },
  ];
  const left = Date.now() < setupLater.value ? [] : items.filter((x) => !x.ok);
  return { left, all: items.length, done: items.filter((x) => x.ok).length };
});
function laterSetup() { setupLater.value = Date.now() + 30 * 864e5; localStorage.setItem("myskoda.setupLater", String(setupLater.value)); }
const trip = computed(() => { S.tick; S.rev; S.modal; const t = soonTrip(); if (!t) return null; const p = planFor(t); return { t, p, s: statusOf(p) }; });

// "Ready to leave?": shown in the 3 hours before a departure timer, a saved trip, or a full-charge trip
const hourly = ref(null);
watch(() => S.data?.position?.lat, async () => { hourly.value = await weather(); }, { immediate: true });
const ready = computed(() => {
  S.tick;
  const nd = S.plans ? nextDeparture() : null;
  const sv = trip.value && Date.parse(trip.value.t.when) - Date.now() < 3 * 36e5 ? trip.value : null;
  const at = tripMode.v.until ? new Date(tripMode.v.until) : sv ? new Date(sv.t.when) : nd && !nd.assumed ? nd.at : null;
  if (!at) return null;
  const mins = (at - Date.now()) / 60000;
  if (mins < 0 || mins > 180) return null;
  const t = sv ? null : nd?.timer, want = tripMode.v.until ? 100 : sv?.p ? Math.min(100, sv.p.needPct) : t?.targetSoc ?? null, soc = pct.value;
  const checks = [];
  if (st.value.locked != null) checks.push({ t: st.value.locked ? "Locked" : "Unlocked", k: st.value.locked ? "" : "warn" });
  if (soc != null) checks.push({ t: want ? `${num(soc)} % of ${want} %` : `${num(soc)} % charged`, k: want && soc < want ? "warn" : "" });
  if (charging.value) checks.push({ t: "Still charging", k: "off" });
  else if (plugged.value) checks.push({ t: "Unplug before you go", k: "off" });
  if (t?.climatisation) checks.push({ t: climateOn.value ? "Cabin warming up" : "Climate starts before you leave", k: climateOn.value ? "" : "off" });
  const open = ["doors", "windows", "trunk", "bonnet", "sunroof"].filter((k) => st.value[k] === "OPEN");
  if (open.length) checks.push({ t: `${open.join(", ")} open`, k: "warn" });
  return { label: (sv ? sv.t.name + " · " : "") + at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + (mins < 60 ? ` · in ${Math.round(mins)} min` : ` · in ${Math.round(mins / 60 * 10) / 10} h`),
    checks, wx: forecastAt(hourly.value, at) };
});

const CAR = new Set(["Charging plan", "Parked", "Driving", "Odometer"]);
const PLAN = new Set(["Plan a trip", "Next departure", "Next trip"]);
const groups = computed(() => [
  { h: "Your car", items: widgets.value.filter((w) => CAR.has(w.l)) },
  { h: "Plan ahead", items: widgets.value.filter((w) => PLAN.has(w.l)) },
  { h: "Your driving", items: widgets.value.filter((w) => !CAR.has(w.l) && !PLAN.has(w.l)) },
].filter((g) => g.items.length));
const widgets = computed(() => {
  const out = [], c = ch.value, pos = d.value?.position;
  const nextSaved = savedTrips().upcoming.find((t) => Date.parse(t.when) > Date.now()) || savedTrips().favourites[0];
  out.push({ icon: mapOutline, l: "Plan a trip", v: nextSaved ? nextSaved.name : "Where to?", s: nextSaved ? (nextSaved.when ? whenText(nextSaved.when) : "Saved trip") + ` · ${statusOf(planFor(nextSaved)).text}` : "How much charge you need",
    go: () => router.push("/trips") });
  const dep = S.plans?.departure;
  const next = dep?.timers?.find((t) => t.id === dep.firstTimerId && t.enabled) || dep?.timers?.find((t) => t.enabled);
  if (next) out.push({ icon: timeOutline, l: "Next departure", v: next.time, s: daysText(next) + (next.targetSoc ? ` · ${next.targetSoc} %` : ""), go: () => router.push("/charging/timers") });
  const prof = d.value?.profiles || S.plans?.profiles;
  const cur = prof?.profiles?.find((x) => x.id === prof.currentId) || null;
  const win = cur?.times?.find((t) => t.enabled);
  if (ev.value && d.value?.charging) out.push({ icon: flashOutline, l: "Charging plan",
    v: prof?.nextChargingTime && !charging.value ? `From ${prof.nextChargingTime}` : `Limit ${num(cur?.targetSoc ?? c.targetPct)} %`,
    s: cur ? `${cur.name} · ${win ? `${win.start}–${win.end}` : "any time"}` : c.mode === "MANUAL" ? "Charges when plugged in" : c.mode ? MODE_LABEL[c.mode] || nice(c.mode) : "", go: () => router.push("/charging/locations") });
  if (X()) {
    const wk = S.week && !S.week.failed ? weekDistance(S.week) : null;
    const tw = S.week && !S.week.failed ? S.week : null;
    // Škoda sometimes logs driving time without distance: show the time then, and say why
    out.push({ icon: analyticsOutline, l: "This week",
      v: wk ? (wk.km == null ? minutes(tw.totalMinutes) : `${num(wk.km)} km`) : S.week?.failed ? "–" : "…",
      s: !tw ? "" : wk.km == null ? "Driving · no distance from Škoda"
        : [tw.totalMinutes ? minutes(tw.totalMinutes) : null, tw.avgElectric != null ? `${num(tw.avgElectric, 1)} kWh/100 km` : wk.note || null].filter(Boolean).join(" · "),
      go: () => router.push("/trips") });
  } else {
    const ow = odoWeek();
    out.push({ icon: speedometerOutline, l: "Odometer", v: mileage.value != null ? `${num(mileage.value)} km` : "–", s: ow && ow.km ? `${num(ow.km)} km this week` : "Total distance", go: () => openModal("details") });
  }
  out.push({ icon: barChartOutline, l: "Reports", v: monthName, s: "Costs, savings, efficiency", go: () => openModal("reports") });
  out.push({ icon: trophyOutline, l: "Badges", v: A.summary ? `Level ${A.summary.level}` : "Badges", s: A.summary?.next || (A.summary ? `${A.summary.count} badges · ${A.summary.title}` : "Bronze, silver and gold"), go: () => openModal("medals") });
  out.push({ icon: sparklesOutline, l: "Insights", v: A.o?.range ? `${num(A.o.range.typical)} km real range` : "Real range", s: factOfDay.value || "Weather, speed, habits", go: () => openModal("insights") });
  out.push({ icon: locationOutline, private: true, l: d.value?.connection?.inMotion ? "Driving" : "Parked", wide: out.length % 2 === 0,
    v: pos?.address ? pos.address.split(",")[0] : pos?.lat != null ? "On the map" : "–",
    s: pos?.address?.includes(",") ? pos.address.split(",").slice(1).join(",").trim() : pos ? "" : "No position while driving", go: () => router.push("/location") });
  return out;
});
</script>

<style scoped>
.ctl { border-radius: var(--r); overflow: hidden; box-shadow: var(--shadow); }
.ctl ion-list.inset { box-shadow: none; border-radius: 0; }
.ctl ion-list.inset:only-child { border-radius: var(--r); }
.ctl-extra { border-top: 1px solid var(--line); }
.ready h3 ion-icon { color: var(--accent); font-size: 18px; }
.wx { display: flex; align-items: center; gap: 6px; margin: var(--s3) 0 var(--s2); color: var(--muted); font-size: 14px; }
.wx ion-icon { font-size: 18px; color: var(--accent); }
.setup { display: grid; gap: 4px; }
.su-head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 4px; } .su-head small { color: var(--muted); }
.su-row { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; background: none; border: 0; color: inherit; font: inherit; padding: 8px 0; border-top: 1px solid var(--line, rgba(127,127,127,.15)); cursor: pointer; }
.su-row > ion-icon:first-child { font-size: 20px; color: var(--accent); flex: 0 0 auto; }
.su-row span { flex: 1; display: grid; } .su-row small { color: var(--muted); font-size: 13px; } .su-row .chev { color: var(--muted); }
.setup .linkish { justify-self: start; margin-top: 4px; }
.underway { display: grid; gap: var(--s2); }
.underway.warn { box-shadow: inset 0 0 0 2px var(--bad); }
.uw-head { display: flex; align-items: center; gap: 8px; } .uw-head small { color: var(--muted); margin-left: auto; }
.uw-head .mute { background: var(--surface2); color: var(--text); border: 0; border-radius: 16px; width: 32px; height: 32px; display: grid; place-items: center; font-size: 18px; }
.uw-line { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.uw-warn { color: var(--bad); display: grid; gap: 6px; }
.uw-tip { font-size: 14px; color: var(--accent); }
.uw-btns { display: flex; gap: 8px; flex-wrap: wrap; }
.nexttrip { display: grid; gap: var(--s2); text-align: left; width: 100%; border: 0; color: inherit; font: inherit; cursor: pointer; }
.nt-head { display: flex; align-items: center; gap: var(--s2); min-width: 0; }
.nt-head ion-icon { color: var(--accent); font-size: 20px; flex: none; }
.nt-head b { font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nt-head small { margin-left: auto; color: var(--muted); font-size: 13px; white-space: nowrap; }
.nt-line { display: flex; align-items: center; justify-content: space-between; gap: var(--s2); font-size: 14px; }
.nt-line > .muted { flex: 1; min-width: 0; } .nt-line > .chip { flex: none; white-space: nowrap; }
.scenes { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: 1fr; gap: var(--tile-gap); }
.scene { display: grid; grid-template-columns: auto 1fr; column-gap: var(--s2); align-items: center; align-content: center; text-align: left; padding: var(--s3); border-radius: var(--r); background: var(--surface); box-shadow: var(--shadow); border: 0; color: var(--text); font: inherit; cursor: pointer; min-width: 0; }
.scene .sc-ic { grid-row: span 2; }
.inl { vertical-align: -2px; margin-right: 2px; }
:where(.tap) { background: none; border: 0; padding: 0; font: inherit; color: inherit; text-align: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: transform .12s; }
.tap:active { transform: scale(.97); }
.batt-tap { display: block; width: 100%; }
.scene b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.scene small { min-width: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.scene:disabled { opacity: .6; }
.sc-ic { font-size: 22px; line-height: 1.2; }
.scene b { font-size: 15px; }
.scene small { font-size: 12px; color: var(--muted); line-height: 1.3; }
.frost { display: grid; gap: var(--s2); justify-items: start; }
.speak { background: none; border: 0; color: var(--accent); font-size: 22px; display: grid; padding: 2px; margin-left: var(--s2); cursor: pointer; }
.anniv { display: flex; gap: var(--s3); align-items: center; } .anniv div { display: grid; gap: 2px; }
.storyb { display: flex; gap: var(--s3); align-items: center; width: 100%; text-align: left; border: 0; color: inherit; font: inherit; cursor: pointer; } .storyb .grow { flex: 1; display: grid; gap: 2px; }
.fresh { color: var(--muted); display: inline-flex; align-items: center; gap: 6px; }
.fresh.live { color: var(--ok); font-weight: 600; } .fresh.live::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; animation: pulse 2s ease-in-out infinite; }
.fresh.busy { color: var(--accent); } .fresh.old { color: var(--warn); }
@keyframes pulse { 50% { opacity: .35; } }
.leave { display: flex; align-items: center; gap: var(--s3); width: 100%; text-align: left; border: 0; color: inherit; font: inherit; cursor: pointer; padding: var(--s3) var(--s4); }
.leave .grow { flex: 1; display: grid; gap: 2px; }
.more ion-label { display: grid; gap: 1px; margin: 10px 0; }
.more .m-l { font-size: 13px; color: var(--muted); font-weight: 600; }
.more .m-v { font-size: 17px; font-weight: 700; }
.more .m-s { font-size: 13px; color: var(--muted); }
</style>
