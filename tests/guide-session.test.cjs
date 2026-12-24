const test = require('node:test');
const assert = require('node:assert/strict');
const { GuideSession, checkDelay } = require('../electron/guide-session.cjs');
const { GRAY } = require('../electron/guide-change.cjs');

const gray = (...blocks) => { const data = Buffer.alloc(GRAY.width * GRAY.height, 245); for (const [x, y, w, h] of blocks) for (let row = y; row < y + h; row++) data.fill(60, row * GRAY.width + x, row * GRAY.width + x + w); return data; };
const here = [100, 80, 12, 5], other = [250, 30, 12, 5];
const controls = [
  { id: 'c1', kind: 'Button', name: 'Crop', x: 312.5, y: 444.4, w: 37.5, h: 27.8 },
  { id: 'c2', kind: 'Button', name: 'Save', x: 781.3, y: 166.7, w: 37.5, h: 27.8 },
];
const reply = (text, marks = [], more = false) => ({ status: 'completed', output: [{ type: 'function_call', name: 'write_on_screen', arguments: JSON.stringify({ reply: text, more_steps: more, marks: marks.map(id => ({ shape: 'box', control: id, x: 0, y: 0, width: 0, height: 0, text: `Here ${id}` })) }) }] });
const settle = () => new Promise(resolve => setImmediate(resolve));

function setup(options = {}) {
  const seen = { looks: 0, glances: 0, lists: 0, places: [], bodies: [], signals: [], states: [] };
  const pending = [];
  const world = { screen: gray(here, other), controls: null, now: 0 };
  // Unless a test says otherwise, Windows lists the controls that can be seen on the invented screen.
  const visible = () => controls.filter(c => world.screen[Math.round((c.y + c.h / 2) / 1000 * GRAY.height) * GRAY.width + Math.round((c.x + c.w / 2) / 1000 * GRAY.width)] !== 245);
  const session = new GuideSession({
    look: async signal => { seen.looks++; if (options.look) return options.look(signal); return { image: 'SlBFRw==', gray: world.screen, controls: options.controls || controls, display: { id: 7 } }; },
    glance: async (_display, places) => { seen.glances++; seen.places.push(places.map(place => `${place.text.replace('Here ', '')} row`)); if (world.blind) throw Error('no'); return { gray: world.screen, moved: places.map(place => place.unique ? !!world.covered : !!world.moved) }; },
    list: async () => { seen.lists++; return world.controls || visible(); },
    request: (body, signal) => { seen.bodies.push(body); seen.signals.push(signal); return new Promise((resolve, reject) => { pending.push({ resolve, reject }); signal.addEventListener('abort', () => reject(signal.reason)); }); },
    blocked: () => options.blocked || '', onChange: state => seen.states.push(state), now: () => world.now, automatic: false,
  });
  const answered = async (question, value) => { const asked = session.ask(question); await settle(); pending.at(-1).resolve(value); await asked; };
  return { session, seen, pending, world, answered };
}

test('one question means one look, one request and one written answer', async () => {
  const { session, seen, answered } = setup();
  await answered('How do I crop?', reply('Use Crop.', ['c1']));
  assert.equal(seen.looks, 1); assert.equal(seen.bodies.length, 1);
  assert.deepEqual([...new Set(seen.states.map(state => state.phase))], ['looking', 'thinking', 'answered']);
  assert.equal(session.state.reply, 'Use Crop.');
  assert.equal(session.state.marks[0].text, 'Here c1');
  assert.deepEqual(session.state.display, { id: 7 });
});

test('Stop while thinking cancels the request and the late answer never appears', async () => {
  const { session, seen, pending } = setup();
  const asked = session.ask('How do I crop?'); await settle();
  session.stop();
  pending[0].resolve(reply('Too late.', ['c1'])); await asked;
  assert.equal(seen.signals[0].aborted, true);
  assert.equal(session.state.phase, 'idle'); assert.equal(session.state.reply, ''); assert.equal(session.state.marks.length, 0);
});

test('Stop while looking means nothing is sent', async () => {
  let finish; const { session, seen } = setup({ look: () => new Promise(resolve => { finish = resolve; }) });
  const asked = session.ask('How do I crop?'); await settle();
  session.stop(); finish({ image: 'x', gray: gray(), controls: [], display: { id: 7 } }); await asked;
  assert.equal(seen.bodies.length, 0); assert.equal(session.state.phase, 'idle');
});

test('Stop also removes drawings that are already on the screen', async () => {
  const { session, answered } = setup();
  await answered('How do I crop?', reply('Use Crop.', ['c1'])); session.stop();
  assert.equal(session.state.marks.length, 0);
});

test('a new question replaces the one before it', async () => {
  const { session, seen, pending } = setup();
  const first = session.ask('First?'); await settle(); const second = session.ask('Second?'); await settle();
  pending[0].resolve(reply('First answer.')); pending[1].resolve(reply('Second answer.')); await Promise.all([first, second]);
  assert.equal(seen.signals[0].aborted, true); assert.equal(session.state.reply, 'Second answer.');
});

test('a screen that changed while thinking keeps the words but not the drawing', async () => {
  const { session, pending, world } = setup();
  const asked = session.ask('How do I crop?'); await settle();
  world.screen = gray(); pending[0].resolve(reply('Use Crop.', ['c1'])); await asked;
  assert.equal(session.state.reply, 'Use Crop.'); assert.equal(session.state.marks.length, 0); assert.equal(session.state.lookAgain, true);
});

test('only the drawing whose target changed is left out', async () => {
  const { session, pending, world } = setup();
  const asked = session.ask('Where are they?'); await settle();
  world.screen = gray(other); pending[0].resolve(reply('Both.', ['c1', 'c2'])); await asked;
  assert.deepEqual(session.state.marks.map(mark => mark.text), ['Here c2']); assert.equal(session.state.lookAgain, false);
});

test('a shown drawing goes away when its target changes, after a second check confirms it', async () => {
  const { session, world, answered } = setup(); world.controls = [];   // Names cannot be read.
  await answered('How do I crop?', reply('Use Crop.', ['c1']));
  world.screen = gray(other); await session.watch(); assert.equal(session.state.marks.length, 1);
  await session.watch(); assert.equal(session.state.marks.length, 0); assert.equal(session.state.reply, 'Use Crop.');
});

test('the remaining drawings keep their numbers when one goes away', async () => {
  const { session, world, answered } = setup();
  await answered('Where are they?', reply('Both.', ['c1', 'c2'])); world.screen = gray(other); await session.watch(); await session.watch();
  assert.deepEqual(session.state.marks.map(mark => mark.id), [2]); assert.equal(session.state.total, 2);
});

test('a brief flicker does not remove a drawing', async () => {
  const { session, world, answered } = setup(); world.controls = [];   // Names cannot be read.
  await answered('How do I crop?', reply('Use Crop.', ['c1'])); const steady = world.screen;
  world.screen = gray(other); await session.watch(); world.screen = steady; await session.watch(); world.screen = gray(other); await session.watch();
  assert.equal(session.state.marks.length, 1);
});

test('if the screen can no longer be checked, drawings are removed', async () => {
  const { session, world, answered } = setup();
  await answered('How do I crop?', reply('Use Crop.', ['c1'])); world.blind = true;
  await session.watch(); await session.watch(); assert.equal(session.state.marks.length, 0);
});

test('the screen is not checked when nothing is drawn', async () => {
  const { session, seen, answered } = setup();
  await answered('What is a PNG?', reply('A picture format.')); const before = seen.glances;
  await session.watch(); assert.equal(seen.glances, before);
});

test('drawings do not stay forever', async () => {
  const { session, world, answered } = setup();
  await answered('How do I crop?', reply('Use Crop.', ['c1']));
  world.now = 5 * 60000 + 1; await session.watch(); assert.equal(session.state.marks.length, 0);
});

test('with looking off the screen is never captured', async () => {
  const { session, seen, answered } = setup(); session.setLooking(false);
  await answered('How do I crop?', reply('Use Crop.', ['c1']));
  assert.equal(seen.looks + seen.glances, 0); assert.equal(JSON.stringify(seen.bodies).includes('input_image'), false); assert.equal(session.state.marks.length, 0);
});

test('turning looking off during a question stops that question', async () => {
  const { session, seen } = setup(); const asked = session.ask('How do I crop?'); await settle();
  session.setLooking(false); await asked; assert.equal(seen.signals[0].aborted, true); assert.equal(session.state.phase, 'idle');
});

test('a follow-up remembers the conversation, and New chat forgets it', async () => {
  const { session, seen, answered } = setup();
  await answered('How do I crop?', reply('Use Crop.')); await answered('And then?', reply('Press Save.'));
  assert.match(JSON.stringify(seen.bodies[1].input), /How do I crop\?.*Use Crop\..*And then\?/);
  session.clear(); await answered('Hello?', reply('Hi.'));
  assert.equal(seen.bodies[2].input.length, 1);
});

test('the memory is limited to the last eight answers', async () => {
  const { seen, answered } = setup();
  for (let i = 0; i < 10; i++) await answered(`Question ${i}`, reply(`Answer ${i}`));
  const last = JSON.stringify(seen.bodies.at(-1).input);
  assert.equal(last.includes('Question 0'), false); assert.equal(last.includes('Question 1"'), true); assert.equal(seen.bodies.at(-1).input.length, 17);
});

test('Next step looks again and continues the same help', async () => {
  const { session, seen, pending, answered } = setup();
  await answered('How do I crop?', reply('Open the menu.', ['c1'], true)); assert.equal(session.state.moreSteps, true);
  const asked = session.next(); await settle(); pending.at(-1).resolve(reply('Now press Crop.')); await asked;
  assert.equal(seen.looks, 2); assert.match(seen.bodies[1].input.at(-1).content[0].text, /next step/i); assert.equal(session.state.reply, 'Now press Crop.');
});

test('Look again repeats the last question with a new picture', async () => {
  const { session, seen, pending, answered } = setup();
  await answered('How do I crop?', reply('Use Crop.', ['c1']));
  const asked = session.again(); await settle(); pending.at(-1).resolve(reply('Use Crop.', ['c1'])); await asked;
  assert.equal(seen.looks, 2); assert.equal(seen.bodies[1].input.length, 1); assert.equal(seen.bodies[1].input[0].content[0].text, 'How do I crop?');
});

test('a failed question says what happened, keeps the question and is not remembered', async () => {
  const { session, seen, pending, answered } = setup();
  const asked = session.ask('How do I crop?'); await settle(); pending[0].reject(new TypeError('fetch failed')); await asked;
  assert.equal(session.state.phase, 'error'); assert.match(session.state.error, /internet/i); assert.equal(session.state.question, 'How do I crop?');
  await answered('Again?', reply('Yes.')); assert.equal(seen.bodies[1].input.length, 1);
});

test('a slow answer is reported as slow, not as stopped', async () => {
  const { session, pending } = setup(); const asked = session.ask('Hello?'); await settle();
  pending[0].reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError')); await asked;
  assert.match(session.state.error, /too long/i);
});

test('when the screen cannot be seen, nothing is sent', async () => {
  const { session, seen } = setup({ look: async () => { throw Error('Windows did not let Bebo see this screen.'); } });
  await session.ask('How do I crop?'); assert.equal(seen.bodies.length, 0); assert.match(session.state.error, /did not let Bebo see/);
});

test('without a connection, or during another task, nothing is captured', async () => {
  const { session, seen } = setup({ blocked: 'Connect Luna in the Bebo window first.' });
  await session.ask('How do I crop?'); assert.equal(seen.looks, 0); assert.match(session.state.error, /Connect Luna/);
});

test('empty and very long questions are refused before anything is captured', async () => {
  const { session, seen } = setup();
  await session.ask('   '); await session.ask('x'.repeat(4001)); await session.ask({}); assert.equal(seen.looks, 0);
});

test('after a suspicious check the next one follows quickly', () => {
  assert.ok(checkDelay([{ strikes: 1 }, { strikes: 0 }]) <= 250); assert.ok(checkDelay([{ strikes: 0 }]) >= 600);
});

test('a Next step that fails keeps the instructions and can be pressed again', async () => {
  const { session, pending, answered } = setup();
  await answered('How do I crop?', reply('Open the menu.', ['c1'], true));
  const asked = session.next(); await settle(); pending.at(-1).reject(new TypeError('fetch failed')); await asked;
  assert.equal(session.state.phase, 'error'); assert.equal(session.state.reply, 'Open the menu.'); assert.equal(session.state.moreSteps, true); assert.equal(session.state.marks.length, 0);
});

test('stopping a question brings back the answer before it', async () => {
  const { session, answered } = setup();
  await answered('How do I crop?', reply('Open the menu.', ['c1'], true));
  const next = session.next(); await settle(); session.stop(); await next;
  assert.deepEqual([session.state.phase, session.state.question, session.state.reply, session.state.moreSteps], ['answered', 'How do I crop?', 'Open the menu.', true]);
  const other = session.ask('Something else?'); await settle(); session.stop(); await other; assert.equal(session.state.reply, 'Open the menu.');
});

test('a Look again that fails keeps the answer, the button and the conversation', async () => {
  const { session, seen, pending, answered } = setup();
  await answered('How do I crop?', reply('Use Crop.', ['c1']));
  const asked = session.again(); await settle(); pending.at(-1).reject(Error('OpenAI returned 500.')); await asked;
  assert.equal(session.state.reply, 'Use Crop.'); assert.equal(session.state.lookAgain, true);
  await answered('And then?', reply('Save.')); assert.match(JSON.stringify(seen.bodies.at(-1).input), /How do I crop\?/);
});

test('an old problem is cleared when the bar is opened again', async () => {
  const options = { blocked: 'Connect Luna in the Bebo window first.' }, { session, answered } = setup(options);
  await session.ask('How do I crop?'); session.dismiss(); assert.equal(session.state.phase, 'idle'); assert.equal(session.state.error, '');
  options.blocked = ''; await answered('How do I crop?', reply('Use Crop.')); options.blocked = 'Bebo is working on a task.'; await session.ask('More?'); session.dismiss();
  assert.equal(session.state.phase, 'answered'); assert.equal(session.state.reply, 'Use Crop.');
});

test('problems that are fixed in the Bebo window say so', async () => {
  const waiting = setup({ blocked: 'Connect Luna in the Bebo window first.' }); await waiting.session.ask('Hello?'); assert.equal(waiting.session.state.inBebo, true);
  const { session, pending } = setup(); let asked = session.ask('Hello?'); await settle(); pending[0].reject(Object.assign(Error('That API key was not accepted.'), { status: 401 })); await asked; assert.equal(session.state.inBebo, true);
  asked = session.ask('Hello?'); await settle(); pending[1].reject(new TypeError('fetch failed')); await asked; assert.equal(session.state.inBebo, false);
});

test('Look again is not offered once looking is off', async () => {
  const { session, pending, world } = setup(); const asked = session.ask('How do I crop?'); await settle();
  world.screen = gray(); pending[0].resolve(reply('Use Crop.', ['c1'])); await asked; assert.equal(session.state.lookAgain, true);
  session.setLooking(false); assert.equal(session.state.lookAgain, false); assert.equal(session.state.reply, 'Use Crop.');
});

test('a button that gets a new name in place loses its drawing', async () => {
  const { session, world, answered } = setup(); world.now = 5000;
  await answered('How do I record?', reply('Press it.', ['c1', 'c2']));
  const relabelled = gray(here, other); relabelled[82 * GRAY.width + 104] = 90; world.screen = relabelled;
  await session.watch(); assert.equal(session.state.marks.length, 2, 'the same name keeps it'); world.now += 2000;
  world.controls = [{ ...controls[0], name: 'Stop recording' }, controls[1]]; world.screen = Buffer.from(relabelled); world.screen[82 * GRAY.width + 105] = 120;
  await session.watch(); assert.deepEqual(session.state.marks.map(mark => mark.text), ['Here c2']);
});

test('names are read again only when the picture inside a target changed', async () => {
  const { session, seen, world, answered } = setup();
  await answered('How do I record?', reply('Press it.', ['c1'])); await session.watch(); await session.watch(); assert.equal(seen.lists, 0);
  world.screen = gray(here, other); world.screen[82 * GRAY.width + 104] = 90; await session.watch(); await session.watch(); assert.equal(seen.lists, 1);
});

test('when names cannot be read, the picture alone decides', async () => {
  const { session, world, answered } = setup(); await answered('How do I record?', reply('Press it.', ['c1']));
  world.controls = []; world.screen = gray(here, other); world.screen[82 * GRAY.width + 104] = 90; await session.watch(); assert.equal(session.state.marks.length, 1);
});

test('a typed question without an answer is handed back, a pressed button is not', async () => {
  const { session, pending, answered } = setup(); await answered('How do I crop?', reply('Open the menu.', ['c1'], true)); assert.equal(session.state.unanswered, '');
  let asked = session.ask('And the red one?'); await settle(); session.stop(); await asked; assert.equal(session.state.unanswered, 'And the red one?');
  asked = session.ask('And the red one?'); await settle(); pending.at(-1).reject(new TypeError('fetch failed')); await asked; assert.equal(session.state.unanswered, 'And the red one?');
  asked = session.next(); await settle(); session.stop(); await asked; assert.equal(session.state.unanswered, '');
  asked = session.again(); await settle(); session.stop(); await asked; assert.equal(session.state.unanswered, '');
});

test('doing the first steps does not remove the drawing for the last one', async () => {
  const { session, seen, world, answered } = setup();
  await answered('How do I sign up?', reply('Fill it in.', ['c1', 'c2']));
  world.screen = gray(here, other, [84, 72, 60, 3], [84, 92, 60, 3]); for (let i = 0; i < 4; i++) { world.now += 700; await session.watch(); }
  assert.equal(session.state.marks.length, 2); for (let i = 0; i < 8; i++) { world.now += 700; await session.watch(); } assert.equal(session.state.marks.length, 2); assert.equal(seen.lists, 2, 'the names are read once more, then left alone');
});
test('a video beside the target neither removes the drawing nor reads the names at every check', async () => {
  const { session, seen, world, answered } = setup(); await answered('How do I share?', reply('Here.', ['c1']));
  for (let i = 0; i < 10; i++) { world.now += 700; world.screen = gray(here, other, [84, 60, i % 2 ? 60 : 20, 17]); await session.watch(); }
  assert.equal(session.state.marks.length, 1); assert.ok(seen.lists >= 3 && seen.lists <= 6, `${seen.lists} times`);
});
test('a button that moved away takes its drawing with it at once', async () => {
  const { session, world, answered } = setup(); await answered('How do I share?', reply('Here.', ['c1']));
  world.screen = gray([100, 64, 12, 5], other); world.controls = [{ ...controls[0], y: 355.6 }, controls[1]]; await session.watch(); assert.equal(session.state.marks.length, 0);
});
test('one of several buttons with the same name is trusted only while its whole row stays the same', async () => {
  const twice = [{ ...controls[0], name: 'Delete' }, { ...controls[1], name: 'Delete' }], options = { controls: twice }, { session, seen, world, answered } = setup(options); world.controls = twice;
  await answered('Which one is the copy?', reply('This one.', ['c1'])); assert.equal(session.state.marks.length, 1); assert.deepEqual(seen.places.at(-1), ['c1 row']);
  await session.watch(); assert.equal(session.state.marks.length, 1); world.moved = true; await session.watch(); await session.watch(); assert.equal(session.state.marks.length, 0);
});
test('a pop-up that covers a button in the same page takes its drawing with it', async () => {
  const { session, world, answered } = setup(); await answered('How do I share?', reply('Here.', ['c1', 'c2'])); assert.equal(session.state.marks.length, 2);
  world.controls = controls; world.covered = true; await session.watch(); assert.equal(session.state.marks.length, 2, 'one odd picture is not enough'); await session.watch(); assert.equal(session.state.marks.length, 0);
});
test('text typed into a box is not a pop-up over it', async () => {
  const boxes = [{ ...controls[0], kind: 'Edit' }, { ...controls[1], kind: 'ComboBox' }], { session, seen, world, answered } = setup({ controls: boxes }); world.controls = boxes;
  await answered('Where do I type?', reply('Here.', ['c1', 'c2'])); world.covered = true; for (let i = 0; i < 4; i++) await session.watch();
  assert.equal(session.state.marks.length, 2); assert.deepEqual(seen.places.at(-1), []);
});
const task = request => ({ status: 'completed', output: [{ type: 'function_call', name: 'do_on_computer', arguments: JSON.stringify({ request }) }] });
test('a typed request to do something goes to the worker and leaves the box empty', async () => {
  const { session, seen, answered } = setup(); const started = []; session.start = request => { started.push(request); return Promise.resolve(); };
  await answered('Open Notepad for me', task('Open Notepad')); assert.deepEqual(started, ['Open Notepad']); assert.equal(session.state.phase, 'idle'); assert.equal(session.state.unanswered, ''); assert.equal(session.state.error, '');
  await answered('And then?', reply('Type your text.')); assert.match(JSON.stringify(seen.bodies.at(-1).input), /Open Notepad for me.*started the task.*And then/i);
});
test('a worker that cannot start says why and hands the words back', async () => {
  const { session, answered } = setup(); session.start = async () => { throw Error('Bebo is already working.'); }; await answered('Open Notepad', task('Open Notepad')); assert.equal(session.state.phase, 'error'); assert.match(session.state.error, /already working/); assert.equal(session.state.unanswered, 'Open Notepad');
});
test('when the voice asks to be shown something, nothing can be started', async () => {
  const { session, seen, pending } = setup(); const started = []; session.start = async request => { started.push(request); }; const shown = session.show('Where is Crop?'); await settle(); assert.deepEqual(seen.bodies[0].tools.map(tool => tool.name), ['write_on_screen']);
  pending[0].resolve(reply('Use Crop.', ['c1'])); assert.deepEqual(await shown, { reply: 'Use Crop.', drawn: ['Here c1'] });
  const other = session.show('Delete it'); await settle(); pending[1].resolve(task('Delete it')); await assert.rejects(other); assert.deepEqual(started, []);
});
test('showing something that fails or is stopped tells the voice why', async () => {
  const { session, pending } = setup(); const failed = session.show('Where?'); await settle(); pending[0].reject(new TypeError('fetch failed')); await assert.rejects(failed, /internet/); const stopped = session.show('Where?'); await settle(); session.stop(); await assert.rejects(stopped, /stopped/i);
});
test('a target without a name is trusted only while its whole row stays the same', async () => {
  const { session, world, answered } = setup(); const drawn = reply('Look here.', ['c9']); drawn.output[0].arguments = JSON.stringify({ reply: 'Look here.', more_steps: false, marks: [{ shape: 'box', control: '', x: 500, y: 500, width: 60, height: 20, text: 'This number' }] });
  await answered('Which number is wrong?', drawn); assert.equal(session.state.marks.length, 1); world.moved = true; await session.watch(); await session.watch(); assert.equal(session.state.marks.length, 0);
});
test('a new name that Windows reports a moment late is still noticed', async () => {
  const { session, world, answered } = setup(); world.now = 5000; await answered('How do I record?', reply('Press it.', ['c1']));
  world.controls = controls; world.screen = gray(here, other); world.screen[82 * GRAY.width + 104] = 90; await session.watch(); assert.equal(session.state.marks.length, 1);
  world.controls = [{ ...controls[0], name: 'Stop recording' }, controls[1]]; for (let i = 0; i < 3; i++) { world.now += 700; await session.watch(); } assert.equal(session.state.marks.length, 0);
});
