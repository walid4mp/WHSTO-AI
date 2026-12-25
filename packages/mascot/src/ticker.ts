import type { Stage } from './stage.ts';

/** Draws a stage while it is on screen, at a sharpness the device can keep up with. */
export class Ticker {
  host!: HTMLElement;
  readonly size = { w: 0, h: 0 };
  private frame = 0;
  private last = 0;
  private shown = true;
  private slow = 0;
  private ratio = Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1.6 : 2);
  private off = new AbortController();
  private stage: Stage;
  private step: (dt: number) => void;
  private seen = new IntersectionObserver(([e]) => { this.shown = e!.isIntersecting; this.wake(); }, { rootMargin: '60px' });
  private sized = new ResizeObserver(() => { this.measure(); if (!this.frame) this.draw(0); });

  constructor(host: HTMLElement, stage: Stage, step: (dt: number) => void) {
    this.stage = stage;
    this.step = step;
    this.place(host);
    const signal = this.off.signal;
    document.addEventListener('visibilitychange', () => this.wake(), { signal });
    stage.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stop(); }, { signal });
    stage.renderer.domElement.addEventListener('webglcontextrestored', () => this.wake(), { signal });
  }
  place(host: HTMLElement) {
    this.seen.disconnect();
    this.sized.disconnect();
    if (this.host) delete this.host.dataset.mascotMode;
    this.host = host;
    host.append(this.stage.renderer.domElement);
    host.dataset.mascotMode = '3d';
    this.measure();
    this.seen.observe(host);
    this.sized.observe(host);
  }
  private measure() {
    this.size.w = this.host.clientWidth;
    this.size.h = this.host.clientHeight;
    if (this.size.w && this.size.h) this.stage.resize(this.size.w, this.size.h, this.ratio);
  }
  wake() {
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
  private draw(dt: number) { if (this.size.w && this.size.h) this.step(dt); }
  dispose() {
    this.stop();
    this.off.abort();
    this.seen.disconnect();
    this.sized.disconnect();
    delete this.host.dataset.mascotMode;
  }
}
