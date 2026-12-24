import type { View } from './stage.ts';
import { isLoop, isReaction, SECONDS, type MascotLoop, type MascotOnce, type MascotState } from './states.ts';

export interface MascotOptions {
  /** Folder with mascot.glb and the pictures. */
  assets: string;
  view?: View;
  /** Which pictures to use: `mini` ones show the head and shoulders. */
  mini?: boolean;
  pedestal?: boolean;
  /** Links to fly around the character, inside `host`. */
  cards?: HTMLElement[];
  onCard?: (index: number | null) => void;
  /** Look at the pointer anywhere on the page. */
  follow?: boolean;
  /** `auto` picks 3D when the device can carry it. */
  mode?: 'auto' | '3d' | 'image';
  light?: boolean;
}
export interface Mascot {
  readonly mode: '3d' | 'image';
  readonly state: MascotState;
  set(state: MascotState): void;
  /** Walks into another place on the page. */
  moveTo(host: HTMLElement, view?: View): void;
  lookAt(x: number, y: number): void;
  /** Camera towards the face, from 0 to 1. */
  dolly(amount: number): void;
  setMouth(level: number | null): void;
  dispose(): void;
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The same character as rendered pictures: animated, or still for people who ask for less motion. */
export class Pictures implements Mascot {
  readonly mode = 'image' as const;
  state: MascotState = 'idle';
  private loop: MascotLoop = 'idle';
  private img = new Image();
  private timer = 0;
  private assets: string;
  private mini: boolean;

  constructor(host: HTMLElement, options: MascotOptions) {
    this.mini = options.mini ?? false;
    this.assets = `${options.assets}/${options.mini ? 'mini-' : ''}`;
    this.img.alt = '';
    this.img.className = 'mascot-image';
    this.img.decoding = 'async';
    host.append(this.img);
    host.dataset.mascotMode = 'image';
    this.show('idle');
  }
  private show(state: MascotState) {
    this.state = state;
    this.img.src = `${this.assets}${state}${reducedMotion() ? '-still' : ''}.webp`;
  }
  set(state: MascotState) {
    // The small head has no films of the emoji reactions; those play on the full character.
    if (this.mini && isReaction(state)) return;
    if (isLoop(state)) {
      this.loop = state;
      if (this.state === state || (!isLoop(this.state) && (state === 'idle' || isReaction(this.state)))) return;
      clearTimeout(this.timer);
    } else {
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.show(this.loop), SECONDS[state as MascotOnce] * 1000);
    }
    this.show(state);
  }
  moveTo(host: HTMLElement) {
    if (this.img.parentElement === host) return;
    delete this.img.parentElement?.dataset.mascotMode;
    host.append(this.img);
    host.dataset.mascotMode = 'image';
  }
  lookAt() { /* pictures cannot turn */ }
  dolly() { /* the picture has one frame */ }
  setMouth() { /* nor lip-sync */ }
  dispose() {
    clearTimeout(this.timer);
    delete this.img.parentElement?.dataset.mascotMode;
    this.img.remove();
  }
}
