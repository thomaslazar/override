// First-time cards: which board mechanics a level shows for the first time, the cells to highlight, and the seen list. Pure.
import { isDrop } from './core.js';

export const CARD_IDS = ['crack', 'firewall', 'drop', 'teleport', 'hole', 'wall', 'spawn', 'field'];

// padding outside w x h (narrow and short boards) is not visible
const visible = (S, i) => i % S.n < (S.w ?? S.n) && Math.floor(i / S.n) < (S.h ?? S.n);
// The cells each card is about, by card id; an empty list means the level has no such thing.
export function cellsFor(S){
  const all = S.grid.map((_, i) => i), on = new Set(S.goals.map(g => g.kind)), enc = all.filter(i => S.enc?.[i] > 0);
  return {
    crack: on.has('crack') ? enc : [],
    firewall: on.has('firewall') ? all.filter(i => S.grid[i]?.lock) : [],
    drop: on.has('drop') || S.exit?.length ? [...all.filter(i => isDrop(S.grid[i])), ...(S.exit ?? [])] : [],
    teleport: S.tp?.flat() ?? [],
    hole: all.filter(i => S.cell?.[i] === 1 && visible(S, i)),
    wall: all.filter(i => S.cell?.[i] === 2),
    spawn: S.spawn?.map(x => x.i) ?? [],
    field: S.board?.startsWith('f-') ? enc : [],
  };
}
export const cardsFor = S => { const c = cellsFor(S); return CARD_IDS.filter(id => c[id].length) };

// First level each card can show on (tests/seen.test.mjs checks it against makeAttempt). A player who has won that
// level or a later one has met the thing already, so its card is skipped.
export const INTRO = { crack: 4, firewall: 7, hole: 11, wall: 13, teleport: 16, spawn: 16, drop: 21, field: 26 };
export const fresh = (ids, won) => ids.filter(id => !(INTRO[id] <= won));

export const unseen = (ids, seen) => ids.filter(id => !seen.includes(id));
export const markSeen = (seen, ids) => [...new Set([...seen, ...ids])];
