// Writes the phone app's list of films and sounds. Metro has to see every file name spelled out: node scripts/films.mjs
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { OUTFIT_IDS, RELATIVE_IDS } from '../../core/src/character.ts';
import { RELATIVE_STATES, WEAR_MINI, WEAR_STATES } from '../src/family-spots.ts';
import { ACTS } from '../src/states.ts';

const outfits = OUTFIT_IDS.filter((id) => id !== 'classic');
const films = [
  ...['idle', 'wave', 'present', 'listen', 'think', 'speak', 'excited', 'sad', 'thumbsUp', ...Object.keys(ACTS)],
  ...['idle', 'wave', 'think', 'speak', 'thumbsUp', 'sad', 'walk', 'sleep'].map((s) => `mini-${s}`),
  ...outfits.flatMap((o) => [...WEAR_STATES.map((s) => `wear/${o}-${s}`), ...WEAR_MINI.map((s) => `wear/mini-${o}-${s}`)]),
  ...RELATIVE_IDS.flatMap((who) => RELATIVE_STATES.map((s) => `family/${who}-${s}`)),
];
const from = (file) => `require('@whsto/mascot/assets/${file}')`;
writeFileSync(path.join(import.meta.dirname, '../../../apps/mobile/src/components/mascot-films.ts'), `/* eslint-disable @typescript-eslint/no-require-imports -- Metro finds pictures through require() */
// Written by packages/mascot/scripts/films.mjs. Do not edit by hand.
import type { SoundName } from '@whsto/mascot/states';

/* The same model as on the web, rendered to animated pictures: a phone draws them for a fraction of the battery 3D takes.
   Each pair is the film and the still for people who ask for less motion. The names come from filmOf(). */
export const FILMS: Record<string, readonly [number, number]> = {
${films.map((f) => `  '${f}': [${from(`${f}.webp`)}, ${from(`${f}-still.webp`)}],`).join('\n')}
};
export const HOME: number = ${from('home.webp')};
export const SOUNDS: Record<SoundName, number> = {
${[...new Set(Object.values(ACTS).map((a) => a.sound))].map((s) => `  ${s}: ${from(`sound-${s}.mp3`)},`).join('\n')}
};
`);
console.log(`${films.length} films`);
