<template>
  <ion-page data-tab="climate">
    <AppHeader />
    <ion-content :scroll-events="true">
      <Refresher />
      <div class="wrap" v-if="S.data">
        <div v-if="!c" class="card empty"><ion-icon :icon="snowOutline" /><div>Climate data isn't available for this car.</div><div class="small">{{ S.data.errors?.climate }}</div></div>
        <template v-else>
          <div v-if="fc" class="wxcard" :class="fc.advice">
            <ion-icon :icon="fc.sky === 'rain' ? rainyOutline : fc.sky === 'snow' ? snowOutline : fc.sky === 'clear' ? sunnyOutline : cloudOutline" />
            <div class="grow">
              <b>{{ num(fc.c, 0) }} °C {{ nd.assumed ? "tomorrow at " : "at your departure, " }}{{ nd.at.toLocaleString(undefined, { weekday: nd.assumed ? undefined : "short", hour: "numeric", minute: "2-digit" }) }}</b>
              <span class="muted small">{{ fc.advice === "warm" ? (fc.frost ? "Frost likely: warm the cabin and clear the windows before you go." : "Cold: a warm cabin makes the start nicer and saves range on the road.")
                : fc.advice === "cool" ? "Hot: cool the cabin before you get in." : "Mild: no need to warm or cool the cabin." }}{{ fc.rain >= 40 ? ` ${fc.rain} % chance of rain.` : "" }}</span>
            </div>
            <ion-button v-if="fc.advice && timerToSet" size="small" class="btn soft" @click="climateOnTimer">On the timer</ion-button>
          </div>
          <div class="card center">
            <h3>Cabin <small>{{ c.updated ? ago(c.updated) : "" }}</small></h3>
            <span class="state" :class="{ on }"><ion-icon :icon="snowOutline" />{{ on ? nice(c.state) : "Off" }}{{ on && c.readyAt ? " · ready " + hhmmOf(c.readyAt) : "" }}</span>
            <div class="dial">
              <button class="round" @click="bump(-0.5)" aria-label="Cooler"><ion-icon :icon="removeOutline" /></button>
              <div class="temp">{{ degNum(temp) }}<sup>°C</sup></div>
              <button class="round" @click="bump(0.5)" aria-label="Warmer"><ion-icon :icon="addOutline" /></button>
            </div>
            <div class="chips c" style="margin-bottom:var(--s4)">
              <span v-if="c.outsideC != null" class="chip off">Outside {{ deg(c.outsideC) }}</span>
              <span v-if="c.targetC != null && c.targetC !== temp" class="chip off">Car set to {{ deg(c.targetC) }}</span>
            </div>
            <div class="btnrow">
              <template v-if="on">
                <ion-button class="btn" color="danger" @click="act('ac_stop', {}, 'Stop climate')" :disabled="!!busy('climate')">Stop climate</ion-button>
                <ion-button v-if="X()" class="btn soft" @click="act('target_temperature', { temperature: temp }, `Temperature ${deg(temp)}`)">Set {{ deg(temp) }}</ion-button>
              </template>
              <ion-button v-else class="btn" expand="block" @click="act('ac_start', { temperature: temp }, `Climate ${deg(temp)}`)" :disabled="!!busy('climate')">
                {{ busy("climate") ? "Sending…" : `Start climate at ${deg(temp)}` }}
              </ion-button>
            </div>
          </div>

          <div class="h">Heating and air</div>
          <ion-list class="inset" lines="full">
            <ion-item v-if="X() || hasWin">
              <ion-icon slot="start" :icon="thermometerOutline" /><ion-label>Window heating</ion-label>
              <Toggle v-if="X()" slot="end" :on="winOn" group="window_heating" label="Window heating" @change="(v) => act(v ? 'window_heating_start' : 'window_heating_stop', {}, v ? 'Window heating on' : 'Window heating off')" />
              <span v-else slot="end" class="chip" :class="{ off: !winOn }">{{ winOn ? "On" : "Off" }}</span>
            </ion-item>
            <ion-item v-if="has('ACTIVE_VENTILATION') && caps().length">
              <ion-icon slot="start" :icon="cloudOutline" />
              <ion-label>Ventilation<span class="sub">{{ [vent.state ? nice(vent.state) : null, vent.durationMin ? `runs ${vent.durationMin} min` : null].filter(Boolean).join(" · ") || "Fresh air while parked" }}</span></ion-label>
              <Toggle slot="end" :on="ventOn" group="ventilation" label="Ventilation" @change="(v) => act(v ? 'ventilation_start' : 'ventilation_stop', {}, v ? 'Start ventilation' : 'Stop ventilation')" />
            </ion-item>
            <ion-item v-if="has('AUXILIARY_HEATING') && caps().length">
              <ion-icon slot="start" :icon="flameOutline" />
              <ion-label>Auxiliary heating<span class="sub">{{ auxSub || "Needs your S-PIN" }}</span></ion-label>
              <Toggle slot="end" :on="auxOn" group="aux" label="Auxiliary heating" @change="(v) => act(v ? 'aux_heating_start' : 'aux_heating_stop', v ? { temperature: temp } : {}, v ? 'Start auxiliary heating' : 'Stop auxiliary heating')" />
            </ion-item>
            <template v-if="X() && (c.seatLeft != null || c.seatRight != null)">
              <ion-item><ion-icon slot="start" :icon="flameOutline" /><ion-label>Driver's seat heating</ion-label>
                <Toggle slot="end" :on="!!c.seatLeft" group="seat_heating" label="Driver's seat heating" @change="(v) => seat('left', v)" /></ion-item>
              <ion-item><ion-icon slot="start" :icon="flameOutline" /><ion-label>Passenger seat heating</ion-label>
                <Toggle slot="end" :on="!!c.seatRight" group="seat_heating" label="Passenger seat heating" @change="(v) => seat('right', v)" /></ion-item>
            </template>
          </ion-list>

          <template v-if="X()">
            <div class="h">Climate timers</div>
            <ion-list class="inset" lines="full" v-if="(c.timers || []).length">
              <template v-for="t in c.timers" :key="t.id">
                <ion-item button :detail="false" @click="editT = editT?.id === t.id ? null : { id: t.id, time: String(t.time || '').slice(0, 5), days: [...(t.days || [])] }">
                  <ion-icon slot="start" :icon="timeOutline" />
                  <ion-label><b>{{ String(t.time || "").slice(0, 5) }}</b><span class="sub">{{ t.type === "ONE_OFF" ? "Once" : daysText({ days: t.days, type: "RECURRING" }) }}</span></ion-label>
                  <Toggle slot="end" :on="!!t.enabled" group="climate_timer" :label="`Climate timer ${String(t.time || '').slice(0, 5)}`"
                    @change="(v) => act('climate_timer', { id: t.id, enabled: v }, `Climate timer ${v ? 'on' : 'off'}`)" @click.stop />
                </ion-item>
                <ion-item v-if="editT?.id === t.id" class="edit">
                  <div class="tedit">
                    <div class="row"><span class="muted">Cabin ready at</span><input type="time" v-model="editT.time" aria-label="Time" /></div>
                    <div class="days"><button v-for="d in DAYS" :key="d" class="chip" :class="editT.days.includes(d) ? 'acc' : 'off'" @click="editT.days = editT.days.includes(d) ? editT.days.filter((x) => x !== d) : [...editT.days, d]">{{ dayShort(d) }}</button></div>
                    <ion-button size="small" class="btn" :disabled="!editT.days.length" @click="saveTimer">Save</ion-button>
                  </div>
                </ion-item>
              </template>
            </ion-list>
            <div v-else class="card tipcard">
              <span class="muted">Your car warms or cools the cabin with its departure timers. Switch on climate for a timer and the cabin is ready when you leave.</span>
              <ion-button size="small" class="btn soft" router-link="/charging/timers">Departure timers</ion-button>
            </div>
          </template>

          <template v-if="c.acAtUnlock != null || c.withoutExternalPower != null">
          <div class="h">When climate runs</div>
          <ion-list class="inset" lines="full">
            <ion-item v-if="c.acAtUnlock != null">
              <ion-icon slot="start" :icon="lockOpenOutline" /><ion-label>Start climate when unlocked</ion-label>
              <Toggle v-if="X()" slot="end" :on="!!c.acAtUnlock" group="ac_at_unlock" label="Start climate when unlocked" @change="(v) => act('ac_at_unlock', { enabled: v }, `Climate on unlock ${v ? 'on' : 'off'}`)" />
              <span v-else slot="end" class="chip" :class="{ off: !c.acAtUnlock }">{{ c.acAtUnlock ? "On" : "Off" }}</span>
            </ion-item>
            <ion-item v-if="c.withoutExternalPower != null">
              <ion-icon slot="start" :icon="batteryHalfOutline" /><ion-label>Run on battery<span class="sub">When not plugged in</span></ion-label>
              <Toggle v-if="X()" slot="end" :on="!!c.withoutExternalPower" group="ac_without_external_power" label="Run on battery" @change="(v) => act('ac_without_external_power', { enabled: v }, `Run on battery ${v ? 'on' : 'off'}`)" />
              <span v-else slot="end" class="chip" :class="{ off: !c.withoutExternalPower }">{{ c.withoutExternalPower ? "On" : "Off" }}</span>
            </ion-item>
          </ion-list>
          </template>

          <template v-if="X() && (c.camping != null || (has('CAMPING_MODE') && caps().length))">
            <div class="h">Camping mode</div>
            <ion-list class="inset" lines="full">
              <ion-item>
                <ion-icon slot="start" :icon="leafOutline" />
                <ion-label class="ion-text-wrap">Keep the cabin at {{ deg(temp) }}<span class="sub">{{ c.camping ? (c.campingEndsAt ? "On until " + hhmmOf(c.campingEndsAt) : "On") : "Uses the high-voltage battery" }}</span></ion-label>
                <Toggle slot="end" :on="!!c.camping" group="camping" label="Camping mode" @change="(v) => act(v ? 'camping_start' : 'camping_stop', v ? { temperature: temp } : {}, v ? 'Camping mode on' : 'Camping mode off')" />
              </ion-item>
            </ion-list>
          </template>

        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { IonPage, IonContent, IonList, IonItem, IonLabel, IonIcon, IonButton } from "@ionic/vue";
import { snowOutline, removeOutline, addOutline, thermometerOutline, cloudOutline, flameOutline, lockOpenOutline, batteryHalfOutline, leafOutline, timeOutline, rainyOutline, sunnyOutline } from "ionicons/icons";
import AppHeader from "../components/AppHeader.vue";
import Refresher from "../components/Refresher.vue";
import Toggle from "../components/Toggle.vue";
import { S, act, busy, has, caps, X, ago } from "../lib/store.js";
import { weather, forecastAt, nextDeparture } from "../lib/extra.js";
import { num, nice, hhmmOf, daysText, DAYS, dayShort, deg, degNum } from "../lib/format.js";

const c = computed(() => S.data?.climate);
// editing a climate timer (Škoda ID extras)
const editT = ref(null);
async function saveTimer() { const e = editT.value; if (await act("climate_timer", { id: e.id, time: e.time, days: e.days, enabled: true }, `Climate timer ${e.time}`)) editT.value = null; }
// the forecast at the car for the next departure (Open-Meteo, no Škoda requests)
const hourly = ref(null);
watch(() => S.data?.position?.lat, async () => { hourly.value = await weather(); }, { immediate: true });
const nd = computed(() => (S.tick, nextDeparture()));
const fc = computed(() => forecastAt(hourly.value, nd.value.at));
// with a departure timer: switch its climate on, so the car does it by itself
const timerToSet = computed(() => X() && nd.value.timer && !nd.value.timer.climatisation);
function climateOnTimer() { const t = nd.value.timer; act("departure_timer", { id: t.id, climatisation: true, enabled: true }, `Climate on the ${t.time} timer`); }
const temp = computed(() => S.temp ?? c.value?.targetC ?? 21);
const bump = (dv) => { S.temp = Math.min(30, Math.max(16, temp.value + dv)); };
const on = computed(() => !!(c.value?.state && !["OFF", "INVALID"].includes(c.value.state)));
const winOn = computed(() => c.value?.windowHeatingFront === "ON" || c.value?.windowHeatingRear === "ON");
const hasWin = computed(() => c.value?.windowHeatingFront && c.value.windowHeatingFront !== "UNSUPPORTED");
const vent = computed(() => S.data?.vent || {});
const ventOn = computed(() => !!(vent.value.state && !["OFF", "UNKNOWN", "INVALID"].includes(vent.value.state)));
const aux = computed(() => S.data?.aux || {});
const auxOn = computed(() => !!(aux.value.state && !["OFF", "UNKNOWN", "INVALID"].includes(aux.value.state)));
const auxSub = computed(() => [aux.value.state ? nice(aux.value.state) : null, aux.value.startMode ? nice(aux.value.startMode) : null, aux.value.durationMin ? `${aux.value.durationMin} min` : null,
  aux.value.targetC != null ? deg(aux.value.targetC) : null, aux.value.readyAt ? `ready ${hhmmOf(aux.value.readyAt)}` : null].filter(Boolean).join(" · "));
function seat(side, v) {
  const body = { left: side === "left" ? v : !!c.value.seatLeft, right: side === "right" ? v : !!c.value.seatRight };
  act("seat_heating", body, `${side === "left" ? "Driver" : "Passenger"} seat heating ${v ? "on" : "off"}`);
}
</script>
<style scoped>
.state ion-icon { font-size: 15px; }
.round ion-icon { font-size: 22px; }
.wxcard { display: flex; align-items: center; gap: var(--s3); padding: var(--s3) var(--s4); border-radius: var(--r); background: var(--surface); box-shadow: var(--shadow); }
.wxcard > ion-icon { box-sizing: content-box; font-size: 20px; padding: 8px; border-radius: 10px; background: var(--acc-bg); color: var(--accent); flex: none; }
.wxcard.warm > ion-icon { color: var(--cold); background: color-mix(in srgb, var(--cold) 16%, transparent); } .wxcard.cool > ion-icon { color: var(--warn); background: var(--warn-bg); }
.wxcard .grow { flex: 1; display: grid; gap: 2px; }
.wxcard b { font-size: 15px; }
.tedit { display: grid; gap: var(--s3); padding: var(--s3) 0; width: 100%; }
.tedit .row { display: flex; align-items: center; gap: var(--s2); }
.tedit input { background: var(--surface2); color: var(--text); border: 0; border-radius: 10px; height: 34px; padding: 0 8px; font: inherit; }
.tedit .days { display: flex; flex-wrap: wrap; gap: 6px; } .tedit .chip { border: 0; cursor: pointer; }
.tipcard { display: grid; gap: var(--s3); justify-items: start; }
</style>
