<template>
  <div class="sheet">
    <div class="card hero"><span class="eyebrow">mySkoda {{ VERSION }}</span><b>The biggest update yet</b><span class="muted">Here's what's new. Everything is optional, and nothing changes how the app works until you try it.</span></div>
    <template v-for="g in groups" :key="g.t">
      <div class="h">{{ g.t }}</div>
      <ion-list class="inset" lines="full">
        <ion-item v-for="i in g.items" :key="i.t" :button="!!i.go" :detail="!!i.go" @click="i.go && go(i.go)">
          <span slot="start" class="emo">{{ i.e }}</span><ion-label class="ion-text-wrap">{{ i.t }}<span class="sub">{{ i.s }}</span></ion-label>
        </ion-item>
      </ion-list>
    </template>
    <ion-button class="btn" expand="block" @click="S.modal = null">Let's go</ion-button>
  </div>
</template>
<script setup>
import { IonList, IonItem, IonLabel, IonButton } from "@ionic/vue";
import { useRouter } from "vue-router";
import { S, VERSION } from "../../lib/store.js";
const router = useRouter();
function go(to) { if (to.startsWith("/")) { S.modal = null; router.push(to); } else S.modal = to; }
const groups = [
  { t: "Plan and go", items: [
    { e: "🧭", t: "Trip planner with charging stops", s: "Where to stop on long trips, with live availability and prices in Greece. Opens in Apple or Google Maps.", go: "/trips" },
    { e: "📌", t: "Saved trips that charge themselves", s: "The limit goes up the evening before and back after you leave.", go: "/trips" },
    { e: "🗺️", t: "Reach map", s: "How far you can go, and there and back, on today's battery.", go: "/location" },
    { e: "⚡", t: "Your charging networks", s: "PPC blue, EKO Charge&Go and others: free points and €/kWh, from Greece's national registry.", go: "settings" } ] },
  { t: "Stay informed", items: [
    { e: "🔔", t: "Notifications", s: "Charged, left open, moved at night, storm coming, plug in tonight and more.", go: "notify" },
    { e: "🗓️", t: "Weekday charge limits", s: "Like 100 % on Fridays, run by your bridge.", go: "limits" },
    { e: "🅿️", t: "Parking reminder", s: "A nudge 10 minutes before your ticket runs out.", go: "/location" } ] },
  { t: "Your car, your data", items: [
    { e: "📊", t: "Insights and reports", s: "Real range, weather and speed effects, charging speed by %, records, next month's forecast.", go: "insights" },
    { e: "🏅", t: "Achievements", s: "Bronze to platinum medals, levels, a weekly challenge and your own goals.", go: "medals" },
    { e: "📁", t: "Documents and maintenance", s: "Insurance and inspection with photos and reminders, plus a service log.", go: "details" },
    { e: "🔄", t: "Sync, family links, calendar, Home Assistant", s: "End-to-end encrypted sync between your devices, and read-only links.", go: "share" } ] },
  { t: "On your iPhone", items: [
    { e: "⚡", t: "A new app icon", s: "A charging bolt, or keep the car. Pick it in Settings, then add the app to your Home Screen again.", go: "settings" },
    { e: "🔒", t: "Face ID lock and privacy mode", s: "Lock the app, or blur where the car is for screenshots.", go: "settings" },
    { e: "🔋", t: "Battery % on the app icon", s: "Updated when you open the app and with notifications.", go: "settings" } ] },
];
</script>
<style scoped>
.hero { display: grid; gap: 6px; }
.hero b { font-size: 24px; }
.eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--accent); }
.emo { font-size: 22px; width: 28px; text-align: center; }
</style>
