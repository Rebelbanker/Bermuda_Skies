// Interactive water: a small, world-fixed (toroidal) ripple + foam field that follows the aircraft over the sea.
//
//  * WakeField  — the pure simulation (no THREE, unit-tested in node). A 256 x 256 grid of 1.25 m cells (a 320 m window)
//                 holding a water-surface height h, its velocity v (damped 2-D wave equation: ripples spread, bend into a V
//                 behind anything moving faster than the wave speed, and die away) and a foam density f (written where
//                 the water is churned, fades with time, smears a little). The window slides with the aircraft; the cells
//                 that fall off the back are the ones that wrap round to the front and are cleared, so nothing ever jumps.
//  * OceanWake  — glue: feeds the field from the aircraft (hull displacement, bow wave, chine foam, wake trail, prop wash,
//                 downwash dimple when flying low, touch-down / splash rings) and uploads it as a half-float texture the
//                 water shader (js/water.js) reads for extra surface slope, aerated colour and white foam.
//
// It is render-only: the flight model keeps its flat sea at y = 0. Nothing is simulated while there is nothing to see.

import * as THREE from 'three';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (i, j, s) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class WakeField {
  constructor({ n = 256, dx = 1.25, c = 6.5, damp = 0.26, foamTau = 5.5, restore = 0.55 } = {}) {
    this.restore = restore;     // pull back to level (1/s^2): keeps very long swells from piling up (a plain 2-D wave equation leaves a drifting tail)
    this.n = n; this.dx = dx; this.c = c; this.damp = damp; this.foamTau = foamTau;
    this.mask = n - 1;
    this.h = new Float32Array(n * n); this.v = new Float32Array(n * n); this.f = new Float32Array(n * n);
    this.ci = 0; this.cj = 0; this.ready = false;
    this.dX = new Float32Array(n); this.dY = new Float32Array(n);                  // sponge (edge absorber) factors per column / row
    this.quiet = 99;                                                                 // seconds since anything was added (starts idle)
    this.active = false;
    this.time = 0;
    this.sub = 2;
  }
  get size() { return this.n * this.dx; }
  get cx() { return this.ci * this.dx; }
  get cz() { return this.cj * this.dx; }

  clearAll() { this.h.fill(0); this.v.fill(0); this.f.fill(0); }
  /** Slide the window so it is centred on (x, z): the cells that wrap round are cleared. */
  recenter(x, z) {
    const n = this.n, m = this.mask, ni = Math.floor(x / this.dx), nj = Math.floor(z / this.dx);
    if (!this.ready || Math.abs(ni - this.ci) >= n / 2 || Math.abs(nj - this.cj) >= n / 2) {
      this.clearAll(); this.ready = true; this.ci = ni; this.cj = nj; this.updateSponge(); return;
    }
    const clearCol = (col) => { for (let j = 0; j < n; j++) { const k = j * n + col; this.h[k] = 0; this.v[k] = 0; this.f[k] = 0; } };
    const clearRow = (row) => { const o = row * n; for (let i = 0; i < n; i++) { this.h[o + i] = 0; this.v[o + i] = 0; this.f[o + i] = 0; } };
    while (this.ci < ni) { this.ci++; clearCol((this.ci + n / 2 - 1) & m); }
    while (this.ci > ni) { this.ci--; clearCol((this.ci - n / 2) & m); }
    while (this.cj < nj) { this.cj++; clearRow((this.cj + n / 2 - 1) & m); }
    while (this.cj > nj) { this.cj--; clearRow((this.cj - n / 2) & m); }
    this.updateSponge();
  }
  updateSponge() {
    const n = this.n, m = this.mask, hn = n / 2, hs = (this.dt || 1 / 120);
    for (let s = 0; s < n; s++) {
      let rx = (s - this.ci) & m; if (rx >= hn) rx -= n;
      let ry = (s - this.cj) & m; if (ry >= hn) ry -= n;
      const ex = sstep(0.55, 1.0, Math.abs(rx + 0.5) / hn), ey = sstep(0.55, 1.0, Math.abs(ry + 0.5) / hn);
      this.dX[s] = Math.exp(-6 * ex * ex * hs); this.dY[s] = Math.exp(-6 * ey * ey * hs);
    }
  }
  /** Weight 1 at the window centre to 0 at its rim (what the renderer fades by). */
  rimFade(x, z) {
    const r = Math.max(Math.abs(x - this.cx), Math.abs(z - this.cz)) / (this.size / 2);
    return 1 - sstep(0.62, 0.95, r);
  }

  // ---------------------------------------------------------------- reading
  idx(x, z) { const i = Math.floor(x / this.dx) & this.mask, j = Math.floor(z / this.dx) & this.mask; return j * this.n + i; }
  inside(x, z) { return Math.abs(x - this.cx) < this.size / 2 - this.dx && Math.abs(z - this.cz) < this.size / 2 - this.dx; }
  heightAt(x, z) { return this.inside(x, z) ? this.h[this.idx(x, z)] : 0; }
  foamAt(x, z) { return this.inside(x, z) ? this.f[this.idx(x, z)] : 0; }
  /** Largest |height| and foam in the field (cheap activity probe for tests and the idle switch). */
  stats() {
    let mh = 0, mf = 0, mv = 0;
    for (let k = 0; k < this.h.length; k++) { const a = Math.abs(this.h[k]); if (a > mh) mh = a; if (this.f[k] > mf) mf = this.f[k]; const b = Math.abs(this.v[k]); if (b > mv) mv = b; }
    return { h: mh, f: mf, v: mv };
  }

  // ---------------------------------------------------------------- writing
  /** Visit every in-window cell whose centre is within r of (x, z): fn(storageIndex, dist, cellX, cellZ). */
  forDisc(x, z, r, fn) {
    if (!this.ready) return;
    const dx = this.dx, i0 = Math.floor((x - r) / dx), i1 = Math.floor((x + r) / dx), j0 = Math.floor((z - r) / dx), j1 = Math.floor((z + r) / dx);
    const hn = this.n / 2 - 2;
    for (let j = j0; j <= j1; j++) {
      if (Math.abs(j - this.cj) >= hn) continue;
      for (let i = i0; i <= i1; i++) {
        if (Math.abs(i - this.ci) >= hn) continue;
        const cx = (i + 0.5) * dx, cz = (j + 0.5) * dx, d = Math.hypot(cx - x, cz - z);
        if (d <= r) fn((j & this.mask) * this.n + (i & this.mask), d, cx, cz);
      }
    }
  }
  /** Water pushed down (amp < 0) or up (amp > 0) in a smooth disc: sets the velocity, so it rings outwards. */
  impulse(x, z, r, amp) {
    this.forDisc(x, z, r, (k, d) => { const w = 1 - d / r; this.v[k] += amp * w * w * (3 - 2 * w); });
    this.quiet = 0;
  }
  /** Churned white water in a disc (keeps the larger value, so a moving source draws a solid stripe). */
  foam(x, z, r, amt) {
    this.forDisc(x, z, r, (k, d) => { const w = amt * Math.min(1, 1.6 * (1 - d / r)); if (w > this.f[k]) this.f[k] = w; });
    this.quiet = 0;
  }
  /**
   * A hull moving through the water: footprint (a rounded capsule, `len` long, `beam` wide, centred `along` metres ahead of
   * (x, z) and `side` to the right of it, heading (hx, hz)) pushes the surface down by `draft`, with a bow hump just ahead.
   */
  hull(x, z, hx, hz, { len, beam, draft, along = 0, side = 0, bow = 0.5, rate = 14 }, dt) {
    const sx = hz, sz = -hx;
    const cx = x + hx * along + sx * side, cz = z + hz * along + sz * side;
    const R = len / 2 + beam + 1.5;
    const k = Math.min(1, rate * dt);
    this.forDisc(cx, cz, R, (i, d, px, pz) => {
      const a = (px - cx) * hx + (pz - cz) * hz, b = (px - cx) * sx + (pz - cz) * sz;
      const pa = Math.max(0, Math.abs(a) - Math.max(0, len / 2 - beam / 2));        // round the ends
      const e = Math.hypot(pa / (beam / 2), b / (beam / 2));
      const inside = 1 - sstep(0.85, 1.25, e);
      // bow hump: a rise in front of the stem, a hollow along the sides
      const ab = (a - len / 2) / (beam * 1.6), bb = b / (beam * 1.2);
      const hump = bow * draft * Math.exp(-(ab * ab + bb * bb) * 1.4) * (a > len / 2 - beam ? 1 : 0);
      const target = -draft * inside + hump;
      const wgt = Math.min(1, inside + (hump > 0 ? 0.6 : 0));
      if (wgt > 0.001) this.h[i] += (target - this.h[i]) * k * wgt;
    });
    this.quiet = 0;
  }

  // ---------------------------------------------------------------- simulation
  step(dt) {
    if (!this.ready) return;
    this.time += dt;
    this.quiet += dt;
    const n = this.n, m = this.mask, H = this.h, V = this.v, F = this.f, sub = this.sub, h = dt / sub;
    if (h !== this.dt) { this.dt = h; this.updateSponge(); }
    const rs = this.restore * h, k = (this.c / this.dx) ** 2 * h, base = Math.exp(-this.damp * h), dX = this.dX, dY = this.dY;
    for (let s = 0; s < sub; s++) {
      for (let j = 0; j < n; j++) {
        const row = j * n, up = ((j - 1) & m) * n, dn = ((j + 1) & m) * n, dy = dY[j] * base;
        for (let i = 0; i < n; i++) {
          const il = (i - 1) & m, ir = (i + 1) & m, c = H[row + i];
          const lap = H[row + il] + H[row + ir] + H[up + i] + H[dn + i] - 4 * c;
          V[row + i] = (V[row + i] + k * lap - rs * c) * dX[i] * dy;
        }
      }
      for (let q = 0; q < H.length; q++) H[q] += V[q] * h;
    }
    // foam: fades, smears into its neighbours a little (diffusion), is held down at the rim by the sponge
    const dec = Math.exp(-dt / this.foamTau), sm = Math.min(0.5, 2.2 * dt);
    let fMax = 0, vMax = 0;
    for (let j = 0; j < n; j++) {
      const row = j * n, up = ((j - 1) & m) * n, dn = ((j + 1) & m) * n, dy = dY[j];
      for (let i = 0; i < n; i++) {
        const il = (i - 1) & m, ir = (i + 1) & m, q = row + i;
        const avg = 0.25 * (F[row + il] + F[row + ir] + F[up + i] + F[dn + i]);
        let f = (F[q] + (avg - F[q]) * sm) * dec;
        f *= dX[i] * dy; if (f < 0.004) f = 0;
        F[q] = f; if (f > fMax) fMax = f;
        const av = Math.abs(V[q]); if (av > vMax) vMax = av;
      }
    }
    this.active = this.quiet < 3 || fMax > 0.01 || vMax > 0.002;
    if (!this.active) this.clearAll();
  }
}

// ---------------------------------------------------------------- what each aircraft puts into the water
// Body frame: +x right, -z forward, origin on the keel. hull parts: z0 = bow, z1 = stern.
const SPEC = {
  goose: {
    hulls: [{ z0: -5.7, z1: 2.8, beam: 1.9, draft: 0.32 }],
    props: [[2.55, 1.9, -4.3], [-2.55, 1.9, -4.3]], propR: 1.5,
    bow: -5.7, tail: 2.8, foamW: 1.1, planeV: 20, wash: 0.9,
  },
  clipper: {
    hulls: [{ z0: -13.4, z1: 7.0, beam: 4.2, draft: 0.6 }, { x: 4.8, z0: -6.4, z1: -0.4, beam: 1.5, draft: 0.35 }, { x: -4.8, z0: -6.4, z1: -0.4, beam: 1.5, draft: 0.35 }],
    props: [[6.0, 5.2, -5.8], [-6.0, 5.2, -5.8], [12.6, 5.6, -5.6], [-12.6, 5.6, -5.6]], propR: 2.3,
    bow: -13.4, tail: 7.0, foamW: 2.2, planeV: 30, wash: 0.8,
  },
};
const DEFAULT = { hulls: null, props: [], propR: 1.0, bow: -2, tail: 2, foamW: 0.6, planeV: 20, wash: 0.5, span: 4 };
const SPAN = { goose: 14.6, clipper: 46, ultralight: 9, ppg: 10, jet: 9, lightning: 10.6 };

export class OceanWake {
  constructor(opts = {}) {
    this.field = new WakeField(opts);
    const n = this.field.n;
    this.data = new Uint16Array(n * n * 4);
    this.tex = new THREE.DataTexture(this.data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    this.uniforms = {
      wakeTex: { value: this.tex },
      wakeInfo: { value: new THREE.Vector4(1 / this.field.size, this.field.dx, 0, 0) },       // 1 / window, cell, enabled
      wakeCenter: { value: new THREE.Vector2(0, 0) },
    };
    this.wet = 0; this.wasAfloat = false; this.hoverT = 0;
    this.acc = 0; this.uploaded = false; this.t = 0; this.lastY = 0;
  }

  /** A splash (crash, breach, touch-down): an outward ring and a patch of foam. s ~ 1 for a small boat, 5+ for a whale. */
  splash(x, z, s = 1) {
    const f = this.field;
    if (!f.ready || !f.inside(x, z)) return;                      // only where the aircraft's window is
    f.impulse(x, z, 3 + 2.2 * s, -2.2 * Math.sqrt(s));
    f.foam(x, z, 2.5 + 1.8 * s, 0.9);
  }

  /** Per frame, for the aircraft being flown. s = flight state, craft = aircraft registry entry. */
  aircraft(dt, s, craft) {
    const f = this.field, id = craft.def.id, spec = SPEC[id] || DEFAULT;
    if (dt <= 0) return;
    const p = s.vpos || s.pos;
    f.recenter(p.x, p.z);
    const hl = Math.hypot(s.fwdX ?? 0, s.fwdZ ?? 0);
    const sp = s.speed || 0;
    // heading on the water from the velocity when moving, else from the body axis
    let hx, hz;
    {
      const q = s.q, fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));           // body -Z in world (x, z)
      const l = Math.hypot(fx, fz) || 1; hx = fx / l; hz = fz / l;
    }
    const gH = craft.def.groundHeight ? craft.def.groundHeight(p.x, p.z) : 0;
    const overWater = gH < 0.3;
    const agl = p.y - Math.max(gH, 0) - (craft.def.gearH || 0);
    const thr = Math.min(1, Math.max(0, s.throttle || 0));
    const sx = hz, sz = -hx;
    const afloat = !!s.afloat && overWater;

    // touch-down: a ring when the hull first meets the water
    if (afloat && !this.wasAfloat && this.t > 1) this.splash(p.x + hx * (spec.bow ? -spec.bow * 0.3 : 0), p.z + hz * (spec.bow ? -spec.bow * 0.3 : 0), 0.8 + Math.min(2.5, Math.abs(this.lastVy || 0) * 0.35));
    this.wasAfloat = afloat; this.lastVy = s.vel ? s.vel.y : 0; this.t += dt;
    this.wet += ((afloat ? 1 : 0) - this.wet) * Math.min(1, dt * 4);

    if (spec.hulls && this.wet > 0.05) {
      const planing = sstep(0.55, 1.0, sp / spec.planeV);                           // up on the step the hull barely touches
      const wetEff = this.wet * (1 - 0.6 * planing);
      const bowAlong = -spec.bow;                                                    // metres ahead of the origin
      for (const hp of spec.hulls) {
        const len = hp.z1 - hp.z0, mid = -(hp.z0 + hp.z1) / 2;
        f.hull(p.x, p.z, hx, hz, { len, beam: hp.beam, draft: hp.draft * wetEff * (0.6 + 0.8 * sstep(1, 12, sp)), along: mid, side: hp.x || 0, bow: 0.55 + 0.7 * sstep(2, 14, sp) }, dt);
      }
      // foam: a stripe down each side of the hull, the bow splash, and the trail behind the step
      const fw = spec.foamW, run = sstep(1.2, 8, sp) * (1 - 0.55 * sstep(spec.planeV, spec.planeV * 1.8, sp));
      if (run > 0.02) {
        for (let u = 0; u <= 1; u += 0.25) {
          const a = bowAlong * (1 - u) - (spec.tail * 0.7) * u;                      // from the stem aft
          for (const sd of [-1, 1]) f.foam(p.x + hx * a + sx * sd * fw * (0.9 + 0.4 * u), p.z + hz * a + sz * sd * fw * (0.9 + 0.4 * u), fw * 0.75, 0.55 * run + 0.25 * run * (1 - u));
        }
        f.foam(p.x + hx * bowAlong, p.z + hz * bowAlong, fw * 0.9, 0.9 * run);
      }
      const trail = sstep(1.5, 9, sp) * this.wet;
      if (trail > 0.02) {
        f.foam(p.x - hx * spec.tail, p.z - hz * spec.tail, fw * 1.1, 0.75 * trail);
        f.foam(p.x - hx * (spec.tail + fw * 1.5), p.z - hz * (spec.tail + fw * 1.5), fw * 1.3, 0.55 * trail);
      }
    }

    // prop wash: the slipstream rakes the water behind each propeller (stronger the lower the disc and the lower the speed)
    if (spec.props.length && thr > 0.12 && (afloat || agl < 12) && overWater) {
      const drive = thr * (1 - 0.6 * sstep(8, 40, sp));
      const lowF = 1 - sstep(2.5, 14, afloat ? spec.props[0][1] : agl + spec.props[0][1] * 0.5);
      const amt = drive * (0.25 + 0.75 * lowF);
      const L = 6 + 20 * amt, tick = Math.floor(this.t * 30);
      if (amt > 0.04) {
        for (let pi = 0; pi < spec.props.length; pi++) {
          const pr = spec.props[pi], bx = pr[0], bz = -pr[2];                         // ahead-metres
          const ox = p.x + hx * bz + sx * bx, oz = p.z + hz * bz + sz * bx;
          for (let a = 2; a < L; a += 3.2) {
            const w = spec.propR * (0.9 + a * 0.09);
            const cx = ox - hx * a, cz = oz - hz * a;
            const fall = (1 - a / L);
            const amp = (hash(tick + pi * 17, Math.floor(a), 3) - 0.5) * 0.9 * amt * fall * spec.wash;
            f.impulse(cx + (hash(tick, pi, Math.floor(a)) - 0.5) * w, cz + (hash(pi, tick, Math.floor(a) + 5) - 0.5) * w, w * 0.8, amp);
          }
          if (afloat && amt > 0.35) f.foam(ox - hx * (3 + 6 * amt), oz - hz * (3 + 6 * amt), spec.propR * 1.1, 0.3 * amt);
        }
      }
    }

    // flying low: the downwash / slipstream pits the surface under the aircraft and streaks it behind
    if (!afloat && overWater && agl < 14 && agl > -2 && sp > 6) {
      const k = Math.pow(1 - Math.max(0, agl) / 14, 2), span = SPAN[id] || spec.span || 8;
      f.impulse(p.x, p.z, span * 0.55, -1.6 * k * (0.35 + 0.65 * Math.max(thr, 0.3)));
      f.impulse(p.x - hx * span * 0.5, p.z - hz * span * 0.5, span * 0.5, 0.8 * k);
      if (agl < 5) f.foam(p.x - hx * span * 0.3, p.z - hz * span * 0.3, span * 0.28, 0.5 * (1 - agl / 5));
    }

    this.stepAndUpload(dt, p);
  }

  /** Advance the simulation by dt and push it to the GPU (skipped entirely while nothing is going on). */
  stepAndUpload(dt, p) {
    const f = this.field;
    if (p && !f.ready) f.recenter(p.x, p.z);
    this.acc = Math.min(this.acc + dt, 0.1);
    const step = 1 / 60;
    let n = 0;
    while (this.acc >= step && n < 2) { f.step(step); this.acc -= step; n++; }
    const on = f.ready && f.active;
    const u = this.uniforms;
    u.wakeInfo.value.z = on ? 1 : 0;
    u.wakeCenter.value.set(f.cx, f.cz);
    if (!on) { if (this.uploaded) { this.data.fill(0); this.tex.needsUpdate = true; this.uploaded = false; } return; }
    if (n === 0) return;
    const H = f.h, F = f.f, d = this.data, toH = THREE.DataUtils.toHalfFloat;
    for (let k = 0, o = 0; k < H.length; k++, o += 4) { d[o] = toH(H[k]); d[o + 1] = toH(F[k]); }
    this.tex.needsUpdate = true; this.uploaded = true;
  }
}
