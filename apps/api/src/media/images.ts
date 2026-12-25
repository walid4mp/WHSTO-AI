import sharp from 'sharp';
import type { ImageStyle, Ratio } from '@whsto/core';
import { AppError } from '../errors.ts';
import { OPEN } from './watermark.ts';

/** Sizes every connected model accepts. */
export const SIZES: Record<Ratio, { width: number; height: number }> = {
  '1:1': { width: 1024, height: 1024 }, '9:16': { width: 768, height: 1344 }, '16:9': { width: 1344, height: 768 },
  '3:4': { width: 896, height: 1184 }, '4:3': { width: 1184, height: 896 },
};
const STYLES: Record<ImageStyle, string> = {
  none: '',
  photo: 'Realistic photograph, natural light, sharp detail.',
  illustration: 'Clean modern digital illustration, clear shapes.',
  render: 'Polished 3D render, soft studio light.',
  anime: 'Anime style, clean line art, expressive colour.',
  watercolor: 'Watercolour painting on textured paper.',
  logo: 'Simple flat vector logo, few colours, centred, plain background.',
};
export const styled = (prompt: string, style: ImageStyle) => [prompt, STYLES[style]].filter(Boolean).join('\n');

export const VARIATION = 'Make a new variation of this picture: same subject, style and mood, different composition and details.';
export const CUTOUT = 'Remove the background completely and leave it transparent. Keep the main subject exactly as it is.';

/** Largest cut of this shape from the middle. Models do not always return the shape they were asked for. */
export async function cropTo(data: Buffer, shape: { width: number; height: number }): Promise<Buffer> {
  const { width, height } = await sharp(data, OPEN).metadata();
  const ratio = shape.width / shape.height;
  if (Math.abs(width / height - ratio) < 0.01) return data;
  const [w, h] = width / height > ratio ? [Math.round(height * ratio), height] : [width, Math.round(width / ratio)];
  return sharp(data, OPEN).extract({ left: Math.floor((width - w) / 2), top: Math.floor((height - h) / 2), width: w, height: h }).png().toBuffer();
}
/** Upright, no larger than needed, and in a format every model reads. */
export async function prepare(data: Buffer, edge: number): Promise<{ data: Buffer; width: number; height: number }> {
  const { data: out, info } = await sharp(data, OPEN).rotate().resize(edge, edge, { fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
  return { data: out, width: info.width, height: info.height };
}
/** Opens the picture far enough to know it can be worked on, and that the mark will fit. */
export async function check(data: Buffer): Promise<void> {
  const { width, height } = await sharp(data, OPEN).metadata().catch(() => { throw new AppError(415, 'file_type'); });
  if (Math.min(width, height) < 64) throw new AppError(400, 'image_small');
}
const MAX_EDGE = 4096;
/** Twice the size, up to 4096 pixels. It smooths and sharpens; it does not invent detail. */
export async function enlarge(data: Buffer): Promise<Buffer> {
  const upright = await sharp(data, OPEN).rotate().toBuffer({ resolveWithObject: true });
  const edge = Math.min(MAX_EDGE, Math.max(upright.info.width, upright.info.height) * 2);
  return sharp(upright.data, OPEN).resize(edge, edge, { fit: 'inside', kernel: 'lanczos3' }).sharpen({ sigma: 0.8 }).png({ compressionLevel: 3 }).toBuffer();
}
