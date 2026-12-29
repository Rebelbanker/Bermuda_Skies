// Solid rock tests — run with: npm test (node test/rocks.test.mjs). What happens when an aircraft meets the south shore rocks.
import { fileURLToPath } from 'node:url';
import { loadWorldNode, CLS } from '../js/world.js';
import { setWorld, meshHeight, height } from '../js/terrain.js';
import { planShore, SITES } from '../js/shore-plan.js';
import { Solids, relief, hitSolid } from '../js/shore-solid.js';
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
import data from '../js/models/shore.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') { if (cond) { passed++; console.log(`  ok  ${name}`); } else { failed++; console.log(`FAIL  ${name} ${extra}`); } }
console.log('solid rock tests');
const w = await loadWorldNode(fileURLToPath(new URL('../data/', import.meta.url)));
setWorld(w);
const plan = planShore(w), all = new Solids().load(plan, data), sea = () => -3, land = () => 0.5;
const one = (k, s = 1, y = 0) => new Solids().load([{ k, x: 0, y, z: 0, yaw: 0, sx: s, sy: s, sz: s }], data);
const fly = (id, init, solids, ground, secs, ctl) => {
  const m = createFlightModel({ groundHeight: ground, airframe: AIRFRAMES[id], solids });
  m.reset({ yaw: 0, vx: 0, vy: 0, onGround: false, throttle: 0.3, ...init });
  for (let t = 0; t < secs && !m.state.crashed; t += 1 / 60) { if (ctl) ctl(m, t); m.step(1 / 60); }
  return m.state;
};

const r = relief(data.cragA);
check('the relief of a crag reaches its real height', Math.abs(Math.max(...r.top) - data.cragA.hi[1]) < 0.3, Math.max(...r.top));
check('scrub is soft, everything else is solid', all.count === plan.filter((p) => data[p.k].kind !== 'scrub').length);

// ---- flying into them ----
for (const k of ['cragA', 'cragB', 'cragC', 'stack', 'cliffA', 'cliffB', 'cliffC', 'isle', 'spine', 'fin']) {
  const s = fly('ppg', { x: 0, y: 3.5, z: 30, vz: -12 }, one(k), sea, 8, (m) => { m.input.throttle = 0.4; });
  check(`paraglider flown at a ${k} hits it`, s.crashed && s.crashReason === 'rocks' && Math.abs(s.pos.z) < Math.max(14, data[k].hi[2] + 1), `${s.crashReason} z=${s.pos.z.toFixed(1)}`);
}
{
  const s = fly('ppg', { x: 0, y: 25, z: 30, vz: -12 }, one('cragA'), sea, 4, (m) => { m.input.throttle = 0.4; });
  check('paraglider passing above a crag is untouched', !s.crashed && s.collapse < 0.05 && s.pos.z < -10, `${s.crashReason} ${s.collapse}`);
}
for (const [id, v] of [['jet', 180], ['lightning', 230], ['ultralight', 22], ['goose', 45], ['clipper', 55]]) {
  const s = fly(id, { x: 0, y: 5, z: 40, vz: -v, throttle: 0.6 }, one('cragC', 1.2), sea, 4);
  check(`${id} flown at a crag hits it`, s.crashed && s.crashReason === 'rocks', `${s.crashReason} z=${s.pos.z.toFixed(1)}`);
}
{
  const m = createFlightModel({ groundHeight: sea, airframe: AIRFRAMES.ppg, solids: one('cragC', 1.3) });
  m.reset({ x: -8, y: 3, z: 20, yaw: 0, vx: 0, vy: 0, vz: -12, onGround: false, throttle: 0.4 });
  let worst = 0;
  for (let i = 0; i < 240 && !m.state.crashed; i++) { m.input.throttle = 0.4; m.step(1 / 60); worst = Math.max(worst, m.state.collapse); }
  check('brushing a crag with the wing folds that side', worst > 0.3 && Number.isFinite(m.state.pos.y), `${worst} ${m.state.crashReason}`);
}

{
  const s = fly('ppg', { x: 0, y: 2.2, z: 15, vz: -12 }, one('umbrella'), sea, 4, (m) => { m.input.throttle = 0.4; });
  check('an umbrella is solid too, and says so', s.crashed && s.crashReason === 'beach', s.crashReason);
}

// ---- boiler reefs: awash, so a low pass clears them, but a flying boat's hull does not ----
for (const k of ['boilerA', 'boilerB', 'boilerC']) {
  const over = fly('ppg', { x: 0, y: 6, z: 30, vz: -12 }, one(k), sea, 5, (m) => { m.input.throttle = 0.75; });
  check(`paraglider passing low over a ${k} is untouched`, !over.crashed && over.collapse < 0.05 && over.pos.z < -10, `${over.crashReason} y=${over.pos.y.toFixed(1)} z=${over.pos.z.toFixed(1)}`);
  const hull = fly('goose', { x: 0, y: 0, z: 60, vz: -20, onGround: true, gearDown: false }, one(k), () => -30, 20, (m) => { m.input.throttle = 1; });
  check(`a flying boat run onto a ${k} at speed is wrecked`, hull.crashed && hull.crashReason === 'rocks', `${hull.crashReason} y=${hull.pos.y.toFixed(1)} z=${hull.pos.z.toFixed(1)}`);
}

// ---- setting down on them ----
{
  const p = { k: 'deck', x: 0, y: 6, z: 0, yaw: 0, sx: 8, sy: 1, sz: 8 }, flat = new Solids().load([p], data);
  const m = createFlightModel({ groundHeight: land, airframe: AIRFRAMES.ppg, solids: flat });
  m.reset({ x: 0, y: 7.4, z: 6, yaw: 0, vx: 0, vy: -1, vz: -3, onGround: false, throttle: 0 });
  for (let i = 0; i < 240 && !m.state.crashed; i++) { m.input.pitch = 1; m.input.brakes = true; m.step(1 / 60); }
  check('a gentle touchdown on a flat top holds: you stand on it', !m.state.crashed && m.state.onGround && m.state.pos.y > 6 && m.state.speed < 0.5, `${m.state.crashReason} y=${m.state.pos.y.toFixed(2)} v=${m.state.speed.toFixed(2)}`);
}
{
  const m = createFlightModel({ groundHeight: land, airframe: AIRFRAMES.ppg, solids: one('cragA') });
  m.reset({ x: 0, y: 1.6, z: 14, yaw: 0, vx: 0, vy: 0, vz: 0, onGround: true, throttle: 0 });
  let far = 99, top = 0;
  for (let i = 0; i < 900 && !m.state.crashed; i++) { m.input.throttle = m.state.speed < 1.2 ? 0.25 : 0; m.step(1 / 60); far = Math.min(far, m.state.pos.z); top = Math.max(top, m.state.pos.y); }
  check('walking into a crag stops you, it does not let you through or launch you', far > -2 && top < 6, `${m.state.crashReason} z=${far.toFixed(1)} y=${top.toFixed(1)}`);
}

// ---- the beaches stay usable ----
for (const [n, st] of Object.entries(SITES)) {
  let sand = 0, hit = 0;
  for (let a = -240; a <= 240; a += 6) for (let b = -240; b <= 240; b += 6) {
    const x = st.x + a, z = st.z + b;
    if (w.classAt(x, z) !== CLS.BEACH) continue;
    sand++; if (all.top(x, z) > meshHeight(x, z) + 0.1) hit++;
  }
  check(`${n}: at least two thirds of the sand is open to land on`, hit < sand / 3, `${hit} of ${sand}`);
}
{
  const b = w.computeBeachStart(), h = b.headingDeg * Math.PI / 180;
  const run = (solids) => fly('ppg', { x: b.x, y: meshHeight(b.x, b.z) + 1, z: b.z, yaw: -h, vz: 0, onGround: true, throttle: 0 }, solids, meshHeight, 12, (m) => { m.input.throttle = 1; });
  const a = run(all), c = run(null);
  check('the beach launch is exactly as before', !a.crashed && Math.hypot(a.pos.x - c.pos.x, a.pos.y - c.pos.y, a.pos.z - c.pos.z) < 1e-9, `${a.crashReason}`);
}
{
  const { AIRCRAFT } = await import('../js/aircraft.js');
  const bad = [];
  for (const [id, d] of Object.entries(AIRCRAFT)) for (const [n, q] of Object.entries(d.starts())) if (q && all.near(q.x, q.z, 25).some((o) => o.hi > (q.y ?? 0) - 10)) bad.push(`${id} ${n}`);
  check('no aircraft starts next to a rock', bad.length === 0, bad.join());
}
{
  const near = all.near(SITES.churchBay.x, SITES.churchBay.z, 40), t = performance.now(); let n = 0;
  for (let i = 0; i < 2e5; i++) if (hitSolid(near, { x: SITES.churchBay.x + (i % 80) - 40, y: 3, z: SITES.churchBay.z + ((i * 7) % 80) - 40 })) n++;
  const us = (performance.now() - t) / 200;
  check('cheap: under 5 microseconds a point', us < 5, `${us.toFixed(2)} us, ${near.length} pieces, ${n}`);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
