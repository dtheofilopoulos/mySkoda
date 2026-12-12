<template>
  <div class="sheet">
    <ion-list class="inset" lines="full">
      <ion-item>
        <ion-icon slot="start" :icon="notificationsOutline" />
        <ion-label class="ion-text-wrap">Notifications<span class="sub">{{ N.on ? (N.lastCheck ? `Last look at the car ${ago(new Date(N.lastCheck).toISOString())}` : "On · the first look runs within 15 minutes") : "Off" }}</span></ion-label>
        <ion-toggle slot="end" :key="'n' + rev" :checked="N.on" :disabled="N.busy || !!blocker" @ionChange="toggle($event.detail.checked)" aria-label="Notifications" />
      </ion-item>
    </ion-list>
    <p v-if="blocker" class="notice">{{ blocker }}</p>
    <p v-if="N.error && N.on" class="notice">Last check failed: {{ N.error }}</p>

    <template v-if="N.on">
      <template v-for="g in groups" :key="g">
        <div class="h">{{ g }}</div>
        <ion-list class="inset" lines="full">
          <ion-item v-for="e in EVENT_LABELS.filter((x) => x.group === g)" :key="e.id">
            <ion-label class="ion-text-wrap">{{ e.label }}<span class="sub">{{ e.id === "leaveSoon" ? (habitsText() ? `You usually leave ${habitsText()}. A heads-up 20 minutes before, with the battery and the weather` : "Learning when you usually leave from your trips: it needs a few weeks of driving") : e.sub }}</span></ion-label>
            <ion-toggle slot="end" :key="e.id + rev" :checked="eventOn(e.id)" @ionChange="pick(e.id, $event.detail.checked)" :aria-label="e.label" />
          </ion-item>
          <ion-item v-if="g === 'Charging' && eventOn('chargedTo')">
            <ion-label>Tell me at</ion-label>
            <ion-select slot="end" interface="action-sheet" :value="settings.alertPct || 80" @ionChange="settings.alertPct = $event.detail.value; save(); syncNotify()" aria-label="Level">
              <ion-select-option v-for="v in [50, 60, 70, 75, 80, 85, 90, 95]" :key="v" :value="v">{{ v }} %</ion-select-option>
            </ion-select>
          </ion-item>
        </ion-list>
      </template>

      <div class="h">When</div>
      <ion-list class="inset" lines="full">
        <ion-item>
          <ion-icon slot="start" :icon="moonOutline" /><ion-label>Night hours</ion-label>
          <span slot="end" class="hours"><input type="time" v-model="settings.nightFrom" @change="changed" aria-label="Night starts" /> – <input type="time" v-model="settings.nightTo" @change="changed" aria-label="Night ends" /></span>
        </ion-item>
        <ion-item v-if="eventOn('plugTonight')">
          <ion-icon slot="start" :icon="flashOutline" /><ion-label class="ion-text-wrap">Plug-in reminder<span class="sub">Below {{ settings.plugPct }} %</span></ion-label>
          <span slot="end" class="hours"><input type="time" v-model="settings.plugAt" @change="changed" aria-label="Reminder time" /></span>
        </ion-item>
        <ion-item v-if="eventOn('plugTonight')">
          <ion-range :value="Number(settings.plugPct)" :min="20" :max="70" :step="5" :snaps="true" aria-label="Remind below" @ionChange="(e) => { settings.plugPct = e.detail.value; changed(); }">
            <span slot="start" class="muted small">20 %</span><span slot="end" class="muted small">70 %</span>
          </ion-range>
        </ion-item>
        <ion-item>
          <ion-icon slot="start" :icon="shieldOutline" /><ion-label class="ion-text-wrap">Away mode<span class="sub">Tell me if the car moves at any time, for holidays or trips without it</span></ion-label>
          <ion-toggle slot="end" v-model="settings.away" @ionChange="changed" aria-label="Away mode" />
        </ion-item>
      </ion-list>
      <ion-button class="btn soft" expand="block" @click="sendTest">Send a test notification</ion-button>
    </template>

    <p class="muted small" style="margin:0 var(--s1)">While notifications are on, the bridge keeps your API key and this phone's push address. It looks at the car every 15 minutes (up to 4 of Škoda's 20 hourly requests, fewer when the app has just looked) and runs reminders and scheduled charge limits every 5. Turn it off and the bridge deletes both.</p>
  </div>
</template>
<script setup>
import { habitsText } from "../../lib/habits.js";
import { ref } from "vue";
import { IonList, IonItem, IonLabel, IonIcon, IonToggle, IonButton, IonRange, IonSelect, IonSelectOption } from "@ionic/vue";
import { notificationsOutline, moonOutline, flashOutline, shieldOutline } from "ionicons/icons";
import { settings, save, toast, ago } from "../../lib/store.js";
import { N, EVENT_LABELS, checkNotify, enableNotify, disableNotify, setEvent, eventOn, testNotify, pushBlocker, syncNotify } from "../../lib/notify.js";

const groups = [...new Set(EVENT_LABELS.map((e) => e.group))];
const rev = ref(0), blocker = ref("");
checkNotify().then(() => { blocker.value = N.available ? pushBlocker() : ""; });
async function toggle(on) {
  try { on ? await enableNotify() : await disableNotify(); toast(on ? "Notifications on" : "Notifications off. The bridge no longer keeps your key.", "ok"); }
  catch (e) { if (!e.handled) toast(e.message, "bad"); rev.value++; }
}
async function pick(id, on) { try { await setEvent(id, on); } catch (e) { if (!e.handled) toast(e.message, "bad"); rev.value++; } }
function changed() { save(); syncNotify(); }
async function sendTest() { try { await testNotify(); toast("Sent. It should arrive in a few seconds.", "ok"); } catch (e) { if (!e.handled) toast(e.message, "bad"); } }
</script>
<style scoped>
.hours { display: flex; align-items: center; gap: 6px; }
.hours input { background: var(--surface2); color: var(--text); border: 0; border-radius: 10px; height: 34px; padding: 0 8px; font: inherit; }
</style>
