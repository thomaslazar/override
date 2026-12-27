// Lead melodies, pure. Seven ways to build a tune, each with its own rhythm and its own idea of repetition.
// A melody is eight bars of { s: step, len, d: scale degree above the song's root }; steps nobody plays are rests.
const mod = (a, n) => ((a % n) + n) % n, clamp = d => Math.max(-1, Math.min(11, d));
const pick = (r, a) => a[Math.floor(r() * a.length)];
const isTone = (d, chord) => [0, 2, 4].includes(mod(d - chord, 7)), strong = n => n.s % 8 === 0 || n.len >= 4;
const snap = (d, chord) => [0, 1, -1, 2, -2].map(k => clamp(d + k)).find(x => isTone(x, chord)) ?? d;
// half-bar rhythm cells as [step, length]; with rests, unlike the old ones. The key is how many notes they hold
const CELLS = {
  1: [[[0, 8]], [[0, 4]], [[4, 4]], [[2, 6]], [[0, 6]]],
  2: [[[0, 6], [6, 2]], [[0, 3], [3, 5]], [[0, 4], [4, 4]], [[2, 2], [4, 4]], [[0, 2], [6, 2]], [[0, 2], [2, 6]], [[0, 2], [4, 3]]],
  3: [[[0, 3], [3, 3], [6, 2]], [[0, 2], [2, 2], [4, 4]], [[0, 4], [4, 2], [6, 2]], [[2, 2], [4, 2], [6, 2]], [[0, 2], [3, 2], [6, 2]], [[0, 1], [2, 2], [4, 4]], [[0, 2], [2, 4], [6, 2]]],
  4: [[[0, 2], [2, 2], [4, 2], [6, 2]], [[0, 1], [1, 1], [2, 2], [4, 4]], [[0, 2], [2, 1], [3, 1], [4, 4]], [[0, 2], [2, 2], [4, 1], [5, 3]], [[0, 1], [2, 1], [4, 1], [6, 2]]],
};
const CURVES = { rise: x => x, fall: x => 1 - x, arch: x => Math.sin(Math.PI * x), dip: x => 1 - Math.sin(Math.PI * x), wave: x => .5 + .5 * Math.sin(2 * Math.PI * x), leap: x => x < .6 ? .1 : 1, drop: x => x < .25 ? 1 : .3 };
const bar = (a, b) => [...a, ...b.map(([s, l]) => [s + 8, l])];
const ENDS = [[[0, 14]], [[0, 6], [6, 8]], [[0, 4], [4, 10]], [[0, 3], [3, 3], [6, 8]], [[0, 8], [8, 6]], [[2, 2], [4, 10]]];

function draw(r, rh, chord, base, amp, curve) {   // pitches along a curve: chord tones where it counts
  let p, same = 0;
  return rh.map(([s, len], i) => {
    let d = clamp(Math.round(base + amp * curve(rh.length > 1 ? i / (rh.length - 1) : .5) + pick(r, [-1, 0, 0, 0, 1])));
    if (s % 8 === 0 || len >= 4) d = snap(d, chord);
    same = d === p ? same + 1 : 0; if (same > 1) { d = clamp(d + pick(r, [-1, 1])); same = 0; }
    p = d; return { s, len, d };
  });
}
const move = (b, k) => b.map(n => ({ ...n, d: clamp(n.d + k) }));
const settle = (b, chord) => b.map(n => strong(n) ? { ...n, d: snap(n.d, chord) } : { ...n });   // same figure, bent to the chord
const fit = (b, chord) => [0, 1, -1, 2, -2, 3, -3].map(k => move(b, k)).map(v => [v.filter(n => strong(n) && isTone(n.d, chord)).length, v]).sort((x, y) => y[0] - x[0])[0][1];

// T: the track's own taste { few, many: notes per half bar, base, amp, curve, curve2 }
const half = (r, T) => pick(r, CELLS[T.few + Math.floor(r() * (T.many - T.few + 1))]);
const close = (r, chord, T, from) => draw(r, pick(r, ENDS), chord, from, pick(r, [-3, -2, 2, 3]), CURVES.rise);
const SHAPES = {
  // idea, answer, idea, ending; then the idea climbs to its peak: the sing-along chorus
  anthem(r, P, T) { const a = draw(r, bar(half(r, T), half(r, T)), P[0], T.base, T.amp, T.curve), b = draw(r, bar(half(r, T), half(r, T)), P[1], T.base, T.amp, T.curve2);
    return [a, b, fit(a, P[2]), close(r, P[3], T, T.base + 1), a, b, fit(move(a, 3), P[2]), close(r, P[3], T, T.base + 2)]; },
  // one short figure with air in it, hammered; only its tail changes
  riff(r, P, T) { const h = half(r, { few: 2, many: Math.max(3, T.many) }), t = half(r, { few: 1, many: 2 }), a = draw(r, bar(h, t), P[0], T.base, T.amp, T.curve), still = r() < .5, at = c => still ? settle(a, c) : fit(a, c);
    const tail = c => [...at(c).filter(n => n.s < 8), ...draw(r, half(r, { few: 2, many: 4 }).map(([s, l]) => [s + 8, l]), c, T.base + 1, T.amp, T.curve2)];
    return [a, at(P[1]), at(P[2]), tail(P[3]), a, at(P[1]), at(P[2]), close(r, P[3], T, T.base)]; },
  // a question on the first beat, a short gap, and an answer from another register that comes to rest
  call(r, P, T) { const up = pick(r, [-4, 4, 5]), ask = pick(r, [2, 3, 3, 4].flatMap(k => CELLS[k].filter(c => c[0][0] === 0))), q = draw(r, [...ask, ...pick(r, [[], [[8, 2]], [[8, 4]]])], P[0], T.base, T.amp, T.curve), ans = c => draw(r, [...pick(r, [[[4, 2], [6, 2]], [[6, 2]], [[0, 4], [6, 2]], [[4, 4]]]), ...pick(r, [[[8, 6]], [[8, 2], [10, 4]], [[8, 3], [11, 4]], [[8, 2], [10, 2], [12, 4]]])], c, clamp(T.base + up), T.amp * .6, T.curve2);
    const b = ans(P[1]); return [q, b, settle(q, P[2]), ans(P[3]), q, b, fit(move(q, 2), P[2]), close(r, P[3], T, T.base)]; },
  // few long notes in one great arc over all eight bars
  long(r, P, T) { const rh = pick(r, [[[0, 16]], [[0, 12], [12, 4]], [[0, 8], [8, 8]], [[0, 6], [6, 10]]]), rh2 = pick(r, [[[0, 16]], [[0, 10], [10, 6]], [[0, 4], [4, 12]], [[0, 8], [8, 4], [12, 4]]]);
    return Array.from({ length: 8 }, (_, b) => draw(r, b === 7 ? [[0, 14]] : b % 2 ? rh2 : rh, P[b % 4], T.base + (T.amp + 1) * T.curve(b / 7), pick(r, [-2, 1, 2]), CURVES.rise)); },
  // the same figure one step higher (or lower) every bar, until it breaks away
  stairs(r, P, T) { const k = pick(r, [-1, 1, 1, 2]), a = draw(r, bar(half(r, T), half(r, T)), P[0], k > 0 ? 1 : 7, 3, T.curve), go = (f, b) => settle(move(a, f * b), P[b]);
    return [a, go(k, 1), go(k, 2), draw(r, bar(half(r, T), [[0, 6]]), P[3], T.base + 2, 3, T.curve2), a, go(k, 1), go(k * 2, 2), close(r, P[3], T, T.base)]; },
  // a fixed low note answers every note of a moving line
  pedal(r, P, T) { const ped = c => snap(pick(r, [0, 0, -1]), c), gap = pick(r, [[0, 4, 8, 12], [0, 3, 6, 8, 11, 14], [0, 4, 6, 8, 12]]), low = pick(r, [[2, 6, 10, 14], [2, 10, 13]]).filter(s => !gap.includes(s)), foot = ped(P[0]);
    const one = (c, base, cv) => { const top = draw(r, gap.map(s => [s, 1]), c, base, 4, cv), all = [...top, ...low.map(s => ({ s, d: settle([{ s: 0, len: 4, d: foot }], c)[0].d }))].sort((x, y) => x.s - y.s); return all.map((n, i) => ({ s: n.s, d: n.d, len: Math.min(2, (all[i + 1]?.s ?? 16) - n.s) })); };
    const a = one(P[0], 5, T.curve), b = one(P[1], 5, T.curve2); return [a, b, settle(a, P[2]), one(P[3], 6, T.curve2), a, b, one(P[2], 7, CURVES.rise), close(r, P[3], T, T.base + 2)]; },
  // a quick run that lands on a long note
  run(r, P, T) { const dir = pick(r, [-1, 1]), n = pick(r, [4, 6, 8]), go = c => { const s0 = snap(dir > 0 ? 1 : 8, c); return Array.from({ length: n }, (_, i) => ({ s: i * 2, len: 2, d: clamp(s0 + dir * (i % 4 === 3 && n > 4 ? i - 2 : i)) })); };
    const land = (c, from) => draw(r, pick(r, [[[0, 12]], [[0, 8], [8, 6]], [[0, 6], [6, 6]]]), c, from, 2, T.curve2), a = go(P[0]), b = land(P[1], a.at(-1).d);
    return [a, b, settle(go(P[2]), P[2]), land(P[3], T.base), a, b, settle(go(P[2]), P[2]), close(r, P[3], T, T.base + 1)]; },
};
export const SHAPE_NAMES = Object.keys(SHAPES);

// A repeat that is not a copy: one note gone, one split in two, or the last one moved
function vary(r, b, chord) {
  if (b.length < 2) return b[0]?.len >= 8 ? [{ ...b[0], len: 6 }, { s: b[0].s + 6, len: b[0].len - 6, d: snap(clamp(b[0].d + pick(r, [-2, 2])), chord) }] : b;
  const i = 1 + Math.floor(r() * (b.length - 1)), n = b[i], way = r();
  if (way < .3 && b.length > 3) return b.map((x, k) => k === i - 1 ? { ...x, len: Math.min(x.len + n.len, n.s + n.len - x.s) } : x).filter((_, k) => k !== i);
  if (way < .7 && n.len >= 4) return b.flatMap((x, k) => k === i ? [{ ...x, len: 2 }, { s: x.s + 2, len: x.len - 2, d: snap(clamp(x.d + pick(r, [-2, -1, 1, 2])), chord) }] : [x]);
  return [...b.slice(0, -1), { ...b.at(-1), d: snap(clamp(b.at(-1).d + pick(r, [-3, -2, 2, 3])), chord) }];
}

function score(h, P, shape, want) {
  const n = h.flatMap((b, i) => b.map(x => ({ ...x, b: i }))), ds = n.map(x => x.d), steps = n.slice(1).map((x, i) => Math.abs(x.d - n[i].d)), share = (a, f) => a.filter(f).length / Math.max(1, a.length), st = n.filter(strong), top = Math.max(...ds);
  // a peak right after the beat sounds late, and a tune that avoids beat 1 floats
  const late = n.filter((x, i) => x.s % 4 === 1 && i && i < n.length - 1 && x.d > n[i - 1].d && x.d > n[i + 1].d).length, ones = h.filter(b => b[0]?.s === 0).length;
  return - 3 * (late > 1) - 3 * (ones < 3) + 8 * share(st, x => isTone(x.d, P[x.b % 4])) - (shape === 'pedal' ? 0 : 3) * share(steps, k => k > 5) - 3 * Math.max(0, share(steps, k => k === 0) - .3)
    - .3 * Math.abs(top - Math.min(...ds) - want) + (new Set(n.filter(x => x.d === top).map(x => x.b)).size <= 2 ? .5 : 0);
}
export function melody(r, prog, shape, { few, many }) {
  const names = Object.keys(CURVES), T = { few, many, turnA: r() < .55, turnB: r() < .7, base: pick(r, [1, 2, 4, 5]), amp: pick(r, [2, 3, 4, 5, 6]), curve: CURVES[pick(r, names)], curve2: CURVES[pick(r, names)] }, want = pick(r, [6, 7, 9, 11]);
  let best, top = -Infinity;   // few drafts on purpose: the best of hundreds is always the same kind of tune
  for (let i = 0; i < 40; i++) { const h = SHAPES[shape](r, prog, T).map(b => b.filter(Boolean)); if (T.turnA) h[2] = vary(r, h[2], prog[2]); if (T.turnB) { const q = pick(r, [4, 5]); h[q] = vary(r, h[q], prog[q % 4]); } h[7].at(-1).d = snap(h[7].at(-1).d, prog[3]); const v = score(h, prog, shape, want); if (v > top) { top = v; best = h; } }
  return best;
}
