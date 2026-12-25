// Makes the reactions' sounds from scratch, so nothing has a licence to track: node scripts/sounds.mjs
// Needs ffmpeg. Everything is computed the same way each time.
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const RATE = 24_000;
const out = path.join(import.meta.dirname, '../assets');
let seed = 1;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const swell = (attack, release) => (t) => Math.min(1, t / attack) * Math.min(1, (1 - t) / release);

class Track {
  constructor(seconds) { this.data = new Float32Array(Math.ceil(seconds * RATE)); }
  /** `make(time, share)` gives a sample; both run from the start of this piece. */
  add(at, seconds, gain, make) {
    const start = Math.round(at * RATE);
    const count = Math.round(seconds * RATE);
    for (let i = 0; i < count && start + i < this.data.length; i++) this.data[start + i] += gain * make(i / RATE, i / count);
    return this;
  }
  tone(at, seconds, from, { to = from, gain = .3, shape = 'sine', attack = .02, release = .5, vibrato = 0 } = {}) {
    let phase = 0;
    const env = swell(attack, release);
    return this.add(at, seconds, gain, (t, k) => {
      phase += (from * (to / from) ** k * (1 + vibrato * Math.sin(t * 38))) / RATE;
      const x = phase % 1;
      const wave = shape === 'sine' ? Math.sin(2 * Math.PI * x) : shape === 'bell' ? Math.sin(2 * Math.PI * x) + .35 * Math.sin(4 * Math.PI * x) * (1 - k) + .15 * Math.sin(6 * Math.PI * x) * (1 - k) ** 2
        : shape === 'buzz' ? [1, 2, 3, 4, 5, 6, 7].reduce((s, h) => s + Math.sin(2 * Math.PI * x * h) / h, 0) * .6 : Math.abs(x * 4 - 2) - 1;
      return wave * env(k);
    });
  }
  /** A plucked note. */
  bell(at, freq, gain = .25, seconds = .7) { return this.add(at, seconds, gain, (t, k) => (Math.sin(2 * Math.PI * freq * t) + .3 * Math.sin(4 * Math.PI * freq * t) * (1 - k) ** 3) * (1 - k) ** 3 * Math.min(1, t / .004)); }
  hiss(at, seconds, { from = 2000, to = from, width = .5, gain = .3, attack = .1, release = .5 } = {}) {
    const f = resonator();
    const env = swell(attack, release);
    return this.add(at, seconds, gain, (_, k) => f(noise(), from * (to / from) ** k, width) * env(k));
  }
  thud(at, gain = .7) {
    this.add(at, .28, gain, (t, k) => Math.sin(2 * Math.PI * (52 * t + 7 * (1 - Math.exp(-t * 26)))) * (1 - k) ** 2);
    return this.hiss(at, .05, { from: 700, width: 1.2, gain: gain * .5, attack: .02, release: .9 });
  }
  clap(at, gain = .5) { for (const d of [0, .009, .02]) this.hiss(at + d, .07, { from: 1500, width: .9, gain, attack: .02, release: .95 }); return this; }
  /** One sung syllable: a buzzing voice through the resonances of a mouth. */
  voice(at, seconds, from, { to = from, vowel = 'a', gain = .5, breath = .25, vibrato = .02, attack = .12, release = .45 } = {}) {
    const [a, b, c] = VOWELS[vowel];
    const f = [resonator(), resonator(), resonator()];
    const env = swell(attack, release);
    let phase = 0;
    return this.add(at, seconds, gain, (t, k) => {
      phase += (from * (to / from) ** k * (1 + vibrato * Math.sin(t * 40))) / RATE;
      const x = phase % 1;
      const source = (x < .6 ? Math.sin(Math.PI * x / .6) ** 2 : 0) - .3 + noise() * breath * (k < .15 ? 1.4 : .18);
      return (f[0](source, a, .12) + .6 * f[1](source, b, .1) + .3 * f[2](source, c, .1)) * env(k);
    });
  }
  save(name) {
    let peak = 0;
    for (const x of this.data) peak = Math.max(peak, Math.abs(x));
    const pcm = Buffer.alloc(this.data.length * 2);
    const tail = RATE * .04;
    this.data.forEach((x, i) => pcm.writeInt16LE(Math.round(Math.tanh(x / peak * 1.1) * 26_000 * Math.min(1, (this.data.length - i) / tail)), i * 2));
    const file = path.join(out, `sound-${name}.mp3`);
    const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '48k', '-map_metadata', '-1', '-fflags', '+bitexact', file], { input: pcm });
    if (run.status) throw new Error(String(run.stderr));
  }
}
const VOWELS = { a: [850, 1350, 2700], e: [560, 1950, 2700], i: [360, 2400, 3100], o: [520, 950, 2500], u: [360, 800, 2400], m: [280, 1100, 2200] };
/** Band-pass filter whose centre may move. */
function resonator() {
  let low = 0;
  let band = 0;
  return (x, freq, width) => {
    const f = 2 * Math.sin(Math.PI * Math.min(freq, RATE / 6.5) / RATE);
    low += f * band;
    const high = x - low - width * band;
    band += f * high;
    return band * width * 2;
  };
}
const note = (n) => 261.63 * 2 ** (n / 12);
const many = (n, f) => { for (let i = 0; i < n; i++) f(i); };

const SOUNDS = {
  giggle(s = new Track(2.7)) { many(11, (i) => s.voice(.3 + i * .2, .15, 470 - (i % 6) * 18, { to: 400 - (i % 6) * 16, vowel: i % 6 ? 'e' : 'i', breath: .7, gain: i > 9 ? .3 : .5 })); return s; },
  laugh(s = new Track(3.4)) { many(14, (i) => s.voice(.35 + i * .2, .17, 400 - (i % 7) * 20, { to: 310 - (i % 7) * 14, vowel: 'a', breath: .9, gain: i > 11 ? .3 : .55 })); return s; },
  sob(s = new Track(3.2)) { many(4, (i) => s.voice(.35 + i * .59, .5, 470, { to: 300, vowel: 'a', vibrato: .05, breath: .4, attack: .2 }).hiss(.86 + i * .59, .08, { from: 2400, to: 3400, gain: .12 })); return s; },
  sniff(s = new Track(2.2)) { return s.hiss(.35, .16, { from: 2200, to: 3600, gain: .3, attack: .4 }).hiss(.62, .22, { from: 2000, to: 3800, gain: .35, attack: .5 }).voice(1.05, .9, 330, { to: 215, vowel: 'm', gain: .45, vibrato: .03 }); },
  stomp(s = new Track(2.6)) { return s.thud(.52, .9).thud(1.17, 1).voice(.25, .9, 150, { to: 125, vowel: 'o', gain: .35, vibrato: .16, breath: .8 }).voice(1.75, .42, 230, { to: 130, vowel: 'm', gain: .6, breath: 1.2 }).hiss(1.72, .4, { from: 900, to: 500, gain: .3 }); },
  dreamy(s = new Track(2.4)) { [0, 4, 7, 11, 12, 16, 19, 23, 24, 28].forEach((n, i) => s.bell(.15 + i * .075, note(n), .22, 1.2)); return s.voice(1.05, .9, 420, { to: 330, vowel: 'a', gain: .3, attack: .3 }); },
  warm(s = new Track(2.6)) { [0, 4, 7, 12].forEach((n, i) => s.tone(.1 + i * .05, 2.2, note(n), { gain: .13, attack: .3, release: .5, vibrato: .003 })); return s.voice(.5, 1.1, 300, { to: 360, vowel: 'm', gain: .3, attack: .3 }).bell(1.4, note(19), .14, 1); },
  kiss(s = new Track(2.2)) { return s.voice(.55, .32, 260, { to: 300, vowel: 'm', gain: .4 }).tone(.93, .07, 700, { to: 2400, gain: .5, release: .3 }).hiss(.95, .05, { from: 2600, gain: .5, attack: .05 }).voice(.99, .42, 430, { to: 300, vowel: 'a', gain: .4 }).tone(1.15, .8, 1300, { to: 2600, gain: .08, vibrato: .03 }); },
  cool(s = new Track(2.7)) { [-24, -21, -19, -17].forEach((n, i) => s.tone(.35 + i * .25, .24, note(n), { shape: 'buzz', gain: .3, release: .5 })); s.tone(1.35, .9, note(-24), { shape: 'buzz', gain: .32 }); many(4, (i) => s.hiss(.6 + i * .5, .045, { from: 2600, width: .4, gain: .7, attack: .03, release: .9 })); return s.bell(1.35, note(24), .1, 1); },
  hmm(s = new Track(2)) { return s.voice(.3, 1.3, 240, { to: 205, vowel: 'm', gain: .5, attack: .15, release: .3, vibrato: .012 }).voice(1.4, .4, 215, { to: 300, vowel: 'm', gain: .35 }); },
  snore(s = new Track(3.6)) { many(2, (i) => { const f = resonator(); s.add(.3 + i * 1.65, .8, .7, (t, k) => f(noise(), 260 + 90 * k, .5) * (.35 + .65 * Math.max(0, Math.sin(t * 2 * Math.PI * 27))) * swell(.4, .2)(k)); s.tone(1.2 + i * 1.65, .55, 900, { to: 620, gain: .07, attack: .3 }).hiss(1.15 + i * 1.65, .6, { from: 1500, to: 900, gain: .12, attack: .3 }); }); return s; },
  gasp(s = new Track(1.9)) { return s.hiss(.02, .3, { from: 900, to: 3200, gain: .5, attack: .5, release: .15 }).voice(.34, .85, 520, { to: 610, vowel: 'a', gain: .55, vibrato: .035, attack: .05 }).tone(.34, .5, 180, { to: 90, gain: .25, attack: .02 }); },
  party(s = new Track(3.2)) { [0, 4, 7, 12, 7, 12].forEach((n, i) => s.tone(.1 + [0, .15, .3, .45, .75, .9][i], i === 5 ? .9 : .17, note(n), { shape: 'buzz', gain: .2, release: .4 })); s.tone(1.1, .5, 330, { to: 470, shape: 'buzz', gain: .16, vibrato: .04 }); [.15, .9, 1.5, 2.1].forEach((at, i) => { s.thud(at, .5).hiss(at + .03, .6, { from: 5000, to: 1800, gain: .22, attack: .01, release: .98 }); many(6, (k) => s.hiss(at + .15 + k * .05 + i * .01, .02, { from: 3500, gain: .25 })); }); return s; },
  please(s = new Track(2)) { return s.voice(.4, .4, 400, { to: 470, vowel: 'i', gain: .4 }).voice(.95, .75, 430, { to: 640, vowel: 'i', gain: .45, vibrato: .02 }).bell(1.1, note(19), .08); },
  sly(s = new Track(2.1)) { [7, 6, 5, 4].forEach((n, i) => s.bell(.2 + i * .19, note(n - 5), .3, .35)); return s.voice(1.15, .15, 300, { to: 250, vowel: 'e', gain: .5, breath: .8 }).voice(1.36, .24, 280, { to: 210, vowel: 'e', gain: .5, breath: .8 }); },
  sigh(s = new Track(2.4)) { return s.voice(.35, .3, 250, { vowel: 'u', gain: .25 }).voice(1.2, .95, 320, { to: 170, vowel: 'a', gain: .4, breath: 1.2, attack: .1 }).hiss(1.25, .95, { from: 1600, to: 700, gain: .2, attack: .15 }); },
  tada(s = new Track(1.9)) { for (const n of [0, 4, 7]) s.tone(.1, .14, note(n), { shape: 'buzz', gain: .13 }).tone(.28, .95, note(n + (n ? 1 : 0) + (n ? 4 : 5)), { shape: 'buzz', gain: .13, release: .6 }); many(8, (i) => s.bell(.35 + i * .07, note(24 + [0, 4, 7, 12, 16, 12, 19, 24][i]), .1, .5)); return s; },
  hello(s = new Track(1.6)) { return s.bell(.2, note(7), .3).bell(.38, note(12), .3, .9).voice(.55, .3, 330, { to: 420, vowel: 'e', gain: .3 }).voice(.85, .45, 420, { to: 330, vowel: 'o', gain: .3 }); },
  heart(s = new Track(2.4)) { for (const at of [.25, .81, 1.37]) s.thud(at, .55).thud(at + .17, .35); return s.bell(1.0, note(12), .16, 1).bell(1.15, note(16), .16, 1).bell(1.3, note(19), .18, 1.1); },
  fire(s = new Track(2.6)) { s.hiss(.1, 2.3, { from: 260, to: 520, width: 1.1, gain: .8, attack: .25, release: .35 }).hiss(.1, .7, { from: 500, to: 2600, gain: .3, attack: .7, release: .3 }); many(26, (i) => s.hiss(.3 + i * .08 + Math.abs(noise()) * .05, .014, { from: 2500 + 1500 * Math.abs(noise()), gain: .5 * Math.abs(noise()) })); return s.voice(.5, .8, 260, { to: 340, vowel: 'a', gain: .4, breath: .8 }); },
  yes(s = new Track(1.2)) { return s.bell(.3, note(7), .3, .4).bell(.44, note(12), .35, .7); },
  no(s = new Track(1.4)) { return s.tone(.3, .22, note(-5), { shape: 'buzz', gain: .3, release: .3 }).tone(.6, .55, note(-9), { shape: 'buzz', gain: .3, release: .4 }); },
  // In time with the hands: `clap` in model/clips.py closes them 3.2 times a second.
  clap(s = new Track(2.7)) { many(7, (i) => s.clap(.47 + i * .3125, .7)); return s; },
  dance(s = new Track(5)) {
    many(18, (i) => { s.thud(.25 + i * .25, i % 2 ? 0 : .6); s.hiss(.375 + i * .25, .04, { from: 3600, gain: .25, attack: .02, release: .9 }); if (i % 4 === 2) s.clap(.25 + i * .25, .35); });
    [0, 0, 7, 5, 3, 3, 10, 7, 0, 0, 7, 5, 3, 5, 7, 12].forEach((n, i) => s.tone(.25 + i * .25, .2, note(n - 24), { shape: 'buzz', gain: .22, release: .4 }));
    [12, null, 15, 12, null, 19, 17, null, 12, 15, null, 19, 22, 19, 17, 24].forEach((n, i) => n !== null && s.bell(.25 + i * .25, note(n), .2, .45));
    return s;
  },
  // The stone leaves the hand at 1.15 s and lands at 1.9 s, as in src/effects.ts.
  throw(s = new Track(2.8)) { return s.voice(.6, .5, 200, { to: 290, vowel: 'm', gain: .4, breath: .7 }).hiss(1.1, .45, { from: 700, to: 2600, gain: .4, attack: .3 }).voice(1.12, .4, 380, { to: 260, vowel: 'a', gain: .5 }).tone(1.9, .28, 210, { to: 420, gain: .5, attack: .02 }).tone(2.25, .18, 260, { to: 460, gain: .25, attack: .02 }); },
  pew(s = new Track(3)) { many(5, (i) => s.tone(.7 + i * .4, .2, 1500 + i * 60, { to: 260, shape: 'buzz', gain: .28, attack: .01, release: .7 }).tone(.8 + i * .4, .12, 500, { to: 1200, gain: .2 }).tone(1.05 + i * .37, .06, 700 + i * 90, { to: 1700, gain: .2, attack: .1 })); return s; },
  // Feet land in time with `stomp`, `slip` and `come` in model/clips.py.
  thump(s = new Track(2.7)) { many(7, (i) => s.thud(.3 + i * .294, .8)); return s.voice(.5, .3, 260, { to: 210, vowel: 'a', gain: .4, breath: .8 }).voice(1.05, .3, 270, { to: 210, vowel: 'a', gain: .4, breath: .8 }).voice(1.6, .55, 290, { to: 190, vowel: 'a', gain: .45, breath: .9 }); },
  slip(s = new Track(3)) { return s.tone(.45, .55, 480, { to: 1900, gain: .25, attack: .05, release: .3 }).voice(.5, .45, 420, { to: 620, vowel: 'o', gain: .45 }).thud(.95, 1).thud(1.22, .4).tone(.97, .5, 190, { to: 90, shape: 'buzz', gain: .22, vibrato: .15 }).bell(1.4, note(24), .14).bell(1.6, note(28), .14).bell(1.8, note(24), .14).voice(2.1, .15, 400, { to: 330, vowel: 'e', gain: .35, breath: .8 }).voice(2.3, .2, 380, { to: 300, vowel: 'e', gain: .35, breath: .8 }); },
  steps(s = new Track(4)) { [.31, .62, .94, 1.25, 3.3, 3.6, 3.9].forEach((at, i) => s.thud(at, .5).tone(at, .05, i % 2 ? 700 : 560, { to: 900, gain: .15, attack: .05 })); return s.voice(1.65, .25, 330, { to: 420, vowel: 'e', gain: .4 }).voice(1.95, .45, 420, { to: 320, vowel: 'o', gain: .4 }); },
  hmph(s = new Track(2.6)) { return s.hiss(.35, .22, { from: 1600, to: 800, gain: .4, attack: .15 }).voice(.4, .38, 330, { to: 200, vowel: 'm', gain: .6, breath: 1 }).voice(1.55, .55, 270, { to: 235, vowel: 'm', gain: .4, vibrato: .05 }); },
  boo(s = new Track(2.4)) { return s.tone(.1, .7, 220, { to: 260, gain: .1, vibrato: .05, attack: .4 }).voice(.8, .85, 300, { to: 210, vowel: 'u', gain: .65, vibrato: .06, breath: .5, attack: .06 }).tone(.8, .3, 160, { to: 80, gain: .3 }).voice(1.8, .15, 400, { to: 330, vowel: 'i', gain: .4, breath: .8 }).voice(1.98, .15, 380, { to: 310, vowel: 'i', gain: .35, breath: .8 }); },
  calm(s = new Track(5)) { [0, 7, 12, 16].forEach((n, i) => s.tone(.1 + i * .3, 4.4 - i * .3, note(n - 12), { gain: .1, attack: .35, release: .5, vibrato: .002 })); [12, 19, 16, 24].forEach((n, i) => s.bell(.6 + i * 1, note(n), .16, 1.8)); return s.hiss(.3, 1.9, { from: 500, to: 1100, gain: .08, attack: .5 }).hiss(2.6, 2.1, { from: 1100, to: 450, gain: .08, attack: .4 }); },
  sing(s = new Track(5)) {
    [[0, 4], [.45, 7], [.9, 9], [1.35, 7], [2, 5], [2.45, 9], [2.9, 7], [3.35, 12]].forEach(([at, n], i) => s.voice(.3 + at, i === 3 ? .6 : i === 7 ? 1.2 : .42, note(n), { vowel: 'aeiaoaea'[i], gain: .5, vibrato: .02, breath: .12, attack: .1, release: .35 }));
    [0, 5, 7, 0].forEach((n, i) => [0, 4, 7].forEach((k, j) => s.bell(.3 + i * 1.02 + j * .22, note(n + k - 12), .1, .8)));
    return s;
  },
};
const only = process.argv[2];
for (const [name, make] of Object.entries(SOUNDS)) if (!only || name === only) make().save(name);
console.log(`${Object.keys(SOUNDS).length} sounds`);
