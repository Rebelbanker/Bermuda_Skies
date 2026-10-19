// Which house shape each building gets, and which level of detail it is drawn at. Pure functions (no THREE), unit-tested
// in test/houses.test.mjs.
//
// Calibrated against aerial photos of Bermuda (Mangrove Bay, Flatts, Hamilton Harbour): from above the island is white
// roofs. Houses are mostly hipped roofs built in low steps (each course of limestone slabs set in from the one below),
// very often two or three wings of different height, with chimneys; hotels and offices have flat roofs with a parapet.

/** Shape names. The geometry for each is built in houses.js. */
export const VARIANTS = ['hipA', 'hipB', 'hipC', 'ell', 'flat', 'shed'];

export function h01(i, s) {
  let h = Math.imul(i + 1, 374761393) ^ Math.imul(s + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** True for buildings drawn with a flat roof and a parapet (hotels, offices, shops, the big sheds). Same rule as before. */
export function isFlat(ww, dd, type) {
  const area = ww * dd;
  return area >= 380 || type === 4 || (area >= 240 && type !== 0 && type !== 5);
}

/**
 * @param i building index, @param ww longest side (m), @param dd shorter side (m), @param h wall height (m), @param type baked type
 * @returns {{variant:number, style:number, roofH:number, chimney:object|null, plant:object|null}}
 *   style 0 = house windows, 1 = commercial windows. chimney / plant are positions in unit footprint coordinates (x along ww, z along dd).
 */
export function planHouse(i, ww, dd, h, type) {
  const area = ww * dd, aspect = ww / Math.max(dd, 0.1);
  let variant, style = 0, roofH, chimney = null, plant = null;
  if (isFlat(ww, dd, type)) {
    variant = VARIANTS.indexOf('flat'); style = 1; roofH = 1.0;
    if (h01(i, 3) < 0.45 && area > 150) plant = { x: (h01(i, 4) - 0.5) * 0.5, z: (h01(i, 5) - 0.5) * 0.5, s: 0.07 + h01(i, 6) * 0.05 };
  } else if (type === 5 || area < 45) {
    variant = VARIANTS.indexOf('shed'); roofH = 0.6 + dd * 0.08;
  } else {
    if (area >= 110 && aspect >= 1.2 && h01(i, 2) < 0.45) variant = VARIANTS.indexOf('ell');
    else variant = VARIANTS.indexOf(aspect < 1.35 ? 'hipA' : aspect < 2.0 ? 'hipB' : 'hipC');
    roofH = Math.min(2.7, 0.9 + dd * 0.10);
    if (area >= 60 && h01(i, 8) < 0.6) {
      // a chimney on the ridge, or on the wing of an L-shaped house
      chimney = variant === VARIANTS.indexOf('ell') ? { x: -0.27, z: 0.26 } : { x: (h01(i, 9) < 0.5 ? -1 : 1) * (0.10 + h01(i, 10) * 0.14), z: (h01(i, 11) - 0.5) * 0.10 };
    }
  }
  return { variant, style, roofH, chimney, plant };
}

// ---------------------------------------------------------------- level of detail by size on screen
export const NEAR_PX = 140;     // longest side this many pixels or more: full detail (steps, fascia, chimney, parapet)
export const MID_PX = 18;       // this many: two steps, chimneys
export const FAR_PX = 1.2;      // below this the building is smaller than about a pixel and is not drawn at all
const HYST = 0.12;

/** 0 = not drawn, 1 = far (plain), 2 = mid, 3 = near. `px` is the building's longest side in screen pixels; `prev` gives hysteresis. */
export function lodFor(px, prev = 0) {
  const at = (t, lvl) => px >= t * (prev >= lvl ? 1 - HYST : 1);
  if (at(NEAR_PX, 3)) return 3;
  if (at(MID_PX, 2)) return 2;
  if (at(FAR_PX, 1)) return 1;
  return 0;
}
