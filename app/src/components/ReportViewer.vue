<template>
  <div v-if="R.html" class="report" role="dialog" aria-modal="true" :aria-label="R.title">
    <header>
      <button class="close" @click="close" aria-label="Close"><ion-icon :icon="closeOutline" /></button>
      <b>{{ R.title }}</b>
      <span class="acts">
        <button @click="share" aria-label="Share"><ion-icon :icon="shareOutline" /></button>
        <button @click="print" aria-label="Print or save as PDF"><ion-icon :icon="printOutline" /></button>
      </span>
    </header>
    <iframe ref="frame" :srcdoc="R.html" :title="R.title"></iframe>
  </div>
</template>
<script setup>
// Reports (trip logbook, home charging statement) open here, inside the app, with Close, Share and Print or PDF.
// A separate window has no way back from a Home Screen app.
import { ref, onMounted, onBeforeUnmount } from "vue";
import { IonIcon } from "@ionic/vue";
import { closeOutline, shareOutline, printOutline } from "ionicons/icons";
import { R, closeReport } from "../lib/report.js";
import { shareFile } from "../lib/extra.js";
const frame = ref(null);
const close = () => closeReport();
function print() { try { frame.value?.contentWindow?.focus(); frame.value?.contentWindow?.print(); } catch { share(); } }
const share = () => shareFile(R.file, R.html, "text/html");
const esc = (e) => { if (e.key === "Escape" && R.html) close(); };
onMounted(() => document.addEventListener("keydown", esc));
onBeforeUnmount(() => document.removeEventListener("keydown", esc));
</script>
<style scoped>
.report { position: fixed; inset: 0; z-index: 60000; display: flex; flex-direction: column; background: var(--bg); }
header { display: grid; grid-template-columns: 44px 1fr auto; align-items: center; gap: var(--s2); padding: calc(env(safe-area-inset-top) + var(--s2)) var(--s3) var(--s2);
  background: var(--surface); box-shadow: 0 1px 0 var(--line, rgba(0,0,0,.08)); }
header b { text-align: center; font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
header button { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 20px; border: 0; background: var(--surface2); color: var(--accent); font-size: 22px; cursor: pointer; }
.acts { display: flex; gap: var(--s2); }
iframe { flex: 1; width: 100%; border: 0; background: #fff; padding-bottom: env(safe-area-inset-bottom); }
</style>
