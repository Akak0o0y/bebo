// Bebo on the screen: a see-through window he lives in, the layer he draws on, and the
// live talk. Work on the computer is done by Bebo's worker in main.cjs, not here.
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { BrowserWindow, screen, ipcMain } = require('electron');
const { GuideEyes } = require('./guide-eyes.cjs');
const { GuideSession } = require('./guide-session.cjs');
const { GuideSettings } = require('./guide-settings.cjs');
const { perch, outer } = require('./guide-layout.cjs');
const { LiveTalk } = require('./live-talk.cjs');
const { sessionConfig } = require('./live-contract.cjs');
const { placeCall } = require('./live-call.cjs');
const { liveWindow, sendWindow } = require('./window-state.cjs');

const DRAW = pathToFileURL(path.join(__dirname, 'guide-draw.html')).href;
const WATCH = 33, UNANSWERED = 400, CONNECT_WITHIN = 30000, PERCHED = 84, KEYBOARD_WITHIN = 700;
const DRAFT = 20000, EMPTY_BOX = 6000, PAUSE = 1500;   // How long an open typing box holds back the next step, and how long after the person allowed it.
const PICTURE = 225000;   // One message on the voice connection may hold about 256 KB.
// Before this Windows 10 version, Bebo and his drawings would appear inside the picture.
const canLook = process.platform === 'win32' && Number(os.release().split('.')[2]) >= 19041;
const inside = rect => rect && ['x', 'y', 'w', 'h'].every(key => Number.isFinite(rect[key])) ? { x: rect.x, y: rect.y, w: Math.max(0, rect.w), h: Math.max(0, rect.h) } : null;

class Live {
  constructor({ directory, script, url, key, request, blocked, work, record, appearance, openDashboard, onShow = () => {}, onListen = () => {}, onChange = () => {} }) {
    Object.assign(this, { url, key, work, record, appearance, openDashboard, onShow, onListen, onChange, made: new Set(), place: 'corner', typing: false, asking: false, typist: false, over: false, solid: false, hands: false, waiting: false, problem: '', panel: null, calls: 0, shortcut: '', draft: false, typedAt: 0, wants: null, urged: false, phase: '', landed: '' });
    this.settings = new GuideSettings(directory);
    this.eyes = new GuideEyes({ start: () => spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }) });
    this.session = new GuideSession({ request, blocked, start: async task => work.start(task), onChange: () => this.refresh(), look: signal => this.eyes.look(this.display(), this.handles(), signal), glance: (display, places) => this.eyes.glance(display, places), list: display => this.eyes.list(display, this.handles()) });
    this.session.looking = this.looking;
    this.talk = new LiveTalk({ look: () => this.eyes.snap(this.display(), PICTURE), looking: () => this.looking, show: question => this.session.show(question), erase: () => this.session.erase(), work,
      move: place => this.setPlace(place === 'corner' ? 'corner' : 'stage'), send: event => sendWindow(this.window, 'bebo:live-send', JSON.stringify(event)), hangUp: reason => this.hangUp(reason), onChange: () => this.refresh(),
      track: ({ kind, usage }) => record(kind, kind === 'voice' ? this.model : 'gpt-transcribe', { usage }) });
    this.listener = (event, action, value) => { if (this.mine(event)) this.receive(action, value); };
    ipcMain.on('bebo:live', this.listener);
    ipcMain.handle('bebo:live-dial', (event, id, offer) => this.mine(event) ? this.dial(id, offer) : '');
    this.moved = () => { this.session.erase(); this.fit(); };
    for (const name of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(name, this.moved);
  }
  mine(event) { return liveWindow(this.window) && event.sender === this.window.webContents && event.senderFrame === event.sender.mainFrame && event.senderFrame.url === this.url; }
  get looking() { return canLook && this.settings.value.looking; }
  // The person is in the middle of typing to him. A step now would send their next words to another app.
  // Once a window may not be active any more, Electron goes on saying that it is.
  get hasKeys() { return this.window.isFocusable() && this.window.isFocused(); }
  get composing() { return this.typing && this.open && this.hasKeys && Date.now() - this.typedAt < (this.urged ? PAUSE : this.draft ? DRAFT : EMPTY_BOX); }
  // The person allowed the step, so words left in the box hold it back no longer than a pause in the typing.
  goAhead() { this.urged = true; }
  get open() { return liveWindow(this.window) && this.window.isVisible(); }

  receive(action, value) {
    const { session, talk } = this;
    if (action === 'ready') { this.over = false; this.mouse(); this.refresh(); }
    else if (action === 'over') { this.pointAt = 0; if (typeof value === 'boolean') { this.over = value; this.mouse(); } }
    else if (action === 'panel') { this.panel = inside(value); if (JSON.stringify(this.landing(this.targets())) !== this.landed) this.refresh(); else this.draw(); }
    else if (action === 'draft') { this.draft = value === true; if (this.draft) this.typedAt = Date.now(); }
    else if (action === 'keyboard') { if (value === true) this.takeKeyboard(false); }
    else if (action === 'type') { this.typing = value === true; if (this.typing) { this.asking = false; this.takeKeyboard(); this.warm(); } else this.giveKeyboard(); this.refresh(); }
    else if (action === 'dismiss') this.dismiss();
    else if (action === 'ask') this.ask(value);
    else if (action === 'next') void session.next();
    else if (action === 'again') void session.again();
    else if (action === 'erase') session.erase();
    else if (action === 'clear') { this.problem = ''; session.clear(); }
    else if (action === 'talk') this.listen();
    else if (action === 'quiet') this.hangUp('goodbye', false);
    else if (action === 'mute') { if (typeof value === 'boolean') talk.mute(value); }
    else if (action === 'hush') talk.hush();
    else if (action === 'agree') { this.asking = false; if (value === true) { this.save({ agreed: true }); this.listen(); this.giveKeyboard(); } else { this.typist = true; this.typing = true; this.takeKeyboard(); this.refresh(); } }
    else if (action === 'place') { if (value === 'corner' || value === 'stage') this.setPlace(value); }
    else if (action === 'call') this.callOver();
    else if (action === 'stop') { this.work.stopAll(); this.spare(); }
    else if (action === 'refuse') { this.work.stop(); this.spare(); }
    else if (action === 'close') { this.work.stopAll(); this.hide(); }
    else if (action === 'allow') { this.giveKeyboard(); this.attempt(() => this.work.approve(value)); }
    else if (action === 'answer') { if (typeof value === 'string') { this.attempt(() => this.work.answer(value)); this.spare(); } }
    else if (action === 'open') this.openDashboard();
    else if (action === 'setting') { this.save(value); this.spare(); }
    else if (value?.id === this.calls && value.id) this.heardFromCall(action, value);
  }
  heardFromCall(action, { data, reason }) {
    const { talk } = this;
    if (action === 'opened') { clearTimeout(this.connecting); talk.opened(); this.warm(); }
    else if (action === 'event') { if (typeof data !== 'string' || data.length > 2e6) return; let event; try { event = JSON.parse(data); } catch { return; } talk.receive(event); }
    else if (action === 'lost') { if (talk.on) this.hangUp('lost'); }
    else if (action === 'failed') this.broke({ plain: true, message: reason === 'microphone' ? 'I could not use the microphone. Allow it in Windows Settings, Privacy, Microphone, then try again.' : reason === 'missing' ? 'I could not find a microphone. Connect one, or type to me.' : 'The voice connection could not start. Check your internet connection.' });
  }
  // Puts away what is written about a problem. The last answer stays.
  dismiss() { this.problem = ''; this.talk.settle(); this.session.dismiss(); }
  async attempt(run) { this.problem = ''; try { await run(); } catch (error) { this.problem = String(error?.message || 'This did not work.').slice(0, 300); this.refresh(); } }
  save(patch) {
    try { this.settings.update(patch); this.unsaved = false; } catch (error) { if (/Invalid/.test(error.message)) return; this.unsaved = true; }
    if (Object.hasOwn(patch, 'looking')) { this.session.setLooking(this.looking); if (!this.looking) { this.talk.forgetPicture(); this.work.lookingOff(); } this.warm(); }
    this.refresh();
  }
  // Typed words join the talk, correct the running task, or are a question for the guide.
  ask(value) {
    const words = typeof value === 'string' ? value.trim() : ''; if (!words || words.length > 4000) return;
    this.problem = ''; this.draft = false; this.typedAt = 0; const { phase } = this.work.state();
    if (this.talk.on) return void this.talk.type(words);
    if (phase === 'question') return void this.attempt(() => this.work.answer(words));
    if (phase === 'working' || phase === 'approval') return void this.attempt(() => { if (!this.work.change(words)) throw Error('This task cannot be changed. Stop it first, then ask again.'); this.note = 'Passed on.'; });
    void this.session.ask(words);
  }

  // Talking ------------------------------------------------------------
  // The shortcut, or a click on Bebo in his corner: he comes and listens. Again: he goes back.
  async callOver() {
    if (this.open && (this.talk.state.link !== 'off' || (this.place === 'stage' && (this.typing || this.asking || !this.key())))) { this.hangUp('goodbye', false); this.asking = false; return this.setPlace('corner'); }
    await this.show('stage'); if (!this.open) return; if (!this.key()) return this.takeKeyboard();
    if (this.settings.value.agreed) this.listen(); else if (this.typist) this.receive('type', true); else { this.asking = true; this.refresh(); this.takeKeyboard(); }
  }
  // The button in the main window: it brings him, and never sends him away.
  async comeOver() { if (this.open && this.talk.state.link !== 'off') return this.setPlace('stage'); if (!this.open || this.place !== 'stage') await this.callOver(); }
  listen() {
    if (!this.open || this.talk.state.link !== 'off') return;
    if (!this.key()) return this.setPlace('stage');
    if (!this.settings.value.agreed) { this.asking = true; return this.setPlace('stage'); }
    this.onListen(); this.problem = ''; this.dialing = new AbortController(); this.calls++; this.talk.begin(); sendWindow(this.window, 'bebo:live-call', this.calls);
    clearTimeout(this.connecting); const id = this.calls; this.connecting = setTimeout(() => { if (id === this.calls && this.talk.state.link === 'calling') this.broke({ name: 'TimeoutError' }); }, CONNECT_WITHIN);
  }
  async dial(id, offer) {
    if (id !== this.calls || this.talk.state.link !== 'calling') return '';
    const session = sessionConfig(this.settings.value); this.model = session.model;
    try { const answer = await placeCall({ offer, session, key: this.key(), signal: AbortSignal.any([this.dialing.signal, AbortSignal.timeout(20000)]) }); return id === this.calls ? answer : ''; }
    catch (error) { if (id === this.calls && this.talk.state.link === 'calling') this.broke(error); return ''; }
  }
  cutOff() { this.calls++; clearTimeout(this.connecting); this.dialing?.abort(); sendWindow(this.window, 'bebo:live-hang'); }
  hangUp(reason = '', home = reason === 'goodbye') {
    if (this.talk.state.link === 'off') return; this.cutOff(); this.talk.end(reason);
    // What was written during the talk goes with it, unless it still points at something.
    if (reason === 'goodbye' || !this.session.state.marks.length) this.session.finish();
    if (home) this.setPlace('corner');
  }
  broke(error) { this.cutOff(); this.talk.fail(error); }

  // Called by the worker's owner ----------------------------------------
  workChanged() { const { phase } = this.work.state(), was = this.phase; this.phase = phase; this.talk.workChanged(); if (was === 'question' && phase !== was) this.spare(); if (was === 'working' && phase !== was) this.urged = false; this.refresh(); }
  // Stop was pressed: nothing acts, listens or speaks any more. A spoken "stop" ends only the task.
  stopped(listening) { this.session.stop(); this.session.erase(); this.talk.hush(); if (!listening) this.hangUp(); this.spare(); }
  // While the worker moves the mouse or types, Bebo catches nothing and holds no keyboard.
  handsOff(value) {
    this.hands = value; this.mouse(); this.refresh(); if (value) return this.giveKeyboard();
    // A box that was opened meanwhile gets the keyboard now.
    const { wants } = this; this.wants = null; if (wants !== null && (this.typing || this.asking || this.waitingForWords())) this.takeKeyboard(wants);
    return Promise.resolve();
  }
  makeWay(value) { this.waiting = value; this.refresh(); }
  connectionChanged() { this.hangUp(); this.session.dismiss(); this.refresh(); }

  // Windows --------------------------------------------------------------
  display() { const found = this.home || screen.getPrimaryDisplay(); return { id: found.id, bounds: found.bounds, area: screen.dipToScreenRect(null, found.bounds) }; }
  handles() { return [this.window, this.drawing].filter(liveWindow).map(win => String(win.getNativeWindowHandle().readInt32LE(0))); }
  // Some apps list nothing until they are asked once, so ask before the first question.
  warm() { if (this.looking && this.open) void this.eyes.list(this.display(), this.handles()).catch(() => {}); }

  make(preload, url, title) {
    const win = new BrowserWindow({ ...(this.home || screen.getPrimaryDisplay()).bounds, title, show: false, frame: false, transparent: true, backgroundColor: '#00000000', focusable: false, movable: false, hasShadow: false, enableLargerThanScreen: true, skipTaskbar: true, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
      webPreferences: { preload: path.join(__dirname, preload), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
    this.made.add(win); win.setIgnoreMouseEvents(true); win.setAlwaysOnTop(true, 'screen-saver'); win.setContentProtection(true); win.setMenu(null);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.on('render-process-gone', () => { if (!win.isDestroyed()) win.destroy(); });
    win.on('unresponsive', () => { if (liveWindow(win)) win.setIgnoreMouseEvents(true); });
    win.on('close', event => { if (!this.closing) event.preventDefault(); });
    win.on('closed', () => {
      const wasBebo = this.window === win, wasDrawing = this.drawing === win; this.made.delete(win); if (wasBebo) this.window = null; if (wasDrawing) this.drawing = null;
      if (this.closing) return;
      // Without his window the talk is over. Without the layer the words stay, and the next drawing makes a new layer.
      if (wasBebo) { this.solid = false; this.hangUp('lost', false); this.hide(); this.onChange(); } else if (wasDrawing) this.session.erase();
    });
    return win.loadURL(url).then(() => win);
  }
  async build() {
    if (this.building) return this.building;
    this.building = (async () => {
      if (!liveWindow(this.drawing)) this.drawing = await this.make('guide-draw-preload.cjs', DRAW, 'Bebo drawings');
      if (!liveWindow(this.window)) {
        const win = this.make('live-preload.cjs', this.url, 'Bebo'); this.window = [...this.made].at(-1); this.solid = false; this.window.on('blur', () => { this.giveKeyboard(); this.refresh(); }); this.window.on('focus', () => this.refresh()); await win;
      }
    })().finally(() => { this.building = null; });
    return this.building;
  }
  async show(place = 'stage') {
    if (this.closing) return;
    const wasOpen = this.open, wanted = place === 'corner' ? screen.getPrimaryDisplay() : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    try { await this.build(); } catch (error) { if (this.closing) return; throw error; }
    if (this.closing || !liveWindow(this.window)) return;
    if (this.home?.id !== wanted.id) { this.session.erase(); this.home = wanted; }
    this.place = place; this.fit(); this.window.showInactive(); this.window.setIgnoreMouseEvents(!this.solid); this.window.moveTop(); this.watch(); this.refresh(); this.onShow(); if (place === 'stage') this.warm();
    if (!wasOpen) this.onChange();
  }
  setPlace(place) { if (!this.open) return; this.place = place; if (place === 'corner') { this.asking = false; this.typing = false; this.dismiss(); this.giveKeyboard(); } else this.warm(); this.refresh(); }
  hide() {
    this.hangUp('goodbye', false); this.session.stop(); this.eyes.stop(); clearInterval(this.watching); this.dismiss(); Object.assign(this, { typing: false, asking: false, problem: '', over: false }); if (liveWindow(this.window)) this.window.setFocusable(false); this.mouse();
    if (this.open) { this.window.hide(); this.onChange(); } this.draw();
  }
  fit() {
    if (!liveWindow(this.window)) return; this.home = screen.getAllDisplays().find(item => item.id === this.home?.id) || screen.getPrimaryDisplay();
    this.window.setBounds(this.home.bounds); this.refresh();
  }
  // The window covers the whole display, so it lets the mouse through except over Bebo's own parts.
  watch() {
    clearInterval(this.watching); this.pointAt = 0; let last = '';
    this.watching = setInterval(() => {
      if (!this.open) return; const now = Date.now(), { x, y } = screen.getCursorScreenPoint(), at = `${x},${y}`;
      // A page that stopped answering must not keep the mouse.
      if (this.solid && this.pointAt && now - this.pointAt > UNANSWERED) { this.over = false; this.mouse(); }
      if (at === last) return; last = at; if (this.solid) this.pointAt ||= now;
      sendWindow(this.window, 'bebo:live-point', { x: x - this.home.bounds.x, y: y - this.home.bounds.y });
    }, WATCH);
  }
  mouse() { const solid = this.over && !this.hands && this.open; if (solid === this.solid || !liveWindow(this.window)) return; this.solid = solid; this.window.setIgnoreMouseEvents(!solid); }
  // point: also put the cursor into the box, or on the first button of the card.
  takeKeyboard(point = true) {
    if (!this.open) return; if (this.hands) { this.wants = point; return; } if (this.giving) return void this.giving.then(() => { if (this.typing || this.asking || this.waitingForWords()) this.takeKeyboard(point); });
    void this.eyes.back(0, 0).catch(() => {});   // Starts the helper, so that it is ready to give the keyboard back.
    this.typedAt = Date.now(); this.window.setFocusable(true); this.window.setSkipTaskbar(true); this.window.focus(); this.window.webContents.focus(); if (point) sendWindow(this.window, 'bebo:live-focus');
  }
  // Nothing is left to type into, so the keyboard is not needed any more.
  spare() { if (!this.typing && !this.asking) this.giveKeyboard(); }
  waitingForWords() { return this.work.state().phase === 'question'; }
  // Back to the app the person came from. By itself, Windows would pick whatever is next in front.
  giveKeyboard() {
    const win = this.window; if (this.giving) return this.giving; if (!liveWindow(win) || !win.isFocusable()) return Promise.resolve();
    const had = win.isFocused(); win.setFocusable(false); this.refresh(); if (!had) return Promise.resolve();
    const handle = win.getNativeWindowHandle().readInt32LE(0), late = new Promise(resolve => { setTimeout(resolve, KEYBOARD_WITHIN, false); });
    return this.giving = Promise.race([this.eyes.back(handle, KEYBOARD_WITHIN).catch(() => false), late]).then(back => { this.giving = null; if (!back && liveWindow(win) && win.isFocused() && !win.isFocusable()) win.blur(); });
  }

  // Drawings in screen units, on the display they belong to.
  targets() {
    const { marks, display } = this.session.state; if (!marks.length || !display || display.id !== this.home?.id) return [];
    const { width, height } = display.bounds;
    return marks.map(mark => ({ id: mark.id, shape: mark.shape, text: mark.text, x: mark.x / 1000 * width, y: mark.y / 1000 * height, w: mark.w / 1000 * width, h: mark.h / 1000 * height }));
  }
  area() { const { bounds, workArea } = this.home || screen.getPrimaryDisplay(); return { x: workArea.x - bounds.x, y: workArea.y - bounds.y, width: workArea.width, height: workArea.height }; }
  landing(marks) { return perch(marks, PERCHED, this.area(), this.panel ? [this.panel] : []); }
  draw() {
    const marks = this.targets(); clearTimeout(this.fading);
    if (!liveWindow(this.drawing)) { if (marks.length && this.open && !this.building) void this.build().then(() => this.draw()).catch(() => {}); return; }
    if (!marks.length || !this.open) { sendWindow(this.drawing, 'bebo:guide-scene', null); if (this.drawing.isVisible()) this.fading = setTimeout(() => { if (liveWindow(this.drawing)) this.drawing.hide(); }, 200); return; }
    if (!this.drawing.isVisible()) { this.drawing.setBounds(this.home.bounds); this.drawing.showInactive(); this.drawing.setIgnoreMouseEvents(true); this.window.moveTop(); }
    sendWindow(this.drawing, 'bebo:guide-scene', { key: String(this.session.shownAt), total: this.session.state.total, marks, bars: [this.landing(marks), this.panel].filter(Boolean) });
  }
  refresh() {
    if (!this.talk || !liveWindow(this.window)) return;
    const { phase, question, reply, marks, moreSteps, lookAgain, error, inBebo, unanswered } = this.session.state, { agreed, corner, quality, voice } = this.settings.value, targets = this.targets(), first = targets[0], spot = this.landing(targets); this.landed = JSON.stringify(spot);
    sendWindow(this.window, 'bebo:live-state', { place: this.place, typing: this.typing, keys: this.hasKeys, asking: this.asking, hands: this.hands, waiting: this.waiting, problem: this.problem, connected: !!this.key(), shortcut: this.shortcut, canLook, looking: this.looking, unsaved: !!this.unsaved,
      settings: { agreed, corner, quality, voice }, talk: this.talk.state, work: this.work.state(), appearance: this.appearance(), area: this.area(),
      guide: { phase, question, reply, moreSteps, lookAgain, error, inBebo, unanswered, remembers: this.session.turns.length > 0, drawn: marks.map(({ id, text }) => ({ id, text })) },
      perch: spot, targets: targets.map(outer), target: first ? { x: first.x + first.w / 2, y: first.y + first.h / 2 } : null });
    this.draw();
  }
  close() {
    this.closing = true; clearTimeout(this.fading); clearTimeout(this.connecting); clearInterval(this.watching); this.dialing?.abort(); this.talk.end(); this.session.halt(); this.eyes.stop();
    ipcMain.removeListener('bebo:live', this.listener); ipcMain.removeHandler('bebo:live-dial');
    for (const name of ['display-added', 'display-removed', 'display-metrics-changed']) screen.removeListener(name, this.moved);
    for (const win of [...this.made]) if (liveWindow(win)) win.destroy();
  }
}
module.exports = { Live };
