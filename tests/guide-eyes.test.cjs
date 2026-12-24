const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { GuideEyes, pictureSize, readControls, rowAround } = require('../electron/guide-eyes.cjs');
const { GRAY } = require('../electron/guide-change.cjs');

const area = { x: 1920, y: 0, width: 1920, height: 1080 };
const display = { id: 7, area };

// A stand-in helper speaking the same line protocol as guide-eyes.ps1.
function helper(t, body) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-eyes-')), 'helper.cjs');
  fs.writeFileSync(file, `const say=v=>process.stdout.write(JSON.stringify(v)+'\\n');let n=0;require('node:readline').createInterface({input:process.stdin}).on('line',l=>{const q=JSON.parse(l);n++;${body}});`);
  const children = []; const eyes = new GuideEyes({ start: () => { const child = spawn(process.execPath, [file], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); children.push(child); return child; }, lookMs: 1500, glanceMs: 1500 });
  t.after(() => { eyes.stop(); fs.rmSync(path.dirname(file), { recursive: true, force: true }); });
  return { eyes, children };
}
const gray = Buffer.alloc(GRAY.width * GRAY.height, 9).toString('base64');

test('positions are measured from the edge of the looked-at screen, from 0 to 1000', () => {
  const [found] = readControls([{ kind: 'Button', name: 'Crop', x: 2112, y: 108, w: 192, h: 54 }], area);
  assert.deepEqual(found, { id: 'c1', kind: 'Button', name: 'Crop', x: 100, y: 100, w: 100, h: 50 });
});

test('controls that are nameless, tiny, elsewhere or larger than half the screen are left out', () => {
  const ok = { kind: 'Button', name: 'Ok', x: 2000, y: 100, w: 80, h: 30 };
  const list = readControls([ok, { ...ok, name: ' ' }, { ...ok, w: 2 }, { ...ok, x: 0 }, { ...ok, x: 1920, y: 0, w: 1920, h: 1000 }, { ...ok, x: 'a' }, null, ok], area);
  assert.deepEqual(list.map(item => item.id), ['c1']);
});

test('a control cut off by the screen edge is trimmed to its visible part', () => {
  const [found] = readControls([{ kind: 'Button', name: 'Edge', x: 3820, y: 1060, w: 400, h: 100 }], area);
  assert.ok(found.x + found.w <= 1000 && found.y + found.h <= 1000);
});

test('a full HD picture is not shrunk; a larger one is, keeping its shape', () => {
  assert.deepEqual(pictureSize({ width: 1920, height: 1080 }), { width: 1920, height: 1080 });
  const large = pictureSize({ width: 3840, height: 2160 });
  assert.ok(large.width <= 2048 && Math.ceil(large.width / 32) * Math.ceil(large.height / 32) <= 2500);
  assert.ok(Math.abs(large.width / large.height - 16 / 9) < .01);
});

test('a look returns the picture, the comparison picture and the controls', async t => {
  const { eyes } = helper(t, `say({id:q.id,image:'SlBFRw==',gray:'${gray}',controls:[{kind:'Button',name:'Crop',x:2112,y:108,w:192,h:54}]})`);
  const look = await eyes.look(display, ['12']);
  assert.equal(look.image, 'SlBFRw=='); assert.equal(look.gray.length, GRAY.width * GRAY.height); assert.equal(look.controls[0].id, 'c1'); assert.equal(look.display, display);
});

test('the picture for a spoken question is small, has a size limit and asks for nothing else', async t => {
  const { eyes } = helper(t, `say(q.op==='snap'&&q.picture.width===1536&&q.picture.height===864&&q.limit===1000&&q.skip===undefined?{id:q.id,image:'SlBFRw=='}:{id:q.id})`);
  assert.deepEqual(await eyes.snap(display, 1000), { image: 'SlBFRw==' }); await assert.rejects(eyes.snap(display, 5), /could not look/i);
});
test('the keyboard goes back through the helper, for one window and for a short time only', async t => {
  const { eyes } = helper(t, `say({id:q.id,back:q.op==='back'&&q.from===42&&q.until>Date.now()&&q.until<=Date.now()+700})`);
  assert.equal(await eyes.back(42, 700), true); assert.equal(await eyes.back(43, 700), false);
});

test('one helper serves many looks', async t => {
  const { eyes, children } = helper(t, `say({id:q.id,gray:'${gray}',n})`);
  await eyes.glance(display); await eyes.glance(display); assert.equal(children.length, 1);
});

test('a helper that hangs is ended, and the next look starts a new one', async t => {
  const { eyes, children } = helper(t, `if(q.op==='look')return;say({id:q.id,gray:'${gray}'})`);
  await assert.rejects(eyes.look(display, []), /could not look/i);
  assert.equal((await eyes.glance(display)).gray.length, GRAY.width * GRAY.height); assert.equal(children.length, 2);
});

test('a helper that dies reports a readable problem', async t => {
  const { eyes } = helper(t, 'process.exit(3)');
  await assert.rejects(eyes.look(display, []), /could not look/i);
});

test('a refusal from Windows is passed on in plain words', async t => {
  const { eyes } = helper(t, `say({id:q.id,error:'denied'})`);
  await assert.rejects(eyes.look(display, []), /did not let Bebo see/i);
});

test('stopping ends the helper and settles a waiting look', async t => {
  const { eyes, children } = helper(t, '');
  const waiting = assert.rejects(eyes.look(display, [])); await new Promise(resolve => setTimeout(resolve, 60)); eyes.stop(); await waiting;
  if (children[0].exitCode === null && children[0].signalCode === null) await new Promise(resolve => children[0].once('exit', resolve));
  assert.ok(children[0].killed);
});

test('a glance compares the whole row of each target at full sharpness', async t => {
  const { eyes } = helper(t, `const w=q.strips[2],h=q.strips[3],a=Buffer.alloc(w*h,245),b=Buffer.from(a);for(let i=0;i<a.length;i++)if((i*7919)%5<2)b[i]=30;say({id:q.id,gray:'${gray}',strips:[0,{before:a.toString('base64'),after:b.toString('base64')},null]})`);
  const place = { x: 500, y: 500, w: 40, h: 20 }, found = await eyes.glance(display, [place, place, place]);
  assert.equal(found.gray.length, GRAY.width * GRAY.height); assert.deepEqual(found.moved, [false, true, true]);
});
test('for a name found only once, the words beside the target do not count', async t => {
  const strip = (from, to) => `const w=q.strips[2],h=q.strips[3],a=Buffer.alloc(w*h,245);for(let i=0;i<a.length;i++)if((i*7919)%5<2)a[i]=30;const b=Buffer.from(a);for(let i=0;i<b.length;i++){const x=i%w;if(x>=w*${from}&&x<w*${to})b[i]=(i*104729)%7<3?20:240}say({id:q.id,gray:'${gray}',strips:[{before:a.toString('base64'),after:b.toString('base64')}]})`;
  const place = { x: 500, y: 500, w: 40, h: 20, unique: true };
  const beside = helper(t, strip(0, .35)); assert.deepEqual((await beside.eyes.glance(display, [place])).moved, [false]); assert.deepEqual((await beside.eyes.glance(display, [{ ...place, unique: false }])).moved, [true]);
  const inside = helper(t, strip(.35, .65)); assert.deepEqual((await inside.eyes.glance(display, [place])).moved, [true]);
});
test('a row reaches to both sides of the target and stays inside the screen', () => {
  const middle = rowAround({ x: 500, y: 500, w: 40, h: 20 }, area); assert.ok(middle.x < 960 - 300 && middle.x + middle.w > 1037 + 300); assert.ok(middle.from + middle.x >= 959 && middle.to + middle.x <= 1038);
  for (const place of [{ x: 0, y: 0, w: 0, h: 0 }, { x: 1000, y: 1000, w: 0, h: 0 }, { x: 0, y: 0, w: 1000, h: 1000 }]) { const r = rowAround(place, area); assert.ok(r.x >= 0 && r.y >= 0 && r.w > 0 && r.h >= 20 && r.h <= 96 && r.x + r.w <= 1920 && r.y + r.h <= 1080, JSON.stringify(r)); assert.ok(r.from >= 0 && r.to <= r.w && r.to > r.from); }
});
