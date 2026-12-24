// Decides whether a drawing still points at the right thing, by comparing grey pictures
// of the screen: a small one of everything, and the row around a target at full sharpness.
// They stay in memory on this computer.
const GRAY = Object.freeze({ width: 320, height: 180 });
const DIFFERENT = 14;   // grey levels, out of 255
const NEAR = { x: 20, y: 14 };   // cells to look at around the target
const HALO = 2;   // a hover colour or shadow may spill this far

function regionChanged(before, after, rect) {
  const size = GRAY.width * GRAY.height;
  if (before?.length !== size || after?.length !== size) return true;
  const left = rect.x / 1000 * GRAY.width, top = rect.y / 1000 * GRAY.height;
  const right = left + rect.w / 1000 * GRAY.width, bottom = top + rect.h / 1000 * GRAY.height;
  const x0 = Math.max(0, Math.floor(left - NEAR.x)), x1 = Math.min(GRAY.width, Math.ceil(right + NEAR.x));
  const y0 = Math.max(0, Math.floor(top - NEAR.y)), y1 = Math.min(GRAY.height, Math.ceil(bottom + NEAR.y));
  const shades = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) shades.push(before[y * GRAY.width + x]);
  if (!shades.length) return true;
  const paper = shades.sort((a, b) => a - b)[shades.length >> 1];
  const isInk = value => Math.abs(value - paper) > DIFFERENT;
  let outsideInk = 0, outsideChanged = 0, insideBefore = 0, insideAfter = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * GRAY.width + x, a = before[i], b = after[i];
    if (x >= left - HALO && x < right + HALO && y >= top - HALO && y < bottom + HALO) { insideBefore += isInk(a); insideAfter += isInk(b); continue; }
    outsideInk += isInk(a) || isInk(b); outsideChanged += Math.abs(a - b) > DIFFERENT;
  }
  // The target itself is gone, for example a menu that closed.
  if (insideBefore >= 4 && insideAfter < insideBefore * .2) return true;
  // Things around the target moved: a scroll, a new page or another window.
  return outsideChanged >= 20 && outsideChanged >= outsideInk * .35;
}

// True when anything at all differs inside the target, even a few letters.
function insideChanged(before, after, rect) {
  const size = GRAY.width * GRAY.height;
  if (before?.length !== size || after?.length !== size) return true;
  const x0 = Math.max(0, Math.floor(rect.x / 1000 * GRAY.width)), x1 = Math.min(GRAY.width, Math.ceil((rect.x + rect.w) / 1000 * GRAY.width));
  const y0 = Math.max(0, Math.floor(rect.y / 1000 * GRAY.height)), y1 = Math.min(GRAY.height, Math.ceil((rect.y + rect.h) / 1000 * GRAY.height));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (Math.abs(before[y * GRAY.width + x] - after[y * GRAY.width + x]) > 3) return true;
  return false;
}

// How alike two pieces of a picture are, whatever their colours. Null when both are empty.
function sameWords(before, after, width, x0, x1, y0, y1) {
  let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const p = before[y * width + x], q = after[y * width + x]; n++; a += p; b += q; aa += p * p; bb += q * q; ab += p * q; }
  const spreadA = Math.sqrt(Math.max(0, aa / n - (a / n) ** 2)), spreadB = Math.sqrt(Math.max(0, bb / n - (b / n) ** 2));
  if (Math.max(spreadA, spreadB) < 6) return null;
  if (Math.min(spreadA, spreadB) < 1) return false;
  return Math.abs((ab / n - a / n * (b / n)) / (spreadA * spreadB)) >= .85;
}
// In a table every row can hold the same button, so the words beside a target show whether
// this is still the same row. The target lies between `from` and `to`. `alone` leaves out
// the words beside it.
function rowChanged(before, after, { w, h, from, to, alone = false }) {
  if (before?.length !== w * h || after?.length !== w * h) return true;
  const TILE = 32, parts = [], middle = Math.max(1, Math.round((to - from) / TILE)), rows = Math.max(1, Math.round(h / TILE));
  for (let i = 0; i < middle; i++) parts.push([from + (to - from) * i / middle, from + (to - from) * (i + 1) / middle, true]);
  if (!alone) for (let x = from; x - TILE >= 0; x -= TILE) parts.push([x - TILE, x, false]);
  if (!alone) for (let x = to; x + TILE <= w; x += TILE) parts.push([x, x + TILE, false]);
  const seen = { target: 0, targetOther: 0, beside: 0, besideOther: 0 };
  for (const [x0, x1, inside] of parts) for (let j = 0; j < rows; j++) {
    const same = sameWords(before, after, w, Math.round(x0), Math.round(x1), Math.round(h * j / rows), Math.round(h * (j + 1) / rows)); if (same === null) continue;
    seen[inside ? 'target' : 'beside']++; if (!same) seen[inside ? 'targetOther' : 'besideOther']++;
  }
  if (seen.target && seen.targetOther >= seen.target / 2) return true;
  // One part alone can be a blinking text cursor.
  return seen.besideOther > 0 && (seen.besideOther === seen.beside || (seen.besideOther >= 2 && seen.besideOther >= seen.beside / 4));
}
module.exports = { regionChanged, insideChanged, rowChanged, GRAY };
