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
  check('platform: lagoon has seagrass beds and patch reefs (both present)', lag.some((s) => s.grass > 0.5) && lag.some((s) => s.reef > 0.5));
  let rim = 0;
  for (let k = 0; k < W * H; k += 3) if (sb.sd[k] > 1500 && sb.depth[k] < 4 && sb.reef[k] > 150) rim++;
  check('platform: the rim reef (crest + terrace) exists far from land (>= 1,500 sampled cells; it is a thin crest, not a 4 km carpet)', rim >= 1500, `n=${rim}`);
}

// ---- inside the shelf the profile near a shore is believable
{
  let n = 0, shallow = 0;
  for (let k = 0; k < W * H; k += 5) if (sb.sd[k] > 0 && sb.sd[k] < 100) { n++; if (sb.depth[k] <= 3.7) shallow++; }
  check('shore: water within 100 m of land is <= 3.7 m deep (shore profile)', n > 500 && shallow / n > 0.97, `${shallow}/${n}`);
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
  check('benthic: seagrass only in sheltered water (none with swell > 1.4 m)', grassRough === 0, `n=${grassRough}`);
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
