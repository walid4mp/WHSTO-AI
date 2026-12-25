import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Character } from './character.ts';
import { Orbit } from './orbit.ts';
import { openHome, type Family, type FamilyOptions } from './family.ts';
import { Stage, type View } from './stage.ts';
import { Ticker } from './ticker.ts';
import { lookOf } from './wardrobe.ts';
import type { OutfitId } from '@whsto/core/character';
import { Pictures, reducedMotion, type Mascot, type MascotOptions } from './pictures.ts';
import type { MascotState } from './states.ts';

export * from './states.ts';
export * from './pictures.ts';
export * from './wardrobe.ts';
export type { View } from './stage.ts';

/** Weak devices and people saving data get the pictures. */
export function canRun3d(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return !((n.deviceMemory ?? 8) <= 2 || (n.hardwareConcurrency ?? 8) <= 2 || n.connection?.saveData) && 'WebGL2RenderingContext' in window;
}

const pointer = (host: HTMLElement, e: PointerEvent) => {
  const box = host.getBoundingClientRect();
  return [(e.clientX - box.left - box.width / 2) / (innerWidth / 2), -(e.clientY - box.top - box.height * .35) / (innerHeight / 2)] as const;
};

class Live implements Mascot {
  readonly mode = '3d' as const;
  private off = new AbortController();
  private orbit: Orbit | null = null;
  private walk = { from: 0, to: 0, t: 1 };
  private ticker: Ticker;
  private stage: Stage;
  private character: Character;

  constructor(host: HTMLElement, stage: Stage, character: Character, options: MascotOptions) {
    this.stage = stage;
    this.character = character;
    character.wear(lookOf('whsto', options.outfit));
    stage.actor.add(character.root);
    if (options.cards?.length) {
      this.orbit = new Orbit(host, options.cards, stage);
      this.orbit.onSelect = (i) => {
        if (i !== null) this.lookAt(this.orbit!.side(i), 0);
        options.onCard?.(i);
      };
    }
    this.ticker = new Ticker(host, stage, (dt) => this.draw(dt));
    if (options.follow) window.addEventListener('pointermove', (e) => this.lookAt(...pointer(this.ticker.host, e)), { signal: this.off.signal, passive: true });
    this.ticker.wake();
  }
  get state() { return this.character.state; }

  set(state: MascotState) { this.character.set(state); this.stage.setThinking(state === 'think'); this.ticker.wake(); }
  wear(outfit: OutfitId) { this.character.wear(lookOf('whsto', outfit)); this.ticker.wake(); }
  lookAt(x: number, y: number) { this.character.lookAt(x, y); }
  dolly(amount: number) { this.stage.dolly(amount); }
  setMouth(level: number | null) { this.character.setMouth(level); }

  moveTo(host: HTMLElement, view?: View) {
    if (view) this.stage.setView(view);
    if (host === this.ticker.host) return;
    this.stage.connect(null);
    const before = this.ticker.host.getBoundingClientRect();
    const after = host.getBoundingClientRect();
    this.ticker.place(host);
    // Come in from the side it was on.
    const from = before.left + before.width / 2 < after.left + after.width / 2 ? -1 : 1;
    this.walk = { from: from * 3.4, to: 0, t: 0 };
    this.character.set('walk');
    this.stage.update(0, true);
    this.ticker.wake();
  }

  private draw(dt: number) {
    if (this.walk.t < 1) {
      this.walk.t = Math.min(1, this.walk.t + dt / 1.7);
      const { from, t } = this.walk;
      this.stage.actor.position.x = from * (1 - t);
      const facing = -Math.sign(from) * Math.PI / 2 * .8;
      this.stage.actor.rotation.y = facing * Math.min(1, (1 - t) * 5);
      if (t === 1 && this.character.state === 'walk') this.character.set('idle');
    }
    this.character.update(dt);
    this.stage.update(dt);
    this.stage.camera.updateMatrixWorld();
    this.orbit?.update(dt, this.ticker.size.w, this.ticker.size.h);
    this.stage.render();
  }

  dispose() {
    this.ticker.dispose();
    this.off.abort();
    this.orbit?.dispose();
    this.character.dispose();
    this.stage.dispose();
  }
}

export async function loadCharacter(assets: string) {
  const gltf = await new GLTFLoader().loadAsync(`${assets}/mascot.glb`);
  return new Character(gltf.scene, gltf.animations);
}
export { Stage };
export { homeStage, loadCast, type Family } from './family.ts';
export { buildHome } from './home.ts';
/** The family at home, in 3D or as films. */
export const createFamily = (host: HTMLElement, options: FamilyOptions): Promise<Family> => openHome(host, options, !reducedMotion() && canRun3d());

/** Puts the mascot into `host`, which needs a size of its own. Never throws: without 3D it shows pictures. */
export async function createMascot(host: HTMLElement, options: MascotOptions): Promise<Mascot> {
  const mode = options.mode ?? 'auto';
  if (mode === 'image' || (mode === 'auto' && (reducedMotion() || !canRun3d()))) return new Pictures(host, options);
  let stage: Stage | null = null;
  try {
    stage = new Stage({ view: options.view ?? 'full', pedestal: options.pedestal ?? false, universe: Boolean(options.cards?.length), light: options.light ?? false }, mode === 'auto');
    const character = await loadCharacter(options.assets);
    return new Live(host, stage, character, options);
  } catch (error) {
    stage?.dispose();
    if (mode === '3d') throw error;
    return new Pictures(host, options);
  }
}
