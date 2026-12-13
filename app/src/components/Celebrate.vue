<template>
  <div v-if="A.celebrate && !S.modal" class="celebrate" @click.self="close">
    <canvas ref="cv" class="confetti"></canvas>
    <div class="box">
      <template v-if="A.celebrate.first">
        <b class="t">You've already earned {{ A.celebrate.medals.length }} badge{{ A.celebrate.medals.length === 1 ? "" : "s" }}</b>
        <span class="muted">Level {{ A.celebrate.level }} · {{ A.celebrate.title }}</span>
      </template>
      <template v-else>
        <b class="t">{{ A.celebrate.levelUp ? `Level ${A.celebrate.levelUp}!` : A.celebrate.medals.length ? "New badge" + (A.celebrate.medals.length > 1 ? "s" : "") : A.celebrate.won ? "Challenge won" : A.celebrate.goals?.length ? "Goal reached" : "New personal best" }}</b>
        <span v-if="A.celebrate.levelUp" class="muted">{{ A.celebrate.title }}</span>
      </template>
      <div class="row">
        <div v-for="f in A.celebrate.medals.slice(0, 6)" :key="f.id" class="it"><Medal :icon="f.icon" :tier="f.tier" :size="64" /><small>{{ f.title }}</small></div>
      </div>
      <p v-for="g in A.celebrate.goals || []" :key="g.text" class="small">{{ g.text }}</p>
      <p v-if="A.celebrate.won" class="small">This week's challenge: {{ A.celebrate.won.title }} ✓</p>
      <p v-for="b in A.celebrate.bests || []" :key="b.label" class="small">{{ b.label }}: <b>{{ b.text }}</b> <span class="muted">(was {{ b.was }})</span></p>
      <ion-button class="btn" expand="block" @click="see">See your badges</ion-button>
      <button class="linkish" @click="close">Later</button>
    </div>
  </div>
</template>
<script setup>
import { ref, watch, nextTick } from "vue";
import { IonButton } from "@ionic/vue";
import Medal from "./Medal.vue";
import { A } from "../lib/achieveRun.js";
import { S } from "../lib/store.js";
const cv = ref(null);
const close = () => { A.celebrate = null; };
const see = () => { A.celebrate = null; S.modal = "medals"; };
// a short burst of confetti, unless the phone asks for less motion
watch(() => A.celebrate && !S.modal && A.celebrate, async (v) => {
  if (!v || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  await nextTick(); const c = cv.value; if (!c) return;
  const g = c.getContext("2d"), W = (c.width = innerWidth * 2), H = (c.height = innerHeight * 2);
  const css = getComputedStyle(document.documentElement), cols = ["--gold", "--c1", "--c2", "--c3", "--c5"].map((v) => css.getPropertyValue(v).trim() || "#fff");
  const ps = Array.from({ length: 140 }, () => ({ x: W / 2, y: H * 0.35, vx: (Math.random() - 0.5) * 34, vy: -Math.random() * 38 - 8, r: Math.random() * 10 + 6, c: cols[Math.floor(Math.random() * 5)], a: Math.random() * 6 }));
  let t = 0;
  const step = () => { g.clearRect(0, 0, W, H); for (const p of ps) { p.x += p.vx; p.y += p.vy; p.vy += 1.4; p.vx *= 0.99; p.a += 0.2; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore(); }
    if (++t < 110 && A.celebrate) requestAnimationFrame(step); else g.clearRect(0, 0, W, H); };
  step();
});
</script>
<style scoped>
.celebrate { position: fixed; inset: 0; z-index: 9000; background: rgba(5, 10, 20, .72); display: grid; place-items: center; padding: var(--s5); backdrop-filter: blur(6px); }
.confetti { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.box { position: relative; width: min(420px, 100%); background: var(--surface); border-radius: 24px; padding: var(--s5); display: grid; gap: var(--s3); justify-items: center; text-align: center; box-shadow: 0 20px 60px rgba(0, 0, 0, .5); }
.t { font-size: 22px; }
.row { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s3); }
.it { display: grid; justify-items: center; gap: 4px; width: 84px; } .it small { font-size: 11px; color: var(--muted); }
.small { margin: 0; font-size: 14px; }
</style>
