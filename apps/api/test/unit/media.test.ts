import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCloudflare } from '../../src/ai/providers/cloudflare.ts';
import { cropTo, enlarge, prepare } from '../../src/media/images.ts';
import { createQueue } from '../../src/media/queue.ts';
import { exportImage, markSize } from '../../src/media/watermark.ts';

const plain = (width: number, height: number, background: string | object) =>
  sharp({ create: { width, height, channels: 4, background: background as never } }).png().toBuffer();
const pixels = async (data: Buffer) => sharp(data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
/** Largest difference from a flat colour inside a box. */
async function difference(data: Buffer, box: { left: number; top: number; width: number; height: number }, rgb: number[]) {
  const { data: raw } = await pixels(await sharp(data).extract(box).png().toBuffer());
  let most = 0;
  for (let i = 0; i < raw.length; i += 4) if (raw[i + 3]! > 0) for (const c of [0, 1, 2]) most = Math.max(most, Math.abs(raw[i + c]! - rgb[c]!));
  return most;
}

describe('watermark', () => {
  const shapes: [string, number, number][] = [['square', 1024, 1024], ['tall', 720, 1280], ['wide', 1920, 1080], ['small', 160, 120], ['tiny', 40, 30], ['strip', 2000, 60]];
  for (const [name, width, height] of shapes) {
    for (const [colour, rgb] of [['#ffffff', [255, 255, 255]], ['#000000', [0, 0, 0]], ['#808080', [128, 128, 128]]] as const) {
      it(`is in the pixels of a ${name} picture on ${colour}, and only there`, async () => {
        const out = await exportImage(await plain(width, height, colour), { ai: true });
        expect([out.width, out.height, out.mime]).toEqual([width, height, 'image/jpeg']);
        const mark = markSize(width, height);
        const box = { left: Math.max(0, width - mark.width - mark.margin), top: Math.max(0, height - mark.height - mark.margin), width: mark.width, height: mark.height };
        expect(await difference(out.data, box, [...rgb])).toBeGreaterThan(width < 100 ? 40 : 60);
        expect(await difference(out.data, { left: 0, top: 0, width: Math.floor(width / (width < 100 ? 4 : 2)), height }, [...rgb])).toBeLessThan(12);
      });
    }
  }
  it('keeps transparency and marks clear areas too', async () => {
    const out = await exportImage(await plain(600, 600, { r: 0, g: 0, b: 0, alpha: 0 }), { ai: true });
    expect(out.mime).toBe('image/png');
    const { data, info } = await pixels(out.data);
    expect(data[3]).toBe(0);
    let seen = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 100) seen++;
    expect(seen).toBeGreaterThan((info.width * info.height) / 500);
  });
  it('says what made the file, and removes where the photo was taken', async () => {
    const photo = await sharp(await plain(300, 200, '#abcdef')).jpeg().withExif({ IFD3: { GPSLatitude: '36/1 45/1 0/1' } }).toBuffer();
    expect((await sharp(photo).metadata()).exif).toBeDefined();
    const made = await sharp((await exportImage(photo, { ai: true })).data).metadata();
    expect(made.exif).toBeUndefined();
    expect(made.xmp?.toString()).toContain('trainedAlgorithmicMedia');
    expect((await sharp((await exportImage(photo, { ai: false })).data).metadata()).xmp?.toString()).not.toContain('trainedAlgorithmicMedia');
  });
});

describe('picture tools', () => {
  it('crops to a shape, shrinks and enlarges within limits', async () => {
    const size = async (data: Buffer) => { const m = await sharp(data).metadata(); return [m.width, m.height]; };
    expect(await size(await cropTo(await plain(1024, 1024, '#fff'), { width: 1344, height: 768 }))).toEqual([1024, 585]);
    expect(await size((await prepare(await plain(3000, 1500, '#fff'), 1024)).data)).toEqual([1024, 512]);
    expect(await size(await enlarge(await plain(300, 200, '#fff')))).toEqual([600, 400]);
    expect(await size(await enlarge(await plain(3000, 1000, '#fff')))).toEqual([4096, 1365]);
  });
  it('runs a limited number of jobs at once and survives failures', async () => {
    const queue = createQueue(2);
    let now = 0;
    let most = 0;
    const jobs = Array.from({ length: 7 }, (_, i) => queue(async () => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 5));
      now--;
      if (i === 1) throw new Error('one fails');
      return i;
    }));
    const done = await Promise.allSettled(jobs);
    expect(done.filter((d) => d.status === 'fulfilled')).toHaveLength(6);
    expect(most).toBe(2);
  });
});

describe('Cloudflare adapter (recorded shapes, not the real service)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const call = { prompt: 'a red boat', images: [] as Buffer[], width: 1024, height: 1024, transparent: false };
  const usage = { input: 0, output: 0, cached: 0 };
  const answer = (status: number, body: object) => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal('fetch', fetcher);
    return fetcher;
  };
  it('sends JSON to the older model and a form with small pictures to FLUX.2', async () => {
    const fetcher = answer(200, { success: true, result: { image: Buffer.from('picture').toString('base64') } });
    const adapter = createCloudflare('token', 'account');
    expect((await adapter.image!('@cf/black-forest-labs/flux-1-schnell', call, usage, AbortSignal.timeout(1000))).toString()).toBe('picture');
    expect(fetcher.mock.calls[0]![0]).toBe('https://api.cloudflare.com/client/v4/accounts/account/ai/run/@cf/black-forest-labs/flux-1-schnell');
    expect(JSON.parse(fetcher.mock.calls[0]![1].body as string).prompt).toBe('a red boat');
    await adapter.image!('@cf/black-forest-labs/flux-2-klein-4b', { ...call, images: [await plain(1024, 700, '#f00')] }, usage, AbortSignal.timeout(1000));
    const form = fetcher.mock.calls[1]![1].body as FormData;
    const sent = await sharp(Buffer.from(await (form.get('input_image_0') as Blob).arrayBuffer())).metadata();
    expect(sent.width).toBe(511);
  });
  it('gives up on a silent service, and at once when the work is stopped', async () => {
    vi.stubGlobal('fetch', (_url: string, { signal }: RequestInit) => new Promise((_, no) => {
      if (signal!.aborted) no(signal!.reason);
      signal!.addEventListener('abort', () => no(signal!.reason));
    }));
    const limit = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(AbortSignal.abort(new Error('too slow')));
    await expect(createCloudflare('t', 'a').image!('flux-2', call, usage, new AbortController().signal)).rejects.toThrow('too slow');
    expect(limit).toHaveBeenCalledWith(60_000);
    limit.mockRestore();
    await expect(createCloudflare('t', 'a').image!('flux-2', call, usage, AbortSignal.abort(new Error('stopped')))).rejects.toThrow('stopped');
  });
  it('tells a refusal from a failure', async () => {
    const run = () => createCloudflare('t', 'a').image!('flux-2', call, usage, AbortSignal.timeout(1000));
    answer(400, { success: false, errors: [{ code: 3030, message: 'Input prompt contains NSFW content.' }] });
    await expect(run()).rejects.toMatchObject({ code: 'ai_refused' });
    answer(429, { success: false, errors: [{ code: 4006, message: 'daily free allocation used' }] });
    await expect(run()).rejects.toMatchObject({ code: 'ai_quota' });
    answer(429, { success: false, errors: [{ code: 3036, message: 'Account limited' }] });
    await expect(run()).rejects.toMatchObject({ code: 'ai_quota' });
    answer(429, { success: false, errors: [{ code: 3040, message: 'Capacity temporarily exceeded' }] });
    await expect(run()).rejects.toMatchObject({ code: 'ai_failed' });
  });
});
