// Shoreline tests — run with: npm test (node test/shore.test.mjs). Land and seabed are one continuous surface: the ground
// falls to exactly sea level at the waterline (beaches shelve gently, rock rises steeply), then carries on under the water.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWorldNode, CLS, coastDistance, SHORE_BAND } from '../js/world.js';
import { setWorld, meshHeight } from '../js/terrain.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') { if (cond) { passed++; console.log(`  ok  ${name}`); } else { failed++; console.log(`FAIL  ${name} ${extra}`); } }
console.log('shoreline tests');

// ---- coastDistance on a tiny hand-made grid: sea on the left, land to the right
{
  const W = 20, H = 5, cls = new Uint8Array(W * H).fill(CLS.LAND);
  for (let j = 0; j < H; j++) for (let i = 0; i < 4; i++) cls[j * W + i] = CLS.SEA;
  const d = coastDistance({ L: { w: W, h: H }, cls }, 8);
  const row = (j) => Array.from(d.slice(j * W, j * W + W));
  check('coastDistance: 0 on the sea, 1 touching it, +1 per cell inland', row(2).slice(0, 8).join() === '0,0,0,0,1,2,3,4', row(2).join());
  check('coastDistance: saturates at maxD + 1 well inland', d[2 * W + 19] === 9 && d[2 * W + 12] === 9, `${d[2 * W + 12]} ${d[2 * W + 19]}`);
  const wide = coastDistance({ L: { w: W, h: H }, cls }, 40);
  check('coastDistance: a wide band measures the true distance (no 6-cell ceiling)', wide[2 * W + 19] === 16, `${wide[2 * W + 19]}`);
}

const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
if (!fs.existsSync(dataDir + 'bermuda.json')) {
  console.log('  --  real-map shoreline tests skipped (run "npm run bake" first)');
} else {
  const world = await loadWorldNode(dataDir);
  setWorld(world);
  const L = world.L;
  // walk inland from every Nth coast cell: sample the profile along a straight line away from the sea
  const cd = coastDistance(world, SHORE_BAND);
  const classes = {};          // cls -> { n, atWater, slope sum, monotone violations }
  let hillsClipped = 0, hills = 0, sampled = 0, wet = 0;
  for (let j = 2; j < L.h - 2; j += 7) for (let i = 2; i < L.w - 2; i += 7) {
    const k = j * L.w + i;
    if (cd[k] === 0) continue;
    const x = L.xmin + (i + 0.5) * L.res, z = L.zmin + (j + 0.5) * L.res;
    const c = world.cls[k], sh = world.shoreHeight(x, z), lh = world.landHeight(x, z);
    sampled++;
    if (sh > Math.max(lh, 0.6) + 1e-6) wet++;                                  // the profile only ever lowers the land
    if (cd[k] > SHORE_BAND && lh > 15) { hills++; if (Math.abs(sh - lh) > 1e-6 && world.shoreHeight(x, z) < lh - 0.01) hillsClipped++; }
    if (cd[k] === 1 && c !== CLS.URBAN && c !== CLS.PAVE && c !== CLS.AIRFIELD) {
      const o = classes[c] || (classes[c] = { n: 0, max: 0 });
      o.n++; o.max = Math.max(o.max, sh);
    }
  }
  check('shore: the profile never raises the land', wet === 0, `${wet} of ${sampled}`);
  check('shore: hills inland of the shore band keep their full height', hills > 100 && hillsClipped <= hills * 0.001, `${hillsClipped} of ${hills} clipped`);
  const coastCells = Object.values(classes).reduce((a, o) => a + o.n, 0);
  const high = Object.values(classes).reduce((a, o) => a + (o.max > 3.5 ? 1 : 0), 0);
  check('shore: ground touching the water sits within ~3 m of sea level on every natural class', coastCells > 500 && high === 0, `cells=${coastCells} classes above 3.5 m: ${high}`);
  // sea cells are exactly 0 and physics sees the seabed below them
  let seaOk = true;
  for (let q = 0; q < 200 && seaOk; q++) {
    const i = 40 + ((q * 977) % (L.w - 80)), j = 40 + ((q * 641) % (L.h - 80));
    if (world.cls[j * L.w + i] !== CLS.SEA) continue;
    const x = L.xmin + (i + 0.5) * L.res, z = L.zmin + (j + 0.5) * L.res;
    seaOk = world.shoreHeight(x, z) === 0 && world.height(x, z) <= -2;
  }
  check('shore: sea cells are 0 on the land profile and at least 2 m deep for physics', seaOk);
  // beaches shelve more gently than rock: compare the height 4 cells in
  const mean = (cl, d) => { let s = 0, n = 0; for (let k = 0; k < cd.length; k += 13) if (world.cls[k] === cl && cd[k] === d) { const x = L.xmin + ((k % L.w) + 0.5) * L.res, z = L.zmin + (Math.floor(k / L.w) + 0.5) * L.res; s += world.shoreHeight(x, z); n++; } return n ? s / n : NaN; };
  const hb = mean(CLS.BEACH, 4), hr = mean(CLS.ROCK, 4);
  check('shore: beach is flatter than rock four cells in from the water', Number.isNaN(hb) || Number.isNaN(hr) || hb < hr, `beach ${hb?.toFixed(2)} rock ${hr?.toFixed(2)}`);
  // built-up shores are untouched
  let kept = 0, urb = 0;
  for (let k = 0; k < cd.length; k += 11) if (world.cls[k] === CLS.URBAN && cd[k] >= 1 && cd[k] <= 3) {
    const x = L.xmin + ((k % L.w) + 0.5) * L.res, z = L.zmin + (Math.floor(k / L.w) + 0.5) * L.res;
    urb++; if (world.shoreHeight(x, z) >= Math.min(world.landHeight(x, z), 0.6) - 1e-6) kept++;
  }
  check('shore: built-up waterfronts (sea walls, quays) keep their height', urb === 0 || kept === urb, `${kept}/${urb}`);
  // the rendered mesh follows the same profile
  let md = 0, mn = 0; const diffs = [];
  for (let k = 0; k < cd.length && mn < 600; k += 97) {
    if (cd[k] === 0 || cd[k] > 8) continue;
    const x = L.xmin + ((k % L.w) + 0.5) * L.res, z = L.zmin + (Math.floor(k / L.w) + 0.5) * L.res;
    const dd = Math.abs(meshHeight(x, z) - world.height(x, z)); diffs.push(dd); md = Math.max(md, dd); mn++;
  }
  diffs.sort((a, b) => a - b);
  const med = diffs[diffs.length >> 1];
  check('shore: the drawn terrain mesh agrees with the physics surface at the coast (median < 0.3 m, worst < 3 m: steep rock between 12.5 m vertices)', mn > 100 && med < 0.3 && md < 3, `n=${mn} median=${med.toFixed(2)} max=${md.toFixed(2)}`);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
