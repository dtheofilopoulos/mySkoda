<template>
  <ion-page>
    <AppHeader />
    <ion-content :scroll-events="true">
      <Refresher />
      <div class="wrap" v-if="S.data">
        <div v-if="!p || p.lat == null" class="card empty"><ion-icon :icon="locationOutline" />
          <div>{{ S.data.connection?.inMotion ? "The car is being driven. Its position shows once it's parked." : "No parked position yet." }}</div>
          <div class="small">{{ S.data.errors?.position }}</div></div>
        <div v-else class="map-wrap">
          <iframe class="gmap pv" title="Where the car is parked" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
            :src="`https://maps.google.com/maps?q=${encodeURIComponent(ll)}&z=17&hl=en&output=embed`"></iframe>
          <div class="map-card">
            <div class="map-title">{{ carName() }}</div>
            <div class="map-addr pv">{{ p.address || ll }}</div>
            <div class="chips"><span class="chip">Parked{{ p.updated ? " · " + ago(p.updated) : "" }}</span><span v-if="dist" class="chip off">{{ dist }} away</span></div>
            <div class="map-actions">
              <template v-if="has('HONK_AND_FLASH')">
                <ion-button class="btn soft" size="small" @click="act('honk_flash', {}, 'Honk & flash')"><ion-icon slot="start" :icon="megaphoneOutline" />Honk</ion-button>
                <ion-button class="btn soft" size="small" @click="act('flash', {}, 'Flash')"><ion-icon slot="start" :icon="bulbOutline" />Flash</ion-button>
              </template>
              <span class="grow"></span>
              <ion-button fill="clear" :href="gUrl" target="_blank" aria-label="Directions in Google Maps"><ion-icon slot="icon-only" :icon="navigateOutline" /></ion-button>
              <ion-button fill="clear" :href="aUrl" target="_blank" aria-label="Directions in Apple Maps"><ion-icon slot="icon-only" :icon="mapOutline" /></ion-button>
              <ion-button fill="clear" @click="share" aria-label="Share location"><ion-icon slot="icon-only" :icon="shareOutline" /></ion-button>
            </div>
          </div>
        </div>
        <template v-if="p && p.lat != null">
          <div class="h">How far you can go</div>
          <ReachMap />

          <div class="h">Parking note</div>
          <div class="card note">
            <template v-if="note && !editing">
              <p v-if="note.old" class="notice">This note is from an earlier spot; the car has moved since.</p>
              <p v-if="note.text" class="note-text pv">{{ note.text }}</p>
              <img v-if="note.photo" :src="note.photo" alt="Parking photo" class="note-photo pv" />
              <div class="muted small">Saved {{ ago(new Date(note.at).toISOString()) }}</div>
              <div class="btnrow" style="margin-top:var(--s3)">
                <ion-button class="btn soft" size="small" @click="edit">Edit</ion-button>
                <ion-button class="btn soft-danger" size="small" @click="clearParking">Delete</ion-button>
              </div>
            </template>
            <template v-else>
              <textarea v-model="draft" class="ta" rows="2" placeholder="Level −2, spot 47, near the lifts" maxlength="200"></textarea>
              <img v-if="draftPhoto" :src="draftPhoto" alt="" class="note-photo pv" />
              <div class="btnrow" style="margin-top:var(--s3)">
                <ion-button class="btn soft" size="small" @click="photoIn?.click()"><ion-icon slot="start" :icon="cameraOutline" />{{ draftPhoto ? "New photo" : "Photo" }}</ion-button>
                <ion-button class="btn" size="small" :disabled="!draft.trim() && !draftPhoto" @click="saveNote">Save note</ion-button>
              </div>
              <input ref="photoIn" type="file" accept="image/*" capture="environment" hidden @change="onPhoto" />
              <p class="muted small" style="margin:var(--s2) 0 0">Stays on this phone only.</p>
            </template>
          </div>

          <div class="h">Parking ticket</div>
          <div class="card park">
            <template v-if="ticket">
              <div class="row"><ion-icon :icon="alarmOutline" /><b>Ends {{ new Date(ticket.endsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) }}</b>
                <span class="muted small">{{ minsLeft > 0 ? `in ${minsLeft < 60 ? minsLeft + " min" : Math.floor(minsLeft / 60) + " h " + (minsLeft % 60) + " min"}` : "ended" }}</span></div>
              <p class="muted small" style="margin:0">{{ N.on ? "A notification comes 10 minutes before." : "Turn on Notifications in Settings to get a reminder 10 minutes before." }}</p>
              <ion-button size="small" class="soft-danger" @click="clearTicket">Clear</ion-button>
            </template>
            <template v-else>
              <div class="row"><span class="muted">Ticket runs out at</span><input type="time" v-model="ticketAt" aria-label="Ticket ends" /></div>
              <div class="chips"><button v-for="m in [30, 60, 120, 180]" :key="m" class="chip off" @click="quickTicket(m)">{{ m < 60 ? m + " min" : m / 60 + " h" }}</button></div>
              <ion-button size="small" class="btn" :disabled="!ticketAt" @click="setTicket">Remind me 10 minutes before</ion-button>
            </template>
          </div>

          <template v-if="favs.length">
            <div class="h">Your chargers</div>
            <ion-list class="inset" lines="full">
              <ion-item v-for="c in favsNear" :key="'f' + c.id" button :detail="false" :href="appleMapsUrl(c)" target="_blank">
                <ion-icon slot="start" :icon="star" color="warning" />
                <ion-label class="ion-text-wrap">{{ c.name }}<span class="sub">{{ [c.types?.join(", ") || null, c.m != null ? (c.m < 1000 ? Math.round(c.m / 10) * 10 + " m" : num(c.m / 1000, 1) + " km") + " from the car" : null].filter(Boolean).join(" · ") }}</span></ion-label>
                <span slot="end" class="end"><span v-if="c.maxKw" class="chip" :class="c.fast ? 'warn' : 'off'">{{ num(c.maxKw) }} kW</span>
                  <button class="starbtn" @click.prevent.stop="toggleFav(c)" aria-label="Remove from your chargers"><ion-icon :icon="star" /></button></span>
              </ion-item>
            </ion-list>
          </template>
          <div class="h">Chargers nearby</div>
          <ion-list v-if="chargers.length" class="inset" lines="full">
            <ion-item v-for="c in shown.slice(0, showAll ? 25 : 6)" :key="c.id" button :detail="false" :href="`https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}`" target="_blank">
              <ion-icon slot="start" :icon="c.fast ? flashOutline : batteryChargingOutline" :color="c.fast ? 'warning' : undefined" />
              <ion-label class="ion-text-wrap">{{ c.name }}<span class="sub">{{ [c.operator !== c.name ? c.operator : null, c.types.join(", ") || null, c.fee === "no" ? "free" : null].filter(Boolean).join(" · ") }}</span>
                <span v-if="c.registry" class="chips mini"><span class="chip" :class="c.avail.known ? (c.avail.free ? '' : 'bad') : 'off'">{{ c.avail.known ? `${c.avail.free} of ${c.avail.total} free` : `${c.avail.total} points` }}</span>
                  <span v-if="c.priceDc != null" class="chip off">DC {{ money(c.priceDc) }}/kWh</span><span v-if="c.priceAc != null" class="chip off">AC {{ money(c.priceAc) }}/kWh</span>
                  <span v-if="c.mine" class="chip acc">Your network</span></span></ion-label>
              <span slot="end" class="end"><span v-if="c.maxKw" class="chip" :class="c.fast ? 'warn' : 'off'">{{ num(c.maxKw) }} kW</span>
                <button class="starbtn" :class="{ on: isFav(c) }" @click.prevent.stop="toggleFav(c)" :aria-label="isFav(c) ? 'Remove from your chargers' : 'Add to your chargers'"><ion-icon :icon="isFav(c) ? star : starOutline" /></button><span class="muted small">{{ c.m < 1000 ? Math.round(c.m / 10) * 10 + " m" : num(c.m / 1000, 1) + " km" }}</span></span>
            </ion-item>
          </ion-list>
          <div v-if="fromRegistry && chargers.length && (settings.networks || []).length" class="chips c"><button class="chip" :class="onlyMine ? 'acc' : 'off'" @click="onlyMine = !onlyMine">Only my networks</button></div>
          <ion-button v-if="chargers.length > 6" class="btn soft" @click="showAll = !showAll">{{ showAll ? "Show fewer" : `Show all ${chargers.length}` }}</ion-button>
          <ion-button v-if="!chargers.length" class="btn soft" :disabled="chLoading" @click="findChargers"><ion-icon slot="start" :icon="flashOutline" />{{ chLoading ? "Looking…" : chErr ? "Try again" : "Find chargers near the car" }}</ion-button>
          <p v-if="chErr" class="muted small" style="margin:0 var(--s1)">{{ chErr }}</p>
          <p v-if="chargers.length" class="muted small" style="margin:0 var(--s1)">{{ fromRegistry ? "From Greece's national charger registry: availability every 10 minutes, prices as the operators declare them. Tap one for directions." : "From OpenStreetMap, within 4 km. Availability isn't shown; tap one for directions." }}</p>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>
<script setup>
import { computed, ref, onMounted } from "vue";
import { IonList, IonItem, IonLabel } from "@ionic/vue";
import { cameraOutline, flashOutline, batteryChargingOutline, star, starOutline } from "ionicons/icons";
import { parkingCurrent, saveParking, clearParking, shrinkPhoto, chargersNear } from "../lib/extra.js";
import { N, syncNotify, checkNotify } from "../lib/notify.js";
import { inGreece, registryNear } from "../lib/registry.js";
import { defineAsyncComponent } from "vue";
const ReachMap = defineAsyncComponent(() => import("../components/ReachMap.vue"));
import { alarmOutline } from "ionicons/icons";
import { IonPage, IonContent, IonIcon, IonButton } from "@ionic/vue";
import { locationOutline, megaphoneOutline, bulbOutline, navigateOutline, mapOutline, shareOutline } from "ionicons/icons";
import AppHeader from "../components/AppHeader.vue";
import Refresher from "../components/Refresher.vue";
import { S, act, has, ago, carName, toast, settings, safeJson, money } from "../lib/store.js";
import { num, distanceM } from "../lib/format.js";
const p = computed(() => S.data?.position);
const ll = computed(() => `${p.value?.lat},${p.value?.lon}`);
const gUrl = computed(() => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ll.value)}&travelmode=walking`);
const aUrl = computed(() => `https://maps.apple.com/?daddr=${encodeURIComponent(ll.value)}&dirflg=w`);
const dist = ref("");
// parking note (this phone only)
const note = computed(() => parkingCurrent());
const editing = ref(false), draft = ref(""), draftPhoto = ref(""), photoIn = ref(null);
function edit() { draft.value = note.value?.text || ""; draftPhoto.value = note.value?.photo || ""; editing.value = true; }
async function onPhoto(e) { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { draftPhoto.value = await shrinkPhoto(f); } catch (err) { toast(err.message, "bad"); } }
function saveNote() { saveParking({ text: draft.value.trim(), photo: draftPhoto.value }); editing.value = false; draft.value = ""; draftPhoto.value = ""; toast("Parking note saved", "ok"); }
// parking ticket: the bridge sends a reminder 10 minutes before (needs Notifications on)
const tkey = () => "myskoda.parkend." + settings.vin;
const ticket = ref(safeJson(localStorage.getItem(tkey())).endsAt ? safeJson(localStorage.getItem(tkey())) : null);
if (ticket.value && Date.parse(ticket.value.endsAt) < Date.now() - 36e5) { localStorage.removeItem(tkey()); ticket.value = null; }
const ticketAt = ref("");
const minsLeft = computed(() => (S.tick, ticket.value ? Math.round((Date.parse(ticket.value.endsAt) - Date.now()) / 60000) : 0));
if (!N.checked) checkNotify();
function storeTicket(d) { ticket.value = { endsAt: d.toISOString(), note: note.value?.text ? `Parked: ${note.value.text}` : "" }; localStorage.setItem(tkey(), JSON.stringify(ticket.value)); syncNotify(); toast(N.on ? "Reminder set" : "Saved. Turn on Notifications for the reminder.", "ok"); }
function setTicket() { const [h, m] = ticketAt.value.split(":").map(Number); const d = new Date(); d.setHours(h, m, 0, 0); if (d < Date.now()) d.setDate(d.getDate() + 1); storeTicket(d); }
function quickTicket(min) { storeTicket(new Date(Date.now() + min * 60e3)); }
function clearTicket() { localStorage.removeItem(tkey()); ticket.value = null; syncNotify(); }

// your chargers, kept on this phone
const fkey = () => "myskoda.favchargers";
const favs = ref(safeJson(localStorage.getItem(fkey())).list || []);
const isFav = (c) => favs.value.some((f) => f.id === c.id);
function toggleFav(c) {
  favs.value = isFav(c) ? favs.value.filter((f) => f.id !== c.id) : [...favs.value, { id: c.id, name: c.name, lat: c.lat, lon: c.lon, maxKw: c.maxKw, types: c.types, fast: c.fast }];
  localStorage.setItem(fkey(), JSON.stringify({ list: favs.value }));
}
const favsNear = computed(() => favs.value.map((f) => ({ ...f, m: p.value?.lat != null ? distanceM(p.value, f) : null })).sort((a, b) => (a.m ?? 1e9) - (b.m ?? 1e9)));
const appleMapsUrl = (c) => `https://maps.apple.com/directions?destination=${c.lat},${c.lon}&mode=driving`;

// public chargers near the car (OpenStreetMap)
const chargers = ref([]), chLoading = ref(false), chErr = ref(""), showAll = ref(false), fromRegistry = ref(false), onlyMine = ref(false);
const shown = computed(() => (onlyMine.value ? chargers.value.filter((c) => c.mine) : chargers.value));
async function findChargers() {
  chLoading.value = true; chErr.value = "";
  try {
    // in Greece: the national registry, with live availability and prices; elsewhere OpenStreetMap
    fromRegistry.value = inGreece(p.value);
    chargers.value = fromRegistry.value ? (await registryNear(p.value.lat, p.value.lon, 5000)).map((x) => ({ ...x, operator: x.op })) : await chargersNear(p.value.lat, p.value.lon);
    if (!chargers.value.length) chErr.value = "No public chargers within a few km.";
  }
  catch (e) { chErr.value = e.message || "Couldn't load chargers."; }
  finally { chLoading.value = false; }
}
onMounted(() => navigator.geolocation?.getCurrentPosition?.((me) => {
  if (!p.value?.lat) return;
  const m = distanceM({ lat: me.coords.latitude, lon: me.coords.longitude }, p.value);
  dist.value = m < 1000 ? Math.round(m / 10) * 10 + " m" : num(m / 1000, 1) + " km";
}, () => {}, { timeout: 8000, maximumAge: 60000 }));
async function share() {
  const url = `https://maps.google.com/?q=${encodeURIComponent(ll.value)}`;
  const n = note.value && !note.value.old ? note.value : null;
  const text = [`${carName()} is parked${p.value.address ? ` at ${p.value.address}` : ""}.`, n?.text ? `Note: ${n.text}` : null, ticket.value ? `Parking paid until ${new Date(ticket.value.endsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` : null].filter(Boolean).join("\n");
  try {
    const files = [];
    if (n?.photo) { const b = await (await fetch(n.photo)).blob(); files.push(new File([b], "parking.jpg", { type: b.type || "image/jpeg" })); }
    if (navigator.share) {
      const data = { title: carName(), text, url, ...(files.length && navigator.canShare?.({ files }) ? { files } : {}) };
      await navigator.share(data);
    } else { await navigator.clipboard.writeText(text + "\n" + url); toast("Copied", "ok"); }
  } catch {}
}
</script>
<style scoped>
.ta { width: 100%; border: 0; border-radius: 12px; background: var(--surface2); color: var(--text); padding: var(--s3); font: inherit; resize: none; }
.note-text { margin: 0 0 var(--s2); font-size: 16px; line-height: 1.4; }
.note-photo { display: block; width: 100%; max-height: 260px; object-fit: cover; border-radius: 12px; margin: var(--s2) 0; }
.park { display: grid; gap: var(--s2); justify-items: start; }
.park .row { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
.park .row ion-icon { color: var(--accent); font-size: 20px; }
.park input { background: var(--surface2); color: var(--text); border: 0; border-radius: 10px; height: 34px; padding: 0 8px; font: inherit; }
.park .chip { border: 0; cursor: pointer; }
.starbtn { background: none; border: 0; padding: 4px; color: var(--muted); font-size: 18px; display: grid; cursor: pointer; }
.starbtn.on { color: var(--warn); }
.starbtn:not(.on) { color: var(--muted); }
.chips.mini { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.chips.mini .chip { font-size: 11px; padding: 2px 7px; }
.chips .chip { border: 0; }
.end { display: inline-flex; align-items: center; gap: var(--s2); }
</style>
