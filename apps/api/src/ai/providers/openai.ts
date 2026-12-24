import OpenAI, { toFile } from 'openai';
import type { ChatCompletionContentPart, ChatCompletionMessageParam, ChatCompletionTool } from 'openai/resources/chat/completions';
import { AiError, type ProviderAdapter } from '../types.ts';

const MAX_TOOL_TURNS = 6;

/** Works with OpenAI and, through `baseURL`, any service that speaks its Chat Completions API. */
export function createOpenAi(apiKey: string, baseURL?: string): ProviderAdapter {
  const client = new OpenAI({ apiKey, maxRetries: 2, timeout: 120_000, ...(baseURL ? { baseURL } : {}) });

  return {
    id: 'openai',

    async *streamText(model, request, usage) {
      const messages: ChatCompletionMessageParam[] = [
        { role: 'system', content: request.system },
        ...request.messages.map((m): ChatCompletionMessageParam => {
          const text = m.parts.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n\n');
          if (m.role === 'assistant') return { role: 'assistant', content: text };
          const images = m.parts.flatMap((p): ChatCompletionContentPart[] =>
            p.type === 'image' ? [{ type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data.toString('base64')}` } }] : []);
          return { role: 'user', content: images.length ? [...images, { type: 'text', text }] : text };
        }),
      ];
      const tools = (request.tools ?? []).map((t): ChatCompletionTool => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: { type: 'object', ...t.schema } },
      }));

      for (let turn = 0; turn < MAX_TOOL_TURNS; turn++) {
        const stream = await client.chat.completions.create({
          model,
          messages,
          stream: true,
          stream_options: { include_usage: true },
          // Compatible services generally only know the older name.
          ...(baseURL ? { max_tokens: request.maxTokens } : { max_completion_tokens: request.maxTokens }),
          ...(tools.length ? { tools } : {}),
          ...(request.jsonSchema
            ? { response_format: { type: 'json_schema' as const, json_schema: { name: 'result', strict: true, schema: request.jsonSchema } } }
            : {}),
        }, { signal: request.signal });

        const calls: { id: string; name: string; args: string }[] = [];
        let text = '';
        let finish: string | null = null;
        let counted = false;
        try {
          for await (const chunk of stream) {
            if (chunk.usage) {
              const cached = chunk.usage.prompt_tokens_details?.cached_tokens ?? 0;
              usage.input += chunk.usage.prompt_tokens - cached;
              usage.cached += cached;
              usage.output += chunk.usage.completion_tokens;
              counted = true;
            }
            const choice = chunk.choices[0];
            if (!choice) continue;
            if (choice.delta.refusal) throw new AiError('ai_refused');
            if (choice.delta.content) {
              text += choice.delta.content;
              yield { type: 'text', text: choice.delta.content };
            }
            for (const part of choice.delta.tool_calls ?? []) {
              const call = (calls[part.index] ??= { id: '', name: '', args: '' });
              if (part.id) call.id = part.id;
              if (part.function?.name) {
                call.name += part.function.name;
                yield { type: 'tool', name: call.name };
              }
              call.args += part.function?.arguments ?? '';
            }
            finish = choice.finish_reason ?? finish;
          }
        } finally {
          if (!counted) usage.output += Math.ceil(text.length / 3);
        }
        if (finish === 'content_filter') throw new AiError('ai_refused');
        if (finish !== 'tool_calls' || !request.onTool) return;

        messages.push({
          role: 'assistant',
          content: text || null,
          tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args } })),
        });
        for (const call of calls) {
          let input: unknown = null;
          try {
            input = JSON.parse(call.args);
          } catch {
            // onTool rejects null and tells the model its input was invalid.
          }
          messages.push({ role: 'tool', tool_call_id: call.id, content: await request.onTool(call.name, input) });
        }
      }
    },

    async transcribe(model, audio, signal) {
      const file = await toFile(audio.data, audio.name, { type: audio.mime });
      const result = await client.audio.transcriptions.create({ model, file }, { signal });
      return result.text;
    },

    async speak(model, text, signal) {
      const response = await client.audio.speech.create({ model, voice: 'alloy', input: text, response_format: 'mp3' }, { signal });
      return { data: Buffer.from(await response.arrayBuffer()), mime: 'audio/mpeg' };
    },

    async embed(model, texts, usage, signal) {
      const response = await client.embeddings.create({ model, input: texts }, { signal });
      usage.input += response.usage.prompt_tokens;
      return response.data.map((d) => d.embedding);
    },
  };
}
