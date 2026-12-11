<template>
  <div class="sheet" v-if="d">
    <div class="h">Body</div>
    <ion-list class="inset" lines="full">
      <ion-item v-if="st.locked != null"><ion-icon slot="start" :icon="st.locked ? lockClosedOutline : lockOpenOutline" /><ion-label>Lock</ion-label><span slot="end" class="chip" :class="{ warn: !st.locked }">{{ st.locked ? "Locked" : "Unlocked" }}</span></ion-item>
      <ion-item v-for="[k, l, ic] in parts" :key="k"><ion-icon slot="start" :icon="ic" /><ion-label>{{ l }}</ion-label><span slot="end" class="chip" :class="tone(st[k], 'OPEN')">{{ nice(st[k]) }}</span></ion-item>
      <ion-item v-if="st.lights"><ion-icon slot="start" :icon="bulbOutline" /><ion-label>Lights</ion-label><span slot="end" class="chip" :class="st.lights === 'ON' ? 'warn' : 'off'">{{ nice(st.lights) }}</span></ion-item>
      <ion-item v-if="d.climate?.windowHeatingFront && d.climate.windowHeatingFront !== 'UNSUPPORTED'"><ion-icon slot="start" :icon="thermometerOutline" /><ion-label>Window heating</ion-label>
        <span slot="end" class="chip" :class="winOn ? 'warn' : 'off'">{{ winOn ? "On" : "Off" }}</span></ion-item>
      <ion-item v-if="ch.plug"><ion-icon slot="start" :icon="batteryChargingOutline" /><ion-label>Cable</ion-label>
        <span slot="end" class="chips"><span class="chip" :class="{ off: ch.plug !== 'CONNECTED' }">{{ ch.plug === "CONNECTED" ? "Plugged in" : "Unplugged" }}</span><span v-if="ch.plugLock && ch.plug === 'CONNECTED'" class="chip off">{{ ch.plugLock === "LOCKED" ? "Locked" : "Released" }}</span></span></ion-item>
    </ion-list>

    <template v-if="d.maintenance || d.health">
      <div class="h">Service</div>
      <ion-list class="inset" lines="full">
        <ion-item v-if="m.inspectionDays != null || m.inspectionKm != null"><ion-icon slot="start" :icon="constructOutline" /><ion-label>Inspection due</ion-label>
          <span slot="end" class="val">{{ [m.inspectionDays != null ? dueDate(m.inspectionDays) : null, m.inspectionKm != null ? num(m.inspectionKm) + " km" : null].filter(Boolean).join(" · ") }}</span></ion-item>
        <ion-item v-if="m.inspectionDays != null" button :detail="false" @click="toCalendar">
          <ion-icon slot="start" :icon="calendarOutline" /><ion-label color="primary">Add the service date to your calendar</ion-label>
        </ion-item>
        <ion-item v-if="m.oilDays != null || m.oilKm != null"><ion-icon slot="start" :icon="waterOutline" /><ion-label>Oil service</ion-label>
          <span slot="end" class="val">{{ [m.oilDays != null ? num(m.oilDays) + " days" : null, m.oilKm != null ? num(m.oilKm) + " km" : null].filter(Boolean).join(" / ") }}</span></ion-item>
        <ion-item v-for="w in warnings" :key="w.category"><ion-icon slot="start" :icon="warningOutline" color="warning" /><ion-label>{{ nice(w.category) }}</ion-label><span slot="end" class="chip warn">{{ w.defects }} warning{{ w.defects > 1 ? "s" : "" }}</span></ion-item>
        <ion-item v-if="!warnings.length"><ion-icon slot="start" :icon="checkmarkCircleOutline" /><ion-label>Warning lights</ion-label><span slot="end" class="chip">None</span></ion-item>
        <ion-item v-if="m.partner">
          <ion-icon slot="start" :icon="storefrontOutline" />
          <ion-label class="ion-text-wrap">{{ m.partner.name }}<span class="sub">{{ [m.partner.street, m.partner.house].filter(Boolean).join(" ") }}{{ m.partner.city ? ", " + m.partner.city : "" }}</span></ion-label>
          <ion-button v-if="m.partner.phone" slot="end" fill="clear" :href="'tel:' + m.partner.phone" aria-label="Call"><ion-icon slot="icon-only" :icon="callOutline" /></ion-button>
          <ion-button v-if="m.partner.lat" slot="end" fill="clear" :href="`https://maps.apple.com/?daddr=${m.partner.lat},${m.partner.lon}`" target="_blank" aria-label="Directions"><ion-icon slot="icon-only" :icon="navigateOutline" /></ion-button>
        </ion-item>
      </ion-list>
    </template>

    <div class="h">Vehicle</div>
    <ion-list class="inset" lines="full">
      <ion-item v-if="v.title || v.model"><ion-label>Model</ion-label><span slot="end" class="val">{{ v.title || v.model }} {{ v.modelYear || "" }}</span></ion-item>
      <ion-item v-if="mileage != null"><ion-label>Odometer</ion-label><span slot="end" class="val">{{ num(mileage) }} km</span></ion-item>
      <ion-item v-if="d.climate?.outsideC != null"><ion-label>Outside</ion-label><span slot="end" class="val">{{ num(d.climate.outsideC, 0) }} °C</span></ion-item>
      <ion-item><ion-label>VIN</ion-label><span slot="end" class="val small pv">{{ v.vin || settings.vin }}</span></ion-item>
      <ion-item v-if="v.software"><ion-label>Software</ion-label><span slot="end" class="val">{{ v.software }}{{ d.connection?.softwareUpdate ? " · " + nice(d.connection.softwareUpdate) : "" }}</span></ion-item>
      <ion-item v-if="d.range?.secondary"><ion-label>Second engine</ion-label><span slot="end" class="val">{{ num(d.range.secondary.km) }} km</span></ion-item>
      <ion-item v-if="d.range?.adBlueKm != null"><ion-label>AdBlue range</ion-label><span slot="end" class="val">{{ num(d.range.adBlueKm) }} km</span></ion-item>
    </ion-list>

    <template v-if="(v.operations || []).length">
      <div class="h">Remote commands</div>
      <div class="chips"><span v-for="o in v.operations" :key="o.name" class="chip off">{{ nice(o.name.replace(/([A-Z])/g, " $1")) }}{{ o.spin ? " · S-PIN" : "" }}</span></div>
    </template>

    <template v-if="fresh">
      <div class="h">Last reported by the car</div>
      <ion-list class="inset" lines="full">
        <ion-item><ion-label>Latest</ion-label><span slot="end" class="val">{{ ago(fresh.newest) }}</span></ion-item>
        <ion-item v-for="[k, t] in fresh.late" :key="k"><ion-label>{{ k }}</ion-label><span slot="end" class="val">{{ ago(t) }}</span></ion-item>
      </ion-list>
    </template>

    <template v-if="missing.length">
      <div class="h">Not available</div>
      <ion-list class="inset" lines="full">
        <ion-item v-for="[k, msg] in missing" :key="k"><ion-label class="ion-text-wrap">{{ nice(k) }}<span class="sub">{{ msg }}</span></ion-label></ion-item>
      </ion-list>
    </template>
  </div>
</template>
<script setup>
import { computed } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonButton } from "@ionic/vue";
import { lockClosedOutline, lockOpenOutline, enterOutline, tabletLandscapeOutline, fileTrayOutline, carSportOutline, sunnyOutline, bulbOutline, thermometerOutline, batteryChargingOutline, constructOutline, waterOutline, warningOutline,
  checkmarkCircleOutline, storefrontOutline, callOutline, navigateOutline, calendarOutline } from "ionicons/icons";
import { S, settings, ago } from "../../lib/store.js";
import { serviceIcs, shareFile } from "../../lib/extra.js";
import { num, nice } from "../../lib/format.js";
const d = computed(() => S.data);
const st = computed(() => d.value?.status || {}), m = computed(() => d.value?.maintenance || {}), h = computed(() => d.value?.health || {});
const ch = computed(() => d.value?.charging || {}), v = computed(() => d.value?.vehicle || {});
const parts = computed(() => [["doors", "Doors", enterOutline], ["windows", "Windows", tabletLandscapeOutline], ["trunk", "Boot", fileTrayOutline], ["bonnet", "Bonnet", carSportOutline], ["sunroof", "Sunroof", sunnyOutline]].filter(([k]) => st.value[k] && st.value[k] !== "UNSUPPORTED"));
const tone = (val, warnIf) => (val === warnIf ? "warn" : val === "UNSUPPORTED" || val == null ? "off" : "");
const winOn = computed(() => [d.value?.climate?.windowHeatingFront, d.value?.climate?.windowHeatingRear].some((x) => x === "ON"));
const warnings = computed(() => (h.value.warnings || []).filter((w) => w.defects));
const mileage = computed(() => d.value?.odometer?.km ?? h.value.mileageKm ?? m.value.mileageKm);
// one line when everything arrived together; otherwise only the parts that lag behind
const fresh = computed(() => {
  const f = Object.entries(d.value?.freshness || {}); if (!f.length) return null;
  const newest = Math.max(...f.map(([, t]) => Date.parse(t)));
  return { newest: new Date(newest).toISOString(), late: f.filter(([, t]) => newest - Date.parse(t) > 30 * 60000) };
});
// "680 days" is hard to picture: show the month too
const dueDate = (days) => `${new Date(Date.now() + days * 864e5).toLocaleDateString(undefined, { month: "short", year: "numeric" })} (${num(days)} days)`;
const toCalendar = () => shareFile("car-service.ics", serviceIcs(m.value.inspectionDays, m.value.inspectionKm, m.value.partner), "text/calendar");
const missing = computed(() => Object.entries(d.value?.errors || {}).filter(([k]) => k !== "extras" && !d.value[k]));
</script>
