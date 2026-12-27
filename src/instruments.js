// The instruments: prepare(ctx, song) computes what a song needs before it can sound, in short steps; instruments(ctx, song,
// prepared, out) then builds a fresh node graph for that song of compose.js and plays its events. Works on a live or an
// offline context. Two graphs run at once at a song change, so nothing here is shared between them.
import { mulberry32 } from './core.js';
import { kitHits } from './drums.js';
import { voice } from './voice.js';

const hz = m => 440 * 2 ** ((m - 69) / 12);

/* ---------- sounds ---------- */
// osc: [wave, pitch ratio, cents, gain, pan]; fm: [ratio, index, decay s] (sine carriers);
// lp: [start Hz, peak Hz, held Hz, attack s, decay s, Q]; amp: [attack, decay, held level, release]; ring: s held on after the note;
// vib: cents; scoop: cents the note starts off by; formant: through the choir's mouth
const spread = (n, cents) => Array.from({ length: n }, (_, k) => { const x = k / (n - 1) * 2 - 1; return ['sawtooth', 1, x * cents, 1 / Math.sqrt(n), x * .8]; });
const PATCH = {
  // short figures
  pluck: { osc: spread(2, 8), lp: [5000, 5000, 500, .001, .16, 3], amp: [.002, .2, .05, .08] },
  glasspluck: { osc: [['sine', 1, 0, .9, 0], ['sine', 2, 4, .3, .3]], fm: [3, 2.5, .09], amp: [.002, .22, .03, .12] },
  zap: { osc: [['sawtooth', 1, 0, .8, 0]], lp: [6500, 6500, 350, .001, .09, 9], amp: [.002, .16, .04, .05] },
  spiccato: { osc: spread(4, 14), lp: [1500, 4000, 1800, .015, .1, .8], amp: [.012, .13, .1, .1] },
  musicbox: { osc: [['sine', 1, 0, .9, -.2], ['sine', 4.02, 0, .15, .3]], fm: [7.03, 1.1, .06], amp: [.001, .5, .01, .5], ring: .4 },
  // chords and beds
  strings: { osc: spread(3, 13), lp: [900, 3000, 2600, .5, .8, .6], amp: [.25, .5, .85, .6] },
  warm: { osc: [...spread(2, 9), ['triangle', .5, 0, .5, 0]], lp: [500, 1800, 1400, .8, .8, .6], amp: [.4, .5, .9, .8] },
  dark: { osc: [...spread(3, 11), ['sawtooth', .5, 0, .45, 0]], lp: [350, 1500, 950, .9, 1, 1.2], amp: [.12, .6, .85, .6] },
  cold: { osc: [['sine', 1, -6, .55, -.6], ['sine', 1, 6, .55, .6], ['sawtooth', 1, 0, .14, 0]], fm: [2, 1.4, 1.6], lp: [1800, 4200, 2600, .3, .9, .6], amp: [.18, .6, .85, .8] },
  choir: { osc: spread(3, 9), amp: [.5, .5, .9, .9], vib: 5, formant: true },
  stab: { osc: spread(4, 12), lp: [700, 4800, 1500, .02, .16, 1], amp: [.008, .18, .45, .12], scoop: -80 },
};
const BASS = {
  futurepop: { osc: [['sawtooth', 1, -7, .5, 0], ['sawtooth', 1, 7, .5, 0], ['sine', 1, 0, .7, 0]], lp: [2400, 2400, 700, .001, .16, 2], amp: [.003, .15, .6, .06] },
  ebm: { osc: [['sawtooth', 1, 0, .7, 0], ['sawtooth', 2, 6, .25, 0], ['sine', 1, 0, .5, 0]], lp: [3200, 3200, 900, .001, .1, 3], amp: [.003, .1, .5, .05] },
  darksynth: { osc: [['sawtooth', 1, 0, .7, 0], ['sawtooth', 1, 7, .25, 0], ['sine', 1, 0, .6, 0]], lp: [1900, 1900, 520, .001, .16, 2], amp: [.003, .2, .65, .07] },
  industrial: { osc: [['sine', 1, 0, .8, 0], ['sawtooth', 1, 0, .5, 0]], fm: [2, 1.6, .12], lp: [2400, 2400, 800, .001, .14, 2], amp: [.003, .18, .6, .07] },
  noir: { osc: [['sine', 1, 0, .9, 0], ['triangle', 1, 0, .4, 0], ['sawtooth', 1, 0, .25, 0]], lp: [1200, 1200, 700, .01, .3, .7], amp: [.012, .5, .8, .16] },
  darkelectro: { osc: [['sine', 1, 0, .9, 0], ['sawtooth', 1, 8, .4, 0]], fm: [1, 3.5, .18], lp: [2600, 2600, 700, .001, .2, 2], amp: [.004, .25, .55, .1] },
};

/* ---------- levels, all set from measured renders ---------- */
const TOP = { futurepop: .43, ebm: .48, darkelectro: .66, darksynth: .53, industrial: .63, noir: .68 };   // evens out the styles, peaks just under full scale
const LEVEL = { choir: 1.5, strings: 1.1, pluck: 1.5, glasspluck: .9, zap: 1.3, spiccato: 1.25, musicbox: .8 };   // per patch, so that none drowns or vanishes
const LEAD_LEVEL = { trance: 2.09, octave: 2.02, tight: 1.6, dusk: 1.82, driven: .34, hard: .257 };   // even within each style
// The lead's surroundings: [reverb s, reverb amount, echo steps, echo amount, feedback, how far a kick pushes it down, recovery s, level]
const SPACE = { futurepop: [2.8, .51, 3, .2, .45, .45, .07, 1.12], ebm: [1.8, .36, 3, .14, .35, .5, .07, 1.46], darkelectro: [3.4, .72, 3, .28, .45, .6, .1, .92], darksynth: [1.6, .62, 2, .22, .3, .35, .09, 1.24], industrial: [1.2, .4, 2, .15, .3, .5, .08, 1.21], noir: [3.4, .7, 3, .26, .45, .7, .12, .78] };
const DUCK = { futurepop: .3, ebm: .5, darksynth: .5, industrial: .65, noir: .8, darkelectro: .75 };   // how far a kick pushes the chords down
const MIX = {
  futurepop: { drums: 1.05, bass: .26, arp: .24, pad: .18, stab: .3, lead: .29, verb: .3, echo: .32 },
  ebm: { drums: .75, bass: .23, arp: .24, pad: .2, stab: .36, lead: .29, verb: .2, echo: .16 },
  darksynth: { drums: .85, bass: .22, arp: .24, pad: .2, stab: .3, lead: .29, verb: .32, echo: .26 },
  industrial: { drums: .5, bass: .14, arp: .24, pad: .2, stab: .36, lead: .29, verb: .22, echo: .2 },
  noir: { drums: .9, bass: .16, arp: .26, pad: .16, stab: .3, lead: .29, verb: .45, echo: .32 },
  darkelectro: { drums: .5, bass: .15, arp: .24, pad: .22, stab: .3, lead: .29, verb: .42, echo: .3 },
};
// Per instrument, by perceived loudness against the kick: snare 4 dB under it, bass and lead 5, arp, chords and stabs 9 to
// 11 (they step back further under a lead), metal 11, hats 14.
const TRIM = {
  futurepop: { snare: 1.42, hat: 2.1, open: 1.33, lead: .68, lead2: .55 },
  ebm: { snare: 1.25, hat: 2.7, open: 1.7, arp: 1.3, lead: .72, lead2: .55 },
  darksynth: { snare: 1.4, hat: 2.4, open: 1.5, lead: .68, lead2: .55 },
  industrial: { snare: 1.45, hat: 3.2, open: 2.2, metal: 2.9, arp: 1.2, lead: .68, lead2: .55 },
  noir: { snare: 1.2, hat: 1.8, open: 1.2, lead: .7, lead2: .5 },
  darkelectro: { snare: 1.45, hat: 3.4, open: 2.2, metal: 2.9, arp: 1.15, pad: .85, lead: .68, lead2: .55 },
};
const CYMBALS = { hat: .12, open: .27, metal: .13 };
const FILL_METAL = 1.75;   // a fill's metal hits carry the bar instead of colouring it: 2 dB under the snare, the pattern's are 11 (plate: 3 dB less in both)
const HIT_LV = {   // the computed hits all come equally loud
  futurepop: { ...CYMBALS, kick: 1.15, snare: .37 }, ebm: { ...CYMBALS, kick: 1.22, snare: .54 }, darkelectro: { ...CYMBALS, kick: 1.5, snare: .78, tom: .82 },
  darksynth: { ...CYMBALS, kick: 1.1, snare: .45, tom: .4 }, industrial: { ...CYMBALS, kick: 1.45, snare: .7 }, noir: { ...CYMBALS, kick: 1.15, snare: .32 },
};

// A parameter that moves in ramps which may be redirected at any time. cancelScheduledValues alone would drop the ramp
// that is running and jump back to its start, so the ramp is first ended where it stands, worked out from its own numbers.
export function redirectable(param, value, ramp, between) {
  let points = [[0, value]];
  param.setValueAtTime(value, 0);
  const at = t => {
    const k = points.findIndex(p => p[0] > t);
    if (k < 0) return points.at(-1)[1];
    const [[t0, a], [t1, b]] = [points[k - 1], points[k]];
    return between(a, b, (t - t0) / (t1 - t0));
  };
  return (from, to, goal) => {
    const v = at(from);
    param[ramp](v, from); param.cancelScheduledValues(from + 1e-4); param[ramp](goal, to);
    points = [...points.filter(p => p[0] < from), [from, v], [to, goal]];
  };
}

// Everything slow, each piece in a task of its own so that no animation waits for it: the drum hits and the graph's two
// reverbs, not connected to anything yet. The result is good for one graph: it owns its reverbs, and the noise goes on from r.
export async function prepare(ctx, song) {
  const r = mulberry32(song.seed + 99), rest = () => new Promise(go => setTimeout(go));
  const reverb = async (sec, low) => {
    const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate), cv = ctx.createConvolver();
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let y = 0;
      await rest();
      for (let i = 0; i < n; i++) { const x = 1 - i / n; y += low * (r() * 2 - 1 - y); d[i] = y * x * x * x; }
    }
    await rest();
    cv.buffer = b;
    await rest();
    return cv;
  };
  const hits = await kitHits(song, ctx), verb = await reverb(['darkelectro', 'noir'].includes(song.style) ? 3.4 : 2.2, .5);
  const hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), h = hiss.getChannelData(0);
  for (let i = 0; i < h.length; i++) h[i] = r() * 2 - 1;
  return { hits, verb, hiss, leadVerb: await reverb(SPACE[song.style][0], .75), r };
}

// The last argument is for measuring. solo: only this bus, past the limiter ('-bass': all but the bass, through it); dry: no reverb, no echo.
export function instruments(ctx, song, { hits, verb, hiss, leadVerb, r }, out, { solo, dry } = {}) {
  const { style, knob } = song, mix = MIX[style], step = 15 / song.bpm;
  const all = [], live = new Set();   // every shared node, every running source
  const gain = v => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const filt = (type, f, Q = .7, g = 0) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = Q; n.gain.value = g; return n; };
  const pan = p => { const n = ctx.createStereoPanner(); n.pan.value = p; return n; };
  const shaper = k => { const n = ctx.createWaveShaper(); n.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh(k * (i / 1024 - 1)) / Math.tanh(k)); n.oversample = '2x'; return n; };
  const delay = (sec, max = 2) => { const n = ctx.createDelay(max); n.delayTime.value = sec; return n; };
  // For every node that several sounds share: always two channels. When a mix flips between mono and stereo (a stereo echo
  // starting or dying away), Firefox restarts the limiter and filters behind it empty, which cuts a few ms of silence into everything.
  const share = n => { n.channelCount = 2; n.channelCountMode = 'explicit'; all.push(n); return n; };
  const chain = (...nodes) => nodes.reduce((a, b) => a.connect(b));
  const wet = v => share(gain(dry ? 0 : v));

  /* ---------- the way out ---------- */
  // No compressor over the whole mix: it turned the bass down on every snare. Levels are set so that the limiter, a safety net, hardly works.
  const top = share(gain(TOP[style])), farTone = share(filt('lowpass', 18000)), far = share(gain(1)), alone = solo && solo[0] !== '-';
  const limiter = share(ctx.createDynamicsCompressor());
  limiter.threshold.value = -1; limiter.ratio.value = 20; limiter.attack.value = .001; limiter.release.value = .05; limiter.knee.value = 4;
  chain(top, farTone, ...alone ? [] : [limiter], far, out);
  const farLevel = redirectable(far.gain, 1, 'linearRampToValueAtTime', (a, b, x) => a + (b - a) * x);
  const farCut = redirectable(farTone.frequency, 18000, 'exponentialRampToValueAtTime', (a, b, x) => a * (b / a) ** x);
  const away = (from, to, level, cut) => { from = Math.max(from, ctx.currentTime); to = Math.max(to, from + .01); farLevel(from, to, level); farCut(from, to, cut); };

  /* ---------- buses ---------- */
  const tone = share(filt('lowpass', 18000, .6)), duck = share(gain(1)), bassTone = share(filt('lowpass', 18000, .6)), bassDuck = share(gain(1)), pump = share(gain(1));
  chain(duck, tone, top); chain(bassDuck, bassTone, top); pump.connect(tone);
  chain(share(verb), share(filt('highpass', 220)), wet(mix.verb * knob.verb), top);
  // echoes go left and right in turn, each repeat darker
  const pingPong = (into, sec, dark, back, amount, to) => {
    const l = share(delay(sec)), q = share(delay(sec));
    into.connect(l); chain(l, q, share(filt('lowpass', dark)), share(gain(back)), l);
    for (const [d, x] of [[l, -.7], [q, .7]]) chain(d, share(pan(x)), wet(amount), to);
  };
  const echo = share(gain(1));
  pingPong(echo.connect(share(filt('highpass', 300))), knob.echo * step, 3500, .42, mix.echo, duck);
  const bus = (name, to, v, toVerb = 0, toEcho = 0) => {
    const heard = !solo || solo === name || (solo[0] === '-' && solo !== '-' + name), n = share(gain(heard ? v : 0));
    n.connect(to);
    if (toVerb) chain(n, share(gain(toVerb)), verb);
    if (toEcho) chain(n, share(gain(toEcho)), echo);
    return n;
  };
  const drums = bus('drums', top, mix.drums), fx = bus('fx', top, .3, .4);
  const bass = share(gain(1)), bassDrive = { futurepop: .8 + knob.drive, darksynth: 1 + 1.5 * knob.drive, noir: .6 + .5 * knob.drive }[style] ?? 1.8 + 2.5 * knob.drive;
  chain(bass, share(shaper(bassDrive)), bus('bass', bassDuck, mix.bass));
  const arp = bus('arp', tone, mix.arp, .25, .5), stab = bus('stab', tone, mix.stab, .5);   // figures are not ducked: a kick on top of one note made it drop out
  const pad = bus('pad', duck, mix.pad, .5);
  // the choir's mouth: saws through vowel resonances ("ah" to "oh")
  const mouth = share(gain(1));
  for (const [f, q, g] of [[620, 6, 1.6], [1080, 8, 1], [2650, 9, .5], [3400, 9, .25]]) chain(mouth, share(filt('bandpass', f, q)), share(gain(g * 1.6)), pad);
  chain(mouth, share(filt('lowpass', 350)), share(gain(.35)), pad);
  // the lead has a space of its own, and all of it pumps with the kick
  const [, revV, echoSteps, echoV, back, low, rise, leadV] = SPACE[style], lead = bus('lead', pump, mix.lead);
  chain(lead, share(delay(.025, .1)), share(leadVerb), share(filt('highpass', 350)), share(filt('lowpass', 7000)), wet(revV), pump);
  pingPong(lead.connect(share(filt('highpass', 400))), echoSteps * step, 4500, back, echoV, pump);

  /* ---------- single sounds ---------- */
  const keep = n => { live.add(n); n.onended = () => { live.delete(n); n.disconnect(); }; return n; };
  const osc = (type, f, t, end) => { const o = keep(ctx.createOscillator()); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(end); return o; };
  const noise = (t, len, to) => { const s = keep(ctx.createBufferSource()); s.buffer = hiss; s.loop = true; s.connect(to); s.start(t, r() * 1.5); s.stop(t + len); };
  const fade = (t, v, a, d, to) => { const g = gain(0), p = g.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(v, t + a); p.exponentialRampToValueAtTime(.0001, t + a + d); g.connect(to); return g; };
  const over = [];   // [end, gain] of every sound, unplugged (from its sends too) once finished so that its nodes stop costing
  const unplug = (end, g) => over.push([end + .1, g]);

  function note(t, m, len, P, to, v) {
    const f = hz(m), [a, d, s, rel] = P.amp, hold = Math.max(len, a + .01), ring = P.ring ?? 0, g = gain(0), p = g.gain;
    const end = t + hold + rel * 2.2 + ring;   // the release's time constant is rel / 4: at 2.2 rel it is 76 dB down, so stopping there makes no click
    p.setValueAtTime(0, t); p.linearRampToValueAtTime(v, t + a); p.setTargetAtTime(v * s, t + a, d / 3); p.setTargetAtTime(0, t + hold + ring, rel / 4);
    g.connect(P.formant ? mouth : to);
    let into = g;
    if (P.lp) {
      const [f0, f1, f2, fa, fd, Q] = P.lp, n = filt('lowpass', f0 * knob.bright, Q), q = n.frequency;
      const u = x => Math.min(17000, Math.max(x * knob.bright, f * 2));   // never closes below a note's second harmonic, so high notes ring as long as low ones
      q.setValueAtTime(u(f0), t); q.linearRampToValueAtTime(u(f1), t + fa); q.setTargetAtTime(u(f2), t + fa, fd / 3);
      n.connect(g); into = n;
    }
    let vib;
    if (P.vib && len > .22) { vib = gain(0); vib.gain.setValueAtTime(0, t + .15); vib.gain.linearRampToValueAtTime(P.vib, t + .45); osc('sine', 5.3, t, end).connect(vib); }
    for (const [type, ratio, cents, lv, x] of P.osc) {
      const o = osc(type, f * ratio, t, end), off = cents * knob.detune, og = gain(lv);
      o.detune.setValueAtTime(off + (P.scoop ?? 0), t);
      if (P.scoop) o.detune.linearRampToValueAtTime(off, t + .06);
      if (vib) vib.connect(o.detune);
      if (P.fm && type === 'sine') {
        const [fr, ix, fd] = P.fm, mg = gain(0);
        mg.gain.setValueAtTime(f * fr * ix * .5, t); mg.gain.setTargetAtTime(f * fr * ix * .04, t, fd / 2);
        osc('sine', f * fr, t, end).connect(mg).connect(o.frequency);
      }
      o.connect(og);
      (x ? og.connect(pan(x)) : og).connect(into);
    }
    unplug(end, g);
  }
  const chord = (t, len, notes, name, to, v) => { for (const m of notes) note(t, m, len, PATCH[name], to, v * (LEVEL[name] ?? 1)); };

  const voices = {};
  const sing = (t, v, len, m, layer = '') => {   // the octave under or over the last chorus is a second voice
    if (!voices[layer]) {
      const g = share(gain(LEAD_LEVEL[song.lead] * leadV));
      g.connect(lead);
      voices[layer] = voice(ctx, { gain, filt, shaper, pan, share, keep, r }, knob, song.lead, g, Math.max(ctx.currentTime, t - .03));
    }
    voices[layer](t, v, len, m);
  };

  const strike = (kind, t, v, rate = 1, dull = 0) => {
    const s = keep(ctx.createBufferSource()), g = gain(v * HIT_LV[style][kind]);
    s.buffer = hits[kind]; s.playbackRate.value = rate;
    chain(s, ...dull ? [filt('lowpass', dull)] : [], g, drums);
    s.start(t); unplug(t + s.buffer.duration / rate, g);
    return g;
  };
  const push = t => {   // a loud kick makes room for itself
    pump.gain.setTargetAtTime(low, t, .003); pump.gain.setTargetAtTime(1, t + .02, rise);
    for (const [{ gain: p }, lo, sec] of [[duck, DUCK[style], .22], [bassDuck, .65, .12]]) { p.cancelScheduledValues(t); p.setValueAtTime(1, t); p.linearRampToValueAtTime(lo, t + .008); p.linearRampToValueAtTime(1, t + sec); }
  };

  const PLAY = {
    kick(t, v) { strike('kick', t, v); if (v > .9) push(t); },
    snare(t, v) {
      const g = strike('snare', t, v, 1, v < .5 ? 3500 : 0);   // quiet hits are duller, as on a real drum
      if (song.kit.snare === 'snap') { chain(g, gain(.4), verb); chain(g, gain(.25), echo); }
    },
    hat(t, v) { strike('hat', t, v); },
    open(t, v) { strike('open', t, v); },
    metal(t, v) { chain(strike('metal', t, v * (v > .75 * trim.metal ? FILL_METAL : 1) * (song.kit.metal === 'plate' ? .7 : 1)), gain(.2), verb); },   // patterns stay at .7 and under, fills start at .8
    tom(t, v, len, m) { strike('tom', t, v, hz(m - 12) / 130); },
    crash(t, v) { const f = filt('highpass', 4500), g = fade(t, v * .5, .002, 1.6, fx); noise(t, 1.8, f); f.connect(g); unplug(t + 1.8, g); },
    impact(t, v, len, m) { const o = osc('sine', hz(m) * 2, t, t + 1), g = fade(t, 1, .002, .9, fx); o.frequency.exponentialRampToValueAtTime(hz(m) / 2, t + .5); o.connect(g); unplug(t + 1, g); },
    riser(t, v, len) {
      const b = filt('bandpass', 400, 1.5), g = gain(0);
      b.frequency.setValueAtTime(400, t); b.frequency.exponentialRampToValueAtTime(7000, t + len);
      g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(.7, t + len - .02); g.gain.linearRampToValueAtTime(0, t + len);
      noise(t, len, b); chain(b, g, fx); unplug(t + len, g);
    },
    bass(t, v, len, m) { note(t, m, len, BASS[style], bass, v * .7); },
    arp(t, v, len, m) { chord(t, len, [m], song.patch.arp, arp, v); },
    stab(t, v, len, ms) { chord(t, len, ms, 'stab', stab, v * .45); },
    pad(t, v, len, ms) { chord(t, len, ms, song.patch.bed, pad, v * .5); },
    choir(t, v, len, ms) { chord(t, len, ms, 'choir', pad, v * .5); },
    lead(t, v, len, m) { sing(t, v, len, m); },
    lead2(t, v, len, m) { sing(t, v, len, m, '2'); },
    soft(t, v, len, m) { sing(t, v, len, m); },
  };
  // a driven or busy bass is a louder bass: level it out
  const busy = song.bass.flat().filter(Boolean).length / 2, usual = { futurepop: 10, ebm: 14, darksynth: 10, industrial: 10, noir: 3, darkelectro: 10 }[style];
  const trim = { ...TRIM[style], bass: (1.12 - .3 * knob.drive) * Math.sqrt(usual / busy) };
  const late = s => s % 2 === 1 ? 2 * song.swing - 1 : 0;   // swing: how much later a step comes, in 16ths

  let closed = false;
  return {
    play(e, time) {   // time: where the step would be without swing
      if (closed) return;
      for (let i = over.length; i--;) if (over[i][0] < ctx.currentTime) { over[i][1].disconnect(); over.splice(i, 1); }
      // the end swings too, or a tied note would let go after the next one has started
      PLAY[e.i](time + late(e.s) * step, e.v * (trim[e.i] ?? 1), (e.len + late(e.s + e.len) - late(e.s)) * step, e.n);
    },
    cut(time, { X, b, prev, next }) {   // the section filter, bar by bar; it glides across a border over the bars on both sides
      const end = (Y, k) => Array.isArray(Y.cut) ? Y.cut[k] : Y.cut, f = c => 200 * 2 ** (c * 6.5);
      const at = k => k === 0 && prev ? (end(prev, 1) + end(X, 0)) / 2 : k === X.bars ? (end(X, 1) + end(next, 0)) / 2 : end(X, 0) + (end(X, 1) - end(X, 0)) * k / X.bars;
      for (const { frequency: q } of [tone, bassTone]) { q.setValueAtTime(f(at(b)), time); q.exponentialRampToValueAtTime(f(at(b + 1)), time + 16 * step - .002); }
    },
    leave(from, to) { away(from, to, 0, 300); },   // walks off: quieter and duller
    stay(at) { away(at, at + .3, 1, 18000); },     // and comes back
    close() { closed = true; for (const n of live) { n.stop(); n.disconnect(); } for (const n of all) n.disconnect(); },
  };
}
