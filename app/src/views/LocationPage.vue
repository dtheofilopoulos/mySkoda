<template>
  <ion-page>
    <AppHeader />
    <ion-content :scroll-events="true">
      <Refresher />
      <div class="wrap" v-if="S.data">
        <div v-if="!p || p.lat == null" class="card empty"><ion-icon :icon="locationOutline" />
          <div>{{ S.data.connection?.inMotion ? "The car is being driven. Its position shows once it's parked." : "No parked position yet." }}</div>
          <div class="small">{{ S.data.errors?.position }}</div></div>
        <div v-else class="map-wrap">
          <iframe class="gmap" title="Where the car is parked" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
            :src="`https://maps.google.com/maps?q=${encodeURIComponent(ll)}&z=17&hl=en&output=embed`"></iframe>
          <div class="map-card">
            <div class="map-title">{{ carName() }}</div>
            <div class="map-addr">{{ p.address || ll }}</div>
            <div class="chips"><span class="chip">Parked{{ p.updated ? " · " + ago(p.updated) : "" }}</span><span v-if="dist" class="chip off">{{ dist }} away</span></div>
            <div class="map-actions">
              <template v-if="has('HONK_AND_FLASH')">
                <ion-button class="btn soft" size="small" @click="act('honk_flash', {}, 'Honk & flash')"><ion-icon slot="start" :icon="megaphoneOutline" />Honk</ion-button>
                <ion-button class="btn soft" size="small" @click="act('flash', {}, 'Flash')"><ion-icon slot="start" :icon="bulbOutline" />Flash</ion-button>
              </template>
              <span class="grow"></span>
              <ion-button fill="clear" :href="gUrl" target="_blank" aria-label="Directions in Google Maps"><ion-icon slot="icon-only" :icon="navigateOutline" /></ion-button>
              <ion-button fill="clear" :href="aUrl" target="_blank" aria-label="Directions in Apple Maps"><ion-icon slot="icon-only" :icon="mapOutline" /></ion-button>
              <ion-button fill="clear" @click="share" aria-label="Share location"><ion-icon slot="icon-only" :icon="shareOutline" /></ion-button>
            </div>
          </div>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>
<script setup>
import { computed, ref, onMounted } from "vue";
import { IonPage, IonContent, IonIcon, IonButton } from "@ionic/vue";
import { locationOutline, megaphoneOutline, bulbOutline, navigateOutline, mapOutline, shareOutline } from "ionicons/icons";
import AppHeader from "../components/AppHeader.vue";
import Refresher from "../components/Refresher.vue";
import { S, act, has, ago, carName, toast } from "../lib/store.js";
import { num, distanceM } from "../lib/format.js";
const p = computed(() => S.data?.position);
const ll = computed(() => `${p.value?.lat},${p.value?.lon}`);
const gUrl = computed(() => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ll.value)}&travelmode=walking`);
const aUrl = computed(() => `https://maps.apple.com/?daddr=${encodeURIComponent(ll.value)}&dirflg=w`);
const dist = ref("");
onMounted(() => navigator.geolocation?.getCurrentPosition?.((me) => {
  if (!p.value?.lat) return;
  const m = distanceM({ lat: me.coords.latitude, lon: me.coords.longitude }, p.value);
  dist.value = m < 1000 ? Math.round(m / 10) * 10 + " m" : num(m / 1000, 1) + " km";
}, () => {}, { timeout: 8000, maximumAge: 60000 }));
async function share() {
  const url = `https://maps.google.com/?q=${encodeURIComponent(ll.value)}`;
  try { if (navigator.share) await navigator.share({ title: carName(), text: p.value.address || "", url }); else { await navigator.clipboard.writeText(url); toast("Link copied", "ok"); } } catch {}
}
</script>
