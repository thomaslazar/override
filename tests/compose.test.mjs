// The composer's rules: every fault once found by ear, checked over many songs of every style.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compose, events, sectionAt, STYLES, STEPS, LEADS, KITS } from '../src/compose.js';

const N = 200;
const SONGS = STYLES.flatMap(style => Array.from({ length: N }, (_, i) => compose(style, i + 1)));
const INSTRUMENTS = ['kick', 'snare', 'tom', 'hat', 'open', 'metal', 'bass', 'arp', 'stab', 'pad', 'choir', 'lead', 'lead2', 'soft', 'crash', 'impact', 'riser'];
const LEAD_IDS = [...new Set(Object.values(LEADS).flat())];
const at = (s, what) => `${what}: ${s.style} song ${s.seed}`;
const ok = (cond, s, what) => { if (!cond) assert.fail(at(s, what)); };
const tunes = s => [['lead', s.hook], ['break tune', s.air]];
const bars = s => Array.from({ length: s.bars }, (_, b) => events(s, b));

test('bass', () => {
  for (const s of SONGS) {
    const pats = s.bass.map(p => p.map(x => x ? 'x' : '.').join(''));
    ok(pats[0].slice(0, 8) === pats[0].slice(8), s, 'irregular bass rhythm');
    ok(pats[0] === pats[1], s, 'second bass bar has other holes');
    ok(s.low.length, s, 'no bass octave');
    s.low.forEach((m, i) => ok(Math.abs(m - s.low[(i + 1) % 4]) <= 7, s, 'bass leap over a bar line'));
    ok(!s.bass.some(p => p.some((x, i) => i % 4 === 1 && x?.d)), s, 'bass jumps right after the beat');
    for (const p of s.bass) {
      for (let q = 0; q < STEPS; q += 4) ok(!(p[q + 1] || p[q + 3]) || p[q] || p[q + 2], s, 'bass only between the beats');
      // accents: a note higher or louder than both its neighbours, on the step right after a beat
      const on = p.map((x, i) => x && { ...x, i }).filter(Boolean);
      on.forEach((x, j) => {
        const a = on[(j - 1 + on.length) % on.length], b = on[(j + 1) % on.length];
        if (x.i % 4 !== 1) return;
        ok(!(x.d > a.d && x.d > b.d), s, 'bass high note after the beat');
        ok(!(x.v > a.v && x.v > b.v), s, 'bass loud note after the beat');
      });
    }
    s.P.kick.forEach((v, i) => ok(!(v === 1 && i % 4 && !s.bass[0][i] && s.bass[0].filter(Boolean).length > 4), s, 'off-beat kick the bass ignores'));
  }
});

test('arp', () => {
  for (const s of SONGS) {
    const f = s.arp.fig;
    f.forEach((d, i) => ok(d !== undefined && Math.abs(d - f[(i + 1) % f.length]) <= 5, s, 'arp plunge'));
    if (s.arp.every !== 1 || STEPS % f.length) continue;   // only a figure that fits the bar puts its top on the same spot every time
    const top = Math.max(...f);
    ok(f.some((d, i) => d === top && i % 4 !== 1), s, 'arp top always right after the beat');
  }
});

test('tunes', () => {
  for (const s of SONGS) {
    for (const [name, h] of tunes(s)) {
      const all = h.flat();
      ok(h.length === 8 && all.length >= 8, s, `${name} too thin`);
      for (const b of h) b.forEach((n, i) => {
        ok(n.s !== 15, s, `${name} stray 16th`);
        ok(n.len > 0 && n.s + n.len <= STEPS && !(b[i + 1] && n.s + n.len > b[i + 1].s), s, `${name} overlap or bad length`);
        ok(Number.isFinite(n.d) && n.d >= -1 && n.d <= 11, s, `${name} out of range`);
      });
      const strong = h.flatMap((b, i) => b.filter(n => n.s % 8 === 0 || n.len >= 4)
        .map(n => [0, 2, 4].includes((((n.d - s.prog[i % 4]) % 7) + 7) % 7)));
      ok(strong.filter(x => !x).length / strong.length <= .15, s, `${name} off the chord`);
      ok(all.slice(1).filter((n, i) => n.d === all[i].d).length / all.length <= .5, s, `${name} stuck on one note`);
      ok(h.filter(b => b.some(x => x.s === 0)).length >= 3, s, `${name} hardly ever on beat 1`);
    }
    if (s.shape === 'call') ok([0, 2, 4].every(b => s.hook[b][0].s === 0), s, 'call misses beat 1');
  }
});

test('section borders keep at least two instruments', () => {
  const passing = ['crash', 'impact', 'riser', 'tom', 'lead2'];
  for (const s of SONGS) {
    const e = bars(s), playing = b => new Set(e[b].map(x => x.i).filter(i => !passing.includes(i)));
    for (let b = 1; b < s.bars; b++) {
      if (sectionAt(s, b).b) continue;
      const after = playing(b);
      ok([...playing(b - 1)].filter(i => after.has(i)).length >= 2, s, `border at bar ${b}`);
    }
  }
});

test('drum rolls land on a beat', () => {
  for (const s of SONGS) {
    const e = bars(s), drums = b => e[b].filter(x => ['kick', 'snare', 'tom'].includes(x.i));
    for (let b = 1; b < s.bars; b++) {
      if (!drums(b - 1).some(x => x.s >= 13)) continue;
      ok(drums(b).some(x => x.s === 0) || e[b].some(x => x.i === 'crash'), s, `roll lands on nothing at bar ${b}`);
    }
  }
});

test('neighbouring songs share neither melody type nor chords', () => {
  for (const s of SONGS) {
    if (s.seed === 1) continue;
    const o = SONGS[SONGS.indexOf(s) - 1];
    for (const f of ['shape', 'prog']) ok(JSON.stringify(o[f]) !== JSON.stringify(s[f]), s, `neighbours share ${f}`);
  }
});

test('every note is valid, with every lead', () => {
  for (const s of SONGS) for (const lead of LEAD_IDS) {
    const z = { ...s, lead };
    let tune = 0;
    for (let b = 0; b < s.bars; b++) for (const e of events(z, b)) {
      const notes = [].concat(e.n);
      ok(INSTRUMENTS.includes(e.i) && e.v > 0 && e.len > 0 && e.s >= 0 && e.s < STEPS && notes.every(Number.isFinite), s, `${lead}: broken ${e.i} note`);
      if (e.i !== 'lead') continue;
      tune++;
      ok(notes.every(n => n >= 40 && n <= 100), s, `${lead}: tune out of range`);
    }
    ok(tune, s, `${lead}: no tune`);
  }
});

test('a song is the same every time', () => {
  for (const s of SONGS) if (s.seed % 20 === 1) assert.deepEqual(compose(s.style, s.seed), s, at(s, 'not repeatable'));
});

test('kits and leads come from the style, and nothing is a square wave', () => {
  for (const s of SONGS) {
    ok(LEADS[s.style].includes(s.lead), s, `lead ${s.lead}`);
    for (const [kind, id] of Object.entries(s.kit)) ok(KITS[s.style][kind]?.includes(id), s, `${kind} ${id}`);
    assert.deepEqual(Object.keys(s.kit), ['kick', 'snare', 'hat', 'metal'], at(s, 'kit'));
    assert.deepEqual(Object.keys(s.patch), ['bed', 'arp'], at(s, 'patch'));
    ok(!JSON.stringify(s).includes('square'), s, 'square wave');
  }
});

test('hooks rarely repeat', () => {
  for (const style of STYLES) {
    const n = new Set(SONGS.filter(s => s.style === style).map(s => JSON.stringify(s.hook))).size;
    assert.ok(n >= 190, `${style}: ${n} different hooks of ${N}`);
  }
});
