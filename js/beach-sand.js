// Bermuda's pink sand on the terrain. The land map is a 6 m grid, so painted into the land texture a beach is a blur between
// sand and grass. Here the terrain shader draws it instead, from a small mask: a crisp, slightly wavy edge at the back of the
// beach, pale rose sand, the deeper pink drift lines the waves leave (the red foraminifera collect there) and a wet strip.

import * as THREE from 'three';
import { CLS } from './world.js';

/** RG per land cell: R = sand (carried a few cells out under the water, so the waterline does not fade), G = 16 x cells from the sea. Pure. */
export function sandMask(w) {
  const W = w.L.w, H = w.L.h, out = new Uint8Array(W * H * 2), cls = w.cls;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, o = k * 2;
    out[o + 1] = Math.min(255, (w._coast ? w._coast[k] : 1) * 16);
    if (cls[k] === CLS.BEACH) { out[o] = 255; continue; }
    if (cls[k] !== CLS.SEA) continue;
    search: for (let r = 1; r <= 3; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      const y = j + b, x = i + a;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const c = cls[y * W + x];
      if (c === CLS.SEA) continue;
      if (c === CLS.BEACH) out[o] = 255;
      if (Math.max(Math.abs(a), Math.abs(b)) === r) break search;                  // the nearest land decides
    }
  }
  return out;
}

export function createSand(w) {
  const tex = new THREE.DataTexture(sandMask(w), w.L.w, w.L.h, THREE.RGFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.unpackAlignment = 1; tex.needsUpdate = true;
  const C = (hex) => ({ value: new THREE.Color(hex) });
  const uniforms = { tSand: { value: tex }, uSandDry: C(0xffdcd2), uSandPink: C(0xf7a8a0), uSandWet: C(0xe6a9a0), uLandSize: { value: new THREE.Vector2(w.L.w * w.L.res, w.L.h * w.L.res) } };
  return {
    uniforms,
    /** the terrain material's fragment shader, after `wp` (metres), vn() and `dn` are defined */
    patch(sh) {
      Object.assign(sh.uniforms, uniforms);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tSand; uniform vec3 uSandDry; uniform vec3 uSandPink; uniform vec3 uSandWet; uniform vec2 uLandSize;')
        .replace('diffuseColor.rgb *= dn;', `
          vec2 sm = texture2D(tSand, vMapUv).rg;
          float spx = max(length(dFdx(wp)), length(dFdy(wp)));                            // metres per pixel
          if (sm.r > 0.02) {
            float near = 1.0 - smoothstep(1.5, 6.0, spx);
            float edge = sm.r + near * (0.34 * (vn(wp / 3.1) - 0.5) + 0.16 * (vn(wp / 0.9) - 0.5));
            float ew = clamp(spx / 7.0, 0.04, 0.45), sandy0 = smoothstep(0.5 - ew, 0.5 + ew, edge);
            float sd = sm.g * 15.94 + 0.9 * (vn(wp / 7.0) - 0.5) + near * 0.35 * (vn(wp / 1.9) - 0.5);      // cells from the sea, wavy
            float blush = smoothstep(4.2, 1.2, sd) * 0.42 + 0.30 * smoothstep(0.45, 0.75, vn(wp / vec2(19.0, 11.0)));
            float drift = (1.0 - smoothstep(0.05, 0.20, abs(sd - 1.95))) * 0.32 + (1.0 - smoothstep(0.03, 0.14, abs(sd - 2.7))) * 0.2;      // the tide's drift lines
            vec3 sc = mix(uSandDry, uSandPink, clamp(blush + drift * near, 0.0, 0.85));
            sc = mix(sc, uSandWet, 0.8 * (1.0 - smoothstep(0.95, 1.15, sd)));
            diffuseColor.rgb = mix(diffuseColor.rgb, sc, sandy0);
            if (sm.r > 0.5) {                                                            // round off the 6 m steps of the land grid at the waterline
              vec2 q = vec2(8.0) / uLandSize, r = vec2(11.0, 0.0) / uLandSize.x, t = vec2(0.0, 11.0) / uLandSize.y; float lod = max(0.0, log2(spx / 6.0));      // explicit level: no derivatives inside a branch
              #define LA(o) textureLod(map, vMapUv + (o), lod).a
              diffuseColor.a = (LA(vec2(0.0)) * 2.0 + LA(q) + LA(-q) + LA(vec2(q.x, -q.y)) + LA(vec2(-q.x, q.y)) + LA(r) + LA(-r) + LA(t) + LA(-t)) / 10.0;
            }
            dn = mix(dn, 0.94 + 0.12 * vn(wp / 6.0), sandy0);
          }
          diffuseColor.rgb *= dn;`);
    },
  };
}
