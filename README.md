<p align="center"><img src="docs/icon.svg" width="96" alt=""></p>

<h1 align="center">mySkoda</h1>

<p align="center"><b>mySkoda EV App (web version of MyŠkoda)</b><br>
A self-hosted companion app for the Škoda Elroq and other connected Škodas.<br>
It works in any browser and can be installed on a phone's home screen.</p>

<p align="center">
<img alt="Version" src="https://img.shields.io/badge/version-1.12.2-4d8dff">
<img alt="Licence" src="https://img.shields.io/badge/licence-MIT-34d6a0">
<img alt="App on GitHub Pages" src="https://img.shields.io/badge/app-GitHub%20Pages-1a2d5c">
<img alt="Bridge on Cloudflare Workers" src="https://img.shields.io/badge/bridge-Cloudflare%20Workers-1a2d5c">
</p>

<p align="center"><img alt="Works with Škoda Connect" src="https://img.shields.io/badge/works%20with-%C5%A0koda%20Connect-34d6a0"></p>

<p align="center"><a href="https://dtheofilopoulos.github.io/mySkoda/">Open the app</a> · <a href="#setup">Set it up</a> · <a href="CHANGELOG.md">What's new</a></p>

<p align="center"><img src="screenshots/hero.png" alt="mySkoda on iPhone: charging, home dashboard and trips"></p>

## Features

- **Home dashboard**: what the car is doing (parked/standby, charging, driving, offline…), battery and range with what the charger is doing (power, and when it reaches your limit). One-tap lock/unlock (with your S-PIN), climate and charging. Tiles for the cabin, where the car is parked, doors & windows, the next departure, service and this week's driving; each opens its full screen. Also honk & flash and wake the car
- **Climate**: start or stop climate at a set temperature (16–30 °C), seat heating, start-on-unlock and run-on-battery switches, camping mode (keeps the cabin comfortable while parked), window heating, ventilation and auxiliary heating where the car has them, outside temperature, climate timers
- **Charging**, in four sections:
  - *Now*: charge level and range, charging power and time to full, start or stop charging, charge limit (50–100 %), battery care, reduced AC current, cable release
  - *Timers*: departure timers that charge the battery and warm or cool the cabin by the time you leave (repeating or one-off), plus the minimum charge level
  - *Locations*: charging rules per saved place: charge-to level, charge-right-away level, current, cable release and cheaper-rate hours
  - *History*: charging sessions for the last 3, 6 or 12 months, with kWh per month split into AC and DC, and CSV export
- **Location**: where the car is parked on Google Maps, how far away it is, and walking directions in Google Maps or Apple Maps
- **Trips**: distance, driving time, consumption and estimated cost per week or month, a daily chart, and every trip (route, distance, time, consumption, battery used)
- **Service**: inspection and oil service due dates, warning lights, your service partner (call or get directions)

An **About** page (the ⓘ icon; a green dot on it means an update is available) shows the app and bridge versions, how your data is handled, and links to report a problem.

Every value shows when the car last reported it, so you can tell fresh data from stale data. The app opens instantly on the last-known status and still works offline.

<p align="center">
  <img src="screenshots/home.jpg" width="32%" alt="Home dashboard">
  <img src="screenshots/charging.jpg" width="32%" alt="Live charging">
  <img src="screenshots/timers.jpg" width="32%" alt="Departure timers">
</p>
<p align="center">
  <img src="screenshots/history.jpg" width="32%" alt="Charging history">
  <img src="screenshots/climate.jpg" width="32%" alt="Climate and camping mode">
  <img src="screenshots/trips.jpg" width="32%" alt="Trips">
</p>
<p align="center"><img src="screenshots/landscape.jpg" width="80%" alt="Landscape layout"></p>

> mySkoda is an unofficial project. It is not affiliated with, endorsed by or supported by Škoda Auto a.s. It uses the same cloud service as the MyŠkoda app, so it needs an active Škoda Connect subscription. Use it at your own risk.

## How it works

```
 iPhone (app from GitHub Pages)  ──HTTPS──▶  mySkoda bridge (Cloudflare Worker, free)  ──▶  MyŠkoda cloud  ──▶  car
```

Everything lives in this repository: the app in [`docs/`](docs) (served by GitHub Pages) and the bridge in [`worker/`](worker). Cloudflare runs the bridge and redeploys it automatically whenever `worker/` changes on GitHub.

You open <https://dtheofilopoulos.github.io/mySkoda/> and **sign in with your Škoda ID**, the same email and password as the MyŠkoda app.

Škoda's servers don't accept calls straight from a web page (browsers block them), so a tiny **bridge** passes the app's requests on. It signs in to Škoda the same way the MyŠkoda app does, following the community [`myskoda`](https://github.com/skodaconnect/myskoda) library, which is also behind the Home Assistant MySkoda integration.

- **Your password is never stored.** It goes through the bridge to Škoda once, when you sign in.
- **Your iPhone keeps Škoda's sign-in keys**, just like the official app. The bridge itself stores nothing at all; when a key is about to expire, it fetches a fresh one and hands it back to the app. **Sign out** in Settings removes them.
- **Your S-PIN is never stored.** You type it each time you lock or unlock.
- The app refreshes every 5 minutes while open, so it is gentle on Škoda's servers and on the car's 12 V battery.

## Setup (one time)

1. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com) (free).
2. **Workers & Pages → Create → Import a repository**, then connect GitHub and pick **mySkoda**.
3. **Path** (under Advanced settings): `/worker`. Leave the build command empty; the deploy command is `npx wrangler deploy`.
4. Deploy. The bridge gets an address like `https://myskoda.<you>.workers.dev`, and opening it shows `"ok": true`.
5. Put that address in [`docs/config.js`](docs/config.js) (`window.MYSKODA_BRIDGE = "https://…"`). This repo's bridge runs at `https://myskoda.d-theofilopoulos-github.workers.dev`.

Then, on the iPhone: open the app in **Safari**, sign in, and tap **Share → Add to Home Screen**.

The bridge never sleeps and needs no settings or secrets. To test it locally against a simulated Škoda, run `node worker/test/run.mjs`.

## Bridge API

`POST /api/login` with `{email, password}` returns `{accessToken, refreshToken, vehicles}`. Every other endpoint (except `/api/ping`) needs the headers `Authorization: Bearer <accessToken>` and `X-Refresh-Token: <refreshToken>`. When the bridge renews them, the response carries the new pair in `X-Access-Token` and `X-Refresh-Token`.

| Method | Path | |
|---|---|---|
| GET | `/api/ping` | Version |
| POST | `/api/login` | Sign in with Škoda ID email and password |
| POST | `/api/refresh` | Renew the sign-in key pair (header `X-Refresh-Token`) |
| GET | `/api/vehicles` | Cars on the account |
| GET | `/api/vehicles/{vin}` | Everything at once: status, connection (standby/driving/offline), range, charging, climate, position, maintenance, health |
| GET | `/api/vehicles/{vin}/trips?period=week\|month&offset=0` | Trip statistics |
| GET | `/api/vehicles/{vin}/charging-history?months=6` | Charging sessions and monthly totals |
| GET | `/api/vehicles/{vin}/plans` | Departure timers and charging locations |
| POST | `/api/vehicles/{vin}/actions/{action}` | `lock`/`unlock` `{spin}`, `honk_flash`, `flash`, `wakeup`, `ac_start`/`target_temperature` `{temperature}`, `ac_stop`, `window_heating_start`/`_stop`, `ventilation_start`/`_stop`, `aux_heating_start` `{spin}`/`_stop`, `charge_start`/`_stop`, `charge_limit` `{limit}`, `battery_care`/`reduced_current`/`auto_unlock_plug`/`ac_at_unlock`/`ac_without_external_power` `{enabled}`, `seat_heating` `{left, right}`, `departure_min_soc` `{minSoc}`, `camping_start` `{temperature}`/`camping_stop`, `departure_timer` `{id, enabled, time, type, days, oneOffDay, charging, climatisation, targetSoc}`, `charging_profile` `{id, targetSoc, minSoc, maxCurrent, autoUnlock, times}` |


## Good to know

- Features appear only if your car supports them, based on the capabilities the car reports.
- Commands go to the car through Škoda's cloud. A sleeping car can take a minute to respond. The app refreshes 15 seconds after a command.
- Škoda also offers an [official public API](https://public.api.connect.skoda-auto.cz/docs) with per-vehicle API keys. Today it has no lock/unlock, trips or service data, and it allows about 20 requests per hour. If the community API ever stops working, the bridge can be switched to the official API with fewer features.

## Updating

Nothing needs doing: Cloudflare redeploys the bridge and GitHub Pages updates the app whenever the repository changes. On your phone the app picks up the new version the next time it opens. See the [changelog](CHANGELOG.md) for what changed.

## Credits

- [skodaconnect/myskoda](https://github.com/skodaconnect/myskoda): MyŠkoda API library (MIT)
- Google Maps (keyless embed) for the parked position
- [Inter](https://rsms.me/inter/) typeface

## Licence

MIT, see [LICENSE](LICENSE).
