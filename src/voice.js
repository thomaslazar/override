// The lead: one voice that is built once and then played. Its oscillators never stop, so no two notes start alike, and a
// note that follows another directly leans in instead of starting over. Only setTargetAtTime chains, because Firefox has
// no cancelAndHoldAtTime.

// oscs: [pitch ratio, cents, level, pan]; lp: the filter's course in Hz (from, rise s, peak, hold, fall tau s), never below
// floor times the pitch, one filter per Q; amp: attack s, held level, fall tau s, release tau s; eq: [type, Hz, Q, dB]
export const RECIPES = {
  // wide and bright, opens on every note
  trance: { oscs: [[1, -34, .75, -1], [1, -20, .75, .7], [1, -6, .75, -.4], [1, 0, .55, 0], [1, 6, .75, .4], [1, 20, .75, -.7], [1, 34, .75, 1], [2, -15, .3, -.5], [2, 0, .3, 0], [2, 15, .3, .5]],
    lp: { peak: 9000, hold: 3800, tc: .12, floor: 6, q: [1] }, amp: { a: .006, hold: .7, tc: .1, rel: .06 }, drive: 1.5, input: .3, eq: [['peaking', 2500, 1, -3], ['highshelf', 7000, 1, 3]], vib: 7, glide: 0 },
  // the same with the octave above as an equal partner
  octave: { base: 'trance', oscs: [[1, -26, .7, -.8], [1, -9, .7, .4], [1, 0, .6, 0], [1, 9, .7, -.4], [1, 26, .7, .8], [2, -17, .5, .9], [2, 0, .45, 0], [2, 17, .5, -.9]], lp: { peak: 10500, hold: 4600, tc: .15, floor: 6, q: [1] } },
  // closer together, with a quick bite
  tight: { base: 'trance', oscs: [[1, -13, .75, -.7], [1, -5, .75, .4], [1, 0, .8, 0], [1, 5, .75, -.4], [1, 13, .75, .7]], lp: { peak: 8500, hold: 2800, tc: .08, floor: 4, q: [2.2] }, amp: { a: .004, hold: .6, tc: .09, rel: .045 }, drive: 2.2 },
  // wide but dark, with the octave below, slower to open
  dusk: { base: 'trance', oscs: [[1, -28, .7, -.9], [1, -11, .7, .5], [1, 0, .6, 0], [1, 11, .7, -.5], [1, 28, .7, .9], [.5, -5, .4, -.2], [.5, 5, .4, .2]], lp: { from: 900, rise: .05, peak: 6000, hold: 2600, tc: .3, floor: 3, q: [1.2] }, amp: { a: .014, hold: .8, tc: .2, rel: .1 }, vib: 9 },
  // narrow, driven after the filter, so the bite follows the note
  driven: { oscs: [[1, -12, 1, 0], [1, 0, 1, 0], [1, 12, 1, 0], [.5, 0, .5, 0]], lp: { from: 600, rise: .04, peak: 5000, hold: 2200, tc: .25, floor: 2, q: [.7, 2.5] }, amp: { a: .01, hold: .85, tc: .15, rel: .05 },
    drive: 4, input: .4, eq: [['highpass', 150, .7, 0], ['peaking', 1800, .8, 4], ['lowpass', 9000, .7, 0]], vib: 12, glide: .03 },
  // the same, pushed further
  hard: { base: 'driven', oscs: [[1, -9, 1, 0], [1, 0, 1, 0], [1, 9, 1, 0], [2, 4, .35, 0], [.5, 0, .5, 0]], lp: { from: 700, rise: .02, peak: 6500, hold: 2600, tc: .16, floor: 2, q: [.7, 3.5] }, drive: 6 },
};

// The second argument: the node makers of instruments.js. Returns play(time, level, seconds, midi note); notes must come in order.
export function voice(ctx, { gain, filt, shaper, pan, share, keep, r }, { bright, detune }, name, to, t0) {
  let R = RECIPES[name];
  if (R.base) R = { ...RECIPES[R.base], ...R };
  const pitch = keep(ctx.createConstantSource()), sum = share(gain(R.input / Math.sqrt(R.oscs.reduce((a, o) => a + o[2] ** 2, 0)))), wide = Math.max(.7, Math.min(1.1, detune));
  pitch.offset.value = 0; pitch.start(t0);
  for (const [ratio, cents, lv, x] of R.oscs) {
    const o = keep(ctx.createOscillator()), g = gain(lv);
    o.type = 'sawtooth'; o.frequency.value = 440 * ratio; o.detune.value = cents * wide;
    pitch.connect(o.detune); o.connect(g);
    (x ? g.connect(pan(x)) : g).connect(sum);
    o.start(t0 + r() * .02);
  }
  const lfo = keep(ctx.createOscillator()), depth = gain(0);
  lfo.frequency.value = 5.4; lfo.connect(depth).connect(pitch.offset); lfo.start(t0);
  const hp = share(filt('highpass', 200, .7)), lps = R.lp.q.map(q => share(filt('lowpass', 1000, q))), amp = share(gain(0));
  [sum, hp, ...lps, amp, share(shaper(R.drive)), ...R.eq.map(e => share(filt(...e))), to].reduce((a, b) => a.connect(b));

  let end = -1;
  return (t, v, len, m) => {
    const f = 440 * 2 ** ((m - 69) / 12), tied = t - end < .012, A = R.amp, L = R.lp, p = amp.gain;
    const top = x => Math.min(16000, Math.max(x * bright, f * L.floor)), peak = top(L.peak * (.8 + .4 * v)), hold = top(L.hold), reach = tied ? hold + (peak - hold) * .7 : peak;
    if (tied && R.glide) pitch.offset.setTargetAtTime((m - 69) * 100, t, R.glide / 3); else pitch.offset.setValueAtTime((m - 69) * 100, t);
    hp.frequency.setTargetAtTime(Math.max(200, f * .9), t, .003);
    for (const { frequency: q } of lps) {
      let at = t;
      if (L.from && !tied) { q.setTargetAtTime(Math.max(L.from, f), t, .002); at += .006; }
      q.setTargetAtTime(reach, at, L.rise ? L.rise / 3 : .002);
      q.setTargetAtTime(hold, at + (L.rise ?? .006), L.tc);
    }
    let at = t;
    if (tied) { p.setTargetAtTime(v * .6, t, .003); at += .01; }
    p.setTargetAtTime(v, at, A.a / 3);
    p.setTargetAtTime(v * A.hold, at + A.a, A.tc);
    p.setTargetAtTime(0, t + Math.max(len, at - t + A.a + .005), A.rel);
    depth.gain.setTargetAtTime(0, t, .01);
    if (len >= .4) { lfo.frequency.setValueAtTime(5 + r(), t); depth.gain.setTargetAtTime(R.vib, t + .25, .08); }
    end = t + len;
  };
}
