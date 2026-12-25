import {
  AdditiveBlending, CanvasTexture, Color, DoubleSide, ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NormalBlending, PlaneGeometry, Quaternion, Shape, SphereGeometry, SRGBColorSpace, Vector3, Euler, type BufferGeometry, type Material, type Object3D,
} from 'three';
import { Props } from './props.ts';
import type { Act, Burst, Tears } from './states.ts';

/** Where a particle is at `t`, from 0 (born) to 1 (gone). Scale 0 hides it. */
interface Spot { x: number; y: number; z: number; size: number; rx?: number; ry?: number; rz?: number }
interface Kind {
  count: number;
  /** Seconds one particle lives. */
  life: number;
  colors: readonly string[];
  shape: () => BufferGeometry;
  material: () => Material;
  move: (i: number, t: number, clock: number) => Spot;
  /** Moves with the head instead of staying where the character stands. */
  head?: boolean;
}

// Spread evenly without Math.random, so films and tests always look the same.
const spread = (i: number, k = 0) => ((i + 1) * (0.618034 + k * 0.1373)) % 1;
const pop = (t: number, rise = .18, fall = .3) => Math.min(1, t / rise) * Math.min(1, (1 - t) / fall);
const HAND = new Vector3(-.75, 2.35, 1.35);

const solid = () => new MeshStandardMaterial({ color: '#fff', roughness: .35, side: DoubleSide });
const extrude = (shape: Shape, depth = .22) => new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: .06, bevelThickness: .07, bevelSegments: 2, curveSegments: 8 }).center();
function heart() {
  const s = new Shape();
  s.moveTo(0, -.5);
  s.bezierCurveTo(-.15, -.33, -.55, -.08, -.55, .2);
  s.bezierCurveTo(-.55, .52, -.12, .56, 0, .25);
  s.bezierCurveTo(.12, .56, .55, .52, .55, .2);
  s.bezierCurveTo(.55, -.08, .15, -.33, 0, -.5);
  return extrude(s);
}
function star(points = 5, inner = .24) {
  const s = new Shape();
  for (let i = 0; i < points * 2; i++) {
    const a = i / (points * 2) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? inner : .5;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return extrude(s, .1);
}
export function flower() {
  const s = new Shape();
  for (let i = 0; i <= 60; i++) {
    const a = i / 60 * Math.PI * 2;
    const r = .34 + .16 * Math.cos(a * 5);
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return extrude(s, .05);
}
function note() {
  const s = new Shape();
  s.absellipse(-.16, -.36, .2, .14, 0, Math.PI * 2, false, .35);
  const stem = new Shape();
  stem.moveTo(-.04, -.34); stem.lineTo(.04, -.34); stem.lineTo(.04, .28); stem.quadraticCurveTo(.34, .16, .3, -.12); stem.quadraticCurveTo(.42, .3, .04, .52); stem.lineTo(-.04, .52);
  stem.closePath();
  return new ExtrudeGeometry([s, stem], { depth: .1, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 1, curveSegments: 8 }).center();
}
function cross() {
  const s = new Shape();
  const w = .13;
  for (const [i, [x, y]] of ([[-w, .5], [w, .5], [w, w], [.5, w], [.5, -w], [w, -w], [w, -.5], [-w, -.5], [-w, -w], [-.5, -w], [-.5, w], [-w, w]] as const).entries()) if (i) s.lineTo(x, y); else s.moveTo(x, y);
  s.closePath();
  return extrude(s, .1);
}
/** A pebble with corners. */
export const pebble = () => { const g = new IcosahedronGeometry(.5, 1); const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const k = 1 + .16 * Math.sin(p.getX(i) * 9 + p.getY(i) * 7) * Math.cos(p.getZ(i) * 8); p.setXYZ(i, p.getX(i) * k * 1.1, p.getY(i) * k * .85, p.getZ(i) * k); } g.computeVertexNormals(); return g; };
const ghost: Draw = (c) => {
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(64, 54, 42, Math.PI, 0);
  c.lineTo(106, 116);
  for (let i = 0; i < 4; i++) c.quadraticCurveTo(106 - i * 21 - 5, i % 2 ? 122 : 92, 106 - (i + 1) * 21, i % 2 ? 116 : 108);
  c.closePath();
  c.fill();
  c.fillStyle = '#2a1560';
  for (const x of [48, 80]) { c.beginPath(); c.ellipse(x, 54, 7, 11, 0, 0, Math.PI * 2); c.fill(); }
  c.beginPath(); c.ellipse(64, 80, 9, 12, 0, 0, Math.PI * 2); c.fill();
};
const card = () => new PlaneGeometry(1, 1);

type Draw = (c: CanvasRenderingContext2D) => void;
/** A drawn picture on a small card. Drawn here, because emoji fonts differ between devices. */
const drawn = (draw: Draw, light = false) => () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  draw(canvas.getContext('2d')!);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return new MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: DoubleSide, blending: light ? AdditiveBlending : NormalBlending, toneMapped: false });
};
const letter = (text: string): Draw => (c) => {
  c.font = '800 104px "IBM Plex Sans", Poppins, "Segoe UI", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = 14;
  c.strokeStyle = '#241056';
  c.strokeText(text, 64, 68);
  c.fillStyle = '#fff';
  c.fillText(text, 64, 68);
};
const glow: Draw = (c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(.3, 'rgba(255,255,255,.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
};
const glint: Draw = (c) => {
  c.fillStyle = '#fff';
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 9 : 62;
    c.lineTo(64 + Math.cos(i * Math.PI / 4) * r, 64 + Math.sin(i * Math.PI / 4) * r);
  }
  c.fill();
};
const laughing: Draw = (c) => {
  const g = c.createRadialGradient(52, 44, 6, 64, 64, 58);
  g.addColorStop(0, '#ffe98a');
  g.addColorStop(1, '#ffb21e');
  c.fillStyle = g;
  c.beginPath();
  c.arc(64, 64, 56, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#4a2208';
  c.lineWidth = 7;
  c.lineCap = 'round';
  for (const x of [42, 86]) {
    c.beginPath();
    c.arc(x, 54, 11, Math.PI * 1.1, Math.PI * 1.9);
    c.stroke();
  }
  c.fillStyle = '#4a2208';
  c.beginPath();
  c.arc(64, 70, 29, 0, Math.PI);
  c.fill();
  c.fillStyle = '#ff6f77';
  c.beginPath();
  c.ellipse(64, 91, 17, 8, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#5ab8ff';
  for (const x of [20, 108]) {
    c.beginPath();
    c.ellipse(x, 74, 9, 14, x < 64 ? .5 : -.5, 0, Math.PI * 2);
    c.fill();
  }
};

/** Up both sides of the character, never in front of its face. */
const rise = (i: number, t: number, wide = 1.45, sway = .16): Spot => {
  const side = i % 2 ? 1 : -1;
  return { x: side * (wide + spread(i, 1) * .65) + Math.sin(t * 6 + i) * sway, y: 1.1 + spread(i, 2) * .9 + t * 2.5, z: -.2 + spread(i, 3) * .9, size: pop(t) };
};
const PINK = ['#ff1f4f', '#ff3d86', '#f5123c', '#a72bff'] as const;
const BRAND = ['#8a4bff', '#4d86ff', '#ffc044', '#ff5fa0', '#4fe0b0'] as const;

const KINDS: Record<Burst, Kind> = {
  hearts: { count: 12, life: 1.9, colors: PINK, shape: heart, material: solid, move: (i, t) => { const p = rise(i, t); return { ...p, size: p.size * (.26 + spread(i) * .16), ry: Math.sin(t * 5 + i) * .6, rz: Math.sin(i) * .25 }; } },
  heart: { count: 1, life: 2.5, colors: ['#f5123c'], shape: heart, material: solid, move: (_, t, clock) => {
    const out = Math.min(1, Math.max(0, (clock - .7) / .5));
    return { x: 0, y: 1.72 + out * .1, z: 1.15 + out * .75, size: Math.min(1, clock / .5) * Math.min(1, (1 - t) / .15) * (.45 + out * .32 + Math.max(0, Math.sin(clock * 11)) * .1) };
  } },
  kiss: { count: 6, life: 1.35, colors: PINK, shape: heart, material: solid, move: (i, t) => {
    const lead = i === 0;
    return { x: HAND.x - .1 - (.2 + spread(i, 1)) * 1.1 * t, y: HAND.y + (.2 + spread(i, 2) * 1.6) * t, z: HAND.z + t * 1.2, size: pop(t, .12, .35) * (lead ? .5 : .2 + spread(i) * .12), rz: Math.sin(i * 2 + t * 4) * .3 };
  } },
  faces: { count: 8, life: 1.7, colors: ['#ffffff'], shape: card, material: drawn(laughing), move: (i, t, clock) => { const p = rise(i, t, 1.5, .1); return { ...p, z: 1, size: p.size * (.5 + spread(i) * .2), rz: Math.sin(clock * 14 + i) * .3 }; } },
  stars: { count: 14, life: 1.3, colors: ['#ffd24a', '#ffc044', '#fff0b0'], shape: star, material: solid, move: (i, t) => {
    const a = i * 2.39996;
    const r = 1.2 + t * 1.1;
    return { x: Math.cos(a) * r * 1.05, y: 2.75 + Math.sin(a) * r * .95 - t * t * .5, z: -.1 + spread(i) * .6, size: pop(t, .15, .5) * (.2 + spread(i, 1) * .18), rz: t * 4 + i };
  } },
  flowers: { count: 8, life: 2.1, colors: ['#ff8fc4', '#c79bff', '#ffffff', '#ffd24a'], shape: flower, material: solid, move: (i, t) => { const p = rise(i + 5, t, 1.5, .24); return { ...p, size: p.size * (.3 + spread(i) * .14), rz: t * 3 + i, rx: Math.sin(t * 4 + i) * .5 }; } },
  notes: { count: 10, life: 1.8, colors: BRAND, shape: note, material: solid, move: (i, t) => { const p = rise(i, t, 1.55, .3); return { ...p, size: p.size * (.5 + spread(i) * .2), rz: Math.sin(t * 7 + i) * .35 }; } },
  confetti: { count: 70, life: 2.2, colors: BRAND, shape: () => new PlaneGeometry(.13, .08), material: () => new MeshBasicMaterial({ side: DoubleSide }), move: (i, t) => ({
    x: (spread(i, 1) - .5) * 4.6 + Math.sin(t * 8 + i) * .14, y: 5 - t * (4.4 + spread(i, 2)), z: -.7 + spread(i, 3) * 2.4, size: Math.min(1, (1 - t) / .1), rx: t * 14 + i, ry: t * 9 + i * 2, rz: i,
  }) },
  fireworks: { count: 72, life: 1.1, colors: BRAND, shape: card, material: drawn(glow, true), move: (i, t) => {
    // Three rockets of 24 sparks each.
    const rocket = i % 3;
    const a = i * 2.39996;
    const r = (1 - (1 - t) ** 3) * (.75 + spread(i) * .35);
    return { x: [-1.5, 1.55, .1][rocket]! + Math.cos(a) * r, y: [3.9, 3.6, 4.5][rocket]! + Math.sin(a) * r - t * t * .5, z: -1.3, size: (1 - t) * .24 };
  } },
  sleep: { count: 4, life: 2.4, colors: ['#b9a4ff', '#8fc4ff'], shape: card, material: drawn(letter('Z')), move: (i, t) => ({ x: .95 + t * .95 + Math.sin(t * 7) * .12, y: 3.5 + t * 1.15, z: .5, size: pop(t, .2, .3) * (.28 + t * .42), rz: -.2 + Math.sin(t * 5 + i) * .2 }) },
  flames: { count: 60, life: .8, colors: ['#e03a08', '#ff6a10', '#d8860f', '#d92a14'], shape: card, material: drawn(glow, true), move: (i, t, clock) => {
    const a = i * 2.39996;
    const r = 1 + spread(i) * .5 - t * .35;
    return { x: Math.cos(a) * r + Math.sin(clock * 9 + i) * .05, y: .35 + t * (1.5 + spread(i, 1) * 1.1), z: Math.sin(a) * r * .8, size: (1 - t) * (.6 + spread(i, 2) * .4) };
  } },
  steam: { count: 14, life: .75, colors: ['#ffffff', '#ffd9d4', '#ff9f94'], shape: () => new SphereGeometry(.5, 10, 8), material: solid, move: (i, t) => {
    const side = i % 2 ? 1 : -1;
    return { x: side * (1.4 + t * .85), y: 3 + t * (.45 + spread(i) * .4), z: .1, size: pop(t, .2, .6) * (.16 + t * .24) };
  } },
  sparkle: { count: 6, life: .95, colors: ['#ffffff', '#ffe49a', '#cdb8ff'], shape: card, material: drawn(glint, true), move: (i, t) => ({
    x: [1.15, -1.3, 1.5, -1.05, .75, -1.6][i]!, y: [3.6, 3.3, 2.5, 4, 4.3, 2.2][i]!, z: 1.1, size: Math.sin(t * Math.PI) * (.42 + spread(i) * .3), rz: t * .9,
  }) },
  questions: { count: 5, life: 1.8, colors: ['#ffc044', '#b9a4ff', '#8fc4ff'], shape: card, material: drawn(letter('?')), move: (i, t) => ({ x: [1.35, -1.4, 1.7, -1.7, .9][i]! + Math.sin(t * 5 + i) * .08, y: 3.3 + spread(i) * .5 + t * .75, z: .6, size: pop(t, .2, .35) * (.42 + spread(i, 1) * .2), rz: Math.sin(i * 3) * .3 }) },
  shouts: { count: 6, life: .95, colors: ['#ffc044', '#ff5f6b'], shape: card, material: drawn(letter('!')), move: (i, t) => ({ x: (i % 2 ? 1 : -1) * (1.35 + (i >> 1) * .28), y: 3.7 - (i >> 1) * .34 + t * .25, z: .6, size: pop(t, .12, .3) * .62, rz: (i % 2 ? -1 : 1) * (.22 + (i >> 1) * .14) }) },
  dots: { count: 3, life: 2.2, colors: ['#ffffff'], shape: () => new SphereGeometry(.5, 14, 10), material: solid, move: (i, t) => ({ x: 1.2 + i * .3, y: 3.95 + Math.sin(t * 9 - i) * .05, z: .5, size: Math.max(0, Math.min(1, (t - i * .13) / .08)) * Math.min(1, (1 - t) / .12) * .17 }) },
  claps: { count: 14, life: .55, colors: ['#ffd24a', '#ffffff', '#c79bff'], shape: card, material: drawn(glint, true), move: (i, t) => { const a = i * 2.39996; return { x: Math.cos(a) * (.4 + t * .95), y: 1.95 + Math.sin(a) * (.3 + t * .85), z: 1.5, size: pop(t, .1, .7) * .36, rz: a }; } },
  crosses: { count: 6, life: 1.2, colors: ['#ff4b5c'], shape: cross, material: solid, move: (i, t) => { const p = rise(i, t, 1.45, .06); return { ...p, y: 2 + spread(i, 2) * 1.6 + t * .6, size: p.size * .3, rz: Math.PI / 4 + Math.sin(t * 9) * .16 }; } },
  // Leaves the hand at 1.15 s, bounces twice and rolls out.
  rock: { count: 1, life: 3, colors: ['#8d8799'], shape: pebble, material: solid, move: (_, __, clock) => {
    const t = (clock - 1.15) / .75;
    if (t < 0 || clock > 2.9) return { x: 0, y: 0, z: 0, size: 0 };
    const after = Math.max(0, clock - 1.9);
    const y = t < 1 ? 2.5 + 1.2 * t - 3.45 * t * t : .25 + Math.abs(Math.sin(after * 8)) * .4 * Math.max(0, 1 - after * 1.6);
    return { x: -.55 + Math.min(t, 1) * 2.1 + after * .35, y, z: 1.7, size: .5 * Math.min(1, (2.9 - clock) / .25), rx: clock * 7, rz: -clock * 9 };
  } },
  bubbles: { count: 20, life: 2, colors: ['#7fe3ff', '#ff9de2', '#c9a7ff', '#a8ffd9'], shape: () => new SphereGeometry(.5, 18, 14), material: () => new MeshStandardMaterial({ color: '#fff', roughness: .05, metalness: .1, transparent: true, opacity: .72 }), move: (i, __, clock) => {
    // Four for each of the five shots.
    const age = clock - .72 - Math.floor(i / 4) * .4;
    const t = age / 1.15;
    if (t < 0 || t > 1) return { x: 0, y: 0, z: 0, size: 0 };
    const far = 1 - (1 - t) ** 2;
    return { x: -.2 + (spread(i, 1) - .5) * 4.1 * far, y: 2.1 + (spread(i, 2) - .25) * 2.3 * far + Math.sin(t * 9 + i) * .05, z: 1.75 + far * .7, size: (.16 + spread(i, 3) * .3) * Math.min(1, t / .15) * (t > .9 ? 1 + (t - .9) * 6 : 1) * (t > .96 ? 0 : 1) };
  } },
  dust: { count: 10, life: .7, colors: ['#e9e4f5', '#cfc6e6'], shape: () => new SphereGeometry(.5, 10, 8), material: solid, move: (i, t, clock) => {
    // The thrown rock lands far from the feet; stamping raises it around them.
    const side = i % 2 ? 1 : -1;
    return clock < .2 ? { x: 0, y: 0, z: 0, size: 0 } : { x: side * (.55 + t * .8), y: .1 + t * .3, z: .3 + spread(i) * .6, size: pop(t, .15, .7) * (.12 + t * .16) };
  } },
  surprise: { count: 34, life: 3.4, colors: BRAND, shape: () => star(4, .18), material: solid, move: (i, __, clock) => {
    const t = (clock - 1.5 - spread(i) * .15) / 1.6;
    if (t < 0 || t > 1) return { x: 0, y: 0, z: 0, size: 0 };
    const a = i * 2.39996;
    return { x: Math.cos(a) * t * (1 + spread(i, 1) * 1.1), y: 1.9 + (3.2 + spread(i, 2) * 1.4) * t - 4.2 * t * t, z: 1.4 + Math.sin(a) * t * .7, size: pop(t, .1, .4) * (.15 + spread(i, 3) * .16), rz: t * 6 + i, ry: t * 5 };
  } },
  ghosts: { count: 5, life: 1.6, colors: ['#ffffff'], shape: card, material: drawn(ghost), move: (i, t, clock) => {
    if (clock < 1.2) return { x: 0, y: 0, z: 0, size: 0 };
    const p = rise(i, t, 1.45, .2);
    return { ...p, z: .4, size: p.size * (.45 + spread(i) * .2), rz: Math.sin(clock * 5 + i) * .2 };
  } },
  dizzy: { count: 5, life: 2.4, head: true, colors: ['#ffd24a', '#ffc044', '#fff0b0'], shape: () => star(), material: solid, move: (i, t, clock) => {
    if (clock < 1 || clock > 2.75) return { x: 0, y: 0, z: 0, size: 0 };
    const a = clock * 4 + i * Math.PI * 2 / 5;
    return { x: Math.cos(a) * 1.15, y: 4.15 + Math.sin(a) * .35, z: .5 + Math.sin(a) * .5, size: .3 * Math.min(1, (clock - 1) / .2) * Math.min(1, (2.75 - clock) / .2), rz: t * 5 };
  } },
  aura: { count: 16, life: 3, colors: ['#b9a4ff', '#8fc4ff', '#a8ffd9'], shape: card, material: drawn(glow, true), move: (i, t) => { const a = i * 2.39996 + t * 1.6; return { x: Math.cos(a) * (1.35 + spread(i) * .4), y: .5 + spread(i, 1) * 2.2 + t * 1.3, z: Math.sin(a) * 1.2, size: pop(t, .3, .4) * (.22 + spread(i, 2) * .18) }; } },
};

const EYES = [new Vector3(.405, 2.93, .98), new Vector3(-.405, 2.93, .98)];
const TEARS: Record<Tears, { count: number; life: number; move: (i: number, t: number) => Spot }> = {
  // Fountains to both sides, as in cartoons.
  stream: { count: 44, life: .62, move: (i, t) => { const s = i % 2 ? 1 : -1; return { x: s * (.45 + t * (1 + spread(i) * .2)), y: 2.9 + t * (.6 + spread(i, 2) * .3) - t * t * 2.3, z: 1 + t * (.1 + spread(i, 3) * .3), size: Math.min(1, t / .1) * (.13 + spread(i, 1) * .06) }; } },
  drops: { count: 6, life: 1.25, move: (i, t) => { const s = i % 2 ? 1 : -1; return { x: s * (.45 + t * t * .1), y: 2.72 - t * t * 1.25, z: 1 - Math.max(0, t - .6) * .1, size: Math.min(1, t / .25) * Math.min(1, (1 - t) / .1) * .15 }; } },
  joy: { count: 10, life: .7, move: (i, t) => { const s = i % 2 ? 1 : -1; return { x: s * (.62 + t * .62), y: 2.95 + t * .4 - t * t * 1.1, z: .98, size: pop(t, .2, .4) * .13 }; } },
};

class Swarm {
  readonly mesh: InstancedMesh;
  private clock = 0;
  private spec: Pick<Kind, 'count' | 'life' | 'move'>;
  private matrix = new Matrix4();
  private at = new Vector3();
  private turn = new Quaternion();
  private euler = new Euler();
  private scale = new Vector3();
  constructor(spec: Pick<Kind, 'count' | 'life' | 'move'>, shape: BufferGeometry, material: Material, colors: readonly string[]) {
    this.spec = spec;
    this.mesh = new InstancedMesh(shape, material, spec.count);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    for (let i = 0; i < spec.count; i++) this.mesh.setColorAt(i, new Color(colors[i % colors.length]));
  }
  start() { this.clock = 0; this.mesh.visible = true; this.update(0, 1); }
  /** New ones keep coming until `left`, the time that remains, is too short for them to finish. */
  update(dt: number, left: number) {
    this.clock += dt;
    const { count, life, move } = this.spec;
    for (let i = 0; i < count; i++) {
      const age = this.clock - (count === 1 ? 0 : (i % count) / count * life);
      const lap = Math.floor(age / life);
      const t = age / life - lap;
      // One alone lives once; the others are born again.
      const alive = age >= 0 && left > life * (1 - t) - .35 && (count > 1 || lap === 0);
      const p = alive ? move(i, t, this.clock) : null;
      const size = p ? Math.max(p.size, 0) : 0;
      this.at.set(p?.x ?? 0, p?.y ?? 0, p?.z ?? 0);
      this.turn.setFromEuler(this.euler.set(p?.rx ?? 0, p?.ry ?? 0, p?.rz ?? 0));
      this.mesh.setMatrixAt(i, this.matrix.compose(this.at, this.turn, this.scale.setScalar(size)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    const material = this.mesh.material as MeshBasicMaterial;
    material.map?.dispose();
    material.dispose();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}

/** Everything that appears around the character during a reaction. Each kind is built when first needed and costs one draw call. */
export class Effects {
  private air = new Group();
  /** Moves with the head. */
  private onHead = new Group();
  private props: Props;
  private swarms = new Map<string, Swarm>();
  private eyes = new Map<string, Group>();
  private active: Swarm[] = [];
  private left = 0;
  private clock = 0;
  private shownEyes: Group | null = null;

  constructor(root: Object3D, head: Object3D | null) {
    root.add(this.air, this.onHead);
    root.updateMatrixWorld(true);
    // Built in the rest pose, so places on the head can be given in the model's own coordinates.
    head?.attach(this.onHead);
    this.props = new Props(root);
  }

  play(act: Act | null) {
    for (const swarm of this.active) swarm.mesh.visible = false;
    this.active = [];
    this.left = act?.seconds ?? 0;
    this.clock = 0;
    for (const eyes of this.eyes.values()) eyes.visible = false;
    this.props.show(act?.prop ?? null, act?.seconds ?? 0);
    this.shownEyes = act?.eyes ? this.eyePair(act.eyes) : null;
    if (!act) return;
    for (const kind of act.bursts) this.active.push(this.swarm(kind, KINDS[kind].head ? this.onHead : this.air, () => new Swarm(KINDS[kind], KINDS[kind].shape(), KINDS[kind].material(), KINDS[kind].colors)));
    if (act.tears) {
      const tears = TEARS[act.tears];
      this.active.push(this.swarm(act.tears, this.onHead, () => new Swarm(tears, new SphereGeometry(.5, 10, 8).scale(1, 1.3, 1), new MeshStandardMaterial({ color: '#fff', roughness: .08, emissive: '#2f8dff', emissiveIntensity: .45 }), ['#5ab4ff', '#8fd0ff'])));
    }
    for (const swarm of this.active) swarm.start();
  }
  private swarm(name: string, parent: Group, make: () => Swarm) {
    let found = this.swarms.get(name);
    if (!found) {
      found = make();
      this.swarms.set(name, found);
      parent.add(found.mesh);
    }
    return found;
  }
  private eyePair(kind: 'hearts' | 'stars') {
    let pair = this.eyes.get(kind);
    if (!pair) {
      pair = new Group();
      pair.name = 'eyes';
      const shape = kind === 'hearts' ? heart() : star(5, .27);
      const material = new MeshStandardMaterial(kind === 'hearts' ? { color: '#f5123c', roughness: .3, emissive: '#ff0030', emissiveIntensity: .12 } : { color: '#ffc22e', roughness: .25, emissive: '#ff9d00', emissiveIntensity: .45 });
      for (const at of EYES) {
        const mesh = new Mesh(shape, material);
        mesh.position.copy(at);
        mesh.rotation.y = Math.sign(at.x) * .12;
        pair.add(mesh);
      }
      this.eyes.set(kind, pair);
      this.onHead.add(pair);
    }
    pair.visible = true;
    return pair;
  }

  update(dt: number) {
    this.clock += dt;
    this.left -= dt;
    this.props.update(dt);
    for (const swarm of this.active) swarm.update(dt, this.left);
    if (this.shownEyes) {
      const size = Math.min(1, this.clock / .25) * Math.min(1, Math.max(0, this.left / .3)) * (.44 + Math.max(0, Math.sin(this.clock * 12)) * .07);
      for (const eye of this.shownEyes.children) eye.scale.set(size, size, size * .5);
      this.shownEyes.visible = size > .01;
    }
  }

  dispose() {
    for (const swarm of this.swarms.values()) swarm.dispose();
    this.air.removeFromParent();
    this.props.dispose();
  }
}
