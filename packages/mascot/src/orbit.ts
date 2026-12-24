import { MathUtils, Vector3 } from 'three';
import { ORBIT_HEIGHT, ORBIT_RADIUS, ORBIT_TILT, type Stage } from './stage.ts';

/**
 * Moves real links around the character. The page keeps ownership of them: they stay links for the keyboard, screen
 * readers and "open in a new tab". Cards on the far side go under the canvas, so the character really hides them.
 */
export class Orbit {
  angle = .35;
  onSelect: ((index: number | null) => void) | null = null;
  private speed = .16;
  private spin = 0;
  private focus: number | null = null;
  /** A card chosen with the keyboard comes to the front. Under a pointer it stays where it is. */
  private front: number | null = null;
  private drag: { x: number; angle: number; moved: boolean } | null = null;
  private off = new AbortController();
  private point = new Vector3();
  private grow: number[];
  private cards: HTMLElement[];
  private stage: Stage;

  constructor(area: HTMLElement, cards: HTMLElement[], stage: Stage) {
    this.cards = cards;
    this.stage = stage;
    this.grow = cards.map(() => 1);
    const signal = this.off.signal;
    cards.forEach((card, i) => {
      card.style.position = 'absolute';
      card.style.left = card.style.top = '0';
      card.draggable = false;
      card.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.select(i); }, { signal });
      card.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.select(null); }, { signal });
      card.addEventListener('focus', () => { if (card.matches(':focus-visible')) { this.select(i); this.front = i; } }, { signal });
      card.addEventListener('blur', () => this.select(null), { signal });
      // Letting go after turning the ring is not a click.
      card.addEventListener('click', (e) => { if (this.moved) e.preventDefault(); }, { signal });
    });
    area.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.moved = false;
      this.drag = { x: e.clientX, angle: this.angle, moved: false };
    }, { signal });
    window.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const by = e.clientX - this.drag.x;
      if (Math.abs(by) > 6) this.drag.moved = this.moved = true;
      if (!this.drag.moved) return;
      const next = this.drag.angle - by / Math.max(200, area.clientWidth) * Math.PI;
      this.spin = MathUtils.clamp((next - this.angle) * 30, -4, 4);
      this.angle = next;
    }, { signal });
    for (const end of ['pointerup', 'pointercancel'] as const) window.addEventListener(end, () => { this.drag = null; }, { signal });
  }
  private moved = false;

  select(index: number | null) {
    if (this.focus === index) return;
    if (this.focus !== null) this.cards[this.focus]?.removeAttribute('data-selected');
    this.focus = index;
    this.front = null;
    if (index !== null) this.cards[index]?.setAttribute('data-selected', '');
    else this.stage.connect(null);
    this.onSelect?.(index);
  }

  /** Where card `i` is, from -1 to 1 across the frame. */
  side(i: number) {
    return Math.sin(this.angleOf(i));
  }
  private angleOf(i: number) { return this.angle + i / this.cards.length * Math.PI * 2; }

  update(dt: number, width: number, height: number) {
    if (!this.drag) {
      this.spin = MathUtils.damp(this.spin, this.focus === null ? this.speed : 0, 2.5, dt);
      this.angle += this.spin * dt;
      if (this.front !== null) {
        const off = Math.atan2(Math.sin(this.angleOf(this.front)), Math.cos(this.angleOf(this.front)));
        this.angle -= off * Math.min(1, dt * 5);
      }
    }
    this.cards.forEach((card, i) => {
      const a = this.angleOf(i);
      const p = this.point.set(Math.sin(a) * ORBIT_RADIUS, ORBIT_HEIGHT - Math.cos(a) * ORBIT_TILT * ORBIT_RADIUS + Math.sin(a * 2 + i) * .08, Math.cos(a) * ORBIT_RADIUS);
      const world = p.clone();
      const depth = (Math.cos(a) + 1) / 2;
      p.project(this.stage.camera);
      this.grow[i] = MathUtils.damp(this.grow[i]!, this.focus === i ? 1.16 : 1, 10, dt);
      const scale = (.62 + depth * .42) * this.grow[i]!;
      const half = card.offsetWidth * scale / 2;
      const x = MathUtils.clamp((p.x + 1) / 2 * width, half, Math.max(half, width - half));
      card.style.transform = `translate(${x.toFixed(1)}px, ${((1 - p.y) / 2 * height).toFixed(1)}px) translate(-50%, -50%) perspective(700px) rotateY(${(-Math.sin(a) * 24).toFixed(1)}deg) scale(${scale.toFixed(3)})`;
      card.style.opacity = (.5 + depth * .5).toFixed(2);
      card.style.zIndex = Math.cos(a) > -.12 || this.focus === i ? '3' : '1';
      if (this.focus === i) this.stage.connect(world);
    });
  }

  dispose() {
    this.off.abort();
    for (const card of this.cards) {
      card.removeAttribute('data-selected');
      for (const k of ['position', 'left', 'top', 'transform', 'opacity', 'z-index']) card.style.removeProperty(k);
    }
  }
}
