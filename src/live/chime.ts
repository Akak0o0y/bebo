import { readSaved } from '../storage';
// Short, soft notes made here, so no sound file is needed. They follow Bebo's sound setting.
const TUNES = { start: [[523, 0], [784, .09]], end: [[659, 0], [440, .1]], ask: [[587, 0], [587, .16]], done: [[523, 0], [659, .09], [784, .18]] } as const;
export function chime(kind: keyof typeof TUNES) {
  if (!readSaved('bebo-sound', true)) return;
  try {
    const audio = new AudioContext(), notes = TUNES[kind];
    for (const [pitch, at] of notes) {
      const tone = audio.createOscillator(), loud = audio.createGain(), from = audio.currentTime + at; tone.type = 'sine'; tone.frequency.value = pitch;
      loud.gain.setValueAtTime(0, from); loud.gain.linearRampToValueAtTime(.06, from + .015); loud.gain.exponentialRampToValueAtTime(.0001, from + .32); tone.connect(loud).connect(audio.destination); tone.start(from); tone.stop(from + .34);
    }
    setTimeout(() => void audio.close().catch(() => {}), 900);
  } catch { /* No sound device: Bebo still shows everything. */ }
}
