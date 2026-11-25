import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, check } from '../src/layouts.js';
import { toRows, fills, runsOf3, deadShare, symmetry, distance } from '../tools/boardgen.mjs';

const open = () => Array.from({ length: 9 }, () => Array(9).fill('.'));
const stamp = (rows, r0, c0) => { const g = open(); rows.forEach((row, r) => row.split('').forEach((ch, c) => { if (ch === '#') g[r0 + r][c0 + c] = '#B' })); return g };
const mirror = g => g.map(r => [...r].reverse());

test('fills rejects the research counter-examples', () => {
  assert.equal(fills(open()), true);
  assert.equal(fills(stamp(['###'], 3, 3)), false, 'R1 3-wide flat underside');
  assert.equal(fills(stamp(['##'], 3, 0)), false, 'R2 2-wide at a side wall');
  assert.equal(fills(stamp(['.#.', '###'], 3, 3)), false, 'R3 upright triangle');
});

test('fills accepts the inverse triangle and gaps of any shape', () => {
  assert.equal(fills(stamp(['###', '.#.'], 3, 3)), true);
  const g = open();
  for (const [r, c] of [[2, 2], [2, 3], [2, 4], [3, 3], [4, 3], [4, 4]]) g[r][c] = 'o';
  assert.equal(fills(g), true);
});

test('fills agrees with check on 500 random boards', () => {
  let s = 12345;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  for (let k = 0; k < 500; k++) {
    const g = Array.from({ length: 7 }, () => Array.from({ length: 8 }, () => { const x = rnd(); return x < 0.15 ? '#B' : x < 0.3 ? 'o' : '.' }));
    if (!g.flat().includes('.')) continue;
    const errs = check(parse({ name: 't', rows: toRows(g) }));
    assert.equal(fills(g), !errs.some(e => /never gets a tile/.test(e)), toRows(g).join('\n'));
  }
});

test('runsOf3', () => {
  const g = open();
  assert.equal(runsOf3(g), true);
  for (const [r, c] of [[3, 4], [4, 3], [4, 5], [5, 4], [3, 5], [5, 3], [3, 3], [5, 5]]) g[r][c] = 'o';
  g[4][4] = '.';
  assert.equal(runsOf3(g), false);
});

test('symmetry and distance', () => {
  const g = open(); g[2][1] = '#B'; g[2][7] = '#B';
  assert.equal(symmetry(g), 1);
  assert.equal(deadShare(g), 2 / 81);
  const a = { name: 'a', rows: toRows(stamp(['#'], 3, 1)).map(r => r) }, b = { name: 'b', rows: toRows(stamp(['#'], 3, 7)) };
  assert.equal(distance(a, a), 0);
  assert.equal(distance(a, b), 0);
  assert.equal(distance(a, { name: 'c', rows: ['. . .', '. . .', '. . .'] }), Infinity);
});
