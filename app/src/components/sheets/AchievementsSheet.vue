<template>
  <div class="sheet">
    <div v-if="!m" class="skeleton" style="height:220px"></div>
    <template v-else-if="!sel">
      <!-- level -->
      <div class="card lvl">
        <div class="lv-badge"><b>{{ m.level }}</b><span>level</span></div>
        <div class="grow">
          <b class="lv-title">{{ m.title }}</b>
          <div class="track"><i :style="{ width: (100 * m.into) / m.need + '%' }"></i></div>
          <span class="muted small">{{ m.points }} points · {{ m.need - m.into }} to level {{ m.level + 1 }} · {{ m.count }} of {{ m.total }} badges</span>
        </div>
      </div>

      <!-- weekly challenge -->
      <div v-if="ch" class="card chal" :class="{ done: ch.done }">
        <div class="row"><span class="tag">This week's challenge</span><span class="muted small">ends {{ ch.ends.toLocaleDateString(undefined, { weekday: "long" }) }}</span></div>
        <b>{{ ch.title }}</b><span class="muted small">{{ ch.sub }}</span>
        <div class="track"><i :style="{ width: Math.round(ch.progress * 100) + '%' }" :class="{ ok: ch.done }"></i></div>
        <span class="small" :class="ch.done ? 'okt' : 'muted'">{{ ch.done ? "Done! It counts when the week ends." : ch.now }}</span>
      </div>

      <!-- goals -->
      <div class="h">Your goals this month</div>
      <p v-if="goals.length" class="muted small" style="margin:0 var(--s1) var(--s2)">Reach one and it moves up by itself: about 15 % more distance, or 0.5 kWh/100 km less.</p>
      <div v-for="(g, i) in goals" :key="i" class="card goal">
        <div class="row"><b>{{ g.type === "km" ? `Drive ${g.target} km` : `Average under ${g.target} kWh/100 km` }}</b><button class="x" @click="dropGoal(i)" aria-label="Remove goal">×</button></div>
        <div class="track"><i :style="{ width: Math.round(gp(g).p * 100) + '%' }" :class="{ ok: gp(g).ok || gp(g).p >= 1 }"></i></div>
        <span class="muted small">{{ gp(g).text }}{{ g.type === "cons" ? " · counts when the month ends" : "" }}{{ g.wins ? ` · reached ${g.wins === 1 ? "once" : g.wins + " times"}, moved up each time` : "" }}</span>
      </div>
      <div class="chips"><button v-if="!goals.some((g) => g.type === 'cons')" class="chip off" @click="addGoal('cons')">+ Efficiency goal</button><button v-if="!goals.some((g) => g.type === 'km')" class="chip off" @click="addGoal('km')">+ Distance goal</button></div>

      <!-- next up -->
      <template v-if="m.nextUp.length">
        <div class="h">Next up</div>
        <ion-list class="inset" lines="full">
          <ion-item v-for="f in m.nextUp" :key="f.id" button :detail="false" @click="sel = f">
            <Medal slot="start" :icon="f.icon" :tier="f.tier" :next-tier="f.nextTier" :progress="f.progress" :size="40" />
            <ion-label class="ion-text-wrap">{{ f.title }}<span class="sub">{{ togoShort(f) }}</span></ion-label>
            <span slot="end" class="muted small upto">{{ Math.round(f.progress * 100) }} %</span>
          </ion-item>
        </ion-list>
      </template>

      <!-- all medals -->
      <template v-for="g in groups" :key="g">
        <div class="h">{{ g }}</div>
        <div class="grid">
          <button v-for="f in m.fam.filter((x) => x.group === g)" :key="f.id" class="medalCard" :class="f.tier" @click="sel = f">
            <Medal :icon="f.icon" :tier="f.tier" :next-tier="f.nextTier" :progress="f.progress" />
            <b>{{ f.title }}</b><small>{{ f.tier ? TIER_LABEL[f.tier] : "Not yet" }}</small>
            <span class="pips"><i v-for="(t, i) in f.tiers" :key="i" :class="[TIERS[i], { on: i < f.reached }]"></i></span>
          </button>
        </div>
      </template>
      <p class="muted small" style="margin:var(--s3) var(--s1) 0">Badges come from your trips, charging and the app's own logs. Bronze is worth 10 points, silver 25, gold 50 and platinum 100.</p>
    </template>

    <!-- one family -->
    <template v-else>
      <button class="linkish" @click="sel = null">‹ All badges</button>
      <div class="card center detail">
        <Medal :icon="sel.icon" :tier="sel.tier" :next-tier="sel.nextTier" :progress="sel.progress" :size="120" ref="big" />
        <b class="dt">{{ sel.title }}</b><span class="muted">{{ sel.tier ? `${TIER_LABEL[sel.tier]} badge` : "Not earned yet" }}</span>
        <span v-if="sel.next != null" class="small">{{ togoText(sel) }}</span>
      </div>
      <ion-list class="inset" lines="full">
        <ion-item v-for="(t, i) in sel.tiers" :key="i">
          <Medal slot="start" :icon="sel.icon" :tier="i < sel.reached ? TIERS[i] : null" :next-tier="TIERS[i]" :progress="i === sel.reached ? sel.progress : 0" :size="36" />
          <ion-label class="ion-text-wrap">{{ TIER_LABEL[TIERS[i]] }}<span class="sub">{{ sel.how(t) }}</span></ion-label>
          <span slot="end" class="small" :class="i < sel.reached ? 'okt' : 'muted'">{{ i < sel.reached ? "Earned" : i === sel.reached ? Math.round(sel.progress * 100) + " %" : "" }}</span>
        </ion-item>
      </ion-list>
      <ion-button v-if="sel.tier" class="btn" expand="block" @click="share(sel)"><ion-icon slot="start" :icon="shareOutline" />Share this badge</ion-button>
    </template>
  </div>
</template>
<script setup>
import { ref, computed, onMounted } from "vue";
import { IonList, IonItem, IonLabel, IonButton, IonIcon } from "@ionic/vue";
import { shareOutline } from "ionicons/icons";
import { S, settings, save, toast, carName } from "../../lib/store.js";
import Medal from "../Medal.vue";
import { TIERS, TIER_LABEL, togoText, togoShort, challenge, goalProgress } from "../../lib/achieve.js";
import { A, runAchievements } from "../../lib/achieveRun.js";
import { shareMedal } from "../../lib/medalImage.js";

const m = computed(() => A.m), sel = ref(S.modalArg ? A.m?.fam.find((f) => f.id === S.modalArg) || null : null);
const groups = computed(() => [...new Set((m.value?.fam || []).map((f) => f.group))]);
const ch = computed(() => (A.o ? challenge(A.o) : null));
const goals = computed(() => settings.goals || []);
const gp = (g) => goalProgress(g, A.o || {});
function addGoal(type) {
  const cons = A.o?.range?.cons, km = (A.o?.forecast?.km || 800);
  const g = type === "km" ? { type, target: Math.round((km * 1.1) / 50) * 50 } : { type, target: Math.round(((cons || 17) - 0.8) * 10) / 10 };
  const now = new Date(); g.since = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  settings.goals = [...goals.value, g]; save();
}
function dropGoal(i) { settings.goals = goals.value.filter((_, j) => j !== i); save(); }
async function share(f) { try { await shareMedal(f, carName()); } catch (e) { if (e?.name !== "AbortError") toast(e.message || "Couldn't share", "bad"); } }
onMounted(() => { if (!A.m) runAchievements(true); });
</script>
<style scoped>
.upto { font-variant-numeric: tabular-nums; }
.lvl { display: flex; gap: var(--s4); align-items: center; }
.lv-badge { width: 72px; height: 72px; border-radius: 22px; background: var(--grad); color: #fff; display: grid; place-content: center; text-align: center; flex: none; box-shadow: var(--shadow); }
.lv-badge b { font-size: 30px; line-height: 1; } .lv-badge span { font-size: 11px; opacity: .85; text-transform: uppercase; letter-spacing: .06em; }
.grow { flex: 1; display: grid; gap: 6px; min-width: 0; }
.lv-title { font-size: 20px; }
.track { height: 8px; border-radius: 4px; background: var(--surface2); overflow: hidden; }
.track i { display: block; height: 100%; background: var(--grad); border-radius: 4px; transition: width .4s; } .track i.ok { background: var(--ok); }
.chal, .goal { display: grid; gap: 6px; }
.chal { border: 1px solid rgba(255, 200, 80, .25); } .chal.done { border-color: var(--ok); }
.row { display: flex; align-items: center; justify-content: space-between; gap: var(--s2); }
.tag { font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--warn); }
.okt { color: var(--ok); font-weight: 600; }
.x { background: none; border: 0; color: var(--muted); font-size: 20px; cursor: pointer; }
.chips { display: flex; gap: 6px; flex-wrap: wrap; } .chips .chip { border: 0; cursor: pointer; }
.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--tile-gap); }
.medalCard { display: grid; justify-items: center; gap: 3px; padding: var(--s3) var(--s2); border-radius: var(--r-sm); background: var(--surface); border: 0; color: var(--text); font: inherit; cursor: pointer; text-align: center; }
.medalCard b { font-size: 12px; line-height: 1.2; } .medalCard small { font-size: 10px; color: var(--muted); }
.medalCard.gold small { color: var(--gold); } .medalCard.silver small { color: var(--silver); } .medalCard.bronze small { color: var(--bronze); } .medalCard.platinum small { color: var(--platinum); }
.pips { display: flex; gap: 3px; } .pips i { width: 6px; height: 6px; border-radius: 3px; background: var(--surface2); }
.pips i.on.bronze { background: var(--bronze); } .pips i.on.silver { background: var(--silver); } .pips i.on.gold { background: var(--gold); } .pips i.on.platinum { background: var(--platinum); }
.center { display: grid; justify-items: center; gap: 4px; text-align: center; }
.detail .dt { font-size: 22px; margin-top: var(--s2); }
</style>
