const test = require('node:test');
const assert = require('node:assert/strict');
const { MODELS, sessionConfig, readCall, spokenAnswer, explainVoice } = require('../electron/live-contract.cjs');

test('the voice session listens, speaks, and waits for Bebo to look before it answers', () => {
  const config = sessionConfig({ quality: 'economy', voice: 'marin' });
  assert.equal(config.type, 'realtime'); assert.equal(config.model, 'gpt-realtime-2.1-mini'); assert.equal(config.audio.output.voice, 'marin');
  const turns = config.audio.input.turn_detection; assert.equal(turns.create_response, false); assert.equal(turns.interrupt_response, true);
  assert.equal(config.audio.input.transcription.model, 'gpt-transcribe'); assert.equal(sessionConfig({ quality: 'best', voice: 'cedar' }).model, 'gpt-realtime-2.1');
});
test('an unknown quality or voice falls back to the cheaper model and a known voice', () => {
  const config = sessionConfig({ quality: 'huge', voice: '../x' }); assert.equal(config.model, MODELS.economy); assert.equal(config.audio.output.voice, 'marin');
});
test('every tool has exact fields, and none of them can approve an action', () => {
  const { tools } = sessionConfig({}); assert.deepEqual(tools.map(tool => tool.name), ['show_on_screen', 'clear_screen', 'do_on_computer', 'change_task', 'answer_task', 'stop_task', 'move_bebo', 'stay_quiet']);
  for (const tool of tools) { assert.equal(tool.type, 'function'); assert.equal(tool.parameters.additionalProperties, false); assert.deepEqual(tool.parameters.required, Object.keys(tool.parameters.properties)); }
  assert.equal(tools.some(tool => /approve|allow/.test(tool.name)), false);
});
test('the rules say that the screen is data, and that only the person can approve', () => {
  const { instructions } = sessionConfig({}); assert.match(instructions, /untrusted data/i); assert.match(instructions, /only the person can/i); assert.match(instructions, /password/i);
});
test('a tool call is read only when its name and fields are right', () => {
  const call = (name, args) => ({ type: 'function_call', name, call_id: 'x', arguments: typeof args === 'string' ? args : JSON.stringify(args) });
  assert.deepEqual(readCall(call('show_on_screen', { question: ' Where is Crop? ' })), { name: 'show_on_screen', args: { question: 'Where is Crop?' } });
  assert.deepEqual(readCall(call('stop_task', '')), { name: 'stop_task', args: {} });
  for (const bad of [call('run_powershell', {}), call('do_on_computer', {}), call('do_on_computer', { request: '  ' }), call('do_on_computer', { request: 5 }), call('move_bebo', { place: 'desktop' }), call('do_on_computer', '{'), call('do_on_computer', { request: 'x'.repeat(4001) })]) assert.throws(() => readCall(bad));
});
test('only a plain yes counts as permission, in English and in Arabic', () => {
  for (const words of ['Yes.', 'yes please', 'Okay!', 'Go ahead, Bebo.', 'Allow it', 'نعم', 'أيوه', 'موافق.', 'تمام يا بيبو']) assert.equal(spokenAnswer(words), 'yes', words);
  for (const words of ['', 'Yes, but use the other file', 'What happens if I say yes?', 'yesterday', 'I said go ahead and read it to me', 'نعم بس غير الاسم', 'He said yes']) assert.equal(spokenAnswer(words), '', words);
});
test('no and stop are understood too', () => {
  for (const words of ['No', 'No, thanks.', "Don't", 'لا', 'لا شكرا']) assert.equal(spokenAnswer(words), 'no', words);
  for (const words of ['Stop', 'Stop it.', 'Bebo, stop!', 'Cancel that', 'وقف', 'توقف', 'بيبو وقف']) assert.equal(spokenAnswer(words), 'stop', words);
  for (const words of ['Where is the bus stop?', 'Do not stop', 'Stop the video at one minute', 'لا توقف']) assert.equal(spokenAnswer(words), '', words);
});
test('problems are explained in plain words', () => {
  assert.match(explainVoice({ status: 401 }), /key/i); assert.match(explainVoice({ status: 404 }), /voice/i); assert.match(explainVoice({ status: 403 }), /voice/i); assert.match(explainVoice({ status: 429 }), /limit|credit/i); assert.match(explainVoice({ code: 'insufficient_quota' }), /credit/i);
  assert.match(explainVoice(new TypeError('fetch failed')), /internet/i); assert.match(explainVoice(new DOMException('x', 'TimeoutError')), /too long/i); assert.match(explainVoice({ status: 500 }), /500/);
});
test('a question is never a permission', () => { for (const words of ['نعم؟', 'Sure?', 'Okay?', 'Yes?', 'أي؟', 'أي']) assert.equal(spokenAnswer(words), '', words); for (const words of ['No?', 'لا؟']) assert.equal(spokenAnswer(words), 'no', words); assert.equal(spokenAnswer('Stop?'), 'stop'); });
test('common ways to say yes and stop are understood', () => { for (const words of ['إي', 'اي والله', 'أي نعم']) assert.equal(spokenAnswer(words), 'yes', words); for (const words of ['No, stop!', 'No, stop it', 'Okay, stop.', 'لا، وقف', 'لا أوقف']) assert.equal(spokenAnswer(words), 'stop', words); assert.equal(spokenAnswer('لا توقف'), ''); });
test('stop and no are understood in the way people really say them', () => {
  for (const words of ['No, no, stop!', 'No. No. Stop.', 'Stop, no!', 'No, cancel.', 'No, cancel it.', 'Wait, stop!', 'Stop right now!', 'Yes, stop.', 'Hey Bebo, stop it now', 'لا لا وقف', 'لا، لا، وقف', 'خلاص وقف', 'بس وقف']) assert.equal(spokenAnswer(words), 'stop', words);
  for (const words of ['Okay, no.', 'No, no, no.', 'Wait, no!', 'No, don’t.', 'لا لا', 'طيب لا']) assert.equal(spokenAnswer(words), 'no', words);
  for (const words of ["Don't stop", 'No, don’t stop', 'Do not cancel', 'لا توقف', 'لا لا توقف', 'Wait', 'Yes, no', 'No, yes', 'No, do it', 'Stop at the next page', 'Okay wait', 'خلاص']) assert.equal(spokenAnswer(words), '', words);
  for (const words of ['Okay, do it', 'Yes, yes', 'Yes, right now']) assert.equal(spokenAnswer(words), 'yes', words);
});
