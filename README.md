<p align="center"><img src="docs/icon.svg" width="96" alt=""></p>

<h1 align="center">mySkoda</h1>

<p align="center"><b>mySkoda EV App (web version of MyŠkoda)</b><br>
A self-hosted companion app for the Škoda Elroq and other connected Škodas.<br>
It works in any browser and can be installed on a phone's home screen.</p>

<p align="center">
<img alt="Version" src="https://img.shields.io/badge/version-1.1.0-4d8dff">
<img alt="Licence" src="https://img.shields.io/badge/licence-MIT-34d6a0">
<img alt="Python" src="https://img.shields.io/badge/bridge-Python%203.13-1a2d5c">
<img alt="Docker" src="https://img.shields.io/badge/bridge%20runs%20on-Koyeb%20(free)-1a2d5c">
</p>

<p align="center"><img alt="Works with Škoda Connect" src="https://img.shields.io/badge/works%20with-%C5%A0koda%20Connect-34d6a0"></p>

<p align="center"><a href="https://dtheofilopoulos.github.io/mySkoda/">Try the demo</a> · <a href="#setup">Set it up</a> · <a href="CHANGELOG.md">What's new</a></p>

## Features

- **Car**: battery or fuel level, range, mileage, doors, windows, boot, bonnet and lights, lock and unlock (with your S-PIN), honk and flash, wake the car
- **Climate**: start or stop climate at a set temperature (16–30 °C), camping mode (keeps the cabin comfortable while parked), window heating, ventilation and auxiliary heating where the car has them, outside temperature, climate timers
- **Charging**, in four sections:
  - *Now*: charge level and range, charging power and time to full, start or stop charging, charge limit (50–100 %), battery care, reduced AC current, cable release
  - *Timers*: departure timers that charge the battery and warm or cool the cabin by the time you leave (repeating or one-off)
  - *Locations*: charging rules per saved place: charge-to level, charge-right-away level, current, cable release and cheaper-rate hours
  - *History*: charging sessions for the last 3, 6 or 12 months, with kWh per month split into AC and DC, and CSV export
- **Location**: where the car is parked on a map, with walking directions from where you are
- **Trips**: distance, driving time, consumption and estimated cost per week or month, with a daily chart
- **Service**: inspection and oil service due dates, warning lights, your service partner (call or get directions)

Every value shows when the car last reported it, so you can tell fresh data from stale data.

**Try it without a car:** open <https://dtheofilopoulos.github.io/mySkoda/> and choose **Try the demo car**.

| Car | Charging | Departure timers | Charging history |
|---|---|---|---|
| ![](screenshots/car.jpg) | ![](screenshots/charging.jpg) | ![](screenshots/timers.jpg) | ![](screenshots/history.jpg) |
| **Charging locations** | **Climate** | **Trips** | |
| ![](screenshots/locations.jpg) | ![](screenshots/climate.jpg) | ![](screenshots/trips.jpg) | |

> mySkoda is an unofficial project. It is not affiliated with, endorsed by or supported by Škoda Auto a.s. It uses the same cloud service as the MyŠkoda app, so it needs an active Škoda Connect subscription. Use it at your own risk.

## How it works

```
 iPhone (web app from GitHub Pages)  ──HTTPS──▶  mySkoda bridge (Koyeb, free)  ──▶  MyŠkoda cloud  ──▶  car
```

The app itself is a static page served by GitHub Pages at <https://dtheofilopoulos.github.io/mySkoda/>. Škoda's servers don't accept calls straight from a web page (browsers block them), so a small **bridge** sits in between. The bridge holds your MyŠkoda login, talks to Škoda through the community [`myskoda`](https://github.com/skodaconnect/myskoda) library (the same one the Home Assistant MySkoda integration uses), and answers the app. The app only knows the bridge's address and an access token you choose.

- Your MyŠkoda password is stored only as a secret on your bridge.
- Your S-PIN is never stored. You type it each time you lock or unlock, and it is passed straight to Škoda.
- The bridge caches car data for 60 seconds and the app refreshes every 5 minutes while it is open, so it is gentle on Škoda's servers and on the car's 12 V battery.

## Setup

### 1. Create your access token

This is the password the app uses to talk to your bridge. Make it long and random, for example by running `openssl rand -hex 24` in a terminal, or by using your password manager's generator. Keep it, because you'll paste it twice.

### 2. Run the bridge on Koyeb (free)

1. Sign up at [koyeb.com](https://www.koyeb.com) with your GitHub account.
2. **Create Web Service → GitHub**, then pick the `mySkoda` repository and branch `main`.
3. **Builder:** Dockerfile.
4. **Instance:** Free. **Region:** Frankfurt.
5. **Environment variables**: add the first three as **Secrets** and `PORT` as plain text:
   | Name | Value |
   |---|---|
   | `SKODA_EMAIL` | your MyŠkoda email |
   | `SKODA_PASSWORD` | your MyŠkoda password |
   | `APP_TOKEN` | the access token from step 1 |
   | `PORT` | `8765` |
6. **Exposed port:** `8765`, HTTP. **Health check:** HTTP on path `/api/ping`.
7. Deploy. After a minute or two the service shows a public address like `https://myskoda-<you>.koyeb.app`. Open `…/api/ping` and you should see `"connected": true`.

Koyeb redeploys automatically whenever this repository changes, so the bridge stays up to date. The free instance sleeps after an hour without use and wakes in a few seconds. While it wakes, the app shows "Waking up the bridge…".

### 3. Add the app to your iPhone

1. Open <https://dtheofilopoulos.github.io/mySkoda/> in **Safari**.
2. Tap **Connect to my bridge**, then paste the Koyeb address and your access token.
3. Tap **Share → Add to Home Screen**. From then on it opens full screen like a native app.

### Other ways to run the bridge

It's a standard Docker image, so it also runs on a Synology NAS, a Raspberry Pi (64-bit OS) or any server:

```sh
git clone https://github.com/dtheofilopoulos/mySkoda.git && cd mySkoda
cp .env.example .env && nano .env      # email, password, APP_TOKEN
docker compose up -d --build
```

The GitHub Pages app can only reach a bridge over **HTTPS**. Browsers block an HTTPS page from calling a plain-HTTP address, so put a home bridge behind a reverse proxy with a certificate. A home bridge also serves the app itself at `http://<address>:8765`. If you open the app from your own domain, add that address to `ALLOWED_ORIGINS`.

Without Docker, the bridge needs Python 3.13 or newer: `pip install -r server/requirements.txt`, then `python server/bridge.py` with the same environment variables.

## Bridge API

All endpoints except `/api/ping` need the header `Authorization: Bearer <APP_TOKEN>`.

| Method | Path | |
|---|---|---|
| GET | `/api/ping` | Version and connection state |
| GET | `/api/vehicles` | Cars on the account |
| GET | `/api/vehicles/{vin}` | Everything at once: status, range, charging, climate, position, maintenance, health. Add `?refresh=1` to skip the cache |
| GET | `/api/vehicles/{vin}/trips?period=week\|month&offset=0` | Trip statistics |
| GET | `/api/vehicles/{vin}/charging-history?months=6` | Charging sessions and monthly totals (cached 10 minutes) |
| GET | `/api/vehicles/{vin}/plans` | Departure timers and charging locations |
| POST | `/api/vehicles/{vin}/actions/{action}` | `lock`/`unlock` `{spin}`, `honk_flash`, `flash`, `wakeup`, `ac_start`/`target_temperature` `{temperature}`, `ac_stop`, `window_heating_start`/`_stop`, `ventilation_start`/`_stop`, `aux_heating_start` `{spin}`/`_stop`, `charge_start`/`_stop`, `charge_limit` `{limit}`, `battery_care`/`reduced_current`/`auto_unlock_plug` `{enabled}`, `camping_start` `{temperature}`/`camping_stop`, `departure_timer` `{id, enabled, time, type, days, oneOffDay, charging, climatisation, targetSoc}`, `charging_profile` `{id, targetSoc, minSoc, maxCurrent, autoUnlock, times}` |

Ten wrong tokens from one address within 5 minutes lock that address out for 5 minutes.

## Good to know

- Features appear only if your car supports them, based on the capabilities the car reports.
- Commands go to the car through Škoda's cloud. A sleeping car can take a minute to respond. The app refreshes 15 seconds after a command.
- Škoda also offers an [official public API](https://public.api.connect.skoda-auto.cz/docs) with per-vehicle API keys. Today it has no lock/unlock, trips or service data, and it allows about 20 requests per hour. If the community API ever stops working, the bridge can be switched to the official API with fewer features.

## Updating

On Koyeb nothing needs doing: the bridge redeploys by itself whenever the repository changes, and GitHub Pages updates the app. On your phone the app picks up the new version the next time it opens. On a home server, run `git pull && docker compose up -d --build`. See the [changelog](CHANGELOG.md) for what changed.

## Credits

- [skodaconnect/myskoda](https://github.com/skodaconnect/myskoda): MyŠkoda API library (MIT)
- [Leaflet](https://leafletjs.com) with © OpenStreetMap and © CARTO map tiles
- [Inter](https://rsms.me/inter/) typeface

## Licence

MIT, see [LICENSE](LICENSE).
