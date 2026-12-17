<template>
  <div class="sheet">
    <template v-if="settings.syncId">
      <div class="card center ok"><ion-icon :icon="syncOutline" class="big" /><b>Sync is on</b>
        <span class="muted small">{{ sync.busy ? "Syncing…" : sync.at ? `Last synced ${ago(new Date(sync.at).toISOString())}` : "Not synced yet" }}</span>
        <span v-if="sync.error" class="notice">{{ sync.error }}</span></div>
      <ion-button class="btn" expand="block" :disabled="sync.busy" @click="syncNow({ quiet: false })">Sync now</ion-button>
      <p class="muted small" style="margin:0 var(--s1)">On your other iPhone or iPad: mySkoda › Settings › Sync, and type the same sync code. If you've lost it, turn sync off here and start again with a new one.</p>
      <div class="btnrow"><ion-button class="btn soft" @click="off(false)">Turn off on this device</ion-button><ion-button class="btn soft-danger" @click="off(true)">Turn off everywhere</ion-button></div>
    </template>
    <template v-else>
      <p class="muted" style="margin:0">Keep your saved trips, logs, notes, documents list, maintenance, prices and settings the same on your iPhone and iPad. Everything is encrypted on the device with your sync code; the bridge can't read it. Photos stay on each device; your API key never leaves this one.</p>
      <div class="field-label">Start here</div>
      <div class="card code"><b class="mono">{{ fresh }}</b><ion-button size="small" class="soft" @click="copyCode">Copy</ion-button></div>
      <ion-button class="btn" expand="block" @click="go(fresh)">Use this code and sync</ion-button>
      <p class="muted small" style="margin:0 var(--s1)">Keep the code somewhere safe, like your password manager: it's the only way to read your synced data.</p>
      <div class="field-label">Or join a device that already syncs</div>
      <ion-list class="inset" lines="full"><ion-item><ion-input v-model="typed" label="Sync code" label-placement="stacked" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" autocapitalize="characters" spellcheck="false" /></ion-item></ion-list>
      <ion-button class="btn soft" expand="block" :disabled="typed.replace(/[^A-Za-z0-9]/g, '').length < 16" @click="go(typed)">Join</ion-button>
    </template>
  </div>
</template>
<script setup>
import { ref } from "vue";
import { IonList, IonItem, IonIcon, IonButton, IonInput } from "@ionic/vue";
import { syncOutline } from "ionicons/icons";
import { settings, toast, ago } from "../../lib/store.js";
import { sync, newCode, startSync, stopSync, syncNow } from "../../lib/sync.js";
const fresh = newCode(), typed = ref("");
async function copyCode() { try { await navigator.clipboard.writeText(fresh); toast("Sync code copied", "ok"); } catch { toast("Couldn't copy it. Select the code and copy it by hand.", "bad"); } }
async function go(code) { try { await startSync(code); } catch (e) { toast(e.message, "bad"); } }
async function off(everywhere) { await stopSync(everywhere); toast(everywhere ? "Sync off, and the synced data deleted" : "Sync off on this device", "ok"); }
</script>
<style scoped>
.code b { -webkit-user-select: text; user-select: text; }
.center { display: grid; justify-items: center; gap: 4px; text-align: center; }
.big { font-size: 36px; color: var(--ok); }
.code { display: flex; align-items: center; justify-content: space-between; gap: var(--s2); }
.mono { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 17px; letter-spacing: .04em; }
</style>
