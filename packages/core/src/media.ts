import { z } from 'zod';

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
}
