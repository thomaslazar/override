import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { balance, dropPlan, forceBoard, overload, KGOAL, OVER_GOAL, chapterOf, difficulty, breather, paramsFor, makeAttempt, GOAL, TALL_CELLS, ENC_FROM, FW_FROM, MAX_LEVEL, clampLevel, boardFor, SHAPES_FROM, TP_FROM, DROP_FROM, FIELD_FROM } from '../src/levels.js';
import { findGroups, hasMove, validSave, isSpawner } from '../src/core.js';
import { parse, TEMPLATES, MIN_SIDE, MAX_W, MAX_H } from '../src/layouts.js';

const byName = new Map(TEMPLATES.map(t => [t.name, t]));
const tmplOf = b => b.kind === 'template' ? byName.get(b.name) : null;
const isInterior = b => !!tmplOf(b)?.tags.includes('interior');
const isField = b => !!tmplOf(b)?.tags.includes('field');
const LAST = 500;

test('chapters are 30 levels', () => {
  assert.deepEqual(chapterOf(1), { n: 1, start: 1, pos: 1 });
  assert.deepEqual(chapterOf(30), { n: 1, start: 1, pos: 30 });
  assert.deepEqual(chapterOf(31), { n: 2, start: 31, pos: 1 });
});

test('difficulty ramps per chapter with a five-level wave', () => {
  for (let l = 1; l <= 300; l++) { const d = difficulty(l); assert.ok(d >= 0 && d <= 1, `level ${l}`) }
  assert.ok(difficulty(29) > difficulty(2));
  assert.ok(difficulty(31) < difficulty(30), 'chapter resets');
  assert.ok(difficulty(31) >= difficulty(1));
  assert.ok(breather(6) && !breather(1) && !breather(5));
  assert.ok(difficulty(6) < difficulty(5));
});

test('parameters stay in range and ease with fails', () => {
  for (let l = 1; l <= 300; l++) {
    const p = paramsFor(l);
    assert.ok(p.n >= 5 && p.n <= 13 && p.k >= (p.over ? 2 : 4) && p.k <= 6 && p.hp >= 1 && p.hp <= 3, `level ${l}`);
    if (l < ENC_FROM) assert.equal(p.enc, 0);
    if (l < FW_FROM) assert.equal(p.fw, 0);
  }
  assert.ok([...Array(300)].some((_, i) => paramsFor(i + 1).k === 6));
});

test('overload is a third of breathers from SHAPES_FROM', () => {
  let n = 0, over = 0;
  for (let l = 1; l <= 600; l++) {
    if (!breather(l) || l < SHAPES_FROM) { assert.equal(overload(l), false, `level ${l}`); continue }
    n++; if (overload(l)) over++;
    assert.equal(paramsFor(l).over, overload(l));
  }
  assert.ok(over / n >= .25 && over / n <= .42, `share ${over / n}`);
});

test('overload levels have 2 to 4 colours, mostly 3', () => {
  const ks = Array.from({ length: 3000 }, (_, i) => i + 1).filter(overload).map(l => paramsFor(l).k);
  const share = k => ks.filter(x => x === k).length / ks.length;
  assert.ok(ks.every(k => k >= 2 && k <= 4));
  assert.ok(share(3) > .45 && share(2) > .1 && share(2) < .3 && share(4) > .1, `${share(2)} ${share(3)} ${share(4)}`);
});

test('4 colours: about a third of chapter 1 and 2 levels, a fifth later, never above d 0.8', () => {
  const share = (a, b) => {
    const ls = Array.from({ length: b - a + 1 }, (_, i) => a + i).filter(l => !overload(l) && paramsFor(l).d <= .8);
    return ls.filter(l => paramsFor(l).k === 4).length / ls.length;
  };
  for (let l = 1; l <= 600; l++) if (paramsFor(l).d > .8) assert.equal(paramsFor(l).k, 6, `level ${l}`);
  assert.ok(Math.abs(share(1, 60) - 1 / 3) <= .08, `ch 1-2 ${share(1, 60)}`);
  assert.ok(Math.abs(share(61, 600) - 1 / 5) <= .08, `later ${share(61, 600)}`);
});

test('colour count ignores fails 1 to 5 and eases from 6 down to 2', () => {
  for (let l = 1; l <= 600; l++) {
    const k = paramsFor(l).k;
    for (let f = 1; f <= 5; f++) assert.equal(paramsFor(l, f).k, k, `level ${l} fails ${f}`);
    assert.equal(paramsFor(l, 6).k, Math.max(2, k - 1), `level ${l}`);
  }
});

test('overload levels set S.over and one tile goal sized by colours, live cells and effort', () => {
  for (const l of Array.from({ length: 300 }, (_, i) => i + 1).filter(overload)) {
    const S = makeAttempt(l, 0), tg = S.goals.filter(g => g.kind === 'tiles');
    assert.equal(S.over, true, `level ${l}`);
    assert.ok(!S.goals.some(g => g.kind === 'crack' || g.kind === 'firewall') || S.board.startsWith('f-'), `level ${l} blockers`);
    if (S.exit?.length) { assert.equal(tg.length, 0, `level ${l}`); continue }
    const effort = TEMPLATES.find(t => t.name === S.board)?.effort ?? 1;
    assert.equal(tg.length, 1, `level ${l}`);
    assert.equal(tg[0].need, Math.round(effort * S.grid.filter(Boolean).length * OVER_GOAL[S.k]), `level ${l}`);
  }
  assert.equal(makeAttempt(5, 0).over, undefined);
});
test('no overload on a debut level', () => {
  for (const l of [TP_FROM, DROP_FROM, FIELD_FROM]) assert.equal(overload(l), false, `level ${l}`);
});

test('every attempt is a valid save, fallbacks and eased colours too', () => {
  // a 3-kind drop board with cracks once gave 4 goals; a 2-colour overload square a 1755-tile goal
  for (let l = 1; l <= 400; l++) for (const fails of [0, 6]) for (const fb of [0, 1, 2]) assert.ok(validSave(makeAttempt(l, fails, 0, 0, 0, fb)), `level ${l} fails ${fails} fb ${fb}`);
});

test('attempts are deterministic, valid and playable', () => {
  for (const l of [1, 2, 3, 4, 7, 12, 25, 30, 31, 58]) {
    const a = makeAttempt(l), b = makeAttempt(l);
    assert.deepEqual(a, b);
    assert.ok(validSave(a), `level ${l} valid`);
    assert.equal(findGroups(a).length, 0);
    assert.ok(hasMove(a));
    assert.ok(a.goals.length >= 1 && a.goals.length <= 3);
  }
});

test('first levels have tile goals only; blockers arrive on schedule', () => {
  for (const l of [1, 2, 3]) {
    const S = makeAttempt(l);
    assert.ok(S.goals.every(g => g.kind === 'tiles'));
    assert.ok(S.enc.every(x => !x) && S.grid.every(x => !x || !x.lock));
  }
  for (let salt = 0; salt < 10; salt++) {
    const F = makeAttempt(FW_FROM, 0, salt), E = makeAttempt(ENC_FROM, 0, salt);
    assert.ok(F.grid.some(x => x && x.lock) && F.goals.some(g => g.kind === 'firewall'), `fw salt ${salt}`);
    assert.ok(E.enc.some(Boolean) && E.goals.some(g => g.kind === 'crack'), `enc salt ${salt}`);
  }
});

test('layout and goals stay across deals and retries; tiles follow the deal', () => {
  const tiles = S => S.grid.map(x => x && x.t);
  const a = makeAttempt(12, 0, 0, 0, 0), b = makeAttempt(12, 2, 0, 0, 3), c = makeAttempt(12, 2, 0, 0, 0);
  assert.deepEqual(a.enc, b.enc);
  assert.deepEqual(a.goals, b.goals);
  assert.notDeepEqual(tiles(a), tiles(b));
  assert.deepEqual(tiles(a), tiles(c));   // same deal, same board (fails below 6 do not change it)
});

test('encrypted cells on square boards are mirrored and never seal a row', () => {
  for (let l = 4; l <= 120; l++) {
    const S = makeAttempt(l), n = S.n;
    if (S.cell || S.spawn || isField(boardFor(l))) continue;
    for (let r = 0; r < n; r++) {
      const row = S.enc.slice(r * n, r * n + n);
      assert.ok(row.filter(Boolean).length <= n - 2, `level ${l} row ${r}`);
      assert.deepEqual(row, row.slice().reverse(), `level ${l} row ${r} mirrored`);
    }
    assert.ok(S.enc.slice(0, 2 * n).every(x => !x), 'top two rows stay free');
    const crack = S.goals.find(g => g.kind === 'crack');
    if (crack) assert.equal(crack.need, S.enc.filter(Boolean).length);
  }
});

test('goals stay the same when easing drops a colour', () => {
  const ls = [12, 25, 29, 58, ...Array.from({ length: 120 }, (_, i) => i + 1).filter(l => paramsFor(l).k >= 5)];
  for (const l of ls) {
    const a = makeAttempt(l, 0), b = makeAttempt(l, 6);
    assert.deepEqual(b.goals, a.goals, `level ${l}`);
    assert.ok(b.goals.every(g => g.kind !== 'tiles' || g.t < b.k), `level ${l} colour`);
  }
});

test('blockers only with their goal, at least one goal', () => {
  for (let l = 1; l <= 60; l++) {
    const S = makeAttempt(l, 0, 0), kinds = S.goals.map(g => g.kind);
    assert.ok(S.goals.length >= 1, `level ${l} has a goal`);
    assert.equal(S.enc.some(Boolean), kinds.includes('crack'), `crack ${l}`);
    assert.equal(S.grid.some(t => t && t.lock), kinds.includes('firewall'), `firewall ${l}`);
  }
});

test('single-colour tiles goal is GOAL times the base size, times the template effort', () => {
  let seen = 0;
  for (let l = 1; l <= 60; l++) {
    const S = makeAttempt(l, 0, 0), tg = S.goals.filter(g => g.kind === 'tiles');
    if (tg.length !== 1) continue;
    const p = paramsFor(l, 0, 0), effort = TEMPLATES.find(t => t.name === S.board)?.effort ?? (p.h >= 12 ? p.w * p.h / TALL_CELLS : 1);
    if (p.over) continue;
    assert.equal(tg[0].need, Math.round(effort * GOAL * (15 + 25 * p.d) * KGOAL[p.k]), `level ${l}`);
    seen++;
  }
  assert.ok(seen > 5);
});

test('layout and goals stay the same across fails', () => {
  for (const l of [4, 12, 25, 37, 50]) {
    const a = makeAttempt(l, 0, 3), b = makeAttempt(l, 3, 3);
    assert.deepEqual(a.enc, b.enc);
    assert.deepEqual(a.goals, b.goals);
    assert.deepEqual(a.grid.map(t => !!(t && t.lock)), b.grid.map(t => !!(t && t.lock)));
  }
});

test('level picker clamps to 1..max and falls back on junk', () => {
  assert.equal(MAX_LEVEL, 9999);
  assert.equal(clampLevel('7', 12, 3), 7);
  assert.equal(clampLevel('40', 12, 3), 12, 'never past the best level');
  assert.equal(clampLevel('0', 12, 3), 1);
  assert.equal(clampLevel('-5', 12, 3), 1);
  assert.equal(clampLevel('4.6', 12, 3), 4, 'whole levels only');
  assert.equal(clampLevel('abc', 12, 3), 3, 'junk keeps the fallback');
  assert.equal(clampLevel('', 12, 3), 3);
  assert.equal(clampLevel('12000', MAX_LEVEL, 3), MAX_LEVEL);
});

test('still-square levels keep their tiles, goals and blockers', () => {
  // level 1 re-recorded when it became a 4-colour level (KGOAL); the others pin the square draw streams (tiles, goals, blockers, firewalls)
  const master = {
    1: ['0010122123202031220322031120010330320110210010022231312102033133', [{ kind: 'tiles', t: 1, need: 62, got: 0 }], '0'.repeat(64)],
    4: ["003241411302121320413202011--1132240110320-30-420421304104203131", [{"kind":"crack","need":4,"got":0},{"kind":"tiles","t":1,"need":31,"got":0}], "0000000000000000000000000001100000000000001001000000000000000000"],
    10: ["423340110142310043104221130--13220--02203413343220210421-321-00231034424-1430022-", [{"kind":"crack","need":8,"got":0},{"kind":"tiles","t":1,"need":43,"got":0}], "000000000000000000000000000110000011000000000000000000002000200000000000100000001"],
    38: ["32031403110212214231400120414134--1--1--103113122213404120014410", [{"kind":"crack","need":6,"got":0},{"kind":"tiles","t":0,"need":38,"got":0}], "0000000000000000000000000000000011011011000000000000000000000000"],
  };
  for (const [l, [grid, goals, enc]] of Object.entries(master)) {
    const S = makeAttempt(+l);
    assert.equal(S.grid.map(x => x ? x.t : '-').join(''), grid, `level ${l}`);
    assert.deepEqual(S.goals, goals);
    assert.equal(S.enc.join(''), enc);
  }
});

test('no templates before SHAPES_FROM; the first template level is a breather', () => {
  for (let l = 1; l < SHAPES_FROM; l++) assert.equal(boardFor(l).kind, 'square', `level ${l}`);
  assert.equal(boardFor(SHAPES_FROM).kind, 'template');
  assert.ok(breather(SHAPES_FROM));
  for (let l = 1; l <= 300; l++) assert.equal(boardFor(l, 2).kind, 'square');
});

test('templates mix in, more towards the end of a chapter', () => {
  const share = (a, b) => { let t = 0; for (let l = a; l <= b; l++) t += boardFor(l).kind === 'template'; return t / (b - a + 1) };
  const early = share(31, 45) + share(61, 75) + share(91, 105), late = share(46, 60) + share(76, 90) + share(106, 120);
  assert.ok(early > .3 && late > early, `early ${early / 3} late ${late / 3}`);
});

test('board depends on level only', () => {
  const l = SHAPES_FROM, a = makeAttempt(l), b = makeAttempt(l, 3, 2, 0.1, 4);
  assert.match(a.board, /^([a-z]+|g-\d+)$/);
  for (const k of ['board', 'n', 'cell', 'spawn']) assert.deepEqual(b[k], a[k], k);
  assert.ok(validSave(a) && hasMove(a) && findGroups(a).length === 0);
});

test('lower-band fallback picks an easier template', () => {
  for (let l = SHAPES_FROM; l <= 120; l++) {
    const b = boardFor(l);
    if (b.kind !== 'template') continue;
    if (isInterior(b)) { assert.equal(boardFor(l, 1).kind, 'square', `level ${l}`); continue }
    if (isField(b)) { assert.ok(!isField(boardFor(l, 1)), `level ${l}`); continue }
    const f = boardFor(l, 1), band = name => TEMPLATES.find(t => t.name === name).dMin;
    assert.equal(f.kind, 'template');
    const drop = name => TEMPLATES.find(t => t.name === name).tags.includes('drop');
    assert.equal(drop(f.name), drop(b.name), `level ${l} keeps drop goals or their absence`);
    assert.ok(band(f.name) < band(b.name) || band(f.name) === Math.min(...TEMPLATES.filter(t => !t.tags.includes('interior') && t.tags.includes('drop') === drop(b.name)).map(t => t.dMin)), `level ${l}`);
    assert.equal(/^(square|tall|wide)/.test(makeAttempt(l, 0, 0, 0, 0, 2).board), true);
  }
});

test('blockers stay in zones', () => {
  let seen = 0;
  for (let l = SHAPES_FROM; l <= 120; l++) {
    if (boardFor(l).kind !== 'template') continue;
    if (isField(boardFor(l))) { const S = makeAttempt(l); assert.ok(validSave(S) && hasMove(S), `level ${l}`); continue }
    const S = makeAttempt(l), b = boardFor(l), t = TEMPLATES.find(x => x.name === b.name), zone = parse(t, b.mirror).zone;
    for (let i = 0; i < S.n * S.n; i++) {
      if (!S.enc[i] && !S.grid[i]?.lock) continue;
      seen++;
      assert.ok(zone.includes(i) && !isSpawner(S, i), `level ${l} cell ${i}`);
    }
    assert.ok(validSave(S) && hasMove(S), `level ${l}`);
  }
  assert.ok(seen > 20);
});

test('patterns on squares', () => {
  const seen = new Set();
  for (let l = ENC_FROM; l <= 120; l++) {
    const S = makeAttempt(l);
    if (S.cell || S.spawn || isField(boardFor(l)) || !S.goals.some(g => g.kind !== 'tiles')) continue;
    assert.match(S.board, /^square:(ring|wall|cross|diagonal|pairs)$/, `level ${l}`);
    seen.add(S.board);
  }
  assert.equal(seen.size, 5);
});

test('templates do not repeat within a few template levels; a flippable one flips on each use', () => {
  // a field level still counts the board it took over (so the other levels keep theirs): read that one from the fixture
  const before = JSON.parse(readFileSync(new URL('./fixtures/boards-before-fields.json', import.meta.url)));
  let last = [], side = {};
  for (let l = SHAPES_FROM; l <= 300; l++) {
    const b = isField(boardFor(l)) ? before[l] : boardFor(l);
    if (b.kind !== 'template') continue;
    if (l % 5 !== 0) assert.ok(!last.slice(0, 2).includes(b.name), `level ${l} ${b.name} after ${last}`);
    if (TEMPLATES.find(t => t.name === b.name).mirror) { if (b.name in side) assert.notEqual(b.mirror, side[b.name], `level ${l}`); side[b.name] = b.mirror }
    last.unshift(b.name);
  }
});

test('no teleporter templates before TP_FROM; TP_FROM is a breather with one', () => {
  const tele = l => { const b = boardFor(l); return b.kind === 'template' && TEMPLATES.find(t => t.name === b.name).tags.includes('teleport') };
  for (let l = 1; l < TP_FROM; l++) assert.ok(!tele(l), `level ${l}`);
  assert.ok(breather(TP_FROM) && tele(TP_FROM));
  let seen = 0;
  for (let l = TP_FROM; l <= 150; l++) if (tele(l)) {
    const S = makeAttempt(l);
    assert.ok(S.tp?.length && validSave(S) && hasMove(S), `level ${l}`);
    seen++;
  }
  assert.ok(seen >= 5, `${seen} teleporter levels`);
});

test('drop goals only from DROP_FROM, on drop templates; DROP_FROM is a breather with one', () => {
  const dropBoard = l => { const b = boardFor(l); return b.kind === 'template' && TEMPLATES.find(t => t.name === b.name).tags.includes('drop') };
  for (let l = 1; l < DROP_FROM; l++) assert.ok(!makeAttempt(l).goals.some(g => g.kind === 'drop') && !dropBoard(l), `level ${l}`);
  assert.ok(breather(DROP_FROM) && dropBoard(DROP_FROM));
  let seen = 0;
  for (let l = DROP_FROM; l <= 150; l++) {
    const S = makeAttempt(l), drops = S.goals.filter(g => g.kind === 'drop');
    assert.equal(drops.length > 0, dropBoard(l), `level ${l}`);
    if (!drops.length) { assert.ok(!S.exit && !S.drops, `level ${l}`); continue }
    seen++;
    assert.ok(S.exit.length && Number.isInteger(S.drops.every) && S.drops.wait === S.drops.every, `level ${l}`);
    assert.ok(drops.every(g => g.need >= 1 && g.got === 0) && drops.reduce((s, g) => s + g.need, 0) <= 12 && S.drops.max >= 2, `level ${l}`);
    assert.equal(new Set(drops.map(g => g.d)).size, drops.length, `level ${l}`);
    assert.ok(S.goals.length <= 3 && validSave(S) && hasMove(S), `level ${l}`);
    for (const s of S.spawn ?? []) if (s.d >= 0) assert.ok(drops.some(g => g.d === s.d), `level ${l} spawner kind ${s.d}`);
  }
  assert.ok(seen >= 5, `${seen} drop levels`);
});

test('a template\'s starting drops are placed', () => {
  // no library template starts with drops; place one on row 1 of level DROP_FROM's own template
  const t = TEMPLATES.find(x => x.name === boardFor(DROP_FROM).name), saved = t.rows[1], cells = saved.split(' ');
  const c = cells.indexOf('.'), i = parse(t).n + (boardFor(DROP_FROM).mirror ? cells.length - 1 - c : c);
  t.rows[1] = cells.map((x, j) => j === c ? 'D2' : x).join(' ');
  try {
    const l = DROP_FROM, S = makeAttempt(l);
    assert.deepEqual(S.grid[i], { id: S.grid[i].id, t: -1, s: null, lock: false, d: 2 });
    assert.ok(S.goals.some(g => g.kind === 'drop' && g.d === 2) && S.drops.wait === 0 && validSave(S));
  } finally { t.rows[1] = saved }
});

const plain = l => !boardFor(l).name && boardFor(l).kind !== 'template';

test('plain levels draw rectangles', () => {
  let rect = 0, tall = 0, wide = 0, total = 0;
  for (let l = 1; l <= 300; l++) {
    if (!plain(l)) continue;
    const p = paramsFor(l);
    assert.deepEqual(p, paramsFor(l));
    assert.ok(p.w >= MIN_SIDE && p.w <= MAX_W && p.h >= MIN_SIDE && p.h <= MAX_H, `level ${l}`);
    assert.equal(p.n, Math.max(p.w, p.h));
    total++;
    if (p.w !== p.h) rect++;
    if (p.h > p.w) tall++;
    if (p.w > p.h) wide++;
  }
  assert.ok(rect >= .3 * total, `${rect}/${total} rectangles`);
  assert.ok(tall > wide);
});

test('rectangle boards are valid and playable', () => {
  let seen = 0;
  for (let l = 1; l <= 500 && seen < 40; l++) {
    if (!plain(l) || paramsFor(l).w === paramsFor(l).h) continue;
    const S = makeAttempt(l), { n, w, h } = S;
    seen++;
    assert.ok(validSave(S), `level ${l}`);
    assert.ok(hasMove(S), `level ${l}`);
    for (let i = 0; i < n * n; i++) if (i % n >= w || Math.floor(i / n) >= h) assert.ok(!S.grid[i] && !S.enc[i], `level ${l} cell ${i}`);
  }
  assert.equal(seen, 40);
});

test('patterns stay inside the rectangle and leave two free cells per row', () => {
  for (let l = 4; l <= 300; l++) {
    const S = makeAttempt(l), { n, w, h } = S;
    if (S.spawn || S.tp || !plain(l)) continue;
    for (let r = 0; r < n; r++) {
      const row = S.enc.slice(r * n, r * n + n);
      assert.ok(r < h || row.every(x => !x), `level ${l} row ${r}`);
      assert.ok(row.slice(w).every(x => !x), `level ${l} padding columns`);
      assert.ok(row.filter(Boolean).length <= w - 2, `level ${l} row ${r}`);
    }
  }
});
test('tile goal colours never repeat between neighbouring levels', async () => {
  const { makeAttempt: mkA } = await import('../src/levels.js');
  const shown = l => mkA(l).goals.filter(g => g.kind === 'tiles').map(g => mkA(l).types[g.t]);
  let prev = shown(1);
  for (let l = 2; l <= 80; l++) { const cur = shown(l); assert.ok(!cur.some(c => prev.includes(c)), `levels ${l - 1} and ${l}`); prev = cur }
});

test('forceBoard pins a board and unpins', () => {
  try {
    forceBoard({ kind: 'template', name: 'heart', mirror: false });
    assert.equal(boardFor(30).name, 'heart');
  } finally { forceBoard(null) }
  assert.notEqual(boardFor(30), undefined);
});

test('unknown template name falls back to a plain board', () => {
  forceBoard({ kind: 'template', name: 'g-nope', mirror: false });
  try {
    let S;
    assert.doesNotThrow(() => { S = makeAttempt(30) });
    assert.ok(!S.board.startsWith('g-nope'));
    assert.equal(boardFor(30).kind, 'square');
  } finally { forceBoard(null) }
});

/* ---------- board picks over levels 1 to 500 ---------- */

test('no interior or generated boards before SHAPES_FROM', () => {
  for (let l = 1; l < SHAPES_FROM; l++) assert.ok(!tmplOf(boardFor(l)), `level ${l}`);
});

test('interior boards only in plain slots, at the level’s own size', () => {
  let seen = 0;
  for (let l = 1; l <= LAST; l++) {
    const b = boardFor(l);
    if (!isInterior(b)) continue;
    const t = tmplOf(b), { w, h } = parse(t), p = paramsFor(l, 0, 0), d = difficulty(l);
    assert.deepEqual([w, h], [p.w, p.h], `level ${l} ${b.name}`);
    assert.ok(d >= t.dMin && d <= t.dMax, `level ${l} ${b.name} band`);
    seen++;
  }
  assert.ok(seen > 20, `${seen} interior levels`);
});

test('a size without an interior board in band takes the plain board', () => {
  const inner = TEMPLATES.filter(t => t.tags.includes('interior')), saved = inner.map(t => t.dMin);
  const levels = [];
  for (let l = SHAPES_FROM; l <= 200; l++) if (isInterior(boardFor(l))) levels.push(l);
  assert.ok(levels.length > 5);
  inner.forEach(t => { t.dMin = 2 });
  try {
    for (const l of levels) assert.equal(boardFor(l, 0, []).kind, 'square', `level ${l}`);
  } finally { inner.forEach((t, i) => { t.dMin = saved[i] }) }
});

test('interior share of plain slots is 35 to 65 %', () => {
  let plainSlots = 0, inner = 0;
  for (let l = SHAPES_FROM; l <= LAST; l++) {
    const b = boardFor(l);
    if (b.kind === 'square' || isInterior(b)) { plainSlots++; inner += isInterior(b) }
  }
  const s = inner / plainSlots;
  assert.ok(s >= .35 && s <= .65, `interior share ${s}`);
});

test('hand-made share of template slots is 20 to 45 %', () => {
  // forced picks (TP_FROM, DROP_FROM, every 5th level's tags) are left out: no generated board has the spike tags yet
  let slots = 0, hand = 0;
  for (let l = SHAPES_FROM; l <= LAST; l++) {
    const t = tmplOf(boardFor(l));
    if (!t || t.tags.includes('interior') || chapterOf(l).pos % 5 === 0 || l === TP_FROM || l === DROP_FROM) continue;
    slots++; hand += !t.tags.includes('gen');
  }
  const s = hand / slots;
  assert.ok(s >= .2 && s <= .45, `hand-made share ${s}`);
});

test('no board repeats within 50 template picks (median repeat gap)', () => {
  const at = {}, gaps = [];
  let i = 0;
  for (let l = SHAPES_FROM; l <= LAST; l++) {
    const t = tmplOf(boardFor(l));
    if (!t || t.tags.includes('interior')) continue;
    if (t.name in at) gaps.push(i - at[t.name]);
    at[t.name] = i++;
  }
  gaps.sort((a, b) => a - b);
  assert.ok(gaps.length && gaps[gaps.length >> 1] >= 50, `median gap ${gaps[gaps.length >> 1]} of ${gaps.length}`);
});

test('no signature repeats within 10 template picks', () => {
  const last = [];
  let bad = 0, n = 0;
  for (let l = SHAPES_FROM; l <= LAST; l++) {
    const t = tmplOf(boardFor(l));
    if (!t || t.tags.includes('interior')) continue;
    n++;
    if (t.sig && last.slice(0, 10).includes(t.sig)) bad++;
    last.unshift(t.sig);
  }
  // 2 %: a signature may repeat when every board left in the pool shares one of the last 10
  assert.ok(bad <= n * .02, `${bad} of ${n} picks repeat a signature`);
});

test('a spike-tag board repeats within 50 template picks only after the rest of its pool came up', () => {
  // with today's bands no spike repeat falls inside 50 picks; the check guards narrower tuned pools
  const spike = ['walled', 'split', 'funnel'], seq = [];
  for (let l = SHAPES_FROM; l <= LAST; l++) {
    const t = tmplOf(boardFor(l));
    if (!t || t.tags.includes('interior')) continue;
    if (chapterOf(l).pos % 5 === 0 && l !== TP_FROM && l !== DROP_FROM) {
      const d = difficulty(l), pool = TEMPLATES.filter(x => !x.tags.includes('interior') && !(x.tags.includes('teleport') && l < TP_FROM) && !(x.tags.includes('drop') && l < DROP_FROM)
        && d >= x.dMin && d <= x.dMax && x.tags.some(y => spike.includes(y))).map(x => x.name);
      const at = seq.lastIndexOf(t.name);
      if (pool.includes(t.name) && at >= 0 && seq.length - at < 50) {
        const between = new Set(seq.slice(at + 1).filter(x => pool.includes(x)));
        assert.ok(between.size >= pool.length - 1, `level ${l} ${t.name} after ${seq.length - at} picks, ${between.size} of ${pool.length} pool boards between`);
      }
    }
    seq.push(t.name);
  }
});

/* ---------- box fields ---------- */

test('a field level places its boxes and cages as drawn and keeps them on a retry', () => {
  forceBoard({ kind: 'template', name: 'checker', mirror: false });
  const L = parse(TEMPLATES.find(t => t.name === 'checker'));
  for (const fails of [0, 1, 2]) {
    const S = makeAttempt(60, fails);
    for (const { i, hp } of L.boxes) assert.equal(S.enc[i], hp);
    for (const i of L.cages) assert.ok(S.grid[i].lock);
    assert.equal(S.enc.filter(Boolean).length, L.boxes.length);
  }
  forceBoard(null);
});

test('field goals: crack (and cage) goals, sometimes a tile goal, sometimes only tiles', () => {
  forceBoard({ kind: 'template', name: 'checker', mirror: false });
  const kinds = { crack: 0, mixed: 0, tiles: 0 };
  for (let salt = 0; salt < 200; salt++) {
    const g = makeAttempt(60, 0, salt).goals.map(x => x.kind);
    kinds[g.includes('crack') ? (g.includes('tiles') ? 'mixed' : 'crack') : 'tiles']++;
  }
  forceBoard(null);
  assert.ok(kinds.crack > 90 && kinds.crack < 150 && kinds.mixed > 25 && kinds.mixed < 75 && kinds.tiles > 10 && kinds.tiles < 50, JSON.stringify(kinds));
});

test('a field with less teardown than the level\'s target always gets a tile goal; a heavy one need not', () => {
  const goals = (name, level) => { forceBoard({ kind: 'template', name, mirror: false });
    try { return Array.from({ length: 100 }, (_, salt) => makeAttempt(level, 0, salt).goals.map(x => x.kind)) } finally { forceBoard(null) } };
  for (const g of goals('f-34', 57)) assert.ok(g.includes('tiles'), JSON.stringify(g));   // 6 hits, target 8 + 14 d
  const heavy = goals('checker', 31);   // 72 hits at d 0.25
  assert.ok(heavy.some(g => g.includes('crack') && !g.includes('tiles')));
  assert.ok(heavy.some(g => g.includes('crack') && g.includes('tiles')));
});

test('levels keep their board unless they became a field, and fields start at FIELD_FROM', () => {
  const before = JSON.parse(readFileSync(new URL('./fixtures/boards-before-fields.json', import.meta.url)));
  let fields = 0;
  for (let l = 1; l <= 300; l++) {
    const b = boardFor(l), isField = b.kind === 'template' && TEMPLATES.find(t => t.name === b.name).tags.includes('field');
    if (isField) { fields++; assert.ok(l >= FIELD_FROM, `level ${l}`) } else assert.deepEqual(b, before[l], `level ${l}`);
  }
  assert.ok(fields >= 25 && fields <= 70, `fields ${fields}`);
});

test('no field repeats within its window', () => {
  const seen = [];
  for (let l = FIELD_FROM; l <= 400; l++) { const b = boardFor(l); if (b.kind === 'template' && b.name.startsWith('f-')) { assert.ok(!seen.slice(-20).includes(b.name), `${b.name} at ${l}`); seen.push(b.name) } }
});

test('pure checker fields take a share of the field levels', () => {
  let fields = 0, checker = 0;
  for (let l = 26; l <= 500; l++) {
    const t = tmplOf(boardFor(l));
    if (!t?.tags.includes('field')) continue;
    fields++; if (/^field:[^:]+:full:checker:/.test(t.sig)) checker++;
  }
  assert.ok(checker >= .2 * fields && checker <= .5 * fields, `${checker} of ${fields}`);
});

test('dropPlan totals', () => {
  for (let d = 0; d <= 1; d += .1) for (let e = .5; e <= 1.5; e += .25) for (const kinds of [1, 2, 3]) for (const over of [false, true]) {
    const p = dropPlan(d, e, kinds, over), total = p.need * kinds, [lo, hi] = over ? [8, 12] : [3, 8];
    assert.ok(total >= lo && total <= hi, `d ${d} e ${e} k ${kinds} over ${over}: ${total}`);
    assert.ok(kinds < 2 || p.need >= 2);
    assert.equal(p.max, d >= .5 ? 3 : 2);
    assert.equal(p.every, 2);
  }
});

test('drop share: drop levels are 0.10 to 0.16 of levels 21 to 300', () => {
  let n = 0, drops = 0;
  for (let l = DROP_FROM; l <= 300; l++, n++) if (makeAttempt(l).goals.some(g => g.kind === 'drop')) drops++;
  assert.ok(drops / n >= .1 && drops / n <= .16, `${drops} of ${n}`);
});

test('plain tall boards: 11 to 13 rows on 0.15 to 0.35 of levels 11 to 600, never before 11, all within the limits', () => {
  const tall = l => paramsFor(l).h >= 11;
  for (let l = 1; l < SHAPES_FROM; l++) assert.ok(paramsFor(l).h <= 11, `level ${l}`); // the old tall draw already reached 11
  const share = Array.from({ length: 590 }, (_, i) => i + 11).filter(tall).length / 590;
  assert.ok(share >= .15 && share <= .35, `share ${share}`);
  for (let l = 1; l <= 600; l++) { const { w, h } = paramsFor(l); assert.ok(w >= MIN_SIDE && w <= MAX_W && h >= MIN_SIDE && h <= MAX_H); }
});

test('balance marks need outside 70 to 140 % of the target', () => {
  const target = Math.round(8 + 14 * difficulty(50));
  assert.equal(balance(50, target), null);
  assert.equal(balance(50, Math.ceil(target * 1.45)), 'hard');
  assert.equal(balance(50, Math.floor(target * .65)), 'easy');
  assert.equal(balance(50, undefined), null);
});
