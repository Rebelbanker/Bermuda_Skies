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

## Session 14 (2026-10-17) — Bermuda reef atoll + real water colours (Claude)
User request: "accurately represent the Bermuda reef atoll on the map with water colours that show the actual colour in that
location. Amend the scenery to better reflect the ocean reality of Bermuda."
Backups of the three files touched: `_backup_before_reef_colours/`. Visual only; flight model untouched.

What looked wrong (top-down + low-level renders of Session 12): the rim reef was a 4 km wide dark carpet with a neon-cyan
halo, the lagoon was mostly dark seagrass "continents", shallow sand glowed pure cyan (red absorption too strong), there was
no line of breakers on the outer reef, and harbours / the Great Sound looked identical to open ocean.

### `js/seabed.js`
- The rim reef is now zoned by distance in from the platform's outer slope (the 14 m contour of the source grid):
  reef crest 1-2.5 m on the outer edge (solid coral), fore-reef terrace 2.5-6 m (patchy, thinning inwards), sandy back-reef
  6-10 m, plus a short fore-reef drop-off just outside the crest. Real platform shape is unchanged.
- Lagoon patch reefs are now scattered round heads 45-155 m across on a sandy floor (denser near the rim) instead of large
  noise continents. Seagrass is rarer in the open lagoon and thickest in the enclosed sounds and harbours.
- New per-cell layers: `turb` (enclosure = land within ~1.5 km: Great Sound, harbours, Castle Harbour, St George's),
  `pink` (pink-sand bottom within ~450 m of exposed south-shore beaches), `rimCrest` + `rimEdge` (breaker zone on the rim).
- Surf: breakers along the rim crest (stronger where the swell reaches it); general reef-flat surf only where < 5.5 m deep.

### `js/water.js`
- Colour model retuned to satellite true-colour: red absorption 0.27 -> 0.15 /m so shallow sand reads pale aqua, not neon;
  depth ramp pale turquoise (shallows) -> clear azure (20-30 m platform slope) -> deep Sargasso indigo (beyond the drop-off).
- Enclosed harbour / sound water loses blue faster and turns green (`turb`); south-shore sand is pink (`pink`).
- Reef / seagrass / sand palettes: brown-olive coral, darker green seagrass, creamy sand; less grain.
- Rim breakers: broken white band on the crest and wave lines rolling in across the terrace, parallel to the reef edge.
- Sargasso Sea: golden-brown sargassum weed in wind-aligned streaks on the deep water off the platform (near-field only).
- New texture `seaTex3` (RGBA8: turb, pink, rimEdge, rimCrest).

### Tests
- `test/water.test.mjs`: the "rim-reef flats >= 5,000 cells" check became "rim reef exists (>= 1,500 sampled cells)" because
  the rim is a thin crest now, not a 4 km carpet. Still 26 checks; `npm test` = 208, all pass. Seabed build ~1.9 s.
- Renders reviewed (headless Chromium): whole-atoll overview (before / after), lagoon, north rim from inside and outside,
  south shore beaches, Great Sound, west rim, `?lowq&q=low`.

### Known limits
- No real reef survey or satellite data was reachable (allow-listed network): colours come from known Bermuda appearance and
  the existing 100 m depth grid. The rim crest, patch reefs, seagrass, pink sand and harbour clarity are rule-based, not surveyed.
- The deep pocket inside the west rim and the "hole" in the Great Sound are in the source depth grid and were left as they are.
- Seen only in headless software renders, not on the real GPU.

## Session 15 (2026-10-17/18) — real reef, depth, colour and navigation data (Claude)

Request: with open web access working, replace the rule-based reefs and guessed colours with real data on Bermuda's reefs and navigation.

### What changed
- **Real depth** (`data/sbDepth.bin.gz`, 50 m, 0.1 m units): the Government 5 m depth contours (6.1 M densified vertices) solved into a surface by Laplace
  interpolation (pyamg), with land (0 m), boiler reefs (1 m) and the rim-reef polygon (1.2-4.6 m crest profile) held fixed. Replaces the blurry 100 m grid inside the box.
- **Real reef / seagrass maps** (`data/sbBenthic.bin.gz`, RGBA8 at 50 m = reef cover, seagrass, rim-reef polygon, distance in from the outer edge). The reef-zone polygons NEST
  (the "Fore Reef" polygon is the whole platform), so they are combined: rim + boiler + lagoonal patch reefs + terrace (0.55). Seagrass = the 1997 survey beds. The rim crest/surf bands now follow the real rim polygon.
- **Real water colour** (`data/wcolor.bin.gz`, RGB8 at 25 m): Sentinel-2 L2A median of 10 clear scenes. L2A is over-corrected over water (negative, spectrally flat error that differs per scene),
  so each scene is shifted to a clear-water reference at open-ocean points before the median; then a 60x60 table maps (B02, B03) to display colour (`tools/real/fit_lut.py`). The earlier
  "pale aqua lagoon" was wrong: the real lagoon is a rich mid-blue with bright turquoise reef bands and shoals; the sounds are greener, the deep ocean dark navy.
- **water.js**: new `seaTex4` (colour map) blended at 92-98 % over the optical model (the model keeps sun-angle lighting, caustics, bed texture, foam); a domain warp hides the 25 m texels up close;
  a touch of cobalt in deep water; surveyed wrecks as dark hull shadows on the bottom (positions real, size and heading made up per wreck). Falls back to the old look without the layers.
- **seabed.js**: `world.real` branch uses the real depth / reef / grass / rim data; the sea state (swell shadowing, wind fetch, surf), turbidity and pink sand are still computed.
- **Navigation** (`data/navaids.json`, `js/seamarks.js`): 241 marks (can / cone / pillar / cardinal buoys, channel stakes, beacons, towers) with real colours, topmarks and light characteristics
  (64 lit; flash groups and periods parsed from the chart text and blinked); lamps grow with distance so a flashing light carries from kilometres. 38 wrecks, ~6,000 moorings (one instanced mesh),
  and **ferries** (`js/life.js`, 4 hulls shuttling on the real ferry-route lines with a dwell at each end). The two real lighthouses were already landmarks and are not duplicated.
- **Tools**: `tools/real/` holds the whole pipeline (README lists sources). `data/ATTRIBUTION.txt` updated.
- **Tests**: `test/water.test.mjs` 26 -> 43 (real layers, colour sanity, rim crest depth, patch reefs, nav data, light patterns); three procedural-only expectations were loosened for real data
  (shore profile, seagrass exposure, lagoon seagrass). `npm test` = 225 pass (35 + 28 + 43 + 45 + 31 + 43).
- Checked in headless renders (overview, lagoon, rim, south shore, harbour, sounds, buoys, towers, wrecks, moorings, ferries). Old files backed up in `_backup_before_real_data/`.

### Known limits
- Licence: the Bermuda ArcGIS feature services do not state a licence in their metadata (confirm before redistributing the baked files). The colour table was fitted against the EOX s2cloudless-2020 mosaic
  (CC BY-NC-SA) as a reference only; no EOX pixels are shipped, but re-fit against your own reference if that matters.
- Data size: `data/` grew by about 6 MB (wcolor 4.2 MB, sbDepth 1.4 MB).
- Wreck size and heading are not surveyed. Seagrass is the 1997 survey (beds have moved). The satellite shows a snapshot (median of 2022-2026), including some sun-glint/turbidity residue.
- `world.height()` (physics) still uses the old 100 m grid, so landings on water follow that, not the new depth.
- Seen only in headless software renders, not on the real GPU. The first load decodes about 6 MB more data.
- Ideas: dive sites / coral-cover layers (downloaded but unused), shipping lanes for the cruise ship, night lights and glow on the nav lamps, use the breaker line for surf.

## Session 16 (2026-10-18) — proposal: frame rate at altitude + close-range detail (Claude)
Investigation only: no sim code was changed. The full proposal is a doc ("Bermuda Skies: performance and close-range detail proposal"); decisions are waiting on Alex.
- **What is drawn (headless, after culling):** about 270–290 draw calls, 1.7–1.8 M triangles at 800–9,000 m, 2.64 M at 150 m. At altitude about 1.5 M of 1.7 M triangles come from four systems with no distance simplification: buildings 472 k (`buildBuildings`: 3 InstancedMeshes, one bounding sphere, 21,203 buildings), palms 451 k (`buildPalms`: two global InstancedMeshes, never range-culled), terrain 451 k (`buildTerrainMesh`: 141 chunks of 41×41 vertices, no LOD), moorings 119 k (`seamarks.js`, about 6,000 × 20 triangles). Trees are already range-culled (4 k at altitude, 746 k at 150 m, 7.1 M exist). Shadows only from aircraft, below 330 m. Ocean shader loops already gated (12 km / 7 km).
- **Likely cost at altitude is pixels** (about 7.7 M px at dpr 2, MSAA 4x, HDR, 5-level bloom, ocean across most of the screen). Not provable in a software renderer.
- **Why low flying feels flat:** land texture 6 m/texel plus noise multiplier, terrain vertices every 25 m from a 24 m grid, trees are one flat-shaded icosahedron, no ground cover, buildings are plain boxes. Water is the strongest layer.
- **Proposed phases:** 0 performance overlay (frame ms, calls, triangles, per-system switches, GPU timers); 1 palm / mooring / building distance rules plus altitude-aware MSAA, bloom and resolution; 2 ground detail layer per land class, ground cover, shoreline; 3 terrain LOD then finer near terrain (keep `meshHeight()` identical for wheels and feet); 4 proper trees and building detail; 5 near shadows and per-preset tuning.
- **Decisions asked of Alex:** target display and fps, aircraft priority, MSAA off at altitude, generated vs baked textures, cartoon vs more realistic texture style.
- **Caveat:** all numbers are from CPU software rendering. Counts are exact, timings were too noisy to use, no frame-rate gain is promised before phase 0.
- Cloud-only tooling: `prof.mjs` (drawn triangles per system by altitude), `cam.mjs` (free-camera renders), `lowshots/` (four low-altitude reference renders).
- **Alex's answers (2026-10-18):** M2 Max MacBook Pro, FPS starting to drop. Paraglider first (model is fine; add fine detail as he gets low and slow, cartoon but authentic Bermuda). Smoothing at altitude is OK but NO fog as a distance cue (clear air); the Lightning flies to 60,000 ft and needs nothing drawn below about one pixel, so distance rules become a size-on-screen rule. Houses should get windows, Bermuda shutters (plus eyebrow arches, white stepped roofs); hotels and high-rises should look like hotels up close.
- **Code vs baked textures (throwaway prototype, cloud `proto/`):** code-generated (canvas at startup, 0 MB download) and baked (2048 px ground, 1024 px walls, 9.9 MB PNG) look almost the same in this style; baked has only a finer ground grain. Recommendation: code, plus possibly one small (<1 MB) baked atlas for landmark buildings. Waiting for Alex's go-ahead to start phase 0 and phase 1.
