import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpLeft, Keyboard, Mic, MicOff, MoreHorizontal, PhoneOff, SendHorizontal, Square, X } from 'lucide-react';
import { useLevels } from './LiveBebo';
import { direction, type LiveBridge, type LiveState, type Point, type Rect } from './live-types';
import type { Levels } from './useVoiceCall';

// PILL: room for his controls, which appear under a card in the corner. LEAST: a card gets no shorter than this.
const EDGE = 8, GAP = 8, ROOM = 12, ENOUGH = 420, ENOUGH_TO_ANSWER = 500, LEAST = 200, PILL = { w: 300, h: 46 }, VOICES = [['marin', 'Marin'], ['cedar', 'Cedar'], ['coral', 'Coral'], ['ash', 'Ash'], ['sage', 'Sage'], ['verse', 'Verse']];
const Words = ({ children, className = '' }: { children: string; className?: string }) => <p className={className} dir={direction(children)}>{children}</p>;
const Icon = ({ name, onClick, children, on }: { name: string; onClick: () => void; children: ReactNode; on?: boolean }) => <button type="button" className="live-icon" aria-label={name} title={name} aria-pressed={on} onClick={onClick}>{children}</button>;

// True while something is so, and for a while after it ends.
function useLingering(now: boolean, time: number) {
  const [late, setLate] = useState(false), was = useRef(now);
  useEffect(() => { if (now) { was.current = true; setLate(false); return; } if (!was.current) return; was.current = false; setLate(true); const timer = setTimeout(() => setLate(false), time); return () => clearTimeout(timer); }, [now, time]);
  return now || late;
}
// A long text scrolls here, so that the buttons below it stay on the screen.
const LongText = ({ children, className = '' }: { children: string; className?: string }) => <div className="live-text" data-scroll tabIndex={0}><Words className={className}>{children}</Words></div>;
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
// The place closest to the usual one that covers neither the target nor Bebo.
function clearOf(usual: Point, size: { w: number; h: number }, taken: Rect[], from: Point, to: Point): Point {
  const covered = (spot: Point) => taken.reduce((sum, item) => sum + overlap({ ...spot, ...size }, item), 0);
  if (!taken.length || !covered(usual)) return usual;
  const fit = (value: number, low: number, high: number) => Math.round(Math.max(low, Math.min(high, value))), columns = [usual.x, ...taken.flatMap(item => [item.x - size.w, item.x + item.w])], rows = [usual.y, ...taken.flatMap(item => [item.y - size.h, item.y + item.h])];
  let best = usual, least = Infinity;
  for (const column of columns) for (const row of rows) { const spot = { x: fit(column, from.x, to.x), y: fit(row, from.y, to.y) }, score = covered(spot) * 1000 + Math.hypot(spot.x - usual.x, spot.y - usual.y); if (score < least) { best = spot; least = score; } }
  return best;
}
// A card whose first button is ready for Enter, and that Escape closes.
function useKeys(bridge: LiveBridge) {
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => { main.current?.focus(); return bridge.onFocus(() => main.current?.focus()); }, [bridge]);
  return { main, close: (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); bridge.send('place', 'corner'); } } };
}
// Five bars that move with the real sound: pale for the person, bright for Bebo.
function SoundBars({ levels, state }: { levels: () => Levels; state: LiveState }) {
  const bars = useRef<HTMLSpanElement>(null), { talk } = state;
  useLevels(levels, talk.link === 'on', ({ mic, voice }) => { const loud = talk.turn === 'speaking' ? voice : mic; [.55, .85, 1, .8, .5].forEach((part, i) => { const bar = bars.current?.children[i] as HTMLElement | undefined; if (bar) bar.style.transform = `scaleY(${(.2 + Math.min(.8, loud * part * (1 + .35 * Math.sin(performance.now() / 90 + i * 1.9)))).toFixed(3)})`; }); });
  return <span ref={bars} className={`live-bars ${talk.link === 'on' && !talk.muted ? talk.turn : 'silent'}`} aria-hidden="true"><i /><i /><i /><i /><i /></span>;
}

function labelOf({ talk, work, guide, waiting }: LiveState): string {
  if (work.phase === 'working') return waiting ? 'After you' : work.title || 'Working';
  if (talk.link === 'calling') return 'Waking up';
  if (guide.phase === 'looking') return 'Looking at your screen';
  if (guide.phase === 'thinking' || talk.turn === 'thinking') return 'Thinking';
  if (talk.link === 'off') return 'Ready when you are';
  return talk.turn === 'speaking' ? 'Talking' : talk.muted ? 'Muted' : 'Listening';
}

function Pill({ state, bridge, levels, more, setMore }: { state: LiveState; bridge: LiveBridge; levels: () => Levels; more: boolean; setMore: (value: boolean) => void }) {
  const { talk, work, waiting, guide } = state, label = labelOf(state), working = work.phase === 'working', busy = working || guide.phase === 'looking' || guide.phase === 'thinking';
  return <div className={`live-pill ${working ? 'working' : talk.link}`}>
    {working ? <i className="live-spin" aria-hidden="true" /> : <SoundBars levels={levels} state={state} />}
    <span className="live-label" role="status"><AnimatePresence mode="popLayout" initial={false}><motion.b key={label} dir={direction(label)} className={busy && !waiting ? 'shimmer' : ''} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: .16 }}>{label}</motion.b></AnimatePresence>
      {working && <small dir={direction(work.text || '')}>{waiting ? 'You are using the mouse, so I am waiting.' : work.text}</small>}</span>
    <span className="live-buttons">
      {working ? <button type="button" className="live-stop" onClick={() => bridge.send('stop')}><Square size={12} fill="currentColor" aria-hidden="true" />Stop</button>
        : talk.link === 'off' ? guide.phase === 'looking' || guide.phase === 'thinking' ? <button type="button" className="live-stop" onClick={() => bridge.send('stop')}><Square size={12} fill="currentColor" aria-hidden="true" />Stop</button> : <Icon name="Talk to me" onClick={() => bridge.send('talk')}><Mic size={17} /></Icon>
          : <>{talk.link === 'on' && <Icon name={talk.muted ? 'Turn the microphone on' : 'Mute the microphone'} on={talk.muted} onClick={() => bridge.send('mute', !talk.muted)}>{talk.muted ? <MicOff size={17} /> : <Mic size={17} />}</Icon>}<Icon name="Stop listening" onClick={() => bridge.send('quiet')}><PhoneOff size={16} /></Icon></>}
      <Icon name={state.typing ? 'Close the typing box' : 'Type instead'} on={state.typing} onClick={() => bridge.send('type', !state.typing)}><Keyboard size={17} /></Icon>
      {state.place === 'stage' && <Icon name="Rest in the corner" onClick={() => bridge.send('place', 'corner')}><ArrowUpLeft size={17} /></Icon>}
      <Icon name="More" on={more} onClick={() => setMore(!more)}><MoreHorizontal size={17} /></Icon>
    </span>
  </div>;
}

function Switch({ label, detail, on, change }: { label: string; detail?: string; on: boolean; change: (value: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} className="live-switch" onClick={() => change(!on)}><span>{label}{detail && <small>{detail}</small>}</span><i aria-hidden="true" /></button>;
}
function More({ state, bridge, close }: { state: LiveState; bridge: LiveBridge; close: () => void }) {
  const { settings, looking, canLook, unsaved } = state, set = (patch: object) => bridge.send('setting', patch);
  return <section className="live-card live-more" data-scroll aria-label="More">
    {canLook ? <Switch label="Look at my screen" detail="One picture each time you speak or ask" on={looking} change={value => set({ looking: value })} /> : <p className="live-small">This version of Windows would put me inside the picture, so I do not look.</p>}
    <Switch label="Better voice" detail="Understands more, costs several times as much" on={settings.quality === 'best'} change={value => set({ quality: value ? 'best' : 'economy' })} />
    <Switch label="Wait in the corner when Bebo starts" on={settings.corner} change={value => set({ corner: value })} />
    <label className="live-choice">Voice<select aria-label="Voice" value={settings.voice} onPointerDown={() => bridge.send('keyboard', true)} onChange={event => set({ voice: event.target.value })}>{VOICES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    <p className="live-small">A new voice starts with the next talk.{unsaved && ' These choices could not be saved, so they count until Bebo closes.'}</p>
    <div className="live-actions"><button type="button" onClick={() => bridge.send('open')}>Open the Bebo window</button><button type="button" onClick={() => { close(); bridge.send('close'); }}>Hide Bebo</button></div>
  </section>;
}

function Consent({ state, bridge }: { state: LiveState; bridge: LiveBridge }) {
  const { main, close } = useKeys(bridge);
  return <section className="live-card" aria-label="Talk with me?" onKeyDown={close}><h2>Talk with me?</h2>
    <p>While I listen, your voice goes to OpenAI with your own key{state.looking ? ', together with a picture of this screen each time you speak' : ''}.{!state.looking && ' No picture is sent, because looking is turned off. If a task needs to see the screen, I ask first.'}{state.looking && ' When I point something out, the names of buttons, tabs, links and list entries, such as files or messages, go too.'}</p>
    <p>It costs about {state.settings.quality === 'best' ? 10 : 3} cents a minute of talking. That is an estimate: your OpenAI account shows the real cost.</p>
    <p className="live-small">I stop listening when you say goodbye, press Stop, or after ten quiet minutes.</p>
    <div className="live-actions"><button ref={main} type="button" className="main" onClick={() => bridge.send('agree', true)}>Start talking</button><button type="button" onClick={() => bridge.send('agree', false)}>Just type</button></div>
  </section>;
}
function Connect({ bridge }: { bridge: LiveBridge }) {
  const { main, close } = useKeys(bridge);
  return <section className="live-card" aria-label="Connect Luna first" onKeyDown={close}><h2>Connect Luna first</h2><p>I need your OpenAI key before I can help. You enter it once, in the Bebo window.</p>
    <div className="live-actions"><button ref={main} type="button" className="main" onClick={() => bridge.send('open')}>Open the Bebo window</button><button type="button" onClick={() => bridge.send('place', 'corner')}>Not now</button></div></section>;
}
function Approval({ state, bridge }: { state: LiveState; bridge: LiveBridge }) {
  const { work, talk, problem } = state, [pressed, setPressed] = useState(''), [settled, setSettled] = useState(''), waiting = (pressed === work.id && !problem) || settled !== work.id;
  // A click that was meant for the step before must not allow this one.
  useEffect(() => { const timer = setTimeout(() => setSettled(work.id || ''), 500); return () => clearTimeout(timer); }, [work.id]);
  return <section className="live-card ask" aria-label="May I do this?"><h2>May I do this?</h2>
    <div className="live-details" data-scroll tabIndex={0}><Words>{work.text || ''}</Words>{work.detail && <pre dir={direction(work.detail)}>{work.detail}</pre>}</div>
    {!work.spoken ? <p className="live-small">This kind of step needs a click.</p> : talk.link === 'on' && !talk.muted && <p className="live-small">You can also say “yes” or “no”.</p>}
    <div className="live-actions"><button type="button" className="main" disabled={waiting} onClick={() => { setPressed(work.id || ''); bridge.send('allow', work.id); }}>Allow</button><button type="button" onClick={() => bridge.send('refuse')}>Don’t</button></div>
  </section>;
}
function Question({ state, bridge }: { state: LiveState; bridge: LiveBridge }) {
  const [words, setWords] = useState('');
  const send = (event: FormEvent) => { event.preventDefault(); if (words.trim()) bridge.send('answer', words.trim()); };
  return <section className="live-card ask" aria-label="A question for you"><LongText className="live-strong">{state.work.text || ''}</LongText>
    <form className="live-answer" onSubmit={send}><input aria-label="Your answer" dir="auto" maxLength={2000} value={words} onChange={event => setWords(event.target.value)} onPointerDown={() => bridge.send('keyboard', true)} /><button type="submit" className="main" disabled={!words.trim()}>Send</button></form>
    <div className="live-actions"><button type="button" onClick={() => bridge.send('refuse')}>Stop the task</button></div>
  </section>;
}

function Composer({ state, bridge }: { state: LiveState; bridge: LiveBridge }) {
  const box = useRef<HTMLTextAreaElement>(null), [draft, setDraft] = useState(''), sent = useRef(''), { guide, talk, work, looking, problem } = state;
  useEffect(() => { box.current?.focus(); return bridge.onFocus(() => box.current?.focus()); }, [bridge]);
  useLayoutEffect(() => { const field = box.current; if (field) { field.style.height = 'auto'; field.style.height = `${Math.min(110, field.scrollHeight)}px`; } }, [draft]);
  // Words that were not answered go back into the box, unless something new was typed.
  useEffect(() => {
    if (!sent.current || guide.phase === 'looking' || guide.phase === 'thinking') return;
    if (problem || guide.unanswered === sent.current) { const words = sent.current; sent.current = ''; setDraft(now => now || words); } else if (guide.phase === 'answered') sent.current = '';
  }, [guide, problem]);
  useEffect(() => { bridge.send('draft', !!draft.trim()); }, [draft, bridge]);
  const away = state.keys === false, send = () => { const words = draft.trim(); if (!words) return; sent.current = words; setDraft(''); bridge.send('ask', words); };
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); }
    else if (event.key === 'Escape') { event.preventDefault(); if (draft) setDraft(''); else bridge.send('type', false); }
  };
  const picture = looking ? ', names of buttons, tabs, links and list entries, and a picture of this screen' : ', no picture';
  return <form className="live-card live-composer" onSubmit={event => { event.preventDefault(); send(); }}>
    <div><textarea ref={box} rows={1} dir="auto" maxLength={4000} aria-label="Type to Bebo" aria-describedby="live-hint" value={draft} placeholder={away ? 'Click here to type' : work.phase === 'working' ? 'Change what I am doing' : 'Ask, or tell me what to do'} onChange={event => setDraft(event.target.value)} onKeyDown={key} onPointerDown={() => bridge.send('keyboard', true)} />
      <button type="submit" className="live-send" aria-label="Send" disabled={!draft.trim()}><SendHorizontal size={17} /></button></div>
    <p id="live-hint" className="live-hint">{away && draft ? 'Click the box to go on typing.' : <>Sent to OpenAI: {talk.link === 'on' ? 'your voice, ' : ''}this chat{picture}.</>}</p>
  </form>;
}

export function LivePanel({ state, bridge, levels, corner, away, near, home, size, onMoved }: { state: LiveState; bridge: LiveBridge; levels: () => Levels; corner: boolean; away: boolean; near: boolean; home: Point; size: number; onMoved: () => void }) {
  const { talk, work, guide, area, problem, asking, connected, typing } = state;
  const [more, setMore] = useState(false), [away_, putAway] = useState(''), key = `${work.phase}:${work.id}`, result = ['done', 'blocked', 'problem'].includes(work.phase) && away_ !== key;
  useEffect(() => { if (corner && !near) setMore(false); }, [corner, near]);
  useEffect(() => { if (work.phase !== 'done') return; const timer = setTimeout(() => putAway(key), 20000); return () => clearTimeout(timer); }, [work.phase, key]);
  useEffect(() => { if (work.phase === 'working') putAway(''); }, [work.phase]);
  const saying = useLingering(talk.turn === 'speaking', 7000), talking = talk.link === 'on';
  const answered = guide.phase === 'answered' && !!guide.reply, showGuide = useLingering(answered && (!talking || guide.drawn.length > 0), talking ? 10000 : 0) && answered && (guide.drawn.length > 0 || (!['working', 'approval', 'question'].includes(work.phase) && (!corner || talking)));
  const notice = problem || talk.error || (guide.phase === 'error' ? guide.error : '') || talk.note, brief = notice === talk.note;
  const card = !connected && !corner ? 'connect' : asking ? 'asking' : work.phase === 'approval' ? 'approval' : work.phase === 'question' ? 'question' : '', noticed = !!notice && card !== 'connect' && card !== 'asking';
  // A note is read quickly. In the corner nothing may cover other apps for long.
  useEffect(() => { const time = !noticed ? 0 : brief ? 10000 : corner ? 20000 : 0; if (!time) return; const timer = setTimeout(() => bridge.send('dismiss'), time); return () => clearTimeout(timer); }, [notice, noticed, brief, corner, bridge]);
  // His controls come first. In the corner, when only the mouse brings them, they come last, so nothing moves away from under it.
  const always = !corner || work.phase === 'working' || talk.link === 'calling' || typing, pill = card !== 'connect' && card !== 'asking' && (always || near);
  const items: [string, ReactNode][] = [], controls = () => { if (pill) items.push(['pill', <Pill state={state} bridge={bridge} levels={levels} more={more} setMore={setMore} />]); if (more && pill) items.push(['more', <More state={state} bridge={bridge} close={() => setMore(false)} />]); };
  if (always) controls();
  if (talking && talk.turn !== 'quiet' && talk.heard && !card) items.push(['heard', <Words className="live-heard">{talk.heard}</Words>]);
  if (talking && saying && talk.said && talk.turn !== 'hearing') items.push(['said', <div className="live-card live-words" data-scroll role="log" aria-label="Bebo says"><Words className="live-said">{talk.said}</Words></div>]);
  if (card === 'connect') items.push(['connect', <Connect bridge={bridge} />]);
  if (card === 'asking') items.push(['asking', <Consent state={state} bridge={bridge} />]);
  if (card === 'approval') items.push(['approval', <Approval state={state} bridge={bridge} />]);
  if (card === 'question') items.push(['question', <Question key={work.id} state={state} bridge={bridge} />]);
  if (result) items.push([key, <section className={`live-card live-result ${work.phase}`} role="status" aria-label={work.phase === 'done' ? 'Done' : 'Not finished'}><LongText>{work.text || ''}</LongText><Icon name="Put away" onClick={() => putAway(key)}><X size={16} /></Icon></section>]);
  if (showGuide) items.push(['guide', <section className="live-card live-guide" aria-label="Written on your screen"><div className="live-reply" data-scroll tabIndex={0}><Words>{guide.reply}</Words>{guide.lookAgain && <Words className="live-small">The screen changed, so the drawings were removed.</Words>}</div>
    <div className="live-actions">{guide.moreSteps && <button type="button" className="main" onClick={() => bridge.send('next')}>Next step</button>}{(guide.lookAgain || !guide.drawn.length) && state.looking && <button type="button" onClick={() => bridge.send('again')}>Look again</button>}<button type="button" onClick={() => bridge.send('clear')}>Clear</button></div></section>]);
  if (noticed) items.push(['notice', <div className={`live-card live-notice${brief ? '' : ' trouble'}`} role={brief ? 'status' : 'alert'}><div><LongText>{notice}</LongText><Icon name="Put away" onClick={() => bridge.send('dismiss')}><X size={16} /></Icon></div>{guide.inBebo && guide.phase === 'error' && <button type="button" className="main" onClick={() => bridge.send('open')}>Open the Bebo window</button>}</div>]);
  if (typing && !asking && connected) items.push(['composer', <Composer state={state} bridge={bridge} />]);

  if (!always) controls();

  // Under him, above him, or beside him: where everything fits. A long text then scrolls inside
  // its card, so the buttons are always on the screen.
  const panel = useRef<HTMLDivElement>(null), [box, setBox] = useState({ w: 0, h: 0, full: 0 }), some = items.length > 0;
  useLayoutEffect(() => {
    const element = panel.current; if (!element) { setBox(old => old.w ? { w: 0, h: 0, full: 0 } : old); return; }
    const measure = () => {
      // What it would need without a limit: each card, and what is hidden or squeezed out inside it. Cards on their way out do not count.
      const w = element.offsetWidth, h = element.offsetHeight, cards = [...element.children].filter(item => getComputedStyle(item).position !== 'absolute') as HTMLElement[];
      const full = cards.reduce((sum, item) => sum + item.offsetHeight + [...item.querySelectorAll('.live-card, [data-scroll]')].reduce((more, part) => more + part.scrollHeight - part.clientHeight, 0), GAP * Math.max(0, cards.length - 1));
      setBox(old => old.w === w && old.h === h && old.full === full ? old : { w, h, full });
    };
    measure(); const watcher = new ResizeObserver(measure); watcher.observe(element); for (const item of element.children) watcher.observe(item); return () => watcher.disconnect();
  });
  const first = area.y + EDGE, start = area.x + EDGE, right = area.x + area.width - EDGE, bottom = area.y + area.height - EDGE, need = Math.min(box.full, card && (typing || noticed) ? ENOUGH_TO_ANSWER : ENOUGH);
  const under = corner ? area.y + 16 : away ? Math.max(area.y + 20, home.y - size / 2 - 16) : home.y + size / 2 + 4, above = home.y - size / 2 - 6, below = bottom - under;
  // Nobody stands in the way in the corner, or when he has flown to what he points at.
  const free = corner || away, side = free ? 'free' : below >= need ? 'below' : above - first >= need ? 'above' : 'beside', room = side === 'below' ? below : side === 'above' ? above - first : bottom - first;
  // A card in the corner keeps room for the controls, so it does not move when the mouse brings them.
  const pointing = !!state.targets?.length, spare = pointing && corner && !pill ? PILL.h + GAP : 0, w = pointing && corner ? Math.max(box.w, PILL.w) : box.w;
  const h = Math.min(box.full + spare, room), next = home.x + size / 2 + 12, center = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
  const usualTop = Math.round(side === 'below' ? under : side === 'above' ? above - h : center(free ? under : home.y - h / 2, first, bottom - h));
  const usualLeft = Math.round(center(corner ? area.x + (away ? 16 : 14 + size + 10) : side === 'beside' ? (next + box.w <= right ? next : home.x - size / 2 - 12 - box.w) : home.x - box.w / 2, start, right - box.w));
  // Never over what he points at: a click there is meant for the app.
  const marks = (state.targets || []).map(item => ({ x: item.x - ROOM, y: item.y - ROOM, w: item.w + ROOM * 2, h: item.h + ROOM * 2 })), bebo = free ? [] : [{ x: home.x - size / 2, y: home.y - size / 2, w: size, h: size }];
  let spot = { x: usualLeft, y: usualTop }, limit = room;
  if (marks.length) {
    spot = clearOf(spot, { w, h }, [...marks, ...bebo], { x: start, y: first }, { x: right - w, y: bottom - h });
    // No place is large enough, so a long text gets shorter and scrolls.
    if (marks.some(mark => overlap({ ...spot, w, h }, mark) > 0)) {
      const low = Math.max(...marks.map(mark => mark.y + mark.h)), over = Math.min(...marks.map(mark => mark.y)) - first, most = Math.max(over, bottom - low);
      if (most >= LEAST && most < h) { limit = Math.floor(most) - spare; spot = { x: usualLeft, y: over >= bottom - low ? first : Math.ceil(low) }; }
    }
  }
  const { x: left, y: top } = spot, tall = box.h + spare;
  // A card that came or left changes what is under the mouse.
  useEffect(() => { const timer = setTimeout(onMoved, 250); return () => clearTimeout(timer); }, [some, left, top, box.w, box.h, onMoved]);
  useEffect(() => { if (!some) bridge.send('panel', null); else if (box.w) bridge.send('panel', { x: left, y: top, w, h: tall }); }, [bridge, some, left, top, w, tall, box.w]);
  if (!some) return null;
  return <div ref={panel} className={`live-panel${corner ? ' beside' : ''}`} data-solid style={{ left, top, maxHeight: limit, opacity: box.w ? 1 : 0 }}>
    <AnimatePresence mode="popLayout" initial={false}>{items.map(([id, element]) => <motion.div key={id} className={`live-item is-${id.split(':')[0]}`} initial={{ opacity: 0, y: -10, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: .97 }} transition={{ type: 'spring', stiffness: 420, damping: 30, opacity: { duration: .14 } }}>{element}</motion.div>)}</AnimatePresence>
  </div>;
}
