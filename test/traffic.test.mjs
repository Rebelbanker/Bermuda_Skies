// Traffic on the main roads: vehicle models, the road network it is built from, and a long simulated run.
import * as THREE from 'three';
import { loadWorldNode } from '../js/world.js';
import { setWorld, height } from '../js/terrain.js';
import { buildNetwork, createTraffic, inTown, TYPES, TYPE_NAMES, WANT } from '../js/traffic-plan.js';
import { planParked } from '../js/parked-plan.js';
import { roadLines, footprints } from '../js/gardens-plan.js';
import { vehicleGeometry, MODEL_NAMES } from '../js/traffic.js';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
let passed = 0, failed = 0;
function check(name, ok, info = '') { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('  FAIL ' + name + (info ? '  [' + info + ']' : '')); } }

// ---------------------------------------------------------------- models (tools/blender/vehicles.py)
let nan = 0, unit = 0, badPart = 0; const tris = {}, bb = {}, parts = {};
for (const k of MODEL_NAMES) {
  tris[k] = [];
  for (const l of [0, 1, 2]) {
    const g = vehicleGeometry(k, l), p = g.getAttribute('position'), n = g.getAttribute('normal'), a = g.getAttribute('part'); tris[k].push(p.count / 3);
    for (let i = 0; i < p.count; i++) {
      if (![p.getX(i), p.getY(i), p.getZ(i)].every(Number.isFinite)) nan++;
      if (Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) > 0.03) unit++;
      if (a.getX(i) > 15) badPart++;
    }
    g.computeBoundingBox(); (bb[k] ||= []).push(g.boundingBox);
    if (l === 0) { parts[k] = new Array(16).fill(0); for (let i = 0; i < p.count; i++) parts[k][a.getX(i)]++; }
  }
}
check('no NaN in any vehicle model, unit normals, known parts', nan === 0 && unit === 0 && badPart === 0, nan + ' nan, ' + unit + ' normals, ' + badPart + ' parts');
const dim = (k, a, l = 0) => bb[k][l].max[a] - bb[k][l].min[a];
check('private cars are within the Bermuda limit (175 x 71 inches, mirrors aside) and stand on the road', ['hatch', 'suv'].every((k) => dim(k, 'z') < 4.445 && dim(k, 'x') < 1.803 + 0.3 && Math.abs(bb[k][0].min.y) < 0.02), ['hatch', 'suv'].map((k) => dim(k, 'z').toFixed(2)).join(' '));
check('a bus is about 10.7 m long and 3.2 m high, pink and blue, with no paint of its own', Math.abs(dim('bus', 'z') - 10.7) < 0.3 && Math.abs(dim('bus', 'y') - 3.2) < 0.15 && parts.bus[8] > 100 && parts.bus[9] > 100 && parts.bus[0] === 0);
check('the bus has its doors on the left (+x), its driver on the right', (() => { const g = vehicleGeometry('bus', 0), p = g.getAttribute('position'), a = g.getAttribute('part'); let l = 0, r = 0, dx = 0, n = 0; for (let i = 0; i < p.count; i++) { if (a.getX(i) === 2 && p.getY(i) < 1) (p.getX(i) > 0 ? l++ : r++); if (a.getX(i) === 12) { dx += p.getX(i); n++; } } return l > 0 && r === 0 && dx / n < -0.3; })());
check('a scooter and rider: under 2 m long, under 0.8 m wide, about 1.6 m tall, with paint and a rider colour', dim('scooter', 'z') < 2 && dim('scooter', 'x') < 0.8 && Math.abs(dim('scooter', 'y') - 1.6) < 0.12 && parts.scooter[0] > 30 && parts.scooter[1] > 30);
check('the parked scooter has nobody on it', parts.parked[1] === 0 && parts.parked[11] === 0 && dim('parked', 'y') < 1.35);
check('three levels of detail: under 2,500 / 1,200 / 220 triangles', Object.values(tris).every(([a, b, c]) => a < 2500 && b < 1200 && c < 220 && a > b && b > c), JSON.stringify(tris));
check('the levels have the same size (no jump when they swap; only thin mirror stalks go)', MODEL_NAMES.every((k) => ['y', 'z'].every((a) => Math.abs(dim(k, a, 0) - dim(k, a, 2)) < 0.5)), MODEL_NAMES.map((k) => k + ' ' + (dim(k, 'y') - dim(k, 'y', 2)).toFixed(2) + ' ' + (dim(k, 'z') - dim(k, 'z', 2)).toFixed(2)).join(', '));
check('model sizes match the simulation sizes', TYPE_NAMES.every((t) => Math.abs(TYPES[t].len - dim(t === 'car' ? 'suv' : t, 'z')) < 0.3));

// ---------------------------------------------------------------- the network and the run (real roads)
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
if (!fs.existsSync(dataDir + 'bermuda.json')) { console.log('  --  network and run checks skipped (run "npm run bake" first)'); }
else {
  const world = await loadWorldNode(dataDir); setWorld(world);
  const { buildRoads } = await import('../js/roads.js');
  const rd = buildRoads(new THREE.Scene(), world);
  let kinds = new Set(), widthMin = 99, spacingMax = 0, nsamp = 0;
  for (const n of rd.net) { if (!inTown(n.X[n.n >> 1], n.Z[n.n >> 1])) kinds.add(n.kind); widthMin = Math.min(widthMin, n.width); for (let i = 1; i < n.n; i++) spacingMax = Math.max(spacingMax, Math.hypot(n.X[i] - n.X[i - 1], n.Z[i] - n.Z[i - 1])); nsamp += n.n; }
  check('outside Hamilton only the main roads (primary and secondary), none of the side streets', [...kinds].every((k) => k <= 1) && kinds.size === 2 && widthMin >= 3.9, [...kinds].join(',') + ' min width ' + widthMin);
  const net = buildNetwork(rd.net);
  check('about 110 km of road in a connected network (over 100 junction links)', net.stats.km > 85 && net.stats.km < 120 && net.stats.junctions > 100, net.stats.km.toFixed(1) + ' km, ' + net.stats.junctions + ' junction links');
  check('road samples are at most 10 m apart', spacingMax < 10, spacingMax.toFixed(1));
  // none of the main road is on the airport's runway or taxiways
  const ap = world.meta.airport || {}, rw = ap.runway; let onRunway = 0;
  if (rw) { const dx = (rw.b[0] - rw.a[0]) / rw.length, dz = (rw.b[1] - rw.a[1]) / rw.length; for (const n of rd.net) for (let i = 0; i < n.n; i++) { const ex = n.X[i] - rw.a[0], ez = n.Z[i] - rw.a[1], t = ex * dx + ez * dz, u = -ex * dz + ez * dx; if (t > 0 && t < rw.length && Math.abs(u) < rw.width / 2) onRunway++; } }
  check('no traffic route on the runway', onRunway === 0, onRunway + ' samples');

  const sim = createTraffic(net, { seed: 7 }), N = sim.vehicles.length;
  const byType = {}; for (const v of sim.vehicles) byType[v.type] = (byType[v.type] || 0) + 1;
  check('about 4,000 vehicles, mostly cars and scooters, with buses, taxis, vans, trucks and electric two-seaters', N > 3500 && N < 4500 && byType.car > N * 0.45 && byType.scooter > N * 0.28 && byType.bus > 60 && byType.bus < 200 && TYPE_NAMES.every((t) => byType[t] > 30), JSON.stringify(byType));
  let maxV = 0, maxJump = 0, snaps = 0, overlapPairs = 0, offRoad = 0, wrongSide = 0, total = 0, minY = 1e9, maxY = -1e9, stoppedMax = 0, nanPos = 0, watchedMoves = 0;
  // someone hovers over Front Street: nothing within 1200 m may appear or vanish
  const seen = (x, y, z) => Math.hypot(x + 9750, z - 7850) < 1200; sim.seen = seen;
  const moved = new Map(sim.vehicles.map((v) => [v.id, 0]));
  const prev = new Map(sim.vehicles.map((v) => [v.id, [v.x, v.z]]));
  const T = 300;
  for (let t = 0; t < T; t += 0.05) {
    sim.update(0.05);
    for (const v of sim.vehicles) {
      const p = prev.get(v.id), d = Math.hypot(v.x - p[0], v.z - p[1]);
      const w = net.ways[v.way];
      if (v.moved !== moved.get(v.id)) { moved.set(v.id, v.moved); if ([[p[0], p[1]], [v.x, v.z]].some(([a, b]) => Math.hypot(a + 9750, b - 7850) < 1188)) watchedMoves++;   // (seen is asked about the nearest road sample, up to 10 m off)
        }
      else if (d > maxJump) maxJump = d;
      p[0] = v.x; p[1] = v.z; maxV = Math.max(maxV, v.v);
      if (!Number.isFinite(v.x + v.y + v.z + v.yaw)) nanPos++;
    }
    if (Math.abs(t % 20) < 0.025) {
      snaps++;
      for (const w of net.ways) {
        for (const lane of w.vehicles) for (let i = 0; i < lane.length; i++) for (let j = i + 1; j < lane.length; j++) { if (Math.abs(lane[i].s - lane[j].s) < 50 && Math.abs(lane[i].lat - lane[j].lat) < 1 && Math.abs(lane[i].s - lane[j].s) - (lane[i].len + lane[j].len) / 2 < 0.3) overlapPairs++; }
      }
      let stopped = 0;
      for (const v of sim.vehicles) {
        const w = net.ways[v.way]; total++;
        if (Math.abs(v.lat) > w.hw) offRoad++;
        if (!w.oneway && v.lat * v.dir > 0.3) wrongSide++;            // keep left: the vehicle is on the left of its direction of travel
        minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
        if (v.v < 0.3) stopped++;
      }
      stoppedMax = Math.max(stoppedMax, stopped);
    }
  }
  check('every vehicle keeps within the width of its road and has a finite position', offRoad === 0 && nanPos === 0 && minY > -2 && maxY < 120, offRoad + ' off road, y ' + minY.toFixed(1) + '..' + maxY.toFixed(1));
  check('vehicles drive on the LEFT (over 97 % of the time; the rest are crossing over after a turn)', wrongSide / total < 0.03, (100 * wrongSide / total).toFixed(2) + ' %');
  check('speed stays at or under about 10.5 m/s (38 km/h), Bermuda is slow', maxV <= 10.5, maxV.toFixed(1));
  check('nothing jumps more than a few metres in a step, and nothing appears or vanishes in view', maxJump < 3 && watchedMoves === 0, maxJump.toFixed(2) + ' m, ' + watchedMoves + ' moves in view');
  check('queues do not pile vehicles on top of each other (average under 12 overlapping pairs per snapshot among 4,000)', overlapPairs / snaps < 12, (overlapPairs / snaps).toFixed(1));
  check('no gridlock: at most 10 % of the fleet stopped at any sample', stoppedMax < N * 0.1, stoppedMax + ' stopped');
  check('buses stop at stops, vehicles turn at junctions and turn round at dead ends', sim.stats.stops > 30 && sim.stats.turns > 500 && sim.stats.uturns > 0, JSON.stringify(sim.stats));
  const per = (want) => { const ws = net.ways.filter((w) => w.want === want); return ws.reduce((a, w) => a + w.vehicles[0].length + w.vehicles[1].length, 0) / ws.reduce((a, w) => a + w.len / 1000, 0); };
  check('Front Street is the busiest, then the rest of Hamilton, then the island: still so after five watched minutes', per(WANT.front) > 60 && per(WANT.front) > per(WANT.road) * 2.5 && per(WANT.townMain) > per(WANT.road) * 1.5 && per(WANT.road) > 18, [WANT.front, WANT.townMain, WANT.townStreet, WANT.near, WANT.road].map((k) => k + ': ' + per(k).toFixed(0) + '/km').join(', '));
  // ---- the parked rows
  const pk = planParked(world, rd.net, height, rd.lamps), onRoad = roadLines(world), inside = footprints(world), sc = pk.filter((o) => o.kind === 'scooter').length;
  check('Hamilton has long rows of parked scooters and cars', sc > 800 && pk.length - sc > 200 && pk.length < 5000, sc + ' scooters, ' + (pk.length - sc) + ' cars');
  check('none is parked on a road, in a building or outside the town', pk.every((o) => inTown(o.x, o.z) && !onRoad(o.x, o.z, 0.3) && !inside(o.x, o.z, 0.2) && Number.isFinite(o.y + o.yaw + o.pitch)));
  // two runs with the same seed are identical
  const s1 = createTraffic(buildNetwork(rd.net), { seed: 5, count: 200 }), s2 = createTraffic(buildNetwork(rd.net), { seed: 5, count: 200 });
  for (let i = 0; i < 400; i++) { s1.update(0.05); s2.update(0.05); }
  check('the simulation is deterministic for a given seed', s1.vehicles.every((v, i) => v.x === s2.vehicles[i].x && v.z === s2.vehicles[i].z));
  // cost
  const t0 = performance.now(); const all = createTraffic(buildNetwork(rd.net), { seed: 2 }); for (const v of all.vehicles) v.far = v.id % 5 !== 0; for (let i = 0; i < 600; i++) all.update(1 / 60); const ms = (performance.now() - t0) / 600;
  check('the whole fleet updates in under 2 ms per frame with a fifth of it close by (node, includes building it)', ms < 2, ms.toFixed(2) + ' ms');
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
