// Close-range detail tests — run with: npm test (node test/detail.test.mjs). Checks the pure placement rules of the
// ground detail layer (js/detail.js), the ground cover (js/groundcover.js) and the blowing sand grid, against the baked map.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWorldNode, CLS } from '../js/world.js';
import { layerOfClass, buildDetailWeights, coastBand, WIND } from '../js/detail.js';
import { PALETTE } from '../js/terrain.js';
import { INTO_WIND_DEG, WIND_FROM_DEG } from '../js/wind.js';
import { hash2, cellSlot, MAKERS, TUFT } from '../js/groundcover.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); } else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}
console.log('close-range detail tests');

// ---- layers and weights
check('layers: beach is sand, rock is rock, pavement is pavement', layerOfClass(CLS.BEACH) === 1 && layerOfClass(CLS.ROCK) === 2 && layerOfClass(CLS.PAVE) === 3);
check('layers: sea and open water get no detail', layerOfClass(CLS.SEA) === -1 && layerOfClass(CLS.WATER) === -1);
check('layers: all green classes use the grass layer', [CLS.LAND, CLS.WOOD, CLS.SCRUB, CLS.GRASS, CLS.FARM, CLS.WET, CLS.URBAN, CLS.GOLF, CLS.AIRFIELD].every((c) => layerOfClass(c) === 0));
{
  // 6 cells: sea, then 4 grass cells inland, then a beach touching nothing; the first grass cell touches the sea
  const fake = { L: { w: 7, h: 1 }, cls: Uint8Array.from([CLS.SEA, CLS.GRASS, CLS.GRASS, CLS.GRASS, CLS.GRASS, CLS.BEACH, CLS.PAVE]) };
  const w = buildDetailWeights(fake);
  check('weights: RGBA8, one channel set per cell, none over sea', w.length === 28 && w[0] + w[1] + w[2] + w[3] === 0 && [4, 5, 6, 7].filter((i) => w[i]).length === 1);
  check('weights: the shore band (1-2 cells from the sea) is rock, inland grass stays grass', w[4 + 2] === 255 && w[8 + 2] === 255 && w[12] === 255 && w[16] === 255 && w[21] === 255 && w[27] === 255);
  const band = coastBand(fake, 3);
  check('coastBand: distance in cells from the sea, 0 on sea', band[0] === 0 && band[1] === 1 && band[2] === 2 && band[3] === 3 && band[4] === 0);
}
{
  const [r, g, b] = PALETTE[CLS.BEACH];
  check('palette: beach sand is Bermuda pink (red > blue > green by a clear margin, not yellow)', r > 225 && r - g > 28 && b >= g - 4 && b > 170, `${r},${g},${b}`);
}
{
  const ms = Math.hypot(WIND.x, WIND.z);
  check('wind: a 4 kt breeze (2.06 m/s)', Math.abs(ms - 4 * 0.514444) < 0.01, ms.toFixed(3));
  check('wind: an easterly - blows towards the west along the beach (x < 0, z ~ 0)', WIND.x < -2 && Math.abs(WIND.z) < 0.05, `${WIND.x},${WIND.z}`);
  check('wind: into-wind heading is 090 and matches the sea-state wind', INTO_WIND_DEG === 90 && WIND_FROM_DEG === 90);
}

// ---- hash and ring buffer
{
  let lo = 1, hi = 0, same = true;
  for (let i = -50; i < 50; i++) for (let j = -50; j < 50; j++) { const v = hash2(i, j, 3); lo = Math.min(lo, v); hi = Math.max(hi, v); if (v !== hash2(i, j, 3)) same = false; }
  check('hash2: deterministic and within [0,1) with a good spread', same && lo >= 0 && hi < 1 && lo < 0.01 && hi > 0.99, `${lo} ${hi}`);
  const N = 34, seen = new Set();
  for (let dj = 0; dj < N; dj++) for (let di = 0; di < N; di++) seen.add(cellSlot(-1234 + di, 987 + dj, N));
  check('cellSlot: any N x N window of cells maps to N x N distinct slots (wrapping buffer)', seen.size === N * N);
  check('cellSlot: negative cells wrap correctly', cellSlot(-1, -1, 34) === 33 * 34 + 33 && cellSlot(34, 34, 34) === 0);
}

// ---- placement rules
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
if (!fs.existsSync(dataDir + 'bermuda.json')) { console.log('  --  map rules skipped (run "npm run bake" first)'); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0); }
const world = await loadWorldNode(dataDir);
const ctx = { classAt: (x, z) => world.classAt(x, z), roadAt: (x, z) => world.roadAt(x, z), heightAt: (x, z) => world.landHeight(x, z) };
check('tufts: grass-like classes grow grass, sea and pavement do not', [CLS.LAND, CLS.GRASS, CLS.FARM, CLS.GOLF, CLS.SCRUB, CLS.WET].every((c) => TUFT[c] && TUFT[c].p > 0) && !TUFT[CLS.SEA] && !TUFT[CLS.PAVE] && !TUFT[CLS.BEACH]);

// scan a stretch of the south shore and a lawn for what each rule produces
const count = {}, bad = [];
const cx0 = -11100, cz0 = 11100;
for (let ci = Math.floor((cx0 - 200) / 2); ci < (cx0 + 200) / 2; ci++) for (let cj = Math.floor((cz0 - 200) / 2); cj < (cz0 + 200) / 2; cj++) {
  for (const [k, n] of [['tuft', 5], ['pebble', 1], ['shell', 1], ['weed', 1], ['drift', 1]]) for (let s = 0; s < n; s++) {
    const it = MAKERS[k](ctx, ci, cj, s); if (!it) continue;
    count[k] = (count[k] || 0) + 1;
    const cls = world.classAt(it.x, it.z);
    if (cls === CLS.SEA) bad.push(k + ' on sea');
    if (!(it.x >= ci * 2 - 1e-6 && it.x <= (ci + 1) * 2 + 1e-6 && it.z >= cj * 2 - 1e-6 && it.z <= (cj + 1) * 2 + 1e-6)) bad.push(k + ' outside its cell');
    if (!(it.sx > 0 && it.sy > 0 && it.sz > 0)) bad.push(k + ' bad scale');
    if (it.col && it.col.some((v) => !(v >= 0 && v <= 1.5))) bad.push(k + ' bad colour');
    if ((k === 'shell' || k === 'weed' || k === 'drift') && cls !== CLS.BEACH) bad.push(k + ' off the beach');
    if (k === 'tuft' && world.roadAt(it.x, it.z) > 40) bad.push('tuft on a road');
    if (k === 'tuft' && [[6, 0], [-6, 0], [0, 6], [0, -6]].some(([dx, dz]) => { const c = world.classAt(it.x + dx, it.z + dz); return c === CLS.SEA || c === CLS.BEACH; })) bad.push('tuft within 6 m of the beach or sea');
  }
  for (let c = 0; c < 3; c++) { const it = MAKERS.flower(ctx, ci, cj, 0, c); if (it) { count['flower' + c] = (count['flower' + c] || 0) + 1; if (world.classAt(it.x, it.z) === CLS.SEA) bad.push('flower on sea'); } }
}
check('placement: nothing lands on the sea, outside its cell, off the beach (beach items) or on a road', bad.length === 0, bad.slice(0, 4).join('; '));
check('placement: the shore stretch gets tufts, pebbles, shells and seaweed', ['tuft', 'pebble', 'shell', 'weed'].every((k) => count[k] > 20), JSON.stringify(count));
check('placement: wild flowers appear in all three colours somewhere on the lawns', [0, 1, 2].every((c) => count['flower' + c] > 0), JSON.stringify(count));
check('placement: weed is only near the water line (it needs the sea within 9 m)', (() => { for (let ci = -5600; ci < -5500; ci++) for (let cj = 5500; cj < 5600; cj++) { const it = MAKERS.weed(ctx, ci, cj); if (it) { const near = [[9, 0], [-9, 0], [0, 9], [0, -9]].some(([dx, dz]) => world.classAt(it.x + dx, it.z + dz) === CLS.SEA); if (!near) return false; } } return true; })());
// clumps use the 6 m ring; there are no shrubs or dune grass any more (they looked like pink and green balls, and grass on the sand)
{
  let clumps = 0, onSea = 0, nearBeach = 0;
  for (let ci = -2400; ci < -2200; ci++) for (let cj = 1500; cj < 1700; cj++) for (let s = 0; s < 4; s++) { const b = MAKERS.clump(ctx, ci, cj, s); if (b) { clumps++; if (world.classAt(b.x, b.z) === CLS.SEA) onSea++; } }
  for (let ci = -300; ci < -100; ci++) for (let cj = 1800; cj < 2000; cj++) for (let s = 0; s < 4; s++) { const b = MAKERS.clump(ctx, ci, cj, s); if (b && [[8, 0], [-8, 0], [0, 8], [0, -8]].some(([dx, dz]) => { const c = world.classAt(b.x + dx, b.z + dz); return c === CLS.SEA || c === CLS.BEACH; })) nearBeach++; }
  check('placement: big grass clumps appear inland, never on the sea and not at the shoreline', clumps > 50 && onSea === 0 && nearBeach === 0, `${clumps} ${onSea} ${nearBeach}`);
  let patches = 0, patchBad = 0;
  for (let ci = -300; ci < -100; ci++) for (let cj = 600; cj < 800; cj++) for (let s = 0; s < 2; s++) { const b = MAKERS.patch(ctx, ci, cj, s); if (b) { patches++; const c = world.classAt(b.x, b.z); if (c === CLS.SEA || c === CLS.BEACH || world.roadAt(b.x, b.z) > 40) patchBad++; } }
  check('placement: grass patches (18 m cells, 5x tufts) stay off the sea, beaches and roads', patchBad === 0, patches + ' patches, ' + patchBad + ' bad');
  check('placement: shrubs and dune grass are gone', MAKERS.shrub === undefined && MAKERS.dune === undefined);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
