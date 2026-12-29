// Where the south shore's rocks go (pure: no Three.js, unit-tested in test/beaches.test.mjs).
//
//  * applyShoreWorld(world) — run once when the world loads. Finds the coast that faces the open Atlantic on the south side,
//    gives it steeper ground behind the waterline, lets the ground behind a beach rise from the back of the sand, and keeps
//    trees and grass off the bare rock at the edge.
//  * planShore(world) — the list of pieces { k, x, y, z, yaw, sx, sy, sz, sea } to draw: cliffs along the rocky coast, leaning
//    crags on the mapped rocks and at the ends of the beaches, boulders, boiler reefs, scrub along the top of the sand,
//    and the hand-placed sites below. The pieces themselves are modelled in tools/blender/shore.py.

import { CLS, coastDistance, SHORE_BAND } from './world.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function hash(i, j, s = 0) {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul((s | 0) + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const NATURAL = new Set([CLS.LAND, CLS.WOOD, CLS.SCRUB, CLS.GRASS, CLS.FARM, CLS.WET, CLS.GOLF, CLS.URBAN]);
const SEAWARD = [[0.6, 0.8], [0.28, 0.96], [0.85, 0.53]];            // the island runs WSW-ENE, so the open ocean is to the SSE

/** Distance (6 m cells, capped at `cap`) to the nearest cell of class `cls`. */
function distanceTo(w, cls, cap) {
  const W = w.L.w, H = w.L.h, d = new Uint8Array(W * H).fill(cap);
  for (let k = 0; k < d.length; k++) if (w.cls[k] === cls) d[k] = 0;
  for (let j = 1; j < H; j++) for (let i = 1; i < W; i++) { const k = j * W + i; d[k] = Math.min(d[k], d[k - 1] + 1, d[k - W] + 1); }
  for (let j = H - 2; j >= 0; j--) for (let i = W - 2; i >= 0; i--) { const k = j * W + i; d[k] = Math.min(d[k], d[k + 1] + 1, d[k + W] + 1); }
  return d;
}

/** Open Atlantic on the south side: in one of three seaward directions there is nothing but water (and the odd rock) for 3 km. */
export function facesSouth(w, x, z) {
  return SEAWARD.some(([dx, dz]) => {
    let land = 0;
    for (let d = 30; d <= 3000; d += d < 300 ? 12 : 48) {
      const c = w.classAt(x + dx * d, z + dz * d);
      if (c !== CLS.SEA && c !== CLS.ROCK && ++land > 1) return false;
    }
    return true;
  });
}

// ---------------------------------------------------------------- South Shore Park: Horseshoe Bay's east end to Warwick Long Bay
// The map draws one unbroken strip of sand here and a square cell for every sea rock. The aerial photo shows coves parted by
// overgrown headlands and rock, so the land cover is corrected before anything is built on it. [class, polygon], x east, z south.
const PARK = [[-13312, 12330], [-13312, 12500], [-13150, 12500], [-12900, 12290], [-12500, 12095], [-12500, 11990], [-12566, 11945], [-12640, 11945], [-12700, 12030], [-12960, 12130], [-13140, 12240]];
export const PARK_COVER = [
  [CLS.SCRUB, [[-13217, 12316], [-13209, 12288], [-13180, 12262], [-13164, 12278], [-13168, 12296], [-13158, 12312], [-13190, 12330]]],       // the bank between the first two coves
  [CLS.SCRUB, [[-13154, 12240], [-13106, 12244], [-13104, 12268], [-13108, 12310], [-13126, 12314], [-13134, 12284], [-13154, 12262]]],       // the finger of green that parts them from Angle Beach
  [CLS.SCRUB, [[-13046, 12205], [-12998, 12196], [-12956, 12180], [-12924, 12172], [-12917, 12206], [-12938, 12216], [-12962, 12212], [-12990, 12221], [-13020, 12229], [-13044, 12228]]],  // the bank behind Angle Beach, fronted by broken rock (SITES), out to the water at its east end
];
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
export const inPark = (x, z) => inside(PARK, x, z);

function correctPark(w) {
  const L = w.L, W = L.w, cls = w.cls, j0 = Math.floor((11900 - L.zmin) / L.res), j1 = Math.floor((12520 - L.zmin) / L.res), i0 = Math.floor((-13330 - L.xmin) / L.res), i1 = Math.floor((-12480 - L.xmin) / L.res);
  if (i0 < 1 || j0 < 1 || i1 >= W - 1 || j1 >= L.h - 1) return;                      // (the small made-up worlds in the tests)
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * W + i, x = L.xmin + (i + 0.5) * L.res, z = L.zmin + (j + 0.5) * L.res;
    for (const [c, P] of PARK_COVER) if (cls[k] === CLS.BEACH && inside(P, x, z)) cls[k] = c;
  }
}

// The map outlines boiler reefs (algal cup reefs, awash, flat and round) exactly like real rocks. On the open south shore every small
// loose outline is a reef unless the aerial photo shows a dark, jagged rock with a shadow: those are listed here. East of there, off
// Castle Harbour, most are real rocks and the reefs are listed instead. [x, z], within 15 m of the middle of the outline.
const REEF_BOX = [-16200, -12400, 11900, 13600];
export const REAL_ROCKS = [[-15165, 12891], [-14909, 12951], [-14918, 12981], [-14839, 12968], [-14670, 12894], [-14688, 12894], [-14552, 12915], [-14517, 12912], [-14344, 12877], [-14327, 12899], [-14289, 12873],
  [-14238, 12864], [-14114, 12810], [-14047, 12782], [-14023, 12761], [-13961, 12736], [-13872, 12689], [-13793, 12668], [-13538, 12601]];
export const EAST_REEFS = [[2247, 1929], [2313, 2001], [2401, 2003], [2730, 1563], [2798, 1529]];

/** Takes the reefs (and, in the park, every loose rock: those are set by hand) off the land map and lists the reefs to draw in w.reefs. */
function sortRocksFromReefs(w) {
  const L = w.L, W = L.w, H = L.h, cls = w.cls, seen = new Set(), near = (P, x, z) => P.some(([a, b]) => Math.hypot(a - x, b - z) < 15);
  w.seaRocks = new Set(); w.reefs = [];                                                // seaRocks: still shoal water that breaks the swell (js/seabed.js)
  for (let k = W + 1; k < cls.length - W - 1; k++) {
    if (cls[k] !== CLS.ROCK || seen.has(k)) continue;
    const blob = [k]; let shore = false, x = 0, z = 0; seen.add(k);
    for (let n = 0; n < blob.length; n++) {
      x += blob[n] % W; z += (blob[n] / W) | 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const q = blob[n] + b * W + a, c = cls[q];
        if (c === CLS.ROCK) { if (!seen.has(q)) { seen.add(q); blob.push(q); } } else if (c !== undefined && c !== CLS.SEA) shore = true;
      }
    }
    if (shore || blob.length >= 60) continue;
    x = L.xmin + (x / blob.length + 0.5) * L.res; z = L.zmin + (z / blob.length + 0.5) * L.res;
    const park = inPark(x, z), open = x > REEF_BOX[0] && x < REEF_BOX[1] && z > REEF_BOX[2] && z < REEF_BOX[3];
    if (!park && !(open ? !near(REAL_ROCKS, x, z) : near(EAST_REEFS, x, z))) continue;
    for (const q of blob) { cls[q] = CLS.SEA; w.seaRocks.add(q); }
    if (!park) w.reefs.push({ x, z, n: blob.length });
  }
}

export function applyShoreWorld(w) {
  if (w.south) return;
  const L = w.L, W = L.w, H = L.h, cls = w.cls;
  correctPark(w);
  sortRocksFromReefs(w);
  const cd = w._coast || (w._coast = coastDistance(w, SHORE_BAND));
  const coast = [], south = new Uint8Array(W * H), R = 9;
  for (let j = 2; j < H - 2; j++) for (let i = 2; i < W - 2; i++) {
    const k = j * W + i;
    if (cd[k] !== 1 || !facesSouth(w, L.xmin + (i + 0.5) * L.res, L.zmin + (j + 0.5) * L.res)) continue;
    coast.push(k);
    for (let b = Math.max(0, j - R); b <= Math.min(H - 1, j + R); b++) for (let a = Math.max(0, i - R); a <= Math.min(W - 1, i + R); a++) {
      if ((a - i) ** 2 + (b - j) ** 2 <= R * R) south[b * W + a] = 1;
    }
  }
  w.beachDist = distanceTo(w, CLS.BEACH, 12);
  w.south = south; w.southCoast = coast;
  const prev = w.noVeg;
  w.noVeg = (x, z) => {
    if (prev && prev(x, z)) return true;
    const i = Math.floor((x - L.xmin) / L.res), j = Math.floor((z - L.zmin) / L.res);
    if (i < 0 || j < 0 || i >= W || j >= H) return false;
    const k = j * W + i;
    return south[k] === 1 && cd[k] >= 1 && cd[k] <= 2 && cls[k] !== CLS.BEACH;
  };
}

// ---------------------------------------------------------------- the beaches everybody knows, set out by hand
// [piece, x, z, turn in degrees, size, height scale (optional), fixed height above the sea (optional)]. x east, z south, metres (the same frame as the whole map).
const umbrellas = () => {                                                // Elbow Beach: two rows in front of the hotel, facing the sea
  const out = [];
  for (let k = 0; k < 16; k++) out.push(['umbrella', -9560 + 124 * k / 15, 10350 - 75 * k / 15, 31 + (k * 37 % 11) - 5, 1]);
  for (let k = 0; k < 11; k++) out.push(['umbrella', -9543 + 92 * k / 10, 10350 - 56 * k / 10, 31 + (k * 23 % 13) - 6, 1]);
  return out;
};
export const SITES = {
  // a small crescent between jagged grey spurs, boulders on the sand, wooden stairs down the bank, boiler reefs close in
  churchBay: { x: -18365, z: 12020, pieces: [
    ['cragA', -18427, 11986, 60, 1.05], ['cragB', -18437, 11995, 35, 1.0], ['cragC', -18434, 11976, 70, 0.8], ['cragD', -18446, 12004, 10, 0.85],
    ['boulderA', -18407, 11994, 20, 1.1], ['boulderC', -18400, 12001, 80, 0.9], ['boulderB', -18411, 11998, 10, 1.0], ['boulderB', -18395, 11995, 140, 0.8],
    ['cragA', -18315, 12066, 115, 1.1], ['cragC', -18310, 12080, 100, 0.85], ['cragB', -18327, 12070, 60, 0.95], ['cragD', -18338, 12066, 30, 0.7],
    ['boulderA', -18334, 12050, 60, 1.0], ['boulderB', -18341, 12046, 0, 1.0], ['boulderC', -18328, 12052, 130, 0.8],
    ...[[15.5, 7.9, 'stairs', 1], [17.1, 7.9, 'deck', 1], [28.7, 14.4, 'stairs', 0.98], [30.3, 14.4, 'deck', 1]].map(([d, y, k, h]) => [k, -18345 + 0.75 * d, 12038 - 0.66 * d, 41.3, 1, h, y]),
    ['boilerA', -18455, 12078, 200, 1.7], ['boilerB', -18430, 12094, 40, 1.4], ['boilerA', -18478, 12062, 90, 1.1], ['boilerB', -18372, 12112, 300, 1.2], ['boilerA', -18350, 12100, 10, 0.9]] },
  // the long curve of sand with a great sheaf of tilted beds at its west end and a rocky point at the other
  horseshoeBay: { x: -13460, z: 12440, pieces: [
    ['cragA', -13584, 12573, 20, 1.5], ['cragC', -13600, 12588, 40, 1.25], ['cragA', -13571, 12597, 100, 1.35], ['cragB', -13590, 12610, 10, 1.5], ['cragA', -13620, 12583, -15, 0.85],
    ['boulderA', -13607, 12566, 30, 1.2], ['boulderC', -13612, 12571, 100, 1.0], ['boulderB', -13601, 12561, 0, 1.1]] },
  // the coves east of Horseshoe Bay, read off the aerial photo: Peel Rock's spur and island, the boiler reefs strung along the
  // shallows, the broken ledges behind the sand
  angleBeach: { x: -13080, z: 12300, pieces: [
    ['cragB', -13299, 12361, 40, 0.95], ['cragD', -13298, 12402, 60, 0.9], ['boulderA', -13290, 12376, 10, 1.1],
    ['spine', -13266, 12405, 15, 1.05, 1.05, -0.8], ['cragA', -13281, 12388, 75, 0.85], ['cragB', -13253, 12402, 70, 1.0], ['cragB', -13250, 12414, 40, 0.8], ['spine', -13257, 12436, 12, 0.62, 0.62, -0.8], ['cragD', -13250, 12447, 40, 0.9],
    ['cragB', -13235, 12374, 100, 1.05], ['cragA', -13226, 12382, 70, 0.85], ['cragB', -13233, 12385, 20, 0.8], ['cragD', -13216, 12357, 20, 0.95],
    ['isle', -13152, 12392, 5, 0.95], ['boilerA', -13206, 12435, 40, 0.72], ['boilerA', -13186, 12480, 10, 0.98],
    ['boulderC', -13183, 12344, 30, 1.0], ['boulderB', -13184, 12330, 0, 1.1], ['boulderA', -13147, 12331, 80, 0.8],
    ['cragA', -13117, 12309, 65, 0.95], ['cragB', -13127, 12302, 100, 0.9], ['cragB', -13107, 12299, 75, 0.95], ['cragD', -13133, 12288, 110, 0.95], ['cragB', -13105, 12284, 95, 0.8], ['cragD', -13104, 12271, 80, 0.9], ['boulderC', -13132, 12316, 20, 1.1], ['boulderA', -13119, 12321, 110, 1.1],
    ['boilerB', -13057, 12313, 5, 0.77], ['boilerA', -13051, 12326, 70, 0.89], ['boilerC', -13043, 12347, 30, 0.8], ['boilerB', -13087, 12358, 25, 0.81], ['boilerA', -13090, 12344, 90, 0.39], ['boilerA', -13078, 12346, 50, 0.49], ['boilerB', -13073, 12381, 5, 0.81],
    ['boilerA', -12973, 12307, 15, 0.98], ['boilerC', -12948, 12291, 25, 1.02], ['boilerA', -12931, 12272, 100, 1.26], ['boilerA', -12964, 12281, 60, 0.81],
    ['boilerA', -12905, 12249, 40, 1.02], ['boilerB', -12892, 12236, 35, 0.94], ['boilerA', -12874, 12222, 20, 0.63], ['boilerA', -12913, 12224, 0, 0.51], ['boilerA', -12854, 12211, 60, 1.03], ['boilerA', -13014, 12266, 0, 0.4],
    ['cragD', -13037, 12228, 30, 0.7], ['cragB', -13029, 12226, 15, 0.85], ['boulderA', -13023, 12232, 60, 1.3], ['cragD', -13006, 12221, 100, 0.65], ['boulderA', -12993, 12231, 40, 2.1], ['boulderC', -12998, 12226, 0, 1.0], ['cragA', -12986, 12215, 25, 0.6], ['cragD', -12977, 12220, 70, 0.9], ['boulderB', -12983, 12226, 0, 1.4],
    ['cragB', -12964, 12211, 20, 1.15], ['cragD', -12956, 12217, 130, 0.7], ['cragA', -12944, 12212, 40, 0.95], ['cragC', -12935, 12198, 40, 0.95], ['cragB', -12929, 12211, 80, 0.95], ['cragB', -12922, 12194, 75, 1.0], ['cragB', -12926, 12181, 90, 0.85], ['cragB', -12920, 12207, 10, 0.75], ['boulderC', -12914, 12215, 80, 1.3], ['boulderA', -13030, 12236, 0, 1.0], ['boulderB', -12975, 12226, 0, 1.2]] },
  // two coves either side of a long overgrown spur with a bare grey tip, slabs leaning in the sand, boiler reefs off the ledges to the west
  chaplinStonehole: { x: -12740, z: 12080, pieces: [
    ['cragA', -12893, 12181, 60, 1.1], ['cragB', -12880, 12180, 30, 1.05], ['cragD', -12868, 12171, 80, 1.0], ['cragB', -12843, 12152, 10, 1.0], ['cragA', -12815, 12133, 65, 0.95], ['cragD', -12804, 12134, 20, 0.9],
    ['cliffA', -12857, 12157, 28, 0.95, 0.8], ['cliffC', -12830, 12140, 28, 0.9, 0.8],
    ['spine', -12732, 12115, 20, 1.1, 1.1, -0.8], ['cragA', -12749, 12090, 105, 0.95], ['cragB', -12745, 12112, 110, 1.0], ['cragB', -12716, 12131, 60, 0.85], ['cragB', -12752, 12072, 95, 0.9], ['cragB', -12739, 12078, 80, 0.85], ['cragD', -12753, 12060, 100, 0.85], ['cragD', -12722, 12140, 20, 1.05], ['boulderC', -12728, 12146, 60, 1.4],
    ['fin', -12719, 12038, 150, 0.8], ['fin', -12711, 12041, 175, 0.55], ['boulderA', -12724, 12046, 30, 1.0],
    ['boilerC', -12763, 12161, 60, 0.94], ['boilerB', -12745, 12152, 5, 0.77], ['boilerC', -12826, 12204, 20, 0.74], ['boilerA', -12808, 12196, 40, 0.81], ['boilerB', -12803, 12211, 25, 0.72], ['boilerA', -12793, 12183, 10, 0.59],
    ['boilerA', -12823, 12161, 70, 0.72], ['boilerA', -12816, 12189, 120, 0.56], ['boilerA', -12780, 12141, 0, 0.53], ['boilerA', -12789, 12170, 40, 0.39]] },
  // a pocket of sand between two walls of rock, open to the sea through one gap; the wall to the west ends in a long thin finger
  jobsonsCove: { x: -12613, z: 11990, pieces: [
    ['spine', -12641, 12068, 10, 0.82, 0.82, -0.8], ['cragB', -12652, 12047, 90, 1.0], ['cragB', -12664, 12039, 50, 1.0], ['cragD', -12656, 12053, 20, 1.0], ['cragB', -12633, 12044, 70, 0.95], ['boilerA', -12658, 12103, 120, 1.32], ['cragD', -12633, 12092, 20, 0.85],
    ['cragC', -12626, 12001, 85, 0.85], ['cragC', -12629, 12016, 70, 0.85], ['cragB', -12624, 12031, 60, 1.0], ['cragD', -12628, 11987, 60, 0.85],
    ['spine', -12585, 12014, 4, 1.02, 1.02, -0.8], ['cragC', -12596, 11999, -85, 0.95], ['cragC', -12597, 12017, -75, 0.9], ['cragA', -12597, 12033, -60, 0.8], ['cragA', -12570, 11998, 80, 1.0], ['cragB', -12568, 12014, 70, 1.05], ['cragB', -12572, 12030, 40, 1.0], ['cragB', -12586, 12041, 10, 0.95],
    ['cragA', -12587, 11972, 90, 0.95], ['cragB', -12574, 11978, 70, 1.0], ['cragD', -12571, 11964, 60, 0.95],
    ['boilerA', -12612, 12046, 30, 0.4], ['boilerA', -12606, 12056, 0, 0.4]] },
  // half a mile of straight sand; the big undercut rock standing in the water off its west end, with boiler reefs about it
  warwickLongBay: { x: -12256, z: 11780, pieces: [
    ['stack', -12544, 12006, 25, 1.45], ['cragD', -12531, 11998, 70, 0.9], ['boilerB', -12520, 12026, 5, 1.02], ['boilerA', -12536, 12046, 40, 0.68], ['boilerC', -12556, 12063, 60, 1.11], ['boilerA', -12549, 12055, 0, 0.48], ['boilerA', -12588, 12075, 80, 0.77], ['boilerA', -12602, 12081, 20, 0.81], ['boilerA', -12592, 12068, 100, 0.46]] },
  // the long bent sweep of sand, almost bare of rock, umbrellas by the hotel, low rocks in the shallows at the Coral Beach end
  elbowBeach: { x: -9450, z: 10250, pieces: [...umbrellas(),
    ['cragD', -9684, 10452, 10, 0.55], ['boulderC', -9672, 10458, 50, 1.3], ['cragD', -9662, 10446, 80, 0.45], ['boulderA', -9693, 10462, 0, 1.4], ['cragD', -9700, 10446, 120, 0.6], ['boulderC', -9654, 10460, 100, 1.1], ['boulderA', -9676, 10470, 30, 1.2]] },
};

export function planShore(w) {
  const L = w.L, W = L.w, H = L.h, cls = w.cls, out = [];
  const cd = w._coast, bd = w.beachDist;
  const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? CLS.SEA : cls[j * W + i]);
  const X = (i) => L.xmin + (i + 0.5) * L.res, Z = (j) => L.zmin + (j + 0.5) * L.res;
  /** height of the drawn ground: the same 12.5 m triangles as js/terrain.js */
  const ground = (x, z) => {
    if (w.classAt(x, z) === CLS.SEA) return 0;
    const S = 12.5, fx = (x - L.xmin) / S, fz = (z - L.zmin) / S, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const h = (a, b) => w.shoreHeight(L.xmin + a * S, L.zmin + b * S), hb = h(i + 1, j), hc = h(i, j + 1);
    if (u + v <= 1) { const ha = h(i, j); return ha + (hb - ha) * u + (hc - ha) * v; }
    const hd = h(i + 1, j + 1); return hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
  };
  /** seaward normal and how definite it is (0 on a spit or an islet, about 1 on a straight coast) */
  const normal = (i, j) => {
    let nx = 0, nz = 0, n = 0;
    for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const s = at(i + a, j + b) === CLS.SEA ? 1 : -1; nx += a * s; nz += b * s; n += Math.hypot(a, b); }
    const l = Math.hypot(nx, nz) || 1;
    return [nx / l, nz / l, l / (n * 0.6)];
  };
  // spatial hash of what is already down, so pieces of a kind keep their distance
  const grid = new Map();
  const taken = (g, x, z, r) => {
    const c = 24, a0 = Math.floor((x - r) / c), a1 = Math.floor((x + r) / c), b0 = Math.floor((z - r) / c), b1 = Math.floor((z + r) / c);
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) for (const p of grid.get(`${g}${a},${b}`) || []) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < r * r) return true;
    return false;
  };
  const mark = (g, x, z) => { const k = `${g}${Math.floor(x / 24)},${Math.floor(z / 24)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([x, z]); };
  const put = (k, x, y, z, yaw, s, sy = s, sea = false) => { out.push({ k, x, y, z, yaw, sx: s, sy, sz: s, sea }); };

  // the paraglider's take-off run on Horseshoe Bay stays clear
  const run = w._beachRun === undefined ? (w._beachRun = w.computeBeachStart()) : w._beachRun;
  const onRun = (x, z, m) => {
    if (!run) return false;
    const h = run.headingDeg * Math.PI / 180, dx = x - run.x, dz = z - run.z, v = dx * Math.sin(h) - dz * Math.cos(h), u = dx * Math.cos(h) + dz * Math.sin(h);
    return v > -20 && v < 130 && Math.abs(u) < 14 + m;
  };
  const inSite = inPark;                                                               // every rock in South Shore Park is set by hand

  // 1. by hand
  for (const s of Object.values(SITES)) for (const [k, x, z, deg, size, height, lift] of s.pieces) {
    const sea = w.classAt(x, z) === CLS.SEA;                                       // lift: a fixed height above the sea, for the stairs
    const y = lift !== undefined ? lift : sea ? 0 : Math.max(0, ground(x, z) - (/^(crag|cliff|stack|spine|fin)/.test(k) ? 0.5 : 0));
    out.push({ k, x, y, z, yaw: deg * Math.PI / 180, sx: size, sy: height || size, sz: size, sea });
    if (/^(crag|stack|cliff|spine|isle)/.test(k)) { mark('c', x, z); mark('r', x, z); }
  }

  // 2. mapped rocks (OpenStreetMap natural=bare_rock and the islets): leaning crags, as big as the rock they stand on
  const rockIn = (i, j, r) => { let n = 0, m = 0; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { m++; if (at(i + a, j + b) === CLS.ROCK) n++; } return n / m; };
  const cells = [];
  for (let k = 0; k < cls.length; k++) if (cls[k] === CLS.ROCK && w.south[k]) cells.push(k);
  cells.sort((a, b) => hash(a, 1, 5) - hash(b, 1, 5));
  for (const k of cells) {
    const i = k % W, j = (k / W) | 0, x = X(i) + (hash(i, j, 1) - 0.5) * 4, z = Z(j) + (hash(i, j, 2) - 0.5) * 4;
    if (inSite(x, z) || onRun(x, z, 8)) continue;
    const f1 = rockIn(i, j, 1), f2 = rockIn(i, j, 2), big = f2 > 0.55, mid = f1 > 0.5, near = cd[k] <= 2;
    if (taken('r', x, z, big ? 9 : mid ? 7 : 6)) continue;
    const r = hash(i, j, 3), [nx, nz] = normal(i, j);
    const yaw = Math.atan2(nx, nz) + (r - 0.5) * 0.9, s = 0.8 + 0.45 * hash(i, j, 4);
    const g = near ? 0 : Math.max(0, ground(x, z) - 1.2);
    const kind = big ? (r < 0.4 ? 'cragA' : r < 0.65 ? 'cragC' : 'cragB') : mid ? (r < 0.6 ? 'cragB' : 'cragD') : (r < 0.65 ? 'cragD' : 'boulderC');
    put(kind, x, g, z, yaw, kind === 'boulderC' ? s * 1.5 : s * (big ? 1.05 : mid ? 0.9 : 0.85), undefined, cd[k] === 1 && !big);
    mark('r', x, z); mark('c', x, z);
  }

  // 3. the rest of the rocky coast: cliffs, broken up by crags; jagged ends where it meets a beach
  const coast = w.southCoast.slice().sort((a, b) => hash(a, 2, 6) - hash(b, 2, 6));
  for (const pass of [0, 1]) for (const k of coast) {
    if (!NATURAL.has(cls[k])) continue;
    const i = k % W, j = (k / W) | 0, x = X(i), z = Z(j);
    if (inSite(x, z) || taken('c', x, z, pass ? 8.5 : 14.5)) continue;
    const [nx, nz, sure] = normal(i, j), r = hash(i, j, 11), yaw = Math.atan2(nx, nz);
    const h = Math.max(ground(x - nx * 14, z - nz * 14), ground(x - nx * 9, z - nz * 9));
    if (bd[k] <= 2) { if (onRun(x, z, 8)) continue; put(r < 0.5 ? 'cragB' : 'cragD', x + nx, 0, z + nz, yaw + (r - 0.5), 0.75 + 0.35 * r); }
    else if (pass || sure < 0.45) put(r < 0.4 ? 'cragD' : 'cragB', x - nx * 2, 0, z - nz * 2, yaw + (r - 0.5) * 0.8, 0.8 + 0.4 * r, clamp(h / 5.5, 0.6, 1.5));
    else {
      out.push({ k: ['cliffA', 'cliffB', 'cliffC'][Math.floor(r * 3)], x: x - nx, y: 0, z: z - nz, yaw: yaw + (hash(i, j, 12) - 0.5) * 0.25, sx: 0.95 + 0.15 * r, sy: clamp(h / 4.4, 0.55, 2.1), sz: 0.95 });
      if (hash(i, j, 13) < 0.3) put(hash(i, j, 14) < 0.5 ? 'boulderA' : 'ledge', x + nx * 9, 0, z + nz * 9, yaw + r, 0.7 + 0.5 * r, undefined, true);
    }
    mark('c', x, z);
  }

  // 4. boulders on the sand, only close to rock; scrub along the top of the sand
  for (let j = 2; j < H - 2; j++) for (let i = 2; i < W - 2; i++) {
    const k = j * W + i;
    if (cls[k] === CLS.BEACH && w.south[k]) {
      const x = X(i) + (hash(i, j, 21) - 0.5) * 5, z = Z(j) + (hash(i, j, 22) - 0.5) * 5;
      if (hash(i, j, 20) < 0.3 && !inSite(x, z) && !onRun(x, z, 2) && taken('c', x, z, 15) && !taken('c', x, z, 6)) {
        put(['boulderA', 'boulderB', 'boulderB', 'boulderC'][Math.floor(hash(i, j, 23) * 4)], x, ground(x, z) - 0.15, z, hash(i, j, 24) * 6.28, 0.55 + 0.6 * hash(i, j, 25));
      }
    } else if (bd[k] === 1 && cd[k] > 1 && NATURAL.has(cls[k]) && cls[k] !== CLS.URBAN && !w.road[k] && hash(i, j, 26) < 0.75) {
      const x = X(i) + (hash(i, j, 27) - 0.5) * 3, z = Z(j) + (hash(i, j, 28) - 0.5) * 3;
      if (w.south[k] || cd[k] < 16) put(hash(i, j, 29) < 0.6 ? 'duneA' : 'duneB', x, ground(x, z) - 0.1, z, hash(i, j, 30) * 6.28, 0.75 + 0.5 * hash(i, j, 31));
    }
  }

  // 5. boiler reefs: rings of algae and worm shells at the surface. First the ones the map outlines, then loose groups 40-170 m off the rocky stretches
  const seaward = (r) => 0.35 + (r - 0.5);                                            // a crescent has its back to the open sea
  for (const { x, z, n } of w.reefs) {
    const i = Math.round(x), j = Math.round(z), r = hash(i, j, 51), kind = n > 5 ? 'boilerC' : r < 0.6 ? 'boilerA' : 'boilerB';
    put(kind, x, 0, z, kind === 'boilerB' ? seaward(r) : r * 6.28, clamp(Math.sqrt(n * 36 / Math.PI) / (kind === 'boilerC' ? 7 : 5.5), 0.55, 1.6), 1, true);
    mark('b', x, z);
  }
  // they only grow where the ocean swell breaks: nothing but water for 700 m to the south, not in the bays behind the headlands
  const openSea = (x, z) => [[-0.5, 0.87], [0, 1], [0.5, 0.87]].every(([dx, dz]) => { for (let d = 30; d <= 700; d += 18) if (w.classAt(x + dx * d, z + dz * d) !== CLS.SEA) return false; return true; });
  const step = 22;
  for (let z = L.zmin; z < L.zmin + H * L.res; z += step) for (let x = L.xmin; x < L.xmin + W * L.res; x += step) {
    const a = Math.floor(x / step), b = Math.floor(z / step), group = hash(Math.floor(a / 4), Math.floor(b / 4), 41);
    if (group > 0.24 || hash(a, b, 42) > 0.22 || w.classAt(x, z) !== CLS.SEA) continue;
    let near = 1e9;                                                                 // metres to the south-facing coast, looking inland
    for (const [dx, dz] of [[-0.6, -0.8], [-0.2, -0.98], [-0.9, -0.4]]) for (let d = 12; d <= 180; d += 12) {
      const i = Math.floor((x + dx * d - L.xmin) / L.res), j = Math.floor((z + dz * d - L.zmin) / L.res);
      if (at(i, j) !== CLS.SEA && w.south[j * W + i]) { near = Math.min(near, d); break; }
    }
    if (near < 40 || near > 175 || inSite(x, z)) continue;
    const px = x + (hash(a, b, 43) - 0.5) * 14, pz = z + (hash(a, b, 44) - 0.5) * 14;
    if (w.classAt(px, pz) !== CLS.SEA || taken('b', px, pz, 26) || !openSea(px, pz)) continue;
    const t = hash(a, b, 45), kind = t < 0.45 ? 'boilerA' : t < 0.75 ? 'boilerB' : 'boilerC';
    put(kind, px, 0, pz, kind === 'boilerB' ? seaward(hash(a, b, 46)) : hash(a, b, 46) * 6.28, 0.6 + 0.8 * hash(a, b, 47), 1, true);
  }
  return w.noRocks ? out.filter((p) => !w.noRocks(p.x, p.z)) : out;
}
