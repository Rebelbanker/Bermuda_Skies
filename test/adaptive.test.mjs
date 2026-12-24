// Adaptive render scale tests — run with: npm test (node test/adaptive.test.mjs).
// A model GPU: frame cost = fixed + full-res cost x scale^2, +-6 % noise, snapped to whole vsync intervals
// (a frame that just misses the refresh shows up as 2x or 3x as long, which is what hides the headroom from the controller).
import { createAdaptive, SCALE_MIN } from '../js/adaptive.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') { if (cond) { passed++; console.log(`  ok  ${name}`); } else { failed++; console.log(`FAIL  ${name} ${extra}`); } }
console.log('adaptive render scale tests');

let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function sim({ R = 1 / 60, cost, seconds = 240, old = false }) {
  const a = createAdaptive(R); let t = 0; const frames = [];
  // the Session 23 controller, kept here as the "before" so the test proves the cycle was real and is gone
  const o = { dyn: 1, avg: R, slow: 0, fast: 0 };
  while (t < seconds) {
    const d = old ? o.dyn : a.dyn;
    const c = cost(t, d) * (1 + (rnd() - 0.5) * 0.12) / 1000;
    const dt = Math.max(R, Math.ceil(c / R - 1e-9) * R);
    t += dt;
    if (old) {
      o.avg += (dt - o.avg) * 0.05;
      if (o.avg > R * 1.28) { o.slow++; o.fast = 0; } else if (o.avg < R * 1.12) { o.fast++; o.slow = 0; } else o.slow = o.fast = 0;
      if (o.slow > 40 && o.dyn > 0.55) { o.dyn = Math.max(0.55, o.dyn - 0.06); o.slow = 0; } else if (o.fast > 300 && o.dyn < 1) { o.dyn = Math.min(1, o.dyn + 0.04); o.fast = 0; }
    } else a.update(dt);
    frames.push([t, dt, old ? o.dyn : a.dyn]);
  }
  return { a, frames };
}
// share of wall-clock time spent in frames longer than 1.6x the refresh interval, after a settling period
function bad(frames, R, from) { let b = 0, n = 0; for (const [t, dt] of frames) if (t >= from) { n += dt; if (dt > R * 1.6) b += dt; } return b / n; }
// longest run of consecutive seconds that averaged under 45 fps, after the settling period
function worstStall(frames, from) {
  const sec = {}; for (const [t] of frames) if (t >= from) { const s = Math.floor(t); sec[s] = (sec[s] || 0) + 1; }
  let run = 0, worst = 0; for (const k of Object.keys(sec).map(Number).sort((x, y) => x - y)) { if (sec[k] < 45) { run++; worst = Math.max(worst, run); } else run = 0; }
  return worst;
}

// 1. a fast GPU never loses resolution and never probes
{ const { a, frames } = sim({ cost: (t, d) => 3 + 3 * d * d });
  check('fast GPU: stays at full resolution, never wobbles', frames.every(f => f[2] === 1) && a.probes === 0 && bad(frames, 1 / 60, 0) === 0); }

// 2. the Snapdragon case: a GPU whose limit sits between two scale steps. The old controller cycled; the new one settles.
for (const g of [20, 28]) {
  const cost = (t, d) => 4 + g * d * d;
  const before = sim({ cost, old: true }), after = sim({ cost });
  const bb = bad(before.frames, 1 / 60, 60), ba = bad(after.frames, 1 / 60, 60);
  check(`mid GPU (${g} ms at full res): new controller loses far less time to long frames (${(100 * bb).toFixed(1)}% -> ${(100 * ba).toFixed(1)}%)`, ba < 0.03 && ba <= bb * 0.5 + 0.002, `${bb} ${ba}`);
  check(`mid GPU (${g} ms): no stall of 2 s or more after settling (before: ${worstStall(before.frames, 60)} s)`, worstStall(after.frames, 60) < 2);
  check(`mid GPU (${g} ms): probes are rare (${after.a.probes} in 4 min, ${after.a.failedProbes} undone)`, after.a.probes <= 6);
}

// 3. a failed probe is undone within a fraction of a second, and waits longer each time
{ const cost = (t, d) => 4 + 20 * d * d;
  const { a } = sim({ cost, seconds: 120 });
  check('failed probes back off (the wait doubles)', a.failedProbes >= 2 && a.backoff >= 40, `failed ${a.failedProbes} backoff ${a.backoff}`);
  // time inside failed probes: each one is ~4 long frames
  const fr = sim({ cost, seconds: 240 }).frames;
  check('the whole run has under 2 s in frames longer than 1.6 refreshes after settling', bad(fr, 1 / 60, 60) * 180 < 2, `${(bad(fr, 1 / 60, 60) * 180).toFixed(2)} s`); }

// 4. a weak GPU comes down quickly and sits at the floor without probing (post.js then drops the quality preset)
{ const { a, frames } = sim({ cost: (t, d) => 4 + 70 * d * d, seconds: 120 });
  const reach = frames.find(f => f[2] <= SCALE_MIN + 1e-6);
  check('weak GPU: reaches the minimum scale within 8 s', reach && reach[0] < 8, reach && reach[0]);
  check('weak GPU: does not keep probing at the floor', a.probes === 0); }

// 5. a busy scene passes: resolution comes back to full
{ const { frames } = sim({ seconds: 400, cost: (t, d) => (t > 60 && t < 120 ? 45 : 8) * d * d + 3 });
  const end = frames.filter(f => f[0] > 380).map(f => f[2]);
  check('after a busy scene the scale returns to 1.0', Math.min(...end) === 1, end.slice(0, 3).join(',')); }

// 6. a 120 Hz screen
{ const { a, frames } = sim({ R: 1 / 120, cost: (t, d) => 2 + 14 * d * d });
  check('120 Hz display: settles with under 3% of the time lost', bad(frames, 1 / 120, 60) < 0.03 && a.dyn < 1 && a.dyn >= SCALE_MIN, `${bad(frames, 1 / 120, 60)} ${a.dyn}`); }

// 7. reset forgets everything (new preset)
{ const a = createAdaptive(1 / 60); a.dyn = 0.7; a.backoff = 160; a.reset(1 / 60);
  check('reset: back to full scale, normal wait', a.dyn === 1 && a.backoff === 20 && a.probeLeft === 0); }

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
