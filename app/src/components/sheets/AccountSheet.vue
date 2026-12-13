<template>
  <div class="sheet">
    <p v-if="!settings.refresh" class="muted" style="margin:0">These come from your Škoda account, so they need the Škoda ID sign-in (Settings › Škoda ID extras), not the API key alone.</p>
    <template v-else>
      <div class="h">Who can use the car</div>
      <div v-if="people === undefined" class="skeleton" style="height:120px"></div>
      <p v-else-if="!people" class="muted small" style="margin:0 var(--s1)">{{ peopleErr || "Škoda isn't saying right now." }}</p>
      <ion-list v-else class="inset" lines="full">
        <ion-item v-if="people.primary">
          <ion-icon slot="start" :icon="personCircleOutline" />
          <ion-label class="ion-text-wrap">{{ people.primary.name || "Main user" }}<span class="sub">Main user{{ people.primary.email ? " · " + people.primary.email : "" }}</span></ion-label>
        </ion-item>
        <ion-item v-for="g in people.guests" :key="g.id">
          <ion-icon slot="start" :icon="personOutline" />
          <ion-label class="ion-text-wrap">{{ g.name || g.nickname || "Guest" }}<span class="sub">Guest{{ g.email ? " · " + g.email : "" }}{{ g.known === false ? " · not yet signed in to the car" : "" }}</span></ion-label>
          <ion-button slot="end" fill="clear" color="danger" :disabled="busy === g.id" :aria-label="`Remove ${g.name || 'guest'}`" @click="removeGuest(g)">Remove</ion-button>
        </ion-item>
        <ion-item v-if="!people.guests.length"><ion-label class="ion-text-wrap muted">No guests: only the main user can reach the car from an app.</ion-label></ion-item>
      </ion-list>
      <p class="muted small" style="margin:calc(-1 * var(--s2)) var(--s1) 0">Guests are invited in the MyŠkoda app. Removing one here takes away their access to the car in theirs.</p>

      <div class="h">Favourite places in the car's navigation</div>
      <div v-if="favs === undefined" class="skeleton" style="height:90px"></div>
      <p v-else-if="!favs" class="muted small" style="margin:0 var(--s1)">{{ favErr || "Škoda isn't saying right now." }}</p>
      <ion-list v-else class="inset" lines="full">
        <ion-item v-for="p in favs.places" :key="p.id">
          <ion-icon slot="start" :icon="starOutline" />
          <ion-label class="ion-text-wrap">{{ p.name }}<span v-if="p.address && p.address !== p.name" class="sub">{{ p.address }}</span></ion-label>
          <ion-button v-if="p.lat != null" slot="end" fill="clear" :href="mapsUrl(p)" target="_blank" :aria-label="`Directions to ${p.name}`"><ion-icon slot="icon-only" :icon="navigateOutline" /></ion-button>
          <ion-button slot="end" fill="clear" color="danger" :disabled="busy === p.id" :aria-label="`Remove ${p.name}`" @click="removeFav(p)"><ion-icon slot="icon-only" :icon="trashOutline" /></ion-button>
        </ion-item>
        <ion-item v-if="!favs.places.length"><ion-label class="ion-text-wrap muted">None yet. Plan a trip can save the destination and the charging stops here (beta).</ion-label></ion-item>
      </ion-list>

      <div class="h">Owner's manual</div>
      <ion-button class="btn soft" expand="block" :disabled="manualBusy" @click="openManual"><ion-icon slot="start" :icon="bookOutline" />{{ manualBusy ? "Asking Škoda…" : "Open the manual for this car" }}</ion-button>
    </template>
  </div>
</template>
<script setup>
import { ref, onMounted } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonButton, alertController } from "@ionic/vue";
import { personCircleOutline, personOutline, starOutline, navigateOutline, trashOutline, bookOutline } from "ionicons/icons";
import { settings, api, toast } from "../../lib/store.js";
import { mapsUrl } from "../../lib/extra.js";
// undefined: loading; null: couldn't
const people = ref(undefined), peopleErr = ref(""), favs = ref(undefined), favErr = ref(""), busy = ref(null), manualBusy = ref(false);
async function load() {
  if (!settings.refresh || !api) return;
  api.req(`/api/vehicles/${settings.vin}/access`).then((r) => { people.value = r; }).catch((e) => { people.value = null; peopleErr.value = e?.handled ? "" : e?.message || ""; });
  api.req("/api/favourites").then((r) => { favs.value = r; }).catch((e) => { favs.value = null; favErr.value = e?.handled ? "" : e?.message || ""; });
}
onMounted(load);
async function sure(header, message, text) {
  const a = await alertController.create({ header, message, buttons: [{ text: "Cancel", role: "cancel" }, { text, role: "destructive" }] });
  await a.present(); return (await a.onDidDismiss()).role === "destructive";
}
async function removeGuest(g) {
  if (!(await sure(`Remove ${g.name || "this guest"}?`, "They lose access to the car in their MyŠkoda app. To give it back, invite them again in MyŠkoda.", "Remove"))) return;
  busy.value = g.id;
  try { await api.req(`/api/vehicles/${settings.vin}/access/remove`, { method: "POST", body: JSON.stringify({ id: g.id }) }); people.value = { ...people.value, guests: people.value.guests.filter((x) => x.id !== g.id) }; toast(`${g.name || "Guest"} removed`, "ok"); }
  catch (e) { if (!e?.handled) toast(e?.message || "Couldn't remove them", "bad"); } finally { busy.value = null; }
}
async function removeFav(p) {
  if (!(await sure(`Remove ${p.name}?`, "It goes from your Škoda favourites, in the car's navigation too.", "Remove"))) return;
  busy.value = p.id;
  try { await api.req("/api/favourites/remove", { method: "POST", body: JSON.stringify({ id: p.id, v: favs.value.v }) }); favs.value = { ...favs.value, places: favs.value.places.filter((x) => x.id !== p.id) }; toast("Removed", "ok"); }
  catch (e) { if (!e?.handled) toast(e?.message || "Couldn't remove it", "bad"); } finally { busy.value = null; }
}
async function openManual() {
  // the tab is opened at the tap (so the phone allows it), then pointed at the address Škoda gives
  const w = window.open("", "_blank"); manualBusy.value = true;
  try { const r = await api.req(`/api/vehicles/${settings.vin}/manual`); if (w) w.location = r.url; else location.href = r.url; }
  catch (e) { w?.close(); if (!e?.handled) toast(e?.message || "No manual link right now", "bad"); } finally { manualBusy.value = false; }
}
</script>
