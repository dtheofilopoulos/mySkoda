<template>
  <div class="sheet">
    <!-- 1. where and when -->
    <div class="field-label">Where to</div>
    <ion-list class="inset" lines="full">
      <ion-item>
        <ion-input v-model="q" label="Destination" label-placement="stacked" placeholder="A town or address" :debounce="500" @ionInput="search" autocomplete="off" />
        <ion-button v-if="!q && canPaste" slot="end" size="small" class="soft" @click="paste" aria-label="Paste an address"><ion-icon slot="start" :icon="clipboardOutline" />Paste</ion-button>
      </ion-item>
      <ion-item v-for="r in results" :key="r.place_id" button :detail="false" @click="pick(r)">
        <ion-icon slot="start" :icon="locationOutline" /><ion-label class="ion-text-wrap">{{ r.name || r.display_name.split(",")[0] }}<span class="sub">{{ r.display_name }}</span></ion-label>
      </ion-item>
      <ion-item v-if="!dest">
        <ion-input v-model="km" type="text" inputmode="decimal" label="Or the distance one way (km)" label-placement="stacked" placeholder="Like 120" />
      </ion-item>
      <ion-item class="when-row">
        <div class="when">
          <ion-segment :value="round ? 'return' : 'one'" @ionChange="round = $event.detail.value === 'return'" aria-label="One way or return">
            <ion-segment-button value="one"><ion-label>One way</ion-label></ion-segment-button><ion-segment-button value="return"><ion-label>Return</ion-label></ion-segment-button>
          </ion-segment>
          <ion-segment :value="dated ? 'later' : 'now'" @ionChange="dated = $event.detail.value === 'later'" aria-label="Leave now or later">
            <ion-segment-button value="now"><ion-label>Now</ion-label></ion-segment-button><ion-segment-button value="later"><ion-label>Later</ion-label></ion-segment-button>
          </ion-segment>
        </div>
      </ion-item>
      <ion-item v-if="dated">
        <ion-icon slot="start" :icon="timeOutline" /><ion-label class="lbl">Leave</ion-label>
        <input slot="end" class="dt" type="datetime-local" v-model="leave" />
      </ion-item>
    </ion-list>
    <p v-if="routeNote && (!routeMin || routeEst)" class="muted small" style="margin:0 var(--s1)">{{ routeNote }}</p>

    <!-- 2. how it plans: what's set, as chips; tap to change -->
    <div class="opts card" :class="{ open: optsOpen }">
      <button class="opts-head" @click="optsOpen = !optsOpen" :aria-expanded="optsOpen">
        <ion-icon :icon="optionsOutline" /><b>Trip options</b>
        <span class="opts-edit">{{ optsOpen ? "Done" : "Change" }}</span>
      </button>
      <div v-if="!optsOpen" class="chips mini" @click="optsOpen = true">
        <span v-for="c in optChips" :key="c" class="chip off">{{ c }}</span>
      </div>
      <template v-else>
        <div class="og">
          <span class="ol">Keep to spare</span>
          <ion-segment class="os" :value="String(settings.reservePct)" @ionChange="(e) => { settings.reservePct = Number(e.detail.value); save(); }">
            <ion-segment-button v-for="v in [10, 15, 20]" :key="v" :value="String(v)"><ion-label>{{ v }} %</ion-label></ion-segment-button>
          </ion-segment>
          <span class="ol">Arrive at stops with</span>
          <ion-segment class="os" :value="String(stopMin)" @ionChange="(e) => { settings.stopMinPct = Number(e.detail.value); save(); }">
            <ion-segment-button v-for="v in [15, 20, 25, 30]" :key="v" :value="String(v)" :disabled="v < (Number(settings.reservePct) || 15)"><ion-label>{{ v }} %</ion-label></ion-segment-button>
          </ion-segment>
          <span class="ol">Charge stops to</span>
          <ion-segment class="os" :value="String(chargeTo)" @ionChange="(e) => { settings.stopChargePct = Number(e.detail.value); save(); }">
            <ion-segment-button v-for="v in [80, 90, 100]" :key="v" :value="String(v)"><ion-label>{{ v }} %</ion-label></ion-segment-button>
          </ion-segment>
          <span class="ol">People</span>
          <ion-segment class="os" :value="String(settings.tripPeople || 1)" @ionChange="(e) => { settings.tripPeople = Number(e.detail.value); save(); }">
            <ion-segment-button v-for="v in [1, 2, 3, 4, 5]" :key="v" :value="String(v)"><ion-label>{{ v }}</ion-label></ion-segment-button>
          </ion-segment>
          <span class="ol">Luggage</span>
          <ion-segment class="os" :value="String(settings.tripLuggage || 0)" @ionChange="(e) => { settings.tripLuggage = Number(e.detail.value); save(); }">
            <ion-segment-button v-for="v in [[0, 'Light'], [50, 'Bags'], [120, 'Full']]" :key="v[0]" :value="String(v[0])"><ion-label>{{ v[1] }}</ion-label></ion-segment-button>
          </ion-segment>
        </div>
        <div class="chips ot">
          <button v-for="t in optToggles" :key="t.k" class="chip" :class="t.on ? 'acc' : 'off'" :aria-pressed="t.on" @click="t.flip()"><ion-icon :icon="t.on ? checkmarkCircle : ellipseOutline" />{{ t.label }}</button>
        </div>
        <p class="muted small" style="margin:0">Climate at {{ Number(S.temp ?? S.data?.climate?.targetC ?? 21) }} °C from the Climate tab. A roof box or bikes add about 12 % at motorway speed. Pit stops only: chargers on your side of the road and right at it, like service areas.</p>
      </template>
    </div>
    <p v-if="!homePrice()" class="muted small" style="margin:0 var(--s1)">Add what you pay for electricity in <button class="lnk" @click="S.modal = 'settings'">Settings</button> to see what the trip costs in charging.</p>

    <template v-if="plan">
      <!-- 3. the answer at a glance: is the car ready, what to do, how long, what it costs -->
      <div class="field-label">Your trip</div>
      <div class="card trip">
        <div class="verdict" :class="plan.tooFar || plan.needStop ? 'bad' : plan.enough ? 'ok' : 'warn'">
          <ion-icon :icon="plan.enough && !plan.needStop ? checkmarkCircle : plan.tooFar || plan.needStop ? alertCircleOutline : flashOutline" />
          <div>
            <div class="vt">{{ verdict.title }}</div>
            <div class="vs">{{ verdict.sub }}</div>
          </div>
        </div>
        <div class="stats">
          <div class="stat"><div class="k">Distance</div><div class="v">{{ num(plan.dist) }} km</div><div class="s">{{ round ? "there and back" : "one way" }}</div></div>
          <div class="stat"><div class="k">{{ plan.needStop ? "Door to door" : "Drive" }}</div><div class="v">{{ routeMin ? minutes(Math.round(tripMin())) : "—" }}</div><div class="s">{{ arrive ? `arrive about ${arrive}` : round ? "each way" : routeEst ? "estimated" : "by road" }}</div></div>
          <div class="stat"><div class="k">Battery</div><div class="v" :class="arrivePct < (plan.reservePct || 0) ? 'twarn' : 'tok'">{{ usedText }}</div><div class="s">{{ battLine }}</div></div>
          <div class="stat"><div class="k">Cost</div><div class="v">{{ cost.total != null ? "≈" + money(cost.total) : "—" }}</div><div class="s">{{ cost.sub }}</div></div>
        </div>
        <div v-if="routeMin && (plan.needStop || traffic.mins >= 5)" class="muted small foot tt">{{ minutes(Math.round(routeMin)) }} driving{{ traffic.mins >= 5 ? ` + ${minutes(traffic.mins)} usual traffic` : "" }}{{ plan.needStop ? ` + ${minutes(Math.round(chargeMin()))} at ${legs.length || "the"} charging stop${legs.length === 1 ? "" : "s"}` : "" }}{{ round ? ", each way" : "" }}</div>
        <div class="muted small foot">≈{{ num(plan.needKwh, 1) }} kWh at {{ num(plan.cons.v, 1) }} kWh/100 km{{ plan.cons.est ? " (typical)" : plan.cons.src === "speed" ? ` (what you use at about ${Math.round(plan.cons.speed / 10) * 10} km/h)` : " (this week)" }}{{ (wx?.factor || 1) > 1.03 ? (wx?.own ? ", with the weather as your car takes it" : ", with the weather") : (wx?.factor || 1) < 0.97 ? ", with the milder weather" : "" }}{{ routeWhy && Math.abs(routeWhy.pct) >= 2 ? `, ${routeWhy.pct > 0 ? "+" : "−"}${Math.abs(routeWhy.pct)} % for this road${extraKg || settings.tripRoof ? " and load" : ""}` : "" }} · {{ settings.reservePct }} % kept to spare</div>
      </div>
      <RouteMap v-if="dest && roadShown" :line="roadShown" :stops="via" :tolls="tolls?.list || []" :dest="dest" />
      <ion-button v-if="!plan.enough && S.data?.charging?.targetPct < plan.target" class="btn" expand="block" @click="setTarget"><ion-icon slot="start" :icon="flashOutline" />Set charge limit to {{ plan.target }} %</ion-button>

      <!-- 4. the charging stops, leg after leg, when the battery won't reach -->
      <template v-if="dest && plan.needStop">
        <div class="field-label">{{ legs.length > 1 ? `${legs.length} charging stops` : "Charging stop" }}</div>
        <div v-if="stopsLoading" class="skeleton" style="height:90px"></div>
        <template v-else-if="legs.length">
          <template v-for="(l, i) in legs" :key="i">
            <div class="leghead"><b>Stop {{ i + 1 }}</b> · after {{ num(l.stop.routeKm) }} km<span>arrive with ≈{{ l.arrive }} %, charge to {{ l.target }} % (≈{{ l.mins }} min)</span>
              <span v-if="l.target > chargeTo" class="okline">Past {{ chargeTo }} % here: the stretch after needs it</span>
              <span v-if="l.notYours && (settings.networks || []).length" class="warnline">None of your networks in reach on this stretch</span></div>
            <ion-list class="inset" lines="full">
              <ion-item v-for="c in (openLegs.includes(i) ? l.options : [l.stop])" :key="c.id" button :detail="false" @click="pickStop(i, c)">
                <ion-icon slot="start" :icon="c.id === l.stop.id ? checkmarkCircle : ellipseOutline" :color="c.id === l.stop.id ? 'success' : 'medium'" />
                <ion-label class="ion-text-wrap">{{ c.name }}<span class="sub">After {{ num(c.routeKm) }} km · {{ c.pit ? "on your side, right by the road" : c.across ? "on the other side of the road" : `${num(c.offM / 1000, 1)} km off the road` }}{{ c.types?.length ? " · " + c.types.join(", ") : "" }}</span>
                  <span class="chips mini"><span v-if="c.sea" class="chip acc">Service area</span><span v-if="c.usuallyBusy" class="chip warn">Usually busy when you'd arrive</span><span v-if="c.registry" class="chip" :class="c.avail.known ? (c.avail.free ? '' : 'bad') : 'off'">{{ c.avail.known ? `${c.avail.free} of ${c.avail.total} free now` : `${c.avail.total} points` }}</span>
                    <span v-if="c.priceDc != null" class="chip off">{{ money(c.priceDc) }}/kWh</span><span v-if="c.mine" class="chip acc">Your network</span><span v-if="c.registry && chargerHint(c.id)" class="chip" :class="chargerHint(c.id).k">{{ chargerHint(c.id).t }}</span></span></ion-label>
                <span slot="end" class="chip warn">{{ c.maxKw ? num(c.maxKw) + " kW" : "Fast" }}</span>
              </ion-item>
              <!-- every point taken right now at the chosen stop: the nearest one here with a free point, one tap away -->
              <ion-item v-if="freeAlt(l)" button :detail="false" class="alt-row" @click="pickStop(i, freeAlt(l))">
                <ion-icon slot="start" :icon="swapHorizontalOutline" color="warning" />
                <ion-label class="ion-text-wrap">All taken here right now<span class="sub">{{ freeAlt(l).name }} has {{ freeAlt(l).avail.free }} free, {{ freeAlt(l).routeKm > l.stop.routeKm ? `${num(freeAlt(l).routeKm - l.stop.routeKm)} km further` : `${num(l.stop.routeKm - freeAlt(l).routeKm)} km sooner` }}. Tap to stop there instead.</span></ion-label>
              </ion-item>
              <ion-item v-if="l.options.length > 1" button :detail="false" class="more-row" @click="toggleLeg(i)" :aria-expanded="openLegs.includes(i)">
                <ion-label color="primary">{{ openLegs.includes(i) ? "Fewer chargers" : `Other chargers here (${l.options.length - 1})` }}</ion-label>
                <ion-icon slot="end" :icon="openLegs.includes(i) ? chevronUpOutline : chevronDownOutline" color="primary" />
              </ion-item>
            </ion-list>
          </template>
          <p v-if="!chain.gap" class="muted small" style="margin:0 var(--s1)">Then {{ num(lastLeg.km) }} km to {{ q || "your destination" }}, arriving with ≈{{ lastLeg.arrive }} %.</p>
        </template>
        <p v-if="!stopsLoading && chain.gap" class="muted small warnline" style="margin:0 var(--s1)">No fast charger {{ settings.pitStops !== false ? "on your side of the road " : "" }}between km {{ num(chain.gap.fromKm) }} and {{ num(chain.gap.toKm) }}.{{ settings.pitStops !== false ? " Turn off Pit stops only below to include ones a short detour away." : " Check a charging app for that stretch." }}</p>
        <p v-else-if="!stopsLoading && !legs.length" class="muted small" style="margin:0 var(--s1)">{{ stopsErr || "No fast chargers found along the road. Check a charging app before you go." }}</p>
        <p v-if="legs.length" class="muted small" style="margin:0 var(--s1)">{{ charged.dropped ? `${charged.dropped === 1 ? "One stop" : charged.dropped + " stops"} left out: charging a little more elsewhere is quicker. ` : "" }}Half an hour before a stop, set it as the car's destination so the battery warms up. {{ legs[0].stop.registry ? "From Greece's charger registry." : "From OpenStreetMap." }}</p>
      </template>

      <!-- then off you go, stops and all -->
      <template v-if="dest">
        <div class="btnrow nav2">
          <ion-button v-for="a in navApps" :key="a.id" class="btn" :class="{ soft: a.id !== navApps[0].id }" :href="mapsUrl(dest, via, 'driving', a.id, noTolls ? 'tolls' : '')" target="_blank"><ion-icon slot="start" :icon="navigateOutline" />{{ a.name }}</ion-button>
        </div>
        <!-- Google Maps takes nine stops on the way; a longer trip's later stops are added on the road -->
        <p v-if="plan?.needStop && via.length > 9 && navApps.some((a) => a.id === 'google')" class="muted small" style="margin:0 var(--s1) var(--s2)">Google Maps takes nine stops: it gets the first nine. Add the rest ({{ via.slice(9).map((v) => v.name).join(", ") }}) as you go.</p>
        <div class="acts">
          <button class="act" :disabled="carSend.busy" @click="sendToCar"><ion-icon :icon="carOutline" />{{ carSend.busy ? "Sending…" : "To the car" }}<span class="beta">Beta</span></button>
          <button class="act" :disabled="favSend.busy" @click="saveFavs"><ion-icon :icon="starOutline" />{{ favSend.busy ? "Saving…" : "Car favourites" }}<span class="beta">Beta</span></button>
          <button class="act" @click="tripPdf"><ion-icon :icon="documentTextOutline" />PDF</button>
        </div>
        <div v-if="carSend.done" class="carsend" :class="carSend.ok ? 'ok' : 'no'" role="status">
          <b>{{ carSend.title }}</b>
          <span>{{ carSend.text }}</span>
          <ion-button v-if="!carSend.ok && carSend.detail" size="small" class="btn soft" @click="copySend"><ion-icon slot="start" :icon="clipboardOutline" />Copy what Škoda answered</ion-button>
        </div>
        <div v-if="favSend.done" class="carsend" :class="favSend.ok ? 'ok' : 'no'" role="status">
          <b>{{ favSend.title }}</b>
          <span>{{ favSend.text }}</span>
          <ion-button v-if="favSend.detail" size="small" class="btn soft" @click="copyFav"><ion-icon slot="start" :icon="clipboardOutline" />Copy what Škoda answered</ion-button>
        </div>
        <p class="muted small" style="margin:0 var(--s1)">{{ via.length ? `With ${via.length > 2 ? `all ${via.length} stops` : via.length === 2 ? "both stops" : "the stop"}` : "To your destination" }}; with CarPlay it shows on the car's screen.{{ via.length ? ` Their arrival time doesn't know you'll charge: count on about ${arrive}, ${minutes(Math.round(chargeMin()))} of charging stops included.` : "" }} The beta buttons send it to the car's own navigation, or its favourites, in the way Škoda's app most likely does.</p>
      </template>

      <!-- 5. on the road: weather and tolls -->
      <template v-if="dest && (wx || wxLoading || wxErr || tolls || tollsLoading || tollsErr)">
        <div class="field-label">On the road</div>
        <ion-list class="inset" lines="full">
          <ion-item v-if="wxLoading && !wx"><ion-icon slot="start" :icon="cloudOutline" /><ion-label class="muted">Checking the weather on the way…</ion-label></ion-item>
          <template v-else-if="wx">
            <ion-item v-for="(h, i) in wxLines" :key="i">
              <ion-icon slot="start" :icon="h.icon" :color="h.bad ? 'danger' : 'warning'" />
              <ion-label class="ion-text-wrap">{{ h.text }}</ion-label>
            </ion-item>
            <ion-item v-if="!wx.hazards.length">
              <ion-icon slot="start" :icon="sunnyOutline" color="success" />
              <ion-label class="ion-text-wrap">No bad weather on the way<span class="sub">{{ wxTemps }}</span></ion-label>
            </ion-item>
            <ion-item v-if="extra.parts.length" button :detail="false" @click="extraOpen = !extraOpen" :aria-expanded="extraOpen">
              <ion-icon slot="start" :icon="trendingUpOutline" />
              <ion-label class="ion-text-wrap">{{ extra.title }}<span class="sub">{{ extra.parts.map((x) => x.short).join(" · ") }}, already counted</span></ion-label>
              <ion-icon slot="end" :icon="extraOpen ? chevronUpOutline : chevronDownOutline" color="medium" />
            </ion-item>
            <template v-if="extraOpen">
              <ion-item v-for="x in extra.parts" :key="x.short" class="sub-item"><ion-label class="ion-text-wrap">{{ x.long }}</ion-label></ion-item>
            </template>
          </template>
          <ion-item v-else-if="wxErr"><ion-icon slot="start" :icon="cloudOutline" /><ion-label class="ion-text-wrap muted">{{ wxErr }}</ion-label></ion-item>
          <ion-item v-if="wx && wx.min != null && wx.min < 5 && Number(settings.reservePct) < 20" button :detail="false" @click="settings.reservePct = 20; save()">
            <ion-icon slot="start" :icon="snowOutline" color="primary" />
            <ion-label class="ion-text-wrap">Cold on the way: keep 20 % to spare<span class="sub">Škoda's battery engineers suggest a bigger reserve in winter. Tap to plan with 20 %.</span></ion-label>
          </ion-item>
          <ion-item v-if="better" button :detail="false" @click="leaveAtBetter">
            <ion-icon slot="start" :icon="timeOutline" color="success" />
            <ion-label class="ion-text-wrap">Better to leave at {{ fmt(new Date(better.at)) }}<span class="sub">{{ better.why.replace(/^./, (c) => c.toUpperCase()) }}. Tap to plan for then.</span></ion-label>
          </ion-item>
          <ion-item v-if="traffic.mins >= 5">
            <ion-icon slot="start" :icon="carOutline" color="warning" />
            <ion-label class="ion-text-wrap">About {{ traffic.mins }} min of traffic around {{ traffic.where.join(" and ") }}<span class="sub">The usual traffic at that time, not live; already in your arrival time</span></ion-label>
          </ion-item>

          <ion-item v-if="tollsLoading && !tolls"><ion-icon slot="start" :icon="cashOutline" /><ion-label class="muted">Adding up the tolls…</ion-label></ion-item>
          <ion-item v-else-if="!tolls && tollsErr"><ion-icon slot="start" :icon="cashOutline" /><ion-label class="ion-text-wrap muted">{{ tollsErr }}</ion-label></ion-item>
          <template v-else-if="tolls">
            <ion-item button :detail="false" @click="tollsOpen = !tollsOpen" :aria-expanded="tollsOpen">
              <ion-icon slot="start" :icon="cashOutline" />
              <ion-label class="ion-text-wrap">{{ tolls.n || tolls.unknown ? `Tolls ${money((round ? 2 : 1) * tolls.total)}` : "No tolls" }}<span class="sub">{{ tollSub }}</span></ion-label>
              <ion-icon v-if="tolls.list.length" slot="end" :icon="tollsOpen ? chevronUpOutline : chevronDownOutline" />
            </ion-item>
            <ion-item v-if="noToll">
              <ion-icon slot="start" :icon="swapHorizontalOutline" />
              <ion-label class="ion-text-wrap">Avoiding tolls: {{ noToll.extraMin >= 0 ? "+" : "−" }}{{ minutes(Math.max(1, Math.round(Math.abs(noToll.extraMin)))) }}, {{ noToll.extraKm >= 0 ? "+" : "" }}{{ num(noToll.extraKm) }} km<span class="sub">{{ noToll.saved > 0.5 ? `Saves about ${money((round ? 2 : 1) * noToll.saved)}${round ? " there and back" : ""}, after the extra charging` : "Saves nothing once the extra charging is counted" }}{{ noToll.left ? `; ${noToll.left} toll station${noToll.left === 1 ? "" : "s"} can't be avoided` : "" }}.</span>
                <span class="avoid-btns"><ion-button v-for="a in navApps" :key="a.id" size="small" class="btn soft" :href="mapsUrl(dest, via, 'driving', a.id, 'tolls')" target="_blank"><ion-icon slot="start" :icon="navigateOutline" />{{ a.name }}, no tolls</ion-button></span></ion-label>
            </ion-item>
            <template v-if="tollsOpen">
              <ion-item v-for="b in tolls.list" :key="b.key + b.km" class="sub-item">
                <ion-label class="ion-text-wrap">{{ b.name || T.table?.operators?.[b.op]?.name || "Toll station" }}<span class="sub">After {{ num(b.km) }} km{{ b.name && T.table?.operators?.[b.op] ? " · " + T.table.operators[b.op].name : "" }}{{ b.pay != null && b.base != null && b.pay !== b.base ? ` · ${money(b.base)} without your pass` : "" }}{{ b.fromName ? " · price as written on the map" : "" }}</span></ion-label>
                <span slot="end" class="chip" :class="b.pay == null ? 'off' : ''">{{ b.pay == null ? "No price" : money(b.pay) }}</span>
              </ion-item>
            </template>
          </template>
        </ion-list>
        <p class="muted small" style="margin:0 var(--s1)">Weather from Open-Meteo, {{ dated && leave ? "for when you leave" : "if you leave now" }}, at the time you'd pass each place.<template v-if="tolls"> Tolls for a car at the operators' {{ tolls.year }} prices{{ passText }}{{ tolls.pending?.length ? ` (${tolls.pending.join(" and ")} ${tolls.pending.length > 1 ? "haven't" : "hasn't"} announced ${tolls.year} yet: this year's price there)` : "" }}. Your e-pass is set once in <button class="lnk" @click="S.modal = 'settings'">Settings › Motorway tolls</button>.</template></p>
      </template>
    </template>
    <p v-else class="muted small center" style="margin:var(--s3) 0 0">{{ S.data?.charging?.socPct == null ? "The charge level isn't known yet." : !batteryKwh() ? "Add your usable battery size in Settings to plan trips." : "Enter a destination or the distance." }}</p>

    <!-- 6. keep it -->
    <template v-if="dec(km) > 0">
      <div class="field-label">{{ editing ? "Saved trip" : "Save it for later" }}</div>
      <ion-list class="inset" lines="full">
        <ion-item><ion-input v-model="name" label="Name" label-placement="stacked" :placeholder="q.trim() || 'Like Weekend in Nafplio'" maxlength="60" /></ion-item>
        <ion-item v-if="dated">
          <ion-icon slot="start" :icon="flashOutline" />
          <ion-label class="ion-text-wrap">Charge for it automatically<span class="sub">{{ N.on ? "Raises the limit the evening before, and puts it back 3 hours after you leave" : "Needs Notifications on in Settings" }}</span></ion-label>
          <ion-toggle slot="end" v-model="auto" :disabled="!N.on" aria-label="Charge for it automatically" />
        </ion-item>
      </ion-list>
      <div class="btnrow">
        <ion-button class="btn" @click="saveIt"><ion-icon slot="start" :icon="bookmarkOutline" />{{ editing ? "Save changes" : "Save trip" }}</ion-button>
        <ion-button v-if="editing" class="btn soft-danger" @click="remove">Delete</ion-button>
      </div>
      <p class="muted small" style="margin:0 var(--s1)">{{ dated ? "It shows in the Planner, and on the dashboard the day before." : "Without a date it's a favourite: check it before any trip in the Planner." }}</p>
    </template>

  </div>
</template>
<script setup>
import { openReport } from "../../lib/report.js";
import { tripToLinks } from "../../lib/share.js";
import RouteMap from "../RouteMap.vue";
import { routeEnergy, elevationFor } from "../../lib/routeEnergy.js";
import { computed, ref, watch, markRaw, reactive } from "vue";
import { IonList, IonItem, IonInput, IonLabel, IonIcon, IonToggle, IonButton, IonSegment, IonSegmentButton } from "@ionic/vue";
import { documentTextOutline, optionsOutline, starOutline, trendingUpOutline, carOutline, swapHorizontalOutline, ellipseOutline, alertCircleOutline, cashOutline, chevronUpOutline, chevronDownOutline, clipboardOutline, locationOutline, timeOutline, bookmarkOutline, flashOutline, navigateOutline, checkmarkCircle, sunnyOutline, snowOutline, thunderstormOutline, rainyOutline, flagOutline, cloudOutline } from "ionicons/icons";
import { S, settings, save, act, batteryKwh, dec, toast, money, undoToast, price, api, VERSION } from "../../lib/store.js";
import { getTrip, saveTrip, deleteTrip, restoreTrip } from "../../lib/plans.js";
import { N, syncNotify, checkNotify } from "../../lib/notify.js";
import { planTrip, consumption, ownModel, nextDeparture, routeLine, chargersAlong, mapsUrl } from "../../lib/extra.js";
import { planChain, planCharges } from "../../lib/roadside.js";
import { remember, chargerHint, busyAt } from "../../lib/chargerMemory.js";
import { routeWeather, hazardText, samplePoints, nameNow, forecastFor, weatherAt } from "../../lib/routeWeather.js";
import { trafficDelay } from "../../lib/traffic.js";
import { num, distanceM, minutes } from "../../lib/format.js";
import { T, loadTolls, tollsFor, myPasses } from "../../lib/tolls.js";

const q = ref(""), km = ref(""), round = ref(false), results = ref([]), routeNote = ref("");
const pad = (n) => String(n).padStart(2, "0");
const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const leave = ref(local(nextDeparture().at)), dated = ref(false), name = ref(""), dest = ref(null), auto = ref(false);
// opened from the Planner: fill in the saved trip
if (!N.checked) checkNotify();
const editing = S.modal === "plan" && typeof S.modalArg === "string" ? getTrip(S.modalArg) : null;
// opened with a place already picked (the Planner's own "Where to?"): straight to the plan for it
const picked = S.modal === "plan" && S.modalArg && typeof S.modalArg === "object" && S.modalArg.pick ? S.modalArg.pick : null;
if (editing) {
  q.value = editing.place || ""; km.value = String(editing.km); round.value = editing.round; name.value = editing.name;
  dated.value = !!editing.when; if (editing.when) leave.value = local(new Date(editing.when)); auto.value = !!editing.auto;
  dest.value = editing.lat != null ? { lat: editing.lat, lon: editing.lon } : null;
}
const fmt = (d) => d.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

// places from OpenStreetMap (Nominatim), the road distance from OSRM; both free and keyless
// an address you just copied (from Messages, Mail, a website): paste it straight in
const canPaste = !!navigator.clipboard?.readText;
async function paste() {
  try { const t = (await navigator.clipboard.readText()).replace(/\s+/g, " ").trim().slice(0, 200); if (!t) return toast("Nothing to paste", "bad"); q.value = t; search(); }
  catch { toast("Couldn't read what you copied", "bad"); }
}
async function search() {
  const t = q.value.trim(); results.value = []; if (t.length < 3) return;
  const p = S.data?.position;
  const near = p?.lat ? `&viewbox=${p.lon - 3},${p.lat + 2},${p.lon + 3},${p.lat - 2}` : "";
  try { results.value = (await (await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(t)}${near}`, { signal: AbortSignal.timeout(20000) })).json()).slice(0, 5); } catch {}
}
async function pick(r) {
  results.value = []; q.value = r.name || r.display_name.split(",")[0];
  const to = { lat: Number(r.lat), lon: Number(r.lon) };
  dest.value = to; await measure();
}
// the distance and drive time of the road to the place (the toll-free one when avoiding tolls)
async function measure() {
  const p = S.data?.position, to = dest.value; if (!to) return;
  if (!p?.lat) { routeNote.value = "The car's position isn't known, so type the distance."; return; }
  try {
    // the same road the weather, tolls and charging stops use: asked for once
    const road = await roadFor(p, `${p.lat},${p.lon}>${to.lat},${to.lon}`);
    if (!(road?.km > 0)) throw new Error();
    km.value = String(Math.round(road.km)); routeMin.value = road.minutes; routeEst.value = false; routeNote.value = `By road${noTolls.value ? " without tolls" : ""} from where the car is parked: ${km.value} km, about ${minutes(Math.round(road.minutes))}.`;
  } catch {
    // no route server answered: the distance and the time from the straight line, marked as estimates
    const k = (distanceM(p, to) * 1.25) / 1000; km.value = String(Math.round(k));
    routeMin.value = roughMin(k); routeEst.value = true; routeNote.value = "The route servers didn't answer, so the distance and time are estimates from the straight line.";
  }
}
let lastKey = "", lineFor = "", line = null, linePending = null, pendingFor = "";
// one road route for the weather, the tolls and the charging stops, fetched once
const roadShown = ref(null);
// avoiding tolls (Trip options): every part of the plan uses the toll-free road instead
const noTolls = computed(() => settings.tripNoTolls === true);
async function roadFor(p, where) {
  const nt = noTolls.value, k = where + (nt ? "|notoll" : "");
  if (lineFor === k) return line;
  if (pendingFor !== k) { pendingFor = k; linePending = routeLine(p, dest.value, nt ? "toll" : "").finally(() => { if (pendingFor === k) pendingFor = ""; }); }
  const l = await linePending;
  if (where === `${S.data?.position?.lat},${S.data?.position?.lon}>${dest.value?.lat},${dest.value?.lon}` && nt === noTolls.value) {
    line = l; lineFor = k; roadShown.value = markRaw(l);
    // the road came through after all (a later try for the stops or the map): the real distance and time replace the estimate
    if (routeEst.value && l?.km > 0) { km.value = String(Math.round(l.km)); routeMin.value = l.minutes; routeEst.value = false; routeNote.value = `By road from where the car is parked: ${km.value} km, about ${minutes(Math.round(l.minutes))}.`; }
  }
  return l;
}
// the road's average speed (from the route), so the plan uses what the car uses at that speed
// a rough drive time when no route server answers: town, mixed, then motorway average speeds
const roughMin = (k) => Math.round((k / (k < 30 ? 38 : k < 120 ? 62 : 88)) * 60);
const routeMin = ref(editing?.mins ?? null), routeEst = ref(!!editing?.est);
// only a distance typed in (no place): a rough time for it, so the drive and arrival still show
watch(km, (v) => { if (dest.value || (routeMin.value && !routeEst.value)) return; const k = dec(v); routeMin.value = k > 0 ? roughMin(k) : null; routeEst.value = k > 0; }, { immediate: true });
const speed = computed(() => (routeMin.value > 0 && dec(km.value) > 0 ? dec(km.value) / (routeMin.value / 60) : null));
// what this road takes beyond its length: the hills, the speed of each stretch, what's in the car, a roof box
const profile = ref(null);
watch(roadShown, async (l) => { profile.value = null; if (!l) return; const p = await elevationFor(l).catch(() => null); if (roadShown.value === l) profile.value = p; });
const extraKg = computed(() => Math.max(0, (Number(settings.tripPeople) || 1) - 1) * 75 + (Number(settings.tripLuggage) || 0));
const energy = computed(() => {
  const l = roadShown.value; if (!l || !dest.value) return null;
  const c0 = consumption({ speed: speed.value }).v * (wx.value?.factor || 1), o = { cons: c0, profile: profile.value, extraKg: extraKg.value, roof: !!settings.tripRoof };
  const out = routeEnergy(l, o), plain = (c0 * l.km) / 100;
  const back = round.value ? routeEnergy(l, { ...o, back: true }) : null;
  return { out, back, f: plain > 0 ? (back ? (out.total + back.total) / (2 * plain) : out.total / plain) : 1, fOut: plain > 0 ? out.total / plain : 1 };
});
const plan = computed(() => planTrip({ km: dec(km.value), roundTrip: round.value, reservePct: Number(settings.reservePct) || 15, departAt: dated.value && leave.value ? new Date(leave.value) : null, weather: (wx.value?.factor || 1) * (energy.value?.f || 1), speed: speed.value }));
// on the way there (what the charging stops are planned on): kWh/100 km, and where a charger is for the battery
const consOut = computed(() => { const pl = plan.value, e = energy.value; return pl ? (e ? (pl.cons.v / e.f) * e.fOut : pl.cons.v) : 18; });
const ekOf = (routeKm) => { const e = energy.value, l = roadShown.value; return e && l ? e.out.eff(Math.min(l.km, routeKm)) * (dec(km.value) / l.km) : routeKm; };
const routeWhy = computed(() => {
  const e = energy.value; if (!e) return null;
  const o = e.out, pct = Math.round((e.f - 1) * 100), parts = [];
  if (o.up >= 150 || o.down >= 150) parts.push(`${num(o.up)} m of climbing and ${num(o.down)} m down${round.value ? " on the way there" : ""}`);
  if (extraKg.value) parts.push(`${extraKg.value} kg more on board`);
  if (settings.tripRoof) parts.push("the roof load");
  return { pct, hills: o.hills, text: parts.join(", ") };
});
// weather along the road, at the time you'd pass each place
const wx = ref(null), wxLoading = ref(false), wxErr = ref(""), wxLines = ref([]);
let wxData = null;
// the climate on the way, at the cabin temperature you use (from the car), for the energy the trip takes
const climateOpts = () => ({ cabin: Number(S.temp ?? S.data?.climate?.targetC ?? 21), kmh: speed.value || 90, cons: consumption({ speed: speed.value }).v, heatPump: !!settings.heatPump, off: settings.tripClimate === false, model: ownModel() });
const departMs = () => (dated.value && leave.value ? new Date(leave.value).getTime() : Date.now());
let wxKey = "";
watch(() => [dest.value?.lat, dest.value?.lon, dated.value, leave.value, S.temp, settings.tripClimate, settings.heatPump, noTolls.value], async () => {
  const p = S.data?.position;
  if (!dest.value || !p?.lat) { wx.value = null; return; }
  const k = `${p.lat},${p.lon}>${dest.value.lat},${dest.value.lon}@${Math.round(departMs() / 36e5)}|${S.temp}|${settings.tripClimate !== false}|${!!settings.heatPump}|${noTolls.value}`; if (k === wxKey) return; wxKey = k;
  wxLoading.value = true; wxErr.value = "";
  try {
    const where = `${p.lat},${p.lon}>${dest.value.lat},${dest.value.lon}`;
    const road = await roadFor(p, where);
    wxData = { pts: samplePoints(road), data: await forecastFor(samplePoints(road)).catch(() => null) };
    wx.value = await routeWeather(road, departMs(), consumption({ speed: speed.value }).baseTemp, climateOpts());
    if (!wx.value) wxErr.value = "The forecast only reaches about a week ahead.";
    const icons = { snow: snowOutline, ice: snowOutline, storm: thunderstormOutline, rain: rainyOutline, wind: flagOutline, fog: cloudOutline };
    wxLines.value = await Promise.all((wx.value?.hazards || []).map(async (z) => ({ icon: icons[z.k], bad: z.bad, text: await hazardText(z) })));
  } catch (e) { wx.value = null; wxErr.value = e.message || "No weather forecast right now."; }
  finally { wxLoading.value = false; }
}, { immediate: true });
const wxTemps = computed(() => (wx.value?.min != null ? (Math.round(wx.value.min) === Math.round(wx.value.max) ? `${Math.round(wx.value.min)} °C` : `${Math.round(wx.value.min)} to ${Math.round(wx.value.max)} °C`) + " along the way" : ""));
const wxWhy = computed(() => {
  const h = wx.value?.hours || []; if (!h.length) return "";
  const avg = h.reduce((a, x) => a + (x.temp ?? 15), 0) / h.length, wet = h.some((x) => (x.rain ?? 0) > 0.5);
  const head = h.reduce((a, x) => a + (x.wind != null && x.wdir != null && x.dir != null ? x.wind * Math.cos(((x.wdir - x.dir) * Math.PI) / 180) : 0), 0) / h.length;
  return [avg < 12 ? `${Math.round(avg)} °C on average` : null, wet ? "rain" : null, head > 15 ? "wind against you" : null].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase()) || "The weather";
});
const passText = computed(() => {
  const m = myPasses(), d = [settings.drivEV && (m.includes("nea") || m.includes("kentriki")) ? "DrivEV Green" : null, settings.rioGreen && m.includes("bridge") ? "the bridge's Green e-pass" : null].filter(Boolean); return d.length ? ", with " + d.join(" and ") : "";
});
// tolls on the road: the stations it goes through, priced with the user's passes (Greece only)
const tolls = ref(null), tollsLoading = ref(false), tollsOpen = ref(false), tollsErr = ref("");
loadTolls().catch(() => {}); // start now, while the road is still being worked out
const inGreece = (l) => l?.pts?.some((p) => p.lat > 34.7 && p.lat < 41.8 && p.lon > 19.3 && p.lon < 28.3);
watch(() => [dest.value?.lat, dest.value?.lon, settings.drivEV, settings.rioGreen, JSON.stringify(settings.tollPasses || null), dated.value, leave.value, noTolls.value], async () => {
  const p = S.data?.position;
  if (!dest.value || !p?.lat) { tolls.value = null; return; }
  const where = `${p.lat},${p.lon}>${dest.value.lat},${dest.value.lon}`;
  tollsLoading.value = true; tollsErr.value = "";
  try {
    const road = await roadFor(p, where);
    if (!inGreece(road)) { tolls.value = null; return; }
    try { await loadTolls(); } catch { tolls.value = null; tollsErr.value = "Couldn't look up the toll stations right now (OpenStreetMap is busy). Open the plan again in a while."; return; }
    tolls.value = tollsFor(road, departMs());
  } catch { tolls.value = null; } finally { tollsLoading.value = false; }
}, { immediate: true });
// the same trip avoiding tolls: how much longer, and what it saves (tolls less the extra energy)
const noToll = ref(null);
watch(() => [tolls.value?.total, dest.value?.lat, noTolls.value], async () => {
  noToll.value = null;
  const t = tolls.value, p = S.data?.position; if (noTolls.value) return; if (!t?.n || !t.total || !dest.value || !p?.lat || !roadShown.value) return;
  const want = `${p.lat},${p.lon}>${dest.value.lat},${dest.value.lon}`;
  try {
    const alt = await routeLine(p, dest.value, "toll");
    if (want !== `${S.data?.position?.lat},${S.data?.position?.lon}>${dest.value?.lat},${dest.value?.lon}`) return;
    const at = tollsFor(alt, departMs()), base = roadShown.value, cons = plan.value?.cons?.v || consumption().v, hp = homePrice();
    const extraKm = alt.km - base.km, extraMin = alt.minutes - base.minutes;
    const saved = (t.total - (at?.total || 0)) - (hp ? (extraKm * cons) / 100 * hp : 0);
    if (extraMin < 3 && Math.abs(extraKm) < 2) return; // the same road
    noToll.value = { extraKm, extraMin, saved, left: at?.n || 0 };
  } catch { /* no alternative */ }
});
const tollSub = computed(() => {
  const t = tolls.value; if (!t) return "";
  if (!t.n && !t.unknown) return "None on this road";
  const parts = [`${t.n} station${t.n === 1 ? "" : "s"}${round.value ? " each way" : ""}`];
  if (t.ops.length) parts.push(t.ops.join(", "));
  if (t.unknown) parts.push(`${t.unknown} more with no price here`);
  return parts.join(" · ");
});
// where to stop for a charge: every fast charger along the road, then the stops leg after leg
const cands = ref([]), stopsLoading = ref(false), stopsErr = ref(""), picks = ref([]);
watch(() => [dest.value?.lat, dest.value?.lon, plan.value?.needStop, settings.pitStops, noTolls.value], async () => {
  const p = S.data?.position, pl = plan.value;
  if (!dest.value || !p?.lat || !pl?.needStop) { cands.value = []; return; }
  const where = `${p.lat},${p.lon}>${dest.value.lat},${dest.value.lon}`, key = `${where}|${settings.pitStops !== false}|${noTolls.value}`; if (key === lastKey) return; lastKey = key;
  stopsLoading.value = true; stopsErr.value = ""; picks.value = [];
  try { const road = await roadFor(p, where); cands.value = await chargersAlong(road, settings.pitStops !== false); remember(cands.value.filter((c) => c.registry)); }
  catch (e) { cands.value = []; stopsErr.value = e.message || "Couldn't look along the road."; }
  finally { stopsLoading.value = false; }
}, { immediate: true });
// from a stop, charged to what you charge to, down to the spare
const legReach = computed(() => { const pl = plan.value; return pl ? ((chargeTo.value - pl.reservePct) / 100) * pl.cap.kwh * 100 / consOut.value : 0; });
// the charge you want left whenever you pull in at a stop (Settings), never less than your spare
const stopMin = computed(() => Math.max(Number(settings.stopMinPct) || 20, plan.value?.reservePct || 0));
// the least you charge to at any stop (Settings › Trip options): 80 % unless you pick more
watch(noTolls, () => { if (dest.value) measure(); });
// the trip options: what's set, as chips, and the on/off ones
const optsOpen = ref(false);
const optChips = computed(() => [`${settings.reservePct} % spare`, `stops ${stopMin.value}→${chargeTo.value} %`, settings.tripClimate === false ? "climate off" : "climate on",
  `${Number(settings.tripPeople) || 1} ${(Number(settings.tripPeople) || 1) > 1 ? "people" : "person"}`, Number(settings.tripLuggage) ? (Number(settings.tripLuggage) > 60 ? "full boot" : "bags") : null,
  settings.tripRoof ? "roof load" : null, noTolls.value ? "no tolls" : null, settings.pitStops !== false ? "pit stops only" : "any charger"].filter(Boolean));
const flip = (k, def) => () => { settings[k] = !(def ? settings[k] !== false : !!settings[k]); save(); };
const optToggles = computed(() => [
  { k: "climate", label: "Climate", on: settings.tripClimate !== false, flip: flip("tripClimate", true) },
  { k: "roof", label: "Roof box or bikes", on: !!settings.tripRoof, flip: flip("tripRoof", false) },
  { k: "notoll", label: "Avoid tolls", on: noTolls.value, flip: flip("tripNoTolls", false) },
  { k: "pit", label: "Pit stops only", on: settings.pitStops !== false, flip: flip("pitStops", true) },
]);
// what the trip takes beyond your usual consumption, in one row: the climate, the road (hills, speed, load), the weather
const extraOpen = ref(false);
const extra = computed(() => {
  const parts = [], w = wx.value, c = w?.climate, r = routeWhy.value;
  if (c?.off) parts.push({ short: "climate off", long: "Climate off for this trip: no heating or air conditioning counted, so it takes less than your usual consumption, which had it in." });
  else if (c && c.kwh >= 0.5) parts.push({ short: `climate ${num(c.kw, 1)} kW`, long: `Climate at ${c.cabin} °C: about ${num(c.kwh, 1)} kWh (≈${num(c.kw, 1)} kW with ${wxTemps.value.replace(" along the way", "")} outside), about ${Math.round((c.kwh / (plan.value?.needKwh || 1)) * 100)} % of the trip's energy.` });
  if (r && (r.text || Math.abs(r.pct) >= 2)) parts.push({ short: `road ${r.pct >= 0 ? "+" : "−"}${Math.abs(r.pct)} %`, long: `${Math.abs(r.pct) < 2 ? "The road costs about the same as flat driving" : r.pct > 0 ? `About ${r.pct} % more for this road` : `About ${-r.pct} % less for this road`}: ${r.text ? r.text + ", and " : ""}the speed of each stretch.` });
  if (w && w.factor > 1.03) parts.push({ short: `weather +${Math.round((w.factor - 1) * 100)} %`, long: `About ${Math.round((w.factor - 1) * 100)} % more for the weather and climate: ${wxWhy.value.toLowerCase()}.` });
  const pct = Math.round(((w?.factor || 1) * (energy.value?.f || 1) - 1) * 100);
  return { parts, title: Math.abs(pct) < 2 ? "Energy about as usual" : pct > 0 ? `About ${pct} % more energy than usual` : `About ${-pct} % less energy than usual` };
});
const chargeTo = computed(() => Math.max(80, Math.min(100, Number(settings.stopChargePct) || 80)));
const kmOn = (fromPct, toPct) => { const pl = plan.value; return pl ? Math.max(0, ((fromPct - toPct) / 100) * pl.cap.kwh * 100 / consOut.value) : 0; };
// when you'd get to each charger (driving at the road's pace, plus a stop for every leg before it), to skip usually-busy ones
const candsTimed = computed(() => {
  const sp = speed.value || 90, t0 = leaveAt().getTime(), leg = Math.max(100, legReach.value || 250);
  return cands.value.map((c) => ({ ...c, ek: ekOf(c.routeKm), usuallyBusy: !!c.registry && busyAt(c.id, t0 + (c.routeKm / sp) * 36e5 + Math.floor(c.routeKm / leg) * 30 * 60e3) }));
});
const chain = computed(() => (plan.value?.needStop && candsTimed.value.length ? planChain(candsTimed.value, dec(km.value), kmOn(startPct.value, stopMin.value), kmOn(chargeTo.value, stopMin.value), picks.value, { first: kmOn(startPct.value, plan.value.reservePct), leg: legReach.value }) : { legs: [], gap: null }));
const startPct = computed(() => { const pl = plan.value; return pl ? Math.max(pl.soc, Math.min(100, pl.target)) : 0; });
const pctFor = (kmDriven) => (kmDriven * consOut.value) / plan.value.cap.kwh; // % of the battery a stretch uses
// how far to charge at each stop: at least your charge-to, more where the next leg needs it or that saves a stop
const charged = computed(() => {
  const pl = plan.value; if (!pl || !chain.value.legs.length) return { legs: [], dropped: 0 };
  return planCharges(chain.value.legs, { lineKm: dec(km.value), startPct: startPct.value, cap: pl.cap.kwh, cons: consOut.value, stopMin: stopMin.value, reserve: pl.reservePct, chargeTo: chargeTo.value, merge: !picks.value.length });
});
const legs = computed(() => charged.value.legs.map((l) => ({ ...l, mins: Math.max(3, Math.round(l.mins)) })));
const lastLeg = computed(() => {
  const ls = legs.value, last = ls[ls.length - 1], from = last ? last.stop.routeKm : 0, k = Math.max(0, dec(km.value) - from);
  const ek = Math.max(0, dec(km.value) - (last ? last.stop.ek ?? from : 0)); // the same stretch as the battery sees it
  return { km: k, arrive: Math.max(0, Math.round((last ? last.target : startPct.value) - pctFor(ek))) };
});
const via = computed(() => legs.value.map((l) => l.stop));
// the live picture at a stop (Greece's registry): when it's full right now, the closest option on the same stretch
// with a free point, if the trip leaves now (a later trip goes by "usually busy" instead)
const freeAlt = (l) => {
  const a = l.stop?.avail; if (dated.value || !a?.known || a.free > 0) return null;
  return [...(l.options || [])].filter((c) => c.id !== l.stop.id && c.avail?.free > 0).sort((x, y) => Math.abs(x.routeKm - l.stop.routeKm) - Math.abs(y.routeKm - l.stop.routeKm))[0] || null;
};
// the best time to set off, within 3 hours earlier to 4 later: typical traffic (rush hours, Friday and holiday
// exodus, Sunday return), bad weather on the way and the energy the weather costs, all counted in minutes
const traffic = computed(() => (roadShown.value ? trafficDelay(roadShown.value, departMs()) : { mins: 0, where: [] }));
const startCost = (ms) => {
  const t = trafficDelay(roadShown.value, ms);
  const w = wxData?.data && ms - Date.now() < 6.3 * 864e5 ? weatherAt(wxData.data, wxData.pts, ms, consumption({ speed: speed.value }).baseTemp, climateOpts()) : null;
  const wxMin = w ? w.hazards.reduce((a, z) => a + (z.bad ? 45 : 15), 0) : 0;
  const energyMin = w && plan.value ? ((w.factor - 1) * plan.value.needKwh / 90) * 60 * 3 : 0; // extra charging, weighted up for the cost
  return { ms, mins: t.mins + wxMin + energyMin, t, w };
};
const better = computed(() => {
  wx.value; // recomputed once the forecast is in
  if (!roadShown.value || !dest.value) return null;
  const base = startCost(departMs()); let best = null;
  for (let h = -3; h <= 4; h += 0.5) {
    if (!h) continue;
    const ms = departMs() + h * 36e5; if (ms < Date.now() + 10 * 60e3) continue;
    const c = startCost(ms);
    if (c.mins < base.mins - 10 && (!best || c.mins < best.mins - 2 || (Math.abs(c.mins - best.mins) <= 2 && Math.abs(h) < Math.abs(best.h)))) best = { ...c, h };
  }
  if (!best) return null;
  const why = [];
  if (base.t.mins - best.t.mins >= 5) why.push(`misses the traffic ${base.t.where.length ? "around " + base.t.where.join(" and ") : ""} (about ${base.t.mins - best.t.mins} min)`.replace("  ", " "));
  const kinds = new Set((best.w?.hazards || []).map((z) => z.k)), avoided = [...new Set((base.w?.hazards || []).filter((z) => !kinds.has(z.k)).map((z) => z.t.split(",")[0].toLowerCase()))];
  if (avoided.length) why.push("no " + avoided.join(", ") + " on the way");
  const e = base.w && best.w ? Math.round((base.w.factor - best.w.factor) * 100) : 0;
  if (e > 0) why.push(`about ${e} % less energy`);
  return { at: best.ms, why: why.join(", ") || "an easier drive" };
});
// BETA: the trip to the car's own navigation, through Škoda's unpublished request (the bridge makes the guesses)
const carSend = reactive({ busy: false, done: false, ok: false, title: "", text: "", detail: "" });
async function sendToCar() {
  if (!dest.value || carSend.busy) return;
  if (!settings.refresh) { Object.assign(carSend, { done: true, ok: false, title: "Needs your Škoda ID sign-in", text: "The car's navigation is only reachable with the Škoda ID sign-in (Settings › Škoda ID extras), not with the API key alone.", detail: "" }); return; }
  carSend.busy = true; carSend.done = false;
  try {
    const stops = plan.value?.needStop ? via.value.map((v) => ({ lat: v.lat, lon: v.lon, name: v.name })) : [];
    const r = await api.sendRoute(settings.vin, { dest: { lat: dest.value.lat, lon: dest.value.lon, name: (q.value || name.value || "Destination").split(",")[0].trim(), address: q.value || null }, stops, prefer: settings.routeVia || "" });
    if (r.sent) {
      settings.routeVia = r.via; save();
      if (r.destOnly) Object.assign(carSend, { done: true, ok: true, title: "Škoda took the destination", text: `The car's service didn't take the charging stops, so it went on its own. Add ${stops.length > 1 ? "the stops" : "the stop"} in the car's navigation: ${stops.map((x) => x.name).join(", ")}. It can take a few minutes to show up and the car must be online. This part is a beta.`, detail: "" });
      else Object.assign(carSend, { done: true, ok: true, title: r.stops ? "Škoda accepted the route" : "Škoda accepted the destination", text: `${r.stops ? `With ${r.stops} charging stop${r.stops > 1 ? "s" : ""}. ` : ""}Look in the car's navigation, under destinations sent to the car; it can take a few minutes and the car must be online. If nothing shows up, use the maps buttons above: this part is a beta.`, detail: "" });
    } else {
      if (settings.routeVia) { settings.routeVia = ""; save(); }
      Object.assign(carSend, { done: true, ok: false, title: "The car's service didn't take it", text: `${r.why ? r.why.replace(/^./, (c) => c.toUpperCase()) + ". " : ""}Nothing was changed in the car. Use Apple Maps or Google Maps above for now.`,
        detail: [`mySkoda ${VERSION} · send to car (beta)`, ...(r.tried || []), r.said ? `Škoda: ${r.said}` : ""].filter(Boolean).join("\n") });
    }
  } catch (e) {
    if (!e?.handled) Object.assign(carSend, { done: true, ok: false, title: "Couldn't send it", text: e?.message || "Try again in a moment.", detail: "" });
  } finally { carSend.busy = false; }
}
// BETA: the destination and the stops as favourite places of the Škoda account, which the car's navigation lists
const favSend = reactive({ busy: false, done: false, ok: false, title: "", text: "", detail: "" });
async function saveFavs() {
  if (!dest.value || favSend.busy) return;
  if (!settings.refresh) { Object.assign(favSend, { done: true, ok: false, title: "Needs your Škoda ID sign-in", text: "Favourites belong to your Škoda account: sign in under Settings › Škoda ID extras.", detail: "" }); return; }
  favSend.busy = true; favSend.done = false;
  try {
    const places = [...(plan.value?.needStop ? via.value.map((v) => ({ lat: v.lat, lon: v.lon, name: v.name })) : []), { lat: dest.value.lat, lon: dest.value.lon, name: (q.value || name.value || "Destination").split(",")[0].trim(), address: q.value || null }];
    const r = await api.req("/api/favourites", { method: "POST", body: JSON.stringify({ places, prefer: settings.favVia || "" }) });
    const n = r.saved.length, had = r.already.length, all = n + had === places.length;
    if (r.via) { settings.favVia = r.via; save(); } else if (settings.favVia && !all) { settings.favVia = ""; save(); }
    Object.assign(favSend, { done: true, ok: all, title: all ? (n ? `${n} place${n > 1 ? "s" : ""} saved to your Škoda favourites` : "Already in your favourites") : n ? `${n} of ${places.length} saved` : "Škoda didn't take them",
      text: all ? `${had && n ? `${had} more ${had > 1 ? "were" : "was"} there already. ` : ""}Pick them in the car's navigation under favourites; the car has to be online to fetch them. Tidy them up in Car details › Škoda account.`
        : `${r.why ? r.why.replace(/^./, (c) => c.toUpperCase()) + ". " : ""}${n ? "" : "Nothing was changed. "}Use Apple Maps or Google Maps above for now.`,
      detail: all ? "" : [`mySkoda ${VERSION} · favourites (beta)`, ...(r.tried || []), r.said ? `Škoda: ${r.said}` : ""].filter(Boolean).join("\n") });
  } catch (e) {
    if (!e?.handled) Object.assign(favSend, { done: true, ok: false, title: "Couldn't save them", text: e?.message || "Try again in a moment.", detail: "" });
  } finally { favSend.busy = false; }
}
async function copyFav() { try { await navigator.clipboard.writeText(favSend.detail); toast("Copied", "ok"); } catch { toast(favSend.detail, "ok"); } }
async function copySend() { try { await navigator.clipboard.writeText(carSend.detail); toast("Copied", "ok"); } catch { toast(carSend.detail, "ok"); } }
// the whole plan as a report, in the same look as the others (car, figures, the stops, the tolls)
function tripPdf() {
  const pl = plan.value; if (!pl) return;
  const where = q.value.trim() || name.value.trim() || `${km.value} km trip`, leaveD = leaveAt();
  const day = leaveD.toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
  const clock = (mins) => new Date(leaveD.getTime() + mins * 60e3).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const pace = routeMin.value && dec(km.value) ? routeMin.value / dec(km.value) : 0.66; // minutes per km
  // when you'd reach each point: driving, the traffic, and the stops before it
  let spent = 0; const t0 = traffic.value?.mins || 0;
  const rows = [["Start", "Where the car is parked", "0", `${num(startPct.value)} %`, startPct.value > pl.soc ? `${num(startPct.value)} % at home` : "–", "–", clock(0)]];
  legs.value.forEach((l, i) => {
    const at = l.stop.routeKm * pace + (t0 * l.stop.routeKm) / Math.max(1, dec(km.value)) + spent;
    rows.push([`Stop ${i + 1}`, `${l.stop.name}${l.stop.sea ? " (service area)" : ""}${l.stop.maxKw ? ` · ${num(l.stop.maxKw)} kW` : ""}`, num(l.stop.routeKm), `${l.arrive} %`, `${l.target} %`, `${l.mins} min`, clock(at)]);
    spent += l.mins + 5;
  });
  rows.push(["Arrive", where, num(dec(km.value)), `${lastLeg.value.arrive} %`, "", "", arrive.value || "–"]);
  const tollRows = (tolls.value?.list || []).map((b) => [b.name || T.table?.operators?.[b.op]?.name || "Toll station", T.table?.operators?.[b.op]?.name || "", num(b.km), b.pay == null ? "no price" : money(b.pay)]);
  const climate = wx.value?.climate;
  openReport({
    title: "Trip plan", period: `${where} · ${dated.value ? "leaving " + day : "leaving now"}`, file: `Trip plan ${where}.html`,
    stats: [["Distance", `${num(pl.dist)} km${round.value ? " return" : ""}`], [legs.value.length ? "Door to door" : "Drive", routeMin.value ? minutes(Math.round(tripMin())) : "–"], ["Arrive", arrive.value || "–"],
      ["Charging stops", String(legs.value.length)], ["Battery used", usedText.value], ["Arrive with", `${arrivePct.value} %`], ["Cost", cost.value.total != null ? money(cost.value.total) : "–"]],
    notes: [`${verdict.value.title}. ${verdict.value.sub}`,
      routeMin.value && legs.value.length ? `Door to door: ${minutes(Math.round(routeMin.value))} driving${traffic.value?.mins >= 5 ? `, ${minutes(traffic.value.mins)} usual traffic` : ""} and ${minutes(Math.round(chargeMin()))} at the charging stops (charging plus about ${STOP_EXTRA} minutes each to get in and out). Apple Maps' and Google Maps' arrival time leaves the charging out.` : null,
      wx.value ? `Weather: ${wxLines.value.map((h) => h.text).join("; ") || "no bad weather on the way"}${wxTemps.value ? ", " + wxTemps.value : ""}.` : null,
      climate?.off ? "Climate off for this trip: no heating or air conditioning counted." : climate ? `Climate at ${climate.cabin} °C: about ${num(climate.kwh, 1)} kWh (≈${num(climate.kw, 1)} kW), already counted.` : null,
      traffic.value?.mins >= 5 ? `Usual traffic around ${traffic.value.where.join(" and ")} at that time: about ${traffic.value.mins} min, counted in the arrival.` : null,
      better.value ? `Better to leave at ${fmt(new Date(better.value.at))}: ${better.value.why}.` : null,
      cost.value.sub ? `Cost: ${cost.value.sub}.` : null,
      noToll.value ? `Avoiding tolls: ${noToll.value.extraMin >= 0 ? "+" : "−"}${minutes(Math.max(1, Math.round(Math.abs(noToll.value.extraMin))))}, ${noToll.value.saved > 0.5 ? "saves about " + money(noToll.value.saved) : "saves nothing after the extra charging"}.` : null,
      legs.value.length ? "About half an hour before each stop, set it as the destination in the car's navigation so the battery warms up for fast charging." : null].filter(Boolean),
    head: [[""], ["Where"], ["km", 1], ["Battery", 1], ["Charge to", 1], ["Charging", 1], ["Time", 1]], rows,
    more: tollRows.length ? [{ title: `Tolls${round.value ? " (one way)" : ""}`, head: [["Station"], ["Motorway"], ["km", 1], ["Price", 1]], rows: tollRows, foot: ["Total", "", "", money(tolls.value.total)] }] : [],
    source: "Road from OSRM, chargers from Greece's registry or OpenStreetMap, weather from Open-Meteo, tolls at the operators' prices. Traffic is the usual, not live.",
  });
}
function leaveAtBetter() { dated.value = true; leave.value = local(new Date(better.value.at)); }
const openLegs = ref([]);
function toggleLeg(i) { openLegs.value = openLegs.value.includes(i) ? openLegs.value.filter((x) => x !== i) : [...openLegs.value, i]; }
function pickStop(i, c) {
  openLegs.value = openLegs.value.filter((x) => x !== i);
  // the stop shown here may follow a stop that was left out: pick by its place in the full list of legs
  const at = Math.max(0, chain.value.legs.findIndex((l) => l.stop.id === legs.value[i]?.stop.id));
  picks.value = [...chain.value.legs.slice(0, at).map((l) => l.stop.id), c.id];
}
// both map apps, the one picked in Settings first
const navApps = computed(() => { const a = [{ id: "apple", name: "Apple Maps" }, { id: "google", name: "Google Maps" }]; return settings.mapsApp === "google" ? a.reverse() : a; });
// what the trip comes down to, for the card at the top
const homePrice = () => (dec(settings.nightPrice) > 0 ? dec(settings.nightPrice) : price("AC"));
const leaveAt = () => (dated.value && leave.value ? new Date(leave.value) : new Date());
// driving plus each charging stop (and 5 minutes to get in and out)
// the whole trip, door to door: driving, the usual traffic, and each charging stop (charging, plus about 8 minutes
// to leave the road, park, plug in and get back on, as the stops were chosen with)
const STOP_EXTRA = 8;
const chargeMin = () => legs.value.reduce((a, l) => a + l.mins + STOP_EXTRA, 0) || (plan.value?.needStop ? 30 : 0);
// the battery the trip itself uses (not with the spare you keep), and what you'd arrive with
// past one full battery, a percentage reads oddly ("187 %"): the energy instead
const usedText = computed(() => { const pl = plan.value, p = pl?.drivePct ?? 0; return p > 100 ? `${num(Math.round(pl.needKwh))} kWh` : p < 1 ? "<1 %" : `${p} %`; });
const arrivePct = computed(() => { const pl = plan.value; if (!pl) return 0; return legs.value.length ? Math.max(0, Math.round(lastLeg.value.arrive)) : Math.max(0, Math.round(pl.soc - pl.drivePct)); });
const battLine = computed(() => { const pl = plan.value; if (!pl) return ""; return `${pl.drivePct > 100 ? `≈${num(pl.drivePct / 100, 1)} full batteries` : "used"} · ${round.value && !legs.value.length ? "back with" : "arrive with"} ${arrivePct.value} %${legs.value.length ? ` after ${legs.value.length} stop${legs.value.length > 1 ? "s" : ""}` : ` (now ${num(pl.soc)} %)`}`; });
const tripMin = () => (routeMin.value || 0) + (traffic.value?.mins || 0) + chargeMin();
const arrive = computed(() => {
  if (!routeMin.value) return "";
  const t = new Date(leaveAt().getTime() + tripMin() * 60e3);
  const sameDay = t.toDateString() === leaveAt().toDateString();
  return t.toLocaleString(undefined, sameDay ? { hour: "numeric", minute: "2-digit" } : { weekday: "short", hour: "numeric", minute: "2-digit" });
});
const verdict = computed(() => {
  const pl = plan.value; if (!pl) return { title: "", sub: "" };
  const plugBy = pl.startBy ? ` Plug in by ${fmt(pl.startBy)}.` : "";
  const charge = pl.hours ? `About ${pl.hours > 1.5 ? num(pl.hours, 1) + " h" : num(pl.hours * 60) + " min"} at ${num(pl.kw, 1)} kW.` : "";
  if (pl.needStop || pl.tooFar) {
    const n = via.value.length, first = via.value[0];
    const where = n ? `${n > 1 ? ` ${n} times` : ""}: first at ${first.name}, after ${num(first.routeKm)} km` : "";
    return { title: via.value.length > 1 ? `Stop to charge ${via.value.length} times` : "Stop to charge on the way", sub: `${pl.soc >= Math.min(100, pl.target) ? "Leave as you are" : `Charge to ${Math.min(100, pl.target)} % before you leave`}, then fast-charge${where}.${pl.soc < Math.min(100, pl.target) ? plugBy : ""}` };
  }
  if (pl.enough) return { title: "Ready to go", sub: `${num(pl.soc)} % is enough, with ${pl.reservePct} % to spare when you arrive${round.value ? " back" : ""}.` };
  return { title: `Charge to ${pl.target} % first`, sub: `${charge}${plugBy}`.trim() };
});
const cost = computed(() => {
  const pl = plan.value; if (!pl) return { total: null, sub: "" };
  const hp = homePrice(), dc = price("DC");
  // what you'd charge back at home for this trip, and the part bought at a fast charger on the way
  // what's bought at the stops (each from arrival to its target, with 5 % lost at the charger), the rest at home
  const dcKwh = legs.value.length ? legs.value.reduce((a, l) => a + ((l.target - l.arrive) / 100) * pl.cap.kwh, 0) * 1.05
    : pl.needStop || pl.tooFar ? Math.max(0, pl.needKwh - ((100 - pl.reservePct) / 100) * pl.cap.kwh) : 0;
  // each stop at its own declared price where the charger publishes one, otherwise your fast-charging price
  const dcCost = legs.value.length ? legs.value.reduce((a, l) => a + ((l.target - l.arrive) / 100) * pl.cap.kwh * 1.05 * (l.stop.priceDc ?? dc ?? hp ?? 0), 0) : dcKwh * (dc ?? hp ?? 0);
  const energy = hp ? Math.max(0, pl.needKwh - dcKwh) * hp + dcCost : null;
  const tl = tolls.value?.n ? (round.value ? 2 : 1) * tolls.value.total : 0;
  const total = energy != null ? energy + tl : tl || null;
  const parts = [energy != null ? `${money(energy)} charging` : null, tl ? `${money(tl)} tolls` : null].filter(Boolean);
  return { total, sub: energy == null ? (tl ? `${money(tl)} tolls, without charging` : "add prices in Settings") : parts.join(" + ") };
});
function saveIt() {
  const t = saveTrip({ id: editing?.id, name: name.value.trim() || q.value.trim() || `${km.value} km trip`, place: q.value.trim() || null, lat: dest.value?.lat, lon: dest.value?.lon,
    km: dec(km.value), mins: routeMin.value ? Math.round(routeMin.value) : null, est: routeEst.value || undefined, round: round.value, when: dated.value && leave.value ? new Date(leave.value).toISOString() : null,
    auto: dated.value && auto.value && N.on,
    // the points along the road, so the morning-of note can check the weather again
    wx: line && dest.value ? samplePoints(line).map((p) => ({ lat: +p.lat.toFixed(3), lon: +p.lon.toFixed(3), min: p.min, km: p.km, dir: Math.round(p.dir), name: nameNow(p) })) : null, wxf: wx.value?.factor ? Math.round(wx.value.factor * (energy.value?.f || 1) * 1000) / 1000 : null, rf: energy.value ? Math.round(energy.value.f * 1000) / 1000 : null,
    tolls: tolls.value && (tolls.value.n || tolls.value.unknown) ? { total: tolls.value.total, n: tolls.value.n, unknown: tolls.value.unknown } : tolls.value ? { total: 0, n: 0, unknown: 0 } : undefined,
    stops: plan.value?.needStop ? via.value.map((v) => ({ name: v.name, lat: v.lat, lon: v.lon, km: v.routeKm })) : [],
    stop: plan.value?.needStop && via.value.length ? { name: via.value[0].name, lat: via.value[0].lat, lon: via.value[0].lon, km: via.value[0].routeKm } : null, back: editing?.back ?? (S.data?.charging?.targetPct && S.data.charging.targetPct < 100 ? S.data.charging.targetPct : null) });
  syncNotify();
  if (t.when && routeMin.value) tripToLinks(t, Date.parse(t.when) + tripMin() * 60e3);
  toast(editing ? "Trip saved" : `"${t.name}" saved in the Planner`, "ok"); S.modal = null;
}
function remove() { const keep = JSON.parse(JSON.stringify(getTrip(editing.id) || editing)); deleteTrip(editing.id); syncNotify(); tripToLinks(null); S.modal = null; undoToast(`${keep.name} deleted`, () => { restoreTrip(keep); syncNotify(); }); }
function setTarget() { act("charge_limit", { limit: plan.value.target }, `Charge limit ${plan.value.target} %`); }
if (picked) pick(picked);
</script>
<style scoped>
.trip { padding: var(--s3); }
.verdict { display: flex; gap: var(--s3); align-items: flex-start; padding: var(--s3); border-radius: 14px; background: var(--surface2); }
.verdict ion-icon { font-size: 28px; flex: 0 0 auto; margin-top: 2px; }
.verdict.ok ion-icon { color: var(--ok); } .verdict.warn ion-icon { color: var(--warn); } .verdict.bad ion-icon { color: var(--bad); }
.verdict .vt { font-size: 19px; font-weight: 700; letter-spacing: -.01em; }
.verdict .vs { color: var(--muted); font-size: 14px; margin-top: 2px; line-height: 1.35; }
.stats { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s2); margin-top: var(--s3); }
.stat { background: var(--surface2); border-radius: 12px; padding: var(--s2) var(--s3); min-width: 0; }
.stat .k { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); font-weight: 600; }
.stat .v { font-size: 22px; font-weight: 700; letter-spacing: -.01em; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.stat .s { font-size: 12.5px; color: var(--muted); margin-top: 1px; }
.tok { color: var(--ok); } .twarn { color: var(--warn); } .tbad { color: var(--bad); }
.foot { margin-top: var(--s3); text-align: center; } .foot.tt { margin-top: var(--s2); }
.nav2 ion-button { flex: 1 1 0; }
.beta { margin-left: 8px; padding: 2px 7px; border-radius: 999px; background: var(--warn); color: #1a1200; font-size: 10.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
.carsend { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; margin: 0 0 var(--s3); padding: var(--s3); border-radius: var(--r2, 14px); background: var(--surface2); font-size: 14px; line-height: 1.4; }
.carsend.ok b { color: var(--ok); } .carsend.no b { color: var(--warn); } .carsend span { color: var(--muted); }
.leghead { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; margin: var(--s3) var(--s1) var(--s2); font-size: 15px; }
.leghead span { color: var(--muted); font-size: 13px; }
.warnline { color: var(--warn); }
.when-row { --inner-padding-end: var(--s3, 12px); }
.when { display: flex; gap: var(--s2); width: 100%; padding: 6px 0; } .when ion-segment { flex: 1 1 0; }
.opts { display: grid; gap: var(--s2); padding: var(--s3); margin-bottom: var(--s3); }
.opts-head { all: unset; display: flex; align-items: center; gap: 8px; cursor: pointer; } .opts-head ion-icon { color: var(--accent); font-size: 20px; }
.opts-edit { margin-left: auto; color: var(--accent); font-weight: 600; font-size: 14px; }
.og { display: grid; grid-template-columns: auto 1fr; gap: 8px 10px; align-items: center; }
.ol { font-size: 14px; color: var(--muted); white-space: nowrap; }
.os { min-width: 0; }
.ot .chip { cursor: pointer; border: 0; font: inherit; font-size: 13px; } .ot .chip ion-icon { font-size: 15px; }
.acts { display: flex; gap: 8px; margin: var(--s2) 0 var(--s3); }
.act { flex: 1 1 0; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; border: 0; border-radius: 14px; background: var(--surface2); color: var(--text); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.act ion-icon { font-size: 20px; color: var(--accent); } .act .beta { margin: 0; padding: 1px 6px; font-size: 9.5px; } .act:disabled { opacity: .5; }
.lnk { all: unset; color: var(--accent, var(--ion-color-primary)); cursor: pointer; }
.avoid-btns { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.okline { color: var(--ok); }
.sub-item { --padding-start: 56px; font-size: 15px; }
.dt { max-width: 62vw; min-width: 0; background: var(--surface2); color: var(--text); border: 0; border-radius: 10px; height: 36px; padding: 0 var(--s2); font: inherit; }
.spare { width: 160px; } .spare.four, .spare.five { width: 200px; }
.nowrap-l { white-space: nowrap; flex: 0 0 auto; margin-right: 8px; }
.lbl { flex: 0 0 auto; margin-right: var(--s2); }
.chips.mini { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.chips.mini .chip { font-size: 11px; padding: 2px 7px; }
</style>
