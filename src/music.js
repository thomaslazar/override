// Generated music: one cyberpunk track per block of five levels (breather to spike), seeded from the track number.
// Pure: no DOM, no audio. songFor(track) returns the notes, the arrangement and the mix; src/audio.js plays them.
import { rngFor } from './core.js';

// ponytail: the guitar is on the backburner (owner, 2026-11-22: it drowned everything out). Riffs are still generated
// (so no other draw moves) but no section plays them; set true to bring it back.
export const GUITAR = false;
export const STEPS = 16;   // 16ths per bar
export const STYLES = ['darksynth', 'industrial', 'noir'];
export const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], harmonic: [0, 2, 3, 5, 7, 8, 11] };

// k hits spread evenly over n steps (Bjorklund by the floor formula), rotated by rot
export const euclid = (k, n, rot = 0) => Array.from({ length: n }, (_, i) => ((i + rot) * k) % n < k);
const midi = (root, scale, deg) => root + 12 * Math.floor(deg / 7) + scale[((deg % 7) + 7) % 7];
const pick = (r, a) => a[Math.floor(r() * a.length)];
const steps = f => Array.from({ length: STEPS }, (_, i) => f(i));

// Per style: tempo range, scales, chord roots per bar as scale degrees (0 the tonic; the tonic at most twice in four bars),
// drum feels.
const STYLE = {
  darksynth: { bpm: [104, 126], scales: ['minor', 'minor', 'harmonic', 'phrygian'], feels: ['straight', 'straight', 'half'],
    progs: [[0, 5, 3, 4], [0, 5, 6, 4], [0, 3, 6, 5], [0, 6, 5, 6], [5, 6, 0, 4]], },
  industrial: { bpm: [112, 138], scales: ['phrygian', 'phrygian', 'minor', 'harmonic'], feels: ['straight', 'broken'],
    progs: [[0, 1, 0, 6], [0, 3, 1, 6], [0, 6, 1, 5], [0, 1, 3, 2]], },
  noir: { bpm: [100, 116], scales: ['dorian', 'minor', 'harmonic', 'dorian'], feels: ['half'],   // half time near the others' tempo: slow, same grid
    progs: [[0, 5, 2, 6], [0, 3, 5, 4], [0, 2, 3, 4], [5, 3, 0, 6], [0, 6, 3, 4]], },
};

// Forms: each style's sections in order. on: the layers; cut: the filter (0 closed .. 1 open, [a, b] sweeps over the
// section); bass: 'thin' (beats 1 and 3), 'full', or 'build' (thin, full in the last two bars); lead: the lead bar, or
// 'ab' (bars 0 and 1, two bars each); gtr: the guitar riff, or [first half, second half]. One foreground at a time:
// the lead states its theme in the third section and comes back at the peak. A guitar track has its guitar in every
// section with drums, in place of the pad (it is part of the song or not, never a sudden entry); the pad keeps the
// intro and the break.
const D5 = 'kick snare hat bass pad';
const INTRO = { name: 'intro', bars: 2, on: 'hat pad sub', cut: [.1, .5] };
const BREAK = { name: 'break', bars: 4, on: 'hat pad sub lead', cut: [.3, .6], lead: 1 };
const BUILD = { name: 'build', bars: 4, on: 'kick hat open bass pad', cut: [.4, .95], bass: 'build' };
const FORM = {
  darksynth: [
    { name: 'groove', bars: [4, 8], on: D5, cut: .5, bass: 'thin' },
    { name: 'theme', bars: 8, on: D5 + ' lead', cut: .65, bass: 'thin', lead: 'ab' },
    { name: 'drive', bars: 8, on: D5 + ' open lead', cut: .85, bass: 'full', lead: 'ab' },
    BREAK, BUILD,
    { name: 'peak', bars: 8, on: D5 + ' open lead', cut: 1, bass: 'full', lead: 2 }],
  industrial: [
    { name: 'groove', bars: [4, 8], on: D5, cut: .5, bass: 'thin' },
    { name: 'theme', bars: 8, on: D5 + ' lead', cut: .65, bass: 'thin', lead: 'ab' },
    { name: 'drive', bars: 8, on: D5 + ' metal lead', cut: .85, bass: 'full', lead: 'ab', gtr: [0, 1] },
    BREAK, BUILD,
    { name: 'peak', bars: 8, on: D5 + ' open metal lead', cut: 1, bass: 'full', lead: 2 }],
  noir: [
    { name: 'groove', bars: [4, 8], on: D5 + ' sub', cut: .5, bass: 'thin' },
    { name: 'theme', bars: 8, on: D5 + ' sub lead', cut: .65, bass: 'thin', lead: 'ab' },
    BREAK, { ...BUILD, on: BUILD.on + ' sub' },
    { name: 'peak', bars: 8, on: D5 + ' sub open lead', cut: .85, bass: 'full', lead: 2 }],
};
const LAYERS = ['kick', 'snare', 'hat', 'open', 'metal', 'bass', 'lead', 'guitar', 'pad', 'sub'];

// Main style: odd levels draw freely, even levels avoid both neighbours (as goalColours), so no two neighbours share one.
// the track a level plays: levels 1 to 5 track 1, 6 to 10 track 2, so the song keeps looping across a block
export const BLOCK = 5, trackOf = level => Math.ceil(level / BLOCK);

export function styleFor(level){
  const draw = l => pick(rngFor(l, 59, 0), STYLES);
  if (level % 2) return draw(level);
  const left = STYLES.filter(s => s !== draw(level - 1) && s !== draw(level + 1));
  return pick(rngFor(level, 59, 0), left);
}

export function songFor(level){
  const r = rngFor(level, 59, 1), style = styleFor(level), S = STYLE[style];
  // every part from the track's style (blends, parts from other styles, sounded wrong and were dropped)
  const parts = { drums: style, bass: style, lead: style, pad: style };
  const guitar = style === 'industrial' || (style === 'darksynth' && r() < .3);   // Carpenter Brut lets a guitar in now and then
  const metal = style === 'industrial';   // only where the guitar plays

  const bpm = S.bpm[0] + Math.floor(r() * (S.bpm[1] - S.bpm[0] + 1));
  const scaleName = pick(r, S.scales), scale = SCALES[scaleName];
  const root = (parts.bass === 'noir' ? 28 : 31) + Math.floor(r() * 12);   // noir's sub sits lower
  // harmony from the pad's style; 8 bars answer the first four with a new turn at the end
  let prog = pick(r, STYLE[parts.pad].progs);
  if (r() < .5) prog = [...prog, ...prog.slice(0, 2), ...pick(r, [[3, 4], [5, 6], [6, 4], [1, 0]])];
  const chords = prog.map(d => [0, 2, 4, 6, 7].map(k => midi(root, scale, d + k)));   // root, third, fifth, seventh, octave

  // drums by the drums part's style and feel
  const D = parts.drums, feel = style === 'noir' ? 'half' : pick(r, STYLE[D].feels);   // noir is always half time
  let kick, snare;
  if (feel === 'half') { kick = steps(i => i === 0 ? 1 : i === 10 && r() < .7 ? .8 : 0); snare = steps(i => i === 8 ? 1 : 0) }
  else if (feel === 'broken') { kick = euclid(5, STEPS, pick(r, [0, 3, 6])).map((on, i) => i === 0 || on ? (i % 4 ? .75 : 1) : 0);
    const ghost = pick(r, [7, 14, 15]); snare = steps(i => i === 4 || i === 12 ? 1 : i === ghost ? .35 : 0) }
  else if (D === 'industrial') { kick = steps(i => [0, 3, 8, 11].includes(i) ? 1 : 0); snare = steps(i => i === 4 || i === 12 ? 1 : 0) }   // mechanical stomp
  else if (r() < .5) { kick = steps(i => i % 4 ? 0 : 1); snare = steps(i => i === 4 || i === 12 ? 1 : 0) }   // four on the floor
  else { kick = steps(i => [0, 6, 8, 10].includes(i) ? 1 : 0); snare = steps(i => i === 4 || i === 12 ? 1 : 0) }   // rock beat
  const dense = D === 'noir' ? 5 : D === 'industrial' ? 16 : pick(r, [8, 12, 16]);
  const hat = euclid(dense, STEPS, D === 'noir' ? 2 : 0).map((on, i) => on ? (i % 4 === 2 ? 1 : .5) : 0);
  const open = steps(i => i % 8 === 6 && (D !== 'noir' || i === 14) ? 1 : 0);
  const mhit = metal ? euclid(2 + Math.floor(r() * 3), STEPS, 1 + Math.floor(r() * 5)) : [];
  const metalPat = steps(i => mhit[i] && i % 4 ? .8 : 0);

  // bass: semitones above the bar's chord root, null a rest. Two bars: bass is the first, bass2 its answer (the same
  // first half, a new end). The player thins it by section.
  const B = parts.bass, late = pick(r, [8, 10]), lateNote = pick(r, [7, 12, 0]);
  const industrial = () => {   // a groove of its own per track: beat 1, a few more hits on the 8ths, a 16th lead-in on some, a turn at the end
    const e = euclid(3 + Math.floor(r() * 3), 8, Math.floor(r() * 8)), pickup = r() < .5;
    const hit = steps(i => i === 0 || (i % 2 === 0 && e[i / 2]) || (pickup && i === 15));
    const end = hit.lastIndexOf(true), tail = pick(r, [7, 12, 0]);
    return steps(i => !hit[i] ? null : i === end ? tail : i % 8 ? pick(r, [0, 0, 12]) : 0);
  };
  const bass = B === 'industrial' ? industrial()
    : B === 'noir' ? steps(i => i === 0 ? 0 : i === late ? lateNote : null)   // long sub notes
    : [() => steps(i => i % 4 === 2 ? (i === 14 ? 12 : 0) : null),   // offbeat 8ths
      () => steps(i => i % 2 ? null : i % 8 === 6 ? 12 : 0),   // driving 8ths with an octave kick-back
      () => steps(i => i % 4 === 1 ? null : i % 4 === 3 && i > 8 ? 12 : 0),   // gallop
      () => steps(i => i === 0 || i === 8 ? 0 : i === 14 ? 12 : null),   // held notes with a pickup
      () => steps(i => i % 4 === 0 ? 0 : i % 4 === 2 ? 12 : pick(r, [0, 0, 7]))][Math.floor(r() * 5)]();   // rolling 16ths (drive and climax; 8ths elsewhere)
  const bass2 = B === 'noir' ? bass : B === 'industrial' ? steps(i => i < 8 ? bass[i] : i === 12 ? 12 : i === 14 ? 7 : null)
    : steps(i => bass[i] !== null && i >= 12 ? (i === 12 ? 12 : i === 14 ? 7 : bass[i]) : bass[i]);

  // guitar: riff variations, each step null or { k: 'chord', n } with n semitones above the bar's chord root:
  // sustained power chords, each ringing until the next, a wall under the synths rather than a riff (a code string's
  // attack is its weakest part). Hits come from the bass's notes (its 8ths when it is busy, the 8th grid when it only
  // holds long notes), so the two lock together.
  const gn = scaleName === 'phrygian' || parts.drums === 'industrial' ? [1, 12, 7, 3] : [12, 7, 10, 5];   // the flat second is metal's
  const gtr = [], ch = (n = 0) => ({ k: 'chord', n });
  if (guitar) {
    const bn = steps(i => bass[i] !== null), k = bn.filter(Boolean).length;
    const cand = k < 4 ? steps(i => i % 2 === 0) : k > 8 ? steps(i => (bn[i] && i % 2 === 0) || i % 8 === 0) : steps(i => bn[i] || i % 8 === 0);   // beats 1 and 3 always
    const two = pick(r, [[0], [0, 8], [0, 10]]).filter(i => cand[i]), turn = pick(r, [5, 7, gn[0]]);
    gtr.push(steps(i => two.includes(i) ? ch() : null));   // main: one or two chords a bar
    gtr.push(steps(i => i === 0 ? ch() : i === 8 ? ch(turn) : null));   // answer: a second chord on beat 3, moved
  } else gtr.push(steps(() => null));

  // lead: three bars of { d, len } (null between onsets). d is a scale degree above the bar's chord root (leadMidi),
  // so a chord tone stays one whatever the chord; len is in steps. The rhythm sits on the bass's 8ths, so the two fit.
  const Ls = parts.lead, ev = steps(i => i).filter(i => i % 2 === 0 && bass[i] !== null && bass[i ^ 8] !== null);   // 8ths the bass hits in both halves
  const grid = ev.length >= 4 && ev.includes(0) ? ev : [0, 2, 4, 6, 8, 10, 12, 14];   // a sparse or uneven bass (noir, a riff): the 8th grid
  const keep = { darksynth: .55, industrial: .45, noir: .4 }[Ls], m = Ls !== 'noir' && [2, 4, 6].every(i => grid.includes(i)) ? pick(r, [4, 8]) : 8;   // density; motif of 1 or 2 beats (1 only on a full grid)
  const CT = [0, 2, 4, 7], clamp = d => Math.max(-3, Math.min(9, d));
  const near = (p, k = 2) => CT.filter(c => c !== p).sort((a, b) => Math.abs(a - p) - Math.abs(b - p)).slice(0, k);   // the chord tones closest to p
  const tone = (i, p) => i % 4 === 0 ? pick(r, near(p)) : clamp(p + pick(r, [-2, -1, 1, 2]));   // a near chord tone on the beat (no wild leaps), steps between
  const draw = len => { const on = grid.filter(i => i < len && (i === 0 || r() < keep)); return on.length > 1 ? on : grid.filter(i => i < len).slice(0, 2) };   // at least two notes, or one held when the grid is bare   // one held note when the grid is bare
  let p = pick(r, [0, 2, 4]);
  const motif = draw(m).map(i => ({ i, d: (p = tone(i, p)) }));
  // a half bar (8 steps): the motif, or the 1-beat motif twice, the repeat moved whole to start on another chord tone
  const shift = pick(r, near(motif[0].d, 1)) - motif[0].d;   // the repeat starts on the nearest other chord tone
  const H = m === 8 ? motif : [...motif, ...motif.map(x => ({ i: x.i + 4, d: x.i ? clamp(x.d + shift) : x.d + shift }))];
  // the answer: a new rhythm over the same half bar, its contour mirrored, beats snapped to chord tones, resolving home
  let aOn = draw(8); if (String(aOn) === String(H.map(x => x.i))) aOn = aOn.length > 1 ? aOn.slice(0, -1) : [0, 4];   // same rhythm drawn: drop the last note, the one before holds
  const snap = d => CT.reduce((a, c) => Math.abs(c - d) < Math.abs(a - d) ? c : a);
  const A = []; aOn.forEach((i, j) => { const h = H[Math.min(j, H.length - 1)].d, d = clamp(2 * H[0].d - h);   // the last note resolves to a low chord tone near the one before
    A.push({ i, d: j === aOn.length - 1 ? pick(r, [...near(A[j - 1]?.d ?? H[0].d).filter(c => c <= 4), 0].slice(0, 2)) : i % 4 ? d : snap(d) }) });
  // the climax fills the motif's gaps on the grid (or adds a pickup when there are none) and lifts it all a third
  const fill = h => { const add = grid.filter(i => i < 8 && !h.some(x => x.i === i)).map(i => { const q = [...h].reverse().find(x => x.i < i) ?? h[0]; return { i, d: i % 4 ? clamp(q.d + 1) : snap(q.d) } });
    return add.length ? [...h, ...add].sort((a, b) => a.i - b.i) : [...h, { i: 7, d: clamp(h[h.length - 1].d + 1) }] };
  const up = h => h.map(x => ({ i: x.i, d: x.d + 2 }));
  // a bar from two halves; breath: which halves end on a short note (a rest after); one pushed beat now and then
  const bar = (a, b, breath) => {
    const on = [...a.map(x => ({ ...x })), ...b.map(x => ({ ...x, i: x.i + 8, half: 1 }))], push = r() < (Ls === 'darksynth' ? .5 : .3);
    if (push) { const t = pick(r, on.filter(x => x.i % 4 === 0 && x.i && !on.some(y => y.i === x.i - 1))); if (t) t.i-- }
    const out = steps(() => null);
    on.forEach((x, j) => { const gap = (on[j + 1]?.i ?? STEPS) - x.i, last = !on[j + 1] || on[j + 1].half !== x.half;
      out[x.i] = { d: x.d, len: last && breath[x.half ? 1 : 0] ? Math.min(gap, 2) : gap } });
    return out;
  };
  const lead = [bar(H, H, [1, 1]), bar(H, A, [1, 0]), bar(up(fill(H)), up(A), [0, 0])];   // call, answer, climax

  // arrangement: the intro and the style's form; half the darksynth and industrial tracks take their break before the
  // middle (drive) instead of after it
  const form = [INTRO, ...FORM[style]], introKick = r() < .5;
  if (style !== 'noir' && r() < .5) { const i = form.findIndex(x => x.name === 'drive'); [form[i], form[i + 1]] = [form[i + 1], form[i]] }
  const sections = form.map(f => {
    let on = f.on.split(' ');
    if (f === INTRO && introKick) on.push('kick');
    else if (GUITAR && guitar && on.includes('kick')) on = [...on.filter(x => x !== 'pad'), 'guitar'];   // the guitar is the bed
    const s = { name: f.name, bars: Array.isArray(f.bars) ? pick(r, f.bars) : f.bars, layers: Object.fromEntries(LAYERS.map(x => [x, +on.includes(x)])), cut: f.cut };
    for (const k of ['bass', 'lead']) if (f[k] !== undefined) s[k] = f[k];
    if (s.layers.guitar) s.gtr = f.gtr ?? 0;
    if (f === INTRO && introKick) s.enter = { kick: 1 };   // a layer starts at this bar of the section: the intro's first bar has no kick
    return s;
  });

  const mix = {
    bassWave: B === 'noir' ? 'triangle' : 'sawtooth', bassCut: B === 'noir' ? .15 : .3 + .25 * r(), res: 2 + Math.floor(r() * 5),
    leadWave: Ls === 'noir' ? pick(r, ['triangle', 'sawtooth']) : Ls === 'industrial' ? 'triangle' : 'sawtooth',
    padWave: 'sawtooth', padCut: parts.pad === 'noir' ? .2 : .4, subWave: 'sine',
    drive: guitar ? .7 + .3 * r() : 0, gate: D === 'darksynth' ? 1 : 0, metal: metal ? .6 : 0,
    reverb: parts.pad === 'noir' ? .45 : D === 'industrial' ? .15 : .28, delay: Ls === 'noir' ? .4 : .25, delaySteps: pick(r, [3, 3, 6]),
  };
  // per-track instrument colour, from its own stream so no musical draw moves; rounded to keep them readable
  const q = rngFor(level, 59, 3), U = (a, b, k = 100) => Math.round((a + (b - a) * q()) * k) / k, I = (a, b) => a + Math.floor(q() * (b - a + 1));
  Object.assign(mix, {
    gtrGain: U(.4, 1), gtrTone: I(3500, 6000), gtrMid: [I(500, 1200), U(2, 6, 10)], gtrVerb: U(.2, .6), gtrDelay: U(0, .35),
    gtrChorus: q() < .4 ? U(.002, .005, 1e4) : 0,
    bassCut: B === 'noir' ? U(.1, .22) : U(.28, .6), bassDrive: B === 'industrial' ? U(.5, .8) : U(0, .4), bassEnv: B === 'noir' ? 1 : U(1.5, 2.5, 10),
    leadVoices: Ls === 'darksynth' ? I(2, 4) : I(1, 2), detune: Ls === 'darksynth' ? I(8, 24) : I(3, 9), leadCut: Ls === 'noir' ? I(1000, 1800) : I(2200, 6500),   // noir's lead is muted: dark and soft
    leadEnv: Ls === 'noir' ? U(0, .3) : U(0, 1), leadGlide: q() < .3 ? U(.015, .06, 1e3) : 0,
    padWave: pick(q, ['sawtooth', 'sawtooth', 'triangle', 'sine']), padCut: parts.pad === 'noir' ? U(.12, .3) : U(.3, .5), padVoices: I(2, 3),
    kickPitch: U(.85, 1.15), kickDecay: U(.8, 1.25), snareTone: I(1200, 2400), hatDecay: U(.02, .05, 1e3),
    // the pad's character: how it swells in, how wide its voices sit, how its filter drifts (depth 0..1 of its cut,
    // rate in Hz), and on some darksynth and industrial tracks a pulse on the 8ths
    padAttack: U(.05, 1.2), padSpread: I(4, 16), padLfo: U(0, 1), padRate: U(.04, .25, 1e3), padPulse: style !== 'noir' && q() < .3,
    gtrLead: style === 'industrial' && q() < .5,   // half the industrial tracks: the guitar plays the melody, not the synth lead
  });
  const loop = 1;   // back to the groove

  // fills: a snare pattern for each section's last bar, keyed on what comes next, never the same shape twice running.
  // Their own stream, so they shift no other draw. None out of the intro or into a break.
  const fr = rngFor(level, 59, 2);
  const roll = from => steps(i => i >= from ? Math.round(40 + 60 * (i - from) / (15 - from)) / 100 : 0);
  const FILLS = [roll(8), roll(12), steps(i => [8, 10, 12, 13, 14, 15].includes(i) ? (i > 11 ? .9 : .6) : 0),
    steps(i => [12, 14, 15].includes(i) ? 1 : 0), steps(i => [6, 9, 12, 14, 15].includes(i) ? .8 : 0), steps(i => i === 10 || i >= 12 ? (i % 2 ? .8 : .65) : 0)];
  let last = -1;
  sections.forEach((x, i) => {
    const next = (sections[i + 1] ?? sections[loop]).name;
    if (x.name === 'intro' || next === 'break') { x.fill = null; return }
    const pool = (next === 'drive' || next === 'peak' ? [0, 1, 5] : [2, 3, 4, 5, 1]).filter(k => k !== last);
    x.fill = FILLS[last = pick(fr, pool)];
  });
  return { id: String(level), level, style, parts, bpm, root, scale: scaleName, feel, chords, prog,
    pat: { kick, snare, hat, open, metal: metalPat, bass, bass2, lead, guitar: gtr }, sections, loop, mix };
}

// A thinned bass bar: every other note of the pattern (sections that hold the bass back; noir is already sparse).
export const thinBass = p => { let k = 0; return p.map(x => x === null || k++ % 2 ? null : x) };

// What bar b of section X plays, per lane (16 steps): the player plays exactly this and the Music tab shows it.
// Drums: a level or 0 (a section's last bar hands the snare to its fill from the fill's first hit, and the hats
// rest where the fill hits); bass: semitones or null (odd bars the answer bar; thinned where the section holds it
// back); lead: { d, len } or null; guitar: { k, n } or null; pad and sub: 1 where a chord starts (the pad's 8th
// pulses on tracks that have them). A layer silent in this bar is empty.
export function barPlan(song, X, b) {
  const P = song.pat, on = k => !!X.layers[k] && !(b < (X.enter?.[k] ?? 0)), F = b === X.bars - 1 && X.fill;
  const f0 = F ? F.findIndex(v => v > 0) : STEPS, fill = i => i >= f0 && F[i] > 0, none = steps(() => null);
  const bl = b % 2 ? P.bass2 : P.bass, thin = song.style !== 'noir' && (X.bass === 'thin' || (X.bass === 'build' && b < X.bars - 2));
  const gi = Array.isArray(X.gtr) ? X.gtr[b < X.bars / 2 ? 0 : 1] : X.gtr;
  return {
    kick: steps(i => on('kick') ? P.kick[i] : 0),
    snare: steps(i => i >= f0 ? F[i] : on('snare') ? P.snare[i] : 0),
    hat: steps(i => on('hat') && !fill(i) ? P.hat[i] : 0),
    open: steps(i => on('open') && !fill(i) && P.open[i] ? .7 : 0),
    metal: steps(i => on('metal') ? P.metal[i] : 0),
    bass: on('bass') ? (thin ? thinBass(bl) : bl) : none,
    lead: on('lead') && X.lead !== undefined ? P.lead[X.lead === 'ab' ? (b >> 1) % 2 : X.lead] : none,
    guitar: on('guitar') && gi !== undefined ? P.guitar[gi] : none,
    pad: steps(i => on('pad') && (i === 0 || (song.mix.padPulse && i % 2 === 0)) ? 1 : 0),
    sub: steps(i => on('sub') && i === 0 ? 1 : 0),
  };
}

// The lead's MIDI note for degree d over chord c (an index into chords): d counts scale steps up from the chord's root,
// which is folded to within a fourth of the key root, two octaves above the bass root.
export function leadMidi(song, c, d){
  const x = song.prog[c], f = x > 3 ? x - 7 : x;
  return midi(song.root + 24, SCALES[song.scale], f + d);
}
// m moved down to the nearest note of the song's key (the guitar's licks add fixed intervals to every chord's root,
// which can fall outside it).
export function inKey(song, m) {
  const sc = SCALES[song.scale];
  while (!sc.includes((((m - song.root) % 12) + 12) % 12)) m--;
  return m;
}
