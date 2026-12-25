import { Color, Group } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Mesh, Object3D } from 'three';
import { partIn, type ActivityId, type FamilyId, type OutfitId } from '@whsto/core/character';
import { Character } from './character.ts';
import { buildHome } from './home.ts';
import { reducedMotion } from './pictures.ts';
import { Stage } from './stage.ts';
import { SECONDS, type MascotState } from './states.ts';
import { Ticker } from './ticker.ts';
import { lookOf } from './wardrobe.ts';
import { filmOf, spotOf } from './family-spots.ts';

export interface FamilyOptions { assets: string; members: readonly FamilyId[]; outfit: OutfitId; mode?: 'auto' | '3d' | 'image' }
export interface Family {
  readonly mode: '3d' | 'image';
  act(activity: ActivityId): void;
  set(who: FamilyId, state: MascotState): void;
  /** Who is talking: they move their mouth and the others look at them. */
  speaking(who: FamilyId | null): void;
  wear(outfit: OutfitId): void;
  dispose(): void;
}

class LiveFamily implements Family {
  readonly mode = '3d' as const;
  private cast = new Map<FamilyId, Character>();
  private ticker: Ticker;
  private stage: Stage;

  constructor(host: HTMLElement, stage: Stage, cast: Map<FamilyId, Character>) {
    this.stage = stage;
    this.cast = cast;
    stage.scene.add(buildHome());
    for (const [who, character] of cast) {
      const { x, z, turn } = spotOf(who);
      const place = new Group();
      place.position.set(x, 0, z);
      place.rotation.y = turn;
      place.add(character.root);
      stage.scene.add(place);
    }
    this.ticker = new Ticker(host, stage, (dt) => {
      for (const character of this.cast.values()) character.update(dt);
      stage.update(dt);
      stage.render();
    });
    stage.update(0, true);
    this.ticker.wake();
  }
  act(activity: ActivityId) { for (const [who, character] of this.cast) character.set(partIn(activity, who)); this.ticker.wake(); }
  set(who: FamilyId, state: MascotState) { this.cast.get(who)?.set(state); this.ticker.wake(); }
  speaking(who: FamilyId | null) {
    const at = who && this.cast.has(who) ? spotOf(who) : null;
    for (const [id, character] of this.cast) {
      character.set(id === who ? 'speak' : 'idle');
      const from = spotOf(id);
      if (at && id !== who) character.lookAt(Math.sign(at.x - from.x) * .9, at.z > from.z ? -.45 : from.z > at.z ? .3 : 0);
      else character.lookAt(0, 0);
    }
    this.ticker.wake();
  }
  wear(outfit: OutfitId) { this.cast.get('whsto')?.wear(lookOf('whsto', outfit)); this.ticker.wake(); }
  dispose() {
    this.ticker.dispose();
    for (const character of this.cast.values()) character.dispose();
    this.stage.dispose();
  }
}

/** Films of each one, in their places in a picture of the room. */
class PictureFamily implements Family {
  readonly mode = 'image' as const;
  private box = document.createElement('div');
  private films = new Map<FamilyId, { img: HTMLImageElement; timer: number }>();
  private host: HTMLElement;
  private options: FamilyOptions;
  private outfit: OutfitId;

  constructor(host: HTMLElement, options: FamilyOptions) {
    this.host = host;
    this.options = options;
    this.outfit = options.outfit;
    this.box.className = 'family-room';
    this.box.style.backgroundImage = `url("${options.assets}/home.webp")`;
    for (const who of [...options.members].sort((a, b) => spotOf(a).z - spotOf(b).z)) {
      const img = new Image();
      const { left, bottom, height } = spotOf(who).picture;
      img.alt = '';
      img.decoding = 'async';
      Object.assign(img.style, { left: `${left}%`, bottom: `${bottom}%`, height: `${height}%` });
      this.box.append(img);
      this.films.set(who, { img, timer: 0 });
      this.show(who, 'idle');
    }
    host.append(this.box);
    host.dataset.mascotMode = 'image';
  }
  private show(who: FamilyId, state: MascotState) { this.films.get(who)!.img.src = `${this.options.assets}/${filmOf(who, state, this.outfit)}${reducedMotion() ? '-still' : ''}.webp`; }
  act(activity: ActivityId) { for (const who of this.films.keys()) this.set(who, partIn(activity, who)); }
  set(who: FamilyId, state: MascotState) {
    const film = this.films.get(who);
    if (!film) return;
    clearTimeout(film.timer);
    this.show(who, state);
    if (state in SECONDS) film.timer = window.setTimeout(() => this.show(who, 'idle'), SECONDS[state as keyof typeof SECONDS] * 1000);
  }
  speaking(who: FamilyId | null) { for (const id of this.films.keys()) this.set(id, id === who ? 'speak' : 'idle'); }
  wear(outfit: OutfitId) { this.outfit = outfit; if (this.films.has('whsto')) this.show('whsto', 'idle'); }
  dispose() {
    for (const { timer } of this.films.values()) clearTimeout(timer);
    this.box.remove();
    delete this.host.dataset.mascotMode;
  }
}

/** The same model for everyone: each gets a copy of the skeleton and materials of their own. */
export async function loadCast(assets: string, members: readonly FamilyId[], outfit: OutfitId) {
  const gltf = await new GLTFLoader().loadAsync(`${assets}/mascot.glb`);
  const cast = new Map<FamilyId, Character>();
  for (const who of members) {
    const root = clone(gltf.scene) as Object3D;
    const own = new Map();
    root.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      if (!own.has(mesh.material)) own.set(mesh.material, mesh.material.clone());
      mesh.material = own.get(mesh.material);
    });
    const character = new Character(root, gltf.animations, cast.size * .9);
    character.wear(lookOf(who, outfit));
    cast.set(who, character);
  }
  return cast;
}

export const homeStage = (strict: boolean) => {
  const stage = new Stage({ view: 'family', pedestal: false, universe: false, light: true }, strict);
  stage.scene.background = new Color('#241c47');
  return stage;
};

/** The family in its living room. `three` tells whether the device can carry it. Never throws: without 3D it shows films. */
export async function openHome(host: HTMLElement, options: FamilyOptions, three: boolean): Promise<Family> {
  if (options.mode === 'image' || (options.mode !== '3d' && !three)) return new PictureFamily(host, options);
  let stage: Stage | null = null;
  try {
    stage = homeStage(options.mode !== '3d');
    return new LiveFamily(host, stage, await loadCast(options.assets, options.members, options.outfit));
  } catch (error) {
    stage?.dispose();
    if (options.mode === '3d') throw error;
    return new PictureFamily(host, options);
  }
}
