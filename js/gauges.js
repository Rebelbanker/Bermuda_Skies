// Cartoon STEAM GAUGES painted on a canvas: round dials with a chrome bezel, cream numerals on a black face, coloured
// arcs and glass glare. Used by the period cockpits (Goose, Clipper, ultralight) and the paraglider's chest vario.
//
// Angles are in degrees CLOCKWISE FROM 12 O'CLOCK. Every painter takes a context and a centre / radius, so the same
// dial works at any size (a Clipper tach is R 90 px, an ultralight CHT R 60 px).

const D2R = Math.PI / 180;
const CREAM = '#f1e9d0', CREAM_DIM = '#b9b199', INK = '#0f1115', RED = '#e0432f', GREEN = '#3fae5a', YELLOW = '#f0c33c', ORANGE = '#ff8a2a';
const SANS = 'system-ui, "Helvetica Neue", Arial, sans-serif';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const pt = (cx, cy, r, aDeg) => [cx + Math.sin(aDeg * D2R) * r, cy - Math.cos(aDeg * D2R) * r];

function circle(ctx, cx, cy, r) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); }

// chrome ring + black face + four mounting screws on the panel behind
function bezel(ctx, cx, cy, R) {
  const g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  g.addColorStop(0, '#f6f8fa'); g.addColorStop(0.45, '#8f97a2'); g.addColorStop(1, '#cfd5dc');
  ctx.fillStyle = g; circle(ctx, cx, cy, R * 1.1);
  ctx.fillStyle = '#2a2e35'; circle(ctx, cx, cy, R * 1.0);
  ctx.fillStyle = INK; circle(ctx, cx, cy, R * 0.97);
  ctx.fillStyle = '#7a828d';
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) circle(ctx, cx + sx * R * 1.2, cy + sy * R * 1.2, Math.max(1.5, R * 0.05));
}

// a diagonal sheen over the glass, last
function glare(ctx, cx, cy, R) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.97, 0, Math.PI * 2); ctx.clip();
  const g = ctx.createLinearGradient(cx - R, cy - R, cx + R * 0.2, cy + R * 0.4);
  g.addColorStop(0, 'rgba(255,255,255,0.20)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(cx - R * 0.25, cy - R * 0.4, R * 0.9, R * 0.5, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function text(ctx, str, x, y, size, color = CREAM, weight = 'bold') {
  ctx.font = `${weight} ${Math.max(7, Math.round(size))}px ${SANS}`;
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function needle(ctx, cx, cy, R, aDeg, { len = 0.82, tail = 0.16, w = 0.07, color = CREAM } = {}) {
  const a = aDeg * D2R, sx = Math.sin(a), sy = -Math.cos(a), px = -sy, py = sx;     // forward and sideways unit vectors
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx + sx * R * len, cy + sy * R * len);
  ctx.lineTo(cx + px * R * w - sx * R * tail, cy + py * R * w - sy * R * tail);
  ctx.lineTo(cx - px * R * w - sx * R * tail, cy - py * R * w - sy * R * tail);
  ctx.closePath(); ctx.fill();
}
function hub(ctx, cx, cy, R) {
  ctx.fillStyle = '#23272e'; circle(ctx, cx, cy, R * 0.1);
  ctx.strokeStyle = CREAM_DIM; ctx.lineWidth = Math.max(1, R * 0.02);
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.1, 0, Math.PI * 2); ctx.stroke();
}

// a generic sweep dial. o: { min, max, a0, a1, major, minor, lab (label step in value units), div (label divisor),
//   arcs: [{ from, to, color }], title, unit, value, color }
export function dial(ctx, cx, cy, R, o) {
  const { min, max, a0 = -135, a1 = 135, major, minor, div = 1, arcs = [] } = o;
  const end = max + (o.wrap ? -1e-3 : 1e-6);                       // a full-circle dial: its last mark is its first
  const lab = o.lab ?? major;
  const ang = (v) => a0 + clamp((v - min) / (max - min), 0, 1) * (a1 - a0);
  bezel(ctx, cx, cy, R);
  for (const arc of arcs) {                                          // coloured range arcs hugging the scale
    ctx.strokeStyle = arc.color; ctx.lineWidth = R * 0.075; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.875, (ang(arc.from) - 90) * D2R, (ang(arc.to) - 90) * D2R); ctx.stroke();
  }
  if (minor) {
    ctx.strokeStyle = CREAM; ctx.lineWidth = Math.max(1, R * 0.022);
    for (let v = min; v <= end; v += minor) {
      const [x0, y0] = pt(cx, cy, R * 0.80, ang(v)), [x1, y1] = pt(cx, cy, R * 0.9, ang(v));
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
  }
  ctx.strokeStyle = CREAM; ctx.lineWidth = Math.max(1.5, R * 0.04);
  for (let v = min; v <= end; v += major) {
    const [x0, y0] = pt(cx, cy, R * 0.74, ang(v)), [x1, y1] = pt(cx, cy, R * 0.9, ang(v));
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  for (let v = min; v <= end; v += lab) {
    const [x, y] = pt(cx, cy, R * 0.58, ang(v));
    text(ctx, String(Math.round(v / div * 10) / 10), x, y, R * 0.21);
  }
  if (o.title) text(ctx, o.title, cx, cy + R * (o.ty ?? 0.62), R * 0.13, CREAM_DIM);      // in the gap at the bottom of the sweep
  if (o.unit) text(ctx, o.unit, cx, cy + R * (o.uy ?? 0.78), R * 0.1, CREAM_DIM, 'normal');
  if (o.value !== undefined) needle(ctx, cx, cy, R, ang(o.value), { color: o.color || CREAM });
  hub(ctx, cx, cy, R);
  glare(ctx, cx, cy, R);
}

// ---------------------------------------------------------------------------------------------------------------
// the flight instruments. s: { speedKt, altFt, heading, pitchDeg, rollDeg, vsiFpm, turn (rad/s, + = left), slip (-1..1) }
export function airspeed(ctx, cx, cy, R, s, c) {
  const arcs = [];
  if (c.vs0) arcs.push({ from: c.vs0, to: c.vfe, color: '#f4f4f0' });                 // white arc: the flap range
  if (c.vs1) arcs.push({ from: c.vs1, to: c.vno, color: GREEN });
  if (c.vno) arcs.push({ from: c.vno, to: c.vne, color: YELLOW });
  dial(ctx, cx, cy, R, { min: 0, max: c.max, major: c.step, minor: c.step / 2, lab: c.step * 2, a0: -140, a1: 140, arcs, title: 'AIR SPEED', unit: 'KNOTS', value: clamp(s.speedKt, 0, c.max) });
  const [x, y] = pt(cx, cy, R * 0.9, -140 + (c.vne / c.max) * 280);                    // red line at Vne
  ctx.fillStyle = RED; circle(ctx, x, y, R * 0.045);
  glare(ctx, cx, cy, R);
}

export function altimeter(ctx, cx, cy, R, s) {
  const alt = Math.max(0, s.altFt);
  dial(ctx, cx, cy, R, { min: 0, max: 10, a0: 0, a1: 360, major: 1, minor: 0.2, lab: 1, wrap: true, title: 'ALT', ty: -0.32, unit: 'FEET', uy: -0.2 });
  needle(ctx, cx, cy, R, (alt % 10000) / 10000 * 360, { len: 0.5, tail: 0.12, w: 0.1, color: CREAM });    // 1000s: short and fat
  needle(ctx, cx, cy, R, (alt % 1000) / 1000 * 360, { len: 0.84, tail: 0.18, w: 0.045, color: '#ffffff' }); // 100s: long and thin
  hub(ctx, cx, cy, R);
  glare(ctx, cx, cy, R);
}

export function attitude(ctx, cx, cy, R, s) {
  bezel(ctx, cx, cy, R);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.93, 0, Math.PI * 2); ctx.clip();
  const k = R / 38, hy = clamp(s.pitchDeg, -60, 60) * k;
  ctx.translate(cx, cy);
  ctx.rotate((s.rollDeg || 0) * D2R);
  ctx.fillStyle = '#3d8fda'; ctx.fillRect(-R * 2, -R * 3, R * 4, R * 3 + hy);
  ctx.fillStyle = '#8c5a2c'; ctx.fillRect(-R * 2, hy, R * 4, R * 3);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1.5, R * 0.035);
  ctx.beginPath(); ctx.moveTo(-R * 2, hy); ctx.lineTo(R * 2, hy); ctx.stroke();
  ctx.lineWidth = Math.max(1, R * 0.025);
  for (const p of [-20, -10, 10, 20]) {                                   // pitch ladder every 10 degrees
    const y = hy - p * k, half = R * (Math.abs(p) === 10 ? 0.22 : 0.34);
    ctx.beginPath(); ctx.moveTo(-half, y); ctx.lineTo(half, y); ctx.stroke();
  }
  ctx.lineWidth = Math.max(1.5, R * 0.03);
  for (const a of [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]) {       // bank scale rolls with the sky
    const [x0, y0] = pt(0, 0, R * 0.82, a), [x1, y1] = pt(0, 0, R * (Math.abs(a) % 30 === 0 ? 0.93 : 0.88), a);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = ORANGE;                                                  // fixed bank pointer and little aeroplane
  ctx.beginPath(); ctx.moveTo(cx, cy - R * 0.82); ctx.lineTo(cx - R * 0.07, cy - R * 0.93); ctx.lineTo(cx + R * 0.07, cy - R * 0.93); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = ORANGE; ctx.lineWidth = Math.max(2, R * 0.06); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - R * 0.55, cy); ctx.lineTo(cx - R * 0.2, cy); ctx.lineTo(cx - R * 0.2, cy + R * 0.08);
  ctx.moveTo(cx + R * 0.55, cy); ctx.lineTo(cx + R * 0.2, cy); ctx.lineTo(cx + R * 0.2, cy + R * 0.08); ctx.stroke();
  ctx.fillStyle = ORANGE; circle(ctx, cx, cy, R * 0.05);
  glare(ctx, cx, cy, R);
}

export function headingCard(ctx, cx, cy, R, s) {
  bezel(ctx, cx, cy, R);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.97, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-(s.heading || 0) * D2R);
  ctx.strokeStyle = CREAM;
  for (let d = 0; d < 360; d += 5) {
    const long = d % 30 === 0, mid = d % 10 === 0;
    ctx.lineWidth = long ? R * 0.04 : R * 0.02;
    const [x0, y0] = pt(0, 0, R * (long ? 0.76 : mid ? 0.82 : 0.86), d), [x1, y1] = pt(0, 0, R * 0.92, d);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  const card = { 0: 'N', 30: '3', 60: '6', 90: 'E', 120: '12', 150: '15', 180: 'S', 210: '21', 240: '24', 270: 'W', 300: '30', 330: '33' };
  for (const d of Object.keys(card)) {
    const [x, y] = pt(0, 0, R * 0.58, +d);
    ctx.save(); ctx.translate(x, y); ctx.rotate(+d * D2R);
    text(ctx, card[d], 0, 0, R * (d % 90 === 0 ? 0.26 : 0.2), d % 90 === 0 ? YELLOW : CREAM);
    ctx.restore();
  }
  ctx.restore();
  ctx.fillStyle = ORANGE;                                                  // lubber line
  ctx.beginPath(); ctx.moveTo(cx, cy - R * 0.74); ctx.lineTo(cx - R * 0.07, cy - R * 0.9); ctx.lineTo(cx + R * 0.07, cy - R * 0.9); ctx.closePath(); ctx.fill();
  ctx.fillStyle = CREAM;                                                   // fixed little aeroplane
  ctx.beginPath(); ctx.moveTo(cx, cy - R * 0.2); ctx.lineTo(cx + R * 0.05, cy + R * 0.02); ctx.lineTo(cx + R * 0.22, cy + R * 0.1); ctx.lineTo(cx + R * 0.22, cy + R * 0.16);
  ctx.lineTo(cx + R * 0.04, cy + R * 0.11); ctx.lineTo(cx + R * 0.03, cy + R * 0.22); ctx.lineTo(cx + R * 0.1, cy + R * 0.27); ctx.lineTo(cx + R * 0.1, cy + R * 0.3);
  ctx.lineTo(cx, cy + R * 0.28); ctx.lineTo(cx - R * 0.1, cy + R * 0.3); ctx.lineTo(cx - R * 0.1, cy + R * 0.27); ctx.lineTo(cx - R * 0.03, cy + R * 0.22);
  ctx.lineTo(cx - R * 0.04, cy + R * 0.11); ctx.lineTo(cx - R * 0.22, cy + R * 0.16); ctx.lineTo(cx - R * 0.22, cy + R * 0.1); ctx.lineTo(cx - R * 0.05, cy + R * 0.02);
  ctx.closePath(); ctx.fill();
  glare(ctx, cx, cy, R);
}

export function verticalSpeed(ctx, cx, cy, R, s, vmax = 2000) {
  bezel(ctx, cx, cy, R);
  const a = (v) => -90 + clamp(v / vmax, -1, 1) * 165;                      // 0 at 9 o'clock, climb sweeps up over the top
  const unit = vmax <= 1000 ? 500 : 1000, step = unit / 2;
  for (let v = -vmax; v <= vmax + 1e-6; v += step) {
    const big = Math.abs(v) % unit === 0;
    ctx.strokeStyle = CREAM; ctx.lineWidth = big ? R * 0.04 : R * 0.02;
    const [x0, y0] = pt(cx, cy, R * (big ? 0.74 : 0.8), a(v)), [x1, y1] = pt(cx, cy, R * 0.9, a(v));
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    if (big) { const [x, y] = pt(cx, cy, R * 0.58, a(v)); text(ctx, String(Math.abs(v) / (vmax <= 1000 ? 100 : 1000)), x, y, R * 0.2); }
  }
  text(ctx, 'VERT SPEED', cx, cy - R * 0.3, R * 0.11, CREAM_DIM);
  text(ctx, vmax <= 1000 ? 'x100 FPM' : 'x1000 FPM', cx, cy + R * 0.3, R * 0.1, CREAM_DIM, 'normal');
  text(ctx, 'UP', cx - R * 0.45, cy - R * 0.62, R * 0.12, CREAM_DIM); text(ctx, 'DN', cx - R * 0.45, cy + R * 0.66, R * 0.12, CREAM_DIM);
  needle(ctx, cx, cy, R, a(clamp(s.vsiFpm || 0, -vmax, vmax)), { color: '#ffffff' });
  hub(ctx, cx, cy, R);
  glare(ctx, cx, cy, R);
}

export function turnCoordinator(ctx, cx, cy, R, s) {
  bezel(ctx, cx, cy, R);
  const rate = clamp((s.turn || 0) / 0.0524, -1.6, 1.6);                    // 1 = a standard-rate turn (3 deg/s); + = left
  const roll = -rate * 20 * D2R;                                            // the little aeroplane banks with the turn
  text(ctx, 'L', cx - R * 0.72, cy - R * 0.05, R * 0.16); text(ctx, 'R', cx + R * 0.72, cy - R * 0.05, R * 0.16);
  ctx.strokeStyle = CREAM; ctx.lineWidth = R * 0.035;
  for (const sd of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(cx + sd * R * 0.62, cy + R * 0.0); ctx.lineTo(cx + sd * R * 0.84, cy + R * 0.0); ctx.stroke();           // level marks
    ctx.beginPath(); ctx.moveTo(cx + sd * R * 0.6, cy - R * 0.2); ctx.lineTo(cx + sd * R * 0.8, cy - R * 0.27); ctx.stroke();            // standard-rate marks
  }
  ctx.save(); ctx.translate(cx, cy - R * 0.02); ctx.rotate(roll);
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(0, -R * 0.12); ctx.lineTo(R * 0.05, -R * 0.04); ctx.lineTo(R * 0.55, R * 0.0); ctx.lineTo(R * 0.55, R * 0.07); ctx.lineTo(R * 0.06, R * 0.06);
  ctx.lineTo(R * 0.05, R * 0.22); ctx.lineTo(R * 0.2, R * 0.28); ctx.lineTo(R * 0.2, R * 0.33); ctx.lineTo(-R * 0.2, R * 0.33); ctx.lineTo(-R * 0.2, R * 0.28);
  ctx.lineTo(-R * 0.05, R * 0.22); ctx.lineTo(-R * 0.06, R * 0.06); ctx.lineTo(-R * 0.55, R * 0.07); ctx.lineTo(-R * 0.55, R * 0.0); ctx.lineTo(-R * 0.05, -R * 0.04);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // the ball in its curved glass tube
  ctx.fillStyle = '#2a3038'; ctx.beginPath(); ctx.roundRect(cx - R * 0.42, cy + R * 0.5, R * 0.84, R * 0.2, R * 0.1); ctx.fill();
  ctx.fillStyle = '#f2f2f2'; circle(ctx, cx + clamp(s.slip || 0, -1, 1) * R * 0.27, cy + R * 0.6, R * 0.085);
  ctx.strokeStyle = CREAM_DIM; ctx.lineWidth = R * 0.02;
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + sd * R * 0.13, cy + R * 0.5); ctx.lineTo(cx + sd * R * 0.13, cy + R * 0.7); ctx.stroke(); }
  text(ctx, 'TURN & SLIP', cx, cy - R * 0.5, R * 0.11, CREAM_DIM);
  glare(ctx, cx, cy, R);
}

// ---------------------------------------------------------------------------------------------------------------
// engine instruments (per-engine values in `e`: rpm, map inHg, cht degC, oilP psi)
export function tach(ctx, cx, cy, R, rpm, c, label) {
  dial(ctx, cx, cy, R, {
    min: 0, max: c.max, major: c.step, minor: c.step / 2, div: 100, a0: -135, a1: 135,
    arcs: [{ from: c.green0, to: c.green1, color: GREEN }, { from: c.green1, to: c.red, color: YELLOW }, { from: c.red, to: c.max, color: RED }],
    title: 'RPM', unit: label ? `x100 · ${label}` : 'x100', value: clamp(rpm, 0, c.max),
  });
}
export function manifold(ctx, cx, cy, R, map, c, label) {
  dial(ctx, cx, cy, R, {
    min: 10, max: c.max, major: 10, minor: 5, a0: -135, a1: 135,
    arcs: [{ from: c.green0, to: c.green1, color: GREEN }, { from: c.green1, to: c.max, color: RED }],
    title: 'MAN PRESS', unit: label ? `IN HG · ${label}` : 'IN HG', value: clamp(map, 10, c.max),
  });
}
export function cylinderTemp(ctx, cx, cy, R, cht, c, label) {
  dial(ctx, cx, cy, R, {
    min: 0, max: 300, major: 100, minor: 50, a0: -135, a1: 135,
    arcs: [{ from: 100, to: c.green1 || 232, color: GREEN }, { from: c.green1 || 232, to: 260, color: YELLOW }, { from: 260, to: 300, color: RED }],
    title: 'CYL TEMP', unit: label ? `DEG C · ${label}` : 'DEG C', value: clamp(cht, 0, 300),
  });
}
export function oilPressure(ctx, cx, cy, R, p, label) {
  dial(ctx, cx, cy, R, {
    min: 0, max: 150, major: 50, minor: 25, a0: -135, a1: 135,
    arcs: [{ from: 0, to: 30, color: RED }, { from: 60, to: 100, color: GREEN }, { from: 120, to: 150, color: RED }],
    title: 'OIL PRESS', unit: label ? `PSI · ${label}` : 'PSI', value: clamp(p, 0, 150),
  });
}

// ---------------------------------------------------------------------------------------------------------------
// panel backgrounds and layouts
function panelBg(ctx, W, H, tone = '#2e343b') {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, tone); g.addColorStop(1, '#22272d');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;                 // faint brushed-paint streaks
  for (let y = 4; y < H; y += 7) { ctx.beginPath(); ctx.moveTo(0, y + (y % 5)); ctx.lineTo(W, y + (y % 5)); ctx.stroke(); }
}
const cellOf = (W, H, cols, rows, i) => {
  const cw = W / cols, ch = H / rows, c = i % cols, r = Math.floor(i / cols);
  return { cx: (c + 0.5) * cw, cy: (r + 0.5) * ch, R: Math.min(cw, ch) * 0.39 };
};

// the six-pack: cols x rows cells, filled in this order
const SIX = ['asi', 'adi', 'alt', 'tc', 'dg', 'vsi'];
export function sixPack(ctx, W, H, s, cfg, cols = 3, rows = 2, order = SIX) {
  panelBg(ctx, W, H);
  order.forEach((kind, i) => {
    if (i >= cols * rows) return;
    const { cx, cy, R } = cellOf(W, H, cols, rows, i);
    if (kind === 'asi') airspeed(ctx, cx, cy, R, s, cfg.asi);
    else if (kind === 'adi') attitude(ctx, cx, cy, R, s);
    else if (kind === 'alt') altimeter(ctx, cx, cy, R, s);
    else if (kind === 'tc') turnCoordinator(ctx, cx, cy, R, s);
    else if (kind === 'dg') headingCard(ctx, cx, cy, R, s);
    else if (kind === 'vsi') verticalSpeed(ctx, cx, cy, R, s, cfg.vsiMax || 2000);
    else if (s.eng && kind === 'tach') tach(ctx, cx, cy, R, s.eng.rpm[0], cfg.tach);                   // a single engine's dials
    else if (s.eng && kind === 'cht') cylinderTemp(ctx, cx, cy, R, s.eng.cht[0], cfg.cht || {});
    else if (s.eng && kind === 'map') manifold(ctx, cx, cy, R, s.eng.map[0], cfg.map);
    else if (kind === 'blank') { ctx.fillStyle = '#1e2227'; circle(ctx, cx, cy, R * 0.95); }
  });
}

// engine bank: one column per engine (rows: tach, manifold pressure, cylinder temperature [, oil pressure]);
// `footer` leaves a strip at the bottom for lamps (the Goose's wheels indicator)
export function engineBank(ctx, W, H, eng, cfg, { footer = 0, rows = 3 } = {}) {
  panelBg(ctx, W, H, '#2a3036');
  const n = eng.rpm.length, bodyH = H * (1 - footer);
  for (let e = 0; e < n; e++) {
    const label = String(e + 1);
    for (let r = 0; r < rows; r++) {
      const cw = W / n, ch = bodyH / rows;
      const cx = (e + 0.5) * cw, cy = (r + 0.5) * ch, R = Math.min(cw, ch) * 0.39;
      if (r === 0) tach(ctx, cx, cy, R, eng.rpm[e], cfg.tach, label);
      else if (r === 1) manifold(ctx, cx, cy, R, eng.map[e], cfg.map, label);
      else if (r === 2) cylinderTemp(ctx, cx, cy, R, eng.cht[e], cfg.cht || {}, label);
      else oilPressure(ctx, cx, cy, R, eng.oilP[e], label);
    }
  }
}

// a lamp with a caption
export function lamp(ctx, x, y, r, on, color, caption) {
  ctx.fillStyle = on ? color : '#33383f'; circle(ctx, x, y, r);
  if (on) { ctx.fillStyle = 'rgba(255,255,255,0.45)'; circle(ctx, x - r * 0.3, y - r * 0.3, r * 0.35); }
  ctx.strokeStyle = '#9aa2ac'; ctx.lineWidth = Math.max(1, r * 0.18); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  if (caption) text(ctx, caption, x, y + r * 1.9, r * 0.9, CREAM_DIM);
}

// ---------------------------------------------------------------------------------------------------------------
// engine behaviour for the dials (visual only): revs follow the throttle with a lag, temperatures creep up and cool in the
// airstream. The aeroplane itself is driven by the flight model, not by these.
export class EngineSim {
  constructor(n, { idle = 650, max = 2300, mapIdle = 13, mapMax = 36, chtCold = 40, chtHot = 215 } = {}) {
    this.n = n; this.p = { idle, max, mapIdle, mapMax, chtCold, chtHot };
    this.rpm = new Array(n).fill(0); this.map = new Array(n).fill(30); this.cht = new Array(n).fill(chtCold); this.oilP = new Array(n).fill(0);
    this.t = 0;
  }
  step(thr, dt, speedMs, dead) {
    this.t += dt;
    const P = this.p, k = (tau) => 1 - Math.exp(-dt / tau);
    for (let i = 0; i < this.n; i++) {
      const wob = Math.sin(this.t * (1.7 + i * 0.43) + i * 2.1) * 9 * (dead ? 0 : 1);
      const rpmT = dead ? 0 : P.idle + (P.max - P.idle) * Math.pow(Math.max(0, thr), 0.85) + wob + (i - (this.n - 1) / 2) * 6;
      this.rpm[i] += (rpmT - this.rpm[i]) * k(dead ? 2.5 : 0.9);
      const mapT = dead ? 29.9 : P.mapIdle + (P.mapMax - P.mapIdle) * thr + Math.sin(this.t * 2.3 + i) * 0.25;
      this.map[i] += (mapT - this.map[i]) * k(0.5);
      const chtT = dead ? P.chtCold : P.chtCold + (P.chtHot - P.chtCold) * (0.35 + 0.65 * thr) - Math.min(30, speedMs * 0.25);
      this.cht[i] += (chtT - this.cht[i]) * k(dead ? 60 : 25);
      const oilT = dead ? 0 : 55 + 40 * (this.rpm[i] / P.max);
      this.oilP[i] += (oilT - this.oilP[i]) * k(0.8);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the paraglider's chest vario / GPS: an LCD-style brick. s: { speedKt, altFt, vsiFpm, throttle }
export function varioBrick(ctx, W, H, s) {
  ctx.fillStyle = '#1b1f24'; ctx.fillRect(0, 0, W, H);
  const m = Math.round(H * 0.07);
  ctx.fillStyle = '#c3d6a6'; ctx.beginPath(); ctx.roundRect(m, m, W - 2 * m, H - 2 * m, m); ctx.fill();   // the LCD glass
  ctx.fillStyle = '#1d2a14';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const rowH = (H - 2 * m) / 3;
  const rows = [['ALT', String(Math.round(s.altFt)), 'ft'], ['SPD', String(Math.round(s.speedKt)), 'kt'], ['VS', (s.vsiFpm >= 0 ? '+' : '') + String(Math.round(s.vsiFpm / 10) * 10), 'fpm']];
  rows.forEach(([lab, val, unit], i) => {
    const y = m + rowH * (i + 0.5);
    ctx.font = `bold ${Math.round(rowH * 0.28)}px ${SANS}`; ctx.fillText(lab, m * 2, y - rowH * 0.2);
    ctx.font = `bold ${Math.round(rowH * 0.72)}px "SF Mono", Menlo, Consolas, monospace`; ctx.textAlign = 'right';
    ctx.fillText(val, W * 0.74, y + rowH * 0.02);
    ctx.font = `bold ${Math.round(rowH * 0.28)}px ${SANS}`; ctx.textAlign = 'left'; ctx.fillText(unit, W * 0.76, y + rowH * 0.1);
  });
  // vario bar: up on one side, down on the other
  const bx = W - m * 3.2, bw = m * 1.6, mid = H / 2, v = clamp((s.vsiFpm || 0) / 800, -1, 1);
  ctx.fillStyle = 'rgba(29,42,20,0.25)'; ctx.fillRect(bx, m * 1.6, bw, H - m * 3.2);
  ctx.fillStyle = v >= 0 ? '#1d6a2a' : '#8a2a1d';
  ctx.fillRect(bx, v >= 0 ? mid - v * (H / 2 - m * 1.6) : mid, bw, Math.abs(v) * (H / 2 - m * 1.6));
  ctx.fillStyle = '#1d2a14'; ctx.fillRect(bx - 2, mid - 1.5, bw + 4, 3);
}
