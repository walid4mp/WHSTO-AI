import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Media } from '@whsto/core';
import { createMock } from '../../src/ai/providers/mock.ts';
import { admin, createUser, PASSWORD, r2, startApi } from './setup.ts';

const bucket = `r2-${randomUUID().slice(0, 8)}`;
let before: { app: FastifyInstance; url: string };
let after: { app: FastifyInstance; url: string };
beforeAll(async () => {
  expect((await admin.storage.createBucket(bucket, { public: false })).error).toBeNull();
  [before, after] = await Promise.all([startApi(createMock()), startApi(createMock(), { env: r2(bucket) })]);
});
afterAll(async () => {
  await Promise.all([before.app.close(), after.app.close()]);
  await admin.storage.emptyBucket(bucket);
  await admin.storage.deleteBucket(bucket);
});
const inside = async (folder: string) => (await admin.storage.from(bucket).list(folder)).data!.map((f) => f.name);

describe('files in an S3 bucket, as R2 is', () => {
  it('keeps new files there, reads older ones from where they are, and clears both with the account', async () => {
    const u = await createUser(before.url);
    const there = (path: string) => `${after.url}${path}`;
    const call = async (method: string, path: string, body?: object) => {
      const r = await fetch(there(path), { method, headers: { authorization: `Bearer ${u.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null };
    };
    const old = (await u.upload('old.txt', 'kept before')).body as { id: string };

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(await sharp({ create: { width: 300, height: 200, channels: 3, background: '#7c6cf2' } }).png().toBuffer())]), 'صورة جديدة.png');
    const added = await fetch(there('/v1/files'), { method: 'POST', headers: { authorization: `Bearer ${u.token}` }, body: form });
    const file = await added.json() as { id: string };
    expect(added.status).toBe(201);
    expect(await inside(`attachments/${u.id}`)).toHaveLength(1);

    // Both open through links, and the older one keeps its name.
    for (const [id, type] of [[old.id, 'text/plain'], [file.id, 'image/png']] as const) {
      const opened = await fetch((await call('GET', `/v1/files/${id}/url`)).body.url);
      expect(opened.status).toBe(200);
      expect(opened.headers.get('content-type')).toContain(type);
    }

    // A creation from a file in the bucket: the original and the marked copy are saved there, and only the copy has a link.
    const started = (await call('POST', '/v1/media/images', { tool: 'enlarge', source: { from: 'file', id: file.id } })).body as Media;
    let made = started;
    for (let i = 0; i < 60 && made.status === 'running'; i++) {
      await new Promise((r) => setTimeout(r, 250));
      made = (await call('GET', `/v1/media/${started.id}`)).body;
    }
    expect(made).toMatchObject({ status: 'ready' });
    expect(made.url).toContain(`/${bucket}/media/${u.id}/`);
    expect((await fetch(made.url!)).status).toBe(200);
    expect(await inside(`originals/${u.id}`)).toEqual([made.id]);
    const saved = await fetch((await call('GET', `/v1/media/${made.id}/link?purpose=download`)).body.url);
    expect(saved.headers.get('content-disposition')).toContain('whsto-ai-');
    // A link for one file opens nothing else, and a changed one opens nothing.
    expect((await fetch(made.url!.replace('/media/', '/originals/').replace(/\.\w+\?/, '?'))).ok).toBe(false);

    expect((await call('DELETE', `/v1/media/${made.id}`)).status).toBe(204);
    expect(await inside(`originals/${u.id}`)).toEqual([]);
    expect(await inside(`media/${u.id}`)).toEqual([]);
    expect((await call('DELETE', '/v1/me', { password: PASSWORD })).status).toBe(204);
    expect(await inside(`attachments/${u.id}`)).toEqual([]);
    expect((await admin.storage.from('attachments').list(u.id)).data).toEqual([]);
  });
});
