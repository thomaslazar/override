// Drum hits, computed before a song starts, with their distortion, room and grit inside. One hit can then never push
// another one, or the bass, down. HITS: the recipes per kind. kitHits(song, ctx): the hits of one song as AudioBuffers.
import { mulberry32 } from './core.js';

/* ---------- recipes ---------- */
// len: seconds; tones: [start Hz, end Hz, pitch tau s, level, hold s, fade tau s, attack s]; noise: [Hz, Q, level, fade tau s, start s, hold s, filter];
// fm: [carrier Hz, modulator Hz, index, level, fade tau s, hold s]; roomPre / roomPost: [s, shape (0 = cut off flat), level, highpass, lowpass] before / after
// the distortion; preEq / eq: [type, Hz, Q, dB] before / after it; curve: the distortion, pg the level into it; crush: [hold every n samples, bits]
const lp = f => ['lowpass', f], hp = f => ['highpass', f], sh = (f, g) => ['highshelf', f, .7, g];
const HEAVY = sh(300, -3);   // the distorted kicks step back where a phone plays them
const cellar = { len: .7, tones: [[380, 46, .035, 1, .045, .048]], noise: [[1200, .8, .3, .04]], roomPre: [.3, 1, .35, 150, 5000], preEq: [sh(700, 6)], curve: ['asym', 6, .2], eq: [lp(5000), HEAVY], crush: [3, 10] };
const crunch = { len: .5, tones: [[600, 52, .028, 1, .045, .04], [240, 140, .02, .5, 0, .015]], noise: [[2200, 1, .4, .02]], roomPre: [.12, 0, .3, 300, 6000], preEq: [sh(800, 9)], curve: ['asym', 8, .25], eq: [['peaking', 350, 1, -3], lp(6500), HEAVY], crush: [2, 8] };
const burst = (lv, tail) => [[1300, 1.3, lv, .004, 0], [1300, 1.3, lv, .004, .011], [1300, 1.3, lv, .004, .022], [1300, 1.3, lv * .9, tail, .033]];   // the hands of a clap
const hiss = (f, lv, t) => [f, .5, lv, t, 0, 0, 'highpass'], fm = (list, t) => list.map(([c, m, ix, lv]) => [c, m, ix, lv, t]);
const CYMBAL = [[5400, 3170, 2.2, .4], [7300, 4410, 1.8, .4], [8900, 2090, 2.5, .3]], LOFI = [[4100, 2630, 2.5, .5], [5900, 3470, 2, .4]];
export const HITS = {
  kick: {
    clean: { len: .4, tones: [[260, 50, .016, 1, .025, .03]], noise: [[4500, 1, .3, .004]], curve: ['soft', 1.8], eq: [lp(9000)] },
    hard: { len: .4, tones: [[450, 55, .014, 1, .03, .028], [200, 125, .02, .5, 0, .012]], noise: [[3000, 1, .5, .006]], preEq: [sh(900, 6)], curve: ['asym', 4, .15], eq: [lp(7000), HEAVY] },
    punchy: { len: .45, tones: [[330, 50, .014, 1, .03, .035]], noise: [[5000, 1, .5, .003]], preEq: [sh(900, 3)], curve: ['soft', 2.5], eq: [lp(10000)] },
    cellar,
    tunnel: { ...cellar, len: .9, noise: [[900, .7, .45, .06]], roomPre: [.5, 1.5, .6, 120, 3500], curve: ['fold', 2.2, .35], eq: [lp(3800), HEAVY] },
    crunch,
    growl: { ...crunch, tones: [[600, 52, .028, 1, .03, .034], [240, 140, .02, .5, 0, .015]], curve: ['fold', 2.5, .5] },
    thump: { len: .9, tones: [[120, 42, .03, 1, .06, .07, .004]], noise: [[700, .7, .1, .008]], curve: ['asym', 2.5, .25], pg: .9, eq: [lp(2500)] },
  },
  snare: {
    clap: { len: .6, tones: [[280, 200, .012, .3, 0, .022], [460, 330, .012, .18, 0, .018]], noise: [[3800, .6, 1, .045], [6000, 1, .5, .003], ...burst(.9, .05)], curve: ['soft', 2.5], eq: [hp(160), lp(11000)], roomPost: [.35, 2, .25, 600, 8000] },
    crack: { len: .35, tones: [[320, 230, .01, .3, 0, .015], [520, 370, .01, .18, 0, .012]], noise: [[3000, .7, 1, .03], [5000, 1, .6, .003]], curve: ['asym', 4, .15], eq: [hp(180), lp(9000)], roomPost: [.09, 0, .5, 500, 7000] },
    burst: { len: .8, tones: [[240, 170, .015, .25, 0, .025]], noise: [[1800, .5, .9, .07]], roomPre: [.5, 1.5, .5, 500, 4500], curve: ['soft', 6], pg: .8, eq: [hp(170), lp(6000)], crush: [3, 10] },
    gated: { len: .55, tones: [[270, 190, .015, .35, 0, .028], [420, 300, .015, .2, 0, .022]], noise: [[2600, .6, 1, .05], [5500, 1, .5, .003]], curve: ['soft', 3], eq: [hp(150), lp(10000)], roomPost: [.28, .5, .7, 400, 7500] },
    trash: { len: .5, tones: [[300, 210, .012, .3, 0, .02], [470, 470, .01, .15, 0, .03]], noise: [[2200, .7, .8, .045], [5500, .8, .5, .03]], roomPre: [.18, .3, .6, 500, 7000], preEq: [sh(1500, 6)], curve: ['fold', 2, .4], pg: .8, eq: [hp(180), lp(7500)], crush: [2, 8] },
    snap: { len: .3, noise: [[1800, 2, .9, .02], [3500, 1, .3, .003]], curve: ['soft', 1.2], pg: .6, eq: [hp(500), lp(7000)] },
  },
  hat: {
    metallic: { len: .15, fm: fm(CYMBAL, .012), noise: [hiss(9000, .5, .01)], eq: [hp(6500), lp(14000)] },
    gritty: { len: .15, fm: fm(LOFI, .014), noise: [hiss(5000, .4, .012)], eq: [hp(3500), lp(7500)], crush: [3, 8] },
    tick: { len: .12, noise: [[6000, 1.2, .8, .009]], eq: [hp(3500), lp(9000)] },
  },
  open: {
    metallic: { len: .7, fm: fm(CYMBAL, .09), noise: [hiss(9000, .5, .07)], eq: [hp(6000), lp(14000)] },
    gritty: { len: .5, fm: fm(LOFI, .06), noise: [hiss(5000, .4, .05)], eq: [hp(3500), lp(7500)], crush: [3, 8] },
    tick: { len: .4, noise: [[6000, .8, .8, .05]], eq: [hp(3500), lp(9000)] },
  },
  metal: {
    anvil: { len: .9, tones: [1250, 1640, 2290, 3010, 3450, 4250].map((f, i) => [f, f, .01, [.5, .4, .4, .3, .25, .2][i], 0, [.07, .06, .05, .04, .03, .025][i]]), noise: [[4000, 1, .6, .004]], curve: ['asym', 3, .2], pg: .6, eq: [hp(900), lp(8000)], roomPost: [.45, 2, .5, 900, 6000] },
    steam: { len: .4, noise: [[3200, .8, 1, .012, 0, .07]], curve: ['soft', 4], eq: [hp(1200), lp(7000)], crush: [3, 8] },
    sheet: { len: .4, noise: [[1750, 5, .6, .012], [3100, 7, .8, .012], [5200, 6, .6, .012]], roomPost: [.22, 0, .35, 300, 8000] },   // resonant noise, no pitch: sines near 540 and 800 Hz are a cowbell
  },
  tom: { tom: { len: .8, tones: [[260, 130, .03, 1, .04, .07]], noise: [[1800, 1, .35, .012]], curve: ['soft', 2], eq: [lp(6000)], roomPost: [.25, .5, .4, 300, 6000] } },
};

/* ---------- a song's own hits ---------- */
// the same recipe, a little different in every song
function vary(recipe, isKick, r) {
  const x = a => 1 + (r() * 2 - 1) * a, q = structuredClone(recipe), end = x(.08), top = x(.2), sweep = x(.25), long = x(.2), bright = x(.18);
  for (const t of q.tones ?? []) {
    t[0] *= isKick && t[0] !== t[1] ? top : end;
    t[1] *= end; t[2] *= sweep; t[4] *= long; t[5] *= long;
  }
  for (const n of q.noise ?? []) n[3] *= long;
  for (const n of q.fm ?? []) { n[0] *= end; n[1] *= end; n[4] *= long; }
  if (q.curve) q.curve[1] *= x(.3);
  for (const e of q.eq ?? []) if (e[0] === 'lowpass') e[1] *= bright;
  for (const k of ['roomPre', 'roomPost']) if (q[k]) q[k][2] *= x(.3);
  return q;
}

const KEEP = 60, done = new Map();   // the hits of about ten songs, as promises
function hitOf(song, kind, id, ctx) {
  const rate = ctx.sampleRate, key = [song.style, song.seed, kind, id, rate].join();
  if (!done.has(key)) {
    if (done.size >= KEEP) done.delete(done.keys().next().value);
    const seed = song.seed * 7919 + [...kind + id + song.style].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) >>> 0, isKick = kind === 'kick';
    const hit = build(vary(HITS[kind][id], isKick, mulberry32(seed)), isKick, seed, rate).then(d => { const b = ctx.createBuffer(1, d.length, rate); b.copyToChannel(d, 0); return b; });
    done.set(key, hit);
    hit.catch(() => { if (done.get(key) === hit) done.delete(key); });   // the next song that asks tries again
  }
  return done.get(key);
}
export async function kitHits(song, ctx) {
  const k = song.kit, want = { kick: k.kick, snare: k.snare, hat: k.hat, open: k.hat, tom: 'tom', ...song.P.metal && { metal: k.metal } };
  const hits = {};
  for (const kind in want) hits[kind] = await hitOf(song, kind, want[kind], ctx);   // in turn: setting all up at once blocks the page for 40 ms
  return hits;
}

/* ---------- computing one hit ---------- */
const CURVE = {
  soft: k => x => Math.tanh(k * x),                                       // odd harmonics, round
  asym: (k, b) => x => Math.tanh(k * (x + b)) - Math.tanh(k * b),         // even and odd: thicker, like a valve; needs the 25 Hz highpass after it
  fold: (k, m) => x => (1 - m) * Math.tanh(2 * k * x) + m * Math.sin(k * x * Math.PI / 2),   // folds back: a metallic growl that changes as the hit fades
};
const table = fn => {
  const c = Float32Array.from({ length: 4097 }, (_, i) => fn(i / 2048 - 1)), top = c.reduce((m, y) => Math.max(m, Math.abs(y)), 0);
  return c.map(y => y / top);
};
const noiseFrom = seed => { let s = seed; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };

async function build(p, isKick, seed, rate) {
  const n = Math.ceil(rate * p.len), c = new OfflineAudioContext(1, n, rate), r = noiseFrom(seed);
  const gain = v => { const g = c.createGain(); g.gain.value = v; return g; };
  const filt = (type, f, Q = .7, g = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; b.gain.value = g; return b; };
  const hiss = c.createBuffer(1, n, rate), h = hiss.getChannelData(0);
  for (let i = 0; i < n; i++) h[i] = r() * 2 - 1;
  const room = ([sec, pow, lv, high, low], from, to) => {
    const m = Math.floor(rate * sec), cv = c.createConvolver(), b = c.createBuffer(1, m, rate), d = b.getChannelData(0);
    for (let i = 0; i < m; i++) d[i] = (r() * 2 - 1) * (1 - i / m) ** pow * Math.min(1, (m - i) / 440);
    cv.buffer = b;
    from.connect(cv).connect(filt('highpass', high)).connect(filt('lowpass', low)).connect(gain(lv)).connect(to);
  };

  const pre = gain(1), mix = gain(1), post = gain(1);
  for (const [f0, f1, tp, lv, hold, ta, att = 0] of p.tones ?? []) {
    const o = c.createOscillator(), g = gain(0);
    o.frequency.setValueAtTime(f0, 0); o.frequency.setTargetAtTime(f1, 0, tp);
    if (att) { g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(lv, att); } else g.gain.setValueAtTime(lv, 0);
    g.gain.setTargetAtTime(0, att + hold, ta);
    o.connect(g).connect(pre); o.start(0);
  }
  for (const [f, Q, lv, ta, at = 0, hold = 0, type = 'bandpass'] of p.noise ?? []) {
    const s = c.createBufferSource(), g = gain(0);
    s.buffer = hiss; s.loop = true;
    g.gain.setValueAtTime(lv, at); g.gain.setTargetAtTime(0, at + hold, ta);
    s.connect(filt(type, f, Q)).connect(g).connect(pre); s.start(0, r() * p.len * .5);
  }
  for (const [fc, fm, ix, lv, ta, hold = 0] of p.fm ?? []) {
    const o = c.createOscillator(), m = c.createOscillator(), g = gain(0);
    o.frequency.value = fc; m.frequency.value = fm;
    m.connect(gain(fm * ix)).connect(o.frequency);
    g.gain.setValueAtTime(lv, 0); g.gain.setTargetAtTime(0, hold, ta);
    o.connect(g).connect(pre); o.start(0); m.start(0);
  }
  pre.connect(mix);
  if (p.roomPre) room(p.roomPre, pre, mix);
  let x = mix;
  for (const e of p.preEq ?? []) x = x.connect(filt(...e));
  if (p.curve) {
    const [name, ...how] = p.curve, w = c.createWaveShaper();
    w.curve = table(CURVE[name](...how)); w.oversample = '4x';
    x = x.connect(gain(p.pg ?? 1)).connect(w);
  }
  for (const e of p.eq ?? []) x = x.connect(filt(...e));
  x = x.connect(filt('highpass', 25)); x.connect(post);
  if (p.roomPost) room(p.roomPost, x, post);
  post.connect(c.destination);
  const d = (await c.startRendering()).getChannelData(0);
  if (p.crush) crush(d, p.crush, rate);
  level(d, isKick, rate);
  return d;
}

function crush(d, [every, bits], rate) {   // recipes count samples at 44.1 kHz
  const k = Math.max(1, Math.round(every * rate / 44100)), q = 2 ** (bits - 1);
  let held = 0;
  for (let i = 0; i < d.length; i++) { if (i % k === 0) held = Math.round(d[i] * q) / q; d[i] = held; }
}

// Fades the end out and makes every hit equally loud, so that instruments.js can set levels per kind. Highs count more;
// for kicks everything above 250 Hz counts four times, because that is all a phone plays of them: a distorted kick
// levelled by its bass alone drowns the rest.
function level(d, isKick, rate) {
  const pole = f => 1 - Math.exp(-2 * Math.PI * f / rate), a250 = pole(250), a1500 = pole(1500), n = d.length;
  let e = 0, low = 0, l1 = 0, l2 = 0;
  for (let i = 0; i < n; i++) {
    d[i] *= Math.min(1, (n - i) / 660);
    if (isKick) {
      l1 += a250 * (d[i] - l1);
      const m = d[i] - l1;
      l2 += a250 * (m - l2);
      e += d[i] ** 2 + 3 * (m - l2) ** 2;
    } else { low += a1500 * (d[i] - low); e += (d[i] + .6 * (d[i] - low)) ** 2; }
  }
  const g = (isKick ? .33 : .3) / Math.sqrt(e / (.1 * rate));
  for (let i = 0; i < n; i++) d[i] *= g;
}
