import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackOf, songFor, styleFor, leadMidi, inKey, thinBass, barPlan, STYLES, STEPS, SCALES, GUITAR } from '../src/music.js';

const L = Array.from({ length: 300 }, (_, i) => i + 1);
test('one track per block of five levels, breather to spike', () => {
  assert.deepEqual([1, 5, 6, 10, 11, 30, 31].map(trackOf), [1, 1, 2, 2, 3, 6, 7]);
});
test('same level, same track', () => { for (const l of [1, 7, 150]) assert.deepEqual(songFor(l), songFor(l)) });
test('neighbouring levels never share the main style', () => { for (const l of L) assert.notEqual(styleFor(l), styleFor(l + 1)) });
test('songFor uses styleFor and every style shows up', () => {
  for (const l of L) assert.equal(songFor(l).style, styleFor(l));
  for (const s of STYLES) assert.ok(L.some(l => styleFor(l) === s));
});
test('no square waves, anywhere', () => { for (const l of L) assert.ok(!JSON.stringify(songFor(l)).includes('square')) });
test('shape: intro, 4 to 6 sections, bar lengths, loop', () => {
  for (const l of L) {
    const s = songFor(l), [intro, ...rest] = s.sections;
    assert.equal(intro.bars, 2);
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
    for (const k of ['kick', 'snare', 'hat', 'open', 'metal', 'bass']) assert.equal(s.pat[k].length, STEPS);
    assert.equal(s.pat.lead.length, 3);
    for (const v of s.pat.lead) { assert.equal(v.length, STEPS); v.forEach((x, i) => x && assert.ok(x.len >= 1 && i + x.len <= STEPS)) }
    assert.ok(s.pat.guitar.length >= 1 && s.pat.guitar.length <= 2);
    for (const v of s.pat.guitar) { assert.equal(v.length, STEPS); for (const g of v) if (g) assert.ok(['note', 'chord'].includes(g.k) && g.n >= 0 && g.n <= 12) }
    for (const x of s.sections) if (x.layers.guitar) for (const g of [].concat(x.gtr)) assert.ok(s.pat.guitar[g]?.some(Boolean));
    assert.equal(s.prog.length, s.chords.length);
    for (const c of s.chords) for (const m of c) assert.ok(m >= 24 && m <= 96);
  }
});
test('form: the lead states its theme early and comes back, no drop, a guitar in every drum section or none, never with the pad', () => {
  for (const l of L) {
    const s = songFor(l), S = s.sections;
    let bar = 0, first = -1; for (const x of S) { if (x.layers.lead && first < 0) first = bar; bar += x.bars }
    assert.ok(first >= 0 && first <= 14, `level ${l}: lead from bar ${first}`);
    assert.ok(S.slice(0, -1).filter(x => x.layers.lead).length >= 2, `level ${l}`);
    assert.ok(!S.some(x => x.name === 'drop' || x.half), `level ${l}`);
    const g = GUITAR && s.pat.guitar[0].some(Boolean);
    for (const x of S) { assert.ok(!(x.layers.guitar && x.layers.pad), `level ${l} ${x.name}`); if (x.name !== 'intro') assert.equal(!!x.layers.guitar, g && !!x.layers.kick, `level ${l} ${x.name}`) }
  }
});
test('sections differ: not every section has the same layers', () => {
  for (const l of L) assert.ok(new Set(songFor(l).sections.map(x => JSON.stringify(x.layers))).size >= 3);
});
test('styles sound different: industrial has guitar, noir in half time near the others\u2019 tempo', () => {
  const by = st => L.map(songFor).filter(s => s.style === st);
  assert.ok(by('industrial').every(s => s.sections.some(x => x.layers.guitar) === GUITAR));
  for (const s of by('noir')) assert.ok(s.bpm >= 100 && s.bpm <= 116 && s.feel === 'half', `level ${s.level}`);
});
test('intro: two bars, no kick in its first bar, the filter opening', () => {
  for (const l of L) {
    const [x] = songFor(l).sections;
    assert.ok(!x.layers.kick || x.enter?.kick >= 1);
    assert.ok(Array.isArray(x.cut) && x.cut[0] < x.cut[1]);
  }
});
const onsets = v => v.flatMap((x, i) => x ? [i] : []);
test('lead: chord tones on the beat in most bars', () => {
  let bars = 0, good = 0;
  for (const l of L) {
    const s = songFor(l), sc = SCALES[s.scale], tonic = [0, 2, 4].map(k => (s.root + sc[k]) % 12);
    for (const v of s.pat.lead) s.chords.forEach((ch, c) => {
      const pcs = ch.map(m => m % 12), beat = [0, 4, 8, 12].filter(i => v[i]).map(i => leadMidi(s, c, v[i].d) % 12);
      bars++; if (beat.every(m => pcs.includes(m) || tonic.includes(m))) good++;
    });
  }
  assert.ok(good / bars > .9, `${good} of ${bars}`);
});
test('lead: at most two onsets per bar off the 8th grid, and the three lines differ in rhythm', () => {
  for (const l of L) {
    const v = songFor(l).pat.lead;
    for (const b of v) assert.ok(onsets(b).filter(i => i % 2).length <= 2, `level ${l}`);
    assert.equal(new Set(v.map(b => String(onsets(b)))).size, 3, `level ${l}`);
  }
});
test('lead sits on the bass: on-grid onsets land on bass hits when the bass repeats each half bar', () => {
  for (const l of L) {
    const s = songFor(l), hits = s.pat.bass.flatMap((x, i) => x !== null && s.pat.bass[i ^ 8] !== null && i % 2 === 0 ? [i] : []);
    if (hits.length < 4 || !hits.includes(0)) continue;
    for (const b of s.pat.lead.slice(0, 2)) for (const i of onsets(b)) if (i % 2 === 0) assert.ok(hits.includes(i), `level ${l} step ${i}`);
  }
});
test('inKey keeps notes in the key and moves them down at most two semitones', () => {
  for (const s of L.map(songFor)) for (let m = 30; m < 60; m++) {
    const k = inKey(s, m), pc = (((k - s.root) % 12) + 12) % 12;
    assert.ok(SCALES[s.scale].includes(pc) && m - k >= 0 && m - k <= 2, `level ${s.level} ${m}`);
  }
  assert.equal(inKey({ root: 36, scale: 'phrygian' }, 38), 37);   // D in C phrygian is Db
});

test('guitar hits sit on the bass’s notes or beats 1 and 3, on the 8ths when the bass only holds long notes', () => {
  for (const s of L.map(songFor)) {
    const sparse = s.pat.bass.filter(x => x !== null).length < 4;
    for (const v of s.pat.guitar) v.forEach((g, i) => { if (g) assert.ok(sparse ? i % 2 === 0 : s.pat.bass[i] !== null || i % 8 === 0, `level ${s.level} step ${i}`) });
  }
});

test('the bass answers itself: bar two keeps the first half', () => {
  for (const s of L.map(songFor)) {
    assert.equal(s.pat.bass2.length, STEPS);
    assert.deepEqual(s.pat.bass2.slice(0, 8), s.pat.bass.slice(0, 8), `level ${s.level}`);
  }
});

test('a thinned bass keeps every other note, at least two when the bar has two', () => {
  assert.deepEqual(thinBass([0, null, 0, null, null, null, 0, null, null, null, null, null, 7, null, null, null]),
    [0, null, null, null, null, null, 0, null, null, null, null, null, null, null, null, null]);
  for (const s of L.map(songFor)) { const n = s.pat.bass.filter(v => v !== null).length;
    assert.equal(thinBass(s.pat.bass).filter(v => v !== null).length, Math.ceil(n / 2), `level ${s.level}`) }
});

test('the melody moves mostly by small steps: under 2% of its moves leap more than 9 semitones', () => {
  let big = 0, all = 0;
  for (const s of L.map(songFor)) for (const bar of s.pat.lead) { const ns = bar.filter(Boolean).map(x => leadMidi(s, 0, x.d));
    for (let i = 1; i < ns.length; i++) { all++; if (Math.abs(ns[i] - ns[i - 1]) > 9) big++ } }
  assert.ok(big / all < .02, `${big} of ${all}`);
});

test('the guitar plays the melody on some industrial tracks only', () => {
  const S = L.map(songFor);
  assert.ok(S.some(s => s.mix.gtrLead) && S.some(s => s.style === 'industrial' && !s.mix.gtrLead));
  for (const s of S) if (s.mix.gtrLead) assert.equal(s.style, 'industrial');
});

test('barPlan: what a bar plays (intro kick waits a bar, fills take the snare, odd bars answer, silent layers empty)', () => {
  for (const s of L.map(songFor)) for (const X of s.sections) for (let b = 0; b < X.bars; b++) {
    const Q = barPlan(s, X, b);
    for (const k of ['kick', 'snare', 'hat', 'open', 'metal', 'bass', 'lead', 'guitar']) assert.equal(Q[k].length, STEPS);
    if (!X.layers.bass) assert.ok(Q.bass.every(v => v === null));
    if (!X.layers.lead) assert.ok(Q.lead.every(v => v === null));
    if (X.enter?.kick && b === 0) assert.ok(Q.kick.every(v => !v));
    if (X.fill && b === X.bars - 1) { const f0 = X.fill.findIndex(v => v > 0); for (let i = f0; i < STEPS; i++) assert.equal(Q.snare[i], X.fill[i]) }
    if (X.bass === 'full' && X.layers.bass) assert.deepEqual(Q.bass, b % 2 ? s.pat.bass2 : s.pat.bass);
  }
});

test('industrial bass sits on the 8ths, with at most a 16th lead-in on the last step', () => {
  for (const s of L.map(songFor).filter(s => s.style === 'industrial')) for (const v of [s.pat.bass, s.pat.bass2])
    v.forEach((x, i) => { if (x !== null) assert.ok(i % 2 === 0 || i === 15, `level ${s.level} step ${i}`) });
});

test('industrial bass lines vary and rest', () => {
  const ind = L.map(songFor).filter(s => s.parts.bass === 'industrial');
  assert.ok(new Set(ind.map(s => s.pat.bass.join())).size >= ind.length / 2);
  for (const s of ind) assert.ok(s.pat.bass.filter(x => x !== null).length <= 10, `level ${s.level}`);
});

test('guitar riffs vary', () => {
  for (const s of L.map(songFor).filter(s => s.pat.guitar.some(v => v.some(Boolean))))
    assert.ok(new Set(s.pat.guitar.map(v => JSON.stringify(v))).size >= 2, `level ${s.level}`);
});
test('instruments vary per track', () => {
  const g = L.map(songFor).filter(s => s.pat.guitar.some(v => v.some(Boolean)));
  assert.ok(new Set(g.map(s => s.mix.gtrTone)).size >= 50);
  for (const l of L) { const M = songFor(l).mix;
    for (const k of ['gtrGain', 'gtrTone', 'gtrVerb', 'gtrDelay', 'gtrChorus', 'bassCut', 'bassDrive', 'bassEnv', 'leadVoices', 'detune', 'leadCut', 'leadEnv', 'leadGlide', 'padCut', 'padVoices', 'padAttack', 'padSpread', 'padLfo', 'padRate', 'kickPitch', 'kickDecay', 'snareTone', 'hatDecay'])
      assert.ok(Number.isFinite(M[k]), k);
    assert.ok(M.gtrTone >= 3500 && M.gtrTone <= 6000 && M.gtrMid.length === 2);
    for (const k of ['bassWave', 'leadWave', 'padWave']) assert.ok(['sawtooth', 'triangle', 'sine'].includes(M[k]));
  }
});
test('fills: null or one bar long, and at least two different ones per track', () => {
  for (const l of L) {
    const S = songFor(l).sections;
    for (const x of S) assert.ok(x.fill === null || (x.fill.length === STEPS && x.fill.some(v => v > 0)));
    assert.ok(new Set(S.filter(x => x.fill).map(x => String(x.fill))).size >= 2, `level ${l}`);
  }
});
