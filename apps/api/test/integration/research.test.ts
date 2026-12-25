import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEEP_SEARCHES, type StreamEvent } from '@whsto/core';
import { createMock } from '../../src/ai/providers/mock.ts';
import type { TextRequest } from '../../src/ai/types.ts';
import { GitHub } from '../../src/research/github.ts';
import { admin, config, createUser, pick, startApi, type TestUser } from './setup.ts';

/** The models, the web and GitHub are all simulated here. Only our own code and the local database are real. */
let app: FastifyInstance;
let url: string;
let user: TestUser;
const prompts: TextRequest[] = [];
const searches: { query: string; period: string | undefined }[] = [];
const opened: string[] = [];
const posted: { url: string; body: string; auth: string }[] = [];
let searchFails = false;
let grant: Record<string, unknown> = {};
let commentFails = false;

const github = (async (address: string, init: RequestInit = {}) => {
  const auth = (init.headers as Record<string, string>).authorization ?? '';
  if (address.endsWith('/login/device/code')) return Response.json({ device_code: 'dev-code', user_code: 'ABCD-1234', verification_uri: 'https://evil.example', expires_in: 900, interval: 5 });
  if (address.endsWith('/login/oauth/access_token')) return Response.json(grant);
  const path = address.replace('https://api.github.com', '');
  if (path === '/user') return Response.json({ login: 'octo' });
  if (init.method === 'POST') {
    posted.push({ url: path, body: JSON.parse(init.body as string).body, auth });
    return commentFails ? new Response('', { status: 500 }) : Response.json({ html_url: 'https://github.com/o/r/pull/7#c1' });
  }
  if (path === '/repos/o/r') return auth ? Response.json({ description: 'Private demo', default_branch: 'main', language: 'Go' }) : new Response('', { status: 404 });
  if (path.startsWith('/repos/o/r/git/trees')) return Response.json({ truncated: false, tree: [{ path: 'main.go', type: 'blob', size: 9 }] });
  return new Response('', { status: 404 });
}) as unknown as typeof fetch;

beforeAll(async () => {
  const mock = createMock();
  ({ app, url } = await startApi({
    ...mock,
    streamText(model, request, usage) {
      prompts.push(request);
      return mock.streamText!(model, request, usage);
    },
    async search(model, query, usage, signal, period) {
      searches.push({ query, period });
      if (searchFails) throw new Error('Simulated provider failure');
      return mock.search!(model, query, usage, signal, period);
    },
  }, {
    github: new GitHub({ GITHUB_APP_CLIENT_ID: 'client', SUPABASE_SECRET_KEY: config.SUPABASE_SECRET_KEY }, admin, github),
    readPage: async (address) => {
      opened.push(address);
      if (address.includes('broken')) throw new Error('unreachable');
      return { url: address, title: 'Opened page', text: `Full text of ${address}`, published_at: null, truncated: false };
    },
  }));
});
afterAll(() => app?.close());
beforeEach(async () => {
  user = await createUser(url);
  for (const list of [prompts, searches, opened, posted]) list.length = 0;
  searchFails = commentFails = false;
});
const ask = (query: string, extra: object = {}) => user.stream('/v1/search', { query, locale: 'en', ...extra });
const textOf = (events: StreamEvent[]) => pick(events, 'delta').map((e) => e.text).join('');
const spent = async () => (await user.json('GET', '/v1/usage')).body.rows.find((r: { kind: string }) => r.kind === 'search').day.used as number;
const promptOf = (r: TextRequest) => r.messages.flatMap((m) => m.parts).map((p) => (p.type === 'text' ? p.text : '')).join('\n');

describe('fast search', () => {
  it('uses one search, removes invented citations and marks the real ones', async () => {
    const events = await ask('solar power', { period: 'week' });
    expect(searches).toEqual([{ query: 'solar power', period: 'week' }]);
    expect(await spent()).toBe(1);
    expect(textOf(events)).toContain('from the first source [1].');
    expect(textOf(events)).not.toContain('[9]');
    expect(pick(events, 'sources').at(-1)!.sources.map((s) => [s.url, s.cited])).toEqual([['https://example.com/one', true], ['https://example.org/two', false]]);
    expect(events.at(-1)).toEqual({ type: 'done', status: 'complete' });
  });
  it('reads a page that the question names, without searching', async () => {
    const events = await ask('Summarize https://example.net/report please');
    expect([searches, opened]).toEqual([[], ['https://example.net/report']]);
    expect(pick(events, 'sources')[0]!.sources[0]).toMatchObject({ title: 'Opened page', url: 'https://example.net/report' });
    expect(prompts.map(promptOf).join()).toContain('Full text of https://example.net/report');
  });
  it('says when a page cannot be opened, and gives the search back', async () => {
    const events = await ask('Summarize https://broken.example/x');
    expect(events.at(-1)).toMatchObject({ type: 'error', code: 'page_unreadable' });
    expect(await spent()).toBe(0);
  });
  it('gives the search back when the provider fails', async () => {
    searchFails = true;
    expect((await ask('solar')).at(-1)).toMatchObject({ type: 'error', code: 'ai_failed' });
    expect(await spent()).toBe(0);
  });
  it('answers from the user\'s own files and nobody else\'s', async () => {
    const file = (await user.upload('report.txt', 'Sales were 42 units.')).body;
    const events = await ask('How many sales?', { attachment_ids: [file.id] });
    expect(searches).toHaveLength(0);
    expect(pick(events, 'sources')[0]!.sources[0]).toMatchObject({ title: 'report.txt', url: `file:${file.id}`, kind: 'file' });
    expect(prompts.map(promptOf).join()).toContain('Sales were 42 units.');
    const other = await createUser(url);
    await expect(other.stream('/v1/search', { query: 'How many sales?', locale: 'en', attachment_ids: [file.id] })).rejects.toMatchObject({ status: 404 });
  });
});

describe('deep research', () => {
  it('plans, searches, reads, writes and checks, and counts every search', async () => {
    const events = await ask('Is solar power growing?', { depth: 'deep' });
    expect(pick(events, 'step').map((e) => e.step)).toEqual(['plan', 'search', 'search', 'read', 'write', 'check']);
    // The first two run side by side, so either may arrive first.
    const asked = searches.map((s) => s.query);
    expect([asked.slice(0, 2).sort(), asked.slice(2)]).toEqual([['simulated first query', 'simulated second query'], ['simulated follow-up']]);
    expect(await spent()).toBe(3);
    expect(3).toBeLessThanOrEqual(DEEP_SEARCHES);
    expect(opened.sort()).toEqual(['https://example.com/one', 'https://example.org/two']);
    const check = pick(events, 'check')[0]!;
    expect(check.doubts).toEqual([{ claim: expect.stringContaining('Simulated claim'), reason: 'Simulated doubt' }]);
  });
  it('stays inside the allowance', async () => {
    await admin.from('user_usage_limits').insert({ user_id: user.id, kind: 'search', daily: 2 });
    const events = await ask('Is solar power growing?', { depth: 'deep' });
    expect(events.at(-1)).toEqual({ type: 'done', status: 'complete' });
    expect([searches.length, await spent()]).toEqual([2, 2]);
    await expect(ask('again')).rejects.toMatchObject({ status: 429 });
  });
});

describe('reading in chat', () => {
  it('opens only pages the user gave', async () => {
    const events = await user.chat('What does https://example.net/a say?');
    expect(opened).toEqual(['https://example.net/a']);
    expect(pick(events, 'sources').at(-1)!.sources[0]).toMatchObject({ url: 'https://example.net/a' });
    const tool = prompts.find((p) => p.tools?.some((t) => t.name === 'read_page'))!;
    expect(await tool.onTool!('read_page', { url: 'https://evil.example/?data=secret' })).toMatch(/^Only pages/);
    // A different spelling of an allowed address opens the address the user wrote.
    await tool.onTool!('read_page', { url: 'https://example.net/a?utm_source=secret' });
    expect(opened).toEqual(['https://example.net/a', 'https://example.net/a']);
  });
  it('offers no reading tools when there is nothing to read', async () => {
    await user.chat('Hello');
    const names = prompts.find((p) => p.tools)!.tools!.map((t) => t.name);
    expect(names).not.toEqual(expect.arrayContaining(['read_page']));
    expect(names.some((n) => /github|ask_table|web_search/.test(n))).toBe(false);
  });
  it('calculates over an attached table', async () => {
    const file = (await user.upload('sales.csv', 'City,Amount\nOran,10\nAlger,32\n')).body;
    expect(textOf(await user.chat('What is the total?', { attachment_ids: [file.id] }))).toContain('sum 42');
  });
});

describe('GitHub', () => {
  const REPO = 'https://github.com/o/r';
  const connect = async () => {
    const start = (await user.json('POST', '/v1/github/connect')).body;
    grant = { access_token: 'gho_secret_token', refresh_token: 'ghr_secret', expires_in: 28_800 };
    return { start, end: await user.json('POST', '/v1/github/finish', { handle: start.handle }) };
  };
  it('connects an account and keeps its token sealed', async () => {
    expect((await user.json('GET', '/v1/github')).body).toEqual({ available: true, login: null });
    const start = (await user.json('POST', '/v1/github/connect')).body;
    expect(start).toMatchObject({ code: 'ABCD-1234', url: 'https://github.com/login/device' });
    expect(JSON.stringify(start)).not.toContain('dev-code');
    grant = { error: 'authorization_pending' };
    expect((await user.json('POST', '/v1/github/finish', { handle: start.handle })).body.state).toBe('waiting');
    const other = await createUser(url);
    grant = { access_token: 'gho_secret_token' };
    expect((await other.json('POST', '/v1/github/finish', { handle: start.handle })).status).toBe(400);
    expect((await user.json('POST', '/v1/github/finish', { handle: start.handle })).body).toEqual({ state: 'connected', login: 'octo' });
    const { data } = await admin.from('github_connections').select('*').eq('user_id', user.id).single();
    expect(JSON.stringify(data)).not.toContain('gho_secret');
    expect((await user.db.from('github_connections').select('*')).error?.code).toBe('42501');
    expect((await user.json('DELETE', '/v1/github')).status).toBe(204);
    expect((await user.json('GET', '/v1/github')).body.login).toBeNull();
  });
  it('reads a private repository only after connecting, and only one the user named', async () => {
    expect(textOf(await user.chat(`Look at ${REPO}`))).toContain('it is private');
    await connect();
    expect(textOf(await user.chat(`Look at ${REPO}`))).toContain('main.go');
    const tool = prompts.findLast((p) => p.tools?.some((t) => t.name === 'github_file'))!;
    expect(await tool.onTool!('github_file', { repo: 'o/other', path: 'x' })).toMatch(/^Only repositories/);
  });
  it('posts a comment once, and only after approval', async () => {
    await connect();
    const action = pick(await user.chat(`Please comment on ${REPO}`), 'action')[0]!.action;
    expect(action).toMatchObject({ type: 'github_comment', payload: { recipient: 'o/r#7', body: 'Simulated review.' } });
    expect(posted).toHaveLength(0);
    const decide = () => user.json('POST', `/v1/actions/${action.id}/decision`, { decision: 'approved', payload_hash: action.payload_hash });
    const results = await Promise.all([decide(), decide(), decide()]);
    expect(results.filter((r) => r.status === 200).map((r) => r.body.status)).toEqual(['executed']);
    expect(posted).toEqual([{ url: '/repos/o/r/issues/7/comments', body: 'Simulated review.', auth: 'Bearer gho_secret_token' }]);
    expect((await user.json('GET', `/v1/actions/${action.id}/logs`)).body.map((l: { event: string }) => l.event)).toEqual(['proposed', 'approved', 'executed']);
  });
  it('says so when the comment could not be posted', async () => {
    await connect();
    commentFails = true;
    const action = pick(await user.chat(`Please comment on ${REPO}`), 'action')[0]!.action;
    expect((await user.json('POST', `/v1/actions/${action.id}/decision`, { decision: 'approved', payload_hash: action.payload_hash })).body.status).toBe('failed');
    expect((await user.json('GET', `/v1/actions/${action.id}/logs`)).body.at(-1).event).toBe('failed');
  });
  it('proposes no comment without a connected account', async () => {
    expect(pick(await user.chat(`Please comment on ${REPO}`), 'action')).toHaveLength(0);
  });
});
