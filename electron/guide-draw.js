const { placeNotes, link, outer, direction } = window.GuideLayout;
const lines = document.getElementById('lines'), notes = document.getElementById('notes');
let shown = '', since = 0;
const n = value => Math.round(value * 10) / 10;

function outline({ shape, x, y, w, h }) {
  if (shape === 'underline') { const base = y + h + 4, wave = Math.min(4, w / 20); return `M${n(x)} ${n(base)}Q${n(x + w * .25)} ${n(base - wave)} ${n(x + w * .5)} ${n(base)}T${n(x + w)} ${n(base)}`; }
  if (shape === 'circle') {
    // Slightly past a full turn, like a quick loop with a marker.
    const cx = x + w / 2, cy = y + h / 2, rx = w / 2 + Math.max(10, w * .12), ry = h / 2 + Math.max(9, h * .2), steps = 40;
    return Array.from({ length: steps + 1 }, (_, i) => { const turn = -2.2 + i / steps * Math.PI * 2.12, wide = 1 + i / steps * .05; return `${i ? 'L' : 'M'}${n(cx + Math.cos(turn) * rx * wide)} ${n(cy + Math.sin(turn) * ry * wide)}`; }).join('');
  }
  if (shape === 'box') { const p = 5, r = Math.min(8, h / 2), l = x - p, t = y - p, right = x + w + p, b = y + h + p; return `M${n(l + r)} ${n(t)}H${n(right - r)}Q${n(right)} ${n(t)} ${n(right)} ${n(t + r)}V${n(b - r)}Q${n(right)} ${n(b)} ${n(right - r)} ${n(b)}H${n(l + r)}Q${n(l)} ${n(b)} ${n(l)} ${n(b - r)}V${n(t + r)}Q${n(l)} ${n(t)} ${n(l + r)} ${n(t)}Z`; }
  return '';
}
function arrow(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy) || 1, bend = Math.min(18, length * .16);
  const mid = { x: (from.x + to.x) / 2 - dy / length * bend, y: (from.y + to.y) / 2 + dx / length * bend };
  const angle = Math.atan2(to.y - mid.y, to.x - mid.x), tip = side => `${n(to.x - Math.cos(angle + side) * 15)} ${n(to.y - Math.sin(angle + side) * 15)}`;
  return [`M${n(from.x)} ${n(from.y)}Q${n(mid.x)} ${n(mid.y)} ${n(to.x)} ${n(to.y)}`, `M${tip(.5)}L${n(to.x)} ${n(to.y)}L${tip(-.5)}`];
}
function stroke(shape, kind = '') {
  if (!shape) return [];
  return ['halo', 'ink'].map(layer => { const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', shape); path.setAttribute('class', `${layer} ${kind}`); path.setAttribute('pathLength', '1'); return path; });
}
// Where an arrow without words starts: from the roomier side of the screen.
function tail({ x, y, w, h }) {
  const cx = x + w / 2, cy = y + h / 2, sx = cx < innerWidth / 2 ? 1 : -1, sy = cy < innerHeight / 2 ? 1 : -1;
  return { x: cx + sx * (w / 2 + 70), y: cy + sy * (h / 2 + 60), w: 0, h: 0 };
}

function draw(scene) {
  if (!scene) { document.body.classList.add('away'); shown = ''; return; }
  document.body.classList.remove('away');
  // Bebo's panel often resizes a moment after an answer, which draws the same scene once more.
  if (scene.key !== shown) { shown = scene.key; since = performance.now(); }
  const fresh = performance.now() - since < 150;
  const boxes = scene.marks.map(mark => {
    if (!mark.text) return null;
    const note = document.createElement('div'), words = document.createElement('span'); note.className = fresh ? 'note new' : 'note'; note.dir = direction(mark.text); words.textContent = mark.text;
    if (scene.total > 1) { const number = document.createElement('b'); number.textContent = mark.id; note.append(number); }
    note.append(words); return note;
  });
  notes.replaceChildren(...boxes.filter(Boolean));
  const places = placeNotes(scene.marks.map((mark, i) => ({ target: outer(mark), gap: ['arrow', 'note'].includes(mark.shape) ? 64 : undefined, note: boxes[i] && { w: boxes[i].offsetWidth, h: boxes[i].offsetHeight } })), { width: innerWidth, height: innerHeight }, scene.bars);
  const halos = [], inks = [], add = paths => { if (paths.length) { halos.push(paths[0]); inks.push(paths[1]); } };
  scene.marks.forEach((mark, i) => {
    const place = places[i]; if (place) { boxes[i].style.left = `${place.x}px`; boxes[i].style.top = `${place.y}px`; }
    add(stroke(outline(mark)));
    const pointing = ['arrow', 'note'].includes(mark.shape), from = place || (pointing && tail(mark));
    const line = from && link(from, outer(mark), pointing ? 5 : 0);
    if (!line) return;
    if (pointing) for (const part of arrow(line.from, line.to)) add(stroke(part)); else add(stroke(`M${n(line.from.x)} ${n(line.from.y)}L${n(line.to.x)} ${n(line.to.y)}`, 'link'));
  });
  lines.setAttribute('class', fresh ? 'new' : ''); lines.replaceChildren(...halos, ...inks);
}
window.addEventListener('bebo-guide-scene', event => draw(event.detail));
