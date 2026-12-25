import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import sharp, { type Sharp } from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Media } from '@whsto/core';
import { admin, createUser, pick, startApi, type TestUser } from './setup.ts';

let app: FastifyInstance;
let url: string;
let user: TestUser;
beforeAll(async () => { ({ app, url } = await startApi()); user = await createUser(url); });
afterAll(() => app.close());

const make = (who: TestUser, body: object) => who.json('POST', '/v1/media/images', body);
async function finished(who: TestUser, id: string, tries = 100): Promise<Media> {
  for (let i = 0; i < tries; i++) {
    const { body } = await who.json('GET', `/v1/media/${id}`);
    if (body.status !== 'running') return body;
    await new Promise((r) => setTimeout(r, tries > 100 ? 150 : 60));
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
    expect((await finished(user, (await make(user, { tool: 'generate', prompt: 'simulate-quota' })).body.id)).error_code).toBe('ai_quota');
    expect(await used(user)).toBe(before);
    expect((await user.json('GET', `/v1/media/${failed.id}/link?purpose=download`)).body.error.code).toBe('media_not_ready');
  });

  it('makes a picture asked for in a chat, once, and keeps it with the answer', async () => {
    const who = await createUser(url);
    const events = await who.chat('Draw a red boat');
    const start = pick(events, 'start')[0]!;
    const made = pick(events, 'creation');
    expect(made).toHaveLength(1);
    expect(pick(events, 'done')[0]!.status).toBe('complete');
    const picture = made[0]!.creation;
    expect(await finished(who, picture.id)).toMatchObject({ status: 'ready', kind: 'image', width: 1344, height: 768, options: { message_id: start.assistant_id } });
    expect(await used(who)).toBe(1);
    const thread = `/v1/conversations/${start.conversation.id}/messages`;
    const answer = async () => (await who.json('GET', thread)).body.items.find((m: { id: string }) => m.id === start.assistant_id);
    expect((await answer()).creations).toEqual([{ ...picture, status: 'ready' }]);
    // The next message tells the model what it made.
    const next = await who.chat('and what did I ask for?', { conversation_id: start.conversation.id });
    expect(pick(next, 'creation')).toHaveLength(0);
    expect(pick(next, 'delta').map((d) => d.text).join('')).toMatch(/picture "Draw a red boat" was shown/);
    // Nobody else sees it, and deleting it leaves the answer.
    const other = await createUser(url);
    expect((await other.json('GET', `/v1/media/${picture.id}`)).status).toBe(404);
    expect((await who.json('DELETE', `/v1/media/${picture.id}`)).status).toBe(204);
    expect((await answer()).creations).toEqual([]);
  });

  it('makes none in a chat over the limit, by voice, or while pictures are switched off', async () => {
    const who = await createUser(url);
    expect(pick(await who.chat('Draw a boat', { voice: true }), 'creation')).toHaveLength(0);
    await admin.from('user_usage_limits').insert({ user_id: who.id, kind: 'create', daily: 0, monthly: 0 });
    const events = await who.chat('Draw a boat');
    expect(pick(events, 'creation')).toHaveLength(0);
    expect(pick(events, 'done')[0]!.status).toBe('complete');
    await admin.from('user_usage_limits').delete().eq('user_id', who.id);
    const { data: before } = await admin.from('app_settings').select('value').eq('key', 'features').maybeSingle();
    await admin.from('app_settings').upsert({ key: 'features', value: { ...before?.value, images: false } });
    app.services.settings.forget();
    try {
      expect(pick(await who.chat('Draw a boat'), 'creation')).toHaveLength(0);
    } finally {
      if (before) await admin.from('app_settings').upsert({ key: 'features', value: before.value });
      else await admin.from('app_settings').delete().eq('key', 'features');
      app.services.settings.forget();
    }
    expect((await who.json('GET', '/v1/media?kind=image')).body.items).toEqual([]);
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

  it('makes videos: montage, advert, character, film and a living picture, each marked in its frames', async () => {
    const maker = await createUser(url);
    const video = (body: object) => maker.json('POST', '/v1/media/videos', body);
    const picture = (await finished(maker, (await make(maker, { tool: 'generate', prompt: 'sea', ratio: '9:16' })).body.id)).id;
    const photo = await maker.upload('p.png', new Uint8Array(await sharp({ create: { width: 640, height: 360, channels: 3, background: '#38a' } }).png().toBuffer()));
    const scene = await finished(maker, (await video({ tool: 'character', move: 'dance', prompt: 'عيد سعيد', seconds: 2, ratio: '1:1' })).body.id, 400);
    expect(scene).toMatchObject({ status: 'ready', kind: 'video', mime: 'video/mp4', width: 720, height: 720, provider: null });
    expect(Number(scene.seconds)).toBeCloseTo(2, 0);
    expect((await sharp(Buffer.from(await (await fetch(scene.poster!)).arrayBuffer())).metadata()).width).toBe(720);

    const [joined, advert, film] = await Promise.all([
      video({ tool: 'montage', title: 'Trip', seconds: 2, ratio: '16:9', clips: [{ from: 'media', id: picture, text: 'one' }, { from: 'file', id: photo.body.id }, { from: 'media', id: scene.id }] }),
      video({ tool: 'advert', prompt: 'A small bakery', seconds: 2, clips: [{ from: 'media', id: picture, text: 'Mine stays' }, { from: 'media', id: picture }] }),
      video({ tool: 'film', prompt: 'A boat', seconds: 2, ratio: '1:1' }),
    ]);
    const trip = await finished(maker, joined.body.id, 400);
    expect(trip).toMatchObject({ status: 'ready', width: 1280, height: 720 });
    expect(Number(trip.seconds)).toBeCloseTo(2 + 2 + 2 - 0.8, 0);
    const ad = await finished(maker, advert.body.id, 400);
    expect(ad).toMatchObject({ status: 'ready', width: 720, height: 1280, options: { title: 'Simulated headline', call: 'Simulated call', clips: [{ text: 'Mine stays' }, { text: 'Second simulated line' }] } });
    expect(await finished(maker, film.body.id, 400)).toMatchObject({ status: 'ready', width: 720, height: 720, provider: 'mock' });
    expect(await finished(maker, (await video({ tool: 'animate', seconds: 2, clips: [{ from: 'media', id: picture }] })).body.id, 400)).toMatchObject({ status: 'ready', parent_id: picture });
    const before = await used(maker);
    expect(await finished(maker, (await video({ tool: 'film', prompt: 'simulate-refusal' })).body.id, 400)).toMatchObject({ status: 'failed', error_code: 'ai_refused' });
    expect(await used(maker)).toBe(before);

    // The scene's lower corner is plain in the private original and carries the mark in the copy.
    const { data: row } = await admin.from('media').select('original_path, path').eq('id', scene.id).single();
    const frame = async (bucket: string, path: string) => {
      const dir = await mkdtemp(join(tmpdir(), 'frame-'));
      await writeFile(join(dir, 'v.mp4'), Buffer.from(await (await admin.storage.from(bucket).download(path)).data!.arrayBuffer()));
      execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', '1.5', '-i', join(dir, 'v.mp4'), '-frames:v', '1', join(dir, 'f.png')]);
      return Math.max(...(await sharp(await sharp(join(dir, 'f.png')).extract({ left: 530, top: 665, width: 170, height: 35 }).png().toBuffer()).stats()).channels.map((c) => c.stdev));
    };
    expect(await frame('originals', row!.original_path)).toBeLessThan(6);
    expect(await frame('media', row!.path)).toBeGreaterThan(20);

    expect((await user.json('POST', '/v1/media/videos', { tool: 'montage', clips: [{ from: 'media', id: picture }] })).status).toBe(404);
    for (const body of [{ tool: 'montage' }, { tool: 'character', move: 'fly-away' }, { tool: 'character' }, { tool: 'film' }, { tool: 'film', prompt: 'x', clips: [{ from: 'media', id: picture }] }, { tool: 'film', prompt: 'x', watermark: false }]) {
      expect((await video(body)).status).toBe(400);
    }
    expect((await maker.json('DELETE', `/v1/media/${scene.id}`)).status).toBe(204);
    expect((await admin.storage.from('media').list(maker.id)).data!.some((f) => f.name.startsWith(scene.id))).toBe(false);
  }, 90_000);

  it('makes sound: reads aloud, adds, cuts, joins, cleans, writes subtitles, and plays under a video', async () => {
    const maker = await createUser(url);
    const audio = (body: object) => maker.json('POST', '/v1/media/audio', body);
    const told = await finished(maker, (await audio({ tool: 'narrate', prompt: 'مرحباً بكم في عالمنا الجميل اليوم', voice: 'calm' })).body.id, 200);
    expect(told).toMatchObject({ status: 'ready', kind: 'audio', mime: 'audio/mpeg', provider: 'mock', width: null });
    expect(Number(told.seconds)).toBeCloseTo(2, 0);
    const before = await used(maker);
    const form = new FormData();
    form.append('name', 'my song.wav');
    form.append('file', new Blob([new Uint8Array(await (await fetch(told.url!)).arrayBuffer())]), 'x.mp3');
    const sent = await fetch(`${url}/v1/media/audio/upload`, { method: 'POST', body: form, headers: { authorization: `Bearer ${maker.token}` } });
    expect(sent.status).toBe(202);
    const added = await finished(maker, ((await sent.json()) as Media).id, 200);
    expect(added).toMatchObject({ status: 'ready', tool: 'added', prompt: 'my song.wav' });
    const [joined, cut, cleaned] = await Promise.all([
      audio({ tool: 'join', sources: [told.id, added.id] }), audio({ tool: 'trim', sources: [told.id], start: 0.5, end: 1.5 }), audio({ tool: 'clean', sources: [added.id] }),
    ]);
    expect(Number((await finished(maker, joined.body.id, 200)).seconds)).toBeCloseTo(4, 0);
    expect(Number((await finished(maker, cut.body.id, 200)).seconds)).toBeCloseTo(1, 0);
    expect((await finished(maker, cleaned.body.id, 200)).status).toBe('ready');
    expect(await used(maker)).toBe(before);
    const lines = await finished(maker, (await audio({ tool: 'subtitles', sources: [told.id] })).body.id, 200);
    expect(lines).toMatchObject({ status: 'ready', mime: 'application/x-subrip', options: { text: 'Simulated first line\nسطر ثانٍ' } });
    expect(await (await fetch(lines.url!)).text()).toBe('1\n00:00:00,000 --> 00:00:01,200\nSimulated first line\n\n2\n00:00:01,200 --> 00:00:02,500\nسطر ثانٍ\n');
    const picture = await maker.upload('p.png', new Uint8Array(await sharp({ create: { width: 640, height: 360, channels: 3, background: '#38a' } }).png().toBuffer()));
    const clips = [{ from: 'file', id: picture.body.id }];
    const film = await finished(maker, (await maker.json('POST', '/v1/media/videos', { tool: 'montage', clips, seconds: 3, sound: told.id })).body.id, 400);
    expect(film.status).toBe('ready');
    const again = await finished(maker, (await audio({ tool: 'subtitles', sources: [film.id] })).body.id, 200);
    expect(again.status).toBe('ready');
    const silent = await finished(maker, (await maker.json('POST', '/v1/media/videos', { tool: 'montage', clips, seconds: 2 })).body.id, 400);
    expect(await finished(maker, (await audio({ tool: 'subtitles', sources: [silent.id] })).body.id, 200)).toMatchObject({ status: 'failed', error_code: 'no_sound' });

    expect((await user.json('POST', '/v1/media/audio', { tool: 'clean', sources: [told.id] })).status).toBe(404);
    expect((await audio({ tool: 'clean', sources: [lines.id] })).status).toBe(404);
    for (const body of [{ tool: 'narrate' }, { tool: 'narrate', prompt: 'x', voice: 'a real person' }, { tool: 'join', sources: [told.id] }, { tool: 'trim', sources: [told.id], start: 2, end: 1 }]) expect((await audio(body)).status).toBe(400);
    const bad = new FormData();
    bad.append('file', new Blob(['not sound at all']), 'x.mp3');
    expect((await fetch(`${url}/v1/media/audio/upload`, { method: 'POST', body: bad, headers: { authorization: `Bearer ${maker.token}` } })).status).toBe(415);
  }, 60_000);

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
