<template>
  <div class="sheet">
    <div class="h">Your car</div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-input v-model="f.name" label="Name" label-placement="stacked" :maxlength="40" :placeholder="S.data?.vehicle?.name || 'From Škoda'" /></ion-item>
      <ion-item><ion-input v-model="f.plate" label="Number plate" label-placement="stacked" :maxlength="15" autocapitalize="characters" spellcheck="false" :placeholder="S.data?.vehicle?.plate || 'IKX-1234'" /></ion-item>
      <ion-item v-if="S.vehicles.length > 1">
        <ion-select v-model="f.vin" label="Vehicle" interface="action-sheet">
          <ion-select-option v-for="v in S.vehicles" :key="v.vin" :value="v.vin">{{ v.name || v.title || v.vin }}</ion-select-option>
        </ion-select>
      </ion-item>
    </ion-list>

    <div class="h">Appearance</div>
    <ion-segment :value="settings.theme || 'system'" @ionChange="(e) => setTheme(e.detail.value === 'system' ? '' : e.detail.value)">
      <ion-segment-button value="system"><ion-label>System</ion-label></ion-segment-button>
      <ion-segment-button value="light"><ion-label>Light</ion-label></ion-segment-button>
      <ion-segment-button value="dark"><ion-label>Dark</ion-label></ion-segment-button>
    </ion-segment>

    <div class="h">Škoda's official API</div>
    <ion-list class="inset" lines="full">
      <!-- a saved key shows as dots plus its last four characters; typing replaces it -->
      <ion-item>
        <ion-input v-model="f.key" label="API key" label-placement="stacked" :placeholder="settings.apiKey ? keyHint(settings.apiKey) : 'Paste the key from the MyŠkoda app'"
          autocomplete="off" autocapitalize="off" spellcheck="false" />
      </ion-item>
      <ion-item v-if="S.vehicles.length <= 1"><ion-input v-model="f.vinTxt" label="VIN" label-placement="stacked" :maxlength="17" autocapitalize="characters" spellcheck="false" /></ion-item>
      <ion-item v-if="chips.length" lines="full"><div class="chips pad">
        <span v-for="c in chips" :key="c.t" class="chip" :class="c.k">{{ c.t }}</span></div></ion-item>
      <ion-item button detail href="https://go.skoda.eu/api-keys" target="_blank"><ion-icon slot="start" :icon="keyOutline" /><ion-label color="primary">Create a key in the MyŠkoda app</ion-label></ion-item>
    </ion-list>

    <div class="h">Charging</div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-input v-model="f.priceAc" type="text" inputmode="decimal" label="Price per kWh, AC" label-placement="stacked" placeholder="0.20" autocomplete="off" /></ion-item>
      <ion-item><ion-input v-model="f.priceDc" type="text" inputmode="decimal" label="Price per kWh, DC" label-placement="stacked" placeholder="0.55" autocomplete="off" /></ion-item>
      <ion-item><ion-input v-model="f.batt" type="text" inputmode="decimal" label="Usable battery (kWh)" label-placement="stacked" :placeholder="battPh" autocomplete="off" /></ion-item>
      <ion-item><ion-input v-model="f.night" type="text" inputmode="decimal" label="Night price per kWh (optional)" label-placement="stacked" placeholder="Cheaper home rate, e.g. 0.12" autocomplete="off" /></ion-item>
      <ion-item v-if="f.night">
        <ion-label>Night hours</ion-label>
        <span slot="end" class="hours"><input type="time" v-model="f.nightStart" aria-label="Night rate starts" /><span class="muted">–</span><input type="time" v-model="f.nightEnd" aria-label="Night rate ends" /></span>
      </ion-item>
    </ion-list>

    <div class="h">Extras</div>
    <ion-list class="inset" lines="full">
      <ion-item>
        <ion-icon slot="start" :icon="personCircleOutline" />
        <ion-label>Škoda ID<span v-if="extrasOn" class="sub">{{ settings.email }}</span></ion-label>
        <ion-toggle slot="end" :checked="extrasOn || extrasForm" class="tone-accent" aria-label="Extras with your Škoda ID" @ionChange="(e) => onExtras(e.detail.checked)" />
      </ion-item>
      <ion-item lines="full"><div class="chips pad"><span v-for="t in ['Lock', 'Honk', 'Trips', 'History', 'Timers', 'Service']" :key="t" class="chip" :class="{ off: !extrasOn }">{{ t }}</span></div></ion-item>
      <template v-if="extrasForm && !extrasOn">
        <ion-item><ion-input v-model="f.email" type="email" label="Email" label-placement="stacked" autocomplete="username" /></ion-item>
        <ion-item><ion-input v-model="f.pw" type="password" label="Password" label-placement="stacked" autocomplete="current-password" /></ion-item>
        <ion-item button :detail="false" @click="signIn" :disabled="signing"><ion-label color="primary">{{ signing ? "Signing in…" : "Sign in" }}</ion-label></ion-item>
      </template>
    </ion-list>
    <p v-if="extrasForm && !extrasOn" class="muted small" style="margin:0 var(--s1)">Password goes only to Škoda, never saved.</p>

    <template v-if="N.available">
      <div class="h">Notifications</div>
      <ion-list class="inset" lines="full">
        <ion-item>
          <ion-icon slot="start" :icon="notificationsOutline" />
          <ion-label class="ion-text-wrap">Notifications<span class="sub">{{ N.on ? (N.lastCheck ? `Last check ${ago(new Date(N.lastCheck).toISOString())}` : "On · the first check runs within 15 minutes") : "Off" }}</span></ion-label>
          <ion-toggle slot="end" :key="'n' + nRev" :checked="N.on" :disabled="N.busy || !!blocker" @ionChange="toggleNotify($event.detail.checked)" aria-label="Notifications" />
        </ion-item>
        <template v-if="N.on">
          <ion-item v-for="e in EVENT_LABELS" :key="e.id">
            <ion-label class="ion-text-wrap">{{ e.label }}<span class="sub">{{ e.sub }}</span></ion-label>
            <ion-toggle slot="end" :key="e.id + nRev" :checked="eventOn(e.id)" @ionChange="pickEvent(e.id, $event.detail.checked)" :aria-label="e.label" />
          </ion-item>
          <ion-item button :detail="false" @click="sendTest"><ion-label color="primary">Send a test notification</ion-label></ion-item>
        </template>
      </ion-list>
      <p class="muted small note">{{ blocker || "While this is on, the bridge keeps your API key so it can look at the car every 15 minutes, using up to 4 of Škoda's 20 hourly requests (fewer when the app has just looked). Turn it off and the bridge deletes the key." }}</p>
      <p v-if="N.error && N.on" class="notice">Last check failed: {{ N.error }}</p>
    </template>

    <div class="h">Your data</div>
    <ion-list class="inset" lines="full">
      <ion-item button detail @click="backup"><ion-icon slot="start" :icon="cloudDownloadOutline" /><ion-label>Back up<span class="sub">Charging and odometer logs, prices, notes and settings</span></ion-label></ion-item>
      <ion-item button detail @click="pickFile"><ion-icon slot="start" :icon="cloudUploadOutline" /><ion-label>Restore from a backup</ion-label></ion-item>
      <ion-item button detail @click="S.modal = 'shortcuts'"><ion-icon slot="start" :icon="micOutline" /><ion-label>Siri &amp; Shortcuts<span class="sub">Commands and a Home Screen widget</span></ion-label></ion-item>
    </ion-list>
    <input ref="fileIn" type="file" accept="application/json,.json" hidden @change="restore" />

    <ion-button class="btn" expand="block" @click="saveAll">Save</ion-button>
    <ion-button class="btn soft-danger" expand="block" @click="logout">Sign out completely</ion-button>
    <p class="small center muted" style="margin:0">mySkoda {{ VERSION }}</p>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from "vue";
import { IonList, IonItem, IonInput, IonLabel, IonIcon, IonButton, IonToggle, IonSelect, IonSelectOption, IonSegment, IonSegmentButton } from "@ionic/vue";
import { keyOutline, personCircleOutline, cloudDownloadOutline, cloudUploadOutline, micOutline, notificationsOutline } from "ionicons/icons";
import { N, EVENT_LABELS, checkNotify, enableNotify, disableNotify, setEvent, eventOn, testNotify, pushBlocker } from "../../lib/notify.js";
import { backupJson, restoreJson, shareFile } from "../../lib/extra.js";
import { S, settings, save, toast, VERSION, keyHint, batteryKwh, newApi, makeApi, start, signOutAll, api, dec, setTheme, quotaNow } from "../../lib/store.js";
import { day } from "../../lib/format.js";
import { ago } from "../../lib/store.js";

const f = reactive({ name: settings.carName, plate: settings.plate, vin: settings.vin, vinTxt: settings.vin, key: "", priceAc: settings.priceAc, priceDc: settings.priceDc, night: settings.nightPrice, nightStart: settings.nightStart || "00:00", nightEnd: settings.nightEnd || "07:00",
  batt: settings.batteryKwh, email: settings.email, pw: "" });
const extrasForm = ref(false), signing = ref(false);
const extrasOn = computed(() => !!settings.refresh);
const battPh = computed(() => { const b = batteryKwh(); return b?.est ? `${b.kwh} (estimate for your model)` : "77"; });
const chips = computed(() => {
  const d = S.data, out = [];
  if (d?.keyExpiresAt) out.push({ t: "Until " + day(d.keyExpiresAt), k: Date.parse(d.keyExpiresAt) - Date.now() < 14 * 864e5 ? "warn" : "" });
  const q = quotaNow();
  if (q?.remaining != null) {
    out.push({ t: `${q.remaining}/${q.limit ?? "?"} requests left`, k: q.remaining <= 5 ? "warn" : "off" });
    if (q.minutes) out.push({ t: `Resets in ${q.minutes} min`, k: "off" });
  }
  return out;
});
// "0,52" and "0.52" both work, whatever keyboard the phone shows
const decStr = (v) => { const s = String(v ?? "").trim(); if (!s) return ""; const n = dec(s); return n > 0 ? String(n) : null; };

function reload() { S.data = null; S.trips = null; S.week = null; S.history = null; S.plans = null; makeApi(); start(); }
function onExtras(on) {
  if (extrasOn.value && !on) { settings.access = ""; settings.refresh = ""; save(); S.modal = null; reload(); toast("Extras switched off"); return; }
  extrasForm.value = on;
}
async function signIn() {
  if (!f.email || !f.pw) return toast("Enter your Škoda ID email and password.", "bad");
  signing.value = true;
  try {
    const r = await newApi().login(f.email.trim(), f.pw);
    S.vehicles = r.vehicles || [];
    if (!settings.vin) settings.vin = S.vehicles[0]?.vin || "";
    save(); f.pw = ""; S.modal = null; reload();
    toast("Extras switched on", "ok");
  } catch (e) { if (!e.handled) toast(e.message, "bad"); }
  finally { signing.value = false; }
}
// notifications: only shown when the bridge offers them
const nRev = ref(0), blocker = ref("");
checkNotify().then(() => { blocker.value = N.available ? pushBlocker() : ""; });
async function toggleNotify(on) {
  try { on ? await enableNotify() : await disableNotify(); toast(on ? "Notifications on" : "Notifications off. The bridge no longer keeps your key.", "ok"); }
  catch (e) { if (!e.handled) toast(e.message, "bad"); nRev.value++; }
}
async function pickEvent(id, on) { try { await setEvent(id, on); } catch (e) { if (!e.handled) toast(e.message, "bad"); nRev.value++; } }
async function sendTest() { try { await testNotify(); toast("Sent. It should arrive in a few seconds.", "ok"); } catch (e) { if (!e.handled) toast(e.message, "bad"); } }
const fileIn = ref(null);
const backup = () => shareFile(`mySkoda-backup-${new Date().toISOString().slice(0, 10)}.json`, backupJson(), "application/json");
const pickFile = () => fileIn.value?.click();
async function restore(e) {
  const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
  try { const n = restoreJson(await file.text()); toast(`Restored ${n} item${n === 1 ? "" : "s"}. Reloading…`, "ok"); setTimeout(() => location.reload(), 1200); }
  catch (err) { toast(err.message, "bad"); }
}
function saveAll() {
  const pa = decStr(f.priceAc), pd = decStr(f.priceDc), b = decStr(f.batt), np = decStr(f.night);
  if (np === null) return toast("The night price is a number, like 0.12 or 0,12.", "bad");
  if (pa === null || pd === null) return toast("Prices are numbers, like 0.25 or 0,25.", "bad");
  if (b === null || (b && (Number(b) < 10 || Number(b) > 150))) return toast("Battery size is between 10 and 150 kWh.", "bad");
  const vin = (S.vehicles.length > 1 ? f.vin : f.vinTxt || "").trim().toUpperCase();
  if (vin && !/^[A-Z0-9]{17}$/.test(vin)) return toast("A VIN has 17 letters and numbers.", "bad");
  const changedCar = (f.key || "").trim() || (vin && vin !== settings.vin);
  Object.assign(settings, { carName: (f.name || "").trim(), plate: (f.plate || "").trim().toUpperCase(), priceAc: pa, priceDc: pd, batteryKwh: b,
    nightPrice: np, nightStart: np ? f.nightStart : "", nightEnd: np ? f.nightEnd : "" });
  if ((f.key || "").trim()) settings.apiKey = f.key.trim();
  if (vin) settings.vin = vin;
  save(); S.modal = null;
  if (changedCar) reload(); else toast("Saved", "ok");
}
async function logout() { if (api?.logout) await api.logout(); signOutAll(); }
</script>
<style scoped>
.hours { display: flex; align-items: center; gap: 6px; }
.hours input { background: var(--surface2); color: var(--text); border: 0; border-radius: 10px; height: 34px; padding: 0 8px; font: inherit; }
.chips.pad { padding: var(--s3) 0; }
.note { margin: 0 var(--s1) var(--s2); }
</style>
