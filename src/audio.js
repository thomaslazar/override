// Plays a song from music.js with Web Audio. Every sound is made here: no audio files.
// Browsers only start audio from a user gesture, so nothing plays until unlock() runs in one.
// The scheduler looks ahead (LOOK seconds, every TICK ms) and places notes on the audio clock.
// Scheduler and iOS handling come from Splice's player; the instruments are Override's own.
import { mulberry32 } from './core.js';
import { STEPS, leadMidi, inKey, barPlan } from './music.js';

const LOOK = .12, TICK = 25, VOL = .45, FADE = .06;   // FADE: seconds to fade out before suspending (a hard suspend squeaked on iOS)
const GTR = .04;   // guitar level: under the synths and the bass, it was overpowering
let ctx = null, on = true, hidden = false, vol = 1, nap = 0, song = null, want = null, wantAt = 0, swap = -1, step = 0, at = 0, timer = 0;
let N = {};   // the node graph, built once
let hits = 0, leadHz = 0, leadEnd = 0;   // guitar hits so far (picks the render per take); the lead's last note (glide)
const hz = m => 440 * 2 ** ((m - 69) / 12), rnd = mulberry32(0x0e7a11);   // seeded, like everything in src/
const IOS = /iP(hone|ad|od)/.test(globalThis.navigator?.userAgent ?? '') || (globalThis.navigator?.platform === 'MacIntel' && globalThis.navigator.maxTouchPoints > 1);   // iPadOS reports a Mac
let toneV = 18000, stuck = false, back = false, from = 0;   // where the section filter is headed (play() compares against it); a context that did not resume
// Every move of the section filter: hold the cutoff where the running automation has it at t, then ramp from there,
// so a retarget never jumps. Bar-line moves pass t + 1e-4 so the ramp that ends on the bar line stays.
function toneTo(t, v, sec, exp = false) {
  const p = N.tone.frequency;
  if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { const now = p.value; p.cancelScheduledValues(t); p.setValueAtTime(now, t); }
  if (exp) p.exponentialRampToValueAtTime(v, t + sec); else p.linearRampToValueAtTime(v, t + sec); toneV = v;
}
const cutHz = c => 160 * 2 ** (Math.max(0, Math.min(1, c)) * 6.6);
const gtrBuf = new Map(), gtrTodo = [];   // guitar strings rendered by Karplus-Strong, keyed 'midi take', kept across tracks
// ponytail: gtrBuf is never pruned; every guitar pitch rendered is about 10 MB at worst. Prune to the playing and wanted songs' keys in start() if memory bites.

/* ---------- graph ---------- */
const filt = (type, freq, Q = .7, gain = 0) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = freq; n.Q.value = Q; n.gain.value = gain; return n; };
const gain = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
function shaper(k, bias = 0, over = 'none') {   // a smooth tanh curve, scaled by its larger side so both halves stay within ±1; 0 in, 0 out
  const n = ctx.createWaveShaper(), c = new Float32Array(4096), z = Math.tanh(k * bias);
  const s = Math.max(Math.tanh(k * (1 + bias)) - z, z - Math.tanh(k * (bias - 1)));
  for (let i = 0; i < c.length; i++) c[i] = (Math.tanh(k * (i / 2047.5 - 1 + bias)) - z) / s;
  n.curve = c; n.oversample = over; return n;
}
function build() {
  const nav = globalThis.navigator;
  if (nav?.audioSession) try { nav.audioSession.type = 'ambient'; } catch (e) {}   // iOS: respect the silent switch, mix with other audio
  ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
  N.master = gain(0); N.comp = ctx.createDynamicsCompressor(); N.comp.threshold.value = -14; N.comp.ratio.value = 4;
  N.lim = ctx.createDynamicsCompressor(); N.lim.threshold.value = -3; N.lim.knee.value = 0; N.lim.ratio.value = 20; N.lim.attack.value = .001; N.lim.release.value = .08;
  N.out = gain(0); N.master.connect(N.comp).connect(N.out).connect(N.lim).connect(ctx.destination);   // out: the volume setting and the fade around a suspend
  N.tone = filt('lowpass', 18000, .5); N.tone.connect(N.master);   // the synths' section filter (drums and guitar bypass it)
  // drums: clean, or through a drive for industrial kits
  N.clean = gain(.8); N.clean.connect(N.master);
  N.dirty = gain(1.6); N.dirty.connect(shaper(1.6)).connect(gain(.55)).connect(N.master);
  N.duck = gain(1); N.duck.connect(N.tone);   // bass, lead, pad and sub, ducked on every kick
  N.bass = gain(.32); N.bass.connect(N.duck);
  N.grind = gain(0); N.grind.connect(shaper(2.2)).connect(filt('lowpass', 2400)).connect(gain(.14)).connect(N.duck);   // bass drive, per track
  N.sub = gain(.2); N.sub.connect(N.duck);
  N.lead = gain(.32); N.lead.connect(N.tone);   // the foreground: not ducked
  N.delay = ctx.createDelay(2); N.fb = gain(0); N.dret = gain(.35); N.lead.connect(N.delay); N.delay.connect(N.fb).connect(N.delay); N.delay.connect(N.dret).connect(N.tone);
  N.padF = filt('lowpass', 900, 1.2); N.pad = gain(.5); N.padF.connect(N.pad).connect(N.duck);
  N.lfo = ctx.createOscillator(); N.lfoD = gain(0); N.lfo.connect(N.lfoD).connect(N.padF.frequency); N.lfo.start();   // the pad filter's drift, per track
  N.verb = ctx.createConvolver(); N.verb.buffer = impulse(2.4, 3); N.vret = gain(.3); N.verb.connect(N.vret).connect(N.tone);
  N.pad.connect(N.verb); N.lead.connect(gain(.4)).connect(N.verb);
  N.gate = ctx.createConvolver(); N.gate.buffer = impulse(.24, 0); N.gate.connect(gain(.3)).connect(N.master);   // the gated snare room
  // guitar: two takes, each its own amp (two milder clipping stages) and cabinet, near hard-panned, straight to the master.
  // Both takes feed the room; the echo comes from the left take only.
  N.gtr = gain(GTR); N.gtr.connect(N.master);
  N.gv = gain(0); N.gv.connect(N.verb); N.gd = gain(0); N.gd.connect(N.delay);
  N.amps = [-.7, .7].map((p, i) => {
    const A = { pre: gain(1), mid: filt('peaking', 800, .8, 4), lp: [.51, .6, .9, 2.56].map(q => filt('lowpass', 5000, q)), fade: gain(1), ch: gain(0), dep: gain(0) };
    const pan = ctx.createStereoPanner(); pan.pan.value = p;
    const cab = gain(1);
    A.pre.connect(filt('highpass', 80)).connect(A.mid).connect(shaper(3, .025, '4x'))   // tight low end, the track's mid push, stage one
      .connect(filt('highpass', 40)).connect(filt('lowshelf', 720, .7, -3)).connect(filt('lowpass', 6500)).connect(gain(1.2))
      .connect(shaper(4, 0, '4x'))   // stage two
      .connect(filt('highpass', 90)).connect(filt('peaking', 220, 1, 3)).connect(filt('peaking', 420, 1, -3))   // the cabinet: body, a scoop,
      .connect(filt('peaking', 2400, 1.5, 3)).connect(filt('peaking', 3600, 4, -8))   // presence, the fizz notched out,
      .connect(A.lp[0]).connect(A.lp[1]).connect(A.lp[2]).connect(A.lp[3]).connect(cab);   // an 8th-order Butterworth roll-off
    cab.connect(A.fade);
    const d = ctx.createDelay(.05); d.delayTime.value = .012; cab.connect(d).connect(A.ch).connect(A.fade);   // chorus, on some tracks
    const lfo = ctx.createOscillator(); lfo.frequency.value = .5 + .17 * i; lfo.connect(A.dep).connect(d.delayTime); lfo.start();
    A.fade.connect(pan).connect(N.gtr);
    A.fade.connect(N.gv); if (!i) A.fade.connect(N.gd);
    return A;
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
const GSR = 24000, TAKES = 3;   // render rate (the cab rolls off near 5 kHz); renders per pitch
const gtrNote = m => { while (m < 40) m += 12; while (m > 51) m -= 12; return m; };   // standard tuning, E2 to D#3: above the bass
// One open string, 3 s of buffer, 60 dB down in 12 s. The excitation is low-passed noise (energy in the low harmonics
// that last, not the highs the loop kills at once) and the render is normalised by its RMS over .1 to .4 s, so the
// amp stays saturated for seconds. v: the take (seed, pick position, darkness).
function pluck(m, v) {
  const sr = GSR, f = hz(m), n = Math.floor(sr * 3), y = new Float32Array(n), r = mulberry32(m * 7919 + v * 104729 + 1);
  const g = Math.exp(-6.91 / f / 12), p = sr / f - .5, P = Math.floor(p), fr = p - P;
  // excitation: one period of noise through a one-pole low-pass (about 1.1 kHz), a pick-position comb, no DC
  const ex = new Float32Array(P + 1), lo = .22 + .03 * v; let prev = 0, mean = 0;
  for (let i = 0; i <= P; i++) { prev += lo * (r() * 2 - 1 - prev); ex[i] = prev; }
  const pp = Math.max(1, Math.round(P * (.1 + .04 * v + .03 * r()))); for (let i = P; i >= pp; i--) ex[i] -= .8 * ex[i - pp];
  for (const x of ex) mean += x / ex.length;
  let last = 0, lp = 0, ss = 0, c = 0;
  for (let i = 0; i < n; i++) {   // delay line with a fractional read, the two-point average as the loss
    const k = i - P, dl = k > 0 ? (1 - fr) * y[k] + fr * y[k - 1] : k === 0 ? (1 - fr) * y[0] : 0;
    lp = .5 * (dl + last); last = dl;
    y[i] = (i <= P ? ex[i] - mean : 0) + g * lp;
  }
  const click = Math.floor(sr * .003); for (let i = 0; i < click; i++) { c += .3 * (r() * 2 - 1 - c); y[i] += c * .3 * (1 - i / click); }   // the pick, soft
  const a0 = Math.floor(sr * .1), a1 = Math.floor(sr * .4); for (let i = a0; i < a1; i++) ss += y[i] * y[i];
  const kn = .25 / Math.sqrt(ss / (a1 - a0)), fade = Math.floor(sr * .02);
  for (let i = 0; i < n; i++) y[i] = Math.max(-1, Math.min(1, y[i] * kn * (i > n - fade ? (n - i) / fade : 1)));
  const b = ctx.createBuffer(1, n, sr); b.getChannelData(0).set(y); return b;
}
const key = (m, v) => m + ' ' + v;
// the melody on a guitar, at most E5: the whole bar moves down an octave when its top note is higher, so the line keeps its shape
const leadGtr = (s, c, d, bar) => { let m = leadMidi(s, c, d), hi = Math.max(...bar.filter(Boolean).map(x => leadMidi(s, c, x.d))); while (hi > 76) { hi -= 12; m -= 12 } return m };
function queue(s) {   // every string the riffs use: single notes first, then the power chords (and the ringing last notes)
  const notes = [], opens = [];
  if (s.mix.gtrLead) for (const bar of s.pat.lead) for (const x of bar) if (x) for (let c = 0; c < s.chords.length; c++) notes.push(key(leadGtr(s, c, x.d, bar), 0));   // one take per lead note
  if (!s.sections.some(x => x.layers.guitar)) { for (const k of notes) if (!gtrBuf.has(k) && !gtrTodo.includes(k)) gtrTodo.push(k); return }   // no riffs
  for (const riff of s.pat.guitar) for (const x of riff) if (x) for (const c of s.chords) {
    const m = inKey(s, gtrNote(c[0]) + x.n);
    for (const k of [0, 7, 12]) for (let v = 0; v < TAKES; v++) (k ? opens : notes).push(key(m + k, v));
  }
  for (const k of [...notes, ...opens]) if (!gtrBuf.has(k) && !gtrTodo.includes(k)) gtrTodo.push(k);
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
  const M = song.mix, [a, b, d, clk] = KICK[song.parts.drums], f0 = a * M.kickPitch, f1 = b * M.kickPitch, dec = d * M.kickDecay, e = env(t, v, .002, dec); e.connect(kit());
  const o = osc('sine', f0, t, t + dec + .05, e); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + .08);
  const c = env(t, v * clk, .001, .012), hp = filt('highpass', 2500); noise(t, .02, hp); hp.connect(c).connect(kit());
  if (v > .6) { const g = N.duck.gain; g.cancelScheduledValues(t); g.setValueAtTime(.35, t); g.linearRampToValueAtTime(1, t + .2); }
}
function snare(t, v) {   // noise through a band-pass (the track's tone) plus a body tone; darksynth sends it to the gated room
  const D = song.parts.drums, bp = filt('bandpass', song.mix.snareTone, .8), e = env(t, v * .75, .001, D === 'industrial' ? .14 : .2);
  noise(t, .3, bp); bp.connect(e); e.connect(kit()); e.connect(song.mix.gate ? N.gate : N.verb);
  const b = env(t, v * .5, .001, .09); b.connect(kit()); const o = osc('triangle', 200, t, t + .12, b); o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(150, t + .08);
}
function hat(t, v, len) {
  const hp = filt('highpass', 7800), e = env(t, v * (song.parts.drums === 'noir' ? .3 : .5), .001, len); noise(t, len + .02, hp); hp.connect(e).connect(kit());
}
function metal(t, v) {   // a struck metal sheet: noise through two resonant band-passes, short and dry, no pitch to clash with the key
  const e = env(t, v * .5, .001, .07); e.connect(kit());
  for (const f of [1700, 2900]) { const b = filt('bandpass', f, 6); noise(t, .1, b); b.connect(e); }
}
function bass(t, m, len) {
  // two saws (noir: one round triangle), a resonant low-pass falling from bassEnv times its cut, a drive on some tracks
  const M = song.mix, noir = song.parts.bass === 'noir', lo = cutHz(M.bassCut), end = t + Math.max(.06, len * .9), e = ctx.createGain(), p = e.gain;
  const lp = filt('lowpass', lo, noir ? .7 : M.res);
  if (M.bassEnv > 1) { lp.frequency.setValueAtTime(lo * M.bassEnv, t); lp.frequency.exponentialRampToValueAtTime(lo, t + .12); }
  p.setValueAtTime(0, t); p.linearRampToValueAtTime(.5, t + .004); p.exponentialRampToValueAtTime(.12, end); p.linearRampToValueAtTime(0, end + .03);
  lp.connect(e); e.connect(N.bass); e.connect(N.grind);
  for (const dt of noir ? [0] : [-6, 6]) osc(M.bassWave, hz(m), t, end + .05, lp, dt);
}
function sub(t, m, len) {   // the bar's chord root, low
  while (m > 45) m -= 12; while (m < 30) m += 12;
  const e = ctx.createGain(), p = e.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(.5, t + .03); p.setValueAtTime(.5, t + len - .06); p.linearRampToValueAtTime(0, t + len);
  e.connect(N.sub); osc(song.mix.subWave, hz(m), t, t + len + .02, e);
}
function lead(t, m, len) {   // detuned voices spread across the stereo field, a low-pass with an envelope, a glide on some tracks, a delay
  const M = song.mix, n = M.leadVoices, f = hz(m), end = t + Math.max(.08, len - .02), e = ctx.createGain(), p = e.gain;
  const lp = filt('lowpass', M.leadCut, 1);
  if (M.leadEnv > 0) { lp.frequency.setValueAtTime(Math.min(16000, M.leadCut * (1 + 2 * M.leadEnv)), t); lp.frequency.exponentialRampToValueAtTime(M.leadCut, t + .25); }
  const pk = .3 * Math.sqrt(2 / n);   // the same loudness whatever the voice count
  p.setValueAtTime(0, t); p.linearRampToValueAtTime(pk, t + .01); p.linearRampToValueAtTime(pk * .73, end); p.linearRampToValueAtTime(0, end + .12);
  lp.connect(e).connect(N.lead);
  const glide = M.leadGlide && leadHz && t - leadEnd < .3;   // slide in from the note just before
  for (let k = 0; k < n; k++) {
    const x = n > 1 ? k - (n - 1) / 2 : 0, pan = ctx.createStereoPanner(); pan.pan.value = x * .7 / Math.max(1, (n - 1) / 2); pan.connect(lp);
    const o = osc(M.leadWave, f, t, end + .14, pan, x * M.detune);
    if (glide) { o.frequency.setValueAtTime(leadHz, t); o.frequency.exponentialRampToValueAtTime(f, t + M.leadGlide); }
  }
  leadHz = f; leadEnd = end;
}
function pad(t, chord, len) {
  const M = song.mix, tones = song.parts.pad === 'noir' ? chord.slice(0, 4) : chord.slice(0, 3), v = M.padVoices, a = .6 / v / tones.length;   // as loud with four notes as with three
  for (const m of tones) for (let k = 0; k < v; k++) {
    const dt = v > 1 ? (k / (v - 1) * 2 - 1) * M.padSpread : 0;
    const e = ctx.createGain(), p = e.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(a, t + Math.min(M.padAttack, len / 2));
    if (M.padPulse) for (let j = 0; j < 8; j++) { const u = t + j * len / 8; p.setValueAtTime(a, u); p.exponentialRampToValueAtTime(a * .2, u + len / 8 * .9) }   // 8th pulses
    p.setValueAtTime(a, t + len); p.linearRampToValueAtTime(0, t + len + .8);
    e.connect(N.padF); osc(M.padWave, hz(m + 24), t, t + len + .85, e, dt);
  }
}
// One guitar hit on both takes: a single open string, or a power chord (root, fifth and octave) strummed low to high.
// Both takes play the same render, each with a few ms of its own timing and its own level. The hit lasts dur seconds (to the
// next guitar note: the hand chokes it), then fades over out seconds.
function guitar(t, m, chord, dur, out) {
  const ms = chord ? [m, m + 7, m + 12] : [m], n = TAKES, h = hits++;
  N.amps.forEach((A, i) => {
    const v = h % n, bufs = ms.map(x => gtrBuf.get(key(x, v)) ?? gtrBuf.get(key(x, 0)));   // lead notes have one take
    if (!bufs.every(Boolean)) return;   // not rendered yet: skipped
    const t0 = t + .002 + rnd() * .005, e = ctx.createGain(), p = e.gain, lvl = (chord ? .5 : 1) * (.87 + rnd() * .26);
    p.setValueAtTime(lvl, t0); p.setValueAtTime(lvl, t + dur); p.linearRampToValueAtTime(0, t + dur + out);
    e.connect(A.pre);
    bufs.forEach((b, j) => {
      const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = 2 ** ((i ? 2 : -2) / 1200);   // the same render both sides, two cents apart
      s.connect(e); s.start(t0 + j * .008 + (j ? rnd() * .006 - .003 : 0)); s.stop(t + dur + out + .02);
    });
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
const gap = (p, s, wrap) => { let k = s + 1; while (k < (wrap ? s + STEPS : STEPS) && p[k % STEPS] == null) k++; return k - s; };   // steps to the next note (or the bar line)
const cutAt = (X, b) => { const c = X.cut; return cutHz(Array.isArray(c) ? c[0] + (c[1] - c[0]) * (b + 1) / X.bars : c); };   // where bar b of section X takes the filter
function play(t) {
  const sp = 60 / song.bpm / 4, s = step % STEPS, bar = Math.floor(step / STEPS), [X, b] = sectionAt(bar), L = X.layers;
  const n = song.chords.length, ci = (((bar - song.sections[0].bars) % n) + n) % n, chord = song.chords[ci];
  const has = x => L[x] && !(b < (X.enter?.[x] ?? 0));   // enter: a layer that starts later in the section
  if (s === 0) {
    const v = cutAt(X, b);
    if (swap < 0 && Math.abs(v - toneV) > 1) toneTo(t + 1e-4, v, Array.isArray(X.cut) ? STEPS * sp : .3);   // not while a switch closes it
    const pv = song.style === 'noir' ? .75 : 1; N.pad.gain.setTargetAtTime(pv * (L.lead ? .25 : .4), t, .15); N.gtr.gain.setTargetAtTime(song.mix.gtrLead ? .8 * GTR : L.lead ? .75 * GTR : GTR, t, .15);   // under a lead, pad and guitar step back
    const nx = b === X.bars - 1 && sectionAt(bar + 1)[0];
    if (nx && !L.guitar && nx.layers.guitar) {   // the guitar's entry: one held chord swelling over the bar before
      for (const A of N.amps) { const g = A.fade.gain; g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.linearRampToValueAtTime(1, t + STEPS * sp); }
      guitar(t, inKey(song, gtrNote(chord[0])), true, STEPS * sp, .08);
    }
  }
  const Q = barPlan(song, X, b);   // the same plan the Music tab shows
  if (Q.pad[0] && !s) pad(t, chord, STEPS * sp);   // pad() places its own pulses
  if (Q.sub[s]) sub(t, chord[0], STEPS * sp);
  if (Q.kick[s]) kick(t, Q.kick[s]);
  if (Q.snare[s]) snare(t, Q.snare[s]);
  if (Q.hat[s]) hat(t, Q.hat[s], song.mix.hatDecay);
  if (Q.open[s]) hat(t, Q.open[s], .16);
  if (Q.metal[s]) metal(t, Q.metal[s]);
  const pl = Q.bass, riff = Q.guitar, g = riff[s];
  let lo = chord[0]; while (lo > 43) lo -= 12;   // the bar's root low, so an octave stays an octave
  if (pl[s] !== null) bass(t, inKey(song, lo + pl[s]), (song.style === 'noir' ? gap(pl, s) : Math.min(gap(pl, s), 2.5)) * sp);
  const x = Q.lead[s];
  if (x && song.mix.gtrLead) guitar(t, leadGtr(song, ci, x.d, Q.lead), false, x.len * sp, .08);   // the melody on the guitar, ringing to its end
  else if (x) lead(t, leadMidi(song, ci, x.d), x.len * sp);
  if (g) {
    const m = inKey(song, gtrNote(chord[0]) + g.n), d = gap(riff, s, true);
    if (b === X.bars - 1 && s + d >= STEPS && !sectionAt(bar + 1)[0].layers.guitar) guitar(t, m, true, (STEPS - s) * sp, 4 * sp);   // the section's last note before one without guitar rings and fades over a beat
    else guitar(t, m, g.k === 'chord', d * sp, .08);   // rings until the next hit chokes it
  }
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
  for (let k = 0; k < 3 && gtrTodo.length; k++) { const x = gtrTodo.shift(); if (!gtrBuf.has(x)) gtrBuf.set(x, pluck(...x.split(' ').map(Number))); }   // a few per tick: Start never stalls
}
function start(t) {
  song = want; want = null; swap = -1; step = from; from = 0; at = t; leadHz = 0;   // from: a rebuilt context goes on at its bar
  const M = song.mix;
  N.lead.gain.value = song.parts.lead === 'noir' ? .2 : .32;   // noir's lead sits back in the haze
  N.fb.gain.value = M.delay; N.delay.delayTime.value = M.delaySteps * 15 / song.bpm; N.vret.gain.value = M.reverb; N.padF.frequency.value = cutHz(M.padCut); N.lfo.frequency.value = M.padRate; N.lfoD.gain.value = .6 * M.padLfo * cutHz(M.padCut);
  N.bass.gain.value = .32 * (1 - .8 * M.bassDrive); N.grind.gain.value = 1.2 * M.bassDrive;
  // guitar: gtrGain is the amp's gain into the first stage (drive is not used); the track's mid push, cab roll-off, sends, chorus
  for (const A of N.amps) {
    A.pre.gain.value = 6 + 10 * M.gtrGain; A.mid.frequency.value = M.gtrMid[0]; A.mid.gain.value = M.gtrMid[1];
    for (const f of A.lp) f.frequency.value = M.gtrTone;
    A.ch.gain.value = M.gtrChorus ? .5 : 0; A.dep.gain.value = M.gtrChorus;
    A.fade.gain.cancelScheduledValues(t); A.fade.gain.setValueAtTime(1, t);
  }
  N.gv.gain.value = GTR * M.gtrVerb; N.gd.gain.value = 2 * GTR * M.gtrDelay;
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
  if (run) {
    if (ctx.state !== 'running') {   // a resume that has not brought it back within half a second marks the context stuck
      const c = ctx; c.resume().catch(() => {}); setTimeout(() => { if (c === ctx && on && !hidden && c.state !== 'running') stuck = true }, 500);
    }
    o.linearRampToValueAtTime(vol, t + FADE);
  }
  else if (ctx.state === 'running') { o.linearRampToValueAtTime(0, t + FADE); nap = setTimeout(() => ctx.suspend(), FADE * 1000 + 40); }
}

/* ---------- api ---------- */
// Call from a pointerdown or keydown handler; safe to call often.
// After a phone sleeps or Safari's tab is left, iOS can leave the context 'interrupted' or 'suspended' for good: once
// a resume has failed (wake marks it stuck), the next gesture builds a fresh context and starts the track again.
// A gesture also means the page is visible: Safari does not always send the visibilitychange back, and a player
// that still thinks it is hidden would never resume. On iOS a Safari tab that was left can report 'running' and
// stay silent, so there the first gesture after a hidden spell builds a fresh context (as does any stuck one); the
// track goes on from the start of its bar. iOS counts only a tap (no pointerdown, no swipe or scroll) as a gesture
// that may start audio; a rebuild or resume on any other fails, wake marks it stuck, and the next tap rebuilds.
export function unlock(e) {
  hidden = !!globalThis.document?.hidden;
  if (ctx && !hidden && ((stuck && ctx.state !== 'running') || back) && e?.type !== 'pointerdown') {
    const s = song ?? want; from = song ? Math.floor(step / STEPS) * STEPS : 0;
    try { ctx.close() } catch (e) {} ctx = null; song = null; want = s; wantAt = 0; N = {}; back = false; stuck = false;
  }
  if (!ctx) try { build(); } catch (e) { return; }
  if (want) queue(want); wake();
}
// True while the music waits for a tap to come back (the game shows a hint).
export const needsTap = () => !!ctx && on && !hidden && (back || ctx.state !== 'running');
export const audioState = () => (ctx?.state ?? 'none') + (hidden ? ', hidden' : '');   // the Music tab shows it when it is not running
// The same track keeps playing; a new one takes over on a bar line about two bars on, while the old one closes its
// filter and fades out over those bars. now (the Music tab): the old one fades out in 80 ms and the new one starts.
export function playSong(s, now) {
  if (song && song.id === s.id) {   // asked back before the switch: keep this one (its filter reopens on the next bar)
    if (want && ctx) {
      want = null; swap = -1; const g = N.master.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(on ? VOL : 0, t + .3);
      toneTo(t, cutAt(...sectionAt(Math.floor(step / STEPS))), .3);   // reopen from where the closing filter is now
    }
    return;
  }
  if (want?.id === s.id) return;
  want = s;
  if (!ctx) return;   // waits for unlock
  queue(s);
  if (!song) return;
  if (now) return fade(ctx.currentTime, .08);
  const sp = 60 / song.bpm / 4, k = Math.ceil((step + 24) / STEPS) * STEPS, end = at + (k - step) * sp, t = ctx.currentTime;   // 1.5 to 2.5 bars on
  swap = k;
  const g = N.master.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, end);
  toneTo(t, cutHz(.05), end - t, true);
}
export function stopSong() { want = null; if (song && ctx) fade(ctx.currentTime, .4); }
export function setOn(v) { on = !!v; if (ctx && song) { const g = N.master.gain; g.cancelScheduledValues(ctx.currentTime); g.setTargetAtTime(on ? VOL : 0, ctx.currentTime, .1); } wake(); }
export function setHidden(v) { if (v && ctx) back = IOS && !globalThis.navigator?.standalone; hidden = !!v; wake(); }   // the home-screen app comes back by itself
// 0..1, on top of the mix level (VOL); the Music volume slider
export function setVolume(v) { vol = Math.max(0, Math.min(1, v)); wake(); }
// What sounds now, for the Music tab: the scheduler runs up to LOOK seconds ahead. bar is within the section, step within the bar.
export function position() {
  if (!song || !ctx) return { state: 'idle', song: null, section: null, bar: 0, step: 0 };
  const n = Math.max(0, step - Math.round(Math.max(0, at - ctx.currentTime) * song.bpm / 15)), [section, bar] = sectionAt(Math.floor(n / STEPS));
  return { state: 'play', song, section, bar, step: n % STEPS };
}
