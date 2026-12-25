// Starts the API (with the built-in AI simulator) and the built web app for the browser tests.
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = path.join(import.meta.dirname, '../../..');
const require = createRequire(import.meta.url);
/** Set to the folder, such as /ai, to test the output of `npm run build:site` instead of the server. */
const SITE = process.env.SITE_BASE ?? '';
export const WEB = `http://localhost:3000${SITE}`;
/** Matches a page's address with or without a closing slash: at('home'), at('chat?c='). */
export const at = (page) => {
  const [name, query] = page.split('?');
  return new RegExp(`^${WEB}/${name}/?${query ? `\\?${query}.` : '$'}`);
};
export const API = 'http://localhost:4000';
export const MAIL = 'http://127.0.0.1:54324';

export function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    console.error('Playwright is missing. Run: npm install --no-save playwright && npx playwright install chromium');
    process.exit(1);
  }
}

export function supabaseEnv() {
  const out = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const value = (name) => new RegExp(`^${name}="(.*)"$`, 'm').exec(out)?.[1];
  return { url: value('API_URL'), publishable: value('PUBLISHABLE_KEY'), secret: value('SECRET_KEY') };
}

async function waitFor(url, child) {
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`Server for ${url} stopped`);
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${url} did not start`);
}

/** Pass `mobile` to serve the phone app's web export instead of the web app. */
export async function startStack(supabase, { mobile } = {}) {
  // Test servers that are already running, such as the Docker images.
  if (process.env.E2E_RUNNING) return () => {};
  const children = [];
  const start = (args, cwd, env) => {
    const child = spawn(process.execPath, args, { cwd: path.join(root, cwd), env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
    children.push(child);
    return child;
  };
  const stop = () => children.forEach((c) => c.kill());
  // Also when a test crashes this process, so no server is left behind.
  process.on('exit', stop);
  try {
    const api = start(['src/server.ts'], 'apps/api', {
      PORT: '4000', AI_MOCK: 'true', LOG_LEVEL: 'error', CORS_ORIGINS: new URL(WEB).origin,
      SUPABASE_URL: supabase.url, SUPABASE_PUBLISHABLE_KEY: supabase.publishable, SUPABASE_SECRET_KEY: supabase.secret,
    });
    const web = mobile
      ? start([path.join(root, 'apps/mobile/e2e/serve.mjs'), mobile, '3000'], '.', {})
      : SITE ? start([path.join(import.meta.dirname, 'serve-site.mjs'), SITE, '3000'], '.', {})
      : start([require.resolve('next/dist/bin/next'), 'start', '-p', '3000'], 'apps/web', { NEXT_TELEMETRY_DISABLED: '1' });
    await Promise.all([waitFor(`${API}/health`, api), waitFor(`${WEB}/login`, web)]);
  } catch (e) {
    stop();
    throw e;
  }
  return stop;
}

export async function admin(supabase, method, pathname, body) {
  const response = await fetch(`${supabase.url}${pathname}`, {
    method, headers: { apikey: supabase.secret, authorization: `Bearer ${supabase.secret}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`${method} ${pathname}: ${response.status} ${await response.text()}`);
  return response.json();
}

export const PASSWORD = 'Correct-horse-9';
export async function createUser(supabase, { locale = 'en', name = 'Lina Haddad' } = {}) {
  const email = `e2e-${crypto.randomUUID()}@example.com`;
  await admin(supabase, 'POST', '/auth/v1/admin/users', { email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name, locale } });
  return email;
}

/** Makes a local test account the platform owner, as an operator would, straight in the local database. */
export const makeOwner = (email) => sql(`delete from public.user_access where role = 'platform_owner'; select public.bootstrap_platform_owner(id) from auth.users where email = '${email}'`);
/** Runs SQL in the local database only, for what no client may do. */
export function sql(query) {
  execFileSync('docker', ['exec', 'supabase_db_whsto-ai', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qc', query]);
}

/** Reads the newest 6-digit code sent to an address by the local mail catcher. */
export async function mailedCode(email, after = 0) {
  for (let i = 0; i < 50; i++) {
    const { messages } = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json());
    if (messages.length > after) {
      const { Text, HTML } = await fetch(`${MAIL}/api/v1/message/${messages[0].ID}`).then((r) => r.json());
      const code = /\b\d{6}\b/.exec(Text || HTML.replace(/<style[\s\S]*?<\/style>|<[^>]+>|#\w{6}/g, ' '))?.[0];
      if (code) return code;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`No code arrived for ${email}`);
}

/** Puts back what administrators can change for everybody. */
export const resetPlatform = () => sql(`update public.app_settings set value = v.value from (values ('features', '{}'::jsonb), ('maintenance', 'false'), ('support_open', 'true'), ('wardrobe_off', '[]'),
  ('watermark', '{"corner": "bottom-right", "size": 1, "opacity": 0.9}')) v(key, value) where app_settings.key = v.key; delete from public.text_overrides; delete from public.announcements`);
