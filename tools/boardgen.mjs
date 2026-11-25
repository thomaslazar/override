// Offline board generator: pure rules and metrics (the search comes later). A grid is h rows of w tokens:
// '.' live, 'o' hole, '#B' block, plus the parse tokens (S, iA/eA, X, D0..D2).
import { parse } from '../src/layouts.js';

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
    let a = r - 1;
    while (a >= 0 && isHole(grid[a][c]) && !hasS) a--;
    if (a < 0) { ok[r][c] = true; continue }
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
export function distance(a, b){
  const m = s => { const [d, bits] = s.split(':'); return [d, bits] };
  const [da, ba] = m(deadMask(a)), [db, bb] = m(deadMask(b));
  if (da !== db) return Infinity;
  const w = +da.split('x')[0], mir = [...bb].map((_, i) => bb[i - (i % w) + (w - 1 - (i % w))]).join('');
  const ham = x => [...ba].filter((ch, i) => ch !== x[i]).length;
  return Math.min(ham(bb), ham(mir));
}
