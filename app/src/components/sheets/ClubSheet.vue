<template>
  <div class="sheet">
    <ion-segment :value="tab" @ionChange="(e) => (tab = e.detail.value)">
      <ion-segment-button value="overview"><ion-label>Overview</ion-label></ion-segment-button>
      <ion-segment-button value="challenges"><ion-label>Challenges</ion-label></ion-segment-button>
      <ion-segment-button value="rewards"><ion-label>Rewards</ion-label></ion-segment-button>
    </ion-segment>
    <p v-if="!settings.refresh" class="muted" style="margin:0">The Škoda Club is part of your Škoda account, so it needs the Škoda ID sign-in (Settings › Škoda ID extras).</p>
    <div v-else-if="L === undefined" class="skeleton" style="height:220px"></div>
    <p v-else-if="!L" class="muted">{{ err || "The Škoda Club isn't answering right now." }}</p>
    <template v-else-if="tab === 'overview'">
      <div class="who"><span class="me">{{ initials }}</span><b>{{ L.name || (settings.email ? settings.email.split("@")[0] : "You") }}</b></div>
      <div class="pts"><span class="muted">Your points</span><div><b>{{ num(L.points ?? 0) }}</b> points</div></div>

      <div class="h row"><span>Daily check-in</span><span v-if="L.streak" class="muted small">{{ L.streak }} day{{ L.streak > 1 ? "s" : "" }} in a row</span></div>
      <div class="card week">
        <span class="muted small">Check in every day for extra points each week.</span>
        <div class="days">
          <div v-for="i in 7" :key="i" class="d" :class="{ done: i <= inWeek, today: !doneToday && i === inWeek + 1 }">
            <small>Day {{ i }}</small><span>{{ i <= inWeek ? "✓" : "+1" }}</span>
          </div>
        </div>
        <ion-button class="btn" expand="block" :disabled="doneToday || busyCheck" @click="checkIn">{{ doneToday ? "Checked in today" : busyCheck ? "Checking in…" : "Check in today" }}<span class="beta">Beta</span></ion-button>
      </div>

      <div class="h row"><span>Badges</span><span class="muted small">{{ got.length }} of {{ L.badges.length }}</span></div>
      <div class="badges">
        <div v-for="b in sortedBadges" :key="b.name" class="bd" :class="{ got: b.collected }">
          <span class="ring"><ion-icon :icon="b.collected ? ribbon : ribbonOutline" /></span>
          <small>{{ b.name }}</small>
        </div>
      </div>
    </template>
    <template v-else>
      <ion-list v-if="(tab === 'challenges' ? L.challenges : L.rewards).length" class="inset" lines="full">
        <ion-item v-for="x in (tab === 'challenges' ? L.challenges : L.rewards)" :key="x.name">
          <ion-icon slot="start" :icon="tab === 'challenges' ? (x.done ? checkmarkCircle : flagOutline) : giftOutline" :color="x.done ? 'success' : undefined" />
          <ion-label class="ion-text-wrap">{{ x.name }}<span v-if="x.text" class="sub">{{ x.text }}</span></ion-label>
          <span v-if="x.points" slot="end" class="chip off">{{ num(x.points) }} pts</span>
        </ion-item>
      </ion-list>
      <p v-else class="muted">{{ tab === "challenges" ? "No challenges to show right now." : "No rewards to show right now." }} The full list is in the MyŠkoda app.</p>
    </template>
  </div>
</template>
<script setup>
import { computed, ref, onMounted } from "vue";
import { IonSegment, IonSegmentButton, IonLabel, IonList, IonItem, IonIcon, IonButton } from "@ionic/vue";
import { ribbon, ribbonOutline, flagOutline, giftOutline, checkmarkCircle } from "ionicons/icons";
import { settings, api, toast } from "../../lib/store.js";
import { num } from "../../lib/format.js";
const tab = ref("overview"), L = ref(undefined), err = ref(""), busyCheck = ref(false), checkedNow = ref(false);
const load = () => api.req("/api/loyalty").then((r) => { L.value = r; }).catch((e) => { L.value = null; err.value = e?.handled ? "" : e?.message || ""; });
onMounted(() => { if (settings.refresh && api) load(); });
const got = computed(() => (L.value?.badges || []).filter((b) => b.collected));
const sortedBadges = computed(() => [...(L.value?.badges || [])].sort((a, b) => b.collected - a.collected));
const doneToday = computed(() => checkedNow.value || L.value?.checkedToday === true);
// the days of this week's run: 1 to 7
const inWeek = computed(() => { const n = Number(L.value?.streak) || 0; return n ? ((n - 1) % 7) + 1 : 0; });
const initials = computed(() => { const n = L.value?.name || settings.email || ""; const w = n.split(/[\s@._-]+/).filter((x) => /^\p{L}/u.test(x)); return ((w[0]?.[0] || "") + (w[1]?.[0] || "")).toUpperCase() || "?"; });
async function checkIn() {
  busyCheck.value = true;
  try {
    const r = await api.req("/api/loyalty/check-in", { method: "POST", body: "{}" });
    L.value = r;
    if (r.checkedIn === true) { checkedNow.value = true; toast("Checked in: see you tomorrow", "ok"); }
    else if (r.checkedIn === "already") { checkedNow.value = true; toast("Already checked in today", "ok"); }
    else toast("The Škoda Club didn't take the check-in. Check in in the MyŠkoda app today.", "bad");
  } catch (e) { if (!e?.handled) toast(e?.message || "Couldn't check in", "bad"); }
  finally { busyCheck.value = false; }
}
</script>
<style scoped>
.h.row { display: flex; justify-content: space-between; align-items: baseline; gap: var(--s2); }
.who { display: flex; align-items: center; gap: var(--s3); font-size: 20px; }
.me { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 50%; background: var(--acc-bg); color: var(--accent); font-weight: 700; font-size: 18px; }
.pts { display: grid; gap: 2px; padding: var(--s2) 0; } .pts b { font-size: 56px; font-weight: 800; letter-spacing: -.02em; line-height: 1; } .pts div { font-size: 22px; font-weight: 700; }
.week { display: grid; gap: var(--s3); }
.days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; text-align: center; }
.d { display: grid; gap: 4px; justify-items: center; } .d small { color: var(--muted); font-size: 11px; }
.d small { white-space: nowrap; font-size: min(11px, 3vw); }
.d span { display: grid; place-items: center; width: min(38px, calc((100vw - 110px) / 7)); height: min(38px, calc((100vw - 110px) / 7)); border-radius: 50%; background: var(--surface2); color: var(--muted); font-weight: 700; font-size: 13px; }
.d.done span { background: var(--ok); color: var(--on-ok); } .d.today:not(.done) span { box-shadow: 0 0 0 2px var(--accent); color: var(--text); }
.badges { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s3); }
.bd { display: grid; justify-items: center; gap: 6px; text-align: center; }
.ring { display: grid; place-items: center; width: 74px; height: 74px; border-radius: 50%; background: var(--surface2); color: var(--muted); }
.ring ion-icon { font-size: 34px; }
.bd.got .ring { background: linear-gradient(145deg, #1f6f66, #2fb39e); color: #fff; box-shadow: 0 6px 16px rgba(47, 179, 158, .3); }
.bd small { font-size: 12px; line-height: 1.25; } .bd:not(.got) small { color: var(--muted); }
.beta { margin-left: 8px; padding: 2px 7px; border-radius: 999px; background: var(--warn); color: #1a1200; font-size: 10.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
</style>
