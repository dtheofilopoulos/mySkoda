<p align="center"><img src="docs/icon.svg" width="96" alt=""></p>

<h1 align="center">mySkoda</h1>

<p align="center"><b>mySkoda EV App (web version of MyŠkoda)</b><br>
A self-hosted companion app for the Škoda Elroq and other connected Škodas.<br>
It works in any browser and can be installed on a phone's home screen.</p>

<p align="center">
<img alt="Version" src="https://img.shields.io/badge/version-1.1.1-4d8dff">
<img alt="Licence" src="https://img.shields.io/badge/licence-MIT-34d6a0">
<img alt="Python" src="https://img.shields.io/badge/bridge-Python%203.13-1a2d5c">
<img alt="Docker" src="https://img.shields.io/badge/runs%20on-Synology%20%7C%20Raspberry%20Pi-1a2d5c">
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
 phone / browser  ──HTTPS──▶  mySkoda bridge (your NAS or Pi)  ──▶  MyŠkoda cloud  ──▶  car
   web app (docs/)               server/bridge.py
```

A browser can't sign in to the MyŠkoda cloud directly, so a small **bridge** runs at home. The bridge holds your MyŠkoda login, talks to Škoda through the community [`myskoda`](https://github.com/skodaconnect/myskoda) library (the same one the Home Assistant MySkoda integration uses), and serves the web app. The web app only knows the bridge's address and an access token that you choose.

- Your MyŠkoda password stays on your bridge, in the `.env` file.
- Your S-PIN is never stored. You type it each time you lock or unlock, and it is passed straight to Škoda.
- The bridge caches car data for 60 seconds and the app refreshes every 5 minutes while it is open, so it is gentle on Škoda's servers and on the car's 12 V battery.

## Setup

### 1. Run the bridge with Docker

This works on a Synology NAS (Container Manager), a Raspberry Pi (64-bit OS) or any machine with Docker.

```sh
git clone https://github.com/dtheofilopoulos/mySkoda.git
cd mySkoda
cp .env.example .env
nano .env            # MyŠkoda email and password, plus an APP_TOKEN
docker compose up -d --build
```

Create the access token with `openssl rand -hex 24` and put it in `APP_TOKEN`.

On Synology you can also do this in **Container Manager → Project → Create**: point it at the cloned folder, and it picks up `docker-compose.yml`.

Then open `http://<nas-or-pi-address>:8765`, choose **Connect to my bridge**, and paste your access token.

### 2. (Optional) Reach it away from home

To use the app outside your home network, put the bridge behind HTTPS. On Synology: **Control Panel → Login Portal → Advanced → Reverse Proxy**. Forward e.g. `https://car.your-ddns-name.synology.me` to `http://localhost:8765`, and use a Let's Encrypt certificate from **Control Panel → Security → Certificate**.

With HTTPS in place you can also use the copy hosted on GitHub Pages (<https://dtheofilopoulos.github.io/mySkoda/>). Enter your `https://…` bridge address in Settings. Browsers block an HTTPS page from calling a plain-HTTP bridge, so the Pages copy only works with an HTTPS bridge. If you use another web address, add it to `ALLOWED_ORIGINS` in `.env`.

### 3. Add it to your phone

In Safari choose **Share → Add to Home Screen**. In Chrome choose **Install app**. It then opens full screen like a native app.

### Running without Docker

The bridge needs Python 3.13 or newer.

```sh
python3 -m venv .venv && . .venv/bin/activate
pip install -r server/requirements.txt
set -a; . ./.env; set +a
python server/bridge.py
```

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

```sh
cd mySkoda
git pull
docker compose up -d --build
```

On your phone the app picks up the new version the next time it opens. See the [changelog](CHANGELOG.md) for what changed.

## Credits

- [skodaconnect/myskoda](https://github.com/skodaconnect/myskoda): MyŠkoda API library (MIT)
- [Leaflet](https://leafletjs.com) with © OpenStreetMap and © CARTO map tiles
- [Inter](https://rsms.me/inter/) typeface

## Licence

MIT, see [LICENSE](LICENSE).
