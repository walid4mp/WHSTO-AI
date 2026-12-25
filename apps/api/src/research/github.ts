import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { Config } from '../config.ts';
import { ok, type Db } from '../db.ts';
import { AppError } from '../errors.ts';

const API = 'https://api.github.com';
const MAX_FILE = 200_000;
const MAX_PATHS = 400;
const NAME = '[\\w.-]{1,100}';
const REPO = new RegExp(`^${NAME}/${NAME}$`);
export const PULL = new RegExp(`^(${NAME}/${NAME})#(\\d{1,9})$`);

/** Repositories named by their address in a text, as owner/name. */
export const reposIn = (text: string): string[] =>
  [...new Set([...text.matchAll(new RegExp(`https?://(?:www\\.)?github\\.com/(${NAME}/${NAME})`, 'gi'))].map((m) => m[1]!.replace(/\.git$/, '').replace(/\.+$/, '')))]
    .filter((r) => REPO.test(r) && !/^(features|orgs|topics|settings|marketplace|sponsors|login|about)\//i.test(r) && !r.split('/').some((p) => /^\.+$/.test(p)));

/** Seals small secrets with a key derived from the server's own. Changing that key only means connecting again. */
export function sealer(secret: string) {
  const key = Buffer.from(hkdfSync('sha256', secret, '', 'whsto github connection', 32));
  return {
    seal(text: string, owner: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(owner));
      const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
    },
    /** Null when it was changed, sealed for someone else, or sealed with another key. */
    open(sealed: string, owner: string): string | null {
      try {
        const data = Buffer.from(sealed, 'base64url');
        const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12)).setAAD(Buffer.from(owner)).setAuthTag(data.subarray(12, 28));
        return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
      } catch {
        return null;
      }
    },
  };
}

interface Granted { access_token?: string; refresh_token?: string; expires_in?: number; error?: string }

/** Reads GitHub for one person: public repositories for everyone, private ones after they connect their own account. */
export class GitHub {
  private readonly clientId: string | undefined;
  private readonly db: Db;
  private readonly box: ReturnType<typeof sealer>;
  private readonly fetch: typeof fetch;
  constructor(config: Pick<Config, 'GITHUB_APP_CLIENT_ID' | 'SUPABASE_SECRET_KEY'>, db: Db, fetcher: typeof fetch = fetch) {
    this.clientId = config.GITHUB_APP_CLIENT_ID;
    this.db = db;
    this.box = sealer(config.SUPABASE_SECRET_KEY);
    this.fetch = fetcher;
  }
  get canConnect() { return !!this.clientId; }

  private async login<T>(path: string, body: Record<string, string>): Promise<T> {
    const response = await this.fetch(`https://github.com/login/${path}`, {
      method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ client_id: this.clientId, ...body }), signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new AppError(502, 'github_failed');
    return await response.json() as T;
  }
  /** The person types the code on github.com, so no password or key passes through here. */
  async start(userId: string) {
    if (!this.clientId) throw new AppError(503, 'github_unavailable');
    const d = await this.login<{ device_code?: string; user_code: string; verification_uri: string; expires_in: number; interval: number }>('device/code', {});
    if (!d.device_code) throw new AppError(502, 'github_failed');
    return { handle: this.box.seal(d.device_code, userId), code: d.user_code, url: 'https://github.com/login/device', expires_in: d.expires_in, interval: Math.max(5, d.interval) };
  }
  async finish(userId: string, handle: string): Promise<{ state: 'waiting' | 'expired' | 'denied' | 'connected'; login: string | null }> {
    const device_code = this.box.open(handle, userId);
    if (!this.clientId || !device_code) throw new AppError(400, 'validation');
    const granted = await this.login<Granted>('oauth/access_token', { device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' });
    if (granted.error === 'authorization_pending' || granted.error === 'slow_down') return { state: 'waiting', login: null };
    if (granted.error === 'access_denied') return { state: 'denied', login: null };
    if (!granted.access_token) return { state: 'expired', login: null };
    const { login } = await (await this.call('/user', granted.access_token)).json() as { login: string };
    await this.keep(userId, login, granted);
    return { state: 'connected', login };
  }
  private async keep(userId: string, login: string, granted: Granted) {
    ok(await this.db.from('github_connections').upsert({
      user_id: userId, login, token: this.box.seal(granted.access_token!, userId),
      refresh_token: granted.refresh_token ? this.box.seal(granted.refresh_token, userId) : null,
      expires_at: granted.expires_in ? new Date(Date.now() + granted.expires_in * 1000).toISOString() : null,
    }).select('user_id'));
  }
  async connection(userId: string): Promise<string | null> {
    return (ok(await this.db.from('github_connections').select('login').eq('user_id', userId))[0]?.login as string | undefined) ?? null;
  }
  async disconnect(userId: string) {
    ok(await this.db.from('github_connections').delete().eq('user_id', userId).select('user_id'));
  }
  private async token(userId: string): Promise<string | null> {
    const row = ok(await this.db.from('github_connections').select('login, token, refresh_token, expires_at').eq('user_id', userId))[0];
    if (!row) return null;
    if (row.expires_at && Date.parse(row.expires_at) < Date.now() + 60_000) {
      const refresh_token = row.refresh_token && this.box.open(row.refresh_token, userId);
      const granted = refresh_token && this.clientId ? await this.login<Granted>('oauth/access_token', { grant_type: 'refresh_token', refresh_token }) : null;
      if (!granted?.access_token) return null;
      await this.keep(userId, row.login, granted);
      return granted.access_token;
    }
    return this.box.open(row.token, userId);
  }

  private async call(path: string, token: string | null, init: { method?: string; body?: string } = {}): Promise<Response> {
    const response = await this.fetch(`${API}${path}`, {
      ...init, redirect: 'follow', signal: AbortSignal.timeout(15_000),
      headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'WHSTO-AI', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    if (response.ok) return response;
    if (response.status === 404) throw new AppError(404, 'github_not_found');
    throw new AppError(502, response.status === 403 || response.status === 429 ? 'github_limit' : 'github_failed');
  }
  private async read<T>(userId: string, path: string): Promise<T> {
    return await (await this.call(path, await this.token(userId))).json() as T;
  }

  /** What a repository is and which files it has. */
  async files(userId: string, repo: string, folder = ''): Promise<string> {
    const about = await this.read<{ description: string | null; default_branch: string; language: string | null; private: boolean }>(userId, `/repos/${repo}`);
    const { tree, truncated } = await this.read<{ tree: { path: string; type: string; size?: number }[]; truncated: boolean }>(userId, `/repos/${repo}/git/trees/${encodeURIComponent(about.default_branch)}?recursive=1`);
    const inside = folder.replace(/^\/+|\/+$/g, '');
    const all = tree.filter((f) => f.type === 'blob' && (!inside || f.path.startsWith(`${inside}/`)));
    // Installed packages and built files say little about a project.
    const own = all.filter((f) => !/(^|\/)(node_modules|vendor|dist|build|\.git|\.next|target|__pycache__)\//.test(f.path));
    return `${repo}: ${about.description ?? 'no description'}\nMain language: ${about.language ?? 'unknown'}. Branch: ${about.default_branch}.\n${own.length} files${truncated || own.length > MAX_PATHS ? ', of which some are' : ''}:\n${own.slice(0, MAX_PATHS).map((f) => `${f.path} (${f.size ?? 0})`).join('\n')}${own.length > MAX_PATHS ? '\nAsk for one folder to see the rest.' : ''}`;
  }
  async file(userId: string, repo: string, path: string): Promise<string> {
    const at = path.replace(/^\/+/, '').split('/');
    if (at.some((p) => p === '..' || p === '.')) throw new AppError(400, 'validation');
    const found = await this.read<{ type?: string; size?: number; encoding?: string; content?: string } | unknown[]>(userId, `/repos/${repo}/contents/${at.map(encodeURIComponent).join('/')}`);
    if (Array.isArray(found) || !('type' in found) || found.type !== 'file') return 'That is a folder. Use github_files to list it.';
    if (found.encoding !== 'base64' || (found.size ?? 0) > MAX_FILE) return 'This file is too large to read.';
    const data = Buffer.from(found.content ?? '', 'base64');
    if (data.includes(0)) return 'This is not a text file.';
    return data.toString('utf8');
  }
  async pull(userId: string, repo: string, number: number): Promise<string> {
    const [about, files] = await Promise.all([
      this.read<{ title: string; body: string | null; state: string; merged: boolean; additions: number; deletions: number; changed_files: number; base: { ref: string }; head: { ref: string } }>(userId, `/repos/${repo}/pulls/${number}`),
      this.read<{ filename: string; status: string; patch?: string }[]>(userId, `/repos/${repo}/pulls/${number}/files?per_page=100`),
    ]);
    return `Pull request ${repo}#${number}: ${about.title}\nState: ${about.merged ? 'merged' : about.state}. ${about.head.ref} into ${about.base.ref}. ${about.changed_files} files, +${about.additions} -${about.deletions}.\n\n${about.body ?? ''}\n\n` +
      files.map((f) => `--- ${f.filename} (${f.status})\n${f.patch ?? '(no text changes shown)'}`).join('\n\n');
  }
  /** Runs only after the person approved exactly this text. */
  async comment(userId: string, target: string, body: string): Promise<{ url: string }> {
    const [, repo, number] = PULL.exec(target) ?? [];
    const token = await this.token(userId);
    if (!repo || !token) throw new AppError(409, 'github_not_connected');
    const { html_url } = await (await this.call(`/repos/${repo}/issues/${number}/comments`, token, { method: 'POST', body: JSON.stringify({ body }) })).json() as { html_url: string };
    return { url: html_url };
  }
}
