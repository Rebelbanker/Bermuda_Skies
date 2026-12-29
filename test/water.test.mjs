// Seabed / sea-state tests — run with: npm test (node test/water.test.mjs). Needs the baked map (data/);
// skipped without it. Checks the data the water renderer (js/water.js) is built from: real platform depths,
// reef flats, generated south-shore reefs, and above all that the south shore is rough and the north lagoon calm.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWorldNode, CLS } from '../js/world.js';
import { buildSeabed, seabedAt, SWELL_H0, DEPTH_MAX } from '../js/seabed.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : NaN; };

console.log('seabed + sea-state tests');
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
if (!fs.existsSync(dataDir + 'bermuda.json')) {
  console.log('  --  skipped (run "npm run bake" first)');
  process.exit(0);
}
const world = await loadWorldNode(dataDir);
const t0 = performance.now();
const sb = buildSeabed(world);
const ms = performance.now() - t0;
const { W, H } = sb.stats;
const B = world.B;

// ---- grid + value sanity
check('seabed: grid is the bathymetry box at 50 m', W === B.w * 2 && H === B.h * 2 && sb.box.res === 50, `${W}x${H}`);
check(`seabed: builds in < 6 s (this run ${(ms / 1000).toFixed(1)} s)`, ms < 6000);
{
  let bad = 0, minD = 1e9, maxD = 0;
  for (let k = 0; k < W * H; k++) {
    const d = sb.depth[k];
    if (!Number.isFinite(d) || d < 0) bad++;
    if (sb.sd[k] > 0) { minD = Math.min(minD, d); maxD = Math.max(maxD, d); }
  }
  check('seabed: every depth is finite and >= 0', bad === 0, `bad=${bad}`);
  check('seabed: water is never shallower than 0.25 m', minD >= 0.25 - 1e-6, `min=${minD}`);
  check('seabed: the 8-bit depth encoding covers the shallow platform (DEPTH_MAX 160 m)', DEPTH_MAX === 160);
  check('seabed: open ocean is deep (> 150 m for 78 % of cells > 12 km from land; the rest is the platform)', (() => {
    let n = 0, deep = 0;
    for (let k = 0; k < W * H; k += 7) if (sb.sd[k] > 12000) { n++; if (sb.depth[k] > 150) deep++; }
    return n > 1000 && deep / n > 0.78;
  })());
}

// ---- the real platform shape: a shallow lagoon + rim, with the island on its south-east edge
{
  const lag = [];
  for (let z = -12000; z <= -5000; z += 200) for (let x = -14000; x <= -3000; x += 200) {
    const s = seabedAt(sb, x, z);
    if (s.depth >= 5 && s.depth <= 25) lag.push(s);
  }
  check('platform: the north lagoon is 5-25 m deep over a large area (>= 300 samples)', lag.length >= 300, `n=${lag.length}`);
  // the real survey maps seagrass beds along the shores and sounds (1997 survey), patch reefs all over the lagoon
  check('platform: the lagoon has patch reefs', lag.some((s) => s.reef > 0.5));
  let rim = 0;
  for (let k = 0; k < W * H; k += 3) if (sb.sd[k] > 1500 && sb.depth[k] < 4 && sb.reef[k] > 150) rim++;
  check('platform: the rim reef (crest + terrace) exists far from land (>= 1,500 sampled cells; it is a thin crest, not a 4 km carpet)', rim >= 1500, `n=${rim}`);
}

// ---- inside the shelf the profile near a shore is believable
{
  let n = 0, shallow = 0;
  for (let k = 0; k < W * H; k += 5) if (sb.sd[k] > 0 && sb.sd[k] < 100) { n++; if (sb.depth[k] <= 3.7) shallow++; }
  // generated profile: ~97 % shallower than 3.7 m. Real contours: harbour channels, dredged docks and steep rocky shores are deeper.
  const lim = world.real ? 0.6 : 0.97;
  check(`shore: water within 100 m of land is <= 3.7 m deep (shore profile, >= ${Math.round(lim * 100)} %)`, n > 500 && shallow / n > lim, `${shallow}/${n}`);
}

// ---- the point of the exercise: rough south shore, calm north atoll
{
  // south shore: water 300-1500 m south of beaches that face south (land to the north, open water to the south)
  const L = world.L, south = [];
  for (let j = 0; j < L.h; j += 4) for (let i = 0; i < L.w; i += 4) {
    if (world.cls[j * L.w + i] !== CLS.BEACH) continue;
    const x = L.xmin + i * L.res, z = L.zmin + j * L.res;
    if (world.classAt(x, z + 400) !== CLS.SEA || world.classAt(x, z + 2500) !== CLS.SEA) continue;
    if (world.classAt(x, z - 400) === CLS.SEA) continue;
    for (const d of [400, 800, 1200]) south.push(seabedAt(sb, x, z + d));
  }
  const lagoon = [];
  for (let z = -12000; z <= -5000; z += 250) for (let x = -14000; x <= -3000; x += 250) {
    const s = seabedAt(sb, x, z);
    if (s.depth >= 5 && s.depth <= 25) lagoon.push(s);
  }
  check('south shore: found south-facing beaches to sample', south.length > 30, `n=${south.length}`);
  const sw = mean(south.map((s) => s.swell)), lw = mean(lagoon.map((s) => s.swell));
  const sc = mean(south.map((s) => s.chop)), lc = mean(lagoon.map((s) => s.chop));
  check(`sea state: south-shore swell is heavy (mean ${sw.toFixed(2)} m >= 1.3 m)`, sw >= 1.3);
  check(`sea state: north lagoon swell is nearly flat (mean ${lw.toFixed(2)} m <= 0.35 m)`, lw <= 0.35);
  check(`sea state: south swell is at least 4x the lagoon's (${(sw / lw).toFixed(1)}x)`, sw / lw >= 4);
  check(`sea state: south chop (${sc.toFixed(2)} m) is at least 2x the lagoon's (${lc.toFixed(2)} m)`, sc / lc >= 2);
  check('sea state: no swell exceeds the open-water height', sb.swell.every((v) => v / 255 * 2.4 <= SWELL_H0 + 0.02));
  const ssurf = mean(south.map((s) => s.surf)), lsurf = mean(lagoon.map((s) => s.surf));
  check(`surf: south-shore surf zone is active (mean ${ssurf.toFixed(2)}) and the lagoon has none (${lsurf.toFixed(3)})`, ssurf > 0.08 && lsurf < 0.02);
  let nearShore = 0;
  for (let k = 0; k < W * H; k += 2) if (sb.sd[k] > 0 && sb.sd[k] < 300 && sb.swell[k] > 106) nearShore++;   // swell byte 106 = 1.0 m
  check('surf: plenty of exposed shore water (> 800 samples within 300 m of land with swell > 1.0 m)', nearShore > 800, `n=${nearShore}`);
}

// ---- generated south-shore reef: ridge + boilers, only where it is exposed
{
  let boilerLike = 0, exposedShallowOffshore = 0, sheltered = 0;
  for (let k = 0; k < W * H; k++) {
    if (sb.sd[k] > 400 && sb.sd[k] < 3000 && sb.depth[k] < 4 && sb.reef[k] > 200) {
      if (sb.swell[k] > 120) exposedShallowOffshore++; else sheltered++;
      boilerLike++;
    }
  }
  check('reefs: breaking reef heads / ridge exist on the exposed shelf (> 300 cells)', exposedShallowOffshore > 300, `n=${exposedShallowOffshore}`);
  check('reefs: generated shelf reefs are mostly on exposed water', exposedShallowOffshore > 0 && exposedShallowOffshore / Math.max(1, boilerLike) > 0.2);
  void sheltered;
}

// ---- benthic classes obey their rules
{
  let grassDeep = 0, grassRough = 0, grassBeach = 0, nGrass = 0;
  for (let k = 0; k < W * H; k++) {
    if (sb.grass[k] > 40) {
      nGrass++;
      if (sb.depth[k] > 25) grassDeep++;
      if (sb.swell[k] > 150) grassRough++;
    }
  }
  check('benthic: seagrass only in shallow water (none deeper than 25 m)', nGrass > 5000 && grassDeep === 0, `n=${nGrass} deep=${grassDeep}`);
  // generated seagrass is strictly sheltered; the surveyed beds include a handful of cells on exposed coasts
  check('benthic: seagrass only in sheltered water (swell > 1.4 m on < 1 % of seagrass cells)', grassRough <= (world.real ? 0.01 * nGrass : 0), `n=${grassRough}`);
  check('benthic: reef + grass weights never exceed 1 together', (() => { for (let k = 0; k < W * H; k += 5) if (sb.reef[k] + sb.grass[k] > 262) return false; return true; })());
  void grassBeach;
}

// ---- determinism + lookups
{
  const again = buildSeabed(world);
  let same = true;
  for (let k = 0; k < W * H; k += 3) if (again.depth[k] !== sb.depth[k] || again.reef[k] !== sb.reef[k] || again.swell[k] !== sb.swell[k]) { same = false; break; }
  check('seabed: deterministic (two builds identical)', same);
  const o = seabedAt(sb, 1e6, 1e6);
  check('seabed: lookups outside the box return open-ocean defaults', o.inside === false && o.depth > 100);
  check('seabed: a real survey layer in world.seabed wins', (() => { const w2 = { seabed: { tag: 1 } }; return buildSeabed(w2).tag === 1; })());
}

// ---- real survey layers (data/sbDepth, sbBenthic, wcolor): government 5 m contours + reef zones + Sentinel-2 colour
if (world.real) {
  const R = world.real;
  const col = (x, z) => { const i = Math.floor((x - R.xmin) / R.colorRes), j = Math.floor((z - R.zmin) / R.colorRes), k = (j * R.colorW + i) * 3; return [R.color[k], R.color[k + 1], R.color[k + 2]]; };
  check('real: colour map covers the same box as the seabed (25 m)', R.colorW === W * 2 && R.colorH === H * 2 && R.color.length === R.colorW * R.colorH * 3);
  check('real: depth map is the seabed grid', R.depth.length === W * H && R.benthic.length === W * H * 4);
  // the colour map must look like water: blue-dominant everywhere over the sea, dark in the open ocean, brighter on the platform
  let blue = 0, n = 0, oceanSum = 0, nOcean = 0, lagSum = 0, nLag = 0;
  for (let k = 0; k < W * H; k += 11) {
    if (sb.sd[k] <= 0) continue;
    const x = sb.box.xmin + ((k % W) + 0.5) * 50, z = sb.box.zmin + (Math.floor(k / W) + 0.5) * 50;
    const [r, g, b] = col(x, z); n++;
    if (b >= r && b >= g * 0.8) blue++;
    if (sb.depth[k] > 150) { oceanSum += r + g + b; nOcean++; }
    if (sb.depth[k] > 8 && sb.depth[k] < 22 && sb.sd[k] > 1500) { lagSum += r + g + b; nLag++; }
  }
  check('real: sea colours are blue-dominant (>= 95 % of water cells)', blue / n > 0.95, `${(100 * blue / n).toFixed(1)} %`);
  check('real: open ocean is dark navy (mean r+g+b < 130)', oceanSum / nOcean < 130, `${(oceanSum / nOcean).toFixed(0)}`);
  check('real: the lagoon is a lighter blue than the open ocean (>= 1.5x)', lagSum / nLag > 1.5 * oceanSum / nOcean, `${(lagSum / nLag).toFixed(0)} vs ${(oceanSum / nOcean).toFixed(0)}`);
  // real reef zones: rim reef crest is awash, boiler reefs break, lagoon patch reefs are mapped
  let rimShallow = 0, rimN = 0, reefLag = 0;
  for (let k = 0; k < W * H; k++) {
    if (R.benthic[k * 4 + 2] > 200 && sb.sd[k] > 1500) { rimN++; if (sb.depth[k] < 5) rimShallow++; }
    if (R.benthic[k * 4] > 200 && sb.depth[k] > 5 && sb.depth[k] < 25 && sb.sd[k] > 1500) reefLag++;
  }
  check('real: the rim reef (survey polygon) is a shallow crest (> 95 % of its cells < 5 m)', rimN > 5000 && rimShallow / rimN > 0.95, `${rimShallow}/${rimN}`);
  check('real: lagoon patch reefs are mapped (> 3,000 cells)', reefLag > 3000, `n=${reefLag}`);
  // depths follow the surveyed contours: the platform slope drops steeply; the lagoon floor is 10-25 m
  const dAt = (x, z) => seabedAt(sb, x, z).depth;
  check('real: lagoon floor mid-platform is 8-25 m', dAt(-9000, -7000) > 8 && dAt(-9000, -7000) < 25, `${dAt(-9000, -7000).toFixed(1)}`);
  check('real: south of the island the sea is deep within 6 km (> 150 m at 14 km)', dAt(-8000, 20000) > 150, `${dAt(-8000, 20000).toFixed(0)}`);
}

// ---- sheltered harbours are calm: no breaking surf along their shores (the renderer draws no whitewash where exposure is low)
{
  const regions = [['Hamilton Harbour', -11200, -8800, 7300, 9000], ['Great Sound', -13500, -10800, 5300, 7600], ['Dockyard / Grassy Bay', -15600, -13800, 3800, 5600]];
  for (const [name, x0, x1, z0, z1] of regions) {
    let n = 0, rough = 0;
    for (let j = 0; j < sb.stats.H; j++) for (let i = 0; i < sb.stats.W; i++) {
      const k = j * sb.stats.W + i, d = sb.sd[k];
      if (d <= 0 || d > 60) continue;
      const x = sb.box.xmin + (i + 0.5) * sb.box.res, z = sb.box.zmin + (j + 0.5) * sb.box.res;
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      n++; if (sb.surf[k] > 40 || sb.swell[k] > 40) rough++;
    }
    check(`calm: ${name} shore water has no surf or swell (${rough}/${n} rough cells)`, n > 50 && rough / n < 0.03, `${rough}/${n}`);
  }
  // ...while the exposed south shore still breaks
  let n = 0, surfy = 0;
  for (let j = 0; j < sb.stats.H; j++) for (let i = 0; i < sb.stats.W; i++) {
    const k = j * sb.stats.W + i, d = sb.sd[k]; if (d <= 0 || d > 60) continue;
    const x = sb.box.xmin + (i + 0.5) * sb.box.res, z = sb.box.zmin + (j + 0.5) * sb.box.res;
    if (x < -9000 || x > -3500 || z < 8200) continue;
    n++; if (sb.surf[k] > 40) surfy++;
  }
  check('calm: the exposed south shore still has surf', n > 50 && surfy / n > 0.25, `${surfy}/${n}`);
}

// ---- real navigation data (data/navaids.json): marks, lights, wrecks, moorings, ferries
if (world.nav) {
  const nav = world.nav, { lampOn } = await import('../js/seamarks.js');
  const inBox = (o) => o.x > B.xmin && o.x < B.xmin + B.w * B.res && o.z > B.zmin && o.z < B.zmin + B.h * B.res;
  check('nav: 200+ navigation aids, all inside the map', nav.aids.length >= 200 && nav.aids.every(inBox), `n=${nav.aids.length}`);
  check('nav: every kind of mark is present (can, cone, pillar, stake, beacon, tower)', ['can', 'cone', 'pillar', 'stake', 'beacon', 'tower'].every((k) => nav.aids.some((a) => a.k === k)));
  check('nav: lit marks carry a parsed characteristic (colour, group, period)', nav.aids.filter((a) => a.l).length >= 40 && nav.aids.filter((a) => a.l).every((a) => 'WRGY'.includes(a.l[0]) && a.l[1] >= 1 && a.l[2] > 0));
  check('nav: surveyed wrecks (38) and ferry routes are loaded', nav.wrecks.length === 38 && nav.ferries.length >= 3);
  check('nav: moorings are in the water (>= 5,000, none on land)', nav.moorings.length >= 10000 && (() => { for (let i = 0; i < nav.moorings.length; i += 2) if (world.classAt(nav.moorings[i], nav.moorings[i + 1]) !== CLS.SEA) return false; return true; })());
  // light patterns: Gp Fl (2) every 20 s has two flashes in a 20 s period; iso is half on
  const gp = [0.1, 0.7, 1.3, 1.9, 5, 10, 19].map((t) => lampOn(['W', 2, 20, 0], t));
  check('nav: a group-flashing (2) light shows two flashes then dark', gp[0] && gp[2] && !gp[1] && !gp[3] && !gp[4] && !gp[5] && !gp[6], JSON.stringify(gp));
  const on = Array.from({ length: 100 }, (_, i) => lampOn(['G', 1, 4, 1], i * 0.04)).filter(Boolean).length;
  check('nav: an isophase light is on half the time', on === 50, `${on}/100`);
  check('nav: lamps are periodic', lampOn(['R', 1, 4, 0], 0.1) === lampOn(['R', 1, 4, 0], 4.1) && lampOn(['R', 1, 4, 0], 0.1) !== lampOn(['R', 1, 4, 0], 2.1));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
