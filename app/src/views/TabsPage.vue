<template>
  <ion-page>
    <ion-tabs>
      <ion-router-outlet />
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="home" href="/home" @click="top('home')"><ion-icon :icon="on('home') ? carSport : carSportOutline" /><ion-label>Car</ion-label></ion-tab-button>
        <ion-tab-button tab="climate" href="/climate" @click="top('climate')"><ion-icon :icon="on('climate') ? thermometer : thermometerOutline" /><ion-label>Climate</ion-label></ion-tab-button>
        <ion-tab-button tab="charging" href="/charging" @click="top('charging')"><ion-icon :icon="on('charging') ? flash : flashOutline" /><ion-label>Charging</ion-label></ion-tab-button>
        <ion-tab-button tab="location" href="/location" @click="top('location')"><ion-icon :icon="on('location') ? location : locationOutline" /><ion-label>Location</ion-label></ion-tab-button>
        <ion-tab-button tab="planner" href="/planner" @click="top('planner')"><ion-icon :icon="on('planner') ? navigate : navigateOutline" /><ion-label>Planner</ion-label></ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  </ion-page>
</template>
<script setup>
import { IonPage, IonTabs, IonRouterOutlet, IonTabBar, IonTabButton, IonIcon, IonLabel } from "@ionic/vue";
import { carSportOutline, thermometerOutline, flashOutline, locationOutline, carSport, thermometer, flash, location, navigate, navigateOutline } from "ionicons/icons";
import { useRoute } from "vue-router";
import { start, api } from "../lib/store.js";
const route = useRoute();
// the tab you're on shows its icon filled in, the others as outlines
const on = (tab) => route.path.startsWith("/" + tab);
if (!api) start();
// tapping the tab you're on scrolls it back to the top
function top(tab) {
  if (!route.path.startsWith("/" + tab)) return;
  document.querySelector("ion-tabs ion-router-outlet > .ion-page:not(.ion-page-hidden) > ion-content")?.scrollToTop(300);
}
</script>
