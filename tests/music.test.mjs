import { test } from 'node:test';
import assert from 'node:assert/strict';
import { songFor, styleFor, STYLES, STEPS, SCALES } from '../src/music.js';

const L = Array.from({ length: 300 }, (_, i) => i + 1);
test('same level, same track', () => { for (const l of [1, 7, 150]) assert.deepEqual(songFor(l), songFor(l)) });
test('neighbouring levels never share the main style', () => { for (const l of L) assert.notEqual(styleFor(l), styleFor(l + 1)) });
test('songFor uses styleFor and every style shows up', () => {
  for (const l of L) assert.equal(songFor(l).style, styleFor(l));
  for (const s of STYLES) assert.ok(L.some(l => styleFor(l) === s));
});
test('blends happen', () => assert.ok(L.some(l => new Set(Object.values(songFor(l).parts)).size > 1)));
test('no square waves, anywhere', () => { for (const l of L) assert.ok(!JSON.stringify(songFor(l)).includes('square')) });
test('shape: intro, 4 to 6 sections, bar lengths, loop', () => {
  for (const l of L) {
    const s = songFor(l), [intro, ...rest] = s.sections;
    assert.ok(intro.bars === 1 || intro.bars === 2);
    assert.ok(rest.length >= 4 && rest.length <= 6);
    for (const x of rest) assert.ok(x.bars === 4 || x.bars === 8);
    assert.ok(s.loop >= 1 && s.loop < s.sections.length);
    const secs = s.sections.slice(1).reduce((a, x) => a + x.bars, 0) * 4 * 60 / s.bpm;
    assert.ok(secs >= 50 && secs <= 140, `level ${l}: ${secs}s`);
  }
});
test('ranges', () => {
  for (const l of L) {
    const s = songFor(l);
    assert.ok(Number.isInteger(s.bpm) && s.bpm >= 80 && s.bpm <= 150);
    assert.ok(s.root >= 28 && s.root <= 47 && SCALES[s.scale]);
    for (const k of ['kick', 'snare', 'hat', 'open', 'metal', 'bass', 'guitar']) assert.equal(s.pat[k].length, STEPS);
    for (const v of s.pat.lead) assert.equal(v.length, STEPS);
    for (const c of s.chords) for (const m of c) assert.ok(m >= 24 && m <= 96);
  }
});
test('sections differ: not every section has the same layers', () => {
  for (const l of L) assert.ok(new Set(songFor(l).sections.map(x => JSON.stringify(x.layers))).size >= 3);
});
test('styles sound different: industrial has guitar, noir runs slower than darksynth', () => {
  const by = st => L.map(songFor).filter(s => s.style === st);
  assert.ok(by('industrial').every(s => s.sections.some(x => x.layers.guitar)));
  const avg = a => a.reduce((x, s) => x + s.bpm, 0) / a.length;
  assert.ok(avg(by('noir')) < avg(by('darksynth')));
});
test('fills: null or one bar long, and at least two different ones per track', () => {
  for (const l of L) {
    const S = songFor(l).sections;
    for (const x of S) assert.ok(x.fill === null || (x.fill.length === STEPS && x.fill.some(v => v > 0)));
    assert.ok(new Set(S.filter(x => x.fill).map(x => String(x.fill))).size >= 2, `level ${l}`);
  }
});
