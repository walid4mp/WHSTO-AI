"""The mascot's body language. A clip is (seconds, pose), and pose(t, seconds) gives degrees around X, Y and Z per bone.

X leans forward (+) or back (-), Y leans to the character's left (+) or right (-), Z turns.
Faces (blinks, mouth shapes) and looking at things are added live by the player in src/, so any clip can speak or look around.
"""
from math import cos, pi, sin

FPS = 20


def ease(a, b, t):
    k = max(0.0, min(1.0, (t - a) / (b - a)))
    return k * k * (3 - 2 * k)


def hold(t, total, rise=.35, fall=.45):
    """0 at both ends, 1 in between, so one-off clips begin and end in the idle pose."""
    return ease(0, rise, t) * (1 - ease(total - fall, total, t))


def mix(a, b, k):
    keys = set(a) | set(b)
    return {n: tuple(x + (y - x) * k for x, y in zip(a.get(n, (0, 0, 0)), b.get(n, (0, 0, 0)))) for n in keys}


# Arms rest in an open A shape in the model; this lets them hang.
REST = {
    'arm.L': (0, 22, 0), 'arm.R': (0, -22, 0), 'forearm.L': (-18, 6, 0), 'forearm.R': (-18, -6, 0),
    'fingers.L': (0, 22, 0), 'fingers.R': (0, -22, 0), 'tips.L': (0, 25, 0), 'tips.R': (0, -25, 0),
}


def idle(t, T):
    b = sin(2 * pi * t / T * 2)
    s = sin(2 * pi * t / T)
    p = dict(REST)
    p['chest'] = (-1.6 * b, 0, 0)
    p['spine'] = (.6 * b, 1.6 * s, 0)
    p['hips'] = (0, -1.2 * s, 0)
    p['hips.move'] = (.018 * s, 0, .012 * b)
    p['head'] = (1.2 * b, -1.8 * s, 1.5 * s)
    p['arm.L'] = (0, 22 - 1.8 * b, 0)
    p['arm.R'] = (0, -22 + 1.8 * b, 0)
    # The feet stay on the floor while the hips sway.
    p['thigh.L'] = p['thigh.R'] = (0, 1.2 * s, 0)
    return p


def base(t):
    return idle(t % 4, 4)


def wave(t, T):
    k = hold(t, T, .4, .5)
    w = sin(2 * pi * 2.2 * (t - .4)) * hold(t, T, .55, .6)
    up = {**base(t), 'arm.R': (-14, 34, 0), 'forearm.R': (-8, 74 + 16 * w, 0), 'hand.R': (0, 10 * w, 0),
          'fingers.R': (0, 0, 0), 'tips.R': (0, 0, 0), 'head': (0, -7 + 1.5 * w, 4), 'chest': (-2, -4, 3)}
    return mix(base(t), up, k)


def thumbs_up(t, T):
    k = hold(t, T, .4, .5)
    pop = sin(pi * ease(.35, .75, t)) * 6 + 7 * abs(sin(2 * pi * 1.1 * t)) * hold(t, T, .7, .5)
    up = {**base(t), 'arm.R': (-34, -2, 0), 'forearm.R': (-66 - pop, 0, 8), 'hand.R': (-22, 0, 0),
          'fingers.R': (0, -88, 0), 'tips.R': (0, -92, 0), 'thumb.R': (-8, 0, 0),
          'head': (3 + pop * .5, -7, 5), 'chest': (0, -3, 4)}
    return mix(base(t), up, k)


def think(t, T):
    s = sin(2 * pi * t / T)
    c = sin(4 * pi * t / T)
    p = base(t)
    p.update({'arm.L': (-44, 30, -10), 'forearm.L': (-92, 0, -52 + 3 * c), 'hand.L': (-18, 0, 0), 'fingers.L': (0, 70, 0), 'tips.L': (0, 70, 0),
              'head': (-7 + 1.5 * c, 7 + 2 * s, -9 + 3 * s), 'chest': (-2, 2, -3)})
    return p


def listen(t, T):
    s = sin(2 * pi * t / T)
    p = base(t)
    p.update({'arm.R': (-46, 30, 0), 'forearm.R': (-78, 62, 0), 'hand.R': (0, 8 + 6 * s, 0), 'fingers.R': (0, -12, 0), 'tips.R': (0, -16, 0),
              'head': (5 + 1.5 * s, -9 - 1.5 * s, 6), 'spine': (5, -2, 0), 'chest': (3, -2, 4)})
    return p


def speak(t, T):
    a, b, c = sin(2 * pi * t / T), sin(4 * pi * t / T + .6), sin(6 * pi * t / T)
    p = base(t)
    p.update({'arm.L': (-30 - 6 * b, 12, 0), 'forearm.L': (-52 - 14 * b, -8, -18 + 10 * a), 'hand.L': (0, -12 - 8 * b, 0),
              'arm.R': (-24 + 6 * a, -12, 0), 'forearm.R': (-46 + 14 * a, 8, 18 + 8 * b), 'hand.R': (0, 12 + 8 * a, 0),
              'fingers.L': (0, 10, 0), 'fingers.R': (0, -10, 0), 'tips.L': (0, 8, 0), 'tips.R': (0, -8, 0),
              'head': (2.5 * c, 3 * a, 4 * b), 'chest': (1.5 * c, 0, 2 * a)})
    return p


def excited(t, T):
    n = 3
    k = hold(t, T, .3, .4)
    phase = (t / T * n) % 1
    jump = max(0, sin(2 * pi * phase - .6))
    crouch = max(0, -sin(2 * pi * phase - .6))
    up = {'arm.L': (-16, -56 - 10 * jump, 0), 'arm.R': (-16, 56 + 10 * jump, 0), 'forearm.L': (-10, -40, 0), 'forearm.R': (-10, 40, 0),
          'fingers.L': (0, -84, 0), 'tips.L': (0, -88, 0), 'fingers.R': (0, 84, 0), 'tips.R': (0, 88, 0),
          'head': (-6 * jump + 5 * crouch, 0, 0), 'chest': (-4 * jump + 5 * crouch, 0, 0),
          'root.move': (0, 0, .34 * jump), 'hips.move': (0, 0, -.1 * crouch),
          'thigh.L': (-26 * crouch, -8 * jump, 0), 'thigh.R': (-26 * crouch, 8 * jump, 0), 'shin.L': (46 * crouch, 0, 0), 'shin.R': (46 * crouch, 0, 0),
          'foot.L': (-20 * crouch + 24 * jump, 0, 0), 'foot.R': (-20 * crouch + 24 * jump, 0, 0)}
    return mix(base(t), up, k)


def walk(t, T):
    w = 2 * pi * t / T
    s, c = sin(w), cos(w)
    lift = lambda x: max(0, x)  # noqa: E731
    p = dict(REST)
    p.update({
        'thigh.L': (-30 * s, 0, 0), 'thigh.R': (30 * s, 0, 0), 'shin.L': (8 + 40 * lift(c), 0, 0), 'shin.R': (8 + 40 * lift(-c), 0, 0),
        'foot.L': (12 * s - 14 * lift(c), 0, 0), 'foot.R': (-12 * s - 14 * lift(-c), 0, 0),
        'arm.L': (28 * s, 20, 0), 'arm.R': (-28 * s, -20, 0), 'forearm.L': (-34 + 10 * s, 0, 0), 'forearm.R': (-34 - 10 * s, 0, 0),
        'hips': (0, 3.5 * c, 6 * s), 'spine': (3, -3 * c, -5 * s), 'chest': (0, -1.5 * c, -5 * s), 'head': (-2 + 1.5 * cos(2 * w), 2 * c, 4 * s),
        'hips.move': (0, 0, .035 * cos(2 * w) - .03),
    })
    return p


def sad(t, T):
    k = hold(t, T, .5, .6)
    sway = sin(2 * pi * 1.1 * t)
    down = {**base(t), 'head': (8, 4, 7 * sway), 'chest': (9, 0, 0), 'spine': (5, 0, 0), 'arm.L': (-4, 28, 0), 'arm.R': (-4, -28, 0),
            'forearm.L': (-10, 4, 0), 'forearm.R': (-10, -4, 0), 'shoulder.L': (0, 6, 0), 'shoulder.R': (0, -6, 0)}
    return mix(base(t), down, k)


def sleep(t, T):
    b = sin(2 * pi * t / T)
    p = dict(REST)
    p.update({'head': (9 + 2.5 * b, 9, 0), 'neck': (3, 2, 0), 'chest': (7 - 2.2 * b, 0, 0), 'spine': (4, 0, 0), 'hips.move': (0, 0, .01 * b - .01),
              'arm.L': (-4, 27, 0), 'arm.R': (-4, -27, 0), 'forearm.L': (-12, 4, 0), 'forearm.R': (-12, -4, 0)})
    return p


def present(t, T):
    """An open hand towards the character's left, for introducing things."""
    k = hold(t, T, .45, .5)
    s = sin(2 * pi * t / T * 2)
    out = {**base(t), 'arm.L': (-22, -34, 0), 'forearm.L': (-16, -20 + 4 * s, 0), 'hand.L': (0, -14, 0), 'fingers.L': (0, 4, 0), 'tips.L': (0, 6, 0),
           'head': (0, 5, 14), 'chest': (0, 3, 8), 'spine': (0, 2, 4)}
    return mix(base(t), out, k)


# ---------------------------------------------------------------- emoji reactions
OPEN = {'fingers.L': (0, 0, 0), 'fingers.R': (0, 0, 0), 'tips.L': (0, 0, 0), 'tips.R': (0, 0, 0)}
FISTS = {'fingers.L': (0, 84, 0), 'tips.L': (0, 88, 0), 'fingers.R': (0, -84, 0), 'tips.R': (0, -88, 0)}
CROSSED = {'arm.L': (-50, 14, 0), 'forearm.L': (-14, 92, 0), 'arm.R': (-64, -16, 0), 'forearm.R': (-10, -88, 0), 'hand.L': (0, 0, 0), 'hand.R': (0, 0, 0)}


def both(bone, x, y, z):
    """The same pose on both sides, given for the left."""
    return {f'{bone}.L': (x, y, z), f'{bone}.R': (x, -y, -z)}


def step(side, up):
    """One foot off the floor, 0 to 1."""
    return {f'thigh.{side}': (-46 * up, 0, 0), f'shin.{side}': (62 * up, 0, 0), f'foot.{side}': (-14 * up, 0, 0)}


def hop(t, n, T):
    """Height and crouch of n jumps."""
    a = 2 * pi * ((t / T * n) % 1) - .6
    return max(0, sin(a)), max(0, -sin(a))


def legs(jump, crouch):
    return {**both('thigh', -26 * crouch, -8 * jump, 0), **both('shin', 46 * crouch, 0, 0), **both('foot', -20 * crouch + 24 * jump, 0, 0),
            'root.move': (0, 0, .34 * jump), 'hips.move': (0, 0, -.1 * crouch)}


def laugh(t, T):
    k = hold(t, T, .35, .45)
    h = sin(2 * pi * 5 * t)
    s = sin(2 * pi * .9 * t)
    up = {**base(t), 'head': (-13 + 4 * h, 5 * s, 0), 'chest': (-5 + 4 * h, 0, 0), 'spine': (-4 + 2 * h, 3 * s, 0), 'hips.move': (0, 0, -.03 + .025 * h),
          'arm.L': (-30, 26, 0), 'forearm.L': (-52 + 3 * h, 0, -62), 'arm.R': (-30, -26, 0), 'forearm.R': (-46 + 3 * h, 0, 60),
          **both('shoulder', 0, -5 - 4 * h, 0)}
    return mix(base(t), up, k)


def roll(t, T):
    """On the floor, rocking and kicking."""
    k = hold(t, T, .55, .6)
    w = sin(2 * pi * 1.1 * t)
    h = sin(2 * pi * 5 * t)
    kick = 2 * pi * 2.2 * t
    down = {**base(t), 'root': (0, 82, 0), 'root.move': (-1.8, 0, 1.12), 'hips': (0, 0, 24 * w), 'head': (-8 + 4 * h, 0, 0), 'chest': (4 * h, 0, 0),
            'arm.L': (-32, 24, 0), 'forearm.L': (-54, 0, -60), 'arm.R': (-32, -24, 0), 'forearm.R': (-50, 0, 58),
            'thigh.L': (-38 + 24 * sin(kick), 0, 0), 'thigh.R': (-38 - 24 * sin(kick), 0, 0), 'shin.L': (48 + 18 * cos(kick), 0, 0), 'shin.R': (48 - 18 * cos(kick), 0, 0)}
    return mix(base(t), down, k)


def cry(t, T):
    k = hold(t, T, .45, .55)
    h = sin(2 * pi * 3.4 * t)
    s = sin(2 * pi * .8 * t)
    wipe = 7 * sin(2 * pi * 1.7 * t)
    down = {**base(t), **FISTS, 'head': (6 + 3 * h, 0, 7 * s), 'chest': (6 + 3 * h, 0, 0), 'spine': (4, 0, 0), 'hips.move': (0, 0, -.03 + .015 * h),
            'arm.L': (-62, -16, 0), 'forearm.L': (-84, 0, -20 + wipe), 'arm.R': (-62, 16, 0), 'forearm.R': (-84, 0, 20 + wipe),
            **both('shoulder', 0, -6 - 4 * h, 0)}
    return mix(base(t), down, k)


def angry(t, T):
    k = hold(t, T, .3, .45)
    # Two stamps with fists, then crossed arms and a turned head.
    c = ease(1.45, 1.85, t)
    up = max(0, sin(2 * pi * 1.55 * (t - .2))) * (1 - c)
    side = 'R' if t < .52 + .32 else 'L'
    tap = 9 * max(0, sin(2 * pi * 3 * t)) * c
    stamp = {**base(t), **FISTS, **both('arm', 6, 6, 0), **both('forearm', -34 - 12 * up, 0, 0), 'head': (9, 0, 0), 'chest': (9, 0, 0), **step(side, up), 'hips.move': (0, 0, -.03)}
    cross = {**base(t), **FISTS, **CROSSED, 'head': (3, -5, 17), 'chest': (-3, 0, 5), 'foot.L': (-tap, 0, 0)}
    return mix(base(t), mix(stamp, cross, c), k)


def love(t, T):
    k = hold(t, T, .4, .5)
    s = sin(2 * pi * .8 * t)
    up = {**base(t), **both('arm', -66, -2, 0), **both('forearm', -96, 0, -20), **both('hand', -8, 0, 0), 'fingers.L': (0, 10, 0), 'fingers.R': (0, -10, 0),
          'head': (-4, 8 * s, 0), 'spine': (0, 5 * s, 0), 'hips': (0, -5 * s, 0), 'chest': (-3, 0, 0), 'thigh.L': (0, 5 * s, 0), 'thigh.R': (0, 5 * s, 0)}
    return mix(base(t), up, k)


def cuddle(t, T):
    k = hold(t, T, .5, .55)
    s = sin(2 * pi * .7 * t)
    up = {**base(t), **CROSSED, **OPEN, 'head': (5, 11 + 4 * s, 5 * s), 'chest': (2, 0, 6 * s), 'spine': (0, 4 * s, 5 * s)}
    return mix(base(t), up, k)


def kiss(t, T):
    k = hold(t, T, .35, .5)
    out = ease(.95, 1.4, t)
    near = {**base(t), **OPEN, 'arm.R': (-56, -6, 0), 'forearm.R': (-98, 0, 42), 'hand.R': (-10, 0, 0), 'head': (5, 0, 0), 'chest': (3, 0, 0)}
    far = {**base(t), **OPEN, 'arm.R': (-62, 14, 0), 'forearm.R': (-26, 8, 0), 'hand.R': (-38, 0, 0), 'head': (-5, -8, -6), 'chest': (-3, 0, 6)}
    return mix(base(t), mix(near, far, out), k)


def cool(t, T):
    k = hold(t, T, .35, .5)
    c = ease(.8, 1.25, t)
    n = sin(2 * pi * 1.2 * t) * c
    pull = {**base(t), 'arm.R': (-76, 18, 0), 'forearm.R': (-92 + 14 * ease(.35, .75, t), 0, 14), 'fingers.R': (0, -30, 0), 'tips.R': (0, -30, 0), 'head': (4, 0, 0)}
    pose = {**base(t), **FISTS, **CROSSED, 'head': (-7 + 2.5 * n, 7, 6), 'chest': (-5, 0, 6), 'spine': (-2, 0, 4)}
    return mix(base(t), mix(pull, pose, c), k)


def shock(t, T):
    k = hold(t, T, .16, .5)
    h = sin(2 * pi * 9 * t) * (1 - ease(.8, 1.8, t))
    jump = max(0, sin(pi * ease(.02, .5, t)))
    up = {**base(t), **OPEN, **both('arm', -64, -8, 0), **both('forearm', -96, 0, -14), 'head': (-9, 1.6 * h, 1.6 * h), 'chest': (-8, 0, 0), 'spine': (-5, 0, 0), 'root.move': (0, .12, .3 * jump)}
    return mix(base(t), up, k)


def party(t, T):
    k = hold(t, T, .25, .4)
    n = 4
    jump, crouch = hop(t, n, T)
    side = 1 if int(t / T * n) % 2 else -1
    pump = 16 * jump
    up = {**base(t), **FISTS, 'arm.L': (-14, -62 - pump * (side > 0), 0), 'arm.R': (-14, 62 + pump * (side < 0), 0), 'forearm.L': (-8, -34, 0), 'forearm.R': (-8, 34, 0),
          'head': (-6 * jump + 5 * crouch, 9 * side * jump, 0), 'chest': (0, 5 * side * jump, 0), 'root': (0, 0, 360 * ease(T * .5, T * .74, t)), **legs(jump, crouch)}
    # The spin ends facing forward, so it has to stay a full turn while everything else fades out.
    out = mix(base(t), up, k)
    out['root'] = up['root']
    return out


def hug(t, T):
    k = hold(t, T, .45, .5)
    close = ease(1.5, 2.0, t)
    s = sin(2 * pi * 1.1 * t)
    wide = {**base(t), **OPEN, **both('arm', -32, -38, 0), **both('forearm', -22, -8, 0), 'head': (-3, 6 * s, 0), 'chest': (-5, 0, 0), 'spine': (4, 0, 0)}
    shut = {**base(t), **OPEN, **both('arm', -66, 4, 0), **both('forearm', -44, 0, -58), 'head': (6, 10, 0), 'chest': (4, 0, 5 * s), 'spine': (4, 3 * s, 0)}
    return mix(base(t), mix(wide, shut, close), k)


def plead(t, T):
    k = hold(t, T, .45, .5)
    s = sin(2 * pi * 1.5 * t)
    up = {**base(t), **both('arm', -40, 22, 0), **both('forearm', -88 + 5 * s, 0, -46), 'fingers.L': (0, 50, 0), 'fingers.R': (0, -50, 0), 'tips.L': (0, 40, 0), 'tips.R': (0, -40, 0),
          'head': (7 + 2 * s, 12 * cos(2 * pi * .75 * t), 0), 'chest': (4, 0, 0), 'spine': (3, 4 * s, 0), 'thigh.L': (0, 5, 0), 'thigh.R': (0, -5, 0), 'hips.move': (0, 0, -.02)}
    return mix(base(t), up, k)


def smirk(t, T):
    k = hold(t, T, .45, .5)
    s = sin(2 * pi * .8 * t)
    up = {**base(t), **FISTS, 'arm.L': (14, -14, 0), 'forearm.L': (-8, 74, 0), 'head': (-5, -9, -13 + 3 * s), 'chest': (-2, 3, -6), 'hips': (0, 5, 0), 'thigh.L': (0, -5, 0), 'thigh.R': (0, -5, 0)}
    return mix(base(t), up, k)


def eye_roll(t, T):
    k = hold(t, T, .35, .5)
    a = 2 * pi * ease(.3, 1.7, t)
    sigh = sin(pi * ease(1.4, 2.4, t))
    up = {**base(t), **OPEN, **both('arm', -10, 4, 0), **both('forearm', -48, -44, 0), 'head': (-7 * sin(a / 2) + 6 * sigh, 9 * sin(a), 6 * sin(a)), 'chest': (-2 + 5 * sigh, 0, 0), **both('shoulder', 0, -9 + 12 * sigh, 0)}
    return mix(base(t), up, k)


def heart(t, T):
    k = hold(t, T, .4, .5)
    out = ease(.9, 1.35, t)
    beat = max(0, sin(2 * pi * 1.8 * t)) * (1 - out)
    up = {**base(t), 'arm.L': (-34 - 26 * out, 24 - 8 * out, 0), 'arm.R': (-34 - 26 * out, -24 + 8 * out, 0), 'forearm.L': (-74 + 34 * out, 0, -56 + 24 * out), 'forearm.R': (-74 + 34 * out, 0, 56 - 24 * out),
          'fingers.L': (0, 48, 0), 'fingers.R': (0, -48, 0), 'tips.L': (0, 40, 0), 'tips.R': (0, -40, 0), 'chest': (3 * beat - 3 * out, 0, 0), 'head': (4 - 6 * out, 7, 0)}
    return mix(base(t), up, k)


def power(t, T):
    k = hold(t, T, .3, .45)
    p = max(0, sin(2 * pi * 2 * t)) ** .7
    shake = sin(2 * pi * 11 * t)
    up = {**base(t), **FISTS, **both('arm', -30, 0, 0), **both('forearm', -58 - 44 * p, 0, -10), 'head': (4 - 12 * p, 0, .8 * shake), 'chest': (6 - 10 * p, 0, 0), 'spine': (4 - 4 * p, 0, 0),
          **both('thigh', -14, -7, 0), **both('shin', 24, 0, 0), **both('foot', -10, 7, 0), 'hips.move': (0, 0, -.05 + .02 * p)}
    return mix(base(t), up, k)


def thumbs_down(t, T):
    k = hold(t, T, .4, .5)
    push = sin(2 * pi * 1.8 * t) * hold(t, T, .7, .6) * 5
    no = sin(2 * pi * 1.6 * t) * 7 * hold(t, T, .5, .6)
    up = {**base(t), 'arm.R': (-50, 58 + push, 0), 'forearm.R': (-34, -62, 0), 'hand.R': (150, 0, 0), 'fingers.R': (0, -88, 0), 'tips.R': (0, -92, 0),
          'head': (4, 5, no), 'chest': (3, 2, -3)}
    return mix(base(t), up, k)


def clap(t, T):
    k = hold(t, T, .3, .4)
    c = .5 + .5 * cos(2 * pi * 3.2 * t)
    up = {**base(t), 'arm.L': (-56, 8, 0), 'arm.R': (-56, -8, 0), 'forearm.L': (-26, 98 - 46 * c, 0), 'forearm.R': (-26, -98 + 46 * c, 0),
          **OPEN, 'head': (3 - 3 * c, 4 * sin(2 * pi * .8 * t), 0), 'chest': (2 * c, 0, 0), 'hips.move': (0, 0, -.02 * c)}
    return mix(base(t), up, k)


def dance(t, T):
    """Side steps with rolling hips; a spin in the middle."""
    k = hold(t, T, .35, .5)
    w = 2 * pi * 1.0 * t
    s, d = sin(w), abs(sin(w))
    b = abs(sin(w * 1.0 + pi / 2))
    up = {**base(t), 'root.move': (.34 * s, 0, .07 * d), 'hips': (0, -11 * s, 9 * s), 'spine': (0, 8 * s, -6 * s), 'chest': (0, 7 * s, -8 * s), 'head': (3 * b, -8 * s, 4 * s),
          'arm.L': (-24, -34 - 42 * s, 0), 'arm.R': (-24, 34 - 42 * s, 0), 'forearm.L': (-34, -34, 0), 'forearm.R': (-34, 34, 0), 'hand.L': (0, -14 * s, 0), 'hand.R': (0, -14 * s, 0),
          'thigh.L': (-26 * max(0, s), 9 * s, 0), 'thigh.R': (-26 * max(0, -s), 9 * s, 0), 'shin.L': (44 * max(0, s), 0, 0), 'shin.R': (44 * max(0, -s), 0, 0)}
    out = mix(base(t), up, k)
    out['root'] = (0, 0, 360 * ease(2.0, 3.0, t))
    return out


# ---------------------------------------------------------------- things it does
def throw(t, T):
    """Winds up and throws. The rock leaves the hand at 1.15 s."""
    k = hold(t, T, .35, .6)
    go = ease(1.0, 1.22, t)
    rest = ease(1.7, 2.3, t)
    wind = {**base(t), 'arm.R': (22, 58, 0), 'forearm.R': (-10, 72, 0), 'fingers.R': (0, -40, 0), 'tips.R': (0, -40, 0), 'arm.L': (-46, 10, 0), 'chest': (-9, 0, -20), 'spine': (-5, 0, -8), 'head': (0, 0, 14), **step('L', .7)}
    follow = {**base(t), 'arm.R': (-74, 4, 0), 'forearm.R': (-12, 0, 0), 'fingers.R': (0, 0, 0), 'arm.L': (18, 20, 0), 'chest': (12, 0, 20), 'spine': (8, 0, 8), 'head': (-8, 0, -14)}
    proud = {**base(t), **FISTS, **CROSSED, 'head': (-7, 0, 0), 'chest': (-4, 0, 0)}
    return mix(base(t), mix(mix(wind, follow, go), proud, rest), k)


def blaster(t, T):
    """Aims with both hands; a kick for each of five shots."""
    k = hold(t, T, .35, .5)
    kick = max(0, 1 - ((t - .7) % .4) / .22) if .7 <= t < 2.7 else 0
    up = {**base(t), 'arm.R': (-70 - 7 * kick, -4, 0), 'forearm.R': (-14 - 14 * kick, 0, 26), 'fingers.R': (0, -70, 0), 'tips.R': (0, -70, 0), 'arm.L': (-62 - 7 * kick, 0, 0), 'forearm.L': (-22 - 12 * kick, 0, -48),
          'fingers.L': (0, 50, 0), 'tips.L': (0, 40, 0), 'chest': (-3 - 5 * kick, 0, 6), 'head': (3 - 3 * kick, 6, 0), **both('thigh', 0, -7, 0), **both('foot', 0, 7, 0), 'hips.move': (0, 0, -.02)}
    return mix(base(t), up, k)


def jealous(t, T):
    """Turns away with crossed arms, looks back over the shoulder, and turns away again."""
    k = hold(t, T, .4, .55)
    peek = ease(1.3, 1.7, t) * (1 - ease(2.2, 2.5, t))
    tap = 12 * max(0, sin(2 * pi * 2.6 * t))
    up = {**base(t), **FISTS, **CROSSED, 'root': (0, 0, 52), 'head': (-8 + 6 * peek, 4 * peek, 22 - 58 * peek), 'chest': (-4, 0, 6), **both('shoulder', 0, -7, 0), 'foot.R': (-tap, 0, 0)}
    return mix(base(t), up, k)


def stomp(t, T):
    k = hold(t, T, .25, .4)
    w = 2 * pi * 1.7 * t
    l, r = max(0, sin(w)), max(0, -sin(w))
    up = {**base(t), **FISTS, 'arm.L': (8 - 34 * r, 4, 0), 'arm.R': (8 - 34 * l, -4, 0), **both('forearm', -48, 0, 0), 'head': (8, 5 * (l - r), 0), 'chest': (7, 3 * (l - r), 0), **step('L', l), 'hips.move': (0, 0, -.03)}
    up.update(step('R', r))
    return mix(base(t), up, k)


def sit(t, T):
    """On the floor, legs out, hands on the knees."""
    k = hold(t, T, .55, .6)
    s = sin(2 * pi * .5 * t)
    swing = 7 * sin(2 * pi * 1.1 * t)
    down = {**base(t), 'hips.move': (0, .15, -.58), 'thigh.L': (-84, -12, 0), 'thigh.R': (-84, 12, 0), 'shin.L': (8, 0, 0), 'shin.R': (8, 0, 0), 'foot.L': (-6 + swing, 0, 0), 'foot.R': (-6 - swing, 0, 0),
            'spine': (5, 2 * s, 0), 'chest': (6, 0, 0), 'head': (3 + 2 * s, 7 * s, 5 * s), **both('arm', -42, 14, 0), **both('forearm', -20, 0, -8)}
    return mix(base(t), down, k)


def offer(t, T):
    """Holds something out in the right hand, with a small bow."""
    k = hold(t, T, .45, .5)
    out = ease(.8, 1.3, t)
    s = sin(2 * pi * 1.2 * t) * out
    near = {**base(t), 'arm.R': (-22, -4, 0), 'forearm.R': (-104, 0, 26), 'hand.R': (50, 0, 0), 'fingers.R': (0, -70, 0), 'tips.R': (0, -70, 0), 'head': (6, 8, -8), 'chest': (3, 0, -4)}
    far = {**base(t), 'arm.R': (-54, 10, 0), 'forearm.R': (-62, 0, 6), 'hand.R': (42, 0, 0), 'fingers.R': (0, -70, 0), 'tips.R': (0, -70, 0), 'arm.L': (24, 14, 0), 'forearm.L': (-30, 0, -40), 'head': (5 + 2 * s, -9 + 2 * s, 0), 'chest': (8, 0, 6), 'spine': (5, 0, 0)}
    return mix(base(t), mix(near, far, out), k)


def gift(t, T):
    """A box in both hands, held out; it opens at 1.5 s."""
    k = hold(t, T, .4, .5)
    out = ease(.6, 1.1, t)
    hopup = max(0, sin(pi * ease(1.45, 1.9, t)))
    up = {**base(t), **both('arm', -38 - 14 * out, 12, 0), **both('forearm', -62 + 12 * out, 0, -38), 'fingers.L': (0, 20, 0), 'fingers.R': (0, -20, 0), 'head': (5 - 11 * hopup, 6 * sin(2 * pi * .8 * t), 0), 'chest': (4 - 7 * hopup, 0, 0), 'root.move': (0, 0, .12 * hopup)}
    return mix(base(t), up, k)


def slip(t, T):
    """One foot shoots away, the arms windmill, and down it goes. Nobody is hurt."""
    fall = ease(.55, .95, t) * (1 - ease(T - .8, T - .15, t))
    wobble = hold(t, .95, .2, .3) if t < .95 else 0
    w = 2 * pi * 3.2 * t
    bounce = max(0, sin(pi * ease(.95, 1.25, t))) * .14
    kick = 14 * sin(2 * pi * 1.3 * t)
    shaky = {**base(t), 'arm.L': (-20 + 40 * sin(w), -40, 0), 'arm.R': (-20 - 40 * sin(w), 40, 0), 'chest': (-12, 8 * sin(w), 0), 'head': (-8, 0, 0), 'thigh.R': (-40, 0, 0)}
    down = {**base(t), **OPEN, 'root': (-80, 0, 0), 'root.move': (0, -1.7, .62 + bounce), **both('arm', -10, -28, 0), **both('forearm', -12, -10, 0), 'thigh.L': (-52 + kick, -8, 0), 'thigh.R': (-52 - kick, 8, 0), **both('shin', 30, 0, 0), 'head': (24, 9 * sin(2 * pi * .9 * t), 0)}
    return mix(mix(base(t), shaky, wobble), down, fall)


def boo(t, T):
    """Hides behind its hands, then jumps out."""
    k = hold(t, T, .35, .5)
    out = ease(1.15, 1.32, t)
    jump = max(0, sin(pi * ease(1.12, 1.6, t)))
    shake = sin(2 * pi * 7 * t) * out * (1 - ease(1.6, 2.2, t))
    hide = {**base(t), **OPEN, 'arm.L': (-64, -14, 0), 'forearm.L': (-88, 0, -14), 'arm.R': (-64, 14, 0), 'forearm.R': (-88, 0, 14), 'head': (10, 4 * sin(2 * pi * 1.5 * t), 0), 'chest': (10, 0, 0), 'hips.move': (0, 0, -.1), **both('thigh', -24, 0, 0), **both('shin', 42, 0, 0), **both('foot', -18, 0, 0)}
    show = {**base(t), 'arm.L': (-34, -56, 0), 'arm.R': (-34, 56, 0), 'forearm.L': (-26, -36 + 8 * shake, 0), 'forearm.R': (-26, 36 + 8 * shake, 0), 'fingers.L': (0, 34, 0), 'tips.L': (0, 44, 0), 'fingers.R': (0, -34, 0), 'tips.R': (0, -44, 0),
            'head': (-7, 5 * shake, 0), 'chest': (-3, 0, 0), 'root.move': (0, -.55, .3 * jump)}
    return mix(base(t), mix(hide, show, out), k)


def shy(t, T):
    k = hold(t, T, .45, .55)
    s = sin(2 * pi * .9 * t)
    up = {**base(t), **OPEN, 'arm.L': (-58, 2, 0), 'forearm.L': (-100, 0, -6), 'arm.R': (-58, -2, 0), 'forearm.R': (-100, 0, 6), 'head': (11, 5 * s, 17), 'chest': (5, 0, 9 * s), 'spine': (3, 0, 7 * s), 'hips': (0, 0, 5 * s),
          **both('shoulder', 0, -9, 0), 'thigh.L': (0, 6, 0), 'thigh.R': (0, -6, 0), 'foot.R': (0, 0, 24 + 6 * s)}
    return mix(base(t), up, k)


def curious(t, T):
    """Leans in with a magnifying glass before the eye."""
    k = hold(t, T, .45, .5)
    s = sin(2 * pi * .55 * (t - .4))
    up = {**base(t), 'arm.R': (-50, 14, 0), 'forearm.R': (-74, 0, 6), 'hand.R': (40, 0, 0), 'fingers.R': (0, -74, 0), 'tips.R': (0, -74, 0), 'arm.L': (20, 10, 0), 'forearm.L': (-34, 0, -36), 'spine': (10, 0, 6 * s), 'chest': (8, 0, 8 * s), 'head': (-4, -10 + 5 * s, 9 * s), 'root.move': (0, -.12, 0)}
    return mix(base(t), up, k)


def shrug(t, T):
    k = hold(t, T, .35, .5)
    up_down = .7 + .3 * sin(2 * pi * 1.1 * t)
    s = sin(2 * pi * .75 * t)
    up = {**base(t), **OPEN, **both('arm', -14, 2, 0), **both('forearm', -42, -52, 0), **both('hand', 0, -18, 0), **both('shoulder', 0, -15 * up_down, 0), 'head': (2, 14 * s, -4 * s), 'chest': (2, 0, 0)}
    return mix(base(t), up, k)


def calm(t, T):
    """Floats with crossed legs and breathes."""
    k = hold(t, T, .7, .7)
    b = sin(2 * pi * .4 * t)
    up = {**base(t), 'root.move': (0, 0, .2 + .07 * b), 'hips.move': (0, 0, -.3), 'thigh.L': (-74, -34, 0), 'thigh.R': (-74, 34, 0), 'shin.L': (96, 40, 0), 'shin.R': (96, -40, 0), 'foot.L': (30, 0, 0), 'foot.R': (30, 0, 0),
          **both('arm', -30, 8, 0), **both('forearm', -30, -14, 0), 'fingers.L': (0, 30, 0), 'fingers.R': (0, -30, 0), 'chest': (-3 - 3 * b, 0, 0), 'head': (2 - 3 * b, 0, 0)}
    return mix(base(t), up, k)


def sing(t, T):
    """A microphone in the right hand, the left one follows the tune."""
    k = hold(t, T, .4, .5)
    w = 2 * pi * .8 * t
    s, c = sin(w), sin(2 * w)
    up = {**base(t), 'arm.R': (-44, 4, 0), 'forearm.R': (-96, 0, 34), 'hand.R': (62, 0, 0), 'fingers.R': (0, -74, 0), 'tips.R': (0, -74, 0), 'arm.L': (-30, -34 - 16 * s, 0), 'forearm.L': (-24, -18 - 10 * c, 0), 'fingers.L': (0, 6, 0),
          'head': (-6 + 4 * c, 9 * s, 5 * s), 'chest': (-3, 5 * s, 0), 'spine': (0, 4 * s, 4 * s), 'hips': (0, -6 * s, 0), 'thigh.L': (0, 6 * s, 0), 'thigh.R': (0, 6 * s, 0)}
    return mix(base(t), up, k)


def come(t, T):
    """Walks towards the viewer, waves, and goes back to its place."""
    there = ease(0, 1.5, t)
    back = ease(T - .9, T, t)
    go = hold(t, 1.6, .2, .25) if t < 1.6 else 0
    home = hold(t - (T - .95), .95, .15, .2) if t > T - .95 else 0
    hi = hold(t - 1.5, 1.4, .3, .3) if 1.5 < t < 2.9 else 0
    out = mix(base(t), walk(t * 1.6 % 1, 1), max(go, home))
    out = mix(out, {**out, 'arm.R': (-14, 34, 0), 'forearm.R': (-8, 74 + 16 * sin(2 * pi * 2.4 * t), 0), 'fingers.R': (0, 0, 0), 'tips.R': (0, 0, 0), 'head': (0, -7, 0)}, hi)
    out['root.move'] = (0, -2.1 * there * (1 - back), 0)
    return out


CLIPS = {
    'idle': (4.0, idle), 'wave': (2.6, wave), 'thumbsUp': (2.4, thumbs_up), 'think': (4.0, think), 'listen': (4.0, listen),
    'speak': (4.0, speak), 'excited': (2.4, excited), 'walk': (1.0, walk), 'sad': (2.6, sad), 'sleep': (4.0, sleep), 'present': (3.0, present),
    'laugh': (3.0, laugh), 'roll': (3.6, roll), 'cry': (3.4, cry), 'angry': (3.4, angry), 'love': (3.0, love), 'cuddle': (3.2, cuddle), 'kiss': (2.6, kiss),
    'cool': (3.0, cool), 'shock': (2.6, shock), 'party': (3.4, party), 'hug': (3.2, hug), 'plead': (3.0, plead), 'smirk': (2.8, smirk), 'eyeRoll': (2.8, eye_roll),
    'heart': (2.8, heart), 'power': (2.8, power), 'thumbsDown': (2.4, thumbs_down), 'clap': (2.8, clap), 'dance': (5.0, dance),
    'throw': (3.2, throw), 'blaster': (3.2, blaster), 'jealous': (3.4, jealous), 'stomp': (2.8, stomp), 'sit': (4.0, sit), 'offer': (3.2, offer), 'gift': (3.4, gift), 'slip': (3.4, slip), 'boo': (3.0, boo),
    'shy': (3.0, shy), 'curious': (3.4, curious), 'shrug': (2.8, shrug), 'calm': (5.0, calm), 'sing': (5.0, sing), 'come': (4.0, come),
}
