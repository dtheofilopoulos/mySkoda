<template>
  <div class="sheet">
    <div class="h">Calendar</div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-icon slot="start" :icon="calendarOutline" /><ion-label class="ion-text-wrap">Calendar on your iPhone<span class="sub">Saved trips, service, document and maintenance dates, kept up to date</span></ion-label>
        <ion-toggle slot="end" :checked="!!settings.calToken" @ionChange="(e) => toggleCal(e.detail.checked)" aria-label="Calendar feed" /></ion-item>
      <ion-item v-if="settings.calToken" :href="calUrl()" :detail="false" button><ion-icon slot="start" :icon="addCircleOutline" color="primary" /><ion-label color="primary">Add to Calendar</ion-label></ion-item>
    </ion-list>
    <p class="muted small note">Calendar subscribes and refreshes every few hours. The bridge keeps the dates for this; switch it off and they're deleted.</p>

    <div class="h">Read-only links</div>
    <p class="muted small note" style="margin-top:0">For family, or a smart home: the charge, range, lock state{{ "" }} and, if you want, where the car is. No commands, no key. Each link works until you switch it off.</p>
    <ion-list v-if="(settings.shares || []).length" class="inset" lines="full">
      <template v-for="l in settings.shares" :key="l.token">
        <ion-item>
          <ion-icon slot="start" :icon="peopleOutline" />
          <ion-label class="ion-text-wrap">{{ l.name }}<span class="sub">{{ l.location ? "With location" : "Without location" }}{{ l.expires ? ` · until ${new Date(l.expires).toLocaleDateString()}` : "" }}</span></ion-label>
          <ion-button slot="end" size="small" class="soft" @click="send(l)">Share</ion-button>
          <ion-button slot="end" size="small" class="soft-danger" @click="revoke(l)">Stop</ion-button>
        </ion-item>
        <ion-item v-if="showHa === l.token" class="ha">
          <div class="haBox"><p class="muted small">Home Assistant, in configuration.yaml (updates every 15 minutes):</p><pre>{{ haYaml(l) }}</pre>
            <ion-button size="small" class="soft" @click="copy(haYaml(l), 'Home Assistant setup')">Copy</ion-button></div>
        </ion-item>
        <ion-item v-else button :detail="false" @click="showHa = l.token"><ion-label color="primary" class="small">Home Assistant setup for this link</ion-label></ion-item>
      </template>
    </ion-list>
    <ion-list class="inset" lines="full">
      <ion-item><ion-input v-model="nl.name" label="Who it's for" label-placement="stacked" placeholder="Like Maria, or Home Assistant" maxlength="40" /></ion-item>
      <ion-item><ion-label>Include where the car is</ion-label><ion-toggle slot="end" v-model="nl.location" aria-label="Include location" /></ion-item>
      <ion-item><ion-label>Works for</ion-label>
        <ion-segment slot="end" class="seg" :value="String(nl.days)" @ionChange="(e) => (nl.days = Number(e.detail.value))">
          <ion-segment-button value="1"><ion-label>1 day</ion-label></ion-segment-button><ion-segment-button value="30"><ion-label>30 days</ion-label></ion-segment-button><ion-segment-button value="0"><ion-label>Always</ion-label></ion-segment-button>
        </ion-segment></ion-item>
    </ion-list>
    <ion-button class="btn" expand="block" :disabled="busy || !nl.name.trim()" @click="create">Make a link</ion-button>
    <p class="muted small note">The bridge keeps your API key for each link so it can answer it, using the same short cache as the app. Stopping a link deletes it.</p>
  </div>
</template>
<script setup>
import { ref, reactive } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonToggle, IonButton, IonInput, IonSegment, IonSegmentButton } from "@ionic/vue";
import { calendarOutline, addCircleOutline, peopleOutline } from "ionicons/icons";
import { settings, toast, carName } from "../../lib/store.js";
import { calUrl, calEnable, calDisable, makeLink, revokeLink, viewUrl, dataUrl } from "../../lib/share.js";

const busy = ref(false), showHa = ref(null);
const nl = reactive({ name: "", location: true, days: 0 });
async function toggleCal(on) { try { on ? await calEnable() : await calDisable(); toast(on ? "Calendar ready: tap Add to Calendar" : "Calendar feed off and deleted", "ok"); } catch (e) { toast(e.message, "bad"); } }
async function create() {
  busy.value = true;
  try { const l = await makeLink({ name: nl.name.trim(), location: nl.location, days: nl.days || null }); nl.name = ""; await send(l); }
  catch (e) { if (!e.handled) toast(e.message, "bad"); } finally { busy.value = false; }
}
async function send(l) {
  const url = viewUrl(l.token), text = `${carName()}: charge, range${l.location ? " and where it is" : ""}, from mySkoda`;
  try { if (navigator.share) await navigator.share({ title: carName(), text, url }); else { await navigator.clipboard.writeText(url); toast("Link copied", "ok"); } } catch {}
}
async function revoke(l) { await revokeLink(l.token); toast(`${l.name}'s link stopped`, "ok"); }
const slug = () => (carName() || "car").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "car";
const haYaml = (l) => `rest:
  - resource: ${dataUrl(l.token)}
    scan_interval: 900
    sensor:
      - name: "${carName()} battery"
        unique_id: myskoda_${slug()}_battery
        value_template: "{{ value_json.socPct }}"
        unit_of_measurement: "%"
        device_class: battery
      - name: "${carName()} range"
        unique_id: myskoda_${slug()}_range
        value_template: "{{ value_json.rangeKm }}"
        unit_of_measurement: "km"
    binary_sensor:
      - name: "${carName()} charging"
        unique_id: myskoda_${slug()}_charging
        value_template: "{{ value_json.charging }}"
        device_class: battery_charging
      - name: "${carName()} unlocked"
        unique_id: myskoda_${slug()}_unlocked
        value_template: "{{ not value_json.locked }}"
        device_class: lock`;
async function copy(t, what) { try { await navigator.clipboard.writeText(t); toast(`${what} copied`, "ok"); } catch { toast("Couldn't copy", "bad"); } }
</script>
<style scoped>
.note { margin: 0 var(--s1) var(--s2); }
.seg { width: 220px; }
.haBox { width: 100%; padding: var(--s2) 0; display: grid; gap: var(--s2); justify-items: start; }
.haBox pre { margin: 0; width: 100%; overflow-x: auto; font-size: 11px; background: var(--surface2); padding: var(--s3); border-radius: 10px; }
.small { font-size: 14px; }
</style>
