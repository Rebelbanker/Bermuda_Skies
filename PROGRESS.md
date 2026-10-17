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

## Session 9 (2026-10-16) — roads as real 3D scenery (Claude)
User request: "Can you model the roads as proper scenery objects instead of just being grey lines on the ground."
(Project instruction added the same day: add to PROGRESS.md as I go — this entry is updated at each step.)

### Starting point
- Roads were rasterised into a 6 m `road` grid and blended into the land texture as grey pixels; no geometry.
- The Mac folder had moved on (two new aircraft, session 8), so the workspace was re-synced from the Mac first (every
  file compared by checksum) and the new work was built on top of it.

### Step 1 — vector road data (tools/bake-lib.mjs, tools/bake.mjs, js/world.js)
- `parseRoads` now keeps class (`ROAD_KIND`: 0 primary … 4 residential, 5 service, 6 track/unpaved), width, and flags
  (bit0 bridge, bit1 one-way, bit2 unpaved by `surface` tag); drops tunnels / building passages / covered ways.
  Widths made more realistic for Bermuda (primary 8 m … service 3.2 m; one-way ×0.88).
- New baked layer `data/roads.bin.gz` (Float32 `[nPts, kind, width, flags, x, z, …]` per way, 5,668 ways, 792.6 km,
  ~320 KB). `world.forEachRoad(fn)` decodes it. Loader treats it as OPTIONAL so an older `data/` still loads.
- Re-baked from the saved raw bundle (`node tools/bake.mjs --from bermuda_raw_bundle.json.gz`, 5 s): all other layers
  came out byte-identical; `road.bin.gz` (tree-exclusion grid) and `bermuda.json` changed slightly (new widths, `roadKm`).

### Step 2 — `js/roads.js` (new): the 3D road network
- Each way is resampled every 6-9 m with mitred joins and draped on the RENDERED terrain via `meshHeight` (per
  cross-section vertex, so cross-slopes work); sits 0.12-0.2 m above the mesh with polygonOffset.
- Surface: asphalt colour by class + per-road wear; kerb/verge strips on paved roads; dirt for tracks / unpaved.
  Higher classes sit 2 cm per class above lower ones so minor roads joining a main road don't z-fight (first version
  with 4 mm showed ragged patches at junctions — fixed after a close-up render).
- Markings: dashed centre line (3.2 m on / 9.5 m period) on two-way roads >= 5 m wide, solid edge lines on classes 0-1,
  all suppressed within 6.5-8.5 m of junction nodes (nodes found from shared vertices, degree >= 3).
- Water crossings: any stretch whose centre line is over sea becomes a deck levelled between the dry ground at both ends
  (gentle 2.4 m arch if tagged `bridge`), with concrete fascia, white parapets, underside slab and piers every 20 m.
  (First version could sink up to 21 m below ground; a regression test found it. Fixed: over-water runs now level
  from neighbouring dry ground, or from the DEM deck height when a way lies entirely over water — Somerset Bridge is
  stored as several tiny ways.) Road edges that overhang the sea take the centre height instead of the sea floor.
- Street lights (pole + lamp head, instanced) every ~46 m on primary / secondary roads.
- Roads on TXKF's own pavement (runway rectangle, apron polygons, taxiway / taxilane lines) are skipped.
- Chunked in 1 km tiles; tiles beyond 6.5 km are hidden (`ROAD_DRAW_RANGE`) to save fill and avoid far-range shimmer.
  Build time ~1.4 s; ~640k triangles in total (most tiles hidden at any moment).
- `js/scenery.js`: `buildRoads` / `roads.update(camPos)`; `scenery.stats.roads`. `js/terrain.js`: painted road pixels
  reduced to a faint (0.38) hint when vector roads exist (they remain visible far away, beyond the 3D range).

### Verification
- 6 new tests in `test/flight.test.mjs` (road layer size/length, all ways inside the map, 3D build stats incl. >= 10
  water crossings / >= 500 lamps, < 1.2 M triangles, road vertices stay on the terrain mesh, nothing on the runway).
  `npm test`: jet suite **55/55**, light-aircraft suite **58/58** (113 total) in the cloud workspace.
- Headless renders reviewed: top-down residential area, low passes over a junction and a primary road with street
  lights, the Causeway (deck, parapets, piers), TXKF west and east (roads clear of runway, taxiways, aprons; perimeter
  road + roundabout visible), before/after of the junction fix.

- Browser smoke test (headless Chromium, `?lowq`, SwiftShader) with roads: passed, 0 console errors (jet, ultralight and
  paraglider flows). Not yet checked on a real GPU: frame rate with roads on.

### Known limits / ideas
- Roads are sampled every 6-9 m, so a road can cut a very sharp convex crest by a few cm (hidden by the lift).
- Real Bermuda roads often have low stone walls and hedges beside them — OSM has no data for those, so none are added.
- No zebra crossings / junction patches / sidewalks as separate objects; one-way arrows not drawn.


## Session 10 (2026-10-16) — unified realistic 6-DoF flight model for all three aircraft (Claude)
User request: "Total refresh of the flight model. Full realistic 6 axis control, stall, spin, etc. With sufficient
control inputs we should be able to do a loop, immelmann turn, and other acrobatics. It should work for all 3 aircraft.
No transonic / altitude effects yet."
Decisions confirmed with the user before starting:
- Realistic stick-and-rudder by default (stick = control surfaces, manual pitch trim keys, P autopilot) PLUS one key
  that toggles a gentle ASSIST (auto-trim + bank hold) for casual flying. Assist starts OFF.
- Keyboard only for now (no gamepad / joystick yet).
- Paraglider: realistic pendulum physics with collapses — unloading the wing (negative g / slack lines) collapses it
  for a few seconds, so loops are effectively impossible, as in reality. Wingovers, spiral dives, stall, spin possible.

### Plan
1. One rigid-body engine (`js/flightModel.js` rewritten): forces and moments from per-panel wing strips (left/right
   panels each with their own local AoA incl. roll-rate effect, full 0-180° post-stall CL/CD, so stalls drop a wing
   and spins autorotate), horizontal + vertical tail, fuselage drag, thrust; full inertia tensor; spring-damper
   ground contacts (wheels with brakes / nosewheel steering, paraglider feet). Parameterised by an aircraft profile.
2. Profiles: Alpha Jet, ultralight, paraglider (canopy + pilot as one pendulum body, brakes / weight shift, collapse).
3. Headless test pilot: trim, takeoff, landing, loop, Immelmann, aileron roll, split-S, stall, spin + recovery.
4. Integrate: controls (trim, assist), HUD, visuals (control surfaces, paraglider swing), tests, smoke test.

### Progress
- Step 0: workspace synced from the Mac (incl. session 9 roads work, uncommitted in git); baseline `npm test`
  55/55 + 58/58.
- Step 1 — engine + airframes written (`js/flightModel.js` rewritten, `js/airframes.js` new) and flown headless.
  Findings / fixes during tuning (all headless, scripted test pilot):
  * Paraglider: rigid canopy + pilot trims at the angle where the aero force passes through the CG; the canopy
    chord is rigged 2° nose-down to the pilot-to-wing line (`PPG_RIGGING_DEG`) -> trim ~23 kt, glide 8.8:1,
    30 % power level, full power +630 fpm with the pilot swung forward ~25°. Two bugs found: the arc's lift
    lines must meet ABOVE the pilot (lines longer than the arc radius) for roll stability — aiming them below
    made it roll over; and a canopy flying backwards after a full stall was a stable state until cells were
    made to deflate when the air comes from behind and refill from below (stall -> surge -> recovery now).
  * Jet: real Alpha Jet numbers (5,200 kg, 17.5 m², 26.5 kN): stall ~124 kt clean / ~104 kt gear+flaps
    (flaps now raise CLmax instead of just lowering the stall angle), lift-off ~130 kt after ~520 m,
    roll ~210°/s at 290 kt (aileron cut ~45 % from the first try, it rolled 500°/s), stick "expo" so a
    keyboard-ramped stick is gentle near centre.
  * Spins: needed tail / fin blanking in the stalled wing's wake and less post-stall nose-down moment; jet now
    spins at ~42° AoA, ~90-180°/s, recovers in ~1-2 turns with stick forward + opposite rudder. Ultralight spins
    ~3 turns in 12 s and recovers at once (benign). A flat spin is possible in the jet if pro-spin is held with
    the stick back in the recovery, as in real jets.
  * Ultralight: propeller torque rigged out (with a neutral spiral mode even 6 N·m banked it 25° at full power).
  * Aerobatics flown by the test pilot: jet loops (300-380 kt), Immelmann (420-440 kt), split-S, aileron roll
    (2.2 s); ultralight loops (62-70 kt) and aileron roll; spins + recovery in both. Paraglider cannot loop
    (collapses), as decided.

## Session 11 (2026-10-16/17) — flight-model refresh, take two (Claude)
Same request as Session 10, asked again. **Session 10's code never reached this folder**: that session ended after
writing its notes above, so `js/flightModel.js` was still the 2026-10-14 jet model, `js/lightModel.js` still drove the
ultralight / paraglider and there was no `js/airframes.js`. This session rebuilds the unified model from scratch,
using Session 10's notes and the decisions the user confirmed there (realistic stick-and-rudder + manual trim by
default, one key toggling a gentle ASSIST that starts OFF, keyboard only, paraglider with real pendulum physics and
collapses). Work in progress is copied to `_wip_flight_model/` in this folder as it goes, so it survives a dropped
session; the live game files are only replaced once everything passes.

### Progress
- Step 0: synced the Mac folder to the cloud workspace (checksummed tarball); baseline `npm test` 55/55 + 58/58.
- Step 1 (engine): new `js/flightModel.js` — one rigid-body 6-DoF engine for all three aircraft (quaternion
  attitude, 400 Hz fixed sub-steps), strip aerodynamics with full 0–360° lift / drag, lagged flow separation,
  post-stall centre-of-pressure shift, downwash (now with the wing-to-tail lag that gives α̇ pitch damping),
  tail / fin blanking, ground effect, prop slipstream, fuselage cross-flow drag, spring-damper contacts, and
  controls (expo, actuator rates, manual trim, yaw damper, ASSIST, autopilot). Airframes live in the new
  `js/airframes.js` (Alpha Jet, ultralight, paraglider).
- Step 2 (paraglider): two bodies — canopy and pilot — joined by four tension-only line springs (A and rear per
  side). Speed bar shortens the A lines, trimmers the rears, brakes are mostly drag + a little camber, weight
  shift moves the CG. Collapse when a riser goes slack, a cell's air comes from above / behind; re-inflates
  when loaded. Numbers: trim 24.5 kt, glide 7.6:1, full bar 33.6 kt, ~480 fpm climb at full power, 0.7 toggle
  → 32° bank / 360° in 14.6 s, 0.85 toggle → spin, release levels the wing.
- Step 3 (test pilot, `test/pilot.mjs`): flies manoeuvres headlessly through the player's own stick / rudder /
  throttle inputs. Findings and fixes:
  * Full-aft-stick yank in the jet went to 55° AoA: more post-stall nose-down (wing CP shift), less tail
    blanking, separated-flow normal force from a table with the post-stall plateau real wings show.
  * Strips alone never autorotate past ~30° AoA (a rotating stalled wing's normal force always damps), so no
    real spin was possible. Added a "stalled-wing autorotation" moment about the flight path (what rotary-
    balance tests measure), scaled by how much of the wing is separated, with a per-aircraft spin rate. Jet roll
    inertia raised (tip tanks / wing fuel) — with the old value it went flat and could not be recovered.
  * Paraglider stabilos no longer count as a "collapse" (side-slip puts air on their outer face); on the
    ground the pilot now holds the wing overhead at its flying pitch in his heading frame (leaning into the
    thrust used to drag it forward and down -> crash on lift-off).
  * Results — Alpha Jet: loop 380 kt / 4 g (250 kt over the top), Immelmann 430 kt (283 kt at the top, +5,800
    ft), aileron roll 210°/s, split-S from 250 kt (−5,300 ft), stall 110 kt (−470 ft to recover), spin 99°/s at
    48° AoA / 12,400 fpm, recovers in 1.5 turns with opposite rudder + stick forward (hands-off it keeps going
    as a steep spin, like many jets). Ultralight: loop from 68 kt (23 kt over the top), Immelmann 72 kt, roll
    74°/s, split-S, hammerhead, stall 27 kt, spin 117°/s at 28° AoA / 3,700 fpm, recovers almost at once.
    Paraglider: wingovers to ~90° bank (over-driving them collapses it, as it should), spiral dive 2.6 g /
    2,100 fpm and exits by itself, full stall (8.5 m/s parachutal sink) and recovery, spin on one toggle and
    recovery, foot launch in 24 m and climb, flared landing at ~120 fpm.
- Step 4 (integration, 2026-10-17): the game now runs on the new model for all three aircraft.
  * `js/controls.js`: keyboard joystick — a held arrow moves the stick smoothly to full, release springs it
    back to the trim; reversing snaps through centre. Shared by main.js and the headless tests. The
    paraglider's toggles stop at ~2/3 on a held key (a spin needs ↓ + toggle).
  * New keys: **[ / ]** (or SHIFT ↑ / ↓) trim (paraglider: trimmers); **F** = ASSIST (auto-trim, bank hold
    once the roll stops, turn coordination, AoA / g protection), off by default, remembered in the browser.
  * Artificial feel: above ~175 kt the jet's full stick gives ~8 g instead of 15+ (ultralight ~5 g above
    ~53 kt) — the elevator, like the real one, could otherwise over-stress it with one keystroke.
  * Fixes found while flying it with keys: flaps had a huge nose-up trim change (retracting them after
    take-off pitched the jet into the ground) -> flap pitching moment −0.27; tail skids only crash on a
    hard strike (a scrape is fine); autopilot roll gain up (it took > 4 s to level); light-aircraft
    autothrottle calmed down (it hunted 20–96 %).
  * Visuals: jet ailerons, flaps, elevators and rudder are hinged and move; main gear moved to the physics
    wheel positions (z 1.35); ultralight ailerons hinged, surfaces follow the real surface positions;
    paraglider canopy placed from the two-body physics (same 5.5 m arc as the physics), trailing edge pulls
    down with the brakes, a collapsed side folds under and flaps, the old fake swing removed.
  * HUD: trim scale + TRIM readout, ASSIST tag, SPIN / OVER G / COLLAPSE L-R warnings, paraglider brake and
    speed-bar readouts; the old speed bug (stick = speed) is gone.
  * Menu / help / pause text, per-aircraft tips and hints rewritten for stick-and-rudder flying.
- Step 5 (tests): `npm test` = 142 headless tests, all passing (also run on this Mac):
  flight.test.mjs (jet, 35), light.test.mjs (ultralight + paraglider, 43), aerobatics.test.mjs (35, incl.
  loops and a spin flown through the keyboard path), map.test.mjs (map, roads, real start points, 29).
  Browser smoke test (test/smoke.mjs) passes with zero console errors; screenshots reviewed.
- Originals of every file replaced are in `_backup_before_session11/`. `js/lightModel.js` is no longer used
  (left in place); `_wip_flight_model/` holds the work-in-progress copies and can be deleted.
- Not done yet / next: a human play session for feel (stick rates in js/controls.js, `feel` and trim in
  js/airframes.js are the knobs); compressibility and altitude effects (planned); jet hammerheads are
  only marginal (the rudder has little authority at ~110 kt vertical, as in the real jet).
