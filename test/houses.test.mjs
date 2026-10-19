// Houses: shape choice, geometry sanity at every level of detail, and the size-on-screen thresholds.
import { loadWorldNode } from '../js/world.js';
import { VARIANTS, planHouse, lodFor, isFlat, NEAR_PX, MID_PX, FAR_PX } from '../js/houses-plan.js';
import { buildHouseGeometry } from '../js/houses.js';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
let passed = 0, failed = 0;
function check(name, ok, info = '') { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('  FAIL ' + name + (info ? '  [' + info + ']' : '')); } }

// ---------------------------------------------------------------- geometry
const tris = {};
let badNormals = 0, nan = 0, outOfBox = 0, roofDown = 0, wallInward = 0, wallTilted = 0;
const bbox = {};
for (const name of VARIANTS) {
  tris[name] = {}; bbox[name] = {};
  for (const lod of [1, 2, 3]) {
    const g = buildHouseGeometry(name, lod), p = g.attributes.position, nrm = g.attributes.normal, part = g.attributes.aPart;
    tris[name][lod] = g.userData.tris;
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9, z0 = 9, z1 = -9;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (![x, y, z, nrm.getX(i), nrm.getY(i), nrm.getZ(i)].every(Number.isFinite)) nan++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      const len = Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
      if (Math.abs(len - 1) > 1e-3) badNormals++;
      if (part.getX(i) > 0.5) { if (nrm.getY(i) < -1e-3) roofDown++; }                         // roof faces point up or out, never down
      else {
        if (Math.abs(nrm.getY(i)) > 1e-3) wallTilted++;                                          // walls are vertical
        // a wall's normal points away from the middle of the footprint (rect shapes; the L is concave so only axis-aligned is checked)
        if (name !== 'ell' && (nrm.getX(i) * x + nrm.getZ(i) * z) <= 0) wallInward++;
      }
    }
    bbox[name][lod] = [x0, x1, y0, y1, z0, z1];
    if (x0 < -0.57 || x1 > 0.57 || z0 < -0.57 || z1 > 0.57 || y0 < -0.1 || y1 > 1.0001) outOfBox++;
  }
}
check('no NaN in any house geometry', nan === 0, nan + ' bad values');
check('all normals are unit length', badNormals === 0, badNormals + ' bad');
check('roof faces never point down', roofDown === 0, roofDown + ' down');
check('walls are vertical and face outward', wallTilted === 0 && wallInward === 0, wallTilted + ' tilted, ' + wallInward + ' inward');
check('every shape stays inside the footprint plus the eave overhang and below the peak', outOfBox === 0, outOfBox + ' out');
// level of detail: more triangles closer, the same outline at every level (so nothing visibly pops when it switches)
let monotone = true, sameOutline = true;
for (const name of VARIANTS) {
  if (name === 'shed') continue;
  if (!(tris[name][1] < tris[name][2] && tris[name][2] <= tris[name][3])) monotone = false;   // (a flat roof has the same parapet at mid and near range)
  for (const lod of [2, 3]) {
    const a = bbox[name][1], b = bbox[name][lod];
    for (let k of [0, 1, 4, 5]) if (Math.abs(a[k] - b[k]) > 1e-6 && !(name === 'flat')) sameOutline = false;   // x and z extents (fascia / parapet only change y or the flat slab's inset)
    if (Math.abs(a[3] - b[3]) > 1e-6) sameOutline = false;                                                    // same peak
  }
}
check('more triangles at each closer level of detail (never fewer)', monotone, JSON.stringify(tris));
check('every level of a shape has the same outline and peak', sameOutline);
check('triangle budget per building: far <= 34, mid <= 100, near <= 190', VARIANTS.every((n) => tris[n][1] <= 34 && tris[n][2] <= 100 && tris[n][3] <= 190), JSON.stringify(tris));

// ---------------------------------------------------------------- size on screen
check('a building under about one pixel is not drawn', lodFor(FAR_PX * 0.9) === 0 && lodFor(FAR_PX * 1.1) === 1);
check('levels switch at the pixel thresholds', lodFor(MID_PX * 1.1) === 2 && lodFor(NEAR_PX * 1.1) === 3 && lodFor(MID_PX * 0.9) === 1 && lodFor(NEAR_PX * 0.9) === 2);
check('hysteresis: it stays at the closer level a little past the threshold', lodFor(NEAR_PX * 0.95, 3) === 3 && lodFor(NEAR_PX * 0.95, 2) === 2 && lodFor(MID_PX * 0.95, 2) === 2 && lodFor(MID_PX * 0.95, 1) === 1);
const uPx = 0.00067;                                   // one pixel on a 16-inch retina screen, 74 degrees up and down
const house = 15;
check('a 15 m house is full detail inside about 160 m, mid to about 1.2 km, drawn to about 18 km', lodFor(house / (150 * uPx)) === 3 && lodFor(house / (170 * uPx)) === 2 && lodFor(house / (1.1e3 * uPx)) === 2 && lodFor(house / (1.4e3 * uPx)) === 1 && lodFor(house / (17e3 * uPx)) === 1 && lodFor(house / (21e3 * uPx)) === 0);
let nonMono = 0, prev = 9; for (let d = 5; d < 3e4; d *= 1.07) { const l = lodFor(house / (d * uPx)); if (l > prev) nonMono++; prev = l; }
check('the level only ever drops as you move away', nonMono === 0);

// ---------------------------------------------------------------- the real buildings
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
if (!fs.existsSync(dataDir + 'bermuda.json')) { console.log('  --  real-building checks skipped (run "npm run bake" first)'); }
else {
  const w = await loadWorldNode(dataDir), bd = w.buildings, n = w.nBuildings;
  const cnt = Object.fromEntries(VARIANTS.map((v) => [v, 0]));
  let again = 0, flatOld = 0, flatNew = 0, chim = 0, plants = 0, badRoof = 0, farTris = 0, nearTris = 0, flatWithChimney = 0, smallEll = 0, ellN = 0;
  for (let i = 0; i < n; i++) {
    let ww = bd[i * 7 + 2], dd = bd[i * 7 + 3]; const h = bd[i * 7 + 5], type = bd[i * 7 + 6];
    if (dd > ww) [ww, dd] = [dd, ww];
    const p = planHouse(i, ww, dd, h, type), p2 = planHouse(i, ww, dd, h, type), name = VARIANTS[p.variant];
    cnt[name]++;
    if (p.variant !== p2.variant || p.roofH !== p2.roofH) again++;
    const area = ww * dd;
    if (area >= 380 || type === 4 || (area >= 240 && type !== 0 && type !== 5)) flatOld++;
    if (name === 'flat') flatNew++;
    if (p.chimney) { chim++; if (name === 'flat') flatWithChimney++; }
    if (p.plant) plants++;
    if (!(p.roofH >= 0.55 && p.roofH <= 2.7)) badRoof++;
    if (name === 'ell') { ellN++; if (area < 110) smallEll++; }
    farTris += tris[name][1]; nearTris += tris[name][3];
  }
  check('shape choice is deterministic', again === 0);
  check('the same buildings get a flat roof as before (hotels, offices, big sheds)', flatOld === flatNew, flatOld + ' vs ' + flatNew);
  check('every shape is used', VARIANTS.every((v) => cnt[v] > 0), JSON.stringify(cnt));
  check('a good share of houses are L-shaped with a lower wing, none of them small', ellN > n * 0.05 && ellN < n * 0.30 && smallEll === 0, ellN + ' ell, ' + smallEll + ' small');
  check('most pitched roofs have a chimney, none on flat roofs', chim > n * 0.30 && flatWithChimney === 0, chim + ' chimneys');
  check('some flat roofs have a plant room', plants > 0 && plants < flatNew, plants + ' plant rooms');
  check('roof rise is 0.55 to 2.7 m', badRoof === 0, badRoof + ' bad');
  check('everything drawn far costs under 600 k triangles (the old boxes were about 510 k)', farTris < 600e3, Math.round(farTris / 1000) + ' k');
  check('a building near the camera costs under 190 triangles', nearTris / n < 190, Math.round(nearTris / n) + ' avg');
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
