import { BoxGeometry, CapsuleGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Shape, SphereGeometry, TorusGeometry, type BufferGeometry, type Material } from 'three';

/** The family's living room, made of simple shapes. */
export function buildHome(): Group {
  const home = new Group();
  const paint = (color: string, more: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) => new MeshStandardMaterial({ color, roughness: .75, ...more });
  const add = (shape: BufferGeometry, material: Material, at: [number, number, number], turn: [number, number, number] = [0, 0, 0], to: Group = home) => {
    const mesh = new Mesh(shape, material);
    mesh.position.set(...at);
    mesh.rotation.set(...turn);
    to.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
  const wood = paint('#6b4632');
  const cream = paint('#efe6ff');
  const violet = paint('#5b3bc4');
  const gold = paint('#ffc044', { metalness: .6, roughness: .35 });

  add(box(16, .1, 9), paint('#4a3150', { roughness: .5 }), [0, -.07, 0]);
  for (let i = -7; i <= 7; i++) add(box(.03, .012, 9), paint('#39243f'), [i * 1.05, -.015, 0]);
  add(box(16, 8, .1), paint('#352a63'), [0, 3.95, -3]);
  add(box(16, .3, .12), paint('#241c47'), [0, .12, -2.92]);
  add(new CircleGeometry(3.4, 64), paint('#7b5bd6'), [0, .004, .7], [-Math.PI / 2, 0, 0]);
  add(new CircleGeometry(2.9, 64), paint('#cbb8ff'), [0, .008, .7], [-Math.PI / 2, 0, 0]);
  add(new CircleGeometry(2.7, 64), paint('#6244bd'), [0, .012, .7], [-Math.PI / 2, 0, 0]);

  // Sofa
  add(box(5.4, .75, 1.3), violet, [0, .5, -2]);
  add(box(5.4, 1.5, .45), violet, [0, 1.2, -2.6]);
  for (const s of [1, -1]) {
    add(new CapsuleGeometry(.28, 1.1, 6, 16), violet, [s * 2.75, 1, -2], [Math.PI / 2, 0, 0]);
    add(box(2.55, .3, 1.2), paint('#7452e0'), [s * 1.32, 1, -1.95]);
  }
  add(box(.8, .8, .25), paint('#ffb0d0'), [-1.95, 1.5, -2.2], [-.2, .2, .25]);
  add(box(.75, .75, .25), paint('#ffd87a'), [1.9, 1.5, -2.2], [-.2, -.2, -.3]);

  // Window onto the night
  const night = new MeshBasicMaterial({ color: '#10164a' });
  add(box(2.6, 2.4, .08), cream, [-3.7, 4, -2.92]);
  add(new PlaneGeometry(2.3, 2.1), night, [-3.7, 4, -2.87]);
  add(new CircleGeometry(.34, 32), new MeshBasicMaterial({ color: '#fff3c9' }), [-3.15, 4.5, -2.86]);
  add(new CircleGeometry(.3, 32), night, [-3.03, 4.56, -2.855]);
  for (let i = 0; i < 16; i++) add(new CircleGeometry(.018 + (i % 3) * .008, 8), new MeshBasicMaterial({ color: '#dfe6ff' }), [-4.75 + ((i * .618) % 1) * 2.1, 3.05 + ((i * .7548) % 1) * 1.9, -2.86]);
  add(box(.07, 2.3, .1), cream, [-3.7, 4, -2.86]);
  add(box(2.5, .07, .1), cream, [-3.7, 4, -2.86]);

  // The W in a frame
  const w = new Shape();
  ([[-.5, .36], [-.31, .36], [-.19, -.09], [-.02, .23], [.1, .23], [.18, -.09], [.32, .36], [.5, .36], [.27, -.36], [.12, -.36], [.03, -.07], [-.13, -.36], [-.28, -.36]] as const).forEach(([x, y], i) => (i ? w.lineTo(x, y) : w.moveTo(x, y)));
  add(box(1.9, 1.5, .08), gold, [0, 4.75, -2.92]);
  add(box(1.72, 1.32, .1), paint('#17122e'), [0, 4.75, -2.91]);
  add(new ExtrudeGeometry(w, { depth: .06, bevelEnabled: false }), paint('#cdb0ff', { emissive: '#8a4bff', emissiveIntensity: .8 }), [0, 4.75, -2.86]).scale.set(1.15, 1.15, 1);

  // Shelf with books, a lamp and a plant
  add(box(2.5, .1, .55), wood, [3.75, 3.6, -2.7]);
  ['#ff7a8a', '#5ab4ff', '#ffc044', '#7be0b0', '#c79bff', '#ff9d5c', '#e9e4f5'].forEach((color, i) => add(box(.2, .62 + (i % 3) * .11, .4), paint(color), [2.8 + i * .24, 3.98 + (i % 3) * .055, -2.7], [0, 0, i === 6 ? -.22 : 0]));
  add(new CylinderGeometry(.3, .36, .06, 24), gold, [4.3, .05, -1.9]);
  add(new CylinderGeometry(.035, .035, 2.7, 10), gold, [4.3, 1.35, -1.9]);
  add(new CylinderGeometry(.3, .52, .6, 28, 1, true), paint('#fff0cc', { emissive: '#ffcf70', emissiveIntensity: 1.1, side: 2 }), [4.3, 2.85, -1.9]);
  add(new CylinderGeometry(.34, .26, .55, 24), cream, [-4.4, .28, -1.8]);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996;
    add(new ConeGeometry(.13, 1.3 + (i % 3) * .25, 8), paint(i % 2 ? '#3fa36b' : '#57c98a'), [-4.4 + Math.cos(a) * .26, 1.1, -1.8 + Math.sin(a) * .26], [Math.sin(a) * .42, 0, -Math.cos(a) * .42]);
  }
  // Toys
  add(new SphereGeometry(.24, 20, 16), paint('#ff5f8f', { roughness: .35 }), [3.05, .25, .9]);
  add(new TorusGeometry(.242, .03, 8, 28), paint('#fff'), [3.05, .25, .9], [.5, .4, 0]);
  add(box(.32, .32, .32), paint('#38b6ff'), [-3.1, .17, 1], [0, .4, 0]);
  add(box(.28, .28, .28), paint('#ffc93d'), [-2.75, .15, 1.35], [0, -.3, 0]);
  return home;
}
