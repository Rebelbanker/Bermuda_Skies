// The south shore: Bermuda's grey limestone cliffs, crags, boulders and boiler reefs, and a few things on the beaches.
// Modelled in Blender (tools/blender/shore.py -> js/models/shore.js), placed by js/shore-plan.js.
//
// Everything is one BatchedMesh, so the whole coast costs one draw call (plus one each for the ink outlines, the foam round the
// rocks that stand in the sea and the sunken part of the boiler reefs). Each piece has three levels of detail, picked from its size on the screen.

import * as THREE from 'three';
import data from './models/shore.js';
import { planShore } from './shore-plan.js';
import { outlineUniforms } from './look.js';
import { keepAlpha } from './post.js';
import { rocks } from './shore-solid.js';

function bytes(b64) { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; }

function geometry(l) {
  const g = new THREE.BufferGeometry(), q = new Int16Array(bytes(l.pos)), p = new Float32Array(q.length), c = new Uint8Array(bytes(l.col)), cl = new Float32Array(c.length);
  for (let i = 0; i < q.length; i++) p[i] = q[i] / 200;
  for (let i = 0; i < c.length; i++) { const v = c[i] / 255; cl[i] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(l.nrm)), 3, true));
  g.setAttribute('smo', new THREE.BufferAttribute(new Int8Array(bytes(l.smo)), 3, true));        // smooth normals, for the outline
  g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  return g;
}

function rockMaterial() {
  const ramp = new THREE.DataTexture(new Uint8Array([140, 205, 255]), 3, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRock; varying float vWY;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRock = position * vec3(length(batchingMatrix[0].xyz), length(batchingMatrix[1].xyz), length(batchingMatrix[2].xyz));
        vWY = (modelMatrix * batchingMatrix * vec4(position, 1.0)).y;`);
    // the sea never writes depth, so anything under it is simply not drawn. Up close the grey rock shows its beds: thin darker
    // lines along the strata (screen-size aware, so they melt away with distance instead of shimmering)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRock; varying float vWY;
        float rh(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float rn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(rh(i), rh(i + vec3(1,0,0)), f.x), mix(rh(i + vec3(0,1,0)), rh(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(rh(i + vec3(0,0,1)), rh(i + vec3(1,0,1)), f.x), mix(rh(i + vec3(0,1,1)), rh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('void main() {', 'void main() {\n  if (vWY < 0.0) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float mxc = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), mnc = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        float isRock = 1.0 - smoothstep(0.28, 0.5, (mxc - mnc) / max(mxc, 0.001));
        float fw = length(fwidth(vRock));
        if (isRock > 0.01 && fw < 0.5) {
          float bed = dot(vRock, vec3(-0.42, 0.86, 0.12)) + 0.5 * rn(vRock * 0.7);
          float ln = abs(fract(bed * 1.9) - 0.5) * 2.0;
          float line = 1.0 - smoothstep(0.10, 0.30, ln + 0.35 * rn(vRock * 1.7) - 0.12);
          float pit = smoothstep(0.62, 0.78, rn(vRock * 4.2));
          diffuseColor.rgb *= 1.0 - isRock * (0.30 * line * (1.0 - smoothstep(0.10, 0.45, fw)) + 0.26 * pit * (1.0 - smoothstep(0.04, 0.16, fw)));
        }`);
  };
  return m;
}

function outlineMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: outlineUniforms, side: THREE.BackSide,
    vertexShader: /* glsl */`
      #include <common>
      #include <batching_pars_vertex>
      attribute vec3 smo; uniform float pxWorld; uniform float px; varying float vWY;
      void main() {
        #include <batching_vertex>
        vec4 w = modelMatrix * batchingMatrix * vec4(position, 1.0);
        vWY = w.y;
        vec4 mv = viewMatrix * w;
        float d = max(length(mv.xyz), 0.5);
        mv.xyz += normalize(mat3(viewMatrix) * mat3(batchingMatrix) * smo) * clamp(d * pxWorld * px, 0.006, 0.35);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 color; varying float vWY;
      void main() { if (vWY < 0.0) discard; gl_FragColor = vec4(color, 1.0); }`,
  });
}

/** Foam washing round the rocks that stand in the sea: a flat ragged ring that breathes with the swell. */
function buildFoam(list, U) {
  const n = 40, pos = [], idx = [];
  for (let r = 0; r < 2; r++) for (let k = 0; k <= n; k++) pos.push(Math.cos(k / n * 2 * Math.PI), r, Math.sin(k / n * 2 * Math.PI));
  for (let k = 0; k < n; k++) idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const mat = keepAlpha(new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute float reef; varying vec3 vP; varying float vK; varying float vD; varying float vS;
      void main() {
        vK = position.y;
        float inner = mix(0.72, 0.52, reef);                              // on a reef the surf runs right over the rim
        vec4 w = instanceMatrix * vec4(position.x * mix(inner, 1.0, vK), 0.0, position.z * mix(inner, 1.0, vK), 1.0);
        w.xz += normalize(w.xz - instanceMatrix[3].xz) * vK * 2.4;
        // round a boiler reef only the side facing the open sea breaks white, so it does not read as a ring
        vS = mix(1.0, smoothstep(0.25, 0.85, dot(normalize(w.xz - instanceMatrix[3].xz), vec2(0.35, 0.94))), reef);
        w.y = mix(0.12, 0.46, reef * (1.0 - smoothstep(0.55, 1.0, vK))); vP = w.xyz; vD = distance(w.xyz, cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec3 vP; varying float vK; varying float vD; varying float vS;
      float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float swell = 0.5 + 0.5 * sin(uTime * 0.9 + vP.x * 0.05 + vP.z * 0.07);
        float edge = 0.50 + 0.34 * swell + 0.55 * (n(vP.xz * 0.55 + uTime * 0.12) - 0.5) + 0.3 * (n(vP.xz * 1.7 - uTime * 0.2) - 0.5);
        float a = (1.0 - smoothstep(edge - 0.05, edge + 0.05, vK)) * smoothstep(0.40, 0.52, n(vP.xz * 0.2 + 7.0) + 0.14 * swell);
        a *= 0.9 * smoothstep(0.35, 0.5, vS + 0.5 * (n(vP.xz * 0.45) - 0.5)) * (1.0 - smoothstep(1800.0, 2600.0, vD));
        if (a < 0.01) discard;
        gl_FragColor = vec4(0.96, 0.99, 1.0, a);
      }`,
  }));
  const mesh = new THREE.InstancedMesh(g, mat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  list.forEach((p, i) => {
    const b = data[p.k], rx = (b.hi[0] - b.lo[0]) / 2 * p.sx * 0.93, rz = (b.hi[2] - b.lo[2]) / 2 * p.sz * 0.93;
    const cx = (b.hi[0] + b.lo[0]) / 2 * p.sx, cz = (b.hi[2] + b.lo[2]) / 2 * p.sz, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    m.compose(new THREE.Vector3(p.x + cx * c + cz * s, 0, p.z - cx * s + cz * c), q.setFromAxisAngle(up, p.yaw), new THREE.Vector3(rx, 1, rz));
    mesh.setMatrixAt(i, m);
  });
  g.setAttribute('reef', new THREE.InstancedBufferAttribute(new Float32Array(list.map((p) => (/^boiler/.test(p.k) ? 1 : 0))), 1));
  mesh.name = 'shore:foam'; mesh.renderOrder = 1; mesh.computeBoundingSphere();
  return mesh;
}

/** The body of a boiler reef under the water: a dark, ragged brown ring seen through the turquoise. */
function buildReefs(list) {
  const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const mat = keepAlpha(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vU; varying vec3 vP; void main() { vU = position.xz; vec4 w = instanceMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`
      varying vec2 vU; varying vec3 vP;
      float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float r = length(vU) + 0.62 * (n(vP.xz * 0.16) - 0.5) + 0.24 * (n(vP.xz * 0.6) - 0.5);
        float a = (0.35 + 0.65 * smoothstep(0.12, 0.30, r)) * (1.0 - smoothstep(0.66, 0.84, r));
        if (a < 0.01) discard;
        gl_FragColor = vec4(mix(vec3(0.10, 0.13, 0.09), vec3(0.24, 0.20, 0.10), n(vP.xz * 0.5)), a * 0.72);
      }`,
  }));
  const mesh = new THREE.InstancedMesh(g, mat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  list.forEach((p, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, 0.05, p.z), q.setFromAxisAngle(up, p.yaw), new THREE.Vector3(data[p.k].hi[0] * 1.5 * p.sx, 1, data[p.k].hi[2] * 1.5 * p.sz))));
  mesh.name = 'shore:reefs'; mesh.renderOrder = 0; mesh.computeBoundingSphere();
  return mesh;
}

const LOD_PX = [80, 20], HIDE_PX = 1.6, INK_PX = 60;                     // height on screen (pixels) for each level of detail, and for the outline

export function buildShore(scene, w) {
  const plan = planShore(w), names = Object.keys(data);
  rocks.load(plan, data);                                                // the same pieces, solid for the flight model
  const geos = names.map((k) => data[k].lods.map(geometry));
  const verts = geos.flat().reduce((a, g) => a + g.attributes.position.count, 0);
  const make = (mat, count) => {
    const b = new THREE.BatchedMesh(count, verts, 0, mat), ids = {};
    names.forEach((k, i) => { ids[k] = geos[i].map((g) => b.addGeometry(g)); });
    b.sortObjects = false; b.matrixAutoUpdate = false; b.frustumCulled = false;
    return { b, ids };
  };
  const rock = make(rockMaterial(), plan.length), ink = make(outlineMaterial(), plan.length);
  rock.b.name = 'shore'; ink.b.name = 'shore:ink'; rock.b.receiveShadow = true; ink.b.userData.isHull = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const items = plan.map((p, i) => {
    const d = data[p.k];
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.yaw), new THREE.Vector3(p.sx, p.sy, p.sz));
    for (const s of [rock, ink]) { s.b.addInstance(s.ids[p.k][0]); s.b.setMatrixAt(i, m); }
    const v = d.kind === 'rock' ? 0.88 + 0.2 * (((p.x * 0.37 + p.z * 0.73) % 1 + 1) % 1) : 1;       // no two rocks quite the same grey
    rock.b.setColorAt(i, col.setRGB(v, v, v));
    ink.b.setVisibleAt(i, false);
    return { x: p.x, y: p.y + 2, z: p.z, size: Math.max((d.hi[1] - Math.max(0, d.lo[1])) * p.sy, (d.hi[0] - d.lo[0]) * p.sx * 0.4), k: p.k, lod: 0, on: true, line: false };
  });
  const U = { uTime: { value: 0 } }, foam = buildFoam(plan.filter((p) => p.sea), U), reefs = buildReefs(plan.filter((p) => /^boiler/.test(p.k)));
  scene.add(rock.b, ink.b, reefs, foam);
  geos.flat().forEach((g) => g.dispose());
  const last = new THREE.Vector3(1e9, 0, 0); let lastPx = 0;
  return {
    plan, mesh: rock.b, ink: ink.b, foam,
    /** px = the angle of one screen pixel (radians) */
    update(t, cam, px = 0.0008) {
      U.uTime.value = t;
      if (last.distanceToSquared(cam) < 36 && Math.abs(px / lastPx - 1) < 0.05) return;            // levels only change as the camera moves
      last.copy(cam); lastPx = px;
      let inked = 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i], h = it.size / (Math.max(1, Math.hypot(it.x - cam.x, it.y - cam.y, it.z - cam.z)) * px);
        const up = (lim, was) => h > (was ? lim * 0.88 : lim);                                     // a little hysteresis
        const lod = up(LOD_PX[0], it.lod < 1) ? 0 : up(LOD_PX[1], it.lod < 2) ? 1 : 2, on = h > HIDE_PX, line = up(INK_PX, it.line);
        if (on !== it.on) { rock.b.setVisibleAt(i, on); it.on = on; }
        if (line !== it.line) { ink.b.setVisibleAt(i, line); it.line = line; }
        if (lod !== it.lod) { rock.b.setGeometryIdAt(i, rock.ids[it.k][lod]); ink.b.setGeometryIdAt(i, ink.ids[it.k][lod]); it.lod = lod; }
        if (line) inked++;
      }
      ink.b.visible = inked > 0;
    },
  };
}
