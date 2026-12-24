// Talks to guide-eyes.ps1, the small Windows helper that takes the picture and lists
// visible controls. It reads the screen, gives the keyboard back to the app the person came
// from, and runs only while Bebo is on the screen.
const { GRAY, rowChanged } = require('./guide-change.cjs');
const HIDDEN = 'Windows did not let Bebo see this screen. A locked screen or a permission window can cause this.';
const FAILED = 'Bebo could not look at the screen. Try again.';

// Keeps the picture inside the model's size limits so coordinates stay exact.
function pictureSize({ width, height }) {
  const scale = Math.min(1, 2048 / width, 2048 / height, Math.sqrt(2400 * 1024 / (width * height)));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

function readControls(raw, area) {
  const seen = new Set(), list = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item.name !== 'string' || !item.name.trim() || ![item.x, item.y, item.w, item.h].every(Number.isFinite)) continue;
    const left = Math.max(item.x, area.x), top = Math.max(item.y, area.y), right = Math.min(item.x + item.w, area.x + area.width), bottom = Math.min(item.y + item.h, area.y + area.height);
    if (right - left < 6 || bottom - top < 6 || (right - left) * (bottom - top) > area.width * area.height / 2) continue;
    const key = [item.kind, left, top, right, bottom].join(); if (seen.has(key)) continue; seen.add(key);
    const share = (value, whole) => Math.round(value / whole * 10000) / 10;
    list.push({ id: `c${list.length + 1}`, kind: String(item.kind), name: item.name.trim(), x: share(left - area.x, area.width), y: share(top - area.y, area.height), w: share(right - left, area.width), h: share(bottom - top, area.height) });
  }
  return list;
}

// The part of the screen, in pixels, that shows a target together with the words beside it.
function rowAround(place, { width, height }) {
  const span = (start, size, whole, low, high) => { const length = Math.min(whole, high, Math.max(low, Math.round(size))), at = Math.round(start + (size - length) / 2); return [Math.max(0, Math.min(whole - length, at)), length]; };
  const tall = place.h / 1000 * height, [left, wide] = span(place.x / 1000 * width, place.w / 1000 * width, width, 24, width);
  // Leave out the edge of a larger target, where a focus ring appears.
  const inset = tall >= 30 ? 3 : 0, [y, h] = span(place.y / 1000 * height + inset, tall - inset * 2, height, 24, 96);
  const x = Math.max(0, Math.floor(left - width * .3)), right = Math.min(width, Math.ceil(left + wide + width * .3));
  return { x, y, w: right - x, h, from: left - x, to: left + wide - x };
}

class GuideEyes {
  // start() returns the helper process. Displays carry `area`: their rectangle in real pixels.
  constructor({ start, lookMs = 12000, glanceMs = 6000 }) { Object.assign(this, { start, lookMs, glanceMs }); this.child = null; this.waiting = new Map(); this.id = 0; }

  open() {
    if (this.child) return this.child;
    const child = this.child = this.start(); let text = '';
    const lost = () => { if (this.child === child) this.child = null; for (const [id, item] of [...this.waiting]) if (item.child === child) { this.waiting.delete(id); item.finish(Error(FAILED)); } };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', part => {
      text += part; let end;
      while ((end = text.indexOf('\n')) >= 0) {
        const line = text.slice(0, end).trim(); text = text.slice(end + 1); if (!line) continue;
        let value; try { value = JSON.parse(line); } catch { continue; }
        const item = this.waiting.get(value.id); if (!item) continue;
        this.waiting.delete(value.id); item.finish(value.error ? Error(HIDDEN) : null, value);
      }
      if (text.length > 25e6) child.kill();
    });
    child.stderr.resume(); child.stdin.on('error', () => {}); child.on('error', lost); child.on('close', lost);
    return child;
  }
  send(request, limit, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      let child; try { child = this.open(); } catch { return reject(Error(FAILED)); }
      const id = ++this.id;
      const finish = (error, value) => { clearTimeout(timer); signal?.removeEventListener('abort', cancel); error ? reject(error) : resolve(value); };
      const timer = setTimeout(() => { this.waiting.delete(id); if (this.child === child) this.child = null; child.kill(); finish(Error(FAILED)); }, limit);
      const cancel = () => { this.waiting.delete(id); finish(signal.reason); };
      signal?.addEventListener('abort', cancel, { once: true });
      this.waiting.set(id, { child, finish }); child.stdin.write(`${JSON.stringify({ id, ...request })}\n`);
    });
  }
  // The visible controls without a picture. The first call also wakes apps that list nothing until asked.
  async list(display, skip) { return readControls((await this.send({ op: 'list', area: display.area, skip }, this.lookMs)).controls, display.area); }
  async look(display, skip, signal) {
    const value = await this.send({ op: 'look', area: display.area, skip, picture: pictureSize(display.area), small: GRAY }, this.lookMs, signal);
    if (typeof value.image !== 'string' || !value.image) throw Error(FAILED);
    return { image: value.image, gray: Buffer.from(value.gray || '', 'base64'), controls: readControls(value.controls, display.area), display };
  }
  // A smaller picture for a spoken question. `limit` is the most characters it may take up.
  async snap(display, limit, signal) {
    const { width, height } = display.area, scale = Math.min(1, 1536 / Math.max(width, height));
    const { image } = await this.send({ op: 'snap', area: display.area, picture: { width: Math.round(width * scale), height: Math.round(height * scale) }, limit }, this.glanceMs, signal);
    if (typeof image !== 'string' || !image) throw Error(FAILED); return { image };
  }
  // The screen now, and for each place whether its row differs from the picture of the last
  // look. A name found only once needs no words beside it, so there only the target counts.
  async glance(display, places = []) {
    const rows = places.map(place => rowAround(place, display.area)), bytes = text => Buffer.from(text || '', 'base64');
    const value = await this.send({ op: 'glance', area: display.area, small: GRAY, strips: rows.flatMap(row => [row.x, row.y, row.w, row.h]) }, this.glanceMs);
    return { gray: bytes(value.gray), moved: rows.map((row, i) => { const strip = value.strips?.[i]; return strip === 0 ? false : !strip || rowChanged(bytes(strip.before), bytes(strip.after), { ...row, alone: !!places[i].unique }); }) };
  }
  // Gives the keyboard from this window back to the last app in use. False when there is none.
  async back(from, within) { return (await this.send({ op: 'back', from, until: Date.now() + within }, this.glanceMs)).back === true; }
  stop() { const child = this.child; this.child = null; for (const item of this.waiting.values()) item.finish(Error('Stopped.')); this.waiting.clear(); child?.kill(); }
}
module.exports = { GuideEyes, pictureSize, readControls, rowAround };
