// Which of the Blender house models (tools/blender/houses.py) each of the 21,000 map buildings gets, which way it faces, how it is
// stretched to its footprint, and which level of detail it is drawn at. Pure functions (no THREE), tested in test/houses.test.mjs.
//
// The map gives footprints and almost no heights, so the look is decided here from real Bermuda practice: homes are low (one storey,
// some two), white stepped roofs, wings and end chimneys; St George's has close rows of old gabled cottages and town houses; Hamilton
// has pastel shops with verandahs over the pavement. Only the airport, the warehouses and some big Hamilton offices keep a flat roof.
import DATA from './models/houses.js';

export const MODELS = DATA;
export const NAMES = Object.keys(DATA).filter((k) => !DATA[k].tags.includes('garden'));

export function h01(i, s) {
  let h = Math.imul(i + 1, 374761393) ^ Math.imul(s + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 'george' = the old town of St George, 'hamilton' = the middle of the city, '' = everywhere else */
export function zoneAt(x, z) {
  if (x > -420 && x < 620 && z > -2270 && z < -1780) return 'george';
  if (x > -10560 && x < -9230 && z > 7470 && z < 8110) return 'hamilton';
  return '';
}

const GUESSED = [4.2, 5.4, 6.5, 11, 8, 7, 2.8];                    // tools/bake-lib.mjs: heights made up from the footprint
export const isTagged = (h) => !GUESSED.some((g) => Math.abs(g - h) < 0.06);

/** flat-roofed block (js/blocks.js) instead of a model: airport, warehouses, towers, and some of Hamilton's big offices */
export function isBlock(i, ww, dd, h, type, zone) {
  return type === 4 || (type === 2 && ww * dd >= 60) || (isTagged(h) && h > 14) || (zone === 'hamilton' && ww * dd > 420 && h01(i, 3) < 0.4);
}

const POOL = {
  home: ['cottage', 'gable', 'porch', 'longhouse', 'ell', 'ellgable', 'wings', 'verandah', 'steps', 'georgian', 'balcony', 'villa', 'flats'],
  public: ['shoprow', 'street', 'balcony', 'wings', 'flats', 'verandah', 'cottage', 'steps'],
  george: ['townhouse', 'street', 'gableend', 'gable', 'georgian', 'cottage', 'longhouse'],
  hamilton: ['shopgable', 'shoprow', 'office', 'townhouse', 'street'],
  shed: ['shed'],
};
export const poolFor = (type, zone, area) => (type === 5 || area < 42 ? 'shed' : zone || (type === 1 || type === 3 ? 'public' : 'home'));
const REACH = { georgian: 3, verandah: 2 };                        // front steps that need room before the road

function pick(id, pool, fw, fd, want, room) {
  let best = null, bc = 1e9;
  POOL[pool].forEach((name, k) => {
    const m = DATA[name], a = Math.log(fw / m.w), b = Math.log(fd / m.d);
    let c = Math.abs(a) + Math.abs(b) + 0.8 * Math.abs(a - b) + 0.55 * h01(id, 40 + k) + 0.45 * Math.abs(m.storeys - want);
    if (REACH[name] && room < REACH[name] + 1.5) c += 1;
    if (c < bc) { bc = c; best = name; }
  });
  return best;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * @param i building number; ww, dd: the long and short side (m); h: height in the map (m); type: see tools/bake-lib.mjs
 * @param site { zone, front: 0..3 quarter turns (0 = the front is the +v long side), drop: fall of the ground across it (m), room: metres from the front to the road }
 * @returns parts: [{ model, u, v (middle, along the long and short side), turn, sx, sy, sz }]. Big footprints become several joined wings.
 */
export function planHouse(i, ww, dd, h, type, site) {
  const { zone = '', front = 0, drop = 0, room = 99 } = site || {}, area = ww * dd, pool = poolFor(type, zone, area);
  const along = front % 2 === 0, fw = along ? ww : dd, fd = along ? dd : ww;
  const shed = pool === 'shed', nx = shed ? 1 : Math.max(1, Math.round(fw / (fw > 34 ? 24 : 40))), nz = shed ? 1 : Math.max(1, Math.round(fd / (fd > 26 ? 17 : 30)));
  let want = pool === 'home' ? (area > 95 && (h01(i, 5) < 0.16 || drop > 2.6) ? 2 : area > 330 && h01(i, 6) < 0.45 ? 3 : 1) : pool === 'hamilton' ? 2 + Math.floor(h01(i, 7) * 2.6) : pool === 'george' ? (h01(i, 5) < 0.5 ? 2 : 1) : 2;
  if (isTagged(h)) want = Math.max(1, Math.round(h / 3));
  const parts = [], pw = fw / nx, pd = fd / nz;
  for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
    const id = i * 7 + a * 3 + b * 5, back = nz > 1 && b === 0, model = pick(id, pool, pw, pd, want, room), m = DATA[model];
    const sx = pw / m.w, sz = pd / m.d, sy = clamp(Math.sqrt(sx * sz), 0.88, 1.14) * (0.96 + 0.08 * h01(id, 9));
    const x = (a + 0.5) * pw - fw / 2, z = (b + 0.5) * pd - fd / 2, turn = (front + (back ? 2 : 0)) % 4;
    // front frame -> the footprint's own axes: front 0 is +v, 1 is -u, 2 is -v, 3 is +u
    const [u, v] = [[x, z], [-z, x], [-x, -z], [z, -x]][front];
    parts.push({ model, u, v, turn, sx: sx * (nx > 1 ? 1.01 : 1), sy, sz: sz * (nz > 1 ? 1.01 : 1), w: pw, d: pd });
  }
  return parts;
}

/** Height of the ground floor from the ground under a house: level with the uphill side on a gentle slope, dug in (a half-basement) on a steep one. */
export function floorLevel(lo, hi, mean, front, storeys) {
  const dug = storeys > 1 && hi - lo > 2.6 ? 2.3 : 0.7;
  return Math.max(0.3, Math.min(Math.max(mean, hi - dug, front - 0.1), lo + 4));
}

// ---------------------------------------------------------------- level of detail, by the size of a screen pixel on the house (m)
export const CLOSE = 0.05, NEAR = 0.13, MID = 0.5, FAR_PX = 1.2;
const HYST = 0.1;
/** 0 = not drawn, 1 = far, 2 = middle, 3 = near, 4 = close up. mpp = metres per screen pixel there, size = longest side (m); `prev` gives hysteresis. */
export function lodFor(mpp, size, prev = 0) {
  const at = (t, l) => mpp <= t * (prev >= l ? 1 + HYST : 1);
  if (size / mpp < FAR_PX * (prev >= 1 ? 1 - HYST : 1)) return 0;
  return at(CLOSE, 4) ? 4 : at(NEAR, 3) ? 3 : at(MID, 2) ? 2 : 1;
}
