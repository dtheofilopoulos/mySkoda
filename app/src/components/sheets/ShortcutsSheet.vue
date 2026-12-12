<template>
  <div class="sheet">
    <p class="muted" style="margin:0">Say "Hey Siri, warm up the car", or run it from your Home Screen or the Action Button. Each link only works in your own mySkoda.</p>
    <ion-list class="inset" lines="full">
      <ion-item v-for="s in SHORTCUTS" :key="s.id" button :detail="false" @click="copy(s)">
        <ion-icon slot="start" :icon="icon(s.id)" />
        <ion-label class="ion-text-wrap">{{ s.name }}<span class="sub">{{ copied === s.id ? "Link copied" : "Tap to copy the link" }}</span></ion-label>
        <ion-icon slot="end" :icon="copied === s.id ? checkmarkOutline : copyOutline" :color="copied === s.id ? 'success' : 'medium'" />
      </ion-item>
    </ion-list>
    <div class="h">Make it a shortcut</div>
    <ol class="steps">
      <li>Tap one above to copy its link.</li>
      <li>Open the <b>Shortcuts</b> app, tap <b>+</b>, then <b>Add Action</b> and pick <b>Open URLs</b>.</li>
      <li>Paste the link, and name the shortcut what you'll say, like "Warm up the car".</li>
      <li>Say "Hey Siri, warm up the car". mySkoda opens and sends it to the car.</li>
    </ol>
    <ion-button class="btn soft" expand="block" href="shortcuts://" target="_blank"><ion-icon slot="start" :icon="openOutline" />Open Shortcuts</ion-button>
  </div>
</template>
<script setup>
import { ref } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonButton } from "@ionic/vue";
import { copyOutline, checkmarkOutline, openOutline, thermometerOutline, snowOutline, flashOutline, flashOffOutline, batteryHalfOutline, batteryFullOutline } from "ionicons/icons";
import { SHORTCUTS, shortcutUrl } from "../../lib/shortcuts.js";
import { toast } from "../../lib/store.js";
const copied = ref(null);
const icon = (id) => ({ "climate-start": thermometerOutline, "climate-stop": snowOutline, "charge-start": flashOutline, "charge-stop": flashOffOutline, "limit-80": batteryHalfOutline, "limit-100": batteryFullOutline }[id]);
async function copy(s) {
  try { await navigator.clipboard.writeText(shortcutUrl(s.id)); copied.value = s.id; setTimeout(() => { if (copied.value === s.id) copied.value = null; }, 2500); }
  catch { toast(shortcutUrl(s.id), "ok"); }
}
</script>
<style scoped>
.steps { margin: 0; padding-left: 1.3em; display: grid; gap: var(--s2); color: var(--ink); line-height: 1.45; }
</style>
