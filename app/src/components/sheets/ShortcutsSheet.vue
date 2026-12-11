<template>
  <div class="sheet">
    <p class="muted" style="margin:0">Ask Siri for the car's status, warm it up or start charging, and put the status on your Home Screen as a widget. You set it up once in Apple's Shortcuts app with the values below.</p>

    <div class="h">Your values</div>
    <ion-list class="inset" lines="full">
      <ion-item v-for="v in values" :key="v.l">
        <ion-label class="ion-text-wrap">{{ v.l }}<span class="sub mono">{{ v.show }}</span></ion-label>
        <ion-button slot="end" class="soft" size="small" @click="copy(v.copy, v.l)">Copy</ion-button>
      </ion-item>
    </ion-list>
    <p class="notice">The API key works like a password for your car. Keep these shortcuts on your own phone and don't share them.</p>

    <div class="h">1 · Car status (and widget)</div>
    <ol class="steps">
      <li>Open the <b>Shortcuts</b> app, tap <b>+</b>, then <b>Add Action</b> and choose <b>Get Contents of URL</b>.</li>
      <li>Paste the <b>Status address</b> as the URL.</li>
      <li>Tap the arrow on the action: leave Method on <b>GET</b>, add a <b>Header</b> named <code>X-Api-Key</code> and paste your <b>API key</b> as its value.</li>
      <li>Add the action <b>Show Result</b> (or <b>Speak Text</b> for Siri to read it out).</li>
      <li>Name the shortcut <b>Car status</b>. Now say <i>"Hey Siri, car status"</i>.</li>
      <li>For the widget: touch and hold the Home Screen, tap <b>Edit</b> › <b>Add Widget</b> › <b>Shortcuts</b>, and pick <b>Car status</b>. One tap shows battery, range and lock state.</li>
    </ol>

    <div class="h">2 · Commands</div>
    <ol class="steps">
      <li>New shortcut › <b>Get Contents of URL</b>, paste a <b>command address</b> from the list below.</li>
      <li>Set Method to <b>POST</b>, add the same <code>X-Api-Key</code> header, and for commands with a value set Request Body to <b>JSON</b> with the field shown.</li>
      <li>Name it the way you'll say it, like <i>"Warm up the car"</i>.</li>
    </ol>
    <ion-list class="inset" lines="full">
      <ion-item v-for="c in commands" :key="c.name">
        <ion-label class="ion-text-wrap">{{ c.label }}<span class="sub mono">…/actions/{{ c.name }}</span><span v-if="c.body" class="sub">JSON: <code>{{ c.body }}</code></span></ion-label>
        <ion-button slot="end" class="soft" size="small" @click="copy(`${base}/actions/${c.name}`, c.label)">Copy</ion-button>
      </ion-item>
    </ion-list>
    <p class="muted small" style="margin:0 var(--s1)">Each command, and a status check when the last one is older than a few minutes, uses one of Škoda's hourly requests for your car ({{ S.data?.quota?.limit || 20 }} per hour). Locking and unlocking stay in the app, because they need your S-PIN.</p>
  </div>
</template>
<script setup>
import { computed } from "vue";
import { IonList, IonItem, IonLabel, IonButton } from "@ionic/vue";
import { S, settings, bridgeUrl, keyHint, toast, has } from "../../lib/store.js";

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const base = computed(() => `${bridgeUrl()}/api/vehicles/${settings.vin}`);
const status = computed(() => `${base.value}/summary?format=text&tz=${encodeURIComponent(tz)}`);
const values = computed(() => [
  { l: "Status address", show: status.value, copy: status.value },
  { l: "API key", show: settings.apiKey ? keyHint(settings.apiKey) : "Add your API key in Settings first", copy: settings.apiKey },
]);
const commands = computed(() => [
  { name: "ac_start", label: "Start climate", body: '{"temperature": 21}' },
  { name: "ac_stop", label: "Stop climate" },
  { name: "charge_start", label: "Start charging" },
  { name: "charge_stop", label: "Stop charging" },
  { name: "charge_limit", label: "Set the charge limit", body: '{"limit": 80}' },
  ...(has("ACTIVE_VENTILATION") ? [{ name: "ventilation_start", label: "Start ventilation" }] : []),
]);
async function copy(text, what) {
  if (!text) return toast("Nothing to copy yet.", "bad");
  try { await navigator.clipboard.writeText(text); toast(`${what} copied`, "ok"); }
  catch { toast("Couldn't copy. Press and hold the text instead.", "bad"); }
}
</script>
<style scoped>
.mono { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 12px; word-break: break-all; }
.steps { margin: 0; padding-left: 22px; display: grid; gap: var(--s2); line-height: 1.45; font-size: 15px; }
.steps li::marker { color: var(--accent); font-weight: 700; }
code { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 13px; background: var(--surface2); padding: 1px 5px; border-radius: 6px; }
</style>
