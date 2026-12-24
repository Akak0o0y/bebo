import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as Press } from 'react';
import { AnimatePresence, MotionConfig, motion, useMotionValue, useReducedMotion, useSpring, useTransform, useVelocity, type MotionValue } from 'motion/react';
import { BeboAvatar, OPENAGENTS_EDITIONS } from '../components/BeboAvatar';
import type { AvatarMood } from '../avatar-state';
import { LivePanel } from './LivePanel';
import { chime } from './chime';
import { useVoiceCall, type Levels } from './useVoiceCall';
import type { LiveBridge, LiveState, Point } from './live-types';
import './live.css';

const BIG = 112, SMALL = 62, BESIDE = 84, DOCK = 170;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(Math.max(low, high), value));

export function moodOf({ talk, work, guide, waiting, asking, problem, target }: LiveState): AvatarMood {
  if (talk.turn === 'hearing') return 'listening';
  if (talk.turn === 'speaking') return 'speaking';
  if (work.phase === 'approval') return 'approval';
  if (work.phase === 'question') return 'help';
  if (waiting) return 'curious';
  if (work.phase === 'working') return 'working';
  if (talk.turn === 'thinking' || guide.phase === 'thinking') return 'thinking';
  if (guide.phase === 'looking' || target || talk.link === 'calling') return 'curious';
  if (problem || talk.error || guide.phase === 'error') return 'help';
  if (asking) return 'wave';
  return talk.link === 'on' && !talk.muted ? 'listening' : 'idle';
}
function ringOf({ talk, work }: LiveState) {
  if (work.phase === 'working') return 'working';
  if (talk.link === 'calling') return 'calling';
  if (talk.link === 'off') return 'off';
  return talk.muted ? 'muted' : talk.turn === 'speaking' ? 'speaking' : 'listening';
}

// Calls back about thirty times a second with the loudness, without drawing the page again.
export function useLevels(read: () => Levels, running: boolean, use: (levels: Levels) => void) {
  const latest = useRef(use); latest.current = use;
  useEffect(() => {
    if (!running) { latest.current({ mic: 0, voice: 0 }); return; }
    let frame = 0, last = 0; const soft = { mic: 0, voice: 0 };
    const tick = (now: number) => { frame = requestAnimationFrame(tick); if (now - last < 30) return; last = now; const next = read(); for (const key of ['mic', 'voice'] as const) soft[key] += (next[key] - soft[key]) * (next[key] > soft[key] ? .6 : .22); latest.current(soft); };
    frame = requestAnimationFrame(tick); return () => cancelAnimationFrame(frame);
  }, [read, running]);
}

// Three small dots that follow a moment later, seen only while he travels.
function Trail({ x, y, speed, color }: { x: MotionValue<number>; y: MotionValue<number>; speed: MotionValue<number>; color: string }) {
  const opacity = useTransform(speed, [250, 1500], [0, .75]);
  return <>{[0, 1, 2].map(i => <Dot key={i} i={i} x={x} y={y} opacity={opacity} color={color} />)}</>;
}
function Dot({ i, x, y, opacity, color }: { i: number; x: MotionValue<number>; y: MotionValue<number>; opacity: MotionValue<number>; color: string }) {
  const late = { stiffness: 120 - i * 28, damping: 20 };
  return <motion.span className="live-dust" aria-hidden="true" style={{ x: useSpring(x, late), y: useSpring(y, late), opacity, width: 15 - i * 4, height: 15 - i * 4, background: color }} />;
}

function Stage({ state, bridge }: { state: LiveState; bridge: LiveBridge }) {
  const { area, talk, work, guide, perch, target, appearance } = state, still = !!useReducedMotion();
  const levels = useVoiceCall(bridge, talk.muted);
  const [spot, setSpot] = useState<Point | null>(null), [held, setHeld] = useState(false), [near, setNear] = useState(false), [flash, setFlash] = useState<AvatarMood | null>(null);
  // Where he was just dropped counts until the main process confirms it.
  const [claimed, setClaimed] = useState<'stage' | 'corner' | null>(null), place = claimed ?? state.place;
  useEffect(() => { setClaimed(null); if (state.place === 'corner') setSpot(null); }, [state.place]);
  useEffect(() => { if (!claimed) return; const timer = setTimeout(() => setClaimed(null), 1200); return () => clearTimeout(timer); }, [claimed]);

  // Dropped somewhere else while he points: he stays there until he has something new to point at.
  const pointed = perch && target ? `${Math.round(target.x)},${Math.round(target.y)}` : '', [left, setLeft] = useState('');
  useEffect(() => { if (!pointed) setLeft(''); }, [pointed]);
  const corner = place === 'corner', away = !!perch && !held && (!pointed || left !== pointed), size = away ? BESIDE : corner && !held ? SMALL : BIG;
  const home = useMemo<Point>(() => corner ? { x: area.x + 14 + SMALL / 2, y: area.y + 12 + SMALL / 2 } : spot ? { x: clamp(spot.x, area.x + BIG / 2 + 4, area.x + area.width - BIG / 2 - 4), y: clamp(spot.y, area.y + BIG / 2 + 4, area.y + area.height - BIG / 2 - 4) } : { x: area.x + area.width / 2, y: area.y + 40 + BIG / 2 }, [corner, spot, area.x, area.y, area.width, area.height]);
  const goal = away ? { x: perch.x + perch.w / 2, y: perch.y + perch.h / 2 } : home;

  // He flies on springs. Sideways and downwards differ a little, which bends his path.
  const goalX = useMotionValue(goal.x), goalY = useMotionValue(goal.y), goalSize = useMotionValue(size / BIG);
  const softX = useSpring(goalX, { stiffness: 150, damping: 19 }), softY = useSpring(goalY, { stiffness: 105, damping: 17 }), softSize = useSpring(goalSize, { stiffness: 190, damping: 17 });
  const [x, y, scale] = still ? [goalX, goalY, goalSize] : [softX, softY, softSize];
  useLayoutEffect(() => { if (held) return; goalX.set(goal.x); goalY.set(goal.y); }, [goal.x, goal.y, held, goalX, goalY]);
  useLayoutEffect(() => { goalSize.set(size / BIG); }, [size, goalSize]);
  const fastX = useVelocity(x), fastY = useVelocity(y), speed = useTransform(() => Math.hypot(fastX.get(), fastY.get()));
  const rotate = useTransform(fastX, [-2400, 0, 2400], [-20, 0, 20]);
  const wide = useTransform(() => clamp(1 + Math.abs(fastX.get()) / 11000 - Math.abs(fastY.get()) / 13000, .84, 1.18)), tall = useTransform(() => 2 - wide.get());

  // The mouse: this window lets it through except over the parts marked data-solid.
  const root = useRef<HTMLDivElement>(null), at = useRef<Point>({ x: -1, y: -1 }), over = useRef(false), holding = useRef(false), linger = useRef(0);
  const feel = useCallback((moved = false) => {
    const found = document.elementFromPoint(at.current.x, at.current.y)?.closest('[data-solid]'), solid = !!found || holding.current;
    if (solid !== over.current || (solid && moved)) { over.current = solid; bridge.send('over', solid); }
    if (solid) { clearTimeout(linger.current); linger.current = 0; setNear(true); } else if (!linger.current) linger.current = window.setTimeout(() => { linger.current = 0; setNear(false); }, 700);
  }, [bridge]);
  useEffect(() => bridge.onPoint(point => { at.current = point; feel(true); window.dispatchEvent(new PointerEvent('pointermove', { clientX: point.x, clientY: point.y })); }), [bridge, feel]);
  useEffect(() => { feel(); const timer = setTimeout(feel, 450); return () => clearTimeout(timer); }, [state, feel]);
  useEffect(() => () => clearTimeout(linger.current), []);

  // Small moments: a wave on arrival, a cheer when a task is done.
  const show = useCallback((mood: AvatarMood) => setFlash(mood), []);
  useEffect(() => { if (!flash) return; const timer = setTimeout(() => setFlash(null), flash === 'success' ? 3600 : 1500); return () => clearTimeout(timer); }, [flash]);
  const before = useRef({ corner, link: talk.link, work: work.phase });
  useEffect(() => {
    const was = before.current; before.current = { corner, link: talk.link, work: work.phase };
    if (was.corner && !corner && talk.link === 'off') show('wave');
    if (was.link !== 'on' && talk.link === 'on') chime('start'); else if (was.link === 'on' && talk.link === 'off') chime('end');
    if (was.work !== work.phase) { if (work.phase === 'done') { show('success'); chime('done'); } else if (work.phase === 'approval' || work.phase === 'question') chime('ask'); }
  }, [corner, talk.link, work.phase, show]);

  // Holding and moving him. The whole window follows the pointer, because a quick flick leaves him at once.
  const aim = useRef(pointed); aim.current = pointed;
  const drag = useRef<(() => void) | null>(null), dragged = useRef(false), placed = useRef(state.place); placed.current = state.place;
  const press = (event: Press) => {
    if (event.button || drag.current) return; dragged.current = false; holding.current = true;
    const id = event.pointerId, element = event.currentTarget, from = { x: event.clientX, y: event.clientY }, dx = from.x - x.get(), dy = from.y - y.get(); let moved = false;
    const pull = (now: PointerEvent) => {
      if (now.pointerId !== id) return;
      if (!moved) { if (Math.hypot(now.clientX - from.x, now.clientY - from.y) < 6) return; moved = dragged.current = true; try { element.setPointerCapture(id); } catch { /* It was let go just now. */ } setHeld(true); }
      goalX.set(now.clientX - dx); goalY.set(now.clientY - dy);
    };
    const drop = (now?: PointerEvent) => {
      if (now && now.pointerId !== id) return;
      window.removeEventListener('pointermove', pull); window.removeEventListener('pointerup', drop); window.removeEventListener('pointercancel', drop); drag.current = null; holding.current = false;
      if (moved) {
        setHeld(false); setLeft(aim.current); const to = { x: goalX.get(), y: goalY.get() }, next = Math.hypot(to.x - area.x, to.y - area.y) < DOCK ? 'corner' : 'stage';
        setSpot(next === 'corner' ? null : to); setClaimed(next); if (placed.current !== next) bridge.send('place', next);
      }
      feel();
    };
    window.addEventListener('pointermove', pull); window.addEventListener('pointerup', drop); window.addEventListener('pointercancel', drop); drag.current = () => drop();
  };
  useEffect(() => { if (state.hands) drag.current?.(); }, [state.hands]);
  useEffect(() => () => drag.current?.(), []);
  const click = () => {
    if (corner) return talk.link === 'off' ? bridge.send('call') : bridge.send('place', 'stage');
    if (talk.turn === 'speaking') return bridge.send('hush');
    show('boop'); if (state.asking || !state.connected) return;
    if (talk.link === 'off' && work.phase !== 'working') bridge.send('talk'); else if (talk.link === 'on') bridge.send('type', !state.typing);
  };

  // He breathes with his own voice, and his ring with the voice he hears.
  const body = useRef<HTMLDivElement>(null);
  useLevels(levels, talk.link === 'on', ({ mic, voice }) => { body.current?.style.setProperty('--voice', voice.toFixed(3)); body.current?.style.setProperty('--mic', mic.toFixed(3)); });

  const mood = flash ?? moodOf(state), color = OPENAGENTS_EDITIONS[appearance.color]?.color ?? OPENAGENTS_EDITIONS.ember.color;
  // In the corner with nothing to do he sits still until the pointer comes close.
  const resting = corner && !near && !flash && !away && !held && mood === 'idle';
  const gaze = useMemo(() => { if (!away || !target) return null; const dx = target.x - goal.x, dy = target.y - goal.y, far = Math.hypot(dx, dy) || 1; return { x: dx / far, y: dy / far }; }, [away, target?.x, target?.y, goal.x, goal.y]);
  return <div ref={root} className={`live${state.hands ? ' hands-off' : ''}`}>
    {!still && <Trail x={x} y={y} speed={speed} color={color} />}
    <LivePanel state={state} bridge={bridge} levels={levels} corner={corner} away={away} near={near} home={home} size={corner ? SMALL : BIG} onMoved={feel} />
    <motion.div className="live-bebo" data-solid data-ring={ringOf(state)} data-looks={gaze ? 'target' : 'pointer'} data-place={away ? 'beside' : corner ? 'corner' : 'stage'} data-held={held || undefined}
      style={{ x, y, scale, '--body': color } as object} onPointerDown={press} onDoubleClick={() => { if (!corner) show('dance'); }}
      onClickCapture={event => { if (dragged.current) { event.stopPropagation(); dragged.current = false; } }}>
      <div ref={body} className="live-body"><i className="live-ring" aria-hidden="true" />
        <motion.div className="live-lean" style={still ? undefined : { rotate, scaleX: wide, scaleY: tall }}><div className={`live-float${corner && !away ? '' : ' floating'}`}>
          <BeboAvatar mood={mood} color={appearance.color} energy={resting ? 'calm' : appearance.energy} gaze={gaze} onClick={click} label={corner ? talk.link === 'off' ? 'Call Bebo' : 'Bring Bebo back' : talk.turn === 'speaking' ? 'Make Bebo stop talking' : talk.link === 'on' ? 'Bebo' : 'Talk to Bebo'} />
        </div></motion.div>
      </div>
    </motion.div>
  </div>;
}

export function LiveBebo() {
  const bridge = window.beboLive, [state, setState] = useState<LiveState | null>(null);
  useEffect(() => { if (!bridge) return; const off = bridge.onState(setState); bridge.send('ready'); return off; }, [bridge]);
  if (!bridge) return <p className="live-elsewhere">Bebo lives on your screen in the Windows app.</p>;
  return <MotionConfig reducedMotion="user"><AnimatePresence>{state && <Stage key="bebo" state={state} bridge={bridge} />}</AnimatePresence></MotionConfig>;
}
