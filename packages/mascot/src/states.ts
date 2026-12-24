/** What the mascot can do. Loops run until something else is asked for; the others play once and return to the loop. */
export const LOOPS = ['idle', 'think', 'listen', 'speak', 'walk', 'sleep'] as const;
export const ONCE = ['wave', 'thumbsUp', 'excited', 'sad', 'present'] as const;
export type MascotLoop = (typeof LOOPS)[number];
export type MascotOnce = (typeof ONCE)[number];
export type MascotState = MascotLoop | MascotOnce;
export const isLoop = (state: MascotState): state is MascotLoop => (LOOPS as readonly string[]).includes(state);

/** Seconds each one-off lasts. The same numbers are in model/clips.py. */
export const SECONDS: Record<MascotOnce, number> = { wave: 2.6, thumbsUp: 2.4, excited: 2.4, sad: 2.6, present: 3 };
/** Idle this long and it falls asleep. */
export const SLEEP_AFTER = 45_000;

/** The loop that matches what the assistant is doing. */
export function loopFor(now: { listening?: boolean; thinking?: boolean; speaking?: boolean }): MascotLoop {
  if (now.listening) return 'listen';
  if (now.speaking) return 'speak';
  return now.thinking ? 'think' : 'idle';
}

/** Its short reaction when an answer ends. */
export const afterAnswer = (failed: boolean): MascotOnce => (failed ? 'sad' : 'thumbsUp');

export type FaceShape = 'blink' | 'happy' | 'sad' | 'closed' | 'open' | 'round' | 'wide';
/** Resting face of each state, as shape strengths. */
export const FACES: Record<MascotState, Partial<Record<FaceShape, number>>> = {
  idle: {}, walk: {}, present: {}, wave: { happy: 1 }, thumbsUp: { wide: .35 }, excited: { happy: 1, open: 1 },
  think: { closed: 1 }, listen: { closed: .75 }, speak: {}, sad: { sad: 1 }, sleep: { blink: 1, closed: 1 },
};

const listeners = new Set<(state: MascotOnce) => void>();
/** Lets any part of an app make the character react, without knowing where it is or whether it is shown. */
export const react = (state: MascotOnce) => listeners.forEach((tell) => tell(state));
export const onReact = (tell: (state: MascotOnce) => void) => {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
};
