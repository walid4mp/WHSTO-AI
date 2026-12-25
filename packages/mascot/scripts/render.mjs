// Renders the animated pictures used by the phone apps, weak devices and reduced motion: node scripts/render.mjs [reactions | wear | family | home | state,state]
// Needs Playwright with Chromium, and sharp (installed with Next.js).
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import sharp from 'sharp';
import { ACTS, LOOPS, ONCE, SECONDS } from '../src/states.ts';
import { RELATIVE_STATES, WEAR_MINI, WEAR_STATES } from '../src/family-spots.ts';
import { LOOKS, RELATIVE_LOOKS } from '../src/wardrobe.ts';
import { OUTFIT_IDS, RELATIVE_IDS } from '../../core/src/character.ts';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = path.join(import.meta.dirname, '../assets');
// Bodies for the welcome and voice screens, heads for the small assistant.
const SETS = { '': { view: 'full', width: 320, height: 360 }, 'mini-': { view: 'bust', width: 176, height: 176 } };
for (const dir of ['', 'wear', 'family']) mkdirSync(path.join(out, dir), { recursive: true });
const site = await serve('<body></body>');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const only = process.argv[2]?.split(',');
const reactions = Object.keys(ACTS);
const wear = OUTFIT_IDS.filter((id) => id !== 'classic').flatMap((outfit) => [
  ...WEAR_STATES.map((state) => ({ file: `wear/${outfit}-${state}`, state, look: LOOKS[outfit], view: 'full', width: 240, height: 270 })),
  ...WEAR_MINI.map((state) => ({ file: `wear/mini-${outfit}-${state}`, state, look: LOOKS[outfit], view: 'bust', width: 128, height: 128 })),
]);
// Children fill the picture like adults; the page draws them at their size.
const family = RELATIVE_IDS.flatMap((who) => RELATIVE_STATES.map((state) => ({ file: `family/${who}-${state}`, state, look: { ...RELATIVE_LOOKS[who], size: 1 }, view: 'full', width: 224, height: 252 })));
const jobs = [...(only?.[0] === 'wear' ? wear : only?.[0] === 'family' ? family : only ? [] : [...wear, ...family]), ...Object.entries(SETS).flatMap(([prefix, set]) => [...LOOPS, ...ONCE, ...(prefix ? [] : reactions)].map((state) => ({ prefix, state, ...set }))).filter((j) => (!only || only.includes(j.state) || (only[0] === 'reactions' && reactions.includes(j.state))) && !(j.prefix && j.state === 'present'))];

async function worker() {
  const page = await browser.newPage();
  await page.goto(site.url);
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const { state, prefix = '', view, width, height, look, file = `${prefix}${state}` } = job;
    // The reactions are many and short, so they get by with fewer frames.
    // Clothes and relatives are many more, and go into the phone apps too.
    const light = state in ACTS;
    const FPS = look ? 10 : light ? 12 : 15;
    const quality = look ? 40 : light ? 50 : 58;
    const seconds = SECONDS[state] ?? (state === 'walk' ? 1 : 4);
    const frames = await page.evaluate(async ({ look, state, view, width, height, count, fps, once }) => {
      const m = await import('/mascot.js');
      const stage = new m.Stage({ view, pedestal: false, universe: false, light: false }, false);
      const character = await m.loadCharacter('/assets');
      stage.actor.add(character.root);
      if (look) character.wear(look);
      if (state === 'walk') stage.actor.rotation.y = .7;
      stage.resize(width, height, 2);
      stage.update(0, true);
      character.set(state);
      stage.setThinking(state === 'think');
      const step = () => { for (let k = 0; k < 2; k++) { character.update(1 / fps / 2); stage.update(1 / fps / 2); } };
      // Loops are recorded once the change from idle is over.
      if (!once) for (let i = 0; i < (state === 'walk' ? 1 : 4) * fps; i++) step();
      const shots = [];
      for (let i = 0; i < count; i++) {
        step();
        stage.render();
        shots.push(stage.renderer.domElement.toDataURL('image/png').slice(22));
      }
      stage.dispose();
      return shots;
    }, { look, state, view, width, height, count: Math.round(seconds * FPS), fps: FPS, once: state in SECONDS });
    const small = await Promise.all(frames.map((f) => sharp(Buffer.from(f, 'base64')).resize(width, height).png().toBuffer()));
    const film = await sharp(small, { join: { animated: true } }).webp({ quality, alphaQuality: 65, effort: 4, loop: 0, delay: small.map(() => Math.round(1000 / FPS)) }).toBuffer();
    writeFileSync(path.join(out, `${file}.webp`), film);
    const still = Buffer.from(frames[Math.round(frames.length * .45)], 'base64');
    writeFileSync(path.join(out, `${file}-still.webp`), await sharp(still).webp({ quality: 84 }).toBuffer());
    console.log(`${file} ${(film.length / 1024).toFixed(0)} KB`);
  }
}
if (!only || only[0] === 'home') {
  const page = await browser.newPage();
  await page.goto(site.url);
  const shot = await page.evaluate(async () => {
    const m = await import('/mascot.js');
    const stage = m.homeStage(false);
    stage.scene.add(m.buildHome());
    stage.resize(1200, 900, 1);
    stage.update(0, true);
    stage.render();
    return stage.renderer.domElement.toDataURL('image/png').slice(22);
  });
  writeFileSync(path.join(out, 'home.webp'), await sharp(Buffer.from(shot, 'base64')).webp({ quality: 82 }).toBuffer());
}
await Promise.all([1, 2, 3, 4].map(worker));
await browser.close();
site.close();
const sizes = readdirSync(out, { recursive: true }).filter((f) => /\.\w+$/.test(f)).map((f) => statSync(path.join(out, f)).size);
console.log(`${sizes.length} files, ${(sizes.reduce((a, b) => a + b) / 1048576).toFixed(1)} MB`);
