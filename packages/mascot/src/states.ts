import type { ReactionId } from '@whsto/core/reactions';

/** What the mascot can do. Loops run until something else is asked for; the others play once and return to the loop. */
export const LOOPS = ['idle', 'think', 'listen', 'speak', 'walk', 'sleep'] as const;
export const ONCE = ['wave', 'thumbsUp', 'excited', 'sad', 'present'] as const;
export type MascotLoop = (typeof LOOPS)[number];
/** Emoji reactions are one-offs too; the list itself lives in @whsto/core. */
export type MascotOnce = (typeof ONCE)[number] | ReactionId;
export type MascotState = MascotLoop | MascotOnce;
export const isLoop = (state: MascotState): state is MascotLoop => (LOOPS as readonly string[]).includes(state);

export type FaceShape = 'blink' | 'happy' | 'sad' | 'closed' | 'open' | 'round' | 'wide' | 'angry' | 'half' | 'big' | 'hide' | 'up' | 'side' | 'smirk' | 'cool';
type Face = Partial<Record<FaceShape, number>>;
export type EyeProp = 'hearts' | 'stars';
export type Tears = 'stream' | 'drops' | 'joy';
export type Burst = 'hearts' | 'faces' | 'stars' | 'flowers' | 'notes' | 'fireworks' | 'confetti' | 'sleep' | 'flames' | 'steam' | 'kiss' | 'sparkle' | 'questions' | 'shouts' | 'claps' | 'dots' | 'heart' | 'crosses';
export type SoundName = 'laugh' | 'giggle' | 'sob' | 'sniff' | 'stomp' | 'dreamy' | 'warm' | 'kiss' | 'cool' | 'hmm' | 'snore' | 'gasp' | 'party' | 'please' | 'sly' | 'sigh' | 'tada' | 'hello' | 'heart' | 'fire' | 'yes' | 'no' | 'clap' | 'dance';
export interface Act {
  /** Animation clip in the model. */
  clip: string;
  seconds: number;
  face: Face;
  /** Openings of the mouth per second: laughter, sobs. */
  flutter?: number;
  eyes?: EyeProp;
  tears?: Tears;
  bursts: readonly Burst[];
  sound: SoundName;
}
/** How each reaction looks and sounds. The type makes sure none is missing. */
export const ACTS: Record<ReactionId, Act> = {
  laugh: { clip: 'laugh', seconds: 3, face: { happy: 1, open: 1 }, flutter: 5, tears: 'joy', bursts: ['faces'], sound: 'giggle' },
  roll: { clip: 'roll', seconds: 3.6, face: { happy: 1, open: 1 }, flutter: 5, tears: 'joy', bursts: ['faces'], sound: 'laugh' },
  sob: { clip: 'cry', seconds: 3.4, face: { blink: 1, open: .75, sad: .3 }, flutter: 1.7, tears: 'stream', bursts: [], sound: 'sob' },
  tear: { clip: 'sad', seconds: 2.6, face: { sad: 1, big: .3 }, tears: 'drops', bursts: [], sound: 'sniff' },
  angry: { clip: 'angry', seconds: 3.4, face: { angry: 1 }, bursts: ['steam'], sound: 'stomp' },
  heartEyes: { clip: 'love', seconds: 3, face: { hide: 1, open: .55 }, eyes: 'hearts', bursts: ['hearts'], sound: 'dreamy' },
  adore: { clip: 'cuddle', seconds: 3.2, face: { happy: 1, closed: 1 }, bursts: ['hearts', 'flowers'], sound: 'warm' },
  kiss: { clip: 'kiss', seconds: 2.6, face: { happy: 1, round: 1 }, bursts: ['kiss'], sound: 'kiss' },
  cool: { clip: 'cool', seconds: 3, face: { cool: 1, smirk: 1 }, bursts: ['sparkle'], sound: 'cool' },
  ponder: { clip: 'think', seconds: 4, face: { closed: 1, up: 1, side: .6 }, bursts: ['questions'], sound: 'hmm' },
  doze: { clip: 'sleep', seconds: 4, face: { blink: 1, closed: 1 }, bursts: ['sleep'], sound: 'snore' },
  shock: { clip: 'shock', seconds: 2.6, face: { big: 1, open: 1 }, bursts: ['shouts'], sound: 'gasp' },
  party: { clip: 'party', seconds: 3.4, face: { happy: 1, open: 1 }, bursts: ['confetti', 'fireworks'], sound: 'party' },
  hug: { clip: 'hug', seconds: 3.2, face: { happy: 1 }, bursts: ['hearts'], sound: 'warm' },
  plead: { clip: 'plead', seconds: 3, face: { big: 1, sad: .45, up: .5 }, bursts: ['flowers'], sound: 'please' },
  smirk: { clip: 'smirk', seconds: 2.8, face: { half: 1, side: 1, smirk: 1 }, bursts: ['sparkle'], sound: 'sly' },
  eyeRoll: { clip: 'eyeRoll', seconds: 2.8, face: { half: .7, closed: 1 }, bursts: ['dots'], sound: 'sigh' },
  starry: { clip: 'excited', seconds: 2.4, face: { hide: 1, open: 1 }, eyes: 'stars', bursts: ['stars'], sound: 'tada' },
  greet: { clip: 'wave', seconds: 2.6, face: { happy: 1 }, bursts: ['sparkle'], sound: 'hello' },
  love: { clip: 'heart', seconds: 2.8, face: { happy: 1 }, bursts: ['heart', 'hearts'], sound: 'heart' },
  fire: { clip: 'power', seconds: 2.8, face: { angry: .55, open: 1 }, bursts: ['flames'], sound: 'fire' },
  approve: { clip: 'thumbsUp', seconds: 2.4, face: { wide: .8 }, bursts: ['stars'], sound: 'yes' },
  disapprove: { clip: 'thumbsDown', seconds: 2.4, face: { half: .5, angry: .5, sad: .25 }, bursts: ['crosses'], sound: 'no' },
  clap: { clip: 'clap', seconds: 2.8, face: { happy: .9, open: .5 }, bursts: ['claps'], sound: 'clap' },
  dance: { clip: 'dance', seconds: 5, face: { happy: 1, wide: .7 }, bursts: ['notes', 'flowers'], sound: 'dance' },
};
export const isReaction = (state: MascotState): state is ReactionId => state in ACTS;

const lengths = Object.fromEntries(Object.entries(ACTS).map(([id, act]) => [id, act.seconds])) as Record<ReactionId, number>;
/** Seconds each one-off lasts. The clips in model/clips.py are at least as long. */
export const SECONDS: Record<MascotOnce, number> = { wave: 2.6, thumbsUp: 2.4, excited: 2.4, sad: 2.6, present: 3, ...lengths };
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

/** Resting face of each state, as shape strengths. */
const PLAIN: Record<MascotLoop | (typeof ONCE)[number], Face> = {
  idle: {}, walk: {}, present: {}, wave: { happy: 1 }, thumbsUp: { wide: .35 }, excited: { happy: 1, open: 1 },
  think: { closed: 1 }, listen: { closed: .75 }, speak: {}, sad: { sad: 1 }, sleep: { blink: 1, closed: 1 },
};
export const faceOf = (state: MascotState): Face => (isReaction(state) ? ACTS[state].face : PLAIN[state]);

const listeners = new Set<(state: MascotOnce) => void>();
/** Lets any part of an app make the character react, without knowing where it is or whether it is shown. */
export const react = (state: MascotOnce) => listeners.forEach((tell) => tell(state));
export const onReact = (tell: (state: MascotOnce) => void) => {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
};
