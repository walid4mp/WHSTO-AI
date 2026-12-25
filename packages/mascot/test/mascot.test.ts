import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AnimationClip, Group, InstancedMesh, Matrix4, Object3D, Quaternion, QuaternionKeyframeTrack } from 'three';
import { FAMILY_IDS, OUTFIT_IDS } from '@whsto/core/character';
import { REACTION_IDS } from '@whsto/core/reactions';
import { Character } from '../src/character.ts';
import { filmOf, spotOf } from '../src/family-spots.ts';
import { freeTop } from '../src/place.ts';
import { ACTS, afterAnswer, isLoop, loopFor, LOOPS, ONCE, SECONDS } from '../src/states.ts';

const assets = path.join(import.meta.dirname, '../assets');

test('the model has a clip for every state, a skeleton and the face shapes', () => {
  const glb = readFileSync(path.join(assets, 'mascot.glb'));
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  const clips = REACTION_IDS.map((id) => ACTS[id].clip);
  assert.deepEqual(json.animations.map((a: { name: string }) => a.name).sort(), [...new Set([...LOOPS, ...ONCE, ...clips])].sort());
  assert.ok(json.skins.length);
  const shapes = new Set(json.meshes.flatMap((m: { extras?: { targetNames?: string[] } }) => m.extras?.targetNames ?? []));
  for (const s of ['blink', 'open', 'round', 'closed', 'happy', 'sad', 'wide', ...REACTION_IDS.flatMap((id) => Object.keys(ACTS[id].face))]) assert.ok(shapes.has(s), s);
  // Clip lengths and the seconds the pictures use must agree.
  for (const state of [...ONCE, ...REACTION_IDS]) {
    const name = state in ACTS ? ACTS[state as keyof typeof ACTS].clip : state;
    const clip = json.animations.find((a: { name: string }) => a.name === name);
    const length = Math.max(...clip.samplers.map((s: { input: number }) => json.accessors[s.input].max[0]));
    assert.ok(Math.abs(length - SECONDS[state]) < .15, `${state} lasts ${length}`);
  }
});
test('every state has an animated and a still picture', () => {
  for (const state of [...LOOPS, ...ONCE, ...REACTION_IDS]) for (const end of ['', '-still']) assert.ok(existsSync(path.join(assets, `${state}${end}.webp`)), state + end);
});
test('everyone has a picture for every state in every outfit, and all of them are listed for the phone', () => {
  const list = readFileSync(path.join(import.meta.dirname, '../../../apps/mobile/src/components/mascot-films.ts'), 'utf8');
  for (const who of FAMILY_IDS) for (const outfit of OUTFIT_IDS) for (const state of [...LOOPS, ...ONCE, ...REACTION_IDS]) {
    const film = filmOf(who, state, outfit);
    for (const end of ['', '-still']) assert.ok(existsSync(path.join(assets, `${film}${end}.webp`)), film + end);
    assert.ok(list.includes(`'${film}':`) || state === 'walk' || state === 'sleep', `${film} is not listed for the phone`);
  }
  for (const outfit of OUTFIT_IDS) for (const state of ['idle', 'wave', 'think', 'speak', 'thumbsUp', 'sad', 'walk', 'sleep'] as const) {
    const film = filmOf('whsto', state, outfit, true);
    assert.ok(existsSync(path.join(assets, `${film}.webp`)) && list.includes(`'${film}':`), film);
  }
});
test('the family stands inside its room, children in front', () => {
  for (const who of FAMILY_IDS) {
    const { left, bottom, width, height } = spotOf(who).picture;
    assert.ok(left + width * .25 > 0 && left + width * .75 < 100 && bottom > -10 && bottom + height * .9 < 100, who);
  }
  assert.ok(spotOf('zizo').z > spotOf('luna').z);
});
test('what the assistant is doing picks the animation', () => {
  assert.equal(loopFor({}), 'idle');
  assert.equal(loopFor({ thinking: true }), 'think');
  assert.equal(loopFor({ thinking: true, speaking: true }), 'speak');
  assert.equal(loopFor({ listening: true, speaking: true }), 'listen');
  assert.equal(afterAnswer(true), 'sad');
  assert.ok(!isLoop(afterAnswer(false)));
});

function puppet() {
  const root = new Group();
  const neck = new Object3D();
  neck.name = 'neck';
  const head = new Object3D();
  head.name = 'head';
  root.add(neck.add(head));
  // One key: a pose that never changes, which three.js writes only once.
  const clips = [...new Set([...LOOPS, ...ONCE, ...REACTION_IDS.map((id) => ACTS[id].clip)])].map((name) => new AnimationClip(name, name in SECONDS ? 1 : 2, [new QuaternionKeyframeTrack('head.quaternion', [0], [0, 0, 0, 1])]));
  return { character: new Character(root, clips), head, root };
}
test('looking to the side settles at an angle instead of turning for ever', () => {
  const { character, head } = puppet();
  character.lookAt(1, 0);
  for (let i = 0; i < 600; i++) character.update(1 / 60);
  const angle = head.quaternion.angleTo(new Quaternion());
  assert.ok(angle > .3 && angle < .5, `head turned ${angle}`);
});
test('a one-off plays once and returns to the loop asked for last', () => {
  const { character } = puppet();
  character.set('think');
  character.set('thumbsUp');
  assert.equal(character.state, 'thumbsUp');
  for (let i = 0; i < 150; i++) character.update(1 / 60);
  assert.equal(character.state, 'think');
});

test('the small assistant finds a place beside controls, or none', () => {
  const area = { first: 60, last: 700, size: 80 };
  assert.equal(freeTop(700, area, []), 700);
  assert.equal(freeTop(700, area, [{ top: 740, bottom: 790 }]), 660);
  assert.equal(freeTop(300, area, [{ top: 310, bottom: 330 }]), 332);
  assert.equal(freeTop(300, area, [{ top: 0, bottom: 900 }]), null);
});

test('every reaction has a sound of its own and an effect or tears', () => {
  for (const id of REACTION_IDS) {
    assert.ok(readFileSync(path.join(assets, `sound-${ACTS[id].sound}.mp3`)).length > 4000, id);
    assert.ok(ACTS[id].bursts.length || ACTS[id].tears, id);
  }
});
test('a reaction plays to its end even when the assistant moves on', () => {
  const { character } = puppet();
  character.set('hug');
  character.set('think');
  assert.equal(character.state, 'hug');
  for (let i = 0; i < 60 * 3.3; i++) character.update(1 / 60);
  assert.equal(character.state, 'think');
});
test('effects appear, move, and are gone when the reaction ends', () => {
  // Node has no canvas, so only the solid shapes are checked here; the browser test covers the drawn ones.
  const { character, root } = puppet();
  character.set('love');
  const swarms: InstancedMesh[] = [];
  const places = () => {
    root.traverse((o) => { if (o instanceof InstancedMesh && !swarms.includes(o)) swarms.push(o); });
    const m = new Matrix4();
    return swarms.flatMap((s) => (s.visible ? Array.from({ length: s.count }, (_, i) => { s.getMatrixAt(i, m); return m.elements.slice(); }) : [])).filter((e) => Math.hypot(e[0]!, e[1]!, e[2]!) > .01);
  };
  for (let i = 0; i < 60; i++) character.update(1 / 60);
  const before = places();
  character.update(.1);
  assert.ok(before.length >= 4, `${before.length} hearts`);
  assert.notDeepEqual(places(), before);
  for (let i = 0; i < 60 * 3; i++) character.update(1 / 60);
  assert.equal(places().length, 0);
  assert.equal(character.state, 'idle');
});
