# Bermuda Skies ✈

A playable 3D flight simulator that runs locally in your browser.
You fly a pocket **Dornier Alpha Jet**, an **ultralight** or a **powered
paraglider** over a **real, true-to-scale map of Bermuda** (OpenStreetMap + elevation data, drawn in a cartoon style) — the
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

Pick one on the menu (the choice is remembered; `?aircraft=ultralight` or
`?aircraft=ppg` in the URL also selects one).

| | Alpha Jet | Ultralight | Powered paraglider |
|---|---|---|---|
| What | Dornier Alpha Jet trainer | open-air high-wing, 50 hp tractor two-stroke | 25 m² ram-air wing, 25 hp caged pusher motor |
| Start | TXKF runway 12 · 2,000 ft | TXKF runway 12 · 1,200 ft | south-shore beach (foot launch) · 800 ft |
| Lift-off | 110–125 kt | ~35 kt after ~70 m | ~18 kt after ~13 m of running |
| Cruise | 300–600 kt, M 1.05 with AB | trims to ~44 kt hands-off | trims to ~22 kt hands-off |
| Climb | thousands of fpm | ~600 fpm at full power | ~700 fpm at full power |
| Glide (idle) | — | ~6 : 1 | ~8 : 1 |
| Stick | pitch (auto-trims level) | **airspeed**: ↓ slower / nose up, ↑ faster | ↓ **brakes** (slower), ↑ **speed bar** (faster) |
| ← / → | roll rate, release holds bank | roll rate, release holds bank | **brake toggles**: hold to turn (up to ~35° bank), release and the wing levels itself |
| Gear / AB | G / A | fixed gear | your feet |
| P | autopilot: wings level + altitude | + auto-throttle at trim speed | "cruise hold": level + altitude + auto-throttle |

On the light aircraft **the throttle sets your climb or descent and the stick
sets your speed** — exactly how a trimmed light aircraft flies. ~60 % power
holds the ultralight level, ~30 % holds the paraglider level, idle is a glide.

### First flight — ultralight
1. Pick **Ultralight** → **✈ Take off from TXKF · runway 12**.
2. **SHIFT + =** for full power; at ~35 KTS hold **↓** to raise the nose and it flies.
3. Let go of the stick — it settles at ~44 KTS and climbs ~600 fpm. Ease the
   throttle back (**-**) to ~60 % to level off.
4. **← / →** bank and hold, like the jet. Steep turns at low speed stall it
   (STALL warning, it sinks and recovers by itself when you let go).
5. Land: throttle back to ~30 %, aim for the runway at 35–45 KTS, and hold **↓**
   just above the ground to flare. **B** brakes after touchdown.

### First flight — powered paraglider
1. Pick **Paraglider** → **🪂 Launch from the beach · south shore**.
2. **SHIFT + =** and you start running along the sand with the wing overhead;
   a touch of **↓** (brakes) helps it lift you off at ~18 KTS.
3. Hold **← / →** to turn (brake toggle), release to straighten. **↑** pushes the
   speed bar (~30 KTS), **↓** brakes you down to ~17 KTS.
4. Sightseeing: ~30 % throttle holds level; **P** = cruise hold (level, altitude
   and throttle handled for you) so you can look around with **F1** (pilot's
   view) or **F6**. **SHIFT T** speeds up time on the long legs.
5. Land: throttle to idle (~8 : 1 glide), come in along a beach or field and
   hold **↓** about 10 ft above the ground to flare. Sinking > ~800 fpm or
   landing in a bank crashes; the sea is a splashdown.

### First flight — Alpha Jet (runway start)
1. Menu → **✈ Take off from TXKF · runway 12**.
2. **SHIFT + =** for full power and watch the speed build.
3. Around **110–125 KTS** the hint will say *NOW!* — hold **↓** (stick back)
   until you're climbing, then release to let it trim level. Gear up with **G**.
4. Bank with **← / →**: the jet rolls while the key is held and **holds the bank
   when you let go**, giving a steady turn (banks under ~5° snap back to wings
   level). Full aileron rolls are allowed.
5. To land: line up on the **12/30** runway (3 km, at sea level; fly a
   shallow inbound — the HUD heading is *magnetic*, so you'll read ~12 / ~30), approach at **145–170 KTS**, gear down (**G**), keep the
   stick relaxed so the auto-trim floats you in, touch down gently
   (< ~1500 ft/s sink is safe; hard hits crash), then **B** to brake.

### Airborne start
Menu → **☁ Start in flight · 2,000 ft** drops you in level flight over the
ocean at ~2,000 ft if you just want to fly immediately.

## Controls — DOS *F-15 Strike Eagle III* style

The arrow keys are the joystick, exactly like the old DOS sims: **↑ pushes the
stick forward (nose down), ↓ pulls it back (nose up)**. If you'd rather have
↑ = climb, tick **Invert pitch** on the menu or press **I** in flight (saved
in your browser).

| Key | Action |
|---|---|
| **↑ / ↓** | Stick forward / back (nose down / up) |
| **← / →** | Roll left / right — release to hold the bank (steer on the ground) |
| **=** / **-** | Throttle up / down 10 % (hold to keep moving) |
| **SHIFT =** / **SHIFT -** | Max / min power |
| **A** | Afterburner on/off (lights at full power) |
| **P** | Autopilot — wings level + altitude hold (any stick input disconnects) |
| **G** | Landing gear (locked while on the ground) |
| **B** | Brakes on/off — wheel brakes on the ground, airbrake in the air (SPACE = hold brakes) |
| **Q / E** | Rudder left / right |
| **F1** · **F2** · **F3** · **F5** · **F6** | Cockpit · full HUD · rear · chase · side view (Mac: may need **fn**) |
| **V** | Toggle cockpit / chase |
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

On the light aircraft **A** (afterburner) and **G** (gear) just tell you they
don't have one, and **B** is wheel brakes / digging your heels in on the ground.

Cockpit HUD (F1 / F2): conformal pitch ladder (the 0° line sits on the real
horizon), flight-path marker, heading tape, speed and altitude tapes, bank
scale, G / Mach / AoA, throttle, gear, brakes, autopilot, vertical speed and
radar altitude, plus STALL / PULL UP / WATER warnings. The cockpit camera is
fixed to the airframe, so the view banks and pitches with the jet. The 3D
dashboard gauges (F1) mirror airspeed, attitude, altitude, heading and V/S.

## Flight models

### Alpha Jet

Full **6-DoF rigid body** (forces and moments through the inertia tensor,
quaternion attitude), tuned to Dornier Alpha Jet performance:

- Takeoff: rotate ~**110–125 KTS** (model liftoff ≈ 120 KTS at full throttle)
- Approach/landing: **145–170 KTS** with gear + flaps (verified clean
  touchdown from 138–175 KTS; sink at contact 2.8–5.8 m/s vs a 7 m/s crash limit)
- Level max speed: ~**M 0.92** dry (611 KTS); **afterburner (X) goes
  supersonic** (measured M 1.05–1.08 in a 60 s run)
- Stall: clean stall ~19.5° AoA (~105 KTS in level flight); a 2 s full-stick
  pull stalls it, and releasing the stick recovers cleanly

Handling is intentionally forgiving, not a professional sim: an auto-trim
elevator self-levels at neutral stick (hands-off flight trims level and
holds — upright *or* inverted), turns are coordinated by a weathervane effect,
and the roll axis is **rate-command / attitude-hold**: holding ← / → rolls at
up to ~100°/s (less at low speed), releasing stops the roll crisply and holds
that bank exactly. Full 360° aileron rolls are allowed and recoverable. The
autopilot (P) levels the wings and holds the altitude it was engaged at. Hard landings
(sink > ~7 m/s), gear-up touch-downs, wings-off touch-downs, terrain strikes,
and splashdowns all crash the jet — the crash screen tells you why and
**R** restarts. Water is a crash surface only (there are no water landings —
this is a jet, not a floatplane).

### Ultralight and powered paraglider (`js/lightModel.js`)

A separate, "realistic-lite" model built for slow, floaty aircraft: a point
mass flown in wind axes (airspeed, flight-path angle, heading, bank, angle of
attack). The forces are the real ones — lift and drag from a CL(α) curve with
a gentle stall, a propeller thrust curve (static thrust, then power ÷ speed),
and gravity — so the energy behaviour is genuine: power sets climb rate, idle
is a glide at the aircraft's own glide ratio, a bank costs lift (the pitch law
asks for 1/cos(bank) like a pilot would, until the wing runs out and stalls).
The attitude is derived from the flight path, which keeps these aircraft rock
stable on a keyboard. The pitch stick commands airspeed (the "trim"), the
throttle commands the flight path. Numbers are Quicksilver/Kitfox-class for the
ultralight (250 kg, 15 m², 50 hp) and a typical 25 m² wing + 25 hp motor for the
paraglider (130 kg). Both stand on the **rendered** ground (`meshHeight`,
which matches the drawn terrain triangles exactly), so wheels and feet sit on
the sand or grass you see anywhere on the island. The paraglider's launch site
is found automatically on the baked map: the longest flat run of beach with
the sea alongside (`World.computeBeachStart`).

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

Map origin is the middle of the runway. Trees are scattered from land-cover
class (dense on wooded land, light garden planting among houses) and thin out
beyond ~4 km. The default data is already in `data/`, so `npm start` just works.

```bash
npm run bake                 # re-download OpenStreetMap + elevation and re-bake (needs internet, a few minutes)
npm run bake -- --refresh    # ignore the cached download and fetch fresh
node tools/bake.mjs --from FILE.json.gz   # bake from a saved raw bundle
```

Slow machine? Open **http://localhost:8123/?lowq** for a light mode with far
fewer trees and palms (the full-density map draws ~350,000 trees and 21,000
buildings, which wants a real GPU).

Caveats: the public elevation data smooths the hills (the highest ground reads
~50 m rather than ~79 m); vegetation density comes from OSM tags plus a default
garden density, so it is a faithful *impression* rather than a tree survey.
Map data © OpenStreetMap contributors (ODbL) — see `data/ATTRIBUTION.txt`.

## Tests

```bash
npm test                 # 113 headless tests: jet (55) + ultralight / paraglider (58), incl. real-map and road checks
npm start &              # then, in another terminal:
node test/smoke.mjs      # browser flight test via Playwright (needs: npx playwright install chromium)
SHOTS=/tmp/bermuda-shots node test/smoke.mjs   # …and save screenshots
```

The smoke test flies the real game through the real keyboard path: the jet
(takeoff with ↓, bank and hold, roll-out, F1/F2 cockpit camera, autopilot,
pause, restart), then picks the ultralight on the menu (takeoff, fixed gear,
bank hold, cockpit) and the paraglider (beach foot launch, brake-toggle turn
that levels on release, cruise hold, pilot view). Headless software WebGL can render at only a few fps, so it drives
game time with `window.__bs.advance(seconds)` — the same input → physics →
camera → HUD update as a real frame, at a fixed step.

## What was verified (and what wasn't)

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
js/flightModel.js  the 6-DoF flight model + all tuning constants (pure JS, Node-testable)
js/world.js     loads the baked map (land cover, roads, elevation, bathymetry, buildings)
js/terrain.js   terrain chunks + land texture from the map, runway frame, physics height, blob shadow
js/aircraft.js  aircraft registry: model, visual, starts, camera, HUD scales, sound, hints, crash text
js/jet.js       procedural jet (body, gear, cockpit)
js/lightModel.js   ultralight + powered-paraglider flight model and profiles (pure JS, Node-testable)
js/ultralight.js   procedural ultralight (wing, pod, prop, tail, gear, cockpit panel)
js/paraglider.js   procedural powered paraglider (arched canopy, lines, pilot, paramotor)
js/scenery.js   sky/ocean shaders, clouds, TXKF airport, buildings (white roofs), trees, palms, landmarks
js/roads.js     3D road network: draped asphalt ribbons, kerbs, lane markings, bridges, street lights
tools/bake.mjs  one-off map download + bake (npm run bake) → data/
tools/bake-lib.mjs  the baking pipeline (OSM + elevation → compact layers)
data/           baked map (bermuda.json + *.bin.gz), ATTRIBUTION.txt
js/hud.js       HUD canvas overlay + 3D cockpit gauge panel
js/audio.js     procedural engine/wind/crash audio
js/input.js     keyboard input
js/ui.js        menu/crash/pause/help overlay logic
js/main.js      game loop, state machine, cameras
test/flight.test.mjs  jet flight-model + real-map unit tests
test/light.test.mjs   ultralight + paraglider unit tests (incl. real-map launch checks)
test/smoke.mjs        Playwright browser smoke test
```
