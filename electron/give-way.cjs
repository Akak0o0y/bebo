// Before Bebo moves the mouse or types, he checks that the person is not doing the same.
// If they are, he waits until they rest, and then takes a fresh picture.
const REST = 1200, LOOK = 60, FIRST = 200, OWN = 2000, LONGEST = 60000, LEAVING = 3500;

class GiveWay {
  // point(): where the mouse is. idle(): seconds since the last key or mouse movement.
  // busy(): the person is in the middle of typing something to Bebo.
  constructor({ point, idle, busy = () => false, now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), onChange = () => {} }) { Object.assign(this, { point, idle, busy, now, sleep, onChange }); this.last = -Infinity; }
  // Bebo's own movement and keys look the same to Windows, so remember when they were.
  acted() { this.last = this.now(); }
  // Resolves to true when Bebo may act on his last picture. A step the person has just allowed
  // may wait a moment, because they first leave the button. `words` counts what they said.
  async clear({ allowed = false, signal, words = () => 0 } = {}) { const said = words(), waited = await this.wait(signal); return waited <= (allowed ? LEAVING : 0) && words() === said; }
  // Resolves to how long it had to wait, in milliseconds.
  async wait(signal) {
    const started = this.now(); let before = this.point(), restingSince = started, waiting = false;
    try {
      for (;;) {
        signal?.throwIfAborted(); await this.sleep(LOOK); signal?.throwIfAborted();
        const here = this.point(), now = this.now(), moved = Math.abs(here.x - before.x) + Math.abs(here.y - before.y) > 3; before = here;
        if (moved || this.busy() || (now - this.last > OWN && this.idle() < 1)) { restingSince = now; if (!waiting) { waiting = true; this.onChange(true); } }
        if (now - restingSince >= (waiting ? REST : FIRST)) return waiting ? now - started : 0;
        if (now - started > LONGEST) throw Error('You were using the computer, so Bebo did not take the mouse. Ask again when you are ready.');
      }
    } finally { if (waiting) this.onChange(false); }
  }
}
module.exports = { GiveWay };
