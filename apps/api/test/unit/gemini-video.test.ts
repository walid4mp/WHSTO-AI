import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { createGeminiVideo } from '../../src/ai/providers/gemini-video.ts';

let server: Server | undefined;
afterEach(() => server?.close());
interface Seen { method: string; path: string; key: unknown; body: string }

async function against(answers: (seen: Seen, n: number) => [number, unknown]) {
  const seen: Seen[] = [];
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      seen.push({ method: req.method!, path: req.url!, key: req.headers['x-goog-api-key'], body });
      const [status, answer] = answers(seen.at(-1)!, seen.length);
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
    });
  });
  await new Promise<void>((r) => server!.listen(0, r));
  return { seen, make: createGeminiVideo('key-1', `http://localhost:${(server.address() as AddressInfo).port}`, 5) };
}
const call = { prompt: 'A boat', image: null, ratio: '9:16' as const, seconds: 6 };
const usage = () => ({ input: 0, output: 0, cached: 0 });

it('starts a film, waits for it, counts its cost and leaves nothing behind', async () => {
  const film = Buffer.from('film');
  const { seen, make } = await against(({ method }, n) => (method === 'POST' || n < 3 ? [200, { id: 'i1', status: 'in_progress' }]
    : [200, { id: 'i1', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'video', data: film.toString('base64') }] }], usage: { total_input_tokens: 9, total_output_tokens: 34000 } }]));
  const used = usage();
  expect(await make('omni', { ...call, image: Buffer.from('png') }, used, new AbortController().signal)).toEqual(film);
  expect(used).toMatchObject({ input: 9, output: 34000 });
  expect(seen.map((s) => s.method)).toEqual(['POST', 'GET', 'GET', 'DELETE']);
  expect(seen.every((s) => s.key === 'key-1')).toBe(true);
  expect(JSON.parse(seen[0]!.body)).toMatchObject({
    model: 'omni', background: true, input: [{ type: 'image', mime_type: 'image/png' }, { type: 'text', text: 'A boat' }],
    response_format: { type: 'video', aspect_ratio: '9:16', duration: '6s', resolution: '720p' },
  });
});
it('tells a refusal from a failure, and never sends the key elsewhere', async () => {
  const refused = await against(() => [400, { error: { message: 'Blocked by safety policy' } }]);
  await expect(refused.make('omni', call, usage(), new AbortController().signal)).rejects.toMatchObject({ code: 'ai_refused' });
  server!.close();
  const elsewhere = await against(() => [200, { id: 'i', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'video', uri: 'https://example.com/film.mp4' }] }] }]);
  await expect(elsewhere.make('omni', call, usage(), new AbortController().signal)).rejects.toMatchObject({ code: 'ai_failed' });
});
