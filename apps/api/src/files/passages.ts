const CHUNK = 1600;

/** Splits on paragraph or line breaks where possible. Joining the chunks restores the text. */
export function chunkText(text: string, size = CHUNK): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + size, text.length);
    if (end < text.length) {
      const window = text.slice(start + size / 2, end);
      const cut = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('\n'));
      if (cut > 0) end = start + size / 2 + cut + 1;
    }
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

export const words = (text: string): string[] =>
  text.toLowerCase()
    // Fold Arabic diacritics and letter variants so spelling differences still match.
    .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .match(/[\p{L}\p{N}]{2,}/gu) ?? [];

export function lexicalScores(chunks: string[], query: string): number[] {
  const terms = new Set(words(query));
  const sets = chunks.map((c) => words(c));
  const seenIn = new Map<string, number>();
  for (const set of sets) for (const w of new Set(set)) if (terms.has(w)) seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
  return sets.map((list) => {
    const counts = new Map<string, number>();
    for (const w of list) if (terms.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    let score = 0;
    for (const [w, n] of counts) score += (n / (n + 1.2)) * Math.log(1 + chunks.length / seenIn.get(w)!);
    return score;
  });
}

const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0);

/** Embeddings by content, so follow-up questions about one file don't pay for it again. */
const cache = new Map<string, number[][]>();
const CACHE_FILES = 20;

/**
 * Fits a long document into `budget` characters by keeping the passages closest to the question,
 * in reading order. Uses embeddings when a provider offers them and word overlap otherwise.
 */
export async function selectPassages(
  file: { id: string; text: string }, query: string, budget: number,
  embed?: (texts: string[]) => Promise<number[][]>,
): Promise<{ text: string; partial: boolean }> {
  if (file.text.length <= budget) return { text: file.text, partial: false };
  const chunks = chunkText(file.text);
  let scores = lexicalScores(chunks, query);
  if (embed && query.trim()) {
    try {
      let vectors = cache.get(file.id);
      if (!vectors) {
        vectors = [];
        for (let i = 0; i < chunks.length; i += 100) vectors.push(...await embed(chunks.slice(i, i + 100)));
        cache.set(file.id, vectors);
        if (cache.size > CACHE_FILES) cache.delete(cache.keys().next().value!);
      }
      const [q] = await embed([query]);
      if (q) scores = vectors.map((v, i) => dot(v, q) + 0.05 * scores[i]!);
    } catch {
      // Word overlap is already computed.
    }
  }
  // The opening usually says what the document is, and breaks ties for broad questions.
  const order = chunks.map((_, i) => i).sort((a, b) => Number(b === 0) - Number(a === 0) || scores[b]! - scores[a]! || a - b);
  const kept: number[] = [];
  let size = 0;
  for (const i of order) {
    if (size + chunks[i]!.length > budget) continue;
    kept.push(i);
    size += chunks[i]!.length;
  }
  kept.sort((a, b) => a - b);
  return { text: kept.map((i, n) => (n && kept[n - 1] !== i - 1 ? '[…]\n' : '') + chunks[i]).join(''), partial: true };
}
