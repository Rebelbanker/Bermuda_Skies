// The bridges and the Causeway: centre lines [x, z, deck height] (metres; the map's own road nodes). Shared by the roads (js/roads.js lays
// its asphalt on the deck, so the traffic drives over it), js/landmarks.js and tools/blender/bridges.py, which reads the block below as JSON.
// The heights at the two ends are the ground's, so the road runs on without a step. half: half the deck's width.
export const BRIDGES = /* json */ {
  "somersetbridge": { "half": 4.9, "line": [[-18667.1, 9493.3, 3.5], [-18661.3, 9485.6, 3.8], [-18657.0, 9480.4, 3.9], [-18643.5, 9463.2, 3.2]] },
  "swingbridge": { "half": 4.6, "line": [[-1286.0, -677, 4.2], [-1293.5, -695.5, 4.7], [-1331.9, -790.3, 4.3], [-1338.2, -808.8, 2.55]] },
  "causeway": { "half": 4.9, "line": [[-2876.9, 1289.3, 1.5], [-2874.5, 1280.5, 2.0], [-2866.3, 1254.8, 2.9], [-2851.9, 1205.3, 3], [-2832.1, 1127.5, 3], [-2806.7, 1036.8, 3], [-2800.9, 1021.4, 3],
    [-2769.0, 966, 3], [-2759.5, 947.6, 3], [-2706.8, 843, 3], [-2694.9, 822.8, 3], [-2667.1, 778.8, 3], [-2604.2, 680.4, 2.7], [-2600.0, 669.9, 2.5], [-2597.7, 659.9, 2.3], [-2596.6, 646.3, 2.1]] }
};
/* end json */

const BOX = Object.fromEntries(Object.entries(BRIDGES).map(([n, b]) => {
  const X = b.line.map((p) => p[0]), Z = b.line.map((p) => p[1]);
  return [n, [Math.min(...X), Math.max(...X), Math.min(...Z), Math.max(...Z)]];
}));

/** The deck under a point of a road's centre line: { name, y, s (metres along), d (metres off the centre line) }, or null. */
export function bridgeAt(x, z, reach = 2.5) {
  let best = null;
  for (const [name, b] of Object.entries(BRIDGES)) {
    const [x0, x1, z0, z1] = BOX[name];
    if (x < x0 - reach || x > x1 + reach || z < z0 - reach || z > z1 + reach) continue;
    let s = 0;
    for (let i = 0; i + 1 < b.line.length; i++) {
      const [ax, az, ay] = b.line[i], [bx, bz, by] = b.line[i + 1], ex = bx - ax, ez = bz - az, l = Math.hypot(ex, ez);
      const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (l * l))), d = Math.hypot(x - ax - ex * t, z - az - ez * t);
      if (d < reach && (!best || d < best.d)) best = { name, y: ay + (by - ay) * t, s: s + l * t, d };
      s += l;
    }
  }
  return best;
}
