const WHOLE = /( ?)\[\s*\d{1,3}(?:\s*[,،]\s*\d{1,3})*\s*\]/g;
const OPEN = / ?\[[\s\d,،]{0,30}$| $/;

/**
 * Removes citations of sources that do not exist while an answer streams, and remembers the ones that were used.
 * Brackets in code are left alone. `count` is read each time, because a chat can search again.
 */
export function citationFilter(count: () => number) {
  const used = new Set<number>();
  let held = '';
  let ticks = 0;
  const clean = (text: string) => text.split(/(`+)/).map((part, i) => {
    if (i % 2) {
      ticks += part.length;
      return part;
    }
    if (ticks % 2) return part;
    return part.replace(WHOLE, (mark, space: string) => {
      const real = (mark.match(/\d+/g) ?? []).map(Number).filter((n) => n >= 1 && n <= count());
      for (const n of real) used.add(n);
      return real.length ? space + real.map((n) => `[${n}]`).join('') : '';
    });
  }).join('');
  return {
    used,
    push(text: string): string {
      held += text;
      // The end of the text may be the start of a citation, which takes the space before it along.
      const open = OPEN.exec(held);
      const ready = open ? held.slice(0, open.index) : held;
      held = open ? held.slice(open.index) : '';
      return clean(ready);
    },
    end(): string {
      const rest = clean(held);
      held = '';
      return rest;
    },
  };
}

export interface Claim { text: string; sources: number[] }
/** The sentences of an answer that lean on a source. */
export function claimsIn(answer: string): Claim[] {
  return answer.replace(/```[\s\S]*?```/g, '').split(/\n+|(?<=[.!?؟。](?:\s*\[\d+\])*)\s+(?!\[)/)
    .map((line) => ({
      text: line.replace(/\s*\[\d+\]/g, '').replace(/^[\s#>*\-|\d.]+|[\s*|]+$/g, '').trim(),
      sources: [...new Set((line.match(/\[(\d+)\]/g) ?? []).map((m) => Number(m.slice(1, -1))))],
    }))
    .filter((c) => c.sources.length && c.text.length > 15);
}
