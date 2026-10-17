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
