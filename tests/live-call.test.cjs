const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { placeCall } = require('../electron/live-call.cjs');
const { measure, UsageStore, PRICING } = require('../electron/usage-store.cjs');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const offer = 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\n', session = { type: 'realtime', model: 'gpt-realtime-2.1-mini' };

// A local stand-in for the service that shows the exact bytes Bebo sends.
async function service(t, reply) {
  const seen = []; const server = http.createServer((request, response) => { const parts = []; request.on('data', part => parts.push(part)); request.on('end', () => { seen.push({ method: request.method, url: request.url, headers: request.headers, body: Buffer.concat(parts).toString() }); reply(response); }); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close()); const { port } = server.address();
  return { seen, request: (url, options) => { assert.equal(url, 'https://api.openai.com/v1/realtime/calls'); return fetch(`http://127.0.0.1:${port}/v1/realtime/calls`, options); } };
}
test('a call sends the offer and the settings as two typed fields, with the key only in its header', async t => {
  const { seen, request } = await service(t, response => { response.writeHead(201, { Location: '/v1/realtime/calls/rtc_1' }); response.end('v=0\r\nanswer'); });
  assert.equal(await placeCall({ offer, session, key: 'local-test-key', request }), 'v=0\r\nanswer'); const [{ method, headers, body }] = seen;
  assert.equal(method, 'POST'); assert.equal(headers.authorization, 'Bearer local-test-key'); assert.match(headers['content-type'], /^multipart\/form-data; boundary=/); assert.equal(body.includes('local-test-key'), false); assert.equal(body.includes('filename'), false);
  assert.ok(body.includes(`Content-Disposition: form-data; name="sdp"\r\nContent-Type: application/sdp\r\n\r\n${offer}\r\n--`)); assert.ok(body.includes(`Content-Disposition: form-data; name="session"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(session)}\r\n--`)); assert.match(body, /--\r\n$/);
});
test('refusals keep their status and code, and never their full text', async t => {
  const { request } = await service(t, response => { response.writeHead(404, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ error: { code: 'model_not_found', message: 'private text' } })); });
  await assert.rejects(placeCall({ offer, session, key: 'k', request }), error => error.status === 404 && error.code === 'model_not_found' && !error.message.includes('private'));
});
test('an offer that is not one, a missing key or a strange answer is refused', async t => {
  const { request, seen } = await service(t, response => response.end('<html>')); await assert.rejects(placeCall({ offer: 'hello', session, key: 'k', request })); await assert.rejects(placeCall({ offer: `v=0${'x'.repeat(3e5)}`, session, key: 'k', request })); await assert.rejects(placeCall({ offer, session, key: '', request })); assert.equal(seen.length, 0);
  await assert.rejects(placeCall({ offer, session, key: 'k', request }), /answer/);
});
test('voice costs are counted by kind of token and with the cached price', () => {
  const usage = { input_tokens: 3000, output_tokens: 500, input_token_details: { text_tokens: 1000, audio_tokens: 1000, image_tokens: 1000, cached_tokens: 1500, cached_tokens_details: { text_tokens: 500, audio_tokens: 500, image_tokens: 500 } }, output_token_details: { text_tokens: 100, audio_tokens: 400 } };
  const value = measure('voice', { model: 'gpt-realtime-2.1-mini', usage }); assert.equal(value.totalTokens, 3500); assert.equal(value.cachedTokens, 1500);
  assert.ok(Math.abs(value.estimatedUsd - (500 * .6 + 500 * .06 + 500 * 10 + 500 * .3 + 500 * .8 + 500 * .08 + 100 * 2.4 + 400 * 20) / 1e6) < 1e-12);
  assert.ok(measure('voice', { model: 'gpt-realtime-2.1', usage }).estimatedUsd > value.estimatedUsd * 3); assert.equal(value.rateDate, PRICING.voice.date);
});
test('voice usage without details, or from an unknown model, has no invented price', () => {
  assert.equal(measure('voice', { model: 'gpt-realtime-2.1-mini', usage: { input_tokens: 10, output_tokens: 5 } }).estimatedUsd, null); assert.equal(measure('voice', { model: 'other', usage: { input_tokens: 1, output_tokens: 1, input_token_details: { text_tokens: 1 }, output_token_details: { text_tokens: 1 } } }).estimatedUsd, null);
});
test('the ledger records voice answers and reads them again', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-voice-usage-')); t.after(() => fs.rmSync(root, { recursive: true, force: true })); const store = new UsageStore(root);
  store.record('voice', 'gpt-realtime-2.1-mini', { usage: { input_tokens: 100, output_tokens: 50, input_token_details: { text_tokens: 100, audio_tokens: 0 }, output_token_details: { text_tokens: 0, audio_tokens: 50 } } }); store.record('transcription', 'gpt-transcribe', { usage: { type: 'duration', seconds: 60 } });
  const saved = new UsageStore(root).snapshot(); assert.equal(saved.warning, ''); const voice = saved.models.find(item => item.kind === 'voice'); assert.equal(voice.requests, 1); assert.ok(voice.estimatedUsd > 0); assert.ok(Math.abs(saved.models.find(item => item.kind === 'transcription').estimatedUsd - .0045) < 1e-9);
});
