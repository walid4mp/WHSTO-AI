// Builds the web app as plain files for a folder of another website (GitHub Pages, any static host).
//   SITE_BASE=/ai NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=… NEXT_PUBLIC_API_URL=… npm run build:site
// The result is apps/web/out. Upload its contents as that folder.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const web = path.join(import.meta.dirname, '..');
const base = process.env.SITE_BASE;
if (!base || !/^\/[\w-]+$/.test(base)) throw new Error('Set SITE_BASE to the folder, such as /ai');
const [supabase, api] = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_API_URL'].map((name) => {
  if (!process.env[name]) throw new Error(`Set ${name}`);
  return new URL(process.env[name]).origin;
});
// Only when the server keeps files in Cloudflare R2.
const files = process.env.NEXT_PUBLIC_FILES_URL ? new URL(process.env.NEXT_PUBLIC_FILES_URL).origin : '';

// The proxy only runs on a Next server, and Next refuses to export with one present.
const proxy = path.join(web, 'src/proxy.ts');
const parked = path.join(web, 'src/proxy.ts.parked');
renameSync(proxy, parked);
try {
  execFileSync(process.execPath, [createRequire(import.meta.url).resolve('next/dist/bin/next'), 'build'], { cwd: web, stdio: 'inherit' });
} finally {
  renameSync(parked, proxy);
}

// The same policy as src/proxy.ts, with a hash for each inline script in place of the nonce.
const out = path.join(web, 'out');
if (!existsSync(out)) throw new Error('Nothing was exported');
let pages = 0;
for (const file of readdirSync(out, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(path.join(out, file), 'utf8');
  const hashes = new Set([...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`));
  const csp = [
    "default-src 'self'", `script-src 'self' ${[...hashes].join(' ')}`, "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${supabase} ${files}`, `media-src 'self' blob: ${supabase} ${files}`, "font-src 'self'", `connect-src 'self' ${supabase} ${api} ${files}`,
    "object-src 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; ');
  const next = html.replace(/<head[^>]*>/, (head) => `${head}<meta http-equiv="Content-Security-Policy" content="${csp}"/><meta name="referrer" content="strict-origin-when-cross-origin"/>`);
  if (next === html) throw new Error(`${file} has no <head>`);
  writeFileSync(path.join(out, file), next);
  pages++;
}
console.log(`${pages} pages in ${out}`);
