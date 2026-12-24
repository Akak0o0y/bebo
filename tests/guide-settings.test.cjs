const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { GuideSettings, claimShortcut, SHORTCUTS } = require('../electron/guide-settings.cjs');

test('the look-at-my-screen choice survives a restart', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-guide-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  assert.equal(new GuideSettings(directory).value.looking, true);
  new GuideSettings(directory).update({ looking: false });
  assert.equal(new GuideSettings(directory).value.looking, false);
});
test('a damaged settings file that cannot be trusted keeps the screen private', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-guide-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.writeFileSync(path.join(directory, 'guide.json'), '{"looking":fal');
  assert.equal(new GuideSettings(directory).value.looking, false);
});
test('a choice that cannot be saved still counts until Bebo closes', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-guide-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const settings = new GuideSettings(directory); fs.mkdirSync(path.join(directory, 'guide.json'));   // A folder in the way makes the save fail.
  assert.throws(() => settings.update({ looking: false })); assert.equal(settings.value.looking, false);
});
test('unknown or wrongly typed settings are refused', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-guide-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const settings = new GuideSettings(directory);
  for (const patch of [{ looking: 'yes' }, { other: true }, null]) assert.throws(() => settings.update(patch));
});
test('the first free shortcut is used, and Skydive keeps its own', () => {
  const taken = new Set([SHORTCUTS[0].keys]);
  assert.equal(claimShortcut(keys => !taken.has(keys)), SHORTCUTS[1].label);
  for (const { keys } of SHORTCUTS) assert.doesNotMatch(keys, /Space/);
});
test('when every shortcut is taken the person can be told', () => { assert.equal(claimShortcut(() => false), ''); });
test('a shortcut that throws counts as taken', () => { let n = 0; assert.equal(claimShortcut(() => { if (!n++) throw Error('bad'); return true; }), SHORTCUTS[1].label); });

test('voice choices are saved, and anything unknown falls back to the careful choice', t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-live-settings-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const settings = new GuideSettings(folder); assert.deepEqual(settings.value, { looking: true, agreed: false, corner: true, quality: 'economy', voice: 'marin' });
  settings.update({ agreed: true, quality: 'best', voice: 'cedar', corner: false }); assert.deepEqual(new GuideSettings(folder).value, { looking: true, agreed: true, corner: false, quality: 'best', voice: 'cedar' });
  for (const bad of [{ quality: 'huge' }, { voice: 'x' }, { agreed: 'yes' }, { other: true }]) assert.throws(() => settings.update(bad));
  fs.writeFileSync(settings.file, JSON.stringify({ looking: true, agreed: 'yes', quality: 'huge', voice: 7 })); assert.deepEqual(new GuideSettings(folder).value, { looking: true, agreed: false, corner: true, quality: 'economy', voice: 'marin' });
  fs.writeFileSync(settings.file, 'broken'); const unsure = new GuideSettings(folder).value; assert.equal(unsure.looking, false); assert.equal(unsure.agreed, false);
});
