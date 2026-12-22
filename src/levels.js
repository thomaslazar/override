// Level generation. Pure and seeded: an attempt follows from level, fails, salt and drop.
import { hash, rngFor, fillBoard, hasMove, reshuffle, isSpawner, dropTile, TYPES, DROP_KINDS } from './core.js';
import { TEMPLATES, parse, MIN_SIDE, MAX_W, MAX_H } from './layouts.js';

/* ---------- chapters & difficulty ---------- */
export const CHAPTER = 30;
export const ENC_FROM = 4, FW_FROM = 7;   // first level with encrypted cells, with firewalls
export const chapterOf = level => {
  const n = Math.floor((level - 1) / CHAPTER) + 1, start = (n - 1) * CHAPTER + 1;
  return { n, start, pos: level - start + 1 };
};
export const MAX_LEVEL = 9999;   // the level picker's ceiling on a local build
// Level picker input: a whole level in 1..max; anything that is not a number keeps the fallback.
export const clampLevel = (v, max, fallback) => {
  const n = Math.floor(Number(v));
  return String(v).trim() === '' || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(1, n));
};
export const breather = level => { const { pos } = chapterOf(level); return pos > 1 && pos % 5 === 1 };
// the sim's balance band: need / target (8 + 14 d) outside 70 to 140 % is off target
export const balance = (level, need) => {
  if (!need) return null;
  const r = need / Math.round(8 + 14 * difficulty(level));
  return r > 1.4 ? 'hard' : r < .7 ? 'easy' : null;
};
// Ramp over the chapter from its base to 0.85, +0.1 on every 5th level, -0.1 on the level after.
export function difficulty(level){
  const { n, pos } = chapterOf(level), base = Math.min(.25, .05 * (n - 1));
  let d = base + (.85 - base) * (pos - 1) / (CHAPTER - 1);
  if (pos % 5 === 0) d += .1;
  if (breather(level)) d -= .1;
  return Math.max(0, Math.min(1, d));
}

/* ---------- parameters ---------- */
// About 1 breather in 3 from SHAPES_FROM is an overload level: few colours, a huge goal (own stream).
// Never on a debut level (TP_FROM, DROP_FROM, FIELD_FROM), so those show their new thing normally.
export const overload = level => level >= SHAPES_FROM && breather(level) && ![TP_FROM, DROP_FROM, FIELD_FROM].includes(level)
  && hash(level, 41) % 3 === 0;
// My-call mappings from the spec; tune with tools/sim.mjs and by playtest. Colours: overload 2 (1 in 5), 3 or 4 (1 in 5);
// else 6 above d 0.8, 4 on about 1 level in 3 in chapters 1 and 2 and 1 in 5 later, else 5; from the 6th fail one fewer, at least 2.
export function paramsFor(level, fails = 0, drop = 0){
  const d = Math.max(0, difficulty(level) - drop), h = hash(level, 1) % 100, over = overload(level), hk = hash(level, 1, 11) % 100;
  let k = over ? (hk < 20 ? 2 : hk < 80 ? 3 : 4) : d > .8 ? 6 : hk < (level <= 2 * CHAPTER ? 33 : 20) ? 4 : 5;
  if (fails >= 6) k = Math.max(2, k - 1);
  const n = d < .33 ? (h < 40 ? 9 : 8) : d < .66 ? (h < 15 ? 9 : h < 30 ? 7 : 8) : (h < 45 ? 7 : 8);
  // a plain board: 30 % square, 45 % tall (1 or 2 off the square's side), 25 % wide: always 9 wide (MAX_W), 5 to 7 high
  const shape = hash(level, 1, 7) % 100, dl = 1 + hash(level, 1, 8) % 2, wide = shape >= 75;
  const clamp = (v, max) => Math.min(max, Math.max(MIN_SIDE, v));
  // from level 11, 1 plain board in 4 is very tall: 7 to 9 wide, 11 to 13 high (own streams, the other draws stay)
  const tall = level >= SHAPES_FROM && hash(level, 1, 12) % 100 < 25, tw = 7 + hash(level, 1, 13) % 3, th = 11 + hash(level, 1, 14) % 3;
  const bw = tall ? tw : wide ? MAX_W : clamp(n - (shape < 30 ? 0 : dl), MAX_W);
  const bh = tall ? th : wide ? clamp(4 + dl + hash(level, 1, 10) % 2, MAX_H) : clamp(n + (shape < 30 ? 0 : dl), MAX_H);
  const enc = level < ENC_FROM ? 0 : Math.round(bw * bh * (.05 + .13 * d) * (tall && bh >= 12 ? 1.4 : 1));
  const hp = 1 + Math.min(2, Math.floor(d * 3));
  const fw = level < FW_FROM ? 0 : Math.round(1 + 4 * d);
  return { d, k, over, w: bw, h: bh, n: Math.max(bw, bh), enc, hp, fw };
}

/* ---------- boards ---------- */
// First levels that may use templates, teleporter templates, drop templates (each first on a breather), box fields.
export const DROP_SHARE = .33;   // of template slots from DROP_FROM, measured: drop levels are 10 to 16 % of levels 21 to 300
// Of the other template slots from TP_FROM, the share that prefers teleporter boards; of all own template picks, the
// share that prefers boards of 11 to 13 rows. Measured over levels 1 to 300: teleporter and tall levels (see docs/architecture.md).
export const TP_SHARE = .5, TALL_SHARE = .2;
export const SHAPES_FROM = 11, TP_FROM = 16, DROP_FROM = 21, FIELD_FROM = 26;
const PATTERNS = ['ring', 'wall', 'cross', 'diagonal', 'pairs'], SPIKE_TAGS = ['walled', 'split', 'funnel'];

// The level's board, from `level` only (its own stream, so the older streams keep their draws).
// fb 1: a template of a lower band (or the easiest one), fb 2: a square board. `tags`: preferred
// template tags, by default the tougher ones on every 5th level. Plain slots from SHAPES_FROM take an
// interior board of their own size about half the time; template slots take a hand-made board 1 in 3.
// From FIELD_FROM a template slot becomes a box field 1 in 3 (1 in 2 on a spike); the board it replaces
// still counts in the template window, so the other levels keep their boards. A field pick takes a pure checker
// field 1 in 3 when one is in band.
// A board is not picked again while it is one of the last WINDOW of its slot kind (template, interior, field or checker field,
// when the pool allows), nor a signature one of the last SIGS, and a flippable one flips side on each use.
const WINDOW = 50, SIGS = 10, picks = [], base = [], uses = new Map();   // picks[l]: level l's own board (fb 0, default tags), filled in level order; base[l]: the same without fields; uses: name -> its levels
const byName = new Map(TEMPLATES.map(t => [t.name, t]));
const INTERIOR = TEMPLATES.filter(t => t.tags.includes('interior')).map(t => ({ t, w: t.rows[0].trim().split(/\s+/).length, h: t.rows.length }));
const FIELDS = TEMPLATES.filter(t => t.tags.includes('field') && t.tags.includes('gen'));
// the pure checker fields (shape full, texture checker): their own pool and window, about 1 in 3 field picks
const isChecker = t => /^field:[^:]+:full:checker:/.test(t.sig), CHECKER = FIELDS.filter(isChecker), OTHER = FIELDS.filter(t => !isChecker(t));
const isField = b => b.kind === 'template' && byName.get(b.name).tags.includes('field');
let forced = null;   // the tuning tool pins one board
export const forceBoard = b => { forced = b };
export function boardFor(level, fb = 0, tags){
  if (forced) return TEMPLATES.some(t => t.name === forced.name) ? forced : { kind: 'square', pattern: 'pairs' };
  if (fb === 0 && tags === undefined) {
    for (let l = picks.length || 1; l <= level; l++) {
      picks[l] = pickBoard(l, 0);
      for (const b of new Set([base[l], picks[l]])) if (b.kind === 'template') uses.has(b.name) ? uses.get(b.name).push(l) : uses.set(b.name, [l]);
    }
    return picks[level];
  }
  boardFor(level - 1);
  return pickBoard(level, fb, tags);
}
// The pool minus the pool boards among the last WINDOW of its slot kind (at most pool - 1 of them, newest first),
// then minus the last SIGS signatures where any is left.
function fresh(pool, prior){
  const inPool = new Set(pool.map(t => t.name)), names = new Set();
  for (const b of prior.slice(0, WINDOW)) if (names.size < pool.length - 1 && inPool.has(b.name)) names.add(b.name);
  const left = pool.filter(t => !names.has(t.name));
  const sigs = new Set(prior.slice(0, SIGS).map(b => byName.get(b.name)?.sig).filter(Boolean)), unseen = left.filter(t => !sigs.has(t.sig));
  return unseen.length ? unseen : left;
}
// Non-interior templates open before TP_FROM, before DROP_FROM and from then on. Box fields have their own slot.
const OPEN = [0, 1, 2].map(g => TEMPLATES.filter(t => !t.tags.includes('interior') && !t.tags.includes('field') && !(t.tags.includes('teleport') && g < 1) && !(t.tags.includes('drop') && g < 2)));
function pickBoard(level, fb, tags){
  const r = rngFor(level, 31), square = { kind: 'square', pattern: PATTERNS[Math.floor(r() * PATTERNS.length)] };
  const { pos } = chapterOf(level), d = difficulty(level), roll = r(), pick = r(), low = r(), mirror = r() < .5;
  const inner = r(), hand = r(), ipick = r(), fdraw = r(), fpick = r(), cdraw = r();
  // earlier boards of each slot kind, newest first (template and interior from base, so fields shift nothing);
  // 400 levels back bound the scan when interior boards are rare
  const prior = { template: [], interior: [], field: [], checker: [] };
  for (let l = level - 1; l >= Math.max(SHAPES_FROM, level - 400) && Object.values(prior).some(p => p.length < WINDOW); l--) {
    const fk = isField(picks[l]) && (isChecker(byName.get(picks[l].name)) ? 'checker' : 'field');
    if (fk && prior[fk].length < WINDOW) prior[fk].push(picks[l]);
    const b = base[l];
    if (b.kind !== 'template') continue;
    const kind = byName.get(b.name)?.tags.includes('interior') ? 'interior' : 'template';
    if (prior[kind].length < WINDOW) prior[kind].push(b);
  }
  const use = t => { const prev = uses.get(t.name)?.findLast(l => l < level); return { kind: 'template', name: t.name, mirror: t.mirror && (prev ? !(t.tags.includes('field') ? picks : base)[prev].mirror : mirror) } };
  const own = fb === 0 && tags === undefined;
  // about 1 in 2 rising to 4 in 5 over a chapter; the first template level always gets one, TP_FROM a teleporter one, DROP_FROM a drop one
  const plain = fb === 2 || level < SHAPES_FROM || (level > SHAPES_FROM && level !== TP_FROM && level !== DROP_FROM && roll >= .5 + .3 * (pos - 1) / (CHAPTER - 1));
  const board = plain ? plainBoard() : templateBoard();
  if (own) base[level] = board;
  // a template slot from FIELD_FROM (own board only; the teleporter and drop debuts come before it): a box field 1 in 3, 1 in 2 on a spike
  if (!own || plain || level < FIELD_FROM || fdraw >= (pos % 5 ? 1 / 3 : .5)) return board;
  // only fields in band and not among the last WINDOW picks of their pool: a pool is one or two fields at some
  // difficulties, and fresh() would repeat them; with none left the slot keeps its template
  const unused = (pool, before) => pool.filter(t => d >= t.dMin && d <= t.dMax && !before.some(b => b.name === t.name));
  const ck = unused(CHECKER, prior.checker), other = unused(OTHER, prior.field);
  const fields = ck.length && (cdraw < 1 / 3 || !other.length) ? fresh(ck, prior.checker) : fresh(other, prior.field);
  return fields.length ? use(fields[Math.floor(fpick * fields.length)]) : board;

  function plainBoard(){
    // a plain slot: half of them (own board only) an interior board of the level's size in band, else the plain board
    if (fb || level < SHAPES_FROM || inner >= .5) return square;
    const { w, h } = paramsFor(level, 0, 0), sized = INTERIOR.filter(x => x.w === w && x.h === h && d >= x.t.dMin && d <= x.t.dMax).map(x => x.t);
    if (!sized.length) return square;
    const pool = fresh(sized, prior.interior), t = pool[Math.floor(ipick * pool.length)];
    return prior.interior.slice(0, 2).some(b => b.name === t.name) ? square : use(t);
  }
  function templateBoard(){
    const open = OPEN[level < TP_FROM ? 0 : level < DROP_FROM ? 1 : 2];
    let pool = open.filter(t => d >= t.dMin && d <= t.dMax);
    // a drop slot: DROP_FROM, or DROP_SHARE of the other template slots from there (its own stream; not an overload level,
    // whose pool keeps its drop boards); other plain slots then draw no drop board, so the share stays what DROP_SHARE says
    const dropSlot = level === DROP_FROM || level > DROP_FROM && !overload(level) && rngFor(level, 32)() < DROP_SHARE;
    // then a teleporter slot (TP_SHARE of the rest from TP_FROM, own stream; no drop board, so the drop share stays),
    // and on any own pick a tall slot (TALL_SHARE, own stream): boards of 11 to 13 rows where the pool has them
    const auto = tags === undefined, tpSlot = auto && !dropSlot && level > TP_FROM && rngFor(level, 33)() < TP_SHARE;
    tags ??= level === TP_FROM || tpSlot ? ['teleport'] : dropSlot ? ['drop'] : pos % 5 === 0 ? SPIKE_TAGS : [];
    if (tpSlot && level >= DROP_FROM && !overload(level)) pool = pool.filter(t => !t.tags.includes('drop'));
    const tagged = pool.filter(t => t.tags.some(x => tags.includes(x)));
    if (tagged.length) pool = tagged;
    // forced picks (tags) use hand-made and generated boards together; others take a hand-made one 1 in 3, or the other pool when one is empty
    else if (!tags.length) {
      if (level >= DROP_FROM && !overload(level)) pool = pool.filter(t => !t.tags.includes('drop'));
      const own = pool.filter(t => t.tags.includes('gen') === hand >= 1 / 3); if (own.length) pool = own;
    }
    if (auto && rngFor(level, 34)() < TALL_SHARE) { const tall = pool.filter(t => t.rows.length >= 11); if (tall.length) pool = tall }
    if (!pool.length) return square;
    const before = prior.template, left = fresh(pool, before);
    let t = left[Math.floor(pick * left.length)];
    // a thin pool (low difficulty) would repeat one of the last two template boards: a square board instead
    if (fb === 0 && pos % 5 && level !== TP_FROM && level !== DROP_FROM && before.slice(0, 2).some(b => b.name === t.name)) return square;
    if (fb === 1) {
      // same drop-ness, so a fallback never adds or removes a drop goal
      const kin = open.filter(x => x.tags.includes('drop') === t.tags.includes('drop')), lower = kin.filter(x => x.dMin < t.dMin);
      t = lower.length ? lower[Math.floor(low * lower.length)] : kin.reduce((a, b) => b.dMin < a.dMin ? b : a);
    }
    return use(t);
  }
}

// Order of a square pattern's cells (rows 2 and below): lower scores fill first.
function patternScore(pattern, w, h, r, c){
  const cr = (h + 1) / 2, cc = (w - 1) / 2, dr = r - cr, dc = c - cc;
  if (pattern === 'ring') return Math.abs(Math.max(Math.abs(dr), Math.abs(dc)) - (Math.min(w, h) % 2 ? 2 : 1.5));
  if (pattern === 'wall') return Math.abs(dr);
  if (pattern === 'cross') return Math.min(Math.abs(dr), Math.abs(dc));
  return Math.min(Math.abs(dr - dc), Math.abs(dr + dc));   // diagonal: an X
}

/* ---------- attempts ---------- */
// Drop goals: `need` per kind (kinds is the number of kinds), so 3 to 8 drops in all by difficulty and the board's effort
// (8 to 12 on an overload level), at least 2 per kind with two or more kinds; up to `max` on the board at once (3 from
// d 0.5); a drop at most every 2 moves.
export function dropPlan(d, effort, kinds, over = false){
  const [lo, hi] = over ? [8, 12] : [3, 8], total = Math.min(hi, Math.max(lo, Math.round(effort * (lo + (hi - lo) * d))));
  return { need: Math.max(kinds > 1 ? 2 : 1, Math.min(Math.floor(hi / kinds), Math.round(total / kinds))), max: d >= .5 ? 3 : 2, every: 2 };
}
export const TALL_CELLS = 60;   // a plain board of 12 or 13 rows counts as w * h / this effort (sim: tall boards cascade more)
export const GOAL = 1.8; // tile goal size factor, tuned by playtest and the sim (1.2 before rockets)
// Tile goal factor per colour count on normal levels (fewer colours cascade more, so the bot needs fewer moves per tile).
// Calibrated with tools/sim.mjs so 4-colour levels keep the 5-colour median ratio.
export const KGOAL = { 4: 2.3, 5: 1, 6: 5 / 6 };
// Overload tile goal: tiles per live cell, times the board's effort, by colour count, so the bot needs about 5 to 10
// moves (fewer colours clear far more per move). Calibrated with tools/sim.mjs over the overload levels.
export const OVER_GOAL = { 2: 15, 3: 3.2, 4: .8 };

// Board kind and template depend on level (and the fallback fb) only; blockers and goals on level, salt
// and drop; tiles on the deal (one of the level's seeded boards) and the colour count (fails ease it from the 6th).
// Tile goal colours (visible colour slots) by level, never shared with the level before or after: odd levels draw
// two freely, even levels draw from what their two odd neighbours left over.
export function goalColours(level){
  const draw = (l, skip) => { const r = rngFor(l, 6), c = Array.from({ length: TYPES }, (_, i) => i).filter(x => !skip.includes(x));
    for (let j = c.length - 1; j > 0; j--) { const m = Math.floor(r() * (j + 1)); [c[j], c[m]] = [c[m], c[j]] }
    return c.slice(0, 2) };
  return level % 2 ? draw(level, []) : draw(level, [...draw(level - 1, []), ...draw(level + 1, [])]);
}

export function makeAttempt(level, fails = 0, salt = 0, drop = 0, deal = 0, fb = 0){
  const p = paramsFor(level, fails, drop), board = boardFor(level, fb);
  const tpl = board.kind === 'template' ? TEMPLATES.find(t => t.name === board.name) : null, L = tpl && parse(tpl, board.mirror);
  const effort = tpl ? tpl.effort : p.h >= 12 && !p.over ? p.w * p.h / TALL_CELLS : 1, field = !!(L?.boxes.length || L?.cages.length);
  const n = L ? L.n : p.n, w = L ? L.w : p.w, h = L ? L.h : p.h, nn = n * n, lr = rngFor(level, salt, 2);
  const order = Array.from({ length: TYPES }, (_, i) => i), tr = rngFor(level, 4);
  for (let j = TYPES - 1; j > 0; j--) { const m = Math.floor(tr() * (j + 1)); [order[j], order[m]] = [order[m], order[j]] }
  const S = { v: 1, level, fails, salt, drop, n, w, h, k: p.k, types: order.slice(0, p.k),
    grid: Array(nn).fill(null), enc: Array(nn).fill(0), goals: [], moves: 0, limit: 0, need: 0,
    deal, seed: hash(level, fails, salt, 1, deal), spawns: 0, shuffles: 0, ids: 0, score: 0, nice: true };
  if (p.over) S.over = true;
  if (L?.cell) S.cell = L.cell;
  else if (w !== h) S.cell = Array.from({ length: nn }, (_, i) => +(i % n >= w || Math.floor(i / n) >= h));   // padding holes
  if (L?.spawn) S.spawn = L.spawn;
  if (L?.tp.length) S.tp = L.tp;
  // a board with drop points has a drop goal per kind: the kinds its spawners and starting drops name, else
  // one kind (two from d 0.7) by level; the counts come from dropPlan
  let kinds = [], dplan;
  if (L?.exit.length) {
    S.exit = L.exit; S.entry = L.entry;   // drops appear only at entries (spawners whose straight fall reaches a drop point)
    kinds = [...new Set([...L.spawn ?? [], ...L.drops].map(x => x.d).filter(d => d >= 0))].sort();
    if (!kinds.length) kinds = Array.from({ length: p.d >= .7 ? 2 : 1 }, (_, j) => (level + j) % DROP_KINDS);
    dplan = dropPlan(p.d, effort, kinds.length, !!p.over);
    const every = Math.max(tpl.every, dplan.every);
    S.drops = { every, wait: L.drops.length ? 0 : every, max: dplan.max };   // with none placed, a drop comes at the first refill
  }
  // goal kinds first, so only the blockers a goal uses get placed; at most three goals with the drop goals.
  // An overload level places no blockers: its goal is the huge tile goal, the whole field, or the drops.
  const gr = rngFor(level, salt, 5), wantCrack = p.enc > 0 && !p.over && kinds.length < 3, wantFw = !p.over && p.fw > 0 && (gr() < .5 || level === FW_FROM) && kinds.length < 2; // the tutorial hint needs a firewall
  const fwSpots = [];
  const inRow = r => S.enc.slice(r * n, r * n + n).filter(Boolean).length;
  if (field) for (const { i, hp } of L.boxes) S.enc[i] = hp;   // a box field: boxes as drawn, layers as drawn
  else if (L) {
    // templates: blockers only on zone cells, never on a spawner, at most a third of them (a packed zone
    // stalls); counts scaled from paramsFor's w * h plain board to the template's live cells; in a small zone
    // (a walled pocket, under 2n cells) encrypted cells take one hit, as few matches reach it
    const zone = L.zone.filter(i => !isSpawner(S, i)), room = Math.floor(zone.length / 3);
    const live = L.cell ? L.cell.filter(x => !x).length : nn, scale = effort * live / (p.w * p.h);
    const enc = Math.min(Math.round(p.enc * scale), room), fw = Math.round(p.fw * scale), hp = zone.length < 2 * n ? 1 : p.hp;
    for (let j = zone.length - 1; j > 0; j--) { const m = Math.floor(lr() * (j + 1)); [zone[j], zone[m]] = [zone[m], zone[j]] }
    for (let j = 0, placed = 0; wantCrack && placed < enc && j < zone.length; j++) {
      const i = zone[j];
      if (inRow(Math.floor(i / n)) + 1 > w - 2) continue;
      S.enc[i] = 1 + Math.floor(lr() * hp);
      placed++;
    }
    const fwRoom = room - S.enc.filter(Boolean).length;
    for (const i of zone) if (wantFw && fwSpots.length < Math.min(fw, fwRoom) && !S.enc[i]) fwSpots.push(i);
  } else if (board.pattern === 'pairs') {
    // encrypted cells: random mirrored pairs from row 2 down, at most w - 2 per row
    for (let placed = 0, guard = 0; wantCrack && placed < p.enc && guard < 500; guard++) {
      const r = 2 + Math.floor(lr() * (h - 2)), c = Math.floor(lr() * Math.ceil(w / 2)), m = w - 1 - c;
      const add = m === c ? 1 : 2;
      if (S.enc[r * n + c] || inRow(r) + add > w - 2) continue;
      const hp = 1 + Math.floor(lr() * p.hp);
      S.enc[r * n + c] = S.enc[r * n + m] = hp;
      placed += add;
    }
  } else if (wantCrack) {
    // a pattern of mirrored pairs from row 2 down, nearest the shape first, at most w - 2 per row
    const left = [];
    for (let r = 2; r < h; r++) for (let c = 0; c < Math.ceil(w / 2); c++) left.push({ r, c, s: patternScore(board.pattern, w, h, r, c) + .9 * lr() });
    left.sort((a, b) => a.s - b.s);
    for (let j = 0, placed = 0; placed < p.enc && j < left.length; j++) {
      const { r, c } = left[j], m = w - 1 - c, add = m === c ? 1 : 2;
      if (inRow(r) + add > w - 2) continue;
      S.enc[r * n + c] = S.enc[r * n + m] = 1 + Math.floor(lr() * p.hp);
      placed += add;
    }
  }
  // firewall spots come from the layout stream, so they stay on retry
  for (let guard = 0; !L && wantFw && fwSpots.length < p.fw && guard < 500; guard++) {
    const j = Math.floor(lr() * w * (h - 1)), i = (1 + Math.floor(j / w)) * n + j % w;
    if (!S.enc[i] && !fwSpots.includes(i)) fwSpots.push(i);
  }
  // goals decided here, before the fill: a level with no tile goal ends quickly, as rockets aim at blockers first;
  // blocker-only levels get a layer more on every encrypted cell (up to 3) and twice the firewalls, drop levels the layer
  const cracks = S.enc.filter(Boolean).length;
  // a field: about 60 % tear the field down (boxes, and cages when it has any), 25 % that and a tile goal, 15 % only
  // a tile goal (the field an obstacle); its own draw where the other boards draw tileGoal, so they keep their draws
  // a field whose teardown (box layers plus cages) is below the level's effort target (8 + 14 d) always gets the
  // tile goal too, as effort scales only that goal; no draw, so no stream moves
  const fieldRoll = field ? gr() : 0, fieldDown = field && (p.over || fieldRoll < .85);
  const teardown = field ? L.boxes.reduce((s, b) => s + b.hp, 0) + L.cages.length : 0;
  const tileGoal = p.over ? !kinds.length : field ? fieldRoll >= .6 || teardown < 8 + 14 * p.d : kinds.length ? (cracks ? 1 : 0) + (fwSpots.length ? 1 : 0) + kinds.length < 3 && gr() < .5
    : (cracks ? 1 : 0) + (fwSpots.length ? 1 : 0) < 2 || gr() < .5 || L && cracks + fwSpots.length < n;
  if (!tileGoal && !field) {
    for (let i = 0; i < nn; i++) if (S.enc[i]) S.enc[i] = Math.min(3, S.enc[i] + 1);
    const pool = (L ? L.zone.filter(i => !isSpawner(S, i)) : Array.from({ length: w * (h - 1) }, (_, j) => (1 + Math.floor(j / w)) * n + j % w))
      .filter(i => !S.enc[i] && !fwSpots.includes(i) && !L?.drops.some(x => x.i === i));
    for (let k = fwSpots.length; !kinds.length && k > 0 && pool.length; k--) fwSpots.push(pool.splice(Math.floor(lr() * pool.length), 1)[0]);
  }
  fillBoard(S, rngFor(level, salt, 3, deal));
  for (const { i, d } of L?.drops ?? []) S.grid[i] = dropTile(S, d);
  for (const i of fwSpots) S.grid[i].lock = true;
  for (const i of field ? L.cages : []) S.grid[i].lock = true;
  if (!hasMove(S)) reshuffle(S, []);
  S.shuffles = 0;
  const shape = w === h ? 'square' : w > h ? 'wide' : 'tall';
  S.board = L ? board.name : wantCrack || fwSpots.length ? `${shape}:${board.pattern}` : shape;
  // goals
  if (cracks && (!field || fieldDown)) S.goals.push({ kind: 'crack', need: cracks, got: 0 });
  if (fwSpots.length) S.goals.push({ kind: 'firewall', need: fwSpots.length, got: 0 });
  if (fieldDown && L.cages.length) S.goals.push({ kind: 'firewall', need: L.cages.length, got: 0 });
  // a template level with only a few blockers always gets a tile goal too, so it is never near free (drops are work enough)
  if (tileGoal) {
    // goals ignore fails: size from the fails-0 colour count, colours from those that survive easing; 999 at most (validSave)
    const kBase = paramsFor(level, 0, drop).k, kGoal = Math.max(2, kBase - 1), base = effort * GOAL * (15 + 25 * p.d) * KGOAL[kBase];
    const need = Math.min(999, Math.round(p.over ? effort * S.grid.filter(Boolean).length * OVER_GOAL[kBase] : base)), t = Math.floor(gr() * kGoal);
    if (!p.over && p.d > .5 && S.goals.length < 2 && !kinds.length && !field && gr() < .4) {
      const u = (t + 1 + Math.floor(gr() * (kGoal - 1))) % kGoal;
      S.goals.push({ kind: 'tiles', t, need: Math.round(need * .6), got: 0 }, { kind: 'tiles', t: u, need: Math.round(need * .6), got: 0 });
    } else S.goals.push({ kind: 'tiles', t, need, got: 0 });
    // show the goal tiles in this level's goal colours: remap the colour slots only, the deal stays the same
    S.goals.filter(g => g.kind === 'tiles').forEach((g, k) => {
      const v = goalColours(level)[k], j = S.types.indexOf(v);
      if (j >= 0) [S.types[g.t], S.types[j]] = [S.types[j], S.types[g.t]]; else S.types[g.t] = v;
    });
  }
  S.goals.unshift(...kinds.map(d => ({ kind: 'drop', d, need: dplan.need, got: 0 })));
  return S;
}
