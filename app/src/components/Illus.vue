<template>
  <!-- small line drawings in the app's colours: soft shapes in the surface tone, lines in blue, one green or amber detail -->
  <svg v-if="name === 'car'" class="illus car" viewBox="0 0 240 110" aria-hidden="true">
    <ellipse cx="120" cy="96" rx="104" ry="7" class="shadow" />
    <path class="body" d="M22 74c0-9 5-15 14-17l30-6c8-11 20-21 38-22h40c18 0 30 8 40 20l22 4c10 2 14 8 14 16v9c0 4-3 6-6 6H28c-4 0-6-2-6-6z" />
    <path class="glass" d="M74 51c7-9 16-15 28-16h18v18H74z M128 35h16c13 0 22 6 29 18h-45z" />
    <path class="line" d="M22 74c0-9 5-15 14-17l30-6c8-11 20-21 38-22h40c18 0 30 8 40 20l22 4c10 2 14 8 14 16v9c0 4-3 6-6 6H28c-4 0-6-2-6-6z" />
    <path class="line thin" d="M66 51h134 M124 35v50" />
    <circle cx="66" cy="86" r="14" class="wheel" /><circle cx="66" cy="86" r="6" class="hub" />
    <circle cx="176" cy="86" r="14" class="wheel" /><circle cx="176" cy="86" r="6" class="hub" />
    <path class="spark" d="M118 60l-7 11h6l-3 9 9-12h-6z" />
  </svg>
  <svg v-else class="illus" viewBox="0 0 120 90" aria-hidden="true">
    <circle cx="60" cy="46" r="40" class="blob" />
    <template v-if="name === 'road'">
      <path class="soft" d="M14 78c14-10 28-10 40-18s18-20 34-24" />
      <path class="line" d="M14 78c14-10 28-10 40-18s18-20 34-24" />
      <path class="line dash" d="M22 76c12-8 24-8 34-15s16-18 30-22" />
      <path class="pin" d="M88 14c-7 0-12 5-12 11 0 9 12 19 12 19s12-10 12-19c0-6-5-11-12-11z" /><circle cx="88" cy="25" r="4" class="dot" />
    </template>
    <template v-else-if="name === 'charger'">
      <rect x="40" y="18" width="30" height="56" rx="6" class="fill" /><rect x="40" y="18" width="30" height="56" rx="6" class="line" />
      <rect x="46" y="26" width="18" height="12" rx="3" class="line thin" />
      <path class="spark" d="M57 44l-6 9h5l-2 8 8-10h-5z" />
      <path class="line" d="M70 50c12 0 14 6 14 14v6c0 4 3 6 6 6h6" /><rect x="92" y="70" width="10" height="12" rx="3" class="fill line" />
      <path class="line" d="M34 78h50" />
    </template>
    <template v-else-if="name === 'chart'">
      <rect x="28" y="52" width="12" height="22" rx="3" class="fill line" /><rect x="46" y="40" width="12" height="34" rx="3" class="fill line" />
      <rect x="64" y="46" width="12" height="28" rx="3" class="fill line" /><rect x="82" y="28" width="12" height="46" rx="3" class="bar" />
      <path class="line ok" d="M26 40l20-12 18 8 26-18" /><path class="line" d="M22 78h80" />
    </template>
    <template v-else-if="name === 'folder'">
      <path class="fill" d="M24 30h24l6 6h42v38H24z" /><rect x="34" y="22" width="44" height="34" rx="3" class="paper" />
      <path class="line thin" d="M42 32h28 M42 40h20" />
      <path class="line" d="M24 30h24l6 6h42v38H24z" /><path class="line" d="M24 74l8-28h72l-8 28" />
    </template>
    <template v-else-if="name === 'calendar'">
      <rect x="28" y="22" width="64" height="54" rx="8" class="fill" /><rect x="28" y="22" width="64" height="54" rx="8" class="line" />
      <path class="line" d="M28 36h64 M44 16v12 M76 16v12" />
      <path class="line ok" d="M46 56l8 8 18-18" />
    </template>
    <template v-else-if="name === 'star'">
      <path class="fill" d="M60 16l12 24 26 4-19 18 5 26-24-13-24 13 5-26-19-18 26-4z" />
      <path class="line" d="M60 16l12 24 26 4-19 18 5 26-24-13-24 13 5-26-19-18 26-4z" />
    </template>
  </svg>
</template>
<script setup>
defineProps({ name: { type: String, required: true } });
</script>
<style scoped>
.illus { width: 120px; height: 90px; display: block; }
.illus.car { width: 100%; height: auto; max-width: 300px; }
.blob { fill: var(--acc-bg); }
.soft { fill: none; stroke: var(--surface2); stroke-width: 14; stroke-linecap: round; }
.fill, .body { fill: var(--surface2); }
.paper { fill: var(--surface); stroke: var(--accent); stroke-width: 2.5; }
.glass { fill: var(--acc-bg); }
.line { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
.fill.line { fill: var(--surface2); }
.line.thin { stroke-width: 1.8; opacity: .7; }
.line.dash { stroke-width: 1.8; stroke-dasharray: 4 6; opacity: .6; }
.line.ok { stroke: var(--ok); }
.bar { fill: var(--accent); }
.pin { fill: var(--accent); }
.dot { fill: var(--surface); }
.spark { fill: var(--ok); }
.shadow { fill: var(--line); opacity: .5; }
.wheel { fill: var(--bg); stroke: var(--accent); stroke-width: 3; }
.hub { fill: var(--surface2); }
</style>
