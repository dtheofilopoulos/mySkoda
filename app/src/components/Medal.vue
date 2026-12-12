<template>
  <svg class="medal" :class="{ got }" viewBox="0 0 64 64" :style="{ width: size + 'px', height: size + 'px' }" role="img" :aria-label="got ? 'Earned' : 'Not yet'">
    <defs>
      <linearGradient :id="'g' + uid" x1="0" y1="0" x2="1" y2="1"><stop offset="0" :stop-color="c[0]" /><stop offset="1" :stop-color="c[1]" /></linearGradient>
      <linearGradient :id="'s' + uid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45" /><stop offset=".55" stop-color="#fff" stop-opacity="0" /></linearGradient>
    </defs>
    <!-- progress ring toward the next tier (also around a medal you already have) -->
    <circle cx="32" cy="32" r="29" class="track" />
    <circle v-if="progress > 0 && progress < 1 && (!got || nextTier)" cx="32" cy="32" r="29" class="prog" :stroke="ring" :stroke-dasharray="`${progress * 182.2} 182.2`" transform="rotate(-90 32 32)" />
    <circle cx="32" cy="32" r="24" :fill="got ? `url(#g${uid})` : 'var(--surface2)'" />
    <circle v-if="got" cx="32" cy="32" r="24" :fill="`url(#s${uid})`" />
    <circle v-if="got" cx="32" cy="32" r="21" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1" />
    <g :transform="`translate(20 20)`" :fill="got ? ink : 'var(--muted)'" :stroke="got ? ink : 'var(--muted)'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path v-for="(d, i) in glyph.lines" :key="'l' + i" :d="d" fill="none" />
      <path v-for="(d, i) in glyph.fills" :key="'f' + i" :d="d" stroke="none" />
    </g>
  </svg>
</template>
<script setup>
import { computed } from "vue";
const props = defineProps({ icon: String, tone: String, got: Boolean, tier: String, nextTier: String, progress: { type: Number, default: 0 }, size: { type: Number, default: 56 } });
const uid = Math.random().toString(36).slice(2, 8);
const TONES = { blue: ["#5b9bff", "#2f62e0"], teal: ["#3fd0ff", "#1a8fb8"], green: ["#46e0a6", "#13a06b"], violet: ["#a38bff", "#6a4fe0"], amber: ["#ffcf5a", "#f08a24"],
  indigo: ["#7d8cff", "#3e45b8"], orange: ["#ff9a4a", "#e0482a"], ice: ["#a6e4ff", "#4aa7e8"], gold: ["#ffe07a", "#d69a1e"], slate: ["#9fb0c8", "#5b6b84"] };
// metals: bronze, silver, gold, platinum (a coloured tone still works for older callers)
const METALS = { bronze: ["#e2a26b", "#8f5326"], silver: ["#eef2f7", "#8d99ab"], gold: ["#ffe27a", "#c98a12"], platinum: ["#d9f3ff", "#6f8fd6"] };
const c = computed(() => METALS[props.tier] || METALS[props.nextTier] || TONES[props.tone] || TONES.blue);
const ring = computed(() => (METALS[props.nextTier] || c.value)[0]);
const got = computed(() => props.got || !!props.tier);
const ink = computed(() => (props.tier === "silver" || props.tier === "platinum" ? "#2b3446" : "#fff"));
// 24×24 glyphs, drawn for this app
const GLYPHS = {
  road: { lines: ["M3 21L9 3", "M21 21L15 3", "M12 4v2.5", "M12 10v3", "M12 17v4"] },
  earth: { lines: ["M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", "M2 12h20", "M12 2c3 3 4 6.5 4 10s-1 7-4 10", "M12 2c-3 3-4 6.5-4 10s1 7 4 10"] },
  leaf: { lines: ["M5 19C5 9 11 4 20 4c0 9-5 15-15 15z", "M5 19L13 11"] },
  compass: { lines: ["M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z"], fills: ["M15.5 8.5L13.4 13.4 8.5 15.5 10.6 10.6z"] },
  sunrise: { lines: ["M4 18h16", "M7 18a5 5 0 0 1 10 0", "M12 6v3", "M5.6 10.6l1.8 1.4", "M18.4 10.6l-1.8 1.4", "M2 22h20"] },
  moon: { lines: ["M19 14.5A8 8 0 1 1 9.5 5a6.5 6.5 0 0 0 9.5 9.5z", "M17 3v3", "M15.5 4.5h3"] },
  flame: { lines: ["M12 22c4 0 7-2.8 7-6.8 0-4-3-6.2-4.2-10.2-2.6 2-3 4.2-2.8 6-1.2-.8-2-2-2.2-3.4C7.3 9.6 5 12.2 5 15.2 5 19.2 8 22 12 22z"] },
  snow: { lines: ["M12 2v20", "M3.3 7l17.4 10", "M3.3 17L20.7 7", "M9.5 3.8L12 6l2.5-2.2", "M9.5 20.2L12 18l2.5 2.2"] },
  battery: { lines: ["M4 7h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z", "M22 10.5v3"], fills: ["M10.5 9l-3 4h2.5l-1 3 3.5-4.5H10l.5-2.5z"] },
  coin: { lines: ["M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z", "M15 9.2A3.6 3.6 0 0 0 9 12a3.6 3.6 0 0 0 6 2.8", "M7.5 11h5", "M7.5 13.5h5"] },
  tree: { lines: ["M12 22v-6", "M12 16c-4 0-7-2.4-7-6 0-3 2.4-5 4.5-5.2C10.3 3 11.2 2 12 2s1.7 1 2.5 2.8C16.6 5 19 7 19 10c0 3.6-3 6-7 6z", "M9 22h6"] },
  pause: { lines: ["M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", "M10 8.5v7", "M14 8.5v7"] },
  map: { lines: ["M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z", "M9 3v15", "M15 6v15"] },
  sun: { lines: ["M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z", "M12 1v2", "M12 21v2", "M4.2 4.2l1.4 1.4", "M18.4 18.4l1.4 1.4", "M1 12h2", "M21 12h2", "M4.2 19.8l1.4-1.4", "M18.4 5.6l1.4-1.4"] },
  gauge: { lines: ["M3.5 18a9.5 9.5 0 1 1 17 0", "M12 13l4.5-4.5", "M12 13a1 1 0 1 0 0 .1"] },
  steering: { lines: ["M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", "M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z", "M2.5 10.5L9.6 11.6", "M21.5 10.5l-7.1 1.1", "M12 14.5V22"] },
  thermo: { lines: ["M10 14.8V4a2 2 0 1 1 4 0v10.8a4 4 0 1 1-4 0z", "M12 9v8"] },
  pin: { lines: ["M12 22s7-6.6 7-12a7 7 0 1 0-14 0c0 5.4 7 12 7 12z", "M12 7a3 3 0 1 0 0 6a3 3 0 1 0 0-6z"] },
  repeat: { lines: ["M17 2l3 3-3 3", "M4 11V9a4 4 0 0 1 4-4h12", "M7 22l-3-3 3-3", "M20 13v2a4 4 0 0 1-4 4H4"] },
  bolt: { lines: [], fills: ["M13.5 2L4 14h7l-1.5 8L20 10h-7z"] },
  house: { lines: ["M3 11l9-8 9 8", "M5 9.5V21h14V9.5"], fills: ["M12.6 11.5l-3 4.5h2.3l-.6 3.5 3-4.5h-2.3z"] },
  cycle: { lines: ["M20 12a8 8 0 0 1-14.3 5", "M4 12A8 8 0 0 1 18.3 7", "M18.5 3v4h-4", "M5.5 21v-4h4"] },
  flag: { lines: ["M5 22V3", "M5 4h12l-2 4 2 4H5"] },
  book: { lines: ["M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z", "M4 21.5A2.5 2.5 0 0 1 6.5 19H20v3H6.5", "M9 7h7", "M9 11h5"] },
  wrench: { lines: ["M14.7 6.3a4 4 0 0 0 5 5L22 13.6a7 7 0 0 1-8.4 2.2L7 22.4a2.1 2.1 0 0 1-3-3l6.6-6.6a7 7 0 0 1 2.2-8.4z"] },
  star: { lines: ["M12 2.8l2.8 5.8l6.3.9l-4.6 4.4l1.1 6.3L12 17.2l-5.6 3l1.1-6.3L2.9 9.5l6.3-.9z"] },
  cal: { lines: ["M4 6h16v14H4z", "M4 10h16", "M8 3v5", "M16 3v5", "M8.5 14.5l2.2 2.2l4.3-4.3"] },
  gift: { lines: ["M3 8h18v4H3z", "M5 12v9h14v-9", "M12 8v13", "M12 8c-2-4-6-4-6-1.5S10 8 12 8z", "M12 8c2-4 6-4 6-1.5S14 8 12 8z"] },
  trophy: { lines: ["M7 3h10v6a5 5 0 0 1-10 0z", "M7 5H4v2a3 3 0 0 0 3 3", "M17 5h3v2a3 3 0 0 1-3 3", "M12 14v4", "M8 21h8", "M9 18h6"] },
};
const glyph = computed(() => ({ lines: [], fills: [], ...(GLYPHS[props.icon] || GLYPHS.road) }));
</script>
<style scoped>
.medal { width: 56px; height: 56px; display: block; }
.track { fill: none; stroke: var(--surface2); stroke-width: 3; }
.medal.got .track { stroke: transparent; }
.prog { fill: none; stroke-width: 3; stroke-linecap: round; }
.medal.got { filter: drop-shadow(0 4px 10px rgba(0, 0, 0, .25)); }
</style>
