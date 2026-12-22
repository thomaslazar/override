// Offline board generator: pure rules and metrics, the motif library and `generate` (one board per call). A grid is h rows of w tokens:
// '.' live, 'o' hole, '#B' block, plus the parse tokens (S, iA/eA, X, D0..D2).
import { parse, check, exitDistance } from '../src/layouts.js';

const isHole = t => t === 'o';
const isBlock = t => t === '#B';
const isDead = t => isHole(t) || isBlock(t);

export const toRows = grid => grid.map(r => r.map(t => t === '#B' ? '#' : t).join(' '));

// One-pass fill rule (research section 2), for boards without S. Holes on boards with S act as blocks.
export function fills(grid){
  const h = grid.length, w = grid[0].length;
  const hasS = grid.some(r => r.some(t => /^S/.test(t)));
  const blockish = t => isBlock(t) || (hasS && isHole(t));
  const ok = grid.map(r => r.map(() => false));
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const t = grid[r][c];
    if (blockish(t)) { ok[r][c] = true; continue } // a block itself is never a live cell
    if (isHole(t)) continue;
    const a = r - 1;
    if (a < 0 || (!hasS && isHole(grid[a][c]))) { ok[r][c] = true; continue }   // top row, or under a hole: spawns
    if (!blockish(grid[a][c])) { ok[r][c] = ok[a][c]; continue }
    // unfed from above: takes a live, filling cell diagonally above this one (row r - 1)
    ok[r][c] = [c - 1, c + 1].some(d => d >= 0 && d < w && !isDead(grid[r - 1][d]) && ok[r - 1][d]);
  }
  return grid.every((row, r) => row.every((t, c) => isDead(t) || ok[r][c]));
}

// Every live cell lies in a horizontal or vertical run of at least 3 live cells.
export function runsOf3(grid){
  const h = grid.length, w = grid[0].length, live = (r, c) => r >= 0 && r < h && c >= 0 && c < w && !isDead(grid[r][c]);
  const run = (r, c, dr, dc) => { let n = 1; for (let k = 1; live(r + dr * k, c + dc * k); k++) n++; for (let k = 1; live(r - dr * k, c - dc * k); k++) n++; return n };
  return grid.every((row, r) => row.every((t, c) => isDead(t) || run(r, c, 0, 1) >= 3 || run(r, c, 1, 0) >= 3));
}

export const deadShare = grid => grid.flat().filter(isDead).length / (grid.length * grid[0].length);

export const symmetry = grid => {
  const w = grid[0].length;
  return grid.flat().filter((t, i) => t === grid[Math.floor(i / w)][w - 1 - (i % w)]).length / (grid.length * w);
};

// Dead mask of a parsed template as rows of 0/1 (1 = dead), one string.
export function deadMask(t){
  const L = parse(t), out = [];
  for (let r = 0; r < L.h; r++) for (let c = 0; c < L.w; c++) out.push(L.cell?.[r * L.n + c] ? 1 : 0);
  return `${L.w}x${L.h}:${out.join('')}`;
}

// Hamming distance over the dead masks, min over b and b mirrored; Infinity for different sizes.
// `a` and `b` are templates or their `deadMask` strings (precomputed, for many comparisons).
export function distance(a, b){
  const m = t => (typeof t === 'string' ? t : deadMask(t)).split(':');
  const [da, ba] = m(a), [db, bb] = m(b);
  if (da !== db) return Infinity;
  const w = +da.split('x')[0], mir = [...bb].map((_, i) => bb[i - (i % w) + (w - 1 - (i % w))]).join('');
  const ham = x => [...ba].filter((ch, i) => ch !== x[i]).length;
  return Math.min(ham(bb), ham(mir));
}

/* ---------- motif library (research section 2, M1 to M23) ---------- */
// A shape is rows of '#' block, 'o' gap, 'e' egress and '.' (left as it is). The first shape of the wider
// motifs is the research's grid; the others are its sizes, smallest first where a repeat grows through them.
// Wall and corner motifs are drawn for the left side and flipped for the right.
// `at`: in (inside, on a third line), wall (a side wall), top / floor (a corner), bottom (standing on the
// floor), edge (hanging from the top or standing on the bottom edge), row (wall to wall), tp (teleporter boards).
const M = (id, name, kind, at, ...shapes) => ({ id, name, kind, at, shapes: shapes.map(s => s.split('/')) });
export const MOTIFS = [
  M(1, 'stud', 'block', 'in', '#'),
  M(2, 'pillar', 'block', 'in', '#/#', '#/#/#', '#/#/#/#'),
  M(3, 'bar', 'block', 'in', '##'),
  M(4, 'wallstud', 'block', 'wall', '#'),
  M(5, 'crate', 'block', 'in', '##/##', '##/##/##'),
  M(6, 'ell', 'block', 'in', '#./#./##', '#./##'),
  M(7, 'keystone', 'block', 'in', '###/.#.', '#####/.###./..#..'),
  M(8, 'tee', 'block', 'in', '###/.#./.#.'),
  M(9, 'plus', 'block', 'in', '.#./###/.#.'),
  M(10, 'stair', 'block', 'in', '#.../.#../..#./...#', '#../.#./..#', '#..../.#.../..#../...#./....#'),
  M(11, 'tick', 'block', 'in', '......#/#....#./.#..#../..##...', '....#/#..#./.##..'),
  M(12, 'brokenwall', 'block', 'row', '#.##.##..'),
  M(13, 'stalls', 'block', 'bottom', '#..#/#..#', '#.../#..#/#..#', '#...#/#...#'),
  M(14, 'larder', 'block', 'floor', '.##./...#/...#'),
  M(15, 'slot', 'gap', 'in', 'o', 'o/o', 'o/o/o'),
  M(16, 'dash', 'gap', 'in', 'oo', 'ooo', 'oooo'),
  M(17, 'window', 'gap', 'in', 'oo/oo', 'oo/oo/oo'),
  M(18, 'hook', 'gap', 'in', 'oooo/...o/o..o', 'ooo/..o/..o'),   // the arm on the inner side, away from the nearer wall
  M(19, 'bite', 'gap', 'wall', 'o./oo/o.', 'o', 'o/o', 'o/o/o', 'oo/oo', 'o./oo/oo/o.'),
  M(20, 'chamfer', 'gap', 'top', 'ooo/oo./o..', 'oo/o.', 'oooo/ooo./oo../o...'),
  M(21, 'floorstep', 'gap', 'floor', 'o', 'o./oo', 'o../oo./ooo', 'o.../oo../ooo./oooo'),
  M(22, 'slit', 'gap', 'edge', 'o/o/o', 'o/o/o/o', 'o/o/o/o/o'),
  M(23, 'awning', 'block', 'tp', '####/eeee'),
];
const INSIDE = MOTIFS.filter(m => m.at === 'in'), GAPS = MOTIFS.filter(m => m.kind === 'gap');
// What each kind composes from, and the motifs that lead it more often than chance.
const POOL = { interior: INSIDE, shape: MOTIFS.filter(m => m.at !== 'tp'), drop: GAPS };
const LEAD = { shape: MOTIFS.filter(m => m.at !== 'in' && m.at !== 'tp'), drop: MOTIFS.filter(m => m.name === 'floorstep') };
const PINNED = { top: 't', floor: 'b', bottom: 'b' };   // motifs with one vertical place
const OPP = { l: 'r', r: 'l', t: 'b', b: 't' };

const pick = (rnd, a) => a[Math.floor(rnd() * a.length)];
const size = shape => shape.join('').replace(/\./g, '').length;
const flip = shape => shape.map(r => [...r].reverse().join(''));
const blank = (w, h) => Array.from({ length: h }, () => Array(w).fill('.'));
// M12 for any width: runs of 2 at most, 1 at the wall, the far end open
const wallRow = w => { let s = '#'; while (w - s.length >= 4) s += '.##'; return s.padEnd(w, '.') };

// Where a motif goes: `side` l, r or c (on the axis), `v` t or b, `j` rows of jitter off the third line.
// Thirds: the motif is centred on w / 3 (or h / 3), mirrored for the far side, so anchors share lines (rule 5).
function spot(m, shape, side, v, w, h, j = 0){
  if (m.at === 'row') shape = [wallRow(w)];
  const mh = shape.length, mw = shape[0].length, outline = ['wall', 'top', 'floor', 'row'].includes(m.at);
  const lo = outline ? 0 : m.at === 'in' ? 1 : 2;   // free columns kept beside it: none, the border, a 2-wide bay
  if (m.at === 'edge' && mh > h - 3) return null;   // a slit is never full height
  if (side === 'c' && (outline || (w - mw) % 2)) return null;
  let c = outline ? 0 : Math.max(lo, Math.floor(w / 3 - mw / 2));
  if (c + mw > w - lo) return null;
  if (side === 'c') c = (w - mw) / 2;
  if (side === 'r') { c = w - mw - c; shape = flip(shape) }
  const free = m.at === 'in' || m.at === 'wall';
  const top = free ? Math.min(h - mh - 1, Math.max(1, Math.floor(h / 3 - mh / 2) + j)) : m.at === 'row' ? Math.floor(h / 2) - 1 : 0;
  v = PINNED[m.at] ?? v;
  return { shape, c, r: v === 'b' ? h - mh - top : top, v };
}

// Writes a shape into the grid and returns its cells, or null (nothing written) when it leaves the board or
// comes within one cell of another motif: motifs never merge (rule 9).
function stamp(g, shape, r0, c0){
  const h = g.length, w = g[0].length, cells = [];
  shape.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') cells.push([r0 + r, c0 + c, ch === '#' ? '#B' : ch]) }));
  const mine = new Set(cells.map(([r, c]) => r * w + c));
  for (const [r, c] of cells) {
    if (r < 0 || r >= h || c < 0 || c >= w || g[r][c] !== '.') return null;
    for (let y = r - 1; y <= r + 1; y++) for (let x = c - 1; x <= c + 1; x++)
      if (g[y]?.[x] !== undefined && g[y][x] !== '.' && !mine.has(y * w + x)) return null;
  }
  for (const [r, c, t] of cells) g[r][c] = t;
  return cells;
}

/* ---------- composition (research section 3) ---------- */
// One try at a board: a dominant motif and, by style, its mirror twin, a counterweight on the diagonal, a
// broken pair, a run of repeats, or a second cut on the same side. Returns { g, parts } or null.
function compose(rnd, w, h, pool, style, lead){
  const g = blank(w, h), parts = [], coin = p => rnd() < p;
  const add = (m, cells) => { if (cells) parts.push({ m, cells }); return !!cells };
  const put = (m, shape, side, v, j = 0, dr = 0) => { const p = spot(m, shape, side, v, w, h, j); return add(m, p && stamp(g, p.shape, p.r + dr, p.c)) };
  // rule 1: the dominant motif has 4 dead cells or more; in a run of repeats (rule 4) the run carries the board,
  // so its copies may be smaller, but never a lone cell (rule 9)
  const run = style === 'balanced' && coin(0.3), big = m => m.shapes.filter(s => size(s) >= (run ? 2 : 4));
  const from = run ? pool.filter(m => m.at === 'in') : lead && coin(0.6) ? lead : pool;
  const fit = from.filter(m => big(m).length);
  if (!fit.length) return null;
  const D = pick(rnd, fit), ds = pick(rnd, big(D));
  const side = coin(0.5) ? 'l' : 'r', v = coin(0.5) ? 't' : 'b', far = OPP[PINNED[D.at] ?? v];
  const j = h >= 8 ? Math.floor(rnd() * 3) - 1 : 0, fixed = PINNED[D.at] || D.at === 'edge' || D.at === 'row';
  // the counterweight (rule 3): another motif of the same material, 1 to 3 cells and at most half the mass
  const small = () => {
    const cap = Math.min(D.at === 'in' ? 3 : 4, size(ds) >> 1 || 1);   // an outline cut may be answered by a larger one
    const xs = pool.filter(m => m !== D && m.kind === D.kind).flatMap(m => m.shapes.filter(s => size(s) <= cap).map(s => [m, s]));
    return xs.length ? pick(rnd, xs) : null;
  };
  // rule 4: 2 to 4 copies in step, either each a row lower or growing through the motif's sizes on one line
  const repeats = () => {
    const i0 = D.shapes.indexOf(ds), grow = coin(0.5) && size(D.shapes[i0 + 1] ?? []) > size(ds), n = 2 + Math.floor(rnd() * 3);
    const shapes = Array.from({ length: n }, (_, i) => grow ? D.shapes[i0 + i] : ds).filter(Boolean), mw = ds[0].length;
    // across the board, or down it when the copies differ in width (and sometimes as a ladder)
    const down = shapes.some(s => s[0].length !== mw) || (mw > 1 && coin(0.4)), step = coin(0.5) ? 1 : 2, hang = coin(0.5), mir = coin(0.5);
    const H = Math.max(...shapes.map(s => s.length)), at = [];
    let r = 0, c = 0, bw = 0, bh = 0;
    for (const s of shapes) {
      const y = !down && grow && !hang ? H - s.length : r;   // growing copies share their top or their bottom line
      if (Math.max(bw, c + s[0].length) > w - 2 || Math.max(bh, y + s.length) > h - 2) break;   // as many as fit
      at.push([s, y, c]);
      bw = Math.max(bw, c + s[0].length); bh = Math.max(bh, y + s.length);
      if (down) { r += s.length + 1; if (!grow) c += step } else { c += s[0].length + (mw > 2 ? 1 : 2); if (!grow) r += step }
    }
    const r0 = 1 + ((h - 2 - bh + (coin(0.5) ? 1 : 0)) >> 1), c0 = 1 + ((w - 2 - bw + (coin(0.5) ? 1 : 0)) >> 1);   // centred
    return at.length > 1 && at.every(([s, y, x]) => add(D, stamp(g, mir ? flip(s) : s, r0 + y, mir ? w - c0 - x - s[0].length : c0 + x)));
  };
  let ok;
  if (style === 'mirror') {
    const C = coin(0.6) ? small() : null;
    if (coin(0.5) && put(D, ds, 'c', v)) ok = !C || put(...C, 'c', far) || (put(...C, 'l', far) && put(...C, 'r', far));
    else { ok = put(D, ds, 'l', v) && put(D, ds, 'r', v); if (ok && C) put(...C, 'c', far) }
  } else if (style === 'balanced') {
    const x = rnd(), others = big(D).filter(s => s !== ds);
    if (run) ok = repeats();
    // rule 7: the mirrored pair with one side moved a row or two, or in another size
    else if (x < 0.3) ok = put(D, ds, 'l', v) && (fixed || (others.length && coin(0.3))
      ? others.length > 0 && put(D, pick(rnd, others), 'r', v) : put(D, ds, 'r', v, 0, (v === 't' ? 1 : -1) * (coin(0.5) ? 1 : 2)));
    // the same motif twice on the diagonal: balance by rotation
    else if (x < 0.5 && !PINNED[D.at] && D.at !== 'row') ok = put(D, ds, side, v, j) && put(D, ds, OPP[side], OPP[v], j);
    else { const C = small(); ok = !!C && put(D, ds, side, v, j) && put(...C, OPP[side], far) }
  } else {
    // one-sided (rule 8): everything on one side, the second piece a size of the same motif or a small other one
    ok = put(D, ds, side, v, j);
    if (ok && coin(0.75)) { const C = coin(0.5) ? small() : [D, pick(rnd, D.shapes)]; if (C) put(...C, side, far) }
  }
  return ok ? { g, parts, D, lead: run ? parts.reduce((n, q) => n + q.cells.length, 0) : parts[0].cells.length } : null;
}

/* ---------- teleporters and drops (research section 4) ---------- */
// The awning, and the sidedoor when it touches the wall: a roof wider than R1 allows (flat, thick or peaked), an
// egress under every roof cell, the ingresses on the floor of the far corner in the same order: one hop, no
// shared column. Sometimes a small block low under the room or high over the ingresses, or a chamfer over them.
const ROOFS = [k => ['#'.repeat(k)], k => ['#'.repeat(k), '#'.repeat(k)], k => ['.' + '#'.repeat(k - 2) + '.', '#'.repeat(k)]];
function awning(rnd, w, h){
  if (w < 4 || h < 5) return null;   // no room for a roof, its room and the ingresses
  const kMax = Math.min(4, w >> 1), k = Math.max(2, kMax - (rnd() < 0.4 ? 1 : 0)), g = blank(w, h), A = MOTIFS[22];
  const roof = pick(rnd, ROOFS.slice(0, k > 2 ? 3 : 2))(k), lo = roof.length, r = lo + Math.floor(rnd() * (Math.max(lo, h - 5) - lo + 1));
  const c0 = rnd() < 0.4 ? 0 : Math.min(w - 2 * k, Math.max(1, Math.floor(w / 3 - k / 2)));
  const lift = h - r > 6 ? Math.floor(rnd() * 3) : 0;   // the ingress corner may stand on a dock of holes
  const parts = [{ m: A, cells: stamp(g, roof, r - lo + 1, c0) }];
  for (let i = 0; i < k; i++) {
    g[r + 1][c0 + i] = 'e' + 'ABCD'[i];
    g[h - 1 - lift][w - k + i] = 'i' + 'ABCD'[i];
    for (let y = h - lift; y < h; y++) g[y][w - k + i] = 'o';
  }
  const x = rnd(), E = x < 0.35 ? pick(rnd, [MOTIFS[0], MOTIFS[1], MOTIFS[2]]) : x < 0.7 ? MOTIFS[19] : null;
  const p = E && spot(E, E.shapes[0], E.at === 'top' || rnd() < 0.5 ? 'r' : 'l', E.at === 'top' || rnd() < 0.5 ? 't' : 'b', w, h);
  const cells = p && stamp(g, p.shape, p.r, p.c);
  if (cells) parts.push({ m: E, cells });
  for (let c = 0; c < w; c++) { const y = g.findIndex(row => row[c] === '.'); if (y >= 0 && !g.slice(0, y).some(row => !isDead(row[c]))) g[y][c] = 'S' }
  if (rnd() < 0.5) { g.forEach(row => row.reverse()); for (const q of parts) q.cells = q.cells.map(([y, c]) => [y, w - 1 - c]) }
  return { g, parts, D: A, lead: parts[0].cells.length + k, style: c0 ? 'balanced' : 'onesided' };   // M23 is the roof and its egresses
}

// Drop points by the floor profile (lowest live cell per column): every pit, a flat run with no lower neighbour,
// gets one at least every second column; `steps` puts one on the higher runs too. Returns their count.
function dropPoints(g, rnd, sym){
  const h = g.length, w = g[0].length, fl = g[0].map((_, c) => { let r = h - 1; while (r >= 0 && isDead(g[r][c])) r--; return r });
  const steps = rnd() < 0.5, left = rnd() < 0.5;
  let n = 0;
  for (let a = 0; a < w; a++) {
    if (fl[a] < 0 || fl[a - 1] === fl[a]) continue;
    let b = a; while (fl[b + 1] === fl[a]) b++;
    const pit = !(fl[a - 1] > fl[a]) && !(fl[b + 1] > fl[a]);
    for (let c = a; c <= b; c++) {
      const even = b - a < 3 || (sym ? Math.min(c - a, b - c) : left ? c - a : b - c) % 2 === 0;   // a narrow pit is all drop points
      if (pit ? even : steps) { g[fl[c]][c] = 'X'; n++ }
    }
  }
  return n;
}

/* ---------- journeys ---------- */
// Sections: the canvas cut by 1-wide hole lines (guillotine cuts) into n rectangles, each at least 3 x 3.
// Returns [{ r, c, w, h }] and the cut directions ('h' a hole row, 'v' a hole column), or null.
function sections(rnd, R, n, cuts = []){
  if (n === 1) return R.w >= 3 && R.h >= 3 ? [R] : null;
  const a = 1 + Math.floor(rnd() * (n - 1)), across = rnd() < R.h / (R.w + R.h), len = across ? R.h : R.w;
  if (len < 7) return null;
  const k = 3 + Math.floor(rnd() * (len - 6));   // the cut line, 3 or more from either end
  const [A, B] = across ? [{ ...R, h: k }, { ...R, r: R.r + k + 1, h: R.h - k - 1 }] : [{ ...R, w: k }, { ...R, c: R.c + k + 1, w: R.w - k - 1 }];
  cuts.push(across ? 'h' : 'v');
  const x = sections(rnd, A, a, cuts), y = x && sections(rnd, B, n - a, cuts);
  return y ? [...x, ...y] : null;
}

// A journey: 2 to 4 sections joined only by teleporters. The first section (on the top edge) has the spawners; each
// later one is fed from the floor of the one before through 2 to 4 pairs on its top row (all of it when narrow, else
// spawners beside them). With drops, drop points sit on the last section's floor under its egresses, so a drop's
// straight fall runs through every section. Returns { g, secs, cuts, xs } or null.
function journey(rnd, w, h, drops){
  const n = 2 + Math.floor(rnd() * (h >= 11 ? 3 : 2)), cuts = [], secs = sections(rnd, { r: 0, c: 0, w, h }, n, cuts);
  if (!secs) return null;
  const tops = secs.filter(s => s.r === 0), first = pick(rnd, tops), rest = secs.filter(s => s !== first);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]] }
  const order = [first, ...rest], g = Array.from({ length: h }, () => Array(w).fill('o'));
  for (const s of order) for (let r = s.r; r < s.r + s.h; r++) for (let c = s.c; c < s.c + s.w; c++) g[r][c] = '.';
  for (let c = first.c; c < first.c + first.w; c++) g[first.r][c] = 'S';
  let letter = 0, prev = null;   // prev: the egress columns of the last link, in the section it feeds
  for (let i = 1; i < order.length; i++) {
    const src = order[i - 1], dst = order[i], left = 8 - letter - 2 * (order.length - 1 - i);   // keep 2 pairs per later link
    const full = dst.w <= Math.min(4, left) && rnd() < 0.7, k = full ? dst.w : Math.min(left, 2 + Math.floor(rnd() * 3), dst.w - 1, src.w);
    if (k < 2 || k > src.w) return null;
    // the ingresses on the source's floor; with drops over the columns the last egresses fall down, so the path goes on
    let a = Math.floor(rnd() * (src.w - k + 1));
    if (drops && prev) a = Math.min(src.w - k, Math.max(0, prev[0] - src.c - Math.floor(rnd() * k)));
    const e = full ? 0 : Math.floor(rnd() * (dst.w - k + 1)), rev = rnd() < 0.3;
    for (let j = 0; j < k; j++) {
      const L = 'ABCDEFGH'[letter + (rev ? k - 1 - j : j)];
      g[src.r + src.h - 1][src.c + a + j] = 'i' + L;
      g[dst.r][dst.c + e + j] = 'e' + L;
    }
    for (let c = dst.c; c < dst.c + dst.w; c++) if (g[dst.r][c] === '.') g[dst.r][c] = 'S';
    letter += k; prev = Array.from({ length: k }, (_, j) => dst.c + e + j);
  }
  let xs = 0;
  if (drops) {
    // under every egress of 2, else every second one (both ends of an odd run)
    const last = order.at(-1), y = last.r + last.h - 1, odd = prev.length % 2 === 0 && rnd() < 0.5;
    for (const c of prev) if (prev.length < 3 || (c - prev[0]) % 2 === (odd ? 1 : 0)) { g[y][c] = 'X'; xs++ }
  }
  return { g, secs: order, cuts, xs };
}

function makeJourney(rnd, w, h){
  const drops = rnd() < 0.5;
  for (let t = 0; t < TRIES; t++) {
    const b = journey(rnd, w, h, drops);
    if (!b || !runsOf3(b.g) || !noLanes(b.g)) continue;
    const tpl = { name: 'gen', rows: toRows(b.g) }, L = parse(tpl);
    if (check(L).length || check(parse(tpl, true)).length) continue;
    // drops enter only in the first section
    const f = b.secs[0], inFirst = i => { const r = Math.floor(i / L.n), c = i % L.n; return r >= f.r && r < f.r + f.h && c >= f.c && c < f.c + f.w };
    if (b.xs && !L.entry.every(inFirst)) continue;
    const sym = symmetry(b.g);
    return { grid: b.g, sig: `journey:${b.cuts.join('')}:${b.secs.length}:${b.xs ? 'drop' : 'plain'}`,
      tags: ['gen', 'teleport', 'journey', ...(b.xs ? ['drop'] : []), ...(h >= 11 ? ['tall'] : [])], lead: 0, mirror: sym < 1,
      ...(b.xs ? { every: b.xs === 1 ? 0 : 3 } : {}) };
  }
  return null;
}

/* ---------- generate ---------- */
const live = t => t !== undefined && !isDead(t);
// rule 10: no 1-wide lane 3 or more cells tall
const noLanes = g => !g.some((row, r) => r + 2 < g.length && row.some((_, c) => [0, 1, 2].every(k => live(g[r + k][c]) && !live(g[r + k][c - 1]) && !live(g[r + k][c + 1]))));
const mean = cells => [0, 1].map(k => cells.reduce((s, x) => s + x[k], 0) / cells.length);
const SHARE = { interior: [0.04, 0.2], shape: [0.06, 0.3], drop: [0.04, 0.3], teleport: [0, 0.3] };
const TRIES = 120;

// One board of `kind` (interior, shape, teleport, drop, journey) on a w x h canvas, or null after TRIES failed tries.
// { grid, sig, tags, lead (dead cells of the dominant motif), mirror, every }: fair by `check` both ways, the fill rule, runs of 3 and the limits.
// Tag 'tall' on boards of 11 rows or more.
export function generate(rnd, { w, h, kind }){
  if (kind === 'journey') return makeJourney(rnd, w, h);
  const x = rnd(), want = x < 0.25 ? 'mirror' : x < 0.75 ? 'balanced' : 'onesided';
  for (let t = 0; t < TRIES; t++) {
    const b = kind === 'teleport' ? awning(rnd, w, h) : compose(rnd, w, h, POOL[kind], want, LEAD[kind]);
    if (!b) continue;
    const { g, parts } = b, style = b.style ?? want, names = parts.map(p => p.m.name).sort();
    const deadCells = g.flatMap((row, r) => row.flatMap((tok, c) => isDead(tok) ? [[r, c]] : []));
    const share = deadCells.length / (w * h), [cy, cx] = mean(deadCells);
    if (parts.length > 4 || new Set(names).size > 2 || share < SHARE[kind][0] || share > SHARE[kind][1]) continue;
    // rule 1, and rule 9: at most one dead cell with no dead neighbour, diagonals included
    const isD = (r, c) => g[r]?.[c] !== undefined && isDead(g[r][c]);
    const lone = deadCells.filter(([r, c]) => ![-1, 0, 1].some(y => [-1, 0, 1].some(x => (y || x) && isD(r + y, c + x)))).length;
    if (b.lead < 4 || lone > 1) continue;
    if (kind === 'interior' && deadCells.some(([r, c]) => !r || !c || r === h - 1 || c === w - 1)) continue;
    if (kind === 'shape' && parts.every(p => p.m.at === 'in')) continue;   // a shaped board cuts its outline
    // rule 3: a balanced interior has its dead mass in the middle third, half a cell of slack
    if (kind === 'interior' && style === 'balanced' && [[cx, w], [cy, h]].some(([m, n]) => Math.abs(m + 0.5 - n / 2) > n / 6 + 0.5)) continue;
    const xs = kind === 'drop' ? dropPoints(g, rnd, style === 'mirror') : 0;
    const sym = symmetry(g);
    if ((sym === 1) !== (style === 'mirror')) continue;
    // rule 7: a balanced board has clearly related sides (teleporter ends are never mirror-equal, so not there)
    if (style === 'balanced' && kind !== 'teleport' && (sym < 0.75 || sym > 0.95)) continue;
    if (!runsOf3(g) || !noLanes(g) || (kind !== 'teleport' && !fills(g))) continue;
    const tpl = { name: 'gen', rows: toRows(g) }, L = parse(tpl);
    if (check(L).length || check(parse(tpl, true)).length) continue;
    if (xs) {   // bound the walk: from the column tops a drop point is about a board height away
      const d = exitDistance(L), tops = g[0].map((_, c) => g.findIndex(row => live(row[c]))).flatMap((r, c) => r < 0 ? [] : [d[r * L.n + c]]);
      if (tops.reduce((s, v) => s + v, 0) / tops.length > h + 2) continue;
    }
    const [qy, qx] = mean(parts.filter(p => p.m === b.D).flatMap(p => p.cells)), q = (m, n, a, z) => m * 2 < n - 1 ? a : m * 2 > n - 1 ? z : 'c';
    return { grid: g, sig: `${kind}:${names.join('+')}:${q(qy, h, 'n', 's')}${q(qx, w, 'w', 'e')}:${style}`,
      tags: ['gen', kind, ...(h >= 11 ? ['tall'] : [])], lead: b.lead, mirror: sym < 1, ...(xs ? { every: xs === 1 ? 0 : 3 } : {}) };
  }
  return null;
}
