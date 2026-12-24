// Serves an Expo web export; unknown paths get index.html because routing happens in the app.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const [dir, port] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon' };
createServer((req, res) => {
  const file = path.join(dir, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  const found = existsSync(file) && statSync(file).isFile() ? file : path.join(dir, 'index.html');
  res.setHeader('content-type', TYPES[path.extname(found)] ?? 'application/octet-stream');
  createReadStream(found).pipe(res);
}).listen(Number(port));
