// Procedural sound: engine rumble, wind rush, touchdown thud, crash boom. No assets needed.

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
  }

  // must be called from a user gesture
  init() {
    if (this.ready) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(c.destination);

    // engine: 2 detuned saws + sub sine -> lowpass
    this.engineGain = c.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = c.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 500;
    this.engineFilter.Q.value = 0.8;
    this.osc1 = c.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = c.createOscillator();
    this.osc2.type = 'sawtooth';
    this.sub = c.createOscillator();
    this.sub.type = 'sine';
    this.osc1.connect(this.engineFilter);
    this.osc2.connect(this.engineFilter);
    this.sub.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.osc1.start();
    this.osc2.start();
    this.sub.start();

    // wind: looped noise -> bandpass
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.windSrc = c.createBufferSource();
    this.windSrc.buffer = buf;
    this.windSrc.loop = true;
    this.windFilter = c.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.6;
    this.windGain = c.createGain();
    this.windGain.gain.value = 0;
    this.windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.windSrc.start();

    this.noiseBuf = buf;
    this.ready = true;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.8;
  }

  _burst(dur, gain, freq, type = 'lowpass') {
    if (!this.ready) return;
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start();
    src.stop(c.currentTime + dur);
  }

  touchdown(vy) {
    const g = Math.min(1, Math.abs(vy) / 10) * 0.5;
    if (g > 0.02) this._burst(0.18, g, 220);
  }

  splash() {
    this._burst(1.1, 0.55, 900);
  }

  crash() {
    this._burst(1.4, 0.8, 420);
    if (!this.ready) return;
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(70, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(24, c.currentTime + 1.1);
    const g = c.createGain();
    g.gain.setValueAtTime(0.5, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 1.2);
    o.connect(g); g.connect(this.master);
    o.start(); o.stop(c.currentTime + 1.2);
  }

  // engine and wind fade out (the crash screen and the menu: they used to keep droning at the last in-flight level)
  quiet() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.35);
    this.windGain.gain.setTargetAtTime(0, t, 0.35);
  }

  // s: {throttle, speed (m/s), onGround, airborne, ab (0..1), engine: 'jet' | 'twostroke' | 'ppg' | 'radial'}
  update(s) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    if (s.engine === 'twostroke' || s.engine === 'ppg') {
      // small two-stroke: buzzy, higher pitched, rpm follows the throttle; wind scaled to slow flight
      const ppg = s.engine === 'ppg';
      const base = ppg ? 62 : 48;
      const f = base + (ppg ? 120 : 95) * s.throttle + s.speed * (ppg ? 0.6 : 0.35);
      this.osc1.frequency.setTargetAtTime(f, t, 0.06);
      this.osc2.frequency.setTargetAtTime(f * 1.012, t, 0.06);
      this.sub.frequency.setTargetAtTime(f * 0.5, t, 0.06);
      this.engineFilter.frequency.setTargetAtTime(700 + 2400 * s.throttle, t, 0.08);
      const idle = s.onGround && s.throttle < 0.05 ? 0.035 : 0.025;
      this.engineGain.gain.setTargetAtTime(idle + 0.12 * s.throttle, t, 0.1);
      const vref = ppg ? 20 : 35;
      const wind = s.airborne ? Math.pow(Math.min(1, s.speed / vref), 2) * 0.16 : 0;
      this.windGain.gain.setTargetAtTime(wind, t, 0.15);
      this.windFilter.frequency.setTargetAtTime(300 + s.speed * 25, t, 0.2);
      return;
    }
    if (s.engine === 'radial') {
      // big air-cooled radials: a low burble, two engines beating against each other, a rush of water along the hull
      const f = 27 + 52 * s.throttle + s.speed * 0.12;
      this.osc1.frequency.setTargetAtTime(f, t, 0.1);
      this.osc2.frequency.setTargetAtTime(f * 1.035, t, 0.1);
      this.sub.frequency.setTargetAtTime(f * 0.5, t, 0.1);
      this.engineFilter.frequency.setTargetAtTime(300 + 1500 * s.throttle, t, 0.1);
      const idle = s.onGround && s.throttle < 0.05 ? 0.045 : 0.03;
      this.engineGain.gain.setTargetAtTime(idle + 0.13 * s.throttle, t, 0.12);
      const air = s.airborne ? Math.pow(Math.min(1, s.speed / 75), 2) * 0.2 : 0;
      const hull = s.onGround ? Math.min(1, s.speed / 30) * 0.14 : 0;
      this.windGain.gain.setTargetAtTime(Math.max(air, hull), t, 0.15);
      this.windFilter.frequency.setTargetAtTime(300 + s.speed * 18, t, 0.2);
      return;
    }
    const ab = s.ab || 0;
    // afterburner: higher pitch, brighter tone, a touch more gain
    const f = 42 + 85 * s.throttle + s.speed * 0.13 + 30 * ab * s.throttle;
    const f2 = f * 1.006;
    this.osc1.frequency.setTargetAtTime(f, t, 0.08);
    this.osc2.frequency.setTargetAtTime(f2, t, 0.08);
    this.sub.frequency.setTargetAtTime(f * 0.5, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(280 + 1100 * s.throttle + s.speed * 1.6 + 1100 * ab * s.throttle, t, 0.1);
    const idle = s.onGround && s.speed < 3 ? 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(idle + 0.14 * s.throttle + 0.07 * ab * s.throttle, t, 0.12);
    const wind = s.airborne ? Math.pow(Math.min(1, s.speed / 320), 2) * 0.3 : 0;
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(250 + s.speed * 3, t, 0.2);
  }
}
