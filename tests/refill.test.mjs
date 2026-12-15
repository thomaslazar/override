import test from 'node:test';
import assert from 'node:assert/strict';
import { move, refillWeights, pressure, setsUp, spawnColour } from '../src/core.js';
import { mk } from './helpers.mjs';

const rows = ['. B C D', 'A E F B', 'A C D E', 'B D E F'];

test('neutral refill weighs every colour 1', () => {
  const S = mk(rows, { nice: false });
  assert.deepEqual(refillWeights(S, 0), [1, 1, 1, 1, 1, 1]);
});

test('helpful refill never weighs a colour below 1', () => {
  const S = mk(rows, { nice: true, goals: [{ kind: 'tiles', t: 2, need: 10, got: 0 }] });
  const w = refillWeights(S, 0);
  assert.ok(w.every(x => x >= 1));
  assert.ok(w[2] >= 1.5, 'goal colour gets B');
});

test('a goal colour missing from the board spawns far more often', () => {
  const none = mk(['. B A D', 'A E F B', 'A B D E', 'B D E F'], { nice: true, goals: [{ kind: 'tiles', t: 2, need: 10, got: 0 }] });
  assert.equal(refillWeights(none, 0)[2], 1 + 0.5 + 2, 'no C on the board: B plus the whole scarcity boost');
  const enough = mk(rows, { nice: true, goals: [{ kind: 'tiles', t: 2, need: 1, got: 0 }] });
  assert.equal(refillWeights(enough, 0)[2], 1 + 1.5 + 0.5, 'two C on the board for one more needed: near pair and B, no boost');
  assert.deepEqual(refillWeights(mk(rows, { nice: false, goals: [{ kind: 'tiles', t: 2, need: 10, got: 0 }] }), 0), [1, 1, 1, 1, 1, 1], 'the bot (nice off) gets no help');
});

test('direct matches get no bias, near pairs do', () => {
  const S = mk(rows, { nice: true });
  assert.equal(setsUp(S, 0, 0), false, 'A at 0 completes A A A down: direct match, no bias');
  assert.equal(setsUp(S, 0, 1), true, 'B next to B is a pair');
  assert.equal(setsUp(S, 0, 5), false);
});

test('pressure is 0 on schedule and grows when behind', () => {
  const S = mk(rows, { nice: true, limit: 20, moves: 10, goals: [{ kind: 'tiles', t: 0, need: 10, got: 5 }] });
  assert.equal(pressure(S), 0);
  S.goals[0].got = 0;
  assert.ok(pressure(S) > 0.9);
  S.limit = 0;
  assert.equal(pressure(S), 0, 'no limit (bot): no pressure');
});

test('spawnColour is seeded and advances the counter', () => {
  const a = mk(rows, { seed: 9 }), b = mk(rows, { seed: 9 });
  const xs = [0, 0, 0].map(() => spawnColour(a, 0)), ys = [0, 0, 0].map(() => spawnColour(b, 0));
  assert.deepEqual(xs, ys);
  assert.equal(a.spawns, 3);
  assert.ok(xs.every(t => t >= 0 && t < 6));
});


test('a refill that makes a line survives about DAMP of the time (shown by a second wave)', () => {
  let cascaded = 0, n = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const S = mk(['A A B A A', 'C C A C C', 'B C A B C', 'C B C C B', 'B C B C B'], { k: 3, seed });
    const r = move(S, 2, 7);
    if (!r.ok) continue;
    n++;
    if (r.steps.filter(s => s.k === 'wave').length > 1) cascaded++;
  }
  assert.ok(n > 100);
  assert.ok(cascaded / n > 0.02 && cascaded / n < 0.3);
});

test('spawn records carry the final colour of the tile', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const S = mk(['A A B A A', 'C C A C C', 'B C A B C', 'C B C C B', 'B C B C B'], { k: 3, seed });
    const r = move(S, 2, 7);
    if (!r.ok) continue;
    const spawns = r.steps.filter(s => s.k === 'fall').flatMap(s => s.spawns);
    for (const { tile } of spawns) {
      const x = S.grid.find(g => g && g.id === tile.id);
      if (x) assert.equal(x.t, tile.t);
    }
  }
});

test('damp keeps the colour when no colour avoids a line (k=2)', () => {
  // every cell of column 2 sits between pairs of both colours, so any refill there makes a line
  let kept = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const S = mk(['B B A A A', 'A A B B B', 'B B A A A', 'A A A B B', 'B B B A A'], { k: 2, seed });
    const r = move(S, 14, 13);
    if (!r.ok) continue;
    const spawns = r.steps.filter(s => s.k === 'fall').flatMap(s => s.spawns);
    for (const { tile } of spawns) {
      const x = S.grid.find(g => g && g.id === tile.id);
      if (x) { assert.equal(x.t, tile.t); kept++ }
    }
  }
  assert.ok(kept > 0);
});
