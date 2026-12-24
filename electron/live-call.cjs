// Starts a live voice call. The window makes the sound connection; only this process has
// the key, so the window never sees it.
const { randomUUID } = require('node:crypto');
const ADDRESS = 'https://api.openai.com/v1/realtime/calls', LONGEST = 200000;
const plain = message => Object.assign(Error(message), { plain: true });

async function placeCall({ offer, session, key, signal, request = fetch }) {
  if (typeof offer !== 'string' || !offer.startsWith('v=0') || offer.length > LONGEST) throw plain('The microphone connection could not be prepared. Try again.');
  if (!key) throw plain('Connect Luna in the Bebo window first.');
  const line = '\r\n', edge = `bebo-${randomUUID()}`, part = (name, type, text) => [`--${edge}`, `Content-Disposition: form-data; name="${name}"`, `Content-Type: ${type}`, '', text, ''].join(line);
  const response = await request(ADDRESS, { method: 'POST', signal, headers: { Authorization: `Bearer ${key}`, 'Content-Type': `multipart/form-data; boundary=${edge}` },
    body: `${part('sdp', 'application/sdp', offer)}${part('session', 'application/json', JSON.stringify(session))}--${edge}--${line}` });
  const text = await response.text();
  if (!response.ok) { let code = ''; try { code = String(JSON.parse(text).error?.code || ''); } catch { /* The status says enough. */ } throw Object.assign(Error(`The voice service returned ${response.status}.`), { status: response.status, code }); }
  if (!text.startsWith('v=0')) throw plain('The voice service gave an unreadable answer. Try again.');
  return text;
}
module.exports = { placeCall };
