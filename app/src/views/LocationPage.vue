<template>
  <ion-page data-tab="location">
    <AppHeader />
    <ion-content :scroll-events="true">
      <Refresher />
      <div class="wrap" v-if="S.data">
        <div v-if="!p || p.lat == null" class="card empty"><ion-icon :icon="locationOutline" />
          <div>{{ S.data.connection?.inMotion ? "The car is being driven. Its position shows once it's parked." : "No parked position yet." }}</div>
          <div class="small">{{ S.data.errors?.position }}</div></div>
        <div v-else class="map-wrap">
          <iframe v-if="entered" class="gmap pv" title="Where the car is parked" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
            :src="`https://maps.google.com/maps?q=${encodeURIComponent(ll)}&z=17&hl=en&output=embed`"></iframe>
          <div class="map-card">
            <div class="map-title pv">{{ addrMain }}</div>
            <div v-if="addrRest" class="map-addr pv">{{ addrRest }}</div>
            <div class="chips"><span class="chip">Parked{{ p.updated ? " · " + ago(p.updated) : "" }}</span><span v-if="dist" class="chip off">{{ dist }} away</span></div>
            <div class="map-actions">
              <template v-if="has('HONK_AND_FLASH')">
                <ion-button class="btn soft" size="small" @click="act('honk_flash', {}, 'Honk & flash')"><ion-icon slot="start" :icon="megaphoneOutline" />Honk</ion-button>
                <ion-button class="btn soft" size="small" @click="act('flash', {}, 'Flash')"><ion-icon slot="start" :icon="bulbOutline" />Flash</ion-button>
              </template>
              <span class="grow"></span>
              <ion-button class="btn soft" size="small" :href="p.lat != null ? mapsUrl(p, null, 'walking') : undefined" target="_blank" :aria-label="`Walk to the car in ${mapsName()}`"><ion-icon slot="start" :icon="navigateOutline" />Walk there</ion-button>
              <ion-button fill="clear" @click="share" aria-label="Share location"><ion-icon slot="icon-only" :icon="shareOutline" /></ion-button>
            </div>
          </div>
        </div>
        <template v-if="p && p.lat != null">
          <div class="h">How far you can go</div>
          <ReachMap v-if="entered" />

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

          <div class="h row"><span>Chargers near the car</span>
            <button v-if="loadedAt" class="link small" :disabled="chLoading" @click="findChargers">{{ chLoading ? "Updating…" : "Updated " + ago(loadedAt) }}</button></div>
          <div class="card ch">
            <div class="filters" role="tablist" aria-label="Show">
              <button v-for="f in filterList" :key="f.id" role="tab" :aria-selected="filter === f.id" :class="['fchip', { on: filter === f.id }]" @click="filter = f.id">{{ f.label }}<span v-if="f.n != null" class="n">{{ f.n }}</span></button>
            </div>
            <div v-if="chLoading && !list.length" class="skeleton" style="height:180px"></div>
            <ion-list v-else-if="list.length" lines="full" class="chl">
              <ion-item v-for="c in list.slice(0, showAll ? 30 : 6)" :key="c.id" button :detail="false" :href="mapsUrl(c)" target="_blank" :aria-label="`${c.name}, directions in ${mapsName()}`">
                <span slot="start" class="ic-badge" :class="{ fast: c.fast }"><ion-icon :icon="c.fast ? flashOutline : batteryChargingOutline" /></span>
                <ion-label class="ion-text-wrap"><b class="cn">{{ c.name }}</b>
                  <span class="sub">{{ [far(c.m), c.operator && c.operator !== c.name ? c.operator : null, c.types?.join(", ") || null].filter(Boolean).join(" · ") }}</span>
                  <span class="chips mini">
                    <span v-if="c.avail?.known" class="chip" :class="c.avail.free ? '' : 'bad'">{{ c.avail.free ? `${c.avail.free} of ${c.avail.total} free` : c.avail.down >= c.avail.known ? "Out of order" : "All in use" }}</span>
                    <span v-if="c.maxKw" class="chip" :class="c.fast ? 'warn' : 'off'">{{ num(c.maxKw) }} kW</span>
                    <span v-if="priceOf(c) != null" class="chip off">{{ money(priceOf(c)) }}/kWh</span>
                    <span v-if="c.fee === 'no'" class="chip">Free to use</span>
                    <span v-if="c.mine" class="chip acc">Your network</span>
                    <span v-if="hintOf(c) && !(c.avail?.known && c.avail.down >= c.avail.known)" class="chip" :class="hintOf(c).k">{{ hintOf(c).t }}</span>
                  </span></ion-label>
                <button slot="end" class="starbtn" :class="{ on: isFav(c) }" @click.prevent.stop="toggleFav(c)" :aria-label="isFav(c) ? 'Remove from saved' : 'Save this charger'"><ion-icon :icon="isFav(c) ? star : starOutline" /></button>
              </ion-item>
            </ion-list>
            <div v-else class="empty small"><Illus :name="filter === 'saved' ? 'star' : 'charger'" /><div>{{ chErr || emptyText }}</div></div>
            <ion-button v-if="list.length > 6" class="btn soft" expand="block" @click="showAll = !showAll">{{ showAll ? "Show fewer" : `Show all ${list.length}` }}</ion-button>
            <ion-button v-if="chErr" class="btn soft" expand="block" @click="findChargers">Try again</ion-button>
          </div>
          <p class="muted small" style="margin:0 var(--s1)">Tap a charger for directions in {{ mapsName() }}, or the star to save it. {{ fromRegistry ? "From Greece's national registry: free points every 10 minutes, prices as the operators declare them." : "From OpenStreetMap, within 4 km; whether points are free isn't known." }}</p>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>
<script setup>
import Illus from "../components/Illus.vue";
import { computed, ref, watch } from "vue";
import { onIonViewDidEnter } from "@ionic/vue";
import { IonList, IonItem, IonLabel } from "@ionic/vue";
import { cameraOutline, flashOutline, batteryChargingOutline, star, starOutline } from "ionicons/icons";
import { parkingCurrent, saveParking, clearParking, shrinkPhoto, chargersNear, mapsUrl, mapsName } from "../lib/extra.js";
import { N, syncNotify, checkNotify } from "../lib/notify.js";
import { inGreece, registryNear } from "../lib/registry.js";
import { remember, chargerHint } from "../lib/chargerMemory.js";
const hintOf = (c) => (c.registry ? chargerHint(c.id) : null);
import { defineAsyncComponent } from "vue";
const ReachMap = defineAsyncComponent(() => import("../components/ReachMap.vue"));
import { alarmOutline } from "ionicons/icons";
import { IonPage, IonContent, IonIcon, IonButton } from "@ionic/vue";
import { locationOutline, megaphoneOutline, bulbOutline, navigateOutline, shareOutline } from "ionicons/icons";
import AppHeader from "../components/AppHeader.vue";
import Refresher from "../components/Refresher.vue";
import { S, act, has, ago, carName, toast, settings, safeJson, money } from "../lib/store.js";
import { num, distanceM } from "../lib/format.js";
const p = computed(() => S.data?.position);
const ll = computed(() => `${p.value?.lat},${p.value?.lon}`);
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

// saved chargers, kept on this phone
const fkey = () => "myskoda.favchargers";
const favs = ref(safeJson(localStorage.getItem(fkey())).list || []);
const isFav = (c) => favs.value.some((f) => f.id === c.id);
function toggleFav(c) {
  favs.value = isFav(c) ? favs.value.filter((f) => f.id !== c.id) : [...favs.value, { id: c.id, name: c.name, lat: c.lat, lon: c.lon, maxKw: c.maxKw, types: c.types, fast: c.fast, operator: c.operator }];
  localStorage.setItem(fkey(), JSON.stringify({ list: favs.value }));
}
const far = (m) => (m == null ? null : m < 1000 ? Math.round(m / 10) * 10 + " m" : num(m / 1000, 1) + " km");
const priceOf = (c) => (c.fast ? c.priceDc ?? c.priceAc : c.priceAc ?? c.priceDc) ?? null;

// chargers near the car: one list that loads by itself, nearest first, with a few filters
const chargers = ref([]), chLoading = ref(false), chErr = ref(""), showAll = ref(false), fromRegistry = ref(false), loadedAt = ref(null);
const filter = ref("all");
const near = computed(() => {
  const here = p.value?.lat != null ? p.value : null;
  const all = new Map(chargers.value.map((c) => [c.id, c]));
  for (const f of favs.value) if (!all.has(f.id)) all.set(f.id, { ...f, m: here ? distanceM(here, f) : null }); // saved ones further away
  return [...all.values()].sort((a, b) => (a.m ?? 1e9) - (b.m ?? 1e9));
});
const tests = { all: () => true, fast: (c) => c.fast, free: (c) => c.avail?.known && c.avail.free > 0, mine: (c) => c.mine, saved: (c) => isFav(c) };
const filterList = computed(() => [
  { id: "all", label: "Nearest" },
  { id: "fast", label: "Fast", n: near.value.filter(tests.fast).length },
  fromRegistry.value ? { id: "free", label: "Free now", n: near.value.filter(tests.free).length } : null,
  fromRegistry.value && (settings.networks || []).length ? { id: "mine", label: "My networks", n: near.value.filter(tests.mine).length } : null,
  favs.value.length ? { id: "saved", label: "Saved", n: favs.value.length } : null,
].filter(Boolean));
const list = computed(() => near.value.filter(tests[filter.value] || tests.all));
const emptyText = computed(() => ({ fast: "No fast chargers within a few km.", free: "None free right now nearby.", mine: "None from your networks nearby.", saved: "Tap the star on a charger to save it." }[filter.value]
  || (p.value?.lat == null ? "Where the car is isn't known yet." : "No public chargers within a few km.")));
async function findChargers() {
  if (p.value?.lat == null) return;
  chLoading.value = true; chErr.value = "";
  try {
    // in Greece: the national registry, with live availability and prices; elsewhere OpenStreetMap
    fromRegistry.value = inGreece(p.value);
    chargers.value = fromRegistry.value ? (await registryNear(p.value.lat, p.value.lon, 5000)).map((x) => ({ ...x, operator: x.op })) : await chargersNear(p.value.lat, p.value.lon);
    loadedAt.value = new Date().toISOString();
    if (fromRegistry.value) remember(chargers.value);
  }
  catch (e) { chErr.value = e.message || "Couldn't load chargers."; }
  finally { chLoading.value = false; }
}
const entered = ref(false);
// load once the car's position is known, and again when the car has moved
let loadedFor = null;
watch(() => [p.value?.lat, p.value?.lon, entered.value], () => {
  if (!entered.value || p.value?.lat == null || (loadedFor && distanceM(loadedFor, p.value) < 200)) return;
  loadedFor = { lat: p.value.lat, lon: p.value.lon }; findChargers();
}, { immediate: true });
// things that only make sense once you're looking at this tab (not when the app builds it ahead of time)
onIonViewDidEnter(() => { if (S.premount || entered.value) return; entered.value = true; whereAmI(); });
const whereAmI = () => navigator.geolocation?.getCurrentPosition?.((me) => {
  if (!p.value?.lat) return;
  const m = distanceM({ lat: me.coords.latitude, lon: me.coords.longitude }, p.value);
  dist.value = m < 1000 ? Math.round(m / 10) * 10 + " m" : num(m / 1000, 1) + " km";
}, () => {}, { timeout: 8000, maximumAge: 60000 });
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
// the street as the title, the rest under it (the car's name is already at the top)
const addrMain = computed(() => (p.value?.address ? p.value.address.split(",")[0].trim() : "Parked here"));
const addrRest = computed(() => (p.value?.address ? p.value.address.split(",").slice(1).join(",").trim() : ll.value));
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
.h.row { display: flex; align-items: baseline; justify-content: space-between; }
.link { background: none; border: 0; color: var(--accent); font: inherit; padding: 0; text-transform: none; letter-spacing: 0; font-weight: 500; }
.ch { padding: var(--s3) 0 var(--s2); display: grid; gap: var(--s2); }
.ch > .btn { margin: 0 var(--s3); }
.filters { display: flex; flex-wrap: wrap; gap: var(--s2); padding: 0 var(--s3) var(--s1); }
.filters::-webkit-scrollbar { display: none; }
.fchip { flex: none; border: 1px solid var(--line); background: none; color: var(--text); border-radius: 999px; padding: 7px 14px; font: inherit; font-size: 14px; font-weight: 600; display: inline-flex; gap: 6px; align-items: center; }
.fchip.on { background: var(--accent); border-color: var(--accent); color: #fff; }
.fchip .n { font-size: 12px; opacity: .7; }
.chl { background: transparent; margin: 0; }
.chl ion-item { --background: transparent; }
.ic-badge.fast { background: var(--warn-bg); color: var(--warn); }
.cn { font-weight: 600; }
.empty { padding: var(--s4); text-align: center; }
</style>
