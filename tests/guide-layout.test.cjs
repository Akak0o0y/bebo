const test = require('node:test');
const assert = require('node:assert/strict');
const { placeNotes, overlaps, link, direction, outer } = require('../electron/guide-layout.cjs');
const screen = { width: 1536, height: 864 };
const item = (x, y, w, h, note = { w: 200, h: 48 }) => ({ target: { x, y, w, h }, note });
const inside = rect => rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= screen.width && rect.y + rect.h <= screen.height;

test('a note sits beside its target without covering it', () => {
  const [note] = placeNotes([item(300, 200, 180, 50)], screen);
  assert.ok(inside(note)); assert.equal(overlaps(note, { x: 300, y: 200, w: 180, h: 50 }), false);
});
test('notes stay on the screen next to targets in every corner', () => {
  for (const [x, y] of [[0, 0], [1500, 0], [0, 840], [1500, 840]]) {
    const [note] = placeNotes([item(x, y, 36, 24)], screen);
    assert.ok(inside(note), JSON.stringify({ x, y, note })); assert.equal(overlaps(note, { x, y, w: 36, h: 24 }), false);
  }
});
test('notes for neighbouring buttons cover neither each other nor any target', () => {
  const items = [0, 1, 2, 3].map(i => item(400 + i * 60, 300, 50, 30));
  const notes = placeNotes(items, screen);
  notes.forEach((note, i) => {
    assert.ok(inside(note));
    items.forEach(other => assert.equal(overlaps(note, other.target), false));
    notes.forEach((other, j) => { if (i !== j) assert.equal(overlaps(note, other), false); });
  });
});
test('a note keeps clear of the panel', () => {
  const bar = { x: 488, y: 700, w: 560, h: 120 };
  const [note] = placeNotes([item(700, 660, 100, 30)], screen, [bar]);
  assert.equal(overlaps(note, bar), false);
});
test('a mark without a note gets no note position', () => {
  assert.deepEqual(placeNotes([item(10, 10, 20, 20, null)], screen), [null]);
});
test('a target as large as the screen still gets a visible note', () => {
  const [note] = placeNotes([item(0, 0, 1536, 864)], screen);
  assert.ok(inside(note));
});
test('a line runs from the edge of the note to just outside the target', () => {
  const line = link({ x: 300, y: 100, w: 100, h: 40 }, { x: 100, y: 100, w: 80, h: 40 }, 6);
  assert.deepEqual(line, { from: { x: 300, y: 120 }, to: { x: 186, y: 120 } });
});
test('a slanted line still ends outside the target', () => {
  const target = { x: 100, y: 400, w: 60, h: 30 }, { to } = link({ x: 500, y: 100, w: 120, h: 40 }, target, 6);
  assert.ok(to.x >= 100 - 6.01 && to.x <= 166.01 && to.y >= 394 - .01 && to.y <= 436.01);
  assert.equal(to.x > 100 && to.x < 160 && to.y > 400 && to.y < 430, false);
});
test('a note that touches its target needs no line', () => {
  assert.equal(link({ x: 100, y: 100, w: 100, h: 40 }, { x: 150, y: 120, w: 80, h: 40 }, 6), null);
});
test('a note leaves more room when an arrow has to fit', () => {
  const target = { x: 900, y: 240, w: 140, h: 44 }, note = { w: 180, h: 40 };
  const [near] = placeNotes([{ target, note }], screen), [far] = placeNotes([{ target, note, gap: 64 }], screen);
  assert.equal(near.x - 1040, 26); assert.equal(far.x - 1040, 64);
});
const row = [0, 1, 2, 3, 4, 5].map(i => ({ target: { x: 40 + i * 52, y: 60, w: 40, h: 34 }, note: { w: [170, 170, 232, 96, 92, 198][i], h: 38 }, gap: i % 2 ? 64 : 26 }));
test('notes for a crowded toolbar keep a visible space between each other', () => {
  const notes = placeNotes(row, screen), wide = r => ({ x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 6 });
  notes.forEach((a, i) => notes.forEach((b, j) => { if (i < j) assert.equal(overlaps(wide(a), wide(b)), false, `${i + 1} and ${j + 1}`); }));
});
test('no line runs underneath the note of another drawing', () => {
  const notes = placeNotes(row, screen);
  notes.forEach((note, i) => { const line = link(note, row[i].target, 5); if (!line) return;
    for (let step = 0; step <= 40; step++) { const x = line.from.x + (line.to.x - line.from.x) * step / 40, y = line.from.y + (line.to.y - line.from.y) * step / 40;
      notes.forEach((other, j) => { if (i !== j) assert.equal(x > other.x && x < other.x + other.w && y > other.y && y < other.y + other.h, false, `line ${i + 1} under note ${j + 1}`); }); } });
});
test('Arabic text reads right to left even when it starts with an English word', () => {
  assert.equal(direction('PNG هو نوع من ملفات الصور.'), 'rtl');
  assert.equal(direction('Click File, then Save'), 'ltr'); assert.equal(direction('Search for مرحبا in the box at the top'), 'ltr'); assert.equal(direction('123'), 'ltr'); assert.equal(direction('לחץ כאן'), 'rtl');
});
test('the space a drawing covers includes its outline', () => {
  const mark = { x: 100, y: 100, w: 100, h: 40 }, circle = outer({ ...mark, shape: 'circle' }), box = outer({ ...mark, shape: 'box' });
  assert.ok(circle.x < 90 && circle.y < 91 && circle.x + circle.w > 210); assert.ok(box.x < 96 && box.x > 88);
  assert.deepEqual(outer({ ...mark, shape: 'arrow' }), mark);
});
test('an arrow keeps a readable length at the edge of the screen', () => {
  const notes = placeNotes(row, screen);
  row.forEach(({ target, gap }, i) => { if (gap !== 64) return; const line = link(notes[i], target, 5); assert.ok(line && Math.hypot(line.to.x - line.from.x, line.to.y - line.from.y) >= 40, `arrow ${i + 1}`); });
});

test('a note does not cover a target that is only a point', () => {
  const point = { x: 600, y: 300, w: 0, h: 0 }, near = { x: 690, y: 300, w: 0, h: 0 }, places = placeNotes([{ target: point, note: { w: 160, h: 38 } }, { target: near, note: { w: 160, h: 38 } }], { width: 1536, height: 864 });
  for (const place of places) for (const target of [point, near]) assert.equal(overlaps(place, { x: target.x - 8, y: target.y - 8, w: 16, h: 16 }), false, JSON.stringify(places));
});
const { perch } = require('../electron/guide-layout.cjs');
const area = { x: 0, y: 0, width: 1536, height: 816 }, hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
test('Bebo lands close beside the first target and covers no target and no panel', () => {
  const panel = { x: 560, y: 40, w: 420, h: 150 };
  for (const targets of [[{ x: 700, y: 400, w: 120, h: 40 }], [{ x: 4, y: 4, w: 60, h: 30 }], [{ x: 1470, y: 780, w: 60, h: 30 }], [{ x: 700, y: 200, w: 80, h: 30 }, { x: 790, y: 200, w: 80, h: 30 }, { x: 610, y: 200, w: 80, h: 30 }], [{ x: 0, y: 0, w: 0, h: 0 }]]) {
    const spot = perch(targets, 84, area, [panel]); assert.equal(spot.w, 84); assert.equal(spot.h, 84);
    for (const target of targets) if (target.w) assert.equal(hits(spot, target), false, JSON.stringify({ spot, target })); assert.equal(hits(spot, panel), false, JSON.stringify(spot));
    assert.ok(spot.x >= 0 && spot.y >= 0 && spot.x + 84 <= area.width && spot.y + 84 <= area.height); const [first] = targets; assert.ok(Math.hypot(spot.x + 42 - first.x - first.w / 2, spot.y + 42 - first.y - first.h / 2) < 260);
  }
});
test('a target as large as the screen still gets a Bebo inside the screen', () => { const spot = perch([{ x: 0, y: 0, w: 1536, h: 816 }], 84, area, []); assert.ok(spot.x >= 0 && spot.x + 84 <= 1536 && spot.y >= 0 && spot.y + 84 <= 816); });
test('nothing to point at means no landing place', () => assert.equal(perch([], 84, area, []), null));
test('written notes keep clear of both the panel and Bebo', () => {
  const target = { x: 700, y: 300, w: 100, h: 40 }, bars = [{ x: 820, y: 280, w: 84, h: 84 }, { x: 560, y: 40, w: 420, h: 200 }]; const [note] = placeNotes([{ target, note: { w: 180, h: 44 } }], { width: 1536, height: 864 }, bars); for (const bar of bars) assert.equal(hits(note, bar), false, JSON.stringify(note));
});
