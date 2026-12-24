interface Span { top: number; bottom: number }
const STEP = 8;

/**
 * The free height nearest to the one the user chose for the small assistant, so no link, button or field is ever
 * under it. `taken` are the controls on its side of the screen. Null when the whole side is taken.
 */
export function freeTop(wanted: number, area: { first: number; last: number; size: number }, taken: readonly Span[]): number | null {
  for (let step = 0; step <= area.last - area.first; step += STEP) {
    for (const top of [wanted + step, wanted - step]) {
      if (top >= area.first && top <= area.last && !taken.some((c) => c.bottom > top && c.top < top + area.size)) return top;
    }
  }
  return null;
}
