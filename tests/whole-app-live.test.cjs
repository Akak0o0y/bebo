const { test } = require('node:test');
const assert = require('node:assert/strict');
const boot = require('./whole-app.cjs');
// The whole main program with stand-ins, one situation after another.
const look = { name: 'observe_screen' }, press = { name: 'desktop_action', args: { action: 'click', x: 700, y: 400, text: '', reason: 'Click Send' } }, ask = { name: 'ask_user', args: { question: 'What next?' } };
const situation = (name, options, run) => test(name, async () => { const sim = await boot(options); try { await run(sim); } finally { await sim.close(); } });
const start = async (sim, request = 'Send the mail') => { sim.connect(); sim.tool('do_on_computer', { request }); };
const allow = async sim => { await sim.phase('approval'); sim.live('allow', sim.state().work.id); };

situation('Call Bebo brings him out of his corner and keeps the talk', { script: [ask] }, async sim => {
  sim.connect(); sim.live('place', 'corner'); assert.equal(sim.state().place, 'corner'); await sim.invoke('guide:open'); assert.equal(sim.state().place, 'stage'); assert.equal(sim.state().talk.link, 'on');
  await sim.invoke('guide:open'); assert.equal(sim.state().talk.link, 'on', 'a second press changes nothing');
});
situation('the microphone in the main window ends the live talk, so only one of them hears', { script: [ask] }, async sim => { sim.connect(); await sim.invoke('avatar-state', 'thinking'); assert.equal(sim.state().talk.link, 'on'); await sim.invoke('avatar-state', 'listening'); assert.equal(sim.state().talk.link, 'off'); });
situation('with looking off a task asks before it takes a picture', { guide: { looking: false }, script: [look, ask] }, async sim => {
  await start(sim); await sim.phase('approval'); assert.equal(sim.captures.length, 0); assert.match(sim.state().work.detail, /picture/i); assert.equal(sim.state().work.spoken, true); await allow(sim); await sim.phase('question'); assert.equal(sim.captures.length, 1);
});
situation('with looking off a task in screen mode explains that it needs pictures', { guide: { looking: false }, work: { mode: 'screen' }, script: [{ type: 'ask' }] }, async sim => { await start(sim); await sim.pause(50); assert.match(sim.result().problem, /look/i); assert.equal(sim.captures.length, 0); });
situation('a task from the main window follows its own settings', { guide: { looking: false }, script: [look, ask] }, async sim => { void sim.invoke('plan', 'Look around').catch(() => {}); await sim.until(() => sim.captures.length, 'a picture'); });

situation('after an answer the keyboard goes back to the app the person came from', { script: [ask, ask] }, async sim => {
  await start(sim); await sim.phase('question'); sim.live('keyboard', true); assert.equal(sim.front, sim.bebo.id); sim.live('answer', 'Downloads'); await sim.until(() => sim.front === sim.app, 'the keyboard', 1500);
});
situation('Don’t and Stop the task end the task and nothing else', { script: [ask] }, async sim => {
  await start(sim); await sim.phase('question'); sim.live('keyboard', true); sim.live('refuse'); assert.equal(sim.state().work.phase, 'idle'); assert.equal(sim.state().talk.link, 'on'); await sim.until(() => sim.front === sim.app, 'the keyboard', 1500);
  await start(sim); await sim.phase('question'); sim.live('stop'); assert.equal(sim.state().talk.link, 'off', 'the Stop button ends everything');
});
situation('after a voice was chosen the keyboard goes back', { script: [ask] }, async sim => { sim.live('keyboard', true); assert.equal(sim.front, sim.bebo.id); sim.live('setting', { voice: 'cedar' }); await sim.until(() => sim.front === sim.app, 'the keyboard', 1500); });
situation('an open typing box keeps the keyboard', { script: [ask, ask] }, async sim => {
  await start(sim); await sim.phase('question'); sim.live('type', true); sim.live('answer', 'Downloads'); sim.live('setting', { voice: 'cedar' }); await sim.pause(150); assert.equal(sim.front, sim.bebo.id);
});
situation('the target of a step is never Bebo’s own window', { script: [look, press, ask] }, async sim => { await start(sim); sim.live('type', true); await sim.until(() => sim.captures.length, 'a picture'); assert.equal(sim.front, sim.bebo.id, 'the person can go on typing'); assert.equal(sim.captures[0], String(sim.app)); });
situation('only opening the typing box or a card moves the cursor there', { script: [ask] }, async sim => {
  const focus = () => sim.sent('bebo:live-focus').length; sim.live('type', true); assert.equal(focus(), 1); sim.live('keyboard', true); assert.equal(focus(), 1, 'a click into the answer or the voice list keeps its own cursor');
});
situation('the first card can be used from the keyboard', { guide: { agreed: false }, script: [ask] }, async sim => {
  await sim.shortcuts[Object.keys(sim.shortcuts).find(keys => /J$/.test(keys))](); await sim.pause(20); assert.equal(sim.state().asking, true); assert.equal(sim.front, sim.bebo.id); assert.equal(sim.sent('bebo:live-focus').length, 1);
  sim.live('agree', true); assert.equal(sim.state().talk.link, 'calling'); await sim.until(() => sim.front === sim.app, 'the keyboard', 1500);
});
situation('notes and problems leave when Bebo is sent to his corner, or put away', { script: [ask] }, async sim => {
  sim.connect(); const id = sim.sent('bebo:live-call').at(-1); sim.live('lost', { id }); assert.match(sim.state().talk.note, /./); sim.live('place', 'corner'); assert.equal(sim.state().talk.note, '');
  sim.live('place', 'stage'); sim.live('answer', 'x'); assert.match(sim.state().problem, /./); sim.live('dismiss'); assert.equal(sim.state().problem, '');
});
situation('turning looking off during a talk takes the last picture back', { script: [ask] }, async sim => {
  sim.connect(); sim.voice({ type: 'input_audio_buffer.speech_started', item_id: 'u' }); sim.voice({ type: 'input_audio_buffer.speech_stopped', item_id: 'u' }); await sim.until(() => sim.events().some(event => event.type === 'response.create'), 'an answer'); sim.live('setting', { looking: false }); assert.equal(sim.events().at(-1).type, 'conversation.item.delete');
});
situation('an answer written during a talk does not come back after goodbye', { script: [{ reply: 'Click Crop.', marks: [], more_steps: false, task: '' }] }, async sim => {
  sim.connect(); sim.tool('show_on_screen', { question: 'Where is Crop?' }); await sim.until(() => sim.state().guide.phase === 'answered', 'the answer'); sim.live('quiet'); assert.equal(sim.state().guide.phase, 'idle');
});

// Findings of the second review ----------------------------------------
const auto = { assistant: { autoActions: ['click'] } };
situation('Bebo waits while words stand in the typing box, and then says that it needs a click again', { ...auto, script: [look, press, look, press, ask] }, async sim => {
  await start(sim); sim.live('type', true); sim.live('draft', true); assert.equal(sim.state().keys, true); await sim.pause(1900); assert.equal(sim.actions.length, 0); assert.equal(sim.state().waiting, true); assert.equal(sim.front, sim.bebo.id);
  sim.live('ask', 'Go on'); sim.live('draft', false); await sim.phase('question'); assert.equal(sim.actions.length, 1); assert.equal(sim.actions[0].looks, 2, 'on a new picture'); assert.equal(sim.state().typing, true); assert.equal(sim.state().keys, false);
});
situation('Allow counts at once, even with words left in the typing box', { script: [look, press, ask] }, async sim => { await start(sim); await sim.phase('approval'); sim.live('type', true); sim.live('draft', true); sim.live('allow', sim.state().work.id); await sim.until(() => sim.actions.length, 'the click', 2500); });
situation('a typing box that is opened during a step gets the keyboard after it', { ...auto, script: [look, press, ask] }, async sim => { await start(sim); await sim.until(() => sim.actions.length, 'the click'); sim.live('type', true); assert.notEqual(sim.front, sim.bebo.id); await sim.until(() => sim.front === sim.bebo.id, 'the keyboard', 1500); });
for (const [way, end] of Object.entries({
  'the stop shortcut': sim => sim.shortcuts['Control+Alt+Escape'](), 'Stop in the main window': sim => sim.invoke('stop'), 'the voice': sim => sim.tool('stop_task', {}),
  'an answer by voice': sim => { sim.voice({ type: 'input_audio_buffer.speech_started', item_id: 'u' }); sim.voice({ type: 'input_audio_buffer.speech_stopped', item_id: 'u' }); sim.tool('answer_task', { answer: 'Downloads' }); },
})) situation(`the keyboard goes back when a question ends with ${way}`, { script: [ask, { name: 'observe_screen' }, ask] }, async sim => { await start(sim); await sim.phase('question'); sim.live('keyboard', true); await sim.pause(20); assert.equal(sim.front, sim.bebo.id); void end(sim); await sim.until(() => sim.front === sim.app, 'the keyboard', 1500); });
situation('talking with Bebo ends a dictation that still runs', { script: [ask] }, async sim => {
  void sim.invoke('talk').catch(() => {}); await sim.pause(100); await sim.shortcuts[Object.keys(sim.shortcuts).find(keys => /J$/.test(keys))](); await sim.pause(1200); assert.equal(sim.state().talk.link, 'calling'); assert.equal(sim.requests.length, 0, 'the words started no task'); assert.equal(sim.state().work.phase, 'idle');
});
situation('talking with Bebo ends a recording in the main window, but no task', { script: [ask] }, async sim => {
  const stopped = () => sim.dashboard.webContents.sent.filter(([name]) => name === 'bebo:stopped').length; await sim.invoke('avatar-state', 'listening'); sim.connect(); assert.equal(stopped(), 1); sim.tool('do_on_computer', { request: 'Save it' }); await sim.phase('question'); sim.live('quiet'); sim.live('talk'); assert.equal(sim.state().work.phase, 'question'); assert.equal(stopped(), 1);
});
situation('Bebo stays reachable when the small companion takes over during a task', { ...auto, script: [look, press, ask] }, async sim => {
  await start(sim); await sim.until(() => sim.captures.length, 'a picture'); await sim.invoke('pet'); await sim.phase('question'); const pet = sim.wins.find(win => win.url?.endsWith('?pet=1')); assert.ok(pet.isVisible() || sim.dashboard.isVisible(), 'one of them shows the question');
});
situation('Bebo does not stay on top of his own answer', { script: [{ name: 'write_on_screen', args: { reply: 'Click this button.', marks: [{ shape: 'circle', control: '', x: 490, y: 65, width: 20, height: 30, text: 'Here' }], more_steps: false } }] }, async sim => {
  sim.live('place', 'stage'); sim.live('ask', 'Where is Crop?'); await sim.until(() => sim.state().guide.phase === 'answered', 'the answer'); assert.equal(sim.state().guide.drawn.length, 1); const { perch } = sim.state(), panel = { x: perch.x - 60, y: perch.y - 20, w: 220, h: 200 }; sim.live('panel', panel); const now = sim.state().perch;
  assert.ok(now.x + now.w <= panel.x || now.x >= panel.x + panel.w || now.y + now.h <= panel.y || now.y >= panel.y + panel.h, JSON.stringify(now)); const count = sim.sent('bebo:live-state').length; sim.live('panel', { ...panel, h: 201 }); assert.equal(sim.sent('bebo:live-state').length, count, 'no news without a new place');
});

// Findings of the third check -----------------------------------------
const finished = { work: { mode: 'screen' }, script: [{ type: 'done', reason: 'Found it' }] }, says = async (sim, id) => { sim.voice({ type: 'response.created', response: { id } }); sim.voice({ type: 'output_audio_buffer.started', response_id: id }); sim.voice({ type: 'response.done', response: { id, status: 'completed', output: [] } }); sim.voice({ type: 'output_audio_buffer.stopped', response_id: id }); await sim.pause(450); };
const yes = async sim => { sim.voice({ type: 'input_audio_buffer.speech_started', item_id: 'y' }); await sim.pause(200); sim.voice({ type: 'input_audio_buffer.speech_stopped', item_id: 'y' }); sim.voice({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'y', transcript: 'Yes.' }); };
situation('talking with Bebo ends a recording in the main window, also while an old result is shown', finished, async sim => {
  const stopped = () => sim.dashboard.webContents.sent.filter(([name]) => name === 'bebo:stopped').length; void sim.invoke('plan', 'Find the invoice').catch(() => {}); await sim.until(() => sim.dashboard.webContents.sent.filter(([name]) => name === 'bebo:task-state').at(-1)?.[1].pending?.action.type === 'done', 'the result'); await sim.invoke('avatar-state', 'listening'); const before = stopped(); sim.connect(); assert.equal(stopped(), before + 1);
  await sim.invoke('avatar-state', 'idle'); sim.live('quiet'); sim.live('talk'); assert.equal(stopped(), before + 1, 'nothing records any more');
});
for (const [way, begin] of Object.entries({ 'by voice': sim => sim.tool('do_on_computer', { request: 'Write my list' }), 'from the typed words': () => {} })) situation(`a task that starts ${way} does not take the keyboard from someone who is typing to Bebo`, { ...auto, script: way === 'by voice' ? [look, press, ask] : [{ name: 'do_on_computer', args: { request: 'Write my list' } }, look, press, ask] }, async sim => {
  if (way === 'by voice') sim.connect(); else sim.live('place', 'stage'); sim.live('type', true); sim.live('draft', true); sim.live('ask', 'Write my list'); sim.live('draft', false); sim.live('draft', true); begin(sim); await sim.until(() => sim.captures.length, 'a picture'); await sim.pause(600); assert.equal(sim.front, sim.bebo.id); assert.equal(sim.actions.length, 0);
});
for (const [way, agree] of Object.entries({ 'a spoken yes': yes, 'Allow in the main window': sim => { void sim.invoke('approve', sim.state().work.id).catch(() => {}); } })) situation(`${way} counts although words are left in the typing box`, { script: [look, press, ask] }, async sim => {
  await start(sim); await sim.phase('approval'); await sim.pause(20); await says(sim, 'r1'); sim.live('type', true); sim.live('draft', true); await agree(sim); await sim.until(() => sim.actions.length, 'the click', 6000); assert.equal(sim.captures.length, 1, 'without asking again');
});
situation('while the person still types, a yes waits for a pause', { script: [look, press, ask] }, async sim => {
  await start(sim); await sim.phase('approval'); await sim.pause(20); await says(sim, 'r1'); sim.live('type', true); await yes(sim); for (let i = 0; i < 6; i++) { sim.live('draft', true); await sim.pause(400); assert.equal(sim.front, sim.bebo.id); assert.equal(sim.actions.length, 0); }
});
for (const [name, end] of Object.entries({ 'the stop shortcut': sim => sim.shortcuts['Control+Alt+Escape'](), 'a spoken stop': sim => sim.tool('stop_task', {}) })) for (const origin of ['the main window', 'the voice']) situation(`${name} brings back the main window of a task from ${origin}`, { ...auto, script: [ask, look, press, look, ask] }, async sim => {
  if (origin === 'the voice') await start(sim); else { sim.connect(); void sim.invoke('plan', 'Send the mail').catch(() => {}); } await sim.until(() => sim.dashboard.webContents.sent.filter(([key]) => key === 'bebo:task-state').at(-1)?.[1].pending, 'the question'); void sim.invoke('answer', sim.dashboard.webContents.sent.filter(([key]) => key === 'bebo:task-state').at(-1)[1].pending.id, 'Go on').catch(() => {});
  await sim.until(() => !sim.dashboard.visible, 'the main window to step aside'); void end(sim); await sim.pause(300); assert.equal(sim.dashboard.visible, true, 'it has its taskbar button'); if (origin === 'the main window') assert.equal(sim.dashboard.isVisible(), true);
});
situation('with the small companion the main window keeps its taskbar button at a question', { ...auto, script: [look, press, look, ask] }, async sim => {
  sim.dashboard.small = true; await start(sim); await sim.until(() => sim.captures.length, 'a picture'); await sim.invoke('pet'); await sim.until(() => sim.dashboard.webContents.sent.filter(([key]) => key === 'bebo:task-state').at(-1)?.[1].pending, 'the question'); await sim.pause(300); assert.equal(sim.dashboard.visible, true); assert.equal(sim.dashboard.isVisible(), false, 'and stays small');
});

// Found with the real app: the click went to another program ------------
for (const [name, options, wait] of [['a permission', { script: [look, press, ask] }, sim => sim.phase('approval')], ['a question', { ...auto, script: [look, press, look, ask] }, sim => sim.phase('question')], ['the stop shortcut', { ...auto, script: [look, press, look, ask] }, async sim => { await sim.until(() => !sim.dashboard.visible, 'the main window to step aside'); void sim.shortcuts['Control+Alt+Escape'](); }]]) situation(`the program the person works in stays active at ${name}`, options, async sim => {
  await start(sim); await wait(sim); await sim.pause(300); assert.equal(sim.dashboard.visible, true); assert.equal(sim.dashboard.small, true); assert.equal(sim.front, sim.app);
});
situation('a main window that the person made small themselves stays small after Stop', { ...auto, script: [ask, look, press, look, ask] }, async sim => {
  void sim.invoke('plan', 'Send the mail').catch(() => {}); await sim.until(() => sim.dashboard.webContents.sent.filter(([key]) => key === 'bebo:task-state').at(-1)?.[1].pending, 'the question'); sim.dashboard.small = true; const { id } = sim.dashboard.webContents.sent.filter(([key]) => key === 'bebo:task-state').at(-1)[1].pending; void sim.invoke('answer', id, 'Go on').catch(() => {});
  await sim.until(() => sim.captures.length, 'a picture'); void sim.shortcuts['Control+Alt+Escape'](); await sim.pause(300); assert.equal(sim.dashboard.isVisible(), false); assert.equal(sim.dashboard.visible, true);
});
