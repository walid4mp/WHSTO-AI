import type { FastifyInstance } from 'fastify';
import { fileTypeFromBuffer } from 'file-type';
import { MAX_AUDIO_BYTES, readCharacter, RELATIVES, speakRequestSchema, voiceFor } from '@whsto/core';
import { aiRateLimit, callContext, consume, release } from '../context.ts';
import { ok } from '../db.ts';
import { AppError } from '../errors.ts';
import { inVoice, soundSeconds } from '../media/audio.ts';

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
    const charge = await consume(app, request.user.id, 'voice');
    try {
      const ctx = callContext(request, reply, 'transcribe');
      const text = await ai.transcribe({ data, name: `audio.${type.ext}`, mime: type.mime, seconds: await soundSeconds(data, ctx.signal) }, ctx);
      return { text: text.trim() };
    } catch (error) {
      await release(app, request.user.id, charge);
      throw error;
    }
  });

  app.post('/voice/speak', aiRateLimit, async (request, reply) => {
    const { text, who, mood } = speakRequestSchema.parse(request.body);
    if (!await ai.can('tts')) throw new AppError(503, 'ai_unavailable');
    const settings = readCharacter(ok(await request.user.db.from('profiles').select('character').eq('id', request.user.id).single()).character);
    const speaker = who === 'whsto' ? settings : RELATIVES[who];
    const charge = await consume(app, request.user.id, 'voice');
    try {
      const ctx = callContext(request, reply, 'speak');
      const audio = await inVoice(await ai.speak(text, speaker.voice, ctx), voiceFor(speaker, mood), ctx.signal, (err) => request.log.warn({ err }, 'could not change the voice'));
      return await reply.type(audio.mime).send(audio.data);
    } catch (error) {
      await release(app, request.user.id, charge);
      throw error;
    }
  });
}
