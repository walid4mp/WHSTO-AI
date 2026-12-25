import type { Period } from '@whsto/core';
import { AiError, type ProviderAdapter } from '../types.ts';

interface TavilyResponse {
  results?: { title: string; url: string; content: string; published_date?: string | null }[];
}

// Without a period, "this week's news" returns whatever page matches the words best, however old.
const PERIODS: [RegExp, 'day' | 'week' | 'month'][] = [
  [/اليوم|\btoday\b|aujourd.hui/i, 'day'],
  [/(هذا|هذه|خلال) ال[أا]سبوع|\bthis week|cette semaine/i, 'week'],
  [/(هذا|خلال) الشهر|\bthis month|ce mois/i, 'month'],
  [/[أا]خبار|\bnews\b|actualit[ée]s/i, 'month'],
];
export const periodOf = (query: string) => PERIODS.find(([words]) => words.test(query))?.[1];

export function createTavily(apiKey: string): ProviderAdapter {
  return {
    id: 'tavily',
    async search(_model, query, _usage, signal, asked: Period = 'any') {
      const find = async (time_range?: string) => {
        const response = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ query, max_results: 6, search_depth: 'basic', include_published_date: true, ...(time_range ? { time_range } : {}) }),
          signal,
        });
        if (!response.ok) throw new AiError('ai_failed', `Tavily responded ${response.status}`);
        return ((await response.json()) as TavilyResponse).results ?? [];
      };
      // A period the user chose is kept; one guessed from the words is dropped when it finds nothing.
      const guessed = asked === 'any' ? periodOf(query) : undefined;
      let results = await find(guessed ?? (asked === 'any' ? undefined : asked));
      if (!results.length && guessed) results = await find();
      return {
        hits: results.map((r) => ({
          title: r.title, url: r.url, snippet: r.content.slice(0, 1500), published_at: r.published_date ?? null,
        })),
      };
    },
  };
}
