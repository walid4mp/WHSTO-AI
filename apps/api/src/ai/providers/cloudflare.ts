import sharp from 'sharp';
import { AiError, type ProviderAdapter } from '../types.ts';

interface Answer { success?: boolean; result?: { image?: string }; errors?: { code?: number; message?: string }[] }

/** A picture takes a few seconds. After this the next model gets its turn. */
const TIMEOUT = 60_000;
/** Cloudflare asks for reference pictures smaller than 512 by 512. */
const MAX_REFERENCE = 511;

/** The free allowance of the day. Other answers with status 429 only mean that it is busy. */
const USED_UP = /\b(3036|4006)\b|daily free allocation/i;

/** Cloudflare Workers AI over its REST API. */
export function createCloudflare(token: string, account: string, base = 'https://api.cloudflare.com/client/v4'): ProviderAdapter {
  return {
    id: 'cloudflare',
    englishOnly: true,
    async image(model, { prompt, images, width, height }, _usage, signal) {
      // The FLUX.2 models take a form, with pictures smaller than 512 pixels; the older one takes JSON and makes squares.
      const form = model.includes('flux-2');
      let body: FormData | string;
      if (form) {
        body = new FormData();
        body.append('prompt', prompt);
        body.append('width', String(width));
        body.append('height', String(height));
        for (const [i, image] of images.entries()) {
          const small = await sharp(image).resize(MAX_REFERENCE, MAX_REFERENCE, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
          body.append(`input_image_${i}`, new Blob([new Uint8Array(small)], { type: 'image/png' }), `${i}.png`);
        }
      } else body = JSON.stringify({ prompt: prompt.slice(0, 2048), steps: 6 });
      const response = await fetch(`${base}/accounts/${account}/ai/run/${model}`, {
        method: 'POST', body, signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]), headers: { authorization: `Bearer ${token}`, ...(form ? {} : { 'content-type': 'application/json' }) },
      });
      const answer = await response.json().catch(() => ({})) as Answer;
      const image = answer.result?.image;
      if (response.ok && image) return Buffer.from(image, 'base64');
      const problem = answer.errors?.map((e) => `${e.code ?? ''} ${e.message ?? ''}`).join('; ') ?? '';
      throw new AiError(/nsfw|flagged|safety|moderat/i.test(problem) ? 'ai_refused' : USED_UP.test(problem) ? 'ai_quota' : 'ai_failed', `Cloudflare answered ${response.status}: ${problem.slice(0, 300)}`);
    },
  };
}
