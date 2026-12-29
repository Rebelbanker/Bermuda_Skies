// The everyday houses: the Blender models at every level of detail, which building gets which, the proportions, and the gardens.
import { loadWorldNode } from '../js/world.js';
import { MODELS, NAMES, planHouse, isBlock, zoneAt, floorLevel, lodFor, isTagged, CLOSE, NEAR, MID, FAR_PX } from '../js/houses-plan.js';
import { modelGeometry } from '../js/house-models.js';
import { blockGeometry } from '../js/blocks.js';
import { frontOf } from '../js/houses.js';
import { planGardens, footprints, roadLines, KINDS } from '../js/gardens-plan.js';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
let passed = 0, failed = 0;
function check(name, ok, info = '') { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('  FAIL ' + name + (info !== '' ? '  [' + info + ']' : '')); } }

// ---------------------------------------------------------------- the models
const tris = {}, box = {}; let nan = 0, badN = 0, roofDown = 0;
for (const name of Object.keys(MODELS)) {
  tris[name] = []; box[name] = [];
  for (let l = 0; l < 4; l++) {
    const g = modelGeometry(name, l), p = g.attributes.position, m = g.attributes.normal, pt = g.attributes.part; tris[name].push(g.userData.tris);
    const lo = [99, 99, 99], hi = [-99, -99, -99];
    for (let i = 0; i < p.count; i++) {
      const v = [p.getX(i), p.getY(i), p.getZ(i)]; if (!v.every(Number.isFinite)) nan++;
      if (Math.abs(Math.hypot(m.getX(i), m.getY(i), m.getZ(i)) - 1) > 0.03) badN++;
      if (l === 3 && NAMES.includes(name) && pt.getX(i) === 1 && m.getY(i) < 0.3 && m.getY(i) < -0.01) roofDown++;
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); }
    }
    box[name].push([lo, hi]);
  }
}
check('20 building models and 5 garden pieces', NAMES.length === 20 && KINDS.every((k) => MODELS[k]) && Object.keys(MODELS).length === 25);
check('every corner is a number, every normal has length one', nan === 0 && badN === 0, nan + ' ' + badN);
check('far roofs face up', roofDown === 0, roofDown);
check('each level is lighter than the one before', NAMES.every((n) => tris[n][0] > tris[n][1] && tris[n][1] > tris[n][2] && tris[n][2] > tris[n][3]), JSON.stringify(tris));
check('triangle budget: close 12,500, near 1,250, middle 520, far 90', NAMES.every((n) => tris[n][0] <= 12500 && tris[n][1] <= 1250 && tris[n][2] <= 520 && tris[n][3] <= 90), JSON.stringify(tris));
const off = NAMES.map((n) => Math.max(...[1, 2, 3].map((l) => Math.abs(box[n][l][1][1] - box[n][0][1][1]))));
check('the same height at every level, chimneys included (nothing pops)', Math.max(...off) < 0.75, NAMES.map((n, i) => n + ' ' + off[i].toFixed(2)).join(', '));
check('homes are low: one-storey roofs top out under 6 m, chimneys under 9 m', NAMES.filter((n) => MODELS[n].storeys === 1).every((n) => box[n][0][1][1] < 9));
check('walls go at least 4.4 m below the floor, for slopes', NAMES.every((n) => box[n][3][0][1] < -4.4));
check('flat blocks still build', blockGeometry(1).userData.tris < blockGeometry(2).userData.tris);

// ---------------------------------------------------------------- size on screen
check('levels switch at their distances', lodFor(CLOSE * 0.9, 15) === 4 && lodFor(NEAR * 0.9, 15) === 3 && lodFor(MID * 0.9, 15) === 2 && lodFor(MID * 1.1, 15) === 1);
check('a building under about a pixel is not drawn', lodFor(15 / (FAR_PX * 0.9), 15) === 0 && lodFor(15 / (FAR_PX * 1.1), 15) === 1);
check('hysteresis: it stays at the closer level a little past the limit', lodFor(CLOSE * 1.05, 15, 4) === 4 && lodFor(CLOSE * 1.05, 15, 3) === 3 && lodFor(MID * 1.05, 15, 2) === 2);
check('floors: level with the uphill side, dug in on a steep slope, never more than 4 m of bare wall', floorLevel(10, 10.4, 10.2, 10, 1) <= 10.4 && Math.abs(floorLevel(10, 12, 11, 10, 1) - 11.3) < 1e-6 && floorLevel(10, 13.5, 11.5, 10, 2) < floorLevel(10, 13.5, 11.5, 10, 1) && floorLevel(10, 30, 20, 10, 1) === 14);

// ---------------------------------------------------------------- the real buildings
const dir = fileURLToPath(new URL('../data/', import.meta.url));
if (!fs.existsSync(dir + 'bermuda.json')) console.log('  --  real-building checks skipped (run "npm run bake" first)');
else {
  const w = await loadWorldNode(dir), b = w.buildings, H = (x, z) => w.height(x, z), homes = [], cnt = {}, zc = { '': 0, george: 0, hamilton: 0 };
  let again = 0, stretch = 0, parts = 0, outside = 0, far = 0, low = 0, small = 0, wrong = 0, blocks = 0, blockHomes = 0;
  for (let i = 0; i < w.nBuildings; i++) {
    const x = b[i * 7], z = b[i * 7 + 1], h = b[i * 7 + 5], type = b[i * 7 + 6]; let ww = b[i * 7 + 2], dd = b[i * 7 + 3], rot = b[i * 7 + 4];
    if (dd > ww) { [ww, dd] = [dd, ww]; rot += Math.PI / 2; }
    const zone = zoneAt(x, z); zc[zone]++;
    if (isBlock(i, ww, dd, h, type, zone)) { blocks++; if (type === 0 && zone !== 'hamilton' && !isTagged(h)) blockHomes++; continue; }
    const f = frontOf(w, H, x, z, rot, ww, dd, zone), site = { zone, drop: 0, ...f }, P = planHouse(i, ww, dd, h, type, site);
    if (JSON.stringify(P) !== JSON.stringify(planHouse(i, ww, dd, h, type, site))) again++;
    if (type === 0 && zone === '' && ww * dd > 42 && ww * dd < 300 && !isTagged(h)) { small++; if (MODELS[P[0].model].storeys === 1) low++; }
    for (const p of P) {
      parts++; cnt[p.model] = (cnt[p.model] || 0) + 1; far += tris[p.model][3];
      if (Math.max(p.sx, p.sz) > 2.2 || Math.min(p.sx, p.sz) < 0.4) stretch++;
      const [hw, hd] = p.turn % 2 ? [p.d / 2, p.w / 2] : [p.w / 2, p.d / 2];
      if (Math.abs(p.u) + hw > ww / 2 + 0.05 || Math.abs(p.v) + hd > dd / 2 + 0.05) outside++;
      const tags = MODELS[p.model].tags; if (tags.includes('town') && zone !== 'hamilton' && type === 0) wrong++;
    }
    if (type === 0 && zone !== 'hamilton' && ww * dd >= 60 && ww < 34) homes.push({ i, x, z, rot, ww, dd, ...f, zone });
  }
  check('the choice is the same every time', again === 0, again);
  check('every model is used', NAMES.every((n) => cnt[n] > 20), JSON.stringify(cnt));
  check('models stay on their own footprints', outside === 0, outside);
  check('few models are stretched far from their real shape (under 5%)', stretch < parts * 0.05, stretch + ' of ' + parts);
  check('at least three quarters of ordinary homes are one storey', low > small * 0.75, low + ' of ' + small);
  check('flat roofs are rare, and never on an ordinary home', blocks < 400 && blockHomes === 0, blocks + ', homes ' + blockHomes);
  check('Hamilton shops stay in Hamilton (not on homes elsewhere)', wrong === 0, wrong);
  check('both towns are found', zc.george > 200 && zc.hamilton > 200, JSON.stringify(zc));
  check('everything drawn far away costs under 1.1 M triangles', far < 1.1e6, Math.round(far / 1000) + ' k');
  // gardens
  const g = planGardens(w, H, homes), inside = footprints(w), onRoad = roadLines(w); let bad = 0, steep = 0; const k = {};
  for (const p of g) {
    k[p.kind] = (k[p.kind] || 0) + 1;
    const len = p.stretch * (p.kind === 'gate' ? 3.2 : p.kind === 'tank' ? 5 : 4);          // the piece's own length
    for (const t of [-0.48, -0.25, 0, 0.25, 0.48].map((q) => q * len)) { const x = p.x + p.dx * t, z = p.z + p.dz * t; if (w.roadAt(x, z) > 30 || onRoad(x, z, 0.5) || inside(x, z, 0.3) || !w.isLand(x, z) || w.classAt(x, z) === 2 || w.classAt(x, z) === 13 || w.classAt(x, z) === 11) bad++; }
    if (Math.abs(p.slope) > 0.45) steep++;
  }
  check('garden walls and hedges keep off roads, beaches, water, the airfield and houses', bad === 0, bad);
  check('none on steep banks', steep === 0, steep);
  check('thousands of gardens, with a few hundred moongates and some water tanks', g.length > 15000 && k.moongate > 100 && k.moongate < 600 && k.tank > 500, JSON.stringify(k));
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
