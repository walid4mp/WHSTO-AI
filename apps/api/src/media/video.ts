import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp, { type OverlayOptions } from 'sharp';
import type { CharacterMove, MarkLook, VideoRatio } from '@whsto/core';
// Only the list of movements and their sounds. The package itself is for browsers.
import { ACTS } from '../../../../packages/mascot/src/states.ts';
import { markSize, markSvg, OPEN } from './watermark.ts';

export const FRAMES: Record<VideoRatio, Size> = { '9:16': { width: 720, height: 1280 }, '16:9': { width: 1280, height: 720 }, '1:1': { width: 720, height: 720 } };
const FPS = 25;
const FADE = 0.4;
const FONT = fileURLToPath(new URL('../../assets/IBMPlexSansArabic-SemiBold.ttf', import.meta.url));
const MASCOT = fileURLToPath(new URL('../../../../packages/mascot/assets/', import.meta.url));

export interface Size { width: number; height: number }
export type Clip = { text: string } & ({ kind: 'image'; data: Buffer } | { kind: 'video'; data: Buffer; seconds: number });

let found: boolean | undefined;
/** Making videos needs FFmpeg on the server. Without it the studio hides those tools. */
export const hasFfmpeg = () => (found ??= spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0 && spawnSync('ffprobe', ['-version'], { stdio: 'ignore' }).status === 0);

function run(command: 'ffmpeg' | 'ffprobe', args: string[], signal: AbortSignal, input?: AsyncIterable<Buffer>): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], signal, killSignal: 'SIGKILL' });
    let out = '';
    let problem = '';
    child.stdout.on('data', (d: Buffer) => { out += d; });
    child.stderr.on('data', (d: Buffer) => { problem = (problem + d).slice(-2000); });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${command} stopped with ${code}: ${problem}`))));
    // It may stop reading early; its exit code says whether that matters.
    if (input) pipeline(input, child.stdin).catch(() => undefined);
    else child.stdin.end();
  });
}
/** One thread each: the server is small, and memory matters more than speed. Files only, so a crafted video cannot open addresses. */
export const ffmpeg = (args: string[], signal: AbortSignal, input?: AsyncIterable<Buffer>) =>
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-filter_threads', '1', '-filter_complex_threads', '1', ...args], signal, input);
const X264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-threads', '1', '-bf', '0', '-x264-params', 'rc-lookahead=10'];
const DRAFT = [...X264, '-preset', 'ultrafast', '-crf', '20', '-maxrate', '8M', '-bufsize', '16M'];
export const file = (path: string) => ['-protocol_whitelist', 'file,pipe', '-threads', '1', '-i', path];

/** Size, length and whether there is sound. A size of zero means no picture. */
export async function probe(path: string, signal: AbortSignal): Promise<Size & { seconds: number; sound: boolean }> {
  const { streams, format } = JSON.parse(await run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', path], signal)) as
    { streams: { codec_type: string; width?: number; height?: number }[]; format: { duration?: string } };
  const video = streams.find((s) => s.codec_type === 'video');
  return { width: video?.width ?? 0, height: video?.height ?? 0, seconds: Number(format.duration ?? 0), sound: streams.some((s) => s.codec_type === 'audio') };
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Text as a picture, any language and direction, made smaller until it fits. */
async function words(text: string, size: number, box: Size, color = '#ffffff') {
  for (let points = size; ; points = Math.floor(points * 0.88)) {
    const { data, info } = await sharp({
      text: { text: `<span foreground="${color}">${escape(text)}</span>`, fontfile: FONT, font: `IBM Plex Sans Arabic SemiBold ${points}`, width: box.width, align: 'centre', wrap: 'word-char', rgba: true, spacing: 6 },
    }).png().toBuffer({ resolveWithObject: true });
    if (info.width <= box.width && info.height <= box.height) return { data, width: info.width, height: info.height };
    if (points > 14) continue;
    const small = await sharp(data).resize(box.width, box.height, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
    return { data: small.data, width: small.info.width, height: small.info.height };
  }
}
const layer = (svg: string, { width, height }: Size) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${svg}</svg>`);

/** A see-through frame with a title in the middle and a caption near the bottom, on shade that keeps them readable. */
async function textFrame(size: Size, title: string, text: string): Promise<Buffer | null> {
  if (!title && !text) return null;
  const { width, height } = size;
  const edge = Math.min(width, height);
  const wide = Math.round(width * 0.84);
  const parts: OverlayOptions[] = [];
  if (title) {
    const t = await words(title, Math.round(edge * 0.105), { width: wide, height: Math.round(height * 0.3) });
    const top = Math.round((height - t.height) * (text ? 0.4 : 0.5));
    parts.push({ input: layer(`<defs><linearGradient id="g" x2="0" y2="1"><stop stop-opacity="0"/><stop offset=".5" stop-opacity=".62"/><stop offset="1" stop-opacity="0"/></linearGradient></defs><rect y="${top - t.height * 2}" width="${width}" height="${t.height * 5}" fill="url(#g)"/>`, size), left: 0, top: 0 });
    parts.push({ input: t.data, left: Math.round((width - t.width) / 2), top });
  }
  if (text) {
    const t = await words(text, Math.round(edge * 0.052), { width: wide, height: Math.round(height * 0.2) });
    // Above the watermark, which sits in the corner below.
    const top = height - Math.round(edge * 0.13) - t.height;
    const shade = top - Math.round(edge * 0.14);
    parts.unshift({ input: layer(`<defs><linearGradient id="g" x2="0" y2="1"><stop stop-opacity="0"/><stop offset="1" stop-opacity=".78"/></linearGradient></defs><rect y="${shade}" width="${width}" height="${height - shade}" fill="url(#g)"/>`, size), left: 0, top: 0 });
    parts.push({ input: t.data, left: Math.round((width - t.width) / 2), top });
  }
  return sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(parts).png().toBuffer();
}

/** Fills the frame. A picture of a very different shape is shown whole, over a blurred copy of itself. */
export async function fillFrame(data: Buffer, { width, height }: Size): Promise<Buffer> {
  const upright = await sharp(data, OPEN).rotate().resize(2200, 2200, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 95 }).toBuffer({ resolveWithObject: true });
  const mismatch = Math.abs(Math.log((upright.info.width / upright.info.height) / (width / height)));
  const frame = sharp(upright.data);
  if (mismatch < Math.log(1.4)) return frame.resize(width, height, { fit: 'cover' }).jpeg({ quality: 95 }).toBuffer();
  const back = await sharp(upright.data).resize(Math.round(width / 8), Math.round(height / 8), { fit: 'cover' }).blur(6).modulate({ brightness: 0.6 }).toBuffer();
  return sharp(await sharp(back).resize(width, height, { fit: 'fill' }).toBuffer())
    .composite([{ input: await frame.resize(width, height, { fit: 'inside' }).toBuffer() }]).jpeg({ quality: 95 }).toBuffer();
}

/** The last frame of an advert: the name and what to do next, over the last picture. */
async function endCard(size: Size, behind: Buffer, title: string, call: string): Promise<Buffer> {
  const { width, height } = size;
  const edge = Math.min(width, height);
  const name = await words(title, Math.round(edge * 0.1), { width: Math.round(width * 0.84), height: Math.round(height * 0.32) });
  const button = call ? await words(call, Math.round(edge * 0.05), { width: Math.round(width * 0.7), height: Math.round(height * 0.14) }, '#0a0b1e') : null;
  const pad = Math.round(edge * 0.035);
  const gap = Math.round(edge * 0.07);
  const top = Math.round((height - name.height - (button ? gap + button.height + pad * 2 : 0)) / 2);
  const parts: OverlayOptions[] = [{ input: layer(`<rect width="100%" height="100%" fill="#0a0b1e" opacity=".55"/>`, size) }, { input: name.data, left: Math.round((width - name.width) / 2), top }];
  if (button) {
    const w = button.width + pad * 4;
    const h = button.height + pad * 2;
    const y = top + name.height + gap;
    parts.push({ input: layer(`<rect x="${(width - w) / 2}" y="${y}" width="${w}" height="${h}" rx="${Math.min(h / 2, edge * 0.06)}" fill="#fff"/>`, size) });
    parts.push({ input: button.data, left: Math.round((width - button.width) / 2), top: y + pad });
  }
  const blurred = await sharp(behind).resize(Math.round(width / 6), Math.round(height / 6)).blur(5).toBuffer();
  return sharp(await sharp(blurred).resize(width, height, { fit: 'fill' }).toBuffer()).composite(parts).jpeg({ quality: 95 }).toBuffer();
}

export interface Montage {
  size: Size;
  /** Seconds each picture stays. Videos play for their own length, up to ten seconds. */
  seconds: number;
  title: string;
  clips: AsyncIterable<Clip>;
  end: { title: string; call: string } | null;
  /** Plays from the start, and fades out with the last picture. */
  sound: Buffer | null;
}
/** Pictures that slowly move and videos, joined with fades, with words on top. */
export async function montage({ size, seconds, title, clips, end, sound }: Montage, dir: string, signal: AbortSignal): Promise<string> {
  const { width, height } = size;
  const large = { width: Math.round(width * 1.5 / 2) * 2, height: Math.round(height * 1.5 / 2) * 2 };
  const inputs: string[] = [];
  const graph: string[] = [];
  const lengths: number[] = [];
  let count = 0;
  const input = (path: string) => { inputs.push(...file(path)); return count++; };
  const still = async (name: string, data: Buffer) => { const path = join(dir, name); await writeFile(path, data); return path; };
  let last: Buffer | null = null;

  /** `move`: 1 moves closer, -1 moves away, 0 stays. */
  const picture = (at: number, frames: number, move: number) =>
    `[${at}:v]${move ? `zoompan=z='${move > 0 ? `1+0.1*on/${frames}` : `1.1-0.1*on/${frames}`}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${frames}:s=${width}x${height}:fps=${FPS}` : `scale=${width}:${height},zoompan=z=1:d=${frames}:s=${width}x${height}:fps=${FPS}`},setsar=1,format=yuv420p`;
  for await (const clip of clips) {
    const i = lengths.length;
    const length = clip.kind === 'image' ? seconds : Math.min(10, Math.max(1, clip.seconds));
    const frames = Math.round(length * FPS);
    let chain: string;
    if (clip.kind === 'image') {
      last = await fillFrame(clip.data, large);
      chain = picture(input(await still(`${i}.jpg`, last)), frames, i % 2 ? -1 : 1);
    } else {
      const path = await still(`${i}.mp4`, clip.data);
      if (end) {
        const shot = join(dir, `${i}-last.jpg`);
        await ffmpeg([...file(path), '-frames:v', '1', shot], signal);
        last = await fillFrame(await readFile(shot), large);
      }
      chain = `[${input(path)}:v]fps=${FPS},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${frames},setpts=N/${FPS}/TB`;
    }
    const over = await textFrame(size, i === 0 ? title : '', clip.text);
    graph.push(over ? `${chain}[p${i}];[p${i}][${input(await still(`${i}.png`, over))}:v]overlay=format=auto,format=yuv420p[c${i}]` : `${chain}[c${i}]`);
    lengths.push(frames / FPS);
  }
  if (end && last) {
    const i = lengths.length;
    const frames = Math.round(3 * FPS);
    graph.push(`${picture(input(await still('end.jpg', await endCard(size, last, end.title, end.call))), frames, 0)}[c${i}]`);
    lengths.push(frames / FPS);
  }
  let from = 'c0';
  let at = 0;
  for (let i = 1; i < lengths.length; i++) {
    at += lengths[i - 1]! - FADE;
    graph.push(`[${from}][c${i}]xfade=transition=fade:duration=${FADE}:offset=${at.toFixed(2)}[x${i}]`);
    from = `x${i}`;
  }
  const total = lengths.reduce((a, b) => a + b, 0) - FADE * (lengths.length - 1);
  if (sound) graph.push(`[${input(await still('sound.mp3', sound))}:a:0]apad,atrim=0:${total.toFixed(2)},afade=t=out:st=${Math.max(0, total - 1.2).toFixed(2)}:d=1.2[sound]`);
  const out = join(dir, 'draft.mp4');
  await ffmpeg([...inputs, '-filter_complex', graph.join(';'), '-map', `[${from}]`, ...(sound ? ['-map', '[sound]', '-c:a', 'aac', '-b:a', '160k'] : []), '-r', String(FPS), ...DRAFT, out], signal);
  return out;
}

const SHOW = 12;
/** The mascot itself, from its own recorded movements: nothing here is drawn by a model. */
export async function character({ size, move, text, seconds }: { size: Size; move: CharacterMove; text: string; seconds: number }, dir: string, signal: AbortSignal): Promise<string> {
  const { width, height } = size;
  const edge = Math.min(width, height);
  const picture = sharp(join(MASCOT, `${move}.webp`), { animated: true });
  const { pages = 1, delay = [], width: w, pageHeight: h = 1 } = await picture.metadata();
  const raw = await picture.ensureAlpha().raw().toBuffer();
  const frame = w * h * 4;
  // Notes and flowers that fly past the edge of the recording fade out instead of being cut.
  const soft = 26;
  for (let i = 3; i < raw.length; i += 4) {
    const x = ((i - 3) / 4) % w;
    const near = Math.min(x, w - 1 - x);
    if (near < soft) raw[i] = (raw[i]! * near) / soft;
  }
  const tall = Math.round((height * (text ? 0.62 : 0.76)) / 2) * 2;
  const scaled = { width: Math.round((tall * w) / h / 2) * 2, height: tall };
  if (scaled.width > width) { scaled.width = width; scaled.height = Math.round((width * h) / w / 2) * 2; }
  const left = Math.round((width - scaled.width) / 2);
  const top = Math.round((height - scaled.height) * (text ? 0.3 : 0.5));

  const floor = top + scaled.height * 0.93;
  const scene = await sharp(layer(`<defs><radialGradient id="a" cx=".5" cy="${(top + scaled.height * 0.5) / height}" r=".7"><stop stop-color="#3a2f8f"/><stop offset=".55" stop-color="#171a4a"/><stop offset="1" stop-color="#0a0b1e"/></radialGradient><radialGradient id="b"><stop stop-color="#05061a" stop-opacity=".7"/><stop offset="1" stop-color="#05061a" stop-opacity="0"/></radialGradient></defs>
<rect width="100%" height="100%" fill="url(#a)"/><ellipse cx="${width / 2}" cy="${floor}" rx="${scaled.width * 0.36}" ry="${edge * 0.035}" fill="url(#b)"/>`, size)).png().toBuffer();
  await writeFile(join(dir, 'scene.png'), scene);
  const over = await textFrame(size, '', text);
  if (over) await writeFile(join(dir, 'over.png'), over);

  // Frames may last different times, so each output frame takes the one showing then.
  const ends: number[] = [];
  for (let i = 0; i < pages; i++) ends.push((ends[i - 1] ?? 0) + (delay[i] || 83));
  const loop = ends.at(-1)!;
  const total = Math.round(seconds * SHOW);
  async function* frames() {
    for (let i = 0; i < total; i++) {
      const now = ((i * 1000) / SHOW) % loop;
      const page = ends.findIndex((e) => now < e);
      yield raw.subarray(page * frame, (page + 1) * frame);
    }
  }
  const out = join(dir, 'draft.mp4');
  await ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(SHOW), '-i', 'pipe:0', '-loop', '1', '-framerate', String(SHOW), ...file(join(dir, 'scene.png')), ...file(join(MASCOT, `sound-${ACTS[move].sound}.mp3`)), ...(over ? file(join(dir, 'over.png')) : []),
    '-filter_complex', `[0:v]scale=${scaled.width}:${scaled.height}:flags=lanczos[m];[1:v][m]overlay=${left}:${top}:eof_action=endall:repeatlast=0[s]${over ? ';[s][3:v]overlay=format=auto[v]' : ''}`,
    '-map', over ? '[v]' : '[s]', '-map', '2:a:0', '-af', 'apad', '-c:a', 'aac', '-b:a', '128k', '-r', String(SHOW * 2), '-t', String(seconds), ...DRAFT, out], signal, frames());
  return out;
}

export interface ExportedVideo extends Size { data: Buffer; poster: Buffer; mime: 'video/mp4'; ext: 'mp4'; seconds: number }
/** The only way a video leaves the server: with the mark drawn into every frame. There is no switch. */
export async function exportVideo(original: Buffer, { ai, ratio, look }: { ai: boolean; ratio?: VideoRatio; look?: MarkLook }, dir: string, signal: AbortSignal): Promise<ExportedVideo> {
  const source = join(dir, 'original.mp4');
  await writeFile(source, original);
  const { sound, ...was } = await probe(source, signal);
  if (!was.width || !was.height) throw new Error('no picture in the video');
  // Services do not make every shape, and never need more than 720p here.
  const shape = ratio ? FRAMES[ratio] : was;
  const down = Math.min(1, 720 / Math.min(shape.width, shape.height));
  const size = { width: Math.round((shape.width * down) / 2) * 2, height: Math.round((shape.height * down) / 2) * 2 };
  const mark = markSize(size.width, size.height, look);
  const stamp = join(dir, 'mark.png');
  await writeFile(stamp, await sharp(markSvg(mark.width, mark.height, look)).png().toBuffer());
  const out = join(dir, 'export.mp4');
  await ffmpeg([...file(source), ...file(stamp),
    '-filter_complex', `[0:v]scale=${size.width}:${size.height}:force_original_aspect_ratio=increase,crop=${size.width}:${size.height},setsar=1[v];[v][1:v]overlay=${mark.left}:${mark.top}[o]`,
    '-map', '[o]', ...(sound ? ['-map', '0:a:0', '-c:a', 'aac', '-b:a', '128k'] : []), ...X264, '-preset', 'veryfast', '-crf', '24', '-maxrate', '5M', '-bufsize', '10M',
    '-map_metadata', '-1', '-metadata', `comment=Made with WHSTO AI${ai ? ' (trainedAlgorithmicMedia)' : ''}`, '-movflags', '+faststart', out], signal);
  const { seconds } = await probe(out, signal);
  const poster = join(dir, 'poster.jpg');
  await ffmpeg(['-ss', String(Math.min(0.8, seconds / 2)), ...file(out), '-frames:v', '1', '-q:v', '3', poster], signal);
  return { data: await readFile(out), poster: await readFile(poster), mime: 'video/mp4', ext: 'mp4', seconds, ...size };
}

/** For the simulator, which makes its own test film. */
export async function ffmpegBytes(args: string[], signal: AbortSignal): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'whsto-'));
  try {
    await ffmpeg([...args, join(dir, 'out.mp4')], signal);
    return await readFile(join(dir, 'out.mp4'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
