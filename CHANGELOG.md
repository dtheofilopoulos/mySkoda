# Changelog

All notable changes to mySkoda. Versions follow [semantic versioning](https://semver.org).

## [3.0.6] – 2026-12-11

### Changed
- **Car details** tidied:
  - Doors, windows, boot and bonnet each have their own icon.
  - Tags follow one rule: green for closed, locked or fine, grey for simply off, amber for something to check. Lights off is now grey like window heating.
  - The cable shows as tags (plugged in or unplugged, locked or released).
  - Inspection due shows the month as well as the days, for example "Oct 2028 (680 days)".

## [3.0.5] – 2026-12-11

### Added
- **Settings › Appearance:** System, Light or Dark. System follows the phone and switches with it; the sun/moon button in the header still picks Light or Dark directly.

## [3.0.4] – 2026-12-11

### Fixed
- On iPhone, a long email on About pushed the whole sheet past the right edge of the screen. Sheets and screens now always fit the screen width, and long values shorten with "…".

## [3.0.3] – 2026-12-11

### Fixed
- The car's name in the header could still look soft on iPhone. It's now laid out between the buttons with no shifting, which Safari draws sharp.
- Sheets (About, Settings, Car details…) had a grey background in dark mode from Ionic's defaults. They now use the app's own colours.
- A long value, like a long email on About, no longer squeezes its label into a column of letters; it shortens with "…" instead.

## [3.0.2] – 2026-12-11

### Fixed
- **Tab bar** was too tall: the iPhone's home-indicator space was counted twice. It's now Apple's own height (49 pt plus the home-indicator area).
- **Header icons** are iOS size (24 pt) and line up with the edges of the cards below instead of sitting on the screen edge.
- A thin line appears under the header once content scrolls beneath it, like iOS, so the header edge is crisp instead of blending into the content.

## [3.0.1] – 2026-12-11

### Fixed
- The car's name in the header looked blurred on iPhone. It's now a plain title that Safari draws sharp.
- The page can no longer be zoomed by pinching or double-tapping, and fields no longer zoom in when you tap them.
- **This week** shows the driving time and "no distance from Škoda" instead of a lone dash when Škoda logs time without kilometres.
- **Charging plan** says "Charges when plugged in" instead of "Now".

## [3.0.0] – 2026-12-11

mySkoda is rebuilt with **Ionic 8 and Vue 3**, so it looks and behaves like a native iPhone app. Everything from 2.7 is still there, and your settings, API key and logs carry over.

### Changed
- **Native iOS controls:** tab bar, grouped lists, switches, segmented controls, bottom sheets you can swipe down, and the S-PIN in a system-style prompt.
- **Pull to refresh** on every screen, with a spinner in the header while the car is asked.
- **Switches show what they're doing:** "Sending…" and "Waiting for the car…" while a command runs, then they settle on what the car reports. A refused or cancelled command flips the switch back.
- **When to charge** is a list with a tick instead of a row of buttons.
- **Car details** open from the check line on the dashboard as a sheet.
- The app downloads in two parts: Ionic itself stays cached on the phone across app updates, so updates are small.

### Added
- Charge limit marked on the charging ring.
- Climate shows the temperature the car is set to when it differs from yours.
- Charging history: "Add your price per kWh" shortcut when no price is set, and average power and cost in the CSV export.
- Settings checks prices and battery size as you save them (0.52 and 0,52 both work).

## [2.7.1] - 2026-12-11

### Fixed
- Price per kWh and battery size in Settings accept a decimal point or comma (0.52 or 0,52), whatever keyboard the phone shows.

## [2.7.0] – 2026-12-11

### Added
- **Charging insights** on Charging › Now.
  - **This session and last session:** % added, kWh added and its cost, when it was charged, and average and peak power. Škoda only reports the moment, so the app keeps its own log of each charge while it's open.
  - **To the limit:** % left, kWh needed, time left and cost.
  - **Range:** at the limit, and per 1%.
  - **Usable battery:** from Settings, or estimated from the Elroq model (50 / 60 / 85).
- **More in Charging history.**
  - Each session's average power and cost.
  - kWh per session, AC and DC average power, the biggest session, the share of a full battery, and the total cost.
- **Settings › Charging:** price per kWh for AC and DC, and your usable battery size.

### Changed
- **The tab bar is docked to the bottom edge** like a native app instead of floating above it.
- Section switches are instant, so the header and tab bar never blur or shift.

## [2.6.0] – 2026-12-11

A full audit of every screen in dark, light and landscape, with and without the Škoda ID extras, using the official MyŠkoda app as a reference.

### Changed
- **Home**
  - **Lock, climate and charging are switches**, as in the official app. Each has a coloured badge: green when locked, amber when unlocked, accent when running. Honk, flash and wake are small buttons under them.
  - **"Updated yesterday at 10:25 PM"** instead of "13 h ago".
  - **The line under the battery doesn't repeat the status.** While charging it shows power, when full and km per hour. Otherwise it shows the limit.
  - **Tiles don't repeat the controls.** The climate tile is gone. The tiles are now charging plan, next departure (extras), distance and parked, and the parked tile takes the full row when the others pair up.
  - **Bigger car picture.** In landscape the car sits beside the battery.
- **Location** works like the official app's map:
  - A large map that is dark in dark mode.
  - The car's card under it: name, address, how long it's been parked and how far away you are.
  - Honk and flash (extras), directions in Google or Apple Maps, and a **share** button.
- **Car details**
  - Rows sit flush.
  - "Doors locked" is gone, since it repeated the lock state.
  - Window heating is a tag.
  - "Last reported" is a single line, plus any parts that lag behind.
- **Climate**
  - The card is called "Options".
  - Ventilation and auxiliary heating have one Start or Stop button that matches their state.
  - The cable row moved out.
  - No timers now shows as tags.
- **Charging**
  - The battery care tag no longer appears twice.
  - Every row has an icon.
  - Percentages are written the same everywhere (80%, not 80 %).
  - Shorter timer texts.
- **Times** have no leading zero anywhere (9:30 AM, not 09:30 AM).
- **Settings:** "Sign out completely" is a quiet outlined button.
- **About** names the car the way you named it and shows your key's real hourly limit. Its rows have even separators.
- **S-PIN prompt:** shorter.

### Fixed
- The start screen showed an empty tab bar and a fade over its footer.
- Switches were hard to see in light mode.
- Rows in sheets were spaced wider than rows in cards.
- Status chips inside card titles were shown in capitals.

## [2.5.1] – 2026-12-11

### Fixed
- **An empty box showed above Save** in Settings when the extras were on. Anything marked hidden now really stays hidden.
- **The close button had a focus ring** when a sheet opened on iPhone. Sheets no longer start with the close button selected.
- **A long Škoda ID email wrapped onto two lines.** The extras row now reads "Škoda ID", with the email on one shortened line under it.

## [2.5.0] – 2026-12-11

### Changed
- **One spacing system, applied everywhere.**
  - Spacing on a 4-point grid (4, 8, 12, 16, 20, 24).
  - Radii: 18 for blocks, 12 for controls, round for tags.
  - Heights: 44 for every button and field, 40 for the header buttons, 56 for tab bar items.
  - Fixed text sizes.
  - The header lines up with the content.
  - Cards, tiles and sheets share the same padding, and every row is at least 48 high.
- **Tags instead of sentences.**
  - **Charging:** time full, time left and km per hour while charging, a daily-driving hint, and the battery care level.
  - **API key:** expiry, requests left and VIN.
  - **About:** how it works, your data and credits.
  - **Start screen:** the footnote.
- **Toggles instead of forms.**
  - The Škoda ID extras are a single switch with the features they add as tags. Turning it on shows the sign-in fields and turning it off signs out.
  - The API key fields stay hidden until you tap **Change**.
- **No talk of the bridge in the app.** About no longer shows the bridge's version. Connection problems now say to check your internet connection. Your data is summed up as "No personal data kept".

## [2.4.2] – 2026-12-11

### Changed
- **Battery in health colours.** The percentage and the battery bar are green from 50%, amber from 20% and red below. While charging, the bar flows in the same colour.
- **Lock state in colour.** The lock control is green with a green padlock when the car is locked, and amber when it's unlocked.

### Fixed
- **Content showed through the header, the charging sub-tabs and the tab bar.** All three are solid now, the status-bar area above the header is covered, and the page fades out before it reaches the floating tab bar.

## [2.4.1] – 2026-12-11

### Changed
- **Tidier Settings.**
  - **Your car** (name and number plate, side by side) comes first.
  - **Škoda's official API** is now a single line with the key's last characters, its expiry date and the VIN. **Change** opens the fields for a new key only when you need them.
  - The extras text is shorter.
- **The bridge address is no longer in the app.** It comes from `config.js`, so there's nothing to set or show. A stored address is ignored unless it points to a local test bridge.

## [2.4.0] – 2026-12-11

### Changed
- **New dashboard.**
  - Big battery percentage and range, with a battery bar that marks the charge limit and flows while charging.
  - Round controls for lock, climate, charging and honk.
  - Four equal tiles that each open their section, without repeating what's already shown above them: climate, charging plan or next departure, where the car is parked, and the week's distance or odometer.
- **Fixed header and tab bar.** They stay in place on every screen and while scrolling. The header keeps one height everywhere and gets a hairline under it once you scroll, and section switches no longer redraw it.
- **Navigation.**
  - Each section and charging sub-view has its own address (#/charging/locations…), so the iPhone back swipe and the back button step back through where you've been.
  - Every section remembers how far you'd scrolled.
  - Tapping the current tab scrolls back to the top.
  - The header names the section you're in.
  - The tab bar floats, with the current section highlighted.
  - The charging sub-tabs stay pinned under the header.

## [2.3.0] – 2026-12-11

### Added
- **Light and dark mode.** A sun and moon switch at the top lights up the current mode and remembers your choice on this device. Until you choose, the app follows the phone's setting. It opens straight in the right mode with no flash, and the iPhone status bar matches.

### Changed
- **New blue colours:** deep navy with a blue-to-cyan accent in dark mode, and a crisp blue-white with a deeper blue accent in light mode. Status colours stay mint (good), amber (attention) and rose (stop).
- **New font: [Geist](https://vercel.com/font)**, a clean modern sans with sharper numbers, replacing Inter.

## [2.2.0] – 2026-12-11

### Changed
- **Leaner home screen (5S).**
  - **Sort:** the doors, service and vehicle cards moved off the dashboard.
  - **Set in order:** battery and range first, then one check line, the main actions, the location and two tiles.
  - **Shine:** the check line says **All good** or names what needs attention, such as an unlocked car, an open door, lights on, warning lights or service due. Tap it for **Car details**.
  - **Standardize:** every tile has the same layout.
- **New colours for 2027:** graphite layers, an electric cyan-to-mint accent on buttons, rings and selections, hairline borders and softer corners.

### Added
Everything Škoda's official API reports is now shown:
- **Charging:** km gained per hour, the clock time it's full, the reason when charging stops with an error, and whether the car is at a saved charging location.
- **Charging controls:** **when to charge** (now or cheaper hours, as the car offers) and the **AC current in amps** (5/10/13/32 A) on cars that take it.
- **Charging locations:** their **charging timers**, each with its own on/off switch, and whether "charge right away" is switched on.
- **Climate:** ventilation and auxiliary heating state, run time, target temperature and when it will be warm.
- **Car details:** door lock detail, window heating front and rear, the remote commands your car accepts, when the car last reported each part, and which parts Škoda doesn't offer for it.

## [2.1.0] – 2026-12-11

### Changed
- **Stays further inside Škoda's hourly request limit.**
  - Cached answers last longer as the hour's requests run low: twice as long past half, four times past three quarters.
  - The hour's **last 5 requests are kept for commands** and the check right after each one. Refreshes then show the last data with a note instead of spending them.
  - After a command, the app checks the car after 25 seconds and again after 2 minutes.

## [2.0.2] – 2026-12-11

### Added
- **Number plate and car name in Settings**, for when Škoda has none on file. They show in mySkoda only. Leave them empty to use Škoda's.

## [2.0.1] – 2026-12-10

### Added
- **Create an API key in MyŠkoda** button on the start screen and in Settings. It opens key management in the MyŠkoda app (version 8.16 or later).

## [2.0.0] – 2026-12-10

### Changed
- **mySkoda now uses Škoda's official [MyŠkoda Public API](https://public.api.connect.skoda-auto.cz/docs).** The community `myskoda` library that the bridge followed is end of life, because Škoda is switching its app interface off for unofficial clients.
  - You connect with an **API key** created in the MyŠkoda app plus the car's **VIN**. No password is needed.
  - The public API covers status, battery and range, odometer, the parked position, climate, auxiliary heating and ventilation, and charging with its settings and charging locations.
  - Its commands cover charging, climate, the charge limit and current, charging locations, auxiliary heating and ventilation.
- **Extras (optional):** the features the public API doesn't have yet still work if you also sign in with your Škoda ID: lock and unlock, honk & flash, wake, trips, charging history, departure timers, service, seat heating and camping mode. They are merged into the same screens. If that sign-in stops working, only the extras switch off and the app keeps running on the API key.
- **Respects Škoda's limit of about 20 requests per hour per car.**
  - The bridge caches answers and clears the cache after a command.
  - The app refreshes less often after commands.
  - When the limit is used up, the last data stays on screen.
  - Settings and About show the requests left and when the key expires.
  - The dashboard warns two weeks before the key expires.

### Added
- **Odometer** and **Cable** tiles on the dashboard when running on the API key alone.
- A note on the dashboard for anyone still signed in only with a Škoda ID, asking them to add an API key.
- Tests for the public API: data shapes, caching, commands, merging the extras, and expired or wrong keys.

### Upgrading
Open **Settings**, paste an API key from the MyŠkoda app and save. Your Škoda ID sign-in stays on as the extras.

## [1.12.2] – 2026-12-10

### Changed
- The refresh icon (and pull-to-refresh) **turns like a normal refresh** with Reduce Motion on too, a steady turn every 2.4 s instead of a fade, just as iOS's own spinners keep turning. Other animations still respect Reduce Motion.

## [1.12.1] – 2026-12-10

### Fixed
- **Trip times showed "Invalid Date" on iPhone.** Škoda sends times in several formats (sometimes just "17:05"); all are now read correctly.
- **The week still showed 0 km** because Škoda records no distance for this car at all: no km and no odometer readings, only time.
  - The app now keeps its own **odometer log** on the phone and works out the week's distance from it, marked "from odometer".
  - Until it has a reading from before the week started, the dashboard and Trips show **–** with a short explanation instead of a false 0.
- A trip whose distance isn't known shows "–" instead of "0 km". A trip with only an end point reads "To Afaias, Galatsi" instead of "? → …".

## [1.12.0] – 2026-12-10

### Fixed
- **This week still said 0 km.** Škoda's weekly summary (and its day-by-day figures) can leave the distance at 0 even after real driving. The bridge now also fetches the **individual trips** and takes each trip's distance from its odometer readings (end minus start). Each day uses the largest reliable figure.

### Added
- **Trip list on the Trips screen**: when, from → to, distance, time, consumption and battery at the start and end of each trip.
- Tests reproducing this car's case (summary says 0 km, the trip odometers don't).

## [1.11.6] – 2026-12-10

### Fixed
- **This week got stuck on "Loading".** The saved dashboard could replace the last known week with nothing, and pull-to-refresh cleared it. Now the last known week shows straight away and updates quietly every 10 minutes. If Škoda doesn't answer within 45 s, the tile says "Not available right now".
- **The update dot flickered.** It's now a steady dot, with no pulsing. With Reduce Motion on, the pulse had been running at frantic speed, fixed in 1.11.5.

## [1.11.5] – 2026-12-10

### Fixed
- **Refresh icon spun frantically on iPhones with Reduce Motion on.** The app's Reduce Motion setting shrank every animation to 0.01 ms, and a spinner that never stops then turns thousands of times a second. With Reduce Motion on, animations now play once and instantly, and busy indicators gently fade instead of spinning.

## [1.11.4] – 2026-12-10

### Changed
- **Refresh icon turns slowly and evenly:** one steady turn every 2.4 s. The easing in 1.11.3 made it whip round mid-turn.
- The pull-to-refresh arrow turns less as you pull.

## [1.11.3] – 2026-12-10

### Changed
- **Calmer refresh icon.** It turns once every 1.8 s with a gentle ease instead of once a second, and always finishes its turn, so quick refreshes no longer flicker. The pull-to-refresh and switch spinners are calmer too.

## [1.11.2] – 2026-12-10

### Fixed
- **Updates were unreliable.** GitHub lets phones keep the app's files for 10 minutes, so *Update now* (or reopening the app) could load the old version again, and the dot came back. Now:
  - the app always checks with GitHub whether a file has changed before using its saved copy (a quick "not modified" when nothing has);
  - *Update now* downloads every file fresh before reloading;
  - the offline layer itself updates without waiting on the cache.

## [1.11.1] – 2026-12-10

### Fixed
- Less empty space between the header and the picture of the car.
- This week: when Škoda reports time but no distance (car switched on, not driven), the tile says "switched on" instead of "driving".

## [1.11.0] – 2026-12-10

### Fixed
- **The top bar (car name, ⓘ, refresh, settings) scrolled away on iPhone.** It stays pinned again; the earlier fix for sideways scrolling also stopped iOS from pinning the header.
- **"This week: 0 km" next to "1 h 43 min driving".** Škoda's weekly total can read 0 while its day-by-day figures are right; the app and bridge now use the larger of the two.
- **"unknown" was shown when Škoda sent no time** (for example for the parked position). Now nothing is shown.

### Changed
- **Dashboard tidy-up:**
  - the Cabin tile is gone, as it repeated the Climate button;
  - the outside temperature moved to the summary line under the range;
  - Doors & windows also says whether the car is locked;
  - This week shows driving time and consumption together;
  - an odd last tile spans the full width instead of leaving a gap;
  - less empty space under the picture of the car;
  - Next departure is hidden when the car has no timers.

## [1.10.0] – 2026-12-10

### Added
- **Update check.** The app compares its version with the newest one published on GitHub Pages. It checks at launch, whenever you return to it, and every 30 minutes while open.
- When a new version is out, a **green dot appears on the ⓘ icon**. About then shows **Update available** with what's new, and an **Update now** button that clears the old copy and reloads.
- `docs/version.json` holds the published version and its notes. A test checks that it matches the app.

## [1.9.0] – 2026-12-10

### Added
- **Landscape layout** for phones held sideways:
  - the tabs move to a side rail, clear of the notch and Dynamic Island;
  - the dashboard shows the car and battery side by side, with tiles three across;
  - content flows in two columns;
  - the map fills the height;
  - the charging ring and climate dial shrink;
  - dialogs open as centred cards instead of bottom sheets.
- The installed app can rotate (it was locked to portrait).

### Fixed
- Section headers showed "unknown" when Škoda sent no timestamp; they now show nothing.

## [1.8.0] – 2026-12-10

Modern web-platform update for usability and speed.

### Added
- **Bottom sheets.** Settings, S-PIN, timer and location editors, and About slide up from the bottom like native iOS sheets. They have a grab handle; drag down or tap outside to close.
- **Instant feedback on commands:**
  - buttons and switches show *Sending…*, then *Waiting for car…*;
  - they can't be double-tapped while busy;
  - a switch flips back if the car refuses.
- **Smooth tab changes**, using the browser's View Transitions; switched off when Reduce Motion is on.
- **Live "updated … ago" times** that keep counting while the app is open.
- **Install hint** in Safari ("Share → Add to Home Screen"), shown until dismissed and never shown inside the installed app.

### Accessibility
- Buttons are at least 44 px (Apple's guideline), and the tabs are 48 px tall.
- VoiceOver labels on the icon buttons, and the current tab is announced.
- Visible focus rings when using a keyboard, none when tapping.

## [1.7.0] – 2026-12-10

### Added
- **Car status** on the dashboard, from Škoda's connection status:
  - the possible states are *Parked · standby*, *Plugged in · standby*, *Charging*, *Plugged in · holding charge*, *Heating/Cooling*, *Ready* (switched on), *Driving*, *Battery protection* and *Offline*;
  - tap the status for a short explanation.
- A notice when Škoda reports a **software update** for the car.

### Changed
- **About** is now an ⓘ icon in the top bar, also on the sign-in screen.

## [1.6.0] – 2026-12-10

### Added
- **About page**, reachable from the sign-in screen and from Settings. It shows:
  - the app and bridge versions, and whether the bridge is online;
  - your car's model and software;
  - how your data is handled;
  - credits;
  - links to GitHub, what's new, and reporting a problem.

### Removed
- The demo car.

## [1.5.0] – 2026-12-10

### Added
- **Seat heating** for the driver and passenger seats, and switches for **start climate when unlocked** and **run climate on battery**.
- **Minimum charge for departure timers**: the level the car charges to straight away (0–50%), set from the Timers screen.
- **Distance to the car** on the Location screen.

### Faster
- The app opens instantly on the **last-known status** and updates in the background.
- The bridge keeps the car's details (model, capabilities, picture) for 6 hours instead of fetching them on every refresh. Pull to refresh still fetches them again.
- The app connects early to the bridge and font servers.
- After a command, the app checks back after 8, 20 and 45 seconds, instead of once after 15.

### Fixed
- **No more random sign-outs** when Škoda's sign-in key expired. The app renews it once before sending its requests, instead of several requests racing to renew it.
- **Offline**: the app shows the last-known status with an "Offline" note instead of an error.
- At most three notifications are shown at once.

## [1.4.0] – 2026-12-10

### Added
- **Home dashboard** with everything important on one screen:
  - battery, range and what charging is doing (power, and the time it reaches your limit);
  - one-tap **Lock**, **Climate** and **Charge** buttons;
  - tiles for the cabin, where the car is parked, doors & windows, the next departure, service and this week's driving, each opening its full screen.
- **Home-screen icon** on iPhone and Android (PNG icons; iOS ignores SVG ones).
- A detailed side view of an electric SUV with the Elroq's proportions, shown when Škoda sends no picture of your car:
  - metallic paint and tinted glass;
  - slim light strip and flush handles;
  - aero wheels with brake discs;
  - a charging port that glows while charging.
- The dashboard shows **Škoda's own picture of your car**. The bridge now also finds it in Škoda's layered "composite" renders.
- **Pull down to refresh** on every screen.
- The app reopens on the tab you used last.
- The font and map library are kept offline, so the app opens without a connection.

### Fixed
- **The page no longer slides or wobbles sideways** on iPhone:
  - text boxes use 16 px, so iOS stops zooming in when you tap them;
  - sideways scrolling and bouncing are switched off;
  - big numbers shrink to fit small screens, and long addresses wrap.
- Buttons respond instantly: no double-tap zoom, no text-selection bubbles, and no highlights stuck after a tap.
- The page behind an open sheet no longer scrolls.
- Directions open in Apple Maps.
- The map showed "API key required". The Location screen now shows **Google Maps** (no key needed), with directions in Google Maps or Apple Maps.

## [1.3.0] – 2026-12-10

### Changed
- The bridge is now a **Cloudflare Worker** in `worker/`. It is free, never sleeps, and Cloudflare deploys it from this repository automatically.
- The bridge stores nothing. The app keeps Škoda's sign-in keys, and the bridge renews them when needed.

### Removed
- The Python/Docker bridge and the Koyeb instructions.

### Added
- Tests that run the bridge against a simulated Škoda: sign-in, key renewal, data and every command.

## [1.2.0] – 2026-12-10

Sign in with your Škoda ID. Nothing else to set up.

### Added
- **Sign-in screen**: use the same email and password as the MyŠkoda app. Wrong-password and "accept new terms" messages are clear.
- The password is never stored. The iPhone keeps Škoda's sign-in key, the app stays signed in, and **Sign out** is in Settings.
- The bridge serves any number of accounts, keeps sessions in memory only, and restores them automatically after a restart or sleep.
- Setup for running the bridge free on Koyeb with no settings or secrets. The README walks through it and adding the app to the iPhone.
- A "Waking up the bridge…" notice while the bridge starts from sleep.

### Changed
- The access token and the bridge's stored email and password are gone. The bridge address moved to **Advanced** and comes from `docs/config.js` by default.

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
- "Works with Škoda Connect" label on the welcome and settings screens.
- Changelog, and a README with screenshots of the new screens and update instructions.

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

[3.0.6]: https://github.com/dtheofilopoulos/mySkoda/compare/v3.0.5...v3.0.6
[3.0.5]: https://github.com/dtheofilopoulos/mySkoda/compare/v3.0.4...v3.0.5
[3.0.4]: https://github.com/dtheofilopoulos/mySkoda/compare/v3.0.3...v3.0.4
[3.0.3]: https://github.com/dtheofilopoulos/mySkoda/compare/v3.0.2...v3.0.3
[3.0.2]: https://github.com/dtheofilopoulos/mySkoda/compare/v3.0.1...v3.0.2
[3.0.1]: https://github.com/dtheofilopoulos/mySkoda/compare/v3.0.0...v3.0.1
[3.0.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.7.1...v3.0.0
[2.7.1]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.7.0...v2.7.1
[2.7.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.6.0...v2.7.0
[2.6.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.5.1...v2.6.0
[2.5.1]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.5.0...v2.5.1
[2.5.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.4.2...v2.5.0
[2.4.2]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.4.1...v2.4.2
[2.4.1]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.4.0...v2.4.1
[2.4.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.3.0...v2.4.0
[2.3.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.0.2...v2.1.0
[2.0.2]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/dtheofilopoulos/mySkoda/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.12.2...v2.0.0
[1.12.2]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.12.1...v1.12.2
[1.12.1]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.12.0...v1.12.1
[1.12.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.11.6...v1.12.0
[1.11.6]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.11.5...v1.11.6
[1.11.5]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.11.4...v1.11.5
[1.11.4]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.11.3...v1.11.4
[1.11.3]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.11.2...v1.11.3
[1.11.2]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.11.1...v1.11.2
[1.11.1]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.11.0...v1.11.1
[1.11.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.10.0...v1.11.0
[1.10.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.9.0...v1.10.0
[1.9.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.8.0...v1.9.0
[1.8.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/dtheofilopoulos/mySkoda/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/dtheofilopoulos/mySkoda/compare/63e078d...v1.1.0
[1.0.0]: https://github.com/dtheofilopoulos/mySkoda/commit/63e078d
