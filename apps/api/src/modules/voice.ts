import type { FastifyInstance } from 'fastify';
import { fileTypeFromBuffer } from 'file-type';
import { MAX_AUDIO_BYTES, speakRequestSchema } from '@whsto/core';
import { aiRateLimit, callContext, consume, release } from '../context.ts';
import { AppError } from '../errors.ts';

export async function voiceRoutes(app: FastifyInstance) {
  const { ai } = app.services;

  app.post('/voice/transcribe', aiRateLimit, async (request, reply) => {
    if (!await ai.can('stt')) throw new AppError(503, 'ai_unavailable');
    const file = await request.file({ limits: { fileSize: MAX_AUDIO_BYTES } });
    if (!file) throw new AppError(400, 'validation');
    const data = await file.toBuffer();
    // Browsers record audio into containers that are also used for video (WebM, MP4).
    const type = await fileTypeFromBuffer(data);
    if (!type || !/^(audio|video)\//.test(type.mime)) throw new AppError(415, 'file_type');
    await consume(app, request.user.id, 'voice');
    try {
      const text = await ai.transcribe({ data, name: `audio.${type.ext}`, mime: type.mime }, callContext(request, reply, 'transcribe'));
      return { text: text.trim() };
    } catch (error) {
      await release(app, request.user.id, 'voice');
      throw error;
    }
  });

  app.post('/voice/speak', aiRateLimit, async (request, reply) => {
    const { text } = speakRequestSchema.parse(request.body);
    if (!await ai.can('tts')) throw new AppError(503, 'ai_unavailable');
    await consume(app, request.user.id, 'voice');
    try {
      const audio = await ai.speak(text, 'warm', callContext(request, reply, 'speak'));
      return await reply.type(audio.mime).send(audio.data);
    } catch (error) {
      await release(app, request.user.id, 'voice');
      throw error;
    }
  });
}
