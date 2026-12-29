// Minimal pure-JS 3D math (vectors + quaternions).
// Deliberately independent of three.js so the flight model can be unit-tested in Node.

export function v3(x = 0, y = 0, z = 0) { return { x, y, z }; }
export const add = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a, s) => v3(a.x * s, a.y * s, a.z * s);
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) =>
  v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len = (a) => Math.hypot(a.x, a.y, a.z);
export const norm = (a) => { const l = len(a); return l > 1e-9 ? scale(a, 1 / l) : v3(0, 1, 0); };
export const lerp = (a, b, t) => v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Quaternion {x,y,z,w}, Hamilton convention, v' = q * v * q^-1 (column vectors).
export const qIdentity = () => ({ x: 0, y: 0, z: 0, w: 1 });

export function qMul(a, b) {
  return {
    x: a.x * b.w + a.w * b.x + a.y * b.z - a.z * b.y,
    y: a.y * b.w + a.w * b.y + a.z * b.x - a.x * b.z,
    z: a.z * b.w + a.w * b.z + a.x * b.y - a.y * b.x,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function qNorm(q) {
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}

export function qConj(q) { return { x: -q.x, y: -q.y, z: -q.z, w: q.w }; }

export function qFromAxisAngle(axis, angle) {
  const s = Math.sin(angle / 2);
  return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
}

// Rotate vector v by unit quaternion q.
export function qRotate(q, v) {
  const t = cross({ x: q.x, y: q.y, z: q.z }, v);
  // v' = v + 2 * (w*t + q.xyz x t)
  return v3(
    v.x + 2 * (q.w * t.x + (q.y * t.z - q.z * t.y)),
    v.y + 2 * (q.w * t.y + (q.z * t.x - q.x * t.z)),
    v.z + 2 * (q.w * t.z + (q.x * t.y - q.y * t.x))
  );
}

// Inverse-rotate: rotate v by the inverse of q (world -> body).
export function qRotateInv(q, v) { return qRotate(qConj(q), v); }

// Build unit quaternion from intrinsic Y-X-Z euler angles (yaw, pitch, roll) in radians.
export function qFromEulerYXZ(yaw, pitch, roll) {
  const qy = qFromAxisAngle(v3(0, 1, 0), yaw);
  const qx = qFromAxisAngle(v3(1, 0, 0), pitch);
  const qz = qFromAxisAngle(v3(0, 0, 1), roll);
  return qNorm(qMul(qMul(qy, qx), qz));
}

// Extract intrinsic Y-X-Z euler angles from a quaternion (radians).
// Pitch is principal value (wraps past +-90 deg during loops; fine for an arcade sim).
export function qToEulerYXZ(q) {
  const { x, y, z, w } = q;
  // note the factor 2: R23 of an intrinsic Y-X-Z rotation is sin(pitch),
  // and 2*(w*x - y*z) = sin(pitch) for unit quaternions.
  const pitch = Math.asin(clamp(2 * (w * x - y * z), -1, 1));
  const roll = Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z));
  const yaw = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
  return { yaw, pitch, roll };
}

// Rotation matrix (row-major 3x3 as array of 9) from quaternion, column-vector convention.
export function qToMat3(q) {
  const { x, y, z, w } = q;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y),
  ];
}
