import test from 'node:test';
import assert from 'node:assert/strict';
import { lineAt, swapLegal, validMoves, move } from '../src/core.js';
import { solve } from '../src/bot.js';
import { TUT_FREE, TUT_SWAP, tutorialBoard, tutorialSpecial } from '../src/tutorial.js';

const count = S => S.grid.filter(Boolean).length;

test('every tutorial board starts without a line', () => {
  for (const s of 'acde') { const S = tutorialBoard(s); for (let i = 0; i < S.n * S.n; i++) assert.ok(!lineAt(S, i), s + ' ' + i) }
});
test('guided swaps are legal', () => {
  for (const s of 'acd') assert.ok(swapLegal(tutorialBoard(s), ...TUT_SWAP[s], false), s);
});
test('step a swap makes a match', () => {
  const S = tutorialBoard('a'), ids = S.grid.map(x => x.id);
  assert.ok(move(S, ...TUT_SWAP.a).ok);
  assert.ok(S.grid.filter((x, i) => x.id !== ids[i]).length > 2);
});
test('step c swap makes a worm', () => {
  const S = tutorialBoard('c');
  assert.ok(move(S, ...TUT_SWAP.c).ok);
  assert.ok(S.grid.some(x => x?.s === tutorialSpecial()));
});
test('step d swap combines two specials', () => {
  const S = tutorialBoard('d');
  assert.ok(TUT_SWAP.d.every(i => S.grid[i].s));
  assert.ok(move(S, ...TUT_SWAP.d).ok);
});
test('the board after step a leaves enough moves', () => {
  const S = tutorialBoard('a'); move(S, ...TUT_SWAP.a);
  assert.ok(validMoves(S).length >= TUT_FREE);
});
test('step e is winnable well within its limit', () => {
  assert.ok(solve(tutorialBoard('e'), 0) <= 8);
});
test('boards are fresh each call', () => {
  const a = tutorialBoard('a'), b = tutorialBoard('a');
  assert.notEqual(a, b); assert.deepEqual(a.grid, b.grid);
});
