import { tile, dropTile, isSpawner } from '../src/core.js';
import { entries } from '../src/layouts.js';

// Builds a state from rows of space-separated tokens:
// 'A'..'F' colour 0..5, suffix 'h' | 'v' | 'b' | 'r' makes that special, suffix '!' locks it (firewall),
// 'Z' zero-day, '#1'..'#3' encrypted cell with that many hits, '.' empty cell,
// 'o' hole, '#B' block, suffix 'S' on a tile or '.' makes a spawner (then only marked cells spawn).
// 'D0'..'D2' drop tile of that kind; suffix 'X' on any token makes a drop point.
// o.tp: teleporter pairs [[ingress, egress]]; o.drops: drop schedule { every, wait }; o.entry: drop entries
// (default with o.drops: the spawners whose fall reaches a drop point, or every spawner on a board without one).
export function mk(rows, o = {}){
  const h = rows.length, w = rows[0].trim().split(/\s+/).length, n = Math.max(w, h);
  const S = { v: 1, level: 1, fails: 0, salt: 0, drop: 0, n, k: o.k ?? 6, types: [0, 1, 2, 3, 4, 5, 6],
    grid: Array(n * n).fill(null), enc: Array(n * n).fill(0),
    goals: (o.goals ?? [{ kind: 'tiles', t: 0, need: 999, got: 0 }]).map(g => ({ ...g })),
    moves: o.moves ?? 30, limit: o.limit ?? 30, need: 0, seed: o.seed ?? 1, spawns: 0, shuffles: 0, ids: 0, score: 0, nice: o.nice ?? false };
  if (w !== h) { S.w = w; S.h = h; S.cell = Array(n * n).fill(1) }
  if (o.tp) S.tp = o.tp;
  if (o.drops) S.drops = o.drops;
  rows.forEach((row, r) => row.trim().split(/\s+/).forEach((tok, c) => {
    const i = r * n + c;
    if (S.cell && tok !== 'o' && tok !== '#B') S.cell[i] = 0;
    if (tok === 'o' || tok === '#B') { (S.cell ??= Array(n * n).fill(0))[i] = tok === 'o' ? 1 : 2; return }
    if (tok.length > 1 && tok.endsWith('X')) { (S.exit ??= []).push(i); tok = tok.slice(0, -1) }
    if (tok.length > 1 && tok.endsWith('S')) { (S.spawn ??= []).push({ i, d: -1 }); tok = tok.slice(0, -1) }
    if (tok === '.') return;
    if (tok[0] === '#') { S.enc[i] = +tok.slice(1) || 1; return }
    if (tok === 'Z') { S.grid[i] = tile(S, -1, 'z'); return }
    if (/^D[0-2]$/.test(tok)) { S.grid[i] = dropTile(S, +tok[1]); return }
    const m = tok.match(/^([A-F])([hvbr])?(!)?$/);
    if (!m) throw new Error('bad token ' + tok);
    const x = tile(S, m[1].charCodeAt(0) - 65, m[2] || null);
    if (m[3]) x.lock = true;
    S.grid[i] = x;
  }));
  if (o.drops) S.entry = o.entry ?? (S.exit ? entries(S) : Array.from({ length: n * n }, (_, i) => i).filter(i => isSpawner(S, i)));
  return S;
}
export const ids = S => S.grid.map(x => x ? x.id : null);
