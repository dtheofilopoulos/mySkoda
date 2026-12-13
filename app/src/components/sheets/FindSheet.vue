<template>
  <div class="sheet">
    <ion-searchbar ref="box" v-model="q" placeholder="Tolls, charge limit, Face ID, logbook…" :debounce="0" enterkeyhint="go" @keyup.enter="first && go(first)" />
    <template v-for="g in groups" :key="g.name">
      <div class="h">{{ g.name }}</div>
      <ion-list class="inset" lines="full">
        <ion-item v-for="x in g.items" :key="x.t" button detail @click="go(x)">
          <ion-icon slot="start" :icon="x.i" />
          <ion-label class="ion-text-wrap">{{ x.t }}<span class="sub">{{ x.s }}</span></ion-label>
        </ion-item>
      </ion-list>
    </template>
    <p v-if="!groups.length" class="muted center" style="margin-top:var(--s4)">Nothing for "{{ q }}". Try another word, like charge, climate or trip.</p>
  </div>
</template>
<script setup>
import { computed, ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { IonSearchbar, IonList, IonItem, IonLabel, IonIcon } from "@ionic/vue";
import { carSportOutline, thermometerOutline, flashOutline, locationOutline, navigateOutline, mapOutline, barChartOutline, sparklesOutline, trophyOutline,
  documentTextOutline, buildOutline, peopleOutline, notificationsOutline, calendarOutline, shareSocialOutline, carOutline, syncOutline, micOutline,
  giftOutline, informationCircleOutline, cashOutline, cardOutline, keyOutline, personCircleOutline, phonePortraitOutline, colorPaletteOutline,
  shieldCheckmarkOutline, saveOutline, timeOutline, listOutline, readerOutline, bookOutline } from "ionicons/icons";
import { S, X } from "../../lib/store.js";
const router = useRouter();
const q = ref(""), box = ref(null);
onMounted(() => setTimeout(() => box.value?.$el?.setFocus?.(), 400));
// everything you can open, with the words people would look for it by
const page = (path) => () => { S.modal = null; router.push(path); };
const sheet = (m, arg = null) => () => { S.modalArg = arg; S.modal = m; };
const ALL = () => [
  { g: "Sections", t: "Car", s: "The dashboard: battery, range, lock, what's on", i: carSportOutline, k: "dashboard home battery range lock status", go: page("/home") },
  { g: "Sections", t: "Climate", s: "Heat or cool the cabin, timers, seat and window heating", i: thermometerOutline, k: "climate heating air conditioning cabin temperature seat window defrost timer ventilation camping", go: page("/climate") },
  { g: "Sections", t: "Charging", s: "Charge limit, now, where and when", i: flashOutline, k: "charging charge limit current ampere plug start stop", go: page("/charging") },
  { g: "Sections", t: "Charging timers", s: "Departure timers and charging windows", i: timeOutline, k: "departure timer schedule morning", go: page("/charging/timers"), x: true },
  { g: "Sections", t: "Charging locations", s: "Home, work: limits and cheap hours", i: locationOutline, k: "profile location home charging cheap night", go: page("/charging/locations") },
  { g: "Sections", t: "Charging history", s: "Sessions, kWh, costs and battery health", i: listOutline, k: "history sessions battery health soh capacity export pdf", go: page("/charging/history"), x: true },
  { g: "Sections", t: "Location", s: "Where it's parked, reach map, nearby chargers, parking note", i: locationOutline, k: "map parked where position parking note reach chargers nearby walk", go: page("/location") },
  { g: "Sections", t: "Planner", s: "Plan a trip, your saved trips", i: navigateOutline, k: "planner trip saved planned", go: page("/planner") },
  { g: "Trips", t: "Plan a trip", s: "Charging stops, tolls, weather, the best time to leave", i: mapOutline, k: "plan trip route charging stops tolls weather navigation google apple maps car send pdf e-pass", go: sheet("plan") },
  { g: "Trips", t: "Driven trips and logbook", s: "Every trip, eco score, business or private, logbook PDF", i: readerOutline, k: "driven trips logbook business private eco score split cost history", go: page("/planner?view=driven"), x: true },
  { g: "Your driving", t: "Reports", s: "Monthly and annual: km, kWh, cost, savings, PDF", i: barChartOutline, k: "report monthly annual cost savings petrol co2 budget pdf", go: sheet("reports"), x: true },
  { g: "Your driving", t: "Insights", s: "Real range, consumption, the weather, your habits", i: sparklesOutline, k: "insights range consumption efficiency speed weather habits", go: sheet("insights"), x: true },
  { g: "Your driving", t: "Badges and goals", s: "Levels, the weekly challenge, your own goals", i: trophyOutline, k: "badges medals achievements goals challenge level", go: sheet("medals"), x: true },
  { g: "Car", t: "Car details", s: "Service, warning lights, software, equipment", i: carOutline, k: "details service inspection oil warning lights software update equipment vin", go: sheet("details") },
  { g: "Car", t: "Car documents", s: "Insurance, registration, inspection, with reminders", i: documentTextOutline, k: "documents insurance registration kteo inspection expiry photos", go: sheet("docs") },
  { g: "Car", t: "Maintenance log", s: "Tyres, wipers, washes: reminders by date or km", i: buildOutline, k: "maintenance log tyres service reminders", go: sheet("maint") },
  { g: "Car", t: "Škoda account", s: "Who can use the car, favourite places, the owner's manual", i: peopleOutline, k: "account guests users access favourites places manual owner", go: sheet("account"), x: true },
  { g: "Car", t: "Škoda Club", s: "Your points, badges, the daily check-in", i: trophyOutline, k: "club loyalty points badges check-in rewards challenges myskoda", go: sheet("club"), x: true },
  { g: "Car", t: "Your cars", s: "More than one car", i: carSportOutline, k: "cars switch car vehicles", go: sheet("cars") },
  { g: "Settings", t: "Car name, plate, battery size", s: "Settings › Your car", i: carSportOutline, k: "name plate battery size kwh vin", go: sheet("settings", "car") },
  { g: "Settings", t: "Prices, night rate, networks, heat pump", s: "Settings › Charging and costs", i: cashOutline, k: "price electricity cost night rate tariff networks ppc incharge eko budget heat pump", go: sheet("settings", "costs") },
  { g: "Settings", t: "Motorway tolls and your e-pass", s: "Settings › Motorway tolls", i: cardOutline, k: "tolls e-pass epass attiki odos drivev green discount", go: sheet("settings", "tolls") },
  { g: "Settings", t: "Notifications", s: "Charging done, unlocked, battery low, trip reminders", i: notificationsOutline, k: "notifications alerts push", go: sheet("notify") },
  { g: "Settings", t: "Charge limit by weekday", s: "A different limit each day, run by the bridge", i: calendarOutline, k: "limit weekday schedule automation", go: sheet("limits") },
  { g: "Settings", t: "Škoda API key", s: "Settings › Škoda's official API", i: keyOutline, k: "api key expire quota requests", go: sheet("settings", "api") },
  { g: "Settings", t: "Škoda ID sign-in (extras)", s: "Lock, trips, history, timers", i: personCircleOutline, k: "skoda id sign in login extras password", go: sheet("settings", "extras") },
  { g: "Settings", t: "Spoken tips, maps app, app icon count", s: "Settings › Using the app", i: phonePortraitOutline, k: "spoken voice carplay speak maps google apple badge count", go: sheet("settings", "app") },
  { g: "Settings", t: "Light or dark, app icon", s: "Settings › Appearance", i: colorPaletteOutline, k: "theme dark light appearance icon", go: sheet("settings", "look") },
  { g: "Settings", t: "Face ID, privacy, checks before car commands", s: "Settings › Privacy and security", i: shieldCheckmarkOutline, k: "face id lock privacy security verify confirm passkey", go: sheet("settings", "security") },
  { g: "Settings", t: "Back up, restore, sync, share", s: "Settings › Your data", i: saveOutline, k: "backup restore export import sync devices data", go: sheet("settings", "data") },
  { g: "Share", t: "Share and connect", s: "Family links, calendar, Home Assistant", i: shareSocialOutline, k: "share family link calendar outlook google home assistant", go: sheet("share") },
  { g: "Share", t: "Sync your devices", s: "End-to-end encrypted", i: syncOutline, k: "sync devices ipad encrypted", go: sheet("sync") },
  { g: "Share", t: "Siri and Shortcuts", s: "\"Hey Siri, warm up the car\"", i: micOutline, k: "siri shortcuts action button voice", go: sheet("shortcuts") },
  { g: "App", t: "What's new", s: "Everything that's been added", i: giftOutline, k: "new changes changelog version", go: sheet("whatsnew") },
  { g: "App", t: "About", s: "Versions, your data, report a problem", i: informationCircleOutline, k: "about version help support privacy", go: sheet("about") },
  { g: "App", t: "Owner's manual", s: "Škoda's manual for your car", i: bookOutline, k: "manual handbook owner instructions", go: sheet("account"), x: true },
];
const norm = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const found = computed(() => {
  const all = ALL().filter((x) => !x.x || X()), w = norm(q.value.trim()).split(/\s+/).filter(Boolean);
  if (!w.length) return all;
  // every word must match the name, the line under it or the words it's known by; the name counts most
  return all.map((x) => { const name = norm(x.t), hay = `${name} ${norm(x.s)} ${norm(x.k)}`;
    return w.every((y) => hay.includes(y)) ? { ...x, score: w.reduce((a, y) => a + (name.includes(y) ? 2 : 1), 0) } : null; })
    .filter(Boolean).sort((a, b) => b.score - a.score);
});
const first = computed(() => found.value[0]);
const groups = computed(() => {
  if (q.value.trim()) return found.value.length ? [{ name: "Found", items: found.value }] : [];
  const out = []; for (const x of found.value) { let g = out.find((y) => y.name === x.g); if (!g) out.push((g = { name: x.g, items: [] })); g.items.push(x); }
  return out;
});
function go(x) { x.go(); }
</script>
