// Real-Bermuda map tests — run with: npm test  (node test/map.test.mjs). Needs the baked map
// (data/ from `npm run bake`); without it they are skipped. Island, runway, terrain, roads, and the
// three aircraft starting (and taking off) from their real start points.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWorldNode, CLS } from '../js/world.js';
import { setWorld } from '../js/terrain.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}
function fly(m, secs, ctl, dt = 1 / 60) {
  for (let i = 0, n = Math.round(secs / dt); i < n; i++) { if (ctl) ctl(m, i * dt); m.step(dt); if (m.state.crashed) break; }
}
const KT = 1.94384;

console.log('real-Bermuda map tests');
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
if (!fs.existsSync(dataDir + 'bermuda.json')) {
  console.log('  --  skipped (run "npm run bake" first)');
  process.exit(0);
}
const world = await loadWorldNode(dataDir);
setWorld(world);
const T = await import('../js/terrain.js');
const { height, startPositions, RUNWAY, slopeAt, meshHeight } = T;
const sp = startPositions();
const st = world.meta.stats;

// ---- island, runway, terrain ----
check('map: island land area ~ 54 km² (real Bermuda 53–56)', st.landKm2 > 50 && st.landKm2 < 58, `${st.landKm2} km²`);
check('map: ~20,000+ real building footprints', world.nBuildings > 15000, `n=${world.nBuildings}`);
check('map: runway 12/30 heading ~ 101-102° true', Math.abs(RUNWAY.headingDeg - 101.6) < 1.5, `hdg=${RUNWAY.headingDeg.toFixed(1)}`);
check('map: runway ~ 2.95-3.05 km paved', RUNWAY.halfLen * 2 > 2900 && RUNWAY.halfLen * 2 < 3060, `len=${(RUNWAY.halfLen * 2).toFixed(0)}`);
check('terrain: runway start above water', height(sp.runway.x, sp.runway.z) > 2, `h=${height(sp.runway.x, sp.runway.z).toFixed(1)}`);
{
  let maxSlope = 0, minH = 99;
  for (let v = -RUNWAY.halfLen + 20; v < RUNWAY.halfLen - 20; v += 60) {
    const x = RUNWAY.cx + v * RUNWAY.ax, z = RUNWAY.cz + v * RUNWAY.az;
    maxSlope = Math.max(maxSlope, slopeAt(x, z, 5));
    minH = Math.min(minH, height(x, z));
  }
  check('terrain: runway corridor flat and above sea', maxSlope < 0.03 && minH > 2, `slope=${maxSlope.toFixed(3)} h=${minH.toFixed(1)}`);
}
check('terrain: open ocean is below the waterline', height(-30000, 30000) < -2, `h=${height(-30000, 30000)}`);
{
  let hi = 0;
  const L = world.L;
  for (let j = 0; j < L.h; j += 10) for (let i = 0; i < L.w; i += 10) {
    const x = L.xmin + i * L.res, z = L.zmin + j * L.res;
    if (world.cls[j * L.w + i]) hi = Math.max(hi, world.landHeight(x, z));
  }
  check('terrain: island has hills (> 30 m)', hi > 30, `max=${hi.toFixed(1)} m`);
}
check('start: jet airborne start is over water, off the island tip', height(sp.airborne.x, sp.airborne.z) < 0, `h=${height(sp.airborne.x, sp.airborne.z).toFixed(1)}`);

// ---- roads: vector network + 3D scenery ----
if (!world.roads) {
  console.log('  --  road tests skipped (no data/roads.bin.gz — run "npm run bake")');
} else {
  const L = world.L;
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
    rd.stats.ways > 5000 && rd.stats.dashes > 5000 && rd.stats.bridges >= 10 && rd.stats.lamps > 500, JSON.stringify(rd.stats));
  check('roads: geometry budget < 1.2 M triangles', tris < 1.2e6, `tris=${tris}`);
  let sunk = 0;
  for (let i = 0; i < verts.length; i += 3) if (verts[i + 1] < meshHeight(verts[i], verts[i + 2]) - 0.02) sunk++;
  check('roads: road surfaces stay on the terrain mesh (< 0.1 % of vertices below it)', sunk < verts.length / 3 * 0.001, `${sunk} of ${verts.length / 3}`);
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

// ---- the aircraft at their real start points ----
const { AIRCRAFT } = await import('../js/aircraft.js');
{
  const b = world.computeBeachStart();
  check('map: found a beach launch site', !!b && world.classAt(b.x, b.z) === CLS.BEACH, JSON.stringify(b));
  if (b) check('map: launch run of >= 45 m of clear, flat sand', b.clear >= 45, `clear=${b.clear}`);
}
for (const id of ['jet', 'lightning', 'ultralight', 'ppg']) {
  const def = AIRCRAFT[id];
  const g = def.starts().ground;
  const m = def.makeModel();
  m.reset(g);
  const s = m.state;
  const gH = def.groundHeight(s.vpos.x, s.vpos.z);
  check(`map: ${id} stands on its ${id === 'ppg' ? 'feet' : 'wheels'} at the start (origin ${def.gearH.toFixed(2)} m up, ±0.2)`,
    s.onGround && !s.crashed && Math.abs(s.vpos.y - gH - def.gearH) < 0.2, `${(s.vpos.y - gH).toFixed(2)} m`);
}
{
  // jet: take off from runway 12 and climb out over the sea
  const m = AIRCRAFT.jet.makeModel();
  m.reset(AIRCRAFT.jet.starts().ground);
  fly(m, 50, (mm) => {
    mm.input.throttle = 1;
    mm.input.pitch = mm.state.onGround && mm.state.speed * KT > 125 ? 0.45 : 0;
    if (!mm.state.onGround && mm.state.pos.y > 60) mm.state.gearDown = false;
  });
  check('map: jet takes off from runway 12 and climbs out', !m.state.crashed && m.state.pos.y > 200, `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
}
{
  const m = AIRCRAFT.ultralight.makeModel();
  m.reset(AIRCRAFT.ultralight.starts().ground);
  fly(m, 40, (mm) => { mm.input.throttle = 1; mm.input.pitch = mm.state.onGround && mm.state.speed * KT > 33 ? 0.35 : 0; });
  check('map: ultralight takes off from runway 12 and climbs', !m.state.crashed && m.state.pos.y > 30, `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
}
{
  const b = world.computeBeachStart();
  const st0 = AIRCRAFT.ppg.starts().ground;
  const m = AIRCRAFT.ppg.makeModel();
  m.reset(st0);
  let lof = null;
  fly(m, 60, (mm) => {
    mm.input.throttle = 1;
    if (!lof && !mm.state.onGround) lof = Math.hypot(mm.state.pos.x - st0.x, mm.state.pos.z - st0.z);
  });
  check('map: paraglider lifts off before the sand runs out', lof !== null && b && lof < b.clear, `run ${lof && lof.toFixed(0)} m of ${b && b.clear}`);
  check('map: paraglider climbs out from the beach safely (60 s)', !m.state.crashed && m.state.pos.y > 60, `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
}
for (const id of ['ultralight', 'ppg']) {
  const a = AIRCRAFT[id].starts().air;
  let landAhead = false;
  const hd = -a.yaw;
  for (let d = 100; d <= 2500; d += 100) if (world.classAt(a.x + Math.sin(hd) * d, a.z - Math.cos(hd) * d) !== CLS.SEA) { landAhead = true; break; }
  check(`map: ${id} air start has the island within 2.5 km ahead`, landAhead);
}
for (const id of ['jet', 'lightning', 'ultralight', 'ppg']) {
  const m = AIRCRAFT[id].makeModel();
  m.reset(AIRCRAFT[id].starts().air);
  const h0 = m.state.pos.y;
  fly(m, 20, (mm) => { mm.input.throttle = mm.state.throttle; });
  check(`map: ${id} air start flies level hands-off (20 s, ±150 ft)`, !m.state.crashed && Math.abs(m.state.pos.y - h0) * 3.28 < 150, `${((m.state.pos.y - h0) * 3.28).toFixed(0)} ft`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
