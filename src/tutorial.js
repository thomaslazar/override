// New-player tutorial: hand-written 7 x 7 boards and the one swap each guided step accepts.
// Steps b and free keep playing the board the step before left behind.
import { tile } from './core.js';

export const TUT_STEPS = ['a', 'b', 'c', 'free', 'd', 'e'];
export const TUT_FREE = 3;   // matches the player makes in b and in free

// tokens: 'A'..'E' colour 0..4, suffix 'h' | 'v' | 'b' | 'r' makes that special; none starts with a line
const BOARDS = {
  a: { swap: [14, 21], seed: 101, rows: [
    'A B C D E A B', 'C D E A B C D', 'A A B C D E A', 'B A A E A B C', 'D E A B C D E', 'A B C D E E B', 'C D E A B C D'] },
  c: { swap: [30, 37], seed: 102, rows: [
    'A B C D E A B', 'C D E A B C D', 'E A B C D E A', 'B C D E A B C', 'D E A B C D E', 'A A C A E A B', 'C D E A B C D'] },
  d: { swap: [24, 25], seed: 103, rows: [
    'A B C D E A B', 'C D E A B C D', 'E A B C D E A', 'B C D Eh Ab B C', 'D E A B C D E', 'A B C D E A B', 'C D E A B C D'] },
  e: { swap: null, seed: 104, rows: [
    'A B C D E A B', 'C D E A B C D', 'A A B C D E A', 'B A A E A B C', 'D E A B C D E', 'A B C D A A B', 'C D E A B C D'] },
};
export const TUT_SWAP = { a: BOARDS.a.swap, c: BOARDS.c.swap, d: BOARDS.d.swap };

// the 4-in-a-row swap in step c makes a column worm
export const tutorialSpecial = () => 'v';

export function tutorialBoard(step){
  const { rows, seed } = BOARDS[step], n = 7;
  const S = { v: 1, level: 0, fails: 0, salt: 0, drop: 0, n, w: n, h: n, k: 5, types: [0, 1, 2, 3, 4],
    grid: Array(n * n).fill(null), enc: Array(n * n).fill(0),
    goals: [step === 'e' ? { kind: 'tiles', t: 0, need: 10, got: 0 } : { kind: 'tiles', t: 0, need: 999, got: 0 }],
    moves: step === 'e' ? 12 : 99, limit: step === 'e' ? 12 : 0, need: 0, deal: 0, seed, spawns: 0, shuffles: 0, ids: 0, score: 0, nice: false };
  rows.forEach((row, r) => row.split(' ').forEach((tok, c) => { S.grid[r * n + c] = tile(S, tok.charCodeAt(0) - 65, tok[1] || null) }));
  return S;
}
