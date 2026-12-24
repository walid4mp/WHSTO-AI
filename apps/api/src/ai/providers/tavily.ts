import { AiError, type ProviderAdapter } from '../types.ts';

interface TavilyResponse {
  results?: { title: string; url: string; content: string; published_date?: string | null }[];
}

export function createTavily(apiKey: string): ProviderAdapter {
  return {
    id: 'tavily',
    async search(_model, query, _usage, signal) {
      const response = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ query, max_results: 6, search_depth: 'basic' }),
        signal,
      });
      if (!response.ok) throw new AiError('ai_failed', `Tavily responded ${response.status}`);
      const body = (await response.json()) as TavilyResponse;
      return {
        hits: (body.results ?? []).map((r) => ({
          title: r.title, url: r.url, snippet: r.content.slice(0, 1500), published_at: r.published_date ?? null,
        })),
      };
    },
  };
}
