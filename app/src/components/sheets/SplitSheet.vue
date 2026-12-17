<template>
  <div class="sheet" v-if="t">
    <div class="card center">
      <span class="muted small">{{ t.when }}</span><b class="route">{{ t.route || "Trip" }}</b>
      <span class="muted">{{ num(t.km, 1) }} km · {{ money(t.cost) }} of energy</span>
    </div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-label>People sharing</ion-label>
        <span slot="end" class="step"><ion-button size="small" class="soft" :disabled="n <= 2" @click="n--">−</ion-button><b>{{ n }}</b><ion-button size="small" class="soft" :disabled="n >= 8" @click="n++">+</ion-button></span></ion-item>
      <ion-item><ion-label>Include the way back</ion-label><ion-toggle slot="end" v-model="back" aria-label="Include the way back" /></ion-item>
    </ion-list>
    <div class="card center"><span class="muted small">Each pays</span><b class="each">{{ money(each) }}</b></div>
    <ion-button class="btn" expand="block" @click="send"><ion-icon slot="start" :icon="shareOutline" />Send the split</ion-button>
    <p class="muted small" style="margin:0 var(--s1)">Energy only, at your average price per kWh. Tolls and parking aren't included.</p>
  </div>
</template>
<script setup>
import { ref, computed } from "vue";
import { IonList, IonItem, IonLabel, IonToggle, IonButton, IonIcon } from "@ionic/vue";
import { shareOutline } from "ionicons/icons";
import { S, money, toast } from "../../lib/store.js";
import { num } from "../../lib/format.js";
const t = computed(() => S.modalArg), n = ref(2), back = ref(false);
const each = computed(() => (t.value ? (t.value.cost * (back.value ? 2 : 1)) / n.value : 0));
async function send() {
  const text = `${t.value.route || "Our trip"}${back.value ? " and back" : ""}: ${num(t.value.km * (back.value ? 2 : 1), 1)} km, ${money(t.value.cost * (back.value ? 2 : 1))} of electricity. ${money(each.value)} each for ${n.value} people.`;
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast("Copied", "ok"); } } catch (e) { if (e?.name !== "AbortError") toast("Couldn't share it from here.", "bad"); }
}
</script>
<style scoped>
.center { display: grid; justify-items: center; gap: 4px; text-align: center; }
.route { font-size: 18px; } .each { font-size: 40px; font-weight: 700; }
.step { display: inline-flex; align-items: center; gap: var(--s3); } .step b { min-width: 18px; text-align: center; }
</style>
