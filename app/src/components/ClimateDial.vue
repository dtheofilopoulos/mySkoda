<template>
  <!-- The cabin temperature as a ring: cold blue to warm red, the setting marked on it; − and + either side, or drag
       round the ring. In the gap at the bottom, the window heating. -->
  <div class="cd no-swipe" :class="{ on }">
    <svg ref="svg" viewBox="0 0 300 300" role="slider" :aria-valuemin="MIN" :aria-valuemax="MAX" :aria-valuenow="value" :aria-valuetext="`${degNum(value)} °C`" aria-label="Cabin temperature"
      tabindex="0" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @keydown.left.prevent="step(-0.5)" @keydown.right.prevent="step(0.5)">
      <defs>
        <linearGradient :id="gid" x1="0" y1="1" x2="1" y2="1">
          <stop offset="0" stop-color="#5aa6ff" /><stop offset=".5" stop-color="#b48fb6" /><stop offset="1" stop-color="#ff6b5a" />
        </linearGradient>
      </defs>
      <path :d="arc" fill="none" :stroke="`url(#${gid})`" stroke-width="24" stroke-linecap="round" class="ring" />
      <line :x1="mark.x1" :y1="mark.y1" :x2="mark.x2" :y2="mark.y2" stroke="#fff" stroke-width="5" stroke-linecap="round" class="mark" />
    </svg>
    <div class="mid">
      <span class="lbl">{{ on ? stateText : "Temperature" }}</span>
      <div class="row">
        <button class="pm minus" @click="step(-0.5)" :disabled="value <= MIN" aria-label="Cooler"><i /></button>
        <b class="t">{{ degNum(value) }}°</b>
        <button class="pm plus" @click="step(0.5)" :disabled="value >= MAX" aria-label="Warmer"><i /><i /></button>
      </div>
      <span v-if="outside != null" class="out">Outside {{ degNum(outside) }}°</span>
    </div>
    <button v-if="win !== null" class="win" :class="{ active: win }" :disabled="!winCan" @click="$emit('window', !win)" :aria-pressed="!!win" :aria-label="win ? 'Window heating on: turn it off' : 'Turn window heating on'">
      <ion-icon :icon="win ? thermometer : thermometerOutline" /><small>{{ win ? "Windows on" : "Windows" }}</small>
    </button>
  </div>
</template>
<script setup>
import { computed, ref } from "vue";
import { IonIcon } from "@ionic/vue";
import { thermometerOutline, thermometer } from "ionicons/icons";
import { degNum } from "../lib/format.js";
const props = defineProps({ value: Number, outside: Number, on: Boolean, stateText: String, win: { type: Boolean, default: null }, winCan: Boolean });
const emit = defineEmits(["change", "window"]);
const MIN = 16, MAX = 30, START = 135, SWEEP = 270, R = 118, C = 150;
const gid = "cdg" + Math.random().toString(36).slice(2, 7);
const pt = (deg, r = R) => { const a = (deg * Math.PI) / 180; return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) }; };
const arc = (() => { const a = pt(START), b = pt(START + SWEEP); return `M ${a.x} ${a.y} A ${R} ${R} 0 1 1 ${b.x} ${b.y}`; })();
const angleOf = (t) => START + ((Math.min(MAX, Math.max(MIN, t)) - MIN) / (MAX - MIN)) * SWEEP;
const mark = computed(() => { const a = angleOf(props.value), p1 = pt(a, R - 16), p2 = pt(a, R + 16); return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y }; });
const step = (dv) => emit("change", Math.min(MAX, Math.max(MIN, Math.round((props.value + dv) * 2) / 2)));
// dragging round the ring: the angle of the finger, to the nearest half degree
const svg = ref(null);
let dragging = false;
function tempAt(e) {
  const r = svg.value.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 300 - C, y = ((e.clientY - r.top) / r.height) * 300 - C;
  if (Math.hypot(x, y) < R - 40) return null; // inside the ring: not a drag on it
  let a = (Math.atan2(y, x) * 180) / Math.PI; if (a < 0) a += 360;
  let rel = a - START; if (rel < 0) rel += 360;
  if (rel > SWEEP) rel = rel - SWEEP < (360 - SWEEP) / 2 ? SWEEP : 0; // in the gap: the nearer end
  return Math.round((MIN + (rel / SWEEP) * (MAX - MIN)) * 2) / 2;
}
function down(e) { const t = tempAt(e); if (t == null) return; dragging = true; svg.value.setPointerCapture?.(e.pointerId); emit("change", t); }
function move(e) { if (!dragging) return; const t = tempAt(e); if (t != null && t !== props.value) emit("change", t); }
function up() { dragging = false; }
</script>
<style scoped>
.cd { position: relative; width: min(84vw, 330px); aspect-ratio: 1; margin: 0 auto; touch-action: none; }
svg { width: 100%; height: 100%; display: block; outline: none; }
.ring { opacity: .9; transition: opacity .3s; }
.cd:not(.on) .ring { opacity: .75; }
.cd.on .ring { filter: drop-shadow(0 0 10px rgba(255, 120, 110, .35)); }
.mark { filter: drop-shadow(0 1px 2px rgba(0, 0, 0, .4)); }
.mid { position: absolute; inset: 24% 17% 30%; display: grid; justify-items: center; align-content: center; gap: 4px; pointer-events: none; }
.lbl { font-weight: 600; color: var(--muted); font-size: 15px; }
.row { display: flex; align-items: center; gap: 6px; pointer-events: auto; }
.t { font-size: clamp(36px, 12vw, 52px); font-weight: 700; letter-spacing: -.03em; min-width: 3.2ch; text-align: center; font-variant-numeric: tabular-nums; line-height: 1; }
.out { color: var(--muted); font-size: 14px; }
.pm { position: relative; width: 40px; height: 40px; border-radius: 50%; border: 0; background: var(--surface2); cursor: pointer; flex: none; }
.pm i { position: absolute; left: 50%; top: 50%; width: 20px; height: 3px; margin: -1.5px 0 0 -10px; border-radius: 2px; }
.pm.minus i { background: #5aa6ff; } .pm.plus i { background: #ff6b5a; } .pm.plus i + i { transform: rotate(90deg); }
.pm:disabled { opacity: .4; }
.win { position: absolute; left: 50%; bottom: 4%; width: 96px; margin-left: -48px; display: grid; justify-items: center; gap: 2px; padding: 8px 0 6px; border: 0; border-radius: 22px 22px 30px 30px; background: var(--surface2); color: var(--text); cursor: pointer; font: inherit; }
.win ion-icon { font-size: 24px; } .win small { font-size: 11px; color: var(--muted); }
.win.active { background: var(--warn-bg); } .win.active ion-icon, .win.active small { color: var(--warn); }
.win:disabled { cursor: default; opacity: .8; }
</style>
