// One conversation with the on-screen guide. It looks once per question, sends one
// request, and removes a drawing as soon as the thing it points at is no longer there.
// The conversation lives in memory only.
const { guideBody, readAnswer, overlap } = require('./guide-contract.cjs');
const { regionChanged, insideChanged } = require('./guide-change.cjs');

const MEMORY = 8, KEEP_FOR = 5 * 60000;
// Relaxed while nothing moves, quick once something looks different.
const checkDelay = marks => marks.some(mark => mark.strikes) ? 200 : 700;
const NEXT = 'I did that. Show me the next step. (Sent by the Next step button: keep the language used so far.)';
const EMPTY = Object.freeze({ phase: 'idle', question: '', reply: '', marks: [], total: 0, moreSteps: false, lookAgain: false, error: '', inBebo: false, unanswered: '', display: null });
const busy = phase => phase === 'looking' || phase === 'thinking';

function explain(error) {
  if (error?.name === 'TimeoutError') return 'Luna took too long to answer. Try again.';
  if (error instanceof TypeError) return 'OpenAI could not be reached. Check your internet connection.';
  return error?.message || 'Something went wrong. Try again.';
}

class GuideSession {
  // start(request) hands a typed task to the worker. Without it the guide only writes.
  constructor({ look, glance, list, request, start = null, blocked = () => '', onChange = () => {}, now = Date.now, automatic = true }) {
    Object.assign(this, { look, glance, list, request, start, blocked, onChange, now, automatic });
    this.turns = []; this.last = null; this.looking = true; this.epoch = 0; this.controller = null; this.timer = null; this.state = { ...EMPTY };
  }
  update(patch) { this.state = { ...this.state, ...patch }; this.schedule(); this.onChange(this.state); }
  // Cancels whatever is running. Work started before this call can no longer change anything.
  halt() { this.epoch++; this.controller?.abort(); this.controller = null; clearTimeout(this.timer); this.timer = null; }

  ask(question) { return this.run(question, this.turns); }
  next() { return this.run(NEXT, this.turns, { repeat: true }); }
  // Asks the last question again as if its earlier answer had not been given.
  again() { const last = this.turns.at(-1); return last ? this.run(last.question, this.turns.slice(0, -1), { repeat: true, lookAgain: true }) : Promise.resolve(); }

  // For the voice: shows the answer and returns its words. It never starts a task.
  async show(question) {
    const epoch = this.epoch + 1; await this.run(question, this.turns, { repeat: true, act: false });
    if (epoch !== this.epoch && this.state.phase !== 'error') throw Error('This was stopped.');
    if (this.state.phase !== 'answered') throw Error(this.state.error || 'This was stopped.');
    return { reply: this.state.reply, drawn: this.state.marks.map(mark => mark.text).filter(Boolean), ...(this.state.lookAgain ? { note: 'The screen changed, so nothing was drawn.' } : {}) };
  }

  // repeat: a button sent this, not typed words, so a failure must leave that button usable.
  async run(question, turns, { repeat = false, lookAgain = false, act = !!this.start } = {}) {
    const text = typeof question === 'string' ? question.trim() : '';
    if (!text) return;
    this.halt(); const epoch = this.epoch, current = () => epoch === this.epoch, asked = text === NEXT ? '' : text, unanswered = repeat ? '' : text;
    const fail = (error, inBebo = false) => this.update({ ...EMPTY, question: asked, ...(repeat && this.last ? { ...this.last, lookAgain } : {}), phase: 'error', error, inBebo, unanswered });
    if (text.length > 4000) return fail('Ask in fewer than 4,000 characters.');
    const reason = this.blocked(); if (reason) return fail(reason, true);
    const controller = this.controller = new AbortController();
    try {
      let seen = null;
      if (this.looking) {
        this.update({ ...EMPTY, phase: 'looking', question: asked, unanswered });
        seen = await this.look(controller.signal); if (!current()) return;
      }
      this.namesAt = undefined; this.update({ ...EMPTY, phase: 'thinking', question: asked, unanswered });
      const data = await this.request(guideBody({ question: text, turns, look: seen, act }), controller.signal);
      if (!current()) return;
      const answer = readAnswer(data, seen, act);
      if (answer.task) {
        this.controller = null; this.turns = [...turns, { question: text, reply: '(I started the task for you.)', marks: [] }].slice(-MEMORY); this.last = null; this.update({ ...EMPTY });
        const mine = this.epoch; try { await this.start(answer.task); } catch (error) { if (mine === this.epoch) fail(explain(error)); } return;
      }
      let marks = answer.marks.map((mark, i) => ({ ...mark, id: i + 1, strikes: 0, checked: seen?.gray }));
      if (marks.length) { marks = (await this.check(marks, seen)).filter(mark => !mark.strikes); if (!current()) return; }
      this.turns = [...turns, { question: text, reply: answer.reply, marks: answer.marks.map(mark => mark.text).filter(Boolean) }].slice(-MEMORY);
      this.seen = seen; this.shownAt = this.now(); this.controller = null;
      this.last = { question: asked, reply: answer.reply, moreSteps: answer.moreSteps };
      this.update({ ...this.last, phase: 'answered', unanswered: '', marks, total: marks.length, lookAgain: answer.marks.length > 0 && !marks.length, display: seen?.display || null });
    } catch (error) { if (current()) { this.halt(); fail(explain(error), error?.status === 401); } }
  }

  // Counts a strike for each drawing that may no longer be right, and two at once when
  // Windows says that its control is gone. A name found only once on the screen is proof
  // enough, whatever happens around it, unless something covers it. Boxes to type in may
  // change their words. Every other target needs its row to look the same.
  async check(marks, seen) {
    const rows = marks.filter(mark => !mark.unique || !['Edit', 'ComboBox'].includes(mark.kind)), latest = await this.glance(seen.display, rows).catch(() => null), gray = latest?.gray;
    const moved = mark => !latest || (rows.includes(mark) && latest.moved[rows.indexOf(mark)] !== false);
    const touched = mark => !!mark.name && (mark.late || moved(mark) || differs(mark));
    const differs = mark => insideChanged(mark.checked, gray, mark) || regionChanged(mark.checked, gray, mark);
    let controls = null;
    if (latest && marks.some(touched) && !(this.now() - this.namesAt < 1500)) { controls = await this.list(seen.display).catch(() => []); this.namesAt = this.now(); this.named = controls.length > 0; }
    return marks.map(mark => {
      const changed = touched(mark), known = changed && controls?.length > 0;
      if (known && !controls.some(control => control.kind === mark.kind && control.name === mark.name && overlap(mark, control) > .5)) return { ...mark, strikes: 2 };
      if (mark.unique && latest && !moved(mark)) {
        if (!changed) return { ...mark, strikes: 0 };
        if (!controls && this.named) return mark;   // The names were read a moment ago. A later check reads them again.
        if (known && controls.filter(control => control.name === mark.name).length === 1) return { ...mark, checked: gray, strikes: 0, late: differs(mark) };   // Windows can report a new name a moment late, so read once more.
      }
      return { ...mark, strikes: moved(mark) || regionChanged(seen.gray, gray, mark) ? mark.strikes + 1 : 0 };
    });
  }
  schedule() {
    clearTimeout(this.timer); this.timer = null;
    if (this.automatic && this.state.marks.length) { this.timer = setTimeout(() => void this.watch(), checkDelay(this.state.marks)); this.timer.unref?.(); }
  }
  async watch() {
    if (!this.state.marks.length) return;
    const epoch = this.epoch, before = this.state.marks;
    if (this.now() - this.shownAt > KEEP_FOR) return this.update({ marks: [] });
    const checked = await this.check(before, this.seen);
    if (epoch !== this.epoch || this.state.marks !== before) return;
    // One odd picture is often a hover effect or an animation, so wait for a second.
    const marks = checked.filter(mark => mark.strikes < 2);
    if (marks.length !== before.length) this.update({ marks }); else { this.state = { ...this.state, marks }; this.schedule(); }
  }

  erase() { if (this.state.marks.length) this.update({ marks: [] }); }
  // Back to the last answer if there is one, otherwise to nothing.
  settle() { this.update({ ...EMPTY, unanswered: this.state.unanswered, ...(this.last ? { ...this.last, phase: 'answered' } : {}) }); }
  stop() { const running = busy(this.state.phase); this.halt(); if (running) this.settle(); else this.update({ marks: [] }); }
  dismiss() { if (this.state.phase === 'error') this.settle(); }
  // Takes the written answer away. What was said is still remembered.
  finish() { this.halt(); this.last = null; this.update({ ...EMPTY, unanswered: this.state.unanswered }); }
  clear() { this.halt(); this.turns = []; this.last = null; this.seen = null; this.update({ ...EMPTY }); }
  setLooking(value) { if (value === this.looking) return; this.looking = value; this.stop(); if (!value) this.update({ lookAgain: false }); }
}
module.exports = { GuideSession, checkDelay, NEXT };
