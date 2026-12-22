import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, check } from '../src/layouts.js';
import { mulberry32 } from '../src/core.js';
import { toRows, fills, runsOf3, deadShare, symmetry, distance, deadMask, generate, MOTIFS } from '../tools/boardgen.mjs';
import { extend, apart } from '../tools/gen-boards.mjs';
import { TEMPLATES, HAND } from '../src/layouts.js';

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

// ---------- generate ----------
const INTERIOR = [[5, 9], [6, 8], [6, 10], [7, 7], [7, 9], [7, 11], [8, 8], [8, 10], [9, 5], [9, 6], [9, 7], [9, 9]];
const LIBRARY = [[9, 9], [7, 7], [8, 8], [9, 11], [5, 11], [9, 5], [6, 10], [7, 9], [8, 6], [9, 7]];
const dead = t => t === 'o' || t === '#B';
// n seeded calls of one kind over its sizes; the non-null results
function batch(kind, n, seed = 7){
  const rnd = mulberry32(seed), sizes = kind === 'interior' ? INTERIOR : LIBRARY, out = [];
  for (let i = 0; i < n; i++) { const [w, h] = sizes[i % sizes.length], b = generate(rnd, { w, h, kind }); if (b) out.push(b) }
  return out;
}
const show = b => `${b.sig}\n${toRows(b.grid).join('\n')}`;

test('MOTIFS holds M1 to M23 as token grids', () => {
  assert.deepEqual(MOTIFS.map(m => m.id), Array.from({ length: 23 }, (_, i) => i + 1));
  assert.equal(new Set(MOTIFS.map(m => m.name)).size, 23);
  for (const m of MOTIFS) {
    assert.ok(m.kind === 'block' || m.kind === 'gap', m.name);
    for (const s of m.shapes) assert.ok(s.length && s.every(r => r.length === s[0].length && /^[.#oe]+$/.test(r)), m.name);
    assert.ok(m.shapes.every(s => s.join('').includes(m.kind === 'gap' ? 'o' : '#')), m.name);
  }
});

test('generate is deterministic', () => {
  for (const kind of ['interior', 'shape', 'teleport', 'drop']) {
    const a = batch(kind, 30, 99), b = batch(kind, 30, 99);
    assert.ok(a.length > 0, kind);
    assert.deepEqual(a, b, kind);
  }
});

test('generate gives up with null on a canvas nothing fits', () => {
  const rnd = mulberry32(1);
  for (const kind of ['interior', 'shape', 'teleport', 'drop']) assert.equal(generate(rnd, { w: 3, h: 3, kind }), null, kind);
});

test('interior boards keep the full rectangle', () => {
  const out = batch('interior', 240);
  assert.ok(out.length >= 200, `only ${out.length} of 240`);
  for (const b of out) {
    const g = b.grid, h = g.length, w = g[0].length;
    assert.ok(g.every((row, r) => row.every((t, c) => !dead(t) || (r > 0 && r < h - 1 && c > 0 && c < w - 1))), show(b));
    assert.ok(deadShare(g) >= 0.04 && deadShare(g) <= 0.2, show(b));
    assert.ok(b.tags.includes('interior') && b.tags.includes('gen'), show(b));
    assert.ok(g.flat().every(t => t === '.' || dead(t)), show(b));
  }
  // every size gets boards, the small ones too
  for (const [w, h] of INTERIOR) assert.ok(out.filter(b => b.grid.length === h && b.grid[0].length === w).length >= 10, `${w}x${h}`);
});

test('every output is fair and clean', () => {
  for (const kind of ['interior', 'shape', 'teleport', 'drop']) {
    const out = batch(kind, 200);
    assert.ok(out.length >= 150, `${kind}: only ${out.length} of 200`);
    for (const b of out) {
      const t = { name: 'g', rows: toRows(b.grid) };
      assert.deepEqual(check(parse(t)), [], show(b));
      assert.deepEqual(check(parse(t, true)), [], show(b));
      assert.ok(runsOf3(b.grid), show(b));
      const [k, names, quad, style] = b.sig.split(':'), list = names.split('+');
      assert.equal(k, kind);
      assert.ok(list.length >= 1 && list.length <= 4 && new Set(list).size <= 2, show(b));
      assert.ok(list.every(n => MOTIFS.some(m => m.name === n)), show(b));
      assert.deepEqual(list, [...list].sort());
      assert.match(quad, /^[nsc][wec]$/);
      assert.ok(['mirror', 'balanced', 'onesided'].includes(style), show(b));
      if (!b.grid.flat().some(x => /^S/.test(x))) assert.ok(fills(b.grid), show(b));
      assert.equal(b.mirror, symmetry(b.grid) < 1, show(b));
      assert.equal(style === 'mirror', symmetry(b.grid) === 1, show(b));
      assert.ok(b.tags.includes('gen') && b.tags.includes(kind), show(b));
    }
  }
});

test('shaped boards cut the outline', () => {
  for (const b of batch('shape', 100)) {
    const g = b.grid, h = g.length, w = g[0].length;
    assert.ok(g.some((row, r) => row.some((t, c) => dead(t) && (r === 0 || r === h - 1 || c === 0 || c === w - 1))), show(b));
  }
});

test('style mix', () => {
  const out = [...batch('interior', 200, 3), ...batch('shape', 200, 4)];
  const share = out.filter(b => symmetry(b.grid) === 1).length / out.length;
  assert.ok(share >= 0.15 && share <= 0.35, `mirrored share ${share}`);
  const one = out.filter(b => b.sig.endsWith(':onesided')).length / out.length;
  assert.ok(one >= 0.12 && one <= 0.35, `one-sided share ${one}`);
});

test('teleport and drop boards', () => {
  for (const b of batch('teleport', 100)) {
    const L = parse({ name: 'g', rows: toRows(b.grid) });
    assert.ok(L.tp.length >= 2 && L.tp.length <= 4 && L.spawn, show(b));
    assert.ok(b.grid[0].every(t => dead(t) || t === 'S' || /^e/.test(t)), show(b));
    const g = b.grid, h = g.length, at = tok => { for (let r = 0; r < h; r++) { const c = g[r].indexOf(tok); if (c >= 0) return [r, c] } };
    const ins = [], outs = [];
    for (const k of 'ABCD') if (at('i' + k)) {
      const [ir, ic] = at('i' + k), [er, ec] = at('e' + k);
      assert.ok(ir === h - 1 || dead(g[ir + 1][ic]), 'an ingress ends its column\n' + show(b));
      assert.ok(dead(g[er - 1][ec]), 'an egress sits under a roof\n' + show(b));
      ins.push(ic); outs.push(ec);
    }
    // parallel and in order: both ends run the same way, one column per pair
    const d = ins[1] - ins[0];
    assert.ok(Math.abs(d) === 1 && ins.every((c, i) => c === ins[0] + i * d && outs[i] === outs[0] + i * d), show(b));
    assert.ok(b.tags.includes('teleport') && b.every === undefined, show(b));
  }
  let single = 0;
  for (const b of batch('drop', 100)) {
    const g = b.grid, h = g.length, w = g[0].length;
    const floor = g[0].map((_, c) => { let r = h - 1; while (r >= 0 && dead(g[r][c])) r--; return r });
    const xs = g.flat().filter(t => t === 'X').length;
    assert.ok(xs >= 1, show(b));
    // a drop point is the lowest live cell of its column
    g.forEach((row, r) => row.forEach((t, c) => { if (t === 'X') assert.equal(floor[c], r, show(b)) }));
    // pits (flat runs of the floor with no lower neighbour): a drop point at least every second column
    for (let a = 0; a < w; a++) {
      if (floor[a] < 0 || floor[a - 1] === floor[a]) continue;
      let e = a; while (floor[e + 1] === floor[a]) e++;
      if (floor[a - 1] > floor[a] || floor[e + 1] > floor[a]) continue;
      const x = c => c >= a && c <= e && g[floor[c]][c] === 'X';
      for (let c = a; c <= e; c++) assert.ok(x(c) || x(c - 1) || x(c + 1), `pit column ${c}\n` + show(b));
      if (a === e) assert.ok(x(a), show(b));
    }
    assert.equal(b.every, xs === 1 ? 0 : 3, show(b));
    assert.ok(!g.flat().includes('#B'), 'gaps on drop boards\n' + show(b));
    if (xs === 1) single++;
  }
  assert.ok(single < 30, `${single} single-exit boards`);
});

test('journey boards pass check and have 2 to 4 sections joined only by teleporters', () => {
  const rnd = mulberry32(31), sizes = [[9, 9], [9, 11], [9, 12], [9, 13], [7, 13], [8, 12], [7, 11]], out = [];
  for (let i = 0; i < 140; i++) { const [w, h] = sizes[i % sizes.length], b = generate(rnd, { w, h, kind: 'journey' }); if (b) out.push(b) }
  assert.ok(out.length >= 100, `only ${out.length} of 140`);
  let drops = 0;
  for (const b of out) {
    const t = { name: 'g', rows: toRows(b.grid) }, L = parse(t), g = b.grid, h = g.length, w = g[0].length;
    assert.deepEqual(check(L), [], show(b));
    assert.deepEqual(check(parse(t, true)), [], show(b));
    assert.ok(runsOf3(g), show(b));
    // sections: connected live regions through orthogonal neighbours, teleporters ignored
    const sec = g.map(row => row.map(() => -1));
    let n = 0;
    g.forEach((row, r) => row.forEach((tok, c) => {
      if (dead(tok) || sec[r][c] >= 0) return;
      const todo = [[r, c]]; sec[r][c] = n;
      while (todo.length) { const [y, x] = todo.pop(); for (const [v, u] of [[y - 1, x], [y + 1, x], [y, x - 1], [y, x + 1]]) if (g[v]?.[u] !== undefined && !dead(g[v][u]) && sec[v][u] < 0) { sec[v][u] = n; todo.push([v, u]) } }
      n++;
    }));
    assert.ok(n >= 2 && n <= 4, `${n} sections\n` + show(b));
    // the teleporters join them into one
    const at = i => [Math.floor(i / L.n), i % L.n], root = [...Array(n).keys()], find = x => root[x] === x ? x : (root[x] = find(root[x]));
    for (const [a, e] of L.tp) { const [ar, ac] = at(a), [er, ec] = at(e); root[find(sec[ar][ac])] = find(sec[er][ec]) }
    assert.equal(new Set(root.map(find)).size, 1, show(b));
    assert.ok(['gen', 'teleport', 'journey'].every(x => b.tags.includes(x)), show(b));
    assert.equal(b.tags.includes('tall'), h >= 11, show(b));
    const xs = g.flat().filter(x => x === 'X').length;
    assert.equal(b.tags.includes('drop'), xs > 0, show(b));
    if (xs) {
      drops++;
      assert.equal(b.every, xs === 1 ? 0 : 3, show(b));
      // drops enter only in the first section (the one with the spawners)
      const first = new Set(L.spawn.map(s => sec[at(s.i)[0]][at(s.i)[1]]).filter(x => x >= 0));
      assert.ok(L.entry.length && L.entry.every(i => first.has(sec[at(i)[0]][at(i)[1]])), show(b));
    } else assert.equal(b.every, undefined, show(b));
    assert.ok(w <= 9 && h <= 13);
  }
  assert.ok(drops >= out.length / 4 && drops <= out.length * 3 / 4, `${drops} of ${out.length} with drops`);
});

test('tall generated boards reach 13 rows', () => {
  for (const kind of ['shape', 'teleport', 'drop', 'journey']) {
    const rnd = mulberry32(41), out = [];
    for (let i = 0; i < 40; i++) { const b = generate(rnd, { w: 9, h: 13, kind }); if (b) out.push(b) }
    assert.ok(out.length >= 10, `${kind}: only ${out.length} of 40`);
    for (const b of out) {
      assert.equal(b.grid.length, 13);
      assert.ok(b.tags.includes('tall'), show(b));
      assert.deepEqual(check(parse({ name: 'g', rows: toRows(b.grid) })), [], show(b));
    }
  }
  const rnd = mulberry32(2), b = generate(rnd, { w: 9, h: 9, kind: 'shape' });
  assert.ok(b && !b.tags.includes('tall'));
});

const KINDS = ['interior', 'shape', 'teleport', 'drop'];
const deadAt = (g, r, c) => g[r]?.[c] !== undefined && dead(g[r][c]);
const around = (r, c) => [-1, 0, 1].flatMap(y => [-1, 0, 1].flatMap(x => y || x ? [[r + y, c + x]] : []));

test('rule 9: at most one lone dead cell', () => {
  for (const kind of KINDS) for (const b of batch(kind, 300, 21)) {
    const lone = b.grid.flatMap((row, r) => row.filter((t, c) => dead(t) && !around(r, c).some(([y, x]) => deadAt(b.grid, y, x)))).length;
    assert.ok(lone <= 1, `${lone} lone cells\n` + show(b));
  }
});

test('rule 7: balanced boards have a symmetry of 0.75 to 0.95', () => {
  for (const kind of ['interior', 'shape', 'drop']) {
    const out = batch(kind, 300, 22).filter(b => b.sig.endsWith(':balanced'));
    assert.ok(out.length >= 100, kind);
    for (const b of out) assert.ok(symmetry(b.grid) >= 0.75 && symmetry(b.grid) <= 0.95, `${symmetry(b.grid)}\n` + show(b));
  }
});

test('rule 1: the dominant motif has 4 dead cells or more', () => {
  // the largest connected mass of dead cells, diagonals included
  const mass = g => { const seen = new Set(); let best = 0;
    g.forEach((row, r) => row.forEach((t, c) => { if (!dead(t) || seen.has(r + ',' + c)) return;
      let n = 0; const todo = [[r, c]]; seen.add(r + ',' + c);
      while (todo.length) { const [y, x] = todo.pop(); n++; for (const [v, u] of around(y, x)) if (deadAt(g, v, u) && !seen.has(v + ',' + u)) { seen.add(v + ',' + u); todo.push([v, u]) } }
      best = Math.max(best, n) })); return best };
  for (const kind of KINDS) for (const b of batch(kind, 300, 23)) {
    assert.ok(b.lead >= 4, show(b));
    const list = b.sig.split(':')[1].split('+'), dCells = b.grid.flat().filter(dead).length;
    // checked on the grid too, where a motif is one mass: not the broken wall or the stalls (several pieces), not
    // a run of repeats (one name, the run counts as a whole), not a teleporter roof (its egresses count)
    if (kind === 'teleport' || list.includes('brokenwall') || list.includes('stalls')) continue;
    if (new Set(list).size === 1 && list.length > 1) assert.ok(dCells >= 4, show(b));
    else assert.ok(mass(b.grid) >= 4, show(b));
  }
});

// ---------- extend (tools/gen-boards.mjs) ----------
const SMALL = { interior: [[7, 7], [9, 9]], other: [[9, 9], [7, 9]] };
const tpl = e => ({ name: e[0], rows: e[6].split('|') });
const num = e => +e[0].slice(2);

test('extend keeps existing entries', () => {
  const prev = extend([], { seed: 1, sizes: SMALL, stopAfter: 30 });
  assert.ok(prev.length > 5, `${prev.length} entries`);
  assert.ok(prev.every(e => /^g-\d+$/.test(e[0]) && e.length === 9));
  const copy = structuredClone(prev), next = extend(prev, { seed: 2, sizes: SMALL, stopAfter: 30 });
  assert.deepEqual(next.slice(0, prev.length), copy);
  assert.ok(next.length > prev.length);
  const top = Math.max(...prev.map(num));
  assert.ok(next.slice(prev.length).every(e => num(e) > top));
  // numbering continues from the highest number ever issued, not only from the names left
  const after = extend(prev, { seed: 3, sizes: SMALL, stopAfter: 30, last: 500 });
  assert.equal(after[prev.length][0], 'g-501');
});

test('extend output is distinct', () => {
  const minDistance = 8, out = extend([], { seed: 5, sizes: SMALL, stopAfter: 50, minDistance });
  const hand = TEMPLATES.slice(0, HAND).map(deadMask), m = out.map(e => deadMask(tpl(e)));
  for (let i = 0; i < out.length; i++) {
    const d = apart(m[i].split(':')[0], minDistance);   // minDistance per 81 cells, scaled by area
    for (let j = i + 1; j < out.length; j++) assert.ok(distance(m[i], m[j]) >= d, `${out[i][0]} ${out[j][0]}`);
    for (const [k, x] of hand.entries()) assert.ok(distance(m[i], x) >= d, `${out[i][0]} ${TEMPLATES[k].name}`);
  }
  for (const e of out) {
    // `every` is written only for drop boards
    if (!e[3].split(' ').includes('drop')) assert.equal(e[7], 0, e[0]);
  }
});

test('extend stops', () => {
  const out = extend([], { seed: 9, sizes: { interior: [[7, 7]], other: [[7, 7]] }, stopAfter: 50 });
  assert.ok(Array.isArray(out) && out.length > 0 && out.length < 1000);
});

test('extend budget', () => {
  const budgetBytes = 3000, out = extend([], { seed: 4, sizes: SMALL, stopAfter: 200, budgetBytes });
  assert.ok(out.length > 0 && JSON.stringify(out).length <= budgetBytes);
});
