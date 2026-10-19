// Traffic models and drawing: small Bermudian cars, vans, pink-and-blue buses and scooters with helmeted riders, drawn as
// four instanced meshes (a handful of draw calls for the whole island). Behaviour is in js/traffic-plan.js.
//
// The paint colour of each vehicle is a per-instance colour applied only to the vertices marked as paint (aPaint = 1); the
// rider's jacket and helmet use a second per-instance colour (aPaint = 2). Glass, tyres, lights and trim keep their own colours.
// A vehicle is drawn only while it covers about a pixel or more on screen.

import * as THREE from 'three';
import { buildNetwork, createTraffic, TYPES, TYPE_NAMES } from './traffic-plan.js';

const col = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

/** accumulates flat-shaded parts: pos, normal, colour, paint id */
class Parts {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; }
  quad(a, b, c, d, color, paint, ctr) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (a[0] + b[0] + c[0] + d[0]) / 4 - ctr[0], my = (a[1] + b[1] + c[1] + d[1]) / 4 - ctr[1], mz = (a[2] + b[2] + c[2] + d[2]) / 4 - ctr[2];
    if (nx * mx + ny * my + nz * mz < 0) { [b, d] = [d, b]; nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const v of [a, b, c, a, c, d]) { this.p.push(v[0], v[1], v[2]); this.n.push(nx, ny, nz); this.c.push(color[0], color[1], color[2]); this.k.push(paint); }
  }
  /** a tapered box: z0 is the rear, z1 the front; wb / wt half widths at the bottom / top; inRear / inFront pull the top in from each end */
  hexa({ cx = 0, y0, y1, z0, z1, wb, wt = wb, inRear = 0, inFront = 0, color, paint = 0 }) {
    const A = [cx - wb, y0, z0], B = [cx + wb, y0, z0], C = [cx + wb, y0, z1], D = [cx - wb, y0, z1];
    const E = [cx - wt, y1, z0 + inRear], F = [cx + wt, y1, z0 + inRear], G = [cx + wt, y1, z1 - inFront], H = [cx - wt, y1, z1 - inFront];
    const ctr = [cx, (y0 + y1) / 2, (z0 + z1) / 2];
    this.quad(A, B, C, D, color, paint, ctr); this.quad(E, F, G, H, color, paint, ctr);
    this.quad(A, B, F, E, color, paint, ctr); this.quad(D, C, G, H, color, paint, ctr);
    this.quad(A, D, H, E, color, paint, ctr); this.quad(B, C, G, F, color, paint, ctr);
  }
  /** a single flat quad facing +z (front) or -z (rear): headlights, tail lights */
  light(cx, y0, y1, hw, z, front, color) {
    const a = [cx - hw, y0, z], b = [cx + hw, y0, z], c = [cx + hw, y1, z], d = [cx - hw, y1, z];
    this.quad(a, b, c, d, color, 0, [cx, (y0 + y1) / 2, z - (front ? 1 : -1)]);
  }
  /** a wheel: cylinder along x */
  wheel(x, y, z, r, w, color = TYRE) {
    const g = new THREE.CylinderGeometry(r, r, w, 6).rotateZ(Math.PI / 2).translate(x, y, z).toNonIndexed();
    this.geo(g, color, 0);
  }
  geo(g, color, paint) {
    const gg = g.index ? g.toNonIndexed() : g;
    gg.computeVertexNormals();
    const P = gg.getAttribute('position'), N = gg.getAttribute('normal');
    for (let i = 0; i < P.count; i++) { this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(color[0], color[1], color[2]); this.k.push(paint); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aPaint', new THREE.Float32BufferAttribute(this.k, 1));
    g.computeBoundingSphere();
    return g;
  }
}
const TYRE = col(0x15161a), GLASS = col(0x1d2b38), LIGHT = col(0xfff3c8), TAIL = col(0xc42b20), TRIM = col(0x2a2c31);

export function carGeometry(van = false) {
  const P = new Parts(), L = van ? 2.3 : 1.95;
  P.hexa({ y0: 0.26, y1: van ? 1.05 : 0.88, z0: -L, z1: L, wb: 0.82, wt: 0.79, inFront: van ? 0.5 : 0.55, inRear: van ? 0.05 : 0.2, color: [1, 1, 1], paint: 1 });
  if (van) {
    P.hexa({ y0: 1.05, y1: 1.88, z0: -2.2, z1: 1.35, wb: 0.8, wt: 0.77, inFront: 0.35, inRear: 0.02, color: [1, 1, 1], paint: 1 });
    P.hexa({ y0: 1.1, y1: 1.62, z0: 1.0, z1: 1.45, wb: 0.74, wt: 0.7, inFront: 0.3, color: GLASS });
  } else {
    P.hexa({ y0: 0.88, y1: 1.38, z0: -1.15, z1: 0.9, wb: 0.77, wt: 0.62, inFront: 0.5, inRear: 0.3, color: GLASS });
    P.hexa({ y0: 1.38, y1: 1.46, z0: -0.95, z1: 0.52, wb: 0.64, wt: 0.6, color: [1, 1, 1], paint: 1 });
  }
  P.hexa({ y0: 0.26, y1: 0.5, z0: L, z1: L + 0.06, wb: 0.8, color: TRIM }); P.hexa({ y0: 0.26, y1: 0.5, z0: -L - 0.06, z1: -L, wb: 0.8, color: TRIM });
  for (const sx of [-1, 1]) {
    P.light(sx * 0.55, 0.58, 0.7, 0.15, L + 0.003, true, LIGHT);
    P.light(sx * 0.58, 0.6, 0.7, 0.13, -L - 0.003, false, TAIL);
    for (const z of [-1.2, 1.2]) P.wheel(sx * 0.73, 0.3, z * (van ? 1.12 : 1), 0.3, 0.2);
  }
  return P.geometry();
}

export function busGeometry() {
  const P = new Parts(), PINK = col(0xee7fae), BLUE = col(0x2d66bb), WHITE = col(0xf1f1ee);
  P.hexa({ y0: 0.5, y1: 3.05, z0: -5.25, z1: 5.25, wb: 1.2, wt: 1.14, inFront: 0.2, inRear: 0.12, color: PINK });
  P.hexa({ y0: 3.05, y1: 3.14, z0: -5.0, z1: 4.9, wb: 1.05, wt: 1.0, color: WHITE });
  P.hexa({ y0: 0.95, y1: 1.3, z0: -5.2, z1: 5.2, wb: 1.208, wt: 1.208, color: BLUE });                // blue skirt stripe
  for (const sx of [-1, 1]) {
    P.hexa({ cx: sx * 1.19, y0: 1.45, y1: 2.5, z0: -4.5, z1: 4.0, wb: 0.03, color: GLASS });           // side windows
    P.hexa({ cx: sx * 1.19, y0: 1.4, y1: 2.55, z0: 0.9, z1: 0.96, wb: 0.034, color: PINK });            // pillar between the windows
    for (const z of [-3.2, 3.5]) P.wheel(sx * 1.04, 0.52, z, 0.52, 0.3);
    P.light(sx * 0.8, 0.62, 0.78, 0.2, 5.253, true, LIGHT);
    P.light(sx * 0.9, 0.7, 0.85, 0.15, -5.253, false, TAIL);
  }
  P.hexa({ y0: 1.5, y1: 2.7, z0: 5.2, z1: 5.3, wb: 1.0, wt: 1.0, color: GLASS });                         // windscreen
  P.hexa({ y0: 2.0, y1: 2.6, z0: -5.3, z1: -5.2, wb: 0.9, wt: 0.9, color: GLASS });
  P.light(0, 2.76, 2.98, 0.55, 5.262, true, col(0x1b1b1b));                                                 // destination sign
  return P.geometry();
}

export function scooterGeometry() {
  const P = new Parts(), JEANS = col(0x252a3e), SKIN = col(0xc99a7a);
  for (const z of [-0.58, 0.62]) P.wheel(0, 0.2, z, 0.2, 0.1);
  P.hexa({ y0: 0.2, y1: 0.3, z0: -0.1, z1: 0.46, wb: 0.19, color: [1, 1, 1], paint: 1 });                // floorboard
  P.hexa({ y0: 0.26, y1: 0.66, z0: -0.82, z1: -0.08, wb: 0.2, wt: 0.16, inRear: 0.22, color: [1, 1, 1], paint: 1 });
  P.hexa({ y0: 0.28, y1: 0.95, z0: 0.44, z1: 0.64, wb: 0.19, wt: 0.13, inFront: 0.1, color: [1, 1, 1], paint: 1 });   // leg shield
  P.hexa({ y0: 0.2, y1: 0.95, z0: 0.66, z1: 0.7, wb: 0.035, color: TRIM });
  P.hexa({ y0: 0.95, y1: 1.0, z0: 0.46, z1: 0.54, wb: 0.32, color: TRIM });                               // handlebar
  P.hexa({ y0: 0.76, y1: 0.86, z0: 0.62, z1: 0.68, wb: 0.07, color: LIGHT });
  P.hexa({ y0: 0.66, y1: 0.73, z0: -0.62, z1: 0.0, wb: 0.15, wt: 0.14, inFront: 0.05, color: TRIM });      // seat
  P.hexa({ y0: 0.52, y1: 0.6, z0: -0.86, z1: -0.8, wb: 0.1, color: TAIL });
  // rider: jacket and helmet take the second colour
  P.hexa({ y0: 0.74, y1: 1.3, z0: -0.5, z1: -0.1, wb: 0.2, wt: 0.22, inRear: 0.0, inFront: 0.08, color: [1, 1, 1], paint: 2 });
  for (const sx of [-1, 1]) {
    P.hexa({ cx: sx * 0.26, y0: 0.98, y1: 1.24, z0: -0.4, z1: 0.5, wb: 0.05, inFront: 0.62, color: [1, 1, 1], paint: 2 });   // arms down to the bars
    P.hexa({ cx: sx * 0.17, y0: 0.32, y1: 0.78, z0: -0.1, z1: 0.38, wb: 0.075, inRear: 0.0, inFront: 0.34, color: JEANS });       // legs to the footboard
  }
  P.geo(new THREE.IcosahedronGeometry(0.15, 0).translate(0, 1.44, -0.14), [1, 1, 1], 2);
  P.hexa({ y0: 1.38, y1: 1.5, z0: -0.04, z1: 0.04, wb: 0.12, color: GLASS });                              // visor
  P.hexa({ y0: 1.26, y1: 1.34, z0: -0.2, z1: -0.04, wb: 0.07, color: SKIN });
  return P.geometry();
}

let rampTex = null;
function ramp() {
  if (!rampTex) { rampTex = new THREE.DataTexture(new Uint8Array([150, 220, 255]), 3, 1, THREE.RedFormat); rampTex.minFilter = rampTex.magFilter = THREE.NearestFilter; rampTex.generateMipmaps = false; rampTex.needsUpdate = true; }
  return rampTex;
}
function vehicleMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp() });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aPaint; attribute vec3 aColB;\n' + sh.vertexShader.replace('#include <color_vertex>', `
      vColor = vec4(color.rgb, 1.0);
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb *= (aPaint > 1.5) ? aColB : ((aPaint > 0.5) ? instanceColor.rgb : vec3(1.0));
      #endif`);
  };
  m.customProgramCacheKey = () => 'vehicle';
  return m;
}

// paint: a dull, mostly pale, Bermuda palette (white and silver cars, a few bright ones)
const CAR_PAINT = [[0xf2f2f0, 24], [0xc9ccd1, 18], [0x2b2d33, 11], [0x2f5fa8, 11], [0xb8312b, 9], [0x7d8289, 7], [0x2f7a5a, 4], [0xe6c23c, 3], [0xdfd6c3, 6], [0x7a2c3a, 3], [0x58b0d8, 4]];
const RIDER = [0xd8382d, 0xf2c230, 0x2f6fd0, 0xf2f2f0, 0x1c1d22, 0x2f9a54, 0xee7f2a];
const pickWeighted = (list, u) => { const tot = list.reduce((a, b) => a + b[1], 0); let a = 0; for (const [c, w] of list) { a += w; if (u * tot < a) return c; } return list[0][0]; };

export function buildTraffic(scene, roadsNet, opts = {}) {
  if (!roadsNet || !roadsNet.length) return { stats: { vehicles: 0 }, update() {}, setQuality() {}, count: 0 };
  const net = buildNetwork(roadsNet);
  const perKm = opts.perKm ?? 12;
  const sim = createTraffic(net, { seed: 7, count: opts.count ?? Math.round(net.stats.km * perKm), ...opts });
  const group = new THREE.Group(); group.name = 'traffic'; scene.add(group);
  const mat = vehicleMaterial();
  const geos = { car: carGeometry(false), van: carGeometry(true), bus: busGeometry(), scooter: scooterGeometry() };
  const per = {}; for (const t of TYPE_NAMES) per[t] = [];
  for (const v of sim.vehicles) per[v.type].push(v);
  const meshes = {};
  const tmp = new THREE.Color();
  for (const t of TYPE_NAMES) {
    const list = per[t], n = Math.max(1, list.length);
    const mesh = new THREE.InstancedMesh(geos[t], mat, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.count = list.length;
    const colB = new Float32Array(n * 3);
    list.forEach((v, i) => {
      if (t === 'car' || t === 'van') mesh.setColorAt(i, tmp.set(pickWeighted(CAR_PAINT, v.hue)));
      else if (t === 'scooter') { mesh.setColorAt(i, tmp.set(pickWeighted(CAR_PAINT, v.hue))); tmp.set(RIDER[Math.floor(v.hue2 * RIDER.length) % RIDER.length]); colB.set([tmp.r, tmp.g, tmp.b], i * 3); }
      else mesh.setColorAt(i, tmp.set(0xffffff));
      v.slot = i;
    });
    geos[t].setAttribute('aColB', new THREE.InstancedBufferAttribute(colB, 3));
    mesh.instanceColor.needsUpdate = true;
    group.add(mesh); meshes[t] = mesh;
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  let frac = 1, drawn = 0;
  function update(dt, cam, px) {
    sim.update(dt);
    const pxl = px > 0 ? px : 0.0008;
    drawn = 0;
    const active = Math.round(sim.vehicles.length * frac);
    const counts = {};
    for (const v of sim.vehicles) {
      const T = TYPES[v.type], mesh = meshes[v.type];
      const dx = v.x - cam.x, dy = v.y - cam.y, dz = v.z - cam.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const on = v.id < active && T.len / (Math.max(1, d) * pxl) >= 1.2;
      if (on) {
        e.set(-v.pitch, v.yaw, v.roll); q.setFromEuler(e); p.set(v.x, v.y, v.z);
        m4.compose(p, q, one); mesh.setMatrixAt(v.slot, m4); drawn++;
      } else mesh.setMatrixAt(v.slot, zero);
    }
    for (const t of TYPE_NAMES) meshes[t].instanceMatrix.needsUpdate = true;
  }
  return {
    sim, group, meshes, count: sim.vehicles.length, update, stats: { vehicles: sim.vehicles.length, km: net.stats.km, junctions: net.stats.junctions, byType: Object.fromEntries(TYPE_NAMES.map((t) => [t, per[t].length])) },
    get drawn() { return drawn; },
    setQuality(Q) { frac = Math.min(1, Math.max(0.15, Q.life ?? 1)); },
  };
}
