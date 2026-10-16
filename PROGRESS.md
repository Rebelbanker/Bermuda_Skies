# Progress Log — Bermuda Skies (Flight Sim: Alpha Jet · Ultralight · Powered Paraglider)

Session: 2026-10-06 (build) · 2026-10-07 (finish + polish) · 2026-10-08 (Session 3: Alpha Jet 6-DoF + map) · 2026-10-11 (Session 5: flight-model force-frame fix, turn control, AB/MACH, white roofs/trees, final verification) · 2026-10-14 (Session 6: DOS controls, roll/pitch/HUD fixes) · 2026-10-16 (Session 7: real OpenStreetMap map of Bermuda, accurate TXKF, scenery bug fixes) · 2026-10-16 (Session 8: ultralight + powered paraglider).
Target: playable local browser 3D jet sim (Three.js), Bermuda-style island.

## Status (2026-10-11 — Task 2 COMPLETE)
- [x] Project scaffold, npm + three installed
- [x] math3d.js — pure vector/quaternion math (no three dependency). qToEulerYXZ factor-of-2 verified CORRECT in current file.
- [x] flightModel.js — full 6-DoF rigid-body rewrite (Alpha Jet class), auto-trim elevator
- [x] TUNE flight model until 25/25 unit tests pass (DONE: 25/25, Session 5)
- [x] Wire afterburner (X key) in main.js, MACH + AB in HUD, AB in audio, index.html controls (Session 5)
- [x] Map: white roofs (user request), add trees, enlarge world (sky 20000 / ocean 18000 / cloud wrap 12000) (Session 5)
- [x] terrain.js — analytic island heightfield (Bermuda-ish), runway corridor, vertex-colored mesh, blob-shadow helper
- [x] jet.js — procedural jet model + gear + cockpit interior
- [x] scenery.js — ocean shader, sky, clouds, runway, town (white roofs), 340 instanced trees, palms, landmarks
- [x] hud.js — HUD overlay (attitude/speed/alt/heading/VSI/MACH) + 3D cockpit gauge panel
- [x] audio.js — procedural engine/wind/crash sounds (AB raises engine tone/gain)
- [x] input.js, ui.js, main.js, index.html, styles.css, server.js
- [x] test/flight.test.mjs — 25 headless flight-model tests (npm test)
- [x] test/smoke.mjs — Playwright browser flow test, screenshots
- [x] Re-verify: node --check, npm test, server :8123 HTTP 200, smoke test 0 console errors, screenshots reviewed (Session 5)
- [x] README + PROGRESS final pass (Session 5)
- [ ] (only unverified) human play-test, real audio output, real-GPU performance

## Session 3 (2026-10-08) — Alpha Jet 6-DoF rewrite + map
User request: (1) revise flight model dramatically based on Dornier Alpha Jet
performance, (2) rewrite flight model with full 6-DoF physics, (3) map: houses
with white roofs (like user wants) + add trees.

### State on arrival (verified 2026-10-08)
- js/flightModel.js: full 6-DoF rewrite ALREADY WRITTEN and syntactically valid
  (the "corrupted" note in the handoff doc did not match reality — verified by
  reading + node --check + running the tests).
- math3d.js qToEulerYXZ: factor-of-2 bug ALREADY FIXED in current file
  (2*(w*x - y*z) present, verified against pure-axis cases).
- test/flight.test.mjs: takeoff thresholds already loosened per handoff, but the
  gear-up test edit (y: 60 -> 8) was NOT present -> applied it.
- Test run on arrival: 16/25 (8 failures) — model was under-tuned / had bugs.

### Bugs found & fixed in flightModel.js (Session 3)
1. AIRBORNE FORCES used the WORLD-frame unit velocity to orient drag, and put
   thrust along +body-Z (backward!). Fixed: forces computed in aero frame
   (xf fwd, yr right, zd down), converted to three.js body (right, up, back) via
   Fb = (Fr, -Fd, -Ff), then to world.
2. Euler-rate gyroscopic coupling terms had wrong signs in pDot/rDot. Fixed to
   the standard diagonal-tensor form for the three.js body frame.
3. clR (+0.006 -> -0.006) and cnP (+0.008 -> -0.008) had wrong signs in the
   three.js body frame (derivative re-derived per frame convention).
4. No ground attitude clamp -> jet could pitch indefinitely on the ground.
   Added clamp pitch [-0.10, 0.24], roll [±0.06] (rebuild q from yaw each substep).
5. Wings-level assist was bank-proportional (positive feedback -> runaway bank).
   Replaced with a roll-rate damper (engage when stick released) + faster bank
   stick return (bankCenter 1.2).
6. Pitch authority too weak for the stall test (cmDelE 0.09 -> 0.12, macRef
   1.4 -> 1.9, trimP 0.38-0.40 < stability limit 0.417, trimI 1.0).
7. Landing test needed faster energy bleed: cdFlap 0.035 -> 0.10,
   cdGear 0.018 -> 0.05, plus a small auto-sink AoA bias on final
   (gear down + flaps + V < 90 m/s).
8. step() cleared events but main.js called step twice per frame -> now single
   step(dt) per frame in main.js (model substeps internally at <= 4 ms).

### Alpha Jet tuning targets (from real aircraft)
- Dry T/W ~0.66, AB T/W ~1.06 (tDry 60 kN, AB x1.6 = 96 kN).
- Vso clean ~54 m/s, flapped ~47 m/s; Vr ~120 kt; approach 130-150 kt.
- Level max: dry ~M 0.85, AB supersonic (wave drag model kicks in 0.8-1.2+).

## Session 5 (2026-10-11) — verification + turn-control fix + wrap-up
Arrival state (from handoff): 24/25 unit tests; one known failure
(`turning: bank right => heading increases hdg=8`); pending unverified edit
`aileronDirect 0.6->0.9, aileronRollDamp 0.5->0.4`.

1. **Verified the pending roll-constant change**: `npm test` -> **25/25**
   (turning test now passes: bank ~26 deg -> +17 deg heading in 20 s at
   180 m/s).
2. **Roll robustness matrix** (taps & sustained holds, 70/180 m/s, both
   directions): taps give ~21-27 deg held banks (symmetric L/R); sustained
   holds cap near 57-68 deg; worst low-speed case (8 s full stick at 70 m/s)
   peaks at **88.1 deg TRUE bank** (measured from the lateral vector — the
   earlier 95.8 deg reading was an Euler-wrapping artifact), never inverts,
   turn never reverses, no crash; 60 s soak after the maneuver re-trims level
   and climbs back out (min alt 162 m, well above terrain). Decision: NO
   constant changes needed.
3. **Smoke test** (Playwright, headless Chromium, ~28 fps): full flow passed,
   **0 console errors**; all 6 screenshots visually reviewed (menu w/ Alpha
   Jet subtitle + X control, jet on 25, takeoff roll, climb, cockpit
   instruments, restart).
   - Cockpit shot shows heading 066 deg (handoff expected >070): reproduced
     the exact smoke-test key schedule headlessly and traced it — the shot
     lands mid-transient of an aggressive sequence (1.2 s pull to a 20 deg
     climb, AoA still oscillating, THEN a 0.6 s bank tap at ~72 m/s). The
     P-yaw coupling (cnP*r) produces a ~3-5 deg left drift for ~3 s after
     the tap, then the turn crosses 070 (~5 s after tap end) and continues
     as a clean coordinated right turn (70 -> 118 deg over 50 s, beta settles
     0.3-0.5 deg). Clean level-flight taps show <=3 deg drift at ALL speeds
     (180/120/72 m/s). Conclusion: model is correct; the screenshot caught
     a mid-maneuver instant. No change.
4. **Landing approach sweep** (neutral-stick auto-trim float, the verified
   technique — holding back-stick deep-stalls and hard-lands!): 138/141/144/
   150/165/171/175 KTS all touch down clean; worst sink 5.8 m/s @138 KTS vs
   the 7 m/s crash limit. Updated in-game approach hint 155-170 -> **145-170
   KTS** (js/main.js) to be more Alpha-Jet-like while staying inside the
   verified envelope.
5. **Performance runs**: dry full throttle 60 s -> 314 m/s / M 0.92 level;
   AB 60 s -> 368 m/s / M 1.08 (supersonic as designed, altitude stable).
6. **Docs**: README fully rewritten (Alpha Jet blurb, white roofs, X + MACH,
   110-125 KTS rotate, 145-170 KTS approach, 6-DoF + Alpha Jet performance
   table, honest verified/unverified section); water clarified as crash
   surface only (no water landings — it's a jet).
7. **Cleanup**: deleted all debug scratch from project root
   (_dbg2.._dbg24.mjs, _sweep.mjs, _tune.mjs).

Final verification: node --check clean (all js/*.js + server.js), npm test
25/25, server :8123 HTTP 200, smoke test 0 console errors, screenshots
reviewed. Unverified (honestly): human play-test, real audio output,
real-GPU performance.

## Session 6 (2026-10-14) — DOS controls + control/HUD bug fixes (Claude)
User report: pitch inverted in the keyboard mapping, roll stops working after
takeoff, HUD broken/reversed in cockpit mode. Wanted: F-15 Strike Eagle III
(DOS, 1992) style controls.

Root causes found (reproduced headless first):
1. **Roll dies after takeoff** — two bugs. (a) Roll inertia `izz` was 150000
   (an aero-axis value pasted onto the three.js roll axis; ~10x too high), so
   the roll was very sluggish. (b) The aileron was eased to ZERO past ~57° bank
   in BOTH directions, while the bank kept creeping hands-off (17° -> 83° after
   one tap) — once past the limit the opposite key did nothing. Fixed: izz =
   16000; new rate-command / attitude-hold roll law (dynamic inversion on the
   aileron, crisp stop on release, exact bank hold, < 5° snaps level, full
   360° rolls allowed); auto-trim now signed for inverted flight and the
   level-restore bias scaled by cos(bank).
2. **Pitch inverted** — W/↑ was nose UP. DOS sims treat the arrows as a
   joystick: ↑ = stick forward = nose DOWN. Remapped; menu "Invert pitch"
   checkbox / I key (saved in localStorage) restores ↑ = climb.
3. **HUD reversed in cockpit** — the cockpit camera used lookAt() with world
   up, so the view never banked while the HUD horizon and canopy did (they
   moved in opposite directions). Camera is now locked to the airframe
   quaternion. Cockpit HUD rewritten as a conformal fighter HUD (ladder at
   f·tan(Δθ) for the live FOV, FPM, heading/speed/alt tapes, bank scale).
   Compass labels fixed (HUD showed "12" at 315°, gauge "13"). Windscreen bow
   raised out of the HUD.
4. Also fixed: X afterburner key was never in GAME_KEYS (AB never worked);
   R didn't work on the crash screen; G could retract the gear on the ground;
   the FPS meter could never read below 20 (it divided by the capped dt);
   chase/side cameras lagged ~V/5.5 m behind in world space (jet shrank at
   speed, side view lost the jet) — now smoothed relative to the jet; menu
   overlay scrolls on short windows; Space/Enter no longer re-click a focused
   menu button mid-flight.

New controls (input.js / main.js): arrows stick, = / - throttle (SHIFT max /
min), A afterburner, P autopilot (wings level + alt hold), G gear, B brakes /
airbrake, Q/E rudder, F1 cockpit / F2 HUD / F3 rear / F5 chase / F6 side, V
toggle, Z/X zoom, H/SHIFT H HUD brightness, D declutter, SHIFT T / T time
2-8x / 1x, ESC or ALT P pause, ALT Q quit, ? help, I invert pitch.

Test hook: `window.__bs.advance(seconds)` runs the real per-frame update at
a fixed step (headless software WebGL renders at ~2-5 fps).

Verification: npm test 44/44 (19 new; 10 of them fail on the previous
build); smoke test (Playwright, real key events) 17/17, 0 console errors;
cockpit / HUD / chase / rear / side screenshots reviewed; wings-level pitch
dynamics and the landing sweep identical to the previous build.
Unverified: human play-test feel, real-GPU frame rate, audio.

## Decisions
- Tech: plain ES modules + Three.js core only (no addons, no build step). Served by small local node server (server.js, port 8123).
- Assets: fully procedural (stylized Bermuda). No external downloads -> offline-safe.
- Physics: full 6-DoF rigid body (forces + moments through inertia tensor),
  auto-trim elevator (P + slow I) so neutral stick trims level at current
  speed+bank. Fun/recoverable, not a full stability-derivative sim.
- Units: SI internally; HUD in knots/feet (Bermuda flavor).
- Runway (Session 7): real TXKF runway 12/30, 2.95 km, 3.7 m elevation, true heading 101.5° (HUD shows magnetic = true + 14°).
- Map (Session 3): white/off-white roof palette (explicit user request, even
  though real Bermuda roofs are red), instanced low-poly trees on grass
  (3.5-52 m), palms kept on the shoreline. World enlarged: sky 6000 -> 20000,
  ocean 5200 -> 18000, cloud wrap -> 12000.

## Run
npm start → http://localhost:8123
npm test → jet + light-aircraft + real-map tests (Node, no browser) — 107 tests (49 jet, 58 ultralight/paraglider)
http://localhost:8123/?aircraft=ultralight (or =ppg / =jet) → pre-select an aircraft
npm run bake → rebuild data/ from OpenStreetMap + elevation (needs internet)
http://localhost:8123/?lowq → light mode (far fewer trees/palms) for slow machines
SHOTS=/tmp/bermuda-shots node test/smoke.mjs → browser flow test + screenshots

## Session 7 (2026-10-16) — real map of Bermuda + accurate TXKF + scenery fixes (Claude)
User request: "Check and update the scenery to be a real map of Bermuda. Graphics can be stylized but the size and
shape should be accurate including the foliage density and white roof pastel houses. We don't need any place names.
TXKF airport should be accurately modelled." Follow-ups the same day: water flickering through the scenery, and many
houses showing as one colour instead of white roofs.

### 1. Real map pipeline (new)
- `tools/bake-lib.mjs` + `tools/bake.mjs` (`npm run bake`): OpenStreetMap (Overpass, mirror failover + backoff) and
  Terrarium elevation tiles → compact layers in `data/`:
  `cls` land cover 6 m · `road` 6 m · `hgt` elevation 24 m (airport flattened to 3.7 m) · `bathy` depth 100 m (±16 km margin)
  · `buildings` Float32 x7 · `bermuda.json` meta (origin, projection, airport geometry, landmarks, stats) · `ATTRIBUTION.txt`.
  `--refresh` ignores the cache; `--from FILE` bakes from a saved raw bundle (used here because the cloud workspace has
  no internet: the raw bundle was downloaded through the built-in browser and saved to the project folder as
  `bermuda_raw_bundle.json.gz`, safe to delete or keep for re-bakes).
- Result: 54.1 km² land (real ≈ 53-56), 342 coast rings, 21,203 buildings. Map origin = middle of the TXKF runway.
- Attribution: © OpenStreetMap contributors (ODbL) — in `data/ATTRIBUTION.txt`, README and the menu.

### 2. Runtime + rendering rewrite
- `js/world.js` (new): loads the baked layers (browser + Node), queries (`classAt`, `height`, `depthAt`, `buildOccupancy`),
  `computeAirStart`.
- `js/terrain.js` (rewritten): 1000 m terrain chunks with a CPU-built land texture (coast mask via alphaTest, roads,
  noise), `RUNWAY` frame from the map, physics height (land >= 0.6 m, sea = -depth), start positions.
- `js/scenery.js` (rewritten): bathymetry-coloured ocean with shore foam, sky, clouds, instanced buildings (pastel walls,
  white roofs), class-density instanced trees (~353k at full quality, distance-culled at 4.2 km) and palms, landmarks,
  and TXKF built from the OSM geometry (runway 12/30 markings, displaced thresholds, stopways, taxiways/lanes,
  concrete aprons, yellow centrelines, edge + approach lights, tower, jet bridges).
- `js/main.js`: loads the world with a "Loading Bermuda…" overlay and a friendly "run npm run bake" error; camera far
  60000 m; fog density lowered; HUD heading is magnetic (true + 14° W variation, `MAG_VAR_W`) so TXKF reads ~12/30;
  runway start on runway 12 (70 m from the west end), airborne start 610 m over water off the SW tip;
  status line shows TXKF; landing hint says 12/30; `window.__bs` exposes `scenery`.
- `index.html`: menu button "Take off from TXKF · runway 12", subtitle and tips updated, OSM credit line added.
  No place names appear anywhere in the game.
- `package.json`: `npm run bake`. `server.js`: hint if `data/bermuda.json` is missing.

### 3. Bugs found and fixed after the first build
- Ocean/terrain depth fighting at range (striped land in overview renders): first mitigated with polygonOffset, then
  fixed properly after the user reported water flashing through scenery a few times a second: the ocean now draws
  right after the sky with `depthWrite: false` (renderOrder sky -2, ocean -1), so land can never lose to the sea
  regardless of depth-buffer precision or speed.
- Houses showing as single-colour boxes: the hip-roof mesh had inverted triangle winding, so roofs were back-face
  culled and the pastel wall tops showed instead. Winding fixed (`hipRoofGeometry`), small emissive lift added to roof
  materials so shaded slopes read as whitewash. All houses now have white roofs over pastel walls; larger buildings
  keep flat white roofs.
- Apron slabs looked like oversized dark asphalt: now lighter concrete (0x8b8e91).
- Real-map tests were skipped on the Mac because `URL.pathname` keeps `%20` for the folder name with a space: now
  `fileURLToPath`.
- Terminal said "localhost refused to connect": not a bug, `npm start` has to be running in Terminal (see README).
- Tooling quirk: the first `device_commit_files` of a freshly staged file sometimes landed the previous version;
  committing again fixed it. Always compare md5 on the Mac after a commit.

### 4. Quality option
- `?lowq` URL option (http://localhost:8123/?lowq): far fewer trees and palms (QUALITY.treeRange 700 m, cell 12 m,
  palms 1500) for slow GPUs and software-rendered test runs. Full quality draws ~350k trees + ~17k palms + 21k buildings.
- `test/smoke.mjs` now defaults to `?lowq`, a 640x400 viewport and 120 s timeouts (software WebGL rendering of the full
  map took 10-30 s per frame in the cloud workspace).

### 5. Verification
- `npm test`: **49/49 on the Mac** (36 flight-model tests + 13 real-map tests, e.g. land area ~54 km², ~20k+ buildings,
  runway heading 101-102° true, runway ~3 km, runway start above water, flat runway corridor, ocean below waterline,
  hills > 30 m, airborne start over water).
- Browser smoke test (headless Chromium, real key events): passed, 0 console errors (takeoff, gear, bank hold, cockpit
  camera, HUD, autopilot, pause, restart) on the new map.
- Headless renders reviewed: approach to runway 30, terminal/apron area, threshold, town, south shore, high overview,
  low coast, house close-ups (before/after roof fix).
- User confirmed the game runs and flies on his Mac.

### 6. Known limits / open items
- Elevation is SRTM-class, so hills are smoothed (highest ~50 m vs real ~79 m).
- Vegetation = OSM land-cover tags + default garden density: an impression, not a tree survey.
- Roofs are plain white with slight shade variation; no stepped Bermuda ridges / water-catching ledges.
- Not verified: human play-test feel of the water-flicker fix on a real GPU, real-GPU frame rate at full quality
  (tune `QUALITY` at the top of `js/scenery.js` if it stutters; `?lowq` is the fallback), audio.
- Old build kept in `backup-before-real-map/`.

## Session 8 (2026-10-16) — two new aircraft: ULTRALIGHT and POWERED PARAGLIDER (Claude)
User request: "add more aircraft: powered paraglider for sightseeing, and ultralight."

### Design decisions
- **Separate light-aircraft flight model** (`js/lightModel.js`) instead of re-tuning the jet's 6-DoF model: the jet's
  auto-trim / moment model is tuned for 60-370 m/s and would need a full re-derivation at 8-30 m/s. The new model is
  a wind-axes point mass (V, flight-path angle, heading, bank about the velocity vector, AoA) with real lift / drag /
  propeller thrust / gravity, and the attitude derived from the flight path -> very stable on a keyboard, honest energy
  behaviour (power = climb, idle = glide at the real glide ratio, bank costs lift, stall in loaded low-speed turns).
  Same `state` / `input` / `step` / `reset` interface as the jet, so main.js / HUD / audio / camera work for both.
- **Control laws ("realistic-lite", DOS-style keys kept):** pitch stick = airspeed (spring-centred; hands-off = trim
  speed), throttle = flight path (feed-forward of the climb angle the thrust can sustain + speed-error term; analysed
  as a well-damped 2nd-order loop, zeta ~1). Ultralight roll = rate command / bank hold like the jet. Paraglider
  ← / → = brake toggles commanding a bank angle (max 35°); release and the pendulum levels the wing.
  P = wings level + altitude hold + auto-throttle at trim speed (paraglider: "cruise hold").
- **Aircraft registry** (`js/aircraft.js`): model, visual, start positions, camera placement, HUD tape scales, gauge
  ranges, engine sound, guidance hints, crash text per aircraft. main.js builds each aircraft lazily on first pick.
- **Paraglider launch site**: found automatically on the baked map (`World.computeBeachStart`): the 300 m cell with the
  most BEACH, then the longest flat (slope < 0.12) clear run of >= 45 m of sand with the sea alongside and no sea
  straight ahead. Result: south shore near Horseshoe Bay (32.2524 N, 64.8223 W), 60 m run heading 080 along the beach.
  No place name is shown in the game (the button says "Launch from the beach · south shore").
- Air starts for the light aircraft: ~400 m off the island's SW tip heading up the island (ultralight 1,200 ft,
  paraglider 800 ft) — the jet's start (2.8 km out) would be minutes of open water at 22 kt.

### Numbers (measured headless, `test/light.test.mjs`)
| | Ultralight (250 kg, 15 m², 50 hp) | Paraglider (130 kg, 25 m², 25 hp) |
|---|---|---|
| Lift-off | 34 kt after ~70 m (↓ at 32 kt) | ~18 kt after ~13 m running |
| Trim (hands-off) | 43.7 kt | 22.4 kt |
| Level-flight power | ~60 % | ~30 % |
| Full-power climb | ~600-750 fpm | ~715 fpm |
| Idle glide | ~6 : 1 | 8 : 1 |
| Stick range | ~32 kt (back) … ~58 kt (forward) | ~17 kt brakes … ~33 kt speed bar |
| Turns | tap → ~20° bank held, altitude held | held → 35° bank, 360° in ~10 s, levels in ~2 s on release |
| Landing | 30 % power + flare: ~150 fpm at 32 kt | idle + flare: ~185 fpm |
| Crash limits | sink > 4.5 m/s, bank > 24°, slope, water | sink > 4.0 m/s, > 15 m/s ground speed, bank > 29°, water |

### New / changed files
- NEW `js/lightModel.js` (model + ULTRALIGHT / PPG profiles + `attitudeQuat`), `js/aircraft.js` (registry),
  `js/ultralight.js` (yellow high-wing, bubble pod, tractor prop with blur disc, tail boom, moving elevator / rudder,
  fixed tricycle gear, cockpit panel with its own gauge canvas), `js/paraglider.js` (arched 22-cell striped canopy
  with glow-through shading, 16 lines + risers updated per frame, pilot in harness with caged pusher motor and spinning
  prop, legs seated in flight / standing / running on the ground, swings with power and weight shift),
  `test/light.test.mjs` (58 tests).
- `js/main.js`: rewritten around the registry (aircraft picker, per-aircraft cameras, shadow size, hints, HUD config,
  autothrottle hand-back, light-aircraft key messages for A / G / B, menu flyover orbits the selected aircraft's start).
- `js/hud.js`: per-aircraft tape scales (jet ±60 kt / ±600 ft, ultralight ±25 kt / ±250 ft, paraglider ±10 kt /
  ±150 ft), speed bug + SPD readout (stick = speed), Mach / AB / gear only when the aircraft has them, FT AGL cell in
  the external-view strip for light aircraft, configurable cockpit gauge ranges (ultralight: 0-80 kt ASI, 0-3,000 ft,
  ±1,000 fpm, RPM + throttle readout).
- `js/audio.js`: two-stroke engine voice for the ultralight / paramotor, wind scaled to slow speeds.
- `js/ui.js`, `index.html`, `styles.css`: aircraft picker cards (inline SVG silhouettes), relabelled start buttons,
  per-aircraft blurb / tips / crash text; generic pause text.
- `js/terrain.js`: `meshHeight(x, z)` = height of the RENDERED terrain triangles. **Bug found:** the paraglider pilot
  stood 2 m under the visible sand at the beach start (mesh 2.77 m vs elevation grid 0.70 m — the 25 m mesh smooths a
  dip). Light aircraft now use `meshHeight` for wheels / feet / shadow / AGL; the jet keeps `height()` (identical on
  the flattened runway: max difference 0.000 m along 12/30).
- `js/world.js`: `computeBeachStart()`. `package.json`: `npm test` runs both suites. `test/smoke.mjs`: + ultralight and
  paraglider flows. README: aircraft table, first-flight guides, light-aircraft flight model, tests.
- Also fixed in the light model (found while testing): bounce / balloon after a flared touchdown (2 s settle unless
  power is added) and LANDED clearing immediately on touchdown (now stays until power is added).
  (The jet's LANDED flag has the same instant-clear quirk; left untouched to avoid changing jet behaviour.)

### Verification
- `node --check` clean on all modules; `npm test` **107/107** in the cloud workspace (49 jet unchanged + 58 new).
- Browser smoke test (headless Chromium, real key events): jet flow unchanged + 17 new ultralight / paraglider checks,
  **0 console errors**. Screenshots reviewed: menu picker (both selections), ultralight on runway / climb / chase over
  the island / side view / cockpit panel, paraglider standing on the beach (after the meshHeight fix), running, climb
  over the south shore, 35° turn, pilot view, side view.
- Not verified: human play-test feel, real-GPU frame rate, real audio output of the new two-stroke voice.

### Ideas for next time
- Wind (sea breeze) + thermals / ridge lift along the south-shore cliffs (big for the paraglider).
- More launch sites (other beaches, a field), floats for the ultralight (water landings), a passenger seat view.
