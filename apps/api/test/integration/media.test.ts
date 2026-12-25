import type { FastifyInstance } from 'fastify';
import sharp, { type Sharp } from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Media } from '@whsto/core';
import { admin, createUser, startApi, type TestUser } from './setup.ts';

let app: FastifyInstance;
let url: string;
let user: TestUser;
beforeAll(async () => { ({ app, url } = await startApi()); user = await createUser(url); });
afterAll(() => app.close());

const make = (who: TestUser, body: object) => who.json('POST', '/v1/media/images', body);
async function finished(who: TestUser, id: string): Promise<Media> {
  for (let i = 0; i < 100; i++) {
    const { body } = await who.json('GET', `/v1/media/${id}`);
    if (body.status !== 'running') return body;
    await new Promise((r) => setTimeout(r, 60));
  }
  throw new Error('still running');
}
const used = async (who: TestUser) => (await who.json('GET', '/v1/usage')).body.rows.find((r: { kind: string }) => r.kind === 'create').day.used;
const fetchImage = async (link: string) => sharp(Buffer.from(await (await fetch(link)).arrayBuffer()));
let first: Media;

describe('image studio (simulated model)', () => {
  it('makes a picture in the chosen shape and gives out only the marked copy', async () => {
    const { status, body } = await make(user, { tool: 'generate', prompt: 'قارب أحمر', ratio: '16:9', style: 'photo' });
    expect(status).toBe(202);
    expect(body).toMatchObject({ status: 'running', url: null });
    first = await finished(user, body.id);
    expect(first).toMatchObject({ status: 'ready', provider: 'mock', mime: 'image/jpeg', width: 1344, height: 768 });
    expect(JSON.stringify(first)).not.toMatch(/original|path/);

    const { data: row } = await admin.from('media').select('original_path, path').eq('id', first.id).single();
    const { data: original } = await admin.storage.from('originals').download(row!.original_path);
    const corner = { left: 1344 - 220, top: 768 - 60, width: 200, height: 45 };
    const spread = async (s: Sharp) => Math.max(...(await sharp(await s.extract(corner).png().toBuffer()).stats()).channels.map((c) => c.stdev));
    expect(await spread(sharp(Buffer.from(await original!.arrayBuffer())))).toBeLessThan(1);
    expect(await spread(await fetchImage(first.url!))).toBeGreaterThan(15);
  });

  it('keeps originals and other people\'s media out of reach', async () => {
    const other = await createUser(url);
    expect((await other.json('GET', `/v1/media/${first.id}`)).status).toBe(404);
    expect((await other.json('GET', `/v1/media/${first.id}/link?purpose=share`)).status).toBe(404);
    expect((await other.json('DELETE', `/v1/media/${first.id}`)).status).toBe(404);
    expect((await make(other, { tool: 'variation', source: { from: 'media', id: first.id } })).status).toBe(404);
    expect((await other.db.from('media').select('id')).data).toEqual([]);
    expect((await user.db.from('media').select('id')).data).toHaveLength(1);
    expect((await user.db.from('media').select('original_path')).error?.code).toBe('42501');
    expect((await user.db.from('media').insert({ user_id: user.id, kind: 'image', tool: 'x' })).error).not.toBeNull();
    for (const [bucket, path] of [['originals', `${user.id}/${first.id}`], ['media', `${user.id}/${first.id}.jpg`]] as const) {
      expect((await user.db.storage.from(bucket).download(path)).error).not.toBeNull();
      expect((await user.db.storage.from(bucket).createSignedUrl(path, 60)).error).not.toBeNull();
    }
  });

  it('changes, varies, cuts out and enlarges', async () => {
    const source = { from: 'media', id: first.id };
    const [edit, variation, background] = await Promise.all([
      make(user, { tool: 'edit', prompt: 'make it violet', source }), make(user, { tool: 'variation', source }), make(user, { tool: 'background', source }),
    ]);
    for (const r of [edit, variation, background]) {
      const done = await finished(user, r.body.id);
      expect(done).toMatchObject({ status: 'ready', parent_id: first.id });
      expect(Math.abs(done.width! / done.height! - 1344 / 768)).toBeLessThan(0.02);
    }
    const before = await used(user);
    const large = await finished(user, (await make(user, { tool: 'enlarge', source })).body.id);
    expect(large).toMatchObject({ status: 'ready', width: 2688, height: 1536, provider: null });
    expect(await used(user)).toBe(before);
    const photo = await sharp({ create: { width: 320, height: 200, channels: 3, background: '#38a' } }).jpeg().toBuffer();
    const file = await user.upload('photo.jpg', new Uint8Array(photo));
    expect(await finished(user, (await make(user, { tool: 'edit', prompt: 'warmer', source: { from: 'file', id: file.body.id } })).body.id)).toMatchObject({ status: 'ready', parent_id: null });
  });

  it('gives back the allowance after a failure or a refusal, and says which it was', async () => {
    const before = await used(user);
    const refused = await finished(user, (await make(user, { tool: 'generate', prompt: 'simulate-refusal' })).body.id);
    expect(refused).toMatchObject({ status: 'failed', error_code: 'ai_refused', url: null });
    const failed = await finished(user, (await make(user, { tool: 'generate', prompt: 'simulate-fail' })).body.id);
    expect(failed.error_code).toBe('ai_failed');
    expect(await used(user)).toBe(before);
    expect((await user.json('GET', `/v1/media/${failed.id}/link?purpose=download`)).body.error.code).toBe('media_not_ready');
  });

  it('checks requests, waiting work and the daily limit', async () => {
    for (const body of [{ tool: 'generate' }, { tool: 'edit', prompt: 'x' }, { tool: 'generate', prompt: 'x', source: { from: 'media', id: first.id } }, { tool: 'generate', prompt: 'x', watermark: false }]) {
      expect((await make(user, body)).status).toBe(400);
    }
    const dot = await user.upload('dot.png', new Uint8Array(await sharp({ create: { width: 20, height: 20, channels: 3, background: '#000' } }).png().toBuffer()));
    expect((await make(user, { tool: 'enlarge', source: { from: 'file', id: dot.body.id } })).body.error.code).toBe('image_small');
    const busy = await createUser(url);
    const started = [];
    for (let i = 0; i < 3; i++) started.push((await make(busy, { tool: 'generate', prompt: 'slow' })).body.id);
    expect((await make(busy, { tool: 'generate', prompt: 'one more' })).body.error.code).toBe('media_busy');
    // Deleting one while it runs leaves no file behind.
    expect((await busy.json('DELETE', `/v1/media/${started[0]}`)).status).toBe(204);
    await finished(busy, started[2]);
    const { data: left } = await admin.storage.from('media').list(busy.id);
    expect(left!.map((f) => f.name).sort()).toEqual([`${started[1]}.jpg`, `${started[2]}.jpg`].sort());
    await admin.from('user_usage_limits').insert({ user_id: busy.id, kind: 'create', daily: 3, monthly: 3 });
    expect((await make(busy, { tool: 'generate', prompt: 'over' })).body.error).toMatchObject({ code: 'usage_limit', details: { kind: 'create' } });
    await admin.from('media').update({ status: 'running', created_at: '2026-01-01T00:00:00Z' }).eq('id', started[1]);
    await busy.json('GET', '/v1/media?kind=image');
    expect((await busy.json('GET', `/v1/media/${started[1]}`)).body).toMatchObject({ status: 'failed', error_code: 'interrupted' });
  }, 30_000);

  it('lists, saves under a name, deletes, and is part of export and account deletion', async () => {
    const list = await user.json('GET', '/v1/media?kind=image');
    expect(list.body.items.length).toBeGreaterThan(5);
    expect((await user.json('GET', '/v1/media?kind=image')).body.items.at(-1).url).toBe(list.body.items.at(-1).url);
    const { body: link } = await user.json('GET', `/v1/media/${first.id}/link?purpose=download`);
    expect((await fetch(link.url)).headers.get('content-disposition')).toContain(`whsto-ai-${first.id.slice(0, 8)}.jpg`);
    const exported = (await user.json('GET', '/v1/me/export')).body;
    expect(exported.media.length).toBeGreaterThan(5);
    expect(JSON.stringify(exported.media)).not.toContain('original_path');
    expect((await user.json('DELETE', `/v1/media/${first.id}`)).status).toBe(204);
    expect((await admin.storage.from('originals').list(user.id)).data!.some((f) => f.name === first.id)).toBe(false);
    expect((await user.json('DELETE', '/v1/me', { password: 'correct-horse-1' })).status).toBe(204);
    for (const bucket of ['media', 'originals']) expect((await admin.storage.from(bucket).list(user.id)).data).toEqual([]);
  });

  it('will not switch on a paid model without a price', async () => {
    const { data } = await admin.from('ai_model_catalog').select('id').eq('model', 'gpt-image-2.6-flare').single();
    const { error } = await admin.from('ai_model_catalog').update({ enabled: true, approved_at: new Date().toISOString() }).eq('id', data!.id);
    expect(error?.code).toBe('23514');
  });
});
