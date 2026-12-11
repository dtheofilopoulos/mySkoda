<template>
  <ion-modal :is-open="!!S.modal" @didDismiss="S.modal = null; shown = null" :initial-breakpoint="1" :breakpoints="[0, 1]" handle-behavior="cycle">
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title>{{ title }}</ion-title>
        <ion-buttons slot="end"><ion-button @click="S.modal = null" aria-label="Close"><ion-icon slot="icon-only" :icon="closeCircle" class="x" /></ion-button></ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <SettingsSheet v-if="shown === 'settings'" />
      <AboutSheet v-else-if="shown === 'about'" />
      <DetailsSheet v-else-if="shown === 'details'" />
      <TimerSheet v-else-if="shown === 'timer'" :id="S.modalArg" />
      <ProfileSheet v-else-if="shown === 'profile'" :id="S.modalArg" />
      <PlanSheet v-else-if="shown === 'plan'" />
      <ReportsSheet v-else-if="shown === 'reports'" />
      <InsightsSheet v-else-if="shown === 'insights'" />
      <NotificationsSheet v-else-if="shown === 'notify'" />
      <LimitsSheet v-else-if="shown === 'limits'" />
      <DocsSheet v-else-if="shown === 'docs'" />
      <MaintSheet v-else-if="shown === 'maint'" />
      <ShareSheet v-else-if="shown === 'share'" />
      <CarsSheet v-else-if="shown === 'cars'" />
      <SyncSheet v-else-if="shown === 'sync'" />
      <SplitSheet v-else-if="shown === 'split'" />
      <AchievementsSheet v-else-if="shown === 'medals'" />
      <StorySheet v-else-if="shown === 'story'" />
      <WhatsNewSheet v-else-if="shown === 'whatsnew'" />
    </ion-content>
  </ion-modal>
</template>
<script setup>
import { computed, ref, watch } from "vue";
import { IonModal, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent } from "@ionic/vue";
import { closeCircle } from "ionicons/icons";
import { S } from "../lib/store.js";
import SettingsSheet from "./sheets/SettingsSheet.vue";
import AboutSheet from "./sheets/AboutSheet.vue";
import DetailsSheet from "./sheets/DetailsSheet.vue";
import TimerSheet from "./sheets/TimerSheet.vue";
import ProfileSheet from "./sheets/ProfileSheet.vue";
import PlanSheet from "./sheets/PlanSheet.vue";
import ReportsSheet from "./sheets/ReportsSheet.vue";
import InsightsSheet from "./sheets/InsightsSheet.vue";
import NotificationsSheet from "./sheets/NotificationsSheet.vue";
import LimitsSheet from "./sheets/LimitsSheet.vue";
import DocsSheet from "./sheets/DocsSheet.vue";
import MaintSheet from "./sheets/MaintSheet.vue";
import ShareSheet from "./sheets/ShareSheet.vue";
import CarsSheet from "./sheets/CarsSheet.vue";
import SyncSheet from "./sheets/SyncSheet.vue";
import SplitSheet from "./sheets/SplitSheet.vue";
import AchievementsSheet from "./sheets/AchievementsSheet.vue";
import StorySheet from "./sheets/StorySheet.vue";
import WhatsNewSheet from "./sheets/WhatsNewSheet.vue";
// keep the content while the sheet slides away
const shown = ref(null);
watch(() => S.modal, (m) => { if (m) shown.value = m; }, { immediate: true });
const title = computed(() => ({ settings: "Settings", about: "About", details: "Car details", timer: "Departure timer", plan: "Plan a trip", reports: "Reports", insights: "Insights", notify: "Notifications", limits: "Charge limit by weekday", docs: "Car documents", maint: "Maintenance", share: "Share and connect", cars: "Your cars", sync: "Sync your devices", split: "Split the cost", medals: "Achievements", story: "Your month", whatsnew: "What's new",
  profile: S.plans?.profiles?.profiles?.find((p) => p.id === S.modalArg)?.name || "Charging location" }[shown.value] || ""));
</script>
<style scoped>
.x { color: var(--muted); font-size: 28px; }
</style>
