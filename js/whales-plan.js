// Humpback whales off the paraglider launch beach: where the pod goes and what each whale is doing. Pure functions and state
// (no THREE), unit-tested in test/whales.test.mjs; the model, tinting and spray are in whales.js.
//
// A pod of four (cow, calf, two adults) cruises slowly (about 4 knots) between waypoints in water at least MIN_DEPTH deep,
// 60 ft or more, mostly a little further out and now and then in towards the 60 ft line. Each whale cycles through
// cruise (a few metres down) -> rise -> surface (blows, back out) and then usually cruises again; sometimes it sounds
// (arches and shows its flukes, then goes deep for a while), spy-hops (head straight up) or breaches (the calf most often).

export const MIN_DEPTH = 17.5;          // m: about 57 ft. The pod never goes into shallower water than this.
export const G = 9.81;

export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The pod: length (m), role and station in the pod frame (f metres ahead, r metres to the right of the pod's centre). */
export const POD = [
  { role: 'cow', len: 13.8, f: 0, r: 0 },
  { role: 'calf', len: 5.6, f: -1.0, r: 3.4 },
  { role: 'escort', len: 13.0, f: -16, r: -10 },
  { role: 'adult', len: 12.4, f: -9, r: 17 },
];

/** Half width and half height of the body (fractions of its length) at u = 0 (snout) .. 1 (root of the tail). */
const PROFILE = [
  [0.000, 0.000, 0.000], [0.012, 0.030, 0.018], [0.050, 0.064, 0.046], [0.130, 0.090, 0.076], [0.260, 0.106, 0.095],
  [0.400, 0.108, 0.098], [0.550, 0.092, 0.087], [0.700, 0.066, 0.065], [0.820, 0.042, 0.046], [0.920, 0.026, 0.032], [1.000, 0.016, 0.026],
];
export function bodyProfile(u) {
  u = Math.min(1, Math.max(0, u));
  for (let i = 1; i < PROFILE.length; i++) {
    if (u <= PROFILE[i][0]) {
      const a = PROFILE[i - 1], b = PROFILE[i], t = (u - a[0]) / (b[0] - a[0]);
      return { hw: a[1] + (b[1] - a[1]) * t, hh: a[2] + (b[2] - a[2]) * t };
    }
  }
  return { hw: PROFILE[PROFILE.length - 1][1], hh: PROFILE[PROFILE.length - 1][2] };
}

// ---------------------------------------------------------------- where the pod goes
/**
 * @param depthAt (x, z) -> water depth in metres (0 on land)
 * @param home {x, z} the launch beach; the pod keeps within `radius` of it
 */
export function pickWaypoint(rng, depthAt, home, radius, from) {
  for (let k = 0; k < 400; k++) {
    const a = rng() * Math.PI * 2, d = 600 + Math.sqrt(rng()) * (radius - 600);
    const x = home.x + Math.cos(a) * d, z = home.z + Math.sin(a) * d;
    const dp = depthAt(x, z);
    if (dp < MIN_DEPTH + 0.3 || dp > 70) continue;
    // sometimes ask for the shallowest water they use (60-80 ft), otherwise anywhere deeper
    if (k < 300 && rng() < 0.45 && dp > 24) continue;
    if (from && !lineClear(depthAt, from.x, from.z, x, z)) continue;
    return { x, z, depth: dp };
  }
  return null;
}

export function lineClear(depthAt, x0, z0, x1, z1, step = 90) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step));
  for (let i = 1; i <= n; i++) if (depthAt(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n) < MIN_DEPTH - 0.5) return false;
  return true;
}

/** The nearest spot to the beach that is deep enough, so the pod starts where the paraglider can see it. */
export function findStart(depthAt, home, maxR = 4200, prefer = null) {
  const ok = (x, z) => depthAt(x, z) >= MIN_DEPTH + 0.3 && lineClear(depthAt, x, z, x + 150, z, 50) && lineClear(depthAt, x, z, x - 150, z, 50);
  for (const cone of prefer === null ? [Math.PI * 2] : [0.9, Math.PI * 2]) {           // first try straight ahead of the launch, then anywhere
    for (let r = 300; r <= maxR; r += 60) {
      for (let k = 0; k < 96; k++) {
        const a = k / 96 * Math.PI * 2;
        if (prefer !== null && Math.abs(wrapPi(a - prefer)) > cone) continue;
        const x = home.x + Math.cos(a) * r, z = home.z + Math.sin(a) * r;
        if (ok(x, z)) return { x, z };
      }
    }
  }
  return null;
}

const wrapPi = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

/** @returns a pod simulation. update(dt) advances it; pod.whales holds the current state of each whale; pod.events collects blows / splashes. */
export function createPod({ seed = 5, depthAt, home, radius = 3600, start = null, prefer = null }) {
  const rng = mulberry32(seed);
  const s0 = start || findStart(depthAt, home, 4200, prefer) || { x: home.x + 1800, z: home.z };
  const pod = { x: s0.x, z: s0.z, h: Math.atan2(1, 0) + rng() * 0.5, v: 1.8, wp: null, pause: 0, t: 0, events: [], whales: [], stats: { blows: 0, flukes: 0, breaches: 0, spyhops: 0 } };
  pod.wp = pickWaypoint(rng, depthAt, home, radius, pod) || { x: pod.x, z: pod.z };
  const fwd = (h) => [Math.sin(h), Math.cos(h)], rgt = (h) => [-Math.cos(h), Math.sin(h)];

  for (const m of POD) {
    const [fx, fz] = fwd(pod.h), [rx, rz] = rgt(pod.h);
    pod.whales.push({
      role: m.role, len: m.len, slotF: m.f, slotR: m.r,
      x: pod.x + fx * m.f + rx * m.r, z: pod.z + fz * m.f + rz * m.r, h: pod.h, v: 1.8,
      y: -3, vy: 0, pitch: 0, roll: 0, amp: 0.03, ampT: 0.03, phase: rng() * 6.28, t: rng() * 50,
      state: 'cruise', timer: 4 + rng() * 22, yT: -3, pitchT: 0, blown: false, nextBlow: 0, sub: 0, rollRate: 0, flipL: 0, flipR: 0,
      flightY: 0, aboveWater: false,
    });
  }
  const events = pod.events;
  const body = (w, f, up) => {            // a point on the whale: f m along it (towards the head), up m above its centre line
    const c = Math.cos(w.pitch), s = Math.sin(w.pitch);
    return { x: w.x + Math.sin(w.h) * (f * c), z: w.z + Math.cos(w.h) * (f * c), y: w.y + f * s + up * c };
  };
  pod.body = body;

  function startState(w, st) {
    w.state = st; w.sub = 0;
    switch (st) {
      case 'cruise': w.timer = (w.role === 'calf' ? 14 : 28) + rng() * (w.role === 'calf' ? 22 : 42); w.yT = -(w.role === 'calf' ? 1.2 + rng() * 1.4 : 1.8 + rng() * 2.4); w.pitchT = 0; w.ampT = 0.03; break;
      case 'rise': w.timer = 7; w.blown = false; w.yT = -0.25; w.pitchT = 0.16; w.ampT = 0.05; break;
      case 'surface': w.timer = 9 + rng() * 7; w.nextBlow = 2 + rng() * 2; w.yT = -0.1; w.pitchT = 0.02; w.ampT = 0.012; break;
      case 'sound': w.timer = 9; w.yT = -1.4; w.pitchT = -0.95; w.ampT = 0.02; w.sub = 0; break;
      case 'deep': w.timer = 26 + rng() * 26; w.yT = -12; w.pitchT = 0; w.ampT = 0.04; break;
      case 'spyhop': w.timer = 11; w.yT = -0.15 * w.len; w.pitchT = 1.32; w.ampT = 0.02; pod.stats.spyhops++; break;
      case 'launch': w.timer = 3.0; w.yT = -5.2; w.pitchT = -0.15; w.ampT = 0.05; break;
      case 'fly': break;
    }
  }
  for (const w of pod.whales) startState(w, 'cruise');

  function afterSurface(w) {
    const r = rng(), pb = w.role === 'calf' ? 0.10 : 0.035;
    const room = lineClear(depthAt, w.x, w.z, w.x + Math.sin(w.h) * 60, w.z + Math.cos(w.h) * 60, 15);       // a breach carries it 10-20 m on
    if (r < pb && room) startState(w, 'launch');
    else if (r < pb + 0.15) startState(w, 'sound');
    else if (r < pb + 0.15 + 0.05) startState(w, 'spyhop');
    else startState(w, 'cruise');
  }

  function blow(w) {
    const p = body(w, w.len * 0.26, w.len * 0.09);
    events.push({ type: 'blow', x: p.x, y: Math.max(p.y, 0), z: p.z, s: w.len / 13 });
    pod.stats.blows++;
  }
  function splash(w, k, f = 0) {
    const p = body(w, f, 0);
    events.push({ type: 'splash', x: p.x, y: 0, z: p.z, s: (w.len / 13) * k });
  }

  function stepWhale(w, dt) {
    w.t += dt; w.timer -= dt;
    // --- horizontal: follow the slot in the pod, slow down / speed up to hold it
    const [fx, fz] = fwd(pod.h), [rx, rz] = rgt(pod.h);
    let sx = pod.x + fx * w.slotF + rx * w.slotR, sz = pod.z + fz * w.slotF + rz * w.slotR;
    if (depthAt(sx, sz) < MIN_DEPTH - 0.6) { sx = pod.x + (sx - pod.x) * 0.3; sz = pod.z + (sz - pod.z) * 0.3; }       // keep to the deep side when the pod runs along the edge
    const dx = sx - w.x, dz = sz - w.z, dist = Math.hypot(dx, dz);
    const ahead = dx * Math.sin(w.h) + dz * Math.cos(w.h);
    let vT = Math.min(4.2, Math.max(0.3, pod.v + Math.max(-1.2, Math.min(2.2, ahead * 0.12))));
    let hT = dist > 14 ? Math.atan2(dx, dz) : pod.h;
    if (w.state === 'spyhop') vT = 0.25;
    else if (w.state === 'surface') vT = Math.min(vT, 1.5);
    else if (w.state === 'launch') vT = 3.6;
    if (w.state !== 'fly') {
      const dh = wrapPi(hT - w.h);
      w.h += Math.max(-0.35 * dt, Math.min(0.35 * dt, dh * 0.8 * dt));
      w.v += (vT - w.v) * Math.min(1, dt * 0.6);
    }
    {                                                    // never swim into water shallower than the pod's limit (a breach flies on regardless)
      const nx = w.x + Math.sin(w.h) * w.v * dt, nz = w.z + Math.cos(w.h) * w.v * dt;
      if (w.state === 'fly' || depthAt(nx, nz) >= MIN_DEPTH - 0.6) { w.x = nx; w.z = nz; }
      else { w.v *= 0.9; w.h += wrapPi(pod.h - w.h) * Math.min(1, dt * 2); }
    }

    // --- state changes
    switch (w.state) {
      case 'cruise': if (w.timer <= 0) startState(w, 'rise'); break;
      case 'rise':
        if (!w.blown && w.y > -0.9) { blow(w); w.blown = true; }
        if (w.timer <= 0) startState(w, 'surface');
        break;
      case 'surface':
        w.nextBlow -= dt;
        if (w.nextBlow <= 0) { blow(w); w.nextBlow = 5 + rng() * 2.5; }
        if (w.timer <= 0) afterSurface(w);
        break;
      case 'sound':
        if (w.sub === 0 && w.timer < 4.5) { w.sub = 1; w.yT = -7; pod.stats.flukes++; }          // the flukes are up: they go in now
        if (w.sub === 1 && w.tailY !== undefined && w.tailY < 0.2 && w.timer < 3.2) { w.sub = 2; splash(w, 0.45, -w.len * 0.42); }
        if (w.timer <= 0) startState(w, 'deep');
        break;
      case 'deep': if (w.timer <= 0) startState(w, 'rise'); break;
      case 'spyhop':
        if (w.timer < 5 && w.sub === 0) { w.sub = 1; w.pitchT = 0.05; w.yT = -1.6; }
        if (w.timer <= 0) startState(w, 'cruise');
        break;
      case 'launch':
        if (w.timer <= 0) {
          w.state = 'fly'; w.vy = 12.7; w.pitchT = 0.9; w.v = 5.0; w.rollRate = (rng() < 0.5 ? -1 : 1) * (0.9 + rng() * 0.5); w.aboveWater = false; pod.stats.breaches++;
          splash(w, 0.5, w.len * 0.2);
        }
        break;
      case 'fly':
        if (w.y > 0) w.aboveWater = true;
        if (w.aboveWater && w.y < -0.4 && w.vy < 0) { splash(w, 1.6); splash(w, 0.8, -w.len * 0.3); w.vy *= 0.3; w.rollRate = 0; w.roll = wrapPi(w.roll); startState(w, 'cruise'); w.yT = -4; w.timer = 12 + rng() * 10; }
        else if (!w.aboveWater && w.y < -6) startState(w, 'cruise');                                        // never got airborne (should not happen)
        break;
    }

    // --- vertical: critically damped towards the target depth (never below the sea floor), ballistic in a breach
    const floor = Math.max(0, depthAt(w.x, w.z) - 2.5);
    const yT = Math.max(-floor, w.yT);
    if (w.state === 'fly') {
      w.vy -= G * dt; w.y += w.vy * dt;
      w.pitch = Math.atan2(w.vy, Math.max(2, w.v)) * 0.85 + 0.1;
      w.roll += w.rollRate * dt;
    } else {
      const kk = w.state === 'launch' ? 1.4 : 1.1;
      w.vy += (kk * (yT - w.y) - 2.3 * w.vy) * dt;
      w.y += w.vy * dt;
      w.pitch += (w.pitchT - w.pitch) * Math.min(1, dt * (w.state === 'sound' || w.state === 'spyhop' ? 0.9 : 0.7));
      w.roll += (0 - w.roll) * Math.min(1, dt * 1.6);
      if (w.y > -0.05 && w.state !== 'launch') { w.y = Math.min(w.y, -0.05); if (w.vy > 0) w.vy = 0; }   // only a breach leaves the water
    }
    // height of the flukes above the water (for the sound / splash timing)
    w.tailY = body(w, -w.len * 0.45, 0).y;
    // --- tail beat, flippers
    w.amp += (w.ampT - w.amp) * Math.min(1, dt * 1.2);
    w.phase += dt * Math.PI * 2 * (0.16 + 0.1 * w.v);
    const flip = w.state === 'fly' ? 0.55 : w.state === 'spyhop' ? 0.45 : 0.22 * Math.sin(w.t * 0.8 + w.slotR);
    w.flipL = flip + (w.state === 'fly' ? 0 : 0.05 * Math.sin(w.t * 1.3));
    w.flipR = w.state === 'fly' || w.state === 'spyhop' ? flip : -0.8 * flip;
  }

  pod.update = function (dt) {
    dt = Math.min(dt, 0.25);
    pod.t += dt;
    // --- the pod's path
    if (pod.pause > 0) { pod.pause -= dt; pod.v += (0.7 - pod.v) * Math.min(1, dt * 0.4); }
    else {
      const dx = pod.wp.x - pod.x, dz = pod.wp.z - pod.z;
      if (Math.hypot(dx, dz) < 120) {
        pod.pause = 40 + rng() * 90;
        const nw = pickWaypoint(rng, depthAt, home, radius, pod);
        if (nw) pod.wp = nw;
      } else {
        let want = Math.atan2(dx, dz);
        // keep out of shallow water: look 240 m ahead along each candidate heading and take the closest one to the wanted heading that is clear
        let best = null;
        for (let k = 0; k < 17 && best === null; k++) {
          for (const sgn of (k === 0 ? [0] : [1, -1])) {
            const a = wrapPi(want + sgn * k * 0.3927), sa = Math.sin(a), ca = Math.cos(a);
            const ok = [70, 140, 240].every((d) => [-24, 0, 24].every((l) => depthAt(pod.x + sa * d - ca * l, pod.z + ca * d + sa * l) >= MIN_DEPTH - 0.3));      // the whales spread 20 m to each side
            if (ok) { best = a; break; }
          }
        }
        if (best === null) { pod.v += (0.3 - pod.v) * Math.min(1, dt * 0.5); }
        else {
          const dh = wrapPi(best - pod.h);
          pod.h += Math.max(-0.07 * dt, Math.min(0.07 * dt, dh * 0.5 * dt));
          pod.v += (2.1 - pod.v) * Math.min(1, dt * 0.3);
        }
      }
    }
    {
      const nx = pod.x + Math.sin(pod.h) * pod.v * dt, nz = pod.z + Math.cos(pod.h) * pod.v * dt;
      if (depthAt(nx, nz) >= MIN_DEPTH - 0.3) { pod.x = nx; pod.z = nz; } else { pod.v = 0.2; pod.pause = Math.max(pod.pause, 5); }
    }
    for (const w of pod.whales) stepWhale(w, dt);
  };

  pod.drain = function () { const e = events.splice(0, events.length); return e; };
  return pod;
}
