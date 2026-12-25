import {
  BoxGeometry, CapsuleGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
  type BufferGeometry, type Object3D,
} from 'three';
import { flower, pebble } from './effects.ts';
import type { Prop } from './states.ts';

/** Inside the right fist, along the arm, and out of the fist past the thumb, all in the rest pose of model/build.py. */
const FIST = new Vector3(-1.4, .99, .05);
const ALONG = new Vector3(-.669, -.743, 0);
const THUMB = new Vector3(0, 0, 1);

const paint = (color: string, more: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) => new MeshStandardMaterial({ color, roughness: .4, ...more });
function part(to: Object3D, shape: BufferGeometry, material: MeshStandardMaterial, at: [number, number, number] = [0, 0, 0], turn: [number, number, number] = [0, 0, 0]) {
  const mesh = new Mesh(shape, material);
  mesh.position.set(...at);
  mesh.rotation.set(...turn);
  mesh.frustumCulled = false;
  to.add(mesh);
  return mesh;
}

interface Made { group: Group; at: 'hand' | 'chest' | 'floor'; move?: (clock: number, group: Group) => void }
/** Built with the stem along Y, which goes up through the fist. */
const MAKE: Record<Prop, () => Made> = {
  rock: () => {
    const group = new Group();
    part(group, pebble(), paint('#8d8799', { flatShading: true }), [.16, 0, -.1]).scale.setScalar(.5);
    return { group, at: 'hand', move: (clock, g) => { g.visible = clock < 1.15; } };
  },
  blaster: () => {
    const group = new Group();
    const body = paint('#ff7a2f');
    const light = paint('#38d6ff', { emissive: '#1fb6ff', emissiveIntensity: .7 });
    part(group, new BoxGeometry(.13, .3, .15), paint('#2b2350'), [-.02, -.04, 0], [0, 0, .2]);
    part(group, new CapsuleGeometry(.15, .5, 6, 16), body, [.2, .24, 0], [0, 0, Math.PI / 2]);
    part(group, new CylinderGeometry(.085, .11, .3, 18), paint('#fff'), [.66, .24, 0], [0, 0, -Math.PI / 2]);
    part(group, new TorusGeometry(.12, .035, 8, 24), light, [.8, .24, 0], [0, Math.PI / 2, 0]);
    part(group, new SphereGeometry(.15, 16, 12), light, [.1, .43, 0]);
    return { group, at: 'hand' };
  },
  flowers: () => {
    const group = new Group();
    const colors = ['#ff4f86', '#ffd24a', '#c79bff', '#ffffff', '#ff8fc4', '#ff6a5f', '#8fc4ff'];
    const bloom = flower();
    const heart = new SphereGeometry(.5, 10, 8);
    part(group, new ConeGeometry(.3, .75, 20, 1, true), paint('#e9deff', { side: 2 }), [0, .22, 0], [Math.PI, 0, 0]);
    part(group, new TorusGeometry(.1, .03, 8, 20), paint('#8a4bff'), [0, -.02, 0], [Math.PI / 2, 0, 0]);
    part(group, new CylinderGeometry(.05, .07, .3, 10), paint('#3f9e5a'), [0, -.18, 0]);
    colors.forEach((color, i) => {
      const a = i * 2.39996;
      const r = i ? .23 : 0;
      const at: [number, number, number] = [Math.cos(a) * r, .7 - r * .35, Math.sin(a) * r];
      const turn: [number, number, number] = [-Math.PI / 2 + Math.sin(a) * r * 1.8, Math.cos(a) * r * 1.8, 0];
      part(group, bloom, paint(color), at, turn).scale.setScalar(.34);
      part(group, heart, paint(i % 2 ? '#fff3b0' : '#ffae2e'), [at[0] * 1.1, at[1] + .05, at[2] * 1.1]).scale.setScalar(.11);
    });
    return { group, at: 'hand' };
  },
  gift: () => {
    const group = new Group();
    const paper = paint('#8a4bff');
    const ribbon = paint('#ffc044', { metalness: .3 });
    part(group, new BoxGeometry(.72, .52, .6), paper);
    part(group, new BoxGeometry(.13, .53, .61), ribbon);
    part(group, new BoxGeometry(.73, .53, .12), ribbon);
    const lid = new Group();
    part(lid, new BoxGeometry(.8, .14, .68), paper);
    part(lid, new BoxGeometry(.14, .15, .69), ribbon);
    part(lid, new BoxGeometry(.81, .15, .13), ribbon);
    for (const s of [1, -1]) part(lid, new TorusGeometry(.13, .04, 8, 20), ribbon, [s * .12, .17, 0], [0, 0, s * .5]).scale.set(1, .7, 1);
    group.add(lid);
    return { group, at: 'chest', move: (clock) => {
      const open = Math.min(1, Math.max(0, (clock - 1.45) / .25));
      lid.position.set(open * .5, .31 + open * .5 - Math.max(0, clock - 1.9) * .2, -open * .15);
      lid.rotation.z = -open * .9;
    } };
  },
  banana: () => {
    const group = new Group();
    const skin = paint('#ffd833');
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + .5;
      const path = new CatmullRomCurve3([new Vector3(0, .3, 0), new Vector3(Math.cos(a) * .16, .25, Math.sin(a) * .16), new Vector3(Math.cos(a) * .34, .08, Math.sin(a) * .34), new Vector3(Math.cos(a) * .52, .03, Math.sin(a) * .52)]);
      part(group, new TubeGeometry(path, 12, .07, 8), skin).scale.y = .8;
    }
    part(group, new CylinderGeometry(.035, .06, .16, 8), paint('#6b4a12'), [0, .3, 0]);
    // It shoots away from under the foot.
    return { group, at: 'floor', move: (clock, g) => {
      const t = Math.max(0, clock - .5);
      g.position.set(.42 + Math.min(1.1, t * 3), .02 + Math.max(0, Math.sin(Math.min(1, t * 1.8) * Math.PI)) * .7, .55 + Math.min(.4, t));
      g.rotation.set(0, t * 7, Math.min(1, t * 1.8) % 1 * 5);
    } };
  },
  magnifier: () => {
    const group = new Group();
    part(group, new CylinderGeometry(.05, .06, .42, 14), paint('#6a2bea'), [0, .02, 0]);
    part(group, new TorusGeometry(.3, .05, 12, 36), paint('#ffc044', { metalness: .7, roughness: .25 }), [0, .54, 0], [0, .25, 0]);
    part(group, new CylinderGeometry(.28, .28, .02, 32), paint('#bfe6ff', { transparent: true, opacity: .32, roughness: .02 }), [0, .54, 0], [Math.PI / 2, 0, -.25]);
    return { group, at: 'hand' };
  },
  microphone: () => {
    const group = new Group();
    part(group, new CylinderGeometry(.09, .06, .6, 16), paint('#1b1730', { metalness: .4 }), [0, .1, 0]);
    part(group, new TorusGeometry(.1, .025, 8, 24), paint('#ffc044', { metalness: .7 }), [0, .34, 0], [Math.PI / 2, 0, 0]);
    part(group, new SphereGeometry(.18, 18, 14), paint('#c9c4da', { metalness: .6, roughness: .35 }), [0, .5, 0]);
    return { group, at: 'hand' };
  },
};

/** What the character holds. Each thing is built the first time it is needed. */
export class Props {
  private hand = new Group();
  private chest = new Group();
  private floor = new Group();
  private made = new Map<Prop, Made>();
  private shown: Made | null = null;
  private clock = 0;
  private seconds = 0;

  constructor(root: Object3D) {
    root.add(this.hand, this.chest, this.floor);
    // Up through the fist, and forward along the arm.
    this.hand.applyMatrix4(new Matrix4().makeBasis(ALONG, THUMB, ALONG.clone().cross(THUMB)).setPosition(FIST));
    this.chest.position.set(0, 1.5, 1.35);
    root.updateMatrixWorld(true);
    // Built in the rest pose, like the effects around the head. The loader takes the dots out of bone names.
    root.traverse((node) => {
      if (/^hand\.?R$/.test(node.name)) this.bone = node;
      if (node.name === 'chest') this.torso = node;
    });
    this.bone?.attach(this.hand);
    this.torso?.attach(this.chest);
  }
  private bone: Object3D | null = null;
  private torso: Object3D | null = null;

  show(prop: Prop | null, seconds: number) {
    if (this.shown) this.shown.group.visible = false;
    this.shown = null;
    if (!prop) return;
    let made = this.made.get(prop);
    if (!made) {
      made = MAKE[prop]();
      made.group.name = `prop-${prop}`;
      this.made.set(prop, made);
      this[made.at].add(made.group);
    }
    this.shown = made;
    this.clock = 0;
    this.seconds = seconds;
    made.group.visible = true;
    this.update(0);
  }
  update(dt: number) {
    if (!this.shown) return;
    this.clock += dt;
    // Pops up in the hand and goes the same way.
    const size = Math.min(1, this.clock / .3) * Math.min(1, Math.max(0, (this.seconds - this.clock) / .3));
    this.shown.group.scale.setScalar(Math.max(size, .001));
    this.shown.move?.(this.clock, this.shown.group);
  }
  dispose() {
    for (const { group } of this.made.values()) {
      group.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (mesh.material as MeshStandardMaterial).dispose();
      });
    }
    for (const place of [this.hand, this.chest, this.floor]) place.removeFromParent();
  }
}
