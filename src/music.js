// Generated music: one cyberpunk track per level, seeded from the level. Pure: no DOM, no audio.
// songFor(level) returns the notes, the arrangement and the mix; src/audio.js plays them.
import { rngFor } from './core.js';

export const STEPS = 16;   // 16ths per bar
export const STYLES = ['darksynth', 'industrial', 'noir'];
export const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], harmonic: [0, 2, 3, 5, 7, 8, 11] };

// k hits spread evenly over n steps (Bjorklund by the floor formula), rotated by rot
export const euclid = (k, n, rot = 0) => Array.from({ length: n }, (_, i) => ((i + rot) * k) % n < k);
const midi = (root, scale, deg) => root + 12 * Math.floor(deg / 7) + scale[((deg % 7) + 7) % 7];
const pick = (r, a) => a[Math.floor(r() * a.length)];
const steps = f => Array.from({ length: STEPS }, (_, i) => f(i));

// Per style: tempo range, scales, chord roots per bar as scale degrees (0 the tonic; the tonic at most twice in four bars),
// drum feels, which body sections the lead plays in, and extra weight in the arrangement draw.
const STYLE = {
  darksynth: { bpm: [104, 126], scales: ['minor', 'minor', 'harmonic', 'phrygian'], feels: ['straight', 'straight', 'half'],
    progs: [[0, 5, 3, 4], [0, 5, 6, 4], [0, 3, 6, 5], [0, 6, 5, 6], [5, 6, 0, 4]],
    leadIn: ['build', 'drive', 'breakdown', 'climax', 'verse'], pool: ['drive', 'drive', 'build'] },
  industrial: { bpm: [112, 138], scales: ['phrygian', 'phrygian', 'minor', 'harmonic'], feels: ['straight', 'broken'],
    progs: [[0, 1, 0, 6], [0, 3, 1, 6], [0, 6, 1, 5], [0, 1, 3, 2]],
    leadIn: ['breakdown', 'climax'], pool: ['drop', 'drive', 'drop'] },
  noir: { bpm: [82, 98], scales: ['dorian', 'minor', 'harmonic', 'dorian'], feels: ['half', 'half', 'broken'],
    progs: [[0, 5, 2, 6], [0, 3, 5, 4], [0, 2, 3, 4], [5, 3, 0, 6], [0, 6, 3, 4]],
    leadIn: ['breakdown', 'drive', 'climax'], pool: ['breakdown', 'drop', 'verse'] },
};

// Sections: which layers play and the filter (0 closed .. 1 open; [a, b] sweeps over the section).
// Guitar and metal play only on tracks that have them; the lead only where its style's leadIn names the kind.
const KINDS = {
  intro: { hat: 1, pad: 1, sub: 1, cut: [.2, .55] },
  verse: { kick: 1, snare: 1, hat: 1, bass: 1, guitar: 1, pad: 1, sub: 1, lead: 1, cut: .55 },
  build: { kick: 1, hat: 1, open: 1, bass: 1, pad: 1, lead: 1, sub: 1, cut: [.3, .95] },
  drive: { kick: 1, snare: 1, hat: 1, open: 1, metal: 1, bass: 1, lead: 1, guitar: 1, sub: 1, cut: .85 },
  breakdown: { pad: 1, lead: 1, sub: 1, cut: [.25, .6] },   // the guitar version swaps this for guitar and kick
  drop: { kick: 1, snare: 1, metal: 1, bass: 1, guitar: 1, sub: 1, cut: .7, half: true },   // half time
  climax: { kick: 1, snare: 1, hat: 1, open: 1, metal: 1, bass: 1, lead: 1, guitar: 1, pad: 1, sub: 1, cut: 1 },
};
const LAYERS = ['kick', 'snare', 'hat', 'open', 'metal', 'bass', 'lead', 'guitar', 'pad', 'sub'];
const BARS = { verse: [8, 4], build: [4], drive: [8], breakdown: [4], drop: [4, 8], climax: [8] };

// Main style: odd levels draw freely, even levels avoid both neighbours (as goalColours), so no two neighbours share one.
export function styleFor(level){
  const draw = l => pick(rngFor(l, 59, 0), STYLES);
  if (level % 2) return draw(level);
  const left = STYLES.filter(s => s !== draw(level - 1) && s !== draw(level + 1));
  return pick(rngFor(level, 59, 0), left);
}

export function songFor(level){
  const r = rngFor(level, 59, 1), style = styleFor(level), S = STYLE[style];
  // a blend: about a third of tracks take one part from another style; the main style keeps the other three
  const parts = { drums: style, bass: style, lead: style, pad: style };
  if (r() < .35) parts[pick(r, Object.keys(parts))] = pick(r, STYLES.filter(s => s !== style));
  const has = s => Object.values(parts).includes(s);
  const guitar = has('industrial') || (style === 'darksynth' && r() < .3);   // Carpenter Brut lets a guitar in now and then
  const metal = parts.drums === 'industrial' || (guitar && r() < .5);

  const bpm = S.bpm[0] + Math.floor(r() * (S.bpm[1] - S.bpm[0] + 1));
  const scaleName = pick(r, S.scales), scale = SCALES[scaleName];
  const root = (parts.bass === 'noir' ? 28 : 31) + Math.floor(r() * 12);   // noir's sub sits lower
  // harmony from the pad's style; 8 bars answer the first four with a new turn at the end
  let prog = pick(r, STYLE[parts.pad].progs);
  if (r() < .5) prog = [...prog, ...prog.slice(0, 2), ...pick(r, [[3, 4], [5, 6], [6, 4], [1, 0]])];
  const chords = prog.map(d => [0, 2, 4, 6, 7].map(k => midi(root, scale, d + k)));   // root, third, fifth, seventh, octave

  // drums by the drums part's style and feel
  const D = parts.drums, feel = pick(r, STYLE[D].feels);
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

  // guitar: palm-muted chugs with gaps, power chords on the accents
  const chugs = euclid(6 + Math.floor(r() * 5), STEPS, Math.floor(r() * 3)), accents = pick(r, [[0], [0, 6], [0, 10], [0, 6, 12]]);
  const gtr = steps(i => !guitar ? null : accents.includes(i) ? 'chord' : chugs[i] && i % 8 !== 7 ? 'chug' : null);

  // bass: semitones above the bar's chord root, null a rest
  const B = parts.bass, late = pick(r, [8, 10]), lateNote = pick(r, [7, 12, 0]);
  const bass = B === 'industrial' && guitar ? gtr.map(g => g ? 0 : null)   // locked to the guitar
    : B === 'industrial' ? steps(i => i % 2 ? null : 0)
    : B === 'noir' ? steps(i => i === 0 ? 0 : i === late ? lateNote : null)   // long sub notes
    : r() < .5 ? steps(i => i % 2 ? null : i % 8 === 6 ? 12 : 0)   // driving 8ths with an octave kick-back
    : steps(i => i % 4 === 0 ? 0 : i % 4 === 2 ? 12 : pick(r, [0, 0, 7]));   // rolling 16ths

  // lead: scale degrees above the key root; a motif, its answer (a new second half), and a lifted version for the climax
  const Ls = parts.lead, hits = Ls === 'darksynth' ? euclid(pick(r, [7, 9, 10]), STEPS, Math.floor(r() * 4))
    : Ls === 'industrial' ? euclid(pick(r, [3, 4, 5]), STEPS, 1 + Math.floor(r() * 3)) : euclid(pick(r, [3, 4]), STEPS, 0);
  let d = pick(r, [0, 2, 4]);
  const phrase = from => steps(i => { if (i < from || !hits[i]) return null; d = Math.max(-2, Math.min(9, d + pick(r, [-2, -1, 1, 2, 0, 3]))); return d });
  const a = phrase(0), b = [...a.slice(0, 8), ...phrase(8).slice(8)];
  const lead = [a, b, b.map(x => x === null ? null : x + 2)];

  // arrangement: intro, an opening, a seeded middle (no kind twice in a row, at least one breakdown or drop), then the climax
  const n = 4 + Math.floor(r() * 3), pool = ['drive', 'breakdown', 'drop', 'verse', 'build', ...S.pool];
  const body = [pick(r, style === 'noir' ? ['verse', 'breakdown'] : ['verse', 'build', 'verse'])];
  while (body.length < n - 1) { const k = pick(r, pool); if (k !== body[body.length - 1]) body.push(k) }
  if (!body.slice(1).some(k => k === 'breakdown' || k === 'drop')) body[1 + Math.floor(r() * (n - 2))] = 'breakdown';
  if (body[n - 2] === 'drive' && r() < .5) body[n - 2] = 'build';   // sometimes a build into the climax instead
  body.push('climax');

  const leadIn = STYLE[Ls].leadIn, gtrBreak = guitar && r() < .6;
  let leads = 0;
  const sections = [{ kind: 'intro', bars: style === 'noir' || r() < .4 ? 2 : 1 }, ...body.map(kind => ({ kind, bars: pick(r, BARS[kind]) }))]
    .map(({ kind, bars }) => {
      const k = kind === 'breakdown' && gtrBreak ? { kick: 1, guitar: 1, cut: .6 } : KINDS[kind];
      const layers = Object.fromEntries(LAYERS.map(x => [x, k[x] ? 1 : 0]));
      if (kind === 'intro') layers[r() < .5 ? 'kick' : 'bass'] = 1;
      layers.guitar &&= +guitar; layers.metal &&= +metal;
      layers.lead &&= +(leadIn.includes(kind) || kind === 'climax');
      const s = { name: kind, bars, layers, cut: k.cut };
      if (layers.lead) s.lead = kind === 'climax' ? 2 : leads++ % 2;   // the lead answers itself on its repeat
      if (k.half) s.half = true;
      return s;
    });
  // fit the body into 50 to 140 seconds by stretching or trimming sections
  const len = () => sections.slice(1).reduce((t, x) => t + x.bars, 0) * 240 / bpm;
  for (const x of sections.slice(1)) if (len() < 55 && x.bars === 4) x.bars = 8;
  for (const x of sections.slice(1)) if (len() > 135 && x.bars === 8) x.bars = 4;

  const mix = {
    bassWave: B === 'noir' ? 'triangle' : 'sawtooth', bassCut: B === 'noir' ? .15 : .3 + .25 * r(), res: 2 + Math.floor(r() * 8),
    leadWave: Ls === 'noir' ? pick(r, ['triangle', 'sawtooth']) : Ls === 'industrial' ? 'triangle' : 'sawtooth',
    leadVoices: Ls === 'darksynth' ? 3 : 1, detune: Ls === 'darksynth' ? 10 + Math.floor(r() * 12) : 4,
    padWave: 'sawtooth', padCut: parts.pad === 'noir' ? .2 : .4, subWave: 'sine',
    drive: guitar ? .7 + .3 * r() : 0, gate: D === 'darksynth' ? 1 : 0, metal: metal ? .6 : 0,
    reverb: parts.pad === 'noir' ? .45 : D === 'industrial' ? .15 : .28, delay: Ls === 'noir' ? .4 : .25, delaySteps: pick(r, [3, 3, 6]),
  };
  const loop = r() < .35 ? 2 : 1;

  // fills: a snare pattern for each section's last bar, keyed on what comes next, never the same shape twice running.
  // Their own stream, so they shift no other draw. None out of the intro or into a breakdown.
  const fr = rngFor(level, 59, 2);
  const roll = from => steps(i => i >= from ? Math.round(40 + 60 * (i - from) / (15 - from)) / 100 : 0);
  const FILLS = [roll(8), roll(12), steps(i => [8, 10, 12, 13, 14, 15].includes(i) ? (i > 11 ? .9 : .6) : 0),
    steps(i => [12, 14, 15].includes(i) ? 1 : 0), steps(i => [6, 9, 12, 14, 15].includes(i) ? .8 : 0), steps(i => i === 10 || i >= 12 ? (i % 2 ? .8 : .65) : 0)];
  let last = -1;
  sections.forEach((x, i) => {
    const next = (sections[i + 1] ?? sections[loop]).name;
    if (x.name === 'intro' || next === 'breakdown') { x.fill = null; return }
    const pool = (next === 'drop' || next === 'climax' ? [0, 1, 5] : [2, 3, 4, 5, 1]).filter(k => k !== last);
    x.fill = FILLS[last = pick(fr, pool)];
  });
  return { id: String(level), level, style, parts, bpm, root, scale: scaleName, feel, chords,
    pat: { kick, snare, hat, open, metal: metalPat, bass, lead, guitar: gtr }, sections, loop, mix };
}
