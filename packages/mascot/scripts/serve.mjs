// A tiny page server for the render script and the browser test.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.join(import.meta.dirname, '..');
const TYPES = { js: 'text/javascript', webp: 'image/webp', glb: 'model/gltf-binary', html: 'text/html; charset=utf-8' };
export async function serve(html) {
  const js = (await build({ entryPoints: [path.join(root, 'src/index.ts')], bundle: true, format: 'esm', write: false })).outputFiles[0].text;
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const body = pathname === '/' ? html : pathname === '/mascot.js' ? js : pathname.startsWith('/assets/') ? await readFile(path.join(root, 'assets', path.normalize(pathname).slice(8))).catch(() => null) : null;
    if (body === null) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[pathname === '/' ? 'html' : pathname.split('.').pop()] ?? 'application/octet-stream' }).end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
