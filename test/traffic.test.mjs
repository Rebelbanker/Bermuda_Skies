// Traffic on the main roads: vehicle models, the road network it is built from, and a long simulated run.
import * as THREE from 'three';
import { loadWorldNode } from '../js/world.js';
import { setWorld } from '../js/terrain.js';
import { buildNetwork, createTraffic, TYPES, TYPE_NAMES, FREE_LEN } from '../js/traffic-plan.js';
import { carGeometry, busGeometry, scooterGeometry } from '../js/traffic.js';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
let passed = 0, failed = 0;
function check(name, ok, info = '') { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('  FAIL ' + name + (info ? '  [' + info + ']' : '')); } }

// ---------------------------------------------------------------- models
const geos = { car: carGeometry(false), van: carGeometry(true), bus: busGeometry(), scooter: scooterGeometry() };
let nan = 0, unit = 0, tris = {}, bbs = {}, badPaint = 0;
for (const [k, g] of Object.entries(geos)) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color'), a = g.getAttribute('aPaint');
  tris[k] = p.count / 3;
  for (let i = 0; i < p.count; i++) {
    if (![p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), c.getX(i)].every(Number.isFinite)) nan++;
    if (Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) > 1e-3) unit++;
    if (![0, 1, 2].includes(a.getX(i))) badPaint++;
  }
  g.computeBoundingBox(); bbs[k] = g.boundingBox;
}
check('no NaN in any vehicle model, unit normals, paint ids 0 / 1 / 2', nan === 0 && unit === 0 && badPaint === 0, nan + ' nan, ' + unit + ' normals, ' + badPaint + ' paint');
const len = (k) => bbs[k].max.z - bbs[k].min.z, wid = (k) => bbs[k].max.x - bbs[k].min.x, hgt = (k) => bbs[k].max.y - bbs[k].min.y;
check('cars are small Bermuda cars (under 4.3 m long, under 1.7 m wide, nothing under the road)', len('car') > 3.8 && len('car') < 4.3 && wid('car') > 1.5 && wid('car') < 1.72 && bbs.car.min.y > -0.001, len('car').toFixed(2) + ' x ' + wid('car').toFixed(2));
check('the van is longer and taller than the car, still under the legal width', len('van') > len('car') && hgt('van') > hgt('car') && wid('van') < 1.8);
check('a bus is about 10.5 m long, 2.4 m wide and 3.1 m high', Math.abs(len('bus') - 10.6) < 0.4 && Math.abs(wid('bus') - 2.42) < 0.1 && Math.abs(hgt('bus') - 3.14) < 0.15, len('bus').toFixed(2) + ' ' + wid('bus').toFixed(2) + ' ' + hgt('bus').toFixed(2));
check('a scooter is under 2 m long, under 0.8 m wide, rider included about 1.5 m tall', len('scooter') < 2.0 && wid('scooter') < 0.8 && hgt('scooter') > 1.4 && hgt('scooter') < 1.65, len('scooter').toFixed(2) + ' x ' + wid('scooter').toFixed(2) + ' x ' + hgt('scooter').toFixed(2));
check('triangle budget: car / van under 200, bus under 300, scooter and rider under 300', tris.car < 200 && tris.van < 200 && tris.bus < 300 && tris.scooter < 300, JSON.stringify(tris));
check('model sizes match the simulation sizes', TYPE_NAMES.every((t) => Math.abs(TYPES[t].len - len(t === 'van' ? 'van' : t)) < 0.8), '');
// the fleet is a mix of paint ids: cars carry paint (1), scooters also a rider colour (2)
const paintCount = (g, id) => { const a = g.getAttribute('aPaint'); let n = 0; for (let i = 0; i < a.count; i++) if (a.getX(i) === id) n++; return n; };
check('cars have paintable body, scooters paintable body and rider, buses have fixed pink and blue', paintCount(geos.car, 1) > 30 && paintCount(geos.scooter, 1) > 30 && paintCount(geos.scooter, 2) > 30 && paintCount(geos.bus, 1) === 0 && paintCount(geos.bus, 2) === 0);

// ---------------------------------------------------------------- the network and the run (real roads)
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
if (!fs.existsSync(dataDir + 'bermuda.json')) { console.log('  --  network and run checks skipped (run "npm run bake" first)'); }
else {
  const world = await loadWorldNode(dataDir); setWorld(world);
  const { buildRoads } = await import('../js/roads.js');
  const rd = buildRoads(new THREE.Scene(), world);
  let kinds = new Set(), widthMin = 99, spacingMax = 0, nsamp = 0;
  for (const n of rd.net) { kinds.add(n.kind); widthMin = Math.min(widthMin, n.width); for (let i = 1; i < n.n; i++) spacingMax = Math.max(spacingMax, Math.hypot(n.X[i] - n.X[i - 1], n.Z[i] - n.Z[i - 1])); nsamp += n.n; }
  check('only the main roads (primary and secondary), none of the side streets', [...kinds].every((k) => k <= 1) && kinds.size === 2 && widthMin >= 4.5, [...kinds].join(',') + ' min width ' + widthMin);
  const net = buildNetwork(rd.net);
  check('about 100 km of main road in a connected network (over 100 junction links)', net.stats.km > 85 && net.stats.km < 115 && net.stats.junctions > 100, net.stats.km.toFixed(1) + ' km, ' + net.stats.junctions + ' junction links');
  check('road samples are at most 10 m apart', spacingMax < 10, spacingMax.toFixed(1));
  // none of the main road is on the airport's runway or taxiways
  const ap = world.meta.airport || {}, rw = ap.runway; let onRunway = 0;
  if (rw) { const dx = (rw.b[0] - rw.a[0]) / rw.length, dz = (rw.b[1] - rw.a[1]) / rw.length; for (const n of rd.net) for (let i = 0; i < n.n; i++) { const ex = n.X[i] - rw.a[0], ez = n.Z[i] - rw.a[1], t = ex * dx + ez * dz, u = -ex * dz + ez * dx; if (t > 0 && t < rw.length && Math.abs(u) < rw.width / 2) onRunway++; } }
  check('no traffic route on the runway', onRunway === 0, onRunway + ' samples');

  const N = 1200, sim = createTraffic(net, { seed: 7, count: N });
  const byType = {}; for (const v of sim.vehicles) byType[v.type] = (byType[v.type] || 0) + 1;
  check('the fleet is mostly cars and scooters, with a few buses and vans', byType.car > N * 0.5 && byType.scooter > N * 0.28 && byType.bus >= 20 && byType.bus < 90 && byType.van >= 15, JSON.stringify(byType));
  let maxV = 0, maxJump = 0, snaps = 0, overlapPairs = 0, offRoad = 0, wrongSide = 0, total = 0, minY = 1e9, maxY = -1e9, stoppedMax = 0, nanPos = 0;
  const prev = new Map(sim.vehicles.map((v) => [v.id, [v.x, v.z]]));
  const T = 900;
  for (let t = 0; t < T; t += 0.05) {
    sim.update(0.05);
    for (const v of sim.vehicles) {
      const p = prev.get(v.id), d = Math.hypot(v.x - p[0], v.z - p[1]);
      const w = net.ways[v.way];
      if (d > maxJump && !w.oneway) maxJump = d;
      p[0] = v.x; p[1] = v.z; maxV = Math.max(maxV, v.v);
      if (!Number.isFinite(v.x + v.y + v.z + v.yaw)) nanPos++;
    }
    if (Math.abs(t % 20) < 0.025) {
      snaps++;
      for (const w of net.ways) {
        if (w.len < FREE_LEN) continue;
        for (const lane of w.vehicles) for (let i = 0; i < lane.length; i++) for (let j = i + 1; j < lane.length; j++) { if (Math.abs(lane[i].s - lane[j].s) - (lane[i].len + lane[j].len) / 2 < 0.3) overlapPairs++; }
      }
      let stopped = 0;
      for (const v of sim.vehicles) {
        const w = net.ways[v.way]; total++;
        if (Math.abs(v.lat) > w.hw) offRoad++;
        if (v.lat * v.dir > 0.3) wrongSide++;            // keep left: the vehicle is on the left of its direction of travel
        minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
        if (v.v < 0.3) stopped++;
      }
      stoppedMax = Math.max(stoppedMax, stopped);
    }
  }
  check('every vehicle keeps within the width of its road and has a finite position', offRoad === 0 && nanPos === 0 && minY > -2 && maxY < 120, offRoad + ' off road, y ' + minY.toFixed(1) + '..' + maxY.toFixed(1));
  check('vehicles drive on the LEFT (over 97 % of the time; the rest are crossing over after a turn)', wrongSide / total < 0.03, (100 * wrongSide / total).toFixed(2) + ' %');
  check('speed stays at or under about 10.5 m/s (38 km/h), Bermuda is slow', maxV <= 10.5, maxV.toFixed(1));
  check('nothing jumps more than a few metres in a step (except a one-way dead end starting again)', maxJump < 3, maxJump.toFixed(2) + ' m');
  check('queues do not pile vehicles on top of each other (average under 6 overlapping pairs per snapshot on proper roads)', overlapPairs / snaps < 6, (overlapPairs / snaps).toFixed(1));
  check('no gridlock: at most 6 % of the fleet stopped at any sample', stoppedMax < N * 0.06, stoppedMax + ' stopped');
  check('buses stop at stops, vehicles turn at junctions and turn round at dead ends', sim.stats.stops > 50 && sim.stats.turns > 500 && sim.stats.uturns > 0, JSON.stringify(sim.stats));
  // two runs with the same seed are identical
  const s1 = createTraffic(buildNetwork(rd.net), { seed: 5, count: 200 }), s2 = createTraffic(buildNetwork(rd.net), { seed: 5, count: 200 });
  for (let i = 0; i < 400; i++) { s1.update(0.05); s2.update(0.05); }
  check('the simulation is deterministic for a given seed', s1.vehicles.every((v, i) => v.x === s2.vehicles[i].x && v.z === s2.vehicles[i].z));
  // cost
  const t0 = performance.now(); const sc = createTraffic(buildNetwork(rd.net), { seed: 2, count: N }); for (let i = 0; i < 600; i++) sc.update(0.05); const per = (performance.now() - t0) / 600;
  check('the whole fleet updates in under 1.5 ms per frame (node, includes building it)', per < 1.5, per.toFixed(2) + ' ms');
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
