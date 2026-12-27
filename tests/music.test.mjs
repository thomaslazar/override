import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trackOf, songFor, styleFor, lanes, LANES, STEPS } from '../src/music.js';
import { events, STYLES } from '../src/compose.js';

const T = Array.from({ length: 300 }, (_, i) => i + 1);

test('one track per block of five levels, breather to spike', () => {
  assert.deepEqual([1, 5, 6, 10, 11, 30, 31].map(trackOf), [1, 1, 2, 2, 3, 6, 7]);
});
test('the first six tracks', () => {
  assert.deepEqual(T.slice(0, 6).map(styleFor), ['futurepop', 'darkelectro', 'darksynth', 'ebm', 'noir', 'industrial']);
});
test('neighbours never share a style, every six tracks hold all six, in more than one order', () => {
  for (const t of T) assert.notEqual(styleFor(t), styleFor(t + 1), `track ${t}`);
  const sixes = Array.from({ length: 50 }, (_, k) => T.slice(k * 6, k * 6 + 6).map(styleFor));
  for (const six of sixes) assert.deepEqual([...six].sort(), [...STYLES].sort());
  assert.ok(new Set(sixes.map(String)).size > 40);
});
test('the n-th track of a style is its song number n; level and id are the track', () => {
  const n = {};
  for (const t of T.slice(0, 60)) {
    const s = songFor(t);
    n[s.style] = (n[s.style] ?? 0) + 1;
    assert.deepEqual([s.style, s.seed, s.level, s.id], [styleFor(t), n[s.style], t, t]);
  }
});
test('same track, same song', () => { for (const t of [1, 7, 150]) assert.deepEqual(songFor(t), songFor(t)); });
test('a very high track is a whole song, made quickly', () => {
  let s, ms = Infinity;
  for (let i = 0; i < 5; i++) { const t0 = performance.now(); s = songFor(1000); ms = Math.min(ms, performance.now() - t0); }   // the best of five: a busy machine must not fail it
  assert.ok(ms < 100, `${ms} ms`);
  for (let b = 0; b < s.bars; b++) for (const e of events(s, b)) assert.ok(Number.isFinite(e.v) && e.s >= 0 && e.s < STEPS);
});

test('lanes: 16 levels from 0 to 1 each', () => {
  for (const t of T.slice(0, 60)) {
    const s = songFor(t);
    for (let b = 0; b < s.bars + 8; b++) {
      const L = lanes(s, b);
      assert.deepEqual(Object.keys(L), LANES);
      for (const k of LANES) { assert.equal(L[k].length, STEPS); for (const v of L[k]) assert.ok(v >= 0 && v <= 1, `track ${t} bar ${b} ${k} ${v}`); }
    }
  }
});
test('lanes: they show what the player plays', () => {
  const s = songFor(1), bar = s.bars - 8, E = events(s, bar), L = lanes(s, bar);   // the last chorus
  for (const k of ['kick', 'bass', 'lead']) {
    const want = Array(STEPS).fill(0); for (const e of E) if (e.i === k) want[e.s] = e.v;
    assert.ok(want.some(Boolean), k); assert.deepEqual(L[k], want);
  }
  // toms count as snare, beds and stabs as chords, the quiet melody as the melody
  const folded = { tom: 'snare', stab: 'chords', pad: 'chords', choir: 'chords', soft: 'lead' }, seen = new Set();
  for (const t of T.slice(0, 12)) { const x = songFor(t); for (let b = 0; b < x.bars; b++) for (const e of events(x, b)) if (folded[e.i]) { seen.add(e.i); assert.ok(lanes(x, b)[folded[e.i]][e.s] >= e.v); } }
  assert.equal(seen.size, 5);
});

test('every style, scale, lane and section has its text', () => {
  const en = JSON.parse(readFileSync('lang/en.json', 'utf8')), ui = readFileSync('src/ui.js', 'utf8');
  const has = (kind, name) => { const key = `${kind}_${name.replaceAll(' ', '')}`; assert.ok(en[key], key); assert.ok(ui.includes(`t('${key}')`), key); };
  for (const k of LANES) has('lane', k);
  for (const s of T.slice(0, 60).map(songFor)) { has('style', s.style); has('scale', s.scale); for (const x of s.sections) has('sec', x.name); }
});
