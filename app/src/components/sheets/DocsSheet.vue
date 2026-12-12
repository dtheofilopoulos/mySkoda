<template>
  <div class="sheet">
    <template v-if="!edit">
      <p class="muted" style="margin:0">Insurance, registration, inspection and anything else for the car, with photos and expiry dates. Kept on this phone; you get a reminder two weeks before something runs out (with Notifications on).</p>
      <ion-list v-if="list.length" class="inset" lines="full">
        <SwipeRow v-for="d in list" :key="d.id" :label="`Delete ${d.name}`" @delete="drop(d)"><ion-item button detail @click="open(d)">
          <ion-icon slot="start" :icon="documentTextOutline" />
          <ion-label class="ion-text-wrap">{{ d.name }}<span class="sub">{{ [d.number || null, d.photos.length ? `${d.photos.length} photo${d.photos.length > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ") || "No photo" }}</span></ion-label>
          <span v-if="d.expires" slot="end" class="chip" :class="tone(d)">{{ expTxt(d) }}</span>
        </ion-item></SwipeRow>
      </ion-list>
      <ion-button class="btn soft" expand="block" @click="open(null)"><ion-icon slot="start" :icon="addOutline" />Add a document</ion-button>
      <div v-if="!list.length" class="empty" style="padding:var(--s2) 0 0"><Illus name="folder" /><div>Keep insurance, registration and inspection here, with a photo and a reminder before they expire.</div></div>
      <div v-if="!list.length" class="chips c">
        <button v-for="n in ['Insurance', 'Registration', 'Inspection (KTEO)', 'Road tax', 'Driving licence']" :key="n" class="chip" @click="open(null, n)">{{ n }}</button>
      </div>
    </template>

    <template v-else>
      <ion-list class="inset" lines="full">
        <ion-item><ion-input v-model="edit.name" label="Name" label-placement="stacked" placeholder="Like Insurance" maxlength="60" /></ion-item>
        <ion-item><ion-input v-model="edit.number" label="Number (optional)" label-placement="stacked" placeholder="Policy or document number" maxlength="60" /></ion-item>
        <ion-item><ion-label>Expires</ion-label><input slot="end" class="dt" type="date" v-model="edit.expires" aria-label="Expires" /></ion-item>
        <ion-item><ion-textarea v-model="edit.note" label="Note (optional)" label-placement="stacked" :auto-grow="true" maxlength="300" /></ion-item>
      </ion-list>
      <div class="photos">
        <div v-for="(u, i) in urls" :key="i" class="ph"><img :src="u" alt="" @click="zoom = u" /><button class="x" @click="removePhoto(i)" aria-label="Remove photo">×</button></div>
        <button class="ph add" @click="pick?.click()" aria-label="Add a photo"><ion-icon :icon="cameraOutline" /></button>
      </div>
      <input ref="pick" type="file" accept="image/*" hidden @change="addPhoto" />
      <div class="btnrow">
        <ion-button class="btn" @click="store">Save</ion-button>
        <ion-button class="btn soft" @click="edit = null">Cancel</ion-button>
        <ion-button v-if="edit.id" class="btn soft-danger" @click="remove">Delete</ion-button>
      </div>
    </template>
    <div v-if="zoom" class="zoom" @click="zoom = null"><img :src="zoom" alt="" /></div>
  </div>
</template>
<script setup>
import Illus from "../Illus.vue";
import { ref, computed } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonButton, IonInput, IonTextarea } from "@ionic/vue";
import { documentTextOutline, addOutline, cameraOutline } from "ionicons/icons";
import { toast, undoToast } from "../../lib/store.js";
import SwipeRow from "../SwipeRow.vue";
import { shrinkPhoto } from "../../lib/extra.js";
import { docs, saveDoc, deleteDoc, putPhoto, photoUrl, dropPhoto, daysTo, garage } from "../../lib/garage.js";
import { syncNotify } from "../../lib/notify.js";

const list = computed(() => (garage.docs, docs()).slice().sort((a, b) => (a.expires || "9").localeCompare(b.expires || "9")));
const edit = ref(null), urls = ref([]), pick = ref(null), zoom = ref(null);
const expTxt = (d) => { const n = daysTo(d.expires); return n < 0 ? "Expired" : n === 0 ? "Today" : n <= 60 ? `${n} days` : new Date(d.expires).toLocaleDateString(undefined, { month: "short", year: "numeric" }); };
const tone = (d) => { const n = daysTo(d.expires); return n < 0 ? "bad" : n <= 30 ? "warn" : "off"; };
async function open(d, name = "") {
  edit.value = d ? { ...d, photos: [...d.photos], added: [] } : { name, number: "", expires: "", note: "", photos: [], added: [] };
  urls.value = (await Promise.all(edit.value.photos.map(photoUrl))).filter(Boolean);
}
async function addPhoto(e) {
  const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
  try { const k = await putPhoto(await shrinkPhoto(f)); edit.value.photos.push(k); edit.value.added.push(k); urls.value.push(await photoUrl(k)); }
  catch (err) { toast(err.message || "Couldn't keep that photo.", "bad"); }
}
async function removePhoto(i) { const k = edit.value.photos.splice(i, 1)[0]; urls.value.splice(i, 1); await dropPhoto(k); }
function store() { const { added: _added, ...d } = edit.value; if (!d.name.trim()) return toast("Give it a name.", "bad"); saveDoc(d); edit.value = null; syncNotify(); toast("Saved", "ok"); }
async function remove() { const d = { ...edit.value }; edit.value = null; drop(d); }
// deleted with Undo for a few seconds; its photos go only if you don't
async function drop(d) {
  const keep = JSON.parse(JSON.stringify(docs().find((x) => x.id === d.id) || d));
  await deleteDoc(d.id, true); syncNotify();
  undoToast(`${keep.name} deleted`, () => { saveDoc(keep); syncNotify(); }, () => keep.photos?.forEach((p) => dropPhoto(p)));
}
</script>
<style scoped>
.dt { background: var(--surface2); color: var(--text); border: 0; border-radius: 10px; height: 34px; padding: 0 8px; font: inherit; }
.photos { display: flex; flex-wrap: wrap; gap: var(--s2); }
.ph { position: relative; width: 96px; height: 96px; border-radius: 12px; overflow: hidden; background: var(--surface2); border: 0; display: grid; place-items: center; color: var(--muted); font-size: 28px; cursor: pointer; }
.ph img { width: 100%; height: 100%; object-fit: cover; }
.ph .x { position: absolute; top: 4px; right: 4px; width: 24px; height: 24px; border-radius: 12px; border: 0; background: rgba(0,0,0,.6); color: #fff; font-size: 16px; line-height: 1; cursor: pointer; }
.chips .chip { border: 0; cursor: pointer; }
.zoom { position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,.92); display: grid; place-items: center; padding: var(--s4); }
.zoom img { max-width: 100%; max-height: 100%; border-radius: 8px; }
</style>
