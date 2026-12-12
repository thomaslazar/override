// Opt-in play log: pure, mutates only the log passed in. Move entry: {n, w, c, sm, sf, g, sh, tool?}.
// Money on an attempt: wallet {cred, items} after gear is paid, bought (gear paid with cred), shop (buys since the
// last attempt); on a win got (payout), loot and cred (wallet after the payout).
export const PLAYS_V = 1, PLAYS_MAX = 1e6;
export const logFrom = o => {
  const l = o && typeof o === 'object' ? o : {};
  return { v: PLAYS_V, on: l.on === true, id: typeof l.id === 'string' && l.id.length >= 8 && l.id.length <= 32 ? l.id : null,
    attempts: Array.isArray(l.attempts) ? l.attempts.filter(a => a && typeof a === 'object' && Array.isArray(a.moves)) : [],
    shop: Array.isArray(l.shop) ? l.shop.filter(x => typeof x === 'string') : [] };
};
export const attemptOf = (S, at) => ({ level: S.level, fails: S.fails, board: S.board ?? 'square', n: S.n, k: S.k,
  goals: S.goals.map(g => ({ kind: g.kind, ...(g.t !== undefined && { t: g.t }), ...(g.d !== undefined && { d: g.d }), need: g.need })),
  limit: S.base ?? S.limit, ...(S.limit > S.base && { extra: S.limit - S.base }), need: S.need, salt: S.salt, drop: S.drop, deal: S.deal ?? 0, gear: [...(S.gear ?? [])], at, moves: [], end: null, left: null, t: 0 });
const open = log => { const a = log.attempts.at(-1); return a && a.end === null ? a : null; };
export const close = (log, end, S, seconds) => { const a = open(log); if (a) { a.end = end; a.left = S ? S.limit - (S.spare ?? S.moves) : null;
  if (end === 'won' && S) { a.score = S.score ?? 0; a.spare = S.spare ?? 0; }
  if (typeof seconds === 'number') a.t = seconds; } };
export const startAttempt = (log, attempt) => { close(log, 'left'); log.attempts.push(attempt); };
export const resume = (log, S) => { const a = open(log); if (a && a.level === S.level && a.fails === S.fails) return true; close(log, 'left'); return false; };
export const logMove = (log, entry) => open(log)?.moves.push(entry);
export const logShop = (log, id) => { if (log.on) log.shop.push(id); };
// on the attempt just opened: the deck after gear is paid, and the shop buys since the last attempt
export const logWallet = (log, deck, bought) => { const a = open(log); if (!a) return;
  a.wallet = { cred: deck.cred, items: Object.fromEntries(Object.entries(deck.items).filter(([, n]) => n > 0)) };
  if (bought.length) a.bought = [...bought];
  if (log.shop.length) { a.shop = log.shop; log.shop = []; } };
// on the attempt just won, once: what the win paid
export const logPayout = (log, level, got, loot, cred) => { const a = log.attempts.at(-1);
  if (a && a.end === 'won' && a.level === level && a.got === undefined) { a.got = got; if (loot) a.loot = loot; a.cred = cred; } };
// on the attempt just lost, once per continue: reopen it
export const logContinue = (log, level) => { const a = log.attempts.at(-1);
  if (a && a.end === 'lost' && a.level === level) { a.end = null; a.left = null; a.cont = (a.cont ?? 0) + 1; } };
export const entryOf = (S, steps, n, tool) => {
  const sum = (k, f) => steps.reduce((x, s) => x + (s.k === k ? f(s) : 0), 0);
  return { n, w: sum('wave', () => 1), c: sum('wave', s => s.cleared.length), sm: sum('wave', s => s.created.length),
    sf: sum('wave', s => s.fired.length), g: S.goals.map(g => g.got), sh: steps.some(s => s.k === 'shuffle') ? 1 : 0, ...(tool && { tool }) };
};
export const setOn = (log, on) => { log.on = on; if (!on && open(log)) log.attempts.pop(); };
export const trim = (log, max = PLAYS_MAX) => {
  while (JSON.stringify(log).length > max && log.attempts.length > (open(log) ? 1 : 0)) log.attempts.shift();
};
export const fileOf = (log, device, date) => ({ name: `override-plays-${date.toISOString().slice(0, 10)}.json`,
  text: JSON.stringify({ v: PLAYS_V, id: log.id, device, attempts: log.attempts }) });
