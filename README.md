<p align="center"><img src="docs/icon.svg" width="96" alt=""></p>

<h1 align="center">mySkoda</h1>

<p align="center"><b>mySkoda EV App (web version of MyŠkoda)</b><br>
A self-hosted companion app for the Škoda Elroq and other connected Škodas.<br>
It works in any browser and can be installed on a phone's home screen.<br>
Built with Ionic 8 and Vue, so it looks and feels like a native iPhone app.</p>

<p align="center">
<img alt="Version" src="https://img.shields.io/badge/version-2.3.0-4d8dff">
<img alt="Licence" src="https://img.shields.io/badge/licence-MIT-34d6a0">
<img alt="App on GitHub Pages" src="https://img.shields.io/badge/app-GitHub%20Pages-1a2d5c">
<img alt="Bridge on Cloudflare Workers" src="https://img.shields.io/badge/bridge-Cloudflare%20Workers-1a2d5c">
</p>

<p align="center"><img alt="Works with Škoda Connect" src="https://img.shields.io/badge/works%20with-%C5%A0koda%20Connect-34d6a0"></p>

<p align="center"><a href="https://dtheofilopoulos.github.io/mySkoda/">Open the app</a> · <a href="#setup">Set it up</a> · <a href="CHANGELOG.md">What's new</a></p>

<p align="center"><img src="screenshots/hero.png" alt="mySkoda on iPhone: charging, home dashboard and trips"></p>

## Features

- **Home dashboard**: what the car is doing (parked/standby, charging, driving, offline…), battery and range in health colours with the charge limit marked, and what the charger is doing (power, and when it reaches your limit). A single check line flags anything open, unlocked, a warning light or service due, and opens the full car details. Switches for lock/unlock (with your S-PIN), climate and charging. One "now" card shows the single most useful thing (Ready to leave?, your next saved trip, frost before a departure, your monthly story, an anniversary). **One-tap scenes**: Winter start, Cool down, Road trip, Overnight (which charges for a saved trip leaving by tomorrow evening when it needs more than 80 %, then goes back to 80 %). Tiles for planning a trip, the charging plan, your week, reports, achievements and insights, and where the car is parked. Also honk & flash, wake, and **read the status aloud**
- **Climate**: the cabin temperature on a ring (tap − or +, or drag round it) with the window heating in its gap and one big Start button; the forecast at the car for your next departure, with a hint to warm or cool the cabin (and to put climate on the timer); start or stop climate at a set temperature (16–30 °C), seat heating, start-on-unlock and run-on-battery switches, camping mode (keeps the cabin comfortable while parked), window heating, ventilation and auxiliary heating where the car has them, outside temperature, and **climate timers you can edit**
- **Charging**, in four sections:
  - *Now*: a **live charging view** while it charges (power and % for the session, and a countdown to your limit), charge level and range, charging power and time to full, start or stop charging, charge limit (50–100 %), when to charge, battery care, AC current (5–32 A), cable release, and charging insights (kWh and cost added this session, average and peak power, kWh, time and cost to your limit, range at the limit). **Plan a trip**: search a destination (or type the km), and see the charge you'll need with a spare margin, whether you need a charging stop, and when to plug in; one tap sets the limit. Save trips with a date or as favourites: they're listed in Trips › Planned with whether the car is ready, and an upcoming one shows on the dashboard. **Full charge for the next trip**: 100 % until you leave, then back to your usual limit
  - *Timers*: departure timers that charge the battery and warm or cool the cabin by the time you leave (repeating or one-off), plus the minimum charge level
  - *Locations*: charging rules per saved place: charge-to level, charge-right-away level, current, cable release and cheaper-rate hours, with one tap to use your night hours from Settings
  - *History*: charging sessions for the last 3, 6 or 12 months, with kWh per month split into AC and DC, average power and cost per session (with your night rate when you have one), a PDF export, and **battery health**: the battery's usable capacity estimated from your own charges
- **Location**: the map edge to edge with "Where to?" (type a place, get its plan) and quick chips on top and the car at the bottom (Honk, Flash, walk there, share); where the car is parked on Google Maps, how far away it is, and walking directions in Google Maps or Apple Maps; a **parking note** with an optional photo (level, spot), kept on your phone and marked old once the car moves; **chargers nearby**, in Greece from the national registry with live free points and prices per kWh (PPC blue, EKO Charge&Go and every other network), elsewhere from OpenStreetMap; **favourite chargers**; a **reach map** of how far you can go on today's battery; a **parking reminder** before your ticket runs out; and **share the parked spot** with your note and photo
- **Planner** (the last tab): "Where to?" typed right on the page (pick a place and its plan opens straight away), and your saved trips with whether the car is ready; your driven trips sit next to them. **Plan a trip** answers first whether you can just go, charge first or must stop on the way, then:
  - **Trip options at the top**: spare, the charge at stops, climate, people, luggage, roof box, avoid tolls (the whole plan on the toll-free road, and the maps apps told to avoid them), pit stops only, shown as what's set. A new plan leaves now; tap Later for another time.
  - **Charging stops for the whole trip**, leg after leg: only on your side of the road and right at it (motorway service areas, ΣΕΑ, first), at your charging networks (PPC blue, InCharge, EKO Charge&Go…), avoiding chargers that are usually busy when you'd get there. You pull in with at least your minimum (20 % to start) and charge to at least 80 % (or 90 or 100 %), more where the next stretch needs it; a stop the battery doesn't need is left out.
  - **Every variable of the road**: the hills (climbing costs, a descent gives some back), the speed of each stretch, the weather and wind where you'd pass, what the heating or air conditioning draws at your cabin temperature (less with a heat pump, or nothing with climate off for the trip), the people and luggage on board and a roof box or bikes.
  - **Motorway tolls** in Greece, station by station, at the operators' prices for the day you travel (next year's from 1 January), with your e-pass and its discounts (set once in Settings); and the same trip **avoiding tolls**, with what it really saves.
  - **The best time to leave**: the usual traffic (rush hours, Friday exodus, Sunday return, holiday weekends) and the weather, weighed together.
  - **The trip on a map** (Google Maps, or the plan map with every stop and toll station), the cost of charging at each stop's own price, and a **trip plan as PDF**.
  - **Off you go**: Apple Maps or Google Maps with every stop (or with tolls avoided). *Beta*: **send it to the car's own navigation**, or save the stops as **favourite places in the car**.
  - Saved trips can **charge themselves** the evening before, go to your calendar, and show on **family links** with the stops and when you'll arrive. **On the way**, the dashboard shows the next stop and the charge you'd get there with, and can **say it through the car** (CarPlay or Bluetooth).
  - *Driven*: distance, driving time, consumption and estimated cost per week or month, a daily chart, and every trip (route, distance, time, consumption, battery used). Each trip has an **eco score with a tip** and its cost, which you can **split**. Tag trips as business or private and export a **logbook** as PDF
- **Reports**: each month's km, kWh, cost, consumption and cost per 100 km, what a petrol car would have cost and the CO₂ saved; this month against last month and last year, a **monthly energy budget**, a **home charging statement** (PDF), a **monthly story** to swipe and share, and a **year in review**
- **Insights**: your real range (and how it changes with the cold and the heat), consumption against outside temperature, your speed sweet spot, when and where you drive, trip and charging habits, parked battery drain, your yearly pace and service forecast, charging speed by battery %, home vs fast charging and charging losses, rush hour, personal records, next month's forecast, totals since new, Škoda's driving score, and savings and CO₂ in everyday terms
- **Badges**: 28 badges in bronze, silver, gold and platinum, levels, the badges you're closest to, a weekly challenge, your own goals (which move up by themselves once reached), celebrations and personal bests; share any badge as a picture
- **Ready to leave?**: in the 3 hours before a departure timer, one card on the dashboard checks lock, charge, cable, climate and doors, with the weather when you set off
- **Notifications** (opt-in in Settings): charging finished, stopped early, started or slow; plug in tonight; battery low or too low to get home; left unlocked, unlocked at night, left open; car moving at night or in Away mode; storm or hail; cabin ready; service, API key and documents expiring; a Sunday summary
- **Charge limit by weekday**, run by the bridge even with the app closed
- **Car documents** (insurance, registration, inspection) with photos and expiry reminders, and a **maintenance log** with reminders by date or km
- **Sync your devices** (end-to-end encrypted), **read-only links** for family, a **Home Assistant** setup, a **calendar feed**, and **more than one car**
- **Privacy mode** for screenshots, and a **count of unseen notifications on the app icon**
- **Back up and restore** your logs, notes and settings as one file (the API key isn't included)
- **Night rate**: an optional cheaper home price and hours, used for every cost in the app
- **Škoda Club**: your points, badges, challenges and rewards, and the daily check-in (beta)
- **Find anything**: the magnifier at the top searches every section, sheet and setting by the words you'd use ("epass", "logbook", "guests") and opens it, with a way back
- **Check it's you**: while the car is parked and locked, commands that use its battery (climate, window heating, horn and lights, waking it) run Face ID first, straight from your tap; unlocking always does. Unlocking, locking and auxiliary heating still need your S-PIN, or, if you choose, **Face ID instead of the S-PIN** (kept only encrypted on your iPhone, opened by Face ID)
- **Škoda account**: who can use the car (main user and guests, and remove a guest), the favourite places in the car's navigation, and your car's owner's manual
- **Made for everyone**: every screen passes an automatic accessibility check (axe) in both themes. Icons are silent to VoiceOver where the words say it already, and buttons are named by what they show. Colours meet the contrast for text in the light theme and the dark one.
- **A back button wherever you jumped from**: a sheet opened from another returns to it as you left it; a jump to another section (the battery to Charging, a card to the Planner) returns to where you were
- **Service**: inspection and oil service due dates, warning lights, your service partner (call or get directions), software update status, the car's equipment and your Škoda Club points

The bar at the top has **About** (ⓘ, on the left; a red dot on it means an update is available: the app and bridge versions, how your data is handled, links to report a problem), and **Find** and **Settings** on the right. Pull down on any page to refresh.

Every value shows when the car last reported it, so you can tell fresh data from stale data. The app opens instantly on the last-known status and still works offline.

<p align="center">
  <img src="screenshots/home.jpg" width="32%" alt="Home dashboard">
  <img src="screenshots/charging.jpg" width="32%" alt="Live charging">
  <img src="screenshots/timers.jpg" width="32%" alt="Departure timers">
</p>
<p align="center">
  <img src="screenshots/history.jpg" width="32%" alt="Charging history">
  <img src="screenshots/climate.jpg" width="32%" alt="Climate and camping mode">
  <img src="screenshots/trips.jpg" width="32%" alt="Planner">
</p>
<p align="center"><img src="screenshots/landscape.jpg" width="80%" alt="Landscape layout"></p>

> mySkoda is an unofficial project. It is not affiliated with, endorsed by or supported by Škoda Auto a.s. It uses the same cloud service as the MyŠkoda app, so it needs an active Škoda Connect subscription. Use it at your own risk.

## How it works

```
 iPhone (app from GitHub Pages)  ──HTTPS──▶  mySkoda bridge (Cloudflare Worker, free)  ──▶  MyŠkoda Public API  ──▶  car
                                                                                    └──▶  (extras) MyŠkoda app API
```

Everything lives in this repository: the app's source in [`app/`](app) (Ionic 8 + Vue 3, built with Vite into [`docs/`](docs), which GitHub Pages serves) and the bridge in [`worker/`](worker). Cloudflare runs the bridge and redeploys it automatically whenever `worker/` changes on GitHub.

mySkoda uses Škoda's official **[MyŠkoda Public API](https://public.api.connect.skoda-auto.cz/docs)**. The community [`myskoda`](https://github.com/skodaconnect/myskoda) library that earlier versions followed has reached [end of life](https://pypi.org/project/myskoda/), because Škoda is switching its app interface off for unofficial clients.

1. In the **MyŠkoda app** (8.16 or later), open **API key** (or tap <https://go.skoda.eu/api-keys> on your phone), create a key and pick your car.
2. Open <https://dtheofilopoulos.github.io/mySkoda/>, paste the key and the car's **VIN**, and tap **Connect**.

The public API covers:
- status: lock state, doors, windows, lights, boot, bonnet;
- battery, range and odometer;
- the parked position and address;
- climate, with window heating, auxiliary heating and ventilation;
- charging: power, time to full, cable, limit, battery care and current;
- charging locations with their cheaper-rate hours.

Its commands start and stop charging and climate, set the charge limit and current, edit charging locations, and run auxiliary heating and ventilation.

**Extras (optional).** Some features aren't in the public API yet: lock and unlock, honk & flash, wake, trips, charging history, departure timers, service and warning lights, seat heating and camping mode. If you also sign in with your **Škoda ID**, the bridge fetches these through the older app interface and merges them in, with the public API's values winning. When Škoda switches that interface off, the extras disappear and the rest keeps working.

- **Škoda limits requests per car each hour** (shown in Settings), and failed requests count too. mySkoda keeps within it:
  - **One request fetches everything:** status, battery, charging, climate, position and charging locations.
  - **The bridge caches each answer**, shared by all your devices: 8 minutes for normal refreshes and 90 seconds for pull-to-refresh. These double when half the hour's requests are used up and quadruple when three quarters are.
  - **The last 5 requests of the hour are kept for commands** and the check right after each one. Refreshes then show the last data with a note.
  - **The app only refreshes while it's on screen:** every 5 minutes, and when you come back to it after 2 minutes or more. After a command it checks the car twice, after 25 seconds and after 2 minutes.
- **The API key stays on your iPhone** unless you switch on something that needs the bridge to act for you. By default the bridge files its short cache under a hash of the key and keeps nothing else.
- **What the bridge keeps, only if you turn it on** (each can be switched off, which deletes it):

  | Feature | What the bridge keeps |
  |---|---|
  | Notifications, scheduled charge limits, parking reminder | Your API key, the car's VIN, this phone's push address, your notification choices and night hours, the service and document dates you gave it, your scheduled limits, the last few readings it compared |
  | Read-only links (family, Home Assistant) | Your API key, the VIN, the link's name and whether it shows the location |
  | Calendar feed | The titles and dates of your saved trips, service, documents and maintenance |
  | Device sync | Your synced data, **encrypted on your phone** with your sync code: the bridge can't read it |

  All of it lives in your own Cloudflare account (a Durable Object), never anywhere else. Signing out switches off notifications, links and the calendar feed on the bridge; synced data stays for your other devices until you turn sync off everywhere.
- **Your other data stays on your phone:** logs, saved trips, notes and photos, documents, maintenance, badges. Backups and device sync never include the API key or your sign-in.
- **Your password is never stored.** It is only used for the extras: it goes through the bridge to Škoda once, at sign-in.
- **Your S-PIN is never stored**, unless you choose **Face ID instead of the S-PIN** (Settings › Privacy and security). Then it's kept only on your iPhone, encrypted with a key that a passkey gives after Face ID (the passkey PRF extension, iOS 18 or later); the key itself is never stored, and the S-PIN never goes into backups or device sync. Otherwise you type it each time you lock, unlock or start auxiliary heating.
- This is for personal use with your own car, as Škoda's public API terms require.

## Setup (one time)

1. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com) (free).
2. **Workers & Pages → Create → Import a repository**, then connect GitHub and pick **mySkoda**.
3. **Path** (under Advanced settings): `/worker`. Leave the build command empty; the deploy command is `npx wrangler deploy`.
4. Deploy. The bridge gets an address like `https://myskoda.<you>.workers.dev`, and opening it shows `"ok": true`.
5. Put that address in [`docs/config.js`](docs/config.js) (`window.MYSKODA_BRIDGE = "https://…"`; the app has no setting for it). This repo's bridge runs at `https://myskoda.d-theofilopoulos-github.workers.dev`.

Then, on the iPhone: open the app in **Safari**, connect with your API key and VIN, and tap **Share → Add to Home Screen**.

The bridge never sleeps and needs no settings or secrets. To test it locally against a simulated Škoda, run `node worker/test/run.mjs`.

## Bridge API

The app sends the public API key in `X-Api-Key`. For the extras it also sends the Škoda ID tokens from `POST /api/login` (`{email, password}` → `{accessToken, refreshToken, vehicles}`) as `Authorization: Bearer <accessToken>` and `X-Refresh-Token`. When the bridge renews the tokens, it returns them in `X-Access-Token` and `X-Refresh-Token`. Either credential alone works. With both, the public API answers first.

| Method | Path | |
|---|---|---|
| GET | `/api/ping` | Version |
| POST | `/api/login` | Škoda ID sign-in (extras) |
| POST | `/api/refresh` | Renew the Škoda ID tokens (header `X-Refresh-Token`) |
| GET | `/api/vehicles` | Cars on the Škoda ID account |
| GET | `/api/vehicles/{vin}[?refresh=1]` | Everything at once. `source` is `public`, `extras` says whether the Škoda ID parts are merged in, and `quota` and `keyExpiresAt` describe the key |
| GET | `/api/vehicles/{vin}/plans` | Charging locations (public), departure timers (extras) |
| GET | `/api/vehicles/{vin}/trips?period=week\|month&offset=0` | Trip statistics (extras) |
| GET | `/api/vehicles/{vin}/charging-history?months=6` | Charging sessions and monthly totals (extras) |
| POST | `/api/vehicles/{vin}/actions/{action}` | See below |
| GET | `/api/vehicles/{vin}/access` | Main user and guests (extras) |
| POST | `/api/vehicles/{vin}/access/remove` | `{id}`: remove a guest (extras) |
| GET | `/api/vehicles/{vin}/manual` | The owner's manual address (extras) |
| GET, POST | `/api/favourites` | Favourite places; POST `{places:[{lat, lon, name}], prefer}` adds them (beta, extras) |
| POST | `/api/favourites/remove` | `{id, v}` (extras) |
| POST | `/api/vehicles/{vin}/route` | Beta: `{dest, stops, prefer}` to the car's navigation. A destination alone goes the way the MyŠkoda app sends one (`POST /api/v3/maps/navigation/destination`, its own request shape). A route with stops was never published, so the bridge tries the likely forms of `PUT /api/v{3,2,1}/maps/{vin}/route` and, if none is taken, sends the destination on its own (at most 8 requests). Answers `{sent, via, stops, destOnly}` or `{sent: false, why, said, tried}`. |
| GET | `/api/notify` | Whether this bridge offers notifications, and its public VAPID key |
| POST | `/api/notify/subscribe` | `{subscription, vin, events, name}` with `X-Api-Key` |
| POST | `/api/notify/status`, `/api/notify/test`, `/api/notify/unsubscribe` | `{endpoint}` |

**Actions through the public API:**
- `charge_start` / `charge_stop`
- `charge_limit` `{limit}`
- `reduced_current` `{enabled}`, `charge_current` `{ampere}` (5/10/13/32), `charge_mode` `{mode}`
- `ac_start` `{temperature}` / `ac_stop`
- `aux_heating_start` `{spin}` / `aux_heating_stop`
- `ventilation_start` / `ventilation_stop`
- `charging_profile` `{id, targetSoc, minSoc, minSocOn, maxCurrent, autoUnlock, times, timers}`

**Actions that need the extras (Škoda ID):**
- `lock` / `unlock` `{spin}`
- `honk_flash`, `flash`, `wakeup`
- `target_temperature` `{temperature}`
- `window_heating_start` / `window_heating_stop`
- `battery_care`, `auto_unlock_plug`, `ac_at_unlock`, `ac_without_external_power` `{enabled}`
- `seat_heating` `{left, right}`
- `departure_min_soc` `{minSoc}`
- `camping_start` `{temperature}` / `camping_stop`
- `departure_timer` `{id, enabled, time, type, days, oneOffDay, charging, climatisation, targetSoc}`

## Notifications

Turn them on in **Settings › Notifications** and pick what you want to hear about: charging finished, charging stopped early, car left unlocked, battery low. On iPhone they need iOS 16.4 or later and mySkoda added to the Home Screen.

Nothing to set up on the bridge: it keeps subscriptions and its own push key in a Durable Object that Cloudflare creates on deploy, and looks at subscribed cars every 15 minutes. While notifications are on, the bridge keeps your API key and this phone's push address; that uses up to 4 of the 20 hourly requests, fewer when the app has just looked. Turning them off, or signing out, deletes both.

The weather and the height of the road (Open-Meteo), chargers (Greece's charger registry and OpenStreetMap Overpass), destination search (Nominatim), roads and their speeds (OSRM), maps (OpenStreetMap and Google Maps' free embed) and this week's fuel prices (European Commission's Weekly Oil Bulletin) come from free services, asked directly by your phone without any personal data beyond the place. The motorway toll stations ship with the app as `tolls.json`, rebuilt every Monday from OpenStreetMap by a GitHub workflow that also checks the totals on five real roads.

## Good to know

- Features appear only if your car supports them, based on the capabilities the car reports.
- Commands go to the car through Škoda's cloud. A sleeping car can take a minute to respond. After a public-API command, the app checks the car again after 25 seconds and 2 minutes.
- API keys expire. The dashboard warns you two weeks before; then create a new key in the MyŠkoda app and paste it in Settings.

## Developing the app

```sh
cd app
npm install
npm run dev      # local preview
npm run build    # builds into app/dist
```

`npm run release` builds and copies the result into `docs/`. To have GitHub publish instead, set Settings › Pages › Source to "GitHub Actions" and add the repository variable `PAGES_ACTIONS` = `true` (`.github/workflows/pages.yml`). `docs/version.json` is what the app checks to offer an update.

### Tests

Every push runs them on GitHub (`.github/workflows/test.yml`), and they run on your own computer the same way:

```sh
node worker/test/run.mjs          # the bridge, against a fake Škoda
cd app && npm test                # the app's arithmetic: charging stops, charging times, tolls, hills, weather, goals
cd app && npm run build
cd tests && npm install && npx playwright install chromium webkit && npm test
```

The last one opens the built app in **Chromium and in WebKit (Safari's engine)** on three phone sizes: every tab and every sheet. It checks:

- no script errors, and nothing wider than the screen;
- the top bar's buttons clear of the car's name;
- the climate dial whole, also after a half-degree step;
- no serious accessibility problem (axe), in the dark theme and the light one.

Nothing in the tests talks to Škoda or the map and weather services.

## Updating

Nothing needs doing: Cloudflare redeploys the bridge and GitHub Pages updates the app whenever the repository changes. On your phone the app picks up the new version the next time it opens. See the [changelog](CHANGELOG.md) for what changed.

## Credits

- Škoda Auto's [MyŠkoda Public API](https://public.api.connect.skoda-auto.cz/docs)
- [skodaconnect/myskoda](https://github.com/skodaconnect/myskoda) (MIT, end of life): how the extras talk to the older app interface
- [Ionic Framework](https://ionicframework.com) 8 and [Vue](https://vuejs.org) 3 (MIT)
- Google Maps (keyless embed) for the parked position
- [Open-Meteo](https://open-meteo.com) weather and past temperatures (CC BY 4.0), [OpenStreetMap](https://www.openstreetmap.org/copyright) data via Overpass and Nominatim (ODbL), [OSRM](https://project-osrm.org) routing
- [Geist](https://vercel.com/font) typeface (SIL Open Font License)

## Support the developer

If mySkoda is useful to you, you can support its developer with a Bitcoin donation:

<p><img src="screenshots/bitcoin-qr.svg" width="160" alt="QR code for the Bitcoin address"></p>

`bc1qykrusqhkp6dhryfcvj2xvygavrala2yufl9a2n`

The address is also in the app under ⓘ › Support the developer, with buttons to copy it or open it in a wallet.

## Licence

MIT, see [LICENSE](LICENSE).
