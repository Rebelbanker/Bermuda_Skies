// The live faces of the Blender-built cockpits (js/cabin.js). Each dial is { name, x, y, pw, ph } on the shared canvas; the printed
// part (scale, numbers, arcs) is painted once and kept, and a dial is repainted only when its reading has moved far enough to see.
//
// s: { speedKt, mach, altFt, heading, pitchDeg, rollDeg, vsiFpm, turn, slip, throttle, ab, gLoad, aoaDeg, fuelFrac, gear (0 down..1 up),
//      flap, airbrake, dead, t, eng: { rpm[], map[], cht[], oilP[] } , echoes (radar picture, optional) }
import * as G from './gauges.js';

const D2R = Math.PI / 180;
const WHITE = '#f3f0e2', DIM = '#a9ae9f', FACE = '#12161b', AMBER = '#ffae3d', RED = '#ea4a35', GREEN = '#48c26a', YEL = '#f2c230', ORANGE = '#ff8a2a';
const SKY = '#4f9fd8', EARTH = '#7a4f2b';
const SANS = '"Avenir Next Condensed", "Arial Narrow", system-ui, Arial, sans-serif';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pol = (r, a) => [Math.sin(a * D2R) * r, -Math.cos(a * D2R) * r];

function disc(c, r, col) { c.fillStyle = col; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); }
function txt(c, t, x, y, px, col = WHITE, w = 700) { c.font = `${w} ${px}px ${SANS}`; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x, y); }
function tick(c, R, a, r0, r1, w, col = WHITE) { const p = pol(R * r0, a), q = pol(R * r1, a); c.strokeStyle = col; c.lineWidth = R * w; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); }
function arc(c, R, a0, a1, r, w, col) { c.strokeStyle = col; c.lineWidth = R * w; c.lineCap = 'butt'; c.beginPath(); c.arc(0, 0, R * r, (a0 - 90) * D2R, (a1 - 90) * D2R); c.stroke(); }
function hand(c, R, a, len, w, col = WHITE, tail = 0.2) {
  c.save(); c.rotate(a * D2R); c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.moveTo(R * .03, -R * len + R * .03); c.lineTo(R * w + R * .03, R * tail); c.lineTo(-R * w + R * .03, R * tail); c.fill();
  c.fillStyle = col; c.beginPath(); c.moveTo(0, -R * len); c.lineTo(R * w, -R * len + R * .16); c.lineTo(R * w, R * tail); c.lineTo(-R * w, R * tail); c.lineTo(-R * w, -R * len + R * .16); c.fill(); c.restore();
}
function boss(c, R, r = .12) { disc(c, R * r, '#2b3138'); c.strokeStyle = '#5b646e'; c.lineWidth = R * .02; c.beginPath(); c.arc(0, 0, R * r, 0, 7); c.stroke(); }
function sheen(c, R) {                                      // one flat cartoon glint over the glass
  c.save(); c.beginPath(); c.arc(0, 0, R, 0, 7); c.clip(); c.fillStyle = 'rgba(255,255,255,.075)';
  c.beginPath(); c.moveTo(-R, -R * .15); c.lineTo(R * .35, -R); c.lineTo(-R, -R); c.fill(); c.beginPath(); c.moveTo(-R, R * .12); c.lineTo(R * .62, -R); c.lineTo(R * .47, -R); c.lineTo(-R, -R * .02); c.fill(); c.restore();
}

// a plain sweep dial: o = { min, max, a0, a1, major, minor, lab, div, arcs: [[from, to, colour]], title, red }
function scale(c, R, o) {
  const { min = 0, max, a0 = -140, a1 = 140, major, minor, lab = major, div = 1 } = o, A = (v) => a0 + (v - min) / (max - min) * (a1 - a0);
  disc(c, R, FACE);
  for (const [f, t, col] of o.arcs || []) arc(c, R, A(f), A(t), .90, .09, col);
  if (minor) for (let v = min; v <= max + 1e-6; v += minor) tick(c, R, A(v), .84, .95, .025);
  const end = max - (o.wrap ? major * .5 : 0) + 1e-6;
  for (let v = min; v <= end; v += major) tick(c, R, A(v), .77, .95, .05);
  const small = R < 40;
  for (let v = min; v <= end; v += lab) { const p = pol(R * (small ? .53 : .60), A(v)); txt(c, String(Math.round(v / div * 10) / 10), p[0], p[1], R * (o.fs || (small ? .34 : .26))); }
  if (o.title) txt(c, o.title, 0, R * (o.ty ?? .62), R * (small ? .27 : .15), DIM);
  if (o.sub) txt(c, o.sub, 0, R * (o.sy ?? .78), R * .12, DIM);
  return A;
}
const angleOf = (o, v) => { const { min = 0, max, a0 = -140, a1 = 140 } = o; return a0 + clamp((v - min) / (max - min), 0, 1) * (a1 - a0); };
// simple = a scale plus one pointer
const simple = (o, get, col) => ({ key: (s, cfg) => Math.round(angleOf(o, get(s, cfg)) * 2), face: (c, R) => scale(c, R, o), live: (c, R, s, cfg) => { hand(c, R, angleOf(o, get(s, cfg)), .80, .055, col || WHITE); boss(c, R); } });

function ball(c, R, s, o = {}) {                            // the attitude picture: sky, earth, ladder; rolls with the horizon
  const k = R / (o.span || 42), p = clamp(s.pitchDeg, -85, 85), hy = p * k;
  c.save(); c.beginPath(); c.arc(0, 0, R * .94, 0, 7); c.clip(); c.rotate((s.rollDeg || 0) * D2R);
  c.fillStyle = o.sky || SKY; c.fillRect(-R * 2, -R * 6, R * 4, R * 6 + hy); c.fillStyle = o.earth || EARTH; c.fillRect(-R * 2, hy, R * 4, R * 6);
  c.strokeStyle = WHITE; c.lineWidth = R * .045; c.beginPath(); c.moveTo(-R * 2, hy); c.lineTo(R * 2, hy); c.stroke();
  c.lineWidth = R * .028;
  for (let a = -80; a <= 80; a += 10) { if (!a) continue; const y = hy - a * k; if (Math.abs(y) > R) continue; const w = a % 20 ? .18 : .32; c.beginPath(); c.moveTo(-R * w, y); c.lineTo(R * w, y); c.stroke();
    if (a % 20 === 0 && R > 60) { txt(c, String(Math.abs(a)), -R * .46, y, R * .15); txt(c, String(Math.abs(a)), R * .46, y, R * .15); } }
  c.restore();
}
function wings(c, R, col = ORANGE) {
  c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineCap = 'round'; c.lineJoin = 'round';
  for (const [w, st] of [[.115, 'rgba(0,0,0,.5)'], [.065, col]]) { c.lineWidth = R * w; c.strokeStyle = st; c.beginPath(); c.moveTo(-R * .62, 0); c.lineTo(-R * .24, 0); c.lineTo(-R * .12, R * .11); c.lineTo(0, 0); c.lineTo(R * .12, R * .11); c.lineTo(R * .24, 0); c.lineTo(R * .62, 0); c.stroke(); }
}
function bankRing(c, R) { for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) tick(c, R, a, a % 30 ? .87 : .81, .95, .032); }
function bankPointer(c, R, roll) { c.save(); c.rotate(roll * D2R); c.fillStyle = YEL; c.beginPath(); c.moveTo(0, -R * .80); c.lineTo(-R * .07, -R * .66); c.lineTo(R * .07, -R * .66); c.fill(); c.restore(); }
const attKey = (s) => `${Math.round(s.pitchDeg * 3)}|${Math.round((s.rollDeg || 0) * 2)}`;

function card(c, R, hdg, o = {}) {                          // a compass card turning under the lubber line
  c.save(); c.rotate(-hdg * D2R);
  for (let d = 0; d < 360; d += 10) tick(c, R, d, d % 30 ? .86 : .80, .95, d % 30 ? .022 : .04);
  const L = { 0: 'N', 30: '3', 60: '6', 90: 'E', 120: '12', 150: '15', 180: 'S', 210: '21', 240: '24', 270: 'W', 300: '30', 330: '33' };
  for (const d in L) { c.save(); c.rotate(d * D2R); txt(c, L[d], 0, -R * .64, R * (d % 90 ? .21 : .27), d % 90 ? WHITE : (o.hot || YEL)); c.restore(); }
  c.restore();
}
function plane(c, R, col = ORANGE) { c.fillStyle = col; c.beginPath(); for (const [x, y] of [[0, -.30], [.05, -.08], [.30, .06], [.30, .13], [.05, .07], [.04, .22], [.13, .29], [.13, .34], [0, .31]]) c.lineTo(R * x, R * y); for (const [x, y] of [[-.13, .34], [-.13, .29], [-.04, .22], [-.05, .07], [-.30, .13], [-.30, .06], [-.05, -.08]]) c.lineTo(R * x, R * y); c.fill(); }
function slip(c, x, y, w, h, v) {
  c.fillStyle = '#d9d3b4'; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, h / 2); c.fill(); c.fillStyle = '#15181c'; c.beginPath(); c.arc(x + clamp(v || 0, -1, 1) * (w / 2 - h * .5), y, h * .42, 0, 7); c.fill();
  c.strokeStyle = '#15181c'; c.lineWidth = h * .1; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(x + q * h * .62, y - h / 2); c.lineTo(x + q * h * .62, y + h / 2); c.stroke(); }
}
function drum(c, x, y, w, h, t, col = WHITE) { c.fillStyle = '#06080a'; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, h * .18); c.fill(); txt(c, t, x, y + h * .05, h * .92, col); }

const vsAng = (v, m) => { const q = clamp(v / m, -1, 1); return -90 + Math.sign(q) * Math.pow(Math.abs(q), .62) * 165; };     // stretched near zero, like the real dial
const vsi = (m, unit, title = 'CLIMB') => ({
  key: (s) => Math.round(vsAng(s.vsiFpm, m)), face: (c, R) => { disc(c, R, FACE);
    const L = m >= 6000 ? [1000, 2000, 4000, 6000] : m >= 2000 ? [500, 1000, 1500, 2000] : [250, 500, 750, 1000];
    tick(c, R, -90, .74, .95, .06); txt(c, '0', -R * .56, 0, R * .28);
    for (const v of L) for (const q of [-1, 1]) { const a = vsAng(v * q, m); if (v === m && q < 0) { tick(c, R, a, .77, .95, .05); continue; } tick(c, R, a, .77, .95, .05); if (v === L[1] || v === L[3]) { const p = pol(R * .56, a); txt(c, String(v / unit), p[0], p[1], R * .27); } }
    txt(c, title, R * .20, -R * .20, R * .17, DIM); }, live: (c, R, s) => { hand(c, R, vsAng(s.vsiFpm, m), .80, .055); boss(c, R); } });
const altimeter = (three) => ({
  key: (s) => Math.round(s.altFt / 4), face: (c, R) => { scale(c, R, { min: 0, max: 10, a0: 0, a1: 360, major: 1, minor: .2, wrap: true, fs: .28 }); },
  live: (c, R, s) => { const a = Math.max(0, s.altFt); drum(c, 0, R * .30, R * .78, R * .25, String(Math.round(a / 20) * 20).padStart(5, '0')); if (three) hand(c, R, a / 100000 * 360, .36, .05, YEL, .1); hand(c, R, a / 10000 * 360, .50, .085); hand(c, R, (a % 1000) / 1000 * 360, .82, .042); boss(c, R); } });

const wrap = (f, sq) => ({ raw: true, ...f, sq });
const old = (fn, key) => ({ key, whole: (c, R, s, cfg) => fn(c, R, s, cfg) });

// ---------------------------------------------------------------------------------------------------------------- the painters
const rpmO = { max: 110, major: 20, minor: 10, lab: 20, title: '%', fs: .30, arcs: [[60, 100, GREEN], [100, 110, RED]] };
const jptO = { min: 0, max: 900, major: 300, minor: 100, lab: 300, div: 100, title: 'JPT', arcs: [[300, 720, GREEN], [780, 900, RED]] };
const nozO = { max: 10, major: 5, minor: 1, lab: 5, title: 'NOZ' };
const jetRpm = (s) => (s.dead || s.fuelFrac <= 0 ? 0 : 60 + 40 * Math.pow(s.throttle || 0, .8) + (s.ab || 0) * 2);
const jetJpt = (s) => (s.dead || s.fuelFrac <= 0 ? 40 : 340 + 360 * (s.throttle || 0) + (s.ab || 0) * 70);
const pct = (o, get) => simple(o, get);
const engAt = (i, k) => (s) => (s.eng ? s.eng[k][i] : 0);

const P = {
  // ---- shared by several cockpits
  clock: { key: () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }, face: (c, R) => scale(c, R, { min: 0, max: 12, a0: 0, a1: 360, major: 1, minor: .2, lab: 3, wrap: true, fs: .3 }), live(c, R) { const d = new Date(), m = d.getMinutes(); hand(c, R, ((d.getHours() % 12) + m / 60) * 30, .50, .07); hand(c, R, m * 6, .80, .045); boss(c, R); } },
  aoa: simple({ min: -5, max: 25, major: 5, minor: 2.5, lab: 10, title: 'AOA', arcs: [[13, 17, YEL], [17, 25, RED]] }, (s) => s.aoaDeg || 0),
  adf: { key: (s) => `${Math.round(s.heading)}|${Math.round(s.homeBrg || 0)}`, face: (c, R) => disc(c, R, FACE), live(c, R, s) { card(c, R, s.heading); c.save(); c.rotate(((s.homeBrg || 0) - s.heading) * D2R); c.strokeStyle = GREEN; c.lineWidth = R * .07; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, R * .80); c.lineTo(0, -R * .72); c.stroke(); c.fillStyle = GREEN; c.beginPath(); c.moveTo(0, -R * .92); c.lineTo(R * .14, -R * .62); c.lineTo(-R * .14, -R * .62); c.fill(); c.restore(); boss(c, R); } },      // the radio compass: its green needle points back to where you started
  ff1: simple({ max: 30, major: 10, minor: 5, title: 'FLOW' }, (s) => (s.dead ? 0 : 5 + 20 * (s.throttle || 0) + (s.ab || 0) * 4)), ff2: simple({ max: 30, major: 10, minor: 5, title: 'FLOW' }, (s) => (s.dead ? 0 : 5 + 19.7 * (s.throttle || 0) + (s.ab || 0) * 4)),
  radio: wrap({ whole(c, w, h) { c.fillStyle = '#0b120c'; c.fillRect(-w / 2, -h / 2, w, h); txt(c, '118.10', 0, h * .04, h * .78, '#7dff8c'); } }),
  // ---- Lightning
  strip: wrap({                                             // strip speed display: a tape of knots over a tape of Mach number, read at a fixed line
    key: (s) => `${Math.round(s.speedKt * 2)}|${Math.round((s.mach || 0) * 200)}`,
    whole(c, w, h, s) {
      c.fillStyle = '#0a0d10'; c.fillRect(-w / 2, -h / 2, w, h);
      const row = (y0, hh, v, per, step, lab, fmt, up) => {
        c.save(); c.beginPath(); c.rect(-w / 2, y0, w, hh); c.clip();
        const n = w / 2 / per;
        for (let k = Math.floor((v - n) / step); k <= (v + n) / step + 1; k++) {
          const val = k * step; if (val < 0) continue; const x = (val - v) * per, big = k % lab === 0;
          c.fillStyle = WHITE; c.fillRect(x - 1.3, up ? y0 + hh - hh * (big ? .34 : .2) : y0, 2.6, hh * (big ? .34 : .2));
          if (big) txt(c, fmt(val), x, up ? y0 + hh * .34 : y0 + hh * .68, hh * .62);
        }
        c.restore();
      };
      row(-h / 2, h * .54, Math.max(0, s.speedKt), w / 260, 10, 5, (v) => String(Math.round(v)), true);
      row(h * .06, h * .44, Math.max(0, s.mach || 0), w / .62, .02, 5, (v) => v.toFixed(1), false);
      c.fillStyle = '#3a434d'; c.fillRect(-w / 2, h * .03, w, 2);
      c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(-4, -h / 2, 8, h); c.fillStyle = ORANGE; c.fillRect(-2, -h / 2, 4, h);
      c.fillStyle = '#0a0d10'; c.fillRect(-w / 2, -h / 2, h * .44, h); txt(c, 'KT', -w / 2 + h * .22, -h * .20, h * .30, YEL); txt(c, 'M', -w / 2 + h * .22, h * .30, h * .30, YEL);
    } }),
  alt: altimeter(true), vsi: vsi(6000, 1000), 
  adi: { key: (s) => attKey(s) + '|' + Math.round((s.slip || 0) * 20), whole(c, R, s) { disc(c, R, FACE); ball(c, R, s); bankRing(c, R); bankPointer(c, R, s.rollDeg || 0); wings(c, R); slip(c, 0, R * .80, R * .62, R * .15, s.slip); } },
  nav: { key: (s) => Math.round(s.heading * 2), face: (c, R) => { disc(c, R, FACE); c.strokeStyle = '#414b55'; c.lineWidth = R * .015; for (const r of [.22, .42]) { c.beginPath(); c.arc(0, 0, R * r, 0, 7); c.stroke(); } }, live(c, R, s) { card(c, R, s.heading); plane(c, R * .9); c.fillStyle = ORANGE; c.beginPath(); c.moveTo(0, -R * .76); c.lineTo(-R * .07, -R * .95); c.lineTo(R * .07, -R * .95); c.fill(); drum(c, 0, R * .40, R * .52, R * .23, String(Math.round(s.heading) % 360).padStart(3, '0')); } },
  rpm1: pct({ ...rpmO, title: 'RPM 1' }, jetRpm), rpm2: pct({ ...rpmO, title: 'RPM 2' }, (s) => jetRpm(s) * .99),
  jpt1: pct({ ...jptO, title: 'JPT 1' }, jetJpt), jpt2: pct({ ...jptO, title: 'JPT 2' }, (s) => jetJpt(s) * .985),
  noz1: pct({ ...nozO, title: 'NOZ 1' }, (s) => 1.5 + (s.ab || 0) * 7.5), noz2: pct({ ...nozO, title: 'NOZ 2' }, (s) => 1.5 + (s.ab || 0) * 7.3),
  hyd: pct({ max: 4, major: 1, lab: 2, title: 'HYD', arcs: [[2.5, 3.5, GREEN]] }, (s) => (s.dead ? 0 : 3)),
  fuel: { key: (s) => Math.round((s.fuelFrac ?? 1) * 100), face: (c, R) => scale(c, R, { max: 100, major: 25, minor: 12.5, lab: 50, title: 'FUEL %', arcs: [[0, 15, RED], [15, 30, YEL]] }), live: (c, R, s) => { hand(c, R, angleOf({ max: 100 }, (s.fuelFrac ?? 1) * 100), .80, .055); boss(c, R); } },
  stbyasi: simple({ max: 800, major: 100, minor: 50, lab: 200, div: 100, title: 'KT x100', a0: -160, a1: 160 }, (s) => s.speedKt),
  stbyadi: { key: attKey, whole(c, R, s) { disc(c, R, FACE); ball(c, R, s, { span: 38 }); wings(c, R); } },
  g: { key: (s) => Math.round((s.gLoad ?? 1) * 10), face: (c, R) => scale(c, R, { min: -4, max: 10, major: 2, minor: 1, lab: 2, title: 'G', fs: .27, ty: .55, arcs: [[6, 10, RED]], a0: -170, a1: 130 }), live: (c, R, s) => { hand(c, R, angleOf({ min: -4, max: 10, a0: -170, a1: 130 }, s.gLoad ?? 1), .80, .06); boss(c, R); } },
  scope: { key: (s) => Math.floor((s.t || 0) * 30), whole(c, R, s) {     // AIRPASS search picture: a sweep side to side, range upward, echoes that fade between passes
    disc(c, R, '#1a1407'); c.save(); c.beginPath(); c.arc(0, 0, R * .97, 0, 7); c.clip();
    const T = 1.6, ph = ((s.t || 0) % T) / T, x = (ph < .5 ? ph * 4 - 1 : 3 - ph * 4) * R * .82, dir = ph < .5 ? 1 : -1;
    c.save(); c.rotate((s.rollDeg || 0) * D2R); c.strokeStyle = 'rgba(255,180,70,.55)'; c.lineWidth = R * .03; const y = R * .30 + clamp(s.pitchDeg, -30, 30) / 30 * R * .4;
    c.beginPath(); c.moveTo(-R * .75, y); c.lineTo(-R * .22, y); c.moveTo(R * .22, y); c.lineTo(R * .75, y); c.stroke(); c.restore();
    for (const e of s.echoes || []) { const ex = e[0] * R * .82, ey = R * .85 - e[1] * R * 1.65; let age = (x - ex) * dir; if (age < 0) age += R * 1.64; c.fillStyle = `rgba(255,190,80,${clamp(1 - age / (R * 1.64), .12, .95) * e[2]})`; c.beginPath(); c.ellipse(ex, ey, R * .05, R * .03, 0, 0, 7); c.fill(); }
    const g = c.createLinearGradient(x, 0, x - dir * R * .5, 0); g.addColorStop(0, 'rgba(255,185,80,.55)'); g.addColorStop(1, 'rgba(255,185,80,0)'); c.fillStyle = g; c.fillRect(Math.min(x, x - dir * R * .5), -R, R * .5, R * 2);
    c.strokeStyle = 'rgba(255,190,90,.25)'; c.lineWidth = R * .012; for (const q of [-.3, .25]) { c.beginPath(); c.moveTo(-R, q * R); c.lineTo(R, q * R); c.stroke(); }
    c.restore(); } },
  compass: wrap({ key: (s) => Math.round(s.heading), whole(c, w, h, s) { c.fillStyle = '#0a0d10'; c.fillRect(-w / 2, -h / 2, w, h); c.save(); c.beginPath(); c.rect(-w / 2, -h / 2, w, h); c.clip(); const per = w / 70; for (let d = Math.floor((s.heading - 40) / 10) * 10; d < s.heading + 40; d += 10) { const x = (d - s.heading) * per, q = ((d % 360) + 360) % 360; c.fillStyle = WHITE; c.fillRect(x - 1, h * .28, 2, h * .22); if (q % 30 === 0) txt(c, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[q] || String(q / 10), x, -h * .06, h * .6); } c.restore(); c.fillStyle = ORANGE; c.fillRect(-1.2, -h / 2, 2.4, h); } }),
  gear: wrap({ key: (s) => (s.gear < .03 ? 0 : s.gear > .97 ? 2 : 1), whole(c, w, h, s) { c.fillStyle = '#0d1115'; c.fillRect(-w / 2, -h / 2, w, h); const col = s.gear < .03 ? GREEN : s.gear > .97 ? '#2b323a' : RED; for (const [x, y] of [[-.28, .1], [0, -.18], [.28, .1]]) { c.fillStyle = col; c.beginPath(); c.arc(x * w, y * h, h * .24, 0, 7); c.fill(); } txt(c, 'U/C', 0, h * .32, h * .28, DIM); } }),
};

export const PAINTERS = P;
export const kit = { disc, txt, tick, arc, hand, boss, scale, simple, ball, wings, bankRing, bankPointer, attKey, card, plane, slip, drum, vsi, altimeter, wrap, angleOf, clamp, engAt, G, colors: { WHITE, DIM, FACE, AMBER, RED, GREEN, YEL, ORANGE, SKY, EARTH } };

/** paints dial d if its reading has changed; faces: cache of the printed parts. Returns true when something was painted. */
export function paintDial(ctx, d, s, cfg, faces) {
  const p = (cfg.painters && cfg.painters[d.name]) || P[d.name];
  if (!p) return false;
  const key = p.key ? p.key(s, cfg) : 0;
  if (key === d.last) return false;
  d.last = key;
  const w = d.pw, h = d.ph;
  ctx.save();
  ctx.beginPath(); ctx.rect(d.x, d.y, w, h); ctx.clip();
  if (p.face) {
    let f = faces[d.name];
    if (!f) {
      f = faces[d.name] = document.createElement('canvas'); f.width = w; f.height = h;
      const c = f.getContext('2d'); c.translate(w / 2, h / 2); p.face(c, p.raw ? w : w / 2, p.raw ? h : cfg, cfg);
    }
    ctx.drawImage(f, d.x, d.y);
  }
  ctx.translate(d.x + w / 2, d.y + h / 2);
  if (p.raw) (p.whole || p.live)(ctx, w, h, s, cfg);
  else { (p.whole || p.live)(ctx, w / 2, s, cfg); sheen(ctx, w / 2); }
  ctx.restore();
  return true;
}
