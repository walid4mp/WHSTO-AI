import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MAX_IMAGE_BYTES, type Attachment } from '@whsto/core';
import { aiRateLimit, callContext, consume, needRoom, release } from '../context.ts';
import { ok } from '../db.ts';
import { AppError } from '../errors.ts';
import { detectFile, safeName } from '../files/detect.ts';
import { extractDocument, type Extraction } from '../files/extract.ts';
import { page } from '../paging.ts';
import { extractBody, extractTasks } from './conversations.ts';
import { FILE_COLUMNS } from './history.ts';

const params = z.object({ id: z.uuid() });

export async function fileRoutes(app: FastifyInstance) {
  const { admin } = app.services;
  const bucket = () => admin.storage.from('attachments');

  app.get('/files', async ({ user, query }) => {
    const { before } = z.object({ before: z.iso.datetime({ offset: true }).optional() }).parse(query);
    return page<Attachment>(user.db.from('attachments').select(FILE_COLUMNS), 'created_at', 30, before);
  });

  app.post('/files', aiRateLimit, async (request, reply) => {
    const { user } = request;
    const file = await request.file();
    if (!file) throw new AppError(400, 'validation');
    const data = await file.toBuffer();
    if (!data.length) throw new AppError(415, 'file_type');
    const label = file.fields['name'];
    const name = safeName(label && 'value' in label ? String(label.value) : file.filename);
    const type = await detectFile(name, data);
    if (type.kind === 'image' && data.length > MAX_IMAGE_BYTES) throw new AppError(413, 'image_size');

    const usage = type.kind === 'image' ? 'image' : 'file';
    await needRoom(app, user.id, data.length);
    const charge = await consume(app, user.id, usage);
    // Random path: names can hold anything, and a guess never reaches another file.
    const path = `${user.id}/${randomUUID()}.${type.ext}`;
    try {
      const result: Extraction = type.kind === 'image'
        ? { status: 'ready', text: null, truncated: false }
        : await extractDocument(data, type.mime);
      const { error } = await bucket().upload(path, data, { contentType: type.mime });
      if (error) throw error;
      const row = ok(await admin.from('attachments').insert({
        user_id: user.id, storage_path: path, name, mime: type.mime, size_bytes: data.length, kind: type.kind,
        status: result.status, extracted_text: result.text, truncated: result.truncated,
      }).select(FILE_COLUMNS).single());
      return await reply.status(201).send(row);
    } catch (error) {
      await release(app, user.id, charge);
      await bucket().remove([path]);
      throw error;
    }
  });

  app.get('/files/:id/url', async (request) => {
    const { id } = params.parse(request.params);
    const file = ok(await request.user.db.from('attachments').select('storage_path, name, kind').eq('id', id).single());
    const { data, error } = await bucket().createSignedUrl(file.storage_path, 300, file.kind === 'image' ? {} : { download: file.name });
    if (error) throw error;
    return { url: data.signedUrl };
  });

  app.delete('/files/:id', async (request, reply) => {
    const { id } = params.parse(request.params);
    const file = ok(await request.user.db.from('attachments').select('storage_path').eq('id', id).single());
    const { error } = await bucket().remove([file.storage_path]);
    if (error) throw error;
    ok(await admin.from('attachments').delete().eq('id', id).eq('user_id', request.user.id).select('id'));
    return reply.status(204).send();
  });

  app.post('/files/:id/tasks', aiRateLimit, async (request, reply) => {
    const { id } = params.parse(request.params);
    const body = extractBody.parse(request.body);
    const file = ok(await request.user.db.from('attachments').select('extracted_text').eq('id', id).single());
    if (!file.extracted_text) return [];
    return extractTasks(app, callContext(request, reply, 'extract'), file.extracted_text.slice(0, 120_000), { ...body, origin: 'file' });
  });
}
