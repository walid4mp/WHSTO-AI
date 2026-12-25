import { z } from 'zod';
import { REACTION_IDS, type ReactionId } from './reactions.ts';

/** `enlarge` runs on the server without an AI model; the others need one. */
export const IMAGE_TOOLS = ['generate', 'edit', 'variation', 'background', 'enlarge'] as const;
export type ImageTool = (typeof IMAGE_TOOLS)[number];
export const IMAGE_STYLES = ['none', 'photo', 'illustration', 'render', 'anime', 'watercolor', 'logo'] as const;
export type ImageStyle = (typeof IMAGE_STYLES)[number];
export const RATIOS = ['1:1', '9:16', '16:9', '3:4', '4:3'] as const;
export type Ratio = (typeof RATIOS)[number];
export const MAX_PROMPT = 1500;

export const imageRequestSchema = z.strictObject({
  tool: z.enum(IMAGE_TOOLS),
  prompt: z.string().trim().max(MAX_PROMPT).default(''),
  style: z.enum(IMAGE_STYLES).default('none'),
  ratio: z.enum(RATIOS).default('1:1'),
  /** The picture to start from: one made here, or an uploaded file. */
  source: z.strictObject({ from: z.enum(['media', 'file']), id: z.uuid() }).nullable().default(null),
}).refine((r) => (r.tool === 'generate') === (r.source === null), { path: ['source'] })
  .refine((r) => !['generate', 'edit'].includes(r.tool) || r.prompt.length > 0, { path: ['prompt'] });
export type ImageRequest = z.input<typeof imageRequestSchema>;

/** The first three are made on the server without a video model. */
export const VIDEO_TOOLS = ['montage', 'advert', 'character', 'animate', 'film'] as const;
export type VideoTool = (typeof VIDEO_TOOLS)[number];
export const VIDEO_RATIOS = ['9:16', '16:9', '1:1'] as const;
export type VideoRatio = (typeof VIDEO_RATIOS)[number];
/** Every movement the character can be filmed doing. Anything else is refused. */
export type CharacterMove = ReactionId;
export const CHARACTER_MOVES: readonly CharacterMove[] = REACTION_IDS;
export const MAX_CLIPS = 10;
export const MAX_CAPTION = 120;

const caption = z.string().trim().max(MAX_CAPTION).default('');
export const videoRequestSchema = z.strictObject({
  tool: z.enum(VIDEO_TOOLS),
  /** What an advert is about, what happens in a film, or what the character's caption says. */
  prompt: z.string().trim().max(MAX_PROMPT).default(''),
  ratio: z.enum(VIDEO_RATIOS).default('9:16'),
  /** Length of each picture, of the character's scene, or of the film. */
  seconds: z.number().int().min(2).max(12).default(4),
  clips: z.array(z.strictObject({ from: z.enum(['media', 'file']), id: z.uuid(), text: caption })).max(MAX_CLIPS).default([]),
  title: caption,
  /** An advert's last words, such as "Order today". */
  call: caption,
  move: z.enum(REACTION_IDS as [ReactionId, ...ReactionId[]]).nullable().default(null),
}).refine((r) => (r.tool === 'animate' ? r.clips.length === 1 : (r.clips.length > 0) === ['montage', 'advert'].includes(r.tool)), { path: ['clips'] })
  .refine((r) => (r.tool === 'character') === (r.move !== null), { path: ['move'] })
  .refine((r) => (r.tool !== 'advert' && r.tool !== 'film') || r.prompt.length > 0, { path: ['prompt'] })
  .refine((r) => r.tool !== 'character' || r.prompt.length <= MAX_CAPTION, { path: ['prompt'] });
export type VideoRequest = z.input<typeof videoRequestSchema>;

export interface Media {
  id: string;
  kind: 'image' | 'video' | 'audio';
  tool: string;
  prompt: string;
  options: Record<string, unknown>;
  parent_id: string | null;
  provider: string | null;
  model: string | null;
  status: 'running' | 'ready' | 'failed';
  error_code: string | null;
  mime: string | null;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  seconds: number | null;
  sha256: string | null;
  created_at: string;
  /** A private link to the watermarked file, valid for about an hour. */
  url: string | null;
  /** For videos: a still, with the same watermark. */
  poster: string | null;
}
