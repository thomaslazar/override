// First-time cards: which explainer cards apply to a level start, and the seen list. Pure.
export const CARD_IDS = ['tiles', 'crack', 'firewall', 'drop', 'exit', 'teleport', 'hole', 'wall', 'spawn', 'field', 'hammer', 'swap', 'cut',
  'worm', 'bomb', 'rocket', 'zero', 'moves', 'continue', 'cred', 'overload'];

// `items`: tool stock by id; `offers`: gearFor(level), objects with an id.
export function cardsFor(S, items, offers){
  const on = new Set(S.goals.map(g => g.kind));
  if (S.exit?.length) on.add('exit');
  if (S.tp?.length) on.add('teleport');
  // holes in the padding outside w x h are not visible
  if (S.cell?.some((v, i) => v === 1 && i % S.n < (S.w ?? S.n) && Math.floor(i / S.n) < (S.h ?? S.n))) on.add('hole');
  if (S.cell?.includes(2)) on.add('wall');
  if (S.spawn?.length) on.add('spawn');
  if (S.board?.startsWith('f-')) on.add('field');
  if (S.over) on.add('overload');
  for (const id of ['hammer', 'swap', 'cut']) if (items[id] > 0) on.add(id);
  for (const o of offers) on.add(o.id);
  return CARD_IDS.filter(id => on.has(id));
}

// First level each card can show on (tests/seen.test.mjs checks it against makeAttempt). A player who has won that
// level or a later one has met the thing already, so its card is skipped.
export const INTRO = { tiles: 1, hammer: 1, swap: 1, cut: 1, rocket: 1, zero: 1, moves: 1, cred: 1, worm: 2, bomb: 2, crack: 4,
  firewall: 7, hole: 11, overload: 11, wall: 13, teleport: 16, spawn: 16, drop: 21, exit: 21, field: 26 };
export const fresh = (ids, won) => ids.filter(id => !(INTRO[id] <= won));

export const unseen = (ids, seen, max = 3) => ids.filter(id => !seen.includes(id)).slice(0, max);
export const markSeen = (seen, ids) => [...new Set([...seen, ...ids])];
