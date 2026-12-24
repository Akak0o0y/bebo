// Talking with Bebo in the real app: real windows, a real voice connection to a pretend
// service inside this test, and Chromium's fake microphone. The real microphone is never
// opened, nothing is sent to OpenAI, and every page is invented.
const { _electron: electron, expect } = require('playwright/test');
const activate = require('./activate.cjs'), openPage = require('./page.cjs');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const executable = process.argv.slice(2).find(value => !value.startsWith('--')), shots = path.resolve('artifacts'), started = Date.now();
const step = name => console.log(`${((Date.now() - started) / 1000).toFixed(1)}s ${name}`);
(async () => {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; fs.mkdirSync(shots, { recursive: true });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-live-smoke-')), files = path.join(root, 'files'); fs.mkdirSync(files);
  const flags = [`--user-data-dir=${path.join(root, 'profile')}`, '--use-fake-device-for-media-stream'];
  const app = await electron.launch({ ...(executable ? { executablePath: path.resolve(executable), args: flags } : { args: ['.', ...flags] }), env, timeout: 30000 });
  const problems = []; app.process().stderr.on('data', data => { const text = String(data); if (/Uncaught|UnhandledPromise|TypeError|ReferenceError/.test(text)) problems.push(text.slice(0, 400)); });
  const info = name => app.evaluate(({ BrowserWindow }, part) => { const win = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().includes(part)); return win && { visible: win.isVisible(), focused: win.isFocused(), focusable: win.isFocusable(), top: win.isAlwaysOnTop(), minimized: win.isMinimized() }; }, name);
  const shoot = async (part, file) => { const data = await app.evaluate(async ({ BrowserWindow }, name) => (await BrowserWindow.getAllWindows().find(item => item.webContents.getURL().includes(name)).webContents.capturePage()).toPNG().toString('base64'), part); fs.writeFileSync(path.join(shots, file), Buffer.from(data, 'base64')); };
  let page;
  try {
    const desktop = await app.firstWindow(); await desktop.waitForSelector('h1', { timeout: 10000 });
    await desktop.evaluate(folder => { localStorage.setItem('bebo-sound', 'false'); return window.bebo.workConfigure({ roots: [folder], mode: 'adaptive', terminal: 'ask' }); }, files);
    await expect.poll(async () => (await info('live=1'))?.visible, { timeout: 10000 }).toBe(true);
    let bebo = app.windows().find(window => window.url().includes('live=1')); await bebo.waitForSelector('[data-place=corner]');
    const microphones = await bebo.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).filter(item => item.kind === 'audioinput').map(item => item.label));
    assert.ok(microphones.length && microphones.every(name => /fake/i.test(name)), `Only the fake microphone may be used: ${microphones}`);

    page = await openPage('<title>Invented photo editor</title><body style="margin:0;height:900px;background:#fff;font:16px Segoe UI"><button style="position:absolute;left:300px;top:260px;width:180px;height:50px" onclick="this.textContent=\'Cropped\'">Crop photo</button><button style="position:absolute;left:900px;top:300px;width:140px;height:44px">Save copy</button><input aria-label="Title" style="position:absolute;left:300px;top:420px;width:200px"></body>');
    await app.evaluate(async ({ BrowserWindow, screen }) => {
      for (const win of BrowserWindow.getAllWindows()) win.webContents.setAudioMuted(true);
      globalThis.pointer = { x: 700, y: 640 };
      screen.getCursorScreenPoint = () => ({ x: screen.getPrimaryDisplay().bounds.x + globalThis.pointer.x, y: screen.getPrimaryDisplay().bounds.y + globalThis.pointer.y });
      // The pretend voice service: the other end of a real connection, in a hidden window.
      const service = globalThis.service = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } }); service.webContents.setAudioMuted(true); await service.loadURL('data:text/html,<title>Pretend voice service</title>');
      await service.webContents.executeJavaScript(`window.calls = []; window.answer = async offer => {
        const call = { events: [], open: false, closed: false, heard: 0 }, peer = call.peer = new RTCPeerConnection(), audio = call.audio = new AudioContext(), out = audio.createMediaStreamDestination(), tone = audio.createOscillator(); calls.push(call);
        call.gain = audio.createGain(); call.gain.gain.value = 0; tone.connect(call.gain).connect(out); tone.start(); out.stream.getTracks().forEach(track => peer.addTrack(track, out.stream));
        peer.ondatachannel = ({ channel }) => { call.channel = channel; call.open = channel.readyState === 'open'; channel.onopen = () => { call.open = true; }; channel.onclose = () => { call.closed = true; }; channel.onmessage = ({ data }) => { call.largest = Math.max(call.largest || 0, data.length); call.events.push(JSON.parse(data)); }; };
        peer.ontrack = ({ streams: [stream] }) => { const player = call.player = new Audio(); player.muted = true; player.srcObject = stream; player.play().catch(() => {}); const ear = audio.createAnalyser(), data = new Float32Array(ear.fftSize); audio.createMediaStreamSource(stream).connect(ear); setInterval(() => { ear.getFloatTimeDomainData(data); call.heard = Math.max(call.heard, ...data); }, 100); };
        await peer.setRemoteDescription({ type: 'offer', sdp: offer }); await peer.setLocalDescription(await peer.createAnswer());
        if (peer.iceGatheringState !== 'complete') await new Promise(done => { peer.onicegatheringstatechange = () => peer.iceGatheringState === 'complete' && done(); setTimeout(done, 3000); });
        return peer.localDescription.sdp; }; 0`, true);
      Object.assign(globalThis, { dialled: [], sent: [], plan: [], refuse: null });
      globalThis.fetch = async (url, options) => {
        const address = String(url); if (address.includes('/models/')) return new Response('{}');
        if (address.endsWith('/realtime/calls')) {
          const [, offer] = options.body.split('Content-Type: application/sdp\r\n\r\n'), session = JSON.parse(options.body.split('Content-Type: application/json\r\n\r\n')[1].split('\r\n--')[0]);
          globalThis.dialled.push({ session, key: options.headers.Authorization }); if (globalThis.refuse) return globalThis.refuse();
          return new Response(await service.webContents.executeJavaScript(`answer(${JSON.stringify(offer.split('\r\n--')[0])})`), { status: 201 });
        }
        if (!address.endsWith('/responses')) throw Error('Unexpected network request in contained test');
        const body = JSON.parse(options.body); globalThis.sent.push(body); const tools = body.tools.map(tool => tool.name), reply = (name, args) => new Response(JSON.stringify({ status: 'completed', model: 'gpt-6-luna', usage: { input_tokens: 2000, output_tokens: 80 }, output: [{ type: 'function_call', call_id: `call-${globalThis.sent.length}`, name, arguments: JSON.stringify(args) }] }));
        if (tools.includes('write_on_screen')) { const list = body.input.at(-1).content[1].text; return reply('write_on_screen', { reply: 'Click Crop photo.', more_steps: false, marks: [{ shape: 'box', control: list.match(/(c\d+) \w+ "Crop photo"/)?.[1] || '', x: 0, y: 0, width: 0, height: 0, text: 'Click here' }] }); }
        const seen = body.input.filter(item => item.type === 'function_call_output').map(item => JSON.parse(item.output.find(part => part.type === 'input_text').text)), last = seen.at(-1);
        // Someone used the mouse meanwhile, so Bebo did not act: look again and choose the same step again, as a real model would.
        if (last?.status === 'waited') globalThis.plan.unshift({ name: 'observe_screen', args: { reason: 'Look again' } }, globalThis.step);
        const next = globalThis.plan.shift(); if (next?.name === 'desktop_action') globalThis.step = next; if (!next) throw Error('The worker asked for a step this test did not plan');
        const args = JSON.parse(JSON.stringify(next.args).replaceAll('PICTURE', seen.at(-1)?.data?.observation_id || '').replaceAll('LAST', seen.at(-1)?.id || '')); return reply(next.name, args);
      };
    });
    const service = code => app.evaluate((_electron, text) => globalThis.service.webContents.executeJavaScript(text, true), code);
    const events = (type = '') => service(`calls.at(-1).events.filter(event => event.type.startsWith(${JSON.stringify(type)}))`), tell = (...list) => service(`${JSON.stringify(list)}.forEach(event => calls.at(-1).channel.send(JSON.stringify(event))); 0`);
    const button = name => bebo.getByRole('button', { name, exact: true }), him = () => bebo.locator('.live-bebo'), label = () => bebo.locator('.live-label'), place = name => expect(him()).toHaveAttribute('data-place', name);
    const target = code => page.run(code), move = (x, y) => app.evaluate((_electron, at) => { globalThis.pointer = at; }, { x, y });
    // What Windows itself finds at a place on the screen.
    const under = (x, y) => app.evaluate(({ screen, BrowserWindow }, { page, ...at }) => { const p = screen.dipToScreenPoint(at), { execFileSync } = process.getBuiltinModule('node:child_process'); const handle = execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type 'using System;using System.Runtime.InteropServices;public class P{[StructLayout(LayoutKind.Sequential)]public struct T{public int X,Y;}[DllImport("user32.dll")]public static extern bool SetProcessDpiAwarenessContext(IntPtr v);[DllImport("user32.dll")]public static extern IntPtr WindowFromPoint(T p);[DllImport("user32.dll")]public static extern IntPtr GetAncestor(IntPtr h,uint f);[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);}';[void][P]::SetProcessDpiAwarenessContext([IntPtr](-4));$t=New-Object P+T;$t.X=${p.x};$t.Y=${p.y};$h=[P]::GetAncestor([P]::WindowFromPoint($t),2);$n=0;[void][P]::GetWindowThreadProcessId($h,[ref]$n);"$($h.ToInt64()) $((Get-Process -Id $n).ProcessName)"`], { encoding: 'utf8', windowsHide: true }).trim(), [found, program] = handle.split(' '); return found === String(page) ? 'the invented page' : BrowserWindow.getAllWindows().find(win => String(win.getNativeWindowHandle().readUInt32LE(0)) === found)?.webContents.getURL().slice(-60) || `another app: ${program}`; }, { x, y, page: page.handle });
    let spoken = 0; const say = async words => { const item_id = `said_${++spoken}`; await bebo.waitForTimeout(450); await tell({ type: 'input_audio_buffer.speech_started', item_id }); await bebo.waitForTimeout(60); await tell({ type: 'input_audio_buffer.speech_stopped', item_id }, { type: 'conversation.item.input_audio_transcription.completed', item_id, transcript: words, usage: { type: 'duration', seconds: 2 } }); };
    const speak = async (words, output = []) => { const id = `answer-${++spoken}`; await tell({ type: 'response.created', response: { id } }, { type: 'output_audio_buffer.started', response_id: id }, ...words.split(/(?<= )/).map(delta => ({ type: 'response.output_audio_transcript.delta', response_id: id, delta }))); return () => tell({ type: 'output_audio_buffer.stopped', response_id: id }, { type: 'response.done', response: { id, status: 'completed', output, usage: { input_tokens: 900, output_tokens: 60, total_tokens: 960, input_token_details: { audio_tokens: 300, text_tokens: 500, image_tokens: 100, cached_tokens: 0 }, output_token_details: { audio_tokens: 50, text_tokens: 10 } } } }); };
    const use = async (name, args) => { const id = `tool-${++spoken}`; await tell({ type: 'response.created', response: { id } }, { type: 'response.done', response: { id, status: 'completed', output: [{ type: 'function_call', call_id: id, name, arguments: JSON.stringify(args) }], usage: { input_tokens: 500, output_tokens: 20, total_tokens: 520 } } }); return id; };
    await desktop.evaluate(() => window.bebo.connect('local-test-key-never-sent')); await activate(page.app, 'page', { x: 700, y: 640 }); step('ready');

    // In the corner he lets the mouse through, and catches it only over himself.
    await bebo.waitForTimeout(600); const at = await bebo.locator('.live-bebo .bebo-avatar').boundingBox(), middle = [Math.round(at.x + at.width / 2), Math.round(at.y + at.height / 2)];
    assert.ok(middle[0] < 90 && middle[1] < 90, `He is not in the corner: ${middle}`); const before = await under(...middle); assert.doesNotMatch(before, /^another app/, `${before} is in front of the invented page. Close it and run this again`); assert.doesNotMatch(before, /live=1$/, 'His window catches clicks beside the pointer');
    await move(...middle); await expect(bebo.locator('.live-pill')).toBeVisible(); assert.match(await under(...middle), /live=1$/, 'He cannot be clicked'); await move(700, 640); await bebo.waitForTimeout(300); assert.doesNotMatch(await under(700, 640), /live=1$/, 'His window keeps the mouse after the pointer left him'); step('corner');

    // The first call asks. A refusal by the service is said in plain words.
    await button('Call Bebo').click(); await place('stage'); await expect(bebo.getByText('Talk with me?')).toBeVisible(); assert.equal(await app.evaluate(() => globalThis.dialled.length), 0);
    await app.evaluate(() => { globalThis.refuse = () => new Response(JSON.stringify({ error: { code: 'insufficient_quota' } }), { status: 429 }); });
    await button('Start talking').click(); await expect(bebo.locator('.live-panel')).toContainText('no credit left', { timeout: 10000 }); await app.evaluate(() => { globalThis.refuse = null; });
    await button('Talk to me').click(); await expect(label()).toContainText('Listening', { timeout: 15000 }); await expect.poll(() => service('calls.at(-1).open')).toBe(true);
    const [, dialled] = await app.evaluate(() => globalThis.dialled); assert.equal(dialled.key, 'Bearer local-test-key-never-sent'); assert.equal(dialled.session.model, 'gpt-realtime-2.1-mini'); assert.equal(dialled.session.audio.input.turn_detection.create_response, false);
    assert.equal(await bebo.evaluate(() => typeof window.bebo), 'undefined'); assert.equal((await events()).length, 0, 'Something was sent before anyone spoke');
    await expect.poll(() => service('calls.at(-1).heard'), { timeout: 8000 }).toBeGreaterThan(.01);
    // Waiting for strangers on the network makes Windows ask a firewall question, which nobody expects from a talk.
    const waiting = await app.evaluate(({ app: self }) => { const { execFileSync } = process.getBuiltinModule('node:child_process'), mine = new Set(self.getAppMetrics().map(item => String(item.pid))); return execFileSync('netstat.exe', ['-ano', '-p', 'UDP'], { encoding: 'utf8', windowsHide: true }).split('\n').map(line => line.trim().split(/\s+/)).filter(row => mine.has(row.at(-1)) && /:5353$/.test(row[1])).map(row => row[1]); });
    assert.deepEqual(waiting, [], 'Bebo listens for other computers on the network'); step('talking');

    // Every time the person speaks he looks, and he is not in the picture himself.
    await say('What is this?'); await expect.poll(async () => (await events('response.create')).length, { timeout: 10000 }).toBe(1);
    const [picture] = (await events('conversation.item.create')).filter(event => event.item.content?.some(part => part.type === 'input_image')); assert.ok(picture, 'No picture was sent'); const url = picture.item.content.find(part => part.type === 'input_image').image_url; fs.writeFileSync(path.join(shots, 'live-sent.jpg'), Buffer.from(url.split(',')[1], 'base64'));
    assert.ok(await service('calls.at(-1).largest') < 256000, 'One message is too large for the voice connection');
    const orange = await app.evaluate(async ({ nativeImage, screen }, image) => { const picture = nativeImage.createFromDataURL(image), size = picture.getSize(), data = picture.toBitmap(), { height } = screen.getPrimaryDisplay().bounds, end = Math.floor(size.height * (height - 60) / height) * size.width * 4; let count = 0; for (let i = 0; i < end; i += 4) if (data[i + 2] > data[i] + 40 && data[i + 2] > data[i + 1] + 20) count++; return count; }, url); assert.ok(orange < 50, `Bebo is in his own picture: ${orange}`);
    await service('calls.at(-1).gain.gain.value = .3; 0'); const quiet = await speak('This is a photo editor. '); await expect(label()).toContainText('Talking'); await expect(bebo.locator('.live-said')).toHaveText('This is a photo editor.');
    await expect.poll(() => bebo.locator('.live-body').evaluate(item => Number(item.style.getPropertyValue('--voice'))), { timeout: 6000 }).toBeGreaterThan(.02); await shoot('live=1', 'live-talking.png'); await service('calls.at(-1).gain.gain.value = 0; 0'); await quiet(); await expect(label()).toContainText('Listening');
    await say('And this?'); await expect.poll(async () => (await events('response.create')).length, { timeout: 10000 }).toBe(2); assert.equal((await events('conversation.item.delete')).length, 1, 'The old picture stays in the talk'); await (await speak('A save button.'))(); step('looks and answers');

    // "Show me": he draws on the real button, flies there, and reports back once.
    const shown = await use('show_on_screen', { question: 'Where do I crop the photo?' }); await place('beside'); const drawing = app.windows().find(window => window.url().includes('guide-draw.html')); await expect(drawing.locator('.note')).toHaveText('Click here');
    const ink = await drawing.locator('path.ink').first().evaluate(item => { const r = item.getBBox(); return [r.x, r.y, r.width, r.height]; }); [295, 255, 190, 60].forEach((value, i) => assert.ok(Math.abs(ink[i] - value) <= 2, `The box is at ${ink}`));
    await expect.poll(async () => (await events('conversation.item.create')).find(event => event.item.call_id === shown)?.item.output || '').toContain('Click Crop photo.'); await bebo.waitForTimeout(1200); await shoot('live=1', 'live-pointing.png'); await use('clear_screen', {}); await place('stage'); step('shows');

    const told = async words => (await events('conversation.item.create')).filter(event => event.item.role === 'system' && event.item.content[0].text.includes(words)).length;
    const results = () => app.evaluate(() => globalThis.sent.filter(body => !body.tools.some(tool => tool.name === 'write_on_screen')).at(-1).input.filter(item => item.type === 'function_call_output').map(item => { const { status, summary } = JSON.parse(item.output.find(part => part.type === 'input_text').text); return `${status}: ${summary}`; }).join(' | '));
    // A task he may only do after a yes. He clicks the real button, through his own window.
    await app.evaluate(({ screen }) => { const { width, height } = screen.getPrimaryDisplay().bounds; globalThis.plan = [{ name: 'observe_screen', args: { reason: 'Look at the photo editor' } }, { name: 'desktop_action', args: { observation_id: 'PICTURE', action: 'click', x: Math.round(390 / width * 1000), y: Math.round(285 / height * 1000), text: '', reason: 'Click Crop photo' } }, { name: 'observe_screen', args: { reason: 'Check the photo' } }, { name: 'finish', args: { outcome: 'done', summary: 'The photo is cropped.', evidence_ids: ['LAST'] } }]; });
    await activate(page.app, 'page', { x: 700, y: 640 }); await use('do_on_computer', { request: 'Crop the photo' }); await expect(bebo.getByText('May I do this?')).toBeVisible({ timeout: 15000 }); await expect(bebo.locator('.live-panel')).toContainText('You can also say'); await shoot('live=1', 'live-approval.png'); await bebo.waitForTimeout(500); await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(item => item.webContents.getURL().endsWith('index.html')).isMinimized()), { message: 'The main window has no taskbar button' }).toBe(true); assert.equal(await page.active(), true, 'The page is no longer the active window, so the step would go to another program'); assert.equal(await target('document.querySelector("button").textContent'), 'Crop photo');
    const front = await under(390, 285); assert.doesNotMatch(front, /^another app/, `${front} is in front of the invented page, so nothing was clicked`);
    // Only a yes to the step that he asked about aloud counts.
    // While someone uses the mouse or keyboard he does not click, but looks and asks again, and needs a new yes.
    const cropped = async () => await target('document.querySelector("button").textContent') === 'Cropped';
    for (let asked = 1; asked <= 5 && !await cropped(); asked++) {
      await expect.poll(() => told('Click Crop photo'), { timeout: 8000 }).toBe(asked); await (await speak('May I click Crop photo?'))(); await say('Yes.'); if (asked > 1) console.log('  The mouse or keyboard was in use, so he asked again.');
      await expect.poll(async () => await cropped() || await told('Click Crop photo') > asked, { timeout: 70000 }).toBe(true).catch(async error => { console.log('What the worker was told:', await results()); throw error; });
    }
    assert.equal(await cropped(), true, `The button was not clicked: ${await results()}`);
    await expect.poll(() => told('The photo is cropped.'), { timeout: 15000 }).toBe(1); await expect(bebo.locator('.live-panel')).toContainText('The photo is cropped.'); step('does a task');

    // A file needs a click: a spoken yes is not enough.
    const note = path.join(files, 'note.txt'); await app.evaluate((_electron, file) => { globalThis.plan = [{ name: 'write_file', args: { path: file, content: 'Hello from Bebo.', expected_sha256: '', reason: 'Save the note' } }, { name: 'read_file', args: { path: file, reason: 'Check the note' } }, { name: 'finish', args: { outcome: 'done', summary: 'The note is saved.', evidence_ids: ['LAST'] } }]; }, note);
    await use('do_on_computer', { request: 'Save a note' }); await expect(bebo.locator('.live-panel')).toContainText('needs a click', { timeout: 15000 }); await expect.poll(() => told('Save the note'), { timeout: 8000 }).toBe(1); await (await speak('Please click Allow.'))(); await say('Yes.'); await bebo.waitForTimeout(1200); assert.equal(fs.existsSync(note), false, 'A spoken yes saved a file');
    await button('Allow').click(); await expect.poll(() => told('The note is saved.'), { timeout: 15000 }).toBe(1); assert.equal(fs.readFileSync(note, 'utf8'), 'Hello from Bebo.'); step('asks for a click');

    // Stop ends everything: the running command, the talk, and the microphone.
    await desktop.evaluate(() => window.bebo.workConfigure({ terminal: 'auto' })); await app.evaluate((_electron, folder) => { globalThis.plan = [{ name: 'run_powershell', args: { command: 'Start-Sleep -Seconds 40', cwd: folder, timeout_seconds: 60, reason: 'Wait a while' } }]; }, files);
    await use('do_on_computer', { request: 'Wait for a while' }); await expect(label()).toContainText('Wait for a while', { timeout: 10000 }); await shoot('live=1', 'live-working.png'); await button('Stop').click();
    await expect(label()).toContainText('Ready when you are', { timeout: 6000 }); await expect.poll(() => service('calls.at(-1).closed'), { timeout: 8000 }).toBe(true); await expect.poll(async () => (await desktop.evaluate(() => window.bebo.workHistory())).tasks[0].status).toBe('stopped'); step('stops');

    // Typing: his window takes the keyboard, and gives it back to the app it came from.
    await activate(page.app, 'page', { x: 700, y: 640 }); assert.equal(await under(390, 285), 'the invented page'); await target('document.querySelector("button").textContent = "Crop photo"; document.querySelector("input").focus(); 0'); await button('Type instead').click(); await expect.poll(async () => (await info('live=1')).focused).toBe(true); await expect(bebo.getByRole('textbox', { name: 'Type to Bebo' })).toBeFocused();
    // With his drawings in front, which must not end up with the keyboard.
    await bebo.getByRole('textbox', { name: 'Type to Bebo' }).fill('Where do I crop?'); await bebo.keyboard.press('Enter'); await place('beside'); await bebo.keyboard.press('Escape'); await expect.poll(async () => (await info('live=1')).focusable).toBe(false); await expect.poll(() => page.active(), { timeout: 4000, message: 'The keyboard did not go back to the other app' }).toBe(true); step('keyboard');

    // If his window dies while he listens, the talk ends, and he can be called again.
    await button('Talk to me').click(); await expect(label()).toContainText('Listening', { timeout: 15000 }); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(item => item.webContents.getURL().includes('live=1')).webContents.forcefullyCrashRenderer());
    await expect.poll(() => info('live=1')).toBeUndefined(); await desktop.evaluate(() => window.bebo.guideOpen()); await expect.poll(async () => (await info('live=1'))?.visible, { timeout: 10000 }).toBe(true); bebo = app.windows().find(window => window.url().includes('live=1') && !window.isClosed() && window !== bebo); await expect(label()).toContainText('Listening', { timeout: 15000 });
    // Goodbye: he answers, stops listening, and goes back to his corner.
    await use('move_bebo', { place: 'goodbye' }); await place('corner'); await expect.poll(() => service('calls.at(-1).closed'), { timeout: 8000 }).toBe(true); step('comes back and says goodbye');

    // Resting costs almost nothing. The main window has an animated Bebo of its own, so it is put away.
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find(item => item.webContents.getURL().endsWith('index.html')).minimize(); }); await page.app.evaluate(() => globalThis.page.hide()); await move(700, 640); await bebo.waitForTimeout(2500); const usage = () => app.evaluate(({ app: self, BrowserWindow }) => { const mine = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().includes('live=1')).webContents.getOSProcessId(), list = self.getAppMetrics(); return { page: list.find(item => item.pid === mine)?.cpu.percentCPUUsage, graphics: list.find(item => item.type === 'GPU')?.cpu.percentCPUUsage, main: list.find(item => item.type === 'Browser')?.cpu.percentCPUUsage }; });
    await usage(); await bebo.waitForTimeout(3000); const idle = await usage(); console.log('Resting in the corner, share of the whole processor:', JSON.stringify(idle)); assert.ok(idle.page + idle.graphics + idle.main < 2, 'Resting Bebo keeps the computer busy');
    const ledger = await desktop.evaluate(() => window.bebo.usageGet('all')); assert.ok(ledger.totals.estimatedUsd > 0); assert.deepEqual(problems, []);
    console.log('PASS: corner, click-through, consent, refusal in plain words, a real voice connection, a picture at each sentence without Bebo in it, sound and words, drawings, a task after a spoken yes, a click needed for files, Stop, the keyboard goes back, recovery after a crash, goodbye and rest. The voice and all replies were invented locally.');
  } finally { await page?.close(); await app.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
