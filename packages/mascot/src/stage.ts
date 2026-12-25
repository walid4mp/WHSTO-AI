import {
  NeutralToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry,
  DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  Points, PointsMaterial, Scene, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector3, WebGLRenderer, type Texture,
} from 'three';

import { ROOM } from './family-spots.ts';

export type View = 'family' | 'full' | 'orbit' | 'bust' | 'face';
/** Height of the picture in model units, and the height it is centred on. */
const VIEWS: Record<View, { size: number; y: number; lift: number }> = {
  family: ROOM, full: { size: 5.25, y: 2.2, lift: .35 }, orbit: { size: 5.9, y: 1.95, lift: 1.35 }, bust: { size: 3.3, y: 2.95, lift: .15 }, face: { size: 2.7, y: 3.12, lift: .1 },
};
const FOV = 26;
const drop = (o: Mesh | Points) => { o.geometry.dispose(); (o.material as MeshBasicMaterial).dispose(); };

/** A dark studio with purple and blue panels. Metals and gloss need something to reflect. */
function studio(renderer: WebGLRenderer): Texture {
  const room = new Scene();
  const box = new BoxGeometry();
  const add = (color: string, power: number, at: [number, number, number], size: [number, number, number], side = false) => {
    const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), ...(side ? { side: BackSide } : {}) }));
    m.position.set(...at);
    m.scale.set(...size);
    room.add(m);
  };
  add('#4a3f80', 1, [0, 0, 0], [20, 20, 20], true);
  add('#fff4ea', 9, [-5, 8, 5], [5, .2, 5]);
  add('#fff6ee', 3.2, [0, 4, 9.5], [15, 8, .2]);
  add('#6f8dff', 9, [9, 2, 1], [.2, 7, 4]);
  add('#8a45ff', 9, [-9, 1, -1], [.2, 7, 5]);
  add('#ffffff', 6, [3, 9, -5], [6, .2, 3]);
  const pmrem = new PMREMGenerator(renderer);
  const map = pmrem.fromScene(room, .035).texture;
  pmrem.dispose();
  box.dispose();
  room.traverse((o) => { if ((o as Mesh).isMesh) ((o as Mesh).material as MeshBasicMaterial).dispose(); });
  return map;
}

function picture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}
const dot = () => picture(64, 64, (c) => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(.35, 'rgba(255,255,255,.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
});

export interface StageOptions { view: View; pedestal: boolean; universe: boolean; light: boolean }

/** Renderer, camera, lights and set. It knows nothing about the character's behaviour. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(FOV, 1, .1, 60);
  /** Holds the character, so walking in does not disturb its animation. */
  readonly actor = new Group();
  private env: Texture;
  private set = new Group();
  private rings: Mesh[] = [];
  private stars: Points | null = null;
  private thoughts: Points | null = null;
  private thinking = 0;
  private beam: Mesh | null = null;
  private view: View;
  private shot = { size: 0, y: 0, lift: 0 };
  private aspect = 1;
  private clock = 0;
  private maps: Texture[] = [];

  constructor(options: StageOptions, strict: boolean) {
    this.renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: strict });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0, 0);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.env = studio(this.renderer);
    this.scene.environment = this.env;
    this.scene.environmentIntensity = .62;
    const key = new DirectionalLight('#fff3ea', 1.7);
    key.position.set(-3, 6, 6);
    const blue = new DirectionalLight('#4d86ff', 2.6);
    blue.position.set(6, 3, -3);
    const violet = new DirectionalLight('#8b3dff', 3);
    violet.position.set(-6, 2.5, -3.5);
    this.scene.add(key, blue, violet, new HemisphereLight('#cfd2ff', '#2a1a55', .55), this.actor, this.set);
    this.view = options.view;
    Object.assign(this.shot, VIEWS[options.view]);
    this.shadow(options.light);
    if (options.pedestal) this.pedestal();
    if (options.universe) this.universe();
    this.thoughtDots();
  }

  private shadow(light: boolean) {
    const map = dot();
    this.maps.push(map);
    const m = new Mesh(new PlaneGeometry(2.7, 1.8), new MeshBasicMaterial({ map, color: '#000', transparent: true, opacity: light ? .3 : .6, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = .004;
    this.actor.add(m);
  }

  private pedestal() {
    const dark = new MeshStandardMaterial({ color: '#12101f', roughness: .32, metalness: .6 });
    const top = new MeshStandardMaterial({ color: '#1c1838', roughness: .18, metalness: .55 });
    const layer = (r1: number, r2: number, h: number, y: number, m: MeshStandardMaterial) => {
      const mesh = new Mesh(new CylinderGeometry(r1, r2, h, 72), m);
      mesh.position.y = y;
      this.set.add(mesh);
    };
    layer(1.5, 1.56, .12, -.06, top);
    layer(1.72, 1.8, .34, -.28, dark);
    const ring = (r: number, y: number, color: string, tube: number) => {
      const mesh = new Mesh(new TorusGeometry(r, tube, 8, 96), new MeshBasicMaterial({ color }));
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = y;
      this.set.add(mesh);
    };
    ring(1.52, -.005, '#b79bff', .014);
    ring(1.765, -.12, '#6b4dff', .016);
    const map = picture(1024, 128, (c) => {
      c.fillStyle = '#e9e0ff';
      c.font = '700 92px "IBM Plex Sans", Poppins, "Segoe UI", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('WHSTO AI', 512, 70);
    });
    this.maps.push(map);
    // A strip of the drum's front, so the name follows its curve.
    const arc = 1.24;
    const name = new Mesh(new CylinderGeometry(1.755, 1.815, .3, 40, 1, true, -arc / 2, arc), new MeshBasicMaterial({ map, transparent: true }));
    name.position.y = -.28;
    this.set.add(name);
  }

  private universe() {
    const map = dot();
    this.maps.push(map);
    const count = 150;
    const at = new Float32Array(count * 3);
    const tint = new Float32Array(count * 3);
    const palette = [new Color('#8a4bff'), new Color('#4d86ff'), new Color('#e8c468'), new Color('#ffffff')];
    for (let i = 0; i < count; i++) {
      // Spread evenly without Math.random, so every visit and every test looks the same.
      const a = i * 2.39996;
      const r = 2.4 + ((i * 0.618034) % 1) * 3.2;
      at.set([Math.cos(a) * r, -.3 + ((i * .7548777) % 1) * 5.2, Math.sin(a) * r - .8], i * 3);
      palette[i % 11 === 0 ? 2 : i % 4 === 0 ? 3 : i % 2]!.toArray(tint, i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(at, 3));
    g.setAttribute('color', new BufferAttribute(tint, 3));
    this.stars = new Points(g, new PointsMaterial({ map, size: .085, vertexColors: true, transparent: true, opacity: .75, depthWrite: false, blending: AdditiveBlending }));
    this.scene.add(this.stars);
    for (const [r, color, opacity] of [[ORBIT_RADIUS, '#7b5bff', .5], [ORBIT_RADIUS * 1.12, '#3f7dff', .22]] as const) {
      const ring = new Mesh(new TorusGeometry(r, .009, 6, 160), new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false }));
      ring.rotation.x = Math.PI / 2 + Math.atan(ORBIT_TILT);
      ring.position.y = ORBIT_HEIGHT;
      this.scene.add(ring);
      this.rings.push(ring);
    }
  }

  private thoughtDots() {
    const map = dot();
    this.maps.push(map);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(18), 3));
    this.thoughts = new Points(g, new PointsMaterial({ map, size: .34, color: '#a98bff', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
    this.thoughts.frustumCulled = false;
    this.actor.add(this.thoughts);
  }

  setThinking(on: boolean) { this.thinking = on ? 1 : 0; }

  /** A trail of light from the character to a point, or nothing. */
  connect(to: Vector3 | null) {
    if (this.beam) { this.scene.remove(this.beam); drop(this.beam); this.beam = null; }
    if (!to) return;
    const from = new Vector3(0, 2, .3);
    const mid = from.clone().lerp(to, .5).add(new Vector3(0, .5, .35));
    this.beam = new Mesh(new TubeGeometry(new CatmullRomCurve3([from, mid, to]), 28, .014, 6), new MeshBasicMaterial({ color: '#a98bff', transparent: true, opacity: .75, blending: AdditiveBlending, depthWrite: false }));
    this.scene.add(this.beam);
  }

  setView(view: View) {
    this.view = view;
    this.closer = 0;
    // The set belongs to the orbit. Elsewhere the character stands on the page itself.
    if (this.stars) for (const o of [this.stars, this.set, ...this.rings]) o.visible = view === 'orbit';
  }
  /** Moves the camera in towards the face, from 0 to 1. For scroll effects. */
  dolly(amount: number) { this.closer = MathUtils.clamp(amount, 0, 1); }
  private closer = 0;

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.aspect = width / Math.max(1, height);
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, snap = false) {
    this.clock += dt;
    const goal = VIEWS[this.view];
    for (const k of ['size', 'y', 'lift'] as const) {
      const to = MathUtils.lerp(goal[k], VIEWS.bust[k], this.closer);
      this.shot[k] = snap ? to : MathUtils.damp(this.shot[k], to, 4, dt);
    }
    // Narrow frames step back so the sides are not cut.
    const need = this.view === 'family' ? 1.3 : this.view === 'orbit' ? 1 : this.view === 'full' ? .72 : 1.12;
    const size = this.shot.size * Math.max(1, need / this.aspect);
    const distance = size / (2 * Math.tan(MathUtils.degToRad(FOV / 2)));
    this.camera.position.set(0, this.shot.y + this.shot.lift * distance / 11, distance);
    this.camera.lookAt(0, this.shot.y, 0);
    if (this.stars) this.stars.rotation.y = this.clock * .03;
    if (this.thoughts) {
      const m = this.thoughts.material as PointsMaterial;
      m.opacity = MathUtils.damp(m.opacity, this.thinking * .95, 6, dt);
      const p = this.thoughts.geometry.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < 6; i++) {
        const a = this.clock * 2.4 + i * Math.PI / 3;
        p.setXYZ(i, Math.cos(a) * 1.42, 3.05 + Math.sin(a * 2 + i) * .1, Math.sin(a) * 1.42);
      }
      p.needsUpdate = true;
    }
  }

  render() { this.renderer.render(this.scene, this.camera); }

  dispose() {
    this.connect(null);
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh || (o as Points).isPoints) drop(mesh);
    });
    this.maps.forEach((m) => m.dispose());
    this.env.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
export const ORBIT_RADIUS = 2.75;
export const ORBIT_HEIGHT = 1.85;
/** The far side is higher, so the cards there stay in sight beside the head. */
export const ORBIT_TILT = .3;
