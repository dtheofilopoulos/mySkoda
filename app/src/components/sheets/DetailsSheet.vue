<template>
  <div class="sheet" v-if="d">
    <div class="h">Right now</div>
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
        <ion-item v-if="m.inspectionDays != null || m.inspectionKm != null"><ion-icon slot="start" :icon="constructOutline" /><ion-label class="ion-text-wrap">Inspection due<span class="sub">{{ [m.inspectionDays != null ? dueDate(m.inspectionDays) : null, m.inspectionKm != null ? "in " + num(m.inspectionKm) + " km" : null].filter(Boolean).join(" · ") }}</span></ion-label></ion-item>
        <ion-item v-if="m.inspectionDays != null" button :detail="!settings.calToken" @click="settings.calToken ? toCalendar() : (S.modal = 'share')">
          <ion-icon slot="start" :icon="calendarOutline" /><ion-label :color="settings.calToken ? undefined : 'primary'" class="ion-text-wrap">{{ settings.calToken ? "In your calendar" : "Put it in your calendar" }}<span class="sub">{{ settings.calToken ? "With a reminder two weeks before. Tap for a one-off copy" : "Outlook, Apple or Google, kept up to date with your trips and documents" }}</span></ion-label>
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

    <div class="h">Paperwork and upkeep</div>
    <ion-list class="inset" lines="full">
      <ion-item button detail @click="S.modal = 'docs'"><ion-icon slot="start" :icon="documentTextOutline" /><ion-label class="ion-text-wrap">Car documents<span class="sub">{{ docsSub }}</span></ion-label></ion-item>
      <ion-item button detail @click="S.modal = 'maint'"><ion-icon slot="start" :icon="buildOutline" /><ion-label class="ion-text-wrap">Maintenance<span class="sub">{{ maintSub }}</span></ion-label></ion-item>
      <ion-item button detail @click="S.modal = 'account'"><ion-icon slot="start" :icon="peopleOutline" /><ion-label class="ion-text-wrap">Škoda account<span class="sub">Who can use the car, favourite places in its navigation, the owner's manual</span></ion-label></ion-item>
    </ion-list>

    <div class="h">Vehicle</div>
    <ion-list class="inset" lines="full">
      <ion-item v-if="v.title || v.model"><ion-icon slot="start" :icon="carSportOutline" /><ion-label>Model</ion-label><span slot="end" class="val">{{ v.title || v.model }} {{ v.modelYear || "" }}</span></ion-item>
      <ion-item v-if="mileage != null"><ion-icon slot="start" :icon="speedometerOutline" /><ion-label>Odometer</ion-label><span slot="end" class="val">{{ num(mileage) }} km</span></ion-item>
      <ion-item><ion-icon slot="start" :icon="barcodeOutline" /><ion-label>VIN</ion-label><span slot="end" class="val small pv">{{ v.vin || settings.vin }}</span></ion-item>
      <ion-item v-if="v.software && !S.software?.version"><ion-icon slot="start" :icon="hardwareChipOutline" /><ion-label>Software</ion-label><span slot="end" class="val">{{ v.software }}{{ d.connection?.softwareUpdate ? " · " + nice(d.connection.softwareUpdate) : "" }}</span></ion-item>
      <ion-item v-if="d.range?.secondary"><ion-icon slot="start" :icon="speedometerOutline" /><ion-label>Second engine</ion-label><span slot="end" class="val">{{ num(d.range.secondary.km) }} km</span></ion-item>
      <ion-item v-if="d.range?.adBlueKm != null"><ion-icon slot="start" :icon="waterOutline" /><ion-label>AdBlue range</ion-label><span slot="end" class="val">{{ num(d.range.adBlueKm) }} km</span></ion-item>
    </ion-list>

    <template v-if="S.software?.version">
      <div class="h">Software</div>
      <ion-list class="inset" lines="full">
        <ion-item><ion-icon slot="start" :icon="hardwareChipOutline" /><ion-label>Version</ion-label><span slot="end" class="val">{{ S.software.version }}</span></ion-item>
        <ion-item v-if="S.software.status === 'UPDATE_AVAILABLE'" :href="S.software.notes || undefined" target="_blank" :button="!!S.software.notes" :detail="false">
          <ion-icon slot="start" :icon="cloudDownloadOutline" color="warning" /><ion-label class="ion-text-wrap">Update available<span class="sub">The car installs it when parked{{ S.software.notes ? ". Tap for what's new" : "" }}</span></ion-label></ion-item>
      </ion-list>
    </template>

    <template v-if="equipment.length">
      <div class="h">Equipment <span class="cnt">{{ equipment.length }}</span></div>
      <ion-list class="inset" lines="full">
        <ion-item v-for="e in equipment.slice(0, showEq ? 99 : 5)" :key="e.name" :href="e.video || undefined" target="_blank" :button="!!e.video" :detail="false">
          <ion-icon slot="start" :icon="e.video ? playCircleOutline : checkmarkOutline" /><ion-label class="ion-text-wrap">{{ e.name }}<span class="sub">{{ e.description }}</span></ion-label>
        </ion-item>
      </ion-list>
      <ion-button v-if="equipment.length > 5" class="btn soft" size="small" @click="showEq = !showEq">{{ showEq ? "Show less" : `Show all ${equipment.length}` }}</ion-button>
    </template>
    <template v-if="loyalty && loyalty.points != null">
      <div class="h">Škoda Club</div>
      <ion-list class="inset" lines="full">
        <ion-item><ion-icon slot="start" :icon="ribbonOutline" /><ion-label>Points</ion-label><span slot="end" class="val">{{ num(loyalty.points) }}</span></ion-item>
        <ion-item v-if="loyalty.badges.length"><ion-icon slot="start" :icon="medalOutline" /><ion-label class="ion-text-wrap">Badges<span class="sub">{{ loyalty.badges.filter((b) => b.collected).map((b) => b.name).join(", ") || "None collected yet" }}</span></ion-label>
          <span slot="end" class="val">{{ loyalty.badges.filter((b) => b.collected).length }} of {{ loyalty.badges.length }}</span></ion-item>
        <ion-item button detail @click="S.modal = 'club'"><ion-icon slot="start" :icon="trophyOutline" /><ion-label>Open the Škoda Club<span class="sub">Badges, challenges, the daily check-in</span></ion-label></ion-item>
      </ion-list>
      <p class="muted small" style="margin:0 var(--s1)">Collect and spend points in the MyŠkoda app.</p>
    </template>

    <template v-if="fresh?.late?.length">
      <div class="h">Older readings</div>
      <ion-list class="inset" lines="full">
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
import { computed, ref } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonButton } from "@ionic/vue";
import { trophyOutline, peopleOutline, barcodeOutline, batteryChargingOutline, buildOutline, bulbOutline, calendarOutline, callOutline, carSportOutline, checkmarkCircleOutline, checkmarkOutline, cloudDownloadOutline, constructOutline, documentTextOutline, enterOutline, fileTrayOutline, hardwareChipOutline, lockClosedOutline, lockOpenOutline, medalOutline, navigateOutline, playCircleOutline, ribbonOutline, speedometerOutline, storefrontOutline, sunnyOutline, tabletLandscapeOutline, thermometerOutline, warningOutline, waterOutline } from "ionicons/icons";
import { S, settings, ago, X, api } from "../../lib/store.js";
import { serviceIcs, shareFile } from "../../lib/extra.js";
import { docs, maint, dueOf, daysTo } from "../../lib/garage.js";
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
// from the Škoda ID extras, once per opening
const equipment = ref([]), loyalty = ref(null), showEq = ref(false);
if (X() && api) {
  api.req(`/api/vehicles/${settings.vin}/equipment`).then((r) => { equipment.value = Array.isArray(r) ? r : []; }).catch(() => {});
  api.req("/api/loyalty").then((r) => { loyalty.value = r; }).catch(() => {});
}
const docsSub = computed(() => { const d = docs(); if (!d.length) return "Insurance, registration, inspection"; const soon = d.filter((x) => daysTo(x.expires) != null && daysTo(x.expires) <= 30); return soon.length ? `${soon.map((x) => x.name).join(", ")} running out` : `${d.length} kept`; });
const maintSub = computed(() => { const m = maint(); const due = m.reminders.filter((r) => dueOf(r).soon); return due.length ? `${due.map((r) => r.what).join(", ")} due` : m.reminders.length ? `${m.reminders.length} reminders · ${m.log.length} logged` : "Reminders and a log of visits"; });
const missing = computed(() => Object.entries(d.value?.errors || {}).filter(([k]) => k !== "extras" && !d.value[k]));
</script>
