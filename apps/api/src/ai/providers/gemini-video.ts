import { setTimeout as sleep } from 'node:timers/promises';
import { AiError, type ProviderAdapter } from '../types.ts';

interface Content { type: string; data?: string; uri?: string; text?: string }
interface Interaction {
  id: string;
  status?: string;
  steps?: { type: string; content?: Content[]; error?: { message?: string } }[];
  usage?: { total_input_tokens?: number; total_output_tokens?: number };
  errors?: { message?: string }[];
  error?: { message?: string };
}
const WAITING = ['in_progress', 'queued'];

/** Films from Gemini's Interactions API. Written from the types in Google's own package; see docs/AI_PROVIDERS.md. */
export function createGeminiVideo(key: string, base = 'https://generativelanguage.googleapis.com', pause = 8000): NonNullable<ProviderAdapter['video']> {
  const headers = { 'x-goog-api-key': key, 'content-type': 'application/json' };
  async function ask(path: string, init: RequestInit): Promise<Interaction> {
    const response = await fetch(`${base}/v1beta/interactions${path}`, { ...init, headers });
    const answer = await response.json().catch(() => ({})) as Interaction;
    if (response.ok) return answer;
    const problem = answer.error?.message ?? '';
    throw new AiError(/safety|policy|prohibited|blocked/i.test(problem) ? 'ai_refused' : 'ai_failed', `Gemini answered ${response.status}: ${problem.slice(0, 300)}`);
  }
  return async (model, { prompt, image, ratio, seconds }, usage, signal) => {
    let job = await ask('', {
      method: 'POST', signal,
      body: JSON.stringify({
        model, background: true, store: true,
        input: [...(image ? [{ type: 'image', data: image.toString('base64'), mime_type: 'image/png' }] : []), { type: 'text', text: prompt }],
        response_format: { type: 'video', aspect_ratio: ratio, duration: `${seconds}s`, resolution: '720p', delivery: 'uri' },
      }),
    });
    const path = `/${encodeURIComponent(job.id)}`;
    try {
      while (WAITING.includes(job.status ?? '')) {
        await sleep(pause, undefined, { signal });
        job = await ask(path, { signal });
      }
      usage.input += job.usage?.total_input_tokens ?? 0;
      usage.output += job.usage?.total_output_tokens ?? 0;
      const made = job.steps?.filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []) ?? [];
      const film = made.findLast((c) => c.type === 'video');
      if (film?.data) return Buffer.from(film.data, 'base64');
      if (film?.uri) {
        // The key goes only to Google, whatever address the answer holds.
        const url = new URL(film.uri);
        if (url.protocol !== 'https:' || !url.hostname.endsWith('.googleapis.com')) throw new AiError('ai_failed', 'unexpected film address');
        const response = await fetch(url, { headers: { 'x-goog-api-key': key }, signal });
        if (!response.ok) throw new AiError('ai_failed', `Gemini film answered ${response.status}`);
        return Buffer.from(await response.arrayBuffer());
      }
      const problem = [job.errors, job.steps?.map((s) => s.error)].flat().map((e) => e?.message).filter(Boolean).join('; ') || made.map((c) => c.text).filter(Boolean).join(' ');
      throw new AiError(/safety|policy|prohibited|blocked|can.t|cannot/i.test(problem) ? 'ai_refused' : 'ai_failed', `Gemini made no film (${job.status}): ${problem.slice(0, 300)}`);
    } finally {
      // Google keeps stored interactions; this one is not needed again.
      await fetch(`${base}/v1beta/interactions${path}`, { method: 'DELETE', headers, signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
    }
  };
}
