<template>
  <ion-header ref="root" class="ion-no-border">
    <ion-toolbar>
      <!-- About (or the way back) on the left; Find and Settings on the right; refreshing is a pull down on any page -->
      <ion-buttons slot="start">
        <!-- back to the section (and sheet) you jumped here from -->
        <ion-button v-if="backHere" class="back" @click="goBack(router)" :aria-label="`${B.from.label}: go back`"><ion-icon slot="start" :icon="chevronBack" /><span class="bl">{{ B.from.label }}</span></ion-button>
        <ion-button v-else class="hbtn" @click="openModal('about')" :aria-label="S.update ? `About mySkoda, update ${S.update.version} available` : 'About mySkoda'">
          <ion-icon slot="icon-only" :icon="informationCircleOutline" /><span v-if="S.update" class="dot" />
        </ion-button>
      </ion-buttons>
      <!-- a plain title, centred on the bar whatever is either side: no transforms, which Safari can render soft -->
      <div class="app-title" @click="titleTap">
        <span class="title-name">{{ carName() }}</span><span v-if="carPlate()" class="title-plate pv">{{ carPlate() }}</span>
      </div>
      <ion-buttons slot="end">
        <ion-button class="hbtn" @click="openModal('find')" aria-label="Find anything in mySkoda"><ion-icon slot="icon-only" :icon="searchOutline" /></ion-button>
        <ion-button class="hbtn" @click="openModal('settings')" aria-label="Settings"><ion-icon slot="icon-only" :icon="settingsOutline" /></ion-button>
      </ion-buttons>
    </ion-toolbar>
    <slot />
  </ion-header>
</template>
<script setup>
import { computed, ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { B, goBack } from "../lib/back.js";
import { IonHeader, IonToolbar, IonButtons, IonButton, IonIcon } from "@ionic/vue";
import { chevronBack, informationCircleOutline, searchOutline, settingsOutline } from "ionicons/icons";
import { S, settings, openModal, carName, carPlate } from "../lib/store.js";
const router = useRouter();
// this header's own section (its page's data-tab), so only the page you landed on shows the back button
const root = ref(null), tab = ref("");
onMounted(() => { tab.value = root.value?.$el?.closest?.(".ion-page")?.dataset?.tab || root.value?.closest?.(".ion-page")?.dataset?.tab || ""; });
const backHere = computed(() => !!B.from && B.from.to === tab.value);
function titleTap() { if (S.vehicles.length > 1 || (settings.cars || []).some((c) => c.vin !== settings.vin)) openModal("cars"); }
</script>
<style scoped>
.back { --padding-start: 2px; font-weight: 600; text-transform: none; }
/* the back label stays clear of the centred name: cut short where it's tight, just the arrow on a narrow phone */
.bl { display: block; max-width: 74px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 399px) { .bl { display: none; } .back { --padding-start: 4px; --padding-end: 8px; } .back ion-icon { font-size: 26px; } }
.app-title { position: absolute; inset: 0 96px; margin: auto; height: fit-content; display: flex; flex-direction: column; align-items: center; min-width: 0; text-align: center; pointer-events: auto; }
/* the three glyphs at one size, on one line */
.hbtn { --padding-start: 7px; --padding-end: 7px; height: 40px; margin: 0; }
.hbtn ion-icon { font-size: 25px; }
.title-name { font-weight: 600; letter-spacing: -.01em; color: var(--text); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
