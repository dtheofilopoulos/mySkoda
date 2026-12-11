# Changelog

All notable changes to mySkoda. Versions follow [semantic versioning](https://semver.org).

## [Unreleased]

### Added
- **Saved trips:** save a trip from Plan a trip, with a date or as a favourite. **Trips › Planned** lists them with whether the car is ready ("Ready", "Charge to 90 %", "Needs a stop"), worked out again with today's battery. A saved trip in the next day and a half shows on the dashboard with a one-tap charge limit, and joins Ready to leave? in its last 3 hours.
- **Notifications work out of the box:** no Cloudflare setup any more. Turn them on in Settings › Notifications.

### Removed
- The Siri & Shortcuts screen: setting up shortcuts took too many steps. Its `summary` address on the bridge is gone too.

### Fixed
- **Charging history works again:** it comes from the charging service the MyŠkoda app uses now, because Škoda's older address stopped returning sessions (that was the "HTTP 500"). Each session shows the battery % it went from and to, average power counts only the time it was really charging, and Battery health learns from your history straight away. The CSV export has the new columns. If Škoda still needs your OK to share charging data, the app says where to give it.
- **Charging history when Škoda's servers have trouble:** a plain message instead of "HTTP 500", with a Try again button, and if Škoda only fails on the date range, the bridge asks again without one.

### Changed
- The test notification is titled "Test notification" (iPhone already shows the app's name).
- The car's name and number plate at the top sit a little below the status bar, with the page close underneath.

## [1.9.2] – 2026-12-11

### Added
- **New app icon:** an original compact electric SUV, seen from the front: a frosted glass body with a full-width light bar and a glowing charging-bolt emblem at its centre, and the battery cells, motor and seats glowing through it, over a light grid.
- **Insights:** what your own data says about your car, worked out on your phone:
  - your real range on a full battery, and what it is at 0 °C, at your car's best temperature and at 32 °C;
  - a chart of consumption against each day's outside temperature, with the temperature your car likes best;
  - your speed sweet spot, a map of when you drive, your most driven routes and favourite places;
  - trip habits (typical trip, short-trip penalty, streaks), charging habits (the % you plug in at, how often, fast-charging share, battery cycles, cheapest and dearest kWh), and how much the battery drains while parked;
  - your yearly pace, when you'll pass the next odometer milestone, and whether the service km or date comes first;
  - money and planet: km per € against petrol, CO₂ saved, and fun equivalents;
  - twelve achievements to earn.
- **Plan a trip:** pick a destination or type the distance, and see the charge you need (with a spare margin), whether you'd need a charging stop, and when to plug in. One tap sets the charge limit.
- **Full charge for the next trip:** charges to 100 % until your next departure, then sets your usual limit back.
- **Battery health:** an estimate of the battery's usable capacity, measured from your own charges.
- **Night rate:** an optional cheaper home price and its hours; charging costs use it.
- **Reports:** each month's driving, energy, cost, consumption, savings against a petrol car and CO₂ saved, plus a year in review with charts and highlights.
- **Trip logbook:** tag trips as business or private, then export a CSV or print it to PDF.
- **Ready to leave?:** before a departure timer, one card checks lock, charge, cable, climate and doors, with the weather when you set off.
- **Weather on Climate:** the forecast at the car for your next departure, with a hint to warm or cool the cabin.
- **Location:** a parking note with an optional photo, and public chargers nearby with power, plug types and directions.
- **Service date to your calendar** from Car details.
- **Siri & Shortcuts:** recipes for a car-status shortcut, a Home Screen widget and voice commands, backed by a new one-line `summary` address on the bridge.
- **Notifications (optional):** charging finished, charging stopped early, left unlocked and battery low, once the bridge is set up for them (see the README).
- **Back up and restore** logs, notes and settings as one file.
- **Support the developer** in About and the README: a Bitcoin address for donations, with buttons to copy it or open it in a wallet, and a QR code in the README.

### Changed
- **Visual consistency:** all full-size buttons are the same height and text size, compact buttons share one smaller size, and the editing sheets use the same section labels as the rest of the app.
- **Settings › API key:** a saved key shows as dots plus its last four characters; typing a new one replaces it (no Change button).
- About: the GitHub, What's new and Report issue buttons are smaller, and each fits on one line.

## [1.9.1] – 2026-12-11

The first consolidated release of mySkoda: a web companion app for the Škoda Elroq and other connected Škodas, with its own small bridge.

### App
- **Built with Ionic 8 and Vue 3**, so it looks and behaves like a native iPhone app: tab bar, grouped lists, switches, segmented controls, sheets you swipe down to close, pull to refresh, and the S-PIN in a system-style prompt.
- **Installable** on the home screen; opens instantly on the last-known status and still works offline.
- **Appearance:** System, Light or Dark (Settings), plus a sun/moon button in the header. Palette in deep blues with health colours, and the Geist typeface.
- **Updates:** the ⓘ button shows a dot when a new version is out, with what's new and a one-tap update. The framework stays cached on the phone, so updates are small.

### Car
- **Dashboard:** what the car is doing (parked, charging, driving, offline…), battery and range in health colours with the charge limit marked, and what the charger is doing (power, time to the limit, km per hour).
- **One check line** for locks, doors, windows, lights, warning lights, service due and software updates, opening the full **car details** (body, service, your service partner, vehicle, remote commands, when each part last reported).
- **Switches** for lock/unlock (with your S-PIN), climate and charging that show "Sending…" and "Waiting for the car…", then settle on what the car reports. Honk & flash and wake.
- **Tiles** for the next departure, the charging plan, this week's driving and where the car is parked.

### Climate
- Start or stop climate at 16–30 °C, window heating, ventilation and auxiliary heating where the car has them, seat heating, start-on-unlock, run-on-battery, camping mode and climate timers.

### Charging
- **Now:** charge level and range, start or stop, charge limit (50–100 %), when to charge, battery care, AC current (5–32 A), cable release, charger type, saved location.
- **Insights:** kWh and cost added this session, average and peak power, kWh, time and cost to your limit, range at the limit and per 1 %, usable battery (yours, or estimated from the Elroq model).
- **Timers:** departure timers that charge and warm or cool the cabin by the time you leave, plus the minimum charge level.
- **Locations:** charge-to and charge-right-away levels, current, cable release, cheaper-rate hours and charging timers per saved place.
- **History:** sessions for 3, 6 or 12 months, kWh per month split AC/DC, average power and cost per session, and CSV export.
- Prices per kWh for AC and DC, and battery size, in Settings (0.52 and 0,52 both work).

### Location and trips
- Where the car is parked on Google Maps, how far away it is, walking directions in Google Maps or Apple Maps, and sharing.
- Trips per week or month: distance, driving time, consumption, a daily chart and every trip. The app keeps its own odometer log when Škoda reports time without distance.

### Škoda's official API
- Uses the **MyŠkoda Public API** with your own API key from the MyŠkoda app (8.16 or later). Optional **extras** with your Škoda ID (lock, honk, trips, history, timers, service) through the older app interface.
- **Request budget:** Škoda allows 50 requests per hour per car. The bridge reuses recent answers, keeps the last few requests of each hour for commands, and the app shows how many are left and when they reset.
- Warns two weeks before the API key expires.

### Privacy
- The API key stays on your device; your password and S-PIN are never saved; the bridge keeps no personal data.

[1.9.2]: https://github.com/dtheofilopoulos/mySkoda/releases/tag/v1.9.2
[1.9.1]: https://github.com/dtheofilopoulos/mySkoda/releases/tag/v1.9.1
