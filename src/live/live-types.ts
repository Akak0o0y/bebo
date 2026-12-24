import type { AvatarEnergy } from '../avatar-state';
export type Link = 'off' | 'calling' | 'on';
export type Turn = 'quiet' | 'hearing' | 'thinking' | 'speaking';
export type Rect = { x: number; y: number; w: number; h: number };
export type Point = { x: number; y: number };
export type Talk = { link: Link; turn: Turn; muted: boolean; heard: string; said: string; error: string; note: string };
export type Work = { phase: 'idle' | 'working' | 'approval' | 'question' | 'done' | 'blocked' | 'problem'; id?: string; title?: string; text?: string; detail?: string; spoken?: boolean };
export type GuideState = { phase: 'idle' | 'looking' | 'thinking' | 'answered' | 'error'; question: string; reply: string; moreSteps: boolean; lookAgain: boolean; error: string; inBebo: boolean; unanswered: string; remembers: boolean; drawn: { id: number; text: string }[] };
export type LiveSettings = { agreed: boolean; corner: boolean; quality: 'economy' | 'best'; voice: string };
export type LiveState = {
  place: 'stage' | 'corner'; typing: boolean; keys?: boolean; asking: boolean; hands: boolean; waiting: boolean; problem: string; connected: boolean; shortcut: string; canLook: boolean; looking: boolean; unsaved: boolean;
  settings: LiveSettings; talk: Talk; work: Work; appearance: { color: string; energy: AvatarEnergy }; area: { x: number; y: number; width: number; height: number }; guide: GuideState; perch: Rect | null; targets?: Rect[]; target: Point | null;
};
type On<T> = (callback: (value: T) => void) => () => void;
export type LiveBridge = { send: (action: string, value?: unknown) => void; dial: (id: number, offer: string) => Promise<string>; onState: On<LiveState>; onPoint: On<Point>; onFocus: On<void>; onCall: On<number>; onHang: On<void>; onSend: On<string> };
declare global { interface Window { beboLive?: LiveBridge } }

// The direction most of the letters use. The first letter alone is often an English product name.
export function direction(text: string): 'rtl' | 'ltr' {
  const right = (text.match(/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/g) || []).length, left = (text.match(/[A-Za-z\u00c0-\u024f\u0370-\u052f]/g) || []).length;
  return right > left ? 'rtl' : 'ltr';
}
