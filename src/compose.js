// Composer for the generated music: compose(style, n) returns song n of a style, events(song, bar) the notes of one bar.
// Pure: no DOM, no audio, no storage. Every draw comes from the style and n, so a song is the same every time;
// adding, removing or reordering a draw changes songs that were tuned by ear.
import { mulberry32 } from './core.js';
import { melody } from './melody.js';

export const STEPS = 16;   // 16ths per bar
export const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], dorian: [0, 2, 3, 5, 7, 9, 10] };
const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const mod = (a, n) => ((a % n) + n) % n;
const pick = (r, a) => a[Math.floor(r() * a.length)];
const between = (r, a, b) => a + (b - a) * r();
const pattern = s => [...s.replace(/ /g, '')].map(c => c === 'X' ? 1 : c === 'x' ? .7 : c === 'o' ? .35 : 0);   // X loud, x medium, o ghost, . rest

/* ---------- the styles ---------- */
// Sections: name, bars, layers, filter (0 closed .. 1 open; a pair sweeps). '!' on a layer: its bigger version.
const STYLE = {
  futurepop: {
    bpm: [130, 138], scales: ['minor'], roots: [40, 47], few: 2, many: 4, shapes: ['anthem', 'pedal', 'riff', 'call', 'run', 'stairs', 'long'],
    progs: [[0, 5, 2, 6], [5, 6, 0, 2], [0, 2, 6, 5], [0, 5, 3, 6], [5, 2, 6, 0], [0, 6, 5, 6], [0, 4, 5, 3], [3, 5, 0, 6], [0, 2, 5, 3], [5, 3, 0, 4]],
    kick: ['X... X... X... X...', 'X... X... X... X.x.', 'X... X... X.x. X...'], snare: ['.... X... .... X...', '.... X... .... X..o', '.... X..o .... X...'], hat: ['x.xx x.xx x.xx x.xx', 'o.xo o.xo o.xo o.xo', 'ooxo ooxo ooxo ooxo', '..x. ..x. ..x. ..xo'],
    bass: ['..Xx ..Xx ..Xx ..Xx', '..X. ..X. ..X. ..X.', '.xXx .xXx .xXx .xXx', 'X.xX .xX. X.xX .xX.', 'Xxxx Xxxx Xxxx Xxxx', 'x.Xx x.Xx x.Xx x.Xx'],
    beds: ['strings', 'warm', 'cold'], arps: ['pluck', 'glasspluck', 'zap'],
    forms: [
      [['intro', 4, 'hat arp', [.25, .5]], ['verse', 8, 'kick snare hat bass arp', .55], ['lift', 8, 'kick snare hat open bass arp pad', [.5, .8]], ['chorus', 8, 'kick snare hat open bass arp pad lead', 1],
        ['break', 8, 'pad arp soft', [.6, .7]], ['build', 4, 'kick roll arp pad', [.7, 1]], ['chorus 2', 8, 'kick snare hat open bass arp pad lead!', 1]],
      [['intro', 4, 'kick pad', [.2, .5]], ['teaser', 8, 'kick snare hat bass soft', .55], ['verse', 8, 'kick snare hat open bass arp', .7], ['build', 4, 'hat roll arp pad', [.65, 1]],
        ['chorus', 8, 'kick snare hat open bass arp pad lead', 1], ['break', 4, 'hat arp pad', [.8, .7]], ['chorus 2', 8, 'kick snare hat open bass arp pad lead!', 1]],
      [['intro', 4, 'kick hat arp', [.3, .6]], ['chorus', 8, 'kick snare hat open bass pad lead', .9], ['verse', 8, 'kick snare hat bass arp', .6], ['break', 8, 'pad arp soft', [.6, .8]], ['lift', 8, 'kick snare hat open bass arp pad', [.6, .9]], ['chorus 2', 8, 'kick snare hat open bass arp pad lead!', 1]]],
  },
  ebm: {
    bpm: [126, 140], scales: ['minor', 'harmonic', 'phrygian'], roots: [36, 43], few: 2, many: 4, shapes: ['riff', 'stairs', 'call', 'anthem', 'pedal', 'run'],
    progs: [[0, 0, 5, 6], [0, 0, 3, 4], [0, 5, 0, 6], [0, 0, 1, 0], [0, 2, 5, 4], [0, 6, 5, 6], [0, 3, 0, 5], [0, 0, 2, 6], [5, 6, 0, 0]],
    kick: ['X... X... X... X...', 'X... X... X... X.x.', 'X... X..x X... X...', 'X.x. X... X.x. X...'], snare: ['.... X.oo ..o. Xooo', '.... X... ..oo X.oo', 'o.oo X.oo o.oo Xxox'],
    hat: ['..x. ..x. ..x. ..x.', 'x.xo x.xo x.xo x.xo', 'xoxo xoxo xoxo xoxo', '..xo ..xo ..xo ..xx'], bass: null,
    beds: ['strings', 'dark'], arps: ['spiccato', 'zap'],
    stab: ['X..X ..X. .... ....', 'X... ..X. ..X. ....', 'X.XX .... X... ....', '.... .... X..X ..X.'],
    forms: [
      [['intro', 4, 'snare bass', [.3, .6]], ['march', 8, 'kick snare hat bass', .7], ['command', 8, 'kick snare hat bass stab', .85], ['chorus', 8, 'kick snare hat open bass pad lead', 1],
        ['break', 4, 'snare hat arp pad', [.65, .8]], ['drill', 8, 'kick snare hat open bass stab arp', .9], ['chorus 2', 8, 'kick snare hat open bass stab pad arp lead!', 1]],
      [['intro', 4, 'arp', [.3, .7]], ['march', 8, 'kick snare hat bass arp', .75], ['chorus', 8, 'kick snare hat open bass pad lead', 1], ['command', 8, 'kick snare bass stab', .8],
        ['break', 8, 'hat pad soft', [.6, .7]], ['build', 4, 'kick hat roll bass pad', [.7, 1]], ['chorus 2', 8, 'kick snare hat open bass stab pad arp lead!', 1]],
      [['intro', 4, 'kick hat pad', [.4, .6]], ['march', 8, 'kick snare hat bass', .7], ['chorus', 8, 'kick snare hat open bass pad lead', .95], ['drill', 8, 'kick snare hat bass stab arp', .8], ['break', 8, 'hat arp pad soft', [.6, .8]], ['chorus 2', 8, 'kick snare hat open bass stab pad arp lead!', 1]]],
  },
  darkelectro: {
    bpm: [94, 112], scales: ['phrygian', 'harmonic', 'phrygian'], roots: [36, 42], few: 1, many: 3, shapes: ['long', 'riff', 'call', 'stairs', 'pedal', 'anthem'],
    progs: [[0, 0, 1, 0], [0, 5, 1, 0], [0, 0, 5, 4], [0, 3, 1, 0], [0, 1, 5, 4], [0, 0, 6, 5], [0, 5, 1, 5], [0, 2, 1, 0], [5, 0, 1, 0]],
    kick: ['X..x ..X. ..x. ....', 'X... ..X. .xX. ....', 'X.x. .... X.x. ..x.', 'X..X ..X. X... ..x.', 'X... X... X... X...', 'X... X... X... X.x.'],
    snare: ['.... X... .... X...', '.... .... X... ....'], hat: ['x.o. x.o. x.o. x.oo', 'xoox ooxo oxoo xoxo', '..x. ..x. ..x. ..x.'], bass: null,
    beds: ['dark', 'cold', 'strings'], arps: ['musicbox', 'zap'],
    metal: ['.... ..x. .... .x..', '...x .... ..x. ...o', '.... .... .x.x ....'],
    forms: [
      [['intro', 4, 'pad soft', [.3, .5]], ['crawl', 8, 'kick snare hat bass', .55], ['ritual', 8, 'kick snare hat metal bass pad', .75], ['chorus', 8, 'kick snare hat metal bass pad lead', .95],
        ['break', 4, 'hat metal pad arp', [.6, .7]], ['grind', 8, 'kick snare hat open metal bass arp', .85], ['chorus 2', 8, 'kick snare hat open metal bass pad arp lead!', 1]],
      [['intro', 4, 'hat pad', [.45, .6]], ['crawl', 8, 'kick snare metal bass soft', .6], ['chorus', 8, 'kick snare hat metal bass pad lead', .9], ['grind', 8, 'kick snare hat open metal bass arp', .8],
        ['break', 8, 'metal pad soft', [.55, .7]], ['chorus 2', 8, 'kick snare hat open metal bass pad arp lead!', 1]],
      [['intro', 4, 'hat pad arp', [.4, .6]], ['crawl', 8, 'kick snare hat bass arp', .65], ['chorus', 8, 'kick snare hat metal bass pad lead', .9], ['ritual', 8, 'kick snare hat metal bass pad', .7], ['break', 8, 'hat pad arp soft', [.6, .7]], ['chorus 2', 8, 'kick snare hat open metal bass pad arp lead!', 1]]],
  },
  darksynth: {
    bpm: [100, 124], scales: ['minor', 'minor', 'harmonic'], roots: [38, 45], few: 2, many: 4, shapes: ['riff', 'run', 'anthem', 'pedal', 'long', 'stairs', 'call'],
    progs: [[0, 5, 3, 4], [0, 5, 6, 4], [0, 3, 6, 5], [0, 6, 5, 6], [5, 6, 0, 4], [0, 0, 5, 6], [0, 2, 6, 3], [3, 5, 0, 4], [0, 4, 5, 2]],
    kick: ['X... X... X... X...', 'X... ..X. X... ....', 'X... ..X. ..X. ....', 'X..x ..X. X... ..x.'], snare: ['.... X... .... X...', '.... X... .... X..o'], hat: ['x.xx x.xx x.xx x.xx', 'x.x. x.x. x.x. x.x.', 'xoxo xoxo xoxo xoxo', '..x. ..x. ..x. ..x.'],
    bass: ['X.x. X.x. X.x. X.x.', 'Xxxx Xxxx Xxxx Xxxx', '.xxx .xxx .xxx .xxx', 'X..x X.x. X..x X.x.', 'X.xx X.xx X.xx X.xx'], legato: 1, fig: [6, 8, 8], every: 1,
    beds: ['strings', 'dark', 'warm'], arps: ['pluck', 'zap'],
    forms: [
      [['intro', 4, 'hat pad arp', [.4, .55]], ['cruise', 8, 'kick snare hat bass arp', .65], ['theme', 8, 'kick snare hat bass pad lead', .85], ['drive', 8, 'kick snare hat open bass arp pad', .8],
        ['break', 4, 'hat arp pad', [.7, .6]], ['chorus 2', 8, 'kick snare hat open bass arp pad lead!', 1]],
      [['intro', 4, 'kick hat pad', [.4, .6]], ['cruise', 8, 'kick snare hat bass pad', .7], ['chorus', 8, 'kick snare hat open bass pad lead', .95], ['break', 8, 'hat pad soft', [.65, .7]],
        ['build', 4, 'kick hat roll arp pad', [.7, 1]], ['chorus 2', 8, 'kick snare hat open bass arp pad lead!', 1]],
      [['intro', 4, 'kick hat arp', [.4, .6]], ['theme', 8, 'kick snare hat bass pad lead', .8], ['cruise', 8, 'kick snare hat bass arp', .65], ['drive', 8, 'kick snare hat open bass arp pad', .85], ['break', 8, 'hat arp pad soft', [.7, .7]], ['chorus 2', 8, 'kick snare hat open bass arp pad lead!', 1]]],
  },
  industrial: {
    bpm: [104, 128], scales: ['phrygian', 'minor', 'phrygian'], roots: [36, 42], few: 1, many: 3, shapes: ['riff', 'call', 'pedal', 'long', 'stairs'],
    progs: [[0, 0, 1, 0], [0, 3, 1, 0], [0, 6, 5, 1], [0, 0, 5, 6], [0, 1, 0, 6], [0, 0, 3, 5], [0, 5, 0, 1], [0, 2, 1, 0]],
    kick: ['X..x ..X. X..x ....', 'X... X.x. X... X...', 'X... ..X. X.X. ....'], snare: ['.... X... .... X...', '.... X... ..o. X...', '.... X..o .... X.o.'], hat: ['x.x. x.x. x.x. x.x.', 'xoxo xoxo xoxo xoxo', '..x. ..x. ..x. ..xo', 'x.xx .xx. x.xx .xx.'],
    bass: ['X.x. X.x. X.x. X.x.', 'X..x ..x. X..x ..x.', 'X.xx X.xx X.xx X.xx', 'X.x. .xX. X.x. .xX.', 'Xx.x x.X. Xx.x x.X.'], legato: 1, fig: [4, 6, 8], every: 2,
    beds: ['dark', 'cold'], arps: ['zap', 'spiccato'],
    half: { kick: ['X... ..x. .... ..x.', 'X..x .... .... X...'], snare: ['.... .... X... ....'] },
    stab: ['X... .... ..X. ....', 'X..X .... .... ....'], metal: ['.... ..x. .... ..x.', '..x. .... ..x. ....'],
    forms: [
      [['intro', 4, 'kick hat pad', [.4, .6]], ['machine', 8, 'kick snare hat bass metal', .65], ['pressure', 8, 'kick snare hat bass metal stab', .8], ['chorus', 8, 'kick snare hat open bass pad lead', .95],
        ['break', 4, 'hat metal pad arp', [.65, .7]], ['chorus 2', 8, 'kick snare hat open metal bass stab pad arp lead!', 1]],
      [['intro', 4, 'hat arp pad', [.4, .6]], ['machine', 8, 'kick snare hat bass arp', .7], ['chorus', 8, 'kick snare hat open bass pad lead', .95], ['pressure', 8, 'kick snare hat metal bass stab', .8],
        ['break', 8, 'hat pad soft', [.6, .7]], ['chorus 2', 8, 'kick snare hat open metal bass stab pad arp lead!', 1]],
      [['intro', 4, 'kick hat metal pad', [.4, .6]], ['machine', 8, 'kick snare hat bass metal', .65], ['chorus', 8, 'kick snare hat open bass pad lead', .9], ['break', 8, 'hat metal pad arp soft', [.65, .7]], ['pressure', 8, 'kick snare hat bass arp stab', .85], ['chorus 2', 8, 'kick snare hat open metal bass stab pad arp lead!', 1]]],
  },
  noir: {
    bpm: [84, 100], scales: ['dorian', 'minor', 'harmonic'], roots: [36, 43], few: 1, many: 2, shapes: ['long', 'call', 'anthem', 'run', 'riff'],
    progs: [[0, 5, 2, 6], [0, 3, 5, 4], [0, 2, 3, 4], [0, 6, 3, 4], [0, 4, 5, 2], [3, 0, 5, 4], [0, 5, 3, 6], [0, 3, 0, 4]],
    kick: ['X... .... ..x. ....', 'X... .... .... ..x.', 'X... ..x. .... ....', 'X..x .... ..x. ....'], snare: ['.... .... X... ....', '.... .... X... ...o'], hat: ['x... x.o. x... x.o.', '..x. ..x. ..x. ..xo', 'x.o. x.o. x.o. x.o.'],
    bass: ['X... .... X... ....', 'X... ..x. X... ..x.', 'X... x... X... x...', 'X..x .... X..x ....'], legato: 1, fig: [3, 5, 6], every: 2, quiet: 1,
    beds: ['warm', 'cold', 'strings'], arps: ['musicbox', 'glasspluck'],
    forms: [
      [['intro', 4, 'hat pad', [.45, .6]], ['street', 8, 'kick snare hat bass pad', .65], ['theme', 8, 'kick snare hat bass pad lead', .8], ['break', 4, 'hat pad arp', [.65, .65]], ['chorus 2', 8, 'kick snare hat open bass arp pad lead!', .9]],
      [['intro', 4, 'pad arp', [.45, .6]], ['theme', 8, 'kick snare hat bass pad lead', .75], ['street', 8, 'kick snare hat bass arp pad', .7], ['break', 8, 'hat pad soft', [.6, .65]], ['chorus 2', 8, 'kick snare hat open bass arp pad lead!', .9]],
      [['intro', 4, 'hat pad arp', [.45, .6]], ['street', 8, 'kick snare hat bass arp pad', .65], ['theme', 8, 'kick snare hat bass pad lead', .8], ['break', 8, 'hat arp pad soft', [.6, .7]], ['chorus 2', 8, 'kick snare hat open bass arp pad lead!', .9]]],
  },
};
export const STYLES = Object.keys(STYLE);

// the fill that hands a section over, as [instrument, step, note, level]; noir has none
const SNARES = [0, 1, 2, 3].map(k => ['snare', 12 + k, 57 - 3 * k, .55 + .12 * k]);
const FILLS = {
  futurepop: SNARES, ebm: SNARES,
  darkelectro: [['tom', 12, 50, .8], ['tom', 14, 45, 1]],
  darksynth: [0, 1, 2, 3, 4, 5].map(k => ['tom', 10 + k, 62 - 3 * k, .5 + .09 * k]),
  industrial: [['metal', 12, 0, .8], ['metal', 14, 0, 1], ['snare', 15, 0, .8]],
};

// which lead sounds (src/voice.js) and drum hits (src/drums.js) each style deals to its songs
export const LEADS = { futurepop: ['trance', 'octave', 'tight'], ebm: ['tight', 'driven', 'trance'], darkelectro: ['dusk', 'driven', 'tight'], darksynth: ['trance', 'hard', 'driven'], industrial: ['hard', 'driven', 'tight'], noir: ['dusk', 'trance', 'driven'] };
export const KITS = {
  futurepop: { kick: ['clean', 'punchy'], snare: ['clap', 'gated'], hat: ['metallic'], metal: ['plate'] },
  ebm: { kick: ['hard', 'punchy', 'crunch'], snare: ['crack', 'gated', 'clap'], hat: ['metallic', 'gritty'], metal: ['plate'] },
  darkelectro: { kick: ['cellar', 'tunnel', 'crunch'], snare: ['burst', 'trash'], hat: ['gritty'], metal: ['plate', 'sheet'] },
  darksynth: { kick: ['punchy', 'hard'], snare: ['gated', 'clap'], hat: ['metallic'], metal: ['plate'] },
  industrial: { kick: ['crunch', 'growl', 'cellar'], snare: ['trash', 'burst', 'crack'], hat: ['gritty', 'metallic'], metal: ['steam', 'plate', 'sheet'] },
  noir: { kick: ['thump', 'clean'], snare: ['snap'], hat: ['tick'], metal: ['plate'] },
};

// Dealt like cards: every choice comes up once before any repeats, so neighbours differ; each list has its own order.
function deal(style, seed, key, list) {
  const n = list.length, order = k => {
    const r = mulberry32(k * 613 + key.length * 97 + key.charCodeAt(0) * 31 + STYLES.indexOf(style) * 7 + 5), a = list.map((_, i) => i);
    for (let i = 0; i < 5; i++) r();
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const k = Math.floor((seed - 1) / n), a = order(k);
  if (k && n > 2) {   // a new round must not open with the card the last one closed on
    let last = null;
    for (let q = 0; q <= k; q++) {
      const o = order(q);
      if (o[0] === last) [o[0], o[1]] = [o[1], o[0]];
      if (q === k) return list[o[(seed - 1) % n]];
      last = o[n - 1];
    }
  }
  return list[a[(seed - 1) % n]];
}

export function compose(style, seed) {   // seed: the song's number in its style, from 1
  const r = mulberry32(seed * 7919 + STYLES.indexOf(style) * 104729 + 17), S = STYLE[style];
  for (let i = 0; i < 5; i++) r();
  const bpm = Math.round(between(r, ...S.bpm)), scale = pick(r, S.scales), root = Math.round(between(r, ...S.roots));
  const D = (k, l) => deal(style, seed, k, l), prog = D('progs', S.progs);
  const P = {}; for (const k of ['kick', 'snare', 'hat', 'stab', 'metal']) if (S[k]) P[k] = pattern(D(k, S[k]));
  // every second industrial song is half-time, dealt by its own count so that its two kicks take turns
  const half = !!S.half && seed % 2 === 0;
  if (half) for (const k of ['kick', 'snare']) P[k] = pattern(deal(style, seed / 2, k, S.half[k]));
  const hat = D('hat', S.hat);
  P.hat2 = pattern(D('hat2', S.hat.filter(x => x !== hat)));   // the hats under the lead
  let swing = .5;
  if (style === 'noir') { const w = mulberry32(seed * 3571 + 11); for (let i = 0; i < 5; i++) w(); swing = .54 + .04 * w(); }
  P.open = pattern(['darkelectro', 'noir'].includes(style) ? '.... .... .... ..X.' : '..X. ..X. ..X. ..X.');
  // bass: scale degrees above the chord root per step, null a rest; the second bar answers the first
  let b1;
  // a loud kick between the beats needs the bass with it: if the dealt rhythm rests there, take one that plays
  const locked = (list, was) => { const ok = list.filter(p => { const q = pattern(p); return P.kick.every((v, i) => v < 1 || i % 4 === 0 || q[i]); }); return ok.includes(was) || !ok.length ? was : ok[seed % ok.length]; };
  if (S.bass) { const p = pattern(S.quiet ? D('bass', S.bass) : locked(S.bass, D('bass', S.bass))), oct = r() < .5; b1 = p.map((v, i) => v ? { d: oct && i % 4 === 3 ? 7 : 0, v } : null); }
  else {
    const gaps = style === 'ebm' ? .12 : .42, cell = Array.from({ length: 8 }, (_, i) => i && r() < gaps ? null : { d: i ? pick(r, style === 'ebm' ? [0, 0, 0, 7, 7, 4] : [0, 0, 0, 1, 7]) : 0, v: i % 4 ? .75 : 1 });
    // a high note is heard as an accent: right after the beat it makes the whole bass sound late, so it moves on to the half beat
    for (const i of [1, 5]) if (cell[i]?.d) { const n = cell[i + 1] ??= { d: 0, v: .75 }; n.d ||= cell[i].d; cell[i].d = 0; }
    if (cell[4]?.d === 1) cell[4].d = 0;   // the creeping second passes between the beats, never on one
    // which steps sound comes from a regular figure, never from chance: a lone hole in a running bass is heard as a dropped note
    const figs = style === 'ebm' ? ['XxxxXxxxXxxxXxxx', '.xxx.xxx.xxx.xxx', 'X.xxX.xxX.xxX.xx', 'X.x.X.x.X.x.X.x.'] : ['X.x.X.x.X.x.X.x.', 'X..x..x.X..x..x.', 'X.xxX.xxX.xxX.xx', 'X...x.x.X...x.x.', 'X.xx..x.X.xx..x.'], fig = pattern(locked(figs, D('bass', figs)));
    b1 = fig.map((v, i) => v ? { d: cell[i % 8]?.d ?? 0, v: i % 4 ? .8 : 1 } : null);
  }
  const turn = pick(r, S.bass ? [[7, 4], [4, 7], [7, 7], [0, 7]] : style === 'ebm' ? [[4, 7], [7, 4], [4, 2], [2, 4]] : [[4, 7], [7, 4], [0, 1], [2, 1]]);   // futurepop stays on chord tones and in its own rhythm
  const b2 = b1.map((x, i) => i < 12 || !x ? x : i === 12 ? { d: turn[0], v: .9 } : i === 14 ? { d: turn[1], v: .9 } : x && { ...x, d: 0 });
  // arp: a figure of 3 to 8 chord tones run against the 16ths, so odd lengths drift over the bar
  const n = pick(r, S.fig ? S.fig : style === 'futurepop' ? [3, 6, 8, 8] : style === 'ebm' ? [4, 8] : [3, 5, 6]);
  // each step moves at most a fifth, and the last one lands near the root again: no plunge when the figure repeats
  let was = 0;
  const arp = { fig: Array.from({ length: n }, (_, i) => i ? was = pick(r, [0, 2, 4, 7, 9, 11].filter(d => d !== was && Math.abs(d - was) <= 5 && d <= 5 * (n - i) && (i < n - 1 || d))) : 0), every: S.every ?? (style === 'futurepop' ? 1 : 2) };
  // same for a figure that fits the bar: its top note never sits right after every beat
  if (arp.every === 1 && 16 % arp.fig.length === 0) { const top = Math.max(...arp.fig); if (arp.fig.every((d, i) => d < top || i % 4 === 1)) arp.fig.unshift(arp.fig.pop()); }
  const form = D('forms', S.forms).map(([name, bars, on, cut]) => ({ name, bars, on: Object.fromEntries(on.split(' ').map(x => [x.replace('!', ''), x.endsWith('!') ? 2 : 1])), cut }));
  // the bass's root per bar: of every octave choice the one with the smallest leaps, round the loop too (a bass that
  // falls most of an octave at a bar line sounds like it dropped out)
  const at = d => root + 12 * Math.floor(d / 7) + SCALES[scale][mod(d, 7)], home = into(root, 31);
  let low, cost = Infinity;
  for (let k = 0; k < 81; k++) {
    const R = prog.map((d, i) => { const n = into(at(d), 28); return n + 12 * (Math.floor(k / 3 ** i) % 3 - 1); });
    if (R.some(m => m < 27 || m > 46)) continue;
    const J = R.map((m, i) => Math.abs(m - R[(i + 1) % 4])), v = Math.max(...J) * 10 + J.reduce((a, x) => a + x, 0) + R.reduce((a, m) => a + Math.abs(m - home), 0) / 4;
    if (v < cost) { cost = v; low = R; }
  }
  // the tune, and a second one for the breaks, always built another way
  const shape = D('shapes', S.shapes), other = D('air', ['long', 'call', 'riff', 'anthem'].filter(x => x !== shape)), tune = mulberry32(seed * 5003 + STYLES.indexOf(style) * 331 + 3);
  for (let i = 0; i < 5; i++) tune();
  const hook = melody(tune, prog, shape, S), air = melody(tune, prog, other, { few: 1, many: 2 });
  return { swing, half, low, legato: S.legato || style === 'darkelectro', quiet: S.quiet, style, seed, bpm, scale, root, key: KEYS[root % 12], prog, P, bass: [b1, b2], arp, hook, air, shape, lead: D('voices', LEADS[style]), kit: Object.fromEntries(Object.entries(KITS[style]).map(([k, l]) => [k, D('kit-' + k, l)])), sections: form,
    patch: { bed: pick(r, S.beds), arp: S.arps[(seed - 1 + Math.floor((seed - 1) / 3)) % S.arps.length] },   // arps in turn, shifted by one every third song
    knob: { bright: between(r, .7, 1.4), detune: between(r, .7, 1.5), drive: r(), kick: between(r, .9, 1.12), snare: between(r, .8, 1.25), verb: between(r, .7, 1.3), echo: pick(r, [3, 3, 4, 6]) },
    bars: form.reduce((a, x) => a + x.bars, 0) };
}

export function sectionAt(song, bar) {   // loops past the intro
  const S = song.sections, i0 = S[0].bars, again = bar >= song.bars; if (again) bar = i0 + (bar - i0) % (song.bars - i0);
  let i = 0; while (bar >= S[i].bars) bar -= S[i++].bars;
  const prev = i > 1 || !again ? S[i - 1] : S.at(-1);
  return { X: S[i], b: bar, i, next: S[i + 1] ?? S[1], prev };
}
const REGISTER = { futurepop: 72, ebm: 70, darksynth: 69, industrial: 67, darkelectro: 72, noir: 70 };   // where the middle of the tune should sit
const note = (song, d) => song.root + 12 * Math.floor(d / 7) + SCALES[song.scale][mod(d, 7)];
const into = (m, lo) => { while (m < lo) m += 12; while (m >= lo + 12) m -= 12; return m; };

const arpNote = (song, c, d) => into(note(song, c), into(song.root, 55) - 5) + note(song, c + d) - note(song, c);
const hold = (p, s) => { let k = s + 1; while (k < STEPS && !p[k]) k++; return k - s; };   // steps until the next note

// How far arp and chords step back while the melody plays, measured per sound: about 5 and 8 dB under it where all three meet (500 to 4000 Hz)
const ASIDE = {
  futurepop: { pluck: .86, glasspluck: .84, zap: .86, cold: 1, warm: .92, strings: .77 }, ebm: { spiccato: .74, zap: .72, strings: .71, dark: .74 },
  darkelectro: { musicbox: .62, zap: .64, strings: .56, dark: .58, cold: 1 }, darksynth: { pluck: .59, zap: .61, warm: .62, dark: .51, strings: .5 },
  industrial: { zap: .45, spiccato: .44, cold: .83, dark: .42 }, noir: { musicbox: .6, glasspluck: .67, strings: .6, warm: .75, cold: 1 },
};

// The bar's events: { i: instrument, s: step, len: steps, n: midi note or notes, v: level }
export function events(song, bar) {
  const { X, b, next, prev } = sectionAt(song, bar), on = X.on, out = [], P = song.P, c = song.prog[b % 4], last = b === X.bars - 1;
  const add = (i, s, len, n, v = 1) => out.push({ i, s, len, n, v });
  // beds overlap the borders: they fade in over the two bars before their section and out over the two after it
  const tune = on.lead || on.soft;
  const lv = x => on[x] ? 1 : next.on[x] && b >= X.bars - 2 ? [.35, .65][b - X.bars + 2] : prev?.on[x] && b < 2 ? [.6, .3][b] : 0;
  const aside = i => { const k = ASIDE[song.style][song.patch[i]] ?? 1; return on.lead ? k : (next.on.lead && b >= X.bars - 2) || (prev?.on.lead && b < 2) ? (1 + k) / 2 : 1; };   // steady under the melody, halfway in the bars around it
  const L = { hat: lv('hat'), metal: lv('metal'), arp: (on.lead ? 1 : lv('arp')) * aside('arp'), pad: lv('pad') * (on.lead ? .83 : 1) * aside('bed') };
  const lift = last && !song.quiet && next.on.kick && !(X.on.lead && X.bars < 8);   // the section's last bar hands over with a fill
  const fill = lift ? FILLS[song.style] : [], from = fill[0]?.[1] ?? STEPS, hats = on.lead ? P.hat2 : P.hat;
  for (let s = 0; s < STEPS; s++) {
    const rest = s >= (lift && on.roll ? 12 : from);   // the pattern's own kick, snare and metal make room for the fill
    const r = song.style === 'noir' && mulberry32(song.seed * 100003 + bar * STEPS + s), human = v => r ? v * (.8 + .2 * r()) : v;   // noir is played by hand
    const hv = hats[s] || (song.style === 'futurepop' && on.lead === 2 ? .2 : 0);
    if (on.kick && P.kick[s] && !rest) add('kick', s, 1, 0, P.kick[s]);
    if (on.snare && !on.kick && s % 8 === 0) add('kick', s, 1, 0, .8);   // a roll needs a beat to land on, or the bar opens with a hole
    if (on.snare && P.snare[s] && !rest) add('snare', s, 1, 0, human(P.snare[s]));
    if (L.hat && hv) add('hat', s, 1, 0, human(hv * L.hat));
    if (on.open && P.open[s]) add('open', s, 1, 0, .7);
    if (L.metal && P.metal?.[s] && !rest) add('metal', s, 1, 0, P.metal[s] * L.metal);
    if (!on.roll) for (const [i, at, n, v] of fill) if (at === s) add(i, s, 1, n, v * (prev ? 1 : .6));
    if (on.roll && (s % (b < X.bars / 2 ? 4 : b < X.bars - 1 ? 2 : 1) === 0)) add('snare', s, 1, 0, .25 + .6 * (b * 16 + s) / (X.bars * 16));
    const bs = on.bass && song.bass[b % 2][s];
    if (bs) add('bass', s, song.legato ? hold(song.bass[b % 2], s) - .15 : .9, song.low[b % 4] + note(song, c + bs.d) - note(song, c), bs.v);
    if (L.arp && s % song.arp.every === 0 && !(on.lead && s % 2)) { const k = ((b % 4) * 16 + s) / song.arp.every, f = song.arp.fig;
      add('arp', s, song.arp.every * .9, arpNote(song, c, f[k % f.length]), (s % 4 ? .8 : 1) * L.arp); }
    if (on.stab && P.stab?.[s]) add('stab', s, 1.6, [0, 2, 4].map(k => into(note(song, c + k), 52)).concat(into(note(song, c), 40)), P.stab[s]);
  }
  if (L.pad) add('pad', 0, 16, [0, 2, 4].map(k => into(note(song, c + k), 55)), L.pad);
  if (song.style === 'darkelectro' && X.name === 'break' && b >= X.bars - 4) add('choir', 0, 16, [0, 4].map(k => into(note(song, c + k), 55)), .35);   // the choir is only a faint colour here
  if (!on.bass && (prev || on.pad)) add('bass', 0, 16, song.low[b % 4], .5);   // breaks and builds keep a held bass note under them
  if (tune || (next.on.lead && b >= X.bars - 4)) {   // one register for every track, notes with air between them, and a quiet preview before the chorus
    const raw = song.hook.flat().map(h => note(song, h.d + 14)).sort((a, z) => a - z), mid = raw[raw.length >> 1], up = 12 * Math.round((REGISTER[song.style] - mid) / 12), high = raw.at(-1) + up > 76, early = !tune, legato = ['driven', 'hard'].includes(song.lead);
    for (const h of (on.soft && X.name === 'break' ? song.air : song.hook)[early ? b - X.bars + 4 : b % 8]) {
      let m = note(song, h.d + 14) + up; while (m > 84) m -= 12; const w = (h.s % 8 === 0 || h.len >= 4 ? 1 : h.s % 4 === 0 ? .9 : .8) * (on.lead ? 1 : .4), len = h.len <= 2 ? h.len * .65 : legato ? h.len : h.len - .5;
      add(on.lead ? 'lead' : 'soft', h.s, len, m, w); if (on.lead === 2) { const low = high || legato; add('lead2', h.s, len, m + (low ? -12 : 12), w * (low ? .5 : .25)); }
    }
  }
  if (b === 0 && bar && (on.kick || prev?.on.kick)) add('crash', 0, 16, 0, on.lead ? 1 : .6);
  if (b === 0 && on.lead) add('impact', 0, 8, song.root);
  if (b === X.bars - 2 && next.on.lead) add('riser', 0, 32, 0);
  return out;
}
