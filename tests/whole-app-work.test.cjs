const { test } = require('node:test');
const assert = require('node:assert/strict');
const boot = require('./whole-app.cjs');
// The whole main program with stand-ins, one situation after another.
const look = { name: 'observe_screen' }, press = { name: 'desktop_action', args: { action: 'click', x: 700, y: 400, text: '', reason: 'Click Send' } }, ask = { name: 'ask_user', args: { question: 'What next?' } };
const situation = (name, options, run) => test(name, async () => { const sim = await boot(options); try { await run(sim); } finally { await sim.close(); } });
const start = async (sim, request = 'Send the mail') => { sim.connect(); sim.tool('do_on_computer', { request }); };
const allow = async sim => { await sim.phase('approval'); sim.live('allow', sim.state().work.id); };

situation('an allowed click is done at once when the person only leaves the button', { script: [look, press, look, ask] }, async sim => {
  await start(sim); await allow(sim); sim.move(700); await sim.until(() => sim.actions.length, 'the click'); assert.equal(sim.actions[0].looks, 1); assert.equal(sim.actions[0].target, sim.app);
});
situation('an allowed click is not done on an old picture after the person worked on', { script: [look, press, look, ask] }, async sim => {
  await start(sim); await allow(sim); sim.move(4300); await sim.phase('question', 12000); assert.equal(sim.actions.length, 0); assert.equal(sim.captures.length, 2, 'he looked again');
});
situation('a correction while Bebo waits for the mouse stops the step he was about to do', { script: [look, press, ask] }, async sim => {
  await start(sim); await allow(sim); sim.move(1000); await sim.pause(500); assert.equal(sim.state().waiting, true); sim.tool('change_task', { change: 'No, press Cancel instead' }); assert.equal(sim.actions.length, 0);
  await sim.phase('question'); assert.equal(sim.actions.length, 0); assert.match(JSON.stringify(sim.requests.at(-1).input), /press Cancel instead/);
});
situation('in screen mode an automatic step also needs a new picture after a wait', { work: { mode: 'screen' }, assistant: { autoActions: ['click'] }, script: [{ type: 'click', x: 700, y: 400 }, { type: 'ask' }] }, async sim => {
  await start(sim); await sim.until(() => sim.captures.length, 'the first picture'); sim.move(1500); await sim.phase('question'); assert.equal(sim.actions.length, 0); assert.equal(sim.captures.length, 2);
});
situation('in screen mode Stop also ends the wait for the mouse', { work: { mode: 'screen' }, script: [{ type: 'click', x: 700, y: 400 }] }, async sim => {
  await start(sim); await allow(sim); sim.move(0); await sim.until(() => sim.state().waiting, 'waiting'); sim.live('stop'); await sim.pause(200); await start(sim, 'Something else'); await sim.pause(50); assert.equal(sim.result().status, 'started', JSON.stringify(sim.result()));
});
situation('a main window on the taskbar keeps its button while Bebo works and after Stop', { script: [look, look] }, async sim => {
  sim.dashboard.small = true; await start(sim); await sim.until(() => sim.captures.length, 'a picture'); assert.equal(sim.dashboard.visible, true); sim.live('stop'); assert.equal(sim.dashboard.visible, true, 'its taskbar button is there'); assert.equal(sim.dashboard.small, true);
});

// Findings of the second review ----------------------------------------
const off = { guide: { looking: false } }, pictures = sim => JSON.stringify(sim.requests.at(-1).input).split('input_image').length - 1;
situation('with looking off, a picture allowed in the main window is still only that one picture', { ...off, script: [look, look, ask] }, async sim => {
  await start(sim); await sim.phase('approval'); void sim.invoke('approve', sim.state().work.id).catch(() => {}); await sim.until(() => sim.captures.length, 'the allowed picture'); await sim.phase('approval'); await sim.pause(300); assert.equal(sim.captures.length, 1); assert.equal(sim.state().work.phase, 'approval', 'Bebo still says how his task goes');
});
situation('with looking off, an answer given in the main window allows no picture', { ...off, script: [ask, look, ask] }, async sim => {
  await start(sim); await sim.phase('question'); void sim.invoke('answer', sim.state().work.id, 'Downloads').catch(() => {}); await sim.phase('approval'); await sim.pause(200); assert.equal(sim.captures.length, 0);
});
situation('turning looking off stops a task that works from pictures', { work: { mode: 'screen' }, assistant: { autoActions: ['scroll'] }, script: [{ type: 'scroll', x: 500, y: 500, text: 'down' }] }, async sim => {
  await start(sim); await sim.until(() => sim.requests.length, 'the first request'); sim.live('setting', { looking: false }); const { length } = sim.captures; await sim.phase('problem'); assert.match(sim.state().work.text, /looking/i); await sim.pause(1500); assert.equal(sim.captures.length, length); assert.equal(sim.state().talk.link, 'on');
});
situation('turning looking off takes the last picture out of the task', { script: [look, ask, ask] }, async sim => {
  await start(sim); await sim.phase('question'); assert.equal(pictures(sim), 1); const before = sim.requests.length; sim.live('setting', { looking: false }); sim.live('answer', 'Go on'); await sim.until(() => sim.requests.length > before, 'the next request'); assert.equal(pictures(sim), 0); assert.match(JSON.stringify(sim.requests.at(-1).input), /turned looking off/);
});
situation('a task from the main window keeps its pictures when looking is turned off', { script: [look, ask, ask] }, async sim => {
  void sim.invoke('plan', 'Look around').catch(() => {}); await sim.until(() => sim.requests.length > 1, 'the second request'); await sim.pause(80); sim.live('setting', { looking: false }); const pending = sim.dashboard.webContents.sent.filter(([name]) => name === 'bebo:task-state').at(-1)[1].pending; void sim.invoke('answer', pending.id, 'Go on').catch(() => {}); await sim.until(() => sim.requests.length > 2, 'the third request'); assert.equal(pictures(sim), 1);
});
situation('several corrections of the same step do not end the task', { ...off, script: [look, look, look, look] }, async sim => {
  await start(sim); for (const change of ['Use Outlook', 'And copy Sara', 'And be quick']) { await sim.phase('approval'); const { id } = sim.state().work; sim.tool('change_task', { change }); await sim.until(() => sim.state().work.id !== id && ['approval', 'problem'].includes(sim.state().work.phase), 'the next proposal'); assert.equal(sim.state().work.phase, 'approval', sim.state().work.text); }
});

// Found on GitHub's machine: a closed Bebo still took a picture and sent it ---------
for (const [mode, script, wait] of [['screen', [{ type: 'click', x: 700, y: 400 }], 0], ['adaptive', [look], 60]]) situation(`closing Bebo in the middle of a task takes and sends no more pictures (${mode} mode)`, { work: { mode }, script }, async sim => {
  await start(sim); await sim.phase('working'); if (wait) { await sim.until(() => sim.requests.length, 'the first request'); await sim.pause(wait); }
  const before = { pictures: sim.captures.length, requests: sim.requests.length }; await sim.close(); await sim.pause(900); assert.deepEqual({ pictures: sim.captures.length, requests: sim.requests.length }, before);
});
