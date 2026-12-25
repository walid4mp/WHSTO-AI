import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { createGeminiVoice } from '../../src/ai/providers/gemini-voice.ts';
import { createOpenAi } from '../../src/ai/providers/openai.ts';
import { inVoice, toSrt, wav } from '../../src/media/audio.ts';

let server: Server | undefined;
afterEach(() => server?.close());
let body = '';
async function answering(status: number, answer: unknown) {
  body = '';
  server = createServer((req, res) => {
    req.on('data', (d) => { body += d; });
    req.on('end', () => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(answer)));
  });
  await new Promise<void>((r) => server!.listen(0, r));
  return `http://localhost:${(server.address() as AddressInfo).port}`;
}
const signal = new AbortController().signal;
const usage = () => ({ input: 0, output: 0, cached: 0 });

it('turns Gemini\'s raw samples into a playable file, with a ready-made voice', async () => {
  const samples = Buffer.alloc(4800);
  const base = await answering(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: samples.toString('base64') } }] } }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 50 } });
  const used = usage();
  const { data, mime } = await createGeminiVoice('k', base)('tts', 'مرحباً', 'deep', used, signal);
  expect(mime).toBe('audio/wav');
  expect(data.subarray(0, 4).toString()).toBe('RIFF');
  expect(data.readUInt32LE(24)).toBe(24000);
  expect(data.length).toBe(4844);
  expect(used).toMatchObject({ input: 5, output: 50 });
  expect(JSON.parse(body).generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Charon');
});
it('tells a refused reading from a failed one', async () => {
  await expect(createGeminiVoice('k', await answering(200, { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }))('tts', 'x', 'warm', usage(), signal)).rejects.toMatchObject({ code: 'ai_refused' });
  server!.close();
  await expect(createGeminiVoice('k', await answering(429, { error: { message: 'quota' } }))('tts', 'x', 'warm', usage(), signal)).rejects.toMatchObject({ code: 'ai_failed' });
});
it('asks Whisper for times, and only Whisper', async () => {
  const adapter = createOpenAi('k', { id: 'groq', retries: 0, baseURL: await answering(200, { text: 'a b', segments: [{ start: 0, end: 1, text: ' a' }, { start: 1, end: 2, text: ' b' }] }) });
  expect(adapter.timed!('whisper-large-v3-turbo')).toBe(true);
  expect(adapter.timed!('gpt-4o-mini-transcribe')).toBe(false);
  expect(await adapter.transcribeTimed!('whisper-large-v3-turbo', { data: Buffer.from('x'), name: 'a.mp3', mime: 'audio/mpeg' }, signal)).toEqual([{ start: 0, end: 1, text: ' a' }, { start: 1, end: 2, text: ' b' }]);
  expect(body).toContain('verbose_json');
});
it('writes subtitle times past an hour, and never a line of no length', () => {
  expect(toSrt([{ start: 3661.5, end: 3661.5, text: ' two\nlines ' }])).toBe('1\n01:01:01,500 --> 01:01:01,800\ntwo lines\n');
});
it('changes how high and how fast a voice is, each without the other', async () => {
  const samples = Buffer.alloc(24000 * 2 * 2);
  for (let i = 0; i < samples.length / 2; i++) samples.writeInt16LE(Math.round(Math.sin((i / 24000) * 400 * 2 * Math.PI) * 9000), i * 2);
  const audio = { data: wav(samples, 24000), mime: 'audio/wav' };
  const fail = (e: unknown) => { throw e; };
  const measure = async (pitch: number, speed: number) => {
    const { data } = await inVoice(audio, { pitch, speed }, signal, fail);
    const raw = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', '-', '-f', 's16le', '-ar', '24000', '-ac', '1', '-'], { input: data }).stdout;
    let crossings = 0;
    for (let i = 24000; i < 36000; i++) if (raw.readInt16LE(i * 2 - 2) < 0 !== raw.readInt16LE(i * 2) < 0) crossings++;
    return { seconds: raw.length / 48000, hertz: crossings };
  };
  const high = await measure(1.5, 1);
  expect(high.seconds).toBeCloseTo(2, 0);
  expect(Math.abs(high.hertz - 600)).toBeLessThan(25);
  const slow = await measure(1, .5);
  expect(slow.seconds).toBeGreaterThan(3.8);
  expect(Math.abs(slow.hertz - 400)).toBeLessThan(25);
  expect(await inVoice(audio, { pitch: 1, speed: 1 }, signal, fail)).toBe(audio);
  let told = false;
  expect(await inVoice({ data: Buffer.from('x'), mime: 'audio/wav' }, { pitch: 2, speed: 1 }, signal, () => { told = true; })).toMatchObject({ mime: 'audio/wav' });
  expect(told).toBe(true);
});
