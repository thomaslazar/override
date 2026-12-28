// Greedy bot over the core API. Pure. Sets each attempt's move limit (spec, Move limit from the bot).
import { move, validMoves, won, hash, rngFor, isDrop, DROP_KINDS } from './core.js';
import { exitDistance } from './layouts.js';
import { makeAttempt, boardFor, difficulty, paramsFor } from './levels.js';

export const CAP = 80, K = 1.3, C = 1, RUNS = 3, SALTS = 10, TEMPLATE_SALTS = 3;   // salts per drop on a square, on a template
// Same as a JSON round trip of S (tiles, enc, goals and drops are the only nested state move changes), but faster;
// static board arrays (cell, spawn, tp, exit) stay shared.
const copy = S => ({ ...S, types: [...S.types], grid: S.grid.map(x => x && { ...x }), enc: [...S.enc], goals: S.goals.map(g => ({ ...g })),
  ...S.drops && { drops: { ...S.drops } } });
// Per board (keyed by its shared S.exit): steps from each cell to a drop point, and the farthest finite one.
const dists = new WeakMap();
function exitDist(S){
  if (!dists.has(S.exit)) { const d = exitDistance(S, S.n); dists.set(S.exit, { d, far: Math.max(...d.filter(Number.isFinite)) }) }
  return dists.get(S.exit);
}
// Goal progress first, then specials on the board, then tiles cleared (new ids). A drop on the board counts
// towards its goal by how near it is to a drop point (a step closer is worth more than a plain clear).
function value(S){
  let v = won(S) ? 1e6 : 0;
  const near = Array(DROP_KINDS).fill(0);
  if (S.exit) {
    const { d, far } = exitDist(S);
    S.grid.forEach((x, i) => { if (isDrop(x) && d[i] <= far) near[x.d] += 1 - d[i] / (far + 1) });
  }
  for (const g of S.goals) v += 1000 * Math.min(g.got + (g.kind === 'drop' ? near[g.d] : 0), g.need) / g.need;
  for (const x of S.grid) if (x && x.s) v += 15;
  return v + S.ids * .5;
}
// One greedy step. Candidates run on a copy with a scrambled refill seed (independent of S.seed),
// so the bot never sees the refills that will really fall.
// Bot work: the steps (falls, waves, ...) of the candidate moves pick simulates. A seeded, machine-independent measure
// of bot time (cascade-heavy boards, such as 2-colour overload levels, cost far more per move).
// A pick stops trying candidates once it has spent PICK_WORK (above any normal level's pick; measured max about 2400);
// a level's preparation starts another bot game only while its work plus its costliest game so far stays within
// PREP_WORK (about 2 to 3 s in node; the first game always plays). Both keep prepare bounded on any board.
let work = 0;
export const workDone = () => work, PICK_WORK = 3000, PREP_WORK = 150000;
const budget = () => { const w0 = work; let g = 0; return {
  room: () => work - w0 + g <= PREP_WORK,
  play: f => { const a = work, r = f(); g = Math.max(g, work - a); return r } } };
export function pick(S, rnd){
  const ms = validMoves(S, true), w0 = work;
  if (!ms.length) return null;
  let best = ms[0], bv = -Infinity;
  for (const [a, b] of ms) for (const [x, y] of [[a, b], [b, a]]) {
    if (work - w0 > PICK_WORK) return best;
    const T = copy(S); T.seed = hash(991, S.level, S.spawns, S.moves); work += move(T, x, y).steps.length;
    const v = value(T) + rnd() * .01;
    if (v > bv) { bv = v; best = [x, y] }
  }
  return best;
}
// Plays a copy of S with the given refill seed and no limit; returns the moves used, or Infinity at the cap.
export function solve(S0, seed, nice = false){
  const S = copy(S0);
  S.nice = nice; S.limit = 0; S.moves = CAP; S.seed = hash(S0.seed, seed, 17);
  const rnd = rngFor(seed, 19);
  while (!won(S) && S.moves > 0) {
    const best = pick(S, rnd);
    if (!best) return Infinity;
    move(S, best[0], best[1]);
  }
  return won(S) ? CAP - S.moves : Infinity;
}
export const MIN_LIMIT = 10;
// K at difficulty 0 falls by K_HARD at difficulty 1 (1.3 to 1.1 x need): relaxed on chapter starts and breathers, tight on spikes;
// from the 3rd fail each retry adds 10 % (capped at 40 %)
export const K_HARD = .2;
// Spare moves on an overload level, so its margin sits above the usual one (its goal is light, the limit generous).
export const OVER_SPARE = 3;
// Spare moves on a normal 4-colour level: the bot sees chain reactions people miss (play logs of 2026-12-28: 43 % of
// first tries lost there, 18 % elsewhere).
export const FOUR_SPARE = 2;
// Most goal tiles per move there: on boards where the bot sets off huge chains its need alone allows far more (244 in 12).
export const FOUR_TILES = 7;
export const limitFor = (need, fails, d = 0) => Math.ceil(Math.max(MIN_LIMIT, Math.ceil(need * (K - K_HARD * d) + C)) * (1 + Math.min(.4, Math.max(0, fails - 2) * .1)));
// Ready-to-play attempt. First for a level: on the level's own board, tries salts on deal 0, then lowers difficulty in
// steps of 0.1 (to 0.5 on a template, 1 on a square), until all RUNS bot runs finish (layout and goals); a template that
// never does (TEMPLATE_SALTS salts per drop, so a hopeless one costs little) falls back to a lower-band template (fb 1), then a square (fb 2). Then the bot plays up to DEALS seeded tile
// boards (deals) of that layout once each, while the work budget lasts (PREP_WORK); the easiest and the hardest are dropped, the median sets need for every
// attempt of the level, and up to KEEP deals are kept. Memoised as {salt, drop, fb, need, deals} (last 8 levels). An
// attempt plays deals[pick % deals.length]; retries keep need, so the move count only changes by limitFor's fail easing.
export const DEALS = 12, KEEP = 10;
// The first salt, drop and fallback whose RUNS runs all finish; `run(S, k)` plays run k (solve by default). Out of
// budget `B`, a salt takes the runs it has (at least one, all finished), and a template stops trying salts (on to the square).
export function search(level, run = solve, B = budget()){
  for (let fb = 0; fb <= 2; fb++) {
    if (fb === 1 && boardFor(level, 1).name === boardFor(level, 0).name) continue;   // the lower band gave the same template
    const square = boardFor(level, fb).kind === 'square', most = square ? 1 : .5, salts = square ? SALTS : TEMPLATE_SALTS;
    tries: for (let drop = 0; drop <= most; drop = Math.round((drop + .1) * 10) / 10) for (let salt = 0; salt < salts; salt++) {
      if (!square && !B.room()) break tries;
      const S = makeAttempt(level, 0, salt, drop, 0, fb);
      const r = [];   // a run that hits the cap rules the salt out, so later runs are skipped
      for (let k = 0; k < RUNS && (k === 0 || Number.isFinite(r[k - 1]) && B.room()); k++) r.push(B.play(() => run(S, k)));
      if (Number.isFinite(r[r.length - 1])) return { salt, drop, fb, need0: r.sort((a, b) => a - b)[r.length >> 1] };
    }
    if (square) break;   // later fallbacks are squares too
  }
  return { salt: 0, drop: 1, fb: 2, need0: CAP };   // unreachable in practice; keeps the game going
}
const first = new Map();
export const forget = () => first.clear();   // for offline tools: a changed board or effort must not hit the memo
function base(level){
  if (first.has(level)) return first.get(level);
  const B = budget(), found = search(level, solve, B), all = [{ d: 0, need: found.need0 }];
  for (let d = 1; d < DEALS && B.room(); d++) all.push({ d, need: B.play(() => solve(makeAttempt(level, 0, found.salt, found.drop, d, found.fb), 0)) });
  const runs = all.filter(x => Number.isFinite(x.need)).sort((a, b) => a.need - b.need || a.d - b.d);
  const kept = runs.length > 2 ? runs.slice(1, -1) : runs;
  const f = { salt: found.salt, drop: found.drop, fb: found.fb, need: kept[kept.length >> 1].need, deals: kept.slice(0, KEEP).map(x => x.d) };
  first.set(level, f);
  if (first.size > 8) first.delete(first.keys().next().value);
  return f;
}
// `help` false: retries never get easier (2 fails is the most without any easing).
export function prepare(level, fails = 0, pick = 0, help = true){
  const f = base(level), eased = help ? fails : Math.min(fails, 2), S = makeAttempt(level, eased, f.salt, f.drop, f.deals[pick % f.deals.length], f.fb);
  S.fails = fails;
  const d = difficulty(level), four = !S.over && paramsFor(level, 0, f.drop).k === 4, spare = S.over ? OVER_SPARE : four ? FOUR_SPARE : 0;
  S.need = f.need; S.limit = S.moves = limitFor(f.need, eased, d) + spare;
  if (four) {   // from the first try's limit, so retries keep the goal
    const tiles = S.goals.filter(g => g.kind === 'tiles'), sum = tiles.reduce((n, g) => n + g.need, 0), most = FOUR_TILES * (limitFor(f.need, 0, d) + spare);
    if (sum > most) for (const g of tiles) g.need = Math.floor(g.need * most / sum);
  }
  return S;
}
