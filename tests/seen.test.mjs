import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mk } from './helpers.mjs';
import { CARD_IDS, cardsFor, unseen, markSeen, INTRO, fresh } from '../src/seen.js';

test('goals and features are found', () => {
  const S = mk(['A B', 'B A'], { goals: [{ kind: 'tiles', t: 0, need: 3, got: 0 }, { kind: 'crack', need: 2, got: 0 }] });
  S.tp = [[0, 5]]; S.exit = [3];
  assert.deepEqual(cardsFor(S, {}, []), ['tiles', 'crack', 'exit', 'teleport']);
});
test('tools in stock and gear offers count', () => {
  const S = mk(['A B', 'B A']);
  assert.deepEqual(cardsFor(S, { hammer: 1, swap: 0, cut: 2 }, [{ id: 'bomb' }, { id: 'moves', n: 5 }]),
    ['tiles', 'hammer', 'cut', 'bomb', 'moves']);
});
test('holes, walls, spawns and fields are found', () => {
  const S = mk(['A o #B', 'A A A', 'A A A']);
  S.spawn = [{ i: 0, d: -1 }]; S.board = 'f-3';
  assert.deepEqual(cardsFor(S, {}, []), ['tiles', 'hole', 'wall', 'spawn', 'field']);
});
test('padding outside w x h is not a hole', () => {
  assert.deepEqual(cardsFor(mk(['A A A', 'A A A']), {}, []), ['tiles']);
  assert.deepEqual(cardsFor(mk(['A o A', 'A A A']), {}, []), ['tiles', 'hole']);
});
test('overload levels get their card', () => {
  assert.ok(cardsFor({ ...mk(['A B', 'B A']), over: true }, {}, []).includes('overload'));
  assert.ok(!cardsFor(mk(['A B', 'B A']), {}, []).includes('overload'));
});
test('unseen skips seen ids and caps at 3', () => {
  assert.deepEqual(unseen(['a', 'b', 'c', 'd', 'e'], ['a']), ['b', 'c', 'd']);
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
  const { gearFor } = await import('../src/deck.js');
  const first = { cred: 1 };
  for (let L = 1; L <= 300; L++) for (const id of cardsFor(makeAttempt(L, 0), { hammer: 1, swap: 1, cut: 1 }, gearFor(L))) first[id] ??= L;
  assert.deepEqual(first, INTRO);
});

test('fresh skips cards for things a player has already won past', () => {
  assert.deepEqual(fresh(['tiles', 'crack', 'field', 'continue'], 0), ['tiles', 'crack', 'field', 'continue']);
  assert.deepEqual(fresh(['tiles', 'crack', 'field', 'continue'], 4), ['field', 'continue']);
  assert.deepEqual(fresh(['tiles', 'crack', 'field', 'continue'], 225), ['continue']);
});
