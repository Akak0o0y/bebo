const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
// Starts the two real PowerShell helpers, so that a mistake in their C# parts is found here.
// Nothing is photographed, clicked or focused.
const windows = { skip: process.platform !== 'win32', timeout: 60000 };
const run = (file, input) => new Promise((resolve, reject) => {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '../electron', file)], { windowsHide: true }); let out = '', err = '';
  child.stdout.on('data', data => { out += data; }); child.stderr.on('data', data => { err += data; }); child.on('error', reject); child.on('close', code => resolve({ code, err, lines: out.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)) })); child.stdin.end(input);
});
test('the helper that looks starts, answers and refuses what it does not know', windows, async () => {
  const { lines, err } = await run('guide-eyes.ps1', [{ id: 1, op: 'back', from: 0, until: 0 }, { id: 2, op: 'nonsense' }, { id: 3, op: 'back', from: 1, until: Date.now() + 60000 }].map(item => JSON.stringify(item)).join('\n') + '\n'); assert.deepEqual(lines[2], { id: 3, back: true }, 'another program already has the keyboard'); assert.deepEqual(lines[0], { id: 1, back: false }, err); assert.equal(lines[1].id, 2); assert.ok(lines[1].error);
});
test('the target of a step is never a window of Bebo', windows, async () => {
  const { lines: [seen] } = await run('windows.ps1', JSON.stringify({ op: 'inspect' })), front = seen.windows.find(win => win.foreground), target = async own => (await run('windows.ps1', JSON.stringify({ op: 'target', protectedPids: own }))).lines[0].hwnd;
  assert.match(await target([1]), /^-?\d+$/); if (!front) return;
  const behind = await target([front.pid]); assert.ok(!seen.windows.some(win => win.id === behind && win.pid === front.pid), 'a window of the protected program was chosen');
});
