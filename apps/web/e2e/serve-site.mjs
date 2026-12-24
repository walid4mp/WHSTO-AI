// Serves apps/web/out the way GitHub Pages does: files, folders with index.html, and nothing else.
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

const [base, port] = process.argv.slice(2);
const root = path.join(import.meta.dirname, '../out');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
createServer(async (request, response) => {
  const { pathname, search } = new URL(request.url, 'http://localhost');
  let file = path.join(root, decodeURIComponent(pathname.slice(base.length)));
  if (!`${pathname}/`.startsWith(`${base}/`) || !file.startsWith(root)) return response.writeHead(404).end();
  if ((await stat(file).catch(() => null))?.isDirectory()) {
    if (!pathname.endsWith('/')) return response.writeHead(301, { location: `${pathname}/${search}` }).end();
    file = path.join(file, 'index.html');
  }
  const body = await readFile(file).catch(() => null);
  if (!body) return response.writeHead(404).end();
  response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(body);
}).listen(Number(port));
