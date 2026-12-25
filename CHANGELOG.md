# Changelog

All notable changes to mySkoda. Versions follow [semantic versioning](https://semver.org).

## [Unreleased]

## [2.3.0] – 2026-12-25

### Fixed
- **Old app files left on the phone** after updates are now removed.
- **Read-only links** can only be switched off by the car's owner, not by whoever has the link.
- **Failed sign-ins** are limited: 8 from one address in 15 minutes.
- **Lock, unlock, honk and flash** now use Škoda's current route (the MyŠkoda app moved them to a newer version with a renamed S-PIN field). The bridge falls back to the older route only when Škoda says the newer one isn't there, so the car never gets the same command twice. Found by comparing with vwgroup-connect-ha, which decodes the MyŠkoda app itself.
- **Accessibility**, checked with axe on every screen in both themes:
  - icons no longer read out as unnamed pictures;
  - buttons say what they show;
  - sheets have names;
  - lists hold only list items;
  - text colours meet the contrast for reading, in the light theme (greens, the accent blue, warnings) and on red buttons in the dark one.
- **Every button, switch and choice tapped**, on every tab and in every sheet, with and without the Škoda ID sign-in. What that found:
  - **Sign out completely** now asks first. It also says that it ends the read-only links and the calendar feed, and it now removes the Face ID S-PIN from the phone. Your logs and trips stay.
  - **Trips you drove**: the pager now names the week or month on show ("This week · Dec 14 – Dec 20", or the dates of an earlier week), even when that week has no trips.
  - **A second change while the car is still confirming the first** (say 10 A, then 13 A) was dropped without a word. It now says to try again in a moment.
  - **Sharing**: if sharing or copying fails, the app now says so. Closing the share sheet isn't counted as a failure.
  - **Sync code**: if copying fails, the app says so, and you can select the code to copy it by hand.
- **Backups** no longer carry this phone's caches and sync bookkeeping (map tiles, prices, the sync state). They are smaller, and restoring an old one can't confuse sync.
- **Reports**: the car picture no longer relies on a script the report viewer blocks.
- **Very long trips in Plan a trip**: past 12 charging stops, the plan stopped adding stops and could show arriving below empty. It now plans up to 40 stops, and if it still can't reach the end it says where it has no charger in reach instead. Found with 20,000 made-up trips checked stop by stop: none now arrives at a stop under your minimum or at the destination under your spare.
- **Google Maps and more than nine stops**: Google Maps only takes nine, so the plan now names the stops it leaves out for you to add on the way.
- **Read-only links**: a link made with an odd expiry no longer fails; it just doesn't expire.
- **Climate dial on the iPhone**: Safari mis-sized the dial's insides. "Temperature", "Outside" and "Windows" vanished, and 21.5° ran under the +. The dial now measures its own width and sizes everything from that, and a half degree is set a little smaller so it fits between − and +. The Club check-in days no longer rely on the same Safari feature.
- **Every screen size**, checked page by page and sheet by sheet from an iPhone SE to an iPad and a desktop:
  - the climate dial scales as a whole, so the −/+ stay clear of the ring and the window button sits in its gap, and it grows on bigger screens;
  - the back label in the top bar no longer runs into the car's name (on narrow phones it's just the arrow);
  - the "Where to?" search field stays inside its card;
  - the Škoda Club check-in days fit on narrow phones;
  - a value beside a label wraps instead of cutting the label ("Consumption" was "Consumpti/on");
  - sheet titles show in full on narrow phones;
  - the car on the Car tab is sized from the screen width.
- **Send to the car (beta)**: Škoda refused every route form we tried. A destination now goes to the car the way the MyŠkoda app itself sends one, read from the app rather than guessed. A route with charging stops still tries the likely forms, starting with the app's own place shape; if none is taken, the destination goes on its own and the app names the stops to add in the car. After that, only one route form is tried before the destination.
- **Drive time missing in Plan a trip**: when the free route server was busy, the plan showed "—" for the drive and guessed the distance. It now asks a second free route server (OpenStreetMap Germany's), and only if neither answers estimates the distance and the drive time, says so, and swaps in the real road once it comes through. A trip typed as a distance gets an estimated drive time too.
- **Battery in Plan a trip**: it showed what you need with the spare you keep added in ("24 %" for 9 km across Athens). It now shows what the trip itself uses ("3 %") and what you'd arrive with ("arrive with 56 %"); past a full battery, the energy in kWh and how many batteries' worth. The spare still decides whether you can just go.
- **The app restarted by itself** with device sync on: each device's own caches (fuel prices, charger memory, toll list and others) were synced too, and a background sync that brought anything new restarted the app, so two devices (or the Home Screen app and Safari) kept restarting each other. Caches no longer sync, and a background sync never restarts the app: what it brings takes effect the next time the app opens.
- **No update restart while you're using the app**: a newer build is taken in only as the app opens, or when you come back to it after 5 minutes or more away.
- **Starting after an update could stop at a blank screen**: the phone could keep an earlier copy of the page, which named app files a newer release had already removed. Now the page comes from the web first (the copy on the phone only offline, or after 4 seconds without an answer), the app files of the last 14 days of releases stay published, and a part that won't load starts the app again, fresh. If the app's code doesn't load at all, it clears mySkoda's own cached files and starts once more; if even that fails, it says so with a Try again button instead of a blank screen.

### Added
- **Tests on every push** (on GitHub, and on your computer the same way):
  - the bridge;
  - the app's arithmetic: charging stops on thousands of made-up trips, charging times, tolls, hills and speed, weather, goals, holidays;
  - the built app opened in Chromium and in **WebKit, Safari's engine**, on three phone sizes. It checks every tab and sheet for script errors, overflow, the top bar, the climate dial and accessibility.
- **Overnight is ready for tomorrow's trip**: when a saved trip leaving by tomorrow evening needs more than 80 %, Overnight charges for it and goes back to 80 % afterwards.
- **A full stop on the way**: when every point at a planned charging stop is taken right now (Greece's live registry), the plan offers the closest stop on that stretch with a free one, one tap away.
- **Your own winter in the plan**: once Insights has enough days of your driving against the temperature, a trip's cold-weather extra comes from your car's own curve rather than a general estimate ("with the weather as your car takes it").
- **Avoid tolls** (Trip options in Plan a trip): the whole plan takes the toll-free road, so the distance, drive time, battery, charging stops, weather and tolls are worked out for it, and Google Maps or Apple Maps opens with tolls avoided. It stays on for the next plan until you turn it off.
- **Škoda Club** (Car details, or Find): your points, your badges, the challenges and rewards, and the daily check-in with this week's days, one tap to check in (beta: Škoda never published what its app sends for it).

### Changed
- **The weekly toll update** runs on the current GitHub Actions (Node 24).
- **Plan a trip leaves now by default**: a new plan starts on Now; tap Later to pick when you leave. Saved trips keep their own date.
- **"Where to?" one tap shorter**: on the Planner (a clear search field in the card) and on the Location map you type the place right there; pick it from the suggestions and the plan for it opens straight away, with the route, battery, stops and cost already worked out. "Plan by distance instead" is still there for a trip without a place.
- **Climate as a ring**: the cabin temperature on a ring from cold blue to warm red with the setting marked, − and + either side or drag round it, the outside temperature under it, the window heating in its gap, and one big Start (or Stop) button.
- **Location map first**: the map edge to edge, showing the walk from you to the car when you're near it; "Where to?" and quick chips (Plan a trip, Chargers, How far, Parking note) on top of it; the car at the bottom with its address and how far away, Honk and Flash, walking directions and share.
- **The car, bigger**: on a phone held upright the car on the dashboard is shown large, its front in view and the rest running off the edge.
- **A cleaner bar at the top**: About on the left; Find and Settings on the right, all three at one size, and the car's name centred between them. The refresh button is gone: pull down on any page to refresh.

## [2.2.0] – 2026-12-14

### Added
- **Send the trip to Apple Maps or Google Maps**: two buttons under the trip, your usual app first, each opening the route with the charging stop on the way, so it shows on the car's screen through CarPlay. For the car's own navigation, see the beta below.
- **Charging stops for the whole trip, leg after leg**: when the battery won't reach, the plan picks the first stop as far along as is safe, charges to 80 % there, then the next, until the destination is in reach. Service areas (ΣΕΑ), your networks and faster chargers come first; ones with nothing free, across the road or off it come last. Each stop shows when you arrive with what charge and about how long to 80 %, with other chargers to pick from (the later stops follow your choice), and Apple Maps and Google Maps open the route with every stop. In Greece the whole national registry along the road is checked at once.
- **The trip on a map**: Google Maps shows the whole route through every charging stop; switch to the plan map to see the toll stations too.
- **Avoiding tolls, compared**: when a trip has tolls, the plan works out the same trip without them: how much longer, and what it really saves once the extra charging is counted.
- **The best time to set off**: the plan weighs the usual traffic (weekday rush hours in Athens, Thessaloniki, Patras and Heraklion, Friday afternoons out of Athens, Sunday evenings back in, and the exodus before Easter, Whitsun, Clean Monday, 15 August, Christmas, New Year and the other holidays, with Orthodox Easter worked out each year), bad weather on the way and the energy the weather costs, from three hours earlier to four later, and suggests the best time with why ("misses the traffic around Athens, about 20 min; no rain on the way"). Tap to plan for then. The usual traffic at your time is shown and counted in the arrival time. It's typical traffic, not live: live traffic needs a paid map service. On a cold day the plan also suggests keeping 20 % to spare, as Škoda's battery engineers advise.
- **Stops where points are usually free**: chargers the app has often seen busy around the time you'd get there count against them when the stops are picked, and say so.
- **On the way**: while you're on a saved trip, the dashboard shows the next charging stop, how far, and the charge you'd get there with now, warns you if that's below your spare (with the chargers near the car), and links straight to the stop and the rest of the route. Half an hour out, it reminds you to set the stop in the car's own navigation so the battery warms up for fast charging.
- **Spoken tips**: those recommendations read out through the car (CarPlay or Bluetooth) while mySkoda is open, with a mute button on the card and a switch in Settings › Using the app.
- **Your trip on family links**: saving a dated trip puts it on your read-only links, so family sees where you're going, the charging stops (crossed off as you pass them), how far is left and when you should get there.
- **The climate counts in every trip**: what heating or air conditioning draws to keep the cabin at your temperature (from the car's climate setting) in the weather on the way, by the hour on the road, against how your usual consumption was measured, so the stops and the charge you'll arrive with follow it. The plan shows it ("Climate at 21 °C: about 20 kWh, 2.5 kW at 1 °C"); a cooler cabin means more range. Saved trips and the on-the-way card use it too.
- **Trip plan as PDF**: the whole plan in the same report look as the others: the car, distance, drive, arrival, stops and cost, then each stop with the battery when you arrive, what to charge to, how long and when you'll be there, then the tolls; with the weather, the climate, traffic, a better time to leave and the battery warm-up tip.
- **Every road counted for what it is**: a plan now takes the hills on the way (the height of the road from Open-Meteo: climbing costs, a descent gives about two thirds back), the speed of each stretch (a motorway takes far more than a mountain road, so the charge at each stop follows where the fast and the steep parts are), the people and luggage on board and a roof box or bikes (Plan a trip › Trip options). The trip's energy, the battery at every stop, where the stops fall and the morning check of a saved trip all follow; "On the road" says what the road itself adds. The way back of a return trip counts its hills the other way.
- **Each stop at its own price**: the trip's cost uses the price each charger declares in Greece's registry, and your fast-charging price only where there's none.
- **Climate on the way, on or off** (Plan a trip › Trip options): with it off, no heating or air conditioning is counted, so the trip takes less than your usual consumption (which had it in) and the stops follow; "On the road" says so, and so does the trip plan PDF. Saved trips keep it for the morning check.
- **A heat pump, if the car has one** (Settings): heating then counts for about half in the cold.
- **Next year's tolls**: a trip on or after 1 January uses the 2027 prices the operators have announced (Attiki Odos, Nea Odos, Kentriki Odos, Olympia Odos, Moreas; Egnatia stays the same), and says which operators haven't announced theirs yet. DrivEV Green and the bridge's Green e-pass are counted for this year only until they're announced again.
- More toll stations priced: the E65's Oxyneia, the Egnatia border and Serres stations and the Aktio tunnel; a booth with no name standing in a priced station takes that station's price; the Dardanelles bridge is no longer taken for Greece. A long straight stretch of road no longer misses a station in the middle of it. Side stations on slip roads now count only where you get on or off: a trip straight along the motorway was being charged for every ramp it passed (Athens to Patras came to €15.50 instead of the published €13.80).
- **Apple Maps or Google Maps, without tolls**: the "Avoiding tolls" comparison has a button for each that opens the trip with tolls avoided already switched on. Google Maps gets up to nine stops.
- The weekly toll list checks itself against five real roads (Athens to Thessaloniki, Patras and Kalamata, Antirrio to Ioannina, Egnatia end to end) and prints what each adds up to.
- **Send to the car's navigation (beta)**: a button under the trip sends the destination and the charging stops to the car's own navigation through the request MyŠkoda itself uses. Škoda never published what goes in it, so the bridge tries the likely forms, likeliest first, led by what Škoda's refusals name: at most 8 requests for one tap, stopping at once on anything but "wrong form", and remembering the one that worked. It needs the Škoda ID sign-in, changes nothing in the car when refused, and says plainly what happened, with Škoda's answer to copy when it didn't work.
- **Škoda account** (Car details): who can use the car (the main user and the guests it's shared with, with Remove for a guest, asked twice), the favourite places the car's navigation lists (with directions and remove), and the owner's manual for your car. Needs the Škoda ID sign-in.
- **Save as favourites in the car (beta)**: Plan a trip can put the destination and the charging stops among your Škoda favourite places, to pick in the car's navigation. Places already there are skipped. Reading favourites is as Škoda's app does it; adding is a careful guess (at most 5 requests to find the form, which is then remembered).
- **Goals move up once you reach them**: a distance goal goes up by about 15 % (at least 50 km) the moment this month's driving reaches it, again and again, so it always sits just ahead of you; an efficiency goal is judged on the whole month once it's over (at least 100 km driven) and then asks for 0.5 kWh/100 km less (never below 11). Each one is celebrated, and Badges shows how often a goal was reached.
- **A back button wherever you jumped from**: a sheet opened from another sheet (Car details › Škoda account, Settings › Your cars…) has a back button that returns to it as you left it, what you'd typed and where you'd scrolled included; it goes when the sheet is closed. A jump from one section to another (the battery to Charging, a card to Trips, a sheet's link to a page) puts a back button on the page you land on, which returns to where you were, with the sheet you had open there. Tapping a tab or swiping between sections is moving around, not a jump, so no back button there. In Plan a trip, "Settings" in the notes now opens Settings, with the way back to your plan.
- **Face ID instead of the S-PIN** (opt-in, Settings › Privacy and security): type the S-PIN once, and from then on unlocking, locking and auxiliary heating ask only for Face ID. Web apps can't reach Face ID directly, so a passkey on the phone does it: after Face ID it gives a secret (the PRF extension, iOS 18 or later) that becomes the key the S-PIN is encrypted with. The key is never stored, the S-PIN never in plain text, never in backups or sync. "Type the S-PIN" stays one tap away; switching it off forgets the S-PIN.
- **Door to door**: with charging stops, the trip's time is now the whole of it: driving, the usual traffic and every stop (charging plus about 8 minutes to get in and out), shown as "8 h driving + 11 min usual traffic + 1 h 18 min at 2 charging stops". The arrival time, the trip plan PDF and the calendar use it, and the note under Apple Maps and Google Maps says their own arrival time leaves the charging out.
- **Find anything**: the magnifier at the top of every section searches all of mySkoda (sections, trips, reports, car papers, every part of Settings) by the words you'd use: "epass" opens Settings at Motorway tolls, "logbook" your driven trips, "guests" the Škoda account. Light and dark mode moved to Settings › Appearance to make room.
- **Check it's you before car commands**: while the car is parked and locked, starting the climate, window heating, the horn and lights, the fan or waking the car first asks for Face ID (with a passkey kept on this phone; a confirmation where Face ID isn't available), saying what the command will do. Unlocking always asks, then still needs your S-PIN. One check covers the next minute (a scene with several steps asks once). Siri and Shortcuts links go through the same check. Settings › Check it's you before car commands.

### Changed
- **Face ID runs straight away**: a command that needs Face ID (or your S-PIN by Face ID) starts it from your tap, with no extra confirmation step; if it doesn't go through, one tap to try again (or to type the S-PIN).
- **Pit stops only means on your way**: only fast chargers on your side of the road (Greece drives on the right) and within 250 m of it, like a motorway service area, so no stop across the motorway or down a side road. With Pit stops only off, a charger across the road is labelled "on the other side of the road".
- **Your charging networks decide the stops**: whenever one of the networks you picked in Settings (now also InCharge, besides PPC blue and EKO Charge&Go) is in reach on a stretch, the stop is one of theirs; only where none is does the plan fall back to others, and says so.
- **A minimum charge at every stop**: Plan a trip › Trip options › "Min at stop" (15–30 %, 20 % to start, never below your spare). Every charging stop is picked so you pull in with at least that much; only the last leg to your destination goes down to the spare. The on-the-way card warns against the same minimum.
- **At least 80 % at every stop**: each charging stop charges to 80 % or more (Plan a trip › Trip options › Charge to: 80, 90 or 100 %), higher where the stretch after needs it or where charging more saves a whole stop. Stops are spaced for that charge, so they come further apart.
- **No needless first stops**: a charger of your network only takes priority when it's in the second half of a stretch, and a stop the battery doesn't need (like one after 64 km arriving with 78 %) is left out, including the first one.
- **The version on the splash screen**, under the name.
- **"Road trip" and "Full charge for the next trip" know your saved trip**: with a trip coming up in the next day and a half, they raise the limit only to what it needs (say 90 % for Thessaloniki) and put it back after you leave; full only when no trip is saved, and not shown when the trip is covered already.
- **The morning check of a saved trip counts the climate too**, at your cabin temperature, the same way as the planner.
- Plan a trip: the other chargers on a stretch fold away under the one chosen, and the dashboard offers to set your e-pass, networks and prices once ("Make trip plans yours").
- **Updates arrive on the first open**: each build now carries its own id, so a phone on an older build of the same version moves to the new one by itself (once, when no sheet is open) instead of only the second time the app is opened.
- Printing a report from its preview now asks the printer for A4 too (the PDFs were already A4), so a printer set to Letter doesn't shrink or cut the page.
- **Trips is now the Planner**: the last tab plans first (Where to? and your saved trips), with your driven trips and logbook next to them. It shows even with only the API key, since planning doesn't need the Škoda ID sign-in; old links to Trips still work.
- **Plan a trip, tighter**: One way / Return and Now / Later side by side under the destination; **trip options at the top** as chips of what's set (spare, stops from–to, climate, people, luggage, roof load, pit stops), opening to compact controls; the extra energy (climate, the road, the weather) in one row that opens to the details; Apple Maps and Google Maps first, then small buttons for the car (beta), its favourites (beta) and the PDF; shorter notes.

### Removed
- **Lock with Face ID** for the whole app: it needed iPhone's passkey sheet every time you opened mySkoda. Face ID now guards what matters: the commands that open the car or use its battery.

## [2.1.1] – 2026-12-13

### Added
- **Motorway tolls** in trip plans (Greece): the toll stations on the road, from OpenStreetMap, priced at the operators' 2026 prices for a car, one charge per entry on Attiki Odos, both ways on a return trip. Tap for the stations one by one. Saved trips, the trip share text and the calendar show the tolls too.
- **Your e-pass** (Settings › Motorway tolls, set once): pick the passes you have. Any pass opens the e-pass lanes everywhere, but discounts only count with the motorway's own pass, so DrivEV Green shows only with a Nea Odos or Kentriki Odos pass, and the Green e-pass only with a Rio–Antirrio bridge pass.
- Toll prices for the whole of Egnatia Odos (main and side stations, 2026) and the side stations of Nea Odos, Kentriki Odos (A1 and E65), Aegean Motorway, Olympia Odos and Moreas: about 9 in 10 of Greece's toll stations now have a price. Fast Pass shops and booths across the borders are left out.
- Toll stations whose OpenStreetMap name carries a price (many Egnatia side stations) use it, marked as such; stations in Turkey and North Macedonia, caught by the box around Greece, are left out.
- The toll stations ship with the app as `tolls.json`, rebuilt every Monday from OpenStreetMap by a GitHub workflow (and whenever the prices change), so the tolls show at once. If the file is missing, the phone asks OpenStreetMap itself, with a second server if the first is busy; if neither answers, the plan says so.

### Changed
- **Plan a trip, rearranged around the answer**: a "Your trip" card says first whether the car is ready (Ready to go, Charge to X % first with when to plug in, or Stop to charge on the way and where), then distance, drive time and arrival, battery needed against now, and what the trip costs (charging at your home price, the fast-charge part at your DC price, plus tolls). Set the charge limit and Directions (with the charging stop) right under it; then the charging stop, then weather and tolls together under "On the road", then saving; spare and Pit stops only under "Trip options".
- **Every page in a clearer order**: Charging puts the charge limit (with Full charge for the next trip) right under the battery, then when to charge, the live session, the car's charging settings and the insights last; Climate puts the climate timers before the settings; Location puts the parking note, ticket and chargers near the car before the range map; Settings goes Your car, Charging and costs, Motorway tolls, Notifications, the Škoda connection, then the app's look and privacy, and your data last.
- The trip planner asks for the road once, for the distance, weather, tolls and charging stops together.

## [2.1.0] – 2026-12-12

### Added
- **Swipe a row to delete it**, like in Mail: saved trips, car documents, maintenance reminders and the service log. Every delete has **Undo** for a few seconds (a document's photos go only if you don't undo).
- **Hold for more**: hold a saved trip for Edit, Same trip next week, Directions, Share or Delete; hold the battery on the dashboard to start or stop charging or set the limit to 80 % or 100 %.
- **Share a trip**: when you leave, when you'll arrive, the distance and any charging stop, with directions.
- **Siri and Shortcuts** (Settings › Using the app): links that warm up the car, stop the climate, start or stop charging, or set the limit. Put one in a Shortcut and say "Hey Siri, warm up the car", or run it from the Home Screen or the Action Button. They only work in your own mySkoda.
- **Paste an address** you just copied straight into the trip planner.
- **Follows your iPhone**: Larger Text makes the app's content bigger (within limits, so layouts hold), and Reduce Motion turns off page animations.
- **The keyboard's Return key** goes to the next field and closes the keyboard on the last one.
- **Swipe between tabs**: swipe left or right anywhere on Car, Climate, Charging, Location or Trips to go to the next one; like turning pages: as you drag, this tab's content moves with your finger and the next tab's comes in beside it; let go past a third of the way, or flick, and it settles on the next tab at the speed you swiped, otherwise it springs back. The header and tab bar stay put, and every tab is ready from the start, so it works from any tab. Maps, sliders, switches and rows that scroll sideways keep their own swipes, and so do the screen edges. In Reports, swipe for the month before or after.
- **Real PDF files** for every report: Share hands over a .pdf straight away (to Mail, Files, WhatsApp), Print stays next to it. Every page has your car, its details, the key figures, a table with totals, page numbers and when it was made; Greek place names print properly.
  - **Monthly report** (Reports › Month): distance, consumption, cost per 100 km and how they compare with the month before and last year, charging, savings, CO₂, and where your charging money went.
  - **Annual report** (Reports › Last 12 months): month by month, with totals, the busiest month, the longest trip and winter against summer.
  - **Charging history** (Charging › History) and the **trip logbook** (Trips) as PDF instead of CSV files.
- **Your car in Outlook**: the calendar now adds to Outlook (personal, or work and school with Microsoft 365), Apple Calendar or Google Calendar, or any calendar by link. It has planned trips (with where to, the charge they need and a reminder 30 minutes before), a "plug in" reminder the evening before when a trip needs charging, the service and oil service (reminder two weeks before), documents running out (a month before) and your upkeep reminders (a week before).
- **Planned trips keep up with you**, without opening the app:
  - The bridge works each trip out again from the car's own range estimate (it follows how you've been driving lately and the cold), and never asks for less than the plan.
  - A trip set to charge automatically gets its limit worked out again when it's set the evening before, and checked once more 4 hours before you leave: if the forecast or your driving now needs more, the limit goes up and you're told why.
  - The trip planner uses what your car actually uses at that road's speed (motorway or town, from your own trips) instead of only this week's average, and says which.
  - Saved trips in the coming week get a fresh forecast every few hours, so "Ready" or "Charge to 80 %" in the list stays current.
- **Awards, like the Apple Watch's**, as badges in bronze to platinum like the rest: Perfect week (drive every day, Monday to Sunday), New day record, Efficiency record (your most efficient week yet), Perfect charging month (every charge stopping at 85 % or less) and Anniversary. Each level asks for more of them (like 1, 5, 20 and 52 perfect weeks).
- **Limited editions**, earned only on the day: New Year's drive, Earth Day, World EV Day and Holiday drive (24–26 December), with a higher level for each year you do it again. They appear in the month before, and stay once you have them.
- **Days on the road** badge: drive on 30, 100, 365 and 1,000 different days.
- **This week's fuel price where the car is**: the "versus a petrol car" figures (savings, cost per km, CO₂, the monthly story) use this week's price in the country the car is in, from the European Commission's Weekly Oil Bulletin (all EU countries, free, updated weekly; your bridge reads it at most twice a day and keeps the last copy). Outside the EU, or with it switched off, your own price is used. Compare with a petrol or a diesel car: Reports › Compared with.
- **Weather on the way**, in the trip planner: snow, ice, thunderstorms, heavy rain, strong wind and fog where and when you'd pass them (like "Snow near Lamia, around 9:00"), for leaving now or at the time you set. Cold, rain and a headwind take more energy, so what you'll need and "Needs a stop" allow for it. Saved trips keep the road, and 15 minutes before you leave the notification checks the forecast again and mentions anything to watch for. From Open-Meteo, free.
- **"Reached a level" notification**: pick a level (like 80 %) and get told when the car passes it while it keeps charging to your limit. Under Notifications › Charging.
- **A splash screen** while the app opens, with the app icon and "Architected and designed by Dionysios Theofilopoulos". It shows straight away, stays just under a second, and covers the app getting ready.
- **A heads-up before you usually leave**: the app learns from your trips when you normally set off on each weekday, and 20 minutes before, a notification gives the battery, the range and the temperature (tap it to warm or cool the cabin). It's under Notifications › Your day, and it's on if you already have notifications.
- **What charging really cost, by network**: Reports shows where each month's charging money went (Home, PPC blue, EKO and so on), with the registry's price for each public charger. The bridge notes where the car charges while notifications are on, so it fills in from now on. The month's energy cost uses these real prices.
- **Charger memory**: every time the app sees a charger's live status in Greece's registry, it notes whether it was busy or out of order. Your saved chargers are checked each time you open the app. Over a few weeks, chargers show "Often busy around 6 pm", "Often busy around now" or "Out of order when last seen", in Location and the trip planner.
- **Charging stop, yes or no**: 15 minutes before a saved trip, a notification says whether today's battery is enough, so you can skip the stop, or where to stop (the charger you picked in the planner is now saved with the trip). Also under Notifications › Your day.

### Changed
- **What's new** lists today's additions first: reports as PDF, your car in Outlook, awards and trip plans that keep up.
- **Everything sorted into clear groups**:
  - Dashboard: Quick actions, then Your car (charging plan, where it's parked), Plan ahead (next trip, next departure) and Your driving (this week, reports, badges, insights).
  - Settings: battery size and official range moved to Your car; Appearance is now just theme and icon; the app-icon count and the maps app are under Using the app; Face ID and privacy mode under Privacy and security; the Škoda key and the Škoda ID sign-in sit together; prices, night hours, your charging networks and the budget are under Charging and costs.
  - Charging › Now: charge limit, when to charge and plan ahead first, then the insights, then the car's own charging settings (renamed from "Settings", which was easy to confuse with the app's).
  - Climate: Heating and air (window heating, ventilation, auxiliary and seat heating) apart from When climate runs (start when unlocked, run on battery).
  - Car details: Right now, Service, Paperwork and upkeep, then the vehicle's facts, software, equipment and Škoda Club. Every row has an icon.
- **Reports look the part**: the trip logbook and the home charging statement share one design, with your car from the dashboard, its name, plate, model, VIN and odometer, the key figures in boxes (trips, km, business and private, driving time, energy cost; sessions, kWh, cost, average price), readable dates, "–" for what Škoda didn't record, and when the report was made. The shared file has the car picture inside it, so it looks the same anywhere.
- **Your car on Reports, Insights and the monthly story**, as on the dashboard; the shared story picture has it too.
- **Notifications that read at a glance, on the Apple Watch too**: the key fact comes first, in the title (like "Charged · 100 % · 367 km", "Battery low · 18 % · 60 km", "Unlocked · El Rocky"), with the details underneath. Left unlocked and open at the same time is one alert instead of two.
- **Switching tabs is quicker**: behind the splash, the app builds each tab once, so the first visit to Climate, Charging, Location or Trips opens like a return visit. Those tabs only ask for your location, load maps and chargers, or fetch trips once you actually open them.
- **The tab you're on** shows a filled icon in the accent colour, so it stands out from the outlined ones. Trips now uses a map icon.
- **Numbers read the same everywhere**: a space before % and °C throughout ("80 %", "21 °C"), and no ".0" on whole temperatures ("21 °C", not "21.0 °C").
- **Car details**: Software, Model, Odometer and VIN have icons like the rest of the list.
- **Requests can't hang**: calls to your bridge give up after a minute (two for commands) with a clear message, and weather, maps, routes and fuel prices after 20 seconds, instead of spinning forever on a bad connection.
- **Messages after Save and other actions** are a small pill just above the tabs, in the app's colours with a coloured icon, instead of a full-width green bar at the top. They go after about 2 seconds (errors stay longer), and you can swipe them away.
- **Opens faster**: the app starts from the copy on your phone instead of waiting for GitHub first (updates still arrive in the background), the dashboard loads with the app instead of after it, and the app starts with half as much of its own code to load. Each sheet loads when you first open it, and ahead of time once the app is idle.
- **The car is the app icon again**, with the charging bolt as the option in Settings › Appearance.
- **The number on the app icon** now counts the notifications you haven't seen yet (opening the app clears it), instead of showing the battery %, which looked like a stuck count.
- **How fresh the numbers are**, at the top of the dashboard: "Live" with a pulsing dot when the car reported in the last 15 minutes, "Checking the car…" while it updates, otherwise when the car last reported.
- **Leave now** on the dashboard: one tap warms or cools the cabin when it's cold or hot outside, and opens directions for a saved trip in the next 12 hours.
- **One look across the app**: every list row has its icon in a tinted rounded square, like the dashboard tiles. Blue means something to open or do; green, amber and red only say how something is. Charts, badge metals and the monthly story use one shared palette in both light and dark.
- **Drawings instead of blank space**: empty lists (charging history, planned trips, chargers, documents, charge-limit rules, maintenance) show a small drawing and what to do next, and the dashboard shows a drawn car when Škoda's picture of your car doesn't load.
- **Medals are now called badges**, and the Achievements screen is called Badges, everywhere in the app.
- **Chargers near the car**, simpler: they load by themselves when you open Location (and again once the car has moved), nearest first, in one list with your saved ones. Filters for Fast, Free now and My networks, each with a count. Every charger shows how far it is, whether points are free, its power and price; tap it for directions or the star to save it. "Updated …" at the top refreshes it.
- **The reach map** uses CARTO's map style: dark in dark mode and light in light mode, sharp on iPhone screens, and still free with no account.
- **Pit stops only** in the trip planner (on by default): charging stops right by the road, like motorway service areas, so you don't leave your route. Turn it off to also see chargers a short detour away. Every stop now says whether it's right by the road or how far off it is, measured to the road itself.
- **Tap the battery % or the bar** on the dashboard to open Charging, and the range to see how far you can go.
- **Battery % colours follow one rule everywhere**: green from 50 %, amber from 20 %, red below. The bar uses the same colour while charging, and so do the trip planner and read-only links.
- **Charging, less repetition**: the battery card comes first, with Stop charging; the live chart sits under it as "This session", without repeating the finish time. The charge-limit card explains 80 % in a line.
- **Settings save when you close them**, so a typed price isn't lost. A new API key or VIN still needs Save, because it reloads the app.
- **Location** shows the street as the title (the car's name is already at the top) and a clear "Walk there" button.
- **Face ID lock**: tap anywhere on the lock screen to unlock. Settings explains that iPhone shows a passkey sheet first.
- **One style of icon everywhere**: the scenes, the dashboard cards, Insights, Reports and What's new use the same line icons as the rest of the app instead of emoji.

### Fixed
- **Swiping between tabs, made dependable**: tabs no longer get rebuilt behind your back (which left nothing to swipe to and made switching slower); a second finger or a touch the phone takes away mid-swipe puts everything back instead of leaving the page half-moved; a quick second swipe can't jam it; and Charging's views stay as you left them.
- **The whole app slid sideways** when swiping from the edge of the screen: the iPhone treated moving between tabs as pages to go back to, and dragged the app towards a picture of the last one. Moving between screens no longer builds that history, so only the content moves when you swipe.
- **Reports looked oversized on the phone**: the preview is now laid out like the printed page and shrunk to fit, so it reads like the PDF; the PDF button's label is normal size again.
- **Tapping a notification** now opens the right screen (Charging for charging alerts, Location when the car moved, Trips for trip reminders, Car details for the service), also when the app is already open.
- **The calendar works everywhere**: long lines are folded as Outlook and Google require, a stray line break in a note can no longer break the calendar, and an event with a broken end time no longer stops the whole calendar loading. Document reminders come two weeks before, as the app says.
- **Words match the settings**: "Switch on Extras" now says to sign in with your Škoda ID, as the setting is called; About shows "Škoda ID".
- **Safer bridge**: the calendar and sync can only be changed from the app's own pages, and printable reports can't run anything.
- Tidied unused code across the app.
- **Reports had no way back**: the trip logbook and the home charging statement opened in a separate window with no Close button (from the Home Screen there was no way out). They now open inside the app, with Close, Share and Print or PDF at the top, and a wide table scrolls sideways on the phone instead of being cut off.
- **"As a story" for a month you didn't drive** showed "0 km, 0 trips on 0 days"; it's only offered for months with driving now.
- **The cold was counted twice** in trip plans: in winter this week's average already includes it, and the forecast added it again. Now the forecast only adds what's colder than your recent driving (and takes a little off when it's milder).
- **Early bird, Night owl and Weekend warrior** never counted trips where Škoda sends only the time of day; they now do.
- **Badges › Next up**: it read awkwardly ("Bronze Planted a forest · 0.4 trees to Bronze Planted a forest"). Now the badge's name comes first, with the level you're working towards underneath ("Planted a forest · Bronze · 0.4 trees to go"), and the percentages line up.
- **Badges you already have** now show a ring for how close you are to the next level, like the ones you haven't earned yet (a silver Long hauler on its way to gold showed no progress).
- **A distance goal you've passed** said "294 of 100 km"; it now says "Done · 294 km so far", in green.
- **Charging insights**: longer values (like the charging times or "To 100 %") didn't line up on the right with the others; they do now, and wrap onto a second line if needed. "Last session" now writes "+22 %" with a space, and "Charged" starts with a capital ("Today at 1:16 AM – 8:31 AM").
- **Trips in the wrong order**: when Škoda sends only the time of day for a trip, the list was sorted by time alone (a Friday 14:11 trip above a Saturday 9:42 one). It's newest first again.
- **An eco score of 0 for standing still**: a trip that's mostly parked with the cabin on (like 9 km over 4 hours) no longer gets a score and a driving tip; the energy went on the climate, not the driving.
- **Wasted requests without the Škoda ID sign-in**: opening Trips or Reports with only an API key asked the bridge for trips it can't get, every time. Those now load only when the sign-in is on.
- **Quick actions on the dashboard**: a longer description (like "Charge to 80 %, at home 00:00–07:00") was cut off after one line; it now wraps to two, and all the tiles are the same height.
- **The live charging dot** on This session sat half outside the card's corner.
- **A damaged saved setting** (from an interrupted sync or a full phone) could stop the dashboard from opening; it's now ignored.
- **"Offline" in red** when the car was simply asleep: it now says "Asleep" in neutral grey, and only warns ("Not reachable", amber) after a day without a report.
- **The next-trip card** cut off its status chip (like "Needs a stop") at the edge of the screen.
- **The reach map** showed "API key required" over the map: CARTO's maps now need a key. It's back on OpenStreetMap's own map (free, no key or account), shown with its colours turned round in dark mode.
- **The live charging view kept asking Škoda for updates every 10 minutes after you left the Charging tab**, using up your hourly requests. It now only does so while you're looking at it.
- **Photos of your documents could be deleted by an app update**: clearing old app files also cleared the photo store. Updates now clear only the app's own files.
- **The car's photo on the dashboard** disappeared when Škoda's link to it expired or wasn't sent. The app now keeps a copy of the last photo that loaded and shows that instead.
- **Car details**: the inspection date no longer gets cut off, the software version shows once (not twice with different numbers), and the developer list of remote commands is gone.
- **Trips**: each trip reads on its own lines, with Private/Business and Split underneath, instead of everything squeezed into one row.
- **Insights**: the driving-score labels no longer break in the middle of a word, and "Best trip pace" only shows when it differs from your real range.
- **Charging**: "To 80 %" no longer gets cut off.
- **The reach map** was empty: it now draws the map and both rings, and fits them once the page has slid in. The rings are solid lines, and the OpenStreetMap credit is plain text.

## [2.0.0] – 2026-12-12

The biggest update yet. Everything new is optional.

### Added
**Plan and go**
- **Trips opens on Planned**, with a big "Where to?" and your saved trips (with a date, or as favourites) showing whether the car is ready ("Ready", "Charge to 90 %", "Needs a stop"). Saved trips can **charge themselves**: the limit goes up the evening before and back 3 hours after you leave.
- **Charging stops on the way** for long trips: fast chargers (50 kW and up) where your battery gets low, your networks first, and **directions in Apple Maps or Google Maps** with the stop as a waypoint.
- **Greece's national charger registry** (ΜΥΦΑΗ): near the car and on the way, live free points and prices per kWh for PPC blue, EKO Charge&Go and every other network, and **your networks** marked and put first.
- **Reach map**: how far you can go, and there and back, on today's battery. **Favourite chargers**, and **sharing the parked spot** with your note and photo.

**Stay informed**
- **Notifications** for charging finished, stopped early, started, or slower than usual; plug in tonight; battery low, or too low to get home; left unlocked, unlocked at night, left open; the car moving at night or in Away mode; storm or hail coming; cabin ready; service due; API key expiring; documents expiring; a Sunday summary. A **parking reminder** 10 minutes before your ticket runs out.
- **Charge limit by weekday** (like 100 % on Fridays), run by your bridge even with the app closed.
- **One-tap scenes** on the dashboard: Winter start, Cool down, Road trip, Overnight. **Climate timers** you can edit, **night hours sent to the car's home charging**, and a **frost check** for your next departure.
- **Live charging view**: power and battery % for the session, and a countdown to your limit.

**Your car, your data**
- **Insights**: real range against the official figure, temperature and speed effects, charging speed by battery %, home vs fast charging, charging losses, rush hour, personal records, parked drain in €, next month's forecast, totals since new, and Škoda's **driving score**.
- **Achievements**: 28 medal families in bronze, silver, gold and platinum, levels, the medals you're closest to, a **weekly challenge** from your own habits, **your own goals**, celebrations, personal bests, an eco score and tip for every trip, a **monthly story** to swipe and share, anniversaries, and a fact of the day.
- **Reports**: this month against last month and last year, a **monthly energy budget**, and a **home charging statement** (PDF) for your employer or tax. Trip **costs** in the logbook, and **split a trip's cost**.
- **Car documents** with photos and expiry reminders, and a **maintenance log** with reminders by date or km. The **software update** status, the car's **equipment** and your **Škoda Club** points in Car details.
- **Sync your devices**, end-to-end encrypted with a sync code. **Read-only links** for family, a **Home Assistant** setup, and a **calendar feed** of trips, service, documents and maintenance.
- **More than one car**: add another with its VIN and key, and switch from the car's name at the top.

**On your iPhone**
- **Face ID lock**, **privacy mode** (blurs where the car is, the plate and the VIN), and the **battery % on the app icon**.
- **Read the status aloud** from the dashboard.
- A clearer **dashboard**: the car, the check line, one "now" card, controls, scenes, then tiles.

### Changed
- **A new app icon**, a charging bolt, or keep the car: pick one in Settings › Appearance. On iPhone, the icon on your Home Screen changes once you add the app to it again.
- **Charging history** comes from the charging service the MyŠkoda app uses now; Škoda's older address had stopped returning sessions (the "HTTP 500"). Each session shows the battery % it went from and to, average power counts only the time spent charging, and Battery health learns from your history straight away. If Škoda first needs your OK to share charging data, the app says where to give it.
- **Notifications need no setup**: the bridge keeps its data in a Durable Object that Cloudflare creates on deploy, and makes its own push key.
- The car's name and plate sit a little below the status bar, with the page close underneath. Notifications move to their own screen.

### Removed
- The Siri & Shortcuts screen: setting up shortcuts took too many steps.

### Privacy
- The bridge now keeps data **only for what you turn on** (notifications and scheduled limits, read-only links, the calendar feed, and encrypted sync). The README lists exactly what, and switching each off deletes it.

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

[2.1.0]: https://github.com/dtheofilopoulos/mySkoda/releases/tag/v2.1.0
[2.0.0]: https://github.com/dtheofilopoulos/mySkoda/releases/tag/v2.0.0
[1.9.2]: https://github.com/dtheofilopoulos/mySkoda/releases/tag/v1.9.2
[1.9.1]: https://github.com/dtheofilopoulos/mySkoda/releases/tag/v1.9.1
