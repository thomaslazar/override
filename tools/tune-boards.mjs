// Sets each generated board's effort, dMin and dMax with the bot, and drops boards that will not balance.
// node tools/tune-boards.mjs [--fields] [--names a,b] [--resume] [--dry] [--shard i/N | --merge N]
// --fields: tune the box fields (src/generated-fields.js) instead of src/generated-boards.js; their levels start at
// FIELD_FROM and their band starts at 0, so a field that balances at low d also serves chapter openings.
// --names: tune only these templates (hand-made ones are reported, never written). --dry: write nothing.
// Progress lives in tools/.tune-state.json (gitignored); --resume continues from it. Always pass --resume: a run
// without it rewrites the state file with only the names it tunes.
// --shard i/N: tune only the names at positions p % N === i, keep state in tools/.tune-state-<i>.json and never write
// the library. --merge N: fold the N shard files into the state file and apply once. tools/tune-all.sh runs both.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { prepare, forget, pick, CAP } from '../src/bot.js';
import { move, won, mulberry32, hash } from '../src/core.js';
import { difficulty, paramsFor, forceBoard, FIELD_FROM } from '../src/levels.js';
import { TEMPLATES, parse } from '../src/layouts.js';
import { GENERATED } from '../src/generated-boards.js';
import { FIELDS } from '../src/generated-fields.js';
import { render as renderBoards, BAND } from './gen-boards.mjs';
import { render as renderFields } from './gen-fields.mjs';

const args = process.argv.slice(2), has = k => args.includes(k), val = k => args[args.indexOf(k) + 1];
const fields = has('--fields'), LIST = fields ? FIELDS : GENERATED, render = fields ? renderFields : renderBoards;
const dry = has('--dry'), names = has('--names') ? val('--names').split(',') : LIST.map(e => e[0]);
// one state file for both libraries: g- and f- names never collide
const STATE = new URL('./.tune-state.json', import.meta.url), FILE = new URL(`../src/generated-${fields ? 'fields' : 'boards'}.js`, import.meta.url);
const [shardI, shardN] = has('--shard') ? val('--shard').split('/').map(Number) : [], sharded = has('--shard');
const bad = m => { console.error(m); process.exit(1) };
if (sharded && !(Number.isInteger(shardI) && Number.isInteger(shardN) && shardN > 0 && shardI >= 0 && shardI < shardN)) bad(`bad --shard ${val('--shard')}, want i/N`);
if (has('--merge') && !(Number.isInteger(+val('--merge')) && +val('--merge') > 0)) bad(`bad --merge ${val('--merge')}, want N`);
const shardFile = i => new URL(`./.tune-state-${i}.json`, import.meta.url);
const SAVE = sharded ? shardFile(shardI) : STATE;
const load = f => existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
const state = has('--resume') ? { ...(sharded ? load(STATE) : {}), ...load(SAVE) } : {};   // a shard also skips what the merged state holds
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

// up to 15 levels (11, or the tag's first level, to 400) in the board's band, spread evenly; an interior board only on its own size
function levelsFor(t){
  const { w, h } = parse(t), min = t.tags.includes('field') ? FIELD_FROM : t.tags.includes('drop') ? 21 : t.tags.includes('teleport') ? 16 : 11, ok = [];
  for (let l = min; l <= 400; l++) {
    const d = difficulty(l);
    if (d < t.dMin || d > t.dMax) continue;
    if (t.tags.includes('interior')) { const p = paramsFor(l); if (p.w !== w || p.h !== h) continue }
    ok.push(l);
  }
  return ok.length <= 15 ? ok : Array.from({ length: 15 }, (_, i) => ok[Math.round(i * (ok.length - 1) / 14)]);
}

// 3 bot games as tools/sim.mjs replays them; how many of them reshuffled
function reshuffled(S){
  let n = 0;
  for (let k = 0; k < 3; k++) {
    const C = structuredClone(S), rnd = mulberry32(k); C.nice = false; C.seed = hash(S.seed, k, 17); C.moves = CAP; C.limit = 0;
    let shuffled = false;
    while (C.moves > 0 && !won(C)) {
      const p = pick(C, rnd); if (!p) break;
      const r = move(C, p[0], p[1]); if (!r.ok) break;
      if (r.steps.some(s => s.k === 'shuffle')) shuffled = true;
    }
    if (shuffled) n++;
  }
  return n;
}

function measure(t, levels){
  forget();   // bot.js memoises each level's search, which would ignore a changed board or effort
  forceBoard({ kind: 'template', name: t.name, mirror: false });
  const rows = levels.map(l => {
    const t0 = Date.now(), S = prepare(l), ms = Date.now() - t0;
    return { l, S, ms, ratio: 100 * S.need / (8 + 14 * difficulty(l)) };
  });
  return rows;
}

// the longest run of samples within 60 to 140 %, in difficulty order; a failing side cuts the band there
function passingRun(rows){
  const by = [...rows].sort((a, b) => difficulty(a.l) - difficulty(b.l));
  let best = [], cur = [];
  for (const r of by) {
    if (r.ratio >= 60 && r.ratio <= 140) { cur.push(r); if (cur.length > best.length) best = cur.slice() }
    else cur = [];
  }
  return { run: best, lo: best[0] === by[0], hi: best.at(-1) === by.at(-1) };
}

function tune(t){
  const before = { effort: t.effort, dMin: t.dMin, dMax: t.dMax }, hand = !LIST.some(e => e[0] === t.name);
  // a generated board starts from its kind's provisional band (a field from 0 to 1: the provisional .3 would keep fields
  // out of chapter openings), so a retune can widen a band again instead of narrowing it each time; the samples decide
  const kind = ['interior', 'journey', 'teleport', 'drop'].find(k => t.tags.includes(k)) ?? 'shape';
  if (!hand) [t.dMin, t.dMax] = fields ? [0, 1] : BAND[kind];
  const levels = levelsFor(t);
  if (!levels.length) return { ...before, drop: 'no levels' };
  let rows, m;
  try {
    for (let round = 0; ; round++) {
      rows = measure(t, levels); m = mean(rows.map(r => r.ratio));
      if (round === 3 || Math.abs(m - 90) <= 5) break;
      t.effort = Math.round(t.effort * 90 / m * 100) / 100;
    }
    const slow = Math.max(...rows.map(r => r.ms)), shuf = reshuffled(rows[rows.length >> 1].S);
    const { run, lo, hi } = passingRun(rows);
    const drop = m < 70 || m > 130 ? `mean ratio ${m.toFixed(0)}%` : slow > 3000 ? `prepare ${slow} ms` : shuf >= 2 ? `reshuffles in ${shuf} of 3 games`
      : !run.length ? 'no level within 60 to 140%' : null;
    // an end of the band stays provisional when the run reaches the outermost sample, the samples rarely span all of it
    return { before, hand, effort: t.effort, ratio: Math.round(m), levels: levels.length, slow, shuf, drop,
      dMin: !run.length || lo ? t.dMin : Math.floor(difficulty(run[0].l) * 100) / 100,
      dMax: !run.length || hi ? t.dMax : Math.ceil(difficulty(run.at(-1).l) * 100) / 100 };
  } finally { forceBoard(null) }
}

function apply(){
  const out = [];
  for (const e of LIST) {
    const r = state[e[0]];
    if (r?.drop) continue;
    out.push(r ? [e[0], r.dMin, r.dMax, e[3], e[4], r.effort, e[6], e[7], e[8]] : e);
  }
  const text = readFileSync(FILE, 'utf8'), last = +text.match(/^\/\/ last: (\d+)$/m)[1];
  writeFileSync(FILE, render(out, last));
  console.log(`wrote ${FILE.pathname}: ${out.length} boards kept, ${LIST.length - out.length} dropped`);
}

const save = () => writeFileSync(SAVE, JSON.stringify(state));
if (has('--merge')) {
  Object.assign(state, load(STATE));
  for (let k = 0; k < +val('--merge'); k++) Object.assign(state, load(shardFile(k)));
  writeFileSync(STATE, JSON.stringify(state));
  apply();
  process.exit(0);
}
let i = 0;
for (const name of names) {
  i++;
  if (sharded && (i - 1) % shardN !== shardI) continue;
  const t = TEMPLATES.find(x => x.name === name);
  if (!t || t.tags.includes('field') !== fields) { console.log(`${name}: no such ${fields ? 'field' : 'board'}`); continue }
  if (state[name]) { console.log(`[${i}/${names.length}] ${name} done (resumed)`); continue }
  const r = tune(t);
  console.log(`[${i}/${names.length}] ${name} effort ${r.before?.effort ?? t.effort} -> ${r.effort}, mean ratio ${r.ratio}%, band ${r.before?.dMin}-${r.before?.dMax} -> ${r.dMin}-${r.dMax}, ${r.levels ?? 0} levels, max ${r.slow} ms, reshuffle ${r.shuf}/3${r.drop ? ', DROP: ' + r.drop : ''}`);
  if (dry || r.hand) continue;
  state[name] = r; save();
}
if (!dry && !sharded && names.some(n => state[n])) apply();
