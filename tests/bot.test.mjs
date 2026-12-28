import test from 'node:test';
import assert from 'node:assert/strict';
import { solve, pick, limitFor, prepare, search, forget, workDone, CAP, OVER_SPARE, FOUR_SPARE, FOUR_TILES, PREP_WORK } from '../src/bot.js';
import { makeAttempt, boardFor, difficulty, forceBoard } from '../src/levels.js';
import { validSave, rngFor } from '../src/core.js';
import { TEMPLATES } from '../src/layouts.js';

test('limit eases from the 4th fail, capped at +40%', () => {
  assert.equal(limitFor(20, 0), Math.ceil(20 * 1.3 + 1));           // difficulty 0: 1.3 x need
  assert.equal(limitFor(20, 0, 1), Math.ceil(20 * 1.1 + 1));        // difficulty 1: 1.1 x need
  assert.equal(limitFor(20, 0, .5), Math.ceil(20 * 1.2 + 1));
  assert.ok(limitFor(40, 0, 1) > 40);                                // always above the bot's need
  assert.equal(limitFor(20, 2), limitFor(20, 0));
  assert.equal(limitFor(20, 3), Math.ceil((20 * 1.3 + 1) * 1.1));   // easing from the 3rd fail
  assert.equal(limitFor(20, 20), Math.ceil((20 * 1.3 + 1) * 1.4));
  assert.equal(limitFor(2, 0), 10);
  assert.equal(limitFor(2, 3), 11);
});

test('solve is deterministic and does not touch its input', () => {
  const S = makeAttempt(5), copy = JSON.stringify(S);
  assert.equal(solve(S, 1), solve(S, 1));
  assert.equal(JSON.stringify(S), copy);
});

test('levels 1 to 60 are prepared, valid and beatable within the limit', () => {
  const t0 = Date.now();
  for (let l = 1; l <= 60; l++) {
    const S = prepare(l);
    assert.ok(validSave(S), `level ${l}`);
    assert.ok(Number.isFinite(S.need) && S.need <= CAP, `level ${l} need ${S.need}`);
    assert.ok(S.limit >= S.need && S.moves === S.limit, `level ${l}`);
    assert.equal(S.nice, true);
  }
  console.log(`prepared 60 levels in ${Date.now() - t0} ms`);
});

test('pick never reads the future refills: the seed does not change the move', () => {
  for (const l of [1, 10, 25]) {
    const S1 = makeAttempt(l), S2 = JSON.parse(JSON.stringify(S1));
    S2.seed = S1.seed + 12345;
    assert.deepEqual(pick(S1, rngFor(1, 19)), pick(S2, rngFor(1, 19)), `level ${l}`);
  }
});

test('a retry never gets fewer moves than the first try, and easing adds', () => {
  for (const l of [5, 17, 30]) {
    const base = prepare(l, 0).limit;
    for (let f = 1; f <= 6; f++) assert.ok(prepare(l, f).limit >= base, `level ${l} fails ${f}`);
    assert.ok(prepare(l, 4).limit > base, `level ${l} easing`);
  }
});

test('an overload level gets OVER_SPARE moves on top', () => {
  const S = prepare(11, 0);
  assert.equal(S.over, true);
  assert.equal(S.limit, limitFor(S.need, 0, difficulty(11)) + OVER_SPARE);
});

test('a normal 4-colour level gets FOUR_SPARE moves on top, other levels none', () => {
  let four = 0, other = 0;
  for (let l = 1; l <= 25; l++) {
    const S = prepare(l, 0);
    if (S.over) continue;
    assert.equal(S.limit, limitFor(S.need, 0, difficulty(l)) + (S.k === 4 ? FOUR_SPARE : 0), `level ${l}`);
    if (S.k === 4) four++; else other++;
  }
  assert.ok(four && other);
  const l = 19, S = prepare(l, 6);   // easing to 3 colours keeps the spare moves
  assert.equal(S.k, 3);
  assert.equal(S.limit, limitFor(S.need, 6, difficulty(l)) + FOUR_SPARE);
});

test('a normal 4-colour level asks for at most FOUR_TILES goal tiles per move, the same on every retry', () => {
  const tiles = S => S.goals.filter(g => g.kind === 'tiles').map(g => g.need), sum = a => a.reduce((x, y) => x + y, 0);
  const S = prepare(111, 0);   // two goals, 244 tiles before the cap
  assert.ok(sum(tiles(S)) <= FOUR_TILES * S.limit && sum(tiles(S)) > FOUR_TILES * S.limit - 3);
  assert.deepEqual(tiles(prepare(111, 4)), tiles(S));
  assert.deepEqual(tiles(prepare(19, 0)), [76]);   // under the cap: unchanged
});

test('without help a retry never gets easier, but the losses still count', () => {
  for (const l of [3, 19]) {
    const first = prepare(l, 0);
    for (const f of [3, 6, 12]) {
      const S = prepare(l, f, 1, false);
      assert.equal(S.limit, first.limit); assert.equal(S.k, first.k); assert.equal(S.fails, f);
      assert.ok(prepare(l, f, 1).limit > S.limit);
    }
  }
});

test('a retry keeps the level layout and goals', () => {
  const locks = S => S.grid.flatMap((x, i) => x && x.lock ? [i] : []);
  for (let l = 55; l <= 60; l++) {
    const b = prepare(l, 0);
    for (let f = 1; f <= 6; f++) {
      const S = prepare(l, f), id = `level ${l} fails ${f}`;
      assert.equal(S.salt, b.salt, id); assert.equal(S.drop, b.drop, id); assert.equal(S.n, b.n, id);
      assert.deepEqual(S.enc, b.enc, id); assert.deepEqual(locks(S), locks(b), id);
      assert.deepEqual(S.goals, b.goals, id); assert.ok(S.limit >= b.limit, id);
    }
  }
});

test('every deal of a level gets the same move limit and its own board', () => {
  for (const l of [3, 12, 25]) {
    const boards = new Set(), limits = new Set();
    for (let p = 0; p < 10; p++) { const S = prepare(l, 0, p); limits.add(S.limit); boards.add(S.grid.map(x => x?.t).join()) }
    assert.equal(limits.size, 1, `level ${l} limits`);
    assert.ok(boards.size >= 8, `level ${l} boards ${boards.size}`);
  }
});

test('bot wins template levels on their own template', () => {
  for (const l of [11, 19, 25, 30, 58]) {
    const S = prepare(l);
    assert.equal(boardFor(l).kind, 'template', `level ${l}`);
    assert.equal(S.board, boardFor(l).name, `level ${l}`);
    // finished, and near the effort target 8 + 14 d (spikes may run over)
    assert.ok(Number.isFinite(S.need) && S.need <= 1.5 * (8 + 14 * difficulty(l)), `level ${l} need ${S.need}`);
  }
});

test('fallback order: drop on the own template up to 0.5, then a lower template, then a square', () => {
  const tried = [];
  const f = search(25, S => { tried.push(`${S.board} ${S.drop}`); return Infinity });
  const seen = [...new Set(tried)], own = boardFor(25).name, low = boardFor(25, 1).name;
  assert.equal(seen[0], `${own} 0`);
  assert.equal(seen.indexOf(`${own} 0.5`) + 1, seen.indexOf(`${low} 0`));
  assert.ok(!seen.includes(`${own} 0.6`) && !seen.includes(`${low} 0.6`));
  assert.ok(seen.indexOf(`${low} 0.5`) < seen.findIndex(x => x.startsWith('square')));
  assert.equal(f.fb, 2);
  // a passing run stops at the first board
  assert.equal(search(25, () => 20).fb, 0);
});

test('bot finishes drop levels on their own template', () => {
  const levels = [];
  for (let l = 21; l <= 150 && levels.length < 4; l++) if (TEMPLATES.find(t => t.name === boardFor(l).name)?.tags.includes('drop') && !levels.some(x => boardFor(x).name === boardFor(l).name)) levels.push(l);
  assert.ok(levels.length >= 3, `${levels}`);
  for (const l of levels) {
    const S = prepare(l);
    assert.equal(S.board, boardFor(l).name, `level ${l}`);
    assert.ok(S.goals.some(g => g.kind === 'drop'), `level ${l}`);
    assert.ok(Number.isFinite(S.need) && S.need < CAP, `level ${l} need ${S.need}`);
  }
});

test('prepare stays within the work budget on a cascade-heavy board', () => {
  // canal on level 266 (a 2-colour overload breather): every candidate move cascades long; it took about 110 s unbounded
  forceBoard({ kind: 'template', name: 'canal', mirror: false });
  try {
    forget();
    const w = workDone(), S = prepare(266), spent = workDone() - w;
    assert.ok(spent <= 1.25 * PREP_WORK, `work ${spent}`);   // the budget, plus at most part of one game past it
    assert.ok(S.over && S.need > 0 && S.need < CAP && S.limit > S.need);
  } finally { forceBoard(null); forget() }
});
