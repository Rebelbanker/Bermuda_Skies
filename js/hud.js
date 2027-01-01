// On-screen HUD (canvas overlay) + 3D cockpit instrument panel (canvas texture).
// Units: knots / feet / ft-min, the way it's done in the real world.

import { sixPack, EngineSim } from './gauges.js';

const MS_TO_KT = 1.94384;
const M_TO_FT = 3.28084;
const MS_TO_FPM = 196.85;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// shared attitude ball drawing (full HUD + chase strip + gauge)
function drawAttitude(ctx, cx, cy, R, pitchDeg, rollDeg, detail) {
  const k = R / 35; // px per degree of pitch
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rollDeg * Math.PI / 180);
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.clip();
  const hy = pitchDeg * k;
  ctx.fillStyle = 'rgba(38, 118, 190, 0.34)';
  ctx.fillRect(-R * 2, -R * 2, R * 4, R * 2 + hy);
  ctx.fillStyle = 'rgba(146, 98, 52, 0.34)';
  ctx.fillRect(-R * 2, hy, R * 4, R * 2);
  // horizon line
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-R * 2, hy);
  ctx.lineTo(R * 2, hy);
  ctx.stroke();
  // pitch ladder
  ctx.lineWidth = 1.5;
  ctx.font = `${Math.max(9, R * 0.11)}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let p = -30; p <= 30; p += 10) {
    if (p === 0) continue;
    const y = hy - p * k;
    if (Math.abs(y - hy) > R * 1.9) continue;
    const w = p % 20 === 0 ? R * 0.32 : R * 0.2;
    ctx.beginPath();
    ctx.moveTo(-w, y); ctx.lineTo(w, y);
    ctx.stroke();
    if (detail && Math.abs(p) % 20 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText(String(Math.abs(p)), -w - 14, y);
      ctx.fillText(String(Math.abs(p)), w + 14, y);
    }
  }
  // roll scale
  ctx.beginPath();
  for (let a = -120; a <= 120; a += 30) {
    const rad = (a - 90) * Math.PI / 180;
    const r0 = R * (a % 90 === 0 ? 0.82 : 0.88);
    ctx.moveTo(Math.cos(rad) * r0, Math.sin(rad) * r0);
    ctx.lineTo(Math.cos(rad) * R * 0.98, Math.sin(rad) * R * 0.98);
  }
  ctx.stroke();
  ctx.restore();
  // fixed center pointer (top)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.moveTo(0, -R + 4);
  ctx.lineTo(-7, -R - 8);
  ctx.lineTo(7, -R - 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawAircraftSymbol(ctx, cx, cy, s = 1, color = '#8dffab') {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3.5 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 46 * s, cy); ctx.lineTo(cx - 14 * s, cy);
  ctx.moveTo(cx + 14 * s, cy); ctx.lineTo(cx + 46 * s, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx - 46 * s, cy, 4 * s, 0, Math.PI * 2);
  ctx.arc(cx + 46 * s, cy, 4 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(cx - 2 * s, cy - 2 * s, 4 * s, 4 * s);
}

const D2R = Math.PI / 180;

// default (jet) HUD scales; light aircraft pass their own via s.hudCfg
const HUD_JET = { speedSpan: 60, speedMinor: 10, speedMajor: 50, altSpan: 600, altMinor: 100, altMajor: 500, mach: true, gear: true };

// TRIM readout: + = nose-up trim. Paraglider: the trimmers (released = fast, pulled = slow).
function trimText(s) {
  const t = Math.round((s.trim || 0) * 100);
  if (s.wing) return t > 3 ? `TRIM SLOW ${t}` : t < -3 ? `TRIM FAST ${-t}` : 'TRIM NEUTRAL';
  if (s.autoTrim) return 'TRIM AUTO';
  return `TRIM ${t > 0 ? '+' : ''}${t}`;
}
// the one blinking warning (most urgent first)
function warningText(s) {
  if (s.wing && s.wing.collapse > 0.3) return s.wing.collapse > 0.85 && Math.abs(s.wing.collapseL - s.wing.collapseR) < 0.3 ? 'COLLAPSE' : 'COLLAPSE ' + (s.wing.collapseL > s.wing.collapseR ? 'L' : 'R');
  if (s.spinning) return 'SPIN';
  if (s.stalled) return 'STALL';
  if (s.overG) return 'OVER G';
  return '';
}

export class HUD {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.t = 0;
  }

  resize(w, h, dpr = 1) {
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  clear() {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  // s: {view, speedKt, altFt, aglFt, heading, pitchDeg, rollDeg, vsiFpm, throttle, gearDown,
  //     onGround, stalled, spinning, overG, overWater, landed, pullUp, hint, brakeOn, airbrake, mach, ab,
  //     gLoad, aoaDeg, velR, velU, velF, fov, autopilot, timeScale, brightness, declutter, flash,
  //     trim (−1..1, + = nose up / paraglider trimmers slow), assist,
  //     wing (paraglider only: {brakeL, brakeR, bar, collapse, collapseL, collapseR, lineG})}
  draw(s, dt) {
    this.t += dt;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.textBaseline = 'middle';
    // F1 with the overlay off (Y; the default for the Goose, Clipper, ultralight and paraglider, which read their own steam
    // gauges): only the lite overlay (hints, warnings, status). F2 is always the full HUD
    this.sightStep(s, dt);
    if (s.view === 'cockpit' && s.sight) { this.drawGunsight(s); this.drawCockpitLite(s); }      // the Lightning: its own gunsight (Y: the numbers beside it)
    else if (s.view === 'cockpit' && s.overlay === false) this.drawCockpitLite(s);
    else if (s.view === 'cockpit' || s.view === 'hud') this.drawFighterHUD(s);
    else this.drawStrip(s);
  }

  // ---------------------------------------------------------------------------
  // Lightning F.6: the Light Fighter Sight (RAF AP 101B-1003). A lamp-lit gyro gunsight, reflected in a glass above the coaming:
  // a pipper inside three broken circles (8.25, 17.5 and 35 mils), a short line on each side lying in the plane of the wings
  // (70 mils tip to tip), and two event marks below: "A" = missile acquired, a round spot = target in range. The gyro makes the
  // mark lag behind the nose in a turn, up to 12 degrees. The real sight shows no speed, height, heading or horizon; those are on
  // the panel, so the few numbers beside the glass are the game's own help (Y hides them, D thins them out).
  // Drawn three times real size, or it would be a 40-pixel blob on a screen.
  // ---------------------------------------------------------------------------
  sightStep(s, dt) {
    if (!s.sight || !s.omega) return;
    const lim = Math.tan(12 * D2R), k = 1 - Math.exp(-Math.min(dt, 0.1) / 0.22), g = this.gyro || (this.gyro = { x: 0, y: 0 });
    let x = s.omega.y * 0.45, y = -s.omega.x * 0.45;                     // body rates: + yaw = left, + pitch = nose up; the mark trails
    const m = Math.hypot(x, y); if (m > lim) { x *= lim / m; y *= lim / m; }
    g.x += (x - g.x) * k; g.y += (y - g.y) * k;
  }

  // the aiming mark at (x, y); `mil` = pixels per milliradian
  sightMark(x, y, mil, col, lw) {
    const ctx = this.ctx;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'butt';
    for (const [d, n, gap] of [[35, 8, 0.24], [17.5, 4, 0.42], [8.25, 4, 0.55]]) {
      const r = d / 2 * mil;
      for (let i = 0; i < n; i++) { const a = (i + 0.5) * 2 * Math.PI / n, half = Math.PI / n * (1 - gap); ctx.beginPath(); ctx.arc(x, y, r, a - half, a + half); ctx.stroke(); }
    }
    ctx.beginPath();
    for (const q of [-1, 1]) { ctx.moveTo(x + q * 21 * mil, y); ctx.lineTo(x + q * 35 * mil, y); }
    ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, Math.max(1.8, 1.5 * mil), 0, Math.PI * 2); ctx.fill();
  }

  // is the ground or sea along the sightline inside the missile range gate? (3,000-6,000 ft low down, 5,000-10,000 ft above 15,000 ft)
  inRange(s) {
    const dive = Math.sin(-s.pitchDeg * D2R);
    if (dive < 0.02 || s.onGround) return false;
    const r = s.aglFt / dive, high = s.altFt > 15000;
    return high ? r > 5000 && r < 10000 : r > 3000 && r < 6000;
  }

  drawGunsight(s) {
    const ctx = this.ctx, w = this.w, h = this.h, cx = w / 2, cy = h / 2;
    const f = (h / 2) / Math.tan(((s.fov || 72) * D2R) / 2), B = s.brightness ?? 0.9;
    const pts = s.sight.map(([x, y]) => [cx + x * f, cy - y * f]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const gL = Math.min(...xs), gR = Math.max(...xs), gT = Math.min(...ys), gB = Math.max(...ys);
    const amber = (a) => `rgba(255,186,82,${Math.min(1, a * (0.35 + 0.72 * B)).toFixed(3)})`;
    const mil = f / 1000 * 3, lw = Math.max(1.8, h / 400);
    ctx.save();
    // ---- the glass and, only inside it, the reflected picture
    ctx.save();
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
    ctx.fillStyle = 'rgba(196,226,240,0.07)'; ctx.fill();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath(); ctx.moveTo(gL, gT + (gB - gT) * 0.55); ctx.lineTo(gL + (gR - gL) * 0.42, gT); ctx.lineTo(gL + (gR - gL) * 0.62, gT); ctx.lineTo(gL, gT + (gB - gT) * 0.82); ctx.fill();
    const g = this.gyro || { x: 0, y: 0 };
    const mx = Math.min(gR - 18 * mil, Math.max(gL + 18 * mil, cx + g.x * f)), my = Math.min(gB - 18 * mil, Math.max(gT + 24 * mil, cy - g.y * f));
    ctx.shadowBlur = 0;
    this.sightMark(mx, my, mil, `rgba(40,16,0,${(0.5 * B).toFixed(2)})`, lw * 2.4);        // a dark edge, so the mark reads on bright cloud
    ctx.shadowColor = amber(0.9); ctx.shadowBlur = 6;
    this.sightMark(mx, my, mil, amber(1), lw);
    const ey = Math.min(gB - 5 * mil, my + 25 * mil), on = this.inRange(s);
    ctx.font = `bold ${Math.round(9 * mil)}px system-ui, Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = amber(0.22); ctx.shadowBlur = 0; ctx.fillText('A', mx - 13 * mil, ey);           // never lit: the game carries no missiles
    ctx.beginPath(); ctx.arc(mx + 13 * mil, ey, 3 * mil, 0, Math.PI * 2);
    if (on) { ctx.fillStyle = amber(1); ctx.shadowBlur = 8; ctx.fill(); } else { ctx.strokeStyle = amber(0.22); ctx.lineWidth = lw * 0.8; ctx.stroke(); }
    ctx.restore();

    // ---- the game's own help beside the glass
    const dcl = s.declutter || 0;
    if (s.overlay !== false && dcl < 2) {
      const fs = Math.max(13, Math.round(Math.min(h * 0.024, w * 0.016)));
      const put = (t, x, y, px, a, align) => {
        ctx.font = `bold ${Math.round(px)}px "SF Mono", Menlo, Consolas, monospace`; ctx.textAlign = align; ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(12,18,26,0.62)'; ctx.lineWidth = px * 0.24; ctx.strokeText(t, x, y); ctx.fillStyle = `rgba(255,226,170,${a})`; ctx.fillText(t, x, y);
      };
      const L = gL - fs * 0.9, R = gR + fs * 0.9, y = (gT + gB) / 2;
      put(String(Math.round(Math.max(0, s.speedKt))), L, y - fs * 0.9, fs * 1.35, 1, 'right');
      put(Math.max(0, Math.round(s.altFt)).toLocaleString('en-US'), R, y - fs * 0.9, fs * 1.35, 1, 'left');
      if (dcl < 1) {
        put(`M ${Math.max(0, s.mach || 0).toFixed(2)}`, L, y + fs * 0.5, fs * 0.9, 0.95, 'right');
        put(`G ${(s.gLoad ?? 1).toFixed(1)}`, L, y + fs * 1.6, fs * 0.9, 0.95, 'right');
        const v = Math.round(s.vsiFpm / 50) * 50;
        put(`${v >= 0 ? '+' : ''}${v}`, R, y + fs * 0.5, fs * 0.9, 0.95, 'left');
        if (s.aglFt < 3000 && !s.onGround) put(`R ${Math.max(0, Math.round(s.aglFt / 10) * 10)}`, R, y + fs * 1.6, fs * 0.9, 0.95, 'left');
        put(`${String(Math.round(s.heading) % 360).padStart(3, '0')}°`, cx, gT - fs * 0.9, fs * 1.1, 1, 'center');
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Cockpit HUD (F1 / F2): a conformal fighter-style HUD. The camera is locked
  // to the airframe, so the pitch ladder is drawn at the true angular position
  // of each pitch line (f·tan(Δθ)) and rotated by the bank — the horizon line
  // sits exactly on the real horizon.
  // ---------------------------------------------------------------------------
  drawFighterHUD(s) {
    const ctx = this.ctx;
    const w = this.w, h = this.h;
    const B = s.brightness ?? 0.9;
    const col = (a = 1) => `rgba(120,255,150,${(a * B).toFixed(3)})`;
    const blink = (Math.sin(this.t * 7) + 1) / 2 > 0.5;
    const dcl = s.declutter || 0;
    const full = s.view === 'hud';
    const cx = w / 2, cy = h / 2;
    const f = (h / 2) / Math.tan(((s.fov || 72) * D2R) / 2);   // px per unit tan(angle)
    const fs = Math.max(12, Math.round(Math.min(h * 0.021, w * 0.014)));
    // the HUD "glass": the area the pitch ladder / flight path marker live in
    const gw = Math.min(w * 0.44, h * 0.72);
    const gTop = cy - h * 0.29;
    const gBot = cy + (full ? h * 0.30 : h * 0.19);
    const gL = cx - gw / 2, gR = cx + gw / 2;
    const mono = '"SF Mono", Menlo, Consolas, monospace';

    ctx.save();
    ctx.lineWidth = Math.max(1.5, h / 520);
    ctx.lineCap = 'round';
    ctx.strokeStyle = col();
    ctx.fillStyle = col();
    ctx.shadowColor = `rgba(0,255,110,${0.5 * B})`;
    ctx.shadowBlur = 4;
    ctx.font = `${fs}px ${mono}`;

    // ---- pitch ladder (conformal) ----
    ctx.save();
    ctx.beginPath();
    ctx.rect(gL, gTop, gw, gBot - gTop);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate((s.rollDeg || 0) * D2R);
    const half = gw * 0.17, gap = gw * 0.055;
    for (let p = -90; p <= 90; p += 5) {
      const d = s.pitchDeg - p;              // degrees this line sits BELOW the boresight
      if (Math.abs(d) > 50) continue;
      const y = f * Math.tan(d * D2R);
      if (p === 0) {
        ctx.beginPath();
        ctx.moveTo(-gw * 0.9, y); ctx.lineTo(-gap * 1.4, y);
        ctx.moveTo(gap * 1.4, y); ctx.lineTo(gw * 0.9, y);
        ctx.stroke();
        continue;
      }
      if (dcl >= 1 && p % 10 !== 0) continue;
      const major = p % 10 === 0;
      const hw = major ? half : half * 0.7;
      const tick = fs * 0.55 * (p > 0 ? 1 : -1);   // end ticks point toward the horizon
      if (p < 0) ctx.setLineDash([fs * 0.55, fs * 0.4]);
      ctx.beginPath();
      ctx.moveTo(-hw, y + tick); ctx.lineTo(-hw, y); ctx.lineTo(-gap, y);
      ctx.moveTo(gap, y); ctx.lineTo(hw, y); ctx.lineTo(hw, y + tick);
      ctx.stroke();
      ctx.setLineDash([]);
      if (major) {
        ctx.textAlign = 'right';
        ctx.fillText(String(p), -hw - fs * 0.4, y);
        ctx.textAlign = 'left';
        ctx.fillText(String(p), hw + fs * 0.4, y);
      }
    }
    ctx.restore();

    // ---- boresight (fixed: where the nose points): the Lightning shows its gunsight mark, the others a waterline W ----
    if (s.sight) {
      ctx.save(); ctx.shadowColor = `rgba(255,170,60,${0.6 * B})`;
      this.sightMark(cx, cy, f / 1000 * 1.6, `rgba(255,192,92,${B.toFixed(3)})`, Math.max(1.5, h / 560));
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - fs * 1.7, cy); ctx.lineTo(cx - fs * 0.8, cy);
      ctx.lineTo(cx - fs * 0.4, cy + fs * 0.55); ctx.lineTo(cx, cy);
      ctx.lineTo(cx + fs * 0.4, cy + fs * 0.55); ctx.lineTo(cx + fs * 0.8, cy);
      ctx.lineTo(cx + fs * 1.7, cy);
      ctx.stroke();
    }

    // ---- flight path marker (where the jet is actually going) ----
    if (s.velF > 5) {
      let fx = cx + f * (s.velR / s.velF);
      let fy = cy - f * (s.velU / s.velF);
      const m = fs * 1.8;
      const caged = fx < gL + m || fx > gR - m || fy < gTop + m || fy > gBot - m;
      fx = Math.min(gR - m, Math.max(gL + m, fx));
      fy = Math.min(gBot - m, Math.max(gTop + m, fy));
      const r = fs * 0.55;
      ctx.save();
      if (caged && blink) ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, Math.PI * 2);
      ctx.moveTo(fx - r, fy); ctx.lineTo(fx - r - fs * 1.1, fy);
      ctx.moveTo(fx + r, fy); ctx.lineTo(fx + r + fs * 1.1, fy);
      ctx.moveTo(fx, fy - r); ctx.lineTo(fx, fy - r - fs * 0.7);
      ctx.stroke();
      ctx.restore();
    }

    // ---- bank scale (lower arc) + world-down pointer ----
    if (dcl < 2) {
      const rB = Math.min(gBot - cy - fs * 0.4, gw * 0.42);
      ctx.beginPath();
      for (const b of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
        const a = b * D2R;
        const l = b === 0 || Math.abs(b) === 30 || Math.abs(b) === 60 ? fs * 0.8 : fs * 0.45;
        ctx.moveTo(cx + Math.sin(a) * rB, cy + Math.cos(a) * rB);
        ctx.lineTo(cx + Math.sin(a) * (rB - l), cy + Math.cos(a) * (rB - l));
      }
      ctx.stroke();
      const ra = (s.rollDeg || 0) * D2R;           // same rotation as the horizon
      const px = cx - Math.sin(ra) * (rB - fs * 1.0);
      const py = cy + Math.cos(ra) * (rB - fs * 1.0);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ra);
      ctx.beginPath();
      ctx.moveTo(0, fs * 0.15); ctx.lineTo(-fs * 0.45, -fs * 0.6); ctx.lineTo(fs * 0.45, -fs * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // ---- heading tape (top) ----
    {
      const ty = gTop - fs * 0.5;
      const tw = gw * 0.42;
      const ppd = tw / 22;
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - tw, ty - fs * 2.4, tw * 2, fs * 2.6);
      ctx.clip();
      ctx.textAlign = 'center';
      const h0 = s.heading;
      for (let d = Math.floor((h0 - 25) / 5) * 5; d <= h0 + 25; d += 5) {
        const x = cx + (d - h0) * ppd;
        const major = d % 10 === 0;
        ctx.beginPath();
        ctx.moveTo(x, ty); ctx.lineTo(x, ty - (major ? fs * 0.75 : fs * 0.4));
        ctx.stroke();
        if (major) {
          const n = ((d % 360) + 360) % 360;
          const lbl = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[n] ?? String(n / 10).padStart(2, '0');
          ctx.fillText(lbl, x, ty - fs * 1.5);
        }
      }
      ctx.restore();
      // caret + digital heading
      ctx.beginPath();
      ctx.moveTo(cx, ty + 2); ctx.lineTo(cx - fs * 0.45, ty + fs * 0.75); ctx.lineTo(cx + fs * 0.45, ty + fs * 0.75);
      ctx.closePath();
      ctx.fill();
      const hb = fs * 1.9;
      ctx.strokeRect(cx - hb, ty - fs * 3.9, hb * 2, fs * 1.4);
      ctx.textAlign = 'center';
      ctx.fillText(String(Math.round(s.heading) % 360).padStart(3, '0'), cx, ty - fs * 3.2);
    }

    // ---- speed tape (left) and altitude tape (right) ----
    const tH = Math.min(h * 0.19, (gBot - gTop) * 0.5);   // half height of the tapes
    const xs = gL - fs * 1.2;                              // speed tape spine
    const xa = gR + fs * 1.2;                              // altitude tape spine
    const tape = (spine, side, value, unitPx, minor, major, fmt) => {
      // side: -1 = labels to the left (speed), +1 = labels to the right (altitude)
      if (dcl < 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(Math.min(spine, spine + side * fs * 5), cy - tH, fs * 5, tH * 2);
        ctx.clip();
        const span = tH / unitPx;
        ctx.textAlign = side < 0 ? 'right' : 'left';
        for (let v = Math.floor((value - span) / minor) * minor; v <= value + span; v += minor) {
          if (v < 0) continue;
          const y = cy - (v - value) * unitPx;
          const isMaj = v % major === 0;
          ctx.beginPath();
          ctx.moveTo(spine, y); ctx.lineTo(spine + side * (isMaj ? fs * 0.8 : fs * 0.45), y);
          ctx.stroke();
          if (isMaj && Math.abs(y - cy) > fs * 1.1) ctx.fillText(fmt(v), spine + side * fs * 1.1, y);
        }
        ctx.restore();
        ctx.beginPath();
        ctx.moveTo(spine, cy - tH); ctx.lineTo(spine, cy + tH);
        ctx.stroke();
      }
      // value box with pointer at the spine
      const bw = fs * 4.4, bh = fs * 1.5;
      const bx = side < 0 ? spine - fs * 0.6 - bw : spine + fs * 0.6;
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(0,20,8,0.35)';
      ctx.fillRect(bx, cy - bh / 2, bw, bh);
      ctx.restore();
      ctx.strokeRect(bx, cy - bh / 2, bw, bh);
      ctx.beginPath();
      ctx.moveTo(spine, cy);
      ctx.lineTo(spine + side * fs * 0.6, cy - fs * 0.35);
      ctx.lineTo(spine + side * fs * 0.6, cy + fs * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.font = `bold ${Math.round(fs * 1.15)}px ${mono}`;
      ctx.textAlign = 'center';
      ctx.fillText(fmt(value, true), bx + bw / 2, cy + 1);
      ctx.restore();
    };
    const hc = s.hudCfg || HUD_JET;
    tape(xs, -1, Math.max(0, s.speedKt), tH / hc.speedSpan, hc.speedMinor, hc.speedMajor, (v, box) => String(Math.round(v)));
    tape(xa, 1, Math.max(0, s.altFt), tH / hc.altSpan, hc.altMinor, hc.altMajor,
      (v, box) => box ? Math.round(v).toLocaleString('en-US') : (v === 0 ? '0' : hc.altSpan < 400 ? String(v) : (v / 1000).toFixed(1)));
    // trim scale: a small vertical bar inboard of the speed tape (caret = trim position, up = nose up)
    if (s.trim != null && dcl < 2) {
      const tx = xs + fs * 0.9, th = tH * 0.55;
      ctx.beginPath();
      ctx.moveTo(tx, cy - th); ctx.lineTo(tx, cy + th);
      ctx.moveTo(tx - fs * 0.25, cy); ctx.lineTo(tx + fs * 0.25, cy);
      ctx.stroke();
      const ty = cy - Math.max(-1, Math.min(1, s.trim)) * th;
      ctx.beginPath();
      ctx.moveTo(tx + fs * 0.15, ty); ctx.lineTo(tx + fs * 0.75, ty - fs * 0.35); ctx.lineTo(tx + fs * 0.75, ty + fs * 0.35);
      ctx.closePath();
      ctx.fill();
    }

    // ---- data blocks ----
    ctx.textAlign = 'left';
    const lh = fs * 1.35;
    // above the speed tape: G, Mach, AoA
    let ly = cy - tH - lh * 2.6;
    const lx = xs - fs * 5.2;
    ctx.fillText(`G ${Math.max(-9, Math.min(12, s.gLoad || 1)).toFixed(1)}`, lx, ly);
    if (hc.mach) {
      ctx.fillStyle = s.mach > 0.95 ? `rgba(255,214,90,${B})` : col();
      ctx.fillText(`M ${Math.max(0, s.mach || 0).toFixed(2)}`, lx, ly + lh);
      ctx.fillStyle = col();
    } else if (s.wing) {
      ctx.fillText(`BAR ${Math.round((s.wing.bar || 0) * 100)}%`, lx, ly + lh);
    }
    if (dcl < 2) ctx.fillText(`α ${(s.aoaDeg || 0).toFixed(1)}`, lx, ly + lh * 2);
    if (s.trim != null) ctx.fillText(trimText(s), lx, ly - lh);
    // below the speed tape: throttle / AB / gear / brakes
    ly = cy + tH + lh * 0.9;
    ctx.fillText(`THR ${Math.round((s.throttle || 0) * 100)}%`, lx, ly);
    if ((s.ab || 0) > 0.5) {
      ctx.fillStyle = `rgba(255,150,60,${B})`;
      ctx.fillText('AB', lx + fs * 5.6, ly);
      ctx.fillStyle = col();
    }
    ly += lh;
    if (hc.gear) ctx.fillText(s.gearDown ? 'GEAR DN' : 'GEAR UP', lx, ly);
    else if (s.label) ctx.fillText(s.label, lx, ly);
    if (s.airbrake) ctx.fillText('SPD BRK', lx, ly + lh);
    else if (s.brakeOn && s.onGround) ctx.fillText('BRAKES', lx, ly + lh);
    else if (s.wing) ctx.fillText(`BRK ${Math.round(s.wing.brakeL * 100)}/${Math.round(s.wing.brakeR * 100)}`, lx, ly + lh);
    // right side: VSI, radar altitude, autopilot / assist, time
    const rx = xa + fs * 0.6;
    ly = cy - tH - lh * 2.6;
    if (s.autopilot) ctx.fillText(hc.apLabel || 'AP ALT', rx, ly);
    else if (s.assist) ctx.fillText('ASSIST', rx, ly);
    if (s.timeScale > 1) ctx.fillText(`TIME x${s.timeScale}`, rx, ly + lh);
    ly = cy + tH + lh * 0.9;
    const vsi = Math.round(s.vsiFpm / 10) * 10;
    ctx.fillText(`${vsi >= 0 ? '+' : ''}${vsi}`, rx, ly);
    if (s.aglFt < 3000 && !s.onGround) ctx.fillText(`R ${Math.max(0, Math.round(s.aglFt / 10) * 10)}`, rx, ly + lh);

    // ---- warnings / messages ----
    ctx.textAlign = 'center';
    const warn = warningText(s);
    if (warn && blink) {
      ctx.fillStyle = `rgba(255,80,80,${Math.max(0.7, B)})`;
      ctx.font = `bold ${Math.round(fs * 2)}px ${mono}`;
      ctx.fillText(warn, cx, gTop + fs * 2.4);
    }
    if (s.pullUp && blink) {
      ctx.fillStyle = `rgba(255,80,80,${Math.max(0.7, B)})`;
      ctx.font = `bold ${Math.round(fs * 2)}px ${mono}`;
      ctx.fillText('PULL UP', cx, cy + fs * 3.2);
    } else if (s.overWater && blink && !s.onGround) {
      ctx.fillStyle = `rgba(255,214,90,${B})`;
      ctx.font = `bold ${Math.round(fs * 1.2)}px ${mono}`;
      ctx.fillText('WATER', cx, cy + fs * 3.2);
    }
    ctx.fillStyle = col();
    ctx.font = `bold ${Math.round(fs * 1.1)}px ${mono}`;
    if (s.flash) ctx.fillText(s.flash, cx, gTop + fs * 4.4);
    if (s.landed) ctx.fillText('LANDED', cx, cy - fs * 3);
    ctx.restore();

    // guidance hint along the top of the screen (not part of the HUD symbology)
    if (s.hint) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = `${Math.round(fs * 0.95)}px ${mono}`;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      const tw = ctx.measureText(s.hint).width + fs * 1.6;
      ctx.fillRect(cx - tw / 2, fs * 0.5, tw, fs * 1.7);
      ctx.fillStyle = 'rgba(220,255,230,0.92)';
      ctx.fillText(s.hint, cx, fs * 1.35);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Cockpit view of the period aircraft: no HUD symbology, just what a real cockpit would also tell you
  // (warnings, the guidance hint, a small status line); the numbers are on the steam gauges.
  // ---------------------------------------------------------------------------
  drawCockpitLite(s) {
    const ctx = this.ctx, w = this.w, h = this.h;
    const blink = (Math.sin(this.t * 7) + 1) / 2 > 0.5;
    const fs = Math.max(12, Math.round(Math.min(h * 0.021, w * 0.014)));
    const mono = '"SF Mono", Menlo, Consolas, monospace';
    ctx.save();
    ctx.textBaseline = 'middle';
    // status tags, bottom left
    const hc = s.hudCfg || {};
    const tags = [`THR ${Math.round((s.throttle || 0) * 100)}%`];
    if (hc.gear) tags.push(hc.classic ? (s.gearDown ? 'WHEELS DN' : 'WHEELS UP') : (s.gearDown ? 'GEAR DN' : 'GEAR UP'));
    if (s.fuelFrac !== undefined && s.sight) tags.push(`FUEL ${Math.round(Math.max(0, s.fuelFrac) * 100)}%`);
    if (s.airbrake) tags.push('SPD BRK');
    if (s.trim != null) tags.push(trimText(s));
    if (s.wing) {
      if (s.wing.brakeL > 0.02 || s.wing.brakeR > 0.02) tags.push(`BRK ${Math.round(s.wing.brakeL * 100)}/${Math.round(s.wing.brakeR * 100)}`);
      if (s.wing.bar > 0.02) tags.push(`BAR ${Math.round(s.wing.bar * 100)}%`);
    }
    if (s.brakeOn && s.onGround) tags.push('BRAKES');
    if (hc.mach && !s.sight) tags.push(`M ${Math.max(0, s.mach || 0).toFixed(2)}`);
    if ((s.ab || 0) > 0.5) tags.push('AB');
    if (s.autopilot) tags.push(hc.apLabel ? hc.apLabel.split(' ')[0] : 'AP');
    else if (s.assist) tags.push('ASSIST');
    if (s.timeScale > 1) tags.push(`TIME x${s.timeScale}`);
    ctx.font = `bold ${Math.round(fs * 0.9)}px ${mono}`;
    const str = tags.join('  ·  '), tw = ctx.measureText(str).width + fs * 1.4;
    ctx.fillStyle = 'rgba(8,14,18,0.5)'; const top = !s.wing, by = top ? 42 : h - fs * 2.6;                       // under the top bar, clear of the dials (the paraglider: bottom left)
    rr(ctx, top ? 12 : fs * 0.8, by, tw, fs * 1.8, fs * 0.5); ctx.fill();
    ctx.fillStyle = 'rgba(214,236,224,0.92)'; ctx.textAlign = 'left';
    ctx.fillText(str, (top ? 12 : fs * 0.8) + fs * 0.7, by + fs * 0.9);
    // warnings in the middle of the glass
    ctx.textAlign = 'center';
    const warn = warningText(s);
    if (warn && blink) { ctx.fillStyle = 'rgba(255,90,80,0.95)'; ctx.font = `bold ${Math.round(fs * 2)}px ${mono}`; ctx.fillText(warn, w / 2, h * 0.3); }
    if (s.pullUp && blink) { ctx.fillStyle = 'rgba(255,90,80,0.95)'; ctx.font = `bold ${Math.round(fs * 2)}px ${mono}`; ctx.fillText('PULL UP', w / 2, h * 0.38); }
    if (s.flash) { ctx.fillStyle = 'rgba(214,255,226,0.95)'; ctx.font = `bold ${Math.round(fs * 1.2)}px ${mono}`; ctx.fillText(s.flash, w / 2, h * 0.22); }
    if (s.landed) { ctx.fillStyle = 'rgba(214,255,226,0.95)'; ctx.font = `bold ${Math.round(fs * 1.2)}px ${mono}`; ctx.fillText('LANDED', w / 2, h * 0.3); }
    if (s.hint) {                                                           // the guidance hint along the top, as in the other views
      ctx.font = `${Math.round(fs * 0.95)}px ${mono}`;
      const hw = ctx.measureText(s.hint).width + fs * 1.6;
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(w / 2 - hw / 2, fs * 0.5, hw, fs * 1.7);
      ctx.fillStyle = 'rgba(220,255,230,0.92)'; ctx.fillText(s.hint, w / 2, fs * 1.35);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // External views (F3 rear, F5 chase, F6 side): compact instrument strip
  // ---------------------------------------------------------------------------
  drawStrip(s) {
    const ctx = this.ctx;
    const w = this.w, h = this.h;
    const blink = (Math.sin(this.t * 7) + 1) / 2 > 0.5;
    const sw = Math.min(620, w - 40), sh = 110;
    const sx = (w - sw) / 2, sy = h - sh - 24;
    ctx.fillStyle = 'rgba(8,16,22,0.55)';
    rr(ctx, sx, sy, sw, sh, 14);
    ctx.fill();
    drawAttitude(ctx, sx + 62, sy + sh / 2, 38, s.pitchDeg, s.rollDeg, false);
    drawAircraftSymbol(ctx, sx + 62, sy + sh / 2, 0.55);
    ctx.textAlign = 'center';
    const hc = s.hudCfg || HUD_JET;
    const cells = [
      [Math.round(s.speedKt), 'KTS'],
      [Math.max(0, Math.round(s.altFt)), 'FT'],
      [`${String(Math.round(s.heading) % 360).padStart(3, '0')}°`, 'HDG'],
      [`${Math.round(s.vsiFpm) >= 0 ? '+' : ''}${Math.round(s.vsiFpm)}`, 'FPM'],
      hc.mach ? [`M ${Math.max(0, s.mach || 0).toFixed(2)}`, 'MACH']
        : [s.onGround ? 0 : Math.max(0, Math.round(s.aglFt / 10) * 10), 'FT AGL'],
    ];
    const x0 = sx + 130, cw = (sw - 150) / 5;
    cells.forEach((c, i) => {
      const x = x0 + cw * (i + 0.5);
      ctx.fillStyle = '#cfeadb';
      ctx.font = `bold ${String(c[0]).length > 5 ? 21 : 25}px "SF Mono", Menlo, monospace`;
      ctx.fillText(String(c[0]), x, sy + sh / 2 - 12);
      ctx.fillStyle = 'rgba(180,210,230,0.65)';
      ctx.font = '11px monospace';
      ctx.fillText(c[1], x, sy + sh / 2 + 18);
    });
    // status line (throttle, AB, gear, brakes, AP, time) above the strip
    const tags = [`THR ${Math.round((s.throttle || 0) * 100)}%`];
    if ((s.ab || 0) > 0.5) tags.push('AB');
    if (hc.gear) tags.push(s.gearDown ? 'GEAR DN' : 'GEAR UP');
    else if (s.label) tags.push(s.label);
    if (s.trim != null) tags.push(trimText(s));
    if (s.wing) {
      if (s.wing.brakeL > 0.02 || s.wing.brakeR > 0.02) tags.push(`BRK ${Math.round(s.wing.brakeL * 100)}/${Math.round(s.wing.brakeR * 100)}`);
      if (s.wing.bar > 0.02) tags.push(`BAR ${Math.round(s.wing.bar * 100)}%`);
    }
    if (s.airbrake) tags.push('SPD BRK'); else if (s.brakeOn && s.onGround) tags.push('BRAKES');
    if (s.autopilot) tags.push(hc.apLabel ? hc.apLabel.split(' ')[0] : 'AP');
    else if (s.assist) tags.push('ASSIST');
    if (s.timeScale > 1) tags.push(`TIME x${s.timeScale}`);
    ctx.font = 'bold 12px "SF Mono", Menlo, monospace';
    ctx.fillStyle = 'rgba(200,235,215,0.85)';
    ctx.textAlign = 'left';
    ctx.fillText(tags.join('  ·  '), sx + 14, sy - 12);
    ctx.textAlign = 'center';
    let wy = sy - 40;
    const warn = warningText(s);
    if (warn && blink) {
      ctx.fillStyle = '#ff5252';
      ctx.font = 'bold 34px monospace';
      ctx.fillText(warn, w / 2, wy);
      wy -= 40;
    }
    if (s.pullUp && blink) {
      ctx.fillStyle = '#ff5252';
      ctx.font = 'bold 30px monospace';
      ctx.fillText('PULL UP', w / 2, wy);
      wy -= 36;
    }
    if (s.flash) {
      ctx.fillStyle = 'rgba(200,255,215,0.95)';
      ctx.font = 'bold 18px "SF Mono", Menlo, monospace';
      ctx.fillText(s.flash, w / 2, wy);
      wy -= 30;
    }
    if (s.hint) {
      ctx.fillStyle = 'rgba(220,240,250,0.85)';
      ctx.font = '14px monospace';
      ctx.fillText(s.hint, w / 2, wy);
    }
  }
}

// ---------- cockpit gauge panel texture ----------
// Gauge ranges. Default = jet; the ultralight passes {asiMax: 80, altMax: 3000, vsiMax: 1000, top: 'rpm'}.
const GAUGE_JET = { asiMax: 400, asiStep: 50, asiRed: 280, altMax: 20000, altStep: 5000, vsiMax: 2000, top: 'mach' };

export class GaugePanel {
  constructor(canvas, cfg) {
    this.cfg = { ...GAUGE_JET, ...(cfg || {}) };
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = canvas.width;
    this.H = canvas.height;
    // period cockpits: cfg.steam = { asi: {...}, vsiMax, cols, rows, order, engine: {...} } paints steam gauges
    this.eng = cfg && cfg.steam && cfg.steam.engine ? new EngineSim(1, cfg.steam.engine) : null;
  }

  // engine dial behaviour: stepped every frame (cockpit or not) so the needles do not start from zero when you look in
  tick(s, dt) { if (this.eng) this.eng.step(s.throttle || 0, dt, (s.speedKt || 0) / 1.94384, !!s.dead); }

  _gaugeFrame(i, label) {
    const ctx = this.ctx;
    const cx = (i + 0.5) * (this.W / 5);
    const cy = this.H * 0.46;
    const R = Math.min(this.W / 5, this.H) * 0.40;
    ctx.fillStyle = '#141821';
    ctx.beginPath();
    ctx.arc(cx, cy, R + 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a4250';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#9aa7b8';
    ctx.font = 'bold 17px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, this.H - 26);
    return { cx, cy, R };
  }

  _needle(cx, cy, R, frac, color = '#f3f5f8') {
    const ctx = this.ctx;
    const a = (frac * 270 - 135) * Math.PI / 180;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.sin(a) * R * 0.12, cy + Math.cos(a) * R * 0.12);
    ctx.lineTo(cx + Math.sin(a) * R * 0.78, cy - Math.cos(a) * R * 0.78);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  update(s) {
    const ctx = this.ctx;
    if (this.cfg.steam) {
      const S = this.cfg.steam;
      const e = this.eng;
      sixPack(ctx, this.W, this.H, { ...s, eng: e ? { rpm: e.rpm, cht: e.cht, map: e.map, oilP: e.oilP } : null }, S, S.cols, S.rows, S.order);
      return;
    }
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.fillStyle = '#0d1016';
    ctx.fillRect(0, 0, this.W, this.H);

    const G = this.cfg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (G.top === 'rpm') {
      // light aircraft: engine rpm + throttle across the top of the panel
      ctx.font = 'bold 20px monospace';
      ctx.fillStyle = '#cfd8e3';
      ctx.fillText(`RPM ${Math.round((1900 + 4600 * (s.throttle || 0)) / 50) * 50}`, 16, 24);
      ctx.fillText(`THR ${Math.round((s.throttle || 0) * 100)}%`, this.W - 150, 24);
    } else {
      // digital MACH readout + AB lamp across the top of the panel
      ctx.font = 'bold 20px monospace';
      ctx.fillStyle = (s.mach || 0) > 0.85 ? '#ffd24a' : '#cfd8e3';
      ctx.fillText(`MACH ${Math.max(0, s.mach || 0).toFixed(2)}`, 16, 24);
      const abOn = (s.ab || 0) > 0.5;
      ctx.font = 'bold 18px monospace';
      ctx.fillStyle = abOn ? '#ff781e' : '#4a4438';
      if (abOn) { ctx.shadowColor = 'rgba(255,120,30,0.9)'; ctx.shadowBlur = 10; }
      ctx.fillText(abOn ? 'AB ●' : 'AB', this.W - 78, 24);
      ctx.shadowBlur = 0;
    }

    // 1 — airspeed 0..asiMax kt
    {
      const { cx, cy, R } = this._gaugeFrame(0, 'AIRSPEED KT');
      for (let v = 0; v <= G.asiMax; v += G.asiStep) {
        const frac = v / G.asiMax;
        const a = (frac * 270 - 135) * Math.PI / 180;
        ctx.strokeStyle = v >= G.asiRed ? '#e74c3c' : '#cfd8e3';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * R * 0.8, cy - Math.cos(a) * R * 0.8);
        ctx.lineTo(cx + Math.sin(a) * R * 0.92, cy - Math.cos(a) * R * 0.92);
        ctx.stroke();
        ctx.fillStyle = v >= G.asiRed ? '#e74c3c' : '#cfd8e3';
        ctx.font = '13px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(v), cx + Math.sin(a) * R * 0.62, cy - Math.cos(a) * R * 0.62);
      }
      this._needle(cx, cy, R, Math.min(1, Math.max(0, s.speedKt / G.asiMax)));
    }
    // 2 — attitude
    {
      const { cx, cy, R } = this._gaugeFrame(1, 'ATTITUDE');
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();
      const k = R / 40;
      const hy = s.pitchDeg * k;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(s.rollDeg * Math.PI / 180);
      ctx.fillStyle = '#2b78c2';
      ctx.fillRect(-R, -R, R * 2, R + hy);
      ctx.fillStyle = '#96683a';
      ctx.fillRect(-R, hy, R * 2, R);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-R, hy); ctx.lineTo(R, hy);
      ctx.stroke();
      ctx.restore();
      ctx.restore();
      // fixed wings
      ctx.strokeStyle = '#ffd24a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.5, cy); ctx.lineTo(cx - R * 0.15, cy);
      ctx.moveTo(cx + R * 0.15, cy); ctx.lineTo(cx + R * 0.5, cy);
      ctx.stroke();
      ctx.fillStyle = '#ffd24a';
      ctx.fillRect(cx - 3, cy - 3, 6, 6);
    }
    // 3 — altitude 0..altMax ft (labels in thousands)
    {
      const { cx, cy, R } = this._gaugeFrame(2, 'ALTITUDE FT');
      const nA = Math.round(G.altMax / G.altStep);
      for (let i = 0; i <= nA; i++) {
        const v = i * G.altStep / 1000;
        const frac = i / nA;
        const a = (frac * 270 - 135) * Math.PI / 180;
        ctx.strokeStyle = '#cfd8e3';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * R * 0.8, cy - Math.cos(a) * R * 0.8);
        ctx.lineTo(cx + Math.sin(a) * R * 0.92, cy - Math.cos(a) * R * 0.92);
        ctx.stroke();
        ctx.fillStyle = '#cfd8e3';
        ctx.font = '13px monospace';
        ctx.fillText(v === 0 ? '0' : `${v}`, cx + Math.sin(a) * R * 0.62, cy - Math.cos(a) * R * 0.62);
      }
      const alt = Math.min(G.altMax, Math.max(0, s.altFt));
      this._needle(cx, cy, R, alt / G.altMax);
    }
    // 4 — heading (rotating card)
    {
      const { cx, cy, R } = this._gaugeFrame(3, 'HEADING');
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(cx, cy);
      ctx.rotate(-s.heading * Math.PI / 180);
      ctx.strokeStyle = '#cfd8e3';
      ctx.fillStyle = '#cfd8e3';
      for (let d = 0; d < 360; d += 10) {
        const a = d * Math.PI / 180;
        const long = d % 30 === 0;
        ctx.lineWidth = long ? 2.5 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.sin(a) * R * (long ? 0.78 : 0.86), -Math.cos(a) * R * (long ? 0.78 : 0.86));
        ctx.lineTo(Math.sin(a) * R * 0.94, -Math.cos(a) * R * 0.94);
        ctx.stroke();
      }
      // compass card: cardinal letters + 30° numerals (3 = 030, 12 = 120, ...)
      const card = { 0: 'N', 30: '3', 60: '6', 90: 'E', 120: '12', 150: '15', 180: 'S', 210: '21', 240: '24', 270: 'W', 300: '30', 330: '33' };
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      for (const d of [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]) {
        const a = d * Math.PI / 180;
        ctx.fillStyle = d % 90 === 0 ? '#ffd24a' : '#cfd8e3';
        ctx.fillText(card[d], Math.sin(a) * R * 0.58, -Math.cos(a) * R * 0.58);
      }
      ctx.restore();
      // lubber line
      ctx.fillStyle = '#ffd24a';
      ctx.beginPath();
      ctx.moveTo(cx, cy - R + 2);
      ctx.lineTo(cx - 6, cy - R - 8);
      ctx.lineTo(cx + 6, cy - R - 8);
      ctx.closePath();
      ctx.fill();
    }
    // 5 — VSI -vsiMax..+vsiMax fpm (labels in hundreds below 1000, thousands above)
    {
      const { cx, cy, R } = this._gaugeFrame(4, 'V/S FPM');
      const vm = G.vsiMax, unit = vm > 1000 ? 1000 : 500;
      for (let v = -vm / unit; v <= vm / unit; v += 1) {
        const frac = (v * unit + vm) / (2 * vm);
        const a = (frac * 270 - 135) * Math.PI / 180;
        ctx.strokeStyle = '#cfd8e3';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * R * 0.8, cy - Math.cos(a) * R * 0.8);
        ctx.lineTo(cx + Math.sin(a) * R * 0.92, cy - Math.cos(a) * R * 0.92);
        ctx.stroke();
        ctx.fillStyle = '#cfd8e3';
        ctx.font = '12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(v === 0 ? '0' : String(unit === 1000 ? Math.abs(v) : Math.abs(v * unit / 100)), cx + Math.sin(a) * R * 0.62, cy - Math.cos(a) * R * 0.62);
      }
      const vsi = Math.min(vm, Math.max(-vm, s.vsiFpm));
      this._needle(cx, cy, R, (vsi + vm) / (2 * vm), '#7ee2a8');
    }
  }
}
