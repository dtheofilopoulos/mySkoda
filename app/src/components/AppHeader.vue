<template>
  <ion-header ref="root" class="ion-no-border">
    <ion-toolbar>
      <ion-buttons slot="start">
        <!-- back to the section (and sheet) you jumped here from -->
        <ion-button v-if="backHere" class="back" @click="goBack(router)" :aria-label="`Back to ${B.from.label}`"><ion-icon slot="start" :icon="chevronBack" />{{ B.from.label }}</ion-button>
        <ion-button v-else class="hbtn" @click="openModal('about')" :aria-label="S.update ? `About mySkoda, update ${S.update.version} available` : 'About mySkoda'">
          <ion-icon slot="icon-only" :icon="informationCircleOutline" /><span v-if="S.update" class="dot" />
        </ion-button>
        <ion-button v-if="!backHere" @click="toggleTheme" :aria-label="dark ? 'Switch to light mode' : 'Switch to dark mode'">
          <ion-icon slot="icon-only" :icon="dark ? sunnyOutline : moonOutline" />
        </ion-button>
      </ion-buttons>
      <!-- a plain title laid out between the buttons: no transforms, which Safari can render soft -->
      <div class="app-title" @click="titleTap">
        <span class="title-name">{{ carName() }}</span><span v-if="carPlate()" class="title-plate pv">{{ carPlate() }}</span>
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
import { computed, ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { B, goBack } from "../lib/back.js";
import { IonHeader, IonToolbar, IonButtons, IonButton, IonIcon, IonSpinner } from "@ionic/vue";
import { chevronBack, informationCircleOutline, sunnyOutline, moonOutline, refreshOutline, settingsOutline } from "ionicons/icons";
import { S, settings, refresh, openModal, carName, carPlate, setTheme } from "../lib/store.js";
const router = useRouter();
// this header's own section (its page's data-tab), so only the page you landed on shows the back button
const root = ref(null), tab = ref("");
onMounted(() => { tab.value = root.value?.$el?.closest?.(".ion-page")?.dataset?.tab || root.value?.closest?.(".ion-page")?.dataset?.tab || ""; });
const backHere = computed(() => !!B.from && B.from.to === tab.value);
const dark = computed(() => (S.themeNow || "dark") === "dark");
function titleTap() { if (S.vehicles.length > 1 || (settings.cars || []).some((c) => c.vin !== settings.vin)) openModal("cars"); }
const toggleTheme = () => setTheme(dark.value ? "light" : "dark");
</script>
<style scoped>
.back { --padding-start: 2px; font-weight: 600; text-transform: none; }
.app-title { display: flex; flex-direction: column; align-items: center; min-width: 0; padding: 0 4px; text-align: center; }
.title-name { font-weight: 600; letter-spacing: -.01em; color: var(--text); max-width: 100%; }
</style>
