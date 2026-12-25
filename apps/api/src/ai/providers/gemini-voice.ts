import type { Voice } from '@whsto/core';
import { wav } from '../../media/audio.ts';
import { AiError, type ProviderAdapter } from '../types.ts';

/** Google's own ready-made voices. */
const VOICES: Record<Voice, string> = { warm: 'Sulafat', bright: 'Puck', calm: 'Kore', deep: 'Charon' };
interface Answer {
  candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  error?: { message?: string };
}

/** Speech from Gemini, which answers with raw samples. */
export function createGeminiVoice(key: string, base = 'https://generativelanguage.googleapis.com'): NonNullable<ProviderAdapter['speak']> {
  return async (model, text, voice, usage, signal) => {
    const response = await fetch(`${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', signal, headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES[voice] } } } },
      }),
    });
    const answer = await response.json().catch(() => ({})) as Answer;
    usage.input += answer.usageMetadata?.promptTokenCount ?? 0;
    usage.output += answer.usageMetadata?.candidatesTokenCount ?? 0;
    const parts = answer.candidates?.[0]?.content?.parts?.flatMap((p) => (p.inlineData?.data ? [p.inlineData] : [])) ?? [];
    if (response.ok && parts.length) {
      const mime = parts[0]!.mimeType ?? '';
      const data = Buffer.concat(parts.map((p) => Buffer.from(p.data!, 'base64')));
      return /l16|pcm/i.test(mime) ? { data: wav(data, Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000)), mime: 'audio/wav' } : { data, mime };
    }
    const why = answer.promptFeedback?.blockReason ?? answer.candidates?.[0]?.finishReason ?? '';
    throw new AiError(/SAFETY|PROHIBITED|BLOCK/.test(why) ? 'ai_refused' : 'ai_failed', `Gemini voice answered ${response.status}: ${(answer.error?.message ?? why).slice(0, 300)}`);
  };
}
