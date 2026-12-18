<template>
  <div class="sheet">
    <div class="about-head">
      <img :src="iconFile('icon.svg')" alt="" />
      <div><b>mySkoda</b><span class="muted small">Your Škoda, in the browser</span><br /><span class="works">Works with Škoda Connect</span></div>
    </div>
    <ion-list class="inset" lines="full">
      <ion-item><ion-label>App</ion-label><span slot="end" class="val">{{ VERSION }}</span></ion-item>
      <div v-if="S.update" class="update-card">
        <div><b>Update available: {{ S.update.version }}</b><ul v-if="S.update.notes?.length"><li v-for="n in S.update.notes" :key="n">{{ n }}</li></ul></div>
        <ion-button class="btn" expand="block" :disabled="updating" @click="updating = true; applyUpdate()">{{ updating ? "Updating…" : "Update now" }}</ion-button>
      </div>
      <ion-item v-else><ion-label>Updates</ion-label><span slot="end" class="chip">Up to date</span></ion-item>
      <ion-item v-if="S.data?.vehicle"><ion-label>Car</ion-label><span slot="end" class="val">{{ carName() }}</span></ion-item>
      <ion-item v-if="settings.apiKey"><ion-label>API key</ion-label><span slot="end" class="val">{{ keyHint(settings.apiKey) }}</span></ion-item>
      <ion-item v-if="settings.refresh"><ion-label>Škoda ID</ion-label><span slot="end" class="val">{{ settings.email || "Škoda ID" }}</span></ion-item>
    </ion-list>
    <div class="h">How it works</div>
    <div class="chips"><span class="chip">Official MyŠkoda API</span><span class="chip">Your own API key</span>
      <span class="chip off">{{ S.data?.quota?.limit ? S.data.quota.limit + " requests per hour" : "Limited requests per hour" }}</span><span class="chip off">Recent data reused</span></div>
    <div class="h">Your data</div>
    <div class="chips"><span class="chip">Key stays on this device</span><span class="chip">Password never saved</span><span class="chip">{{ settings.spinVault?.ct ? "S-PIN only under Face ID" : "S-PIN never saved" }}</span><span class="chip">No personal data kept</span></div>
    <div class="h">Support the developer</div>
    <ion-list class="inset" lines="full">
      <ion-item>
        <ion-icon slot="start" :icon="logoBitcoin" />
        <ion-label class="ion-text-wrap">Bitcoin<span class="sub btc">{{ BTC }}</span></ion-label>
      </ion-item>
      <div class="btc-actions" role="listitem">
        <ion-button class="btn soft" @click="copyBtc"><ion-icon slot="start" :icon="copied ? checkmark : copyOutline" />{{ copied ? "Copied" : "Copy address" }}</ion-button>
        <ion-button class="btn soft" :href="'bitcoin:' + BTC">Open in wallet</ion-button>
      </div>
    </ion-list>
    <div class="h">Credits</div>
    <div class="chips">
      <a class="chip off" href="https://public.api.connect.skoda-auto.cz/docs" target="_blank" rel="noopener">MyŠkoda Public API</a>
      <a class="chip off" href="https://github.com/skodaconnect/myskoda" target="_blank" rel="noopener">myskoda library</a>
      <a class="chip off" href="https://ionicframework.com" target="_blank" rel="noopener">Ionic</a>
      <span class="chip off">Google Maps</span><span class="chip off">Geist font</span>
    </div>
    <div class="btnrow links">
      <ion-button class="btn soft" :href="REPO" target="_blank">GitHub</ion-button>
      <ion-button class="btn soft" @click="S.modal = 'whatsnew'">What's new</ion-button>
      <ion-button class="btn soft" :href="REPO + '/issues/new'" target="_blank">Report issue</ion-button>
    </div>
    <p class="small muted center" style="margin:0">Unofficial project, not affiliated with or endorsed by Škoda Auto a.s. Use at your own risk. MIT licence.</p>
  </div>
</template>
<script setup>
import { ref, onMounted } from "vue";
import { IonList, IonItem, IonLabel, IonButton, IonIcon } from "@ionic/vue";
import { logoBitcoin, copyOutline, checkmark } from "ionicons/icons";
import { S, settings, VERSION, REPO, keyHint, carName, checkForUpdate, applyUpdate, toast, iconFile } from "../../lib/store.js";
const updating = ref(false);
// donations, thank you
const BTC = "bc1qykrusqhkp6dhryfcvj2xvygavrala2yufl9a2n";
const copied = ref(false);
async function copyBtc() {
  try { await navigator.clipboard.writeText(BTC); copied.value = true; setTimeout(() => (copied.value = false), 2500); }
  catch { toast("Couldn't copy. Press and hold the address to copy it.", "bad"); }
}
onMounted(() => checkForUpdate(true));
</script>
<style scoped>
.btc { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 12.5px; word-break: break-all; user-select: all; -webkit-user-select: all; }
.btc-actions { display: flex; gap: var(--s2); padding: var(--s3) var(--s4) var(--s4); background: var(--surface); }
.btc-actions ion-button { flex: 1; font-size: 14px; min-height: 38px; height: 38px; }
.btc-actions ion-icon { font-size: 17px; margin-inline-end: 6px; }
.links ion-button { font-size: 14px; min-height: 38px; height: 38px; --padding-start: 6px; --padding-end: 6px; }
</style>
