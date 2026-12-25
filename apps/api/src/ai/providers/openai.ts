import OpenAI, { toFile } from 'openai';
import type { ChatCompletionContentPart, ChatCompletionMessageParam, ChatCompletionTool } from 'openai/resources/chat/completions';
import { AiError, type ListedModel, type ProviderAdapter } from '../types.ts';

const MAX_TOOL_TURNS = 10;
/** Provider lists mix chat models with others, told apart only by name. */
const NOT_CHAT = /embed|whisper|tts|audio|speech|transcribe|realtime|image|imagen|veo|lyria|sora|dall-e|moderation|guard|aqa|rerank|orpheus/i;

interface Options {
  id?: string;
  /** Any service that speaks the Chat Completions API. */
  baseURL?: string | undefined;
  /** Retries before the router moves to another model. */
  retries?: number;
  /** Caps the answer, for services that count the reserved length against a per-minute limit. */
  maxTokens?: number;
  /** See ProviderAdapter.patience. */
  patience?: number;
  /** Sends the requested effort. Not every compatible service accepts it. */
  effort?: boolean;
}
/** Gemini signs its tool calls in `extra_content` and rejects the next turn without it. */
interface Call { index: number; id: string; name: string; args: string; extra?: unknown }

export function createOpenAi(apiKey: string, { id = 'openai', baseURL, retries = 2, maxTokens = Infinity, effort, patience }: Options = {}): ProviderAdapter {
  const client = new OpenAI({ apiKey, maxRetries: retries, timeout: 120_000, ...(baseURL ? { baseURL } : {}) });

  return {
    id,
    transparent: true,
    ...(patience ? { patience } : {}),

    async listModels(signal) {
      const found: ListedModel[] = [];
      for await (const m of client.models.list({ signal })) {
        // OpenRouter adds these fields to the standard list.
        const extra = m as unknown as {
          name?: string; context_length?: number; top_provider?: { max_completion_tokens?: number | null };
          pricing?: { prompt?: string; completion?: string }; architecture?: { input_modalities?: string[]; output_modalities?: string[] };
        };
        if (NOT_CHAT.test(m.id) || (extra.architecture?.output_modalities && !extra.architecture.output_modalities.includes('text'))) continue;
        const [input, output] = [Number(extra.pricing?.prompt ?? 0), Number(extra.pricing?.completion ?? 0)];
        // A negative price means "depends on the model chosen", which cannot be budgeted for.
        if (!(input >= 0 && output >= 0)) continue;
        found.push({
          model: m.id.replace(/^models\//, ''), display_name: extra.name, vision: extra.architecture?.input_modalities?.includes('image') ?? false,
          context_tokens: extra.context_length || undefined, max_output_tokens: extra.top_provider?.max_completion_tokens || undefined,
          input_usd: input * 1e6, output_usd: output * 1e6,
        });
      }
      return found;
    },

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
          ...(effort && request.effort ? { reasoning_effort: request.effort } : {}),
          ...(baseURL ? { max_tokens: Math.min(request.maxTokens, maxTokens) } : { max_completion_tokens: request.maxTokens }),
          // The last turn must be an answer.
          ...(tools.length ? { tools, ...(turn === MAX_TOOL_TURNS - 1 ? { tool_choice: 'none' as const } : {}) } : {}),
          ...(request.jsonSchema
            ? { response_format: { type: 'json_schema' as const, json_schema: { name: 'result', strict: true, schema: request.jsonSchema } } }
            : {}),
        }, { signal: request.signal });

        const calls: Call[] = [];
        let text = '';
        let finish: string | null = null;
        let counted: OpenAI.CompletionUsage | null = null;
        try {
          for await (const chunk of stream) {
            // Some services repeat a running total in every chunk, so only the last one counts.
            if (chunk.usage) counted = chunk.usage;
            const choice = chunk.choices[0];
            if (!choice) continue;
            if (choice.delta.refusal) throw new AiError('ai_refused');
            if (choice.delta.content) {
              text += choice.delta.content;
              yield { type: 'text', text: choice.delta.content };
            }
            for (const part of choice.delta.tool_calls ?? []) {
              // Some services leave out the index, or use 0 for every parallel call.
              const index = part.index ?? 0;
              let call = calls.findLast((c) => c.index === index);
              if (!call || (part.id && call.id && part.id !== call.id)) calls.push(call = { index, id: '', name: '', args: '' });
              if (part.id) call.id = part.id;
              const extra = (part as { extra_content?: unknown }).extra_content;
              if (extra) call.extra = extra;
              if (part.function?.name) {
                call.name += part.function.name;
                yield { type: 'tool', name: call.name };
              }
              call.args += part.function?.arguments ?? '';
            }
            finish = choice.finish_reason ?? finish;
          }
        } finally {
          if (counted) {
            const cached = counted.prompt_tokens_details?.cached_tokens ?? 0;
            usage.input += counted.prompt_tokens - cached;
            usage.cached += cached;
            usage.output += counted.completion_tokens;
          } else usage.output += Math.ceil(text.length / 3);
        }
        if (finish === 'content_filter') throw new AiError('ai_refused');
        // A cut-off answer may hold half a call. Otherwise trust the calls: not every service reports 'tool_calls'.
        if (!calls.length || finish === 'length' || !request.onTool) return;

        messages.push({
          role: 'assistant',
          content: text || null,
          tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args }, ...(c.extra ? { extra_content: c.extra } : {}) })),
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

    // Only the Whisper models give times.
    timed: (model) => model.includes('whisper'),
    async transcribeTimed(model, audio, signal) {
      const file = await toFile(audio.data, audio.name, { type: audio.mime });
      const result = await client.audio.transcriptions.create({ model, file, response_format: 'verbose_json', timestamp_granularities: ['segment'] }, { signal });
      return (result.segments ?? []).map(({ start, end, text }) => ({ start, end, text }));
    },

    async speak(model, text, voice, _usage, signal) {
      const response = await client.audio.speech.create({ model, voice: ({ warm: 'coral', bright: 'nova', calm: 'sage', deep: 'onyx' } as const)[voice], input: text, response_format: 'mp3' }, { signal });
      return { data: Buffer.from(await response.arrayBuffer()), mime: 'audio/mpeg' };
    },

    async image(model, { prompt, images, width, height, transparent }, usage, signal) {
      const size = width === height ? '1024x1024' : width > height ? '1536x1024' : '1024x1536';
      const common = { model, prompt, size, output_format: 'png' as const, ...(transparent ? { background: 'transparent' as const } : {}) };
      try {
        const result = images.length
          ? await client.images.edit({ ...common, image: await Promise.all(images.map((data, i) => toFile(data, `${i}.png`, { type: 'image/png' }))) }, { signal })
          : await client.images.generate(common, { signal });
        usage.input += result.usage?.input_tokens ?? 0;
        usage.output += result.usage?.output_tokens ?? 0;
        const data = result.data?.[0]?.b64_json;
        if (!data) throw new AiError('ai_failed', 'no picture in the answer');
        return Buffer.from(data, 'base64');
      } catch (error) {
        if (error instanceof OpenAI.APIError && /moderation|content_policy|safety/.test(`${error.code} ${error.message}`)) throw new AiError('ai_refused', error.message);
        throw error;
      }
    },

    async embed(model, texts, usage, signal) {
      const response = await client.embeddings.create({ model, input: texts }, { signal });
      usage.input += response.usage.prompt_tokens;
      return response.data.map((d) => d.embedding);
    },
  };
}
