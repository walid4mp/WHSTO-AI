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
    pop = sin(pi * ease(.35, .75, t)) * 6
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


CLIPS = {
    'idle': (4.0, idle), 'wave': (2.6, wave), 'thumbsUp': (2.4, thumbs_up), 'think': (4.0, think), 'listen': (4.0, listen),
    'speak': (4.0, speak), 'excited': (2.4, excited), 'walk': (1.0, walk), 'sad': (2.6, sad), 'sleep': (4.0, sleep), 'present': (3.0, present),
}
