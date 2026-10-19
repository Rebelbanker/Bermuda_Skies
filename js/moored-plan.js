// Which moorings carry a boat, and how it lies. Pure functions (no THREE), unit-tested in test/moored.test.mjs.
//
// Calibrated against aerial photos of Bermuda's mooring fields (Hamilton Harbour, Flatts, Mangrove Bay, the Great Sound):
// the mooring survey lines up with real boats; about 40-50 % of moorings are occupied; nearly all boats are small white
// power boats (centre consoles and cabin cruisers, 6 to 13 m) with only a few sailboats; they lie in every direction
// (tide and wind swing them) with a mild lean into the prevailing wind.
import { WIND } from './detail.js';

export const FILL = 0.46;                 // share of moorings with a boat on them
export const KINDS = ['console', 'cruiser', 'sail'];

/** Deterministic 0..1 hash of a mooring position and a salt. */
export function h01(x, z, s) { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); }

/** The boat sitting on a mooring at (x, z), or null for an empty mooring. */
export function boatAtMooring(x, z, isSea) {
  if (h01(x, z, 1) > FILL) return null;
  const r = h01(x, z, 2);
  const kind = r < 0.12 ? 'sail' : r < 0.62 ? 'console' : 'cruiser';
  const len = kind === 'sail' ? 8 + h01(x, z, 3) * 7 : kind === 'console' ? 5.5 + h01(x, z, 3) * 5 : 8 + h01(x, z, 3) * 5;
  const wl = Math.hypot(WIND.x, WIND.z);
  // bow towards -WIND (into the wind) plus a wide scatter: in the photos boats point every which way
  const heading = Math.atan2(-WIND.x / wl, -WIND.z / wl) + (h01(x, z, 4) - 0.5) * 4.4;
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const off = len * 0.5 + 0.8;     // centre sits astern of the buoy, bow on the pennant
  const bx = x - fx * off, bz = z - fz * off;
  if (!isSea(bx, bz) || !isSea(bx - fx * len * 0.5, bz - fz * len * 0.5)) return null;
  return {
    x: bx, z: bz, heading, len, kind, sail: kind === 'sail',
    trim: [0x1f3f8f, 0xc8352b, 0x1d7f66, 0x2b2f3a, 0x8a96a3, 0x1f3f8f][Math.floor(h01(x, z, 6) * 6)],
    phase: h01(x, z, 7) * 6.283,
  };
}
