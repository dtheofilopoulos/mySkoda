<template>
  <ion-header class="ion-no-border">
    <ion-toolbar>
      <ion-buttons slot="start">
        <ion-button class="hbtn" @click="openModal('about')" :aria-label="S.update ? `About mySkoda, update ${S.update.version} available` : 'About mySkoda'">
          <ion-icon slot="icon-only" :icon="informationCircleOutline" /><span v-if="S.update" class="dot" />
        </ion-button>
        <ion-button @click="toggleTheme" :aria-label="dark ? 'Switch to light mode' : 'Switch to dark mode'">
          <ion-icon slot="icon-only" :icon="dark ? sunnyOutline : moonOutline" />
        </ion-button>
      </ion-buttons>
      <!-- a plain title: Ionic's iOS title sits on its own layer, which Safari can render soft -->
      <div class="app-title" @click="S.vehicles.length > 1 && openModal('settings')">
        <span class="title-name">{{ carName() }}</span><span v-if="carPlate()" class="title-plate">{{ carPlate() }}</span>
      </div>
      <ion-buttons slot="end">
        <ion-button @click="refresh(true)" :disabled="S.loading" aria-label="Refresh">
          <ion-spinner v-if="S.loading" name="crescent" style="width:20px;height:20px" />
          <ion-icon v-else slot="icon-only" :icon="refreshOutline" />
        </ion-button>
        <ion-button @click="openModal('settings')" aria-label="Settings"><ion-icon slot="icon-only" :icon="settingsOutline" /></ion-button>
      </ion-buttons>
    </ion-toolbar>
    <slot />
  </ion-header>
</template>
<script setup>
import { computed } from "vue";
import { IonHeader, IonToolbar, IonButtons, IonButton, IonIcon, IonSpinner } from "@ionic/vue";
import { informationCircleOutline, sunnyOutline, moonOutline, refreshOutline, settingsOutline } from "ionicons/icons";
import { S, settings, refresh, openModal, carName, carPlate, setTheme } from "../lib/store.js";
const dark = computed(() => (settings.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "dark");
const toggleTheme = () => setTheme(dark.value ? "light" : "dark");
</script>
<style scoped>
.app-title { position: absolute; left: 112px; right: 112px; top: 50%; transform: translateY(-50%); text-align: center; pointer-events: auto; }
.title-name { font-weight: 650; letter-spacing: -.01em; color: var(--text); }
</style>
