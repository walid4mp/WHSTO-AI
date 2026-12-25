import { FAMILY_ACTS, type FamilyId, type OutfitId } from '@whsto/core/character';
import type { MascotState } from './states.ts';
import { lookOf } from './wardrobe.ts';

/** Camera of the family's room: height of the picture in model units, the height it is centred on, and how far it looks down from. */
export const ROOM = { size: 6.3, y: 2.3, lift: .9 };
/** The room is a picture four wide and three high. */
export const ROOM_ASPECT = 4 / 3;
/** What the films of one character show: see VIEWS.full in stage.ts and the size of the films in scripts/render.mjs. */
const FILM = { size: 5.25, y: 2.2, aspect: 320 / 360 };

const PLACES: Record<FamilyId, { x: number; z: number; turn: number }> = {
  whsto: { x: -1.7, z: -.3, turn: .12 }, luna: { x: 1.7, z: -.3, turn: -.12 }, zizo: { x: -.72, z: 1.5, turn: .05 }, nova: { x: .78, z: 1.55, turn: -.05 },
};
const distance = (size: number) => size / (2 * Math.tan(13 * Math.PI / 180));

/** Where someone stands in the 3D room, and where their film goes in the picture of it, in percent. */
export function spotOf(who: FamilyId) {
  const place = PLACES[who];
  const d = distance(ROOM.size);
  const rise = ROOM.lift * d / 11;
  const tilt = Math.atan2(rise, d);
  // The feet as the camera sees them.
  const [dy, dz] = [-(ROOM.y + rise), d - place.z];
  const depth = dz * Math.cos(tilt) - dy * Math.sin(tilt);
  const up = dy * Math.cos(tilt) + dz * Math.sin(tilt);
  const scale = 100 * d / depth / ROOM.size;
  const height = FILM.size * (lookOf(who).size ?? 1) * scale;
  const width = height * FILM.aspect / ROOM_ASPECT;
  return { ...place, picture: { left: 50 + place.x * scale / ROOM_ASPECT - width / 2, bottom: 50 + up * scale - (FILM.size / 2 - FILM.y) / FILM.size * height, height, width } };
}

/** Films made for the wardrobe. Everything else is acted in the original clothes. */
export const WEAR_STATES = ['idle', 'think', 'listen', 'speak', 'wave'] as const;
export const WEAR_MINI = ['idle', 'think', 'speak', 'wave'] as const;
export const RELATIVE_STATES = ['idle', 'speak', ...FAMILY_ACTS] as const;
/** Reactions that move like one of those films, so they can keep the clothes on. */
const SAME = { greet: 'wave', ponder: 'think' } as const;
const has = (list: readonly string[], state: string) => list.includes(state);

/** File of a film, without its ending. */
export function filmOf(who: FamilyId, state: MascotState, outfit: OutfitId = 'classic', mini = false): string {
  if (who !== 'whsto') return `family/${who}-${has(RELATIVE_STATES, state) ? state : 'idle'}`;
  if (outfit === 'classic') return `${mini ? 'mini-' : ''}${state}`;
  if (!mini && state in SAME) return `wear/${outfit}-${SAME[state as keyof typeof SAME]}`;
  if (!mini) return has(WEAR_STATES, state) ? `wear/${outfit}-${state}` : state;
  // The small head changes clothes completely, or it would seem to swap jackets between two pages.
  return `wear/mini-${outfit}-${has(WEAR_MINI, state) ? state : state === 'thumbsUp' || state === 'excited' ? 'wave' : state === 'listen' ? 'think' : 'idle'}`;
}
