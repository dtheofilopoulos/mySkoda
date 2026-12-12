<template>
  <div v-if="R.html" class="report" role="dialog" aria-modal="true" :aria-label="R.title">
    <header>
      <button class="close" @click="close" aria-label="Close"><ion-icon :icon="closeOutline" /></button>
      <b>{{ R.title }}</b>
      <span class="acts">
        <button @click="print" aria-label="Print"><ion-icon :icon="printOutline" /></button>
        <button class="pdf" @click="share" :disabled="!R.pdf && !R.pdfErr" aria-label="Share as PDF">
          <ion-spinner v-if="!R.pdf && !R.pdfErr" name="crescent" /><template v-else><ion-icon :icon="shareOutline" />PDF</template></button>
      </span>
    </header>
    <iframe ref="frame" :srcdoc="R.html" :title="R.title" sandbox="allow-same-origin allow-modals" @load="fit"></iframe>
  </div>
</template>
<script setup>
// Reports (trip logbook, home charging statement) open here, inside the app, with Close, Share and Print or PDF.
// A separate window has no way back from a Home Screen app.
import { ref, onMounted, onBeforeUnmount } from "vue";
import { IonIcon, IonSpinner } from "@ionic/vue";
import { closeOutline, shareOutline, printOutline } from "ionicons/icons";
import { R, closeReport } from "../lib/report.js";
import { shareFile } from "../lib/extra.js";
const frame = ref(null);
const close = () => closeReport();
// the report is laid out like the printed page (A4 width) and shrunk to fit the phone, so it reads like the PDF
function fit() {
  const f = frame.value, d = f?.contentDocument; if (!d?.documentElement) return;
  d.documentElement.style.zoom = String(Math.min(1, (f.clientWidth - 8) / 816));
}
const onResize = () => fit();
function print() { try { frame.value?.contentWindow?.focus(); frame.value?.contentWindow?.print(); } catch { share(); } }
// the PDF when it's ready; if it couldn't be made, the page itself (opens in any browser)
const share = () => (R.pdf ? shareFile(R.file, R.pdf, "application/pdf") : shareFile(R.file.replace(/\.pdf$/, ".html"), R.html, "text/html"));
const esc = (e) => { if (e.key === "Escape" && R.html) close(); };
onMounted(() => { document.addEventListener("keydown", esc); window.addEventListener("resize", onResize); });
onBeforeUnmount(() => { document.removeEventListener("keydown", esc); window.removeEventListener("resize", onResize); });
</script>
<style scoped>
.report { position: fixed; inset: 0; z-index: 60000; display: flex; flex-direction: column; background: var(--bg); }
header { display: grid; grid-template-columns: 44px 1fr auto; align-items: center; gap: var(--s2); padding: calc(env(safe-area-inset-top) + var(--s2)) var(--s3) var(--s2);
  background: var(--surface); box-shadow: 0 1px 0 var(--line, rgba(0,0,0,.08)); }
header b { text-align: center; font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
header button { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 20px; border: 0; background: var(--surface2); color: var(--accent); font-size: 22px; cursor: pointer; }
.acts { display: flex; gap: var(--s2); }
header button.pdf { width: auto; padding: 0 var(--s3); gap: 6px; display: inline-flex; align-items: center; background: var(--accent); color: #fff; font-family: inherit; font-weight: 600; font-size: 15px; line-height: 1; height: 36px; }
header button.pdf ion-icon { font-size: 19px; }
header button.pdf ion-spinner { width: 18px; height: 18px; color: #fff; }
header button:disabled { opacity: .7; }
iframe { flex: 1; width: 100%; border: 0; background: #fff; padding-bottom: env(safe-area-inset-bottom); }
</style>
