<template>
  <div class="sheet">
    <div class="h" data-sec="car">Your car</div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-input v-model="f.name" label="Name" label-placement="stacked" :maxlength="40" :placeholder="S.data?.vehicle?.name || 'From Škoda'" /></ion-item>
      <ion-item><ion-input v-model="f.plate" label="Number plate" label-placement="stacked" :maxlength="15" autocapitalize="characters" spellcheck="false" :placeholder="S.data?.vehicle?.plate || 'IKX-1234'" /></ion-item>
      <ion-item v-if="S.vehicles.length > 1">
        <ion-select v-model="f.vin" label="Vehicle" interface="action-sheet">
          <ion-select-option v-for="v in S.vehicles" :key="v.vin" :value="v.vin">{{ v.name || v.title || v.vin }}</ion-select-option>
        </ion-select>
      </ion-item>
      <ion-item><ion-input v-model="f.batt" type="text" inputmode="decimal" label="Usable battery (kWh)" label-placement="stacked" :placeholder="battPh" autocomplete="off" /></ion-item>
      <ion-item><ion-input v-model="f.official" type="text" inputmode="numeric" label="Official range, WLTP (km)" label-placement="stacked" :placeholder="officialGuess() ? `${officialGuess()} (Škoda's figure for your model)` : 'From your registration papers, like 574'" autocomplete="off" /></ion-item>
    </ion-list>

    <ion-list class="inset" lines="full" style="margin-top:calc(-1 * var(--s2))">
      <ion-item button detail @click="S.modal = 'cars'"><ion-icon slot="start" :icon="carSportOutline" /><ion-label class="ion-text-wrap">Your cars<span class="sub">{{ (settings.cars || []).length || S.vehicles.length > 1 ? "Switch, or add another" : "Add another car" }}</span></ion-label></ion-item>
    </ion-list>

    <div class="h" data-sec="costs">Charging and costs</div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-input v-model="f.priceAc" type="text" inputmode="decimal" label="Price per kWh, AC" label-placement="stacked" placeholder="0.20" autocomplete="off" /></ion-item>
      <ion-item><ion-input v-model="f.priceDc" type="text" inputmode="decimal" label="Price per kWh, DC" label-placement="stacked" placeholder="0.55" autocomplete="off" /></ion-item>
      <ion-item><ion-input v-model="f.night" type="text" inputmode="decimal" label="Night price per kWh (optional)" label-placement="stacked" placeholder="Cheaper home rate, e.g. 0.12" autocomplete="off" /></ion-item>
      <ion-item v-if="f.night">
        <ion-label>Night hours</ion-label>
        <span slot="end" class="hours"><input type="time" v-model="f.nightStart" aria-label="Night rate starts" /><span class="muted">–</span><input type="time" v-model="f.nightEnd" aria-label="Night rate ends" /></span>
      </ion-item>
      <ion-item><ion-label class="ion-text-wrap">Your charging networks<span class="sub">Trip plans stop at these whenever one is in reach; marked near the car</span></ion-label></ion-item>
      <ion-item lines="full"><div class="chips pad"><button v-for="n in NETWORKS" :key="n.id" class="chip" :class="(settings.networks || []).includes(n.id) ? 'acc' : 'off'" @click="toggleNet(n.id)">{{ n.label }}</button></div></ion-item>
      <ion-item><ion-label class="ion-text-wrap">The car has a heat pump<span class="sub">An option on the Elroq: heating then draws about half as much in the cold, so winter trip plans count less for it</span></ion-label>
        <ion-toggle slot="end" :checked="!!settings.heatPump" @ionChange="settings.heatPump = $event.detail.checked; save()" aria-label="The car has a heat pump" /></ion-item>
      <ion-item><ion-input v-model="f.budget" type="text" inputmode="decimal" label="Monthly energy budget (optional)" label-placement="stacked" placeholder="Like 40" autocomplete="off" /></ion-item>
    </ion-list>

    <div class="h" data-sec="tolls">Motorway tolls</div>
    <ion-list class="inset" lines="full">
      <TollPasses />
    </ion-list>
    <p class="muted small" style="margin:calc(-1 * var(--s2)) var(--s1) var(--s3)">Trip plans add up the tolls on the road at the prices for a car on the day of the trip (next year's from 1 January, where announced). Any e-pass opens the e-pass lanes on every motorway, but its discounts only count on its own motorway.</p>

    <template v-if="N.available">
      <div class="h" data-sec="notify">Notifications and automations</div>
      <ion-list class="inset" lines="full">
        <ion-item button detail @click="S.modal = 'notify'"><ion-icon slot="start" :icon="notificationsOutline" />
          <ion-label class="ion-text-wrap">Notifications<span class="sub">{{ N.on ? `On · ${(settings.notifyEvents || []).length} kinds` : "Off" }}</span></ion-label></ion-item>
        <ion-item button detail @click="S.modal = 'limits'"><ion-icon slot="start" :icon="calendarOutline" />
          <ion-label class="ion-text-wrap">Charge limit by weekday<span class="sub">{{ (settings.limitRules || []).length ? `${settings.limitRules.length} rule${settings.limitRules.length === 1 ? "" : "s"}` : "Like 100 % on Fridays" }}</span></ion-label></ion-item>
      </ion-list>
    </template>

    <div class="h" data-sec="api">Škoda's official API</div>
    <ion-list class="inset" lines="full">
      <!-- a saved key shows as dots plus its last four characters; typing replaces it -->
      <ion-item>
        <ion-input v-model="f.key" label="API key" label-placement="stacked" :placeholder="settings.apiKey ? keyHint(settings.apiKey) : 'Paste the key from the MyŠkoda app'"
          autocomplete="off" autocapitalize="off" spellcheck="false" />
      </ion-item>
      <ion-item v-if="S.vehicles.length <= 1"><ion-input class="pv" v-model="f.vinTxt" label="VIN" label-placement="stacked" :maxlength="17" autocapitalize="characters" spellcheck="false" /></ion-item>
      <ion-item v-if="chips.length" lines="full"><div class="chips pad">
        <span v-for="c in chips" :key="c.t" class="chip" :class="c.k">{{ c.t }}</span></div></ion-item>
      <ion-item button detail href="https://go.skoda.eu/api-keys" target="_blank"><ion-icon slot="start" :icon="keyOutline" /><ion-label color="primary">Create a key in the MyŠkoda app</ion-label></ion-item>
    </ion-list>

    <div class="h" data-sec="extras">Škoda ID sign-in</div>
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

    <div class="h" data-sec="app">Using the app</div>
    <ion-list class="inset" lines="full">
      <ion-item button detail @click="S.modal = 'shortcuts'"><ion-icon slot="start" :icon="micOutline" /><ion-label class="ion-text-wrap">Siri and Shortcuts<span class="sub">"Hey Siri, warm up the car", from the Home Screen or the Action Button</span></ion-label></ion-item>
      <ion-item v-if="badgeSupported()"><ion-icon slot="start" :icon="notificationsCircleOutline" /><ion-label class="ion-text-wrap">Count on the app icon<span class="sub">How many notifications you haven't seen yet. Opening the app clears it</span></ion-label>
        <ion-toggle slot="end" :checked="settings.badge !== false" @ionChange="(e) => setBadge(e.detail.checked)" aria-label="Count on the app icon" /></ion-item>
      <ion-item v-if="canSpeak()"><ion-icon slot="start" :icon="volumeHighOutline" /><ion-label class="ion-text-wrap">Spoken tips<span class="sub">On a trip, the next charging stop and any warning, read out through the car (CarPlay or Bluetooth) while mySkoda is open. With mySkoda closed, iPhone can read its notifications in CarPlay: iPhone Settings › Notifications › Announce Notifications</span></ion-label>
        <ion-toggle slot="end" :checked="settings.speak !== false" @ionChange="(e) => setSpeak(e.detail.checked)" aria-label="Spoken tips" /></ion-item>
      <ion-item><ion-icon slot="start" :icon="mapOutline" /><ion-label class="nowrap">Directions in</ion-label>
        <ion-segment slot="end" class="seg2" :value="settings.mapsApp || 'apple'" @ionChange="(e) => { settings.mapsApp = e.detail.value; save(); }">
          <ion-segment-button value="apple"><ion-label>Apple</ion-label></ion-segment-button><ion-segment-button value="google"><ion-label>Google</ion-label></ion-segment-button>
        </ion-segment></ion-item>
    </ion-list>

    <div class="h" data-sec="look">Appearance</div>
    <ion-segment :value="settings.theme || 'system'" @ionChange="(e) => setTheme(e.detail.value === 'system' ? '' : e.detail.value)">
      <ion-segment-button value="system"><ion-label>System</ion-label></ion-segment-button>
      <ion-segment-button value="light"><ion-label>Light</ion-label></ion-segment-button>
      <ion-segment-button value="dark"><ion-label>Dark</ion-label></ion-segment-button>
    </ion-segment>
    <ion-list class="inset" lines="full">
      <ion-item><ion-icon slot="start" :icon="appsOutline" /><ion-label class="ion-text-wrap">App icon<span class="sub">For when you add mySkoda to your Home Screen</span></ion-label>
        <div slot="end" class="icons">
          <button v-for="o in ['car', 'bolt']" :key="o" :class="['ico', { on: (settings.appIcon || 'car') === o }]" :aria-label="o === 'bolt' ? 'Charging bolt' : 'Car'" @click="setIcon(o)"><img :src="o === 'bolt' ? 'bolt-icon-192.png' : 'icon-192.png'" alt="" /></button>
        </div></ion-item>
    </ion-list>

    <div class="h" data-sec="security">Privacy and security</div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-icon slot="start" :icon="shieldCheckmarkOutline" /><ion-label class="ion-text-wrap">Check it's you before car commands<span class="sub">While the car is parked and locked, climate, window heating, horn and lights, and waking the car ask for Face ID first (a confirmation where Face ID isn't available). Unlocking always asks, and needs your S-PIN too.</span></ion-label>
        <ion-toggle slot="end" :checked="settings.verifyCmds !== false" @ionChange="(e) => { settings.verifyCmds = e.detail.checked; if (!e.detail.checked) settings.cmdKey = ''; save(); }" aria-label="Check it's you before car commands" /></ion-item>
      <ion-item v-if="vaultOk"><ion-icon slot="start" :icon="keyOutline" /><ion-label class="ion-text-wrap">Face ID instead of the S-PIN<span class="sub">{{ settings.spinVault?.ct ? "On: unlocking, locking and auxiliary heating ask Face ID, not the S-PIN. It's kept on this phone, encrypted with a key only Face ID gives; never in backups or sync" : "Type your S-PIN once; it's kept on this phone encrypted with a key only Face ID gives (a passkey), never in backups or sync. Needs iOS 18 or later" }}</span></ion-label>
        <ion-toggle slot="end" :key="'v' + vRev" :checked="!!settings.spinVault?.ct" @ionChange="(e) => spinToggle(e.detail.checked)" aria-label="Face ID instead of the S-PIN" /></ion-item>
      <ion-item v-if="faceSupported()"><ion-icon slot="start" :icon="lockClosedOutline" /><ion-label class="ion-text-wrap">Lock with Face ID<span class="sub">When the app opens, and after 5 minutes away. iPhone shows a passkey sheet first: web apps can only reach Face ID that way</span></ion-label>
        <ion-toggle slot="end" :key="'f' + fRev" :checked="!!settings.faceLock" @ionChange="(e) => faceToggle(e.detail.checked)" aria-label="Lock with Face ID" /></ion-item>
      <ion-item><ion-icon slot="start" :icon="eyeOffOutline" /><ion-label class="ion-text-wrap">Privacy mode<span class="sub">Blur where the car is, the plate and the VIN, for screenshots</span></ion-label>
        <ion-toggle slot="end" v-model="settings.privacy" @ionChange="save" aria-label="Privacy mode" /></ion-item>
    </ion-list>

    <div class="h" data-sec="data">Your data</div>
    <ion-list class="inset" lines="full">
      <ion-item button detail @click="S.modal = 'sync'"><ion-icon slot="start" :icon="syncOutline" /><ion-label class="ion-text-wrap">Sync your devices<span class="sub">{{ settings.syncId ? "On, end-to-end encrypted" : "iPhone and iPad, end-to-end encrypted" }}</span></ion-label></ion-item>
      <ion-item button detail @click="S.modal = 'share'"><ion-icon slot="start" :icon="shareSocialOutline" /><ion-label class="ion-text-wrap">Share and connect<span class="sub">Calendar, links for family, Home Assistant</span></ion-label></ion-item>
      <ion-item button detail @click="backup"><ion-icon slot="start" :icon="cloudDownloadOutline" /><ion-label>Back up<span class="sub">Charging and odometer logs, prices, notes and settings</span></ion-label></ion-item>
      <ion-item button detail @click="pickFile"><ion-icon slot="start" :icon="cloudUploadOutline" /><ion-label>Restore from a backup</ion-label></ion-item>
    </ion-list>
    <input ref="fileIn" type="file" accept="application/json,.json" hidden @change="restore" />

    <ion-button class="btn" expand="block" @click="saveAll()">Save</ion-button>
    <ion-button class="btn soft-danger" expand="block" @click="logout">Sign out completely</ion-button>
    <p class="small center muted" style="margin:0">mySkoda {{ VERSION }}</p>
  </div>
</template>

<script setup>
import { canSpeak, setSpeak } from "../../lib/speak.js";
import TollPasses from "../TollPasses.vue";
import { computed, reactive, ref, onBeforeUnmount, onMounted } from "vue";
import { IonList, IonItem, IonInput, IonLabel, IonIcon, IonButton, IonToggle, IonSelect, IonSelectOption, IonSegment, IonSegmentButton } from "@ionic/vue";
import { shieldCheckmarkOutline, volumeHighOutline, micOutline, keyOutline, personCircleOutline, cloudDownloadOutline, cloudUploadOutline, notificationsOutline, calendarOutline, notificationsCircleOutline, lockClosedOutline, eyeOffOutline, shareSocialOutline, carSportOutline, syncOutline, mapOutline, appsOutline } from "ionicons/icons";
import { N, checkNotify } from "../../lib/notify.js";
import { NETWORKS } from "../../lib/registry.js";
import { forgetAll } from "../../lib/share.js";
import { badgeSupported, setBadge, faceSupported, enableLock, disableLock } from "../../lib/device.js";
import { officialGuess } from "../../lib/insights.js";
import { backupJson, restoreJson, shareFile } from "../../lib/extra.js";
import { S, settings, save, toast, VERSION, keyHint, batteryKwh, newApi, makeApi, start, signOutAll, api, dec, setTheme, quotaNow, applyAppIcon } from "../../lib/store.js";
function setIcon(o) { settings.appIcon = o; save(); applyAppIcon(); toast("On iPhone: Share › Add to Home Screen to use it (then remove the old icon)."); }
import { day } from "../../lib/format.js";

const f = reactive({ name: settings.carName, plate: settings.plate, vin: settings.vin, vinTxt: settings.vin, key: "", priceAc: settings.priceAc, priceDc: settings.priceDc, night: settings.nightPrice, nightStart: settings.nightStart || "00:00", nightEnd: settings.nightEnd || "07:00",
  batt: settings.batteryKwh, official: settings.officialKm, budget: settings.monthBudget, email: settings.email, pw: "" });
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
  if (extrasOn.value && !on) { settings.access = ""; settings.refresh = ""; save(); S.modal = null; reload(); toast("Signed out of your Škoda ID"); return; }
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
    toast("Signed in with your Škoda ID", "ok");
  } catch (e) { if (!e.handled) toast(e.message, "bad"); }
  finally { signing.value = false; }
}
checkNotify();
const fRev = ref(0);
function toggleNet(id) { const set = new Set(settings.networks || []); set.has(id) ? set.delete(id) : set.add(id); settings.networks = [...set]; save(); }
async function faceToggle(on) {
  try { if (on) { await enableLock(); toast("Face ID lock on", "ok"); } else { disableLock(); toast("Face ID lock off", "ok"); } }
  catch (e) { if (e?.name !== "NotAllowedError") toast(e.message || "Couldn't set up Face ID.", "bad"); settings.faceLock = false; fRev.value++; }
}
const fileIn = ref(null);
const backup = () => shareFile(`mySkoda-backup-${new Date().toISOString().slice(0, 10)}.json`, backupJson(), "application/json");
const pickFile = () => fileIn.value?.click();
async function restore(e) {
  const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
  try { const n = restoreJson(await file.text()); toast(`Restored ${n} item${n === 1 ? "" : "s"}. Reloading…`, "ok"); setTimeout(() => location.reload(), 1200); }
  catch (err) { toast(err.message, "bad"); }
}
// Switches save as you flip them; the typed fields save when you tap Save or close Settings.
// A new API key or VIN only takes effect with Save, because it reloads the app.
let saved = false;
function saveAll(quiet = false) {
  const pa = decStr(f.priceAc), pd = decStr(f.priceDc), b = decStr(f.batt), np = decStr(f.night);
  if (np === null) return toast("The night price is a number, like 0.12 or 0,12.", "bad");
  if (pa === null || pd === null) return toast("Prices are numbers, like 0.25 or 0,25.", "bad");
  if (b === null || (b && (Number(b) < 10 || Number(b) > 150))) return toast("Battery size is between 10 and 150 kWh.", "bad");
  const ok = decStr(f.official), bud = decStr(f.budget);
  if (ok === null || (ok && (Number(ok) < 100 || Number(ok) > 1000))) return toast("The official range is in km, between 100 and 1000.", "bad");
  if (bud === null) return toast("The budget is a number, like 40.", "bad");
  const vin = (S.vehicles.length > 1 ? f.vin : f.vinTxt || "").trim().toUpperCase();
  if (vin && !/^[A-Z0-9]{17}$/.test(vin)) return toast("A VIN has 17 letters and numbers.", "bad");
  const changedCar = (f.key || "").trim() || (vin && vin !== settings.vin);
  if (quiet && changedCar) { toast("Your new API key or VIN isn't saved yet: open Settings and tap Save.", "bad"); }
  Object.assign(settings, { carName: (f.name || "").trim(), plate: (f.plate || "").trim().toUpperCase(), priceAc: pa, priceDc: pd, batteryKwh: b,
    nightPrice: np, nightStart: np ? f.nightStart : "", nightEnd: np ? f.nightEnd : "", officialKm: ok, monthBudget: bud });
  saved = true;
  if (quiet) { save(); return; }
  if ((f.key || "").trim()) settings.apiKey = f.key.trim();
  if (vin) settings.vin = vin;
  save(); S.modal = null;
  if (changedCar) reload(); else toast("Saved", "ok");
}
const startF = JSON.stringify(f);
onBeforeUnmount(() => { if (!saved && settings.apiKey && JSON.stringify(f) !== startF) saveAll(true); });
async function logout() { saved = true; await forgetAll().catch(() => {}); if (api?.logout) await api.logout(); signOutAll(); }

// Face ID in place of the S-PIN (lib/spinVault.js)
const vaultOk = ref(false), vRev = ref(0);
import("../../lib/spinVault.js").then((m) => m.vaultSupported()).then((ok) => { vaultOk.value = ok || !!settings.spinVault?.ct; });
async function spinToggle(on) {
  const m = await import("../../lib/spinVault.js");
  if (!on) { if (settings.spinVault?.ct) { m.forgetSpin(); toast("The S-PIN is no longer kept: you'll type it again", "ok"); } return; }
  if (settings.spinVault?.ct) return;
  try { if (await m.enrollSpin()) toast("Face ID now gives your S-PIN", "ok"); }
  catch (e) { toast(e.message || "Couldn't set it up.", "bad"); }
  vRev.value++;
}
// opened for one part (from Find, or a link): scroll to it and mark it for a moment
onMounted(() => {
  const sec = typeof S.modalArg === "string" ? S.modalArg : null; if (!sec) return;
  setTimeout(() => { const el = document.querySelector(`ion-modal [data-sec="${sec}"]`); if (!el) return; el.scrollIntoView({ block: "start", behavior: "smooth" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1600); }, 350);
});
</script>
<style scoped>
.seg2 { width: 170px; }
.hours { display: flex; align-items: center; gap: 6px; }
.hours input { background: var(--surface2); color: var(--text); border: 0; border-radius: 10px; height: 34px; padding: 0 8px; font: inherit; }
.chips.pad { padding: var(--s3) 0; display: flex; flex-wrap: wrap; gap: 6px; }
.chips.pad .chip { border: 0; cursor: pointer; }
.note { margin: 0 var(--s1) var(--s2); }
.nowrap { white-space: nowrap; flex: 0 0 auto; margin-right: 12px; }
.icons { display: flex; gap: 10px; }
.ico { padding: 0; border: 2px solid transparent; border-radius: 14px; background: none; line-height: 0; }
.ico img { width: 48px; height: 48px; border-radius: 11px; }
.ico.on { border-color: var(--accent); }
</style>
