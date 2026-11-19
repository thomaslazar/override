// Plays a song from music.js with Web Audio. Every sound is made here: no audio files.
// Browsers only start audio from a user gesture, so nothing plays until unlock() runs in one.
// The scheduler looks ahead (LOOK seconds, every TICK ms) and places notes on the audio clock.
// Scheduler and iOS handling come from Splice's player; the instruments are Override's own.
import { mulberry32 } from './core.js';
import { STEPS, SCALES } from './music.js';

const LOOK = .12, TICK = 25, VOL = .45, FADE = .06;   // FADE: seconds to fade out before suspending (a hard suspend squeaked on iOS)
let ctx = null, on = true, hidden = false, vol = 1, nap = 0, song = null, want = null, wantAt = 0, swap = -1, step = 0, at = 0, timer = 0;
let N = {};   // the node graph, built once
const hz = m => 440 * 2 ** ((m - 69) / 12), rnd = mulberry32(0x0e7a11);   // seeded, like everything in src/
let toneV = 18000;   // where the section filter is headed: ramps chain from it (repeated setTargetAtTime can run away)
function toneTo(t, v, sec) { const p = N.tone.frequency; p.cancelScheduledValues(t); p.setValueAtTime(toneV, t); p.linearRampToValueAtTime(v, t + sec); toneV = v; }
const cutHz = c => 160 * 2 ** (Math.max(0, Math.min(1, c)) * 6.6);
const gtrBuf = new Map(), gtrTodo = [];   // guitar notes rendered by Karplus-Strong, by MIDI note, kept across tracks

/* ---------- graph ---------- */
const filt = (type, freq, Q = .7, gain = 0) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = freq; n.Q.value = Q; n.gain.value = gain; return n; };
const gain = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
function shaper(k, bias = 0, over = 'none') {   // a smooth tanh curve; drive is set by the gain in front of it, so the curve is set once
  const n = ctx.createWaveShaper(), c = new Float32Array(4096), z = Math.tanh(k * bias), top = Math.tanh(k * (1 + bias)) - z;
  for (let i = 0; i < c.length; i++) c[i] = (Math.tanh(k * (i / 2047.5 - 1 + bias)) - z) / top;
  n.curve = c; n.oversample = over; return n;
}
function build() {
  const nav = globalThis.navigator;
  if (nav?.audioSession) try { nav.audioSession.type = 'ambient'; } catch (e) {}   // iOS: respect the silent switch, mix with other audio
  ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
  N.master = gain(0); N.comp = ctx.createDynamicsCompressor(); N.comp.threshold.value = -14; N.comp.ratio.value = 4;
  N.lim = ctx.createDynamicsCompressor(); N.lim.threshold.value = -3; N.lim.knee.value = 0; N.lim.ratio.value = 20; N.lim.attack.value = .001; N.lim.release.value = .08;
  N.out = gain(0); N.master.connect(N.comp).connect(N.out).connect(N.lim).connect(ctx.destination);   // out: the volume setting and the fade around a suspend
  N.tone = filt('lowpass', 18000, .5); N.tone.connect(N.master);   // the synths' section filter (drums bypass it)
  // drums: clean, or through a drive for industrial kits
  N.clean = gain(.8); N.clean.connect(N.master);
  N.dirty = gain(1.6); N.dirty.connect(shaper(1.6)).connect(gain(.55)).connect(N.master);
  N.duck = gain(1); N.duck.connect(N.tone);   // bass, lead, pad and sub, ducked on every kick
  N.bass = gain(.5); N.bass.connect(N.duck);
  N.grind = gain(3); N.grind.connect(shaper(2.2)).connect(filt('lowpass', 2400)).connect(gain(.25)).connect(N.duck);   // industrial bass drive
  N.sub = gain(.32); N.sub.connect(N.duck);
  N.lead = gain(.2); N.lead.connect(N.duck);
  N.delay = ctx.createDelay(2); N.fb = gain(0); N.dret = gain(.35); N.lead.connect(N.delay); N.delay.connect(N.fb).connect(N.delay); N.delay.connect(N.dret).connect(N.tone);
  N.padF = filt('lowpass', 900, 1.2); N.pad = gain(.5); N.padF.connect(N.pad).connect(N.duck);
  N.lfo = ctx.createOscillator(); N.lfo.frequency.value = .07; N.lfo.connect(gain(260)).connect(N.padF.frequency); N.lfo.start();
  N.verb = ctx.createConvolver(); N.verb.buffer = impulse(2.4, 3); N.vret = gain(.3); N.verb.connect(N.vret).connect(N.tone);
  N.pad.connect(N.verb); N.lead.connect(gain(.4)).connect(N.verb);
  N.gate = ctx.createConvolver(); N.gate.buffer = impulse(.24, 0); N.gate.connect(gain(.3)).connect(N.master);   // the gated snare room
  // guitar: two takes, each its own amp (tight high-pass and mid push, heavy smooth drive) and cabinet, panned apart
  N.gtr = gain(.07); N.gtr.connect(N.tone); N.drive = [];
  N.gtr.connect(gain(.55)).connect(N.verb); N.gtr.connect(gain(.3)).connect(N.delay);   // the room and the echo an amp gets on stage
  N.amps = [-.65, .65].map(p => {
    const pre = gain(1), pan = ctx.createStereoPanner(); pan.pan.value = p; N.drive.push(pre);
    pre.connect(filt('highpass', 110)).connect(filt('peaking', 720, .8, 6)).connect(shaper(10, .12, '4x'))
      .connect(filt('highpass', 90)).connect(filt('peaking', 420, 1, -3)).connect(filt('peaking', 1900, 1.2, 4))
      .connect(filt('lowpass', 5200)).connect(filt('lowpass', 5200)).connect(pan).connect(N.gtr);
    return pre;
  });
  N.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = N.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
  ctx.onstatechange = () => { if (ctx.state === 'running') at = Math.max(at, ctx.currentTime + .05); };
}
function impulse(sec, curve) {   // a stereo noise tail for the reverb; curve 0 holds then cuts (the gated room)
  const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (rnd() * 2 - 1) * (curve ? (1 - i / n) ** curve : .5 * Math.min(1, (n - i) / 600)); }
  return b;
}

/* ---------- guitar: Karplus-Strong ---------- */
const gtrNote = m => { while (m < 36) m += 12; while (m > 47) m -= 12; return m; };   // a low tuned guitar, C2 to B2
function pluck(m) {   // one plucked string, 1.6 s, normalised
  const sr = ctx.sampleRate, n = Math.floor(sr * 1.6), y = new Float32Array(n), p = sr / hz(m) - .5, P = Math.floor(p), fr = p - P, r = mulberry32(m * 7919 + 1);
  // excitation: one period of noise, a little brightened (first difference), a pick-position comb, no DC
  const ex = new Float32Array(P + 1); let prev = 0, mean = 0;
  for (let i = 0; i <= P; i++) { const x = r() * 2 - 1; ex[i] = x - .35 * prev; prev = x; }
  const pp = Math.max(1, Math.round(P * .14)); for (let i = P; i >= pp; i--) ex[i] -= .8 * ex[i - pp];
  for (const x of ex) mean += x / ex.length;
  let last = 0, peak = 0;
  for (let i = 0; i < n; i++) {   // delay line with a fractional read, the two-point average as the string's loss
    const a = i - P, dl = a > 0 ? (1 - fr) * y[a] + fr * y[a - 1] : a === 0 ? (1 - fr) * y[0] : 0;
    y[i] = (i <= P ? ex[i] - mean : 0) + .996 * .5 * (dl + last); last = dl;
  }
  const click = Math.floor(sr * .003); for (let i = 0; i < click; i++) y[i] += (r() * 2 - 1) * .4 * (1 - i / click);   // the pick
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(y[i]));
  const fade = Math.floor(sr * .01); for (let i = 0; i < n; i++) y[i] *= (i > n - fade ? (n - i) / fade : 1) / peak;
  const b = ctx.createBuffer(1, n, sr); b.getChannelData(0).set(y); return b;
}
function queue(s) {   // roots first (the chugs), then fifths and octaves; rendered a few per tick in pump
  if (!s.pat.guitar.some(Boolean)) return;
  for (const k of [0, 7, 12]) for (const c of s.chords) { const m = gtrNote(c[0]) + k; if (!gtrBuf.has(m) && !gtrTodo.includes(m)) gtrTodo.push(m); }
}

/* ---------- voices ---------- */
function env(t, peak, a, d) {
  const n = ctx.createGain(), p = n.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(peak, t + a); p.exponentialRampToValueAtTime(.0001, t + a + d);
  return n;
}
function osc(type, freq, t, end, out, detune = 0) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
  o.connect(out); o.start(t); o.stop(end); return o;
}
function noise(t, len, out) {
  const s = ctx.createBufferSource(); s.buffer = N.noise; s.connect(out); s.start(t, rnd() * .6, len); return s;
}
const kit = () => song.parts.drums === 'industrial' ? N.dirty : N.clean;
const KICK = { darksynth: [160, 45, .38, .35], industrial: [200, 50, .3, .55], noir: [115, 38, .6, .15] };   // start and end Hz, decay, click
function kick(t, v) {
  const [f0, f1, dec, clk] = KICK[song.parts.drums], e = env(t, v, .002, dec); e.connect(kit());
  const o = osc('sine', f0, t, t + dec + .05, e); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + .08);
  const c = env(t, v * clk, .001, .012), hp = filt('highpass', 2500); noise(t, .02, hp); hp.connect(c).connect(kit());
  if (v > .6) { const d = N.duck.gain; d.cancelScheduledValues(t); d.setValueAtTime(.35, t); d.linearRampToValueAtTime(1, t + .2); }
}
function snare(t, v) {   // noise through a band-pass plus a body tone; darksynth sends it to the gated room
  const D = song.parts.drums, bp = filt('bandpass', D === 'noir' ? 1400 : 1900, .8), e = env(t, v * .75, .001, D === 'industrial' ? .14 : .2);
  noise(t, .3, bp); bp.connect(e); e.connect(kit()); e.connect(song.mix.gate ? N.gate : N.verb);
  const b = env(t, v * .5, .001, .09); b.connect(kit()); const o = osc('triangle', 200, t, t + .12, b); o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(150, t + .08);
}
function hat(t, v, len) {
  const hp = filt('highpass', 7800), e = env(t, v * (song.parts.drums === 'noir' ? .3 : .5), .001, len); noise(t, len + .02, hp); hp.connect(e).connect(kit());
}
function metal(t, v) {   // a short inharmonic hit: partials at non-integer ratios, no pitch fall
  const f0 = hz(song.root + 36), e = env(t, v * .14, .001, .16); e.connect(kit()); e.connect(N.verb);
  for (const k of [1, 1.47, 2.09, 2.83]) osc('sine', f0 * k, t, t + .2, e);
  const c = env(t, v * .2, .001, .01), hp = filt('highpass', 4000); noise(t, .015, hp); hp.connect(c).connect(kit());
}
function bass(t, m, len) {   // darksynth: two saws, resonant low-pass with an envelope; industrial: the same into the drive; noir: a round sub
  const M = song.mix, B = song.parts.bass, lo = cutHz(M.bassCut), end = t + Math.max(.06, len * .9), e = ctx.createGain(), p = e.gain;
  const lp = filt('lowpass', lo * 1.5, B === 'noir' ? .7 : M.res);
  if (B !== 'noir') { lp.frequency.setValueAtTime(lo * (B === 'industrial' ? 3 : 5), t); lp.frequency.exponentialRampToValueAtTime(lo, t + .12); }
  p.setValueAtTime(0, t); p.linearRampToValueAtTime(.5, t + .004); p.exponentialRampToValueAtTime(.3, end); p.linearRampToValueAtTime(0, end + .03);
  lp.connect(e).connect(B === 'industrial' ? N.grind : N.bass);
  for (const dt of B === 'noir' ? [0] : [-6, 6]) osc(M.bassWave, hz(m), t, end + .05, lp, dt);
}
function sub(t, m, len) {   // the bar's chord root, low
  while (m > 45) m -= 12; while (m < 30) m += 12;
  const e = ctx.createGain(), p = e.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(.5, t + .03); p.setValueAtTime(.5, t + len - .06); p.linearRampToValueAtTime(0, t + len);
  e.connect(N.sub); osc(song.mix.subWave, hz(m), t, t + len + .02, e);
}
function lead(t, m, len) {   // detuned saws spread across the stereo field, a low-pass, a delay
  const M = song.mix, n = M.leadVoices, end = t + Math.max(.08, len * .9), e = ctx.createGain(), p = e.gain;
  const lp = filt('lowpass', M.leadWave === 'sawtooth' ? 3400 : 6000, 1);
  p.setValueAtTime(0, t); p.linearRampToValueAtTime(.3, t + .01); p.linearRampToValueAtTime(.22, end); p.linearRampToValueAtTime(0, end + .12);
  lp.connect(e).connect(N.lead);
  for (let k = 0; k < n; k++) {
    const x = n > 1 ? k - (n - 1) / 2 : 0, pan = ctx.createStereoPanner(); pan.pan.value = x * .7; pan.connect(lp);
    osc(M.leadWave, hz(m), t, end + .14, pan, x * M.detune);
  }
}
function pad(t, chord, len) {
  const tones = song.parts.pad === 'noir' ? chord.slice(0, 4) : chord.slice(0, 3);
  for (const m of tones) for (const dt of [-9, 9]) {
    const e = ctx.createGain(), p = e.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(.1, t + .5); p.setValueAtTime(.1, t + len); p.linearRampToValueAtTime(0, t + len + .8);
    e.connect(N.padF); osc(song.mix.padWave, hz(m + 24), t, t + len + .85, e, dt);
  }
}
function guitar(t, root, kind, len) {   // 'chug': the root, palm-muted; 'chord': root, fifth and octave, ringing
  const g = gtrNote(root), chord = kind === 'chord', dur = chord ? Math.min(len, 1.4) : Math.min(len, .24);
  const notes = (chord ? [g, g + 7, g + 12] : [g]).map(m => gtrBuf.get(m)).filter(Boolean);   // a note not rendered yet is skipped
  if (!notes.length) return;
  N.amps.forEach((amp, i) => {
    const t0 = t + i * .006, lp = filt('lowpass', chord ? 4000 : 1100), e = ctx.createGain(), p = e.gain;   // the second take a hair late
    p.setValueAtTime(chord ? .45 : .9, t0);
    if (chord) { p.linearRampToValueAtTime(.32, t0 + dur); p.setTargetAtTime(0, t0 + dur, .06); }   // rings, then lets go softly
    else { p.exponentialRampToValueAtTime(.12, t0 + dur); p.setTargetAtTime(0, t0 + dur, .04); }
    lp.connect(e).connect(amp);
    for (const b of notes) {
      const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = 2 ** ((i ? 7 : -7) / 1200);
      s.connect(lp); s.start(t0); s.stop(t0 + dur + .3);
    }
  });
}

/* ---------- scheduler ---------- */
function sectionAt(bar) {   // [section, bar within it]: sections in order, then loop from song.loop
  const S = song.sections, all = S.reduce((a, x) => a + x.bars, 0);
  let i = 0;
  if (bar >= all) { i = song.loop; bar = (bar - all) % S.slice(i).reduce((a, x) => a + x.bars, 0); }
  while (bar >= S[i].bars) bar -= S[i++].bars;
  return [S[i], bar];
}
const ring = (p, s) => { let k = s + 1; while (k < STEPS && p[k] !== 'chord') k++; return k - s; };   // a power chord rings on under the chugs until the next chord or the bar line
const gap = (p, s) => { let k = s + 1; while (k < STEPS && p[k] === null) k++; return k - s; };   // steps until the next note or the bar line
function play(t) {
  const sp = 60 / song.bpm / 4, s = step % STEPS, bar = Math.floor(step / STEPS), [X, b] = sectionAt(bar), L = X.layers, P = song.pat;
  const n = song.chords.length, chord = song.chords[(((bar - song.sections[0].bars) % n) + n) % n], half = X.half && song.feel !== 'half';   // a half-feel track is already half time
  if (s === 0) {
    const c = X.cut, sweep = Array.isArray(c), v = cutHz(sweep ? c[0] + (c[1] - c[0]) * (b + 1) / X.bars : c);
    if (Math.abs(v - toneV) > 1) toneTo(t, v, sweep ? STEPS * sp : .3);
    if (L.pad) pad(t, chord, STEPS * sp);
    if (L.sub) sub(t, chord[0], STEPS * sp);
  }
  if (L.kick && P.kick[s] && (!half || s === 0 || s >= 10)) kick(t, P.kick[s]);
  const F = b === X.bars - 1 && X.fill, filling = F && s >= F.findIndex(v => v > 0);   // the section's last bar: its fill takes the snare from its first hit on
  if (filling) { if (F[s]) snare(t, F[s]); }
  else if (L.snare && (half ? s === 8 : P.snare[s])) snare(t, half ? 1 : P.snare[s]);
  if (L.hat && P.hat[s] && !(filling && F[s])) hat(t, P.hat[s], .035);
  if (L.open && P.open[s] && !(filling && F[s])) hat(t, .7, .16);
  if (L.metal && P.metal[s]) metal(t, P.metal[s]);
  if (L.bass && P.bass[s] !== null) bass(t, chord[0] + P.bass[s], gap(P.bass, s) * sp);
  if (L.lead && X.lead !== undefined) {
    const line = P.lead[X.lead], d = line[s], sc = SCALES[song.scale];
    if (d !== null) lead(t, song.root + 24 + 12 * Math.floor(d / 7) + sc[((d % 7) + 7) % 7], Math.min(6, gap(line, s)) * sp);
  }
  if (L.guitar && P.guitar[s]) guitar(t, chord[0], P.guitar[s], (P.guitar[s] === 'chord' ? ring(P.guitar, s) : gap(P.guitar, s)) * sp);
}
function fade(t, sec) {   // stop placing notes; a waiting song starts once the fade is over
  const g = N.master.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + sec);
  song = null; swap = -1; wantAt = t + sec;
}
function pump() {
  if (!ctx || ctx.state !== 'running') return;
  if (!song && want && ctx.currentTime >= wantAt) start(ctx.currentTime + .06);
  if (song) at = Math.max(at, ctx.currentTime + .01);   // after a stall, skip the steps that are already past
  while (song && at < ctx.currentTime + LOOK) {
    if (want && step === swap) start(at);   // the next track takes over on the bar line
    play(at); at += 60 / song.bpm / 4; step++;
  }
  for (let k = 0; k < 2 && gtrTodo.length; k++) { const m = gtrTodo.shift(); if (!gtrBuf.has(m)) gtrBuf.set(m, pluck(m)); }   // a few per tick: Start never stalls
}
function start(t) {
  song = want; want = null; swap = -1; step = 0; at = t;
  const M = song.mix;
  N.fb.gain.value = M.delay; N.delay.delayTime.value = M.delaySteps * 15 / song.bpm; N.vret.gain.value = M.reverb; N.padF.frequency.value = cutHz(M.padCut);
  for (const d of N.drive) d.gain.value = .35 + .65 * M.drive;
  toneV = cutHz([].concat(song.sections[0].cut)[0]); const f = N.tone.frequency; f.cancelScheduledValues(t); f.setValueAtTime(toneV, t);
  // cancel past t: a switch's fade-out ends at t and must stay
  const g = N.master.gain; g.cancelScheduledValues(t + 1e-4); g.setValueAtTime(0, t); g.linearRampToValueAtTime(on ? VOL : 0, t + 1);
  queue(song);
}
function wake() {
  if (!ctx) return;
  const run = on && !hidden, o = N.out.gain, t = ctx.currentTime;
  clearTimeout(nap); clearInterval(timer); timer = run ? setInterval(pump, TICK) : 0;
  o.cancelScheduledValues(t); o.setValueAtTime(o.value, t);
  if (run) { if (ctx.state !== 'running') ctx.resume(); o.linearRampToValueAtTime(vol, t + FADE); }
  else if (ctx.state === 'running') { o.linearRampToValueAtTime(0, t + FADE); nap = setTimeout(() => ctx.suspend(), FADE * 1000 + 40); }
}

/* ---------- api ---------- */
// Call from a pointerdown or keydown handler; safe to call often.
export function unlock() { if (!ctx) try { build(); } catch (e) { return; } if (want) queue(want); wake(); }
// The same track keeps playing; a new one takes over on the next bar line while the old one fades over that bar.
export function playSong(s) {
  if (song && song.id === s.id) {   // asked back before the switch: keep this one
    if (want && ctx) { want = null; swap = -1; const g = N.master.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(on ? VOL : 0, t + .3); }
    return;
  }
  if (want?.id === s.id) return;
  want = s;
  if (!ctx) return;   // waits for unlock
  queue(s);
  if (!song) return;
  const sp = 60 / song.bpm / 4; let k = Math.ceil(step / STEPS) * STEPS;
  if ((k - step) * sp + at - ctx.currentTime < .3) k += STEPS;   // too close to the bar line: the one after
  swap = k;
  const g = N.master.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, at + (k - step) * sp);
}
export function stopSong() { want = null; if (song && ctx) fade(ctx.currentTime, .4); }
export function setOn(v) { on = !!v; if (ctx && song) { const g = N.master.gain; g.cancelScheduledValues(ctx.currentTime); g.setTargetAtTime(on ? VOL : 0, ctx.currentTime, .1); } wake(); }
export function setHidden(v) { hidden = !!v; wake(); }
// 0..1, on top of the mix level (VOL); the Music volume slider
export function setVolume(v) { vol = Math.max(0, Math.min(1, v)); wake(); }
// What sounds now, for the Music tab: the scheduler runs up to LOOK seconds ahead. bar is within the section, step within the bar.
export function position() {
  if (!song || !ctx) return { state: 'idle', song: null, section: null, bar: 0, step: 0 };
  const n = Math.max(0, step - Math.round(Math.max(0, at - ctx.currentTime) * song.bpm / 15)), [section, bar] = sectionAt(Math.floor(n / STEPS));
  return { state: 'play', song, section, bar, step: n % STEPS };
}
