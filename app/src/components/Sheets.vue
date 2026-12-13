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
      <ShortcutsSheet v-else-if="shown === 'shortcuts'" />
      <AccountSheet v-else-if="shown === 'account'" />
    </ion-content>
  </ion-modal>
</template>
<script setup>
import { computed, ref, watch, defineAsyncComponent } from "vue";
// each sheet is its own small file, fetched when first opened (and ahead of time once the app is idle),
// so the app starts with less to load
const loaders = [];
const lazy = (f) => { loaders.push(f); return defineAsyncComponent(f); };
const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1500));
setTimeout(() => idle(() => loaders.forEach((f) => f().catch(() => {}))), 4000);
import { IonModal, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent } from "@ionic/vue";
import { closeCircle } from "ionicons/icons";
import { S } from "../lib/store.js";
const SettingsSheet = lazy(() => import("./sheets/SettingsSheet.vue"));
const AboutSheet = lazy(() => import("./sheets/AboutSheet.vue"));
const DetailsSheet = lazy(() => import("./sheets/DetailsSheet.vue"));
const TimerSheet = lazy(() => import("./sheets/TimerSheet.vue"));
const ProfileSheet = lazy(() => import("./sheets/ProfileSheet.vue"));
const PlanSheet = lazy(() => import("./sheets/PlanSheet.vue"));
const ReportsSheet = lazy(() => import("./sheets/ReportsSheet.vue"));
const InsightsSheet = lazy(() => import("./sheets/InsightsSheet.vue"));
const NotificationsSheet = lazy(() => import("./sheets/NotificationsSheet.vue"));
const LimitsSheet = lazy(() => import("./sheets/LimitsSheet.vue"));
const DocsSheet = lazy(() => import("./sheets/DocsSheet.vue"));
const MaintSheet = lazy(() => import("./sheets/MaintSheet.vue"));
const ShareSheet = lazy(() => import("./sheets/ShareSheet.vue"));
const CarsSheet = lazy(() => import("./sheets/CarsSheet.vue"));
const SyncSheet = lazy(() => import("./sheets/SyncSheet.vue"));
const SplitSheet = lazy(() => import("./sheets/SplitSheet.vue"));
const AchievementsSheet = lazy(() => import("./sheets/AchievementsSheet.vue"));
const StorySheet = lazy(() => import("./sheets/StorySheet.vue"));
const WhatsNewSheet = lazy(() => import("./sheets/WhatsNewSheet.vue"));
const ShortcutsSheet = lazy(() => import("./sheets/ShortcutsSheet.vue"));
const AccountSheet = lazy(() => import("./sheets/AccountSheet.vue"));
// keep the content while the sheet slides away
const shown = ref(null);
watch(() => S.modal, (m) => { if (m) shown.value = m; }, { immediate: true });
const title = computed(() => ({ shortcuts: "Siri and Shortcuts", account: "Škoda account", settings: "Settings", about: "About", details: "Car details", timer: "Departure timer", plan: "Plan a trip", reports: "Reports", insights: "Insights", notify: "Notifications", limits: "Charge limit by weekday", docs: "Car documents", maint: "Maintenance", share: "Share and connect", cars: "Your cars", sync: "Sync your devices", split: "Split the cost", medals: "Badges", story: "Your month", whatsnew: "What's new",
  profile: S.plans?.profiles?.profiles?.find((p) => p.id === S.modalArg)?.name || "Charging location" }[shown.value] || ""));
</script>
<style scoped>
.x { color: var(--muted); font-size: 28px; }
</style>
