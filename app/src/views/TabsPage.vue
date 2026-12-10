<template>
  <ion-page>
    <ion-tabs>
      <ion-router-outlet />
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="home" href="/home" @click="top('home')"><ion-icon :icon="carSportOutline" /><ion-label>Car</ion-label></ion-tab-button>
        <ion-tab-button tab="climate" href="/climate" @click="top('climate')"><ion-icon :icon="thermometerOutline" /><ion-label>Climate</ion-label></ion-tab-button>
        <ion-tab-button tab="charging" href="/charging" @click="top('charging')"><ion-icon :icon="flashOutline" /><ion-label>Charging</ion-label></ion-tab-button>
        <ion-tab-button tab="location" href="/location" @click="top('location')"><ion-icon :icon="locationOutline" /><ion-label>Location</ion-label></ion-tab-button>
        <ion-tab-button v-if="X()" tab="trips" href="/trips" @click="top('trips')"><ion-icon :icon="analyticsOutline" /><ion-label>Trips</ion-label></ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  </ion-page>
</template>
<script setup>
import { IonPage, IonTabs, IonRouterOutlet, IonTabBar, IonTabButton, IonIcon, IonLabel } from "@ionic/vue";
import { carSportOutline, thermometerOutline, flashOutline, locationOutline, analyticsOutline } from "ionicons/icons";
import { useRoute } from "vue-router";
import { X, start, api } from "../lib/store.js";
const route = useRoute();
if (!api) start();
// tapping the tab you're on scrolls it back to the top
function top(tab) {
  if (!route.path.startsWith("/" + tab)) return;
  document.querySelector("ion-router-outlet .ion-page:not(.ion-page-hidden) ion-content")?.scrollToTop(300);
}
</script>
