<template>
  <div v-if="show" class="install">
    <span>Install mySkoda: tap <b>Share</b> then <b>Add to Home Screen</b>. It opens full screen with its own icon.</span>
    <ion-button fill="clear" size="small" @click="hide" aria-label="Dismiss"><ion-icon slot="icon-only" :icon="closeOutline" /></ion-button>
  </div>
</template>
<script setup>
import { computed } from "vue";
import { IonButton, IonIcon } from "@ionic/vue";
import { closeOutline } from "ionicons/icons";
import { settings, save } from "../lib/store.js";
const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
const show = computed(() => !standalone && !settings.hideInstall && /iPhone|iPad|iPod/.test(navigator.userAgent));
const hide = () => { settings.hideInstall = true; save(); };
</script>
