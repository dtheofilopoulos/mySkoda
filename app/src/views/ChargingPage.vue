<template>
  <ion-page data-tab="charging">
    <AppHeader>
      <ion-toolbar class="sub-tb">
        <ion-segment :value="view" @ionChange="(e) => router.replace('/charging' + (e.detail.value === 'now' ? '' : '/' + e.detail.value))">
          <ion-segment-button v-for="[k, l] in views" :key="k" :value="k"><ion-label>{{ l }}</ion-label></ion-segment-button>
        </ion-segment>
      </ion-toolbar>
    </AppHeader>
    <ion-content :scroll-events="true">
      <Refresher />
      <div class="wrap" v-if="S.data">
        <ChargeNow v-if="view === 'now'" />
        <ChargeTimers v-else-if="view === 'timers'" />
        <ChargeLocations v-else-if="view === 'locations'" />
        <ChargeHistory v-else-if="view === 'history'" />
      </div>
    </ion-content>
  </ion-page>
</template>
<script setup>
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { IonPage, IonContent, IonToolbar, IonSegment, IonSegmentButton, IonLabel } from "@ionic/vue";
import AppHeader from "../components/AppHeader.vue";
import Refresher from "../components/Refresher.vue";
import ChargeNow from "../components/charge/ChargeNow.vue";
import ChargeTimers from "../components/charge/ChargeTimers.vue";
import ChargeLocations from "../components/charge/ChargeLocations.vue";
import ChargeHistory from "../components/charge/ChargeHistory.vue";
import { S, X, has } from "../lib/store.js";
const route = useRoute(), router = useRouter();
const views = computed(() => [["now", "Now"], X() && has("DEPARTURE_TIMERS") ? ["timers", "Timers"] : null, ["locations", "Locations"], X() ? ["history", "History"] : null].filter(Boolean));
const view = computed(() => { const v = route.params.view || "now"; return views.value.some(([k]) => k === v) ? v : "now"; });
</script>
<style scoped>
.sub-tb { --min-height: 48px; --padding-start: var(--s4); --padding-end: var(--s4); --padding-bottom: var(--s2); }
.sub-tb ion-segment { max-width: 688px; margin: 0 auto; }
</style>
