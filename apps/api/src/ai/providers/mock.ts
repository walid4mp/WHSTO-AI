import { setTimeout as sleep } from 'node:timers/promises';
import sharp from 'sharp';
import { wav } from '../../media/audio.ts';
import { ffmpegBytes } from '../../media/video.ts';
import { AiError, type ProviderAdapter } from '../types.ts';

/**
 * Simulator for development and tests. It never pretends to be a model: every answer says it is
 * simulated, and the API reports `mock: true` so the apps show a banner.
 * Keywords in the last user message trigger specific behaviour: "task", "remind", "remember",
 * "draft", "draw", "search", "slow", "fail", "good news" (answers with an emoji for the character).
 */
export function createMock(): ProviderAdapter {
  return {
    id: 'mock',
    nativePdf: true,
    transparent: true,

    async *streamText(_model, request, usage) {
      const last = request.messages.at(-1)!;
      const text = last.parts.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n');
      const asked = text.toLowerCase();
      usage.input += Math.ceil((request.system.length + text.length) / 4);
      if (asked.includes('simulate-fail')) throw new Error('Simulated provider failure');

      if (request.jsonSchema && 'headline' in (request.jsonSchema.properties as object)) {
        yield { type: 'text', text: JSON.stringify({ headline: 'Simulated headline', captions: ['First simulated line', 'Second simulated line'], call: 'Simulated call' }) };
        return;
      }
      if (request.jsonSchema && 'lines' in (request.jsonSchema.properties as object)) {
        // One line that breaks the rules, to show that it is dropped.
        yield { type: 'text', text: JSON.stringify({ lines: [{ who: 'whsto', text: 'Simulated hello', act: 'greet' }, { who: 'luna', text: 'Simulated answer', act: null }, { who: 'stranger', text: 'Not in the family', act: 'fly' }, { who: 'zizo', text: 'Simulated joke', act: 'laugh' }] }) };
        return;
      }
      const shape = (request.jsonSchema?.properties ?? {}) as object;
      if ('queries' in shape) {
        yield { type: 'text', text: JSON.stringify({ queries: asked.includes('found so far') ? ['simulated follow-up'] : ['simulated first query', 'simulated second query'] }) };
        return;
      }
      if ('doubts' in shape) {
        yield { type: 'text', text: JSON.stringify({ doubts: [{ claim: 1, reason: 'Simulated doubt' }, { claim: 99, reason: 'No such claim' }] }) };
        return;
      }
      if (request.jsonSchema) {
        yield { type: 'text', text: JSON.stringify({ items: [{ kind: 'task', title: 'Simulated task', notes: '', when: null, priority: 'medium' }] }) };
        return;
      }

      const has = (name: string) => request.tools?.some((t) => t.name === name);
      const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      const calls: [string, unknown][] = [];
      if (/task|مهمة|tâche/.test(asked) && has('create_task')) calls.push(['create_task', { title: 'Simulated task', due: `${tomorrow}T10:00`, priority: 'high' }]);
      if (/remind|ذكّرني|ذكرني|rappel/.test(asked) && has('create_reminder')) calls.push(['create_reminder', { title: 'Simulated reminder', when: `${tomorrow}T09:00` }]);
      if (/remember|تذكّر أن/.test(asked) && has('save_memory')) calls.push(['save_memory', { content: 'Prefers short answers' }]);
      if (/draft|مسودة/.test(asked) && has('draft_message')) calls.push(['draft_message', { recipient: 'Sam', subject: 'Hello', body: 'Simulated draft.' }]);
      if (/draw|ارسم|dessine/.test(asked.split('\n').at(-1)!) && has('create_image')) calls.push(['create_image', { description: text.split('\n').at(-1), shape: '16:9' }]);
      if (has('web_search')) calls.push(['web_search', { query: text.slice(-100) }]);
      for (const [name, input] of calls) {
        yield { type: 'tool', name };
        await request.onTool?.(name, input);
      }
      const results: string[] = [];
      const callTool = async (name: string, input: unknown) => (await request.onTool?.(name, input)) ?? '';

      if (asked.includes('good news')) {
        yield { type: 'text', text: 'Simulated answer. Congratulations! 🥳' };
        return;
      }

      const link = /https?:\/\/\S+/.exec(asked)?.[0];
      if (has('read_page') && link && !link.includes('github.com')) results.push(await callTool('read_page', { url: link }));
      if (has('ask_table') && asked.includes('total')) results.push(await callTool('ask_table', { file: 'table', operation: 'describe' }));
      if (has('github_files') && link) results.push(await callTool('github_files', { repo: /github\.com\/([\w.-]+\/[\w.-]+)/.exec(link)?.[1] }));
      if (has('github_comment') && asked.includes('comment')) await callTool('github_comment', { repo: /github\.com\/([\w.-]+\/[\w.-]+)/.exec(asked)?.[1], number: 7, body: 'Simulated review.' });
      for (const result of results) yield { type: 'text', text: `Tool result:\n\n> ${result.slice(0, 600).replace(/\n+/g, '\n> ')}\n\n` };
      if (/number="1"|\[1\]/.test(text)) yield { type: 'text', text: 'Simulated claim from the first source [1]. Simulated claim without a real source [9].\n\n' };

      const images = last.parts.filter((p) => p.type === 'image').length;
      const answer = [
        '**Simulated answer.** No AI model was called.',
        images ? `Images received: ${images}.` : '',
        `You wrote:\n\n> ${text.slice(-240).replace(/\n+/g, '\n> ')}`,
        '| Feature | Status |\n| --- | --- |\n| Tables | shown |\n| Math | $E = mc^2$ |',
        '```ts\nconst answer: number = 42;\n```',
      ].filter(Boolean).join('\n\n');
      for (const piece of answer.match(/[\s\S]{1,12}/g) ?? []) {
        request.signal.throwIfAborted();
        await sleep(asked.includes('slow') ? 120 : 6, undefined, { signal: request.signal });
        usage.output += 3;
        yield { type: 'text', text: piece };
      }
    },

    async image(_model, { prompt, images, width, height, transparent }, _usage, signal) {
      if (prompt.includes('simulate-quota')) throw new AiError('ai_quota');
      if (prompt.includes('simulate-fail')) throw new Error('Simulated provider failure');
      if (prompt.includes('simulate-refusal')) throw new AiError('ai_refused');
      await sleep(prompt.includes('slow') ? 3000 : 50, undefined, { signal });
      if (images[0]) return sharp(images[0]).tint('#8f7bff').toBuffer();
      const background = transparent ? '' : `<rect width="100%" height="100%" fill="hsl(${prompt.length * 37 % 360} 60% 55%)"/>`;
      return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${background}<circle cx="50%" cy="45%" r="22%" fill="#ffd166"/></svg>`)).png().toBuffer();
    },

    async video(_model, { prompt, image, ratio, seconds }, _usage, signal) {
      if (prompt.includes('simulate-fail')) throw new Error('Simulated provider failure');
      if (prompt.includes('simulate-refusal')) throw new AiError('ai_refused');
      const size = ratio === '9:16' ? '720x1280' : '1280x720';
      return ffmpegBytes(['-f', 'lavfi', '-i', `${image ? 'color=c=0x8f7bff:' : 'testsrc='}s=${size}:r=24:d=${seconds}`, '-f', 'lavfi', '-i', `sine=d=${seconds}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac'], signal);
    },

    timed: () => true,
    async transcribeTimed() {
      return [{ start: 0, end: 1.2, text: 'Simulated first line' }, { start: 1.2, end: 2.5, text: 'سطر ثانٍ' }];
    },
    /** A quiet tone, so nobody takes it for a voice. */
    async speak(_model, text, _voice, _usage, signal) {
      if (text.includes('simulate-fail')) throw new Error('Simulated provider failure');
      signal.throwIfAborted();
      const rate = 24000;
      const samples = Buffer.alloc(rate * 2 * Math.min(8, Math.max(1, Math.round(text.length / 15))));
      for (let i = 0; i < samples.length / 2; i++) samples.writeInt16LE(Math.round(Math.sin((i / rate) * 440 * 2 * Math.PI) * 2500), i * 2);
      return { data: wav(samples, rate), mime: 'audio/wav' };
    },

    async transcribe() {
      return 'Simulated transcription';
    },

    async search(_model, query) {
      return {
        hits: [
          { title: `Simulated result for ${query.slice(0, 60)}`, url: 'https://example.com/one', snippet: 'Simulated snippet.', published_at: '2026-01-15' },
          { title: 'Second simulated result', url: 'https://example.org/two', snippet: 'Another simulated snippet.', published_at: null },
        ],
      };
    },
  };
}
