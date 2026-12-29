// The island's best-known buildings, modelled in Blender:
//   tools/blender/landmarks.py -> js/models/landmarks.js   Gibbs Hill and St David's lighthouses, the Hamilton Princess, the
//                                 Southampton Princess, City Hall, the Sessions House, the Cathedral, Fort St Catherine
//   tools/blender/airport.py   -> js/models/airport.js     the new and the old terminal, the NATO hangar
//   tools/blender/dockyard.py  -> js/models/dockyard.js    King's Wharf and Heritage Wharf, two cruise ships, the Keep
//                                 (National Museum) with the Commissioner's House, the Clocktower, the Casemates
//   tools/blender/bridges.py   -> js/models/bridges.js     the Causeway, the Swing Bridge, Somerset Bridge (their roads:
//                                 js/bridges-plan.js), the Unfinished Church
//   tools/blender/town.py      -> js/models/town.js        St Peter's Church, King's Square with the Town Hall, Ordnance Island's
//                                 quay and park, Fort Hamilton, the Aquarium at Flatts
//
//  * applyLandmarksWorld(world) — run once when the world loads: takes out the map's plain boxes these replace, levels the
//    ground under the big ones, keeps trees and grass off.
//  * buildLandmarks(scene, world, height) — the models. Three layers each: solid (outlined up close), windows, and fine
//    detail (rails, frames, balusters), which is only drawn near by; the whole building goes once it is about a pixel high.

import * as THREE from 'three';
import landmarkData from './models/landmarks.js';
import airportData from './models/airport.js';
import dockyardData from './models/dockyard.js';
import bridgeData from './models/bridges.js';
import townData from './models/town.js';
import { BRIDGES, bridgeAt } from './bridges-plan.js';
import { buildModel } from './meshkit.js';
import { toonifyAircraft } from './look.js';

// x, z: centre of the OpenStreetMap footprint (x east, z south), by the projection in tools/bake-lib.mjs (metres per degree of longitude change with latitude). y: ground level the model stands on (undefined: the terrain's own).
// pad: plan levelled to y (metres from the centre), fading into the hill over `fade`. drop: circles [x, z, r] in which map boxes are removed. quay: boxes [x0, z0, x1, z1, h] where the ground is kept under h.
// inside: take out every map box whose centre is in the pad. ground(h, o, dx, dz): the site's own ground shape (o = metres outside the pad). heading: rotation.y.
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const SITES = {
  gibbs: { x: -14709.0, z: 12333.8, r: 22, top: 38, drop: [[0, 0, 4], [-8, -1.5, 4], [17.2, -0.5, 4]], clear: [[-13, -5, 25, 14]] },
  stdavid: { x: 2537.4, z: 1.3, r: 20, top: 19, drop: [[0.1, 0, 3], [4.9, 9.1, 3], [-11.1, 6, 3]], clear: [[-21, -5, 7, 16]] },
  hamprincess: { x: -10705.8, z: 8149, r: 135, top: 28, y: 5, fade: 30, shore: true, drop: [[-26.9, 1.6, 5]], quay: [[-75, 32, 6, 50, 1.0], [-80, 50, 22, 80, 0.4]],
    pad: [[-128, 10], [-112, -22], [-64, -27], [-44, -44], [10, -43], [40, -33], [48, -16], [68, 9], [71, 34], [60, 45], [30, 57], [-66, 52], [-66, 0], [-99, 0], [-108, 19]] },
  southampton: { x: -13975.4, z: 12249.4, r: 125, top: 28, y: 58, fade: 45, drop: [[-13.1, 0.6, 5], [-54.1, -5.8, 5]],
    pad: [[-41, 60], [-13, 66], [-5, 36], [25, 41], [55, 30], [69, 14], [52, -17], [77, -25], [69, -53], [36, -43], [2, -32], [-21, -54], [-85, -68], [-103, -13], [-63, 14]] },
  cityhall: { x: -10058.3, z: 7703.3, r: 42, top: 29, y: 18.7, fade: 18, drop: [[5.8, 2.3, 5]], pad: [[-25, -16], [37, -17], [37, 20], [-24, 25]] },
  sessions: { x: -9687.3, z: 7772, r: 28, top: 29, y: 26.2, fade: 18, drop: [[0.8, -2.8, 5]], pad: [[-18, -17], [13, -19], [21, 12], [-17, 14]] },
  cathedral: { x: -9855.1, z: 7718.6, r: 36, top: 43, y: 25.6, fade: 16, drop: [[-3.4, -0.1, 5]], pad: [[-33, -14], [25, -16], [25, 12], [-31, 17]] },
  stcatherine: { x: 391.0, z: -2950.1, r: 75, top: 28, y: 0, shore: true, drop: [[3.1, -0.2, 5]], cap: 8,
    pad: [[-48, -24], [-25, -17], [1, -13], [14, -29], [36, -32], [67, -14], [71, -5], [27, 12], [32, 22], [21, 36], [-8, 24], [-18, 27], [-31, 15], [-52, -18]] },
  // ---- airport (its ground is flat at 3.7 m already)
  terminal: { x: -2392.3, z: 162.6, r: 165, top: 18, y: 3.7, fade: 10, drop: [[-5.4, 10.5, 5], [-62.4, 37.7, 5]],
    pad: [[-87.7, -69.6], [-69.2, -77.1], [-27.3, -95.5], [-37.6, -118.6], [-14, -129], [87.7, 114], [64.9, 124.3], [55.6, 103.6], [-5.6, 128.9]] },
  oldterminal: { x: -2222.3, z: 495.2, r: 135, top: 25, y: 3.7, fade: 10, drop: [[-125.4, -1.6, 5], [-148.5, 4.8, 5], [9.6, 3.1, 5]],
    pad: [[-124.9, 18.8], [-116.7, 48], [-96.7, 83.3], [-56.1, 96.3], [10.6, 59.9], [16.5, 42.5], [-6.3, 2.8], [127.8, -55.4], [106.3, -96.3], [58.7, -80.9], [-69.9, -11.1]] },
  hangar: { x: -709.8, z: -561.5, r: 90, top: 23, y: 3.7, fade: 12, drop: [[-0, -4.3, 5]], pad: [[-83.8, 19], [-72.1, -38.6], [-20.9, -48.6], [83.8, -27.6], [68.4, 48.6]] },
  // ---- the Royal Naval Dockyard
  wharf: { x: -14448.6, z: 4330, r: 360, top: 10, y: 0, shore: true, cap: 1.2, drop: [[-49, 102.2, 5], [132.7, -255.1, 5]],
    pad: [[-54, -188], [-29, -145], [-10, -118], [12, -92], [14, -76], [-20, -18], [-27, -4], [-23, -1], [-89, 129], [-95, 125], [-143.5, 221], [-157, 257], [-171, 278], [-191, 279], [-200, 271], [-210, 282],
      [-203, 298], [-179, 297], [-154, 294], [-141, 282], [-133, 266], [-70, 138], [-52, 148], [-11, 66], [-31, 56], [-13, 21], [29, -64], [45, -65], [52, -72], [53, -83], [48, -90], [70, -133], [99, -205], [118, -188], [177.5, -303.5], [143, -315], [50, -133], [-5, -218.5], [-44, -197]] },
  shipA: { x: -14461.3, z: 4446.7, r: 150, top: 62, y: 0, shore: true, drop: [] },
  shipB: { x: -14281.4, z: 4094.7, r: 145, top: 62, y: 0, shore: true, drop: [] },
  house: { x: -14484.7, z: 3865, r: 40, top: 18, y: 14.6, drop: [] },
  keep: { x: -14517.9, z: 3910, r: 185, top: 32, y: 0, shore: true, drop: [], inside: true,
    pad: [[37.5, 154], [69, 135], [74, 100], [97, 91], [106.5, 68], [100, 51], [107, 26], [116, 18], [116, -8], [103, -20], [100, -51], [109, -64], [98, -99], [87, -116], [77, -140], [63, -153.4], [2, -150], [-15, -156],
      [-27, -136], [-66, -87], [-86, -87], [-110, -73], [-122, -52], [-134, -30], [-111, -16], [-78, 18], [-57, 15], [-21, 68], [-29, 82], [-12, 121], [10, 137]],
    // the lower yard by the storehouses at 4.6 m, the Commissioner's House on the hill at 14.6 m, and the ground kept under the ramparts
    ground(h, o, dx, dz) {
      if (o > 0) return Math.min(h, dx < -20 && dz > -20 ? 8.5 : 2.5);
      const yard = smooth(20, 42, dz) * (1 - smooth(92, 112, dz)), hill = 1 - smooth(24, 46, Math.hypot(dx - 45, dz + 40));
      let y = h + (4.6 - h) * yard; y += (14.6 - y) * hill;
      return Math.min(y, 7 - o * 0.36);
    } },
  clocktower: { x: -14715.9, z: 4303.9, r: 55, top: 36, y: 6, fade: 34, drop: [[0, 0, 5]], pad: [[13.2, -45.1], [28.1, -37.7], [-13.3, 45], [-28.1, 37.6]] },
  casemates: { x: -14968.2, z: 4400, r: 125, top: 17, y: 7, fade: 24, drop: [[6.6, 2.8, 5], [2.2, 35, 5], [3.8, -90.3, 5], [-84.2, 12.3, 5]],
    pad: [[-113, 22], [-106, -8], [-85, -21], [-35, -14], [0, -60], [31, -58], [58, -45], [56, 5], [48, 12], [-20, 14], [-35, 60], [-51, 56], [-100, 42]] },
  // ---- bridges and the ruin in St George's
  church: { x: 177.7, z: -2183, r: 28, top: 19, y: 3.7, fade: 10, drop: [[1.8, -0.4, 4]], pad: [[-17.3, -2], [-12.6, 12.2], [6.2, 6.2], [7.6, 10.4], [14.5, 8.1], [19, -4.1], [18, -7.5], [6.9, -14.7], [0.1, -12.5]] },
  // ---- St George's, Fort Hamilton, Flatts
  stpeters: { x: 107.2, z: -1946, r: 34, top: 20, y: 3.7, fade: 8, drop: [[0, 0, 5]], pad: [[-21.3, -10.8], [12.6, -17.1], [17.7, 10.5], [10, 11.9], [11.6, 21.4], [1.5, 23.3], [-1.2, 14.1], [-16.2, 16.9]] },
  kingsquare: { x: 195, z: -1885, r: 66, top: 12, y: 3.7, fade: 10, shore: true, drop: [[6.6, -5.9, 4]], pad: [[-35, -12], [-13, -20], [4, -20], [17, 1], [-3, 8], [-6, 25], [27, 17], [63, 8], [63, 14], [-5, 32], [-20, 36]],
    ground(h, o, dx, dz) {                                                    // level; and nothing beyond the harbour wall
      const s1 = dx > -5 ? (dz - 32 + (dx + 5) * 0.265) * 0.967 : (dz - 32 - (dx + 5) * 0.255) * 0.969;
      if (s1 > -10 && dx > -20) return Math.min(h, s1 > 0 ? -1.5 : 0.6);      // under the quay, so the 12.5 m terrain mesh cannot slope out through its wall
      return h + (3.7 - h) * (1 - smooth(5, 15, o));
    } },
  ordnance: { x: 220, z: -1800, r: 85, top: 12, y: 0, shore: true, drop: [], ground: (h, o, dx, dz) => (o > -10 && o < 9 && Math.hypot(dx + 36, dz + 17) > 10 ? Math.min(h, 0.6) : h),   // (not at the end of the road bridge)
    pad: [[-4.7, -25.8], [-28, -20.2], [-49.9, -14.5], [-61.9, -9.2], [-79.4, 0], [-73.3, 18.5], [-69.4, 20.9], [-50.2, 22.4], [-43.2, 31.5], [-38.1, 32.8], [-34.6, 44], [16.3, 28.2], [12.6, 17], [29, 10.2], [65.6, 8.7], [73.5, 2.9], [82.8, -7.8], [84.1, -16.8], [79.3, -24.4], [63.2, -33.7], [50, -34.3], [28.2, -31]] },
  forthamilton: { x: -9270, z: 7668, r: 80, top: 14, y: 41.6, fade: 0, drop: [[12.2, 5.2, 3], [-1.7, 16.5, 3], [-21.3, -19.5, 3], [-16.6, -9.2, 3]], clear: [[-37, -64, -18, -38]],
    pad: [[-43, -37], [-66, -32], [-63, -7], [-45, 54.5], [34, 57], [60.5, -1], [8, -65], [-13, -49], [-20, -40]],                     // the outer edge of its moat
    ground: (h, o) => { const low = Math.min(h, 37.2); return low + (h - low) * smooth(0, 9, o); } },
  aquarium: { x: -5500, z: 4486, r: 66, top: 9, y: 4.5, fade: 22, shore: true, drop: [[39.3, -13.6, 2], [13.1, -9.4, 2], [-13.7, -20.7, 2], [10, 11.6, 2], [-35.5, -17.6, 2], [-47.2, 3.6, 2], [-56.2, -10.7, 2], [46.5, 5.8, 2], [-21.9, 9.4, 2], [38.6, 13.1, 2]],
    pad: [[-61, -16], [-38, -28], [-16, -29.5], [-3, -21], [51, -19.4], [51, 12], [35, 24], [10, 25], [-7, 21], [-40, 19.5], [-58, 9]] },
  ...Object.fromEntries(Object.entries(BRIDGES).map(([n, b]) => {              // origin = the first point of the centre line; r reaches the far end
    const [x, z] = b.line[0];
    return [n, { x, z, r: Math.max(...b.line.map((p) => Math.hypot(p[0] - x, p[1] - z))) + 10, top: 6, y: 0, shore: true, drop: [] }];
  })),
};

/** Metres outside a plan polygon (negative inside). */
export function outside(P, x, z) {
  let d = Infinity, inn = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j], [bx, bz] = P[i], ex = bx - ax, ez = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t));
    if ((az > z) !== (bz > z) && x < ax + (z - az) / (bz - az) * ex) inn = !inn;
  }
  return inn ? -d : d;
}

/** Is the point on one of these buildings' plots? (the map also marks their towers as plain masts: js/scenery.js skips those) */
export const onLandmark = (x, z) => Object.values(SITES).some((s) => (s.pad ? outside(s.pad, x - s.x, z - s.z) < 12 : s.r < 60 && Math.hypot(x - s.x, z - s.z) < s.r));

export function applyLandmarksWorld(w) {
  if (w.landmarkSites) return w.landmarkSites;
  const sites = Object.values(SITES), orig = w.landHeight.bind(w), prevVeg = w.noVeg;
  w.landHeight = (x, z) => {
    const h = orig(x, z);
    for (const s of sites) {
      const dx = x - s.x, dz = z - s.z, reach = s.r + (s.fade || 0) + (s.ground ? 25 : 0);
      if (!s.pad || dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
      const q = s.quay && s.quay.find((b) => dx > b[0] && dx < b[2] && dz > b[1] && dz < b[3]);
      if (q) return Math.min(h, q[4]);
      const o = outside(s.pad, dx, dz);
      if (s.ground) { if (o < 25) return s.ground(h, o, dx, dz); continue; }
      if (s.cap) { if (o < 0) return Math.min(h, s.cap); continue; }        // the fort: keep the hill below its gun terrace
      const t = Math.min(1, Math.max(0, (o - 5) / s.fade)), k = 1 - t * t * (3 - 2 * t);
      if (k > 0) return h + (s.y - h) * k;
    }
    return h;
  };
  w.noVeg = (x, z) => {
    if (prevVeg && prevVeg(x, z)) return true;
    if (bridgeAt(x, z, 7)) return true;
    for (const s of sites) {
      const dx = x - s.x, dz = z - s.z;
      if (dx > s.r + 8 || dx < -s.r - 8 || dz > s.r + 8 || dz < -s.r - 8) continue;
      if (s.pad && outside(s.pad, dx, dz) < 5) return true;
      for (const [x0, z0, x1, z1] of s.clear || []) if (dx > x0 - 3 && dx < x1 + 3 && dz > z0 - 3 && dz < z1 + 3) return true;
    }
    return false;
  };
  // no crags on the wharf, inside the Keep or on a bridge (js/shore-plan.js)
  w.noRocks = (x, z) => outside(SITES.wharf.pad, x - SITES.wharf.x, z - SITES.wharf.z) < 9 || outside(SITES.keep.pad, x - SITES.keep.x, z - SITES.keep.z) < 2 || !!bridgeAt(x, z, 15);
  const B = w.buildings, keep = [], hit = {};
  for (let i = 0; i < B.length / 7; i++) {
    let gone = false;
    for (const [name, s] of Object.entries(SITES)) if (s.inside && outside(s.pad, B[i * 7] - s.x, B[i * 7 + 1] - s.z) < 2) { gone = true; hit[name] = (hit[name] || 0) + 1; }
    for (const [name, s] of Object.entries(SITES)) for (const [dx, dz, r] of s.drop) {
      if (Math.hypot(B[i * 7] - s.x - dx, B[i * 7 + 1] - s.z - dz) < r) { gone = true; hit[name] = (hit[name] || 0) + 1; }
    }
    if (!gone) keep.push(i);
  }
  const removed = B.length / 7 - keep.length;
  const nb = new Float32Array(keep.length * 7);
  keep.forEach((i, k) => nb.set(B.subarray(i * 7, i * 7 + 7), k * 7));
  w.buildings = nb; w.nBuildings = keep.length; w.occ = null;
  w.landmarkSites = { removed, hit };
  return w.landmarkSites;
}

const OUTLINE_PX = 34, FINE_PX = 70, HIDE_PX = 1.2;                          // height on screen (pixels) at which each layer comes in

export function buildLandmarks(scene, height) {
  const root = new THREE.Group(), nodes = {};
  root.name = 'landmarks';
  for (const data of [landmarkData, airportData, dockyardData, bridgeData, townData]) { const m = buildModel(data); root.add(m.root); Object.assign(nodes, m.nodes); }
  const list = [];
  for (const [name, s] of Object.entries(SITES)) {
    const g = nodes[name], y = s.y ?? height(s.x, s.z);
    g.position.set(s.x, y, s.z);
    list.push({ g, name, x: s.x, y: y + s.top / 2, z: s.z, r: s.r, top: s.top, hulls: [], fine: [] });
  }
  // those on the shore are cut at sea level (the ocean never writes depth, so their foundations would show through it)
  for (const it of list) toonifyAircraft(it.g, { outline: true, waterClip: !!SITES[it.name].shore });
  for (const it of list) it.g.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.isHull) { it.hulls.push(o); return; }
    if (o.userData.fine) it.fine.push(o);
    if (o.userData.decal || o.material.isMeshBasicMaterial) { o.material.polygonOffset = true; o.material.polygonOffsetFactor = -1; o.material.polygonOffsetUnits = -6; }
    o.castShadow = false; o.receiveShadow = true;
    o.matrixAutoUpdate = false; o.updateMatrix();
  });
  scene.add(root);
  root.updateMatrixWorld(true);
  return {
    root, list,
    /** px = the angle of one screen pixel (radians) */
    update(cam, px = 0.0008) {
      for (const it of list) {
        const d = Math.max(1, Math.hypot(it.x - cam.x, it.y - cam.y, it.z - cam.z) - it.r), h = it.top / (d * px);
        const near = it.near ? 0.9 : 1;                                       // a little hysteresis, so nothing flickers at the limit
        it.g.visible = Math.max(it.top, it.r) / (d * px) > HIDE_PX;
        const fine = h > FINE_PX * near, line = h > OUTLINE_PX * near;
        for (const m of it.fine) m.visible = fine;
        for (const m of it.hulls) m.visible = line;
        it.near = fine;
      }
    },
  };
}
