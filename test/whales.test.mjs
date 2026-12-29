// Humpback whales off the launch beach: body shape, geometry sanity, and a long simulated run on the real depth map.
import { loadWorldNode } from '../js/world.js';
import { buildSeabed, seabedAt } from '../js/seabed.js';
import { createPod, bodyProfile, findPatch, pickWaypoint, mulberry32, whaleDepth, MIN_DEPTH, PATCH, POD } from '../js/whales-plan.js';
import { bodyGeometry, flipperGeometry, flukeGeometry } from '../js/whales.js';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
let passed = 0, failed = 0;
function check(name, ok, info = '') { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('  FAIL ' + name + (info ? '  [' + info + ']' : '')); } }

// ---------------------------------------------------------------- shape
let widest = 0, hmax = 0, mono = true, prev = 0;
for (let u = 0; u <= 1.0001; u += 0.01) { const p = bodyProfile(u); widest = Math.max(widest, p.hw); hmax = Math.max(hmax, p.hh); if (u < 0.4 && p.hw < prev - 1e-9) mono = false; prev = p.hw; }
check('a humpback is stout: widest about 21 % of its length, snout and tail root narrower', widest > 0.095 && widest < 0.12 && hmax > 0.085 && bodyProfile(0).hw === 0 && bodyProfile(1).hw < 0.02 && mono);
check('pod of four: a cow, a calf under half her length, two adults, 12-14 m', POD.length === 4 && POD[1].len < POD[0].len * 0.5 && POD.filter((m) => m.len > 12 && m.len < 14).length === 3);

const geo = { body: bodyGeometry(), flipper: flipperGeometry(), fluke: flukeGeometry() };
let nan = 0, unit = 0, tris = {}, colOK = true;
for (const [k, g] of Object.entries(geo)) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color');
  tris[k] = g.index ? g.index.count / 3 : p.count / 3;
  if (!c || c.count !== p.count) colOK = false;
  for (let i = 0; i < p.count; i++) { if (![p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)].every(Number.isFinite)) nan++; else if (Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) > 1e-3 && Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 1e-6) unit++; }
}
check('no NaN in any whale geometry, every vertex has a colour', nan === 0 && colOK, nan + ' bad');
check('normals are unit length', unit === 0, unit + ' bad');
geo.body.computeBoundingBox(); const bb = geo.body.boundingBox;
check('body is one unit long (snout +0.40, tail root -0.40) and fits inside a 0.3-wide, 0.3-tall box', bb.max.z > 0.39 && bb.max.z < 0.42 && bb.min.z > -0.41 && bb.max.x < 0.15 && bb.min.x > -0.15 && bb.max.y < 0.17 && bb.min.y > -0.15);
geo.fluke.computeBoundingBox(); const fb = geo.fluke.boundingBox;
check('flukes span about a third of the body length', fb.max.x - fb.min.x > 0.28 && fb.max.x - fb.min.x < 0.36);
geo.flipper.computeBoundingBox(); const pb = geo.flipper.boundingBox;
check('a flipper is about 30 % of the body length', pb.max.x > 0.28 && pb.max.x < 0.33);
check('triangle budget per whale (body, 2 flippers, flukes) under 3000', tris.body + 2 * tris.flipper + tris.fluke < 3000, JSON.stringify(tris));

// ---------------------------------------------------------------- the pod on the real depth map
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
if (!fs.existsSync(dataDir + 'bermuda.json')) { console.log('  --  pod checks skipped (run "npm run bake" first)'); }
else {
  const w = await loadWorldNode(dataDir), sb = buildSeabed(w);
  const depthAt = (x, z) => whaleDepth(w.classAt(x, z) === 0, seabedAt(sb, x, z));       // 0 on land and on reef
  const home = w.computeBeachStart();
  const hd = home.headingDeg * Math.PI / 180, prefer = Math.atan2(-Math.cos(hd), Math.sin(hd));
  const s = findPatch(depthAt, home, prefer);
  const sd = Math.hypot(s.x - home.x, s.z - home.z);
  check('the pod starts in open water, clear of reef, 0.8-1.4 km off the launch beach', depthAt(s.x, s.z) >= MIN_DEPTH && sd > 800 && sd < 1400, depthAt(s.x, s.z) + ' m, ' + Math.round(sd) + ' m out');
  check('MIN_DEPTH is about 50 ft', MIN_DEPTH * 3.28 > 45 && MIN_DEPTH * 3.28 < 55);

  const run = (seed, seconds) => {
    const pod = createPod({ seed, depthAt, home, prefer });
    const r = { minWhale: 99, minPod: 99, maxY: -99, maxFlyY: 0, maxV: 0, maxSep: 0, maxHome: 0, blows: 0, splashes: 0, tail: [], nearest: 1e9 };
    for (let t = 0; t < seconds; t += 0.1) {
      pod.update(0.1);
      for (const e of pod.drain()) { if (e.type === 'blow') r.blows++; else r.splashes++; }
      r.minPod = Math.min(r.minPod, depthAt(pod.x, pod.z)); r.maxHome = Math.max(r.maxHome, Math.hypot(pod.x - home.x, pod.z - home.z)); r.nearest = Math.min(r.nearest, Math.hypot(pod.x - home.x, pod.z - home.z));
      for (const wh of pod.whales) {
        r.minWhale = Math.min(r.minWhale, depthAt(wh.x, wh.z)); r.maxV = Math.max(r.maxV, wh.v); r.maxSep = Math.max(r.maxSep, Math.hypot(wh.x - pod.x, wh.z - pod.z));
        if (wh.state === 'fly') r.maxFlyY = Math.max(r.maxFlyY, wh.y); else r.maxY = Math.max(r.maxY, wh.y);
      }
    }
    r.stats = pod.stats; r.pod = pod; return r;
  };
  const a = run(11, 3600);
  check('over an hour the pod never enters water shallower than about 46 ft, or over a reef', a.minPod >= MIN_DEPTH - 0.4 && a.minWhale >= MIN_DEPTH - 0.8, 'pod ' + a.minPod + ' whale ' + a.minWhale);
  check('only a breach takes a whale out of the water', a.maxY <= -0.04, 'max y ' + a.maxY.toFixed(2));
  check('a breach clears the water by 1.5-6 m (centre of the whale)', a.maxFlyY > 1.5 && a.maxFlyY < 6, a.maxFlyY.toFixed(2));
  check('the pod keeps together (every whale within 80 m of the pod centre) and swims at no more than 5 m/s', a.maxSep < 80 && a.maxV <= 5.01, a.maxSep.toFixed(0) + ' m, ' + a.maxV.toFixed(1) + ' m/s');
  check('the pod stays 0.8-1.7 km from the launch beach all hour', a.maxHome < 1700 && a.nearest > 800, 'max ' + Math.round(a.maxHome) + ', nearest ' + Math.round(a.nearest));
  const st = a.stats;
  check('in an hour: blows every few seconds, several sounding dives, at least one spy-hop and one breach', st.blows > 200 && st.flukes >= 4 && st.spyhops >= 1 && st.breaches >= 1, JSON.stringify(st));
  check('breaches are rare (under one a minute across the pod)', st.breaches < 60, st.breaches + '');
  const b = run(11, 600), c = run(11, 600);
  check('the simulation is deterministic for a given seed', Math.abs(b.pod.x - c.pod.x) < 1e-9 && Math.abs(b.pod.whales[2].z - c.pod.whales[2].z) < 1e-9);
  const far = [1, 2, 3, 4].map((seed) => { const p = createPod({ seed, depthAt, home, prefer }); let d = 0; for (let t = 0; t < 3600; t += 0.1) { const x = p.x, z = p.z; p.update(0.1); d += Math.hypot(p.x - x, p.z - z); } return d; });
  check('the pod keeps moving (over 3 km swum in an hour, four other seeds)', Math.min(...far) > 3000, far.map(Math.round).join());
  const rng = mulberry32(3); let wpOK = 0, wpN = 0;
  for (let i = 0; i < 40; i++) { const wp = pickWaypoint(rng, depthAt, s, PATCH, s); if (wp) { wpN++; if (wp.depth >= MIN_DEPTH && depthAt(wp.x, wp.z) >= MIN_DEPTH) wpOK++; } }
  check('every waypoint is in water of the minimum depth or deeper', wpN > 30 && wpOK === wpN, wpOK + '/' + wpN);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
