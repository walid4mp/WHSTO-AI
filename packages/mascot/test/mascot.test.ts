import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AnimationClip, Group, Object3D, Quaternion, QuaternionKeyframeTrack } from 'three';
import { Character } from '../src/character.ts';
import { freeTop } from '../src/place.ts';
import { afterAnswer, isLoop, loopFor, LOOPS, ONCE, SECONDS } from '../src/states.ts';

const assets = path.join(import.meta.dirname, '../assets');

test('the model has a clip for every state, a skeleton and the face shapes', () => {
  const glb = readFileSync(path.join(assets, 'mascot.glb'));
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  assert.deepEqual(json.animations.map((a: { name: string }) => a.name).sort(), [...LOOPS, ...ONCE].sort());
  assert.ok(json.skins.length);
  assert.ok(json.meshes.some((m: { extras?: { targetNames?: string[] } }) => ['blink', 'open', 'round', 'closed', 'happy', 'sad', 'wide'].every((s) => m.extras?.targetNames?.includes(s))));
  // Clip lengths and the seconds the pictures use must agree.
  for (const state of ONCE) {
    const clip = json.animations.find((a: { name: string }) => a.name === state);
    const length = Math.max(...clip.samplers.map((s: { input: number }) => json.accessors[s.input].max[0]));
    assert.ok(Math.abs(length - SECONDS[state]) < .15, `${state} lasts ${length}`);
  }
});
test('every state has an animated and a still picture', () => {
  for (const state of [...LOOPS, ...ONCE]) for (const end of ['', '-still']) assert.ok(existsSync(path.join(assets, `${state}${end}.webp`)), state + end);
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
  const clips = [...LOOPS, ...ONCE].map((name) => new AnimationClip(name, name in SECONDS ? 1 : 2, [new QuaternionKeyframeTrack('head.quaternion', [0], [0, 0, 0, 1])]));
  return { character: new Character(root, clips), head };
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
  for (let i = 0; i < 70; i++) character.update(1 / 60);
  assert.equal(character.state, 'think');
});

test('the small assistant finds a place beside controls, or none', () => {
  const area = { first: 60, last: 700, size: 80 };
  assert.equal(freeTop(700, area, []), 700);
  assert.equal(freeTop(700, area, [{ top: 740, bottom: 790 }]), 660);
  assert.equal(freeTop(300, area, [{ top: 310, bottom: 330 }]), 332);
  assert.equal(freeTop(300, area, [{ top: 0, bottom: 900 }]), null);
});
