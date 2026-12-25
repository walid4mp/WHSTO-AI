import type { FastifyInstance } from 'fastify';
import type { ImageStyle, ImageTool, Media, Ratio } from '@whsto/core';
import type { CallContext } from '../ai/router.ts';
import type { User } from '../context.ts';
import { CUTOUT, cropTo, enlarge, prepare, SIZES, styled, VARIATION } from './images.ts';
import { ONE } from './jobs.ts';

export interface PictureOrder {
  tool: ImageTool; prompt: string; style: ImageStyle; ratio: Ratio;
  /** The picture to start from, already checked. */
  input?: Buffer | null;
  parent?: string | null;
  /** The answer it was asked for in. */
  message?: string;
}

/** Starts a picture, for the Create page and the chat alike: same models, allowance, mark and privacy. */
export function makePicture(app: FastifyInstance, user: User, { tool, prompt, style, ratio, input = null, parent = null, message }: PictureOrder): Promise<Media> {
  const { ai } = app.services;
  const local = tool === 'enlarge';
  const transparent = tool === 'background';
  const row = { kind: 'image' as const, tool, prompt, options: { style, ratio, ...(message ? { message_id: message } : {}) }, parent_id: parent };
  return app.jobs.begin(user, row, local ? null : ONE, async ({ ctx }) => {
    if (local) return { original: await enlarge(input!), ai: false };
    const picture = input ? await prepare(input, 1024) : null;
    const wanted = tool === 'variation' ? [VARIATION, prompt].filter(Boolean).join('\n') : transparent ? CUTOUT : prompt;
    // A changed picture keeps its shape. The size sent is the nearest one models accept.
    const shape = picture ?? SIZES[ratio];
    const size = picture ? nearest(picture) : SIZES[ratio];
    const { data, route } = await ai.image(
      { prompt: styled(wanted, style), images: picture ? [picture.data] : [], ...size, transparent },
      async () => styled(await toEnglish(app, wanted, ctx), style), ctx,
    );
    return { original: await cropTo(data, shape), ai: true, provider: route.provider, model: route.model };
  });
}

async function toEnglish(app: FastifyInstance, prompt: string, ctx: CallContext): Promise<string> {
  if (!/[^\p{ASCII}\p{P}\p{S}\s]/u.test(prompt)) return prompt;
  try {
    const text = await app.services.ai.text({
      system: 'Translate the picture description to English. Keep every detail, name and quoted text. Reply with the translation only.',
      messages: [{ role: 'user', parts: [{ type: 'text', text: prompt }] }], maxTokens: 1000, effort: 'low',
    }, { ...ctx, task: 'translate_prompt' }, { tier: 'fast' });
    return text.trim() || prompt;
  } catch (error) {
    app.log.warn({ err: error }, 'could not translate an image prompt');
    return prompt;
  }
}

function nearest({ width, height }: { width: number; height: number }) {
  const off = (s: { width: number; height: number }) => Math.abs(Math.log((s.width / s.height) / (width / height)));
  return Object.values(SIZES).reduce((a, b) => (off(b) < off(a) ? b : a));
}
