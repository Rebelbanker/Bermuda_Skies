// South shore tests — run with: npm test (node test/beaches.test.mjs). Where the rocks, reefs and beach things are put.
import { fileURLToPath } from 'node:url';
import { loadWorldNode, CLS } from '../js/world.js';
import { setWorld, meshHeight } from '../js/terrain.js';
import { planShore, SITES, inPark, REAL_ROCKS } from '../js/shore-plan.js';
import { sandMask } from '../js/beach-sand.js';
import data from '../js/models/shore.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') { if (cond) { passed++; console.log(`  ok  ${name}`); } else { failed++; console.log(`FAIL  ${name} ${extra}`); } }
console.log('south shore tests');
const w = await loadWorldNode(fileURLToPath(new URL('../data/', import.meta.url)));
setWorld(w);
const plan = planShore(w), rocky = (p) => /^(crag|cliff|stack|boulder|ledge|isl|spine|fin)/.test(p.k);
check('every piece has a Blender model with three levels of detail, each lighter than the last', plan.every((p) => data[p.k]) && Object.values(data).every((d) => d.lods.length === 3 && d.lods[0].n >= d.lods[1].n && d.lods[1].n >= d.lods[2].n));
check('all numbers are finite', plan.every((p) => [p.x, p.y, p.z, p.yaw, p.sx, p.sy, p.sz].every(Number.isFinite)));
check('the plan is the same every time', JSON.stringify(planShore(w)) === JSON.stringify(plan));
check('a whole coast, but not an unbounded number of pieces', plan.length > 3000 && plan.length < 12000, plan.length);
const run = w.computeBeachStart(), h = run.headingDeg * Math.PI / 180;
const inRun = plan.filter((p) => { const dx = p.x - run.x, dz = p.z - run.z, v = dx * Math.sin(h) - dz * Math.cos(h), u = dx * Math.cos(h) + dz * Math.sin(h); return v > -5 && v < 100 && Math.abs(u) < 12; });
check("the paraglider's take-off run is clear", inRun.length === 0, inRun.map((p) => p.k).join());
check('boiler reefs are in the sea', plan.filter((p) => /^boiler/.test(p.k)).every((p) => w.classAt(p.x, p.z) === CLS.SEA));
check('scrub stays off the sand', plan.filter((p) => /^dune/.test(p.k)).filter((p) => w.classAt(p.x, p.z) === CLS.BEACH).length < plan.length * 0.02);
const floating = plan.filter((p) => rocky(p) && w.classAt(p.x, p.z) !== CLS.SEA && p.y > meshHeight(p.x, p.z) + 0.3);
check('no rock floats above the ground', floating.length === 0, floating.length);
check('the runway is clear', plan.every((p) => w.classAt(p.x, p.z) !== CLS.AIRFIELD));
for (const [n, s] of Object.entries(SITES)) {
  const near = plan.filter((p) => Math.hypot(p.x - s.x, p.z - s.z) < 330);
  let sand = 0; for (let a = -240; a <= 240; a += 12) for (let b = -240; b <= 240; b += 12) if (w.classAt(s.x + a, s.z + b) === CLS.BEACH) sand++;
  check(`${n}: has sand and its own pieces`, sand > 5 && near.length >= s.pieces.length, `${sand} ${near.length}`);
}
const um = plan.filter((p) => p.k === 'umbrella');
check('umbrellas stand on the sand', um.length > 0 && um.every((p) => w.classAt(p.x, p.z) === CLS.BEACH), um.filter((p) => w.classAt(p.x, p.z) !== CLS.BEACH).length);
// South Shore Park, from Horseshoe Bay's east end to Warwick Long Bay, checked against the aerial photo (metres, x east, z south)
const park = plan.filter((p) => inPark(p.x, p.z) && rocky(p)), byHand = Object.values(SITES).flatMap((s) => s.pieces).filter((p) => inPark(p[1], p[2]) && rocky({ k: p[0] }));
check('every rock in the park is one set by hand', park.length === byHand.length && park.length > 80, `${park.length} ${byHand.length}`);
const covers = (x, z) => park.some((p) => { const d = data[p.k], c = Math.cos(p.yaw), s = Math.sin(p.yaw), u = (x - p.x) * c - (z - p.z) * s, v = (x - p.x) * s + (z - p.z) * c; return u > d.lo[0] * p.sx && u < d.hi[0] * p.sx && v > d.lo[2] * p.sz && v < d.hi[2] * p.sz; });
const seen = { 'Peel Rock spur': [-13266, 12405], 'Peel Rock island': [-13152, 12393], 'the point between the first coves': [-13121, 12308], 'the rock at the end of Angle Beach': [-12935, 12198], 'Chaplin spur': [-12732, 12115], 'Stonehole finger': [-12640, 12070], "Jobson's east wall": [-12585, 12010], 'the stack': [-12543, 12005] };
const missing = Object.keys(seen).filter((k) => !covers(...seen[k]));
check('the rocks in the photo are there', missing.length === 0, missing.join());
check('sea between them stays open', [[-13180, 12420], [-13010, 12330], [-12700, 12090], [-12612, 12025], [-12860, 12260]].every(([x, z]) => !covers(x, z) && w.classAt(x, z) === CLS.SEA));
// boiler reefs (algal cup reefs) are awash, flat and round: they must never be drawn as rocks standing out of the sea
const reefs = plan.filter((p) => /^boiler/.test(p.k)), at = (P, x, z, r) => P.some((p) => Math.hypot(p.x - x, p.z - z) < r), rocks = plan.filter(rocky);
const boilers = { 'off Angle Beach': [-12947, 12291], 'the middle of the string': [-12931, 12272], 'off Chaplin Bay': [-12826, 12204], 'off the big stack': [-12556, 12063], 'off Horseshoe Bay': [-13461, 12585], 'the far line': [-14192, 13381], 'west of Sinky Bay': [-15975, 12867], "off Cooper's Island": [2313, 2001] };
check('the boiler reefs in the photo are reefs, with no rock there', Object.values(boilers).every(([x, z]) => at(reefs, x, z, 9) && !at(rocks, x, z, 9) && w.classAt(x, z) === CLS.SEA), Object.keys(boilers).filter((k) => !at(reefs, ...boilers[k], 9) || at(rocks, ...boilers[k], 9)).join());
check('the real sea rocks are still rocks', REAL_ROCKS.every(([x, z]) => at(rocks, x, z, 16)), REAL_ROCKS.filter(([x, z]) => !at(rocks, x, z, 16)).join(' | '));
check('every reef is flat and awash', ['boilerA', 'boilerB', 'boilerC'].every((k) => data[k].hi[1] > 0.15 && data[k].hi[1] < 0.6) && reefs.every((p) => p.y === 0 && p.sy <= 1.8));
check('no scattered reef sits in a sheltered bay', !at(reefs, 2023, 1631, 100));
check('coves are parted by green headlands, not one strip of sand', w.classAt(-13121, 12290) === CLS.SCRUB && w.classAt(-13145, 12290) === CLS.BEACH && w.classAt(-13080, 12270) === CLS.BEACH);
const L = w.L, m = sandMask(w); let bad = 0;
for (let k = 0; k < w.cls.length; k++) if ((w.cls[k] === CLS.BEACH) !== (m[k * 2] === 255) && w.cls[k] !== CLS.SEA) bad++;
check('the sand mask covers exactly the beaches on land', bad === 0 && m.length === L.w * L.h * 2, bad);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
