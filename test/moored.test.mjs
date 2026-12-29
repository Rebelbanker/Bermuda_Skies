// Boats on the moorings: placement rules against the real mooring survey.
import { loadWorldNode, CLS } from '../js/world.js';
import { boatAtMooring, FILL } from '../js/moored-plan.js';
import { WIND } from '../js/detail.js';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
let passed = 0, failed = 0;
function check(name, ok, info = '') { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('  FAIL ' + name + (info ? '  [' + info + ']' : '')); } }
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
if (!fs.existsSync(dataDir + 'bermuda.json')) { console.log('  --  moored boats skipped (run "npm run bake" first)'); console.log('\n0 passed, 0 failed'); process.exit(0); }
const w = await loadWorldNode(dataDir);
const mo = w.nav.moorings, n = mo.length / 2, isSea = (x, z) => w.classAt(x, z) === CLS.SEA;
let boats = 0, onLand = 0, badLen = 0, bowFar = 0, sail = 0, again = 0, headingSpread = 0;
const hd = [];
for (let i = 0; i < n; i++) {
  const x = mo[i * 2], z = mo[i * 2 + 1], b = boatAtMooring(x, z, isSea);
  if (!b) continue;
  boats++; if (b.sail) sail++;
  if (!isSea(b.x, b.z)) onLand++;
  if (!(b.len >= 5.5 && b.len <= 16.1)) badLen++;
  // the bow (centre + forward * len / 2) should be within 1.5 m of the buoy
  const bx = b.x + Math.sin(b.heading) * b.len / 2, bz = b.z + Math.cos(b.heading) * b.len / 2;
  if (Math.hypot(bx - x, bz - z) > 1.5) bowFar++;
  const b2 = boatAtMooring(x, z, isSea); if (!b2 || b2.x !== b.x || b2.heading !== b.heading) again++;
  hd.push(b.heading);
}
check('most moorings carry a boat (about ' + Math.round(FILL * 100) + ' %, as in the aerial photos), but not all', boats > n * 0.3 && boats < n * 0.6, boats + ' of ' + n);
check('every boat floats on the sea', onLand === 0, onLand + ' on land');
check('boat lengths are 5.5 to 16 m', badLen === 0);
check('the bow is tied to the buoy', bowFar === 0, bowFar + ' too far');
check('mostly power boats with a few sailboats (about one in eight)', sail > boats * 0.05 && sail < boats * 0.22, sail + ' sail of ' + boats);
check('placement is deterministic', again === 0);
// they lie bow to wind with scatter: mean heading points into the wind
const wl = Math.hypot(WIND.x, WIND.z), sx = hd.reduce((a, h) => a + Math.sin(h), 0) / hd.length, sz = hd.reduce((a, h) => a + Math.cos(h), 0) / hd.length;
check('every moored boat lies bow to the wind (within 5 degrees)', hd.every((h) => Math.sin(h) * -WIND.x / wl + Math.cos(h) * -WIND.z / wl > Math.cos(5 * Math.PI / 180)), sx.toFixed(2) + ',' + sz.toFixed(2));
check('...so the average heading is dead into the wind', sx * -WIND.x / wl + sz * -WIND.z / wl > 0.99, sx.toFixed(3) + ',' + sz.toFixed(3));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
