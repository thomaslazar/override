import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, CHECKER, HARD_FROM, SILHOUETTES, field, peels, shapeFaults } from '../tools/fieldgen.mjs';
import { extend, isChecker } from '../tools/gen-fields.mjs';
import { TEMPLATES, parse, check } from '../src/layouts.js';
import { FIELDS } from '../src/generated-fields.js';
import { makeAttempt, forceBoard } from '../src/levels.js';

test('the parts the spec names are all there', () => {
  for (const x of ['top', 'bottom', 'left', 'right', 'middle-h', 'middle-v', 'two-h', 'bottom+sides']) assert.ok(PARTS.lanes.includes(x), x);
  for (const x of ['full', 'circle', 'diamond', 'pyramid-up', 'pyramid-down', 'hourglass', 'hourglass-side', 'ring', 'cross', 'stripes']) assert.ok(PARTS.shapes.includes(x), x);
  for (const x of ['checker', 'solid', 'stripes-h', 'stripes-v', 'sparse']) assert.ok(PARTS.textures.includes(x), x);
  for (const x of ['1', '2', '3', 'hard-middle', 'hard-ring', 'rows']) assert.ok(PARTS.hardness.includes(x), x);
  for (const x of ['box', 'cage', 'mixed']) assert.ok(PARTS.kinds.includes(x), x);
});

test('every recipe on a 9 x 9 builds a field that passes check both ways', () => {
  for (const lanes of PARTS.lanes) for (const shape of PARTS.shapes) {
    const rows = field(9, 9, { lanes, shape, texture: 'checker', hardness: 'hard-middle', kind: 'mixed' });
    for (const m of [false, true]) assert.deepEqual(check(parse({ name: 't', tags: ['field'], rows }, m)), [], `${lanes} ${shape}`);
  }
});

test('every generated field passes check both ways and has boxes', () => {
  for (const t of TEMPLATES.filter(t => t.tags.includes('field'))) for (const m of [false, true]) {
    const L = parse(t, m);
    assert.deepEqual(check(L), [], t.name);
    assert.ok(L.boxes.length + L.cages.length >= 6, t.name);
  }
});

test('a template has boxes or cages exactly when it has tag field', () => {
  for (const t of TEMPLATES) { const L = parse(t); assert.equal(L.boxes.length + L.cages.length > 0, t.tags.includes('field'), t.name) }
});

test('the library: a tuned set of fields (the tuner drops some), f- names, distinct sig and size, all peel', () => {
  assert.ok(FIELDS.length >= 100, FIELDS.length);
  const bins = new Set();
  for (const [name, , , tags, , , rows, , sig] of FIELDS) {
    assert.match(name, /^f-\d+$/); assert.equal(tags, 'gen field'); assert.match(sig, /^field:/);
    const r = rows.split('|'), bin = `${sig}:${r[0].split(' ').length}x${r.length}`;
    assert.ok(!bins.has(bin), bin); bins.add(bin);
    assert.ok(peels(r), name);
  }
});

test('hardness and kind: hard-middle grows inwards, cage and mixed place cages', () => {
  const rows = field(9, 9, { lanes: 'top', shape: 'full', texture: 'solid', hardness: 'hard-middle', kind: 'box' }).map(r => r.split(' '));
  assert.deepEqual([rows[0][4], rows[1][4], rows[2][4], rows[3][4], rows[5][4]], ['.', 'b1', 'b2', 'b3', 'b3']);
  assert.ok(field(9, 9, { lanes: 'top', shape: 'full', texture: 'solid', hardness: '1', kind: 'cage' }).slice(1).every(r => r.split(' ').every(x => x === 'c')));
  const mixed = field(9, 9, { lanes: 'top', shape: 'full', texture: 'checker', hardness: '1', kind: 'mixed' }).join(' ').split(' ');
  assert.ok(mixed.includes('c') && mixed.includes('b1'));
});

test('peels: a solid field under a bottom lane starves, one under a top lane does not', () => {
  const f = lanes => field(9, 9, { lanes, shape: 'full', texture: 'solid', hardness: '1', kind: 'box' });
  assert.equal(peels(f('bottom')), false);
  assert.equal(peels(f('top')), true);
});

test('a field with cages: they start locked and a firewall goal counts them when the crack goal is drawn', () => {
  const t = TEMPLATES.find(t => t.tags.includes('field') && parse(t).cages.length && parse(t).boxes.length), L = parse(t);
  forceBoard({ kind: 'template', name: t.name, mirror: false });
  let seen = 0;
  for (let salt = 0; salt < 40; salt++) {
    const S = makeAttempt(60, 0, salt);
    for (const i of L.cages) assert.ok(S.grid[i].lock, `${t.name} cage ${i}`);
    const fw = S.goals.find(g => g.kind === 'firewall');
    if (S.goals.some(g => g.kind === 'crack')) { assert.equal(fw?.need, L.cages.length); seen++ }
    else assert.equal(fw, undefined);
  }
  forceBoard(null);
  assert.ok(seen > 10, seen);
});

test('the library spreads over every part and size', () => {
  const tally = (d) => { const c = {}; for (const e of FIELDS) { const k = e[8].split(':')[d]; c[k] = (c[k] ?? 0) + 1 } return c };
  const size = {}; for (const e of FIELDS) { const r = e[6].split('|'), k = `${r[0].split(' ').length}x${r.length}`; size[k] = (size[k] ?? 0) + 1 }
  // lanes floor 3: the tuner drops boards that stall, and a mirrored field plays its lane on the other side
  for (const [opts, d, least] of [[PARTS.lanes, 1, 3], [PARTS.shapes, 2, 6], [PARTS.textures, 3, 10], [PARTS.hardness, 4, 10], [PARTS.kinds, 5, 30]]) {
    const c = tally(d);
    for (const o of opts) assert.ok((c[o] ?? 0) >= least, `${o}: ${c[o] ?? 0}`);
  }
  assert.ok(Object.keys(size).length >= 10 && Object.values(size).every(v => v >= 5), JSON.stringify(size));
  for (const e of FIELDS) { const [, , shape, texture] = e[8].split(':'); assert.ok(!(SILHOUETTES.includes(shape) && texture === 'sparse'), e[0]) }
});

test('shapeFaults: a shape must have room to read as its name', () => {
  assert.deepEqual(shapeFaults(9, 9, { lanes: 'top', shape: 'circle', texture: 'solid' }), []);
  assert.ok(shapeFaults(9, 5, { lanes: 'top-3', shape: 'cross', texture: 'solid' }).includes('mask under 4 x 4'));
  assert.deepEqual(shapeFaults(9, 9, { lanes: 'middle-h', shape: 'diamond', texture: 'stripes-h' }), ['texture keeps under 40 % of the mask']);
  assert.ok(shapeFaults(9, 9, { lanes: 'top', shape: 'ring', texture: 'stripes-v' }).every(x => x !== 'mask under 4 x 4'));
  assert.deepEqual(shapeFaults(5, 5, { lanes: 'top-3+bottom-2', shape: 'full', texture: 'solid' }), ['no mask']);   // lanes cover everything
  for (const [, , , , , , rows, , sig] of FIELDS) {
    const [, lanes, shape, texture] = sig.split(':'), r = rows.split('|');
    assert.deepEqual(shapeFaults(r[0].split(' ').length, r.length, { lanes, shape, texture }), [], sig);
  }
});

test('the pure checker family: shape full, texture checker, wide lanes, over many sizes', () => {
  const ck = FIELDS.filter(e => isChecker(e[8]));
  assert.ok(ck.length >= 25, ck.length);
  const lanes = new Set(ck.map(e => e[8].split(':')[1])), sizes = new Set(ck.map(e => { const r = e[6].split('|'); return `${r[0].split(' ').length}x${r.length}` }));
  assert.ok(lanes.size >= 5 && [...lanes].every(x => CHECKER.lanes.includes(x)), [...lanes].join());
  assert.ok(sizes.size >= 8, [...sizes].join());
  for (const e of ck) { const r = e[6].split('|'), [w, h] = [r[0].split(' ').length, r.length]; if (w * h < HARD_FROM) assert.equal(e[8].split(':')[4], '1', e[0]) }
});

test('extend with checker adds that many pure checker fields and leaves the existing ones', () => {
  const base = FIELDS.slice(0, 20), out = extend(base, { checker: 5, last: 999 });
  assert.deepEqual(out.slice(0, 20), base);
  assert.equal(out.length, 25);
  assert.ok(out.slice(20).every(e => isChecker(e[8]) && +e[0].slice(2) > 999));
});
