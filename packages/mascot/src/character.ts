import {
  AnimationMixer, Color, LoopOnce, LoopRepeat, MathUtils, Quaternion, Vector3,
  type AnimationAction, type AnimationClip, type Mesh, type MeshStandardMaterial, type Object3D,
} from 'three';
import { Effects } from './effects.ts';
import { LOOKS, type Cloth, type Look } from './wardrobe.ts';
import { ACTS, faceOf, isLoop, isReaction, SECONDS, type FaceShape, type MascotLoop, type MascotOnce, type MascotState } from './states.ts';

const FADE = .32;
const SHAPES: FaceShape[] = ['blink', 'happy', 'sad', 'closed', 'open', 'round', 'wide', 'angry', 'half', 'big', 'hide', 'up', 'side', 'smirk', 'cool'];
const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);
const damp = (a: number, b: number, rate: number, dt: number) => MathUtils.damp(a, b, rate, dt);

/** Plays the clips, and adds what cannot be baked: blinking, speech, and looking at things. */
export class Character {
  readonly root: Object3D;
  state: MascotState = 'idle';
  onEnd: ((state: MascotOnce) => void) | null = null;
  private loop: MascotLoop = 'idle';
  private mixer: AnimationMixer;
  private actions = new Map<string, AnimationAction>();
  private current: AnimationAction | null = null;
  private left = 0;
  private face: Mesh | null = null;
  private shapes: Record<string, number> = {};
  private head: Object3D | null = null;
  private neck: Object3D | null = null;
  private lights: { material: MeshStandardMaterial; base: number }[] = [];
  private look = { x: 0, y: 0, tx: 0, ty: 0 };
  private blinkIn = 2;
  private clock = 0;
  private mouth: number | null = null;
  private pulse = 0;
  /** Seconds since the current state began. */
  private since = 0;
  private effects: Effects;

  /** `offset` in seconds keeps several characters from breathing and blinking together. */
  constructor(root: Object3D, clips: AnimationClip[], offset = 0) {
    this.root = root;
    this.clock = offset;
    this.blinkIn += offset;
    this.mixer = new AnimationMixer(root);
    for (const clip of clips) this.actions.set(clip.name, this.mixer.clipAction(clip));
    root.traverse((node) => {
      if (node.name === 'head') this.head = node;
      if (node.name === 'neck') this.neck = node;
      if (/^((wear|fam)-[a-z]+|crown|shades)$/.test(node.name)) this.parts.push([node.name, node]);
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      if (mesh.morphTargetDictionary) this.faces.push(mesh);
      const material = mesh.material as MeshStandardMaterial;
      this.dyes.set(material, { color: material.color.clone(), light: material.emissive.clone() });
      if (['glow', 'ice', 'trim'].includes(material.name)) this.lights.push({ material, base: material.emissiveIntensity });
    });
    this.face = this.faces[0] ?? null;
    this.wear(LOOKS.classic);
    this.effects = new Effects(root, this.head);
    this.play('idle', 0);
    this.mixer.update(offset);
  }
  private faces: Mesh[] = [];

  /** Loops change what it does from now on; one-offs play and then return to the loop. */
  set(state: MascotState) {
    if (isLoop(state)) {
      this.loop = state;
      // A reaction plays to its end; what the assistant does next waits for it.
      if (this.state === state || (this.left > 0 && (state === 'idle' || isReaction(this.state)))) return;
      this.left = 0;
    } else {
      this.left = SECONDS[state];
    }
    this.play(state, FADE);
  }

  private play(state: MascotState, fade: number) {
    this.state = state;
    this.since = 0;
    const act = isReaction(state) ? ACTS[state] : null;
    this.effects.play(act);
    const next = this.actions.get(act?.clip ?? state);
    if (!next) return;
    const once = !isLoop(state);
    next.reset();
    next.setLoop(once ? LoopOnce : LoopRepeat, Infinity);
    next.clampWhenFinished = true;
    next.enabled = true;
    next.setEffectiveWeight(1).play();
    if (this.current && this.current !== next) this.current.crossFadeTo(next, fade, false);
    this.current = next;
  }

  /** Changes the clothes. Only cloth and accessories: the character itself stays as it is. */
  wear(look: Look) {
    for (const [name, node] of this.parts) node.visible = name === 'crown' || name === 'shades' ? !look.bare : (look.wear as readonly string[]).includes(name);
    for (const [material, first] of this.dyes) {
      const color = look.colors[material.name as Cloth];
      material.color.copy(first.color);
      material.emissive.copy(first.light);
      if (!color) continue;
      material.color.set(color);
      if (first.light.getHex()) material.emissive.set(color);
    }
    this.root.scale.setScalar(look.size ?? 1);
    this.head?.scale.setScalar(look.head ?? 1);
  }
  /** The materials as they came, and the parts that can be put on or taken off. */
  private dyes = new Map<MeshStandardMaterial, { color: Color; light: Color }>();
  private parts: [string, Object3D][] = [];

  /** Where to look, from -1 to 1 across and up, as seen by the viewer. */
  lookAt(x: number, y: number) {
    this.look.tx = MathUtils.clamp(x, -1, 1);
    this.look.ty = MathUtils.clamp(y, -1, 1);
  }

  /** Loudness of real speech from 0 to 1, or null to move the mouth on its own while speaking. */
  setMouth(level: number | null) { this.mouth = level; }

  update(dt: number) {
    this.clock += dt;
    this.since += dt;
    if (this.left > 0) {
      this.left -= dt;
      // Start back a little early, so the fade ends when the clip does.
      if (this.left <= .05) {
        this.left = 0;
        const done = this.state as MascotOnce;
        this.play(this.loop, FADE);
        this.onEnd?.(done);
      }
    }
    // The mixer skips bones whose pose did not change, so last frame's extra turn has to come off first.
    for (const [bone, pose] of this.posed) bone.quaternion.copy(pose);
    this.mixer.update(dt);
    this.updateLook(dt);
    this.updateFace(dt);
    this.effects.update(dt);
    const glow = this.state === 'think' ? 1.5 + Math.sin(this.clock * 5) * .9 : this.state === 'listen' ? 1.3 + Math.sin(this.clock * 3) * .5 : this.state === 'sleep' ? .35 : 1;
    this.pulse = damp(this.pulse, glow, 8, dt);
    for (const { material, base } of this.lights) material.emissiveIntensity = base * this.pulse;
  }

  private posed = new Map<Object3D, Quaternion>();
  private turn = new Quaternion();
  private parent = new Quaternion();
  private updateLook(dt: number) {
    const free = this.state === 'sleep' ? 0 : this.state === 'idle' || this.state === 'speak' ? 1 : isReaction(this.state) ? .2 : .45;
    this.look.x = damp(this.look.x, this.look.tx * free, 5, dt);
    this.look.y = damp(this.look.y, this.look.ty * free, 5, dt);
    for (const [bone, share] of [[this.neck, .3], [this.head, .7]] as const) {
      if (!bone?.parent) continue;
      this.posed.set(bone, (this.posed.get(bone) ?? new Quaternion()).copy(bone.quaternion));
      // Turn around the character's own axes, whatever the bone's are.
      bone.parent.getWorldQuaternion(this.parent);
      this.root.getWorldQuaternion(this.turn).invert();
      this.parent.premultiply(this.turn);
      const yaw = new Quaternion().setFromAxisAngle(UP, this.look.x * .62 * share);
      const pitch = new Quaternion().setFromAxisAngle(SIDE, -this.look.y * .34 * share);
      const world = yaw.multiply(pitch);
      bone.quaternion.premultiply(this.parent.clone().invert().multiply(world).multiply(this.parent));
      bone.updateMatrixWorld(true);
    }
  }

  private updateFace(dt: number) {
    if (!this.face) return;
    const want: Partial<Record<FaceShape, number>> = { ...faceOf(this.state) };
    const act = isReaction(this.state) ? ACTS[this.state] : null;
    if (act?.flutter && want.open) {
      const beat = .5 + .5 * Math.sin(this.since * act.flutter * Math.PI * 2);
      want.open *= .35 + .65 * beat;
    }
    if (this.state === 'cool') {
      // The glasses come down when the hand is there.
      if (this.since < .7) want.cool = 0;
    } else if (this.state === 'eyeRoll') {
      const a = MathUtils.clamp((this.since - .3) / 1.4, 0, 1) * Math.PI * 2;
      want.side = Math.sin(a);
      want.up = (1 - Math.cos(a)) / 2 * 1.3;
    } else if (this.state === 'kiss' && this.since > 1.1) {
      want.round = 0;
    }
    if (this.state === 'speak') {
      if (this.mouth !== null) {
        want.open = this.mouth;
        want.closed = Math.max(0, 1 - this.mouth * 3);
      } else {
        // Syllables: quick openings, with a pause for breath now and then.
        const t = this.clock;
        const syllable = Math.max(0, Math.sin(t * 13) * .6 + Math.sin(t * 8.3 + 1) * .5);
        const breath = Math.sin(t * 1.15) > -.8 ? 1 : 0;
        const rounded = Math.max(0, Math.sin(t * 3.1)) ** 2;
        want.open = syllable * (1 - rounded) * breath;
        want.round = syllable * rounded * breath;
        want.closed = (1 - Math.min(1, syllable * 1.6)) * .9;
      }
    }
    this.blinkIn -= dt;
    if (this.blinkIn < 0 && !want.happy && !want.blink && !want.hide) {
      want.blink = 1;
      if (this.blinkIn < -.13) this.blinkIn = 1.8 + ((this.clock * 7.31) % 1) * 3.4;
    }
    for (const key of SHAPES) {
      const rate = key === 'blink' && this.state !== 'sleep' ? 38 : ['open', 'round', 'closed'].includes(key) ? 22 : 11;
      this.shapes[key] = damp(this.shapes[key] ?? 0, want[key] ?? 0, rate, dt);
      for (const mesh of this.faces) {
        const i = mesh.morphTargetDictionary![key];
        if (i !== undefined) mesh.morphTargetInfluences![i] = this.shapes[key]!;
      }
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.effects.dispose();
    this.root.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      (mesh.material as MeshStandardMaterial).dispose();
    });
  }
}
