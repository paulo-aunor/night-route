# Night Route

An Android app that turns a newspaper-style delivery list into the shortest drive it can find, hands each stop to Google Maps for turn-by-turn, keeps a checklist, records what you delivered and how far you drove, and works out what you earned.

**This is the public demo build.** It is the same code as the private app, running on synthetic data: 346 invented houses on five invented routes, on real streets in Guelph, Ontario, with invented names and house numbers, and a public landmark (Guelph City Hall) as the depot. No real customer, address, route or publication appears anywhere in this repository. Distances and the sample figures in this repo come from this synthetic data, so they are not the figures from the private app's real routes.

Built by one developer for one phone. No backend, no login, no sync: everything is stored on the device.

![C13 in delivery order, 83 houses numbered and joined in the order the car drives them](docs/images/route-map.svg)

*One route as the app plans it: 83 of the synthetic houses, numbered in the order they are delivered. Drawn by the app's own code (`src/lib/routeMap.ts`) from the baked order, so the picture cannot drift from what the phone shows. Both pictures here are rebuilt with `node scripts/make-readme-images.mjs`, which needs no emulator and no network.*

## What it does

**Routes.** Five built-in routes: B21, C3, C13, A7, A11 (346 houses, in `src/data/subscribers.ts`). The depot is Guelph City Hall, 1 Carden St. C13's first nine houses are always delivered first (`src/data/anchors.ts`). Routes can be hidden, activated, deleted and restored from the Routes screen (`app/routes.tsx`).

**Nights and paper days.** The week runs Sunday night to Friday night. Sunday night delivers Monday's paper, Monday night delivers Tuesday's, and so on up to Friday night for Saturday's paper. The night chips on the home screen show the paper day. Logic is in `src/lib/schedule.ts`.

**Ordering.** Every selection of routes has a pre-computed order, and the same optimizer runs on the phone for anything that has no stored order (GPS start, Re-route from here, imports).
- The model is direction-aware. Each house has two states, one per direction of travel along its road, because a car cannot reverse at a stop. The older distance-matrix approach let the car reverse for free, which is what sent the route past the same house three times.
- Distances come from OSRM. The search is 2-opt, or-opt and iterated local search (`src/lib/headingSearch.ts`, `src/lib/headingData.ts`).
- House pairs whose shortest road runs through a car park, driveway or private lane for 40 m or more without a break are penalised so the order avoids them (`src/data/cut-through.ts`). On this synthetic data the audit finds none, so the table is empty.
- Savings measured on the private build's real routes are not quoted here. The figures for this synthetic data are in the comments in `src/data/seed-orders.ts`, one per route set.

**Shift screen** (`app/shift.tsx`).
- Next-stop card and an ordered checklist. Tap the card to open Google Maps in driving mode, or its **Delivered** button to tick that house off without hunting for it in the list; an Undo under it takes back a mis-tap. Tick a house in the list to mark it delivered.
- Drag the handle (or long-press a row) to reorder by hand. The order is remembered for the next shift on the same routes.
- Notes per house (the pencil button), merged with the depot's own delivery instructions from the PDFs.
- Stop a house (paper not delivered). Stopped houses are skipped on every shift until you un-stop them; they are listed on the Stopped screen (`app/paused.tsx`). You can also stop or resume any house from **Search houses** on the home screen, without starting a shift.
- **Add a house** (new start) at the bottom of the screen adds it to the stops you have left (see below).
- **Re-route from here** re-plans the houses left from your current position. It keeps your order unless a different one saves at least 150 m and 3%, so it will not shuffle a good order. It shows the distance and about-minutes saved, at an assumed 24 km/h.
- **Shift done** saves the shift to history. Houses ticked after the fact are counted at the end. If it was tapped by mistake, the home screen offers **Reopen the shift** for the next 12 hours (see below).
- The line at the top folds the screen down: the figures, the GPS line, the navigate hint and the extra buttons go away, and the next-stop card shrinks to the address and the Delivered button, so the list of houses gets the room. Anything that needs doing stays put, so a warning, the next house, Delivered and Re-route are always there. The choice is remembered between shifts.
- Screen stays awake while the shift is open.

**An order per night.** The baked orders cover every house on a route, but the Fri/Sat-only houses get no paper from Monday to Thursday. Dropping them from the order leaves the shape that was planned around them, so at shift start the order is solved again for the houses actually being delivered, and the result kept only if it is clearly shorter (at least 150 m and 3%). The figures behind this were measured on the private build's real routes, not on this synthetic data, so they are not quoted here. Orders are also saved per night pattern now (`@rr/lastOrder/v16/`), so a Friday order is never reloaded for a Tuesday.

**Why a street is sometimes driven twice.** A car can't turn round mid-block, so a paper route normally goes up one side of a street and back down the other, and a house a few doors from one already delivered may be left for the second pass. Measured on the real routes, delivering those together is not a saving: on C3 two houses 34 m apart cost 2.7 km more to deliver in one pass, on C13 two 17 m apart cost 2.6 km. Two ways of forcing it were tried and dropped, both measured on real roads: making each street one pass (street visits fell but every other measure was worse), and pricing a short walk between neighbouring houses so the car serves both sides from one stop (no change to distance, time or the number of houses left for a later pass). What is left is a tidy-up pass at shift start that brings a house forward only when the search was indifferent and it costs nothing. It also keeps flats at one address together: the road data puts no distance at all between them, so nothing stopped the search leaving one behind and sending the driver back into a building they had finished. It relocates 18 houses over the five routes run one at a time, and 19 when all 346 are one night, for no change in distance, and takes about 67 ms on all 346.

**Route map** (`app/map.tsx`, drawing in `src/lib/routeMap.ts`). The shape of a night: every stop in the order it is delivered, numbered and joined up, so a doubling back is visible rather than merely measured. Pinch and drag to move around; tap a stop to ring it in white and read which route and which number it is. Each route has its own colour, with grey for delivered and yellow for the one being driven to. With a shift open it draws that shift, one colour per route on it; otherwise pick any routes, or All, and it draws them together on one map with a legend.

It is plain SVG in a WebView, which the app already carries for reading PDFs: no map library, no key, nothing to pay for, and it works with no signal. There is no street map behind it, so the line cuts straight between houses until **Follow the roads** is tapped, which asks the routing server for the real road line.

![The same route part way through a shift, delivered houses in grey and the house being driven to ringed in yellow](docs/images/shift-map.svg)

*The same route part way through a shift: delivered grey, still to do in the route's colour, and the house being driven to ringed in yellow.*

**Blocked roads** (`app/blocked.tsx`, `src/lib/blocked.ts`). A road closed for construction, gated, or one you are not allowed down: the map thinks it is open, so the app has to be told. Pick the road from the streets on your routes, or type any road name, and give it an end date or leave it until you remove it. At the next shift start the app asks the router which roads each leg drives down, makes the pairs that use a blocked one expensive, and orders again; any stop it still has to reach down that road is flagged on the list. The pairs it learns are kept, so a re-route with no signal still steers around them, and a list already planned for costs one look rather than a search.

One-way streets, turn bans and dead ends are already in the map the distances come from, so they do not belong on the list.

**Search, new starts, and undo.**
- **Search houses** (`app/search.tsx`): type part of an address, name or postal code; any house on any route can be stopped or resumed from the result, with no shift started, and its note added or edited there instead of only during a shift.
- **Add a house** (`app/add-house.tsx`, also a button on the shift screen): route, address, city, optional postal code and name, and whether it gets paper every day or Fri and Sat only. The address is looked up on Nominatim and the matched place is shown for you to check before the house is saved. Google Maps is sent the address you typed. The house is stored with the registry (`added` in `@rr/registry/v1`), not in the route list files.
  - At the start of a shift, a house that neither the saved order nor the baked seed knows is slotted in where it adds the least driving (C13's first nine stay first). During a shift it is slotted into the stops left, from the last house delivered.
  - To place it, the house borrows the road data of the nearest house within 80 m (`roadTwin`) and is ordered as that house's neighbour. Further than 80 m from any house it has only a straight-line estimate and can land away from its real neighbours; drag it into place.
  - Houses added by hand can be removed from Search houses (not while a shift is open). Importing a route from a PDF replaces them: if the PDF lists the house it stays, if not, Update mode shows it in the removed list.
- **Remove from reports** (Earnings, on each recorded shift): for a shift started by mistake. It stops counting in every total and cannot be brought back.
- **Reopen the shift**: the latest ended shift is kept (its state and GPS points) for 12 hours. The home screen offers to put it back as tonight's shift and takes it out of the reports; ending it again records it once. Only the latest shift can be reopened.

**Notifications** (`src/lib/alerts.ts`, screen `app/reminders.tsx`). Android only. The notifications are local; the near alert asks the routing server for a road distance (see **Distances**).
- **Next house, with buttons.** While a shift is open, one ongoing notification shows the next house (address, name, notes, how many are left) with **Delivered** and **Navigate** buttons. Delivered ticks the house exactly as ticking it in the app does, saves it, and moves the notification to the next house. It works with Night Route closed: the library hands the press to a background task (Android only). Navigate opens the app and then Google Maps for that house.
- **Near the next house.** Each GPS fix is checked against the next house. When the car comes within 150 m of it in a straight line from further away, the app asks the routing server for the road distance, and if that is 100 m or less an alert pops (once per house) with the same buttons. A house close on the line but far by road (a parallel street) does not alert, and is checked again every 20 s, up to three times. With no signal it falls back to the straight-line distance and says so. A next house that is already close when it becomes next does not alert, so a street of doors gives one alert on arrival. It needs the GPS recording on.
- **Nightly reminder.** Weekly notifications on the nights you pick, at a time from 12:00 to 23:59 (the evening of that night), saying which paper is tonight. Set on the Notifications screen from the home screen.
- The first shift asks for the notification permission. If it is refused, or the background handler fails, the shift screen says so under the header and tapping the line tries again.
- A house ticked from a notification changes the saved shift behind the screen; the screen reloads it when the app comes back to the front, so its next save does not put the old copy back.

**GPS recording.** When a shift starts, the app records your position in a background task with an Android foreground service, so it keeps working while Google Maps is on screen. This needs location set to "Allow all the time". Each fix keeps its position, accuracy, compass heading and speed. If permission is refused, the shift screen says so and you can retry from there.

**Distances.** There are two figures, and the app says which is which:
- **Actually moved** is the distance the phone travelled, measured by GPS from the start of the shift to Shift done. It includes detours, and the drive home if the shift was ended at home. It is first the sum of straight segments between GPS fixes (known as soon as the shift ends, no signal needed). When there is signal, the shift's track is matched to roads a car can use, and the distance along those roads replaces it (`src/lib/roadSnap.ts`, run when the home screen or Earnings opens). The road figure is used only if the server could place at least 80% of the track on roads. Reports say "along roads" or "straight between GPS fixes" for each.
- **Planned road distance** is the road distance of the planned order, driven exactly. It is shown as the comparison ("2.8 km (10%) more than planned"), not as a measurement.
- Without GPS a shift shows an estimate along the houses ticked ("about x km, estimate, no GPS").

What is sent where (the app has no server of its own):
| Server | What it receives | When |
|---|---|---|
| Nominatim (OpenStreetMap) | an address and city | importing a route, adding a house |
| Public OSRM routing server | the whole GPS track of a finished shift (positions only), in pieces of 10 points | when the home screen or Earnings opens with a shift not yet measured |
| Public OSRM routing server | the car's position and the next house's | when the car comes within 150 m of the next house in a straight line |
| Public OSRM routing server | a new house's position, the 12 nearest houses and the library | adding a house with no house within 80 m (otherwise it borrows a neighbour's road data) |

**How it was driven** (`app/review.tsx`, "Review how it was driven" under a shift in Earnings). Each shift ended with the recording on keeps a file with its track, houses, the order planned at the start and when each house was ticked (`src/lib/archive.ts`), and the review is worked out from it (`src/lib/driving.ts`): distance moved against planned; houses delivered out of the planned order; houses the car drove within 25 m of before delivering them later; time per house and stops of 20 s or more; top speed, time over 50 km/h, and hard braking or acceleration (3 m/s per second or more). Earnings adds the same figures up for a night or a week, and has **Export all driving data**, which shares every kept shift as one JSON file.

**Importing a route** (`app/import.tsx`). Pick a route PDF from the depot. The app parses it on the device (`src/lib/pdfRouteList.ts`), geocodes new addresses with Nominatim at one request a second (already-known addresses are reused), and orders the houses.
- **Update** mode is for a full new PDF of a route you already have: existing houses keep their order, new houses are inserted at the cheapest place, dropped houses are removed, and you confirm the added and removed lists first. Stopped houses and notes carry over.
- **Replace** builds the route from scratch.
- It shows the route distance before and after.

**Earnings and reports** (`app/earnings.tsx`). Pay is a flat rate per house delivered (default $0.35, editable on the screen; the rate in force is saved on each shift so old shifts do not change when you change it). Two tabs, Tonight and This week, each with:
- pay, houses delivered, stopped, time, houses per hour, earnings per hour;
- distance actually moved (along roads where measured) with the planned distance as the comparison, an estimate along the houses when there was no GPS, distance saved by optimizing, road distance per house;
- **How you drove**: houses driven past before delivered, out-of-order houses, stops, top speed, hard braking and acceleration, added up over the shifts with a recording;
- the same figures per route, for every night and for the week; the week tab also steps back through earlier weeks and compares with the week before.

Time and distance for each leg are credited to the route of the house the leg ends at. A shift where you did not tick houses as you went has no per-route timing, and shifts saved before per-route timing was added have none either.

## Status

Logic is tested on the laptop. These have **not** been confirmed on the phone yet: background GPS recording and its permission prompts, the Earnings screen layout, the facing-based start used by Re-route, per-route timing, the new Search houses, Add a house, Remove from reports and Reopen screens, and all of the notifications (their logic is tested, their rendering and the phone's behaviour are not).

Known limits:
- The direction a car faces after a house is inferred from the order you ticked houses in. GPS heading is not used.
- A house at an intersection can be approached from more than two directions, so repeat passes remain. The bake counts the streets each order leaves in more than one pass (`streetRevisits` in `scripts/heading-seeds/*.json`): A7 0, C3 4, A11 7, C13 10, B21 12, and 39 over the 346-house night.
- The cut-through list comes from OpenStreetMap tags and only covers pairs that turned up in an audit. A new one on the road can still be missed.
- Minutes saved are an estimate (24 km/h), not measured.
- The road data can leave a pair of houses with no route in one or both facings. Until 2026-11-13 the cost function read two missing roads as a near-tie and scored any order using one as impossible, so the search threw those orders away instead of taking the other facing; a facing with no road onward is now simply a dead end for that facing. The gain from fixing it was measured on the private build's real routes. On this synthetic data all 477,480 facing combinations have a route, so the case does not arise here.
- Road matching uses the public OSRM demo server. Checked against it on 2026-11-09: it accepts at most 10 points per match request (not the 100 its docs suggest), so a track goes up in pieces of 10 with fixes thinned to 60 m apart, about one request a second. A 40 km shift is on the order of 70 requests. On two test drives the road figure was within 0.1% to 1% of the straight-between-fixes figure (the road figure was the longer); it matters more with sparse fixes or many corners. If the server is down or there is no signal, the shift keeps the straight-between-fixes figure, Earnings says why, and the next open tries again.
- Stops, speed and braking come from fixes about 5 s apart and a few metres to a few tens of metres off, so a short hard stop can be missed. The app has no street speed limits; "over 50 km/h" is the usual city limit, not the posted one. A house counts as driven past when the track came within 25 m, and houses across the street count, so some drive-bys are not mistakes.
- The order model has no notion of which side of the car a house is on. On the private build's real routes roughly half the undelivered houses the car drives within 25 m of are on the passenger side. That is only a missed delivery if papers go out of the passenger window; they can go out of either side, or by a short walk, so it is not modelled. Pricing a short walk between nearby houses was tried and changed no order, because 20 seconds on foot costs about as much as 130 m of driving.
- Re-route was checked against real street paths (`scripts/audit-reroute.mjs`). A repair step that moved single houses the model said were out of place (up to 274 m) gave identical real distance on one route and 0.17 km more on another, so it was not kept: the model is only good to a few percent, and gains of a few hundred metres are inside that. A cause for repeat passes after Re-route that has not been ruled out: the direction the car faces is inferred from the order houses were ticked, not from GPS heading.
- Blocked roads were tested against the real router on the five routes, and on those routes re-planning never actually removed one: a road worth blocking is either one with houses on it (which has to be driven to deliver there) or the only link between two parts of the route, so every order uses it. In both cases the app now leaves the order alone and flags the stops rather than paying distance for nothing: blocking a long road with houses on it used to cost distance for no fewer blocked legs, and now costs none. Re-planning will help where a genuine alternative exists; whether that happens on a real closure is untested.
- A street is matched between the route lists (which write it short and upper case) and the router (which writes it out in full) by reducing both to one form. Every street on the routes matched when the private build was checked (`scripts/audit-street-names.mjs`), but a road typed by hand that the router names differently would match nothing, and the screen cannot tell you that until a shift has been planned.
- Hard street clustering was tried and dropped: forcing each street to be delivered in one pass cut street visits but was worse on every other measure, longer with more turns, because a newspaper route is not a sequence of whole streets.
- Notification buttons: Android restricts starting an app from the background, so Navigate opens Night Route first and Maps from there. Delivered pressed with the app closed relies on the notification library's background task; it is tested with a stand-in for the library and has not been tried on a phone.
- Directions still need signal for Google Maps' live routing. The checklist, orders and reports work offline.
- There is no skip button on the shift screen, so the "skipped" figure on the reports is always 0. Use Stop for a house that gets no paper.

## Running it

```bash
cd night-route
npm install
npm start
```

Background GPS recording and the foreground service need a real build, so the app is meant to be installed as an APK rather than opened in Expo Go. Expo Go is fine for the checklist and ordering screens; whether recording works inside it is untested.

### Building the APK

EAS Build, `preview` profile (internal distribution, APK):

```bash
npx eas build --platform android --profile preview
```

Queue time on the free tier has ranged from minutes to several hours. The build page lists the APK link when it finishes. `eas.json` also has a `production` profile (app bundle); it has not been used.

### Checks

```bash
npm run typecheck
node scripts/test-logic.mjs
node --test scripts/test-reorder-save.mjs
node scripts/audit-street-names.mjs    # needs the network
```

`test-logic.mjs` compiles `src/` into a temp folder and runs it against in-memory stand-ins for storage, location and the background task. It runs 131 checks, needs no network, and takes about 70 seconds because the order search is timed. The private build runs one more: the cut-through penalty check needs an audited pair, and these synthetic streets have none. It covers the night and paper-day rules, pay, history and per-route reports, the optimizer, update-mode import, Re-route, GPS tracking, notifications (what is shown, the Delivered button handled as the background task would, the near alert, reminders), search, houses added by hand (registry, address lookup, placement at shift start and mid-shift), removing a shift, reopening one, the driving review (stops, speed, braking, drive-bys, order drift, the archive files), road distances (the routing calls against a stand-in server, the road-snapping run, the near alert by road), the per-night order, drawing a route (the projection keeps the shape and the scale, every stop is drawn and escaped), and blocked roads (street names, the list, and the planning against a stand-in router). The React screens and hooks are not covered by it.

## Layout

```
app/                    expo-router screens (file path = route)
  _layout.tsx           navigation shell; imports tracking so the background task is registered at startup
  index.tsx             home: night selector, route picker, start shift, links, Reopen banner
  shift.tsx             the checklist, Re-route from here, Shift done
  earnings.tsx          pay and performance reports
  routes.tsx            hide / activate / delete / restore routes
  paused.tsx            houses marked Stopped
  reminders.tsx         notification settings: nightly reminder
  blocked.tsx           roads you can't use
  map.tsx               the shape of a route
  review.tsx            how one shift was driven
  search.tsx            find any house; stop, resume or remove it
  add-house.tsx         add a new start
  import.tsx            PDF import (Update / Replace)

src/
  components/AddHouseForm.tsx   the add-a-house form (used by add-house.tsx and the shift screen)
  types.ts              shared types
  data/
    subscribers.ts      the 346 built-in houses
    subscribers.geocoded.json   their coordinates
    routes.ts, anchors.ts, depot-notes.ts
    seed-orders.ts      baked order per route selection (31)   [generated]
    heading-matrix.ts   direction-aware road distances         [generated]
    cut-through.ts      penalised house pairs                  [generated]
  lib/
    shift.ts            useShift() state, planReroute, planFromGps, recordShift
    headingSearch.ts    the search (pure; also used by the bake script)
    headingData.ts      builds the problem, orderStops, insertStops, distances
    optimizer-v2.ts, matrix.ts, matrixAlias.ts   older distance-matrix helpers still used for house ids and straight-line fallback
    importRoute.ts, pdfRouteList.ts, geocode.ts, registry.ts, registry-core.ts
    history.ts          shift records, totals, week and per-route reports
    schedule.ts, settings.ts, paused.ts, notes.ts, storage.ts, mergeOrder.ts
    houseSearch.ts, addHouse.ts   search, and building a house added by hand
    reopen.ts           keeps the latest ended shift so it can be reopened
    driving.ts          stops, speed, braking, drive-bys, order drift from a track (pure)
    archive.ts          the file kept per shift: track, houses, plan, ticks; export
    roads.ts            routing server calls: match a track, a car-to-house distance, a new house's roads
    roadSnap.ts         measures kept shifts along roads when there is signal
    drivingText.ts      wording for the driving figures
    alerts.ts           notifications: next-house notification, near alert, button handling, reminders
    streets.ts          one form for a street name, so the lists and the router agree
    routeMap.ts         drawing a route as SVG (pure)
    uiPrefs.ts          screen settings the driver chose
    blocked.ts          the list of roads you can't use, and the pairs learnt for it
    blockedPlan.ts      steering an order away from them (pure)
    nextHouse.ts, reminders.ts, shiftEvents.ts   their rules (no phone modules, so they are tested in Node)
    tracking.ts         background GPS recording and distance from the track
    navigation.ts       opens Google Maps (driving mode)

scripts/                data pipeline and checks, run with node on the laptop
```

State is in `AsyncStorage`: the current shift, last order per route selection (`@rr/lastOrder/v16/`, bumped whenever the seeds change so stale orders are dropped), history, stopped houses, notes, the rate, the route registry, and the GPS track points.

## Regenerating the data

These talk to public servers (OSRM, Overpass, Nominatim) and cache under `scripts/.cache/` (git-ignored). Run `npm install` inside `scripts/` first.

| When | Run |
|---|---|
| The built-in house list or coordinates change | `node scripts/bake-heading-seeds.mjs fetch`, then `solve all-sets`, then `write`, then `node scripts/export-heading-data.mjs` |
| You want to re-check orders for cut-throughs | `node scripts/audit-cut-throughs.mjs`, then re-bake |
| You want to measure what Re-route does on real roads | `node scripts/audit-reroute.mjs` |
| The house list changes, to check blocking a road still matches | `node scripts/audit-street-names.mjs` |
| The house list or coordinates change, to see which houses the road network puts on the wrong street | `node scripts/audit-house-snap.mjs` |

Bump `LAST_ORDER_PREFIX` in `src/lib/storage.ts` after re-baking, or phones keep using the orders they saved. The `bake` modes and options are described at the top of `scripts/bake-heading-seeds.mjs`.

Older scripts in `scripts/` (`parse-*.mjs`, `solve-*.py`, `*-ortools.json`, `night-matrix.json`) are from the first optimizer and the PDF parsing of the built-in routes. They are kept for reference.
