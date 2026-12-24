const test = require('node:test');
const assert = require('node:assert/strict');
const { workState, asksToLook } = require('../electron/live-work.cjs');
const { GiveWay } = require('../electron/give-way.cjs');
const { AgentSession } = require('../electron/agent-session.cjs');

const call = (name, args) => ({ model: 'gpt-6-luna', usage: { input_tokens: 100, output_tokens: 20 }, output: [{ type: 'function_call', call_id: Math.random().toString(36), name, arguments: JSON.stringify(args) }] });
const worker = (request, execute = async () => ({ status: 'success', summary: 'Observed.', verifies: true, data: {}, artifacts: [], next_actions: [] })) => new AgentSession({ prompt: 'Make it red.', settings: { value: { maxSteps: 15, maxMinutes: 1, maxCostUsd: .5, terminal: 'ask', roots: [] } }, request, runtime: { execute, terminal: { cancel() {} } } });
const step = (type, reason, text = '') => ({ id: 's1', step: 1, action: { type, reason, text, x: 0, y: 0 } });
const base = { prompt: 'Save it', busy: false, message: '', hasError: false, pending: null };

test('the state of a task is one clear phase', () => {
  assert.equal(workState(base).phase, 'idle'); assert.deepEqual(workState({ ...base, busy: true, message: 'Opening Notepad' }), { phase: 'working', id: 'Save it', title: 'Save it', text: 'Opening Notepad' });
  assert.equal(workState({ ...base, pending: step('done', 'Saved.') }).phase, 'done'); assert.equal(workState({ ...base, pending: step('blocked', 'No.') }).phase, 'blocked'); assert.equal(workState({ ...base, pending: step('ask', 'Where?') }).phase, 'question'); assert.equal(workState({ ...base, hasError: true, message: 'It broke.' }).phase, 'problem');
});
test('mouse and keyboard steps can be allowed by voice, commands and file changes need a click', () => {
  for (const type of ['click', 'double_click', 'scroll', 'type', 'key']) assert.equal(workState({ ...base, pending: step(type, 'Press Save', 'CTRL+S') }).spoken, true, type);
  for (const keys of ['ALT+F4', 'CTRL+W', 'DELETE']) assert.equal(workState({ ...base, pending: step('key', 'Press it', keys) }).spoken, false, keys);
  for (const [name, spoken] of [['open_app', true], ['open_path', true], ['open_url', true], ['run_powershell', false], ['write_file', false], ['close_windows', false], ['something_new', false], [undefined, false]]) assert.equal(workState({ ...base, pending: step('tool', 'Do it', 'detail') }, name).spoken, spoken, String(name));
  const shown = workState({ ...base, pending: step('tool', 'Run it', 'Get-Date') }, 'run_powershell'); assert.equal(shown.detail, 'Get-Date'); assert.equal(shown.id, 's1'); assert.equal(shown.text, 'Run it');
});
test('a correction said while the worker is choosing replaces that choice', async () => {
  const bodies = []; let release; const session = worker(body => { bodies.push(body); return bodies.length === 1 ? new Promise(resolve => { release = resolve; }) : Promise.resolve(call('file_info', { path: 'C:\\blue.txt', reason: 'Blue' })); });
  const next = session.next(); await new Promise(resolve => setImmediate(resolve)); assert.equal(session.steer('No, make it blue.'), true); release(call('file_info', { path: 'C:\\red.txt', reason: 'Red' }));
  assert.match((await next).text, /blue/); assert.equal(bodies.length, 2); assert.match(JSON.stringify(bodies[1].input), /make it blue/); session.stop();
});
test('a correction while a step waits for permission withdraws that step', async () => {
  const bodies = []; const session = worker(async body => { bodies.push(body); return call('file_info', { path: bodies.length === 1 ? 'C:\\red.txt' : 'C:\\blue.txt', reason: 'Look' }); });
  await session.next(); session.waiting(); assert.equal(session.steer('Blue, please.'), true); assert.equal(session.pending, null); assert.equal(session.failures, 0); assert.match((await session.next()).text, /blue/); assert.match(JSON.stringify(bodies[1].input), /not done/i); session.stop();
});
test('a finished or stopped task takes no corrections', () => { const session = worker(async () => ({})); session.stop(); assert.equal(session.steer('Blue'), false); const other = worker(async () => ({})); assert.equal(other.steer('  '), false); other.stop(); });
test('giving way to the person is not counted as a failure', async () => {
  let turn = 0; const session = worker(async () => call('desktop_action', { observation_id: 'x', action: 'click', x: ++turn, y: 1, text: '', reason: 'Press' }), async () => { throw Object.assign(Error('The person used the mouse.'), { gaveWay: true }); });
  for (let i = 0; i < 4; i++) { await session.next(); await session.execute(); } assert.equal(session.failures, 0); session.stop();
});

function hands({ moves = [], idle = () => 99 } = {}) {
  let now = 0; const events = [], point = { x: 10, y: 10 };
  const give = new GiveWay({ point: () => ({ ...point }), idle: () => idle(now), now: () => now, sleep: async ms => { now += ms; while (moves.length && moves[0] <= now) { moves.shift(); point.x += 40; } }, onChange: value => events.push(value) });
  return { give, events, time: () => now };
}
test('with the mouse at rest Bebo goes ahead almost at once', async () => { const { give, events, time } = hands(); assert.equal(await give.wait(), 0); assert.deepEqual(events, []); assert.ok(time() <= 250); });
test('while the person moves the mouse Bebo waits until it rests', async () => { const { give, events, time } = hands({ moves: [100, 400, 900, 1500] }); const waited = await give.wait(); assert.deepEqual(events, [true, false]); assert.ok(waited >= 1500 + 1100, String(waited)); assert.equal(waited, time()); });
test('typing also counts as using the computer, but Bebo’s own keys do not', async () => {
  const typing = hands({ idle: now => now < 1000 ? 0 : 5 }); assert.ok(await typing.give.wait() >= 2100, String(typing.time()));
  const own = hands({ idle: () => 0 }); own.give.acted(); assert.equal(await own.give.wait(), 0);
});
test('a picture stays good only when nobody touched the computer, or for a moment after Allow', async () => {
  assert.equal(await hands().give.clear(), true); assert.equal(await hands({ moves: [100] }).give.clear(), false, 'any movement makes it old'); assert.equal(await hands({ moves: [100, 600] }).give.clear({ allowed: true }), true, 'leaving the button');
  assert.equal(await hands({ moves: [100, 900, 1800, 2700, 3600] }).give.clear({ allowed: true }), false); let said = 0; assert.equal(await hands({ moves: [100] }).give.clear({ allowed: true, words: () => said++ }), false, 'a correction counts at once');
});
test('with looking off only a task that was asked for here must ask before a picture', () => {
  assert.equal(asksToLook({ source: 'live', looking: false }, 'observe_screen'), true); for (const [about, tool] of [[{ source: 'live', looking: true }, 'observe_screen'], [{ source: 'desktop', looking: false }, 'observe_screen'], [{ source: 'live', looking: false }, 'read_file']]) assert.equal(asksToLook(about, tool), false);
});
test('Stop ends the waiting', async () => { const stop = new AbortController(), { give, events } = hands({ moves: [100, 300, 500, 700] }); stop.abort(); await assert.rejects(give.wait(stop.signal)); assert.equal(events.at(-1) ?? false, false); });
test('a mouse that never rests does not block a task forever', async () => { const { give } = hands({ moves: Array.from({ length: 5000 }, (_, i) => i * 100) }); await assert.rejects(give.wait(), /using the computer/); });
