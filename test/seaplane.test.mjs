// Seaplane tests — run with: npm test (node test/seaplane.test.mjs). The Grumman Goose and the Boeing 314 Clipper on a flat sea:
// registry wiring, water take-off, a water landing, steering on the water, the Goose's wheels-down flip and the Clipper's draft.
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
import { AIRCRAFT, AIRCRAFT_ORDER } from '../js/aircraft.js';
import * as THREE from 'three';
import { createFx, createAircraftFx } from '../js/fx.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); } else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}
const KT = 1.94384, D = 180 / Math.PI, DT = 1 / 60;
console.log('seaplane tests');

// ---- registry -------------------------------------------------------------------------------------------------------
for (const id of ['goose', 'clipper']) {
  const d = AIRCRAFT[id];
  check(`${id}: in the registry and the menu order`, !!d && AIRCRAFT_ORDER.includes(id));
  check(`${id}: all the interface fields`, d && d.kind === 'seaplane' && typeof d.makeModel === 'function' && typeof d.makeVisual === 'function'
    && d.camera.eye && d.camera.chase && d.hud && d.crash && typeof d.hint === 'function' && d.startLabels.ground && d.startLabels.air && d.blurb && d.tips);
  const st = d.starts();
  check(`${id}: starts on the water, in the air, over finite numbers`, st.ground.onGround && st.ground.y === 0 && !st.air.onGround && st.air.y > 100
    && [st.ground.x, st.ground.z, st.air.x, st.air.z, st.air.vx, st.air.vz].every(Number.isFinite));
  check(`${id}: the keel is the model origin (gearH 0)`, d.gearH === 0);
  check(`${id}: the water take-off heads into the wind (east, yaw = -90 deg)`, Math.abs(st.ground.yaw + Math.PI / 2) < 0.01, `${st.ground.yaw}`);
}

// ---- helpers --------------------------------------------------------------------------------------------------------
const newModel = (id, depth = 30) => createFlightModel({ groundHeight: () => -depth, airframe: AIRFRAMES[id] });

function takeoff(id, rotMs) {
  const m = newModel(id);
  m.reset({ x: 0, y: 0, z: 0, yaw: 0, onGround: true, gearDown: false, throttle: 0 });
  const s = m.state;
  m.input.throttle = 1;
  let lift = null, crash = '', minVy = 0, flapAt = null;
  for (let i = 0; i < 60 * 90; i++) {
    const tgt = s.speed < 8 ? 0 : s.speed < rotMs ? 5 : (lift ? 10 : 9);
    m.input.pitch = Math.max(-0.5, Math.min(0.8, 0.25 * (tgt - s.pitch * D) - 0.5 * s.omega.x));
    m.step(DT);
    if (!lift && !s.onGround) lift = { t: i * DT, V: s.speed * KT, d: Math.hypot(s.pos.x, s.pos.z) };
    if (lift && i * DT > lift.t + 2) minVy = Math.min(minVy, s.vel.y);       // the flaps coming in must not drop her back onto the water
    if (s.crashed) { crash = s.crashReason; break; }
    if (lift && i * DT > lift.t + 15) { flapAt = s.flapExt; break; }
  }
  return { lift, crash, minVy, flapAt, climb: s.vel.y, y: s.pos.y, drift: Math.abs(s.pos.x) };
}
function landing(id, Vt, thr0, flareH) {
  const m = newModel(id);
  m.reset({ x: 0, y: 150, z: 0, vx: 0, vy: -2, vz: -Vt / KT, yaw: 0, onGround: false, gearDown: false });
  const s = m.state; let td = null, stopped = false;
  for (let i = 0; i < 60 * 150; i++) {
    const h = s.pos.y - 2, V = s.speed * KT;
    let tgt = 3 + 0.35 * (V - Vt);
    if (h < flareH) { const vyT = -0.25 - 0.22 * h; tgt = Math.min(9, Math.max(tgt, 3 + 3 * (vyT - s.vel.y))); }     // flare to an exponentially shrinking sink rate
    m.input.throttle = s.onGround ? 0 : (h > 4 ? thr0 : h > 1.5 ? 0.12 : 0);     // a little power through the flare, off for the touchdown (a seaplane is landed power-on)
    m.input.pitch = s.onGround ? 0 : Math.max(-0.6, Math.min(0.9, 0.22 * (tgt - s.pitch * D) - 0.6 * s.omega.x));
    m.step(DT);
    if (!td && s.onGround) td = { V: s.speed * KT, vy: s.vel.y };
    if (s.crashed) break;
    if (td && s.speed < 2) { stopped = true; break; }
  }
  return { td, stopped, crash: s.crashed ? s.crashReason : '', afloat: s.afloat };
}

// ---- take-off -------------------------------------------------------------------------------------------------------
const g = takeoff('goose', 28);
check('Goose: takes off from the water, no crash', !!g.lift && !g.crash, JSON.stringify(g));
check('Goose: lifts off at 50–65 kts within 20 s and 700 m', g.lift && g.lift.V > 50 && g.lift.V < 65 && g.lift.t < 20 && g.lift.d < 700, JSON.stringify(g.lift));
check('Goose: climbs away and keeps straight on a centred stick', g.climb > 1.5 && g.drift < 40, `climb ${g.climb} drift ${g.drift}`);
check('Goose: the flaps are all the way in 15 s after lift-off, and retracting never sinks her (> -0.7 m/s)', g.flapAt !== null && g.flapAt < 0.05 && g.minVy > -0.7, `flap ${g.flapAt} minVy ${g.minVy}`);
const c = takeoff('clipper', 34);
check('Clipper: takes off from the water, no crash', !!c.lift && !c.crash, JSON.stringify(c));
check('Clipper: lifts off at 60–75 kts within 40 s and 1.2 km (a heavy boat)', c.lift && c.lift.V > 60 && c.lift.V < 75 && c.lift.t < 40 && c.lift.d < 1200, JSON.stringify(c.lift));
check('Clipper: the run is longer than the Goose\'s', c.lift && g.lift && c.lift.d > g.lift.d && c.lift.t > g.lift.t);

// ---- landing --------------------------------------------------------------------------------------------------------
const lg = landing('goose', 68, 0.3, 12);
check('Goose: lands on the water, floats and stops', lg.td && lg.stopped && !lg.crash && lg.afloat, JSON.stringify(lg));
const lc = landing('clipper', 75, 0.3, 12);
check('Clipper: lands on the water, floats and stops', lc.td && lc.stopped && !lc.crash && lc.afloat, JSON.stringify(lc));
check('landing touchdowns are gentle (sink under 3 m/s)', lg.td && lc.td && -lg.td.vy < 3 && -lc.td.vy < 3, `${lg.td && lg.td.vy} ${lc.td && lc.td.vy}`);

// ---- flaps: they come in with speed, and an approach keeps them out (study scripts: test/_flaps_*.mjs) -------------------------
{
  const { accel } = await import('./_flaps_accel.mjs');
  const { takeoff: fullTakeoff } = await import('./_flaps_takeoff.mjs');
  for (const [id, lim] of [['goose', 10.0], ['clipper', 10.0]]) {
    const AF = AIRFRAMES[id], r = accel(id, AF.flapSpeed[0] * KT, AF.flapSpeed[1] * KT, { kt0: 66 });
    check(`${id}: straight and level at take-off power, the flaps are all in within 15 s and never go back out`, r.tIn !== null && r.tIn < 15 && r.reExt === 0, `in ${r.tIn} re-ext ${r.reExt}`);
    check(`${id}: ... with the angle of attack under ${lim} deg (stall warning ${id === 'goose' ? 10.5 : 12}) and no stall warning above 0.5`, r.peakA < lim && r.warn < 0.5, `peak ${r.peakA.toFixed(1)} warn ${r.warn.toFixed(2)}`);
    check(`${id}: ... and the height holds within 12 m (the pilot barely has to catch it)`, r.maxY < 12 && r.minY > -8, `${r.minY.toFixed(1)}..${r.maxY.toFixed(1)}`);
  }
  const ct = fullTakeoff('clipper');
  check('Clipper: after lift-off the flaps are all in within 15 s (they used to stay down for most of the climb)', ct.fIn !== null && ct.fIn < 15, `${ct.fIn}`);
  check('Clipper: ... and she is past 90 kt 45 s after lift-off, not mushing along at 65', ct.endV > 90, `${ct.endV}`);
  // an approach keeps them out; a go-around brings them in
  const m = createFlightModel({ groundHeight: () => -30, airframe: AIRFRAMES.goose });
  m.reset({ x: 0, y: 120, z: 0, vx: 0, vy: -2, vz: -68 / KT, yaw: 0, onGround: false, gearDown: false, throttle: 0.3 });
  const st = m.state; let minOutOnApproach = 1;
  for (let i = 0; i < 60 * 12; i++) { m.input.throttle = 0.3; m.input.pitch = Math.max(-0.6, Math.min(0.9, 0.2 * (3 - st.pitch * D) - 0.5 * st.omega.x)); m.step(DT); if (i > 60 * 3) minOutOnApproach = Math.min(minOutOnApproach, st.flapExt); }
  check('Goose: on a power-off approach at 68 kt the flaps are all the way out', minOutOnApproach > 0.95 && st.flapApproach, `${minOutOnApproach} ${st.flapApproach}`);
  for (let i = 0; i < 60 * 40; i++) { m.input.throttle = 1; m.input.pitch = Math.max(-0.5, Math.min(0.8, 0.25 * (8 - st.pitch * D) - 0.5 * st.omega.x)); m.step(DT); }
  check('Goose: full power and a climb ends the approach, and the flaps come in', !st.flapApproach && st.flapExt < 0.05 && !st.crashed, `${st.flapApproach} ${st.flapExt} ${st.speed * KT}`);
}

// ---- afloat state, buoyancy, drag -----------------------------------------------------------------------------------
for (const id of ['goose', 'clipper']) {
  const m = newModel(id, 6);
  m.reset({ x: 0, y: 0, z: 0, yaw: 0, onGround: true, gearDown: false, throttle: 0 });
  const y0 = m.state.pos.y;
  for (let i = 0; i < 60 * 20; i++) m.step(DT);
  const s = m.state;
  check(`${id}: floats at rest: afloat, no crash, still (20 s)`, s.afloat && !s.crashed && s.speed < 0.3 && Math.abs(s.pos.y - y0) < 0.3, `y ${s.pos.y} v ${s.speed}`);
  check(`${id}: floats, even in 2 m of water (no aground)`, (() => { const mm = newModel(id, 2); mm.reset({ x: 0, y: 0, z: 0, yaw: 0, onGround: true, gearDown: false, throttle: 0 }); for (let i = 0; i < 600; i++) mm.step(DT); return !mm.state.crashed; })());
}

// ---- steering on the water (the water rudders) ----------------------------------------------------------------------
for (const id of ['goose', 'clipper']) {
  const m = newModel(id);
  m.reset({ x: 0, y: 0, z: 0, yaw: 0, onGround: true, gearDown: false, throttle: 0 });
  m.input.throttle = 0.35;
  const s = m.state;
  for (let i = 0; i < 60 * 6; i++) { m.input.rudder = 0; m.step(DT); }
  const hd0 = s.heading;
  for (let i = 0; i < 60 * 8; i++) { m.input.rudder = 1; m.step(DT); }
  let dh = s.heading - hd0; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  check(`${id}: Q / E turn it on the water (a taxi turn of at least 25° in 8 s)`, Math.abs(dh) * D > 25 && !s.crashed, `turned ${(dh * D).toFixed(0)}° ${s.crashed ? s.crashReason : ''}`);
}

// ---- the Goose's wheels in the water ---------------------------------------------------------------------------------
{
  const m = newModel('goose');
  m.reset({ x: 0, y: 0, z: 0, yaw: 0, onGround: true, gearDown: false, throttle: 0 });
  m.state.gearDown = true;
  m.input.throttle = 0.6;
  let why = '';
  for (let i = 0; i < 60 * 60; i++) { m.step(DT); if (m.state.crashed) { why = m.state.crashReason; break; } }
  check('Goose: taxiing with the wheels DOWN on the water ends in a crash (the real one flips)', why === 'gear-down', `got '${why}'`);
}

// ---- the Clipper on land: no wheels -------------------------------------------------------------------------------------
{
  const m = createFlightModel({ groundHeight: () => 3, airframe: AIRFRAMES.clipper });   // a "runway" 3 m above the sea
  m.reset({ x: 0, y: 40, z: 0, vx: 0, vy: -1, vz: -34, yaw: 0, onGround: false, gearDown: false });
  let why = '';
  for (let i = 0; i < 60 * 40; i++) { m.input.throttle = 0.15; m.input.pitch = 0.05; m.step(DT); if (m.state.crashed) { why = m.state.crashReason; break; } }
  check('Clipper: coming down on land is a crash (it is a boat)', !!why, 'no crash');
}

// ---- finite everywhere ---------------------------------------------------------------------------------------------------
{
  let ok = true;
  for (const id of ['goose', 'clipper']) {
    const m = newModel(id);
    m.reset({ x: 0, y: 300, z: 0, vx: 0, vy: 0, vz: -AIRFRAMES[id].vCruise, yaw: 0, onGround: false, gearDown: false });
    for (let i = 0; i < 60 * 30; i++) {
      m.input.roll = Math.sin(i * 0.02); m.input.pitch = Math.cos(i * 0.013) * 0.4; m.input.throttle = 0.7; m.step(DT);
      const s = m.state;
      if (![s.pos.x, s.pos.y, s.pos.z, s.vel.x, s.vel.y, s.vel.z, s.q.w].every(Number.isFinite)) { ok = false; break; }
    }
  }
  check('no NaN in 30 s of manoeuvres in the air', ok);
}
// ---- exhaust smoke comes from EVERY engine (it used to come from the first one only) ------------------------------------
for (const [id, n] of [['goose', 2], ['clipper', 4]]) {
  const fx = createFx(new THREE.Scene()), hits = [], orig = fx.puff;
  fx.puff = (o) => { hits.push(o.x); orig(o); };
  const afx = createAircraftFx(fx, { def: { ...AIRCRAFT[id], groundHeight: () => -30, gearH: 0 } });
  const s = { q: { x: 0, y: 0, z: 0, w: 1 }, vpos: { x: 0, y: 300, z: 0 }, vel: { x: 0, y: 0, z: -60 }, speed: 60, throttle: 0.8, crashed: false, afloat: false };
  for (let i = 0; i < 600; i++) afx.update(1 / 60, s, []);
  const by = {}; for (const x of hits) by[Math.round(x)] = (by[Math.round(x)] || 0) + 1;
  const counts = Object.values(by);
  check(`${id}: exhaust puffs from all ${n} engines, evenly`, counts.length === n && Math.min(...counts) > 0.8 * Math.max(...counts), JSON.stringify(by));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
