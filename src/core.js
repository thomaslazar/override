// Override rules. Pure: no DOM, no storage. Everything random is seeded.

/* ---------- random ---------- */
export function mulberry32(a){
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 };
}
export function hash(...xs){
  let h = 2166136261;
  for (const x of xs) { h ^= x | 0; h = Math.imul(h, 16777619); h ^= h >>> 13 }
  return h >>> 0;
}
export const rngFor = (...xs) => mulberry32(hash(...xs));

/* ---------- board helpers ---------- */
export const TYPES = 7;   // glyph and colour slots; a level uses k of them
export const DROP_KINDS = 3;   // drop tile kinds (spec, Drop tiles and the drop goal)
const range = (a, b) => Array.from({ length: b - a }, (_, k) => a + k);
export const rc = (S, i) => [Math.floor(i / S.n), i % S.n];
export const at = (S, r, c) => r >= 0 && c >= 0 && r < S.n && c < S.n ? r * S.n + c : -1;
export const nbrs = (S, i) => { const [r, c] = rc(S, i); return [at(S, r - 1, c), at(S, r + 1, c), at(S, r, c - 1), at(S, r, c + 1)].filter(j => j >= 0) };
export const tile = (S, t, s = null) => ({ id: S.ids++, t, s, lock: false });
// Static cells (S.cell: 0 live, 1 hole, 2 block; absent: all live). A dead cell never holds a tile.
export const dead = (S, i) => !!S.cell?.[i];
// The cell gravity pulls from, or -1. A hole is a wall: nothing falls through it, and without marked spawners
// (S.spawn) the live cell straight under a hole spawns; with them each region is fed by its own spawners or teleporters. Teleporters
// (S.tp: [[ingress, egress]]) link the bottom of the ingress to the top of the egress: the egress pulls from
// the ingress, the cell below an ingress from nothing.
export function above(S, i){
  const p = S.tp?.find(x => x[1] === i);
  if (p) return p[0];
  const j = i - S.n;
  return j < 0 || (!S.spawn && S.cell?.[j] === 1) || S.tp?.some(x => x[0] === j) ? -1 : j;
}
// The spawner at i ({ i, d }) or null. Without S.spawn every live cell in the top row or straight under a hole
// spawns any kind.
const colTop = (S, i) => i < S.n || S.cell?.[i - S.n] === 1;
export const isSpawner = (S, i) => S.spawn ? S.spawn.find(x => x.i === i) ?? null
  : !dead(S, i) && colTop(S, i) ? { i, d: -1 } : null;
export const movable = (S, i) => { const x = S.grid[i]; return !!x && !x.lock };
// A drop tile ({ t: -1, s: null, d }) never matches, is never cleared and leaves at a drop point (S.exit).
export const isDrop = x => x?.d !== undefined;
export const dropTile = (S, d) => ({ ...tile(S, -1), d });
// The colour a cell matches with, or -1 (empty, encrypted, outside, zero-day, drop).
export const colourAt = (S, r, c) => { const i = at(S, r, c), x = i < 0 ? null : S.grid[i]; return x && x.s !== 'z' ? x.t : -1 };

/* ---------- matching ---------- */
// The 2 x 2 block with top-left (r, c) is all colour t (t >= 0).
const squareAt = (S, r, c, t) => t >= 0 && colourAt(S, r, c) === t && colourAt(S, r, c + 1) === t && colourAt(S, r + 1, c) === t && colourAt(S, r + 1, c + 1) === t;
export function findGroups(S){
  const { n } = S, runs = [], col = S.grid.map(x => x && x.s !== 'z' ? x.t : -1);   // colourAt, read once per cell
  for (let r = 0; r < n; r++) for (let c = 0; c < n;) {
    const t = col[r * n + c]; let e = c + 1;
    while (t >= 0 && e < n && col[r * n + e] === t) e++;
    if (t >= 0 && e - c >= 3) runs.push({ h: true, cells: range(c, e).map(x => r * n + x) });
    c = e;
  }
  for (let c = 0; c < n; c++) for (let r = 0; r < n;) {
    const t = col[r * n + c]; let e = r + 1;
    while (t >= 0 && e < n && col[e * n + c] === t) e++;
    if (t >= 0 && e - r >= 3) runs.push({ h: false, cells: range(r, e).map(x => x * n + c) });
    r = e;
  }
  // 2 x 2 squares of one colour (a 2 x 3 block is two squares, merged below)
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
    const i = r * n + c, t = col[i];
    if (t >= 0 && col[i + 1] === t && col[i + n] === t && col[i + n + 1] === t) runs.push({ sq: true, cells: [i, i + 1, i + n, i + n + 1] });
  }
  // runs that share a cell form one group
  const owner = new Map(), groups = [];
  for (const run of runs) {
    let g = null;
    for (const i of run.cells) {
      const o = owner.get(i);
      if (!o || o === g) continue;
      if (!g) { g = o; continue }
      for (const x of o.runs) g.runs.push(x);
      for (const j of o.cells) { g.cells.add(j); owner.set(j, g) }
      o.dead = true;
    }
    if (!g) groups.push(g = { runs: [], cells: new Set() });
    g.runs.push(run);
    for (const i of run.cells) { g.cells.add(i); owner.set(i, g) }
  }
  return groups.filter(g => !g.dead);
}
// The special a group makes, from its lines first (zero-day, bomb, worm), else a rocket for a square.
// `swipe` ('h' | 'v') is set when the group came from the player's swap.
export function specialOf(g, swipe){
  const lines = g.runs.filter(x => !x.sq), max = Math.max(...lines.map(x => x.cells.length));
  if (max >= 5) return 'z';
  if (lines.some(x => x.h) && lines.some(x => !x.h)) return 'b';
  if (max === 4) return swipe || (lines.find(x => x.cells.length === 4).h ? 'h' : 'v');
  return g.runs.some(x => x.sq) ? 'r' : null;
}
// Where the special goes: a swapped cell in the group, else the crossing (bomb), else the square's top-left
// (rocket), else the middle of the longest line.
export function spotOf(g, s, prefer = []){
  for (const i of prefer) if (g.cells.has(i)) return i;
  if (s === 'r') return g.runs.find(x => x.sq).cells[0];
  const lines = g.runs.filter(x => !x.sq);
  if (s === 'b') {
    const hs = new Set(lines.filter(x => x.h).flatMap(x => x.cells));
    for (const x of lines) if (!x.h) for (const i of x.cells) if (hs.has(i)) return i;
  }
  const L = lines.reduce((a, b) => b.cells.length > a.cells.length ? b : a);
  return L.cells[L.cells.length >> 1];
}
export function lineAt(S, i){
  const [r, c] = rc(S, i), t = colourAt(S, r, c);
  if (t < 0) return false;
  let h = 1, v = 1;
  for (let k = c - 1; colourAt(S, r, k) === t; k--) h++;
  for (let k = c + 1; colourAt(S, r, k) === t; k++) h++;
  for (let k = r - 1; colourAt(S, k, c) === t; k--) v++;
  for (let k = r + 1; colourAt(S, k, c) === t; k++) v++;
  return h >= 3 || v >= 3 || [[0, 0], [0, 1], [1, 0], [1, 1]].some(([a, b]) => squareAt(S, r - a, c - b, t));
}
export function swapLegal(S, a, b, free = true){
  if (!movable(S, a) || !movable(S, b)) return false;
  const A = S.grid[a], B = S.grid[b], dA = isDrop(A), dB = isDrop(B);
  if (dA && dB) return false;
  // a worm or bomb swapped with a drop fires; a zero-day has no colour to take from a drop
  if (dA || dB) { if ((dA ? B : A).s && (dA ? B : A).s !== 'z') return true }
  else if (A.s || B.s) return true;
  if (free && (dA || dB) && !(dA ? B : A).s) return true;   // a drop swaps with any plain tile
  S.grid[a] = B; S.grid[b] = A;
  // with a drop only the other tile counts (a special too: it must land in a match)
  const ok = dA ? lineAt(S, a) : dB ? lineAt(S, b) : lineAt(S, a) || lineAt(S, b);
  S.grid[a] = A; S.grid[b] = B;
  return ok;
}
export function validMoves(S, free = false){
  const out = [];
  for (let i = 0; i < S.n * S.n; i++) {
    const [r, c] = rc(S, i);
    for (const j of [at(S, r, c + 1), at(S, r + 1, c)]) if (j >= 0 && swapLegal(S, i, j, free)) out.push([i, j]);
  }
  return out;
}
export function hasMove(S){
  for (let i = 0; i < S.n * S.n; i++) {
    const [r, c] = rc(S, i);
    for (const j of [at(S, r, c + 1), at(S, r + 1, c)]) if (j >= 0 && swapLegal(S, i, j, false)) return true;
  }
  return false;
}

/* ---------- refill ---------- */
// Helpful refill (spec, Fairness): weights only ever add to 1, never against the player.
export const REFILL = { A: 1.5, B: 0.5, M: 2, S: 2 };   // S: scarcity boost for a goal colour missing from the board
// Chance that a free match made by refilled tiles survives (the rest are recoloured once the board settles).
export const DAMP = 0.2;
// 0 while goal progress keeps pace with moves used, up to 1 when far behind. 0 without a limit (bot).
export function pressure(S){
  if (!S.limit) return 0;
  let need = 0, got = 0;
  for (const g of S.goals) { need += g.need; got += Math.min(g.got, g.need) }
  const used = (S.limit - S.moves) / S.limit, progress = need ? got / need : 1;
  return Math.max(0, Math.min(1, (used - progress) * 2));
}
// Colour t at cell i makes a near pair (same colour next to it, or one cell further in a line),
// but not a direct match: free cascades get no help.
export function setsUp(S, i, t){
  const old = S.grid[i];
  S.grid[i] = { t, s: null };
  const [r, c] = rc(S, i);
  let ok = false;
  if (!lineAt(S, i)) for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]])
    if (colourAt(S, r + dr, c + dc) === t || colourAt(S, r + 2 * dr, c + 2 * dc) === t) { ok = true; break }
  S.grid[i] = old;
  return ok;
}
export function refillWeights(S, i){
  const w = Array(S.k).fill(1);
  if (!S.nice) return w;
  const p = pressure(S), tiles = S.grid.filter(x => x && !isDrop(x));
  for (let t = 0; t < S.k; t++) {
    if (setsUp(S, i, t)) w[t] += REFILL.A + REFILL.M * p;
    const g = S.goals.find(g => g.kind === 'tiles' && g.t === t && g.got < g.need);
    if (!g) continue;
    // scarcity: up to S more as the colour's tiles on the board fall short of min(what the goal still needs, a fair share)
    const want = Math.min(g.need - g.got, tiles.length / S.k), have = tiles.filter(x => x.t === t).length;
    w[t] += REFILL.B + REFILL.S * Math.max(0, 1 - have / want);
  }
  return w;
}
export function spawnColour(S, i){
  const w = refillWeights(S, i);
  let x = rngFor(S.seed, 7, S.spawns++)() * w.reduce((a, b) => a + b, 0);
  for (let t = 0; t < w.length; t++) if ((x -= w[t]) < 0) return t;
  return w.length - 1;
}

// Fills every free cell without a match, retrying until a move exists. Encrypted cells stay empty.
export function fillBoard(S, rnd){
  for (;;) {
    let stuck = false;
    for (let i = 0; i < S.n * S.n; i++) {
      S.grid[i] = null;
      if (S.enc[i] || dead(S, i)) continue;
      const [r, c] = rc(S, i);
      const bad = t => (colourAt(S, r, c - 1) === t && colourAt(S, r, c - 2) === t) || (colourAt(S, r - 1, c) === t && colourAt(S, r - 2, c) === t)
        || (colourAt(S, r - 1, c - 1) === t && colourAt(S, r - 1, c) === t && colourAt(S, r, c - 1) === t);
      // with 2 colours both can be ruled out (a line of each to the left and above): start the fill over
      if (S.k === 2 && Array.from({ length: S.k }, (_, t) => t).every(bad)) { stuck = true; break }
      let t;
      do t = Math.floor(rnd() * S.k);
      while (bad(t));
      S.grid[i] = tile(S, t);
    }
    if (!stuck && hasMove(S)) return;
  }
}

/* ---------- clearing ---------- */
// A random colour still on the board (seeded by the zero-day's id), for a zero-day fired by a blast.
function randomColour(S, id){
  const on = [...new Set(S.grid.filter(x => x && x.s !== 'z' && !isDrop(x)).map(x => x.t))].sort((a, b) => a - b);
  return on[Math.floor(rngFor(S.seed, 13, id)() * on.length)];
}
function square(S, i, d){
  const [r, c] = rc(S, i), out = [];
  for (let a = r - d; a <= r + d; a++) for (let b = c - d; b <= c + d; b++) { const j = at(S, a, b); if (j >= 0) out.push(j) }
  return out;
}
// Rocket group weights: a group an open goal needs, other boxes and cages, plain tiles.
const ROCKET_W = { goal: 4, other: 1, plain: 0.25 };
// Up to `count` distinct cells a rocket fired from `from` hits. Each pick draws a group by weight, then a cell in it:
// boxes (crack goal open), cages (firewall goal open), tiles of a colour an open tile goal still needs (one group per
// goal), cells under a drop (drop goal open), other boxes and cages, plain tiles. A goal counts what the wave already
// clears (`exclude`, earlier picks). Never a dead cell, a drop, `from` or a cell in `exclude`; an encrypted cell instead
// stays a target while it has more layers than `taken(i)`, the hits it already gets this wave.
export function rocketTargets(S, from, count, exclude, taken = () => 0){
  const out = [], open = k => S.goals.some(g => g.kind === k && g.got < g.need);
  const counts = (i, x, g) => x && !x.lock && x.s !== 'z' && !isDrop(x) && x.t === g.t && (exclude.has(i) || out.includes(i));
  for (let p = 0; p < count; p++) {
    const tg = S.goals.filter(g => g.kind === 'tiles').map(g => ({ g, w: 0, c: [] }));
    for (const t of tg) t.open = t.g.need - t.g.got - S.grid.reduce((n, x, i) => n + (counts(i, x, t.g) ? 1 : 0), 0) > 0;
    const grp = { crack: [], fire: [], drop: [], other: [], plain: [] };
    for (let i = 0; i < S.n * S.n; i++) {
      const x = S.grid[i];
      if (i === from || out.includes(i) || dead(S, i) || isDrop(x) || !(x || S.enc[i]) || (S.enc[i] ? S.enc[i] <= taken(i) : exclude.has(i))) continue;
      const t = !x?.lock && !S.enc[i] && x.s !== 'z' && tg.find(t => t.open && t.g.t === x.t);
      (x?.lock ? open('firewall') ? grp.fire : grp.other : S.enc[i] ? open('crack') ? grp.crack : grp.other : t ? t.c
        : open('drop') && isDrop(S.grid[i - S.n]) ? grp.drop : grp.plain).push(i);
    }
    const gs = [...tg.map(t => [ROCKET_W.goal, t.c]), ...['crack', 'fire', 'drop'].map(k => [ROCKET_W.goal, grp[k]]),
      [ROCKET_W.other, grp.other], [ROCKET_W.plain, grp.plain]].filter(([, c]) => c.length);
    if (!gs.length) break;
    const rng = rngFor(S.seed, 19, S.spawns, from, out.length);
    let r = rng() * gs.reduce((n, [w]) => n + w, 0), k = 0;
    while (k < gs.length - 1 && r >= gs[k][0]) r -= gs[k++][0];
    out.push(gs[k][1][Math.floor(rng() * gs[k][1].length)]);
  }
  return out;
}
// Cells a fired special clears; `cells` is the wave's set so far (rocket targets skip it), `taken` as in rocketTargets.
function area(S, i, x, cells, taken){
  const [r, c] = rc(S, i), n = S.n;
  if (x.s === 'h') return range(0, n).map(k => r * n + k);
  if (x.s === 'v') return range(0, n).map(k => k * n + c);
  if (x.s === 'b') return square(S, i, 1);
  if (x.s === 'r') return rocketTargets(S, i, 3, cells, taken);
  const t = x.target ?? randomColour(S, x.id);   // zero-day: the swapped tile's colour, else a random one
  return range(0, n * n).filter(j => S.grid[j] && S.grid[j].s !== 'z' && S.grid[j].t === t);
}
export const SCORE = { exit: 200, tile: 10, crack: 20, unlock: 30, create: 50, fire: 50, zero: 100 };
// By colour count: [chain factor cap, score factor]. Fewer colours cascade more, so they score less per wave;
// 6 colours (the hardest levels) score the most.
export const BY_COLOURS = { 2: [1, .15], 3: [2, .4], 4: [3, .6], 5: [5, 1], 6: [5, 2] };
export function pointsOf(step, chain, k = 5){
  const zeros = step.fired.filter(f => f.s === 'z').length, [cap, f] = BY_COLOURS[k] ?? BY_COLOURS[5];
  return Math.round(f * Math.min(chain, cap) * (SCORE.tile * step.cleared.length + SCORE.crack * step.cracked.length
    + SCORE.unlock * step.unlocked.length + SCORE.create * step.created.length
    + SCORE.fire * (step.fired.length - zeros) + SCORE.zero * zeros));
}
// `t`: the colour for 'tiles', the drop kind for 'drop'.
function bump(S, kind, t){ for (const g of S.goals) if (g.kind === kind && (kind === 'tiles' ? g.t === t : kind !== 'drop' || g.d === t)) g.got++ }
// One wave: fire specials in `cells` (chains), hit blockers, clear tiles, then place new specials.
// `matched` holds cells cleared by matching (they crack encrypted neighbours); `fired` holds ids that must not fire.
function wave(S, cells, matched, creates, fired = new Set(), chain = 1){
  const step = { k: 'wave', fired: [], cleared: [], cracked: [], unlocked: [], created: [] };
  const queue = [...cells], near = new Set(matched);   // near: cleared like a match, so they crack their neighbours
  const depth = {};   // cell -> blast depth (absent: 0, cleared by the match itself); the UI pops depth by depth
  const dOf = i => depth[i] ?? 0;
  // encrypted cell -> the depth of each hit: every source takes a layer (a combo's area or the match next to
  // it once, each blast covering it once)
  const hits = new Map(), hitAt = (j, d) => { if (!hits.has(j)) hits.set(j, []); hits.get(j).push(d) };
  for (const i of cells) if (S.enc[i]) hitAt(i, 0);
  const taken = j => (hits.get(j)?.length ?? 0) + (nbrs(S, j).some(k => near.has(k)) ? 1 : 0);
  while (queue.length) {
    const i = queue.pop(), x = S.grid[i];
    if (!x || !x.s || fired.has(x.id)) continue;
    fired.add(x.id); step.fired.push({ i, s: x.s });
    const a = area(S, i, x, cells, taken);
    if (x.s === 'r') (step.rockets ??= []).push(...a.map(to => ({ from: i, to })));   // flights, for the UI
    if (x.s === 'z') a.forEach(j => near.add(j));   // a zero-day's tiles count as matched
    for (const j of a) {
      if (S.enc[j]) hitAt(j, dOf(i) + 1);
      if (!cells.has(j)) { cells.add(j); queue.push(j); depth[j] = dOf(i) + 1 }
    }
  }
  const beside = new Map();   // encrypted cell next to a match -> depth of the earliest such clear
  for (const i of near) for (const j of nbrs(S, i)) if (S.enc[j] && !(beside.get(j) <= dOf(i))) beside.set(j, dOf(i));
  for (const [j, d] of beside) hitAt(j, d);
  for (const [i, ds] of hits) for (const d of ds.sort((a, b) => a - b)) {
    if (!S.enc[i]) break;
    S.enc[i]--; step.cracked.push({ i, hp: S.enc[i], d }); if (!S.enc[i]) bump(S, 'crack');
  }
  if (Object.keys(depth).length) step.depth = depth;
  for (const i of cells) {
    const x = S.grid[i];
    if (!x || isDrop(x)) continue;   // blasts pass drops by
    if (x.lock) { x.lock = false; step.unlocked.push(i); bump(S, 'firewall'); continue }
    if (x.s !== 'z') bump(S, 'tiles', x.t);
    step.cleared.push({ i, id: x.id }); S.grid[i] = null;
  }
  for (const c of creates) {
    const old = S.grid[c.i];   // an unlocked firewalled tile can still sit here: consume it like a matched one
    if (old) { if (old.s !== 'z') bump(S, 'tiles', old.t); step.cleared.push({ i: c.i, id: old.id }) }
    const x = tile(S, c.t, c.s); S.grid[c.i] = x; step.created.push({ i: c.i, tile: { ...x } });
  }
  step.points = pointsOf(step, chain, S.k); S.score = (S.score ?? 0) + step.points;
  step.got = S.goals.map(g => g.got);   // goal progress after this wave, so the HUD can tick along
  return step;
}

/* ---------- gravity ---------- */
const occupied = (S, i) => S.grid[i] || S.enc[i] || dead(S, i) ? 1 : 0;
function shift(S, from, to, step){ const x = S.grid[from]; S.grid[to] = x; S.grid[from] = null; step.moves.push({ id: x.id, from, to }) }
// Passes until stable: straight down from `above`, else spawn at a spawner, else diagonal fill once nothing in
// the cell's own column can still fall into it.
// Roofed pockets stay empty; dead cells never fill.
export function gravity(S, steps, calm = false){
  // cached per settle: what a cell pulls from and whether it spawns stay fixed while
  // tiles fall (dead, encrypted and firewalled cells do not change during gravity)
  const n = S.n, spawned = [], up = [], spawns = [];
  // Something can still fall into the empty cell i down its own column: going up from it through empty cells
  // (teleporters too) meets a tile that can move or an empty spawner before anything fixed (dead cell, encrypted
  // cell, firewalled tile). The walk is bounded, so a teleporter loop ends it.
  const pending = i => {
    for (let j = up[i] ??= above(S, i), k = 0; j >= 0 && k < n * n; j = up[j] ??= above(S, j), k++) {
      if (dead(S, j) || S.enc[j]) return false;
      if (S.grid[j]) return !S.grid[j].lock;
      if (spawns[j] ??= !!isSpawner(S, j)) return true;
    }
    return false;
  };
  // a tile at s can fall straight: the cell that pulls from it (below, or its teleporter's egress) is empty
  const canFall = s => { const j = S.tp?.find(p => p[0] === s)?.[1] ?? s + n; return j < n * n && (up[j] ??= above(S, j)) === s && !S.grid[j] && !S.enc[j] && !dead(S, j) };
  // whether a tile leaving i can come back round to j: falling (straight, through teleporters) or sliding
  // diagonally down; without teleporters everything flows down, so a cell above i is never downstream
  const flow = [], downstream = (i, j) => {
    if (!flow[i]) {
      const seen = new Set(), todo = [i];
      while (todo.length) {
        const x = todo.pop(), [r, c] = rc(S, x);
        const next = [r + 1 < n ? x + n : -1, ...(S.tp ?? []).filter(p => p[0] === x).map(p => p[1]),
          r + 1 < n && c > 0 ? x + n - 1 : -1, r + 1 < n && c + 1 < n ? x + n + 1 : -1];
        for (const y of next) if (y >= 0 && !dead(S, y) && !seen.has(y) && (y !== x + n || (up[y] ??= above(S, y)) === x)) { seen.add(y); todo.push(y) }
      }
      flow[i] = seen;
    }
    return flow[i].has(j);
  };
  // ponytail: pass cap only stops a teleporter loop (layouts.check rejects those) from cycling a gap forever
  for (let pass = 0; pass < 8 * n * n; pass++) {
    const step = { k: 'fall', moves: [], spawns: [] };
    for (let r = n - 1; r >= 0; r--) for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (S.grid[i] || S.enc[i] || dead(S, i)) continue;
      const a = up[i] ??= above(S, i);
      if (a >= 0 && movable(S, a)) { shift(S, a, i, step); continue }
      if (spawns[i] ??= !!isSpawner(S, i)) {
        const d = dropDue(S, i), x = d >= 0 ? dropTile(S, d) : tile(S, spawnColour(S, i));
        S.grid[i] = x; step.spawns.push({ i, tile: { ...x } });
        if (d < 0) spawned.push([x, step.spawns[step.spawns.length - 1]]);
        continue;
      }
      if (r === 0 || pending(i)) continue;   // straight falls first: the column's own tiles land before a side tile slides in
      // never take a tile that can fall straight itself, nor one from a cell fed (through a teleporter)
      // from this cell's own column, or the same tiles would cycle between the two columns forever
      const ds = [c - 1, c + 1].filter(cc => cc >= 0 && cc < n && movable(S, (r - 1) * n + cc) && !canFall((r - 1) * n + cc) && !downstream(i, (r - 1) * n + cc))
        .sort((a, b) => occupied(S, r * n + b) - occupied(S, r * n + a) || (pass + r) % 2 * 2 - 1);   // ties: sides alternate
      if (ds.length) shift(S, (r - 1) * n + ds[0], i, step);
    }
    if (!step.moves.length && !step.spawns.length) {
      if (!calm && exits(S, steps)) continue;   // a drop swapped onto a drop point leaves too, then its cell refills
      return calm && !S.late ? undefined : damp(S, spawned, steps);
    }
    steps.push(step);
    if (!calm) exits(S, steps);   // a drop leaves as soon as it lands on a drop point
  }
  return calm && !S.late ? undefined : damp(S, spawned, steps);
}

// The drop kind spawner i spawns now, or -1. Only drop entries (S.entry) take drops. Due every S.drops.every moves (S.drops.wait counts them), or with
// every 0 once fewer than max drops are on the board; only a kind the spawner allows and the goals still need beyond the drops on the board.
// The drop lands on one of the empty entries that allow its kind, evenly: each in turn takes it with chance
// 1 / (those still empty), so a row-clearing worm does not always hand it to the leftmost spawner.
function dropDue(S, i){
  if (!S.drops || !S.entry?.includes(i)) return -1;
  const on = S.grid.filter(isDrop);
  // up to S.drops.max drops on the board (default: one with every 0, unlimited otherwise, as before max existed)
  if (on.length >= (S.drops.max ?? (S.drops.every ? 99 : 1)) || S.drops.every && S.drops.wait < S.drops.every) return -1;
  const { d } = isSpawner(S, i);
  for (const g of S.goals) if (g.kind === 'drop' && (d < 0 || d === g.d) && g.got + on.filter(x => x.d === g.d).length < g.need) {
    let free = 0;
    for (const j of S.entry) { const sp = !S.grid[j] && isSpawner(S, j); if (sp && (sp.d < 0 || sp.d === g.d)) free++ }
    if (free > 1 && rngFor(S.seed, 17, S.spawns, i)() * free >= 1) return -1;
    S.drops.wait = 0;
    return g.d;
  }
  return -1;
}
// Drops on drop points leave the board: one 'exit' step each, the goal counts, flat SCORE.exit (no chain or colour factor).
function exits(S, steps){
  let out = false;
  for (const i of S.exit ?? []) {
    const x = S.grid[i];
    if (!isDrop(x)) continue;
    S.grid[i] = null; bump(S, 'drop', x.d); S.score = (S.score ?? 0) + SCORE.exit; out = true;
    steps.push({ k: 'exit', i, id: x.id, d: x.d, points: SCORE.exit, got: S.goals.map(g => g.got) });
  }
  return out;
}
// Settled board: a refilled plain tile that sits in a line survives with chance DAMP, else it takes a
// colour that makes no line. The spawn record is patched so the animation shows the final colour.
// Late (past WAVE_CAP waves): no survival chance, and any plain tile in a line may be recoloured, in repeated
// passes so a boxed-in tile frees up when its neighbours change; recoloured old tiles go in one 'recolour' step.
function damp(S, spawned, steps){
  const rec = new Map(spawned), seen = new Map();
  for (let pass = 0; pass < (S.late ? 20 : 1); pass++) {
    const todo = S.late ? findGroups(S).flatMap(g => [...g.cells]).map(i => S.grid[i]).filter(x => x && x.s !== 'z' && !x.lock && !isDrop(x)) : spawned.map(([x]) => x);
    let stuck = false;
    for (const x of new Set(todo)) {
      const j = S.grid.indexOf(x);
      if (j < 0 || (x.s && !S.late) || !lineAt(S, j)) continue;
      const rnd = rngFor(S.seed, 9, S.spawns, j, ...(pass ? [pass] : []));
      if (!S.late && rnd() < DAMP) continue;
      const was = x.t, ok = [];
      for (let t = 0; t < S.k; t++) { x.t = t; if (!lineAt(S, j)) ok.push(t) }
      if (ok.length) x.t = ok[Math.floor(rnd() * ok.length)];
      else { x.t = S.late ? Math.floor(rnd() * S.k) : was; stuck = true }
      if (rec.has(x)) rec.get(x).tile.t = x.t; else seen.set(x.id, x.t);
    }
    if (!stuck) break;
  }
  // Guarantee: lines that survive the passes are broken by parity colouring (r + c) % 2, which has no line of 3 or square of 4.
  // First the plain tiles in a line, then, if fixed tiles still make a line with them, every recolourable tile on the board.
  if (S.late) for (const all of [false, true]) {
    const gs = findGroups(S);
    if (!gs.length) break;
    const cells = all ? S.grid.map((_, i) => i) : gs.flatMap(g => [...g.cells]);
    for (const j of cells) {
      const x = S.grid[j];
      if (!x || x.s === 'z' || x.lock || isDrop(x)) continue;
      const [r, c] = rc(S, j), t = (r + c) % 2;
      if (x.t === t) continue;
      x.t = t;
      if (rec.has(x)) rec.get(x).tile.t = t; else seen.set(x.id, t);
    }
  }
  if (seen.size) steps.push({ k: 'recolour', tiles: [...seen].map(([id, t]) => ({ id, t })) });
}

/* ---------- moves ---------- */
export const nextTo = (S, a, b) => { const [r1, c1] = rc(S, a), [r2, c2] = rc(S, b); return Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1 };
export const won = S => S.goals.every(g => g.got >= g.need);
export const lost = S => !won(S) && S.moves <= 0;
export const openGoals = S => S.goals.flatMap(g => g.got < g.need ? [{ ...g, left: g.need - g.got }] : []);   // for the lost window

// `fire` holds cells that join the first wave even without a match (a swapped special).
// After WAVE_CAP waves in one resolve, settle-time damping always recolours (no survival chance), so few-colour boards stop matching.
export const WAVE_CAP = 30;
function cascade(S, steps, prefer = [], swipe = null, fire = [], chain = 1, calm = false, make = true){
  for (let waves = 0;; waves++) {
    const gs = findGroups(S);
    if (!gs.length) return;
    const cells = new Set(fire), matched = new Set(), creates = [];
    collect(S, gs, cells, matched, creates, prefer, swipe, make);
    steps.push(wave(S, cells, matched, creates, new Set(), chain++));
    S.late = waves + 1 >= WAVE_CAP;
    gravity(S, steps, calm);
    S.late = false;
    prefer = []; swipe = null; fire = [];
  }
}
/* ---------- finale ---------- */
export const FINALE_WAVES = 4 * WAVE_CAP;   // waves one finale burst may play
export const FINALE_BATCH = 5;   // spare moves turned special and fired together per round
// After a win: fire every special left, then turn spare moves into random specials, up to FINALE_BATCH at a time, and fire them.
// From 5 colours refills are not damped (calm), so lucky lines are allowed, and matches make specials. With 4 or fewer
// colours almost every refill matches: the refill is damped and finale matches make no specials, so a round settles in a
// few waves; on 2 colours a burst also stops after 20 waves. Precondition: won(S).
export function finale(S){
  const spare = S.moves; S.spare = spare; S.moves = 0;
  const steps = [{ k: 'finale' }], few = S.k <= 4;
  const burst = () => {
    // cap: a pathological board cannot loop forever; nor can a few-colour board where cascades keep making specials
    // (a burst stops after FINALE_WAVES waves, leaving any specials that are left)
    for (let n = 0, w0 = steps.length; n < 500; n++) {
      const cells = new Set(); S.grid.forEach((x, i) => { if (x && x.s) cells.add(i) });
      if (!cells.size || steps.slice(w0).filter(x => x.k === 'wave').length >= (S.k <= 2 ? 20 : FINALE_WAVES)) return;
      steps.push(wave(S, cells, new Set(), [], new Set(), 1)); gravity(S, steps, !few);
      cascade(S, steps, [], null, [], 2, !few, !few);
    }
  };
  burst();
  // Spare moves go in rounds of up to FINALE_BATCH: that many tiles turn special at once, then fire together.
  for (let k = 0, left = spare; left > 0; k++) {
    const rnd = rngFor(S.seed, 29, k), n = Math.min(FINALE_BATCH, left); left -= n;
    const plain = []; S.grid.forEach((x, i) => { if (x && !x.lock && !x.s && !isDrop(x)) plain.push(i) });
    const cells = [];
    while (cells.length < n && plain.length) {
      const i = plain.splice(Math.floor(rnd() * plain.length), 1)[0], s = rnd() < 1 / 3 ? 'b' : rnd() < .5 ? 'h' : 'v';
      S.grid[i].s = s; cells.push({ i, s });
    }
    steps.push({ k: 'convert', cells, spent: n });
    burst();
  }
  return { steps };
}
// What the groups on the board clear and make, added to `cells`, `matched` and `creates`.
function collect(S, gs, cells, matched, creates, prefer, swipe, make = true){
  for (const g of gs) {
    for (const i of g.cells) { cells.add(i); matched.add(i) }
    const s = specialOf(g, swipe);
    if (s && make) { const i = spotOf(g, s, prefer); creates.push({ i, s, t: s === 'z' ? -1 : S.grid[i].t }) }
  }
}
// A swap with at least one special. A is the dragged tile (now at pa), B the other (now at pb). When two specials
// also land in a match, the match resolves in the combo's wave: it clears, cracks and makes its special as usual.
function combo(S, A, pa, B, pb, steps){
  const cells = new Set(), fired = new Set(), [r, c] = rc(S, pa), n = S.n, flights = [], matched = new Set(), creates = [];
  if (!A.s || !B.s) {
    const [sp, p, other, q] = A.s ? [A, pa, B, pb] : [B, pb, A, pa];
    cells.add(p);
    if (sp.s === 'z') { sp.target = other.t; cells.add(q) }
  } else {
    cells.add(pa); cells.add(pb);
    collect(S, findGroups(S), cells, matched, creates, [pa, pb], r === rc(S, pb)[0] ? 'h' : 'v');
    const z = A.s === 'z' ? A : B.s === 'z' ? B : null, o = z === A ? B : A;
    if (z && o.s === 'z') { fired.add(A.id); fired.add(B.id); range(0, n * n).forEach(i => cells.add(i)); steps.push({ k: 'combo', i: pa, kind: 'zz' }) }
    else if (z) {
      fired.add(z.id);
      const rnd = rngFor(S.seed, 11, S.spawns), conv = [];
      for (let i = 0; i < n * n; i++) {
        const y = S.grid[i];
        if (!y || y.s === 'z' || y.t !== o.t) continue;
        if (!y.s) { y.s = o.s === 'b' || o.s === 'r' ? o.s : rnd() < .5 ? 'h' : 'v'; conv.push({ i, s: y.s }) }
        cells.add(i);
      }
      steps.push({ k: 'combo', i: pa, kind: o.s === 'b' ? 'zb' : o.s === 'r' ? 'zr' : 'zw' }, { k: 'convert', cells: conv });
    } else {
      fired.add(A.id); fired.add(B.id);
      // 'ww', 'bw', 'bb', or a rocket first: 'rr', 'rw', 'rb'
      const ks = [A.s, B.s].map(s => s === 'h' || s === 'v' ? 'w' : s), kind = ks.includes('r') ? 'r' + ks[ks[0] === 'r' ? 1 : 0] : ks.sort().join('');
      if (kind[0] === 'r') for (const to of rocketTargets(S, pa, kind === 'rr' ? 8 : 3, cells)) {   // rockets fly; a worm or bomb goes off at each target
        if (kind === 'rr') { flights.push({ from: pa, to }); cells.add(to); continue }
        const s = kind === 'rb' ? 'b' : rngFor(S.seed, 23, S.spawns, to)() < .5 ? 'h' : 'v';   // s: what goes off there, for the UI
        flights.push({ from: pa, to, s }); cells.add(to);
        area(S, to, { s }, cells).forEach(j => cells.add(j));
      }
      if (kind === 'ww') for (let k = 0; k < n; k++) { cells.add(r * n + k); cells.add(k * n + c) }
      if (kind === 'bw') for (let d = -1; d <= 1; d++) for (let k = 0; k < n; k++) {
        if (r + d >= 0 && r + d < n) cells.add((r + d) * n + k);
        if (c + d >= 0 && c + d < n) cells.add(k * n + c + d);
      }
      if (kind === 'bb') square(S, pa, 2).forEach(i => cells.add(i));
      steps.push({ k: 'combo', i: pa, kind });
    }
  }
  const w = wave(S, cells, matched, creates, fired);
  if (flights.length) w.rockets = [...flights, ...w.rockets ?? []];
  steps.push(w);
  gravity(S, steps);
}
// A move is spent: one fewer left, one more towards the next scheduled drop.
const spend = S => { S.moves--; if (S.drops) S.drops.wait++ };
// A worm, bomb or rocket fired in place (a double tap): costs a move like a swap. Zero-days need a swap.
function tap(S, i){
  const steps = [], x = S.grid[i];
  if (!x || x.lock || !x.s || x.s === 'z') return { ok: false, steps };
  spend(S); steps.push(wave(S, new Set([i]), new Set(), [])); gravity(S, steps); cascade(S, steps, [], null, [], 2);
  return { ok: true, steps };
}
// The player drags the tile at `a` onto `b` (a === b fires the special at a). Resolves everything; returns the steps for the UI.
export function move(S, a, b){
  const steps = [];
  if (a === b && S.moves > 0 && !won(S)) {
    const r = tap(S, a);
    if (r.ok && !won(S) && S.moves > 0 && !hasMove(S)) reshuffle(S, r.steps);
    return r;
  }
  if (S.moves <= 0 || won(S) || !nextTo(S, a, b) || !movable(S, a) || !movable(S, b)) return { ok: false, steps };
  const A = S.grid[a], B = S.grid[b], drop = isDrop(A) || isDrop(B);
  // a drop swaps with any plain tile (it resolves as a match if one forms, else it just settles); with a zero-day only into a match
  if (drop && !swapLegal(S, a, b)) { steps.push({ k: 'swap', a, b }, { k: 'back', a, b }); return { ok: false, steps } }
  S.grid[a] = B; S.grid[b] = A;
  steps.push({ k: 'swap', a, b });
  if (!resolve(S, A, a, B, b, steps, true)) { S.grid[a] = A; S.grid[b] = B; steps.push({ k: 'back', a, b }); return { ok: false, steps } }
  if (!won(S) && S.moves > 0 && !hasMove(S)) reshuffle(S, steps);
  return { ok: true, steps };
}
// Resolves a swap already made (A from a now at b, B at a); spends a move when `pay`. False when nothing happens.
function resolve(S, A, a, B, b, steps, pay){
  const drop = isDrop(A) || isDrop(B), z = A.s === 'z' ? A : B.s === 'z' ? B : null;
  const swipe = rc(S, a)[0] === rc(S, b)[0] ? 'h' : 'v', lone = !A.s !== !B.s && !(drop && z);
  const go = () => { if (pay) spend(S) };
  // A lone special swapped into a match resolves as that match (it fires in the wave, and the special the match
  // makes is placed after the clear, so it survives); a zero-day clears the other tile's colour. Otherwise a
  // special swap is a combo.
  if (drop && !A.s && !B.s) { go(); if (!findGroups(S).length) gravity(S, steps); cascade(S, steps, [b, a], swipe) }
  else if (lone && findGroups(S).length) { go(); if (z) z.target = (z === A ? B : A).t; cascade(S, steps, [b, a], swipe, [A.s ? b : a]) }
  else if ((A.s || B.s) && !(drop && (A.s === 'z' || B.s === 'z'))) { go(); combo(S, A, b, B, a, steps); cascade(S, steps, [], null, [], 2) }   // a zero-day has no colour to take from a drop
  else if (findGroups(S).length) { go(); cascade(S, steps, [b, a], swipe) }
  else return false;
  return true;
}

/* ---------- gear and tools ---------- */
// Gear on the start screen: each special goes on a random plain tile (no special, drop, firewall or encryption),
// keeping its colour so no match appears; `moves` adds n moves. Seeded, so the same deal gets the same cells.
export const GEAR_IDS = ['worm', 'bomb', 'rocket', 'zero', 'moves'];
// Returns the ids it applied (a special needs a plain tile; moves always applies); S.base keeps the limit before gear.
export function applyGear(S, gear){
  const plain = [], done = [];
  S.base = S.limit;
  S.grid.forEach((x, i) => { if (x && !x.s && !x.lock && !isDrop(x) && !S.enc[i]) plain.push(i) });
  gear.forEach((g, k) => {
    const rnd = rngFor(S.seed, 37, k);
    if (g.id === 'moves') { S.moves += g.n; S.limit += g.n; done.push(g.id); return }
    if (!plain.length) return;
    done.push(g.id);
    const x = S.grid[plain.splice(Math.floor(rnd() * plain.length), 1)[0]];
    if (g.id === 'zero') { x.s = 'z'; x.t = -1 }
    else x.s = g.id === 'bomb' ? 'b' : g.id === 'rocket' ? 'r' : rnd() < .5 ? 'h' : 'v';
  });
  S.gear = done;
  return done;
}
// In-level tools: never spend a move, so they cannot lose the level; they can win it.
export function tool(S, kind, a, b){
  const steps = [], no = { ok: false, steps };
  if (S.moves <= 0 || won(S)) return no;
  if (kind === 'hammer') {
    const x = S.grid[a];
    if (!(a >= 0 && a < S.n * S.n) || dead(S, a) || (x ? isDrop(x) : !S.enc[a])) return no;
    // a one-cell wave: a firewall is only unlocked (its special does not fire), a special fires
    steps.push(wave(S, new Set([a]), new Set(), [], new Set(x?.lock ? [x.id] : [])));
    gravity(S, steps); cascade(S, steps, [], null, [], 2);
  } else if (kind === 'cut') {
    const n = S.n, r = Math.floor(a / n);
    if (!(a >= 0 && a < n * n) || dead(S, a) || (b !== 'h' && b !== 'v')) return no;
    const hit = new Set(), open = new Set();
    for (let k = 0; k < n; k++) {
      const i = b === 'h' ? r * n + k : k * n + a % n, x = S.grid[i];
      if (dead(S, i) || (x ? isDrop(x) : !S.enc[i])) continue;
      hit.add(i); if (x?.lock) open.add(x.id);
    }
    if (!hit.size) return no;
    steps.push(wave(S, hit, new Set(), [], open));
    gravity(S, steps); cascade(S, steps, [], null, [], 2);
  } else if (kind === 'swap') {
    if (!nextTo(S, a, b) || !movable(S, a) || !movable(S, b)) return no;
    const A = S.grid[a], B = S.grid[b];
    S.grid[a] = B; S.grid[b] = A;
    steps.push({ k: 'swap', a, b });
    resolve(S, A, a, B, b, steps, false);   // nothing to resolve: it stays swapped
    gravity(S, steps); cascade(S, steps, [], null, [], 2);   // a drop swapped onto a drop point leaves
  } else return no;
  if (!won(S) && !hasMove(S)) reshuffle(S, steps);
  return { ok: true, steps };
}
// Shuffles movable tiles except drops (seeded) until no match and a valid move; after 200 tries also redraws colours.
export function reshuffle(S, steps){
  const spots = [], tiles = [];
  for (let i = 0; i < S.n * S.n; i++) if (movable(S, i) && !isDrop(S.grid[i])) { spots.push(i); tiles.push(S.grid[i]) }
  const rnd = rngFor(S.seed, 13, S.shuffles++);
  for (let k = 0; k < 400; k++) {
    if (k >= 200) for (const x of tiles) if (!x.s) x.t = Math.floor(rnd() * S.k);
    for (let j = tiles.length - 1; j > 0; j--) { const m = Math.floor(rnd() * (j + 1)); [tiles[j], tiles[m]] = [tiles[m], tiles[j]] }
    spots.forEach((i, m) => S.grid[i] = tiles[m]);
    if (!findGroups(S).length && hasMove(S)) break;
  }
  steps.push({ k: 'shuffle', tiles: spots.map(i => ({ i, id: S.grid[i].id, t: S.grid[i].t })) });
}

/* ---------- saves ---------- */
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const validTile = (x, k) => x === null || (x && typeof x === 'object' && Number.isInteger(x.id) && typeof x.lock === 'boolean'
  && (x.d !== undefined ? int(x.d, 0, DROP_KINDS - 1) && x.t === -1 && x.s === null && !x.lock
    : (x.s === 'z' && x.t === -1) || ([null, 'h', 'v', 'b', 'r'].includes(x.s) && int(x.t, 0, k - 1))));
export function validSave(o){
  if (!o || typeof o !== 'object' || o.v !== 1) return false;
  if (!int(o.level, 1, 1e6) || !int(o.fails, 0, 1e6) || !int(o.n, 5, 13) || !int(o.k, 2, TYPES)) return false;
  if (!int(o.moves, 0, 999) || !int(o.limit, 0, 999) || !int(o.seed, 0, 2 ** 32) || !int(o.ids, 0, 1e9)) return false;
  if (!int(o.spawns, 0, 1e9) || !int(o.shuffles, 0, 1e9) || typeof o.nice !== 'boolean') return false;
  if (o.score !== undefined && !int(o.score, 0, 1e9)) return false;
  if (o.spare !== undefined && !int(o.spare, 0, 999)) return false;
  if (o.gear !== undefined && !(Array.isArray(o.gear) && o.gear.every(x => GEAR_IDS.includes(x)))) return false;
  if (o.base !== undefined && !int(o.base, 0, 999)) return false;
  if (o.cont !== undefined && !int(o.cont, 0, 99)) return false;
  if (!Array.isArray(o.types) || o.types.length < o.k || !o.types.every(x => int(x, 0, TYPES - 1))) return false;
  const w = o.w ?? o.n, h = o.h ?? o.n;   // sides: MIN_SIDE..MAX in layouts.js (13 tall at most); missing means square
  if (!int(w, 5, o.n) || !int(h, 5, o.n) || Math.max(w, h) !== o.n) return false;
  const nn = o.n * o.n;
  if (!Array.isArray(o.grid) || o.grid.length !== nn || !o.grid.every(x => validTile(x, o.k))) return false;
  if (!Array.isArray(o.enc) || o.enc.length !== nn || !o.enc.every(x => int(x, 0, 3))) return false;
  if (o.cell !== undefined && (!Array.isArray(o.cell) || o.cell.length !== nn || !o.cell.every((x, i) => int(x, 0, 2) && (!x || (o.grid[i] === null && !o.enc[i]))))) return false;
  const liveCell = i => int(i, 0, nn - 1) && !o.cell?.[i];
  if (o.spawn !== undefined && (!Array.isArray(o.spawn) || !o.spawn.every(x => x && liveCell(x.i) && int(x.d, -1, 2))
    || new Set(o.spawn.map(x => x.i)).size !== o.spawn.length)) return false;
  // teleporters: complete pairs of live cells, no cell in two places
  if (o.tp !== undefined && (!Array.isArray(o.tp) || !o.tp.every(p => Array.isArray(p) && p.length === 2 && p.every(liveCell))
    || new Set(o.tp.flat()).size !== o.tp.length * 2)) return false;
  if (o.exit !== undefined && (!Array.isArray(o.exit) || !o.exit.every(liveCell) || new Set(o.exit).size !== o.exit.length)) return false;
  if (o.entry !== undefined && (!Array.isArray(o.entry) || !o.entry.every(liveCell))) return false;
  if (o.drops !== undefined && !(o.drops && int(o.drops.every, 0, 999) && int(o.drops.wait, 0, 1e9) && (o.drops.max === undefined || int(o.drops.max, 1, 9)))) return false;
  if (!Array.isArray(o.goals) || !o.goals.length || o.goals.length > 3) return false;
  return o.goals.every(g => g && ['tiles', 'crack', 'firewall', 'drop'].includes(g.kind) && int(g.need, 1, 999) && int(g.got, 0, 1e9)
    && (g.kind !== 'tiles' || int(g.t, 0, o.k - 1)) && (g.kind !== 'drop' || int(g.d, 0, DROP_KINDS - 1)));
}
export const toSave = S => JSON.parse(JSON.stringify(S));
// a save from before drop entries (drops but no S.entry) keeps every spawner as an entry, so its drops still come
export const fromSave = o => validSave(o) ? { ...JSON.parse(JSON.stringify(o)), score: o.score ?? 0,
  ...(o.drops && !o.entry ? { entry: Array.from({ length: o.n * o.n }, (_, i) => i).filter(i => isSpawner(o, i)) } : {}) } : null;
