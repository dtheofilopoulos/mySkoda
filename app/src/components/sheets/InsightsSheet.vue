<template>
  <div class="sheet">
    <CarPic class="sheet-car" />
    <div v-if="loading" class="skeleton"></div>
    <div v-if="loading" class="skeleton"></div>
    <template v-else-if="o">
      <!-- real range -->
      <div v-if="o.range" class="card hero">
        <div class="eyebrow">Your real range</div>
        <div class="big">{{ num(o.range.typical) }}<small> km</small></div>
        <div class="muted small">on a full battery, driving the way you drive ({{ num(o.range.cons, 1) }} kWh/100 km)</div>
        <div class="chips" style="margin-top:var(--s3)">
          <span v-if="o.range.cold" class="chip off"><ion-icon :icon="snowOutline" class="ci" />At 0 °C {{ num(o.range.cold) }} km</span>
          <span v-if="o.range.mild" class="chip ok"><ion-icon :icon="partlySunnyOutline" class="ci" />At {{ o.temp?.sweet != null ? Math.round(o.temp.sweet) : 20 }} °C {{ num(o.range.mild) }} km</span>
          <span v-if="o.range.hot" class="chip warn"><ion-icon :icon="sunnyOutline" class="ci" />At 32 °C {{ num(o.range.hot) }} km</span>
          <span v-if="o.range.bestTrip && Math.abs(o.range.bestTrip.range - o.range.typical) > o.range.typical * 0.03" class="chip acc">Best trip pace {{ num(o.range.bestTrip.range) }} km</span>
        </div>
        <p v-if="o.official" class="muted small" style="margin:var(--s3) 0 0">That's {{ num(o.official.pct) }} % of the official {{ num(o.official.km) }} km (WLTP){{ o.official.guess ? ", Škoda's figure for your model; change it in Settings" : "" }}. Most drivers get 75–90 %.</p>
      </div>

      <!-- headlines -->
      <ion-list v-if="lines.length" class="inset" lines="full">
        <ion-item v-for="(l, i) in lines" :key="i"><ion-icon slot="start" :icon="bulbOutline" color="warning" /><ion-label class="ion-text-wrap">{{ l }}</ion-label></ion-item>
      </ion-list>

      <!-- Škoda's driving score -->
      <template v-if="score && (score.week || score.month)">
        <div class="h">Driving score <span class="cnt">from Škoda</span></div>
        <div class="card score">
          <div class="sc-top">
            <div v-for="[k, l] in [['week', 'This week'], ['month', 'This month'], ['quarter', 'Quarter']]" :key="k" v-show="score[k]?.main != null" class="sc-big">
              <b>{{ score[k]?.main }}</b><span>{{ l }}</span>
            </div>
          </div>
          <div class="hbars" v-if="score.week || score.month">
            <div v-for="[k, l] in parts" :key="k" v-show="(score.week || score.month)[k] != null" class="hb">
              <span class="k">{{ l }}</span><span class="bar"><i :style="{ width: (score.week || score.month)[k] + '%' }" class="best"></i></span><span class="v">{{ (score.week || score.month)[k] }}</span>
            </div>
          </div>
          <p class="muted small cap">Out of {{ score.max || 100 }}. Škoda scores smooth braking, keeping with the flow, gentle acceleration and battery use{{ score.date ? `; last worked out ${day(score.date)}` : "" }}.</p>
        </div>
      </template>

      <!-- temperature -->
      <template v-if="o.temp">
        <div class="h">Temperature and consumption</div>
        <div class="card">
          <svg :viewBox="`0 0 ${W} ${H}`" class="chart" role="img" :aria-label="`Consumption against outside temperature, ${o.temp.pts.length} days`">
            <g class="grid">
              <line v-for="t in tTicks" :key="'x' + t" :x1="tx(t)" :x2="tx(t)" :y1="P" :y2="H - P2" />
              <line v-for="c in cTicks" :key="'y' + c" :x1="P2" :x2="W - P" :y1="cy(c)" :y2="cy(c)" />
            </g>
            <text v-for="t in tTicks" :key="'xl' + t" :x="tx(t)" :y="H - 6" class="lbl" text-anchor="middle">{{ t }}°</text>
            <text v-for="c in cTicks" :key="'yl' + c" :x="P2 - 6" :y="cy(c) + 4" class="lbl" text-anchor="end">{{ c }}</text>
            <circle v-for="p in o.temp.pts" :key="p.date" :cx="tx(p.x)" :cy="cy(p.y)" :r="2.5 + Math.min(4, p.km / 25)" class="dot" />
            <path :d="curve" class="fitline" />
            <g v-if="o.temp.sweet != null"><line :x1="tx(o.temp.sweet)" :x2="tx(o.temp.sweet)" :y1="P" :y2="H - P2" class="sweet" /><text :x="tx(o.temp.sweet)" :y="P + 10" class="lbl ok" text-anchor="middle">best</text></g>
          </svg>
          <p class="muted small cap">Each dot is a day you drove ({{ o.temp.pts.length }} days, bigger = more km), against that day's average temperature where the car is. kWh/100 km up, °C across.
            <template v-if="o.temp.per10 > 0"> 10 °C colder than {{ Math.round(o.temp.ref) }} °C adds about {{ num(o.temp.per10, 1) }} kWh/100 km.</template></p>
        </div>
      </template>

      <!-- speed -->
      <template v-if="o.speed">
        <div class="h">Speed sweet spot</div>
        <div class="card">
          <div class="hbars">
            <div v-for="b in o.speed.buckets" :key="b.label" class="hb">
              <span class="k">{{ b.label }}</span>
              <span class="bar"><i :style="{ width: (100 * (b.cons || 0)) / maxSpeedCons + '%' }" :class="{ best: b === o.speed.best }"></i></span>
              <span class="v">{{ b.cons ? num(b.cons, 1) : "–" }}</span>
            </div>
          </div>
          <p class="muted small cap">Average speed of a trip (km/h) against its consumption (kWh/100 km).<template v-if="o.speed.best"> You're most efficient at {{ o.speed.best.label }} km/h.</template></p>
        </div>
      </template>

      <!-- when -->
      <template v-if="o.when">
        <div class="h">When you drive</div>
        <div class="card">
          <div class="heat">
            <span></span><span v-for="b in blocks" :key="b" class="hl">{{ b }}</span>
            <template v-for="(row, d) in o.when.grid" :key="d">
              <span class="dl">{{ wd[d] }}</span>
              <i v-for="(v, h) in row" :key="h" :style="{ opacity: v ? 0.18 + (0.82 * v) / o.when.max : 0.06 }" :title="`${wd[d]} ${blocks[h]}: ${num(v)} km`"></i>
            </template>
          </div>
          <div class="chips" style="margin-top:var(--s3)">
            <span class="chip acc">Busiest: {{ wdLong[o.when.busiestDay] }}</span>
            <span class="chip off">Peak {{ hourTxt(o.when.peakHour) }}</span>
            <span class="chip off">Weekend {{ num(o.when.weekendPct) }} %</span>
            <span class="chip off">Rush hour {{ num(o.when.rushPct) }} %</span>
            <span v-if="o.when.nightPct >= 1" class="chip off">Night {{ num(o.when.nightPct) }} %</span>
          </div>
          <p class="muted small cap">Kilometres by day and time of day, from {{ o.when.n }} trips.</p>
        </div>
      </template>

      <!-- places -->
      <template v-if="o.routes?.length || o.places?.length">
        <div class="h">Your routes</div>
        <ion-list class="inset" lines="full">
          <ion-item v-for="(r, i) in o.routes" :key="'r' + i">
            <ion-icon slot="start" :icon="i === 0 ? homeOutline : swapHorizontalOutline" />
            <ion-label class="ion-text-wrap">{{ r.a }} ↔ {{ r.b }}<span class="sub">{{ r.n }} trips · {{ num(r.avgKm, 1) }} km{{ r.minutes ? ` · ${num(r.minutes)} min` : "" }}{{ r.cons ? ` · ${num(r.cons, 1)} kWh/100` : "" }}</span><span v-if="r.best" class="sub ok">Best run {{ num(r.best.electric, 1) }} kWh/100 on {{ day(r.best.start || r.best.date) }}</span></ion-label>
            <span v-if="i === 0" slot="end" class="chip acc">Most driven</span>
          </ion-item>
          <ion-item v-for="p in o.places.filter((p) => !o.routes?.some((r) => r.a === p.name || r.b === p.name)).slice(0, 3)" :key="'p' + p.name">
            <ion-icon slot="start" :icon="locationOutline" /><ion-label class="ion-text-wrap">{{ p.name }}</ion-label><span slot="end" class="val">{{ p.n }}×</span>
          </ion-item>
        </ion-list>
      </template>

      <!-- trips -->
      <template v-if="o.shape || o.streak">
        <div class="h">Your trips</div>
        <div class="stats">
          <div v-if="o.shape" class="stat"><b>{{ num(o.shape.medianKm, 1) }}<small>km</small></b><span>typical trip</span></div>
          <div v-if="o.streak" class="stat"><b>{{ o.streak.best }}<small>days</small></b><span>longest streak</span></div>
          <div v-if="o.streak" class="stat"><b>{{ num(o.streak.pct) }}<small>%</small></b><span>of days driven</span></div>
        </div>
        <ion-list class="inset" lines="full" style="margin-top:var(--s3)">
          <ion-item v-if="o.shape?.shortPct != null"><ion-icon slot="start" :icon="footstepsOutline" /><ion-label class="ion-text-wrap">Short trips (under 5 km)<span v-if="o.shape.shortPenalty > 0" class="sub">Use {{ num(o.shape.shortPenalty) }} % more per km: warming up the cabin and battery</span></ion-label><span slot="end" class="val">{{ num(o.shape.shortPct) }} %</span></ion-item>
          <ion-item v-if="o.shape?.bestTrip"><ion-icon slot="start" :icon="leafOutline" /><ion-label class="ion-text-wrap">Most efficient trip<span class="sub">{{ tripLine(o.shape.bestTrip) }}</span></ion-label><span slot="end" class="val ok">{{ num(o.shape.bestTrip.electric, 1) }}<small class="u"> kWh/100</small></span></ion-item>
          <ion-item v-if="o.shape?.longest"><ion-icon slot="start" :icon="navigateOutline" /><ion-label class="ion-text-wrap">Longest trip<span class="sub">{{ tripLine(o.shape.longest) }}</span></ion-label><span slot="end" class="val">{{ num(o.shape.longest.km) }} km</span></ion-item>
          <ion-item v-if="o.shape?.batteryUsed"><ion-icon slot="start" :icon="batteryHalfOutline" /><ion-label>Battery per 100 km</ion-label><span slot="end" class="val">{{ num(o.shape.batteryUsed) }} %</span></ion-item>
          <ion-item v-if="o.rush"><ion-icon slot="start" :icon="timeOutline" /><ion-label class="ion-text-wrap">Rush hour<span class="sub">{{ num(o.rush.vr) }} km/h at 7–10 and 16–20, {{ num(o.rush.vc) }} km/h other times</span></ion-label><span slot="end" class="val warn">{{ num(o.rush.lostPerWeek) }} min/week</span></ion-item>
          <ion-item v-if="o.streak?.bestRest >= 2"><ion-icon slot="start" :icon="bedOutline" /><ion-label>Longest the car stayed parked</ion-label><span slot="end" class="val">{{ o.streak.bestRest }} days</span></ion-item>
        </ion-list>
      </template>

      <!-- charging speed by battery % -->
      <template v-if="o.speed2">
        <div class="h">Charging speed by battery %</div>
        <div class="card">
          <div v-for="[k, l] in [['dc', 'Fast (DC)'], ['ac', 'Home and AC']]" :key="k" v-show="o.speed2[k].some((b) => b.kw)">
            <h3>{{ l }}</h3>
            <div class="bars short">
              <div v-for="b in o.speed2[k]" :key="b.lo" class="b"><i :class="{ eff: k === 'dc' }" :style="{ height: b.kw ? (100 * b.kw) / Math.max(...o.speed2[k].map((x) => x.kw || 0)) + '%' : '0' }"></i><span>{{ b.kw ? num(b.kw, b.kw < 20 ? 1 : 0) + " kW" : "–" }}<br />{{ b.lo }}–{{ b.lo + 20 }}</span></div>
            </div>
          </div>
          <p class="muted small cap">{{ o.speed2.slowFrom != null ? `Fast charging slows down above about ${o.speed2.slowFrom} % (to ${num(o.speed2.slowKw)} kW). On a trip, it's usually quicker to stop there and charge again later.` : "Average power at each battery level, from your charges." }}</p>
        </div>
      </template>

      <template v-if="o.byType && (o.byType.ac.n || o.byType.dc.n)">
        <div class="h">Home and fast charging</div>
        <div class="stats two">
          <div class="stat"><b>{{ o.byType.ac.perKwh != null ? money(o.byType.ac.perKwh) : "–" }}</b><span>per kWh · AC, {{ num(o.byType.ac.kwh) }} kWh</span></div>
          <div class="stat"><b>{{ o.byType.dc.perKwh != null ? money(o.byType.dc.perKwh) : "–" }}</b><span>per kWh · DC, {{ num(o.byType.dc.kwh) }} kWh</span></div>
        </div>
        <p class="muted small cap">AC is mostly home or destination charging. {{ o.byType.ac.eur != null && o.byType.dc.eur != null ? `You spent ${money(o.byType.ac.eur)} on AC and ${money(o.byType.dc.eur)} on fast charging this year.` : "" }}
          <template v-if="o.losses"> About {{ o.losses.ac ? num(100 - o.losses.ac * 100) + " % of AC" : "" }}{{ o.losses.ac && o.losses.dc ? " and " : "" }}{{ o.losses.dc ? num(100 - o.losses.dc * 100) + " % of DC" : "" }} energy is lost on the way into the battery.</template></p>
      </template>

      <!-- personal records -->
      <template v-if="o.records">
        <div class="h">Personal records</div>
        <ion-list class="inset" lines="full">
          <ion-item v-if="o.records.bestDay?.km"><ion-icon slot="start" :icon="trophyOutline" /><ion-label>Most km in a day<span class="sub">{{ day(o.records.bestDay.date) }}</span></ion-label><span slot="end" class="val">{{ num(o.records.bestDay.km) }} km</span></ion-item>
          <ion-item v-if="o.records.longestDay"><ion-icon slot="start" :icon="timeOutline" /><ion-label>Longest day at the wheel<span class="sub">{{ day(o.records.longestDay.date) }}</span></ion-label><span slot="end" class="val">{{ minutesTxt(o.records.longestDay.minutes) }}</span></ion-item>
          <ion-item v-if="o.records.mostTrips"><ion-icon slot="start" :icon="repeatOutline" /><ion-label>Most trips in a day<span class="sub">{{ day(o.records.mostTrips.date) }}</span></ion-label><span slot="end" class="val">{{ o.records.mostTrips.trips }}</span></ion-item>
          <ion-item v-if="o.records.bestMonth"><ion-icon slot="start" :icon="leafOutline" /><ion-label>Most efficient month<span class="sub">{{ monthTxt(o.records.bestMonth.key) }} · {{ num(o.records.bestMonth.km) }} km</span></ion-label><span slot="end" class="val ok">{{ num(o.records.bestMonth.cons, 1) }} kWh/100</span></ion-item>
        </ion-list>
      </template>

      <!-- charging -->
      <template v-if="o.charging">
        <div class="h">How you charge</div>
        <div v-if="o.charging.nStart >= 2" class="card">
          <h3>Battery when you plug in</h3>
          <div class="bars short">
            <div v-for="b in o.charging.histo" :key="b.lo" class="b"><i :style="{ height: (100 * b.n) / maxHisto + '%' }"></i><span>{{ b.lo }}–{{ b.lo + 20 }}</span></div>
          </div>
          <p class="muted small cap">Average {{ num(o.charging.avgStart) }} % in, {{ o.charging.avgEnd != null ? num(o.charging.avgEnd) + " % out" : "" }}. A battery is happiest between about 20 and 80 %.</p>
        </div>
        <ion-list class="inset" lines="full">
          <ion-item v-if="o.charging.gap"><ion-icon slot="start" :icon="calendarOutline" /><ion-label>You charge every</ion-label><span slot="end" class="val">{{ o.charging.gap < 1.5 ? "day" : num(o.charging.gap, 1) + " days" }}</span></ion-item>
          <ion-item v-if="o.charging.perSession"><ion-icon slot="start" :icon="flashOutline" /><ion-label>Typical session</ion-label><span slot="end" class="val">{{ num(o.charging.perSession, 1) }} kWh</span></ion-item>
          <ion-item v-if="o.charging.dcPct != null"><ion-icon slot="start" :icon="rocketOutline" /><ion-label>Fast charging (DC)</ion-label><span slot="end" class="val">{{ num(o.charging.dcPct) }} % of kWh</span></ion-item>
          <ion-item v-if="o.charging.nightPct != null"><ion-icon slot="start" :icon="moonOutline" /><ion-label>Plugged in at night</ion-label><span slot="end" class="val">{{ num(o.charging.nightPct) }} %</span></ion-item>
          <ion-item v-if="o.charging.cycles"><ion-icon slot="start" :icon="syncOutline" /><ion-label class="ion-text-wrap">Full battery cycles<span class="sub">kWh charged ÷ battery size, this year. Batteries like this are built for well over 1,000</span></ion-label><span slot="end" class="val">{{ num(o.charging.cycles, 1) }}</span></ion-item>
          <ion-item v-if="o.charging.cheapest && o.charging.dearest && o.charging.cheapest !== o.charging.dearest"><ion-icon slot="start" :icon="cashOutline" /><ion-label class="ion-text-wrap">Cheapest and dearest kWh<span class="sub">{{ day(o.charging.cheapest.x.start) }} and {{ day(o.charging.dearest.x.start) }}</span></ion-label>
            <span slot="end" class="val">{{ money(o.charging.cheapest.c / o.charging.cheapest.x.kwh) }} – {{ money(o.charging.dearest.c / o.charging.dearest.x.kwh) }}</span></ion-item>
          <ion-item v-if="o.drain"><ion-icon slot="start" :icon="hourglassOutline" /><ion-label class="ion-text-wrap">Parked drain<span class="sub">Measured {{ o.drain.n }} times while the car stood still</span></ion-label><span slot="end" class="val">{{ o.drain.perDay < 0.1 ? "under 0.1" : num(o.drain.perDay, 1) }} %/day{{ o.drain.eurMonth >= 0.05 ? ` · ${money(o.drain.eurMonth)}/month` : "" }}</span></ion-item>
        </ion-list>
      </template>

      <!-- pace -->
      <template v-if="o.pace">
        <div class="h">Your pace</div>
        <ion-list class="inset" lines="full">
          <ion-item><ion-icon slot="start" :icon="speedometerOutline" /><ion-label>Per year at this rate</ion-label><span slot="end" class="val">{{ num(Math.round(o.pace.perYear / 100) * 100) }} km</span></ion-item>
          <ion-item v-if="o.pace.next && o.pace.nextIn != null"><ion-icon slot="start" :icon="flagOutline" /><ion-label class="ion-text-wrap">{{ num(o.pace.next) }} km on the odometer<span class="sub">{{ num(o.pace.next - o.pace.odo) }} km to go</span></ion-label><span slot="end" class="val">{{ inDays(o.pace.nextIn) }}</span></ion-item>
          <ion-item v-if="o.pace.service"><ion-icon slot="start" :icon="constructOutline" /><ion-label class="ion-text-wrap">Next service<span class="sub">{{ o.pace.service.first === "km" ? `The ${num(o.pace.service.km)} km come first` : "The date comes first" }}</span></ion-label>
            <span slot="end" class="val">{{ inDays(o.pace.service.first === "km" ? o.pace.service.viaKm : o.pace.service.days) }}</span></ion-item>
        </ion-list>
      </template>

      <!-- next month -->
      <template v-if="o.forecast">
        <div class="h">{{ o.forecast.month }}, expected</div>
        <div class="stats">
          <div class="stat"><b>{{ num(o.forecast.km) }}<small>km</small></b><span>like recent months</span></div>
          <div class="stat"><b>{{ num(o.forecast.cons, 1) }}</b><span>kWh/100 km{{ o.forecast.temp != null ? ` at ~${num(o.forecast.temp)} °C` : "" }}</span></div>
          <div class="stat"><b>{{ o.forecast.eur != null ? money(o.forecast.eur) : num(o.forecast.kwh) + " kWh" }}</b><span>{{ o.forecast.eur != null ? `${num(o.forecast.kwh)} kWh` : "energy" }}</span></div>
        </div>
      </template>

      <!-- since new -->
      <template v-if="o.lifetime">
        <div class="h">Since new</div>
        <div class="stats">
          <div class="stat"><b>{{ num(o.lifetime.km) }}<small>km</small></b><span>on the odometer</span></div>
          <div class="stat"><b>{{ o.lifetime.eur != null ? money(o.lifetime.eur) : num(o.lifetime.kwh) + " kWh" }}</b><span>energy, about</span></div>
          <div class="stat"><b>{{ o.lifetime.petrol != null && o.lifetime.eur != null ? money(Math.max(0, o.lifetime.petrol - o.lifetime.eur)) : o.lifetime.co2 != null ? num(o.lifetime.co2) + " kg" : "–" }}</b><span>{{ o.lifetime.petrol != null && o.lifetime.eur != null ? "saved vs " + fuelType() : "CO₂ saved" }}</span></div>
        </div>
      </template>

      <!-- money and planet -->
      <template v-if="o.money">
        <div class="h">Money and planet, last 12 months</div>
        <div class="stats">
          <div class="stat"><b>{{ o.money.kmPerEuro ? num(o.money.kmPerEuro) : "–" }}<small>km</small></b><span>per € of energy</span></div>
          <div class="stat"><b>{{ o.money.petrolKmPerEuro ? num(o.money.petrolKmPerEuro, 1) : "–" }}<small>km</small></b><span>per € of {{ fuelType() }}</span></div>
          <div class="stat"><b>{{ o.money.co2 != null ? num(o.money.co2) : "–" }}<small>kg</small></b><span>CO₂ saved</span></div>
        </div>
        <div class="fun">
          <div><span class="ic-badge"><ion-icon :icon="earthOutline" /></span><span><b>{{ num(o.money.earth, 1) }} %</b> of the way around the Earth</span></div>
          <div v-if="o.money.litres"><span class="ic-badge"><ion-icon :icon="waterOutline" /></span><span><b>{{ num(o.money.litres) }} litres</b> of {{ fuelType() }} never burned</span></div>
          <div v-if="o.money.trees"><span class="ic-badge"><ion-icon :icon="leafOutline" /></span><span>the CO₂ of <b>{{ num(o.money.trees, o.money.trees < 10 ? 1 : 0) }} trees</b> for a year</span></div>
          <div v-if="o.money.phones"><span class="ic-badge"><ion-icon :icon="phonePortraitOutline" /></span><span>enough energy for <b>{{ num(Math.round(o.money.phones / 100) * 100) }} phone charges</b></span></div>
          <div v-if="o.money.kettles"><span class="ic-badge"><ion-icon :icon="cafeOutline" /></span><span>or <b>{{ num(Math.round(o.money.kettles / 10) * 10) }} kettles</b> of tea</span></div>
        </div>
      </template>

      <!-- achievements live on their own screen -->
      <button class="card achv" @click="S.modal = 'medals'">
        <span class="lv"><b>{{ A.m?.level ?? "–" }}</b><small>level</small></span>
        <span class="grow"><b>Badges</b><span class="muted small">{{ A.m ? `${A.m.count} of ${A.m.total} badges · ${A.m.title}` : "Bronze, silver, gold and platinum badges" }}</span></span>
        <span class="muted">›</span>
      </button>
      <p class="muted small cap" style="margin-top:var(--s4)">
        Worked out on your phone from {{ o.extras ? "Škoda's trips and charging history for the last 12 months, the app's own logs" : "the app's own charging, parking and odometer logs" }} and past weather from Open-Meteo.
        <template v-if="!o.extras"> Sign in with your Škoda ID in Settings for trips, routes, speeds and temperatures.</template>
        Battery {{ o.cap ? num(o.cap) + " kWh usable" : "size unknown: set it in Settings" }}.
      </p>
    </template>
  </div>
</template>

<script setup>
import CarPic from "../CarPic.vue";
import { fuelType } from "../../lib/fuel.js";
import { computed, ref, onMounted } from "vue";
import { IonList, IonItem, IonLabel, IonIcon } from "@ionic/vue";
import { bulbOutline, homeOutline, swapHorizontalOutline, locationOutline, footstepsOutline, leafOutline, navigateOutline, batteryHalfOutline, bedOutline,
  calendarOutline, flashOutline, rocketOutline, moonOutline, syncOutline, cashOutline, hourglassOutline, speedometerOutline, flagOutline, constructOutline, timeOutline, trophyOutline, repeatOutline, snowOutline, partlySunnyOutline, sunnyOutline, earthOutline, waterOutline, phonePortraitOutline, cafeOutline } from "ionicons/icons";
import { S, money, api, settings, X } from "../../lib/store.js";
import { num, day, minutes as minutesTxt } from "../../lib/format.js";
import { A } from "../../lib/achieveRun.js";
import { loadAll, flatten, pastTemps, compute, headlines } from "../../lib/insights.js";

const loading = ref(true), o = ref(null), score = ref(null);
const parts = [["braking", "Braking"], ["flow", "With the flow"], ["acceleration", "Acceleration"], ["energy", "Battery use"]];
const monthTxt = (k) => new Date(k + "-15").toLocaleDateString(undefined, { month: "long", year: "numeric" });
if (X() && api) api.req(`/api/vehicles/${settings.vin}/driving-score`).then((r) => { score.value = r; localStorage.setItem("myskoda.score." + settings.vin, JSON.stringify({ v: r, at: Date.now() })); }).catch(() => {});
onMounted(async () => {
  try {
    const all = await loadAll();
    const { days } = flatten(all.months);
    const pos = S.data?.position;
    const temps = days.length ? await pastTemps(pos?.lat, pos?.lon, days[0].date) : {};
    o.value = { ...compute({ months: all.months, history: all.history, temps }), extras: all.extras };
  } finally { loading.value = false; }
});
const lines = computed(() => (o.value ? headlines(o.value) : []));

// temperature chart
const W = 340, H = 200, P = 10, P2 = 30;
const tr = computed(() => { const t = o.value?.temp; return t ? { x0: Math.floor(t.min / 5) * 5, x1: Math.ceil(t.max / 5) * 5 || 5, y0: Math.floor(t.yMin / 5) * 5, y1: Math.ceil(t.yMax / 5) * 5 } : null; });
const tx = (x) => P2 + ((x - tr.value.x0) / Math.max(1, tr.value.x1 - tr.value.x0)) * (W - P - P2);
const cy = (y) => H - P2 - ((y - tr.value.y0) / Math.max(1, tr.value.y1 - tr.value.y0)) * (H - P - P2);
const tTicks = computed(() => { const r = tr.value, out = []; if (!r) return out; const step = r.x1 - r.x0 > 25 ? 10 : 5; for (let t = r.x0; t <= r.x1; t += step) out.push(t); return out; });
const cTicks = computed(() => { const r = tr.value, out = []; if (!r) return out; for (let c = r.y0; c <= r.y1; c += 5) out.push(c); return out; });
const curve = computed(() => {
  const t = o.value?.temp; if (!t) return "";
  const m = t.model, pts = [];
  for (let i = 0; i <= 40; i++) { const x = t.min + ((t.max - t.min) * i) / 40, y = m[0] + m[1] * x + m[2] * x * x; pts.push(`${i ? "L" : "M"}${tx(x).toFixed(1)},${cy(Math.max(tr.value.y0, Math.min(tr.value.y1, y))).toFixed(1)}`); }
  return pts.join("");
});

const maxSpeedCons = computed(() => Math.max(1, ...(o.value?.speed?.buckets || []).map((b) => b.cons || 0)));
const maxHisto = computed(() => Math.max(1, ...(o.value?.charging?.histo || []).map((b) => b.n)));
const wd = ["M", "T", "W", "T", "F", "S", "S"];
const wdLong = [...Array(7).keys()].map((i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "long" }));
const blocks = ["0", "3", "6", "9", "12", "15", "18", "21"];
const hourTxt = (h) => new Date(2024, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });
const inDays = (d) => (d == null ? "–" : d <= 0 ? "now" : d < 45 ? `in ${d} days` : new Date(Date.now() + d * 864e5).toLocaleDateString(undefined, { month: "short", year: "numeric" }));
const tripLine = (t) => [t.start ? day(t.start) : t.date, [t.from, t.to].filter(Boolean).join(" → "), t.km ? num(t.km, 1) + " km" : null].filter(Boolean).join(" · ");
</script>

<style scoped>
.hero { text-align: center; padding: var(--s5) var(--s4); }
.eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.big { font-size: 56px; font-weight: 700; letter-spacing: -.03em; line-height: 1.05; margin: var(--s1) 0; background: var(--grad); -webkit-background-clip: text; background-clip: text; color: transparent; }
.big small { font-size: 22px; }
.hero .chips { justify-content: center; }
.card h3 { margin: 0 0 var(--s2); font-size: 15px; }
.cap { margin: var(--s2) 0 0; }
.chart { width: 100%; height: auto; display: block; }
.chart .grid line { stroke: var(--border); stroke-width: 1; }
.chart .lbl { font-size: 10px; fill: var(--muted); }
.chart .lbl.ok { fill: var(--ok); font-weight: 700; }
.chart .dot { fill: var(--accent); fill-opacity: .55; }
.chart .fitline { fill: none; stroke: var(--warn); stroke-width: 2.5; stroke-linecap: round; }
.chart .sweet { stroke: var(--ok); stroke-dasharray: 3 3; }
.hbars { display: grid; gap: 6px; }
.hb { display: grid; grid-template-columns: 58px 1fr 40px; align-items: center; gap: var(--s2); font-size: 13px; }
.score .hb { grid-template-columns: 100px 1fr 32px; }
.hb .k { color: var(--muted); font-variant-numeric: tabular-nums; }
.hb .v { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
.hb .bar { height: 14px; background: var(--surface2); border-radius: 7px; overflow: hidden; }
.hb .bar i { display: block; height: 100%; border-radius: 7px; background: linear-gradient(90deg, var(--accent), var(--warn)); }
.hb .bar i.best { background: var(--grad-ok); }
.heat { display: grid; grid-template-columns: 18px repeat(8, 1fr); gap: 3px; }
.heat i { aspect-ratio: 1.6; border-radius: 4px; background: var(--accent); }
.heat .hl, .heat .dl { font-size: 10px; color: var(--muted); text-align: center; }
.heat .dl { align-self: center; }
.bars.short { height: 90px; }
.bars.short .b span { font-size: 10px; }
.fun { display: grid; gap: var(--s2); margin-top: var(--s3); padding: var(--s3) var(--s4); border-radius: var(--r); background: var(--surface); box-shadow: var(--shadow); font-size: 14px; }
.fun > div { display: flex; align-items: center; gap: var(--s3); }
.ci { vertical-align: -2px; margin-right: 4px; }
.u { font-size: 11px; font-weight: 500; color: var(--muted); }
.achv { display: flex; align-items: center; gap: var(--s3); width: 100%; text-align: left; border: 0; color: inherit; font: inherit; cursor: pointer; margin-top: var(--s4); }
.achv .lv { width: 52px; height: 52px; border-radius: 16px; background: var(--grad); color: #fff; display: grid; place-content: center; text-align: center; flex: none; }
.achv .lv b { font-size: 22px; line-height: 1; } .achv .lv small { font-size: 9px; text-transform: uppercase; opacity: .85; }
.achv .grow { flex: 1; display: grid; gap: 2px; }
.stats.two { grid-template-columns: 1fr 1fr; }
.score { display: grid; gap: var(--s3); }
.sc-top { display: flex; gap: var(--s4); justify-content: center; }
.sc-big { display: grid; justify-items: center; }
.sc-big b { font-size: 40px; font-weight: 700; background: var(--grad); -webkit-background-clip: text; background-clip: text; color: transparent; line-height: 1.1; }
.sc-big span { font-size: 12px; color: var(--muted); }
.sub.ok { color: var(--ok); }
.val.warn { color: var(--warn); }
.bars.short .b span { line-height: 1.2; text-align: center; height: auto; }
.cnt { margin-left: var(--s2); text-transform: none; letter-spacing: 0; color: var(--ok); }
</style>
