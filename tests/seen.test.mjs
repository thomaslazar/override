import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mk } from './helpers.mjs';
import { CARD_IDS, cardsFor, cellsFor, unseen, markSeen, INTRO, fresh } from '../src/seen.js';

test('goals and features are found, with their cells', () => {
  const S = mk(['A B', 'B A'], { goals: [{ kind: 'tiles', t: 0, need: 3, got: 0 }, { kind: 'crack', need: 2, got: 0 }] });
  S.enc = [0, 2, 0, 0]; S.tp = [[0, 2]]; S.exit = [3];
  assert.deepEqual(cardsFor(S), ['crack', 'drop', 'teleport']);
  const c = cellsFor(S);
  assert.deepEqual(c.crack, [1]); assert.deepEqual(c.drop, [3]); assert.deepEqual(c.teleport, [0, 2]);
});
test('holes, walls, spawns and fields are found', () => {
  const S = mk(['A o #B', 'A A A', 'A A A']);
  S.spawn = [{ i: 0, d: -1 }]; S.board = 'f-3'; S.enc = S.grid.map((_, i) => i === 4 ? 1 : 0);
  assert.deepEqual(cardsFor(S), ['hole', 'wall', 'spawn', 'field']);
  assert.deepEqual(cellsFor(S).field, [4]);
});
test('padding outside w x h is not a hole', () => {
  assert.deepEqual(cardsFor(mk(['A A A', 'A A A'])), []);
  assert.deepEqual(cardsFor(mk(['A o A', 'A A A'])), ['hole']);
});
test('unseen skips seen ids', () => {
  assert.deepEqual(unseen(['a', 'b', 'c', 'd', 'e'], ['a']), ['b', 'c', 'd', 'e']);
  assert.deepEqual(unseen(['a', 'b'], ['a', 'b']), []);
});
test('markSeen adds once and does not mutate', () => {
  const seen = ['a'];
  assert.deepEqual(markSeen(seen, ['a', 'b', 'b']), ['a', 'b']);
  assert.deepEqual(seen, ['a']);
});
test('every CARD_ID has card copy', () => {
  const en = JSON.parse(readFileSync(new URL('../lang/en.json', import.meta.url), 'utf8'));
  for (const id of CARD_IDS) { assert.ok(en[`card_${id}`], id); assert.ok(en[`card_${id}_text`], id) }
});

test('INTRO is the first level each card can show on', async () => {
  const { makeAttempt } = await import('../src/levels.js');
  const first = {};
  for (let L = 1; L <= 300; L++) for (const id of cardsFor(makeAttempt(L, 0))) first[id] ??= L;
  assert.deepEqual(first, INTRO);
});

test('fresh skips cards for things a player has already won past', () => {
  assert.deepEqual(fresh(['crack', 'field'], 0), ['crack', 'field']);
  assert.deepEqual(fresh(['crack', 'field'], 4), ['field']);
  assert.deepEqual(fresh(['crack', 'field'], 225), []);
});
