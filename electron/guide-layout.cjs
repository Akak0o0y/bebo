// Where written notes and Bebo go. Shared by the main process, the drawing page and tests.
(function (root) {
  const EDGE = 8, GAP = 26, SPACE = 8;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const shared = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const overlaps = (a, b) => shared(a, b) > 0;
  const grown = (rect, by) => ({ x: rect.x - by, y: rect.y - by, w: rect.w + by * 2, h: rect.h + by * 2 });
  // A point still needs some room around it to be seen.
  const seen = ({ x, y, w, h }) => { const wide = Math.max(w, 24), high = Math.max(h, 24); return { x: x - (wide - w) / 2, y: y - (high - h) / 2, w: wide, h: high }; };
  // How much of a line lies over a rectangle, from 0 to 12 points along it.
  function covers(rect, line) {
    let count = 0;
    if (line) for (let i = 0; i <= 12; i++) { const x = line.from.x + (line.to.x - line.from.x) * i / 12, y = line.from.y + (line.to.y - line.from.y) * i / 12; count += x > rect.x && x < rect.x + rect.w && y > rect.y && y < rect.y + rect.h; }
    return count;
  }

  // The space a drawing takes up, including its outline.
  function outer({ shape, x, y, w, h }) {
    const across = shape === 'circle' ? Math.max(10, w * .12) + w * .04 + 4 : shape === 'box' ? 7 : 0, down = shape === 'circle' ? Math.max(9, h * .2) + h * .04 + 4 : across;
    return { x: x - across, y: y - down, w: w + across * 2, h: h + down * 2 };
  }
  // The direction most of the letters use. The first letter alone is often an English product name.
  function direction(text) {
    const right = (String(text).match(/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/g) || []).length, left = (String(text).match(/[A-Za-z\u00c0-\u024f\u0370-\u052f]/g) || []).length;
    return right > left ? 'rtl' : 'ltr';
  }

  // items: [{ target, note: { w, h } | null }]. Returns one rectangle, or null, for each item.
  // bars: Bebo and his panel, which notes should not cover.
  function placeNotes(items, screen, bars = []) {
    const placed = [], lines = [];
    return items.map(({ target, note, gap: room = GAP }) => {
      if (!note) return null;
      const middle = { x: target.x + target.w / 2, y: target.y + target.h / 2 }, options = [];
      // Try each side, first close by and then further out, and slide along the side.
      for (const far of [0, 1, 2, 3, 4, 5]) {
        const gap = room + far * (note.h + 10);
        for (const slide of [0, .5, -.5, 1, -1]) {
          const along = { x: middle.x - note.w / 2 + slide * note.w, y: middle.y - note.h / 2 + slide * note.h * 1.4 };
          options.push({ x: target.x + target.w + gap, y: along.y }, { x: along.x, y: target.y + target.h + gap }, { x: target.x - gap - note.w, y: along.y }, { x: along.x, y: target.y - gap - note.h });
        }
      }
      let best = null;
      for (const [order, option] of options.entries()) {
        const rect = { x: Math.round(clamp(option.x, EDGE, screen.width - note.w - EDGE)), y: Math.round(clamp(option.y, EDGE, screen.height - note.h - EDGE)), w: note.w, h: note.h };
        const covered = items.reduce((sum, other) => sum + shared(rect, seen(other.target)), 0) + placed.reduce((sum, other) => sum + shared(grown(rect, SPACE), other) * 3, 0) + bars.reduce((sum, bar) => sum + shared(rect, bar) * 3, 0);
        // A line under another note, or across another target, would seem to belong to it.
        const line = link(rect, target), crossed = placed.reduce((sum, other) => sum + covers(grown(other, 2), line), 0) + lines.reduce((sum, other) => sum + covers(grown(rect, 2), other), 0) + items.reduce((sum, other) => sum + (other.target === target ? 0 : covers(other.target, line)), 0);
        const length = line ? Math.hypot(line.to.x - line.from.x, line.to.y - line.from.y) : 0, short = Math.max(0, room - length);
        const score = covered * 100 + crossed * 60 + short * (room > GAP ? 5 : 1) + order + Math.hypot(rect.x - option.x, rect.y - option.y) / 10;
        if (!best || score < best.score) best = { score, rect, line };
      }
      placed.push(best.rect); lines.push(best.line);
      return best.rect;
    });
  }

  // Where Bebo lands to point something out: close to the first target, covering nothing.
  function perch(targets, size, area, others = []) {
    if (!targets.length) return null;
    const first = seen(targets[0]), cx = first.x + first.w / 2, cy = first.y + first.h / 2, options = [];
    for (const gap of [16, 48, 96]) {
      const left = first.x - gap - size, right = first.x + first.w + gap, up = first.y - gap - size, down = first.y + first.h + gap;
      options.push([left, cy - size / 2], [right, cy - size / 2], [cx - size / 2, down], [cx - size / 2, up], [left, down], [right, down], [left, up], [right, up]);
    }
    let best = null;
    for (const [order, [x, y]] of options.entries()) {
      const spot = { x: Math.round(clamp(x, area.x + EDGE, area.x + area.width - size - EDGE)), y: Math.round(clamp(y, area.y + EDGE, area.y + area.height - size - EDGE)), w: size, h: size };
      const score = [...targets.map(seen), ...others].reduce((sum, other) => sum + shared(spot, other), 0) * 10 + order;
      if (!best || score < best.score) best = { score, spot };
    }
    return best.spot;
  }
  // The straight line between a note and its target, cut where it meets each edge.
  function link(note, target, gap = 0) {
    const goal = { x: target.x - gap, y: target.y - gap, w: target.w + gap * 2, h: target.h + gap * 2 };
    if (overlaps(note, goal)) return null;
    const a = { x: note.x + note.w / 2, y: note.y + note.h / 2 }, b = { x: goal.x + goal.w / 2, y: goal.y + goal.h / 2 }, dx = b.x - a.x, dy = b.y - a.y;
    const leave = rect => Math.min(dx ? rect.w / 2 / Math.abs(dx) : Infinity, dy ? rect.h / 2 / Math.abs(dy) : Infinity);
    const start = leave(note), end = 1 - leave(goal);
    return { from: { x: a.x + dx * start, y: a.y + dy * start }, to: { x: a.x + dx * end, y: a.y + dy * end } };
  }
  const api = { placeNotes, perch, overlaps, link, outer, direction };
  if (typeof module !== 'undefined') module.exports = api; else root.GuideLayout = api;
})(globalThis);
