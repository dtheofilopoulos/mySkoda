<template>
  <!-- swipe a row left to delete it, like in Mail; a full swipe deletes straight away -->
  <ion-item-sliding ref="el" @ionDrag="onDrag">
    <slot />
    <ion-item-options side="end" @ionSwipe="del">
      <ion-item-option color="danger" expandable @click="del"><ion-icon slot="icon-only" :icon="trashOutline" :aria-label="label" /></ion-item-option>
    </ion-item-options>
  </ion-item-sliding>
</template>
<script setup>
import { ref } from "vue";
import { IonItemSliding, IonItemOptions, IonItemOption, IonIcon } from "@ionic/vue";
import { trashOutline } from "ionicons/icons";
defineProps({ label: { type: String, default: "Delete" } });
const emit = defineEmits(["delete"]);
const el = ref(null);
let fired = false;
const onDrag = () => { fired = false; };
async function del() { if (fired) return; fired = true; await el.value?.$el?.close?.(); emit("delete"); }
</script>
