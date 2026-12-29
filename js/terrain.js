// Real Bermuda terrain: land-cover texture + chunked elevation mesh, runway frame, start positions.
// All heights come from the baked world (js/world.js). Sea level is y = 0.

import { applyDockyardWorld } from './dockyard.js';
import { applySeabaseWorld } from './seabase.js';
import { applyLandmarksWorld } from './landmarks.js';
import { applyShoreWorld } from './shore-plan.js';
import { createSand } from './beach-sand.js';
import * as THREE from 'three';
import { keepAlpha } from './post.js';
import { smoothstep } from './math3d.js';
import { CLS } from './world.js';
import { createGroundDetail, coastBand } from './detail.js';

let world = null;

// L.F. Wade International (TXKF) runway 12/30 — filled in from the baked OSM geometry.
// Local frame: v = along the runway axis (+ = runway-30 end), u = lateral (right of travel).
export const RUNWAY = {
  ax: 0.98, az: -0.2, px: 0.2, pz: 0.98,
  cx: 0, cz: 0, halfLen: 1480, width: 46, elevation: 3.7, headingDeg: 101.6,
};

export function setWorld(w) {
  applyDockyardWorld(w);                         // level the Dockyard quays, take out the boxes that become models, pier mask
  applySeabaseWorld(w);                          // Darrell's Island flying-boat base: levelled apron, no trees
  applyLandmarksWorld(w);                        // lighthouses, hotels, City Hall...: take out the map's boxes, level the ground (js/landmarks.js)
  applyShoreWorld(w);                            // the south shore: which coast faces the ocean, the ground behind cliffs and beaches (js/shore-plan.js)
  world = w;
  const rw = w.meta.airport.runway;
  if (rw) {
    RUNWAY.headingDeg = rw.headingDeg;
    const h = rw.headingDeg * Math.PI / 180;
    RUNWAY.ax = Math.sin(h); RUNWAY.az = -Math.cos(h);
    RUNWAY.cx = (rw.a[0] + rw.b[0]) / 2; RUNWAY.cz = (rw.a[1] + rw.b[1]) / 2;
    RUNWAY.halfLen = rw.length / 2;
    RUNWAY.width = rw.width;
  }
  RUNWAY.elevation = w.meta.airport.ele;
  RUNWAY.px = -RUNWAY.az; RUNWAY.pz = RUNWAY.ax;
  w.airStart = w.computeAirStart();
}
export function getWorld() { return world; }

export function runwayFrame(x, z) {
  const dx = x - RUNWAY.cx, dz = z - RUNWAY.cz;
  return { u: dx * RUNWAY.px + dz * RUNWAY.pz, v: dx * RUNWAY.ax + dz * RUNWAY.az };
}

export function corridorDistance(x, z, margin = 0) {
  const { u, v } = runwayFrame(x, z);
  const du = Math.max(Math.abs(u) - (RUNWAY.width / 2 + margin), 0);
  const dv = Math.max(Math.abs(v) - (RUNWAY.halfLen + margin), 0);
  return Math.hypot(du, dv);
}

export function runwayLocalToWorld(v, u) {
  return { x: RUNWAY.cx + v * RUNWAY.ax + u * RUNWAY.px, z: RUNWAY.cz + v * RUNWAY.az + u * RUNWAY.pz };
}

// Terrain elevation used by physics: land follows the shore profile (0 at the waterline), sea = -depth.
export function height(x, z) { return world ? world.height(x, z) : -50; }

// Height of the RENDERED terrain mesh: the same 12.5 m vertices (world.shoreHeight) and the same
// triangle split as buildTerrainMesh(). The light aircraft use this for their wheels / feet so
// they stand on the ground you see anywhere on the island (between vertices the mesh and the
// 24 m elevation grid can differ by a couple of metres on beaches and slopes). Sea = height().
export function meshHeight(x, z) {
  if (!world) return -50;
  if (world.classAt(x, z) === CLS.SEA) return world.height(x, z);
  const L = world.L;
  const fx = (x - L.xmin) / STEP, fz = (z - L.zmin) / STEP;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const hAt = (ii, jj) => world.shoreHeight(L.xmin + ii * STEP, L.zmin + jj * STEP);
  if (u + v <= 1) {
    const ha = hAt(i, j), hb = hAt(i + 1, j), hc = hAt(i, j + 1);
    return ha + (hb - ha) * u + (hc - ha) * v;
  }
  const hb = hAt(i + 1, j), hc = hAt(i, j + 1), hd = hAt(i + 1, j + 1);
  return hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
}

export function slopeAt(x, z, d = 6) {
  const gx = (height(x + d, z) - height(x - d, z)) / (2 * d);
  const gz = (height(x, z + d) - height(x, z - d)) / (2 * d);
  return Math.hypot(gx, gz);
}

export function startPositions() {
  const v0 = -RUNWAY.halfLen + 70;
  const p = runwayLocalToWorld(v0, 0);
  const yaw = -RUNWAY.headingDeg * Math.PI / 180;
  const a = world ? world.airStart : { x: -9000, z: 3000, dirX: 0.8, dirZ: -0.6, headingDeg: 53 };
  const hd = a.headingDeg * Math.PI / 180;
  return {
    runway: {
      x: p.x, y: RUNWAY.elevation + 1.6, z: p.z,
      vx: 0, vy: 0, vz: 0, yaw,
      onGround: true, gearDown: true, throttle: 0,
    },
    airborne: {
      x: a.x, y: 610, z: a.z,
      vx: Math.sin(hd) * 170, vy: 0, vz: -Math.cos(hd) * 170,
      yaw: -hd,
      onGround: false, gearDown: false, throttle: 0.55,
    },
  };
}

// ---------------------------------------------------------------- land-colour texture
function hash(i) {
  i = (i ^ 61) ^ (i >>> 16); i = Math.imul(i, 9); i ^= i >>> 4; i = Math.imul(i, 0x27d4eb2d); i ^= i >>> 15;
  return (i >>> 0) / 4294967296;
}

// sRGB base colours per land-cover class (Bermuda: deep cedar/palmetto green, pink-cream beaches)
export const PALETTE = [];
PALETTE[CLS.LAND] = [96, 132, 66];
PALETTE[CLS.BEACH] = [240, 203, 200];      // Bermuda's pink sand (crushed red foraminifera + coral): pale rose-cream, not yellow
PALETTE[CLS.ROCK] = [116, 117, 124];
PALETTE[CLS.WOOD] = [36, 82, 44];
PALETTE[CLS.SCRUB] = [84, 120, 62];
PALETTE[CLS.GRASS] = [122, 164, 80];
PALETTE[CLS.FARM] = [140, 158, 88];
PALETTE[CLS.WET] = [66, 108, 78];
PALETTE[CLS.URBAN] = [124, 134, 100];
PALETTE[CLS.PAVE] = [92, 94, 100];
PALETTE[CLS.WATER] = [58, 140, 150];
PALETTE[CLS.GOLF] = [112, 172, 82];
PALETTE[CLS.AIRFIELD] = [116, 160, 80];

export function buildLandTexture(w) {
  const L = w.L, N = L.w * L.h;
  const data = new Uint8Array(N * 4), band = coastBand(w, 3);
  for (let j = 0; j < L.h; j++) {
    for (let i = 0; i < L.w; i++) {
      const k = j * L.w + i, c = w.cls[k], r = w.road[k];
      const o = k * 4;
      if (c === CLS.SEA && r < 40) { data[o + 3] = 0; data[o] = 60; data[o + 1] = 130; data[o + 2] = 140; continue; }
      let base = PALETTE[c] || PALETTE[CLS.LAND];
      // The terrain shader draws the sand (js/beach-sand.js). Where a beach meets the green, the map underneath is painted green a
      // cell or two under the sand, so no blurred pink shows past the crisp edge.
      if (c === CLS.BEACH && w.beachDist) {
        let g = -1;
        for (let b = -2; b <= 2 && g < 0; b++) for (let a = -2; a <= 2; a++) {
          const q = w.cls[(j + b) * L.w + i + a];
          if (q !== undefined && q !== CLS.BEACH && q !== CLS.SEA && q !== CLS.ROCK) { g = q; break; }
        }
        if (g >= 0) base = PALETTE[g] || base;
      }
      const n1 = hash(k * 2654435761), n2 = hash((i >> 2) * 7919 + (j >> 2) * 104729);
      let f = 0.88 + 0.16 * n1 + 0.16 * n2;
      if (c === CLS.WOOD) f = 0.78 + 0.34 * n1 + 0.22 * n2;       // mottled canopy
      let rr = base[0] * f, gg = base[1] * f, bb = base[2] * f;
      // the shoreline: dark brown-grey limestone rock wherever there is no beach (Bermuda's coast is wave-cut eolianite,
      // darkened by algae and spray); beaches keep their pink sand with a damp, darker strip at the water
      const bd = band[k];
      if (bd) {
        if (c === CLS.BEACH) {
          if (bd === 1) { const t = 0.55 + 0.25 * n1; rr += (205 - rr) * t; gg += (156 - gg) * t; bb += (150 - bb) * t; }
        } else if (c !== CLS.PAVE && c !== CLS.AIRFIELD && r < 100) {
          // Real Bermuda shore rock (Wikimedia Commons photos of Horseshoe Bay, Church Bay and the north shore): blue-grey, pitted
          // limestone weathered pale in patches, stained dark in the wet splash zone, with dark scrub right at the top edge
          const reach = 1.0 + 2.0 * hash((i >> 1) * 7919 + (j >> 1) * 104729 + 3);     // ragged: 1 to 3 cells deep
          const t = Math.min(1, Math.max(0, reach - (bd - 1)));
          const mixv = hash((i >> 2) * 31337 + (j >> 2) * 17 + 9);                     // warm brown <-> cool grey patches
          const pale = hash((i >> 1) * 15485863 + (j >> 1) * 32452843 + 5);            // sun-bleached pale patches
          const wet = bd === 1 ? 0.62 : bd === 2 ? 0.86 : 1.0;                         // darkest right at the waterline
          const k2 = (0.88 + 0.3 * n1) * wet * (1 + 0.42 * Math.max(0, pale - 0.55) * (bd === 1 ? 0.3 : 1));
          const rc = (96 + 10 * (1 - mixv)) * k2, gc = (98 + 8 * (1 - mixv)) * k2, bc = (100 + 6 * mixv) * k2;
          const tt = t * 0.94;
          rr += (rc - rr) * tt; gg += (gc - gg) * tt; bb += (bc - bb) * tt;
        }
      }
      if (r > 0) {
        // with the vector road network present the roads are real geometry; the painted pixels only remain as a faint
        // worn-ground hint (and as the far-distance road lines beyond the 3D road range)
        const t = (r / 255) * (w.roads ? 0.38 : 0.92);
        rr += (112 - rr) * t; gg += (112 - gg) * t; bb += (114 - bb) * t;
      }
      // keep within a byte: a Uint8Array wraps instead of clamping, so pale sand (238 x up to 1.2) used to wrap its red to ~20
      // and turn turquoise. Scale the colour down (hue kept) rather than clipping a channel.
      const mx = Math.max(rr, gg, bb); if (mx > 255) { const s = 255 / mx; rr *= s; gg *= s; bb *= s; }
      data[o] = rr; data[o + 1] = gg; data[o + 2] = bb; data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, L.w, L.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- terrain mesh (chunked)
export const CHUNK = 1000;
export const STEP = 12.5;      // metres between mesh vertices: fine enough for a beach (a few tens of metres wide) to shelve into the sea

export function buildTerrainMesh() {
  const w = world, L = w.L;
  const tex = buildLandTexture(w);
  const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 1, metalness: 0 });
  const WORLD_W = L.w * L.res, WORLD_H = L.h * L.res;
  const detail = typeof document !== 'undefined' && !/[?&]nodetail\b/.test(location.search) ? createGroundDetail(w) : null;   // close-range grain (js/detail.js)
  const sand = createSand(w);                                                          // crisp-edged pink sand (js/beach-sand.js)
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 wp = vMapUv * vec2(${WORLD_W.toFixed(1)}, ${WORLD_H.toFixed(1)});
        float dn = 0.84 + 0.20 * vn(wp / 5.0) + 0.14 * vn(wp / 1.7) + 0.08 * vn(wp / 24.0);
        diffuseColor.rgb *= dn;`);
    sand.patch(sh);
    if (detail) detail.patch(sh);
  };

  // shared index buffer
  const n = Math.round(CHUNK / STEP), vn = n + 1;
  const index = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * vn + i, b = a + 1, c = a + vn, d = c + 1;
    index.push(a, c, b, b, c, d);
  }
  const indexAttr = new THREE.BufferAttribute(new Uint32Array(index), 1);

  const group = new THREE.Group();
  group.name = 'terrain';
  const hAt = (x, z) => w.shoreHeight(x, z);                  // the same shore profile the physics uses (js/world.js)
  const nx = Math.ceil(WORLD_W / CHUNK), nz = Math.ceil(WORLD_H / CHUNK);
  let chunks = 0;
  for (let cz = 0; cz < nz; cz++) {
    for (let cx = 0; cx < nx; cx++) {
      const x0 = L.xmin + cx * CHUNK, z0 = L.zmin + cz * CHUNK;
      // skip chunks with no land / road
      let has = false;
      const i0 = Math.floor((x0 - L.xmin) / L.res), j0 = Math.floor((z0 - L.zmin) / L.res);
      const ci = Math.round(CHUNK / L.res);
      for (let j = j0; j < Math.min(L.h, j0 + ci) && !has; j += 3) {
        for (let i = i0; i < Math.min(L.w, i0 + ci); i += 3) {
          if (w.cls[j * L.w + i] || w.road[j * L.w + i] > 60) { has = true; break; }
        }
      }
      if (!has) continue;
      const pos = new Float32Array(vn * vn * 3), nor = new Float32Array(vn * vn * 3), uv = new Float32Array(vn * vn * 2);
      let ymin = 1e9, ymax = -1e9;
      for (let j = 0; j < vn; j++) {
        for (let i = 0; i < vn; i++) {
          const x = x0 + i * STEP, z = z0 + j * STEP, y = hAt(x, z), k = j * vn + i;
          pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
          const gx = (hAt(x + STEP, z) - hAt(x - STEP, z)) / (2 * STEP), gz = (hAt(x, z + STEP) - hAt(x, z - STEP)) / (2 * STEP);
          const il = 1 / Math.hypot(gx, 1, gz);
          nor[k * 3] = -gx * il; nor[k * 3 + 1] = il; nor[k * 3 + 2] = -gz * il;
          uv[k * 2] = (x - L.xmin) / WORLD_W; uv[k * 2 + 1] = (z - L.zmin) / WORLD_H;
          if (y < ymin) ymin = y; if (y > ymax) ymax = y;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(indexAttr);
      geo.boundingBox = new THREE.Box3(new THREE.Vector3(x0, ymin, z0), new THREE.Vector3(x0 + CHUNK, ymax, z0 + CHUNK));
      geo.boundingSphere = new THREE.Sphere();
      geo.boundingBox.getBoundingSphere(geo.boundingSphere);
      const mesh = new THREE.Mesh(geo, mat);
      group.add(mesh);
      chunks++;
    }
  }
  group.userData.chunks = chunks;
  group.userData.texture = tex;
  group.userData.detail = detail;
  return group;
}

// ---------- fake blob shadow (grounds the jet cheaply) ----------
export function makeBlobShadow(scene) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const sprite = new THREE.Sprite(keepAlpha(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })));
  sprite.renderOrder = 2;
  scene.add(sprite);
  return sprite;
}

export { smoothstep };
