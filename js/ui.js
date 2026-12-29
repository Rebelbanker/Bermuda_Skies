// DOM overlay UI: menu, crash, pause, help panel.

function byId(id) { return document.getElementById(id); }

const CRASH_TEXT_JET = {
  beach: ['CRASHED — BEACH', 'You met the stairs or an umbrella. The open sand is softer.'],
  splashdown: ['SPLASHDOWN', 'The Atlantic claims another Alpha Jet. Bermuda is shallow for a reason.'],
  'hard-landing': ['CRASHED — HARD LANDING', 'That was less of a landing and more of a recommendation.'],
  'gear-up': ['CRASHED — GEAR UP', 'The sky has its uses too.'],
  'wings-off': ['CRASHED — WINGS OFF', 'The grass does not forgive a banked touchdown.'],
  terrain: ['CRASHED — TERRAIN', 'Bermuda is mostly rock and salt water.'],
};

export class UI {
  constructor(handlers) {
    this.h = handlers;
    this.el = {
      menu: byId('menu'),
      crash: byId('crash'),
      pause: byId('pause'),
      help: byId('help'),
      crashTitle: byId('crashTitle'),
      crashReason: byId('crashReason'),
      fps: byId('fps'),
      topRight: byId('topRight'),
      invert: byId('optInvert'),
      btnRunway: byId('btnRunway'),
      btnAir: byId('btnAir'),
      tips: byId('menuTips'),
      blurb: byId('acBlurb'),
      cards: [...document.querySelectorAll('[data-aircraft]')],
    };
    this.crashText = CRASH_TEXT_JET;
    for (const c of this.el.cards) {
      c.addEventListener('click', () => {
        this.h.onSelectAircraft?.(c.dataset.aircraft);
        c.blur();
      });
    }
    byId('btnRunway').addEventListener('click', () => this.h.onStartRunway());
    byId('btnAir').addEventListener('click', () => this.h.onStartAir());
    byId('btnAgain').addEventListener('click', () => this.h.onAgain());
    byId('btnMenu1').addEventListener('click', () => this.h.onMenu());
    byId('btnResume').addEventListener('click', () => this.h.onResume());
    byId('btnMenu2').addEventListener('click', () => this.h.onMenu());
    if (this.el.invert) {
      this.el.invert.addEventListener('change', () => {
        this.h.onInvertPitch?.(this.el.invert.checked);
        this.el.invert.blur();   // keep arrow keys for the stick, not the checkbox
      });
    }
    this.helpVisible = false;
  }

  show(screen) {
    this.el.menu.classList.toggle('hidden', screen !== 'menu');
    this.el.crash.classList.toggle('hidden', screen !== 'crash');
    this.el.pause.classList.toggle('hidden', screen !== 'pause');
    // buttons keep focus after a click; SPACE/ENTER would re-trigger them mid-flight
    if (screen === 'none' && document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // menu: highlight the chosen aircraft, relabel the start buttons, swap the tips
  setAircraft(ac) {
    for (const c of this.el.cards) c.classList.toggle('selected', c.dataset.aircraft === ac.id);
    if (this.el.btnRunway) this.el.btnRunway.textContent = ac.startLabels.ground;
    if (this.el.btnAir) this.el.btnAir.textContent = ac.startLabels.air;
    if (this.el.tips) this.el.tips.innerHTML = '<b>Tips:</b> ' + ac.tips;
    if (this.el.blurb) this.el.blurb.textContent = ac.blurb;
    this.crashText = ac.crash || CRASH_TEXT_JET;
  }

  setCrash(reason) {
    const t = this.crashText[reason] || CRASH_TEXT_JET[reason] || ['CRASHED', 'The aircraft met the scenery.'];
    this.el.crashTitle.textContent = t[0];
    this.el.crashReason.textContent = t[1];
  }

  setInvertPitch(v) {
    if (this.el.invert) this.el.invert.checked = !!v;
    document.querySelectorAll('[data-pitch-up]').forEach((n) => { n.textContent = v ? 'climb' : 'dive'; });
    document.querySelectorAll('[data-pitch-down]').forEach((n) => { n.textContent = v ? 'dive' : 'climb'; });
  }

  toggleHelp(force) {
    this.helpVisible = force !== undefined ? force : !this.helpVisible;
    this.el.help.classList.toggle('hidden', !this.helpVisible);
    return this.helpVisible;
  }

  setTopRight(text) { this.el.topRight.textContent = text; }
  setFps(n, extra = '') { this.el.fps.textContent = extra ? `${n} fps · ${extra}` : `${n} fps`; }
}
