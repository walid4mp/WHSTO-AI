// Packs the mascot for whsto.com, which has no build step: node scripts/site.mjs <site>/public/assets/mascot
import { copyFileSync, mkdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.join(import.meta.dirname, '..');
const to = process.argv[2];
if (!to) throw new Error('Name the folder to write to');
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
await build({ entryPoints: [path.join(root, 'src/index.ts')], bundle: true, minify: true, format: 'esm', target: 'es2021', outfile: path.join(to, 'mascot.js'), legalComments: 'none', banner: { js: '/* WHSTO AI mascot. Built from packages/mascot in WHSTO-AI. Includes three.js, MIT licence, © three.js authors. */' } });
copyFileSync(path.join(root, 'assets/mascot.glb'), path.join(to, 'mascot.glb'));
for (const state of ['idle', 'wave', 'thumbsUp', 'present', 'excited', 'sleep', 'walk']) for (const kind of ['', '-still']) copyFileSync(path.join(root, `assets/${state}${kind}.webp`), path.join(to, `${state}${kind}.webp`));
console.log(`mascot.js ${(statSync(path.join(to, 'mascot.js')).size / 1024).toFixed(0)} KB`);
