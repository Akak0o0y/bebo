const test = require('node:test');
const assert = require('node:assert/strict');
const { regionChanged, rowChanged, GRAY } = require('../electron/guide-change.cjs');

// A small grey picture of the screen: white page with dark blocks at cell positions.
const page = (...blocks) => { const data = Buffer.alloc(GRAY.width * GRAY.height, 245); for (const [x, y, w, h, shade = 60] of blocks) for (let row = y; row < y + h; row++) data.fill(shade, row * GRAY.width + x, row * GRAY.width + x + w); return data; };
const button = [100, 80, 12, 5];
const target = { x: 100 / GRAY.width * 1000, y: 80 / GRAY.height * 1000, w: 12 / GRAY.width * 1000, h: 5 / GRAY.height * 1000 };
const text = [[90, 70, 40, 2], [90, 92, 34, 2]];

test('an unchanged screen keeps the drawing', () => {
  assert.equal(regionChanged(page(button, ...text), page(button, ...text), target), false);
});
test('a hover colour on the target itself keeps the drawing', () => {
  assert.equal(regionChanged(page(button, ...text), page([...button, 140], ...text), target), false);
});
test('scrolling a nearly empty page makes the drawing out of date', () => {
  assert.equal(regionChanged(page(button), page([100, 68, 12, 5]), target), true);
});
test('scrolling a page of text makes the drawing out of date', () => {
  assert.equal(regionChanged(page(button, ...text), page([100, 72, 12, 5], [90, 62, 40, 2], [90, 84, 34, 2]), target), true);
});
test('a target that disappears makes the drawing out of date', () => {
  assert.equal(regionChanged(page(button, ...text), page(...text), target), true);
});
test('a window covering the target makes the drawing out of date', () => {
  assert.equal(regionChanged(page(button, ...text), page([60, 50, 120, 80, 30]), target), true);
});
test('something moving far away keeps the drawing', () => {
  assert.equal(regionChanged(page(button), page(button, [250, 10, 40, 40]), target), false);
});
test('missing or damaged pictures count as changed, never as proof', () => {
  assert.equal(regionChanged(null, page(button), target), true);
  assert.equal(regionChanged(page(button), Buffer.alloc(3), target), true);
});

// Rows of invented letters at full sharpness: every seed draws other letters, 8 pixels wide.
const letters = (seed, w, h, shade = 40, paper = 245) => { const data = Buffer.alloc(w * h, paper); let n = seed * 7919 + 13; for (let x = 4; x + 7 < w; x += 8) for (let y = 5; y < h - 5; y += 2) { n = (n * 1103515245 + 12345) % 2147483648; for (let i = 0; i < 6; i++) if (n >> (i + 8) & 1) for (const down of [0, 1]) data[(y + down) * w + x + i] = shade; } return data; };
const paste = (into, w, piece, from, pw) => { const data = Buffer.from(into); for (let y = 0; y < piece.length / pw; y++) piece.copy(data, y * w + from, y * pw, (y + 1) * pw); return data; };
const row = { w: 640, h: 24, from: 480, to: 544 }, word = letters(99, 64, 24);
const tableRow = seed => paste(letters(seed, row.w, row.h), row.w, word, row.from, 64);   // The same button in every row.

test('a row that looks the same is the same row', () => { assert.equal(rowChanged(tableRow(1), tableRow(1), row), false); });
test('the same button in another row is noticed', () => { assert.equal(rowChanged(tableRow(1), tableRow(2), row), true); });
test('other words in the target itself are noticed', () => {
  const bare = Buffer.alloc(row.w * row.h, 245); assert.equal(rowChanged(paste(bare, row.w, letters(1, 64, 24), row.from, 64), paste(bare, row.w, letters(2, 64, 24), row.from, 64), row), true);
});
test('a hover colour, even with inverted words, is not another row', () => {
  assert.equal(rowChanged(tableRow(1), paste(tableRow(1), row.w, letters(99, 64, 24, 250, 60), row.from, 64), row), false);
  const shaded = Buffer.from(tableRow(1).map(value => Math.max(0, value - 20))); assert.equal(rowChanged(tableRow(1), shaded, row), false);
});
test('a blinking text cursor in the row is not another row', () => {
  const caret = tableRow(1); for (let y = 4; y < 20; y++) caret[y * row.w + 200] = 0; assert.equal(rowChanged(tableRow(1), caret, row), false);
});
test('an empty row proves nothing, and damaged pictures count as changed', () => {
  const bare = Buffer.alloc(row.w * row.h, 245); assert.equal(rowChanged(bare, bare, row), false); assert.equal(rowChanged(bare, Buffer.alloc(3), row), true);
});
