import test from 'node:test';
import assert from 'node:assert/strict';
import { logFrom, attemptOf, startAttempt, resume, close, logMove, logShop, logWallet, logPayout, logContinue, entryOf, setOn, trim, fileOf } from '../src/plays.js';

const mkS = (level = 3, fails = 0) => ({ level, fails, n: 7, k: 4, limit: 20, need: 15, salt: 1, drop: 0, moves: 5,
  goals: [{ kind: 'tiles', t: 2, need: 9, got: 4 }, { kind: 'crack', need: 3, got: 1 }] });
const mk = S => attemptOf(S ?? mkS(), 'T');
const open = l => { const a = l.attempts.at(-1); return a && a.end === null ? a : null; };

test('logFrom repairs junk, keeps a valid log', () => {
  for (const x of [null, 'x', { attempts: 5 }, { on: 'yes' }]) {
    const l = logFrom(x);
    assert.equal(l.v, 1); assert.equal(l.on, false); assert.deepEqual(l.attempts, []); assert.equal(l.id, null);
  }
  const a = [{ level: 1, moves: [] }];
  assert.deepEqual(logFrom({ on: true, id: 'abcdefgh', attempts: a }).attempts, a);
});

test('logFrom drops attempts without a moves array', () => {
  const good = { level: 1, moves: [] };
  assert.deepEqual(logFrom({ attempts: [null, 5, {}, { moves: 1 }, good] }).attempts, [good]);
});

test('start, two moves, close as won', () => {
  const S = mkS(), l = logFrom(null), a = mk(S);
  assert.deepEqual(a.goals, [{ kind: 'tiles', t: 2, need: 9 }, { kind: 'crack', need: 3 }]);
  assert.equal(a.limit, 20); assert.equal(a.end, null);
  startAttempt(l, a); logMove(l, { n: 1 }); logMove(l, { n: 2 });
  close(l, 'won', S, 42);
  assert.equal(a.moves.length, 2); assert.equal(a.end, 'won'); assert.equal(a.left, 15); assert.equal(a.t, 42);
  assert.equal(open(l), null);
});

test('resume', () => {
  const l = logFrom(null), a = mk();
  startAttempt(l, a);
  assert.equal(resume(l, mkS(3, 0)), true); assert.equal(a.end, null);
  assert.equal(resume(l, mkS(3, 1)), false); assert.equal(a.end, 'left'); assert.equal(a.left, null);
  const b = mk(); startAttempt(l, b);
  assert.equal(resume(l, mkS(4, 0)), false); assert.equal(b.end, 'left');
});

test('entryOf', () => {
  const steps = [{ k: 'swap' }, { k: 'wave', fired: [{ i: 1, s: 'h' }], cleared: [{}, {}, {}], created: [{}] },
    { k: 'fall' }, { k: 'wave', fired: [], cleared: [{}, {}, {}, {}], created: [] }, { k: 'shuffle' }];
  assert.deepEqual(entryOf(mkS(), steps, 4), { n: 4, w: 2, c: 7, sm: 1, sf: 1, g: [4, 1], sh: 1 });
  assert.equal(entryOf(mkS(), [{ k: 'back' }], 1).sh, 0);
});

test('trim drops oldest closed, never the open one', () => {
  const l = logFrom(null);
  for (let i = 0; i < 200; i++) { const a = mk(); a.level = i; a.moves = Array.from({ length: 50 }, (_, n) => ({ n })); startAttempt(l, a); }
  trim(l, 20000);
  assert.ok(JSON.stringify(l).length <= 20000);
  assert.equal(l.attempts.at(-1).level, 199); assert.equal(open(l), l.attempts.at(-1));
});

test('setOn off drops the open attempt', () => {
  const l = logFrom(null);
  startAttempt(l, mk()); close(l, 'won'); startAttempt(l, mk());
  setOn(l, false); assert.equal(l.attempts.length, 1); assert.equal(open(l), null);
});

test('fileOf', () => {
  const l = logFrom({ id: 'abcdefgh' });
  const f = fileOf(l, { w: 390 }, new Date('2026-11-13T10:00:00Z'));
  assert.equal(f.name, 'override-plays-2026-11-13.json');
  const o = JSON.parse(f.text); assert.equal(o.v, 1); assert.equal(o.id, 'abcdefgh'); assert.equal(o.device.w, 390); assert.deepEqual(o.attempts, []);
});

test('closing as left keeps the accumulated seconds', () => {
  const l = logFrom({ on: true }); startAttempt(l, mk()); l.attempts[0].t = 17; startAttempt(l, mk());
  assert.equal(l.attempts[0].end, 'left'); assert.equal(l.attempts[0].t, 17);
});

test('a won close records score and spare, a lost one neither', () => {
  const l = logFrom(null), a = mk(); startAttempt(l, a);
  close(l, 'won', { ...mkS(), moves: 0, score: 1234, spare: 3 }, 9);
  assert.equal(a.score, 1234); assert.equal(a.spare, 3); assert.equal(a.left, 17);
  const b = mk(); startAttempt(l, b);
  close(l, 'lost', { ...mkS(), score: 50 }, 9);
  assert.equal(b.score, undefined); assert.equal(b.spare, undefined);
});

test('attempt records board', () => {
  assert.equal(attemptOf({ ...mkS(), board: 'pocket' }, 'T').board, 'pocket');
  assert.equal(attemptOf(mkS(), 'T').board, 'square');
});

test('a drop goal keeps its kind in the log', () => {
  const S = { ...mkS(), goals: [{ kind: 'drop', d: 1, need: 2, got: 0 }] };
  assert.deepEqual(mk(S).goals, [{ kind: 'drop', d: 1, need: 2 }]);
});

test('attempt records the gear used', () => {
  assert.deepEqual(attemptOf({ ...mkS(), gear: ['worm', 'moves'] }, 'T').gear, ['worm', 'moves']);
  assert.deepEqual(attemptOf(mkS(), 'T').gear, []);
});

test('a tool entry carries the tool and the usual counts', () => {
  const steps = [{ k: 'wave', fired: [], cleared: [{}], created: [] }];
  assert.deepEqual(entryOf(mkS(), steps, 3, 'hammer'), { n: 3, w: 1, c: 1, sm: 0, sf: 0, g: [4, 1], sh: 0, tool: 'hammer' });
  assert.equal('tool' in entryOf(mkS(), steps, 3), false);
});

test('attempt logs the bot limit and the moves gear added', () => {
  assert.equal(attemptOf({ ...mkS(), limit: 24, base: 20 }, 'T').limit, 20);
  assert.equal(attemptOf({ ...mkS(), limit: 24, base: 20 }, 'T').extra, 4);
  assert.equal(attemptOf({ ...mkS(), base: 20 }, 'T').extra, undefined);
  assert.equal(attemptOf(mkS(), 'T').limit, 20);
});

test('money: shop buys wait for the next attempt, which gets the wallet; a win records its payout once', () => {
  const l = logFrom({ on: true, id: 'abcdefgh' });
  logShop(l, 'swap'); logShop(l, 'hammer');
  assert.deepEqual(logFrom(JSON.parse(JSON.stringify(l))).shop, ['swap', 'hammer']);
  startAttempt(l, mk());
  logWallet(l, { cred: 120, items: { worm: 2, bomb: 0, swap: 1 } }, ['bomb']);
  const a = l.attempts.at(-1);
  assert.deepEqual(a.wallet, { cred: 120, items: { worm: 2, swap: 1 } });
  assert.deepEqual(a.bought, ['bomb']); assert.deepEqual(a.shop, ['swap', 'hammer']); assert.deepEqual(l.shop, []);
  logPayout(l, 3, 40, 'worm', 160);
  assert.equal(a.got, undefined);   // not won yet
  close(l, 'won', mkS(), 30);
  logPayout(l, 3, 40, 'worm', 160); logPayout(l, 3, 0, null, 160);
  assert.equal(a.got, 40); assert.equal(a.loot, 'worm'); assert.equal(a.cred, 160);
  const off = logFrom(null); logShop(off, 'swap'); assert.deepEqual(off.shop, []);
});

test('logContinue reopens the lost attempt and counts', () => {
  const l = logFrom({ on: true }); startAttempt(l, mk());
  logContinue(l, 3); assert.equal(l.attempts[0].cont, undefined);   // still open
  close(l, 'lost', mkS(), 30); logContinue(l, 4); assert.equal(l.attempts[0].end, 'lost');   // other level
  logContinue(l, 3);
  assert.equal(l.attempts[0].end, null); assert.equal(l.attempts[0].left, null); assert.equal(l.attempts[0].cont, 1);
  close(l, 'lost', mkS(), 40); logContinue(l, 3); assert.equal(l.attempts[0].cont, 2);
});
