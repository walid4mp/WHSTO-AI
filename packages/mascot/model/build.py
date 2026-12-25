"""Builds the WHSTO AI mascot: mesh, materials, skeleton, facial shape keys and animation clips.

    python -m venv v && v/bin/pip install bpy          # Blender as a Python module, Python 3.13
    v/bin/python build.py out/                          # writes out/mascot.glb and out/mascot.blend

Every part is made from a formula here, so the character is original and can be rebuilt from this file alone.
Axes: Z up, the character looks along -Y, its left hand is on +X. One unit is about a quarter of its height.
"""
import math
import os
import sys

import bpy
import mathutils
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clips import CLIPS, FPS  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'out')
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
pi, sin, cos = math.pi, math.sin, math.cos


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def spow(v, e):
    return math.copysign(abs(v) ** e, v)


# ---------------------------------------------------------------- materials
def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]


def material(name, color, rough=.5, metal=0.0, coat=0.0, glow=0.0, glow_color=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    n.inputs['Base Color'].default_value = (*srgb(color), 1)
    n.inputs['Roughness'].default_value = rough
    n.inputs['Metallic'].default_value = metal
    n.inputs['Coat Weight'].default_value = coat
    n.inputs['Coat Roughness'].default_value = .12
    if glow:
        n.inputs['Emission Color'].default_value = (*srgb(glow_color or color), 1)
        n.inputs['Emission Strength'].default_value = glow
    m.use_backface_culling = True
    m.diffuse_color = (*srgb(color), 1)
    return m


MATERIALS = {
    'shell': material('shell', '#f1f0f7', .28, coat=.6),
    'face': material('face', '#fdeee8', .5),
    'glove': material('glove', '#f4f3fa', .42),
    'shirt': material('shirt', '#f0eff6', .7),
    'cloth': material('cloth', '#15131f', .5),
    'pants': material('pants', '#100f18', .7),
    # Clothes only, so an outfit can change them and leave the character itself alone.
    'trim': material('trim', '#8a4bff', .4, glow=.9, glow_color='#6a2bff'),
    'mark': material('mark', '#cdb0ff', .4, glow=.4, glow_color='#a779ff'),
    'label': material('label', '#fffffe', .4, glow=.6, glow_color='#ffffff'),
    'accent': material('accent', '#e0315f', .55),
    'accent2': material('accent2', '#ffd24a', .5),
    'black': material('black', '#0b0a12', .22, coat=.8),
    'lens': material('lens', '#1a0b3a', .06, metal=.35, coat=1),
    'purple': material('purple', '#6a2bea', .4),
    'glow': material('glow', '#8a4bff', .4, glow=.9, glow_color='#6a2bff'),
    'ice': material('ice', '#8fc4ff', .3, glow=.9, glow_color='#5aa2ff'),
    'lilac': material('lilac', '#cdb0ff', .4, glow=.4, glow_color='#a779ff'),
    'gold': material('gold', '#ffc044', .3, metal=.8, glow=.22, glow_color='#ff9d1c'),
    'eye': material('eye', '#0d0716', .28, coat=.35),
    'iris': material('iris', '#5a22c8', .3, glow=.35, glow_color='#6a2bea'),
    'white': material('white', '#ffffff', .4, glow=.6, glow_color='#ffffff'),
    'mouth': material('mouth', '#2a0a18', .5),
    'tongue': material('tongue', '#ff6f77', .5),
}

# ---------------------------------------------------------------- skeleton
HAND = 1.36  # the hands are large on purpose, so gestures read at small sizes
BONES = {  # name: (parent, head, tail)
    'root': (None, (0, 0, 0), (0, 0, .25)),
    'hips': ('root', (0, 0, .92), (0, 0, 1.18)),
    'spine': ('hips', (0, 0, 1.18), (0, 0, 1.55)),
    'chest': ('spine', (0, 0, 1.55), (0, 0, 2.08)),
    'neck': ('chest', (0, 0, 2.08), (0, 0, 2.25)),
    'head': ('neck', (0, 0, 2.25), (0, 0, 3.6)),
}


def arm_point(side, d):
    """A point `d` along the arm in the rest pose: hanging out from the body at an angle."""
    a = math.radians(48)
    return Vector((side * (.5 + d * cos(a)), .02, 2.0 - d * sin(a)))


for tag, s in (('L', 1), ('R', -1)):
    BONES[f'shoulder.{tag}'] = ('chest', (s * .18, .02, 2.0), tuple(arm_point(s, 0)))
    BONES[f'arm.{tag}'] = (f'shoulder.{tag}', tuple(arm_point(s, 0)), tuple(arm_point(s, .55)))
    BONES[f'forearm.{tag}'] = (f'arm.{tag}', tuple(arm_point(s, .55)), tuple(arm_point(s, 1.02)))
    BONES[f'hand.{tag}'] = (f'forearm.{tag}', tuple(arm_point(s, 1.02)), tuple(arm_point(s, 1.3)))
    BONES[f'fingers.{tag}'] = (f'hand.{tag}', tuple(arm_point(s, 1.02 + .29 * HAND)), tuple(arm_point(s, 1.02 + .43 * HAND)))
    BONES[f'tips.{tag}'] = (f'fingers.{tag}', tuple(arm_point(s, 1.02 + .43 * HAND)), tuple(arm_point(s, 1.02 + .58 * HAND)))
    BONES[f'thigh.{tag}'] = ('hips', (s * .3, 0, .95), (s * .34, 0, .62))
    BONES[f'shin.{tag}'] = (f'thigh.{tag}', (s * .34, 0, .62), (s * .36, .02, .3))
    BONES[f'foot.{tag}'] = (f'shin.{tag}', (s * .36, .02, .3), (s * .4, -.5, .1))
# The thumbs need the hand's own frame, so they are added below.


class Hand:
    """Frame of a hand: along the fingers, across the knuckles towards the thumb, and out of the back of the hand."""

    def __init__(self, s):
        self.o = arm_point(s, 1.02)
        self.along = (arm_point(s, 1.3) - self.o).normalized()
        self.thumb = Vector((0, -1, 0))
        self.back = self.thumb.cross(self.along).normalized() * s
        if self.back.x * s < 0:
            self.back.negate()

    def at(self, a, t, b):
        return self.o + (self.along * a + self.thumb * t + self.back * b) * HAND


HANDS = {'L': Hand(1), 'R': Hand(-1)}
for tag, h in HANDS.items():
    BONES[f'thumb.{tag}'] = (f'hand.{tag}', tuple(h.at(.1, .13, -.02)), tuple(h.at(.24, .3, -.03)))

arm_data = bpy.data.armatures.new('mascot')
rig = bpy.data.objects.new('mascot', arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name, (parent, head, tail) in BONES.items():
    b = arm_data.edit_bones.new(name)
    b.head, b.tail = head, tail
    if parent:
        b.parent = arm_data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')

# ---------------------------------------------------------------- mesh building
SHAPES = ['blink', 'happy', 'sad', 'closed', 'open', 'round', 'wide', 'angry', 'half', 'big', 'hide', 'up', 'side', 'smirk', 'cool']


class Part:
    """Collects geometry of one mesh. Weights are a bone name, or a function from a point to {bone: weight}."""

    def __init__(self, name):
        self.name, self.v, self.f, self.m, self.w, self.keys = name, [], [], [], [], {}

    def add(self, verts, faces, mat, weight, keys=None):
        base = len(self.v)
        self.v += [Vector(p) for p in verts]
        self.f += [[i + base for i in f] for f in faces]
        self.m += [mat] * len(faces)
        self.w += [({weight: 1.0} if isinstance(weight, str) else weight(Vector(p))) for p in verts]
        for k, moved in (keys or {}).items():
            for i, p in enumerate(moved):
                self.keys.setdefault(k, {})[base + i] = Vector(p)

    def build(self):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        used = sorted(set(self.m))
        for m in used:
            me.materials.append(MATERIALS[m])
        me.polygons.foreach_set('material_index', [used.index(m) for m in self.m])
        me.update()
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        for bone in {b for w in self.w for b in w}:
            g = ob.vertex_groups.new(name=bone)
            for i, w in enumerate(self.w):
                if w.get(bone, 0) > .001:
                    g.add([i], w[bone], 'REPLACE')
        if self.keys:
            ob.shape_key_add(name='Basis')
            for k in (k for k in SHAPES if k in self.keys):
                key = ob.shape_key_add(name=k, from_mix=False)
                key.value = 0
                for i, p in self.keys.get(k, {}).items():
                    key.data[i].co = p
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(42))
        ob.parent = rig
        ob.modifiers.new('rig', 'ARMATURE').object = rig
        return ob


def grid(fn, nu, nv, close_u=False, close_v=False, flip=False):
    """Mesh of fn(u, v) with u and v from 0 to 1."""
    cu, cv = nu if close_u else nu + 1, nv if close_v else nv + 1
    verts = [fn(i / nu, j / nv) for j in range(cv) for i in range(cu)]
    faces = []
    for j in range(nv):
        for i in range(nu):
            a, b = i, (i + 1) % cu
            c, d = j * cu, ((j + 1) % cv) * cu
            q = [a + c, b + c, b + d, a + d]
            faces.append(q[::-1] if flip else q)
    return verts, faces


def outward(verts, faces, center=None):
    """Turns the faces of a closed convex-like piece to look away from its middle."""
    c = Vector(center) if center is not None else sum((Vector(v) for v in verts), Vector()) / len(verts)
    out = []
    for f in faces:
        p = [Vector(verts[i]) for i in f]
        n = sum(((p[i] - p[0]).cross(p[(i + 1) % len(p)] - p[0]) for i in range(1, len(p) - 1)), Vector())
        mid = sum(p, Vector()) / len(p)
        out.append(f if n.dot(mid - c) >= 0 else f[::-1])
    return verts, out


def ellipsoid(center, r, e1=1.0, e2=1.0, nu=32, nv=20, turn=None):
    """Superellipsoid. Exponents under 1 make it boxier with round edges."""
    c = Vector(center)

    def fn(u, v):
        a, b = u * 2 * pi, (v - .5) * pi
        p = Vector((r[0] * spow(cos(b), e1) * spow(cos(a), e2), r[1] * spow(cos(b), e1) * spow(sin(a), e2), r[2] * spow(sin(b), e1)))
        return c + (turn @ p if turn else p)
    v, f = grid(fn, nu, nv, close_u=True)
    return outward(v, f, c)


def tube(points, radius, n=10, closed=False, squash=None):
    """Pipe along points. `radius` is a number or a function of 0..1. Open ends are rounded off by a cap."""
    pts = [Vector(p) for p in points]
    rad = radius if callable(radius) else (lambda t: radius)
    count = len(pts)
    verts, faces, normal = [], [], None
    for i, p in enumerate(pts):
        before = pts[i - 1] if i or closed else p
        after = pts[(i + 1) % count] if i < count - 1 or closed else p
        d = (after - before).normalized()
        if normal is None:
            normal = d.orthogonal().normalized() if squash is None else (Vector(squash[0]) - d * d.dot(Vector(squash[0]))).normalized()
        normal = (normal - d * d.dot(normal)).normalized()
        side = d.cross(normal)
        r = rad(i / max(1, count - 1))
        k = squash[1] if squash else 1
        verts += [p + normal * cos(a) * r * k + side * sin(a) * r for a in (2 * pi * j / n for j in range(n))]
    rings = count if closed else count - 1
    for i in range(rings):
        for j in range(n):
            a, b, c = i * n, ((i + 1) % count) * n, (j + 1) % n
            faces.append([a + j, a + c, b + c, b + j])
    if not closed:
        for end, order in ((0, -1), (count - 1, 1)):
            verts.append(pts[end])
            faces += [[len(verts) - 1, end * n + (j if order > 0 else (j + 1) % n), end * n + ((j + 1) % n if order > 0 else j)] for j in range(n)]
    return verts, faces


def capsule(a, b, ra, rb=None, n=14, turn=5):
    """Rounded stick from a to b."""
    a, b, rb = Vector(a), Vector(b), rb or ra
    d = (b - a).normalized()
    pts, rad = [], []
    for i in range(turn + 1):
        t = i / turn * pi / 2
        pts.append(a - d * ra * cos(t)); rad.append(max(ra * sin(t), 1e-3))
    for i in range(turn + 1):
        t = i / turn * pi / 2
        pts.append(b + d * rb * sin(t)); rad.append(max(rb * cos(t), 1e-3))
    return tube(pts, lambda t: rad[round(t * (len(pts) - 1))], n)


def lathe(profile, n=48, a0=0.0, a1=2 * pi, squash=1.0, center=(0, 0), flip=False):
    """Turns (radius, z) points around the vertical axis. Angle 0 looks forward (-Y). `squash` flattens front to back."""
    full = abs(a1 - a0 - 2 * pi) < 1e-6
    m = len(profile) - 1

    def fn(u, v):
        r, z = profile[round(v * m)]
        a = a0 + (a1 - a0) * u
        return Vector((center[0] + r * sin(a), center[1] - r * cos(a) * squash, z))
    return grid(fn, n, m, close_u=full, flip=flip)


def curve_through(points, n):
    """Smooth curve through the given points (Catmull-Rom)."""
    p = [Vector(q) for q in points]
    p = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]
    out = []
    for i in range(n + 1):
        t = i / n * (len(p) - 3)
        k = min(int(t), len(p) - 4)
        t -= k
        a, b, c, d = p[k:k + 4]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


# ---------------------------------------------------------------- flat artwork: the W and the name
def w_shape():
    """The WHSTO W, one unit wide: four strokes with level tops and a fold in the middle."""
    left = [(-.5, .36), (-.3, .36), (-.185, -.06), (-.03, .2), (.1, .2)]
    outline = [(-.5, .36), (-.31, .36), (-.19, -.09), (-.02, .23), (.1, .23), (.18, -.09), (.32, .36), (.5, .36),
               (.27, -.36), (.12, -.36), (.03, -.07), (-.13, -.36), (-.28, -.36)]
    del left
    tris = mathutils.geometry.tessellate_polygon([[Vector((x, y, 0)) for x, y in outline]])
    return [Vector((x, y, 0)) for x, y in outline], [list(t) for t in tris]


FONT = bpy.data.fonts.load(os.path.join(HERE, 'Poppins-Bold.ttf'))


def text_shape(text, width):
    c = bpy.data.curves.new('text', 'FONT')
    c.body, c.font, c.align_x, c.align_y, c.resolution_u = text, FONT, 'CENTER', 'CENTER', 3
    ob = bpy.data.objects.new('text', c)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    xs = [v.co.x for v in me.vertices]
    k = width / (max(xs) - min(xs))
    verts, faces = [v.co * k for v in me.vertices], [list(p.vertices) for p in me.polygons]
    bpy.data.objects.remove(ob)
    return verts, faces


def subdivide(verts, faces, limit):
    """Splits long triangles so artwork can follow a round surface."""
    import bmesh
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f in faces:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    for _ in range(4):
        long = [e for e in bm.edges if e.calc_length() > limit]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    out = [v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return out


def cut(verts, faces, point, normal, below):
    """The half of a mesh on one side of a plane."""
    import bmesh
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f in faces:
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=point, plane_no=normal, clear_outer=below, clear_inner=not below)
    bm.verts.index_update()
    out = [v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return out


def stick_on(part, art, surface, mat, weight, limit=.05, scale=1.0, at=(0, 0), slant=0.0):
    """Lays flat artwork on a surface given as a function from (x, y) to a point just above it."""
    verts, faces = art
    verts, faces = subdivide([v * scale for v in verts], faces, limit)
    placed = [surface(v.x + v.y * slant + at[0], v.y + at[1]) for v in verts]
    # Keep the side that looked at the reader facing out.
    fixed = [f if (verts[f[1]] - verts[f[0]]).cross(verts[f[2]] - verts[f[0]]).z > 0 else f[::-1] for f in faces]
    part.add(placed, fixed, mat, weight)


body = Part('body')
face = Part('face')

# ---------------------------------------------------------------- head
HC, HR = Vector((0, 0, 3.0)), (1.08, .92, .86)
HN = 2.7


def head_y(x, z, lift=0.0):
    """Front of the head at x and z."""
    k = 1 - abs(x / (HR[0] + lift)) ** HN - abs((z - HC.z) / (HR[2] + lift)) ** HN
    return HC.y - (HR[1] + lift) * max(k, 0) ** (1 / HN)


body.add(*ellipsoid(HC, HR, 2 / HN, 2 / HN, 56, 36), 'shell', 'head')

FW, FH, FZ = .86, .575, 2.86


def face_edge(a, k=1.0, n=4.2):
    return spow(cos(a), 2 / n) * FW * k, FZ + spow(sin(a), 2 / n) * FH * k


def on_face(x, z, lift=.012):
    """A point on the face plate."""
    return Vector((x, head_y(x, z) - lift, z))


def plate(u, v):
    x, z = face_edge(u * 2 * pi, max(v, .001))
    return on_face(x, z, .004 + .01 * (1 - v ** 6))


v, f = grid(plate, 64, 12, close_u=True)
body.add(*outward(v, f, HC), 'face', 'head')
rim = [on_face(*face_edge(2 * pi * i / 80, 1.04), .012) for i in range(80)]
body.add(*outward(*tube(rim, .056, 10, closed=True), HC), 'shell', 'head')
# The tube's inner half faces the plate, so it must not follow the head's middle.
n_rim = 80 * 10
body.f[-n_rim:] = [[i + len(body.v) - n_rim for i in q] for q in tube(rim, .056, 10, closed=True)[1]]

# Eyes: grids that the shape keys squash into blinks and smiles.
EX, EZ, ERX, ERZ = .405, 2.93, .165, .205


def eye(s, mat, cx, cz, rx, rz, lift, bulge, rings=8, n=28, hide=(), roll=0.0):
    def flat(k, u, v):
        a = u * 2 * pi
        r = max(v, .001)
        x, z = cos(a) * r, sin(a) * r
        px, pz, up = cx + x * rx, cz + z * rz, lift + bulge * math.sqrt(max(0, 1 - r * r))
        if k == 'blink':
            pz, up = EZ - .045 + z * .02 - (1 - x * x) * .035, lift + .004
        elif k == 'happy':
            pz, up = EZ - .07 + (1 - x * x) * .13 + z * .032, lift + .006
        elif k == 'sad':
            # Lids that lean outwards and down.
            pz = min(pz, EZ + .1 - (px - EX) * .55)
        elif k == 'angry':
            # Lids that lean inwards and down.
            pz = min(pz, EZ + .07 + (px - EX) * .7)
        elif k == 'half':
            pz = min(pz, EZ + .035)
        elif k == 'big':
            px, pz = EX + (px - EX) * 1.22, EZ + (pz - EZ) * 1.24
        elif k == 'up':
            pz += roll
        elif k == 'side':
            # Both eyes towards the character's left.
            px += roll * s * .8
        if k in hide or k == 'hide':
            px, pz, up = cx, cz, -.05
        return on_face(s * px, pz, up)

    def make(k):
        return grid(lambda u, v: flat(k, u, v), n, rings, close_u=True, flip=s > 0)
    v, f = make('')
    face.add(v, f, mat, 'head', {k: make(k)[0] for k in ('blink', 'happy', 'sad', 'angry', 'half', 'big', 'hide', *(('up', 'side') if roll else ()))})


for s in (1, -1):
    eye(s, 'eye', EX, EZ, ERX, ERZ, .02, .045)
    eye(s, 'iris', EX, EZ - .085, ERX * .74, ERZ * .47, .052, .012, 4, 20, hide=('blink', 'happy'), roll=.1)
    eye(s, 'eye', EX, EZ - .02, ERX * .7, ERZ * .56, .064, .008, 4, 20, hide=('blink', 'happy'), roll=.09)
    eye(s, 'white', EX + (.03 if s > 0 else -.03) * s, EZ + .095, .042, .048, .075, .008, 3, 14, hide=('blink', 'happy'), roll=.05)
    for k in (0, 1):
        z = 2.655 - k * .055
        x = .6 - k * .012
        line = [on_face(s * (x + d), z + d * .12 * 1, .02) for d in (-.07, -.03, .03, .07)]
        body.add(*tube(line, .0165, 8, squash=((0, -1, 0), .5)), 'lilac', 'head')

# Mouth: a dark opening between an upper and a lower lip line.
MZ = 2.70


def lips(k):
    """Half width, corner height, upper lip at the middle, lower lip at the middle."""
    return {'': (.165, .055, .02, -.115), 'closed': (.15, .04, -.028, -.05), 'open': (.17, .05, .035, -.2),
            'round': (.075, 0, .07, -.095), 'wide': (.2, .06, .025, -.075), 'sad': (.14, -.07, .035, .008),
            'angry': (.17, -.075, .045, -.045), 'smirk': (.15, .045, -.02, -.045)}[k]


def mouth_fn(k, inset=0.0, lower_from=None, lift=.02):
    w, corner, top, low = lips(k)

    def fn(u, v):
        x = 2 * u - 1
        curve = 1 - abs(x) ** 2.3
        round_ends = math.sqrt(max(0, 1 - x ** 8))
        hi, lo = corner + (top - corner) * curve, corner + (low - corner) * (1 - abs(x) ** 3)
        if k == 'round':
            hi, lo = .07 * math.sqrt(max(0, 1 - x * x)), -.095 * math.sqrt(max(0, 1 - x * x))
        if k == 'smirk':
            hi, lo = hi + x * .05 + x * x * .01, lo + x * .05 + x * x * .01
        thick = .012 * round_ends
        hi, lo = hi + thick, lo - thick
        if lower_from is not None:
            # The tongue: a hill in the lower part.
            hi2 = lo + (hi - lo) * .5 * (1 - x * x)
            hi, lo = hi2, lo + (hi - lo) * .03
            return on_face(x * w * .62, MZ + lo + (hi - lo) * v, lift)
        return on_face(x * w, MZ + lo + (hi - lo) * v, lift)
    return fn


for mat, tongue, lift in (('mouth', None, .02), ('tongue', True, .027)):
    v, f = grid(mouth_fn('', lower_from=tongue, lift=lift), 26, 6)
    face.add(v, f, mat, 'head', {k: grid(mouth_fn(k, lower_from=tongue, lift=lift), 26, 6)[0] for k in ('closed', 'open', 'round', 'wide', 'sad', 'angry', 'smirk')})

# Headphones
for s in (1, -1):
    c = Vector((s * 1.02, .02, 2.93))
    axis = Matrix.Rotation(s * pi / 2, 3, 'Y')
    lean = Matrix.Rotation(-s * .1, 3, 'Z')

    def disc(profile, mat, n=48):
        """Profile of (radius, distance from the ear)."""
        v, f = lathe([(max(r, 1e-3), z) for r, z in profile], n)
        v = [c + lean @ (axis @ Vector(p)) for p in v]
        body.add(*outward(v, f, c + Vector((s * .02, 0, 0))), mat, 'head')
    disc([(.3, -.1), (.42, -.1), (.475, -.05), (.49, .02), (.475, .09), (.43, .125), (.38, .13)], 'black')
    disc([(.36, .1), (.42, .115), (.445, .16), (.435, .2), (.4, .222)], 'glow')
    disc([(.38, .19), (.405, .215), (.4, .25), (.365, .262)], 'ice')
    disc([(.375, .22), (.365, .272), (.33, .292), (.2, .297), (0, .298)], 'black')
    stick_on(body, w_shape(), lambda x, y: c + lean @ Vector((s * .303, s * x, y)), 'lilac', 'head', scale=.4, slant=.12)
band = [Vector((sin(a) * 1.125, .12, 2.96 + cos(a) * .985)) for a in [-1.36 + 2.72 * i / 40 for i in range(41)]]
body.add(*tube(band, .062, 12, squash=((0, 1, 0), 1.9)), 'black', 'head')

# Crown: a part of its own, because the family does not wear one
crown = Part('crown')
tilt = Matrix.Translation(Vector((-.2, .02, 3.78))) @ Matrix.Rotation(-.2, 4, 'Y') @ Matrix.Rotation(-.06, 4, 'X')
POINTS, CR = 6, .43


def crown_top(a):
    k = abs(((a * POINTS / (2 * pi)) % 1) - .5) * 2
    return .17 + .27 * k ** 1.25


def crown_wall(u, v):
    a = u * 2 * pi
    inner = v > .5
    t = (1 - v) * 2 if inner else v * 2
    z = crown_top(a) * t
    r = CR + .12 * t * t - (.028 if inner else 0)
    return tilt @ Vector((r * sin(a), -r * cos(a), z))


v, f = grid(crown_wall, 72, 12, close_u=True, flip=False)
crown.add(v, f, 'gold', 'head')
for z, r in ((.01, .042), (.11, .018)):
    ring = [tilt @ Vector(((CR + .005) * sin(a), -(CR + .005) * cos(a), z)) for a in [2 * pi * i / 56 for i in range(56)]]
    crown.add(*tube(ring, r, 10, closed=True), 'gold', 'head')
for i in range(POINTS):
    a = 2 * pi * i / POINTS
    r = CR + .125
    crown.add(*ellipsoid(tilt @ Vector((r * sin(a), -r * cos(a), crown_top(a) + .035)), (.062,) * 3, nu=16, nv=10), 'gold', 'head')
gem, gem_axis = [], tilt @ Vector((0, -(CR + .05), .215))
for x, z, y in ((0, .11, 0), (.075, 0, 0), (0, -.11, 0), (-.075, 0, 0), (0, 0, -.045)):
    gem.append(tilt @ Vector((x, -(CR + .045) + y, .215 + z)))
crown.add(gem, [[0, 3, 4], [3, 2, 4], [2, 1, 4], [1, 0, 4]], 'glow', 'head')
frame = [tilt @ Vector((x * 1.12, -(CR + .035), .215 + z * 1.12)) for x, z in ((0, .11), (.075, 0), (0, -.11), (-.075, 0))]
crown.add(*tube(frame, .013, 8, closed=True), 'gold', 'head')

# Sunglasses, pushed up on the forehead. The shape key `cool` brings them down over the eyes.
shades = Part('shades')


def glasses(x, y, lift, down=False):
    """The glasses' own flat plane bent around the forehead, or around the face."""
    if down:
        z = EZ + .02 + y * .95
        return Vector((x, head_y(min(abs(x), .98), z) - lift - .075, z))
    z = 3.43 + y * .86
    k = 1 - abs(x / (HR[0] + .1)) ** HN - abs((z - .1 - HC.z) / (HR[2] + .12)) ** HN
    front = -(HR[1] + .1) * max(k, .02) ** (1 / HN)
    return Vector((x, front - lift + .02 + max(0, y) * -.1, z))


def worn(make, mat):
    v, f = make(False)
    shades.add(v, f, mat, 'head', {'cool': make(True)[0]})


for s in (1, -1):
    def lens_edge(a, k=1.0, s=s):
        x, y = spow(cos(a), .42) * .335 * k, spow(sin(a), .42) * .205 * k
        return s * (.45 + x * (1 + .1 * y)), y + x * .05

    worn(lambda d: tube([glasses(*lens_edge(2 * pi * i / 48), .03, d) for i in range(48)], .038, 10, closed=True), 'black')
    worn(lambda d, s=s: grid(lambda u, w: glasses(*lens_edge(u * 2 * pi, max(w, .001)), .03 + .02 * (1 - w * w), d), 48, 6, close_u=True, flip=s > 0), 'lens')
    worn(lambda d, s=s: tube(curve_through([glasses(s * .8, .13, .02, d), (s * 1.08, -.55, 3.05) if d else (s * 1.0, -.62, 3.5), (s * 1.12, -.3, 3.05 if d else 3.42), (s * 1.12, .05, 3.0 if d else 3.3)], 14), .036, 8, squash=((0, 0, 1), 1.5)), 'black')
worn(lambda d: tube([glasses(x, .07 - x * x * 1.5, .045, d) for x in (-.13, -.06, 0, .06, .13)], .03, 8), 'black')

# ---------------------------------------------------------------- torso
SQ = .8


def torso_weight(p):
    a, b = smooth(1.12, 1.42, p.z), smooth(1.55, 1.95, p.z)
    return {'hips': (1 - a), 'spine': a * (1 - b), 'chest': a * b}


def profile(points, n):
    return [(p.x, p.y) for p in curve_through([(r, z, 0) for r, z in points], n)]


body.add(*lathe(profile([(.44, 1.0), (.5, 1.2), (.52, 1.5), (.5, 1.85), (.36, 2.08), (.24, 2.2)], 16), 44, squash=SQ), 'shirt', torso_weight)
body.add(*lathe(profile([(.2, 2.05), (.22, 2.3)], 3), 28, squash=.9), 'black', 'neck')
# Belt and buckle
body.add(*lathe([(.49, 1.07), (.535, 1.085), (.54, 1.13), (.535, 1.175), (.49, 1.19)], 44, squash=SQ), 'black', 'hips')
v, f = ellipsoid((0, -.445, 1.13), (.125, .03, .105), .25, .25, 32, 12)
body.add(v, f, 'gold', 'hips')
v, f = ellipsoid((0, -.462, 1.13), (.1, .022, .08), .25, .25, 32, 12)
body.add(v, f, 'black', 'hips')
stick_on(body, w_shape(), lambda x, y: Vector((x, -.4865, 1.13 + y)), 'gold', 'hips', scale=.135)

# Jacket: an open shell, a lining, a hem, zips and a collar
GAP = .42
JACKET = [(.6, 1.2), (.64, 1.32), (.67, 1.55), (.665, 1.8), (.58, 1.99), (.42, 2.12), (.31, 2.18)]


def gap(z):
    """Half of the front opening, as an angle."""
    return GAP + .1 * smooth(1.6, 2.1, z)


def jacket(rad_off, z_from=0.0, z_to=1.0, n=60, m=20, flip=False):
    prof = profile(JACKET, 60)

    def fn(u, v):
        r, z = prof[round((z_from + (z_to - z_from) * v) * 60)]
        g = gap(z)
        a = g + (2 * pi - 2 * g) * u
        fold = .008 * sin(a * 9 + z * 7) * smooth(2.1, 1.5, z)
        r += rad_off + fold
        return Vector((r * sin(a), -r * cos(a) * SQ, z))
    return fn, grid(fn, n, m, flip=flip)


outer, mesh = jacket(0)
body.add(*mesh, 'cloth', torso_weight)
inner, mesh = jacket(-.035, flip=True)
body.add(*mesh, 'purple', torso_weight)
for u in (0, 1):
    edge = [(outer(u, i / 20) + inner(u, i / 20)) / 2 for i in range(21)]
    body.add(*tube(edge, .026, 8), 'cloth', torso_weight)
    zip_line = [Vector((p.x * (.985), p.y - .024, p.z)) for p in edge]
    body.add(*tube(zip_line, .0125, 6), 'gold', torso_weight)
hem = [outer(u / 60, 0) for u in range(61)]
body.add(*tube(hem, .06, 10, squash=((0, 0, 1), 1.3)), 'cloth', torso_weight)
stripe = [outer(u / 60, .13) * 1 for u in range(61)]
for part_range in ((3, 17), (43, 57)):
    line = [Vector((p.x * 1.025, p.y * 1.025, 1.225)) for p in hem[part_range[0]:part_range[1]]]
    line = [Vector((p.x * 1.062, p.y * 1.062, 1.2)) for p in hem[part_range[0]:part_range[1]]]
    body.add(*tube(line, .02, 8, squash=((0, 0, 1), 1.1)), 'trim', torso_weight)


def collar(rad, lift, flip):
    def fn(u, v):
        a = .5 + (2 * pi - 1) * u
        back = .5 - .5 * cos(a)
        r = .4 + rad + .3 * sin(v * pi * .5) + .02 * back
        z = 2.04 + lift + (.17 + .16 * back) * v - .16 * (1 - back) * (1 - v)
        return Vector((r * sin(a), -r * cos(a) * .92 + .03, z))
    return fn, grid(fn, 44, 8, flip=flip)


c_in, mesh = collar(0, 0, True)
body.add(*mesh, 'purple', 'chest')
c_out, mesh = collar(.045, -.01, False)
body.add(*mesh, 'cloth', 'chest')
lip = [(c_in(i / 44, 1) + c_out(i / 44, 1)) / 2 for i in range(45)]
body.add(*tube(lip, .032, 8), 'cloth', 'chest')
for u in (0, 1):
    body.add(*tube([(c_in(u, i / 8) + c_out(u, i / 8)) / 2 for i in range(9)], .03, 8), 'cloth', 'chest')


def chest_front(x, z):
    """Just above the jacket's front."""
    prof = profile(JACKET, 60)
    r = min(prof, key=lambda q: abs(q[1] - z))[0]
    lo, hi = prof[0], prof[-1]
    for a, b in zip(prof, prof[1:]):
        if a[1] <= z <= b[1]:
            r = a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])
    del lo, hi
    r += .016
    return Vector((x, -math.sqrt(max(r * r - x * x, 0)) * SQ - .002, z))


stick_on(body, w_shape(), chest_front, 'mark', torso_weight, .03, .17, (-.435, 1.68), .1)
stick_on(body, text_shape('WHSTO AI', .25), chest_front, 'label', torso_weight, .03, 1, (-.435, 1.545))

# Chain and medallion
chain = curve_through([(-.27, -.27, 2.13), (-.21, -.4, 1.98), (-.1, -.455, 1.87), (0, -.475, 1.835), (.1, -.455, 1.87), (.21, -.4, 1.98), (.27, -.27, 2.13)], 44)
body.add(*tube(chain, lambda t: .0165 + .006 * sin(t * 44 * pi), 8), 'gold', 'chest')
flat = Matrix.Rotation(pi / 2, 3, 'X')
for r, mat, y in ((.108, 'gold', 0), (.084, 'black', -.012)):
    v, f = lathe([(1e-3, 0), (r * .92, 0), (r, .012), (r, .03), (r * .92, .042), (1e-3, .042)], 32)
    v = [flat @ Vector(p) + Vector((0, -.468 + y, 1.72)) for p in v]
    body.add(*outward(v, f), mat, 'chest')
stick_on(body, w_shape(), lambda x, y: Vector((x, -.5245, 1.72 + y)), 'gold', 'chest', scale=.115)

# ---------------------------------------------------------------- arms and hands
for tag, s in (('L', 1), ('R', -1)):
    base, axis = arm_point(s, 0), (arm_point(s, 1) - arm_point(s, 0)).normalized()

    def arm_weight(p, tag=tag, base=base, axis=axis):
        d = (p - base).dot(axis)
        a, b = smooth(-.12, .14, d), smooth(.42, .68, d)
        return {'chest': (1 - a) * .55, f'shoulder.{tag}': (1 - a) * .45, f'arm.{tag}': a * (1 - b), f'forearm.{tag}': a * b}

    # Puffed sleeve with soft folds
    along = [base + axis * d for d in [-.16 + 1.16 * i / 30 for i in range(31)]]

    def sleeve(t):
        d = -.16 + 1.16 * t
        r = .235 + .05 * smooth(-.16, .2, d) + .045 * sin(max(0, (d - .1)) / .85 * pi)
        r *= 1 - .28 * smooth(.82, 1.0, d) - .35 * smooth(.02, -.16, d)
        return r + .009 * sin(d * 30) * smooth(.1, .4, d)
    body.add(*tube(along, sleeve, 26), 'cloth', arm_weight)
    for d, r, mat, thick in ((.985, .195, 'cloth', .052), (.86, .292, 'trim', .016), (.16, .287, 'trim', .012)):
        o = base + axis * d
        n1 = axis.orthogonal().normalized()
        n2 = axis.cross(n1)
        ring = [o + n1 * cos(a) * r + n2 * sin(a) * r for a in [2 * pi * i / 36 for i in range(36)]]
        body.add(*tube(ring, thick, 8, closed=True, squash=(axis, 1.7)), mat, arm_weight)

    h = HANDS[tag]
    turn = Matrix((h.along, h.thumb, h.back)).transposed()
    body.add(*ellipsoid(h.at(.17, 0, 0), tuple(q * HAND for q in (.2, .185, .125)), .85, .85, 28, 18, turn), 'glove', f'hand.{tag}')
    body.add(*capsule(h.at(-.05, 0, 0), h.at(.06, 0, 0), .16, .17), 'glove', f'hand.{tag}')
    for i, length in enumerate((.155, .185, .175, .13)):
        t = .128 - i * .086

        def finger_weight(p, tag=tag, h=h):
            d = (p - h.o).dot(h.along) / HAND
            a, b = smooth(.24, .34, d), smooth(.38, .48, d)
            return {f'hand.{tag}': 1 - a, f'fingers.{tag}': a * (1 - b), f'tips.{tag}': a * b}
        pts = [h.at(.2 + (.2 + length) * k / 12, t * (1 + .12 * k / 12), .01) for k in range(13)]
        end = len(pts) - 1

        def finger(q, end=end):
            left = (1 - q) * (.2 + length)
            return max(HAND * .058 * math.sqrt(max(0, 1 - max(0, (.058 - left) / .058) ** 2)), .004)
        body.add(*tube(pts[:-1] + [h.at(.2 + (.2 + length) * k, t * (1 + .12 * k), .01) for k in (.95, .975, .99, 1)],
                       lambda q, L=length: finger([*[k / 12 for k in range(12)], .95, .975, .99, 1][round(q * 15)]), 12), 'glove', finger_weight)
    body.add(*capsule(h.at(.08, .1, -.02), h.at(.27, .285, -.035), .075 * HAND, .068 * HAND), 'glove', f'thumb.{tag}')

# ---------------------------------------------------------------- legs and shoes
body.add(*lathe(profile([(.02, .84), (.3, .85), (.45, .93), (.485, 1.05), (.47, 1.14)], 10), 44, squash=SQ), 'pants', 'hips')
for tag, s in (('L', 1), ('R', -1)):
    def leg_weight(p, tag=tag):
        a, b = smooth(1.0, .84, p.z), smooth(.74, .52, p.z)
        return {'hips': 1 - a, f'thigh.{tag}': a * (1 - b), f'shin.{tag}': a * b}
    line = [Vector((s * (.24 + .12 * smooth(1.0, .5, z)), .01, z)) for z in [1.0 - .7 * i / 18 for i in range(19)]]
    body.add(*tube(line, lambda t: .235 + .03 * t + .012 * sin(t * 22) * t, 24), 'pants', leg_weight)
    seam = [p + Vector((s * (.248 + .03 * i / 18 + .012 * sin(i / 18 * 22) * i / 18), 0, 0)) for i, p in enumerate(line)][3:16]
    body.add(*tube(seam, .014, 6, squash=((0, 1, 0), 1.6)), 'trim', leg_weight)

    out = Matrix.Rotation(s * .2, 3, 'Z')
    foot = Vector((s * .37, -.17, 0))
    at = lambda x, y, z: foot + out @ Vector((x, y, z))  # noqa: E731
    b = f'foot.{tag}'

    def sole(y):
        """Half width of the shoe along its length."""
        return .265 + .045 * smooth(.2, -.3, y) - .02 * smooth(-.3, -.5, y)

    def slab(z0, z1, grow, mat, y0=.42, y1=-.55, bevel=.035):
        rows = [(0, z0, 0), (1, z0, -bevel), (1, z0 + bevel * .7, 0), (1, z1 - bevel * .7, 0), (1, z1, -bevel), (0, z1, 0)]

        def fn(u, w):
            k, z, inset = rows[round(w * 5)]
            a = u * 2 * pi
            cy, ry = (y0 + y1) / 2, (y0 - y1) / 2 + grow + inset
            y = cy + spow(sin(a), .72) * ry * max(k, .01)
            return at(spow(cos(a), .72) * (sole(y) + grow + inset) * max(k, .01), y, z)
        v, f = grid(fn, 48, 5, close_u=True)
        body.add(*outward(v, f), mat, b)
    slab(0, .05, 0, 'black')
    slab(.045, .165, .012, 'shell')

    def upper(u, w):
        """Height field of the shoe above the sole, from the toe cap up to the ankle."""
        a = u * 2 * pi
        t = w * pi / 2
        ry, cy = .485, -.065
        y = cy + spow(sin(a), .74) * ry * cos(t) ** .62
        x = spow(cos(a), .74) * sole(y) * cos(t) ** .62
        top = .16 + .15 * smooth(-.55, -.4, y) + .27 * smooth(-.34, .06, y)
        return at(x * (1 - .12 * sin(t)), y + .05 * sin(t), .15 + top * spow(sin(t), .8))
    v, f = grid(upper, 48, 16, close_u=True)
    v, f = outward(v, f, at(0, 0, .1))
    for mat, front in (('black', False), ('shell', True)):
        body.add(*cut(v, f, at(0, -.34, .3), out @ Vector((0, 1, .25)), front), mat, b)
    # Collar around the ankle, laces, and a coloured panel on both sides
    ring = [at(cos(a) * .215, .07 + sin(a) * .215, .555 + .03 * sin(a)) for a in [2 * pi * i / 30 for i in range(30)]]
    body.add(*tube(ring, .07, 10, closed=True), 'cloth', b)
    body.add(*tube([p + Vector((0, 0, -.095)) + (p - at(0, .07, p.z)) * .2 for p in ring], .02, 8, closed=True), 'glow', b)
    for i in range(3):
        y, z = -.33 + i * .1, .39 + i * .075
        lace = [at(x, y + x * x * .5, z - x * x * 2.1) for x in (-.15, -.1, -.05, 0, .05, .1, .15)]
        body.add(*tube(lace, .027, 8, squash=((0, 0, 1), .75)), 'lilac', b)
    for q in (1, -1):
        def panel(u, w, q=q):
            y = .2 - .34 * u + .07 * (w - .5)
            z = .2 + .17 * w
            t = math.asin(min(1, ((z - .15) / (.16 + .15 * smooth(-.55, -.4, y) + .27 * smooth(-.34, .06, y))) ** 1.25))
            c0 = cos(t) ** .62
            sy = max(-1, min(1, (y - .05 * sin(t) + .065) / (.485 * c0)))
            cx = max(0, 1 - abs(sy) ** (2 / .74)) ** (.74 / 2)
            return at(q * (cx * sole(y) * c0 * (1 - .12 * sin(t)) + .012), y, z)
        v, f = grid(panel, 10, 5, flip=q > 0)
        body.add(v, f, 'lilac', b)

# ---------------------------------------------------------------- wardrobe and family: hidden until worn
extras = {}


def extra(name):
    return extras.setdefault(name, Part(name))


def chest_side(x, z, lift=.0):
    p = chest_front(x, z)
    return Vector((p.x, p.y - lift, p.z))


def back_side(x, z):
    """Just behind the jacket's back, read from behind."""
    p = chest_front(-x, z)
    return Vector((p.x, -p.y + .012, p.z))


stick_on(extra('wear-back'), w_shape(), back_side, 'mark', torso_weight, .04, .5, (0, 1.62))

# Doctor: a cross on the chest and a stethoscope
stick_on(extra('wear-doctor'), ([Vector((x, y, 0)) for x, y in ((-.3, .1), (-.1, .1), (-.1, .3), (.1, .3), (.1, .1), (.3, .1), (.3, -.1), (.1, -.1), (.1, -.3), (-.1, -.3), (-.1, -.1), (-.3, -.1))],
                                [[0, 1, 10, 11], [2, 3, 8, 9], [4, 5, 6, 7]]), chest_front, 'accent', torso_weight, .03, .26, (.435, 1.64))
steth = curve_through([(-.4, .1, 2.2), (-.36, -.32, 2.14), (-.24, -.56, 1.9), (-.1, -.6, 1.62), (0, -.6, 1.52), (.1, -.6, 1.62), (.24, -.56, 1.9), (.36, -.32, 2.14), (.4, .1, 2.2)], 40)
extra('wear-doctor').add(*tube(steth, .026, 8), 'black', 'chest')
extra('wear-doctor').add(*tube(curve_through([(0, -.6, 1.52), (.02, -.6, 1.42), (.09, -.6, 1.36)], 8), .026, 8), 'black', 'chest')
v, f = ellipsoid((.13, -.6, 1.33), (.085, .035, .085), .5, 1, 20, 10)
extra('wear-doctor').add(v, f, 'ice', 'chest')

# Engineer: bright bands on the jacket, a tool pouch and a wrench
for z in (1.36, 1.86):
    for lo, hi in ((.02, .98),):
        prof = profile(JACKET, 60)
        r_at = min(prof, key=lambda q: abs(q[1] - z))[0] + .012
        g = gap(z)
        band_line = [Vector((r_at * sin(a), -r_at * cos(a) * SQ, z)) for a in [g + (2 * pi - 2 * g) * (lo + (hi - lo) * i / 50) for i in range(51)]]
        extra('wear-engineer').add(*tube(band_line, .034, 8, squash=((0, 0, 1), 1.5)), 'accent2', torso_weight)
for s in (1, -1):
    v, f = ellipsoid((s * .5, -.22, 1.02), (.11, .1, .14), .3, .3, 20, 12)
    extra('wear-engineer').add(v, f, 'accent', 'hips')
    v, f = ellipsoid((s * .515, -.235, 1.13), (.12, .11, .035), .3, .3, 20, 10)
    extra('wear-engineer').add(v, f, 'black', 'hips')
extra('wear-engineer').add(*capsule((-.52, -.24, 1.1), (-.54, -.26, 1.32), .028), 'ice', 'hips')
jaw = [Vector((-.545 + .062 * cos(a), -.262, 1.385 + .062 * sin(a))) for a in [math.radians(130 + 280 * i / 16) for i in range(17)]]
extra('wear-engineer').add(*tube(jaw, .024, 8), 'ice', 'hips')

# Programmer: code on the chest
stick_on(extra('wear-programmer'), text_shape('</>', .3), chest_front, 'trim', torso_weight, .03, 1, (.435, 1.64))

# Business: a tie behind the medallion
def tie(u, w):
    z = 2.03 - .78 * w
    half = (.052 if w < .08 else .042 + .055 * smooth(.08, .8, w)) * (1 if w < .86 else (1 - w) / .14 + .02)
    return Vector(((u * 2 - 1) * half, -.425 - .03 * smooth(0, .3, w) - .012 * (1 - (u * 2 - 1) ** 2), z))


v, f = grid(tie, 8, 24, flip=True)
extra('wear-business').add(v, f, 'accent', torso_weight)
v, f = ellipsoid((0, -.425, 2.0), (.07, .05, .06), .5, .6, 16, 10)
extra('wear-business').add(v, f, 'accent', 'chest')
v, f = grid(lambda u, w: Vector((.3 + .16 * u, chest_front(.3 + .16 * u, 1.74).y - .006, 1.7 + (.03 + .085 * (1 - abs(u - .5) * 2)) * w)), 8, 2, flip=True)
extra('wear-business').add(v, f, 'accent', torso_weight)

# Sport: a number
stick_on(extra('wear-sport'), text_shape('10', .27), chest_front, 'label', torso_weight, .03, 1, (.435, 1.64))

# Winter: a scarf with fringes, and fur on the hem
ring = [Vector((.46 * sin(a), -.42 * cos(a) + .02, 2.2 + .05 * cos(a * 2) - .06 * cos(a))) for a in [2 * pi * i / 40 for i in range(40)]]
extra('wear-winter').add(*tube(ring, lambda t: .125 + .012 * sin(t * 60), 14, closed=True), 'accent', 'chest')
fall_line = curve_through([(.2, -.42, 2.12), (.25, -.6, 1.95), (.27, -.62, 1.65), (.28, -.6, 1.36)], 16)
extra('wear-winter').add(*tube(fall_line, .115, 12, squash=((0, 1, 0), .42)), 'accent', torso_weight)
for z in (1.5, 1.62):
    extra('wear-winter').add(*tube([Vector((.155 + .24 * i / 6, -.662 + .02 * abs(i - 3) / 3, z)) for i in range(7)], .017, 6), 'accent2', torso_weight)
for i in range(5):
    x = .19 + i * .045
    extra('wear-winter').add(*capsule((x, -.6, 1.35), (x + .004, -.6, 1.25), .018), 'accent2', torso_weight)

# Summer: a garland of flowers
for i in range(16):
    a = 2 * pi * (i + .5) / 16
    c0 = Vector((.47 * sin(a), -.46 * cos(a) - .02, 2.1 + .05 * cos(2 * a) - .16 * max(0, cos(a))))
    turn = Matrix.Rotation(a, 3, 'Z') @ Matrix.Rotation(pi / 2, 3, 'X')
    for k in range(5):
        b = 2 * pi * k / 5
        v, f = ellipsoid(c0 + turn @ Vector((.055 * cos(b), .055 * sin(b), 0)), (.046, .046, .03), nu=10, nv=6)
        extra('wear-summer').add(v, f, 'accent' if i % 2 else 'accent2', 'chest')
    v, f = ellipsoid(c0 + turn @ Vector((0, 0, .02)), (.035,) * 3, nu=10, nv=6)
    extra('wear-summer').add(v, f, 'accent2' if i % 2 else 'white', 'chest')

# Hero: a cape with the W
def cape(lift):
    def fn(u, w):
        a = (u * 2 - 1) * (1.15 + .1 * w)
        z = 2.12 - 1.66 * w
        r = .74 + .34 * w ** 1.2 + lift + .035 * sin(u * 26) * w
        return Vector((r * sin(a) * (.92 + .12 * w), r * cos(a) * .82 + .02, z))
    return fn


def cape_weight(p):
    a = smooth(1.0, 1.9, p.z)
    return {'chest': a, 'hips': 1 - a}


v, f = grid(cape(0), 40, 20)
extra('wear-hero').add(v, f, 'accent', cape_weight)
v, f = grid(cape(-.02), 40, 20, flip=True)
extra('wear-hero').add(v, f, 'accent2', cape_weight)
extra('wear-hero').add(*tube([cape(-.01)(u / 24, 0) for u in range(25)], .045, 8), 'accent', 'chest')


def on_cape(x, y):
    w = (2.12 - y) / 1.66
    r = .74 + .34 * w ** 1.2
    p = cape(.016)(.5 - math.asin(max(-1, min(1, x / r))) / (1.15 + .1 * w) / 2, w)
    return p


stick_on(extra('wear-hero'), w_shape(), on_cape, 'gold', cape_weight, .04, .72, (0, 1.36))

# The family: a bow and lashes, a cap with a propeller, an antenna with a star
bow_at = Matrix.Translation(Vector((-.3, -.12, 3.86))) @ Matrix.Rotation(-.3, 4, 'Y')
for s in (1, -1):
    def wing(u, w, s=s):
        a = u * 2 * pi
        k = .1 + .24 * smooth(0, .75, w) * (1 - .55 * smooth(.75, 1, w))
        return bow_at @ Vector((s * (.04 + .44 * w), cos(a) * k * .55, sin(a) * k * 1.05))
    v, f = grid(wing, 24, 12, close_u=True)
    extra('fam-bow').add(*outward(v, f, bow_at @ Vector((s * .22, 0, 0))), 'accent', 'head')
    v, f = ellipsoid(bow_at @ Vector((s * .475, 0, 0)), (.05, .06, .12), nu=16, nv=10)
    extra('fam-bow').add(v, f, 'accent', 'head')
v, f = ellipsoid(bow_at @ Vector((0, -.02, 0)), (.1, .13, .13), .7, .7, 20, 12)
extra('fam-bow').add(v, f, 'accent2', 'head')
for s in (1, -1):
    for k, (dx, dz) in enumerate(((.07, .03), (.075, .075), (.055, .11))):
        a = math.radians(18 + 26 * k)
        x0, z0 = EX + cos(a) * ERX * 1.02, EZ + sin(a) * ERZ * 1.02
        lash = [on_face(s * (x0 + dx * t), z0 + dz * t * t, .05) for t in (0, .35, .7, 1)]
        extra('fam-lashes').add(*tube(lash, lambda t: .021 * (1 - .75 * t), 8), 'eye', 'head')
    for r0, x, z in ((.07, .62, 2.72),):
        v, f = grid(lambda u, w, s=s: on_face(s * (x + cos(u * 2 * pi) * r0 * 1.25 * max(w, .001)), z + sin(u * 2 * pi) * r0 * max(w, .001), .024), 20, 3, close_u=True, flip=s > 0)
        extra('fam-lashes').add(v, f, 'tongue', 'head')


def cap(u, w):
    a, b = u * 2 * pi, w * pi / 2
    return Vector((.9 * cos(a) * cos(b) ** .8, .04 + .78 * sin(a) * cos(b) ** .8, 3.6 + .5 * sin(b)))


for i in range(8):
    v, f = grid(lambda u, w, i=i: cap((i + u) / 8, w), 6, 10)
    extra('fam-cap').add(*outward(v, f, (0, 0, 3.4)), 'accent' if i % 2 else 'accent2', 'head')
extra('fam-cap').add(*tube([cap(i / 40, 0) for i in range(40)], .05, 8, closed=True), 'accent', 'head')
extra('fam-cap').add(*capsule((0, .04, 4.08), (0, .04, 4.24), .03), 'black', 'head')
for s in (1, -1):
    v, f = ellipsoid((s * .2, .04, 4.26), (.2, .06, .018), nu=20, nv=8, turn=Matrix.Rotation(s * .35, 3, 'X'))
    extra('fam-cap').add(v, f, 'accent', 'head')
stick_on(extra('fam-cap'), w_shape(), lambda x, y: Vector((x, .02 - .82 * math.sqrt(max(0, 1 - (x / .9) ** 2 - ((y - 3.6) / .62) ** 2)) - .03, y)), 'label', 'head', .04, .34, (0, 3.8))
extra('fam-antenna').add(*tube(curve_through([(0, .02, 3.8), (.03, .02, 4.05), (.12, .02, 4.25)], 10), .03, 8), 'black', 'head')
points = [Vector((.15, .02, 4.4)) + Vector((sin(a) * k, 0, cos(a) * k)) for i in range(10) for a, k in ((i * pi / 5, .19 if i % 2 == 0 else .085),)]
star = [*points, Vector((.15, -.06, 4.4)), Vector((.15, .1, 4.4))]
extra('fam-antenna').add(*outward(star, [[i, (i + 1) % 10, 10] for i in range(10)] + [[(i + 1) % 10, i, 11] for i in range(10)]), 'accent2', 'head')

body.build()
face.build()
shades.build()
crown.build()
for part in extras.values():
    part.build()

# ---------------------------------------------------------------- animation clips
# A pose turns bones around the character's own axes, whatever way each bone lies in the rest pose.
bpy.context.view_layer.objects.active = rig
rest = {b.name: b.matrix_local.to_3x3() for b in arm_data.bones}
for pb in rig.pose.bones:
    pb.rotation_mode = 'QUATERNION'
rig.animation_data_create()
for name, (seconds, pose) in CLIPS.items():
    act = bpy.data.actions.new(name)
    rig.animation_data.action = act
    frames = round(seconds * FPS)
    last = {}
    for i in range(frames + 1):
        p = pose(i / frames * seconds, seconds)
        for pb in rig.pose.bones:
            rx, ry, rz = p.get(pb.name, (0, 0, 0))
            turn = mathutils.Euler([math.radians(a) for a in (rx, ry, rz)], 'XYZ').to_matrix()
            r = rest[pb.name]
            q = (r.inverted() @ turn @ r).to_quaternion()
            if pb.name in last and last[pb.name].dot(q) < 0:
                q.negate()
            last[pb.name] = q.copy()
            pb.rotation_quaternion = q
            pb.keyframe_insert('rotation_quaternion', frame=i)
        for bone in ('root', 'hips'):
            pb = rig.pose.bones[bone]
            pb.location = rest[bone].inverted() @ Vector(p.get(f'{bone}.move', (0, 0, 0)))
            pb.keyframe_insert('location', frame=i)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, act)
    track.mute = True
rig.animation_data.action = None
for pb in rig.pose.bones:
    pb.rotation_quaternion, pb.location = Quaternion(), Vector()

bpy.context.scene.render.fps = FPS
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'mascot.blend'), compress=True)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, 'mascot.glb'), export_format='GLB', export_animation_mode='NLA_TRACKS', export_yup=True,
    export_apply=False, export_morph=True, export_morph_normal=False, export_skins=True, export_texcoords=False,
    export_optimize_animation_size=True, export_force_sampling=True, export_def_bones=False,
)
print('triangles', sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons))
