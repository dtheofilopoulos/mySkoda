<template>
  <div class="sheet">
    <div class="card hero"><span class="eyebrow">mySkoda {{ VERSION }}</span><b>{{ VERSION === "2.0.0" ? "The biggest update yet" : "What’s new" }}</b><span class="muted">Here's what's new. Everything is optional, and nothing changes how the app works until you try it.</span></div>
    <template v-for="g in groups" :key="g.t">
      <div class="h">{{ g.t }}</div>
      <ion-list class="inset" lines="full">
        <ion-item v-for="i in g.items" :key="i.t" :button="!!i.go" :detail="!!i.go" @click="i.go && go(i.go)">
          <span slot="start" class="ic-badge emo"><ion-icon :icon="i.e" /></span><ion-label class="ion-text-wrap">{{ i.t }}<span class="sub">{{ i.s }}</span></ion-label>
        </ion-item>
      </ion-list>
    </template>
    <ion-button class="btn" expand="block" @click="S.modal = null">Let's go</ion-button>
  </div>
</template>
<script setup>
import { IonList, IonItem, IonLabel, IonButton, IonIcon } from "@ionic/vue";
import { searchOutline, cashOutline, appsOutline, barChartOutline, bookmarkOutline, calendarOutline, documentTextOutline, flashOutline, lockClosedOutline, mapOutline, navigateOutline, notificationsOutline, syncOutline, trophyOutline, carOutline, alarmOutline, walletOutline } from "ionicons/icons";
import { useRouter } from "vue-router";
import { S, VERSION } from "../../lib/store.js";
const router = useRouter();
function go(to) { if (to.startsWith("/")) { S.modal = null; router.push(to); } else S.modal = to; }
const groups = [
  { t: "New in 2.3", items: [
    { e: navigateOutline, t: "Overnight, ready for tomorrow", s: "When a saved trip needs more than 80 %, Overnight charges for it.", go: "/home" },
    { e: flashOutline, t: "A free charger instead of a full one", s: "When a planned stop is full right now in Greece, the plan offers a free one.", go: "/trips" },
    { e: lockClosedOutline, t: "Safer links and sign-in", s: "Only you can switch off a family link, and repeated wrong passwords have to wait.", go: "share" } ] },
  { t: "New in 2.2", items: [
    { e: searchOutline, t: "Find anything", s: "The magnifier at the top searches every section and setting by the words you'd use, like \"epass\" or \"logbook\".", go: "find" },
    { e: lockClosedOutline, t: "Check it's you", s: "Commands that use the battery of a parked, locked car, and unlocking, run Face ID first; and Face ID can stand in for the S-PIN.", go: "settings" },
    { e: navigateOutline, t: "Plans that know the road", s: "Hills, the speed of each stretch, people, luggage and a roof box all count in where you stop and what you arrive with.", go: "/trips" },
    { e: cashOutline, t: "Motorway tolls", s: "Trip plans add up the tolls on the way in Greece, station by station, with DrivEV Green and the Rio–Antirrio Green e-pass.", go: "/trips" },
    { e: documentTextOutline, t: "Reports as PDF", s: "Monthly and annual reports, the trip logbook and charging history, with your car on every page.", go: "reports" },
    { e: calendarOutline, t: "Your car in Outlook", s: "Trips, when to plug in, service and documents in Outlook, Apple or Google Calendar, with reminders.", go: "share" },
    { e: trophyOutline, t: "Awards", s: "Perfect weeks, new records, anniversaries and limited editions, bronze to platinum.", go: "medals" },
    { e: bookmarkOutline, t: "Trip plans that keep up", s: "Planned trips follow your driving and the forecast, and raise the charge limit if they need to.", go: "/trips" } ] },
  { t: "New in 2.1", items: [
    { e: alarmOutline, t: "A heads-up before you usually leave", s: "Learned from your trips: battery, range and the temperature 20 minutes before.", go: "notify" },
    { e: navigateOutline, t: "Leave now", s: "One tap on the dashboard warms or cools the cabin and opens directions for your next trip.", go: "/home" },
    { e: walletOutline, t: "What charging really cost", s: "Reports shows your spending by network, with each charger's real price.", go: "reports" },
    { e: flashOutline, t: "Pit stops and charger memory", s: "Stops right by the road, and chargers that remember when they're usually busy.", go: "/location" } ] },
  { t: "Plan and go", items: [
    { e: navigateOutline, t: "Trip planner with charging stops", s: "Where to stop on long trips, with live availability and prices in Greece. Opens in Apple or Google Maps.", go: "/trips" },
    { e: bookmarkOutline, t: "Saved trips that charge themselves", s: "The limit goes up the evening before and back after you leave.", go: "/trips" },
    { e: mapOutline, t: "Reach map", s: "How far you can go, and there and back, on today's battery.", go: "/location" },
    { e: flashOutline, t: "Your charging networks", s: "PPC blue, EKO Charge&Go and others: free points and €/kWh, from Greece's national registry.", go: "settings" } ] },
  { t: "Stay informed", items: [
    { e: notificationsOutline, t: "Notifications", s: "Charged, left open, moved at night, storm coming, plug in tonight and more.", go: "notify" },
    { e: calendarOutline, t: "Weekday charge limits", s: "Like 100 % on Fridays, run by your bridge.", go: "limits" },
    { e: carOutline, t: "Parking reminder", s: "A nudge 10 minutes before your ticket runs out.", go: "/location" } ] },
  { t: "Your car, your data", items: [
    { e: barChartOutline, t: "Insights and reports", s: "Real range, weather and speed effects, charging speed by %, records, next month's forecast.", go: "insights" },
    { e: trophyOutline, t: "Badges", s: "Bronze to platinum badges, levels, a weekly challenge and your own goals.", go: "medals" },
    { e: documentTextOutline, t: "Documents and maintenance", s: "Insurance and inspection with photos and reminders, plus a service log.", go: "details" },
    { e: syncOutline, t: "Sync, family links, calendar, Home Assistant", s: "End-to-end encrypted sync between your devices, and read-only links.", go: "share" } ] },
  { t: "On your iPhone", items: [
    { e: appsOutline, t: "A new app icon", s: "Keep the car or pick a charging bolt in Settings, then add the app to your Home Screen again.", go: "settings" },
    { e: lockClosedOutline, t: "Privacy mode", s: "Blur where the car is, the plate and the VIN for screenshots.", go: "settings" },
    { e: notificationsOutline, t: "Count on the app icon", s: "How many notifications you haven't seen yet.", go: "settings" } ] },
];
</script>
<style scoped>
.hero { display: grid; gap: 6px; }
.hero b { font-size: 24px; }
.eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--accent); }
.emo { margin-inline-end: var(--s3); }
</style>
