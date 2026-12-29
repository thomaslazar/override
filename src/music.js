// The tracks: one song per block of five levels (breather to spike). Pure: no DOM, no audio. compose.js writes the notes,
// audio.js plays them, lanes() is what the Music page draws.
import { rngFor } from './core.js';
import { compose, events, STEPS } from './compose.js';

export { STEPS };
export const BLOCK = 5, trackOf = level => Math.ceil(level / BLOCK);   // levels 1 to 5 track 1, 6 to 10 track 2: the song keeps looping across a block

// Every six tracks hold all six styles once, so the n-th six hold song n of each style.
const FIRST = ['futurepop', 'darkelectro', 'darksynth', 'ebm', 'noir', 'industrial'];
const shuffled = six => {
  if (!six) return [...FIRST];
  const a = [...FIRST], r = rngFor(six, 59);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
export function styleFor(track) {
  const six = Math.floor((track - 1) / 6), a = shuffled(six);
  if (six && a[0] === shuffled(six - 1)[5]) [a[0], a[1]] = [a[1], a[0]];   // neighbours differ; this never moves a six's last style
  return a[(track - 1) % 6];
}
export const songFor = track => ({ ...compose(styleFor(track), Math.ceil(track / 6)), level: track, id: track });

// One bar for the Music page: how loud each lane plays on each step, 0 to 1. lead2 only doubles the lead, effects have no lane.
export const LANES = ['kick', 'snare', 'hat', 'open', 'metal', 'bass', 'arp', 'chords', 'lead'];
const LANE = { ...Object.fromEntries(LANES.map(k => [k, k])), tom: 'snare', stab: 'chords', pad: 'chords', choir: 'chords', soft: 'lead' };
export function lanes(song, bar) {
  const out = Object.fromEntries(LANES.map(k => [k, Array(STEPS).fill(0)]));
  for (const { i, s, v } of events(song, bar)) { const lane = out[LANE[i]]; if (lane) lane[s] = Math.max(lane[s], v); }
  return out;
}
