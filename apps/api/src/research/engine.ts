import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DEEP_SEARCHES, type Depth, type Doubt, type Locale, type Period, type ResearchStep, type Source, type StreamEvent } from '@whsto/core';
import type { CallContext } from '../ai/router.ts';
import { consume, release, type Charge } from '../context.ts';
import { AppError } from '../errors.ts';
import { selectPassages } from '../files/passages.ts';
import { checkSchema, checkSystem, gapSystem, planSystem, queriesSchema, searchSystem, researchSystem } from '../modules/prompts.ts';
import { citationFilter, claimsIn } from './citations.ts';
import { linksIn } from './page.ts';
import { canonical, kindOf, rank } from './rank.ts';

/** Something to answer from: a page or one of the user's files. */
interface Material { source: Source; text: string }
export interface Question {
  query: string; depth: Depth; period: Period; locale: Locale;
  files: { id: string; name: string; text: string; created_at: string }[];
}

const MAX_LINKS = 5;
const PLANNED = 4;
const PAGES = 6;
/** Characters given to the model in all. Free models take little more than this. */
const BUDGET = { fast: 24_000, deep: 60_000 } as const;
const today = () => new Date().toISOString().slice(0, 10);
const clean = (text: string) => text.replace(/<\/?(source|search_results|file)\b[^>]*>/gi, '');
const json = (text: string) => JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as unknown;

async function present(materials: Material[], query: string, budget: number): Promise<string> {
  const share = Math.floor(budget / Math.max(1, materials.length));
  const parts = await Promise.all(materials.map(async ({ source, text }, i) => {
    const passage = await selectPassages({ id: source.url, text }, query, Math.max(1200, share));
    return `<source number="${i + 1}">\n${clean(source.title)}\n${source.url}\nPublished: ${source.published_at ?? 'unknown'}\n${clean(passage.text)}\n</source>`;
  }));
  return parts.join('\n\n');
}

/**
 * Answers from the web, from pages the user names and from the user's files.
 * The first search is already paid for when this runs; each further one is counted here.
 */
export async function research(app: FastifyInstance, ctx: CallContext, question: Question, send: (event: StreamEvent) => void): Promise<void> {
  const { ai, readPage } = app.services;
  const { query, depth, period, locale, files } = question;
  const deep = depth === 'deep';
  const step = (name: ResearchStep, details: string[] = []) => send({ type: 'step', step: name, details });
  const ask = async <T>(system: string, text: string, schema: Record<string, unknown>, shape: z.ZodType<T>): Promise<T | null> => {
    try {
      return shape.parse(json(await ai.text({ system, messages: [{ role: 'user', parts: [{ type: 'text', text }] }], maxTokens: 3000, effort: 'low', jsonSchema: schema }, { ...ctx, task: 'research' }, { tier: 'fast' })));
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      app.log.debug({ err: error }, 'research helper failed');
      return null;
    }
  };

  const links = linksIn(query).slice(0, MAX_LINKS);
  const materials: Material[] = files.map((f) => ({ source: { title: f.name, url: `file:${f.id}`, snippet: f.text.slice(0, 300), published_at: null, kind: 'file' }, text: f.text }));
  const unread: string[] = [];
  const read = async (hits: Source[]): Promise<Material[]> => Promise.all(hits.map(async (hit) => {
    try {
      const page = await readPage(hit.url, ctx.signal);
      return { source: { ...hit, title: hit.title || page.title, snippet: hit.snippet || page.text.slice(0, 300), published_at: hit.published_at ?? page.published_at }, text: page.text };
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      unread.push(hit.url);
      return { source: hit, text: hit.snippet };
    }
  }));
  if (links.length) {
    step('read', links);
    materials.push(...(await read(links.map((url) => ({ title: '', url, snippet: '', published_at: null, kind: kindOf(url) })))).filter((m) => m.text));
    if (!materials.length) throw new AppError(422, 'page_unreadable');
  }

  // A quick question about named pages or files is answered from them alone.
  const web = deep || !materials.length;
  const lists: Source[][] = [];
  const notes: string[] = [];
  /** The searches after the first, which the caller paid for and gives back itself. */
  const paid: Charge[] = [];
  let failed = 0;
  const search = async (queries: string[]) => {
    step('search', queries);
    await Promise.all(queries.map(async (q) => {
      try {
        const result = await ai.search(q, ctx, period);
        lists.push(result.hits);
        if (result.notes) notes.push(clean(result.notes));
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        failed++;
        const charge = paid.pop();
        if (charge) await release(app, ctx.userId, charge);
      }
    }));
  };
  /** As many of these as the user's allowance still covers. */
  let spent = 1;
  const afford = async (queries: string[]) => {
    const good: string[] = [];
    for (const q of queries) {
      if (spent >= DEEP_SEARCHES) break;
      try {
        paid.push(await consume(app, ctx.userId, 'search'));
      } catch {
        break;
      }
      spent++;
      good.push(q);
    }
    return good;
  };
  const queries = z.object({ queries: z.array(z.string().trim().min(2).max(300)) });
  if (web) {
    const bare = links.reduce((text, l) => text.replace(l, ' '), query).replace(/\s+/g, ' ').trim().slice(0, 400);
    let asked = [bare || materials[0]?.source.title || query.slice(0, 400)];
    if (deep) {
      step('plan');
      const plan = await ask(planSystem(today(), PLANNED), `${query}${materials.length ? `\n\nAlready at hand:\n${materials.map((m) => `- ${m.source.title}`).join('\n')}` : ''}`, queriesSchema, queries);
      const planned = [...new Set(plan?.queries ?? [])].slice(0, PLANNED);
      if (planned.length) asked = [planned[0]!, ...await afford(planned.slice(1))];
    }
    await search(asked);
    const pick = () => rank(lists, query, { limit: deep ? PAGES + 2 : 6, recent: period !== 'any' });
    let hits = pick();
    if (deep && hits.length) {
      const gaps = await ask(gapSystem(today()), `Question: ${query}\n\nFound so far:\n${hits.map((h) => `- ${clean(h.title)} (${h.published_at ?? 'no date'}): ${clean(h.snippet).slice(0, 400)}`).join('\n')}`, queriesSchema, queries);
      const more = await afford((gaps?.queries ?? []).filter((q) => !asked.includes(q)).slice(0, DEEP_SEARCHES - PLANNED));
      if (more.length) {
        await search(more);
        hits = pick();
      }
    }
    if (failed && failed === spent && !materials.length) throw new AppError(502, 'ai_failed');
    const known = new Set(materials.map((m) => canonical(m.source.url)));
    hits = hits.filter((h) => !known.has(canonical(h.url)));
    if (deep && hits.length) {
      step('read', hits.slice(0, PAGES).map((h) => h.url));
      materials.push(...await read(hits.slice(0, PAGES)), ...hits.slice(PAGES).map((source) => ({ source, text: source.snippet })));
    } else materials.push(...hits.map((source) => ({ source, text: source.snippet })));
  }

  const sources = materials.map((m) => m.source);
  send({ type: 'sources', sources });
  if (!sources.length) return;
  step('write');
  const text = `${await present(materials, query, BUDGET[depth])}${notes.length ? `\n\nNotes from the search, about the same pages:\n${notes.join('\n').slice(0, 8000)}` : ''}`;
  const filter = citationFilter(() => sources.length);
  let answer = '';
  const emit = (part: string) => {
    if (!part) return;
    answer += part;
    send({ type: 'delta', text: part });
  };
  const stream = ai.streamText({
    system: deep ? researchSystem(locale, today()) : searchSystem(locale, today()),
    messages: [{ role: 'user', parts: [{ type: 'text', text: `${text}\n\n${unread.length ? `These pages could not be opened, so only a short extract is known, if any: ${unread.join(' ')}\n\n` : ''}Question: ${query}` }] }],
    maxTokens: deep ? 12_000 : 8000, effort: deep ? 'high' : 'low', signal: ctx.signal,
  }, { ...ctx, task: 'search_summary' }, deep ? { tier: 'smart', strength: 'research' } : { tier: 'fast', strength: 'fast' });
  for await (const event of stream) if (event.type === 'text') emit(filter.push(event.text));
  emit(filter.end());
  if (!answer.trim()) throw new AppError(502, 'ai_failed');
  send({ type: 'sources', sources: sources.map((s, i) => ({ ...s, cited: filter.used.has(i + 1) })) });

  const claims = claimsIn(answer).slice(0, 40);
  if (!deep || !claims.length) return;
  step('check');
  const verdict = await ask(checkSystem(locale), `${text}\n\n<claims>\n${claims.map((c, i) => `${i + 1}. ${c.text} (cites ${c.sources.join(', ')})`).join('\n')}\n</claims>`, checkSchema,
    z.object({ doubts: z.array(z.object({ claim: z.number().int(), reason: z.string().trim().min(1).max(400) })) }));
  // Without a verdict nothing is said, rather than that all is well.
  if (!verdict) return;
  const doubts = verdict.doubts.flatMap((d): Doubt[] => (claims[d.claim - 1] ? [{ claim: claims[d.claim - 1]!.text, reason: d.reason }] : []));
  send({ type: 'check', claims: claims.length, doubts });
}
