// The Blender houses and garden pieces as three.js geometry, and the material that paints them.
// A corner carries a PART (wall, roof, trim, shutter...) and a small layer number, not a colour: every house has its own wall and
// shutter colour. Things that lie flat on a wall fade into the wall colour just before they become too small to draw, so nothing pops.
import * as THREE from 'three';
import { MODELS } from './houses-plan.js';

const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** level: 0 close up .. 3 far */
export function modelGeometry(name, level) {
  const d = MODELS[name].lods[level], q = new Int16Array(bytes(d.pos).buffer), part = bytes(d.part), n = d.n * 3;
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), pt = new Uint8Array(n);
  for (let i = 0; i < n * 3; i++) pos[i] = q[i] / 200;
  for (let t = 0; t < d.n; t++) {
    const o = t * 9, ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2], bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = 127 / (Math.hypot(nx, ny, nz) || 1);
    for (let k = 0; k < 3; k++) { const c = t * 3 + k; nor[c * 4] = Math.round(nx * l); nor[c * 4 + 1] = Math.round(ny * l); nor[c * 4 + 2] = Math.round(nz * l); pt[c] = part[t]; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute('part', new THREE.BufferAttribute(pt, 1));
  g.userData.tris = d.n;
  return g;
}

const lin = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
/** uMpp: the angle of one screen pixel. garden: pieces dissolve in the distance and have no walls. */
export function houseMaterial(uMpp, garden = null) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.88 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uMpp = uMpp; if (garden) sh.uniforms.uFar = garden;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float part; attribute vec4 aShut; uniform float uMpp;
        varying vec3 vPaint; varying float vLift; varying float vDist;`)
      // foundations stop just under the ground (aShut.w: whole part = depth in 10 cm, fraction = a random number) and at the waterline:
      // the sea is see-through and the harbour edges have no side, so anything deeper would show
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float seed = fract(aShut.w);
        transformed.y = max(transformed.y, max(-instanceMatrix[3].y, -floor(aShut.w) * 0.1) / length(instanceMatrix[1].xyz));`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        float layer = floor(part / 16.0), p = part - layer * 16.0;
        vDist = length(mvPosition.xyz);
        float mpp = vDist * uMpp;
        vec3 wall = instanceColor.rgb, c = wall; vLift = 0.0;
        bool onWall = layer > 0.5;
        if (p > 0.5 && p < 1.5) { c = mix(${lin(0xf4f3ee)}, ${lin(0xfffffb)}, fract(seed * 7.0)); if (seed < 0.06) c = ${lin(0xc9c8c4)}; vLift = 0.16;
          // the upright faces of the steps are drawn darker, like ink lines, so the stepped roof reads from a distance
          float riser = 1.0 - smoothstep(0.02, 0.12, abs(normal.y)); riser *= 1.0 - smoothstep(0.30, 0.47, mpp); c *= 1.0 - 0.25 * riser; vLift -= 0.10 * riser; }
        else if (p > 1.5 && p < 2.5) { c = ${lin(0xf7f5ee)}; vLift = 0.10; if (onWall) { c = mix(c, wall, smoothstep(0.085, 0.125, mpp)); vLift = 0.0; } }
        else if (p > 2.5 && p < 3.5) c = mix(aShut.rgb, wall, smoothstep(0.30, 0.47, mpp));
        else if (p > 3.5 && p < 4.5) c = mix(${lin(0x33485c)}, wall, smoothstep(0.30, 0.47, mpp));
        else if (p > 4.5 && p < 5.5) c = mix(layer > 1.5 && layer < 2.5 ? aShut.rgb * 1.15 : aShut.rgb, wall, smoothstep(0.30, 0.47, mpp));
        else if (p > 5.5 && p < 6.5) c = onWall ? aShut.rgb * 0.6 : ${lin(0xcfc6b4)};
        else if (p > 6.5 && p < 7.5) { c = ${lin(0xd8d0bf)}; if (onWall) c = mix(mix(c, wall, 0.45), wall, smoothstep(0.085, 0.125, mpp)); }
        else if (p > 7.5 && p < 8.5) c = ${lin(0x4f8436)} * (0.85 + 0.3 * seed);
        else if (p > 8.5 && p < 9.5) c = ${lin(0x679c42)} * (0.85 + 0.3 * seed);
        else if (p > 9.5 && p < 10.5) c = mix(aShut.rgb, ${lin(0x4f8436)}, smoothstep(0.085, 0.125, mpp));
        else if (p > 10.5) c = aShut.rgb;
        vPaint = c;
        // lift things that lie on a wall a little toward the eye, so they never flicker against it
        if (onWall) { vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 0.0006 * layer), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPaint; varying float vLift; varying float vDist;${garden ? ' uniform float uFar;' : ''}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb = vPaint;
        ${garden ? 'if (smoothstep(uFar * 0.7, uFar, vDist) > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;' : ''}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(vLift) + vPaint * step(vLift, 0.0) * 0.16;   // painted walls keep their colour in the shade');
  };
  m.customProgramCacheKey = () => 'house' + (garden ? 'G' : '');
  return m;
}

/** One instanced mesh that is refilled as the camera moves: push(matrix array, offset, colour array, offset, shutter array, offset) */
export function instanced(geo, mat, cap, name) {
  const mesh = new THREE.InstancedMesh(geo, mat, 1), st = { mesh, tris: geo.userData.tris, n: 0, cap: 0 };
  mesh.count = 0; mesh.frustumCulled = false; mesh.name = name;
  const room = (n) => {
    if (n <= st.cap) return;
    const c = Math.min(Math.max(n, 16) * 2, Math.max(cap, n)), grow = (a, k) => { const b = new Float32Array(c * k); if (a && st.cap) b.set(a.array.subarray(0, st.cap * k)); const t = new THREE.InstancedBufferAttribute(b, k); t.setUsage(THREE.DynamicDrawUsage); return t; };
    const old = [mesh.instanceMatrix, mesh.instanceColor, geo.getAttribute('aShut')];
    mesh.dispose(); geo.dispose();                                      // frees the old, smaller buffers; three makes the new ones at the next draw
    mesh.instanceMatrix = grow(old[0], 16); mesh.instanceColor = grow(old[1], 3); geo.setAttribute('aShut', grow(old[2], 4)); st.cap = c;
  };
  room(16);
  st.push = (M, i, C, S) => {
    room(st.n + 1); const k = st.n++, a = mesh.instanceMatrix.array, c = mesh.instanceColor.array, s = geo.attributes.aShut.array;
    for (let j = 0; j < 16; j++) a[k * 16 + j] = M[i * 16 + j];
    for (let j = 0; j < 3; j++) c[k * 3 + j] = C[i * 3 + j];
    for (let j = 0; j < 4; j++) s[k * 4 + j] = S[i * 4 + j];
  };
  st.done = () => {
    mesh.count = st.n; mesh.visible = st.n > 0; if (!st.n) return;
    for (const a of [mesh.instanceMatrix, mesh.instanceColor, geo.attributes.aShut]) { a.clearUpdateRanges(); a.addUpdateRange(0, st.n * a.itemSize); a.needsUpdate = true; }
  };
  return st;
}
