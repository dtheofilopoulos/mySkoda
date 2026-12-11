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
      <ion-item>
        <ion-icon slot="start" :icon="keyOutline" />
        <ion-label>{{ settings.apiKey ? `API key ${keyHint(settings.apiKey)}` : "No API key yet" }}</ion-label>
        <ion-button slot="end" class="soft" size="small" @click="keyBox = !keyBox">{{ settings.apiKey ? (keyBox ? "Cancel" : "Change") : "Add" }}</ion-button>
      </ion-item>
      <ion-item v-if="chips.length" lines="full"><div class="chips pad">
        <span v-for="c in chips" :key="c.t" class="chip" :class="c.k">{{ c.t }}</span></div></ion-item>
      <template v-if="keyBox">
        <ion-item><ion-input v-model="f.key" label="New API key" label-placement="stacked" placeholder="Paste the key from the MyŠkoda app" autocomplete="off" autocapitalize="off" spellcheck="false" /></ion-item>
        <ion-item v-if="S.vehicles.length <= 1"><ion-input v-model="f.vinTxt" label="VIN" label-placement="stacked" :maxlength="17" autocapitalize="characters" spellcheck="false" /></ion-item>
        <ion-item button detail href="https://go.skoda.eu/api-keys" target="_blank"><ion-label color="primary">Create a key in the MyŠkoda app</ion-label></ion-item>
      </template>
    </ion-list>

    <div class="h">Charging</div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-input v-model="f.priceAc" type="text" inputmode="decimal" label="Price per kWh, AC" label-placement="stacked" placeholder="0.20" autocomplete="off" /></ion-item>
      <ion-item><ion-input v-model="f.priceDc" type="text" inputmode="decimal" label="Price per kWh, DC" label-placement="stacked" placeholder="0.55" autocomplete="off" /></ion-item>
      <ion-item><ion-input v-model="f.batt" type="text" inputmode="decimal" label="Usable battery (kWh)" label-placement="stacked" :placeholder="battPh" autocomplete="off" /></ion-item>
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

    <ion-button class="btn" expand="block" @click="saveAll">Save</ion-button>
    <ion-button class="btn soft-danger" expand="block" @click="logout">Sign out completely</ion-button>
    <p class="small center muted" style="margin:0">mySkoda {{ VERSION }}</p>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from "vue";
import { IonList, IonItem, IonInput, IonLabel, IonIcon, IonButton, IonToggle, IonSelect, IonSelectOption, IonSegment, IonSegmentButton } from "@ionic/vue";
import { keyOutline, personCircleOutline } from "ionicons/icons";
import { S, settings, save, toast, VERSION, keyHint, batteryKwh, newApi, makeApi, start, signOutAll, api, dec, setTheme, quotaNow } from "../../lib/store.js";
import { day } from "../../lib/format.js";

const f = reactive({ name: settings.carName, plate: settings.plate, vin: settings.vin, vinTxt: settings.vin, key: "", priceAc: settings.priceAc, priceDc: settings.priceDc,
  batt: settings.batteryKwh, email: settings.email, pw: "" });
const keyBox = ref(!settings.apiKey), extrasForm = ref(false), signing = ref(false);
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
  if (settings.vin) out.push({ t: settings.vin, k: "off" });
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
function saveAll() {
  const pa = decStr(f.priceAc), pd = decStr(f.priceDc), b = decStr(f.batt);
  if (pa === null || pd === null) return toast("Prices are numbers, like 0.25 or 0,25.", "bad");
  if (b === null || (b && (Number(b) < 10 || Number(b) > 150))) return toast("Battery size is between 10 and 150 kWh.", "bad");
  const vin = (S.vehicles.length > 1 ? f.vin : f.vinTxt || "").trim().toUpperCase();
  if (vin && !/^[A-Z0-9]{17}$/.test(vin)) return toast("A VIN has 17 letters and numbers.", "bad");
  const changedCar = (f.key || "").trim() || (vin && vin !== settings.vin);
  Object.assign(settings, { carName: (f.name || "").trim(), plate: (f.plate || "").trim().toUpperCase(), priceAc: pa, priceDc: pd, batteryKwh: b });
  if ((f.key || "").trim()) settings.apiKey = f.key.trim();
  if (vin) settings.vin = vin;
  save(); S.modal = null;
  if (changedCar) reload(); else toast("Saved", "ok");
}
async function logout() { if (api?.logout) await api.logout(); signOutAll(); }
</script>
<style scoped>
.chips.pad { padding: var(--s3) 0; }
</style>
