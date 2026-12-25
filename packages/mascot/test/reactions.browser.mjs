// Plays every emoji reaction on the real model in a browser and measures it: the face, the body, what floats around it,
// that it keeps moving, and that everything is back in place afterwards. Usage: npm run test:reactions -w @whsto/mascot
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from '../scripts/serve.mjs';
import { ACTS } from '../src/states.ts';

const { chromium } = createRequire(import.meta.url)('playwright');
const site = await serve('<body></body>');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 160, height: 180 } });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
await page.goto(site.url);

const results = await page.evaluate(async (ids) => {
  const m = await import('/mascot.js');
  const stage = new m.Stage({ view: 'full', pedestal: false, universe: false, light: false }, false);
  const character = await m.loadCharacter('/assets');
  stage.actor.add(character.root);
  stage.resize(160, 180, 1);
  const bones = [];
  const faces = [];
  character.root.traverse((o) => {
    if (o.isBone) bones.push(o);
    if (o.isMesh && o.morphTargetDictionary && Object.keys(o.morphTargetDictionary).length) faces.push(o);
  });
  const run = (seconds) => { for (let t = 0; t < seconds; t += 1 / 30) { character.update(1 / 30); stage.update(1 / 30); } };
  const face = () => Object.assign({}, ...faces.map((f) => Object.fromEntries(Object.entries(f.morphTargetDictionary).map(([k, i]) => [k, f.morphTargetInfluences[i]]))));
  const pose = () => bones.map((b) => b.quaternion.toArray());
  const turned = (a, b) => Math.max(...a.map((q, i) => 2 * Math.acos(Math.min(1, Math.abs(q.reduce((s, x, k) => s + x * b[i][k], 0)))) * 180 / Math.PI));
  /** Particles in sight: where, how big and how turned. */
  const floating = () => {
    const spots = [];
    character.root.traverse((o) => {
      if (!o.isInstancedMesh || !o.visible) return;
      for (let i = 0; i < o.count; i++) {
        const e = o.instanceMatrix.array.subarray(i * 16, i * 16 + 16);
        if (Math.hypot(e[0], e[1], e[2]) > .01) spots.push([...e]);
      }
    });
    return spots;
  };
  const pixels = () => {
    stage.render();
    const c = document.createElement('canvas');
    c.width = 160; c.height = 180;
    const g = c.getContext('2d');
    g.drawImage(stage.renderer.domElement, 0, 0);
    return g.getImageData(0, 0, 160, 180).data;
  };
  const changed = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++; return n; };
  /** Eyes over the visor and things in the hand that can be seen now. */
  const extras = () => {
    const names = [];
    character.root.traverse((o) => { if (/^(eyes|prop-)/.test(o.name) && o.visible) names.push(o.name); });
    return names;
  };
  character.set('idle');
  run(1);
  const calm = pose();
  const out = {};
  for (const id of ids) {
    character.set(id);
    const seconds = m.ACTS[id].seconds;
    run(seconds * .3);
    const a = { pose: pose(), extras: extras(), spots: floating(), pixels: pixels() };
    // Faces that flutter, roll or blink pass through every shape during the clip.
    const shapes = {};
    let far = 0;
    let most = 0;
    for (let i = 0; i < 12; i++) {
      run(seconds * .04);
      for (const [k, v] of Object.entries(face())) shapes[k] = Math.max(shapes[k] ?? 0, v);
      far = Math.max(far, turned(pose(), a.pose));
      most = Math.max(most, floating().length);
    }
    out[id] = { state: character.state, fromIdle: turned(pose(), calm), far, shapes, spots: Math.max(a.spots.length, most), moved: JSON.stringify(a.spots) !== JSON.stringify(floating()), pixels: changed(a.pixels, pixels()), extras: a.extras, calls: stage.renderer.info.render.calls };
    run(seconds * .22 + 1);
    const after = face();
    Object.assign(out[id], { ended: character.state, leftover: floating().length, face: Object.entries(after).filter(([k, v]) => k !== 'blink' && v > .05).map(([k]) => k), extrasAfter: extras() });
  }
  return out;
}, Object.keys(ACTS));

await browser.close();
site.close();
let failed = 0;
for (const [id, r] of Object.entries(results)) {
  try {
    const act = ACTS[id];
    assert.equal(r.state, id);
    for (const [shape, amount] of Object.entries(act.face)) assert.ok(r.shapes[shape] > amount * .6, `face "${shape}" reached ${r.shapes[shape]?.toFixed(2)} of ${amount}`);
    assert.ok(r.far > (id === 'doze' || id === 'calm' ? 1 : 5), `the body turned only ${r.far.toFixed(1)}° during the clip`);
    assert.ok(r.fromIdle > 5, `the pose is ${r.fromIdle.toFixed(1)}° from idle`);
    assert.ok(r.spots > 0 && r.moved, `${r.spots} effects, moving: ${r.moved}`);
    assert.ok(r.pixels > 100, `${r.pixels} pixels changed`);
    assert.deepEqual(r.extras, [...(act.eyes ? ['eyes'] : []), ...(act.prop ? [`prop-${act.prop}`] : [])], 'eyes and things in the hand');
    assert.ok(r.calls < 70, `${r.calls} draw calls`);
    assert.deepEqual([r.ended, r.leftover, r.face, r.extrasAfter], ['idle', 0, [], []], 'back to idle');
    console.log(`ok   ${id}: body ${r.fromIdle.toFixed(0)}°, ${r.spots} effects, ${r.calls} draw calls`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${id}: ${e.message}`);
  }
}
if (problems.length) console.log(problems.join('\n'));
console.log(failed || problems.length ? `${failed} failed` : `${Object.keys(results).length} reactions passed`);
process.exit(failed || problems.length ? 1 : 0);
