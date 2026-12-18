<template>
  <ion-modal :is-open="!!S.modal" :aria-label="title || 'Sheet'" @didDismiss="S.modal = null; shown = null; session++" :initial-breakpoint="1" :breakpoints="[0, 1]" handle-behavior="cycle">
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <!-- back to the sheet you came from (a sheet opened from another one) -->
        <ion-buttons v-if="stack.length" slot="start"><ion-button class="back" @click="back" :aria-label="`${short(stack[stack.length - 1].m)}: back to ${titleOf(stack[stack.length - 1].m)}`"><ion-icon slot="start" :icon="chevronBack" />{{ short(stack[stack.length - 1].m) }}</ion-button></ion-buttons>
        <ion-title>{{ title }}</ion-title>
        <ion-buttons slot="end"><ion-button @click="S.modal = null" aria-label="Close"><ion-icon slot="icon-only" :icon="closeCircle" class="x" /></ion-button></ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content ref="content">
      <!-- a sheet you can come back to keeps where you were (what you typed, where you scrolled) -->
      <KeepAlive :include="keep" :key="session">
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
        <FindSheet v-else-if="shown === 'find'" />
        <ClubSheet v-else-if="shown === 'club'" />
      </KeepAlive>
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
import { closeCircle, chevronBack } from "ionicons/icons";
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
const FindSheet = lazy(() => import("./sheets/FindSheet.vue"));
const ClubSheet = lazy(() => import("./sheets/ClubSheet.vue"));
// keep the content while the sheet slides away
const shown = ref(null);
// sheet to sheet: where you came from, to go back to (cleared when the sheet is closed)
const NAMES = { settings: "SettingsSheet", about: "AboutSheet", details: "DetailsSheet", timer: "TimerSheet", profile: "ProfileSheet", plan: "PlanSheet", reports: "ReportsSheet", insights: "InsightsSheet", notify: "NotificationsSheet", limits: "LimitsSheet", docs: "DocsSheet", maint: "MaintSheet", share: "ShareSheet", cars: "CarsSheet", sync: "SyncSheet", split: "SplitSheet", medals: "AchievementsSheet", story: "StorySheet", whatsnew: "WhatsNewSheet", shortcuts: "ShortcutsSheet", account: "AccountSheet", find: "FindSheet", club: "ClubSheet" };
const stack = ref([]);
// a new one each time the sheet is closed, so nothing kept alive outlasts it (a sheet opened afresh starts afresh)
const session = ref(0);
let goingBack = false, argNow = S.modalArg;
watch(() => [S.modal, S.modalArg], ([m, arg], [old, oldArg] = []) => {
  if (m) shown.value = m;
  if (!m) stack.value = [];
  else if (old && (m !== old || arg !== oldArg) && !goingBack) {
    stack.value = [...stack.value.filter((x) => x.m !== m || x.arg !== arg), { m: old, arg: oldArg ?? argNow, y: scrollY }].slice(-6);
  }
  goingBack = false; argNow = arg;
}, { immediate: true });
// where you'd scrolled to in each sheet, so going back lands at the same place
const content = ref(null);
let scrollY = 0;
const scroller = () => content.value?.$el?.getScrollElement?.();
const onScroll = async () => { const el = await scroller(); scrollY = el?.scrollTop || 0; };
watch(content, (c) => { c?.$el?.addEventListener?.("ionScroll", onScroll); c?.$el && (c.$el.scrollEvents = true); });
function back() {
  const to = stack.value[stack.value.length - 1]; if (!to) return;
  stack.value = stack.value.slice(0, -1); goingBack = true;
  S.modalArg = to.arg; S.modal = to.m;
  // once the sheet is back on screen, where you were in it
  setTimeout(async () => { const el = await scroller(); if (el) el.scrollTop = to.y || 0; }, 80);
}
// the sheets kept alive: the ones you can go back to, and the one showing (so it's kept when you leave it for another)
const keep = computed(() => [...new Set([...stack.value.map((x) => NAMES[x.m]), NAMES[shown.value]].filter(Boolean))]);
const TITLES = () => ({ find: "Find", club: "Škoda Club", shortcuts: "Siri and Shortcuts", account: "Škoda account", settings: "Settings", about: "About", details: "Car details", timer: "Departure timer", plan: "Plan a trip", reports: "Reports", insights: "Insights", notify: "Notifications", limits: "Charge limit by weekday", docs: "Car documents", maint: "Maintenance", share: "Share and connect", cars: "Your cars", sync: "Sync your devices", split: "Split the cost", medals: "Badges", story: "Your month", whatsnew: "What's new",
  profile: S.plans?.profiles?.profiles?.find((p) => p.id === S.modalArg)?.name || "Charging location" });
const titleOf = (m) => TITLES()[m] || "";
const title = computed(() => titleOf(shown.value));
// a short label for the back button
const short = (m) => ({ details: "Car", settings: "Settings", plan: "Trip", reports: "Reports", insights: "Insights", notify: "Alerts", medals: "Badges", share: "Share", maint: "Upkeep", docs: "Documents", about: "About", cars: "Cars", whatsnew: "New", account: "Account", find: "Find", club: "Club", profile: "Location", timer: "Timer", limits: "Limits" }[m] || "Back");
</script>
<style scoped>
.x { color: var(--muted); font-size: 28px; }
.back { --padding-start: 2px; font-weight: 600; text-transform: none; }
</style>
