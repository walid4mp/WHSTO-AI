import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { IMAGE_STYLES, MAX_PROMPT, RATIOS, type Creation } from '@whsto/core';
import type { ToolSpec } from '../ai/types.ts';
import type { User } from '../context.ts';
import { AppError } from '../errors.ts';
import { makePicture } from '../media/pictures.ts';

const MAX_PICTURES = 2;
export const pictureTool: ToolSpec = {
  name: 'create_image',
  description: 'Make a new picture and show it to the user under your answer. Only when the user asks for a picture, drawing, logo, design or photo. Call it once per picture asked for.',
  schema: {
    properties: {
      description: { type: 'string', description: 'What the picture shows, in English, in one to four sentences: subject, setting, light, colors and mood. Keep every detail the user gave. Put words that must appear in the picture in quotes, as the user wrote them.' },
      style: { type: 'string', enum: [...IMAGE_STYLES] },
      shape: { type: 'string', enum: [...RATIOS], description: 'Width to height. 1:1 unless the user or the purpose calls for another.' },
    },
    required: ['description'],
  },
};
const inputSchema = z.object({
  description: z.string().trim().min(1).transform((d) => d.slice(0, MAX_PROMPT)),
  style: z.enum(IMAGE_STYLES).catch('none'), shape: z.enum(RATIOS).catch('1:1'),
});

const REFUSED: Record<string, string> = {
  usage_limit: 'No picture was started: the user has reached their limit for creations. Say so, and that the Usage page shows when it renews.',
  media_busy: 'No picture was started: three creations are already being made for this user. Ask them to wait until one is finished.',
  storage_full: 'No picture was started: the user\'s space is full. They can delete files or creations to make room.',
};

/** Pictures asked for in one message. They are made in the background and belong to the answer. */
export function pictureMaker(app: FastifyInstance, user: User, messageId: string, onMade: (creation: Creation) => void) {
  const made = new Map<string, Creation>();
  return {
    made,
    async run(input: unknown): Promise<string> {
      const parsed = inputSchema.safeParse(input);
      if (!parsed.success) return 'No picture was started: the description is missing.';
      const { description, style, shape } = parsed.data;
      const key = JSON.stringify([description, style, shape]);
      if (made.has(key)) return 'This picture is already being made.';
      if (made.size >= MAX_PICTURES) return `No picture was started: at most ${MAX_PICTURES} can be made per message. Say so.`;
      try {
        const { id, prompt, status } = await makePicture(app, user, { tool: 'generate', prompt: description, style, ratio: shape, message: messageId });
        const creation = { id, prompt, status };
        made.set(key, creation);
        onMade(creation);
        return 'The picture is being made now and will appear under your answer when it is ready. You cannot see it, and it may still fail. Say in one short sentence that it is on its way. Do not say it is finished, and do not write a link or an image.';
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        return REFUSED[error.code] ?? 'No picture was started: something went wrong. Say so.';
      }
    },
  };
}
