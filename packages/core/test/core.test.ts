import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  arcPoint, chatRequestSchema, codeMessage, createApi, createTranslator, dictionaries, errorKey, formatBytes, formatMoment, groupTasks, isRtl, matchLocale,
  ACTIVITIES, ACTIVITY_IDS, characterOrder, DEFAULT_CHARACTER, FAMILY_IDS, familyOf, orderReply, OUTFIT_IDS, OUTFITS, readCharacter, voiceFor,
  palettes, parseEventStream, reactionEmoji, REACTION_IDS, reactionIn, reactionInAnswer, reactionOnly, reactionPlan, reactionReply, REACTIONS, reminderCreateSchema, speakable, uuid, type Task,
} from '../src/index.ts';

const streamOf = (...chunks: Uint8Array[]) => new ReadableStream<Uint8Array>({
  start(c) { chunks.forEach((x) => c.enqueue(x)); c.close(); },
});

describe('translations', () => {
  it('has the same keys and placeholders in every language', () => {
    const slots = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const dict of Object.values(dictionaries)) {
      expect(Object.keys(dict).sort()).toEqual(Object.keys(dictionaries.en).sort());
      for (const [key, text] of Object.entries(dict)) {
        expect(text.trim(), key).not.toBe('');
        expect(slots(text), key).toEqual(slots(dictionaries.en[key as keyof typeof dictionaries.en]));
      }
    }
  });
  it('fills placeholders, matches device locales and knows direction', () => {
    expect(createTranslator('fr')('usage.of', { used: 1, limit: 5 })).toBe('1 sur 5');
    expect(matchLocale(['de-DE', 'ar-DZ'])).toBe('ar');
    expect(matchLocale(['de'])).toBe('en');
    expect([isRtl('ar'), isRtl('fr')]).toEqual([true, false]);
  });
  it('maps unknown errors to a general message', () => {
    expect(errorKey({ code: 'usage_limit' })).toBe('error.usage_limit');
    expect(errorKey(new Error('x'))).toBe('error.server_error');
  });
});

describe('formatting on the phone engine', () => {
  // Hermes has only these three constructors in Intl; using another one closes the app.
  const phoneIntl = { DateTimeFormat: Intl.DateTimeFormat, NumberFormat: Intl.NumberFormat, Collator: Intl.Collator };
  beforeAll(() => { vi.stubGlobal('Intl', phoneIntl); });
  afterAll(() => { vi.unstubAllGlobals(); });
  it('names nearby days and writes dates and sizes in every language', () => {
    const now = new Date(2030, 4, 10, 12);
    const at = (day: number) => formatMoment(new Date(2030, 4, day, 9, 5).toISOString(), 'en', now);
    expect([at(9), at(10), at(11)].map((s) => s.split(' ')[0])).toEqual(['Yesterday', 'Today', 'Tomorrow']);
    expect(at(12)).toMatch(/12/);
    expect(at(8)).toMatch(/8/);
    expect(formatMoment(now.toISOString(), 'ar', now)).toMatch(/^اليوم 12:00/);
    expect(formatBytes(1.5 * 1024 * 1024, 'fr')).toBe('1,5 Mo');
    expect(formatBytes(10, 'en')).toBe('1 kB');
  });
});

describe('event stream', () => {
  it('joins events split inside a multi-byte character and skips comments', async () => {
    const bytes = new TextEncoder().encode(': ping\n\ndata: {"type":"delta","text":"مرحبا"}\n\ndata: {"type":"done","status":"complete"}\n\n');
    const events = [];
    for await (const e of parseEventStream(streamOf(bytes.slice(0, 41), bytes.slice(41, 42), bytes.slice(42)))) events.push(e);
    expect(events).toEqual([{ type: 'delta', text: 'مرحبا' }, { type: 'done', status: 'complete' }]);
  });
  it('reports a connection cut before the end', async () => {
    const api = createApi({
      baseUrl: '', getToken: async () => null,
      fetch: async () => new Response(streamOf(new TextEncoder().encode('data: {"type":"delta","text":"a"}\n\n'))),
    });
    await expect(async () => {
      for await (const _ of api.stream('/x', {}, new AbortController().signal)) void _;
    }).rejects.toMatchObject({ code: 'offline' });
  });
});

describe('schemas', () => {
  it('rejects empty messages, bad time zones and unknown fields', () => {
    expect(chatRequestSchema.safeParse({ request_id: uuid(), content: '  ' }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ request_id: uuid(), content: 'hi', user_id: 'x' }).success).toBe(false);
    expect(reminderCreateSchema.safeParse({ title: 'a', remind_at: '2030-01-01T00:00:00Z', timezone: 'Mars/One' }).success).toBe(false);
  });
});

describe('helpers', () => {
  it('groups tasks by local day', () => {
    const now = new Date(2026, 5, 10, 12);
    const task = (id: string, due: Date | null, status: Task['status'] = 'todo') => ({ id, due_at: due?.toISOString() ?? null, status }) as Task;
    const g = groupTasks([
      task('late', new Date(2026, 5, 9, 23)), task('today', new Date(2026, 5, 10, 1)), task('week', new Date(2026, 5, 16)),
      task('later', new Date(2026, 5, 17)), task('none', null), task('done', null, 'done'),
    ], now);
    expect(Object.values(g).map((l) => l.map((t) => t.id))).toEqual([['late'], ['today'], ['week'], ['later'], ['none'], ['done']]);
  });
  it('mirrors the day arc for RTL', () => {
    expect(arcPoint(0.25, 100, 40, true)).toEqual({ x: 75, y: 10 });
    expect(arcPoint(0.25, 100, 40, false)).toEqual({ x: 25, y: 10 });
  });
  it('strips Markdown for speech', () => {
    expect(speakable('## Hi\n\n**bold** [link](http://x)\n```js\ncode\n```')).toBe('Hi\nbold link');
  });
});

describe('colors', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number];
    return (x + 0.05) / (y + 0.05);
  };
  it.each(Object.entries(palettes))('%s meets WCAG AA for text', (_, p) => {
    for (const bg of [p.bg, p.surface, p.raised]) {
      for (const fg of [p.text, p.muted, p.violet, p.blue, p.gold, p.danger, p.success]) {
        expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(p.onAccent, p.violet)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('reactions', () => {
  it('knows the 25 emoji of the brief, each with its own reaction', () => {
    const brief = ['😂', '🤣', '😭', '😢', '😡', '😍', '🥰', '😘', '😎', '🤔', '😴', '😱', '🥳', '🤗', '🥺', '😏', '🙄', '🤩', '👋', '❤️', '🔥', '👍', '👎', '👏', '💃'];
    const found = brief.map((emoji) => reactionOnly(emoji));
    expect(found).not.toContain(null);
    expect(new Set(found).size).toBe(25);
    for (const id of found) expect(REACTION_IDS).toContain(id);
  });
  it('gives no emoji or word to two reactions', () => {
    const all = REACTION_IDS.flatMap((id) => [...REACTIONS[id].emoji, ...REACTIONS[id].words]);
    expect(all.filter((x, i) => all.indexOf(x) !== i)).toEqual([]);
  });
  it('ignores skin tones and variants', () => {
    expect(['👍🏽', '👋🏿', '💃🏼', '❤'].map((e) => reactionIn(e))).toEqual(['approve', 'greet', 'dance', 'love']);
  });
  it.each([
    ['Show me your laughing face', 'laugh'], ['Send me a heart', 'love'], ['Cry', 'sob'], ['Laugh!', 'laugh'], ['Give me a kiss', 'kiss'], ['Celebrate', 'party'],
    ['Dance with emojis', 'dance'], ['Show me an angry emoji', 'angry'], ['Can you please clap for me?', 'clap'], ['roll your eyes', 'eyeRoll'],
    ['أرني وجهك الضاحك', 'laugh'], ['أرسل لي قلباً', 'love'], ['ابكِ', 'sob'], ['اضحك', 'laugh'], ['أعطني قبلة', 'kiss'], ['احتفل', 'party'], ['ارقص من فضلك', 'dance'], ['أرني إيموجي غاضب', 'angry'], ['صفّق لي', 'clap'],
    ['Montre-moi ton visage fâché', 'angry'], ['Envoie-moi un cœur', 'love'], ['Pleure', 'sob'], ['Fais-moi un bisou', 'kiss'], ['Danse avec des emojis', 'dance'], ['Fais la fête !', 'party'],
    // The orders named in the character's specification.
    ['Dance.', 'dance'], ['Become sad.', 'tear'], ['Give me flowers.', 'bouquet'], ['Get angry.', 'angry'], ['Walk toward me.', 'come'], ['Sit down.', 'sit'], ['Go to sleep.', 'doze'], ['Sing.', 'sing'],
    ['Throw a rock', 'throwRock'], ['Cross your arms', 'jealous'], ['Give me a gift', 'gift'], ['Prank me', 'prank'], ['Fall down', 'slip'], ['be jealous', 'jealous'],
    ['ارمِ حجراً', 'throwRock'], ['أعطني وردة', 'bouquet'], ['اجلس', 'sit'], ['غنِّ لي', 'sing'], ['تعال هنا', 'come'], ['نم', 'doze'], ['كن خجولاً', 'shy'],
    ['Offre-moi des fleurs', 'bouquet'], ['Assieds-toi', 'sit'], ['Chante-moi une chanson', 'sing'], ['Viens ici', 'come'], ['Sois jaloux', 'jealous'],
  ])('understands "%s"', (words, id) => {
    expect(reactionIn(words)).toBe(id);
    expect(reactionOnly(words)).toBe(id);
  });
  it('leaves other messages alone', () => {
    for (const words of ['Write about dance', 'I am sad', 'sad', 'حزين', 'How do I cry less?', 'ما معنى ضحك؟', 'love', 'What is a heart attack?', 'fire the employee', 'لا ترقص', 'pizza 🍕', '🍕', '']) expect(reactionIn(words), words).toBeNull();
    // Acts at once, but the words around the emoji still need a real answer.
    expect([reactionIn('I passed my exam 🎉'), reactionOnly('I passed my exam 🎉')]).toEqual(['party', null]);
  });
  it('plays several orders in a row when it knows every one', () => {
    expect(reactionPlan('Dance then jump, and clap')).toEqual(['dance', 'starry', 'clap']);
    expect(reactionPlan('ارقص ثم أعطني وردة')).toEqual(['dance', 'bouquet']);
    expect(reactionPlan('اضحك وارقص')).toEqual(['laugh', 'dance']);
    expect(reactionPlan('Danse puis assieds-toi')).toEqual(['dance', 'sit']);
    expect(reactionPlan('😂💃🎁')).toEqual(['laugh', 'dance', 'gift']);
    for (const words of ['dance and write a poem', 'sad and angry', 'rock and laser', 'ارقص واكتب قصة', 'then', ',']) expect(reactionPlan(words), words).toEqual([]);
    expect(reactionPlan('clap, clap, clap, clap, clap')).toEqual([]);
    expect(reactionReply(['dance', 'sit'], 'x', 'en')).toBe(`${reactionReply('dance', 'x', 'en')} ${reactionReply('sit', 'x', 'en')}`);
  });
  it('surprises only where the server chooses', () => {
    expect(['Surprise me', 'فاجئني', 'Surprends-moi !'].map((w) => reactionOnly(w, () => 'hug'))).toEqual(['hug', 'hug', 'hug']);
    expect(reactionIn('Surprise me')).toBeNull();
    expect(REACTION_IDS).toContain(reactionOnly('Surprise me'));
  });
  it('answers in words that lead to the same reaction, and never speaks the emoji', () => {
    for (const id of REACTION_IDS) for (const locale of ['ar', 'en', 'fr'] as const) {
      const reply = reactionReply(id, '', locale);
      expect(reactionInAnswer(reply)).toBe(id);
      expect(speakable(reply)).toBe(REACTIONS[id].say[locale]);
      expect(reactionOnly(reactionEmoji(id))).toBe(id);
    }
  });
});

describe('the character', () => {
  it('changes clothes and shows its family when asked in any language', () => {
    const wear = (words: string) => { const o = characterOrder(words, 'classic'); return o?.kind === 'outfit' ? o.outfit : o?.kind ?? null; };
    expect(wear('Change clothes.')).toBe('doctor');
    expect(characterOrder('غيّر ملابسك', 'hero')).toEqual({ kind: 'outfit', outfit: 'classic' });
    expect(['Wear a business suit', 'Dress as a doctor', 'Put on your winter clothes', 'ارتدِ زي المهندس', 'البس ملابس رياضية', 'Mets un costume', 'Habille-toi en super-héros'].map(wear)).toEqual(['business', 'doctor', 'winter', 'engineer', 'sport', 'business', 'hero']);
    expect(['Show your family.', 'أرني عائلتك', 'Montre-moi ta famille'].map(wear)).toEqual(['family', 'family', 'family']);
    for (const words of ['doctor', 'family', 'العائلة', 'I need a doctor', 'What should I wear today?', 'wear a kilt', 'summer', 'write about my family', '']) expect(wear(words), words).toBeNull();
  });
  it('gives no outfit word twice and no order that is also a reaction', () => {
    const words = OUTFIT_IDS.flatMap((id) => OUTFITS[id].words);
    expect(words.filter((w, i) => words.indexOf(w) !== i)).toEqual([]);
    for (const words of ['Change clothes', 'Show your family', 'Wear a suit']) expect(reactionPlan(words)).toEqual([]);
  });
  it('answers an order in its language', () => {
    expect(orderReply({ kind: 'outfit', outfit: 'doctor' }, 'البس طبيب', 'en')).toContain('طبيب');
    expect(reactionInAnswer(orderReply({ kind: 'family' }, 'show your family', 'fr'))).toBe('greet');
  });
  it('falls back to the usual when what is stored makes no sense', () => {
    expect(readCharacter({ outfit: 'doctor', pitch: 1.2 })).toEqual({ ...DEFAULT_CHARACTER, outfit: 'doctor', pitch: 1.2 });
    for (const stored of [null, undefined, 'x', { outfit: 'nothing' }, { pitch: 9 }, { extra: 1 }]) expect(readCharacter(stored)).toEqual(DEFAULT_CHARACTER);
    expect(DEFAULT_CHARACTER.family).toBe(false);
  });
  it('lets feelings change the voice within what a voice can do', () => {
    expect(voiceFor({ pitch: 1, speed: 1 })).toEqual({ pitch: 1, speed: 1 });
    expect(voiceFor({ pitch: 1, speed: 1 }, 'sob').speed).toBeLessThan(1);
    for (const mood of REACTION_IDS) for (const x of [0.5, 2]) { const v = voiceFor({ pitch: x, speed: x }, mood); expect(Math.min(v.pitch, v.speed)).toBeGreaterThanOrEqual(0.5); expect(Math.max(v.pitch, v.speed)).toBeLessThanOrEqual(2); }
  });
  it('gives everyone at home a part in every activity', () => {
    expect([familyOf(1).length, familyOf(2).length]).toEqual([3, 4]);
    for (const activity of ACTIVITY_IDS) for (const who of FAMILY_IDS) expect((Object.values(ACTIVITIES[activity]) as string[][]).flat(), `${activity} ${who}`).toContain(who);
  });
});

describe('code requests', () => {
  it('fences code, even code with fences in it, and leaves an address readable', () => {
    expect(codeMessage('Explain', ' a = 1 ', '')).toBe('Explain\n\n```\na = 1\n```');
    expect(codeMessage('Explain', '```js\nx\n```', 'why?')).toBe('Explain\n\nwhy?\n\n````\n```js\nx\n```\n````');
    expect(codeMessage('Review', 'https://github.com/o/r/pull/3', '')).toBe('Review\n\nhttps://github.com/o/r/pull/3');
    expect(codeMessage('Write', '', 'a sort')).toBe('Write\n\na sort');
  });
});
