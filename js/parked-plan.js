// Where the parked scooters and cars of Hamilton stand: rows along the kerbs, nose-in scooters packed side by side and cars end to end,
// most of them on Front Street. Pure (no THREE), tested in test/traffic.test.mjs. Every spot is checked against the buildings, the
// drawn roads, the harbour, steep ground and the street lights.
import { CLS } from './world.js';
import { footprints, roadLines } from './gardens-plan.js';
import { h01 } from './houses-plan.js';
import { inTown, onFront } from './traffic-plan.js';

const RUN = 24;                                   // metres of kerb that share one kind of parking

/** @param net the `net` of buildRoads; lamps: its street lights. @returns [{ kind: 'scooter' | 'car', x, y, z, yaw, pitch, u, u2 }] */
export function planParked(w, net, height, lamps = []) {
  const out = [], inside = footprints(w), onRoad = roadLines(w), posts = lamps.filter(([x, , z]) => inTown(x, z));
  net.forEach((r, ri) => {
    if (r.kind > 3 || r.width < 4.7 || r.S[r.n - 1] < 45 || r.bridge) return;
    for (const side of [1, -1]) {
      let i = 0;
      for (let s = 9, k = 0; s < r.S[r.n - 1] - 9; k++) {
        const run = Math.floor(s / RUN), id = ri * 512 + run * 2 + (side > 0 ? 1 : 0), front = onFront(r.X[r.n >> 1], r.Z[r.n >> 1], r.kind), t = h01(id, 41);
        const kind = t < (front ? 0.62 : 0.14) ? 'scooter' : t < (front ? 0.88 : 0.4) ? 'car' : '';
        if (!kind) { s = (run + 1) * RUN + 1; continue; }
        const scooter = kind === 'scooter', pitchLen = scooter ? 0.92 : 5.1, across = scooter ? 1.9 : 1.75, along = scooter ? 0.7 : 4.1;
        const at = s + along / 2; s += pitchLen;
        if (h01(id * 64 + k, 42) < (scooter ? 0.12 : 0.18)) continue;                       // an empty place
        while (i < r.n - 2 && r.S[i + 1] < at) i++;
        const f = Math.min(1, (at - r.S[i]) / (r.S[i + 1] - r.S[i] || 1)), dx = r.X[i + 1] - r.X[i], dz = r.Z[i + 1] - r.Z[i], l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l;
        const o = side * (r.width / 2 + 0.25 + across / 2), x = r.X[i] + dx * f - tz * o, z = r.Z[i] + dz * f + tx * o;
        if (!inTown(x, z)) continue;
        const spot = (a, b) => [x + tx * a - tz * b, z + tz * a + tx * b], e = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1]].map(([a, b]) => spot(a * along / 2, b * across / 2));
        if (e.some(([p, q]) => w.classAt(p, q) === CLS.SEA || inside(p, q, 0.2) || onRoad(p, q, 0.08))) continue;
        if (posts.some(([p, , q]) => { const a = (p - x) * tx + (q - z) * tz, b = -(p - x) * tz + (q - z) * tx; return Math.abs(a) < along / 2 + 0.3 && Math.abs(b) < across / 2 + 0.3; })) continue;
        const h = e.map(([p, q]) => height(p, q)), lo = Math.min(...h), hi = Math.max(...h);
        if (hi - lo > 0.6 || lo < 0.3) continue;
        // scooters stand with the nose to the road; cars point the way the traffic on their side goes (on the left)
        const dir = r.oneway ? 1 : -side, yaw = scooter ? Math.atan2(tz * side, -tx * side) + (h01(id * 64 + k, 43) - 0.5) * 0.16 : Math.atan2(tx * dir, tz * dir);
        const reach = (scooter ? across : along) / 2, fx = Math.sin(yaw) * reach, fz = Math.cos(yaw) * reach, a = height(x + fx, z + fz), b = height(x - fx, z - fz);
        out.push({ kind, x, y: Math.max((a + b) / 2, h[0]) + 0.13, z, yaw, pitch: Math.atan((a - b) / (2 * reach)), u: h01(id * 64 + k, 44), u2: h01(id * 64 + k, 45) });
      }
    }
  });
  return out;
}
