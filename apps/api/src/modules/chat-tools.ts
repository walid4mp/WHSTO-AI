import { z } from 'zod';
import { TABLE_TYPES, type Source } from '@whsto/core';
import type { CallContext } from '../ai/router.ts';
import type { ToolSpec } from '../ai/types.ts';
import { consume, release, type Charge } from '../context.ts';
import { ok, type Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { askTable, COMPARISONS, TABLE_OPERATIONS, tablesIn } from '../files/table.ts';
import { reposIn } from '../research/github.ts';
import { linksIn } from '../research/page.ts';
import { canonical, kindOf, rank } from '../research/rank.ts';
import { formatHits } from './studio.ts';
import type { FastifyInstance } from 'fastify';

const MAX_SEARCHES = 3;
const MAX_READS = 6;
const MAX_GITHUB = 25;
const MAX_RESULT = 30_000;

const string = (description: string) => ({ type: 'string', description });
const SPECS = {
  web_search: { name: 'web_search', description: 'Search the web. Returns numbered results with titles, dates and extracts.', schema: { properties: { query: string('What to search for') }, required: ['query'] } },
  read_page: {
    name: 'read_page', description: 'Open one web page or PDF and read its text. Only pages the user gave, or that a search returned, can be opened.',
    schema: { properties: { url: string('The full address') }, required: ['url'] },
  },
  ask_table: {
    name: 'ask_table', description: 'Calculate exactly over an attached CSV or Excel file. Start with describe to see its columns.',
    schema: {
      properties: {
        file: string('Name of the attached file'), sheet: string('Sheet name, for Excel files with several'),
        operation: { type: 'string', enum: [...TABLE_OPERATIONS] }, column: string('Column to calculate'), group_by: string('Column to group by'),
        where: { type: 'array', description: 'Keep only rows that match all of these', items: { type: 'object', properties: { column: { type: 'string' }, is: { type: 'string', enum: [...COMPARISONS] }, value: { type: 'string' } }, required: ['column', 'is', 'value'] } },
      },
      required: ['file', 'operation'],
    },
  },
  github_files: { name: 'github_files', description: 'List the files of a GitHub repository the user named.', schema: { properties: { repo: string('owner/name'), folder: string('Only this folder') }, required: ['repo'] } },
  github_file: { name: 'github_file', description: 'Read one text file of a GitHub repository the user named.', schema: { properties: { repo: string('owner/name'), path: string('Path of the file') }, required: ['repo', 'path'] } },
  github_pull: { name: 'github_pull', description: 'Read a pull request of a repository the user named: its description and changes.', schema: { properties: { repo: string('owner/name'), number: { type: 'integer' } }, required: ['repo', 'number'] } },
} as const satisfies Record<string, ToolSpec>;

const text = z.string().trim().min(1).max(500);
const INPUT = {
  web_search: z.object({ query: z.string().trim().min(1).transform((q) => q.slice(0, 400)) }),
  read_page: z.object({ url: z.string().max(2000) }),
  ask_table: z.object({
    file: text, sheet: text.optional().catch(undefined), operation: z.enum(TABLE_OPERATIONS), column: text.optional().catch(undefined), group_by: text.optional().catch(undefined),
    where: z.array(z.object({ column: text, is: z.enum(COMPARISONS), value: z.coerce.string().max(500) })).max(8).optional().catch(undefined),
  }),
  github_files: z.object({ repo: text, folder: z.string().max(500).optional().catch(undefined) }),
  github_file: z.object({ repo: text, path: text }),
  github_pull: z.object({ repo: text, number: z.coerce.number().int().positive() }),
};
type Name = keyof typeof SPECS;

/** The tools that only read. Each can reach no more than what the user brought into this conversation. */
export async function readingTools(app: FastifyInstance, db: Db, conversationId: string, ctx: CallContext, options: { search: boolean; onSources: (sources: Source[]) => void }) {
  const { ai, readPage, github } = app.services;
  const [said, linked] = await Promise.all([
    db.from('messages').select('content').eq('conversation_id', conversationId).eq('role', 'user').order('created_at', { ascending: false }).limit(40),
    db.from('message_attachments').select('attachments!inner(id, name, mime, status), messages!inner(conversation_id)').eq('messages.conversation_id', conversationId).in('attachments.mime', TABLE_TYPES).eq('attachments.status', 'ready'),
  ]);
  const words = ok(said).map((m) => m.content as string).join('\n');
  const files = (ok(linked) as unknown as { attachments: { id: string; name: string; mime: string } }[]).map((l) => l.attachments);
  const repos = new Map(reposIn(words).map((r) => [r.toLowerCase(), r]));
  // Without this list, a page could tell the model to put private words into an address and open it.
  // The address opened is the one kept here, never the model's own spelling of it.
  const pages = new Map(linksIn(words).map((l) => [canonical(l), l]));
  const sources: Source[] = [];
  const used = { search: 0, read: 0, github: 0 };

  const names: Name[] = [
    ...(options.search ? ['web_search'] as const : []), ...(options.search || pages.size ? ['read_page'] as const : []),
    ...(files.length ? ['ask_table'] as const : []), ...(repos.size ? ['github_files', 'github_file', 'github_pull'] as const : []),
  ];

  const run = async (name: Name, input: unknown): Promise<string> => {
    const parsed = INPUT[name].safeParse(input);
    if (!parsed.success) return `The input was wrong: ${parsed.error.issues.map((i) => i.path.join('.') || i.message).join(', ')}.`;
    const value = parsed.data;
    if ('query' in value) {
      if (++used.search > MAX_SEARCHES) return 'No more searches are allowed for this message. Answer with what you have.';
      let charge: Charge;
      try {
        charge = await consume(app, ctx.userId, 'search');
      } catch {
        return 'The user has reached their web search limit. Say so, and answer without searching.';
      }
      try {
        const result = await ai.search(value.query, { ...ctx, task: 'search' });
        const known = new Set(sources.map((s) => canonical(s.url)));
        const hits = rank([result.hits], value.query, { limit: 6 }).filter((h) => !known.has(canonical(h.url)));
        const answer = formatHits({ ...result, hits }, sources.length);
        sources.push(...hits);
        for (const h of hits) pages.set(canonical(h.url), h.url);
        options.onSources(sources);
        return answer;
      } catch {
        await release(app, ctx.userId, charge);
        return 'The search failed. Tell the user you could not check the web.';
      }
    }
    if ('url' in value) {
      const address = pages.get(canonical(value.url));
      if (!address) return 'Only pages the user gave, or that a search returned, can be opened.';
      if (++used.read > MAX_READS) return 'No more pages can be opened for this message.';
      const page = await readPage(address, ctx.signal).catch((error: unknown) => {
        if (ctx.signal.aborted) throw error;
        return null;
      });
      if (!page) return 'The page could not be opened. Tell the user, and do not guess what it says.';
      let at = sources.findIndex((s) => canonical(s.url) === canonical(value.url));
      if (at < 0) {
        at = sources.push({ title: page.title, url: page.url, snippet: page.text.slice(0, 300), published_at: page.published_at, kind: kindOf(page.url) }) - 1;
        options.onSources(sources);
      }
      return `<page number="${at + 1}">\n${page.title}\nPublished: ${page.published_at ?? 'unknown'}\n${page.text.slice(0, MAX_RESULT)}\n</page>\nCite it as [${at + 1}].`;
    }
    if ('operation' in value) {
      const file = files.find((f) => f.name.toLowerCase() === value.file.toLowerCase()) ?? (files.length === 1 ? files[0] : undefined);
      if (!file) return `There is no table with that name. Tables: ${files.map((f) => f.name).join(', ')}`;
      const row = ok(await db.from('attachments').select('extracted_text, truncated').eq('id', file.id).single());
      return askTable(tablesIn(row.extracted_text ?? '', file.mime), value) + (row.truncated ? '\nThe file is longer than what could be read, so this covers only its first part. Say so.' : '');
    }
    const repo = repos.get(value.repo.toLowerCase());
    if (!repo) return `Only repositories the user gave the address of can be read: ${[...repos.values()].join(', ')}`;
    if (++used.github > MAX_GITHUB) return 'No more files can be read for this message. Answer with what you have, and say what you did not read.';
    try {
      const found = 'path' in value ? await github.file(ctx.userId, repo, value.path) : 'number' in value ? await github.pull(ctx.userId, repo, value.number) : await github.files(ctx.userId, repo, value.folder);
      return found.length > MAX_RESULT ? `${found.slice(0, MAX_RESULT)}\n[The rest was cut off.]` : found;
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      return error.code === 'github_not_found' ? 'Not found. It does not exist, or it is private and the user has not connected a GitHub account that can see it, which is done in Settings.'
        : error.code === 'github_limit' ? 'GitHub refused for now because of its limits. Tell the user to try later, or to connect their GitHub account in Settings.' : 'GitHub could not be reached.';
    }
  };
  return {
    sources, specs: names.map((n): ToolSpec => SPECS[n]), has: (name: string): name is Name => (names as string[]).includes(name), run,
    tables: files.length > 0, pages: names.includes('read_page'), github: repos.size > 0, repos,
  };
}
