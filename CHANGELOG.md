# Changelog

All notable changes to mySkoda. Versions follow [semantic versioning](https://semver.org).

## [1.1.1] – 2026-12-10

### Added
- "Works with Škoda Connect" label on the welcome and settings screens and in the README.

## [1.1.0] – 2026-12-10

EV features for the Elroq and other electric Škodas.

### Added
- **Charging tab sections**: Now, Timers, Locations and History.
- **Departure timers**: see when each timer runs next, switch it on or off, and edit the time, days (repeating or one-off), charge target and cabin climate.
- **Charging locations**: per saved place, set the charge-to level, the level to charge to straight away, full or reduced current, cable release, and cheaper-rate hours.
- **Charging history**: sessions over the last 3, 6 or 12 months with total kWh, session count and fast-charging (DC) share, a monthly chart split into AC and DC, and CSV export.
- **Camping mode** on the Climate tab: keeps the cabin at your chosen temperature while parked.
- Bridge endpoints `GET /charging-history` and `GET /plans`, plus actions `departure_timer`, `charging_profile`, `camping_start` and `camping_stop`.
- The demo car includes all of the above.

### Changed
- The app cache was renamed so phones load the new version straight away.

## [1.0.0] – 2026-12-10

First release.

### Added
- **Web app** that can be installed on a phone, with dark blue styling and SVG icons.
  - **Car**: battery or fuel level, range, mileage, doors, windows, boot, bonnet and lights; lock and unlock with your S-PIN; honk and flash; wake the car.
  - **Climate**: start or stop at 16–30 °C, window heating, ventilation and auxiliary heating where available, outside temperature, timers.
  - **Charging**: level, power, time to full, start or stop charging, charge limit, battery care, reduced current, cable release.
  - **Location**: parked position on a map with walking directions.
  - **Trips**: weekly or monthly distance, driving time, consumption and cost.
  - **Service**: inspection and oil service due, warning lights, service partner.
  - Every value shows when the car last reported it.
  - Demo car to try the app without a bridge.
- **Bridge** (Python 3.13, aiohttp, myskoda 2.17.3) that keeps your MyŠkoda login at home. Access is protected by a token, data is cached for 60 seconds, and it serves the web app.
- Docker and docker-compose setup for a Synology NAS or Raspberry Pi.

[1.1.1]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/dtheofilopoulos/mySkoda/compare/63e078d...v1.1.0
[1.0.0]: https://github.com/dtheofilopoulos/mySkoda/commit/63e078d
