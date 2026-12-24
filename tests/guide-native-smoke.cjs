// Bebo pointing things out in the real app: real windows, real screen helper, invented page.
// Model replies are made up locally; no API call or credential leaves this process.
const { _electron: electron, expect } = require('playwright/test');
const activate = require('./activate.cjs'), openPage = require('./page.cjs');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const executable = process.argv.slice(2).find(value => !value.startsWith('--')), shots = path.resolve('artifacts');
(async () => {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; fs.mkdirSync(shots, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-guide-smoke-'));
  const app = await electron.launch({ ...(executable ? { executablePath: path.resolve(executable), args: [`--user-data-dir=${profile}`] } : { args: ['.', `--user-data-dir=${profile}`] }), env, timeout: 30000 });
  const problems = []; app.process().stderr.on('data', data => { const text = String(data); if (/Uncaught|UnhandledPromise|TypeError|ReferenceError/.test(text)) problems.push(text.slice(0, 400)); });
  const info = name => app.evaluate(({ BrowserWindow }, part) => { const win = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().includes(part)); return win && { visible: win.isVisible(), focused: win.isFocused(), focusable: win.isFocusable(), top: win.isAlwaysOnTop(), protected: win.isContentProtected?.(), bounds: win.getBounds() }; }, name);
  const shoot = async (part, file) => { const data = await app.evaluate(async ({ BrowserWindow }, name) => (await BrowserWindow.getAllWindows().find(item => item.webContents.getURL().includes(name)).webContents.capturePage()).toPNG().toString('base64'), part); fs.writeFileSync(path.join(shots, file), Buffer.from(data, 'base64')); };
  let page;
  try {
    const desktop = await app.firstWindow(); await desktop.waitForSelector('h1', { timeout: 10000 });
    await desktop.evaluate(() => localStorage.setItem('bebo-sound', 'false'));
    const status = await desktop.evaluate(() => window.bebo.guideStatus()); console.log('Shortcut:', status.shortcut || 'none free', '| Stop shortcut:', status.stopShortcut);

    page = await openPage('<title>Invented photo editor</title><body style="margin:0;height:3000px;background:#fff;font:16px Segoe UI"><div style="position:absolute;inset:0 0 auto;height:64px;background:#e9edf3"></div><button style="position:absolute;left:300px;top:200px;width:180px;height:50px">Crop photo</button><button style="position:absolute;left:900px;top:240px;width:140px;height:44px">Save copy</button><input type="password" value="not-a-real-secret" style="position:absolute;left:300px;top:420px"><p style="position:absolute;left:300px;top:270px;width:420px">Choose a tool, then drag across the photo. These words sit close to the button.</p><div style="position:absolute;left:560px;top:330px;width:420px;height:260px;background:linear-gradient(135deg,#7fb2d9,#f0c987)"></div></body>');
    // Stands for a password manager: a window that asked Windows to keep it out of pictures.
    await page.app.evaluate(async ({ BrowserWindow }) => {
      const { x, y } = globalThis.page.getBounds(), guarded = globalThis.guarded = new BrowserWindow({ x: x + 1100, y: y + 420, width: 260, height: 120, frame: false, show: false, webPreferences: { contextIsolation: true, nodeIntegration: false } });
      await guarded.loadURL('data:text/html,<button>Guarded entry</button>'); guarded.setContentProtection(true); guarded.showInactive(); guarded.moveTop();
    });
    await app.evaluate(async ({ screen }) => {
      globalThis.sent = []; globalThis.hold = null;
      const answer = globalThis.answer = { reply: 'Click Crop photo, then drag over the part you want to keep.', more_steps: true, marks: [{ shape: 'box', control: 'Crop photo', x: 0, y: 0, width: 0, height: 0, text: 'Click here first' }, { shape: 'arrow', control: 'Save copy', x: 0, y: 0, width: 0, height: 0, text: 'Then save it here' }] };
      globalThis.fetch = async (url, options) => {
        if (String(url).includes('/models/')) return new Response('{}');
        if (!String(url).endsWith('/responses')) throw Error('Unexpected network request in contained test');
        const body = JSON.parse(options.body); globalThis.sent.push(body); const list = body.input.at(-1).content?.[1]?.text || '';
        if (globalThis.hold) await new Promise((resolve, reject) => { options.signal.addEventListener('abort', () => { globalThis.aborted = true; reject(options.signal.reason); }); });
        // `nth` picks one of several controls with the same name.
        const answer = globalThis.answer, marks = answer.marks.map(({ nth = 0, ...mark }) => ({ ...mark, control: [...list.matchAll(new RegExp(`(c\\d+) \\w+ "${mark.control}"`, 'g'))][nth]?.[1] || '' }));
        return new Response(JSON.stringify({ status: 'completed', model: 'gpt-6-luna', usage: { input_tokens: 2500, output_tokens: 90 }, output: [{ type: 'function_call', name: 'write_on_screen', arguments: JSON.stringify({ ...answer, marks }) }] }));
      };
      globalThis.pointer = { x: 700, y: 640 }; screen.getCursorScreenPoint = () => ({ x: screen.getPrimaryDisplay().bounds.x + globalThis.pointer.x, y: screen.getPrimaryDisplay().bounds.y + globalThis.pointer.y });
    });

    // He waits in the corner from the start, lets the mouse through, and is not connected yet.
    await expect.poll(async () => (await info('live=1'))?.visible, { timeout: 10000 }).toBe(true);
    let bebo = app.windows().find(window => window.url().includes('live=1')), drawing = app.windows().find(window => window.url().includes('guide-draw.html')); assert.ok(bebo && drawing); await bebo.waitForSelector('[data-place=corner]');
    const button = (name, page = bebo) => page.getByRole('button', { name, exact: true }), panel = () => bebo.locator('.live-panel'), reply = () => bebo.locator('.live-reply p').first(), box = () => bebo.getByRole('textbox', { name: 'Type to Bebo' });
    await activate(page.app, 'page', { x: 700, y: 640 }); await page.app.evaluate(() => { globalThis.guarded.showInactive(); globalThis.guarded.moveTop(); });
    await desktop.evaluate(() => window.bebo.guideOpen()); await expect(panel()).toContainText('Connect Luna first'); assert.equal(await app.evaluate(() => globalThis.sent.length), 0); await shoot('live=1', 'guide-connect.png');
    await desktop.evaluate(() => window.bebo.connect('local-test-key-never-sent')); await expect(panel()).not.toContainText('Connect Luna first');
    // Someone who prefers typing gets the box, with the keyboard in it, and no microphone.
    const ask = async words => { await box().click(); await expect.poll(async () => (await info('live=1')).focused).toBe(true); await box().fill(words); await bebo.keyboard.press('Enter'); };
    await button('Type instead').click(); await expect(box()).toBeFocused(); await ask('How do I crop this photo?');

    // Ask: one request with a picture, and drawings exactly on the real buttons.
    await expect(reply()).toHaveText('Click Crop photo, then drag over the part you want to keep.', { timeout: 15000 });
    await expect(drawing.locator('.note')).toHaveCount(2); await expect(box()).toHaveValue(''); await expect(button('Next step')).toBeVisible();
    const request = await app.evaluate(() => globalThis.sent[0]); assert.equal(await app.evaluate(() => globalThis.sent.length), 1);
    const listed = request.input.at(-1).content[1].text; assert.match(listed, /Button "Crop photo"/); assert.equal(JSON.stringify(request).includes('not-a-real-secret'), false); assert.equal(listed.includes('Type to Bebo'), false, 'Bebo read himself'); assert.equal(listed.includes('Guarded entry'), false, 'A window kept out of pictures was read');
    await page.app.evaluate(() => globalThis.guarded.destroy());
    fs.writeFileSync(path.join(shots, 'guide-sent.jpg'), Buffer.from(request.input.at(-1).content[2].image_url.split(',')[1], 'base64'));
    const line = await drawing.locator('path.ink').first().evaluate(path => { const r = path.getBBox(); return [r.x, r.y, r.width, r.height]; });
    [295, 195, 190, 60].forEach((value, i) => assert.ok(Math.abs(line[i] - value) <= 2, `Box is at ${line}`));
    const draw = await info('guide-draw'), shown = await info('live=1'); assert.equal(draw.focusable, false); assert.equal(draw.top, true); assert.equal(shown.top, true);
    // Bebo flew over, and covers neither the buttons nor his own notes.
    await expect(bebo.locator('.live-bebo')).toHaveAttribute('data-place', 'beside'); await bebo.waitForTimeout(1500); const him = await bebo.locator('.live-bebo .bebo-avatar').boundingBox(), over = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    for (const rect of [{ x: 300, y: 200, width: 180, height: 50 }, { x: 900, y: 240, width: 140, height: 44 }, ...await Promise.all((await drawing.locator('.note').all()).map(note => note.boundingBox()))]) assert.equal(over(him, rect), false, `Bebo covers something: ${JSON.stringify({ him, rect })}`);
    assert.ok(Math.hypot(him.x + him.width / 2 - 390, him.y + him.height / 2 - 225) < 260, `Bebo is far from the button: ${JSON.stringify(him)}`);
    await shoot('guide-draw', 'guide-drawing.png'); await shoot('live=1', 'guide-answer.png');

    // The picture and the change check must not contain Bebo or the drawings.
    // Without the bottom strip: taskbar icons have colours of their own, and a taskbar that hides itself is not left out of the work area.
    const clean = await app.evaluate(async ({ nativeImage, screen }) => { const url = globalThis.sent[0].input.at(-1).content[2].image_url, image = nativeImage.createFromDataURL(url), size = image.getSize(), data = image.toBitmap(); let orange = 0, ink = 0; const { bounds } = screen.getPrimaryDisplay(), end = Math.floor(size.height * (bounds.height - 60) / bounds.height) * size.width * 4; for (let i = 0; i < end; i += 4) { if (data[i + 2] > 225 && data[i + 1] < 170 && data[i] < 130) orange++; if (data[i] < 40 && data[i + 1] < 40 && data[i + 2] < 40) ink++; } return { size, orange, ink }; });
    assert.ok(clean.orange < 50 && clean.ink < 4000, `The picture contains Bebo himself: ${JSON.stringify(clean)}`);
    // Still there after several checks: the drawings do not count as a change.
    await bebo.waitForTimeout(2200); await expect(drawing.locator('.note')).toHaveCount(2);

    // The same place with another name is not the same button any more.
    const first = 'document.querySelector("button")'; await page.run(`${first}.textContent='Undo crop';0`);
    await expect(drawing.locator('.note')).toHaveCount(1, { timeout: 6000 }); await expect(drawing.locator('.note')).toContainText('Then save it here');
    await page.run(`${first}.textContent='Crop photo';0`);

    // A click goes through Bebo's window and the drawing layer to the page beneath them.
    const passes = await app.evaluate(async ({ screen }) => { const p = screen.dipToScreenPoint({ x: 390, y: 225 }); const { execFileSync } = process.getBuiltinModule('node:child_process'); return execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type 'using System;using System.Runtime.InteropServices;public class P{[StructLayout(LayoutKind.Sequential)]public struct T{public int X,Y;}[DllImport("user32.dll")]public static extern bool SetProcessDpiAwarenessContext(IntPtr v);[DllImport("user32.dll")]public static extern IntPtr WindowFromPoint(T p);[DllImport("user32.dll")]public static extern IntPtr GetAncestor(IntPtr h,uint f);}';[void][P]::SetProcessDpiAwarenessContext([IntPtr](-4));$t=New-Object P+T;$t.X=${p.x};$t.Y=${p.y};[P]::GetAncestor([P]::WindowFromPoint($t),2).ToInt64()`], { encoding: 'utf8', windowsHide: true }).trim(); }) === String(page.handle);
    assert.equal(passes, true, 'The drawing layer would catch clicks');

    // Scrolling the page removes drawings that no longer point at anything, but keeps the words.
    await page.run('scrollTo(0,120)'); await expect.poll(async () => (await info('guide-draw')).visible, { timeout: 6000 }).toBe(false);
    await expect(reply()).toContainText('Click Crop photo'); await expect(bebo.locator('.live-bebo')).toHaveAttribute('data-place', 'stage');
    await page.run('scrollTo(0,0)');

    // Next step looks again and carries the conversation.
    await button('Next step').click(); await expect.poll(() => app.evaluate(() => globalThis.sent.length)).toBe(2); await expect(drawing.locator('.note')).toHaveCount(2);
    const second = await app.evaluate(() => globalThis.sent[1]); assert.equal(second.input.length, 3); assert.equal(second.input[0].content, 'How do I crop this photo?');
    // Filling in a form as told keeps the drawing for the last step, which has not changed.
    const inPage = code => page.run(`${code};0`), marked = (...marks) => app.evaluate((_electron, list) => { globalThis.answer = { ...globalThis.answer, marks: list }; }, marks.map(mark => ({ shape: 'box', x: 0, y: 0, width: 0, height: 0, text: 'Here', ...mark })));
    const askAbout = ask;
    await inPage(`window.old=document.body.innerHTML;document.body.innerHTML='<div style="position:absolute;left:300px;top:200px;width:300px"><input aria-label="Full name" style="width:280px;height:30px;font-size:18px"><input aria-label="Email address" style="width:280px;height:30px;margin:8px 0;font-size:18px"><button style="width:280px;height:34px">Continue</button></div>'`);
    await marked({ control: 'Full name' }, { control: 'Email address' }, { control: 'Continue' }); await askAbout('How do I sign up?'); await expect(drawing.locator('.note')).toHaveCount(3, { timeout: 15000 });
    await inPage(`document.querySelectorAll('input')[0].value='An invented name'`); await bebo.waitForTimeout(900); await inPage(`document.querySelectorAll('input')[1].value='invented.address@example.com'`); await bebo.waitForTimeout(2500); await expect(drawing.locator('.note')).toHaveCount(3);
    // In a table, the same button in the same place can belong to another row.
    const people = `['Amal Harbi','Omar Saleh','Lina Faris','Yusuf Nasser','Huda Karim','Sami Aziz','Rana Tawfiq','Fahad Zaid']`;
    await inPage(`document.body.innerHTML='<table style="position:absolute;left:300px;top:150px;border-spacing:0;font-size:16px">'+${people}.map((n,i)=>'<tr style="height:36px"><td style="width:260px">'+n+'</td><td style="width:200px">'+(i*3187+1204)+'</td><td><button>Delete</button></td></tr>').join('')+'</table>'`); await bebo.waitForTimeout(300);
    const cell = await app.evaluate(({ screen }) => { const { width, height } = screen.getPrimaryDisplay().bounds; return { x: Math.round(560 / width * 1000), y: Math.round((150 + 36 * 5 + 8) / height * 1000), width: Math.round(60 / width * 1000), height: Math.round(20 / height * 1000) }; });
    await marked({ control: 'Delete', nth: 4 }, { control: '', ...cell }); await askAbout('Which entry is the copy?'); await expect(drawing.locator('.note')).toHaveCount(2, { timeout: 15000 }); await bebo.waitForTimeout(1800); await expect(drawing.locator('.note')).toHaveCount(2); await shoot('guide-draw', 'guide-table.png');
    await inPage(`document.querySelector('tr').remove()`); await expect.poll(async () => (await info('guide-draw')).visible, { timeout: 6000 }).toBe(false);
    await inPage(`document.body.innerHTML=window.old`); await app.evaluate(() => { globalThis.answer = { reply: 'Click Crop photo, then drag over the part you want to keep.', more_steps: true, marks: [{ shape: 'box', control: 'Crop photo', x: 0, y: 0, width: 0, height: 0, text: 'Click here first' }, { shape: 'arrow', control: 'Save copy', x: 0, y: 0, width: 0, height: 0, text: 'Then save it here' }] }; });

    // If the drawing layer dies, the words stay and the next answer draws on a new layer.
    const crash = part => app.evaluate(({ BrowserWindow }, name) => BrowserWindow.getAllWindows().find(item => item.webContents.getURL().includes(name)).webContents.forcefullyCrashRenderer(), part);
    await crash('guide-draw'); await expect.poll(() => info('guide-draw')).toBeUndefined(); assert.equal((await info('live=1')).visible, true); await expect(reply()).toContainText('Click Crop photo');
    await button('Next step').click(); await expect.poll(async () => (await info('guide-draw'))?.visible, { timeout: 10000 }).toBe(true); drawing = app.windows().find(window => window.url().includes('guide-draw.html') && !window.isClosed() && window !== drawing); await expect(drawing.locator('.note')).toHaveCount(2);
    // If Bebo's own window dies, his drawings go with it, and calling him brings him back.
    await crash('live=1'); await expect.poll(async () => (await info('guide-draw')).visible).toBe(false); assert.equal(await info('live=1'), undefined); assert.equal((await desktop.evaluate(() => window.bebo.guideStatus())).open, false);
    await desktop.evaluate(() => window.bebo.guideOpen()); await expect.poll(async () => (await info('live=1'))?.visible, { timeout: 10000 }).toBe(true); bebo = app.windows().find(window => window.url().includes('live=1') && !window.isClosed() && window !== bebo);
    // He asks about the voice first; typing needs no agreement.
    await expect(panel()).toContainText('Talk with me?'); await button('Just type').click(); await expect(reply()).toContainText('Click Crop photo'); await page.app.evaluate(() => globalThis.page.showInactive());

    // Stop, from Bebo and from the emergency stop, cancels the request itself.
    for (const stop of [() => button('Stop').click(), () => desktop.evaluate(() => window.bebo.stop())]) {
      const asked = await app.evaluate(() => { globalThis.hold = true; globalThis.aborted = false; return globalThis.sent.length; }); await ask('A question that will be stopped');
      // The request itself, not the label: the words of the last question fade out slowly.
      await expect.poll(() => app.evaluate(() => globalThis.sent.length), { timeout: 10000 }).toBe(asked + 1); await stop();
      await expect.poll(() => app.evaluate(() => globalThis.aborted)).toBe(true); await expect(button('Stop')).toBeHidden(); await expect(box()).toHaveValue('A question that will be stopped');
    }
    await app.evaluate(() => { globalThis.hold = null; });

    // Looking off: words only, even when the choice cannot be saved.
    const saved = path.join(profile, 'guide.json'); fs.rmSync(saved, { force: true }); fs.mkdirSync(saved);
    const looking = bebo.getByRole('switch', { name: 'Look at my screen' }); await button('More').click(); await looking.click(); await expect(looking).toHaveAttribute('aria-checked', 'false'); await expect(panel()).toContainText('until Bebo closes'); fs.rmdirSync(saved); const before = await app.evaluate(() => globalThis.sent.length);
    await app.evaluate(() => { const real = globalThis.fetch; globalThis.fetch = async (url, options) => { const body = JSON.parse(options.body); globalThis.sent.push(body); globalThis.fetch = real; return new Response(JSON.stringify({ output: [{ type: 'function_call', name: 'write_on_screen', arguments: JSON.stringify({ reply: 'PNG هو نوع من ملفات الصور.', marks: [], more_steps: false }) }] })); }; });
    await ask('ما هو PNG؟'); await expect(reply()).toContainText('PNG هو'); await expect(reply()).toHaveAttribute('dir', 'rtl');
    assert.equal(JSON.stringify(await app.evaluate((_electron, i) => globalThis.sent[i], before)).includes('input_image'), false); await shoot('live=1', 'guide-arabic.png'); await looking.click(); assert.equal(JSON.parse(fs.readFileSync(saved)).looking, true);

    // Back to the corner: the keyboard goes back to the other app, and the page there gets it.
    await button('Rest in the corner').click(); await expect(bebo.locator('.live-bebo')).toHaveAttribute('data-place', 'corner'); await expect.poll(async () => (await info('live=1')).focusable).toBe(false); await expect.poll(() => page.active(), { timeout: 4000, message: 'The keyboard did not go back to the page' }).toBe(true);
    // The real keys call him again.
    const press = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms;[System.Windows.Forms.SendKeys]::SendWait('^%${status.shortcut.at(-1).toLowerCase()}')`], { windowsHide: true });
    if (status.shortcut) { press(); await expect(bebo.locator('.live-bebo')).toHaveAttribute('data-place', 'stage'); press(); await expect(bebo.locator('.live-bebo')).toHaveAttribute('data-place', 'corner'); }
    // Only his own page may use his channel, and that page has no way to the rest of Bebo.
    assert.equal(await drawing.evaluate(() => typeof window.beboLive), 'undefined'); assert.equal(await desktop.evaluate(() => typeof window.beboLive), 'undefined'); assert.equal(await bebo.evaluate(() => typeof window.bebo), 'undefined');
    const ledger = await desktop.evaluate(() => window.bebo.usageGet('all')); assert.ok(ledger.totals.requests >= 5 && ledger.totals.estimatedUsd > 0);
    assert.deepEqual(problems, []);
    console.log('PASS: Bebo waits in the corner, comes when called, one request per question, exact drawings on real controls, he lands beside them without covering anything, clicks pass through, he is left out of the picture, a guarded window is not read, drawings removed after scrolling, a new button name or a moved table row, kept while a form is filled in, Next step, recovery after a crash, Stop, words-only mode, Arabic, the shortcut and cost tracking. Model replies were invented locally.');
  } catch (error) {
    // Says whether the page was in front, and what Bebo was given, without printing names from other programs.
    const facts = await app.evaluate(({ powerMonitor }) => { const list = globalThis.sent?.at(-1)?.input.at(-1).content?.[1]?.text || ''; return { secondsSinceInput: powerMonitor.getSystemIdleTime(), questions: globalThis.sent?.length, controlsListed: (list.match(/^c\d+ /gm) || []).length, pageButtonsListed: (list.match(/"(Crop photo|Save copy|Delete|Continue)"/g) || []).length }; }).catch(() => ({}));
    console.log('When it failed:', JSON.stringify({ pageInFront: await page?.active().catch(() => null), ...facts })); console.log('Bebo says:', (await app.windows().find(window => window.url().includes('live=1') && !window.isClosed())?.locator('.live-panel').innerText().catch(() => '-') || '-').replace(/\s+/g, ' ').slice(0, 200)); throw error;
  } finally { await page?.close(); await app.close(); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
