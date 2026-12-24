// Runs the real electron/main.cjs with stand-ins for Electron, Windows, the clock's owner
// (the person) and OpenAI. No window opens, nothing is clicked, and nothing is sent anywhere.
const Module = require('node:module'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const childProcess = require('node:child_process');
const { EventEmitter } = require('node:events');
const ROOT = path.join(__dirname, '../electron');
const GRAY = Buffer.alloc(320 * 180).toString('base64'), STRIPS = Array(20).fill(0);   // A still screen.
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// Each run has its own temporary folder. A late save can make it again, so it is removed once more at the very end.
const dirs = new Set(), clean = dir => { if (path.dirname(dir) === path.resolve(os.tmpdir())) fs.rmSync(dir, { recursive: true, force: true }); };
process.on('exit', () => { for (const dir of dirs) clean(dir); });
// script: what the worker's model chooses, one after another. work, assistant, guide: saved settings.
module.exports = async function boot({ work = {}, assistant = {}, guide = {}, script = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-whole-')); dirs.add(dir); const save = (name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
  if (Object.keys(work).length) save('work-settings.json', work); if (Object.keys(assistant).length) save('assistant-settings.json', { transcription: 'gpt-transcribe', autoActions: [], ...assistant });
  save('guide.json', { looking: true, agreed: true, corner: true, ...guide }); save('luna-credential.json', { version: 1, encrypted: Buffer.from('not-a-real-key-000000').toString('base64') });
  const APP = 9999, ANOTHER = 8888, sim = { app: APP, front: APP, wins: [], point: { x: 500, y: 500 }, idle: 10, actions: [], captures: [], requests: [], shortcuts: {}, confirmed: new Set() }, timers = new Set(); let ids = 100, alive = true;
  // What happened, for the message of a wait that failed.
  const began = Date.now(), story = [], tell = text => { if (!story.at(-1)?.endsWith(` ${text}`)) story.push(`${Date.now() - began} ${text}`); };
  // Windows tells a window that it lost the keyboard.
  const setFront = id => { if (sim.front === id) return; const old = sim.wins.find(win => win.id === sim.front); sim.front = id; if (old && !old.outdated) setImmediate(() => old.emit('blur')); };
  class Contents extends EventEmitter { constructor(id) { super(); this.id = id; this.sent = []; this.mainFrame = { url: '' }; } isDestroyed() { return false; } send(channel, value) { this.sent.push([channel, value]); if (channel === 'bebo:live-state') tell(`${value.work.phase}${value.work.id ? ` ${String(value.work.id).slice(0, 8)}` : ''}`); } setWindowOpenHandler() {} focus() {} }
  class BrowserWindow extends EventEmitter {
    constructor(options) { super(); this.id = ++ids; this.visible = options.show !== false; this.small = false; this.focusable = options.focusable !== false; this.box = { x: options.x || 0, y: options.y || 0, width: options.width, height: options.height }; this.webContents = new Contents(this.id); sim.wins.push(this); }
    loadURL(url) { this.url = url; this.webContents.mainFrame.url = url; setTimeout(() => this.webContents.emit('did-finish-load'), 5); return Promise.resolve(); }
    isDestroyed() { return false; } isVisible() { return this.visible && !this.small; } // As in Electron: a minimized window is not visible, but `visible` says whether it has its taskbar button.
    isMinimized() { return this.small; } show() { this.visible = true; } showInactive() { this.visible = true; } hide() { this.visible = false; if (sim.front === this.id) setFront(APP); }
    // Measured: when a program minimizes its window behind another one, Windows makes a third window active (hidden before: always, shown before: sometimes).
    minimize() { const shown = !this.small; this.small = this.visible = true; if (sim.front === this.id) setFront(APP); else if (shown) setFront(ANOTHER); } restore() { this.small = false; } focus() { if (this.focusable) setFront(this.id); } blur() { if (sim.front === this.id) setFront(APP); } isFocused() { return this.outdated || sim.front === this.id; }
    setFocusable(value) { this.focusable = value; this.outdated = !value && this.isFocused(); }   // Measured: a window that may not be active any more goes on saying that it is, and gets no blur.
    isFocusable() { return this.focusable; } setBounds(box) { this.box = box; } getBounds() { return this.box; } getNativeWindowHandle() { const handle = Buffer.alloc(8); handle.writeInt32LE(this.id); return handle; }
  }
  for (const name of ['setSkipTaskbar', 'setIgnoreMouseEvents', 'setAlwaysOnTop', 'setContentProtection', 'setMenu', 'setMinimumSize', 'moveTop', 'destroy']) BrowserWindow.prototype[name] = () => {};
  const display = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }, handlers = {};
  const screen = Object.assign(new EventEmitter(), { getPrimaryDisplay: () => display, getAllDisplays: () => [display], getDisplayNearestPoint: () => display, getDisplayMatching: () => display, getCursorScreenPoint: () => ({ ...sim.point }), dipToScreenRect: (_win, box) => box });
  const ipcMain = Object.assign(new EventEmitter(), { handle: (name, run) => { handlers[name] = run; }, removeHandler: name => { delete handlers[name]; } });
  const app = Object.assign(new EventEmitter(), { requestSingleInstanceLock: () => true, exit() {}, quit() {}, whenReady: () => Promise.resolve(), getPath: () => dir, isPackaged: false, commandLine: { appendSwitch() {} }, setAppUserModelId() {} });
  const electron = { app, BrowserWindow, ipcMain, screen, Menu: {}, shell: {}, dialog: {}, safeStorage: { isEncryptionAvailable: () => true, encryptString: text => Buffer.from(text), decryptString: bytes => bytes.toString() }, powerMonitor: Object.assign(new EventEmitter(), { getSystemIdleTime: () => sim.idle }), globalShortcut: { register: (keys, run) => { sim.shortcuts[keys] = run; return true; }, unregisterAll() {} } };

  // The two PowerShell helpers. The capture keeps the rule of windows.ps1: never a window of Bebo.
  const spawn = () => {
    const child = Object.assign(new EventEmitter(), { stdout: Object.assign(new EventEmitter(), { setEncoding() {} }), stderr: Object.assign(new EventEmitter(), { resume() {} }) }); let over = false;
    const end = (code, out) => { if (over) return; over = true; if (out) child.stdout.emit('data', JSON.stringify(out)); child.emit('close', code); }; child.kill = () => setImmediate(end, 1);
    child.stdin = Object.assign(new EventEmitter(), {
      write(line) { const { op, id, from } = JSON.parse(line); let extra = { controls: [] }; if (op === 'back') { extra = { back: sim.front === from }; if (extra.back) setFront(APP); } if (op === 'look' || op === 'snap') extra.image = 'QQ=='; if (op === 'look' || op === 'glance') Object.assign(extra, { gray: GRAY, strips: STRIPS }); setTimeout(() => { if (!over) child.stdout.emit('data', JSON.stringify({ id, ...extra }) + '\n'); }, 15); },
      end(text) {
        const { op, action, context, hwnd, protectedPids = [] } = JSON.parse(text);
        if (op === 'capture') { const own = protectedPids.includes(process.pid) && sim.wins.some(win => win.id === sim.front), target = String(own ? APP : sim.front); sim.captures.push(target); tell(`picture ${sim.captures.length}`); return void setTimeout(end, 40, 0, { image: 'QQ==', width: 1920, height: 1080, left: 0, top: 0, hwnd: target }); }
        if (op === 'taskbar') return void setTimeout(() => { const win = sim.wins.find(item => String(item.id) === hwnd); if (!over && !win.visible) win.small = win.visible = true; end(0, { ok: true }); }, 60);
        if (op === 'listen') return void setTimeout(end, 900, 0, { text: 'what is this' });   // The dictation of Windows.
        if (op === 'action') { sim.actions.push({ ...action, target: Number(context.hwnd), looks: sim.captures.length }); setFront(Number(context.hwnd)); }
        setTimeout(end, 60, 0, { ok: true });
      } });
    return child;
  };
  let turn = 0, observation = '';
  const fetch = async (url, options) => {
    if (!String(url).endsWith('/responses')) return Response.json({});
    const body = JSON.parse(options.body); sim.requests.push(body); await pause(30); const found = [...JSON.stringify(body.input).matchAll(/observation_id\\+":\\+"([0-9a-f-]{36})/g)].at(-1); if (found) observation = found[1];
    const next = script[Math.min(turn++, script.length - 1)]; tell(`model ${turn}: ${next.name || 'answer'}`); const usage = { input_tokens: 1, output_tokens: 1, total_tokens: 2 }, say = value => Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }], usage });
    if (!next.name) return say(next.reply === undefined ? { x: 0, y: 0, text: '', reason: 'Because', ...next } : next);
    const args = { ...(next.name === 'ask_user' ? {} : { reason: 'Because' }), ...next.args, ...(next.name === 'desktop_action' ? { observation_id: observation } : {}) };
    return Response.json({ output: [{ type: 'function_call', call_id: `call_${turn}`, name: next.name, arguments: JSON.stringify(args) }], usage });
  };

  const real = { load: Module._load, spawn: childProcess.spawn }, forget = () => { for (const file of Object.keys(require.cache)) if (path.dirname(file) === ROOT) delete require.cache[file]; };
  Module._load = function (name, ...rest) { return name === 'electron' ? electron : real.load.call(this, name, ...rest); }; childProcess.spawn = spawn; global.fetch = fetch; forget();
  try { require(path.join(ROOT, 'main.cjs')); const late = Date.now() + 10000; while (!sim.wins.some(win => win.url?.includes('?live=1') && win.isVisible()) && Date.now() < late) await pause(10); await pause(30); } finally { Module._load = real.load; childProcess.spawn = real.spawn; forget(); }
  sim.dashboard = sim.wins.find(win => win.url?.endsWith('index.html')); sim.bebo = sim.wins.find(win => win.url?.includes('?live=1'));
  const from = win => ({ sender: win.webContents, senderFrame: win.webContents.mainFrame }), sent = channel => sim.bebo.webContents.sent.filter(([name]) => name === channel).map(([, value]) => value);
  Object.assign(sim, { pause, sent,
    live: (action, value) => ipcMain.emit('bebo:live', from(sim.bebo), action, value), invoke: (name, ...args) => { tell(`main window: ${name}`); const done = Promise.resolve(handlers[`bebo:${name}`](from(sim.dashboard), ...args)); done.catch(error => tell(`${name} refused: ${error.message}`)); return done; }, state: () => sent('bebo:live-state').at(-1), events: () => sent('bebo:live-send').map(text => JSON.parse(text)),
    connect() { sim.live('talk'); const id = sent('bebo:live-call').at(-1); sim.live('opened', { id }); sim.voice = event => sim.live('event', { id, data: JSON.stringify(event) }); },
    // As the real service does: an answer that was cancelled before it began is still confirmed.
    settle() { const list = sim.events(), open = []; for (const event of list) if (event.type === 'response.create') open.push(event); else if (event.type === 'response.cancel' && !event.response_id) for (const ask of open) ask.gone ??= true;
      for (const ask of open) if (ask.gone && !sim.confirmed.has(ask.event_id)) { sim.confirmed.add(ask.event_id); const response = { id: `gone${++ids}`, metadata: ask.response.metadata }; sim.voice({ type: 'response.created', response }); sim.voice({ type: 'response.done', response: { ...response, status: 'cancelled', output: [] } }); } },
    tool(name, args, id = `r${++ids}`) { sim.settle(); sim.voice({ type: 'response.created', response: { id } }); sim.voice({ type: 'response.done', response: { id, status: 'completed', output: [{ type: 'function_call', call_id: `c${id}`, name, arguments: JSON.stringify(args) }] } }); },
    result: () => { const last = sim.events().filter(event => event.item?.type === 'function_call_output').at(-1); return last && JSON.parse(last.item.output); },
    async until(check, what, limit = 9000) { const end = Date.now() + limit; while (Date.now() < end) { if (check()) return; await pause(10); } throw Error(`Waited too long for: ${what}. Phase: ${sim.state()?.work.phase}\n${story.join(' | ')}`); },
    phase: (name, limit) => sim.until(() => sim.state().work.phase === name, `phase ${name}`, limit),
    // The person moves the mouse for so long.
    move(ms) { const timer = setInterval(() => { sim.point = { x: 200 + Math.random() * 800, y: 200 + Math.random() * 600 }; sim.idle = 0; }, 20); timers.add(timer); if (ms) setTimeout(() => { clearInterval(timer); sim.idle = 5; }, ms); },
    async close() { if (!alive) return; alive = false; for (const timer of timers) clearInterval(timer); app.emit('before-quit'); await pause(20); global.fetch = async () => { sim.requests.push('after closing'); throw Error('This Bebo is closed.'); }; clean(dir); },   // The real fetch never comes back, so a late request stays here.
  });
  return sim;
};
