import test from 'node:test';
import assert from 'node:assert/strict';
import { hash, mulberry32, findGroups, specialOf, spotOf, lineAt, validMoves, hasMove, fillBoard, rngFor, openGoals } from '../src/core.js';
import { mk } from './helpers.mjs';

test('random is deterministic', () => {
  assert.equal(hash(1, 2, 3), hash(1, 2, 3));
  assert.notEqual(hash(1, 2, 3), hash(1, 2, 4));
  const a = mulberry32(7), b = mulberry32(7);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
});

test('a row of three is one group, no special', () => {
  const S = mk(['A A A B', 'B C D E', 'C D E F', 'D E F A']);
  const gs = findGroups(S);
  assert.equal(gs.length, 1);
  assert.deepEqual([...gs[0].cells].sort((a, b) => a - b), [0, 1, 2]);
  assert.equal(specialOf(gs[0], null), null);
});

test('L shape is one group and makes a logic bomb at the corner', () => {
  const S = mk(['A A A B', 'A C D E', 'A D E F', 'B E F C']);
  const gs = findGroups(S);
  assert.equal(gs.length, 1);
  assert.equal(gs[0].cells.size, 5);
  assert.equal(specialOf(gs[0], null), 'b');
  assert.equal(spotOf(gs[0], 'b', []), 0);
});

test('four in a line makes a worm: swipe decides, else the line', () => {
  const S = mk(['B A A A A', 'C D E F C', 'D E F C D', 'E F C D E', 'F C D E F']);
  const [g] = findGroups(S);
  assert.equal(specialOf(g, null), 'h');
  assert.equal(specialOf(g, 'v'), 'v');
  const V = mk(['A B C', 'A C D', 'A D E', 'A E F']);
  assert.equal(specialOf(findGroups(V)[0], null), 'v');
});

test('five in a line makes a zero-day; placement prefers the swapped cell', () => {
  const S = mk(['A A A A A', 'C D E F C', 'D E F C D', 'E F C D E', 'F C D E F']);
  const [g] = findGroups(S);
  assert.equal(specialOf(g, 'h'), 'z');
  assert.equal(spotOf(g, 'z', [3]), 3);
  assert.equal(spotOf(g, 'z', []), 2);
});

test('zero-days never match; worms and bombs match by colour', () => {
  const S = mk(['Z Z Z B', 'Ah A A C', 'C D E F', 'D E F C']);
  const gs = findGroups(S);
  assert.equal(gs.length, 1);
  assert.deepEqual([...gs[0].cells].sort((a, b) => a - b), [4, 5, 6]);
});

test('valid moves include matching swaps and any swap with a special', () => {
  const S = mk(['A B A', 'C A D', 'E F C']);
  const ms = validMoves(S).map(m => m.join('-'));
  assert.ok(ms.includes('1-4'), 'swapping B down makes A A A');
  const T = mk(['A B C', 'D Eh F', 'B C A']);
  assert.ok(hasMove(T), 'a special next to a tile is a move');
  const D = mk(['A B C', 'B C A', 'C A B'], { k: 3 });
  assert.equal(hasMove(D), false);
  assert.equal(lineAt(S, 0), false);
});

test('locked tiles and encrypted cells cannot be swapped', () => {
  const S = mk(['A B! A', 'C A D', 'E F C']);
  assert.ok(!validMoves(S).some(([a, b]) => a === 1 || b === 1));
});

test('fillBoard leaves no match and at least one move', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const S = mk(Array(8).fill('. . . . . . . .'), { k: 5 });
    S.enc[20] = 2; S.enc[43] = 1;
    fillBoard(S, rngFor(seed));
    assert.equal(findGroups(S).length, 0);
    assert.ok(hasMove(S));
    assert.equal(S.grid[20], null);
    assert.ok(S.grid.filter(Boolean).every(x => x.t >= 0 && x.t < 5));
  }
});
test('fillBoard ends with 2 and 3 colours, where a cell can rule out every colour', () => {
  for (const k of [2, 3]) for (let seed = 1; seed <= 30; seed++) {
    const S = mk(Array(9).fill('. . . . . . . . .'), { k });
    fillBoard(S, rngFor(seed));
    assert.equal(findGroups(S).length, 0);
    assert.ok(hasMove(S));
    assert.ok(S.grid.every(x => x && x.t >= 0 && x.t < k));
  }
});

import { move, reshuffle, won, lost, validMoves as vm, findGroups as fg, hasMove as hm } from '../src/core.js';
import { ids } from './helpers.mjs';

const wave = steps => steps.find(s => s.k === 'wave');
const idx = (S, r, c) => r * S.n + c;

test('a swap without a match is undone and costs nothing', () => {
  const S = mk(['A B C', 'D E F', 'B C A']);
  const before = ids(S), { ok, steps } = move(S, 0, 1);
  assert.equal(ok, false);
  assert.deepEqual(steps.map(s => s.k), ['swap', 'back']);
  assert.deepEqual(ids(S), before);
  assert.equal(S.moves, 30);
});

test('a sideways swipe that makes four makes a row worm on the landing cell', () => {
  // column 0 is A A B A; dragging the A at (2,1) left onto (2,0) makes four A vertically
  const S = mk(['A B C D', 'A C D B', 'B A D C', 'A D B C'], { k: 4 });
  const { ok, steps } = move(S, idx(S, 2, 1), idx(S, 2, 0));
  assert.ok(ok);
  assert.equal(S.moves, 29);
  const w = wave(steps);
  assert.deepEqual(w.created.map(c => [c.i, c.tile.s, c.tile.t]), [[idx(S, 2, 0), 'h', 0]]);
});

test('a special fires on any swap where it lands', () => {
  const S = mk(['A B C D', 'E Ah F B', 'C D E F', 'D E F A']);
  const { ok, steps } = move(S, idx(S, 1, 1), idx(S, 1, 2));
  assert.ok(ok);
  const w = wave(steps);
  assert.deepEqual(w.fired, [{ i: idx(S, 1, 2), s: 'h' }]);
  for (let c = 0; c < 4; c++) assert.ok(w.cleared.some(x => x.i === idx(S, 1, c)), 'row 1 cleared');
});

test('a chain of specials records blast depth: one deeper per special in the chain', () => {
  const S = mk(['A B C D', 'E Ah F Bv', 'C D E F', 'D E F A']);
  const { ok, steps } = move(S, idx(S, 1, 1), idx(S, 1, 2));
  assert.ok(ok);
  const w = wave(steps), d = i => w.depth?.[i] ?? 0;
  assert.equal(d(idx(S, 1, 2)), 0, 'the swapped special');
  assert.equal(d(idx(S, 1, 0)), 1, 'its row');
  assert.equal(d(idx(S, 1, 3)), 1, 'the worm it hits');
  for (const r of [0, 2, 3]) assert.equal(d(idx(S, r, 3)), 2, 'the worm’s column');
});

test('zero-day swapped with a tile clears that colour', () => {
  const S = mk(['C B C D', 'E Z C B', 'C D E F', 'D C F A'], { goals: [{ kind: 'tiles', t: 2, need: 99, got: 0 }] });
  const cs = S.grid.filter(x => x && x.t === 2).length;
  move(S, idx(S, 1, 1), idx(S, 1, 2));
  assert.ok(S.goals[0].got >= cs);
});

test('zero-day swapped with a tile that completes a line: the colour clears and the line still makes its special', () => {
  const S = mk(['B C A D', 'A A Z A', 'C D B E', 'D E F B']);
  const { ok, steps } = move(S, idx(S, 0, 2), idx(S, 1, 2));
  assert.ok(ok);
  const w = wave(steps);
  assert.ok(w.fired.some(f => f.s === 'z'), 'the zero-day fires');
  assert.deepEqual(w.created.map(c => [c.i, c.tile.s, c.tile.t]), [[idx(S, 1, 2), 'v', 0]]);   // the worm follows the swipe
});

test('zero-day cracks encrypted cells next to the tiles it clears, once each', () => {
  const S = mk(['C B C D', 'E Z C B', 'C D E F', '#2 C F A']);
  move(S, idx(S, 1, 1), idx(S, 1, 2));
  assert.equal(S.enc[idx(S, 3, 0)], 1);   // two cleared C neighbours, one hit
});

const comboCase = (rows, a, b) => { const S = mk(rows); const r = move(S, a, b); return { S, ...r, cleared: new Set(wave(r.steps).cleared.map(x => x.i)) } };

test('worm + worm clears a cross at the landing cell', () => {
  const { S, steps, cleared } = comboCase(['A B C D E', 'B C D E A', 'C Dh Ev A B', 'D E A B C', 'E A B C D'], 11, 12);
  assert.equal(steps.find(s => s.k === 'combo').kind, 'ww');
  for (let k = 0; k < 5; k++) { assert.ok(cleared.has(idx(S, 2, k))); assert.ok(cleared.has(idx(S, k, 2))) }
});

test('worm + bomb clears three rows and three columns', () => {
  const { S, cleared } = comboCase(['A B C D E', 'B C D E A', 'C Dh Eb A B', 'D E A B C', 'E A B C D'], 11, 12);
  for (let d = -1; d <= 1; d++) for (let k = 0; k < 5; k++) { assert.ok(cleared.has(idx(S, 2 + d, k))); assert.ok(cleared.has(idx(S, k, 2 + d))) }
});

test('bomb + bomb clears 5x5', () => {
  const { cleared } = comboCase(['A B C D E', 'B C D E A', 'C Db Eb A B', 'D E A B C', 'E A B C D'], 11, 12);
  assert.equal(cleared.size, 25);
});

test('zero-day + zero-day clears the whole board', () => {
  const { cleared } = comboCase(['A B C D', 'B Z Z A', 'C D A B', 'D A B C'], 5, 6);
  assert.equal(cleared.size, 16);
});

test('zero-day + worm turns every tile of the worm colour into a special', () => {
  const { steps } = comboCase(['A B C D', 'B Z Ch A', 'C D A B', 'D A C C'], 5, 6);
  const conv = steps.find(s => s.k === 'convert');
  assert.equal(conv.cells.length, 4, 'four plain C tiles converted');
  assert.ok(conv.cells.every(x => x.s === 'h' || x.s === 'v'));
});
test('two specials swapped into a match: the combo fires and the match counts too', () => {
  // the dragged rocket lands in a column of four D
  const { S, steps, cleared } = comboCase(['A B D C E', 'B C D E A', 'C Dr Er A B', 'A E D B C', 'E A B C D'], 11, 12);
  assert.equal(steps.find(s => s.k === 'combo').kind, 'rr');
  for (const i of [2, 7, 11, 12, 17]) assert.ok(cleared.has(i), `cell ${i}`);
  const w = wave(steps), made = w.created;
  assert.deepEqual(made.map(c => [c.i, c.tile.t, c.tile.s]), [[12, 3, 'h']]);
  assert.ok(!w.cleared.some(c => c.id === made[0].tile.id));
  assert.ok(!w.rockets.some(r => [2, 7, 17].includes(r.to)), 'rockets skip what the match clears');
  assert.equal(S.moves, 29);
});
test('a match inside a combo cracks the encrypted cells beside it', () => {
  // the cross clears row 2 and column 2 only; cell 1 is beside the match in column 2
  const { steps } = comboCase(['A #1 D C E', 'B C D E A', 'C Dh Ev A B', 'A E C B C', 'E A B C D'], 11, 12);
  assert.equal(steps.find(s => s.k === 'combo').kind, 'ww');
  assert.deepEqual(wave(steps).cracked.map(c => c.i), [1]);
});
test('a zero-day combo keeps the special its match makes', () => {
  const { steps } = comboCase(['A B D C E', 'B C D E A', 'C Db Z A B', 'A E D B C', 'E A B C D'], 12, 11);
  assert.equal(steps.find(s => s.k === 'combo').kind, 'zb');
  assert.deepEqual(wave(steps).created.map(c => [c.i, c.tile.s]), [[12, 'h']]);
});

test('specials hit by a blast fire too (chain)', () => {
  // the worm lands on (0,1) and fires row 0, which holds a bomb
  const S = mk(['A B C Db', 'E Ah F B', 'C D E F', 'D E F A']);
  const w = wave(move(S, idx(S, 1, 1), idx(S, 0, 1)).steps);
  assert.ok(w.fired.some(f => f.s === 'b'), 'bomb in the worm row fires');
});

test('encrypted cells lose one hit per wave and count when cracked', () => {
  // swap makes A A A on row 0 above a #1 and a #2: both are next to matched cells
  const S = mk(['A A B A', '#1 #2 C D', 'C D E F', 'D E F C'], { goals: [{ kind: 'crack', need: 2, got: 0 }] });
  const w = wave(move(S, idx(S, 0, 3), idx(S, 0, 2)).steps);
  assert.deepEqual(w.cracked.map(x => [x.i, x.hp]).sort(), [[4, 0], [5, 1]]);
  assert.ok(S.goals[0].got >= 1, 'the #1 cracked (later cascades may crack more)');
});

test('a firewall stops swaps; a match through it frees the tile', () => {
  const S = mk(['A! B A', 'C A D', 'E F C'], { goals: [{ kind: 'firewall', need: 1, got: 0 }] });
  assert.equal(move(S, 0, 1).ok, false);
  const T = mk(['A A! B A', 'C D E F', 'D E F C', 'E F C D'], { goals: [{ kind: 'firewall', need: 1, got: 0 }] });
  const w = wave(move(T, 3, 2).steps);
  assert.deepEqual(w.unlocked, [1]);
  assert.equal(T.goals[0].got, 1);
  assert.ok(T.grid[1] && !T.grid[1].lock, 'tile stays, lock gone');
});

test('cells under an encrypted cell fill diagonally; a roofed pocket stays empty', () => {
  // any legal move runs gravity over the whole board
  const T = mk(['A B C D E', 'B #3 #3 #3 A', 'C D . F B', 'D E F A C', 'E A A C D']);
  const pocket = idx(T, 2, 2);
  const legal = vm(T)[0];
  assert.ok(legal, 'fixture has a legal move');
  move(T, ...legal);
  assert.equal(T.grid[pocket], null, 'roofed by #3 #3 #3 with no tile diagonally above');
  const U = mk(['A B C D', 'B #3 C D', 'C . E C', 'D E F A']);
  const m = vm(U)[0];
  assert.ok(m, 'fixture has a legal move');
  move(U, ...m);
  assert.ok(U.grid[idx(U, 2, 1)], 'filled from above left or right');
});

test('reshuffle leaves no match and a valid move', () => {
  const S = mk(['A B C', 'B C A', 'C A B'], { k: 3 });
  const steps = [];
  reshuffle(S, steps);
  assert.equal(fg(S).length, 0);
  assert.ok(hm(S));
  assert.equal(steps[0].k, 'shuffle');
});

test('won and lost', () => {
  const S = mk(['A B', 'B A'], { goals: [{ kind: 'tiles', t: 0, need: 1, got: 1 }], moves: 0 });
  assert.ok(won(S)); assert.ok(!lost(S));
  S.goals[0].got = 0; assert.ok(lost(S));
});

// Replays steps on an id grid; must end equal to S.grid. This is the UI contract.
function replay(n, start, steps){
  const g = start.slice();
  for (const s of steps) {
    if (s.k === 'swap' || s.k === 'back') [g[s.a], g[s.b]] = [g[s.b], g[s.a]];
    if (s.k === 'wave') { for (const c of s.cleared) g[c.i] = null; for (const c of s.created) g[c.i] = c.tile.id }
    if (s.k === 'fall') { for (const m of s.moves) { g[m.to] = m.id; if (g[m.from] === m.id) g[m.from] = null } for (const p of s.spawns) g[p.i] = p.tile.id }
    if (s.k === 'shuffle') for (const x of s.tiles) g[x.i] = x.id;
  }
  return g;
}

test('steps replay to the final grid over many random moves', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const S = mk(Array(8).fill('. . . . . . . .'), { k: 5, seed, nice: true, moves: 999, limit: 999 });
    S.enc[27] = 3; S.enc[28] = 3; S.grid[40] = null;
    fillBoard(S, rngFor(seed));
    S.grid[50].lock = true;
    const r = rngFor(seed, 99);
    for (let k = 0; k < 60; k++) {
      const ms = vm(S); if (!ms.length) break;
      const [a, b] = ms[Math.floor(r() * ms.length)];
      const start = ids(S), { steps } = move(S, a, b);
      assert.deepEqual(replay(S.n, start, steps), ids(S), `seed ${seed} move ${k}`);
      assert.equal(fg(S).length, 0, 'no match left after a move');
      assert.ok(hm(S), 'never a dead board');
    }
  }
});

test('a new special consumes an unlocked firewalled tile under it', () => {
  // row 0 is a pre-existing run of four; its middle spot (cell 2) holds a firewalled tile
  const S = mk(['A A A! A', 'B C D E', 'E D C F', 'F B C D'], { goals: [{ kind: 'firewall', need: 1, got: 0 }, { kind: 'tiles', t: 0, need: 99, got: 0 }] });
  const old = S.grid[2].id, start = ids(S), { ok, steps } = move(S, 5, 6);
  assert.ok(ok);
  const w = wave(steps);
  assert.deepEqual(w.unlocked, [2]);
  assert.ok(w.cleared.some(x => x.i === 2 && x.id === old), 'old tile id is cleared');
  assert.deepEqual(w.created.map(c => [c.i, c.tile.s]), [[2, 'h']]);
  assert.equal(S.goals[0].got, 1);
  assert.ok(S.goals[1].got >= 4, 'all four A tiles counted');
  assert.deepEqual(replay(S.n, start, steps), ids(S));
});

test('without blockers nothing ever falls diagonally', () => {
  for (let seed = 1; seed <= 3; seed++) {
    const S = mk(Array(8).fill('. . . . . . . .'), { k: 5, seed, nice: true, moves: 999, limit: 999 });
    fillBoard(S, rngFor(seed));
    const r = rngFor(seed, 99);
    for (let k = 0; k < 40; k++) {
      const ms = vm(S); if (!ms.length) break;
      const [a, b] = ms[Math.floor(r() * ms.length)];
      for (const s of move(S, a, b).steps) if (s.k === 'fall') for (const m of s.moves) assert.equal(m.from % S.n, m.to % S.n, 'straight down only');
    }
  }
});

import { validSave, fromSave, toSave } from '../src/core.js';

test('saves round trip and reject broken data', () => {
  const S = mk([...Array(6).fill('A B C D E F A'), 'A B C D E F Bh!']);
  S.enc[10] = 2;
  const o = JSON.parse(JSON.stringify(toSave(S)));
  assert.ok(validSave(o));
  assert.deepEqual(fromSave(o), S);
  for (const bad of [null, 5, {}, { ...o, v: 2 }, { ...o, grid: o.grid.slice(1) }, { ...o, level: 0 }, { ...o, goals: [] },
    { ...o, grid: o.grid.map((x, i) => i ? x : { id: 1, t: 9, s: null, lock: false }) }, { ...o, enc: o.enc.map(() => -1) }])
    assert.equal(validSave(bad), false, JSON.stringify(bad)?.slice(0, 60));
});

test('a special swapped into a match fires with it and the new special survives', () => {
  // the bomb (colour A) drops into the gap of A A _ A A: a run of five makes a zero-day on its cell
  const S = mk(['C D E F C', 'D E Ab C D', 'A A B A A', 'E F C D E', 'F C D E F']);
  const w = wave(move(S, idx(S, 1, 2), idx(S, 2, 2)).steps);
  assert.ok(w.fired.some(f => f.s === 'b'), 'the bomb fires');
  assert.deepEqual(w.created.map(c => [c.i, c.tile.s]), [[idx(S, 2, 2), 'z']]);
});

test('a special swapped without a match still fires', () => {
  const S = mk(['A B C D', 'E Ah F B', 'C D E F', 'D E F A']);
  const w = wave(move(S, idx(S, 1, 1), idx(S, 2, 1)).steps);
  assert.ok(w.fired.some(f => f.s === 'h'));
});

test('a zero-day fired by a blast clears one random colour that is on the board', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    // the worm drops into row 1 and fires it, hitting the zero-day; colours A..D are on the board, E is not
    const S = mk(['A Ah C D', 'B D Z C', 'C B A B', 'D A B C'], { seed, k: 5 });
    const colour = new Map(S.grid.map(x => [x.id, x.t]));
    const w = wave(move(S, idx(S, 0, 1), idx(S, 1, 1)).steps);
    assert.ok(w.fired.some(f => f.s === 'z'), 'the zero-day fires');
    const cols = new Set(w.cleared.filter(c => c.i < 4 || c.i > 7).map(c => colour.get(c.id)));
    assert.equal(cols.size, 1, 'one colour');
    cols.forEach(c => { assert.ok(c >= 0 && c < 4, 'a colour on the board'); seen.add(c) });
  }
  assert.ok(seen.size >= 3, 'not always the same colour');
});

test('every source takes a layer: the match next to a box and the worm it fires hit it twice (issue #5)', () => {
  const S = mk(['B C D E', 'C #2 E F', 'A Av B C', 'E F A D']);
  const r = move(S, 10, 14);
  assert.ok(r.ok);
  const w = r.steps.find(s => s.k === 'wave');
  assert.deepEqual(w.cracked.filter(c => c.i === 5).map(c => c.hp), [1, 0]);
});

test('a chained rocket still targets a box that has layers left after the wave\'s other hits', () => {
  const S = mk(['B C D E', 'C #3 E F', 'A Av B C', 'E Fr A D']);
  const r = move(S, 10, 14);
  const w = r.steps.find(s => s.k === 'wave');
  assert.ok(w.rockets.some(f => f.to === 5), 'the rocket aims at the box');
  assert.deepEqual(w.cracked.filter(c => c.i === 5).map(c => c.hp), [2, 1, 0]);
});

test('a rocket does not target a box the wave already cracks open', () => {
  const S = mk(['B C D E', 'C #2 E F', 'A Av B C', 'E Fr A D']);
  const w = move(S, 10, 14).steps.find(s => s.k === 'wave');
  assert.ok(!w.rockets.some(f => f.to === 5));
});

import { WAVE_CAP } from '../src/core.js';
import { makeAttempt } from '../src/levels.js';

const waves = steps => steps.filter(s => s.k === 'wave').length;
const randomMoves = (S, count, seed) => {
  const r = mulberry32(seed), out = [];
  for (let i = 0; i < count && S.moves > 0 && !won(S); i++) {
    const ms = vm(S);
    if (!ms.length) break;
    const [a, b] = ms[Math.floor(r() * ms.length)];
    out.push(move(S, a, b).steps);
  }
  return out;
};

test('a 2-colour board ends every move within WAVE_CAP + a few waves', () => {
  for (const nice of [false, true]) {
    const r = mulberry32(2);
    const S = mk(Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => 'AB'[r() < .5 ? 0 : 1]).join(' ')), { k: 2, moves: 60, nice, seed: 5, goals: [{ kind: 'tiles', t: 0, need: 1e9, got: 0 }] });
    const all = randomMoves(S, 50, 11);
    assert.ok(all.length > 10);
    for (const steps of all) assert.ok(waves(steps) <= WAVE_CAP + 3, `${waves(steps)} waves`);
  }
});

test('a normal 5-colour game never reaches WAVE_CAP waves', () => {
  const S = makeAttempt(20);
  S.moves = 30;
  const all = randomMoves(S, 20, 3);
  assert.ok(all.length > 5);
  for (const steps of all) assert.ok(waves(steps) < WAVE_CAP);
});

import { tool, finale } from '../src/core.js';

const row9 = tok => Array.from({ length: 9 }, () => tok).join(' ');
const worst = (o, tok = 'A') => mk(Array.from({ length: 9 }, () => row9(tok)), { k: 2, moves: 5, goals: [{ kind: 'tiles', t: 0, need: 1e9, got: 0 }], ...o });

test('worst case: an all-one-colour 2-colour board ends within WAVE_CAP + 1 waves, every seed and both refills', () => {
  for (const nice of [false, true]) for (let seed = 1; seed <= 40; seed++) {
    const S = worst({ seed, nice }), r = tool(S, 'hammer', 40);
    assert.ok(waves(r.steps) <= WAVE_CAP + 1, `seed ${seed}: ${waves(r.steps)} waves`);
    assert.equal(fg(S).length, 0, 'board settles without a match');
  }
});

test('worst case with firewalled tiles in the way still ends', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const S = mk(Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => (r + c) % 4 === 0 ? 'A!' : 'A').join(' ')), { k: 2, moves: 5, seed, goals: [{ kind: 'tiles', t: 0, need: 1e9, got: 0 }] });
    const r = tool(S, 'hammer', 40);
    assert.ok(waves(r.steps) <= WAVE_CAP + 1, `seed ${seed}: ${waves(r.steps)} waves`);
  }
});

test('a late recolour step names live tiles and changes their colour', () => {
  let seen = 0;
  for (let seed = 1; seed <= 40 && !seen; seed++) {
    const S = worst({ seed }), before = new Map(S.grid.map(x => [x.id, x.t])), r = tool(S, 'hammer', 40);
    for (const st of r.steps.filter(s => s.k === 'recolour')) {
      seen++;
      for (const x of st.tiles) { const live = S.grid.find(g => g?.id === x.id); if (live) assert.equal(live.t, x.t) }
    }
  }
  assert.ok(seen, 'a recolour step shows up in the worst case');
});

test('the finale of a 2-colour board ends and leaves no match', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const S = mk(Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => 'AB'[(r * 3 + c) % 2] + ((r + c) % 5 === 0 ? 'h' : '')).join(' ')), { k: 2, moves: 9, seed, goals: [{ kind: 'tiles', t: 0, need: 0, got: 0 }] });
    const r = finale(S);
    assert.equal(fg(S).length, 0);
  }
});

test('openGoals lists the goals not met yet with what is left', () => {
  const S = { goals: [{ kind: 'crack', need: 10, got: 7 }, { kind: 'firewall', need: 2, got: 2 }, { kind: 'tiles', t: 3, need: 63, got: 45 }] };
  assert.deepEqual(openGoals(S).map(g => [g.kind, g.left]), [['crack', 3], ['tiles', 18]]);
  assert.deepEqual(openGoals({ goals: [{ kind: 'tiles', t: 1, need: 5, got: 9 }] }), []);
});
