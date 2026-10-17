// Keyboard input: continuous key state + per-frame key events (with modifiers).
//
// Classic DOS flight-sim layout (F-15 Strike Eagle III style): arrow keys are
// the stick, = / - the throttle (SHIFT for max / min), letters for systems,
// F-keys for views. main.js owns the actual mapping.

const GAME_KEYS = new Set([
  // stick + rudder
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE',
  // throttle / afterburner
  'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'KeyA',
  // systems: gear, brakes, autopilot, invert pitch, ASSIST, trim
  'KeyG', 'KeyB', 'Space', 'KeyP', 'KeyI', 'KeyF', 'BracketLeft', 'BracketRight',
  // SHIFT is tracked as held (SHIFT + ↑ / ↓ trims)
  'ShiftLeft', 'ShiftRight',
  // simulation
  'Escape', 'KeyT', 'KeyR', 'KeyM',
  // views + zoom
  'F1', 'F2', 'F3', 'F5', 'F6', 'KeyV', 'KeyZ', 'KeyX',
  // HUD + help   (Alt+Q quit reuses KeyQ)
  'KeyH', 'KeyD', 'Slash',
]);

export class Input {
  constructor(target = window) {
    this.down = new Set();
    this.events = [];          // this frame's keydowns: {code, shift, alt, repeat}
    this.target = target;
    this.onKeyDown = (e) => {
      // leave browser / OS shortcuts alone (Cmd+R, Ctrl+W, ...). On macOS a held
      // Cmd also swallows the keyup of other keys, so drop held state.
      if (e.metaKey || e.ctrlKey) { this.down.clear(); return; }
      if (!GAME_KEYS.has(e.code)) return;
      e.preventDefault();
      this.events.push({ code: e.code, shift: e.shiftKey, alt: e.altKey, repeat: e.repeat });
      this.down.add(e.code);
    };
    this.onKeyUp = (e) => {
      this.down.delete(e.code);
    };
    this.onBlur = () => this.down.clear();
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  isDown(...codes) {
    return codes.some((c) => this.down.has(c));
  }

  // First (non-auto-repeat) press of any of the codes this frame.
  // opts.shift / opts.alt: true = modifier required, false = modifier must be up,
  // undefined = don't care.
  pressed(code, opts = {}) {
    const codes = Array.isArray(code) ? code : [code];
    return this.events.some((ev) => codes.includes(ev.code) && !ev.repeat && matches(ev, opts));
  }

  // All presses incl. OS auto-repeat (for = / - throttle stepping).
  presses(code) {
    const codes = Array.isArray(code) ? code : [code];
    return this.events.filter((ev) => codes.includes(ev.code));
  }

  // back-compat helper
  wasPressed(...codes) {
    return this.events.some((ev) => codes.includes(ev.code) && !ev.repeat);
  }

  // call once per frame after consuming events
  endFrame() {
    this.events.length = 0;
  }
}

function matches(ev, opts) {
  if (opts.shift !== undefined && ev.shift !== opts.shift) return false;
  if (opts.alt !== undefined && ev.alt !== opts.alt) return false;
  return true;
}
