// The weather: one light, steady breeze that everything agrees on. 4 knots from the EAST, which is along the line of the
// south-shore beach the paraglider launches from (Horseshoe Bay runs east-west), so take-offs and landings on the sand are
// into the wind; the seaplanes also take off to the east; moored boats lie bow to the breeze; blowing sand, clouds and the
// wind chop all move with it. Pure data (no THREE) so the node tests and the world search can share it.

export const WIND_KT = 4;
export const WIND_FROM_DEG = 90;                                  // compass bearing the wind comes FROM (090 = easterly)
export const WIND_MS = WIND_KT * 0.514444;
const r = WIND_FROM_DEG * Math.PI / 180;
/** Unit vector on the map (x east, z south) pointing the way the wind BLOWS (downwind). */
export const WIND_DIR = { x: -Math.sin(r), z: Math.cos(r) };
/** Velocity of the air (m/s on the map): east = +x, south = +z. */
export const WIND = { x: WIND_DIR.x * WIND_MS, z: WIND_DIR.z * WIND_MS };
/** Heading (degrees, flight convention 0 = north, 90 = east) that points INTO the wind: what take-offs use. */
export const INTO_WIND_DEG = WIND_FROM_DEG;
/** Downwind unit vector turned by `deg` degrees (positive = clockwise seen from above), for wave trains etc. */
export function downwindRotated(deg) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: WIND_DIR.x * c - WIND_DIR.z * s, z: WIND_DIR.x * s + WIND_DIR.z * c };
}
