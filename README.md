# Bermuda Skies ✈

A playable 3D flight simulator that runs locally in your browser.
You fly a pocket **Dornier Alpha Jet**, a **BAC Lightning** (Mach 2, hard mode), an **ultralight**, a **powered
paraglider**, a **Grumman Goose** amphibian or a **Boeing 314 Clipper** flying boat over a **real, true-to-scale map of Bermuda** (OpenStreetMap + elevation data, drawn in a cartoon style) — the
real coastline and reefs, pastel houses with **white roofs** where the real
buildings stand, woodland and gardens at their real density, and **TXKF**
modelled from its mapped runway, taxiways, aprons and terminal area. Take off
from runway 12, foot-launch the paraglider from a south-shore beach, or jump
straight in already flying.

Built with [Three.js](https://threejs.org/) (core only, no build step), plain
ES modules, and a tiny local Node static server. **No internet, API keys, or
external assets needed at runtime** — the baked map lives in `data/` and the
aircraft and everything drawn on it are procedural. (Place names are deliberately
not shown.)

## Launch

**On a Mac, double-click `Start Bermuda Skies.command`.** It starts the server and opens the game. Opening `index.html`
directly does not work. To start it by hand:

Requires Node.js 18+ (check with `node -v`).

```bash
npm install     # one time (installs three + playwright)
npm start       # serves the game at http://localhost:8123
```

Then open **http://localhost:8123** in a desktop browser
(Chrome/Edge recommended; Firefox and Safari should work too).

> Note: `npm install` also installs Playwright as a dev dependency, but the
> browser it downloads is only needed for the automated smoke test, not for
> playing the game.

## Aircraft

Pick one on the menu (the choice is remembered; `?aircraft=lightning`,
`?aircraft=ultralight` or `?aircraft=ppg` in the URL also selects one). All six fly on **one realistic
6-DoF flight model** with real stick and rudder — they stall, spin and do
aerobatics (see *Flight model* below).

The two seaplanes are not in the table below. The **Grumman Goose** (twin radials, off the Great Sound) takes off from
water or a runway: wheels up for water, down for the runway. The **Boeing 314 Clipper** (four radials, very heavy) flies
from the water only.

| | Alpha Jet | Lightning F6 | Ultralight | Powered paraglider |
|---|---|---|---|---|
| What | Dornier Alpha Jet trainer (5.2 t) | English Electric / BAC Lightning F.6 interceptor (16.5 t, two Avons with reheat) | open-air high-wing, 250 kg, 50 hp tractor | ram-air wing + pilot with a 25 hp pusher, 130 kg |
| Start | TXKF runway 12 · 2,000 ft | TXKF runway 12 (reheat) · 2,000 ft · 370 kt | TXKF runway 12 · 1,200 ft | south-shore beach (foot launch) · 800 ft |
| Lift-off | ~125–135 kt after ~600 m | rotate ~150 kt, flies at ~183 kt after ~550 m | ~35 kt after < 150 m | ~21 kt after ~25 m of running |
| Cruise / top | ~300 kt / ~535 kt level (AB for more) | ~450 kt / Mach 1.1 at sea level, ~Mach 1.9 at 36,000 ft (reheat) | ~44 kt / ~58 kt | 24 kt trim, 34 kt on the speed bar |
| Stall | ~110 kt clean | ~135 kt clean | ~27 kt | full brakes: parachutal, ~1,700 fpm |
| Fuel | unlimited | ~4.5 t internal (3.6 t at the start); reheat burns 8.7 kg/s; flame-out at zero | unlimited | unlimited |
| Glide (idle) | — | — | ~6 : 1 | ~7.5 : 1 |
| ← / → | ailerons | ailerons | ailerons | **brake toggles** (turn; release and it levels itself) |
| ↑ / ↓ | elevator | elevator | elevator | ↓ **both brakes**, ↑ **speed bar** |
| Q / E | rudder | rudder | rudder | **weight shift** |
| [ / ] | — (trim is automatic) | — (automatic) | — (automatic) | trimmers (fast / slow) |
| Aerobatics | loops, Immelmann, rolls, split-S, spins | loops from 550+ kt (heavy: it runs out of speed over the top), Immelmann, rolls, slow wide spins | loops (dive to ~70 kt), Immelmann, slow rolls, hammerhead, spins | wingovers, spiral dives, stalls, spins — no loops (the lines go slack) |

### First flight — Alpha Jet (runway start)
1. Menu → **✈ Take off from TXKF · runway 12**.
2. **SHIFT + =** for full power. At **~125 KTS** hold **↓** for about half a
   second and let go — it rotates and flies off. (Holding ↓ longer pulls the
   stick fully back: you'll scrape the tail.)
3. **G** gear up, throttle back a little (**-**). Let go of the
   stick and it holds its climb angle: the pitch trim is automatic.
4. Bank with taps of **← / →**. It's stick and rudder now: the stick springs
   back when you let go and the jet stays roughly where you put it. Press **F**
   for **ASSIST** (bank hold, level turns, coordination, stall and g
   protection) if you want it to hold things for you.
5. Aerobatics: **loop** — 380+ KTS, full power, hold **↓** (~4–7 g), ease off
   when STALL flashes over the top. **Immelmann** — the same from ~430 KTS, then
   roll upright at the top. **Aileron roll** — hold → (≈1.7 s per roll).
   **Spin** — at the stall hold **↓** + **E**; recover with **Q** (opposite
   rudder) and a dab of **↑**, then pull out of the dive.
6. Land on **12/30** at 140–160 KTS, gear down (**G**); it trims
   itself as you slow. Flare a little, **B** to brake.

### First flight — Lightning (runway start; hard mode)
1. Pick **Lightning** → **✈ Take off from TXKF · runway 12 · reheat**.
2. **SHIFT + =** for full power, then **A** for **reheat**. At **~150 KTS** hold **↓**
   for about half a second and let go: she rotates and lifts off at ~180 KTS.
   Keep the nose around 8–10° (the stick is sensitive; short taps of **↓ / ↑**).
3. **G** gear up once you are climbing, then let her accelerate. Reheat burns
   ~8.7 kg/s: watch the **FUEL** tag in the top bar. Past ~**Mach 1.1** at sea
   level the drag wall holds you back; climb to ~36,000 ft for Mach 1.9. The
   airspeed indicator shows *equivalent* airspeed, so it reads far less than
   the true speed up high; the HUD shows Mach.
4. Turns: bank with **← / →** and pull with **↓**. Above ~350 kt full back stick
   is ~7 g; below ~250 kt she stalls out of a hard turn long before that.
   Loops need 550+ KTS and a firm pull; the 4 g pull that works in the Alpha Jet
   runs out of speed over the top.
5. **Low fuel / flame-out:** at zero fuel the engines quit and she glides like a
   brick. Return to TXKF with power back and no reheat.
6. Landing: join the approach at **~170 KTS**, gear down (**G**), **nose well up
   (~7–10°) and 15–25 % power**: do not chop the throttle. Round out at ~15 m with
   small stick movements, cut the power as the wheels arrive, then **hold the
   nose up** with ↓ until the speed bleeds below ~110 KTS. Letting go at 150 KTS
   slams the nose wheel down (a hard landing). **B** to brake.

### First flight — ultralight
1. Pick **Ultralight** → **✈ Take off from TXKF · runway 12**.
2. **SHIFT + =**; at ~35 KTS hold **↓** briefly — it lifts off.
3. Trim (**[ / ]**) for the speed you want; the throttle sets climb or descent
   (~60 % holds level at ~44 KTS).
4. Turns: bank with ← / →, a little **E / Q** rudder in the same direction
   keeps them coordinated. Without ASSIST it slowly steepens (spiral) — level it.
5. Loops: dive to ~70 KTS, full power, hold ↓. It spins too (full ↓ + rudder
   at the stall) and recovers almost at once with opposite rudder.
6. Land at 35–45 KTS with a little power, flare with ↓ just above the
   ground, **B** brakes.

### First flight — powered paraglider
1. Pick **Paraglider** → **🪂 Launch from the beach · south shore**.
2. **SHIFT + =** and run: the wing lifts you off at ~21 KTS.
3. You hang under the wing on lines and swing like a pendulum. Hold **← / →**
   to turn (a held key gives about 2/3 toggle, a ~25–35° bank); let go and the
   wing swings back level. **Q / E** shift your weight.
4. **↑** = speed bar (~34 KTS), **↓** = both brakes (slower; all the way = a
   full stall). ~1/3 throttle holds level; **P** = cruise hold.
5. Play: **wingovers** — alternate ← / → in time with the swing (overdo it and
   the lines go slack: the wing collapses, then re-inflates); **spiral dive** —
   hold a toggle and lean in, let go to come out; **spin** — ↓ and a toggle
   together.
6. Land: idle, glide in along the beach, flare with **↓** at ~5 ft.

### Airborne start
Menu → **☁ Start in flight** drops you in trimmed level flight over the ocean
near the island if you just want to fly immediately.

## Controls — DOS *F-15 Strike Eagle III* style

The arrow keys are the joystick, as in the old DOS sims: **↑ pushes the stick
forward (nose down), ↓ pulls it back (nose up)**. It's a *keyboard joystick*:
holding a key moves the stick smoothly towards full deflection (a tap is a
small input, a held key is a big one) and letting go springs it back to the
centre (1 g in level flight: the trim is automatic). If you'd rather have ↑ = climb, tick **Invert pitch** on
the menu or press **I** in flight (saved in your browser).

| Key | Action |
|---|---|
| **↑ / ↓** | Stick forward / back (paraglider: speed bar / both brakes) |
| **← / →** | Stick left / right — ailerons (paraglider: brake toggles); steer on the ground |
| **Q / E** | Rudder left / right (paraglider: weight shift) |
| **[** / **]** · **SHIFT ↑ / ↓** | Paraglider trimmers fast / slow (the aeroplanes trim themselves) |
| **F** | **ASSIST** on / off: bank hold, level turns, turn coordination, stall + g protection (off by default) |
| **=** / **-** | Throttle up / down 10 % (hold to keep moving) |
| **SHIFT =** / **SHIFT -** | Max / min power |
| **A** | Afterburner on/off (lights at full power) |
| **P** | Autopilot — wings level + altitude hold (light aircraft: + auto-throttle); any stick input disconnects it |
| **G** | Landing gear (locked while on the ground); flaps follow the gear |
| **B** | Brakes on/off — wheel brakes on the ground, airbrake in the air (SPACE = hold brakes) |
| **1**–**6** / **F1**–**F6** | Cockpit · full HUD · rear · flyby · chase (default) · side view (Mac F-keys may need **fn**) |
| **0** / **Backspace** | Back to the default chase view |
| **C** / **V** | Step through the views / toggle cockpit and chase |
| **Z / X** | Zoom in / out |
| **H** / **SHIFT H** | HUD brighter / dimmer |
| **D** | HUD declutter (full → declutter → minimal) |
| **SHIFT T** / **T** | Accelerated time 2× → 4× → 8× / normal time |
| **ESC** or **ALT P** | Pause / resume |
| **ALT Q** | Quit to the menu |
| **R** | Restart the current run |
| **M** | Mute / unmute engine audio |
| **?** | Toggle on-screen help |
| **I** | Invert pitch (↑ = climb) |

### Joystick and throttle

Works together with the keyboard; made for the Thrustmaster T.Flight Hotas X. Open the game, press any button on the
stick (browsers hide it until then) and check the bars in the menu's **Joystick & throttle** panel. If a bar moves the
wrong way, use **Reverse twist** / **Reverse rocker** or **Set up axes**. Stick = roll and pitch, twist or the throttle's
rocker = rudder, hat = zoom (left / right) and the paraglider's trimmers (forward / back). The throttle lever takes over when you move it.

| Button | Action | Button | Action |
|---|---|---|---|
| **1** | Brakes while held | **7** | Afterburner |
| **2** | Cockpit / chase view | **8** | Next view |
| **3** | Autopilot | **9 / 10** | Zoom out / in |
| **4** | ASSIST | **11** | HUD declutter |
| **5** | Landing gear | **12** | Pause (after a crash: fly again) |
| **6** | Brakes / airbrake on / off | | |

Lightning F1: the real aircraft's Light Fighter Sight (amber gyro sight on the reflector glass; the round spot lights when
the ground ahead is in missile range) with a few helper numbers beside it (Y hides them, D thins them). F2 keeps the full HUD.

Cockpit HUD (F1 / F2): conformal pitch ladder, flight-path marker, heading
tape, speed and altitude tapes with a **trim scale**, bank scale, G / Mach /
AoA, TRIM, throttle, gear, brakes, ASSIST / autopilot, vertical speed and radar
altitude, plus **STALL / SPIN / OVER G / PULL UP / WATER** warnings (paraglider:
brake positions, speed bar and **COLLAPSE L / R**). The external views show the
same in a compact strip. The jet's and ultralight's ailerons, flaps, elevators
and rudders move on the 3D models; the paraglider's trailing edge pulls down
with the brakes and a collapsed side folds under.

## Flight model (`js/flightModel.js` + `js/airframes.js`)

One 6-DoF rigid-body engine flies all four aircraft; each aircraft is an
**airframe description** (mass, inertia, wing / tail / fin strips, controls,
engine, wheels or feet) in `js/airframes.js`, written in the 3D model's own
coordinates so surfaces and wheels line up with what you see.

- **Integration:** quaternion attitude, forces and moments through the inertia
  tensor, 400 Hz fixed sub-steps (time compression just runs more of them).
- **Aerodynamics — strip theory:** every wing, tail and fin is cut into strips;
  each strip gets its own airflow (including the aircraft's rotation, so roll /
  pitch / yaw damping and adverse yaw come out naturally), sweep, dihedral,
  incidence, its own lift / drag over the full 0–360° range, flow separation
  with lag (so stalls break and re-attach with hysteresis), post-stall
  centre-of-pressure shift, downwash on the tail (with the wing-to-tail delay),
  tail / fin blanking in the stalled wing's wake, ground effect, propeller
  slipstream over the tail, fuselage cross-flow drag, gear / airbrake drag.
- **Stalls and spins:** a wing that stalls first drops; with pro-spin controls a
  stalled wing autorotates. Strips with steady post-stall data can't make that
  rotation on their own (wind tunnels measure it on a rotary balance), so a
  "stalled-wing autorotation" moment, scaled by how much of the wing is
  separated, feeds the rotation up to each aircraft's spin rate. Inertia
  coupling then sets the spin's attitude. Jet: ~100°/s, ~48° AoA, ~12,000 fpm,
  out in ~1.5 turns with opposite rudder + stick forward (hands-off it keeps
  going as a steep spin, as many jets do). Ultralight: ~117°/s, recovers at once.
- **Controls:** stick → expo → **artificial feel** (above ~175 kt the jet's full
  stick is ~8 g, not 15) + trim → actuator rate → surfaces. The jet has a small
  yaw damper. **Automatic trim** (always on): stick centred = the flight path held straight, 1 g in
  level flight, easing off near the stall. **ASSIST** (F) adds bank hold, level turns, coordination and
  AoA / g protection. **Autopilot** (P): wings level + altitude hold (+ auto-
  throttle on the light aircraft).
- **Paraglider:** two bodies — canopy and pilot — joined by four tension-only
  line springs (A and rear lines on each side). The speed bar shortens the A
  lines, the trimmers the rears; brakes pull the trailing edge down (mostly
  drag, some camber); weight shift moves the pilot's weight. The pilot swings
  under the wing; the arched canopy makes it laterally stable and turns it into
  the braked side. Cells **collapse** when their riser goes slack (negative g
  at the top of an over-driven wingover) or the air hits them from above or
  behind, and re-inflate when loaded again. On the ground the pilot holds the
  wing overhead while running.
- **Ground:** spring-damper wheels / feet / skids with braking and nose-wheel
  steering; crash rules for hard landings, gear-up and wingtip / nose strikes,
  terrain and the sea. Wheels and feet stand on the rendered ground
  (`meshHeight`). The paraglider's launch site is found on the baked map: the
  longest flat run of beach with the sea alongside (`World.computeBeachStart`).
- **Atmosphere, compressibility and fuel (Lightning only):** optional airframe
  features. `atmosphere` gives ISA density and speed of sound (thrust lapses with
  altitude, the ASI shows equivalent airspeed), `compress` a transonic wave-drag
  table (Mach 1.1 at sea level, ~Mach 1.9 at 36,000 ft in reheat), `fuel` real
  burn rates and a flame-out at zero, and `control.rollFeel` aileron gearing at
  high dynamic pressure. The other three aircraft fly in sea-level air.
- **Not modelled yet:** Mach tuck, fuel weight (the mass stays constant as fuel burns), wind.

## The map

Everything on the ground comes from real data, baked once into `data/`:

| Layer | Source | Resolution |
|---|---|---|
| Coastline / land-sea mask, land cover (woods, scrub, grass, golf, wetland, beaches, rock, urban) | OpenStreetMap | 6 m |
| Roads: ~5,700 ways, ~790 km, class / width / bridge / one-way / surface | OpenStreetMap | vector centre-lines (plus a 6 m coverage grid used for tree placement) |
| Buildings (~21,000 footprints, pastel walls + white roofs) | OpenStreetMap | footprint-accurate |
| Land elevation | Terrain Tiles (SRTM-class) | 24 m |
| Reef / sea depth (turquoise shallows → deep blue) | Terrain Tiles | 100 m |
| TXKF runway 12/30, thresholds, stopways, taxiways, aprons, lights, tower | OpenStreetMap | metres |

**Roads are real 3D scenery**, not painted on the ground: every road way is built into a ribbon of geometry draped
over the terrain — asphalt (shade by road class, with a little wear variation) or dirt for tracks, kerb / verge
strips beside the paved roads, dashed centre lines on two-way roads and solid edge lines on the main roads (left out
near junctions), higher road classes sitting just above the minor roads that join them, raised decks with parapets and
piers wherever a road crosses water (the Causeway, Somerset Bridge, jetties), and street lights along the main roads.
Roads on TXKF's own pavement are skipped (the airport draws its own). 3D roads are drawn within about 6.5 km of the
camera; the ground texture keeps a faint worn-ground hint of each road beyond that. If `data/roads.bin.gz` is missing
(older data folder) the game falls back to the old painted roads — run `npm run bake` to get the vector layer.

## The water

The sea is a see-through, depth-aware cartoon ocean (`js/water.js`) over a seabed built from the real Bermuda
platform (`js/seabed.js`):

- **Real (surveyed):** the coastline; seabed depth interpolated from the Government's 5 m depth contours
  (`data/sbDepth.bin.gz`); the rim-reef, terrace, boiler-reef and lagoon patch-reef zones and the 1997 seagrass beds
  (`data/sbBenthic.bin.gz`); and the water colour itself, a calibrated Sentinel-2 satellite map at 25 m
  (`data/wcolor.bin.gz`), so the lagoon, reef bands, shoals, sounds and harbours are the colours they really are from above.
  The pipeline that makes these is in `tools/real/` (see its README for sources and licences).
- **Navigation:** `data/navaids.json` holds 241 real marks (cans, cones, pillar and cardinal buoys, channel stakes, beacons,
  towers) with their colours, topmarks and light characteristics (`js/seamarks.js` blinks each lamp on its real pattern),
  38 surveyed wrecks (dark hull shadows on the bottom), about 6,000 moorings, and the ferry routes that four ferries run
  (`js/life.js`).
- **Generated:** the sea state (swell shadowing, wind chop, surf) and the fine bed texture. If the real layers are missing
  (older `data/` folder) the sim falls back to the earlier rule-based reefs and colours. Drop a full survey layer into
  `world.seabed` and it replaces everything.
- **Rough south, calm north:** Atlantic swell comes from the SSE, hits the south shore and the western rim, and is
  blocked by the island and the reef flats — so the south shore gets rolling swell, whitecaps, surf lines and boiling
  reef heads while the north lagoon and Great Sound stay glassy turquoise with the bottom showing through. Wind chop
  from the south-west is damped by shelter.
- **Look:** Beer-Lambert absorption (red dies first), turquoise to cobalt by depth, seven soft "toon" depth bands,
  caustics on sunlit shallows, fresnel sky reflection and sun glints, foam that follows the sea state. The waves are
  real geometry (three swell trains) but their slope is exaggerated for readability — they are visual only; flight
  and landing physics still treat the sea as flat at sea level.

`?lowq` uses a lighter mesh and a shorter seabed march. Everything runs in the shader, so the sea costs fill-rate,
not CPU.

Map origin is the middle of the runway. Trees are scattered from land-cover
class (dense on wooded land, light garden planting among houses) and thin out
beyond ~4 km. The default data is already in `data/`, so `npm start` just works.

```bash
npm run bake                 # re-download OpenStreetMap + elevation and re-bake (needs internet, a few minutes)
npm run bake -- --refresh    # ignore the cached download and fetch fresh
node tools/bake.mjs --from FILE.json.gz   # bake from a saved raw bundle
```

Slow machine? Open **http://localhost:8123/?lowq** for a light mode with far
fewer trees (the full-density map draws ~350,000 trees and 21,000
buildings, which wants a real GPU).

Caveats: the public elevation data smooths the hills (the highest ground reads
~50 m rather than ~79 m); vegetation density comes from OSM tags plus a default
garden density, so it is a faithful *impression* rather than a tree survey.
Map data © OpenStreetMap contributors (ODbL) — see `data/ATTRIBUTION.txt`.

## Tests

```bash
npm test                 # 405 headless tests (below)
npm start &              # then, in another terminal:
node test/smoke.mjs      # browser flight test via Playwright (needs: npx playwright install chromium)
SHOTS=/tmp/bermuda-shots node test/smoke.mjs   # …and save screenshots
node test/pilot.mjs jet loop   # fly one manoeuvre and print what happened (jet / ultralight / ppg;
                               # loop, immelmann, roll, splitS, stall, spin, hammerhead, wingover, spiral, fullstall, ppgspin)
```

- `test/flight.test.mjs` — Alpha Jet: trim, stall, flaps, top speed, control
  senses, roll rate, trim keys, ASSIST, artificial feel, autopilot, airbrake /
  afterburner, take-off, landing, crash rules, keyboard taps (35).
- `test/lightning.test.mjs` — Lightning F6: ISA atmosphere and equivalent airspeed, Mach 1.1 at sea level / ~1.9 at
  36,000 ft, fuel burn and flame-out, g limit, roll rate, trim, approach power, take-off, landing and rollout, crash
  rules (28).
- `test/light.test.mjs` — ultralight and paraglider: take-off / launch,
  cruise, climb, glide, controls, landings, crash rules, autopilot / cruise
  hold, paraglider brakes / speed bar / turns / pendulum / collapse and
  re-inflation (43).
- `test/aerobatics.test.mjs` — a scripted test pilot (`test/pilot.mjs`) flies
  every manoeuvre using only the stick, rudder and throttle: jet loop,
  Immelmann, rolls, split-S, stall, left / right spins; ultralight loop,
  Immelmann, roll, hammerhead, stall, spin; paraglider wingovers, spiral dive,
  full stall, spin, and no loops. Then loops and a spin flown through the
  keyboard joystick, as a player would; plus the Lightning's loop, Immelmann, rolls, stall and spin (45).
- `test/map.test.mjs` — the real Bermuda map, roads, and the jet, Lightning, ultralight and paraglider at
  their real start points: standing on the ground, taking off, air starts (31).
- `test/detail.test.mjs` (21), `moored` (8), `houses` (25), `whales` (20), `traffic` (26), `seaplane` (41), `wake` (19),
  `shore` (10), `adaptive` (14): scenery placement and behaviour, the two seaplanes, water wake, shoreline and the
  adaptive render scale.
- `test/water.test.mjs` — the seabed and sea state behind the water: grid and value ranges, deterministic, the
  lagoon's 5-25 m depth with seagrass and patch reefs, rim reef flats, shore profile, south-shore swell several times
  the lagoon's, chop and surf only where exposed, reefs only on exposed shelf, benthic rules, real survey layers, nav data (47).

The smoke test flies the real game through the real keyboard path: jet
take-off, gear, bank, trim keys, ASSIST, cockpit / HUD cameras, autopilot,
pause, restart; Lightning menu card, reheat roll, rotation, gear, cockpit camera; ultralight take-off, bank, cockpit; paraglider beach launch,
toggle turn that swings back level, cruise hold, pilot view. Headless software
WebGL renders at only a few fps, so it drives game time with
`window.__bs.advance(seconds)` — the same input → physics → camera → HUD
update as a real frame, at a fixed step.

## What was verified (and what wasn't)

- **2026-10-17 flight-model refresh (all three aircraft):** `npm test` 142/142
  and the browser smoke test (zero console errors); screenshots reviewed (jet
  take-off / climb / HUD, control surfaces, ultralight, paraglider climb-out,
  brake turn and a collapsed side). Not yet flown by a human — the feel of the
  keyboard stick, trim and ASSIST in real time is the thing to try first.

- **Verified automatically — 2026-10-16 aircraft update (ultralight + paraglider):**
  - `npm test` **113/113** (55 jet + 58 light-aircraft tests): lift-off speeds
    and ground runs, trim speeds, level-flight power, climb rates, glide
    ratios, stick = speed, roll hold (ultralight) and self-levelling turns
    (paraglider), stall in a loaded low-speed turn and hands-off recovery,
    flared landings, hard-landing and splashdown rules, autopilot / cruise
    hold, plus real-map checks (beach launch site, launch from it and climb
    out, ultralight takeoff from runway 12, feet / wheels on the rendered ground).
  - Browser smoke test: all jet checks unchanged + 17 new ultralight /
    paraglider checks, zero console errors; screenshots reviewed (menu picker,
    ultralight chase / side / cockpit panel, paraglider standing, running,
    climbing out over the south shore, turning, pilot view, side view).
- **Verified automatically** (previous build):
  - `node --check` clean on all game modules.
  - **49/49** unit tests (flight model + baked-map sanity) (takeoff, cruise trim, stall +
    recovery, gentle/hard/gear-up/water landing rules, turning, terrain
    sanity, plus the 2026-10-14 control fixes: pitch sign, roll + bank hold
    right after takeoff, roll-out from a steep low-speed bank, symmetric
    roll, 360° roll, inverted hands-off, autopilot, airbrake, afterburner).
  - Browser smoke test (headless Chromium, real key events, DOS controls):
    17/17 checks, zero console errors; cockpit camera verified locked to the
    airframe attitude; cockpit/HUD screenshots reviewed (ladder horizon on
    the real horizon in left and right banks).
  - Roll control (2026-10-14): a 0.4 s tap gives a ~30° bank that holds
    within 0.2° over 4 s hands-off; the opposite key rolls out of a 66° bank
    at 72 m/s in about a second; a 3.6 s hold flies a full 360° roll and
    ends near wings level with < 200 ft lost; inverted hands-off holds
    altitude within ~100 ft; the autopilot levels the wings in ~2 s and holds
    altitude within ±100 ft. Wings-level pitch / trim behaviour is unchanged
    (identical numbers to the previous build).
  - Landing approach-speed sweep: 138/144/150/165/171/175 KTS all touch
    down clean with the auto-trim float technique (worst sink 5.8 m/s at
    138 KTS vs the 7 m/s crash limit) — re-run 2026-10-14, unchanged.
  - Performance runs: dry full throttle → M 0.92 level at 60 s;
    afterburner → M 1.08, altitude stable.
  - A headless-Chromium smoke test runs the full menu → takeoff → climb →
    bank → cockpit view → pause/resume → restart flow with **zero console
    errors**, and screenshots of that run were visually reviewed (menu,
    jet on runway, takeoff roll, climb, cockpit instruments, restart).
- **Not verified by a human play session**: the feel of the controls in real
  time, actual audio output (sound is generated procedurally in the browser
  and only starts after the first click/key — untestable headlessly), and
  long-session performance on a real GPU (headless CPU/SwiftShader rendering
  hit ~28 fps; a laptop GPU should be comfortably smoother).

## Project layout

```
index.html      page shell, menu/pause/crash/help overlays, importmap
styles.css      UI styling
server.js       tiny static file server (port 8123)
js/math3d.js    pure vector/quaternion math (no three dependency)
js/flightModel.js  the 6-DoF flight model for all six aircraft (pure JS, Node-testable)
js/airframes.js    airframe descriptions for all six aircraft (all tuning lives here)
js/controls.js     keyboard joystick + key mapping (shared by the game and the tests)
js/joystick.js     joystick + throttle: axes, buttons, axis set-up (js/joystick-ui.js: its menu panel)
js/world.js     loads the baked map (land cover, roads, elevation, bathymetry, buildings)
js/terrain.js   terrain chunks + land texture from the map, runway frame, physics height, blob shadow
js/aircraft.js  aircraft registry: model, visual, starts, camera, HUD scales, sound, hints, crash text
js/jet.js       Alpha Jet (Blender exterior, cockpit) + the shared wing / hinge / bar helpers
js/lightning.js Lightning F6 (Blender-built exterior and cockpit)
js/cabin.js     loads the Blender-built cockpits, live dials on one canvas (painters in js/dialset.js)
js/loft.js      loft helpers shared by the jet and the ultralight (sections, airfoil thickness)
js/ultralight.js   ultralight (Blender exterior, cockpit panel)
js/paraglider.js   powered paraglider (Blender model; bends the wing, poses the pilot, draws the lines)
js/post.js      HDR post pipeline: MSAA target, bloom, grade, tone mapping, adaptive render scale, quality presets (K)
js/clouds.js    3D sphere-impostor cumulus
js/look.js      toon materials + outlines for the aircraft, moving sun-shadow rig
js/fx.js        particles: afterburner, vapour, dust, tyre smoke, spray
js/life.js      gulls, boats with wakes
js/scenery.js   sky shader, clouds, TXKF airport, buildings (white roofs), trees, landmarks (builds the sea via water.js)
js/natives.js   Bermuda palmettos and Bermuda cedars: shapes, near / far models, drawing
js/seabed.js    reef-platform seabed + sea state: depth, reef / seagrass / sand, swell, chop, surf (pure JS, Node-testable)
js/water.js     the see-through cartoon ocean: swell mesh, seabed march, satellite colour, absorption, caustics, foam, wreck shadows
js/seamarks.js  real buoys, beacons, towers and blinking lights, plus the surveyed moorings
js/roads.js     3D road network: draped asphalt ribbons, kerbs, lane markings, bridges, street lights
tools/bake.mjs  one-off map download + bake (npm run bake) → data/
tools/bake-lib.mjs  the baking pipeline (OSM + elevation → compact layers)
data/           baked map (bermuda.json + *.bin.gz), ATTRIBUTION.txt
js/hud.js       HUD canvas overlay + 3D cockpit gauge panel
js/audio.js     procedural engine/wind/crash audio
js/seaplanes.js, cockpits.js, gauges.js   Goose and Clipper, their period cockpits and steam gauges
js/models/, meshkit.js   Blender-exported aircraft models and their loader (sources in tools/blender/)
js/landmarks.js  lighthouses, hotels, City Hall, forts, airport terminals and hangar, Dockyard wharves, cruise ships and museum, bridges, St George's, Fort Hamilton, the Aquarium (Blender-built)
js/bridges-plan.js  centre lines and deck heights of the Causeway, Swing Bridge and Somerset Bridge
js/seabase.js, dockyard.js   Darrell's Island flying-boat base; Dockyard South Basin quay, tanks, marina
js/detail.js, groundcover.js, sand.js   close-range ground detail, grass and blowing sand
js/houses*.js, house-models.js, blocks.js, gardens*.js   Blender-built houses and shops, flat-roofed blocks, garden walls and hedges
js/moored*.js, traffic*.js, whales*.js   moored boats, road traffic (Blender-built vehicles), humpback whales
js/parked-plan.js   rows of parked scooters and cars in Hamilton
js/wake.js, wind.js, adaptive.js   water wake, shared breeze, adaptive render scale
js/input.js     keyboard input
js/ui.js        menu/crash/pause/help overlay logic
js/main.js      game loop, state machine, cameras
test/flight.test.mjs  Alpha Jet flight-model tests
test/lightning.test.mjs  Lightning F6 flight-model tests (atmosphere, Mach, fuel, handling, landing)
test/light.test.mjs   ultralight + paraglider flight-model tests
test/aerobatics.test.mjs  loops, Immelmann, rolls, spins… for all four aircraft
test/map.test.mjs     real-map, roads and start-point tests
test/water.test.mjs   seabed + sea-state tests (rough south shore, calm north lagoon), real survey layers, nav data and light patterns
test/landmarks.test.mjs  landmark models: placement, heights, triangle budget, distance layers
test/natives.test.mjs  palmettos and cedars: where they stand, triangle budget, near / far models
test/pilot.mjs        scripted test pilot (manoeuvres through the stick / rudder / throttle only)
test/keys.mjs         headless keyboard pilot (the game's key mapping + keyboard joystick)
test/smoke.mjs        Playwright browser smoke test
```
