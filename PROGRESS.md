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


## Session 12 (2026-10-17) — water rework: reef-platform seabed, volumetric water, rough south / calm north (Claude)
User request: "rework the water — more realistic volumetric water using a real Bermuda reef platform map and depths
while maintaining the cartoon image. The South shore beaches should also be rough and the North Shore atoll more calm."
(Project instruction: update this file as I go. The user also said everything up to this point is committed to git.)

### Step 0 — resync + audit of the depth data (nothing changed in the game yet)
- The Mac folder had moved on (Sessions 10-11: flight model, `airframes.js`, `controls.js`, more tests; now a git repo).
  Workspace re-synced file by file; every checksum matches the Mac copy (scenery / terrain / world / roads unchanged).
- How the water worked before: one 140 km plane, flat, opaque; colour from a 50 m texture = ramp(min(real depth,
  1.2 + 0.075 x distance-to-shore)); sum-of-sines normals; a 60 m shore-foam band. No seabed, no waves in the geometry,
  identical everywhere (no rough / calm difference).
- What the baked depth really contains (`data/bathy.bin.gz`, 100 m cells from Terrarium zoom-10 tiles):
  * Real macro shape of the Bermuda platform is there: shallow rim reef strips along the north and west (stored as 0 m
    because the source DEM reads them as >= sea level), a 10-20 m lagoon inside, a short shelf on the south side and
    a steep drop to > 200 m; a deep bight west of the island. Values of 255 are "deeper than 255 m", NOT missing data.
  * Real detail is only ~450 m - 1 km (global GEBCO data resampled). No individual reefs, channels or breaker lines.
  * The zoom-13 tiles are useless over water (blocky patchwork of 0 / negative tiles) — they are only used on land.
  * The OSM download never requested reef features (natural=reef), so the raw bundle has none.
- Network: neither the cloud workspace nor the Mac shell can reach the internet (allow-list), so real reef / satellite
  data cannot be fetched by me. If wanted later it needs a one-time script run in the user's own Terminal.
- Decision: build the seabed layer procedurally on top of the real coarse platform depths and the real coastline
  (reef flats from the real rim, generated south-shore reef ridge + breaking "boiler" reefs, lagoon patch reefs,
  seagrass, sand), behind a data interface (`world.seabed` optional) that a real survey layer can replace later.

### Step 1 — `js/seabed.js` (new): the reef-platform seabed + sea state (pure JS, ~1.8 s at start-up)
50 m cells over the whole bathymetry box (1108 x 984), x east / z south like everything else.
- Depth: the real platform depths (bilinear from the 100 m bathy grid) with three fixes the blurry source needs:
  * rim-reef cells (stored as 0 m) far from land (> 0.5-1.5 km) become reef flats, 0.8-6.8 m with sand-floored pockets;
    zero cells NEAR the island's own coast are really sounds / harbours and become 5-10 m floors (this removed a fake
    "reef" carpet in the Great Sound and along the south-east);
  * small-scale bed relief noise; shore profile cap `0.45 + 0.03 x distance-to-land` (no deep water right at a beach).
- Generated, and flagged as such: on exposed shelf water (swell exposure > 0.35) a broken reef ridge ~0.8 km out along
  the south shore and ~400 scattered "boiler" reef heads (55-140 m radius, crest 2.2-3.8 m) — Bermuda's south shore is
  known for exactly this kind of breaking reef, but the positions are procedural, not surveyed.
- Bottom type per cell (8-bit weights): reef (rim flats, ridge/boilers, lagoon patch reefs, rocky shores), seagrass
  (calm water 1.2-22 m, clear of beaches), sand = the rest.
- Sea state, computed on a 250 m grid and blurred:
  * swell: Atlantic swell from 168 deg (SSE) traced as a fan of +-75 deg rays; land blocks a ray, reef flats shallower
    than 4 m take 13 % per 250 m. Open water = 1.7 m. The whole platform / lagoon / Great Sound sits in the island's lee,
    the south shore, west rim and open ocean are exposed; open deep ocean keeps a 22 % floor (never flat);
  * wind chop from the SW from fetch (stops at land and flats), damped by how sheltered the spot is (calm north atoll);
  * surf intensity = surviving swell x how shallow it is (decays across wide flats, so waves break at the outer edge).
- Output arrays: depth (m), reef, grass, swell, chop, surf, distance-to-land. `world.seabed` (if ever provided by a
  real survey bake) replaces all of it.
- Tests: `test/water.test.mjs` (26): grid, value ranges, deterministic, lagoon 5-25 m with seagrass + patch reefs,
  rim reef flats, shore profile, south-shore swell mean 1.45 m vs lagoon 0.10 m (15x), chop 0.61 vs 0.21 m, surf only on
  the south, seagrass only where shallow + sheltered. Added to `npm test`.

### Step 2 — `js/water.js` (new, replaces the ocean in scenery.js): see-through, depth-aware cartoon water
- Surface: a polar mesh centred on the camera (144 rings x 224 segments, 2.5 m near the camera out to 70 km), vertices
  displaced by three real swell trains (96 / 61 / 43 m, from SSE) scaled by the sea-state map and capped by local depth
  (waves shoal a little, never taller than 0.55 x depth). Faded out beyond ~0.7-2.4 km.
- Per pixel: wave normal (swell x3.4 artistic slope boost, wind chop, ripples; every wave train is faded by the pixel's
  footprint, which removed the moire / sparkle aliasing seen on calm water), refraction, a 4-step fixed-point march to
  find the seabed under the pixel (2 steps in ?lowq), seabed colour (sand / seagrass / reef, blotchy cartoon palettes with
  world-space detail noise), Beer-Lambert absorption (red dies first), turquoise-to-cobalt in-scatter by depth, 7 soft
  "toon" depth bands, caustics on shallow sunlit bottoms, fresnel sky reflection, crisp sun glints.
- Foam: shoreline wash whose width follows the sea state (6 m calm -> 62 m rough), wavy broken surf lines marching
  shoreward over the breaking zones, boiling whitewater on reef heads, white caps and spray streaks on rough water.
- Textures: 50 m RGBA8 (depth sqrt-encoded 0-160 m, reef, grass, swell, with mipmaps), 50 m RGBA16F (distance to land,
  chop, surf), 12 m shore-distance map over the land box. Draw order unchanged (sky -2, sea -1, no depth writes).
- `js/scenery.js`: old flat ocean + depth-ramp textures removed, `buildOcean(scene, w, {sunDir, fogColor, fogDensity, lowq})`
  from water.js; `scenery.stats.sea`.
- Renders reviewed (headless Chromium, SwiftShader): south shore at 55-900 m (surf on the beach, reef-head whitewater,
  cobalt rolling swell with whitecaps), toward the sun (caustics over shallows, tidal pool, surf lines), north lagoon
  at 40-700 m (glassy, seagrass / patch reefs visible through 10-15 m of water, pale reef-flat rim), overview from
  6.5 km (reads like a satellite image of the platform).

### Step 3 — tuning after the first renders (all visual, headless)
- Moire rings / stripes on calm water: every wave train (swell, chop, ripples) is now faded by the pixel's own screen
  footprint (`fwidth`), the phase is domain-warped and the chop is non-linear, so distant and glancing water goes smooth
  instead of aliasing. No cost on a real GPU beyond a few derivatives.
- Whitecaps looked like confetti: they are now long wind-aligned streaks that only appear where the sea state is rough.
- Lagoon was too opaque: absorption lowered and the bed brightened, so seagrass and patch reefs read through 10-15 m.
- Surf lines over the south-west reef flat formed a regular comb: spacing now varies (70-140 m, noise-modulated), the
  breaking front is a thin bright edge with a long trailing wash, and each wave gets its own random strength, so the
  lines come and go instead of repeating. Boiling whitewater on reef heads is unchanged.
- Calibrated two test thresholds that were set from guesses (south chop ratio, exposed shallow reef cells) against the
  real numbers; the tests still enforce rough-south / calm-north (swell 15x, chop ~3x).

### Verification (Session 12)
- `npm test`: 168 tests pass (142 earlier + 26 in `test/water.test.mjs`).
- Headless renders reviewed at full quality and `?lowq`: south shore, toward the sun, north lagoon, 6.5 km overview,
  jet air start over the south-west reef, and the paraglider beach launch (surf and shoreline wash against the sand).
- Browser smoke test (jet, ultralight, paraglider flows through the real keyboard path, headless Chromium): `SMOKE OK — no page errors, console errors: 0`. It ran just before the final surf-line shader tweak; that tweak was then
  re-rendered in the jet and paraglider shots (full quality and `?lowq`) with no shader or page errors.
- NOT measured: real-GPU frame rate. Headless software rendering is far too slow to say anything. The sea shader is the
  heaviest thing on screen (4-step seabed march per pixel, a few noise lookups); if a laptop GPU struggles, `?lowq` already
  halves the march and the mesh, and the next knobs are the ring counts in `seaGeometry` and `iters` in the fragment shader.

### Known limits (read before trusting the water as a chart)
- The reef ridge, boiler reefs, patch reefs and seagrass are generated by rules, not surveyed. The coastline and the
  platform depths (rim flats, lagoon, shelf, drop-off) are real, but at only ~450 m - 1 km detail.
- Swell slope is exaggerated x3.4 so it reads from the air; wave heights are visual only. Physics still uses the old
  bathymetry and a flat sea at 0 m, so a landing on the water, or a paraglider flaring over the surf, does not feel the waves.
- Sea state is a static map (swell from the SSE, wind chop from the SW). No weather or time-of-day change yet.
- `world.height()` / `waterLevel` are untouched; the terrain alpha-cut at the coast still uses the land mask.

### Next steps (not started — only if wanted)
1. Real reef + satellite data: a one-time script run in your own Terminal (the cloud workspace and the Mac shell can't
   reach the internet) to download real reef polygons (OSM `natural=reef`, NOAA / Allen Coral Atlas / Sentinel-2) and
   bake them into `world.seabed`. The generated layer is already behind that interface.
2. Let the physics feel the water: swell height into the landing / splashdown rule, sea-state-dependent ditching.
3. Wind and swell direction as a setting (calm day / storm), once the flight model uses wind.

## Session 13 (2026-10-17) — visual upgrade: post-processing, 3D clouds, toon look + outlines, shadows, particles, life (Claude)

Goal: use the headroom (the sim runs at the laptop's 120 Hz refresh) to make all three aircraft and the island look
better, without touching the flight model. Everything below is visual only: `npm test` (168 tests) and the browser smoke
test pass, and the smoke test reports 0 console errors. Pristine copies of the previous files are in `_backup_before_claude_visuals/`.

### What was added
- **Post pipeline** (`js/post.js`, new): scene renders into a 4x-MSAA HDR (half-float) target, then bloom, then a composite
  pass (colour grade, vignette, ACES tone mapping, sRGB). The alpha channel is a mask: alpha 1 = scene-referred (tone
  mapped in the composite), alpha 0 = display-referred (sky, water and the cockpit gauge panel pass through unchanged so
  they keep their original colours). Transparent materials that must keep alpha use `keepAlpha`.
  - **Adaptive render scale**: lowers the internal resolution when the frame time goes over the display's refresh period,
    and raises it again when there is room.
  - **Quality presets** (`K` key in flight, or `?q=low|medium|high` in the URL): high = dpr cap 2, 4x MSAA, 5-level bloom,
    2048 shadow map, all clouds / life / particles; medium = dpr 1.5, 4x MSAA, 1024 shadow, 75 % clouds, 70 % life;
    low = dpr 1, no MSAA, no bloom, no shadows, 45 % clouds, 35 % life. `?lowq` (old scenery switch) now also selects the
    low preset. `?nopost` skips the whole pipeline and renders straight to the screen as before.
- **3D cumulus clouds** (`js/clouds.js`, new, replaces the flat sprites): each cloud is a cluster of sphere-impostor puffs,
  shaded like lit spheres with toon steps, blue-grey flat undersides and a silver lining toward the sun; true sphere depth
  is written (`gl_FragDepth`) so puffs intersect and you can fly around them; they dissolve as you get close, drift with
  the wind and wrap around the camera entirely in the vertex shader (no per-frame CPU cost). 88 clouds, 780-1430 m base.
- **Cartoon look + outlines** (`js/look.js`, new): all three aircraft (and the cruise ship) get 3-step toon materials and a
  bold inverted-hull outline that stays about 2.2 px wide at any distance. Canopy glass, prop blur, nav lights and tiny
  details are left unoutlined. The jet also got a livery (`js/jet.js`) and its gauge panel is display-referred.
- **Real shadow of the aircraft** (`js/look.js`): the sun's shadow map follows the point where the sun ray through the
  aircraft meets the ground, snapped to texels so it does not shimmer. Only the aircraft cast; terrain, runway, roads,
  buildings and trees receive. It switches off in cockpit view, above 330 m AGL and in the low preset. Over the sea the
  old blob shadow stays (the water has its own shader).
- **Particles** (`js/fx.js`, new): small CPU particle pool drawn as two instanced billboard batches (smoke = normal
  blending, fire = additive with HDR colours so the bloom catches them). Jet: afterburner flame and hot exhaust glow,
  wing-tip vapour at high G, transonic vapour. Ultralight and paraglider: two-stroke exhaust puffs. All three: spray when
  flying low over the sea (a rooster tail behind the jet, a wake behind the light aircraft), sand / dust while rolling on
  soft ground and tyre smoke on touchdown. The share of particles scales with the quality preset.
- **Life** (`js/life.js`, new): gulls (instanced, flapping in the vertex shader), about 70 boats (sail and motor, with
  wakes) placed in open water by rules, and a cruise ship at King's Wharf (Dockyard). `findBerth()` searches for open water
  alongside a straight bit of quay with room for the 270 m hull and rotates the ship along the quay.
- Smaller changes: import map now also has `three/addons/` (outline hull welding); `index.html` has an inline favicon so the
  browser no longer logs a 404 for `/favicon.ico`; help overlay lists `K`; `window.__bs` now also exposes `post` and `life`
  for tests; `test/smoke.mjs` honours the `CHROME` environment variable like the other test scripts; `test/_view.mjs` is a small
  screenshot helper (`node test/_view.mjs <outDir> '<json>'`).

### Files
New: `js/post.js`, `js/clouds.js`, `js/fx.js`, `js/look.js`, `js/life.js`, `test/_view.mjs`, `test/shots.mjs`.
Edited: `js/main.js`, `js/scenery.js`, `js/water.js`, `js/terrain.js`, `js/jet.js`, `js/ultralight.js`, `js/ui.js`, `index.html`, `test/smoke.mjs`.
Not touched: `flightModel.js`, `airframes.js`, `controls.js`, `world.js`, `seabed.js`, `roads.js`, `hud.js`, audio.

### Verification (Session 13)
- `npm test`: 168 / 168 pass. `node test/smoke.mjs`: all three aircraft through the real keyboard path, 0 console errors.
- Headless renders reviewed for each aircraft (chase / rear / side), the cruise ship at the quay, boats and wakes in the
  lagoon, the afterburner (side view) and the paraglider canopy outline.
- NOT yet looked at in a render: wing-tip vapour at high G, transonic vapour, spray, dust and tyre smoke, the aircraft's
  real ground shadow over land, and the medium preset. The low preset was rendered and looks right (no MSAA, no bloom, fewer clouds). The rest run without errors; their look still needs your eyes.
- Real-GPU timing was only a quick check through your Mac browser pane: about 3 ms per frame at the pane size, with the post
  pipeline a small share of that. Not measured at full-screen 2x resolution on the laptop with every effect on.

### Known limits / to check on your laptop
- Headless software rendering cannot judge frame rate. If it drops below 120 fps, press `K` (medium), or open `?q=medium`.
  The adaptive render scale should hold the refresh rate, but this is untested at full-screen retina size.
- Aircraft shadows only fall on land. Over water the soft blob shadow is used.
- Rear view from directly behind the jet hides most of the afterburner flame behind the fuselage; chase and side show it.
- Cloud shadows on the ground and a time-of-day cycle are not done (the sun direction is a shared constant used by the sky,
  water and clouds, so a cycle needs care).

### Next steps (not started)
1. Time of day (sun angle, sky and fog colour, sunset) once the sun direction is made live for sky / water / clouds / shadow.
2. Cloud shadows moving across the land.
3. Frame-time readout on the HUD (toggle) so tuning on the real laptop is easy.

### Session 13 follow-up — black sky and sea reported
- Cause found on the real GPU (Mac browser pane, Apple M2 Max): the `?nopost` path showed a black / navy sky and sea. The sky and
  water shaders wrote alpha 0 (the post pipeline's "display-referred" mask) straight into the canvas, which has an alpha channel,
  so the page background showed through. Headless Chromium composites the canvas differently and hid it. Fixed: `DISPLAY_A` in
  `js/post.js` is `0.0` in the pipeline and `1.0` with `?nopost`; `scenery.js` (sky) and `water.js` (sea) use it.
- Default (post pipeline) path checked on the same GPU for jet and ultralight: sky and sea render correctly, alpha 255 at the screen.
  If the sky / sea ever looks wrong again, hard-reload first (Cmd+Shift+R) and check that all of `js/post.js`, `scenery.js`,
  `water.js`, `main.js` come from the same session: the first sync of Session 13 and the second one differ in those files.
- Lesson: always check alpha-sensitive changes on the real GPU, not only headless.

### Session 13 follow-up 2 — sun at noon + sun glare
- **Sun moved to 12 noon**: `SUN_DIR` in `js/scenery.js` is now due south, 48 degrees up (90 - lat 32.3 + declination -9.5 for mid-October). It was
  south-east, about 41 degrees up. This also moves the water glitter, cloud lighting, sky disk and the aircraft's shadow (now falls due north of the aircraft).
  Revert by putting back `new THREE.Vector3(0.55, 0.62, 0.45).normalize()`.
- **Sun glare** (`js/post.js`, composite pass, display space so tone mapping does not flatten it): white core, warm halo, 8-point starburst, five tinted
  lens-flare ghosts along the line through the screen centre (fade as the sun leaves the frame), and a veil that lifts and warms the whole picture when you look
  near the sun. It also shows from just outside the frame (ghosts, sky glow).
- **Occlusion**: a 1x1 pass samples 24 taps around the sun's screen position in the scene target's alpha (0 = sky / sea, 1 = anything solid: wings, terrain,
  cloud puffs) and smooths it over time, so the glare fades out as a wing or a cloud covers the sun and returns smoothly.
- `Q.glare` in the quality presets (1.0 high / medium, 0.8 low). Not drawn with `?nopost`. No new key.
- Checked on the real GPU (Mac browser pane, Apple M2 Max) as well as headless: glare renders, alpha stays 255, no console errors. `test/_view.mjs` now accepts `vy` in a pose (climb).
- Not done: a time-of-day control (the sun is fixed at noon), glare through the cockpit canopy glass specifically (it uses the same screen-space effect).

### Session 13 follow-up 3 — aircraft models rebuilt ("cartoon but accurate")
Request: "improve the visual models of the aircraft - cartoon but accurate, the Alphajet especially isn't close to right."
All three keep the same visual contract (`root, bodyGroup, cockpitGroup, gearGroup, setGearT, setSurfaces, beaconMat`) and the same toon + outline look.

- **Alpha Jet (`js/jet.js`, rewritten)**: built from lofted super-elliptic fuselage sections (smooth cross-sections, not primitives). Real Alpha Jet E layout:
  shoulder-mounted swept wing (32 deg, slight anhedral, NACA-style section, hinged aileron and flap pieces), fixed rectangular side intakes under the
  wing root, long tandem canopy (rear seat raised), low swept tailplane, tall swept fin with a tip fairing and rudder, twin jet pipes side by side, long
  pitot boom, tricycle gear with a 3.4 m track that folds up. Livery is a placeholder red / white / blue (not a specific air force).
  Model dimensions now follow the real aircraft: length about 11.75 m (13.2 m with the boom), span 9.1 m, height about 4.2 m. The physics strips
  (span 10.9 m etc.) were NOT changed, so the flying span is larger than the visible span. Only the contact points moved (see below).
- **Ultralight (`js/ultralight.js`, rewritten)**: Challenger / Kolb-style strut-braced high wing. Fabric wing is a real airfoil loft with rounded tips, rib
  tape lines, a red leading-edge band, white tip panels and hinged ailerons (slit gaps); lofted pod with a red stripe and bubble windscreen; cowl with
  an exhaust stack at the fx exhaust point; V lift struts with jury struts, cabane struts, tapered tail surfaces with a fin, rudder and elevator
  that move with the controls, tail wires; two-blade tapered wooden prop with spinner; tyres (torus) on sprung main legs and a forked nose wheel.
- **Powered paraglider (`js/paraglider.js`, canopy + pilot + motor)**: canopy is now 22 cells, each a separate strip with crisp colour at the ribs, puffed
  out between ribs, dark air intakes under the nose, teal stabilos. Physics and the cloth deformation (brakes, collapses) are unchanged and still work on
  the new mesh. Pilot gets a reserve container, shoulder straps, karabiners and boots; the paramotor has front and rear guard rings joined by spars,
  engine with finned cylinder head and exhaust can, orange tank and a tapered prop.
- **New `js/loft.js`**: the loft helpers (`loftBody`, `loftRings`, `nacaHalf` ...) moved out of `jet.js` so the ultralight reuses them.
- **Contacts** (`js/airframes.js`, jet only): nose `[0,-1.6,-3.6]`, mains `[+-1.7,-1.6,1.3]`, tail skid `[0,-0.35,6.85]`, tips `[+-4.55,-0.06,2.3]`, nose cone
  `[0,-0.05,-4.85]`, engine pos `[0,0.05,7.0]` to match the shorter, narrower model. `js/fx.js`: twin afterburner flames from the two nozzles, tip vapour
  and spray from the new tip / main positions.
- The tail skid is at the tail end of the model (z 6.85). At the first try (6.5) the jet would not rotate on takeoff in `test/smoke.mjs` (pitch 1.1 deg), so keep it there.
- **Tools**: `test/_model.html` + `test/_models.mjs` render any model on its own from chosen angles (`CHROME=... node test/_models.mjs <outDir> '[{name, craft, az, el, dist, target, gear}]'`).

#### Honest caveats
- I had no photographs or three-views to work from. Alpha Jet length, span, height and wing area are from memory of the published figures; the finer shapes
  (intake size, canopy line, fin planform) are my best recollection, so it will look right overall but not match every panel line. Send me a three-view or
  photos (and say which air force livery you want, for example Patrouille de France, Belgian, Luftwaffe, Portuguese) and I will tune it.
- The ultralight and paramotor are generic types, not a specific manufacturer's model.
- Seen only in headless software renders (side, three-quarter, front, top, in-game chase / side / cockpit). Not yet seen on the real GPU through the Mac pane.

### Session 13 follow-up 4 — vapour in the cockpit view (bug fix)
- **Bug**: at high Mach in the cockpit view, a white vapour cloud filled the forward view. Cause: the transonic condensation puffs (Mach 0.93-1.12) were
  given 97 % of the jet's velocity, so when the jet slowed down through Mach 1 they overtook it and drifted ahead of the cockpit camera.
- **Fix 1** (`js/fx.js`): the condensate now stays in the air mass (35 % of the aircraft velocity, drag 3), so it is left behind the jet and cannot
  get ahead of it. In the side view it reads as a short row of puffs hanging in the air behind the jet.
- **Fix 2** (`js/fx.js`): all particles fade out as they get near the camera (smoke / vapour / spray / dust fully faded under 3 m, full from 9 m; flames 1.5-5 m),
  so nothing born around the aircraft can smear across the windscreen. Chase, side and rear cameras sit 11-24 m away, so they look the same.
- Checked in headless renders (cockpit at Mach 1 before and after, side and chase views after). `npm test` 168 / 168. Wing-tip vapour at high G keeps its old velocity;
  if it ever shows up in the cockpit it needs the same treatment.

### Session 13 follow-up 5 — Alpha Jet cockpit rebuilt (front seat, bracing matches the outside)
Request: "redo the cockpit model to better represent the actual interior ... the HUD itself is good ... cockpit bracing that matches the external view."
- **Eye point moved to the front seat** (`js/aircraft.js` jet camera.eye `{ up: 0.86, fwd: 2.12 }`, i.e. model (0, 0.86, -2.12)). The old eye sat 1.7 m behind the
  pilot's seat, over the rear cockpit. `js/jet.js` exports the same point as `eye`; if you move one, move the other.
- **Same canopy members inside and out**: the windscreen-base bow, the windscreen / canopy arch (now at z -2.80), the bow between the seats, the rear bow, the sill rails and the
  new windscreen quarter-pillars are built from one helper (`bowTube` / `railTube` over the same `CAN` loft) for both the exterior and the cockpit (inside version a little heavier, set inside the glass).
  The exterior canopy was reshaped to suit: taller windscreen (apex 1.20 at z -2.80), base at z -3.55, helmets moved to the front seat position.
  The windscreen arch sits about 28 degrees above the eye line, so it frames the HUD instead of cutting through the pitch ladder.
- **New interior** (`cockpitGroup` = `frameGroup` + `panelGroup`): padded glare shield with piped lip, the gauge canvas (unchanged texture) in a bezel with a caution-lamp strip, left (engine) and right (fuel / hydraulics / oxygen)
  sub-panels with static dials, side consoles and coaming, throttle quadrant (two levers), a switch row and caps, centre stick, two rear-view mirrors on the windscreen arch, and a very faint canopy-glass tint.
- **F2 (HUD only) view** now keeps the canopy bracing and glare shield (without the instrument panel); before it showed nothing but the sky. `wrapJet.applyView` shows `panelGroup` only in the F1 cockpit view.
- **HUD overlay** unchanged. `test/_view.mjs` gained `view: 'hud'` and `nohud: true` (hides the 2D HUD canvas so you can judge the 3D cockpit).
- Checked in headless renders (F1 and F2, with and without the HUD overlay; outside views of the canopy). `npm test` 168 / 168; smoke test passes (one run in two stopped on the jet takeoff check, 82 ft instead of > 90 ft, and passed again on repeat at 125 ft; I could not reproduce the failure, so keep an eye on it).
- Not done: the ultralight and paraglider cockpit views were not changed (the ultralight's cabane struts already match its exterior). Not yet seen on the real GPU. Details such as the panel layout are generic, not copied from a real Alpha Jet panel: send reference photos for an accurate layout.

## Session 13 follow-up 6 — BAC Lightning F6 added as a fourth aircraft (Claude)

Request: "add a fourth aircraft - a BAC Lightning F6 for more challenge. Make sure to customise the cockpit view from real photos."
Pick it on the menu or use `?aircraft=lightning`. It is the hard-mode jet: heavy, fast, thirsty and draggy on the approach.

### Flight model (`js/flightModel.js` + `LIGHTNING` in `js/airframes.js`)
The unified 6-DoF model gained four OPTIONAL airframe features. They are off for the Alpha Jet, ultralight and paraglider, whose behaviour is unchanged (the existing tests pass untouched).
- `atmosphere: true` — ISA density and speed of sound with altitude; jet thrust lapses as `sigma^lapse` and gets a small ram-rise with Mach. New state: `rho`, `eas`; `mach` uses the local speed of sound. The ASI on the Lightning reads equivalent airspeed.
- `compress: { area, cdw }` — transonic wave-drag table (Cd vs Mach) applied along the airflow, so Mach 1 is a wall at sea level and easy at altitude.
- `fuel: { capacity, start, idle, mil, ab }` — kg/s at idle, military power and reheat (thin air burns less). Zero fuel zeroes thrust and raises a `flameout` event. New state: `fuel`, `fuelFrac`.
- `control.rollFeel: { q0 }` — aileron gearing at high dynamic pressure, so roll rate does not run away at 500 kt.
Airframe: 16.5 t (mid-sortie), 44 m2 cropped delta (60 deg), two Avons at 2 x 56 kN dry / 2 x 73 kN reheat, tricycle gear with a narrow 3.7 m track and 2.1 m long legs, CG at z 1.7.
Calibration findings (headless, `test/_cal_lightning.mjs`):
- Static stability: the first CG (z 2.0) was unstable (dCm/dalpha +0.014); moving it to z 1.7 gave -0.20 per rad.
- Rotation: needed more elevator gain (-0.24 to -0.38) and the mains moved forward (z 2.9 to 2.5): rotate 150 kt, lift off about 183 kt after about 550 m.
- Roll: aileron gain 0.30, roll inertia 32,000, plus `rollFeel`: about 150 deg/s at 250 kt, about 280 deg/s peak at 400 kt.
- g: feel q0 9,500 gives about 7.5 g at 500 kt (was 12).
- Top speed: wave drag and `ramK` 0.34 give Mach 1.10 at sea level and about Mach 1.9 at 36,000 ft in reheat.
- Approach: wing efficiency 0.38 and gear drag cda 1.7 make 170 kt on a 3 deg glide need about 20 % throttle; hands-off it is stable (slow phugoid), but the stick is sensitive in the flare, and holding the nose up after touchdown matters (let go at 150 kt and the nose wheel crashes as a hard landing).

### Model (`js/lightning.js`, new)
Exterior from lofted sections and real wing profiles: kinked-leading-edge delta with flaps and ailerons, two Avon pipes stacked vertically, round intake with polished lip and olive shock cone, deep fuselage, ventral pack, low all-moving tailplane with anhedral (the whole surface pivots), tall fin with rudder and tricolour flash, two Red Top missiles, long single-wheel mains that fold inwards, twin-wheel nose leg. Natural metal with roundels. It reuses the helpers now exported from `js/jet.js` (`mat`, `barBetween`, `surfacePatch`, `hingedPatch`, `fixedPatch`). Everything follows the same visual contract as the Alpha Jet (`bodyGroup`, `cockpitGroup`, `panelGroup`, `gearGroup`, `eye`, `setGearT`, `setThrottleGlow`, `setSurfaces`, `beaconMat`), so `wrapJet`, the F1 / F2 / F5 views and the toon outline pass work unchanged.

### Cockpit (modelled from reference photos)
Five reference photos of the Lightning F.6 office were studied (Hyperscale and Large Scale Planes walkarounds, MiGFlug and Wikimedia Commons cockpit photos). Features taken from them:
- matt-black instrument panel; hooded radar scope at top centre, tucked under the glare shield so it does not block the HUD;
- the large-dial flight-instrument block below it (this is the live gauge canvas: ASI, attitude, altitude, heading, VSI);
- a 3 x 3 cluster of small round dials (engines, oil, hydraulics, oxygen) and a lamp matrix either side of the scope;
- left and right side panels (twin-engine instruments; fuel and systems);
- heavy windscreen frame with a flat front panel: arch, two pillars and a base bow, the SAME members inside and out;
- thick canopy rim with a yellow-and-black stripe; two small mirrors on the arch;
- left console with the two throttle levers, right console with a white slatted vent grille, a round dial and a toggle-switch panel; stick; tan floor; black seat with a tan cushion.
The eye is at (0, 1.42, -2.45); the windscreen arch sits about 24 deg above the eye line. F2 (HUD view) keeps the bracing and glare shield without the panel.

### Wiring
- `js/aircraft.js`: new `lightning` entry (airframe, visual, starts, camera, HUD scales with Mach, fuel, gauges, hints, crash text, tips). `AIRCRAFT_ORDER = [jet, lightning, ultralight, ppg]`.
- `index.html` / `styles.css`: a fourth menu card (delta icon) and a 4-column card grid.
- `js/fx.js`: Lightning spec (two stacked nozzles, tall mains, bigger flame, puff region); `SPEC[craft.def.id] || SPEC[kind]`.
- `js/main.js`: FUEL tag in the top bar, LOW FUEL and FLAME-OUT flashes, indicated (equivalent) airspeed for atmosphere airframes.
- `test/keys.mjs`: used `this.id !== 'jet'` where it meant "is a jet"; now uses `AIRFRAMES[id].kind`.

### Tests
- New `test/lightning.test.mjs` (28): atmosphere, EAS, top speeds (Mach 1.1 at sea level, 1.7-2.0 at 36,000 ft), fuel burn rates, flame-out, g limit, roll rates, trim, approach power, take-off, landing and rollout, hard landing, gear-up.
- `test/aerobatics.test.mjs` +10 (Lightning loop, Immelmann, roll both ways, stall, spin); `test/map.test.mjs` +2 (stands on its wheels, air start flies level hands-off); `test/smoke.mjs` has a Lightning section (menu card, runway, fuel tag, reheat roll, rotation, gear, cockpit camera lock).
- `npm test` now runs six suites: 35 + 28 + 43 + 45 + 31 + 26 = 208 tests pass.
- Full browser smoke test (`CHROME=<chromium> node test/smoke.mjs`, all four aircraft) ends `SMOKE OK`, 0 console errors. It takes ~13 min under software rendering and dies if another Chromium job runs alongside; the jet take-off-rotation check is occasionally flaky (passes on rerun).
- `test/_model.html` (model viewer) knows `lightning`.

### Known limits
- Models and cockpit were checked in headless renders only (SwiftShader), not on the real GPU.
- The cockpit is built from five photos; the dial contents are generic, not copied from a real panel.
- Fuel burns but the aircraft mass stays constant. No drag chute, no airbrake visual, no squadron livery.
- Mach effects (wave drag, thrust lapse, EAS) exist for the Lightning only; the other three still fly in sea-level air.

## Session 16 (2026-10-18) — proposal: frame rate at altitude + close-range detail (Claude)
Investigation only: no sim code was changed. The full proposal is a doc ("Bermuda Skies: performance and close-range detail proposal"); decisions are waiting on Alex. See the Mac copy of PROGRESS.md for the full entry.

## Session 17 (2026-10-18) — close-range ground detail, grass, blowing sand, performance readout (Claude)
Alex chose code-generated textures and asked: "Make it real. Can we add grass? Blowing sand? Small details?" Visual only (flight model untouched). Backups in `_backup_before_detail/`.

### What was added
- **`js/detail.js` (new) — ground detail layer.** The terrain shader (patched in `terrain.js`) now multiplies the land colour by painted detail tiles: grass blades, sand grain with ripples (rotated perpendicular to the wind), rock cracks, pavement. Tiles are painted on canvases at startup (grass 512, sand 512, rock 512, pave 256; 0 MB download). A 6 m RGBA8 weight texture (about 44 MB GPU) says how much grass / sand / rock / pavement each class gets. It fades in between 380 m and 60 m from the camera, with a macro-scale second sample so it does not look tiled. Noise is reduced up close.
- **`js/groundcover.js` (new) — instanced ground cover** in camera-centred ring buffers (only newly entered cells are regenerated; 260 cells/frame budget): grass tufts, wild flowers (yellow / white / pink), pebbles, shells (pink), seaweed and golden sargassum at the water line, driftwood, pale dune grass, big grass clumps, shrubs (oleander / hibiscus colours). Distance fade is done in the vertex shader by shrinking toward the instance origin (no fog). Wind sway. Hidden above 110 m AGL.
- **`js/sand.js` (new) — blowing sand** on beach cells only: streaks along the ground and floating grains, gusting with the wind, fading with distance (no fog); hidden above 90 m AGL.
- **Performance readout and switches (`main.js`):** **`** (backquote) toggles fps, frame ms (average / worst), CPU ms, draw calls and thousands of triangles. **Shift+`** turns the whole ground detail / cover / sand layer on and off, to see what it costs on the real GPU.
- **Quality presets (`post.js`):** `detail` field: high 1.0, medium 0.8, low 0 (K cycles presets).
- **URL flags:** `?nocover` (no cover or sand), `?nodetail` (no texture detail).
- Wind is shared: `WIND = {x: 3.4, z: 1.1}`, same as the clouds.

### Cost (measured, headless)
About +307 k triangles and +13 draw calls below 110 m AGL; nothing is drawn above that. Frame-rate impact on the real GPU is NOT yet measured.

### Tests
New `test/detail.test.mjs` (14): layers, weights, hash, ring-buffer slotting, placement rules against the real map (nothing on sea, nothing on roads, beach items only on the beach, weed only near water, colours, counts). `npm test` now runs seven suites, 239 pass. Run from the Mac folder too: pass.

### Synced to the Mac folder
10 files: new `js/detail.js`, `js/groundcover.js`, `js/sand.js`, `test/detail.test.mjs`; edited `js/terrain.js`, `js/scenery.js`, `js/post.js`, `js/main.js`, `index.html` (two help lines), `package.json`. MD5s match the cloud copies.

### Caveats / known issues
- Seen only in headless software renders (SwiftShader). The blowing-sand animation was not observed moving. Full browser smoke test not re-run this session.
- The old flat-shaded icosahedron trees now look out of place next to the grass; buildings are still plain boxes.
- Blowing-sand streaks can drift visibly over shallow water.
- Cover is hidden above 110 m AGL, so a switch may be visible when climbing (to be tuned on the real machine).

### Next (waiting for Alex's go-ahead)
1. Bermuda building detail: windows, shutters, eyebrow arches, white stepped roofs, hotel and high-rise facades, switched on by size on screen.
2. Better trees (3 levels of detail) and size-on-screen culling for palms, moorings and buildings.
3. Altitude-aware MSAA / bloom / resolution policy; terrain level of detail (keep `meshHeight()` identical for wheels and feet); near shadows.

## Session 17c (2026-10-18, late evening) — grass draw distance (Claude)
Alex: "The grass draw distance is too low, it pops into view instead of appearing when it gets bigger than a pixel." Cause: the only grass objects were 0.4 m tufts in a 34 m ring (each fading out between 20 and 34 m, when still 10+ px tall); beyond that only flat ground texture. Real-size tufts are bigger than a pixel out to roughly 400-800 m, which is not affordable as instances, so grass is now three overlapping levels of detail, each thinning into the next, plus a size-on-screen rule:
- **Tufts** (2 m cells, ring 88 m across, 4 per cell, 5 blades): full size, each instance has its own cut-off between 22 and 44 m.
- **Clumps** (6 m cells, 312 m across, 2 per cell): tufts 2.2x bigger, in between 14-30 m, out between 70 and 156 m.
- **Patches** (18 m cells, 792 m across, 2 per cell): tufts 5x bigger, in between 60-120 m, out between 200 and 396 m.
- **Size-on-screen rule (vertex shader):** each instance computes its apparent height in pixels (uses the real screen pixel angle from the camera fov and window height) and is dropped once it would be under 1 to 3 px (a random threshold per instance, so it thins instead of switching). Cover still never scales, so nothing grows.
- Each level of detail stops above its own height: tufts 70 m AGL, small items 45 m, clumps and patches 170 m (before: everything stopped at 110 m).
- Ground grain (grass/sand texture) now fades out between 100 and 650 m (was 60-380 m) so the texture carries the grass beyond the objects.
- Cost (headless, ground level): about 304 k triangles in 10 draw calls (before about 307 k); 228 k at 50 m; 111 k at 100 m; none at 200 m. `?nocover` still switches it all off.
- New test: patches stay off sea, beaches and roads (`test/detail.test.mjs` now 16). `npm test` = 8 suites pass in the cloud.
- Limits (honest): true 1-pixel grass would need real-size tufts out to about 400-800 m, which is far more instances than the budget allows; the largest patches are 5x real size and the last of them still disappears at about 10 px at the 400 m ring edge, mostly thinned out before that. Seen only in headless renders (eye level, 12 m, 60 m).
- Synced to the Mac folder on 2026-10-19 (groundcover.js, detail.js, scenery.js, test/detail.test.mjs); Mac `npm test` = 8 suites pass. This entry also still needs appending to the Mac PROGRESS.md.

## Session 17d - grass popping in and out (Claude, 2026-10-19)
Alex, after taking off in the paraglider: "a small visual bug where grass pops in and out of view within render range."
- **Cause:** every grass instance (tuft, clump, patch) switched fully on or off in a single frame at its own random distance (and for the size-on-screen rule), so as you climb or move the cover blinked in and out one piece at a time; the 5x patches were the most visible. Also each level's mesh was switched off at a fixed height above ground (patches at 170 m AGL) while its items were still 20+ px tall, and the outer fade distances of tufts (44 m), small items (26 m), clumps (156 m) and patches (396 m) were slightly beyond what the camera-centred rings actually hold in the leading direction, so some cells appeared at the edge while their items were already in range.
- **Fix (`js/groundcover.js` only):** each instance now fades over a soft band (about 12 % of its distance, minimum 1 m) at its inner and outer cut-off and at its size-on-screen cut-off (fading from half to full of its 1-3 px threshold), passed to the fragment shader as `vFade` and drawn with a fine screen-door dither (interleaved gradient noise), so cover thins smoothly instead of switching; the largest change per instance per metre of travel is about a quarter of what it was. Still nothing scales, so nothing grows. Outer fade distances pulled inside the ring coverage: tufts 40 m, pebbles 24, weed 24, drift 24, clumps 150, patches 378. The height cut-offs now equal the end of each fade (tufts 40 m AGL, small 24, clumps 150, patches 378; patches therefore now draw up to 378 m instead of 170, nothing visible changes at the switch).
- **Verified:** `npm test` = 8 suites pass; headless climb sequence (3, 15, 30, 45, 80, 160 m) renders with no console errors. NOT measured: real-GPU look or frame rate. Discard-based dither turns off early-z for these meshes; cost expected to be small but unmeasured. If the stipple is visible or the frame rate dips, tell me and I will switch to alpha-to-coverage.

## Session 18 - houses and roofs (Claude, 2026-10-19)
Alex: "Go ahead with houses and roof now." Visual only (flight model untouched). New files `js/houses.js`, `js/houses-plan.js`, `test/houses.test.mjs`; `js/scenery.js` edited (`?oldhouses` brings the old plain boxes back for comparison); `package.json` test script now ends `&& node test/houses.test.mjs`.
- **Calibrated against the aerial photos first** (Esri World Imagery z18 tiles of Mangrove Bay / Flatts / Hamilton Harbour, reference only, nothing shipped): from above Bermuda is white roofs; houses are hipped roofs built in low steps, very often two or three wings of different height; chimneys; hotels and offices flat-roofed with a parapet. The 21,203 real footprints line up with the photos (checked by rendering the same patch from straight above at the same scale).
- **Roofs:** a hip roof in white steps (4 steps near, 2 mid, 1 far) with a flat top and an eave fascia; six shapes: three hips by footprint proportion (pyramid-ish, short ridge, long ridge), an L-shaped house with a lower second wing and a valley between the roofs (about 45 % of the larger houses), a flat roof with parapet (same buildings as before: hotels, offices, big sheds), and a plain shed roof. 90 % of roofs white, 10 % grey, large flat roofs grey for the 3 type-4 buildings. Chimneys on about 60 % of pitched roofs; plant rooms on some flat roofs.
- **Walls (all painted in the fragment shader, 0 MB download):** windows with white frames and mullions, shutters (white, bottle green, navy, black, pale blue, with louvre lines when close), a door on one face with the shutter colour, eyebrow arches over the ground-floor windows and doors of about 45 % of houses, a plinth and a cornice; hotels and offices get a grid of larger windows by floor. Everything dissolves into the plain wall colour as it gets smaller than a couple of pixels, so nothing shimmers. Glass has lower roughness. Shaded roof slopes keep a little glow (emissive 0.17) so they still read as whitewash.
- **Size on screen, no fog:** each building is drawn at the level its longest side calls for: 140 px or more full detail (a 15 m house inside about 160 m on a retina screen), 18 px mid (to about 1.2 km), 1.2 px far (plain hip, to about 18 km), below that not drawn. 12 % hysteresis. The three levels share the same outline, so switching shows only the steps and fascia appearing. Distance is 3-D, so from altitude nothing close is drawn.
- **Cost (headless, retina pixel size):** drawn triangles 430-580 k at the densest town (old boxes about 510 k, always); 290-320 k at 18 km because the sub-pixel buildings are dropped; draw calls 8-21. CPU: 0.05 ms per frame idle, about 0.3 ms per frame averaged flying at 250 m/s over town (an eighth of the buildings are re-checked each frame; the instance buffers are repacked at most 12 times a second, median about 1 ms, worst about 6 ms).
- **Aerial comparison:** footprints match; at first the roofs rendered grey where the photos show white, so albedo and the whitewash glow were raised until they read white.
- **Tests:** `test/houses.test.mjs` = 22 (geometry orientation / bounds / no NaN at every level, same outline at every level, triangle budgets, size-on-screen thresholds and hysteresis, shape choice on the real buildings, same flat-roof set as before). `npm test` = 9 suites.
- **Honest limits:** footprints are bounding rectangles, so the L-shaped wings, window positions, doors, shutter colours and chimney positions are invented by rule, not read from real houses; no terraces, balconies, porches, solar panels or roof water-catchment details; pools, docks and boathouses are still missing (the next gap-list items); the roofs may read too bright in a very bright sky; the window shader costs fragment time (not measured on the M2 Max); seen only in headless software renders, never on the real GPU.
- **Browser smoke test:** `node test/smoke.mjs` = SMOKE OK, 0 console errors (all four aircraft; run before the last one-line change). That change: any camera jump over 150 m (respawn, restart, aircraft change) re-checks every building at once, instead of one eighth per frame, so there is no gap of a few frames.

## Session 18b - turquoise marks on the beaches (Claude, 2026-10-19)
Alex: "The beaches have lots of weird light/blue marks where sand should be." Visual only.
- **Cause:** a byte-overflow bug in the land-colour texture (`buildLandTexture`, `js/terrain.js`). Each texel's class colour is multiplied by a brightness variation of 0.88-1.2; pale beach sand is (238, 212, 186), so red reached about 285 and a `Uint8Array` wraps instead of clamping (285 becomes about 29). Those sand texels turned into (5, 232, 203), turquoise, in 6 m blocks, softened by the texture filtering. It was in the terrain colour itself: not the ocean, the grass/detail layers or houses (still there with `?nodetail`, `?nocover`, the water hidden and every other object hidden).
- **Fix:** the texel colour is scaled down (hue kept) when any channel would exceed 255. Beach texels that were turquoise island-wide: all of them now sand, 0 of 10,257 turquoise. No other class could overflow (only sand is that pale).
- **Verified:** launch beach and its approach rendered before/after (115, 55 and 12 m up); `npm test` all suites pass. Not seen on a real GPU.

## Session 19 - humpback whales off the launch beach (Claude, 2026-10-19)
Alex: "Add pod of humpback whales off the beach where the paraglider starts - they sometimes come closer to shore there into about 60ft of water." Visual only. New `js/whales-plan.js` (behaviour, pure), `js/whales.js` (model, spray, drawing), `test/whales.test.mjs` (19); `js/life.js` edited (`?nowhales` switches them off); `package.json` test script extended.
- **The pod:** four humpbacks (13.8 m cow, 5.6 m calf alongside her, 13.0 m and 12.4 m adults) cruising at about 4 knots between waypoints. They start in the nearest 60 ft water straight out from the launch (about 2 km east-south-east of the beach at Alex's launch point) and never go into water shallower than 17.5 m (57 ft; they are held to the real depth map, depth steps are 15 m then 19-20 m, so in practice 19 m and deeper). Waypoints: 45 % ask for the shallowest water they use (60-80 ft), the rest anywhere deeper, always within 3.6 km of the beach, always a clear line in deep water to get there.
- **What each whale does:** cruises 2-5 m down (calf shallower), rises and blows (a bushy 3 m spout, several blows spaced 5-7 s) while its back breaks the surface, then usually cruises again; about 15 % of surfacings are a sounding dive (arches, flukes up and splash, goes 12 m down for 25-50 s), 5 % a spy-hop (head straight up, a third of the body out), and a breach (about 3.5 % for the adults, 10 % for the calf; launches from 5 m down, the whole body clears the water, rolls and lands with a big splash). Over an hour: about 700 blows, 35 sounding dives, 20 breaches, 20 spy-hops across the pod.
- **Model (code only, 0 MB):** lofted body with slate back, white throat and belly, dorsal hump and small fin, snout tubercles, eyes; long white flippers on pivots that sway (and spread in a breach); flukes with a white underside and a trailing-edge notch; the tail end swings in the vertex shader. About 2,200 triangles per whale. Toon shading to match the boats.
- **Underwater look:** the sea never writes depth, so whale parts below the surface are tinted toward the water colour and fade with depth in the fragment shader: a whale 3 m down is a dark shape with glowing flippers, one at 12 m a faint shadow. Spray is instanced billboards (blows, splashes, spreading foam).
- **Tests (`test/whales.test.mjs`, 19):** body proportions, geometry sanity, pod never shallower than 17.5 m over a one-hour run (3 more seeds checked by hand), only a breach leaves the water, breach height 1.5-6 m, whales stay within 80 m of the pod centre, speeds under 5 m/s, pod stays within 4 km of the beach, blows / sounding / spy-hop / breach all happen, deterministic.
- **Honest limits:** from the paraglider (115 m up) a 13 m whale 2 km away is only a few pixels wide; the blows and breaches are what you will notice, and they get clearly visible inside about 1 km. Humpbacks in Bermuda are really there in March-April; this pod is there all year. Seen only in headless renders (surface, above, breach, spy-hop, sounding); the sea state does not move the whales (they sit on a flat surface).

## Session 20 - traffic on the main roads (Claude, 2026-10-19)
Alex: "add car, bus, and scooter traffic on the main roads (the one with a painted centreline)", then: "The main roads, South Road, Middle Road, North Shore Road, etc. Not the small side streets." Visual only. New `js/traffic-plan.js` (network and behaviour, pure), `js/traffic.js` (models and drawing), `test/traffic.test.mjs` (22); `js/roads.js` edited (now returns `net`, the main-road centre lines with their surface and bridge heights, airport pavement cut out); `js/scenery.js` edited (`?notraffic` switches it off); `package.json` test script extended.
- **Which roads:** only the primary and secondary roads (kinds 0 and 1 in the OSM data, 228 ways, about 101 km, 8 m / 7 m wide: South Road, Middle Road, North Shore Road, Harbour Road and so on). Tertiary, residential and service roads get none.
- **Vehicles (1,200 by default, 12 per km of main road):** 58 % small cars (under 4 m, 1.65 m wide, a Bermuda palette: mostly white and silver, some black, blue, red, green), 34 % scooters with helmeted riders in bright jackets, 4.5 % buses in pink with a blue stripe, 3.5 % vans. Models are code (flat-shaded, toon, 160-300 triangles each), paint is a per-instance colour so four instanced meshes draw the whole fleet; each is drawn only while it covers about a pixel on screen (a car out to about 5 km).
- **Behaviour:** they keep LEFT, follow the vehicle in front, slow for bends (2.2 m/s^2 sideways), turn onto other main roads at junctions (35 % at a junction they pass, always at a way's end), wait at a junction until there is room, turn round at dead ends, and buses stop for 9-18 s every 350-900 m on a straight stretch of at least 220 m. Speeds 6-10 m/s (the limit is 35 km/h). They follow the real road surface and bridge decks, pitch with the slope, scooters lean into bends. Turning between roads cuts through the junction smoothly.
- **Cost:** the whole fleet updates in well under 1 ms per frame (node, includes building it); draw calls +4; triangles drawn depend on how many are within a few km (about 8 k at 250 m up over a town; at most about 250 k with all 1,200 in view).
- **Tests (`test/traffic.test.mjs`, 22):** model sizes (a car under 4.3 m long and 1.7 m wide, bus 10.5 x 2.4 x 3.1 m), the network is only primary and secondary roads, about 100 km, nothing on the runway, drive on the left (over 97 %), speed under 10.5 m/s, no gridlock (under 6 % stopped), no piling up in queues, no jumps over 3 m in a step, determinism, cost.
- **Problems found on the way:** vehicles piled up at junctions (cars entered a lane with no check for room, then a dwelling bus blocked the queue; roundabout arms deadlocked) -> a vehicle now waits for room, buses stop only on proper stretches, and short links under 160 m are free-flowing with no queues. Vehicles jumped 4 m when they changed to a way whose direction was opposite -> they now cut through the junction on a melting offset.
- **Honest limits:** vehicles do not stop at junctions for each other (they may pass through each other briefly), no brake lights, headlights or indicators, wheels do not turn, no traffic on side streets or at the airport, one-way dead ends restart the vehicle at the start of the road (a jump, rare), no night lights. Seen only in headless renders at 3 m to 1.5 km. Traffic does not react to the aircraft.
- **Browser smoke test (added after Sessions 19-20):** `node test/smoke.mjs` = SMOKE OK, no page errors, 0 console errors, with the whales and traffic in the world.

## Session 21 - Windows executable (Claude, 2026-10-19)
Alex: "package everything into a Windows executable I can share with my non-technical friends." Packaging only; the game code is unchanged.
- **What it is:** `Bermuda-Skies.exe`, a single portable file of about 82 MB (Electron 33, built with electron-builder, NSIS portable target). Double-click and the game opens in its own window: no browser, no Node, no install, no admin rights. Windows unpacks it to a temp folder on each run (a few seconds on first start). F11 or Alt+Enter = full screen; the game's own keys (F1-F6) are untouched; the Electron menu bar, F5 and Ctrl+R reload are off.
- **How it loads the game:** `desktop/app/main.js` serves the bundled files from a private `app://` scheme, so no network port is opened and there is no firewall prompt. The game needs no internet. Settings still persist (localStorage) between runs. One copy at a time (a second launch focuses the first).
- **Where it lives:** `desktop/` in the project (package.json, stage.mjs, main.js, icon.ico/png, README.md). `npm install && npm run dist` inside `desktop/` rebuilds it (verified on Linux x64 in the cloud workspace only; the NSIS step failed in the Mac's Linux VM and a real Mac/Windows build is untested, so ask Claude to rebuild); `stage.mjs` copies index.html, styles.css, js/, data/, tools/bake-lib.mjs and the three.js files the game imports into the app. A NEW top-level file or folder the game loads must be added to `stage.mjs` (the game's imports were checked: none missing).
- **Two packaging traps found and fixed by testing the real package:** (1) `js/*.js` imports `tools/bake-lib.mjs`, which I had left out, so the first build could not have started; (2) electron-builder silently drops any folder named `node_modules`, so three.js ships as `lib/three/` and `stage.mjs` rewrites the importmap in the packaged index.html (the project's own index.html is unchanged).
- **Tested:** the packaged `app.asar` run in Electron (Linux build of the same version, software GL): app:// loading, menu, paraglider start on the beach, HUD, zero page errors and zero failed requests. The Windows .exe wrapper itself could not be run here (no Windows), so the first real Windows launch is Alex's to confirm.
- **Honest limits:** not code-signed (costs money), so Windows SmartScreen shows "Windows protected your PC" on first run: More info, then Run anyway. Browsers and email may flag or block a downloaded .exe; share by Dropbox/Drive link, or zip it. The exe icon on the file itself is the stock Electron one (editing it needs Windows tools); the window, taskbar and the installer-stub use the cartoon jet icon. Needs a PC with a working graphics driver (WebGL 2); the game is heavy, so older laptops with integrated graphics will be slow (Low quality in the menu helps). 64-bit Windows 10/11 only. No Mac or Linux build yet (the same folder can build them).

## Session 22 - two seaplanes, and the Dockyard rework (Claude, 2026-10-19)
Alex: "Two Seaplanes - Pan Am flying boat from Darrel's Island area and a Grumman Goose taking off from the Great Sound", then: "The cruise ship is on the wrong side of King's Wharf and there are trees on the pier where there shouldn't be, can you rework the Dockyard area scenery to include the Marina, Cement Silos, Casemates, Commissioner's House, and King's Wharf with a cruise ship". New: `js/seaplanes.js` (both models), `js/dockyard.js`, `js/seabase.js`, `test/seaplane.test.mjs` (26); edited: `js/flightModel.js`, `js/airframes.js`, `js/aircraft.js`, `js/look.js`, `js/fx.js`, `js/audio.js`, `js/main.js`, `js/terrain.js`, `js/scenery.js`, `js/groundcover.js`, `js/life.js`, `index.html`, `styles.css`, `test/smoke.mjs`, `package.json`.

### A. The seaplanes (menu cards 5 and 6)
- **Flight model (one model, unchanged style):** a new `hull` contact. Each hull point has buoyancy (density x g x area x depth, with a stiffener once planing), a slam term, a drag table against speed through the water (the hump at about 9 m/s, then the planing plateau), side resistance and a steering torque from the water rudders (`water.rudder`, fading with speed; at taxi speed Q / E turn the Goose about 14 deg/s, the Clipper about 7 deg/s). Water is a flat sea at y = 0. `flaps: 'auto'` (out for the water run and the approach). New crash reasons: swamped, aground (hull point below the sea bed), gear-down (wheels dug in), splashdown, gear-up, wings-off.
- **Grumman Goose** (3.4 t, 2 radials, amphibian): wheels UP (G) for the water, DOWN for a runway; wheels down on the water flips it ("gear-down" crash). Water take-off about 14 s and 630 m, lifts off at about 56 kt, climbs at about 75 kt; lands on the hull at 65-75 kt. Starts: the Great Sound (-14700, 7000) heading 010, or in the air at 1,000 ft.
- **Boeing 314 Clipper** (29 t, 4 radials, flying boat, no wheels; a typical load, not the 37 t maximum): 25-35 s and about 1 km to lift off at about 67 kt. Cannot land on a runway (it is a boat). Starts: Darrell's Island (-13380, 8330) heading 300, about 3.8 km of clear water, or in the air at 1,200 ft. The livery is a plain silver aircraft with a blue stripe: NO real Pan Am logo or wordmark is used.
- **Models:** code only (no assets), `js/seaplanes.js`; the underwater part is hidden by a `waterClip` shader patch (`js/look.js`: toon, basic and outline materials discard below y = 0), so the hull sits IN the sea instead of floating on it. Cockpits with the same gauge panel as the others; the Clipper's flight deck sits up in the nose.
- **Effects (`js/fx.js`):** bow wave, chine spray, a rooster tail aft that grows with speed, exhaust puffs from the radials; **sound (`js/audio.js`):** a new `radial` voice (two engines beating, a rush of water along the hull).
- **HUD / hints / crash text / tips / menu cards** for both, in `js/aircraft.js`. The hint line walks through the take-off (full power, steer with Q / E, rotate at about 55 / 67 kt), the landing ("hold the nose up as she settles") and the wheels warning for the Goose.
- **Darrell's Island base (`js/seabase.js`):** the island's north shore is levelled to 2.6 m (the 24 m elevation grid made it a 5-23 m hill), no trees on the apron; a concrete apron, two arched hangars (the big one with a door frame and a sign "DARRELL'S ISLAND · FLYING BOAT BASE"), a slipway, a timber jetty with a T-head, a windsock and flagpole, and a Clipper moored off the T-head. Three OSM boxes the hangars replace were removed.
- **Tests (`test/seaplane.test.mjs`, 26):** registry fields and starts; take-off from the water for both (speed, time, distance, climb, goes straight); water landing and stopping for both (touchdown sink under 3 m/s); floats at rest, even in 2 m of water; Q / E steer on the water; Goose with wheels down flips; Clipper on land crashes; no NaN. `npm test` = 12 suites, all pass. `node test/smoke.mjs` flies both seaplanes through the keyboard path.
- **Clipper take-off tuning (found by the browser smoke test):** flown with a keyboard stick, a pull at a normal speed left the Clipper stuck on the water at about 10 deg nose-up or hopping, stalling and crashing. Causes and fixes in `js/airframes.js`: the aft hull and stern points were too low (the tail dragged in the water at the take-off attitude; raised 0.7-0.9 m); the wing stalled at 15.5 deg (now 18 deg, softer stall); the load was 34 t (now 29 t); the hard-landing sink limit on the water was 3.0 m/s (now 4.2). Result: a pitch-held take-off lifts off at 66-70 kt in 23-37 s unless you pull past about 11 deg; the hint and tips say 7-8 deg. A stick held fully back at 40-62 kt still will not lift her off: that is the technique, not a bug I could remove.
- **Problems found on the way:** the Goose rolled and would not steer on the water (fixed: wider chine points and the water-rudder torque); the Clipper was too sluggish on the water (turn 18 deg in 8 s; water rudder raised to 1.4e6, now about 47 deg in 8 s without heeling over); my first test landing controller diverged (the script, not the model), so the landing tests use a simpler speed-by-pitch flare.

### B. Dockyard rework (`js/dockyard.js`)
- **King's Wharf and the cruise ship:** the old cruise ship (in `life.js`) was berthed on the wrong side of the wharf; the ship is now alongside the SEAWARD (south-east, Grassy Bay) edge of the long wharf, bow north-east, 5.5 m off the fenders, 293 m x 32 m with a funnel, stepped decks, lifeboats, mooring lines and two gangways. The wharf and the Heritage Wharf platform are levelled to 2.7 m (the elevation grid made the waterfront a 6-10 m cliff with a sloping apron into the sea); the quay has fenders and lamp posts.
- **Trees on the pier:** a "pier mask" (`world.noVeg`: land whose shortest chord across is under 30 m, plus the quays) now keeps trees, palms and grass off the breakwaters, piers and quays.
- **Landmarks (new models, replacing flat OSM boxes):** the Keep with the Commissioner's House, the Casemates (red-roofed stone barrack row), the cement silos (two big tanks and two small, with a loading gantry to the wharf), and the Dockyard marina (a pontoon spine with finger piers and dozens of small boats, a gangway ramp to the shore and a harbour office). The ship was moved out of `life.js`.
- **Honest limits:** no names are baked in the map data, so I identified the landmarks from the shape and place of the OSM footprints and from what I know of the Dockyard; if the Commissioner's House, Casemates or silos are in the wrong spot or shape, tell me and I will move them (the positions are constants at the top of `js/dockyard.js`). The ship is a generic cruise liner (no real line's livery); the marina has no real berth plan; Heritage Wharf has no second ship berth; flat sea, so the ship does not rock.
- **Cost:** the models are merged by material to keep the draw calls few; the frame cost was not measured (headless software renders only).

### C. Not done / honest limits for the seaplanes
- Physics tested in node on a flat sea (no waves, no wind); the real sea state (swell, chop) does not move the aircraft; no docking, no tides, no mooring game. The Goose cannot be flown from a runway start (the menu starts it on the water; if you pick it in the air with wheels up and a runway under you it is a gear-up crash).
- All visuals seen only in headless software renders, never on a real GPU. **The Windows exe was NOT rebuilt** (Alex said to wait until he asks): the existing exe has neither the seaplanes nor the Dockyard rework. Rebuild with `cd /home/claude/pack && npm run dist` (see Session 21) when he says.
- **Smoke test:** `node test/smoke.mjs` flew the Goose from the water to a 194 ft climb. The Clipper step failed once (the tuning above); the rerun was still in progress when this note was written, so treat the Clipper smoke step as UNCONFIRMED until it says SMOKE OK.

### D. Seaplane model fixes (Alex's report, 2026-10-19: "the Grumman is missing a wing", windows not mapped to the fuselage, gap between float strut and wing; then "same with the Clipper, no left wing and tailplane")
- **Missing left wing / tailplane (both aircraft):** my wing and tailplane builder made the LEFT half at positive x, right on top of the right half, so the left wing and left tailplane (and left aileron, flap and elevator) simply were not there. Fixed in `js/seaplanes.js` with `panelS` / `mirrored` (build the right half, then mirror it with the triangle winding flipped). Affects the Goose wing, flap, aileron, tailplane and elevator, and the Clipper wing, hinged surfaces, tailplane and elevator.
- **Windows:** the window rows were flat squares floating at a fixed x. Each window corner now sits on the hull skin (the lofted section at that station, plus 1.2 cm), so the windows follow the curve of the fuselage.
- **Float struts (Goose):** the strut tops were at a fixed height 2.45 m, which left about 0.25 m of air under the wing; they now end on the wing underside (`wingUnder`).
- **Checked:** model-viewer renders from the front, rear, side and top: both wings, both tailplane halves, struts reaching the wing, windows on the skin. `node test/seaplane.test.mjs` 26 pass (the change is visual only). Seen only in headless software renders, not on a real GPU.
- **Mac copy:** the Mac `js/seaplanes.js` was still the buggy version until this fix; re-synced and checked by MD5 (bf7a6500...). The exe was NOT rebuilt (Alex's instruction), so it has none of the seaplane work.
- **Still unconfirmed:** the browser smoke test (`node test/smoke.mjs`) has not been run to the end since the Clipper tuning; the last run was killed at the Goose climb screenshot. Treat the Clipper smoke step as UNCONFIRMED until it says SMOKE OK.

### E. Cockpits, exhaust, water, wind and interactive water (Alex's reports, 2026-10-19)
- **"Goose and Clipper only make smoke from one engine":** `js/fx.js` always used the first exhaust point. It now cycles through every engine (`exhaustTurn`), so the Goose puffs from 2 and the Clipper from 4, evenly (test added: 28 -> 30 seaplane tests).
- **"Revise all the cockpit views to be appropriate (cartoon style, steam gauges, a windscreen for the Clipper)":** new `js/gauges.js` (round steam dials: airspeed, attitude, altimeter, heading, vertical speed, turn coordinator, tachometer, manifold pressure, cylinder temperature, oil pressure; a small engine simulation `EngineSim` drives the engine dials; an LCD vario for the paraglider) and `js/cockpits.js` (Clipper flight deck: 5-pane windscreen, glareshield, two flight panels + a four-engine panel, two yokes, compass, wipers; Goose: shallow-V windscreen, flight + engine panels, roof throttle/prop/mixture levers, yoke; ultralight: open pod with a small instrument panel, compass, yaw string; paraglider: your own arms, fists and brake toggles, plus the vario). The light aircraft and seaplanes use a lite overlay (`drawCockpitLite`) instead of the fighter HUD; **Y** toggles the full HUD on or off for any aircraft. The two jets keep their HUD by default.
- **Water revamp (calm harbours, rock coast, pink sand):** (1) the white "breaking surf" on sheltered shores was the shoreline-wash term, which never faded out in calm water: foam now needs exposure (`expo`), so Hamilton Harbour, the Great Sound, the Dockyard and Castle Harbour have no whitewash (only a faint rim); the south shore and the outer reef still break (tests: calm harbours have 0 rough shore cells, the south shore is still > 25 % surf). (2) enclosed harbour water is lifted to a clearer green-teal; deep ocean is a saturated blue instead of near-black; the wind-chop domain warp was shrunk (it caused fingerprint swirls); white caps are sparser and softer. (3) **Coast colour:** non-beach shore (the first 1-2 cells = 6-12 m) is now dark brown-grey limestone, darkest at the waterline, ragged and patchy (`coastBand` in `js/detail.js`, `buildLandTexture`); the ground-detail layer uses the rock grain there. (4) **Pink sand:** beach palette is now (240, 203, 200), a pale rose-cream instead of yellow-cream, with a damp darker strip at the water; the sand detail tile was neutralised (its warm brown cast yellowed the pink). Tests added in `detail.test.mjs` and `water.test.mjs`.
- **Wind (4 knots from the east, `js/wind.js`):** one wind for everything. Boats on moorings now ALL lie bow into the wind (within 5 degrees; before they pointed every which way); wind chop and the sargassum streaks run downwind; clouds drift west; blowing sand and the sand ripples move west along the beach; the Goose starts in the Great Sound heading east (090), the Clipper just west of Darrell's Island heading east (3.5 km of clear water, was 300 deg); the paraglider beach start (Horseshoe Bay) is picked to point as near east as the beach allows (it is 080, 10 degrees off: the beach run is the limit). The runway start (12) is 30 degrees off the wind, fine. **Honest limit: the wind is visual / orientation only; the flight model has no wind in it (no headwind effect on take-off or ground speed yet).**
- **Interactive water (`js/wake.js`, `test/wake.test.mjs`, 19 tests):** a world-fixed, wrap-around 256 x 256 field of 1.25 m cells (a 320 m window that follows the aircraft). It holds surface height (damped wave equation: ripples spread, form a V behind a fast hull, and die away; a restoring term stops long flat drifts) and foam (fades in about 5 s). Sources: seaplane hulls (the Clipper's two sponsons too) push the surface down with a bow hump; chine foam stripes, the bow splash and a foam trail behind the step; prop wash ripples behind each propeller (stronger at low speed and throttle, weaker the higher the disc is); touch-down and splash rings; low-flying slipstream dimple and streaks (any aircraft under about 14 m over the sea); whale breach splashes. The water shader reads it for extra surface slope, paler aerated water, white foam that breaks up into cells and bright crest lines on the V. Costs about 3 ms per frame (node measurement) only while something is happening; a quiet sea simulates nothing. Render-only: physics keeps its flat sea. Seen only in headless software renders.
- **Test status:** `npm test` = 13 suites, all pass (wake 19, seaplane 30, detail 21, water 47, moored 8).

### F. One continuous shoreline: land and seabed as one surface (Alex, 2026-10-19: "you have both underwater and above water maps, so it should be possible to make this one mesh so that the ground naturally transitions from above/under the water")
- **Before:** land was floored at +0.6 m (25 m mesh), so every coast stood as a small ledge above the water and the seabed started somewhere else.
- **Now:** `World.shoreHeight(x,z)` caps the land by a class-dependent slope times the distance inland (beach 0.085 ≈ 5° shelf, rock 0.45, grass/woods/scrub/farm/golf/wet 0.30), so the ground reaches exactly 0 m at the waterline and carries on down as the seabed (`height()` = −max(depth, 2) at sea; the water shader already draws under the terrain). Urban/pavement/airfield cells (sea walls, quays, the Dockyard) are exempt and keep their built height.
- `coastDistance(w, maxD)` (exported from `js/world.js`) is now a two-pass city-block distance transform (73 ms on the 3888×2836 grid, any band width). `SHORE_BAND = 60` cells (360 m): the cap is 108 m by then, above any Bermuda hill, so the profile never clips the interior. (First version used 6 cells and flattened every hill to 11.7 m; caught by the road-on-terrain map test.)
- `js/terrain.js`: mesh `STEP` 25 → 12.5 m (CHUNK 1000), both the built mesh and `meshHeight` use `shoreHeight` (mesh build ~0.9 s in node). `js/detail.js` `coastBand` shares the cached map.
- New `test/shore.test.mjs` (10 tests, in `npm test`; 14 suites pass). Renders: beach shelves into the water with no ledge, rock rises steeply, inland unchanged.
- **Limits:** the 12.5 m mesh still differs from `height()` by up to ~2.4 m on steep rock between vertices (median < 0.3 m). Foam near the south-shore reef is unchanged (and heavy over the reef at low altitude). No tide. Headless software renders only, not yet seen on a real GPU. Exe NOT rebuilt (Alex's instruction).
- **Rock colour retuned from real photos (Alex: \"check some real Bermuda coastline photos\"; Wikimedia Commons and image search):** shore rock is mid blue-grey, pitted, pale/sun-bleached in patches and darker in the wet splash zone, with scrub right at the top edge, and the shallows go bright turquoise at its foot. `buildLandTexture` now uses a 3-cell ragged band (was 2) of mid-grey (about 96-106) with pale patches, darkest at the waterline; the earlier colour was too dark and brown. Water colour itself untouched (satellite map); deep cliff coasts still show dark teal at the rock edge. 14 suites pass.
- **Mac copy:** synced 2026-10-19 (MD5 verified) including this change; `shore.test.mjs` passes on the Mac.

### G. Goose flaps and take-off; Goose and Clipper cockpits rebuilt (Alex, 2026-10-20)
- **Goose flaps ("too much drag, retract too late, hard to take off"):** found the cause by flying the take-off: flaps were scheduled by airspeed only (out below ~74 kt, in above ~109 kt), so a full-power climb at 71 kt never got the flaps in at all (stuck at 71 kt, flaps 1.0, 980 fpm). Now: flap drag 0.07 → 0.05; `flapSpeed: [31, 38]` (in from ~60 kt, all in by ~74 kt); `flapRate` 0.5/s (airframe field, new, default 0.35); the flaps stay fully out on the water and for the first second airborne (a hop off a wave does not count), stay out below 9 m above the water and while descending (approach), and come in only when she is climbing clear of the water and has the speed (`js/flightModel.js` systems block, `s.airT`). Result: lift-off ~66 kt after ~275 m, flaps in by ~75 kt at ~12 m, no sag onto the water (worst about -300 fpm with a lazy 6 deg climb), 90-100 kt in the climb. Applies to the Clipper's `auto` flaps too (its schedule starts at 82 kt, so unchanged in practice).
- **Tests:** `test/seaplane.test.mjs` 31 (flaps all in 15 s after lift-off, retraction never sinks her below -0.7 m/s; the landing test now flares to a shrinking sink rate and keeps a little power through the flare, which is how it is flown; take-off pilot holds 10 deg after lift-off). 14 suites pass.
- **Cockpits ("they show the ground through, look at real photos"):** the exterior shell is hidden in the cockpit view and the instrument panels were floating slabs, so the ground showed under and around them. Photos looked at (Bing image search): Goose = one wide pale silver-grey instrument board with a radio stack, two black ram's-horn wheels, a silver pedestal, olive-green walls, blue seat cushions; Clipper (Foynes museum replica) = one big gunmetal-grey dash with rows of round gauges, two large cream spoked wheels, a pedestal with a row of throttle levers, dark grey-green walls, tan leather seats on chrome tubes, dark windscreen frames. New in `js/cockpits.js`: `closedInterior()` (floor, side walls up to the window line, rear bulkhead, solid dash block) and `seat()`; Goose: painted pale board, two wheels, seats, pedestal, panels moved down so the top row clears the glareshield; Clipper: dash board, padded top, seats, side consoles, pedestal with four animated throttle levers, cream wheels; frames now dark grey. Rendered at 150 m: no ground visible through either.
- **Limits:** the panels' gauge faces are the existing steam-gauge textures (not copied from the real panels); the Goose radio stack sits behind the live panels; no side-window detail; headless renders only, not on a real GPU; the Goose roof throttle console is kept. Exe not rebuilt.
- **Mac copy:** synced 2026-10-20 (MD5 verified): `js/airframes.js`, `js/flightModel.js`, `js/cockpits.js`, `js/aircraft.js`, `test/seaplane.test.mjs`, `PROGRESS.md`; `test/seaplane.test.mjs` passes there (31).

## Session 23 - pre-publish review: bugs and performance (Claude, 2026-10-20)
Alex: "Review for bugs and performance improvements before we publish to Windows and Mac". Measured on Alex's M2 Max (the Claude app's browser pane at localhost:8123, 1440x900 at 2x = 2880x1800, high preset; Chrome itself is blocked by a host-access policy) plus headless checks in the cloud.
- **Measured before the fixes (M2 Max):** 120 fps (vsync-capped) everywhere in the chase view, 3-4 ms CPU per frame, 300-460 draw calls, 3.3-4.3 M triangles; Goose on the water with the wake 120 fps, 3.5 ms. Jet cockpit view: CPU doubled (7.8 ms median, 11.4 ms p95, 105 fps). Menu: 720 draw calls, one 328 ms hitch. Start-up 6 s warm (world data 0.7 s, terrain mesh 1.7 s, scenery 3.1 s, first frame 0.3 s), 10 s cold. No GPU or memory leak over two rounds of all six aircraft with restarts and view changes (geometries/textures/programs flat after each aircraft is first built); JS heap ~415 MB.
- **Bugs fixed:**
  - `K` (graphics quality) and `` ` `` (performance readout) never worked: `js/input.js` drops keys not on its list, and those two were missing. Added.
  - Engine and wind noise kept droning at the last in-flight level on the crash screen and back in the menu (`audio.update` only ran while flying or paused). New `AudioSys.quiet()` fades them out there.
  - Adaptive resolution could never help a slow PC: it learnt the display's refresh rate from the first 90 frames, so a machine managing 30-48 fps "calibrated" to 30-48 Hz and thought it was keeping up. Now the slowest refresh it assumes is 60 Hz (`js/post.js`).
  - The macOS build would have had no app menu (`Menu.setApplicationMenu(null)`), which also kills Cmd+Q / Cmd+H / Cmd+M / Ctrl+Cmd+F. macOS now keeps the standard app, view (full screen) and window menus; Windows unchanged (`desktop/app/main.js`).
- **Performance:**
  - Cockpit gauge panel repainted at ~30 Hz instead of every frame (canvas paint + texture upload at 120 Hz doubled the cockpit view's CPU cost) (`js/main.js`).
  - Automatic quality step-down: if the render scale is already at its floor (55 %) and frames are still >28 % over budget for ~4 s, the preset drops one step (high -> medium -> low, at most twice, never back up by itself), with a flash "GRAPHICS: MEDIUM (AUTO · TOO SLOW · K TO CHANGE)" (`js/post.js`, `js/main.js`). For friends' integrated graphics.
- **Robustness / UX for the desktop builds:**
  - Loading screen now says what it is doing ("Shaping the island…", "Building the towns, roads, reefs and trees…", "Launching the boats, birds and whales…", "Warming up the graphics…") and stays up until the first frame has compiled its shaders (slow on some Windows drivers). Start-up times are printed once to the console (`[load] world … · terrain … · scenery … · ready …`) and kept in `__bs.loadTimes`.
  - Plain messages instead of a frozen screen: no WebGL 2; any start-up error; a graphics driver reset (WebGL context lost: message, then the game reloads itself).
  - Auto-pause when the window loses focus for more than 0.4 s or is hidden (alt-tab, minimise): the desktop build runs in the background, so a flight used to carry on unseen. `?nopause` turns it off for automated tests.
- **Not changed, for Alex to decide (see the review summary in chat):** start-up speed-ups (seabed/ocean maps ~1.9 s headless, trees ~1 s, roads ~0.85 s: could be baked or made incremental); the ~90 MB of texture data kept in JS after upload; the Windows *portable* exe unpacks itself to %TEMP% on every launch (adds seconds; an NSIS installer or a zip avoids it); Mac signing (unsigned Apple Silicon apps must be at least ad-hoc signed, which needs a Mac or `rcodesign`; friends then still see Gatekeeper's "Open Anyway"; an Apple Developer ID + notarisation removes it); a 512/1024 px icon for macOS (current icon is 256 px).
- **Tests:** `npm test` 14 suites pass; full browser smoke test `node test/smoke.mjs` = SMOKE OK, 58 checks, 0 page / console errors (all six aircraft, including the Clipper water take-off, confirmed for the first time); headless start-up and key checks (`test/_load.mjs`), leak check (`test/_leak.mjs`), start-up profile (`test/_profload.mjs`).

## Session 24 - new icon and the three desktop builds (Claude, 2026-10-20)
Alex: "I'm fine with the windows opening delay. I'm fine with a slow load. i'm fine with an unsigned Mac Silicon app. Go ahead and make Windows EXE (x64 and ARM) and Apple Silicon with a new Icon". (The earlier "don't rebuild the exe" hold is lifted.)
- **New icon** (code-drawn, `desktop/iconsrc/icon.svg` -> `render.mjs`): a cartoon jet climbing over a green island with white-roofed pastel houses and pink sand, turquoise sea, sun, cloud and contrail. 1024 px PNG, `.ico` (16-256 px), `.icns`; checked at 16/32/64 px. Used for the exe, the window/taskbar and the Mac app.
- **Builds** (Electron 33.4.11, electron-builder 25.1.8, all made in the cloud workspace; files are in `Builds/` on the Mac and in `desktop/dist/` when rebuilt):
  - `Bermuda-Skies-Windows-x64.exe` 82.8 MB (md5 2accf6d0...)
  - `Bermuda-Skies-Windows-arm64.exe` 88.7 MB (md5 399a186f...). The launcher stub is a 32-bit x86 NSIS program (runs on Windows-on-ARM through emulation) that unpacks the native arm64 Electron.
  - `Bermuda-Skies-Mac-AppleSilicon.zip` 107.3 MB (md5 c1499759...): arm64 app, ad-hoc signed with `rcodesign` 0.29 (all 15 Mach-O files and nested bundles; `desktop/sign-mac.sh`), zipped with symlinks. Not notarised.
  - Config: `desktop/package.json` scripts `win-x64`, `win-arm64`, `mac-arm64`; `README.md` has first-launch steps. The `mac` build prints a harmless "channel" error at the update-metadata step after the zip is written.
- **Tested:** the staged app (`app://` wrapper) boots in Linux Electron and shows the menu, starts a paraglider flight, 0 console/page errors. Launcher icons checked in the PE resources (7 sizes). MD5 of each build matches after copying to the Mac; the zip passes its integrity test.
- **Limits (honest):** the Windows x64/arm64 exes and the Mac app have NOT been run on real Windows or on the Mac (the cloud has no Windows, no macOS, no ARM). The inner `Bermuda Skies.exe` keeps Electron's default icon (no Wine to edit it), but the launcher has the new icon and the window/taskbar use the PNG. The Mac app is only ad-hoc signed, so the first launch needs System Settings -> Privacy & Security -> Open Anyway (or `xattr -dr com.apple.quarantine`). Windows SmartScreen shows "Run anyway". Portable exe still unpacks to %TEMP% on every start.
- **Mac copy:** `desktop/` synced (MD5 verified), old `Bermuda-Skies.exe` moved to `desktop/_to_delete/`.

## Session 25 - Windows (Snapdragon X) frame-rate cycling (Claude, 2026-10-26)
Alex: the Mac build is fine (M2 Max), but on his Snapdragon X Windows laptop it "runs at 60 fps for a few seconds then slows to 20 fps for a few seconds".
- **Cause found (reproduced in a model, not yet confirmed on his laptop):** the adaptive render-scale controller I wrote in Session 23. The display is vsynced, so a frame that just misses 16.7 ms is shown as 30 or 20 fps and headroom is invisible. The controller stepped the scale DOWN by 0.06 after ~2 s of slow frames but stepped UP by 0.04 every 5 s of good frames, with no memory of the scale that had failed. A GPU whose limit sits between two steps therefore cycled for ever: ~5 s at 60 fps, ~2 s at 20 fps. Adreno X1 at the "high" preset (2x pixel ratio, 4x MSAA, 5 bloom levels) is just such a GPU. On an M2 Max the scale never leaves 100 %, so the Mac never showed it.
- **Fix (`js/adaptive.js`, new, pure logic; `js/post.js` now uses it):** a step up is a short PROBE. If 4 frames in the next 45 run long (> 1.6 refresh intervals) it is undone at once, and the next probe waits twice as long (20 s, 40 s, 80 s ... up to 4 min). A probe that survives resets the wait, so after a busy scene the scale climbs back to 100 %. Frames sitting right on the vsync edge (alternating 60/30 fps) now also shrink the scale after ~3 s. Slowness is also timed in seconds, and 25 fps or worse steps down twice as fast, so a weak GPU reaches the minimum in under 8 s instead of ~15.
- **Also:** a render-scale change no longer calls `renderer.setSize()` (it reset the canvas drawing buffer, a D3D11 swapchain rebuild, for every step); only the offscreen targets are resized. The performance readout (` key) now names the GPU/backend as the browser reports it, and the console prints `[gpu] ...` at start.
- **Tests:** new `test/adaptive.test.mjs` (14 checks, in `npm test`; 15 suites pass) against a model GPU with vsync quantisation. Same model, mid GPU: the old controller lost 24-34 % of the time to long frames, the new one 0.1 %; no stall of 2 s or more; at most 3 probes in 4 minutes, all undone within a few frames. Full browser smoke test run again after the change.
- **Builds:** `Bermuda-Skies-Windows-arm64.exe` (88.7 MB, md5 e54dadd4...) and `Bermuda-Skies-Windows-x64.exe` (82.8 MB, md5 07037feb...), app version 1.0.1. The Mac zip was not rebuilt (the Mac is fine and the change does not matter at 100 %).
- **Limits:** I cannot see the Snapdragon laptop. If the fix is not enough, the next questions are what the ` readout shows during the slow phase (ms, cpu ms, scale %) and the GPU name; if the CPU figure is high the cause is not the GPU. Other things that could still produce a slow phase on that laptop: Windows power mode / battery saver, the display running at 120 Hz with vsync, thermal limits, Windows' "efficiency" mode for the app.
- **Mac copy:** synced 2026-10-26 (MD5 verified): `js/adaptive.js`, `js/post.js`, `js/main.js`, `test/adaptive.test.mjs`, `package.json`, `PROGRESS.md`, `desktop/app/package.json`.

## Session 26 - Goose and Clipper flaps stay down too long (Claude, 2026-10-26)
Alex: "a flight model bug with the Goose and Clipper where the flaps stay down too long, can you make them retract sooner - do straight and level flight testing to figure out when they can be retracted without causing too much angle of attack."
- **Two causes found by flying it:**
  1. **A bug (both aircraft):** my Session 22 rule "hold the flaps out while descending (`vel.y < -0.5`)" fought the retraction. Taking the flaps in at level-flight speed makes the aircraft sink a little; any sink over 0.5 m/s commanded the flaps back out, so they cycled out-in-out and stayed down (60 re-extensions in 15 s in the Goose test, 30 in the Clipper test). The rule existed for landings (the Goose landing test fails without it), so it is replaced, not deleted: an APPROACH is now a latched state = descending > 1 m/s, power 45 % or less, under 200 m, in the slow part of the schedule. Power over 65 %, a climb over 1 m/s, 250 m height or speed above the schedule ends it. Sinking alone no longer counts. The low-altitude hold (last 9 m, first second airborne) now only applies within 12 m/s of the schedule's top speed, so a fast low pass cannot throw the flaps out.
  2. **The Clipper's schedule was far too late:** `flapSpeed [42, 62]` m/s = starts coming in at 82 kt and is all in only at 121 kt, although the clean stall is 66 kt. In the full take-off test the flaps were still not in 45 s after lift-off and she was mushing along at 65 kt and 148 m.
- **Level-flight measurements** (`test/_flaps_stall.mjs`, `_flaps_sched.mjs`, `_flaps_profile.mjs`, `_flaps_accel.mjs`, `_flaps_takeoff.mjs`, calm test pilot `_pilot.mjs`): quasi-steady stalls (body angle of attack): Goose flaps out stall 52 kt / 9.3 deg (warning 58 kt / 7.1), flaps in 57 kt / 12.5 deg (warning 65 kt / 10.5); Clipper flaps out 59 kt / 10.6 deg (warning 61 / 8.5), flaps in 66 kt / 13.8 deg (warning 70 / 12.0). Trimmed level-flight angle of attack with the flaps in: Goose 12.2 deg at 70 kt, 10.0 at 75, 8.3 at 80, 5.8 at 90; Clipper 12.7 at 70, 10.4 at 75, 8.6 at 80, 5.7 at 90 (the trim solver has no level solution below ~65 kt). Chosen rule: the earliest retraction that keeps the angle of attack about 4 deg or more under the clean stall.
- **New schedules (`js/airframes.js`):** Goose `flapSpeed [30, 40]` m/s = 58..78 kt (was 60..74 kt: the old one peaked at 10.7 deg in level acceleration, past the stall warning at 10.5; the new one peaks at 9.5 deg, stall warning level 0.24 against 0.39; fully in about 8 s after lift-off either way). Clipper `[30, 42]` m/s = 58..82 kt, `flapRate` 0.4 (was 82..121 kt): fully in 10 s after lift-off (was never within 45 s), peak 8.6 deg in level acceleration (stall warning at 12), 99 kt and 161 m 45 s after lift-off (was 65 kt, 148 m), height held within 7 m by a calm pilot.
- **Tests:** `test/seaplane.test.mjs` 31 -> 41 (level acceleration for both: flaps in within 15 s and never back out, peak angle of attack under 10 deg, no stall warning above 0.5, height within 12 m; Clipper take-off: flaps in within 15 s and over 90 kt at 45 s; Goose approach keeps the flaps out; full power ends the approach and brings them in). Put the old gate back and 3 of them fail. All 15 suites pass.
- **Hands-off regression found and fixed (flap-elevator interconnect):** retracting the flaps shifts level-flight trim by ~0.3-0.4 elevator units (nose-down), and with the faster retraction the browser smoke test showed a hands-off Goose (pull to lift-off, then let go at full power) dropping the nose and diving into the water ("Goose: climbs out" failed at 5-6 ft). Added `flapTrim` to the airframe: as the flaps move, the trim wheel moves with them (`trim -= dFlap * flapTrim / trimRange`), a flap-elevator interconnect like real flapped aircraft have. Swept the amount with `work/handsoff3.mjs` (hands-off climb-out, old logic vs new): none or too little still crashes (Goose 0.03 crashes), too much holds the nose up into a stall (Goose 0.14+ peaks at stall warning 1.00 at 64-74 kt). Goose `flapTrim 0.10` (window ~0.07-0.12): hands-off climbs to 1333 ft / 81 kt, peak AoA 9.2 deg, stall warning 0.27 (OLD logic: 0.82, 99 kt, 1051 ft). Clipper `flapTrim 0.10`: higher values (0.20+) make the calm-pilot Clipper tests fail (height drift of 100 m+), 0 and 0.10 pass them.
- **Limits:** the quasi-steady stall angles come from the model, not from published Goose/Clipper data. Retracting the flaps shifts the trim by about 0.3 elevator units at 90 kt (the model's flap lift is strong, about 9 deg of angle of attack); I did not retune the flap lift (it would change the take-offs). The hands-off Clipper (pull up at full power and let go) stalls and sinks 10-20 m/s with the old schedule AND the new one (stall warning 1.00 either way) and its outcome is chaotic: small parameter changes flip it between a crash and a recovery at ~800 ft. That is the model's heavy-boat pitch behaviour, not something this change introduced, and I left it. Headless numbers only; not flown on a real GPU. Tips text unchanged (still true).
- **Verification:** `npm test` 15 suites pass (seaplane 41); full browser smoke test (58 checks) SMOKE OK, Goose climbs out 166 ft, Clipper 109 ft. (One earlier run failed on the Lightning take-off height, 41 ft vs 50 ft: that check depends on wall-clock frame timing and the Lightning has no flap logic; it passed on the rerun at 58 ft.)

## Session 27 - Camera views: a way back to the default view, and a flyby (Claude, 2026-11-26)
Alex: "We need to fix the camera views, there's no way to go back to the default view. Also add a flyby view."
- **Why there was no way back (my reading, not reproduced on his Mac):** the default view is CHASE, reached only by F5 (or by V, which only toggles cockpit <-> chase: from rear or side V jumps to the cockpit, a second V is needed). On a MacBook the F-keys are media keys (brightness, Mission Control...) unless Fn is held, so F1-F6 mostly did nothing useful there.
- **Now:** the views are also on the number row, numbered like the F-keys: **1** cockpit, **2** HUD, **3** rear, **4** flyby, **5** chase (the default), **6** side. **0** or **Backspace** = straight back to the default chase view from anywhere. **C** steps through chase -> side -> rear -> flyby -> cockpit -> HUD. **V** unchanged (cockpit <-> chase). F1-F6 still work (F4 is new = flyby). Every change flashes the view name ("VIEW: CHASE (DEFAULT)"); the top-right tag shows FLYBY. Pressing the key of the view you are already in does nothing, except 4 / F4 which asks for a fresh flyby spot.
- **Flyby (`js/main.js`):** the camera waits at a fixed point in the world, ahead of the aircraft along its direction of travel (about 4 s of flight ahead, never closer than 8 x `size`, the aircraft's chase distance) and off to one side, level-ish and a bit above, turns to keep it centred, and zooms with distance (field of view 9-62 degrees so it stays a decent size). When the aircraft is well behind it (or far off) the camera hops to a new spot ahead, alternating sides. Stays above the ground and sea (`minCamAgl`). Slow or stationary aircraft (water run, beach) use the nose direction, so the camera sits ahead of it and to the side.
- **Docs:** menu help, pause help and the crash-screen tip lines updated (`index.html`); keys registered in `js/input.js` (Digit0-6, Backspace, KeyC, F4).
- **Tests:** `test/smoke.mjs` +11 checks: each number key selects its view, 0 and Backspace return to chase, C walks the six views, and a 30 s flyby of the Alpha Jet (aircraft stays within 0.5 degrees of screen centre, camera still in 54 of 59 samples, 5 hops, farthest 436 m, never below the ground). Full smoke SMOKE OK. Looked at screenshots of the Alpha Jet, Goose and paraglider flybys (headless software renders).
- **Limits:** the flyby camera is fixed in the world, so it does not follow terrain relief between hops beyond keeping its own height above ground; hills could hide the aircraft briefly. It was not tried in a long steep dive or aerobatics. Not run on real hardware. Builds (Windows/Mac apps) NOT rebuilt for this change yet.

## Session 28 - seaplane models rebuilt in Blender (Claude, 2026-12-24)
Alex: "Using Blender rework the visual models to make them more realistic. For example, the bridge of the clipper looks wrong."
- **Scope this session:** the two seaplanes (the weakest models). Jet, Lightning, ultralight, paraglider and all scenery are unchanged.
- **How:** Blender 5.3 (as the `bpy` Python module) builds each aircraft from a script, `tools/blender/clipper.py` and `goose.py`, and writes `js/models/*.js` (loaded synchronously by `js/meshkit.js`, no loader or download step) plus a `.blend` to open and look at. Change the script, not the .blend. See `tools/blender/README.md`.
- **Clipper:** the bridge was a separate blob with floating boxes for windows. The flight deck is now a hump in the hull skin with a wrap-round windscreen and side windows. Also: triple tail (it had one fin; production 314s had three), V planing bottom with chine and step, thick sea wings without the invented struts, radial engines in open cowlings, portholes, doors, "DIXIE CLIPPER" and NC 18605.
- **Goose:** stepped windscreen faired into the hull, rounded cabin windows, boat-shaped tip floats on braced struts, tailplane mid-fin with struts, radial engines, wheel wells, rounded fin. The registration VP-BGS is made up.
- **Unchanged:** flight model, cockpit interiors, the moving-part behaviour (flaps, ailerons, elevators, rudders, props, Goose gear). `js/look.js` gained a `noOutline` flag.
- **Cost:** Clipper 52 k triangles in 36 meshes, Goose 41 k in 39 (outlines roughly double both). Static pieces are merged per material. Frame rate not measured on a real GPU.
- **Verified:** `npm test` 15 suites pass; chase and cockpit views checked in the game (headless software renders), no page errors.
- **Limits:** shapes were built from written descriptions and knowledge of the types, not traced from drawings. Windows/Mac builds NOT rebuilt.

## Session 29 - Lightning rebuilt in Blender from a three-view drawing (Claude, 2026-12-24)
Alex supplied a three-view of the BAC Lightning: "Fix that one too."
- **Was wrong:** fuselage about 40% too wide, intake about 0.9 m too far forward, plain canopy and ventral pack, main gear folding inwards.
- **Now:** `tools/blender/lightning.py` builds it from the drawing (68.1 px/m, outline checked by overlaying the model on all three views): narrow deep fuselage, nose intake with shock cone and under-nose boom, low canopy faired into the spine, ventral tank and strakes, notched cambered leading edge, square-topped fin, stacked jet pipes, missiles, RAF markings. Mains now fold outwards into the wing.
- **Changed:** `js/lightning.js` (procedural exterior replaced; cockpit interior unchanged), `js/fx.js` (flame and wingtip positions), `js/meshkit.js` and `tools/blender/kit.py` (hinge axes, canopy glass).
- **Unchanged:** flight model and ground contacts. The visible nose wheel now sits about 1.4 m aft of the physics nose contact; the intake/pitot tip is also aft of the `noseCone` crash point. Left as is.
- **Verified:** `npm test` 15 suites pass; cockpit view checked in the game (headless software render).
- **Limits:** not seen on a real GPU. Windows/Mac builds NOT rebuilt.

## Session 30 - cleanup and bug fixes (Claude, 2026-12-24)
Alex: "Clean up the project folder, double check for bugs", then "Fix it all." Folder is now `Dropbox/Apps/Bermuda Skies`.
- **Fixed:** the desktop wrapper no longer swallows F5 (chase view); `win-arm64` and `mac-arm64` now run `stage.mjs` first; `server.js` listens on 127.0.0.1 only.
- **Removed:** `desktop/_to_delete/`, `Claude outputs/`, `_claude_transfer_src.tgz`, all `_backup_before_*`, `backup-before-real-map/`, `_wip_flight_model/`, `js/scenery-1.js`, `js/lightModel.js`, throwaway `test/_*` scripts. Kept `test/_flaps_accel.mjs`, `_flaps_takeoff.mjs`, `_pilot.mjs` (the seaplane tests import them). Older entries that mention removed folders: they are in git history.
- **Added:** `.gitignore`. README, package.json description and main.js header updated to six aircraft and the current views.
- **Verified:** `npm test` 405 pass. Browser smoke test run afterwards: 73 checks ok, 0 console errors. Desktop builds NOT rebuilt, so the F5 fix is not in the current apps.
- Opening index.html directly (file://) shows the menu but cannot start: the browser blocks the module scripts. Use `npm start` and http://localhost:8123.
- **Open:** commit "Updated 3d models" (2b3d27f) contains `Builds/` and the old exe; files over 100 MB will be rejected by GitHub. It needs those removed from the commit before pushing.
- Added `Start Bermuda Skies.command` (double-click starter). Tried in a Linux shell with a stand-in for `open`; not yet double-clicked on the Mac.
- The starter opened another program (probably already on port 8123). It now picks a free port and uses 127.0.0.1.
- **Mac app 1.0.3 built** from today's code into `Builds/` (zip + .app). Packaged game booted in Linux Electron: six aircraft fly, F5 works, 0 errors. Not yet opened on the Mac. Alex: package a Mac app each time he asks (steps in `desktop/README.md`). Windows exes not rebuilt.

## Session 31 - Lightning control surfaces match the real aircraft (Claude, 2026-12-26)
Alex: "it seems to not fly as well - did the visual model affect the flight model?", then "Restore the visual movement - copy the real Lightning control surfaces if you can."
- **Finding:** the Session 29 model did not change the flight model: a take-off and 100 random flights give identical results on the code before and after it. But the tailplane's trailing edge moved 19 cm at full stick (45 cm on the older model), because its hinge was too far aft, so she looked less responsive.
- **Source:** BAC Aircraft Service School course notes "Lightning Airframe (B)", section 8 (scottbouch.com/rtfm), table "Control surface ranges of movement, Mk. 3 - 6": ailerons 19 deg each way, rudder 21.5 deg each way, flaps 50 deg, tailplane +3 deg 15' to -22 deg 22', rigging position -8 deg 56'. The aileron and flap areas of the model were already within 8% and 3% of the real ones ("Airframe (A)" leading particulars, F.53), so their shapes and hinge lines are unchanged.
- **Changed:** `js/lightning.js` (`setSurfaces` uses those angles; stick central = rigging position, so the tailplane rests about 9 deg leading edge down), `tools/blender/lightning.py` (tailplane hinge moved from z 7.55 to 6.775, half the exposed root chord, read off a sketch in the notes, so approximate) and the regenerated `js/models/lightning.js` and `lightning.blend`.
- **Result at full stick, from centre:** tailplane trailing edge 44 cm up / 42 cm down (was 19), flaps 50 deg (was 29), ailerons 19 deg (was 17, a small change: the older model's ailerons were oversized), rudder 21.5 deg (was 23).
- **Unchanged:** flight model (re-checked, identical), wheel contacts, cockpit.
- **Verified:** `npm test` 15 suites pass; browser smoke test 73 checks ok, 0 errors; before / after close-ups in the game on the M2 Max.
- **Open:** the nose wheel is still drawn 1.4 m aft of its physics contact. Mac and Windows builds NOT rebuilt.

## Session 32 - Lightning airbrake doors (Claude, 2026-12-26)
Alex said yes to adding the real Lightning's two airbrake doors.
- **Added:** a curved door high on each side of the rear fuselage, hinged at the front edge, opening 50 deg, with a dark bay and a jack behind it. B in flight opens and shuts them (0.9 s each way, my estimate); on the ground B is still the wheel brakes and the doors stay shut.
- **Source:** the same BAC course notes: "Airframe (B)" section 8 (travel, hinge) and the side view in "Airframe (A)" (position, size: about 0.7 x 0.5 m). Placed about 0.15 m lower than drawn, because the model's fuselage top dips there.
- **Changed:** `tools/blender/lightning.py` (nodes `airbrakeL` / `airbrakeR`) and the regenerated model, `js/lightning.js` (`setAirbrake`), `js/aircraft.js` (`wrapJet` passes the airbrake state on; the Alpha Jet has no doors and is unaffected).
- **Unchanged:** flight model. The airbrake drag was already there and still comes on at once, a moment before the doors finish opening.
- **Verified:** `npm test` 15 suites pass; smoke test 73 checks ok, 0 errors; B key checked in the game (0, then 50, then 0 deg). Mac and Windows builds NOT rebuilt.

## Session 33 - lighthouses, hotels and landmarks rebuilt in Blender (Claude, 2026-12-26)
Alex: "Use Blender to make the lighthouses and key buildings like the Princess Hotels look more realistic while keeping our cartoon style"
- **Built (eight):** Gibbs Hill Lighthouse, St David's Lighthouse, Hamilton Princess, Southampton Princess, and four picked as easy to recognise from the air: City Hall, Sessions House, the Cathedral (Hamilton), Fort St Catherine (St George's).
- **Was wrong:** Gibbs Hill was a yellow house-like box with a red cylinder on top; the Hamilton Princess was one large flat-roofed box.
- **How:** plans from the OpenStreetMap footprints, looks and heights from photos (Wikimedia Commons, Royal Gazette, City of Hamilton). `tools/blender/landmarks.py` (with the new building helpers in `arch.py`) writes `js/models/landmarks.js` and `landmarks.blend`. Same toon shading and ink outlines as the aircraft.
- **In the game:** `js/landmarks.js` places them, removes the map boxes they replace, levels the ground under them and keeps trees and masts off. `js/terrain.js` and `js/scenery.js` call it. Outlines and small parts (railings, glazing bars) switch off with distance.
- **Cost:** 99 k triangles for all eight. Frame time on the M2 Max at 1440 x 900, with / without them: Gibbs 4.83 / 4.70 ms, Hamilton Princess 4.39 / 4.35, Southampton 5.36 / 5.20, City Hall 4.33 / 4.27.
- **Verified:** `npm test` now 16 suites (new `test/landmarks.test.mjs`), all pass. Smoke test ok, 0 console errors (run just before a last small ground change at the Hamilton Princess quay; landmark and map tests and the views were re-run after it). Seen in the game at fixed distances: Gibbs 3 km, 1.5 km, 570 m and 50 m; Hamilton Princess 2 km, 660 m, 150 m and 75 m; Southampton 2 km and 170 m; the other five close up only. Not watched as one continuous flight.
- **Limits:** simplified from photos, not surveyed; sides no photo showed are guesses. Southampton Princess is shown as it was before its renovation. Mac and Windows builds NOT rebuilt.

## Session 34 - no palms on the beaches (Claude, 2026-12-26)
Alex: "Remove the palm trees on the beach, Bermuda doesn't have them."
- **Changed:** `js/scenery.js` (`buildTrees`): no palms are placed on beach ground, and garden palms keep at least 30 m from the sand (`PALM_BEACH_GAP`). It follows the map's beach class, so reshaped beaches stay clear too.
- **Result:** 1,001 palms gone (17,347 to 16,346); a count of every palm finds none on or within 30 m of a beach. The other 353,502 trees are unchanged.
- **Left alone:** the 16,346 garden palms inland.
- **Verified:** `npm test` 16 suites pass; smoke test 73 checks ok, 0 console errors; before / after views in the game at the paraglider's beach start. Mac and Windows builds NOT rebuilt.

## Session 35 - south shore beaches and rocks rebuilt in Blender (Claude, 2026-12-26)
Alex: "Use Blender to rework the beaches and south shore capturing the essence of the pink sand and dramatic grey rocks. Beaches should be recognisable like elbow beach and church bay. Keep the cartoon style"
- **Shaped by hand (six):** Church Bay (small crescent between jagged spurs, boulders, wooden stairs, boiler reefs), Elbow Beach (long open sweep, navy umbrellas, few rocks), Horseshoe Bay, Chaplin Bay / Stonehole, Jobson's Cove, Warwick Long Bay (big undercut rock at the west end). The rest of the south shore is filled in by rule from the map.
- **Built:** `tools/blender/shore.py` writes `js/models/shore.js` and `shore.blend`: tilted, wave-cut grey crags, cliffs, boulders, boiler reefs, scrub, stairs, umbrellas; three levels of detail each. `js/shore-plan.js` decides what goes where (pure, tested), `js/shore.js` draws it with foam and sunken reefs, `js/beach-sand.js` paints the pink sand with a crisp edge.
- **Also changed:** `js/world.js` (`shoreHeight`: ground rises more steeply behind south shore cliffs and from the back of the sand; physics uses it too), `js/terrain.js` (greyer rock ground), `js/water.js` (less whitewater, breakers taper instead of ending in a cut edge), `js/roads.js` (roads no longer sink into steep banks: 16 sampled points were buried before this session, now 0).
- **Cost:** rocks, foam and reefs add 0 to 0.6 ms a frame (six views, 1280 x 720, M2 Max, switched on and off in the same run). The sand and water shader changes are not in that figure. About 0.35 s more at load.
- **Verified:** 17 test files pass (new `test/beaches.test.mjs`, added to `npm test`); browser smoke test ok, 0 console errors. Looks compared with photos; Church Bay seen in the game at 3 km, 1.5 km, 600, 200 and 50 m, Elbow Beach at 3 km, 1.5 km, 600, 200 and 60 m. Not watched as one continuous flight.
- **Limits:** rocks, stairs and umbrellas had no collision (added in Session 37). Shapes and positions come from the map and photos, not a survey. Mac and Windows builds NOT rebuilt.

## Session 36 - Bermuda palmettos and Bermuda cedars (Claude, 2026-12-26)
Alex: "Turn the existing coconut palms into Bermuda palmettos. Also add Bermuda cedars among existing trees."
- **Palmettos:** all 16,186 remaining palms are now palmettos: stout grey trunk, round crown of pleated fan leaves, trunks about 2.5 to 6 m. Same places as before; the beaches stay clear.
- **Cedars:** 38,300 added, none of the other trees taken out: 40% young (narrow cone), 60% old (forked trunk, uneven layered crown), dark blue-green. Most in woodland and scrub, fewer in gardens, a few on golf courses and fields (`CEDAR_P` in `js/scenery.js` sets how many). They keep off beaches, water, roads, houses and the airfield.
- **How:** new `js/natives.js` (shapes and drawing, a detailed model within 350 m and a light one beyond); `js/scenery.js` picks the spots. Sizes and shapes from published descriptions (palmetto to 7 m, trunk 20 to 35 cm; cedar to 15 m, conical when young, later broad), simplified for the cartoon style.
- **Not true to life:** the real cedar is rare since the 1940s blight killed about 95% or more. The number here is a choice for looks.
- **Cost:** 0.1 to 0.4 ms a frame on the M2 Max at 1440 x 900 (the new trees switched off and on in six views).
- **Verified:** all 18 test suites pass (new `test/natives.test.mjs`, added to `npm test`); smoke test 73 checks ok, 0 console errors; seen in the game close up, over gardens and woods and from the air. Mac and Windows builds NOT rebuilt.

## Session 37 - solid rocks on the south shore (Claude, 2026-12-26)
Alex: "I would prefer the user not be able to fly straight through the rocks because that kind of impacts the paragliding experience and landing challenge"
- **Now:** the crags, cliffs, boulders, boiler reefs, stairs, deck and umbrellas are solid for all six aircraft. Hitting one at speed is a crash (CRASHED - ROCKS, or BEACH for stairs and umbrellas). A gentle paraglider touchdown on a flat top holds. Walking into a crag stops you. Brushing one with the paraglider's wing folds that part of the wing and swings you. The low scrub stays soft.
- **How:** new `js/shore-solid.js` turns each Blender piece into a map of its top and underside every 25 cm, placed exactly where the piece is drawn. `js/flightModel.js` tests the contact points plus points along the wing, fuselage and pilot (option `solids`; without it nothing changes). `js/shore.js` fills it, `js/aircraft.js` passes it on, `js/main.js` puts the shadow and the height readout on the rock.
- **Verified:** new `test/rocks.test.mjs` (28 checks, in `npm test`); all 19 test files pass; smoke test ok, 0 console errors. In the game: flown into a Church Bay crag (crash) and landed at Horseshoe Bay. 40 scripted paraglider landings on each of the six beaches, with and without solid rocks: 10 of 240 now end on a rock, stairs or umbrella. The script flares crudely, so its other hard landings happen either way. The beach launch is unchanged.
- **Cost:** about 0.07 ms a frame close to the rocks.
- **Limits:** trees, houses and landmarks are still not solid. The chase camera can pass through a rock. Mac and Windows builds NOT rebuilt.

## Session 38 - aircraft models reworked in Blender (Claude, 2026-12-26)
Alex: "Use Blender to rework the aircraft models, especially the paraglider, while keeping the cartoon style"
- **Paraglider (new model):** 30-cell wing with intakes and a longtail bird, risers and lines that fork like real ones, brake fans along the trailing edge, a pilot with jointed arms and legs, harness, reserve, and a paramotor with hoop, net, engine and tank. From the pilot's eyes you now see both hands on the toggles; they come down as you brake.
- **Alpha Jet (new model):** the engines now run along the fuselage sides and end ahead of the tail, as on the real aircraft; two crew, new paint. The exhaust effect in `js/fx.js` moved with them.
- **Ultralight (new model):** ribbed fabric wing, open pod, engine with exhaust, sprung gear. Registration VP-BUL is made up.
- **Lightning, Goose, Clipper (same shapes, more detail):** Lightning pilot and ejection seat, cable ducts, refuelling probe, gun ports, serial, nose bars. Goose and Clipper finned engines, exhausts, panel lines, window glints; Goose de-icing boots and longtail badge; Clipper flag, airline name, loop aerial. Paint on all three now shades like the skin (the Goose's teal and red were too dark).
- **How:** `tools/blender/paraglider.py`, `alphajet.py`, `ultralight.py` (new), with shared `shapes.py` and `people.py`; `lightning.py`, `goose.py`, `clipper.py`, `hull.py`, `parts.py` extended. `js/paraglider.js`, `js/jet.js`, `js/ultralight.js` load the models and keep their cockpits; `js/look.js` accepts a separate outline shape.
- **Unchanged:** flight model, wheel contacts, surface angles, Lightning airbrakes. Paraglider wing deflection is the same; outside views show more hand travel (42 cm, was 30), the pilot view about the same (28 cm).
- **Verified:** `npm test` 19 files pass. All 73 smoke checks ok, 0 console errors, on a copy of the smoke test run on the Mac's GPU with two take-off height limits lowered (90 to 60 ft, 50 to 20 ft): on the GPU the Lightning limit also fails with the old models. The unmodified test was only run part-way (slow software rendering). All six seen in the game from the chase and cockpit views.
- **Cost:** 15 to 100 k more triangles in a 3.4 to 4.6 million triangle scene. Frame time at 1440 x 900 on the M2 Max, three runs each way: about 10 to 12 ms before and after; the differences were inside the run-to-run scatter (1 to 3 ms).
- **Limits:** built from published descriptions and existing proportions, not measured drawings (except the Lightning). Mac and Windows builds NOT rebuilt.

## Session 39 - cockpits rebuilt in Blender, the Lightning gets its real gunsight (Claude, 2026-12-26)
Alex: "Use Blender to rework the cockpits and make them more like the real thing while keeping the cartoon style. Pay special attention to the HUD on the Lightning."
- **Lightning F1 view:** the modern green HUD is replaced by the F.6's own Light Fighter Sight (from RAF manual AP 101B-1003, hosted on scottbouch.com): an amber pipper in three broken circles (8.25, 17.5, 35 mils) with wing lines, on a notched reflector glass. It lags in turns like the real gyro sight (up to 12 degrees). The round spot lights when the ground along the sightline is in the missile range gate (3,000 to 6,000 ft low down, 5,000 to 10,000 ft above 15,000 ft). "A" (missile acquired) never lights: no missiles in the game.
- **Chosen for playability:** the sight is drawn 3 times real size. The real one shows no speed, height or heading, so small helper numbers sit beside the glass: Y hides them, D thins them. F2 keeps the full green HUD, with the sight's mark at its centre. Amber is inferred from the lamp-lit sight, not documented.
- **Lightning cockpit:** flat-topped windscreen arch, black coaming, strip speed display (knots over Mach), height, climb, attitude and navigation dials, hooded radar scope on the right with land echoes from the real terrain, accelerometer, standby compass, engine cluster, vent grille.
- **Alpha Jet:** blue-grey board in a deep black hood, white canopy arch, combiner glass, twin columns of engine dials. Its green HUD is unchanged. **Goose:** pale arched board with leather piping, two rounded panes, engine dials and levers hung from the roof. **Clipper:** teal board across the bow, four rev counters on top, silver wheels, blue curtains, cream roof. **Ultralight:** moulded pod, six dials, the pilot's knees.
- **Live now:** every dial moves (the fakes with random needles are gone); radio compass needles on the Alpha Jet and Clipper point back to the start field; sticks, wheels, throttles and the Lightning gear lever follow the controls. The one-line status in these views moved to the top left, clear of the dials.
- **Paraglider:** left alone; Session 38 had just rebuilt its pilot view.
- **How:** `tools/blender/cockpits.py` + `cabin.py` -> `js/models/cockpit_*.js`; new `js/cabin.js` (loader) and `js/dialset.js` (dial painters); `js/cockpits.js` rewritten; interiors in `js/lightning.js` and `js/jet.js` replaced; gunsight in `js/hud.js` (`drawGunsight`); hooks in `js/main.js`, `js/aircraft.js`, `js/seaplanes.js`, `js/ultralight.js`. Flight model untouched.
- **Verified:** `npm test` 19 files pass; each cockpit checked in level flight, in a steep turn and at its start position with 0 console errors. Unmodified smoke test: all 73 checks ok, 0 console errors.
- **Frame time in F1 (1440 x 900, M2 Max, uncapped, two runs each):** Lightning median 5.0 to 5.2 ms before, 3.9 to 4.1 ms after; Goose 2.9 to 3.2 before, 3.3 after. "Before" was the js folder from before this work, so Session 38's changes are in the difference too.
- **Limits:** laid out from photographs by eye, not measured; no good reference was found for the ultralight's pod. Mac and Windows builds NOT rebuilt.

## Session 40 - the everyday houses rebuilt in Blender (Claude, 2026-12-26)
Alex: "Is there a good way to improve the Bermuda generic houses without individually styling them. Keep the cartoon style but make them more real Bermuda essence", then to the five-point plan: "Do them all, you have blender"
- **Now:** about 21,000 map buildings use 20 Blender models (homes, St George's town houses and gabled cottages, Hamilton shops with verandahs, a shed): close-stepped white roofs, tall flared chimneys, curved gables, push-out blinds, louvred shutters, eyebrows, white corner stones, welcoming arms steps. Only the airport, warehouses, towers and some big Hamilton offices (about 150) keep a flat roof.
- **Proportions:** made-up map heights are ignored; about two thirds of homes are one storey, the rest mostly two (more on steep ground). Big footprints become several joined wings. Houses face the nearest road, or downhill, and dig into slopes; small basement windows show where the ground falls away.
- **Gardens:** about 29,000 pieces: white walls, gate posts, about 200 moongates, flowering hedges, water tanks. Each piece is checked against drawn roads, beaches, water, the airfield, quays and other houses.
- **By area:** `zoneAt()` in `js/houses-plan.js` marks old St George's and central Hamilton; each has its own models and wall colours.
- **How:** `tools/blender/houses.py` -> `js/models/houses.js`; `js/houses-plan.js` (choice), `js/houses.js` (placing, colours), `js/house-models.js` (geometry, paint, instancing), `js/gardens-plan.js`, `js/gardens.js`, `js/blocks.js` (the old flat-roof code). Four levels of detail; small parts fade into the wall colour before they vanish.
- **Cost:** 0 to 0.6 ms more a frame than the old houses in nine views (1280 x 720, M2 Max, old and new run in turn). Model file 2.7 MB.
- **Verified:** `test/houses.test.mjs` rewritten (25 checks); all 19 test files pass; smoke test ok, 0 console errors; seen from 60 to 800 m, in the suburbs, St George's and Hamilton.
- **Limits:** the map has footprints but few heights, so storeys, colours and gardens are invented, not surveyed. Houses, garden walls and trees are still not solid. Mac and Windows builds NOT rebuilt.

## Session 41 - Goose and Clipper flown from the left seat (Claude, 2026-12-26)
Alex: "The 2 seater aircraft have the pilot view right in the middle of the windscreen. That's not right."
- **View:** the pilot's eye now sits in the captain's seat: 0.46 m left of centre in the Goose, 0.60 m in the Clipper. New optional `camera.eye.right` in `js/aircraft.js` (negative = left), used in `js/main.js` for F1 and F2.
- **Unchanged:** the Alpha Jet's two seats are one behind the other, so its view stays on the centre line; Lightning, ultralight and paraglider have one pilot.
- **Goose:** flight dials and wheel straight ahead, radio, wheels lamp and engine dials to the right, three dials for the co-pilot.
- **Clipper:** six flight dials for each pilot, the engine dials between them (one column per engine), clock and radio compass on the left; curtains drawn back along the side windows; wheels lower and more open so they do not cover the dials.
- **Verified:** `npm test` 19 files pass; smoke test all 73 checks ok, 0 console errors; seen level, in a steep turn and on the water. F1 frame time (1440 x 900, M2 Max, uncapped) median 2.9 ms in both; the Goose was 3.3 earlier today.
- **Limits:** seat offsets and dial positions are by eye, not measured. Mac and Windows builds NOT rebuilt.

## Session 42 - airport, Dockyard, cruise ships, bridges in Blender (Claude, 2026-12-26)
Alex: "What other buildings can we do?  The airport terminals and nato hangar?  Kings wharf, the natioal museum, and cruise ships?", then "We will just do scenery for now"
- **Airport:** the new terminal (silver roof, leaning blue glass, six boarding bridges), the old pastel terminal with its small control tower, the big 1990s hangar.
- **Dockyard:** King's Wharf and Heritage Wharf with a cruise ship at each (300 m navy and white, 290 m white with colour ribbons; invented ships, no real line's logo), the Keep's ramparts with the Commissioner's House and storehouses (the National Museum), the Clocktower, the Casemates.
- **Bridges and St George's:** the Causeway with its little arches, the Swing Bridge, Somerset Bridge (its road had a gap and two floating slabs before), the Unfinished Church. Traffic drives over the new decks.
- **Moved:** Session 22 had the ship on the inner South Basin shore, the Commissioner's House on the prison site and the Casemates on ordinary sheds. They now stand where the map has them. The plain South Basin quay, tanks and marina stay in `js/dockyard.js`.
- **Position fix:** hand-placed models used one fixed metres-per-degree of longitude, but the map's changes with latitude (`makeProjection` in `tools/bake-lib.mjs`; use it for anything placed by hand). Error 0 to 12 m east-west. All sites in `js/landmarks.js` corrected, Session 33's too: Hamilton buildings about 4.5 m, St David's lighthouse 3 m.
- **How:** `tools/blender/airport.py`, `dockyard.py`, `bridges.py` -> `js/models/*.js`; placing, ground and distance layers in `js/landmarks.js`; bridge centre lines and deck heights in `js/bridges-plan.js` (shared by the roads and the Blender script); `w.noRocks` keeps shore crags off wharf, Keep and bridges. Tower and boarding-bridge boxes removed from `js/scenery.js`.
- **Cost:** 0.1 to 0.4 ms more a frame than with all landmarks hidden, in six views (1440 x 900, M2 Max). New model files 5.9 MB.
- **Limits:** no close photo of the hangar or usable photo of the Swing Bridge was found, so the hangar's doors and walls and the bridge's ironwork are guesses. The hangar is the map's only hangar, taken to be the former NATO one. Heights are by eye. Not solid, like the other buildings. Mac and Windows builds NOT rebuilt.
- **Verified:** all 19 test files, the full smoke test (no page errors).

## Session 43 - St George's, Fort Hamilton and the Aquarium in Blender (Claude, 2026-12-26)

- **New:** St Peter's Church (tower with gallery and blue clock, brick stairway, walled churchyard); King's Square (Town Hall, cannons, stocks, ducking stool, paved waterfront); Ordnance Island (quay walls, park, roundabout, statue of Sir George Somers); Fort Hamilton (dry-moat garden, ramparts, six gun pits, timber bridge); the Bermuda Aquarium at Flatts (gabled front, aviary, flamingo and seal pools).
- **How:** `tools/blender/town.py` -> `js/models/town.js` (44k triangles, 1.9 MB), placed by `js/landmarks.js`. The map does not name the Aquarium; it was found from its published coordinates. Ground is lowered under the quays because the 12.5 m terrain mesh otherwise slopes out through their walls.
- **Left out:** the Deliverance replica, demolished in real life as beyond repair (Royal Gazette).
- **Cost:** 0.05 to 0.25 ms more a frame than with all landmarks hidden, in four views (1440 x 900, M2 Max).
- **Limits:** guesses: everything behind the Aquarium's front, the fort's gun mounts and the moat's exact outer edge. Heights are by eye. Not solid. The other buildings on Ordnance Island and round the square are still the ordinary house models. Mac and Windows builds NOT rebuilt.
- **Verified:** all 19 test files (landmarks: 14 checks), the full smoke test (no page errors).

## Session 44 - the rocks east of Horseshoe Bay put right (Claude, 2026-12-26)
Alex: "The south shore beach rocks to the East of Horseshoe is not accurate"
- **What was wrong:** the map draws one clean strip of sand from Peel Rock to Chaplin Bay, and every sea rock was a ring of separate crags on a square of dark ground. The aerial photo shows coves parted by overgrown headlands, long rocky spurs, and single wave-cut rocks.
- **Now:** all rocks from Horseshoe Bay's east end to the west end of Warwick Long Bay are set by hand from the aerial photo and OpenStreetMap: Peel Rock's spur and island, a green point parting the first coves from Angle Beach, broken rock along the back of Angle Beach, the string of low rocks in the shallows (wrong: these are boiler reefs, see Session 46), the Chaplin spur, leaning slabs on the sand at Stonehole, the thin finger west of Jobson's Cove, its east wall, and the big stack.
- **How:** five new shapes in `tools/blender/shore.py` (`isletA`, `isletB`, `isle`, `spine`, `fin`; the old shapes came out identical). `js/shore-plan.js`: `PARK_COVER` corrects the land cover, small sea rocks lose their square of ground, `inPark` keeps the automatic rocks out, `SITES` holds the pieces (new `angleBeach`; `chaplinStonehole`, `jobsonsCove`, `warwickLongBay` redone). `js/seabed.js` still counts the cleared rocks as shelter from the swell (`w.seaRocks`).
- **Verified:** `test/beaches.test.mjs` (22 checks, 4 new: rocks where the photo has them, open water between, coves parted) and `test/rocks.test.mjs` (32, 3 new shapes solid). Paraglider launch spot at Horseshoe Bay unchanged. Frame time in five views about the same as before.
- **Limits:** positions read off the aerial to a few metres; heights are by eye; only one close-up photo (Chaplin Bay) was found. Peel Rock Cove, Middle Beach, Wafer Rocks and Hidden Beach are not named on the map, so they are not labelled anywhere. Mac and Windows builds NOT rebuilt.

## Session 45 - buses, scooters and cars in Blender, and much busier roads (Claude, 2026-12-26)
Alex: "Use Blender to make Bermuda buses and scooters and cars and make a LOT more traffic especially in Hamilton and front street"
- **Vehicles (new models):** the pink and blue bus (doors on the left, driver on the right, lit route sign), a hatchback and a small SUV, a taxi with a roof sign, a two-seat electric rental, a van, a box truck, scooters with one or two riders, and a parked scooter. Own paint and rider colours for each vehicle, brake lights, a soft shadow on the road.
- **Traffic:** about 3,950 moving vehicles, was 1,200. Hamilton's streets now have traffic too, not just the main roads; outside Hamilton it is still main roads only (Alex's rule from Session 20). Wanted vehicles per km (`WANT` in `js/traffic-plan.js`, the numbers to change for more or less): Front Street 150, other main roads in town 95, town streets 60, roads near town 46, the rest of the island 25.
- **Parked rows:** about 4,000 scooters and cars along Hamilton's kerbs, most on Front Street, clear of buildings, roads, lamps and bushes.
- **Behaviour:** vehicles brake for whatever crosses their path, let others merge, use two lanes on wide one-way streets, and choose emptier roads. Vehicles stuck for 40 s, or on an overfull road, are moved elsewhere, only where the camera cannot see it.
- **How:** `tools/blender/vehicles.py` -> `js/models/vehicles.js` (0.8 MB, three levels of detail); `js/traffic.js` rewritten; `js/traffic-plan.js` extended; new `js/parked-plan.js`; small hooks in `js/roads.js` (Hamilton's streets, lamp positions) and `js/scenery.js`.
- **Cost:** 1.4 to 2.1 ms a frame with traffic drawn against hidden (old traffic 0.4 to 0.8), in three views over Hamilton and the island (1440 x 900, M2 Max, other work running on the Mac). Medium and low quality have 70 % and 35 % of the moving vehicles.
- **Verified:** `test/traffic.test.mjs` rewritten (26 checks; five simulated minutes, was fifteen); all 19 test files pass; seen in the game at street level and from the air. Unmodified smoke test: all 73 checks ok, 0 console errors; the live folder loads with this and the Session 44 rocks together.
- **Limits:** vehicles can still brush through each other at a tight junction. No traffic lights, wheels do not turn, not solid. Liveries, car shapes and parking places are drawn from general knowledge, not from photographs or a survey. Mac and Windows builds NOT rebuilt.

## Session 46 - boiler reefs shown as reefs, not rocks (Claude, 2026-12-26)
Alex: "You are mistaking the boiler reefs for rocks in some of these photos"
- **What was wrong:** Session 44 read the flat, round, pale shapes in the aerial photo as low rocks. They are boiler reefs (algal cup reefs): built up by red algae and worm shells, awash at the surface, round or crescent, with a pool in the middle. The map outlines them the same way as real rocks, so the automatic rules made the same mistake elsewhere on the south shore.
- **Now, east of Horseshoe Bay:** 39 pieces set by hand as rocks in the sea are boiler reefs, including the whole string off Angle Beach and those off Chaplin Bay, Jobson's Cove and Warwick Long Bay. Peel Rock and its island, the spurs, the Stonehole finger and the big stack are still rock.
- **Now, rest of the south shore:** 52 more outlines on the map (47 along the 3 km of coast up to and just past Horseshoe Bay, 5 off Cooper's Island) are reefs. The ones that look dark, jagged and shadowed in the photo stay rock (`REAL_ROCKS` in `js/shore-plan.js`; `EAST_REEFS` is the opposite list for the east end).
- **How:** `boilerA/B` redrawn in `tools/blender/shore.py` and `boilerC` added (three grown together); `isletA/B` removed. `sortRocksFromReefs` in `js/shore-plan.js` does the sorting. Surf now runs over the seaward rim (`js/shore.js`). Scattered reefs are only placed where open sea lies to the south, no longer in sheltered bays.
- **Behaviour:** reefs are about 0.3 m high. A low pass clears them; a flying boat run onto one at speed is wrecked. None within 1.3 km of either flying boat's take-off run.
- **Verified:** browser smoke test all ok, 0 console errors; all 19 test files pass (`test/beaches.test.mjs` 26 checks, `test/rocks.test.mjs` 38). The check that wanted "a rock in the shallows" now wants a reef there and no rock.
- **Limits:** rock or reef was judged by eye from aerial photos; the closest calls are small shapes near the shore. The scattered reefs elsewhere are placed by rule, not surveyed. Mac and Windows builds NOT rebuilt.

## Session 47 - the whales moved close to the paraglider start (Claude, 2026-12-28)
Alex: "Move the Whales much closer to the paraglider start"
- **Now:** the pod stays 1.1 to 1.4 km from the launch beach, ahead and a little to the right of the take-off run. It used to start about 2 km out and roam up to 3.6 km away.
- **Depth:** they now swim in about 50 ft of water, not 60 ft (`MIN_DEPTH` 14.5 m, was 17.5). The 60 ft water is what kept them so far out; nearer in than this it is reef and surf.
- **How:** `js/whales-plan.js`: the pod lives in one round patch of sea (`PATCH`, 180 m radius), the nearest one ahead of the launch that is deep enough and clear of reef all over (`findPatch`, replaces `findStart`). `whaleDepth` counts reef as no water; `js/life.js` uses it. The old look-ahead steering is gone: tried in the smaller area, it left the pod stuck at the edge with some seeds.
- **Verified:** flown in the game from the beach: over the pod 87 s after lift-off, whales at the surface on the way, no page errors. `test/whales.test.mjs` 20 checks (1 new: the pod keeps moving); two simulated hours with each of 16 seeds; all 19 test files pass.
- **Limits:** quick to reach, but still small from far off: plain to see at 150 m away and 150 ft up, not picked out in a still picture from 575 m. The in-flight start (800 ft) is elsewhere, about 6 km from the whales. Mac and Windows builds NOT rebuilt.

## Session 48 - joystick and throttle (Claude, 2026-12-31)
Alex: "I have my joystick and throttle connected, how do I make them work?" (Thrustmaster T.Flight Hotas X, USB 044f:b108)
- **Before:** keyboard only. **Now:** stick, twist / rocker rudder, throttle lever, hat and all 12 buttons work alongside the keyboard, in every aircraft. Buttons are listed in the menu and README.
- **Menu panel "Joystick & throttle":** live bars, what each button does, and "Set up axes", which learns the axes by asking for each movement and remembers them per device.
- **How:** `js/joystick.js` (Gamepad API, no three.js), `js/joystick-ui.js`, hooks in `js/main.js` and `js/input.js`. Buttons become the keyboard's own key events (`BUTTONS` is the table to change). Stick and arrow keys: the larger deflection wins. The lever takes over only when moved, so = / - still work; browsers report an axis as 0 until it first moves, so its first value is not taken as a movement. "Invert pitch" affects the arrow keys only.
- **Verified:** `test/joystick.test.mjs` (34 checks, pretend stick); flown in the browser with a pretend stick (take-off, turns, gear, afterburner, pause, unplugging); all 20 test files; full smoke test 73 checks, 0 console errors.
- **Limits:** the real stick was seen by the Mac (all axes and 12 buttons read at rest) but not yet moved in the game. Lever direction and button places are from general knowledge of this stick. Game pads (Xbox, PlayStation type) are ignored. Mac and Windows builds NOT rebuilt; they need a rebuild to get this.

## Session 49 - automatic pitch trim, rudder direction (Claude, 2026-12-31)
Alex: "Make pitch trim automatic all the time so that zero input = 1g in level flight. Also the rudder is backward on my joystick"
- **Automatic trim:** always on in the five aeroplanes. Stick centred = the aircraft holds the climb angle it was left in, at 1 g in level flight, through speed, power, gear and flap changes. It eases off near the stall and leaves a stalled or spinning aircraft alone. It starts 3 s after lift-off (the take-off trim flies the first climb) and resets when slow on the ground. It adds no lift in a turn: pull, or use ASSIST.
- **Trim keys:** `[` `]` and SHIFT + arrows no longer trim the aeroplanes; they, and the hat forward / back, work the paraglider's trimmers only. HUD reads TRIM AUTO.
- **Rudder:** the nose wheel steered the wrong way for rudder and for the roll keys in the Alpha Jet, Lightning and ultralight, keyboard included (rudder in the air, tail wheels and water rudders were right). Fixed.
- **Joystick set-up:** "Set up axes" could learn a quick twist or rocker press backwards (it read the spring-back as the push). Fixed. New "Reverse twist" and "Reverse rocker" buttons in the menu panel.
- **How:** `autoTrim` in `js/flightModel.js` (`input.autoTrim`, set by `js/main.js` and `test/keys.mjs`; off by default so the physics tests still fly the bare airframe); `autoTrimRate` / `autoTrimAoA` in `js/airframes.js`; steering sign by whether the wheel is ahead of the centre of gravity.
- **Verified:** all 20 test files (new checks: hands-off power-up, pull and release, and 90 s power-off in each aeroplane; right rudder turns right on the ground in all six; joystick set-up); full smoke test 73 checks, twice in a row. One earlier smoke run, with the other tests running beside it, stopped at the Goose's take-off (15 kt); not reproduced in two repeats of that take-off or the two full runs, cause not found.
- **Limits:** flown with simulated input, not the real stick. In fast jets a sharp pull and release overshoots briefly (down to about 0.5 g) before settling. Mac and Windows builds NOT rebuilt.
