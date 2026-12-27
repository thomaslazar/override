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
    const e = bars(s), drums = b => e[b].filter(x => ['kick', 'snare', 'tom', 'metal'].includes(x.i));
    for (let b = 1; b < s.bars; b++) {
      const border = !sectionAt(s, b).b;   // metal is a fill hit only there, elsewhere it is the pattern's
      if (!drums(b - 1).some(x => x.s >= 13 && (border || x.i !== 'metal'))) continue;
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
  assert.doesNotMatch(JSON.stringify([LEADS, KITS]), /square|clipped/);
});

test('hooks rarely repeat', () => {
  for (const style of STYLES) {
    const n = new Set(SONGS.filter(s => s.style === style).map(s => JSON.stringify(s.hook))).size;
    assert.ok(n >= 190, `${style}: ${n} different hooks of ${N}`);
  }
});

/* ---------- drums ---------- */
const FIRST = SONGS.filter(s => s.seed <= 60);
const pat = str => [...str.replace(/ /g, '')].map(c => c === 'X' ? 1 : c === 'x' ? .7 : c === 'o' ? .35 : 0);
const among = (p, list) => list.some(x => String(pat(x)) === String(p));
const hits = (e, i) => e.filter(x => x.i === i);
const FILL = {   // [instrument, step, n, v]
  futurepop: [0, 1, 2, 3].map(k => ['snare', 12 + k, 57 - 3 * k, .55 + .12 * k]),
  darkelectro: [['tom', 12, 50, .8], ['tom', 14, 45, 1]],
  darksynth: [0, 1, 2, 3, 4, 5].map(k => ['tom', 10 + k, 62 - 3 * k, .5 + .09 * k]),
  industrial: [['metal', 12, 0, .8], ['metal', 14, 0, 1], ['snare', 15, 0, .8]],
};
FILL.ebm = FILL.futurepop;

test('a section with lead has its own hat pattern', () => {
  for (const s of FIRST) {
    ok(String(s.P.hat) !== String(s.P.hat2), s, 'same hat twice');
    for (let b = 0; b < s.bars; b++) {
      const { X } = sectionAt(s, b);
      if (!X.on.hat) continue;
      const p = X.on.lead ? s.P.hat2 : s.P.hat, ghosts = s.style === 'futurepop' && X.on.lead === 2, got = hits(events(s, b), 'hat');
      assert.deepEqual(got.map(x => x.s), [...p.keys()].filter(i => ghosts || p[i]), at(s, `hat steps, bar ${b}`));
      if (s.style !== 'noir') assert.deepEqual(got.map(x => x.v), got.map(x => p[x.s] || .2), at(s, `hat levels, bar ${b}`));
    }
  }
});

test('the fill of each style, with the pattern resting under it', () => {
  let builds = 0;
  for (const s of FIRST) for (let b = 0; b < s.bars; b++) {
    const { X, b: k, next, prev } = sectionAt(s, b);
    if (s.style === 'noir' || k !== X.bars - 1 || !next.on.kick || (X.on.lead && X.bars < 8)) continue;
    const fill = FILL[s.style], from = X.on.roll ? 12 : fill[0][1];   // a build has no fill: its drums play up to step 12
    const got = events(s, b).filter(x => ['kick', 'snare', 'tom', 'metal'].includes(x.i) && x.s >= from && !(X.on.roll && x.i === 'snare'));
    const want = X.on.roll ? [] : fill.map(([i, step, n, v]) => [i, step, n, v * (prev ? 1 : .6)]);
    assert.deepEqual(got.map(x => [x.i, x.s, x.n, x.v]), want, at(s, `fill, bar ${b}`));
    if (s.style === 'darksynth' && X.on.roll && X.on.kick && s.P.kick[10]) { ok(hits(events(s, b), 'kick').some(x => x.s === 10), s, `no step-10 kick in the build, bar ${b}`); builds++; }
  }
  assert.ok(builds, 'no darksynth build with a step-10 kick');
});

test('only dark electro and darksynth have toms', () => {
  for (const s of FIRST) if (!['darkelectro', 'darksynth'].includes(s.style)) ok(!bars(s).some(e => hits(e, 'tom').length), s, 'tom');
});

test('dark electro beats', () => {
  const songs = FIRST.filter(s => s.style === 'darkelectro');
  for (const x of ['X... X... X... X...', 'X... X... X... X.x.']) assert.ok(songs.some(s => among(s.P.kick, [x])), x);
  for (const s of songs) ok(among(s.P.snare, ['.... X... .... X...', '.... .... X... ....']), s, 'snare');
});

test('every second industrial song is half-time', () => {
  const kicks = ['X... ..x. .... ..x.', 'X..x .... .... X...'];
  for (const s of FIRST) {
    ok(s.half === (s.style === 'industrial' && s.seed % 2 === 0), s, 'half');
    if (!s.half) continue;
    ok(among(s.P.kick, kicks) && among(s.P.snare, ['.... .... X... ....']), s, 'half-time beat');
  }
  for (const x of kicks) assert.ok(FIRST.some(s => s.half && among(s.P.kick, [x])), x);
});

test('noir swings and plays unevenly, the same every time', () => {
  for (const s of FIRST) {
    if (s.style !== 'noir') { ok(s.swing === .5, s, 'swing'); continue; }
    ok(s.swing >= .54 && s.swing <= .58, s, 'swing range');
    const seen = new Set();
    for (let b = 0; b < s.bars; b++) {
      const { X } = sectionAt(s, b), e = events(s, b);
      assert.deepEqual(events(s, b), e, at(s, `bar ${b} differs on the second call`));
      for (const i of ['hat', 'snare']) for (const x of hits(e, i)) {
        const k = x.v / (i === 'snare' ? s.P.snare : X.on.lead ? s.P.hat2 : s.P.hat)[x.s];
        if (i === 'hat' && !X.on.hat) continue;   // fading in or out
        ok(k >= .8 - 1e-9 && k <= 1 + 1e-9, s, `${i} level`);
        seen.add(k.toFixed(3));
      }
    }
    ok(seen.size > 20, s, 'level never moves');
  }
});

test('breaks and builds keep a held bass note', () => {
  for (const s of SONGS) for (let b = 0; b < s.bars; b++) {
    const { X, i } = sectionAt(s, b);
    if (i && !X.on.bass) ok(events(s, b).some(x => x.i === 'bass' && x.s === 0 && x.len === STEPS), s, `no held bass at bar ${b}`);
  }
});
