import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../src/config.ts';
import { detectFile, safeName } from '../../src/files/detect.ts';
import { extractDocument } from '../../src/files/extract.ts';
import { chunkText, selectPassages } from '../../src/files/passages.ts';
import { nextOccurrence } from '../../src/jobs/recurrence.ts';
import { looksSensitive, localToIso, toPayload } from '../../src/modules/action-tools.ts';

const next = (anchor: string, rule: Parameters<typeof nextOccurrence>[1], zone: string, now: string) =>
  nextOccurrence(new Date(anchor), rule, zone, new Date(now))?.toISOString() ?? null;

describe('recurrence', () => {
  it('keeps local time across a clock change', () => {
    // Paris moves from UTC+1 to UTC+2 on 29 March 2026.
    expect(next('2026-03-28T08:00:00Z', 'daily', 'Europe/Paris', '2026-03-28T08:00:00Z')).toBe('2026-03-29T07:00:00.000Z');
  });
  it('returns to the 31st after a short month', () => {
    expect(next('2026-01-31T09:00:00Z', 'monthly', 'UTC', '2026-01-31T09:00:00Z')).toBe('2026-02-28T09:00:00.000Z');
    expect(next('2026-01-31T09:00:00Z', 'monthly', 'UTC', '2026-02-28T09:00:00Z')).toBe('2026-03-31T09:00:00.000Z');
  });
  it('skips weekends and everything missed during downtime', () => {
    expect(next('2026-06-05T09:00:00Z', 'weekdays', 'UTC', '2026-06-05T09:00:00Z')).toBe('2026-06-08T09:00:00.000Z');
    expect(next('2026-01-01T09:00:00Z', 'daily', 'UTC', '2026-06-10T10:00:00Z')).toBe('2026-06-11T09:00:00.000Z');
  });
  it('ends one-off reminders', () => {
    expect(next('2026-01-01T09:00:00Z', 'none', 'UTC', '2026-01-01T09:00:00Z')).toBeNull();
  });
});

describe('action input', () => {
  it('reads times in the user\'s zone', () => {
    expect(localToIso('2030-07-01T09:00', 'Africa/Algiers')).toBe('2030-07-01T08:00:00.000Z');
    expect(toPayload('create_task', { title: 'x', due: '2030-07-01T09:00' }, 'Africa/Algiers')).toMatchObject({ due_at: '2030-07-01T08:00:00.000Z', priority: 'medium' });
  });
  it('rejects past reminders, bad dates, extra fields and non-objects', () => {
    expect(() => toPayload('create_reminder', { title: 'x', when: '2001-01-01T09:00' }, 'UTC')).toThrow();
    expect(() => toPayload('create_reminder', { title: 'x', when: 'soon' }, 'UTC')).toThrow();
    expect(() => toPayload('create_task', { title: 'x', user_id: 'someone' }, 'UTC')).toThrow();
    expect(() => toPayload('create_task', null, 'UTC')).toThrow();
  });
  it('refuses to remember secrets', () => {
    expect(looksSensitive('My card is 4242 4242 4242 4242')).toBe(true);
    expect(looksSensitive('كلمة المرور هي 1234')).toBe(true);
    expect(looksSensitive('Prefers metric units, phone 0555 12 34 56')).toBe(false);
    expect(() => toPayload('save_memory', { content: 'password is hunter2' }, 'UTC')).toThrow();
  });
});

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('files', () => {
  it('goes by content, not by name', async () => {
    expect(await detectFile('report.pdf', png)).toMatchObject({ mime: 'image/png', kind: 'image' });
    await expect(detectFile('photo.png', Buffer.from('MZ\x90\x00\x03\x00\x00\x00'))).rejects.toMatchObject({ code: 'file_type' });
    // Kept to be read as source code, and never served as a page.
    expect((await detectFile('page.html', Buffer.from('<script>1</script>'))).mime).toBe('text/plain');
    await expect(detectFile('image.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).rejects.toMatchObject({ code: 'file_type' });
    await expect(detectFile('archive.docx', Buffer.from(zipSync({ 'a.txt': strToU8('hi') })))).rejects.toMatchObject({ code: 'file_type' });
  });
  it('rejects an archive that expands too far', async () => {
    const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
    const bomb = zipSync({ '[Content_Types].xml': strToU8(types), 'word/document.xml': new Uint8Array(130 * 1024 * 1024) }, { level: 1 });
    await expect(detectFile('bomb.docx', Buffer.from(bomb))).rejects.toMatchObject({ code: 'file_size' });
  });
  it('cleans names but keeps their language', () => {
    expect(safeName('../../etc/تقرير\u0000.pdf')).toBe('.. .. etc تقرير .pdf');
    expect(safeName('x'.repeat(300) + '.pdf')).toHaveLength(200);
  });
  it('extracts text and survives broken files and timeouts', async () => {
    expect(await extractDocument(Buffer.from('اسم,عدد\nقلم,3'), 'text/csv')).toMatchObject({ status: 'ready', text: 'اسم,عدد\nقلم,3', truncated: false });
    expect((await extractDocument(Buffer.from('%PDF-1.4 broken'), 'application/pdf')).status).toBe('failed');
    expect((await extractDocument(Buffer.from('x'), 'text/plain', null, 1)).status).toBe('failed');
  });
});

describe('passages', () => {
  const text = Array.from({ length: 200 }, (_, i) => `Paragraph ${i}. ${i === 150 ? 'The warranty covers the engine for ten years.' : 'Filler words about nothing in particular. '.repeat(5)}`).join('\n\n');
  it('splits without losing text', () => {
    expect(chunkText(text).join('')).toBe(text);
  });
  it('finds the passage that answers the question', async () => {
    const result = await selectPassages({ id: 'a', text }, 'How long is the engine warranty?', 6000);
    expect(result.partial).toBe(true);
    expect(result.text.length).toBeLessThan(6600);
    expect(result.text).toContain('ten years');
    expect(result.text.startsWith('Paragraph 0.')).toBe(true);
  });
  it('uses embeddings once per file and falls back when they fail', async () => {
    const embed = vi.fn(async (texts: string[]) => texts.map((t) => [t.includes('ten years') || t === 'q' ? 1 : 0]));
    expect((await selectPassages({ id: 'b', text }, 'q', 6000, embed)).text).toContain('ten years');
    const calls = embed.mock.calls.length;
    await selectPassages({ id: 'b', text }, 'q', 6000, embed);
    expect(embed.mock.calls.length).toBe(calls + 1);
    expect((await selectPassages({ id: 'c', text }, 'engine warranty', 6000, async () => { throw new Error(); })).text).toContain('ten years');
  });
});

describe('config', () => {
  const base = { SUPABASE_URL: 'http://x.test', SUPABASE_PUBLISHABLE_KEY: 'k'.repeat(20), SUPABASE_SECRET_KEY: 's'.repeat(20) };
  it('refuses the simulator in production and names missing variables', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', AI_MOCK: 'true' })).toThrow(/AI_MOCK/);
    expect(() => loadConfig({})).toThrow(/SUPABASE_URL/);
  });
  it('treats empty keys as absent', () => {
    expect(loadConfig({ ...base, ANTHROPIC_API_KEY: '' }).ANTHROPIC_API_KEY).toBeUndefined();
  });
});
