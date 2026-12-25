import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpeg, file, hasFfmpeg, probe } from './video.ts';

const MP3 = ['-vn', '-ar', '44100', '-c:a', 'libmp3lame'];
/** Steady loudness, so parts from different places sound alike. */
const LEVEL = 'loudnorm=I=-16:TP=-1.5:LRA=11';
export const MAX_SOUND_SECONDS = 30 * 60;

export interface ExportedSound { data: Buffer; mime: 'audio/mpeg'; ext: 'mp3'; seconds: number }
async function save(name: string, dir: string, signal: AbortSignal): Promise<ExportedSound> {
  const { seconds } = await probe(name, signal);
  return { data: await readFile(join(dir, 'out.mp3')), mime: 'audio/mpeg', ext: 'mp3', seconds };
}
async function put(data: Buffer, name: string, dir: string) {
  const path = join(dir, name);
  await writeFile(path, data);
  return path;
}
async function filter(data: Buffer, chain: string, dir: string, signal: AbortSignal, before: string[] = []) {
  const out = join(dir, 'out.mp3');
  await ffmpeg([...before, ...file(await put(data, 'in', dir)), '-map', '0:a:0', '-af', chain, ...MP3, '-b:a', '160k', '-map_metadata', '-1', '-metadata', 'comment=Made with WHSTO AI', out], signal);
  return save(out, dir, signal);
}

/** Anything with sound in it, as one kind of file. */
export const toMp3 = (data: Buffer, dir: string, signal: AbortSignal) => filter(data, `atrim=end=${MAX_SOUND_SECONDS}`, dir, signal);
/** Takes out rumble, hiss and uneven loudness. */
export const clean = (data: Buffer, dir: string, signal: AbortSignal) => filter(data, `highpass=f=80,afftdn=nr=18:nf=-35:tn=1,lowpass=f=14000,${LEVEL}`, dir, signal);
export const trim = (data: Buffer, start: number, end: number, dir: string, signal: AbortSignal) => {
  const fade = Math.min(0.3, (end - start) / 4);
  return filter(data, `atrim=${start}:${end},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,areverse,afade=t=in:d=${fade},areverse`, dir, signal);
};
export async function joinSounds(parts: AsyncIterable<Buffer>, dir: string, signal: AbortSignal): Promise<ExportedSound> {
  const inputs: string[] = [];
  const chains: string[] = [];
  for await (const part of parts) {
    const i = chains.length;
    inputs.push(...file(await put(part, `${i}.mp3`, dir)));
    chains.push(`[${i}:a:0]${LEVEL},aresample=44100,aformat=channel_layouts=stereo[a${i}]`);
  }
  const out = join(dir, 'out.mp3');
  await ffmpeg([...inputs, '-filter_complex', `${chains.join(';')};${chains.map((_, i) => `[a${i}]`).join('')}concat=n=${chains.length}:v=0:a=1[o]`,
    '-map', '[o]', ...MP3, '-b:a', '160k', '-metadata', 'comment=Made with WHSTO AI', out], signal);
  return save(out, dir, signal);
}
/** How long a recording is. Zero when that cannot be told, which must not stop anything. */
export async function soundSeconds(data: Buffer, signal: AbortSignal): Promise<number> {
  if (!hasFfmpeg()) return 0;
  const dir = await mkdtemp(join(tmpdir(), 'whsto-'));
  try {
    return (await probe(await put(data, 'in', dir), signal)).seconds || 0;
  } catch {
    return 0;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
/** Small enough for speech recognition: one channel, 16 kHz. Null when there is no sound. */
export async function forListening(data: Buffer, dir: string, signal: AbortSignal): Promise<Buffer | null> {
  const path = await put(data, 'in', dir);
  if (!(await probe(path, signal)).sound) return null;
  const out = join(dir, 'speech.mp3');
  await ffmpeg([...file(path), '-map', '0:a:0', '-t', String(MAX_SOUND_SECONDS), '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '48k', out], signal);
  return readFile(out);
}

/** Changes how high and how fast a voice is, each without the other. Gives the voice back as it was if that fails. */
export async function inVoice(audio: { data: Buffer; mime: string }, { pitch, speed }: { pitch: number; speed: number }, signal: AbortSignal, onError: (e: unknown) => void) {
  if (pitch === 1 && speed === 1) return audio;
  // Between a half and four times, which stays inside what one `atempo` accepts.
  const tempo = (speed / pitch).toFixed(3);
  const dir = await mkdtemp(join(tmpdir(), 'whsto-'));
  try {
    const out = join(dir, 'out.mp3');
    await ffmpeg([...file(await put(audio.data, 'in', dir)), '-map', '0:a:0', '-af', `aresample=24000,asetrate=${Math.round(24000 * pitch)},aresample=24000,atempo=${tempo}`, ...MP3, '-ar', '24000', '-b:a', '64k', out], signal);
    return { data: await readFile(out), mime: 'audio/mpeg' };
  } catch (error) {
    signal.throwIfAborted();
    onError(error);
    return audio;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export interface Line { start: number; end: number; text: string }
const stamp = (seconds: number) => {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(ms / 3_600_000))}:${two(Math.floor(ms / 60_000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`;
};
/** A subtitle file that every player and editor reads. */
export const toSrt = (lines: Line[]) => lines.map((l, i) => `${i + 1}\n${stamp(l.start)} --> ${stamp(Math.max(l.end, l.start + 0.3))}\n${l.text.trim().replace(/\s*\n\s*/g, ' ')}\n`).join('\n');

/** Raw samples as a file players understand. */
export function wav(samples: Buffer, rate: number): Buffer {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + samples.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(samples.length, 40);
  return Buffer.concat([head, samples]);
}
