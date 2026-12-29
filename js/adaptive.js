// Adaptive render scale. Pure logic (no THREE, no DOM) so it can be tested against a model GPU (test/adaptive.test.mjs).
//
// The job: hold the display's refresh rate by shrinking the 3D render target when frames run long, and grow it back
// when there is room. The catch is that the display is vsynced, so a frame that just misses the refresh interval
// shows up as 2x or 3x as long (60 -> 30 -> 20 fps) and "room" is invisible: a GPU that could render at 60 and a
// GPU that could render at 200 both report 16.7 ms. The only way to learn whether a bigger render scale still fits is
// to try it. The first version (Session 23) tried every 5 s and took ~2 s to notice a failure, so a GPU whose limit
// sat between two steps cycled forever: ~5 s at 60 fps, ~2 s at 20 fps (seen on a Snapdragon X laptop).
//
// Now: a step UP is a short, cheap PROBE. If frames go long inside the probe window it is undone within a few
// frames, and the next probe waits twice as long (20 s, 40 s, 80 s ... capped at 4 min). A probe that survives resets
// the wait, so a machine that was only slow in one busy scene still climbs back to full resolution.

export const SCALE_MIN = 0.55, DOWN_STEP = 0.06, UP_STEP = 0.04;

export function createAdaptive(refresh = 1 / 60) {
  const a = {
    dyn: 1, refresh, avgDt: refresh,
    slow: 0, slowT: 0, fast: 0, marginal: 0,
    t: 0, retryAt: 0, backoff: 20,
    probeLeft: 0, probeBad: 0, probeFrom: 1, lastProbeT: -1e9,
    probes: 0, failedProbes: 0,
  };

  // Feed one frame time (seconds). Returns true when `dyn` changed (the caller then resizes its render target).
  a.update = function (dt) {
    a.t += dt;
    a.avgDt += (dt - a.avgDt) * 0.05;
    const R = a.refresh;

    if (a.probeLeft > 0) {                                   // inside a probe: judge the new scale by single frames, not the average
      a.probeLeft--;
      if (dt > R * 1.6) a.probeBad++;
      if (a.probeBad >= 4) {                                 // failed: go back, wait longer before the next try
        a.dyn = a.probeFrom; a.failedProbes++;
        a.backoff = Math.min(a.backoff * 2, 240);
        a.retryAt = a.t + a.backoff;
        a.probeLeft = a.probeBad = a.slow = a.slowT = a.fast = a.marginal = 0; a.avgDt = R;
        return true;
      }
      if (a.probeLeft === 0) { a.backoff = 20; a.retryAt = a.t + 4; a.probeBad = 0; a.fast = 0; }   // survived: next step soon
      return false;
    }

    if (a.avgDt > R * 1.28) { a.slow++; a.slowT += dt; a.fast = 0; a.marginal = 0; }
    else if (a.avgDt < R * 1.12) { a.fast++; a.slow = a.slowT = a.marginal = 0; }
    else { a.slow = a.slowT = a.fast = 0; a.marginal++; }              // in between: right on the edge, alternating 60 and 30 fps; give it ~3 s, then shrink

    if ((a.slow > 40 || a.slowT > 1 || a.marginal > 180) && a.dyn > SCALE_MIN) {      // running long: smaller
      const step = a.avgDt > R * 2.4 ? DOWN_STEP * 2 : DOWN_STEP;            // 25 fps or worse on a 60 Hz screen: come down twice as fast
      a.dyn = Math.max(SCALE_MIN, a.dyn - step); a.slow = a.slowT = a.marginal = 0;
      if (a.t - a.lastProbeT < 20) a.backoff = Math.min(a.backoff * 2, 240);    // a probe that "survived" but was too much after all
      a.retryAt = Math.max(a.retryAt, a.t + a.backoff);
      return true;
    }
    if (a.fast > 150 && a.dyn < 1 && a.t >= a.retryAt) {      // holding the refresh and the wait is over: try one step up
      a.probeFrom = a.dyn; a.dyn = Math.min(1, a.dyn + UP_STEP);
      a.probeLeft = 45; a.probeBad = 0; a.fast = 0; a.lastProbeT = a.t; a.probes++;
      return true;
    }
    return false;
  };

  // New refresh rate, a new quality preset or a resize: forget what was learnt.
  a.reset = function (newRefresh) {
    if (newRefresh) a.refresh = newRefresh;
    a.dyn = 1; a.avgDt = a.refresh; a.slow = a.slowT = a.fast = a.marginal = a.probeLeft = a.probeBad = 0;
    a.t = 0; a.retryAt = 0; a.backoff = 20; a.lastProbeT = -1e9;
  };
  return a;
}
