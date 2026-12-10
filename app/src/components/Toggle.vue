<template>
  <!-- redraws from what the car reports (S.rev), so a refused command flips the switch back -->
  <ion-toggle :key="S.rev" :checked="!!on" :disabled="disabled || !!busy(group)" :aria-label="label" :class="tone ? 'tone-' + tone : ''"
    @ionChange="(e) => emit('change', e.detail.checked)" />
</template>
<script setup>
import { IonToggle } from "@ionic/vue";
import { S, busy } from "../lib/store.js";
defineProps({ on: Boolean, group: { type: String, default: "" }, label: String, disabled: Boolean, tone: String });
const emit = defineEmits(["change"]);
</script>
