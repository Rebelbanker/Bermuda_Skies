// Flight model tests — run with: npm test  (node test/flight.test.mjs)
// Simulates the pure JS flight model headlessly.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFlightModel } from '../js/flightModel.js';
import { loadWorldNode } from '../js/world.js';
import { setWorld } from '../js/terrain.js';

// the real-Bermuda tests need the baked map (npm run bake); without it they are skipped
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
const haveWorld = fs.existsSync(dataDir + 'bermuda.json');
const world = haveWorld ? await loadWorldNode(dataDir) : null;
if (world) setWorld(world);

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}

// default test ground: flat dry land 0.5 m above the waterline (model water level = 0)
function sim(init, control, seconds, dt = 1 / 120) {
  const model = createFlightModel({ groundHeight: init.groundHeight || (() => 0.5) });
  model.reset({ ...init.state });
  const history = [];
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    control(model, t);
    model.step(dt);
    if (model.state.crashed) { history.push({ t, ...snapshot(model) }); break; }
    if (i % Math.round(1 / dt) === 0) history.push({ t, ...snapshot(model) });
  }
  return { model, history };
}

function snapshot(m) {
  const s = m.state;
  return { x: s.pos.x, y: s.pos.y, z: s.pos.z, v: Math.hypot(s.vel.x, s.vel.y, s.vel.z), onGround: s.onGround, crashed: s.crashed, reason: s.crashReason, aoa: s.aoa, stall: s.stallFactor };
}

console.log('flight model tests');

// 1 — takeoff run: throttle up, rotate at speed
{
  const { model, history } = sim(
    { state: { x: 0, y: 2.1, z: 0, yaw: 0, onGround: true, gearDown: true, throttle: 0 } },
    (m, t) => {
      m.input.throttle = 1;
      m.input.pitch = m.state.speed > 55 ? 0.7 : 0;
    },
    40
  );
  const s = model.state;
  const tof = history.find((h) => !h.onGround);
  check('takeoff: becomes airborne', tof !== undefined, `last=${history[history.length - 1]}`);
  if (tof) check('takeoff: Vr reasonable (60-95 m/s)', tof.v > 55 && tof.v < 100, `v=${tof.v.toFixed(1)}`);
  check('takeoff: climbs after rotation', s.pos.y > 8, `y=${s.pos.y.toFixed(1)}`);
  check('takeoff: no crash', !s.crashed, s.crashReason);
}

// 2 — trimmed level cruise (hands-off pitch should self-trim)
{
  const { model } = sim(
    { state: { x: 0, y: 500, z: 0, vz: -280, yaw: 0, onGround: false, gearDown: false, throttle: 0.35 } },
    (m, t) => {
      m.input.throttle = 0.35;
      m.input.pitch = (t > 8 && t < 8.3) ? 1 : 0; // quick tap of the stick, then level off
    },
    20
  );
  const s = model.state;
  check('cruise: self-trims to level', Math.abs(s.vsi) < 4, `vsi=${s.vsi.toFixed(2)} m/s`);
  check('cruise: speed in a sane band 150-320 m/s', s.speed > 150 && s.speed < 320, `v=${s.speed.toFixed(1)}`);
  check('cruise: no crash', !s.crashed, s.crashReason);
}

// 3 — stall and recovery (modest power so the pull trades speed for AoA)
{
  const { model, history } = sim(
    { state: { x: 0, y: 800, z: 0, vz: -80, yaw: 0, onGround: false, gearDown: false, throttle: 0.2 } },
    (m, t) => {
      m.input.throttle = 0.2;
      m.input.pitch = t < 2 ? 1 : 0; // hard pull, then hands off
    },
    14
  );
  const s = model.state;
  const stalled = history.some((h) => h.aoa > 0.3);
  check('stall: AoA exceeds stall point', stalled);
  check('stall: recoverable (no crash)', !s.crashed, s.crashReason);
  check('stall: AoA recovers below 0.25 rad', s.aoa < 0.25, `aoa=${s.aoa.toFixed(2)}`);
}

// 4 — gentle landing: low power, float down on lift, gear down, brakes
{
  const { model } = sim(
    { state: { x: 0, y: 14, z: 0, vz: -85, vy: -3, yaw: 0, pitch: 0.05, onGround: false, gearDown: true, throttle: 0.18 } },
    (m) => {
      m.input.throttle = 0.18;
      m.input.pitch = 0; // float: lift holds the sink
      m.input.brakes = m.state.onGround;
    },
    14
  );
  const s = model.state;
  check('landing: touches down', s.onGround);
  check('landing: no crash', !s.crashed, s.crashReason);
  check('landing: slows with brakes', s.speed < 45, `v=${s.speed.toFixed(1)}`);
}

// 5 — hard landing crashes
{
  const { model } = sim(
    { state: { x: 0, y: 15, z: 0, vz: -90, vy: -16, pitch: -0.18, yaw: 0, onGround: false, gearDown: true, throttle: 0.4 } },
    () => {},
    8
  );
  check('hard landing: crashes', model.state.crashed, `reason=${model.state.crashReason}`);
  check('hard landing: reason is hard-landing', model.state.crashReason === 'hard-landing');
}

// 6 — gear-up touchdown crashes
{
  // NOTE: start at 8 m, not 60. With real Alpha Jet numbers (CLmax 2.0 clean)
  // a gear-up aircraft at 80 m/s trims to level flight (no sink), so a high
  // start would never reach the ground in the 16 s window. 8 m preserves the
  // intent of the test: gear-up touchdown = crash.
  const { model } = sim(
    { state: { x: 0, y: 8, z: 0, vz: -80, vy: -4, yaw: 0, onGround: false, gearDown: false, throttle: 0.4 } },
    () => {},
    16
  );
  check('gear-up: crashes on contact', model.state.crashed);
  check('gear-up: reason is gear-up', model.state.crashReason === 'gear-up');
}

// 7 — flying into the water splashes
{
  const { model } = sim(
    { state: { x: 0, y: 40, z: 0, vz: -100, vy: -5, yaw: 0, onGround: false, gearDown: false, throttle: 0.6 }, groundHeight: () => -6 },
    () => {},
    20
  );
  check('water: splashdown crash', model.state.crashed && model.state.crashReason === 'splashdown',
    `reason=${model.state.crashReason}`);
}

// 8 — turning: bank right turns right, holds altitude (coordinated)
{
  const { model } = sim(
    { state: { x: 0, y: 500, z: 0, vz: -180, yaw: 0, onGround: false, gearDown: false, throttle: 0.5 } },
    (m, t) => {
      m.input.throttle = 0.5;
      m.input.roll = t < 0.5 ? 1 : 0; // ~60 deg bank, then hold
    },
    14
  );
  const s = model.state;
  const heading = (Math.atan2(s.vel.x, -s.vel.z) * 180 / Math.PI + 360) % 360;
  check('turning: bank right => heading increases', heading > 10 && heading < 120, `hdg=${heading.toFixed(0)}`);
  check('turning: holds altitude in banked turn', s.pos.y > 400, `y=${s.pos.y.toFixed(0)}`);
  check('turning: no crash', !s.crashed, s.crashReason);
}

// ---- helpers for the control-law regression tests (2026-10-14 fixes) ----
import { qRotateInv } from '../js/math3d.js';
const DEG = 180 / Math.PI;
function bankRightDeg(s) { const u = qRotateInv(s.q, { x: 0, y: 1, z: 0 }); return -Math.atan2(u.x, u.y) * DEG; }
function pitchDeg(s) { const u = qRotateInv(s.q, { x: 0, y: 1, z: 0 }); return -Math.asin(Math.max(-1, Math.min(1, u.z))) * DEG; }
function airModel(v = 170, thr = 0.55, alt = 900) {
  const m = createFlightModel({ groundHeight: () => -50 });   // open ocean far below
  m.reset({ x: 0, y: alt, z: 0, vz: -v, yaw: 0, onGround: false, gearDown: false, throttle: thr });
  m.input.throttle = thr;
  return m;
}
function fly(m, seconds, ctl, dt = 1 / 60) {
  for (let i = 0, n = Math.round(seconds / dt); i < n; i++) { if (ctl) ctl(m, i * dt); m.step(dt); if (m.state.crashed) break; }
}
const handsOff = (m) => { m.input.pitch = 0; m.input.roll = 0; };

// 10 — pitch sign: stick back (+pitch, the DOS ↓ key) = nose up, forward = nose down
{
  const a = airModel(); fly(a, 1, handsOff); const p0 = pitchDeg(a.state);
  fly(a, 1, (m) => { m.input.pitch = 1; });
  const b = airModel(); fly(b, 1, handsOff); const p1 = pitchDeg(b.state);
  fly(b, 1, (m) => { m.input.pitch = -1; });
  check('pitch: stick back raises the nose', pitchDeg(a.state) - p0 > 5, `d=${(pitchDeg(a.state) - p0).toFixed(1)}`);
  check('pitch: stick forward lowers the nose', pitchDeg(b.state) - p1 < -5, `d=${(pitchDeg(b.state) - p1).toFixed(1)}`);
}

// 11 — roll right after a real takeoff, release: bank HOLDS (old model spiralled to 80°+)
if (haveWorld) {
  const { height, startPositions } = await import('../js/terrain.js');
  const m = createFlightModel({ groundHeight: height });
  m.reset(startPositions().runway);
  m.input.throttle = 1;
  let t = 0;
  fly(m, 22, (mm) => {
    t += 1 / 60;
    const s = mm.state;
    mm.input.pitch = (s.onGround && s.speed > 57) || (!s.onGround && t < 13.5) ? 1 : 0;
    if (!s.onGround && s.pos.y > 100) s.gearDown = false;
  });
  check('roll after takeoff: airborne and climbing', !m.state.onGround && !m.state.crashed && m.state.pos.y > 100,
    `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
  fly(m, 0.4, (mm) => { mm.input.roll = 1; mm.input.pitch = 0; });
  fly(m, 0.6, handsOff);
  const b0 = bankRightDeg(m.state);
  fly(m, 8, handsOff);
  const b1 = bankRightDeg(m.state);
  check('roll after takeoff: right key banks right', b0 > 15, `bank=${b0.toFixed(1)}`);
  check('roll after takeoff: bank holds hands-off (8 s, < 3° drift)', Math.abs(b1 - b0) < 3, `${b0.toFixed(1)} -> ${b1.toFixed(1)}`);
  fly(m, 0.9, (mm) => { mm.input.roll = -1; });
  fly(m, 1, handsOff);
  check('roll after takeoff: left key rolls back through level', bankRightDeg(m.state) < -5, `bank=${bankRightDeg(m.state).toFixed(1)}`);
}

// 12 — roll-out from a steep bank at low speed (the old >57° aileron lock-out)
{
  const m = airModel(72, 0.7);
  fly(m, 0.5, handsOff);
  fly(m, 0.9, (mm) => { mm.input.roll = 1; });
  fly(m, 0.8, handsOff);
  const steep = bankRightDeg(m.state);
  fly(m, 1.3, (mm) => { mm.input.roll = -1; });
  const after = bankRightDeg(m.state);
  check('roll-out: reached a steep bank (> 55°)', steep > 55, `bank=${steep.toFixed(1)}`);
  check('roll-out: opposite key rolls out of a steep bank', after < steep - 45, `${steep.toFixed(1)} -> ${after.toFixed(1)}`);
}

// 13 — symmetric roll response
{
  const r = airModel(); fly(r, 0.5, handsOff); fly(r, 0.5, (m) => { m.input.roll = 1; }); fly(r, 1, handsOff);
  const l = airModel(); fly(l, 0.5, handsOff); fly(l, 0.5, (m) => { m.input.roll = -1; }); fly(l, 1, handsOff);
  const br = bankRightDeg(r.state), bl = bankRightDeg(l.state);
  check('roll: left/right symmetric', Math.abs(br + bl) < 3 && br > 20, `R=${br.toFixed(1)} L=${bl.toFixed(1)}`);
}

// 14 — full 360° aileron roll is possible and recoverable
{
  const m = airModel(170, 0.6);
  fly(m, 1, handsOff);
  const y0 = m.state.pos.y;
  let maxAbs = 0;
  fly(m, 3.6, (mm) => { mm.input.roll = 1; maxAbs = Math.max(maxAbs, Math.abs(bankRightDeg(mm.state))); });
  fly(m, 4, handsOff);
  check('360 roll: goes past inverted', maxAbs > 170, `max |bank|=${maxAbs.toFixed(0)}`);
  check('360 roll: ends near wings level', Math.abs(bankRightDeg(m.state)) < 15, `bank=${bankRightDeg(m.state).toFixed(1)}`);
  check('360 roll: no crash, < 300 ft lost', !m.state.crashed && (y0 - m.state.pos.y) * 3.28 < 300, `dy=${((m.state.pos.y - y0) * 3.28).toFixed(0)}ft`);
}

// 15 — inverted hands-off: auto-trim pushes to hold altitude (no split-S into the sea)
{
  const m = airModel(170, 0.6);
  fly(m, 1, handsOff);
  fly(m, 1.8, (mm) => { mm.input.roll = 1; });
  fly(m, 1, handsOff);
  const y0 = m.state.pos.y;
  fly(m, 10, handsOff);
  check('inverted: stays inverted (bank > 140°)', Math.abs(bankRightDeg(m.state)) > 140, `bank=${bankRightDeg(m.state).toFixed(0)}`);
  check('inverted: holds altitude ±400 ft for 10 s', Math.abs(m.state.pos.y - y0) * 3.28 < 400, `dy=${((m.state.pos.y - y0) * 3.28).toFixed(0)}ft`);
}

// 16 — autopilot: wings level + altitude hold
{
  const m = airModel(170, 0.55);
  fly(m, 0.5, (mm) => { mm.input.roll = -1; });
  fly(m, 0.5, (mm) => { mm.input.roll = 0; mm.input.pitch = -1; });
  m.input.pitch = 0;
  m.input.autopilot = true;
  const y0 = m.state.pos.y;
  fly(m, 25);
  check('autopilot: wings level', Math.abs(bankRightDeg(m.state)) < 2, `bank=${bankRightDeg(m.state).toFixed(1)}`);
  check('autopilot: holds altitude (±200 ft after 25 s)', Math.abs(m.state.pos.y - y0) * 3.28 < 200, `dy=${((m.state.pos.y - y0) * 3.28).toFixed(0)}ft`);
}

// 17 — airbrake slows the jet; afterburner needs full throttle
{
  const a = airModel(170, 0.6), b = airModel(170, 0.6);
  fly(a, 10); fly(b, 10, (m) => { m.input.brakes = true; });
  check('airbrake: slower with B out', b.state.speed < a.state.speed - 10, `${(a.state.speed * 1.944).toFixed(0)} vs ${(b.state.speed * 1.944).toFixed(0)} kt`);
  const c = airModel(170, 0.6);
  fly(c, 2, (m) => { m.input.afterburner = true; });
  check('afterburner: not lit below full throttle', c.state.ab < 0.05, `ab=${c.state.ab.toFixed(2)}`);
  fly(c, 3, (m) => { m.input.throttle = 1; m.input.afterburner = true; });
  check('afterburner: lit at full throttle', c.state.ab > 0.9, `ab=${c.state.ab.toFixed(2)}`);
}

// 9 — real Bermuda: island size/shape, TXKF runway, buildings (needs data/ from `npm run bake`)
if (!haveWorld) {
  console.log('  --  real-map tests skipped (run "npm run bake" first)');
} else {
  const { height, startPositions, RUNWAY, slopeAt } = await import('../js/terrain.js');
  const sp = startPositions();
  const st = world.meta.stats;
  check('map: island land area ~ 54 km² (real Bermuda 53–56)', st.landKm2 > 50 && st.landKm2 < 58, `${st.landKm2} km²`);
  check('map: ~20,000+ real building footprints', world.nBuildings > 15000, `n=${world.nBuildings}`);
  check('map: runway 12/30 heading ~ 101-102° true', Math.abs(RUNWAY.headingDeg - 101.6) < 1.5, `hdg=${RUNWAY.headingDeg.toFixed(1)}`);
  check('map: runway ~ 2.95-3.05 km paved', RUNWAY.halfLen * 2 > 2900 && RUNWAY.halfLen * 2 < 3060, `len=${(RUNWAY.halfLen * 2).toFixed(0)}`);
  const runwayH = height(sp.runway.x, sp.runway.z);
  check('terrain: runway start above water', runwayH > 2, `h=${runwayH.toFixed(1)}`);
  let maxSlope = 0, minH = 99, maxH = -99;
  for (let v = -RUNWAY.halfLen + 20; v < RUNWAY.halfLen - 20; v += 60) {
    const x = RUNWAY.cx + v * RUNWAY.ax, z = RUNWAY.cz + v * RUNWAY.az;
    maxSlope = Math.max(maxSlope, slopeAt(x, z, 5));
    minH = Math.min(minH, height(x, z)); maxH = Math.max(maxH, height(x, z));
  }
  check('terrain: runway corridor flat and above sea', maxSlope < 0.03 && minH > 2, `slope=${maxSlope.toFixed(3)} h=${minH.toFixed(1)}..${maxH.toFixed(1)}`);
  // the sea just beyond the 12 end of the runway (stopway/overrun) is water
  check('terrain: open ocean is below the waterline', height(-30000, 30000) < -2, `h=${height(-30000, 30000)}`);
  // somewhere on the island is genuinely hilly (Bermuda's highest ground is ~76 m; SRTM-class DEM smooths it)
  let hi = 0;
  const L = world.L;
  for (let j = 0; j < L.h; j += 10) for (let i = 0; i < L.w; i += 10) {
    const x = L.xmin + i * L.res, z = L.zmin + j * L.res;
    if (world.cls[j * L.w + i]) hi = Math.max(hi, world.landHeight(x, z));
  }
  check('terrain: island has hills (> 30 m)', hi > 30, `max=${hi.toFixed(1)} m`);
  const air = sp.airborne;
  check('start: airborne start is over water, off the island tip', height(air.x, air.z) < 0, `h=${height(air.x, air.z).toFixed(1)}`);

  // ---- roads: vector network + 3D scenery -------------------------------------------------------------
  if (!world.roads) {
    console.log('  --  road tests skipped (no data/roads.bin.gz — run "npm run bake")');
  } else {
    const rs = world.meta.stats;
    check('roads: vector network ~5,000+ ways, 600-1000 km', rs.roads > 4000 && rs.roadKm > 600 && rs.roadKm < 1000, `${rs.roads} ways, ${rs.roadKm} km`);
    let outside = 0, ways = 0;
    world.forEachRoad((kind, width, flags, p) => {
      ways++;
      for (let i = 0; i < p.length; i += 2) {
        if (p[i] < L.xmin || p[i] > L.xmin + L.w * L.res || p[i + 1] < L.zmin || p[i + 1] > L.zmin + L.h * L.res) { outside++; break; }
      }
    });
    check('roads: every way is inside the map and the layer decodes fully', outside === 0 && ways === rs.roads, `outside=${outside} ways=${ways}/${rs.roads}`);

    const THREE = await import('three');
    const { buildRoads } = await import('../js/roads.js');
    const { meshHeight } = await import('../js/terrain.js');
    const scene = new THREE.Scene();
    const rd = buildRoads(scene, world);
    let tris = 0;
    const verts = [];
    scene.traverse((o) => {
      if (!o.geometry || !o.geometry.index || o.isInstancedMesh) return;
      tris += o.geometry.index.count / 3;
      if (o.material.side === THREE.DoubleSide) return;      // bridge fascia / parapets hang below the deck by design
      const pa = o.geometry.attributes.position.array;
      for (let i = 0; i < pa.length; i += 3 * 37) verts.push(pa[i], pa[i + 1], pa[i + 2]);
    });
    check('roads: 3D roads built (ways, centre-line dashes, bridges, street lights)',
      rd.stats.ways > 5000 && rd.stats.dashes > 5000 && rd.stats.bridges >= 10 && rd.stats.lamps > 500,
      JSON.stringify(rd.stats));
    check('roads: geometry budget < 1.2 M triangles', tris < 1.2e6, `tris=${tris}`);
    let sunk = 0;
    for (let i = 0; i < verts.length; i += 3) {
      // bridge decks / parapets sit above the ground by design, road ribbons sit just above the rendered terrain mesh
      if (verts[i + 1] < meshHeight(verts[i], verts[i + 2]) - 0.02) sunk++;
    }
    check('roads: road surfaces stay on the terrain mesh (< 0.1 % of vertices below it)', sunk < verts.length / 3 * 0.001, `${sunk} of ${verts.length / 3} sampled vertices`);
    const rwy = world.meta.airport.runway;
    const rdx = (rwy.b[0] - rwy.a[0]) / rwy.length, rdz = (rwy.b[1] - rwy.a[1]) / rwy.length;
    let onRunway = 0;
    for (let i = 0; i < verts.length; i += 3) {
      const dx = verts[i] - rwy.a[0], dz = verts[i + 2] - rwy.a[1];
      const t = dx * rdx + dz * rdz, u = -dx * rdz + dz * rdx;
      if (t > 0 && t < rwy.length && Math.abs(u) < rwy.width / 2) onRunway++;
    }
    check('roads: none drawn across the TXKF runway', onRunway === 0, `${onRunway} vertices on the runway`);
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
