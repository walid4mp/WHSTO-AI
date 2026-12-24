import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Character } from './character.ts';
import { Orbit } from './orbit.ts';
import { Stage, type View } from './stage.ts';
import { Pictures, reducedMotion, type Mascot, type MascotOptions } from './pictures.ts';
import type { MascotState } from './states.ts';

export * from './states.ts';
export * from './pictures.ts';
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
  private frame = 0;
  private last = 0;
  private shown = true;
  private size = { w: 0, h: 0 };
  private ratio = Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1.6 : 2);
  private slow = 0;
  private seen: IntersectionObserver;
  private sized: ResizeObserver;
  private off = new AbortController();
  private orbit: Orbit | null = null;
  private walk = { from: 0, to: 0, t: 1 };
  private host: HTMLElement;
  private stage: Stage;
  private character: Character;

  constructor(host: HTMLElement, stage: Stage, character: Character, options: MascotOptions) {
    this.host = host;
    this.stage = stage;
    this.character = character;
    stage.actor.add(character.root);
    this.seen = new IntersectionObserver(([e]) => { this.shown = e!.isIntersecting; this.wake(); }, { rootMargin: '60px' });
    this.sized = new ResizeObserver(() => { this.measure(); if (!this.frame) this.draw(0); });
    if (options.cards?.length) {
      this.orbit = new Orbit(host, options.cards, stage);
      this.orbit.onSelect = (i) => {
        if (i !== null) this.lookAt(this.orbit!.side(i), 0);
        options.onCard?.(i);
      };
    }
    this.place(host);
    const signal = this.off.signal;
    document.addEventListener('visibilitychange', () => this.wake(), { signal });
    if (options.follow) window.addEventListener('pointermove', (e) => this.lookAt(...pointer(this.host, e)), { signal, passive: true });
    stage.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stop(); }, { signal });
    stage.renderer.domElement.addEventListener('webglcontextrestored', () => this.wake(), { signal });
    this.wake();
  }
  get state() { return this.character.state; }

  private place(host: HTMLElement) {
    this.seen.disconnect();
    this.sized.disconnect();
    delete this.host.dataset.mascotMode;
    this.host = host;
    host.append(this.stage.renderer.domElement);
    host.dataset.mascotMode = '3d';
    this.measure();
    this.seen.observe(host);
    this.sized.observe(host);
  }
  private measure() {
    this.size = { w: this.host.clientWidth, h: this.host.clientHeight };
    if (this.size.w && this.size.h) this.stage.resize(this.size.w, this.size.h, this.ratio);
  }

  set(state: MascotState) { this.character.set(state); this.stage.setThinking(state === 'think'); this.wake(); }
  lookAt(x: number, y: number) { this.character.lookAt(x, y); }
  dolly(amount: number) { this.stage.dolly(amount); }
  setMouth(level: number | null) { this.character.setMouth(level); }

  moveTo(host: HTMLElement, view?: View) {
    if (view) this.stage.setView(view);
    if (host === this.host) return;
    this.stage.connect(null);
    const before = this.host.getBoundingClientRect();
    const after = host.getBoundingClientRect();
    this.place(host);
    // Come in from the side it was on.
    const from = before.left + before.width / 2 < after.left + after.width / 2 ? -1 : 1;
    this.walk = { from: from * 3.4, to: 0, t: 0 };
    this.character.set('walk');
    this.stage.update(0, true);
    this.wake();
  }

  private wake() {
    if (this.shown && !document.hidden) {
      if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); }
    } else this.stop();
  }
  private stop() { cancelAnimationFrame(this.frame); this.frame = 0; }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const gap = (now - this.last) / 1000;
    this.last = now;
    this.draw(Math.min(gap, .1));
    // Sharpness gives way before smoothness does.
    this.slow = gap > .028 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 45 && this.ratio > .8) { this.ratio = Math.max(.8, this.ratio * .75); this.slow = 0; this.measure(); }
  };
  private draw(dt: number) {
    if (!this.size.w || !this.size.h) return;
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
    this.orbit?.update(dt, this.size.w, this.size.h);
    this.stage.render();
  }

  dispose() {
    this.stop();
    this.off.abort();
    this.seen.disconnect();
    this.sized.disconnect();
    this.orbit?.dispose();
    this.character.dispose();
    this.stage.dispose();
    delete this.host.dataset.mascotMode;
  }
}

export async function loadCharacter(assets: string) {
  const gltf = await new GLTFLoader().loadAsync(`${assets}/mascot.glb`);
  return new Character(gltf.scene, gltf.animations);
}
export { Stage };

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
