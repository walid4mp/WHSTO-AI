/* eslint-disable @typescript-eslint/no-require-imports -- Metro finds pictures through require() */
import type { MascotState } from '@whsto/mascot/states';

/* The same model as on the web, rendered to animated pictures: a phone draws them for a fraction of the battery 3D takes.
   Metro needs every file spelled out. Each pair is the film and the still for people who ask for less motion. */
export type Films = Partial<Record<MascotState, readonly [number, number]>> & { idle: readonly [number, number] };
export const WHOLE: Films = {
  idle: [require('@whsto/mascot/assets/idle.webp'), require('@whsto/mascot/assets/idle-still.webp')],
  wave: [require('@whsto/mascot/assets/wave.webp'), require('@whsto/mascot/assets/wave-still.webp')],
  present: [require('@whsto/mascot/assets/present.webp'), require('@whsto/mascot/assets/present-still.webp')],
  listen: [require('@whsto/mascot/assets/listen.webp'), require('@whsto/mascot/assets/listen-still.webp')],
  think: [require('@whsto/mascot/assets/think.webp'), require('@whsto/mascot/assets/think-still.webp')],
  speak: [require('@whsto/mascot/assets/speak.webp'), require('@whsto/mascot/assets/speak-still.webp')],
  excited: [require('@whsto/mascot/assets/excited.webp'), require('@whsto/mascot/assets/excited-still.webp')],
  sad: [require('@whsto/mascot/assets/sad.webp'), require('@whsto/mascot/assets/sad-still.webp')],
  thumbsUp: [require('@whsto/mascot/assets/thumbsUp.webp'), require('@whsto/mascot/assets/thumbsUp-still.webp')],
};
export const MINI: Films = {
  idle: [require('@whsto/mascot/assets/mini-idle.webp'), require('@whsto/mascot/assets/mini-idle-still.webp')],
  wave: [require('@whsto/mascot/assets/mini-wave.webp'), require('@whsto/mascot/assets/mini-wave-still.webp')],
  think: [require('@whsto/mascot/assets/mini-think.webp'), require('@whsto/mascot/assets/mini-think-still.webp')],
  speak: [require('@whsto/mascot/assets/mini-speak.webp'), require('@whsto/mascot/assets/mini-speak-still.webp')],
  thumbsUp: [require('@whsto/mascot/assets/mini-thumbsUp.webp'), require('@whsto/mascot/assets/mini-thumbsUp-still.webp')],
  sad: [require('@whsto/mascot/assets/mini-sad.webp'), require('@whsto/mascot/assets/mini-sad-still.webp')],
  walk: [require('@whsto/mascot/assets/mini-walk.webp'), require('@whsto/mascot/assets/mini-walk-still.webp')],
  sleep: [require('@whsto/mascot/assets/mini-sleep.webp'), require('@whsto/mascot/assets/mini-sleep-still.webp')],
};
