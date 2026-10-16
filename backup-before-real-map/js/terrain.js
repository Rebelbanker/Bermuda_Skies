// Bermuda-style island: analytic heightfield (shared by mesh + physics), runway corridor,
// vertex-colored terrain mesh, and start positions.

import * as THREE from 'three';
import { clamp, smoothstep } from './math3d.js';

// Runway (stylized L.F. Wade Intl / KBIJ): axis oriented 070/250, 1900 m long, 45 m wide,
// deck elevation 14 m. Local frame: v = along axis (+ = 070 end), u = lateral.
export const RUNWAY = {
  ax: Math.sin(70 * Math.PI / 180),  // 0.9397
  az: -Math.cos(70 * Math.PI / 180), // -0.3420
  cx: 0, cz: 0,
  halfLen: 950,
  width: 45,
  elevation: 14,
  headingDeg: 70,
};
RUNWAY.px = -RUNWAY.az; // perp = (0.3420, 0.9397)
RUNWAY.pz = RUNWAY.ax;

export function runwayFrame(x, z) {
  const dx = x - RUNWAY.cx, dz = z - RUNWAY.cz;
  return {
    u: dx * RUNWAY.px + dz * RUNWAY.pz,      // lateral
    v: dx * RUNWAY.ax + dz * RUNWAY.az,      // along axis
  };
}

// Distance from point to the expanded runway corridor rectangle.
export function corridorDistance(x, z, margin = 0) {
  const { u, v } = runwayFrame(x, z);
  const du = Math.max(Math.abs(u) - (RUNWAY.width / 2 + margin), 0);
  const dv = Math.max(Math.abs(v) - (RUNWAY.halfLen + margin), 0);
  return Math.hypot(du, dv);
}

function hash2(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// Island base profile: ~60 m plateau in the center, gentle beaches, seabed beyond.
function baseHeight(x, z) {
  const r = Math.hypot(x, z);
  let h;
  if (r <= 2550) {
    const s = Math.pow(clamp(1 - Math.pow(r / 2550, 3.2), 0, 1), 1.35);
    h = 60 * s - 0.4;
    // Bermuda-ish bumps (a few forested hills)
    const fade = clamp(s, 0, 1);
    h += 26 * Math.exp(-((x - 250) ** 2 + (z + 350) ** 2) / (2 * 480 * 480)) * fade;
    h += 19 * Math.exp(-((x + 520) ** 2 + (z + 150) ** 2) / (2 * 400 * 400)) * fade;
    h += 14 * Math.exp(-((x + 80) ** 2 + (z - 650) ** 2) / (2 * 430 * 430)) * fade;
    h += 10 * Math.exp(-((x - 620) ** 2 + (z + 950) ** 2) / (2 * 360 * 360)) * fade;
    // gentle undulation
    h += (2.2 * Math.sin(x * 0.0016 + 1.3) * Math.cos(z * 0.0014) +
          1.4 * Math.sin(x * 0.0042) * Math.sin(z * 0.0038 + 0.7)) * fade;
  } else {
    h = -0.4 - Math.pow((r - 2550) / 1400, 1.7) * 30;
  }
  return h;
}

// Terrain elevation at (x, z). Runway corridor is flattened to RUNWAY.elevation.
export function height(x, z) {
  const h = baseHeight(x, z);
  const d = corridorDistance(x, z);
  const t = smoothstep(110, 470, d);
  return RUNWAY.elevation + (h - RUNWAY.elevation) * t;
}

export function slopeAt(x, z, d = 6) {
  const gx = (height(x + d, z) - height(x - d, z)) / (2 * d);
  const gz = (height(x, z + d) - height(x, z - d)) / (2 * d);
  return Math.hypot(gx, gz);
}

// World position of a point in runway-local coords (v along axis, u lateral).
export function runwayLocalToWorld(v, u) {
  return {
    x: RUNWAY.cx + v * RUNWAY.ax + u * RUNWAY.px,
    z: RUNWAY.cz + v * RUNWAY.az + u * RUNWAY.pz,
  };
}

// Start positions.
export function startPositions() {
  // On the 250-end threshold, pointing 070.
  const sw = runwayLocalToWorld(-870, -8);
  return {
    runway: {
      x: sw.x, y: RUNWAY.elevation + 1.6, z: sw.z,
      vx: 0, vy: 0, vz: 0,
      yaw: -70 * Math.PI / 180,
      onGround: true, gearDown: true, throttle: 0,
    },
    airborne: {
      x: 1900, y: 620, z: 1900,
      vx: -0.7071 * 170, vy: 0, vz: -0.7071 * 170,
      yaw: Math.PI / 4,
      onGround: false, gearDown: false, throttle: 0.55,
    },
  };
}

// ---------- three.js mesh ----------
function colorFor(h, slope, x, z) {
  // two scales of mottling so the terrain never looks like a flat blanket
  const n = (0.86 + 0.28 * hash2(x, z)) * (0.93 + 0.14 * hash2(x * 0.013 + 7.7, z * 0.011 - 3.1));
  let c;
  if (h < -0.5) c = [0.16, 0.28, 0.3];            // deep seabed
  else if (h < 0) c = [0.34, 0.46, 0.4];          // shallow sand
  else if (h < 0.9) c = [0.82, 0.7, 0.55];        // wet pink sand
  else if (h < 2.8) c = [0.9, 0.79, 0.6];         // dry pink sand
  else if (h < 8) c = [0.44, 0.57, 0.28];         // light grass
  else if (h < 25) c = [0.31, 0.47, 0.21];        // grass
  else if (h < 45) c = [0.27, 0.42, 0.19];        // deep grass
  else if (h < 58) c = [0.24, 0.39, 0.18];        // forest
  else c = [0.26, 0.4, 0.19];                     // highland forest (Bermuda is green to the top)
  if (slope > 0.85) c = [0.45, 0.42, 0.36];       // cliffs
  return [c[0] * n, c[1] * n, c[2] * n];
}

export function buildTerrainMesh() {
  const size = 7200;
  const seg = 236;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = height(x, z);
    pos.setY(i, h);
    const s = slopeAt(x, z, 10);
    const c = colorFor(h, s, x, z);
    colors[i * 3] = c[0];
    colors[i * 3 + 1] = c[1];
    colors[i * 3 + 2] = c[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrain';
  return mesh;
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
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false,
  }));
  sprite.renderOrder = 2;
  scene.add(sprite);
  return sprite;
}
