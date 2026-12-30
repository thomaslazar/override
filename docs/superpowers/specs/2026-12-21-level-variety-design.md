# Level variety: drops, journeys, tall boards, colours and overload levels

Date: 2026-12-21. Branch: `feat/level-variety`. Issue: #8 (drop levels), with the 2 or 3 colour idea from its comment.

## Why

The owner plays the deployed game on an iPhone 12 mini and has reached level 400 more than once. Four things wear on him:

- **Drop levels are annoying, not hard.** A drop enters at any top cell. You can steer it only by matching vertically in the
  column above an exit. Make a sideways match on a funnel board, where only the middle has an exit, and the drop ends
  up in a side column. Then you need luck or a lot of moves.
- **Drop levels are thin:** 1 to 4 drops (mostly 1 or 2), one at a time, about 1 level in 15.
- **Teleporter journeys are the fun part.** These are boards broken into sections that only teleporters connect. They
  surprise you and break a level up, with or without drops. Only about 1 level in 9 has teleporters.
- **Boards rarely fill the screen.** The size limit is 9 x 11, and only 8 of levels 1 to 300 use it. On the phone's
  play area (291 x 415 to 574 CSS px), a 9-wide board uses 30 px tiles. Even 9 x 11 leaves a gap at the bottom. The
  boards that do fill the screen are narrow and tall (5 x 9, 6 x 10), with big tiles and few columns.

He also wants more change of pace:

- 4-colour levels as a normal part of the game;
- now and then an "overload" level: 2 to 4 colours, a huge goal, a firework. Easy, like a breather.

Success: on a fresh run (he will reset his progress), levels feel more varied. Drop levels feel guided, not lucky.
Journeys and tall boards show up regularly. Difficulty stays where it is now (`8 + 14 d` effort target, the move limit
from the bot), except overload levels, which are easy on purpose.

## Goals

1. Drops enter only at drop entries. Each drop entry's straight fall leads to an exit. Funnel side columns can no
   longer swallow a fresh drop.
2. More drops per drop level (3 to 8), 2 or 3 on the board at once, and drop levels at about 1 in 8 levels.
3. More levels with several drop types that the board shape sorts into "their own" exits, by design only (no per-type
   exits).
4. Teleporter levels at about 1 in 5, many of them journeys: sections connected only by teleporters.
5. Height limit 13 (width stays 9). About 1 level in 4 is 11 to 13 rows tall.
6. 4 colours on some normal levels; goals scaled so the difficulty stays the same.
7. Overload levels on about 1 breather in 3: 2 to 4 colours, huge goals, easy.
8. 20 to 30 new hand-drawn boards (journeys, sorting drop boards, tall boards). Then the generator learns journeys and
   tall boards.
9. The tuner runs in 8 parallel shards, so a full retune takes about 15 minutes instead of about 85.

## Non-goals

- **Belts** (conveyors that move tiles each move). Parked for later, possibly as chaos on normal levels.
- **Per-type exits** (`X0`..`X2`). The owner declined them: board shape does the sorting.
- **Gravity changes.** Tiles sliding in diagonally under a drop are issue #10, separate work
  (`2026-12-30-gravity-design.md`).
- Wider boards (width stays 9). New tools, items or loot changes. Music (#7).

## Anti-goals (would make it a failure even if it works)

- Drop levels that still need luck to get a fresh drop to an exit.
- Tall boards or journeys dominating: they should show up regularly, not on most levels.
- Overload levels that run on their own for so long that playing them is boring, or that never end (an endless cascade).
- 4-colour levels that are just free wins. Normal ones must stay as hard as today's.
- A balance regression: the sim's median ratio over levels 1 to 300 must stay near 100 %. The number of levels outside 70
  to 140 % must not grow much beyond today's (about 40 of 300).

## How it works today (facts the builder needs)

- `src/levels.js`:
  - `paramsFor` sets `k = d > .8 ? 6 : 5`, and from 6 fails `k - 1`, at least 4.
  - `breather(level)` is position `pos % 5 === 1` in a chapter, except the first. A breather has `d - 0.1`.
  - `pickBoard` decides plain or template, then maybe a box field. `templateBoard` filters `OPEN` by band, prefers tags
    on spikes (`SPIKE_TAGS`), and takes a hand-made board 1 in 3.
  - `makeAttempt`: drop goals get `dropNeed = clamp(round(effort * (1 + 3 d) / kinds), 1, 4)`. The tile goal is
    `effort * GOAL * (15 + 25 d) * 5 / kBase`.
- `src/core.js`:
  - `isSpawner`: with `S.spawn`, only marked cells spawn. Without it, every top live cell and every cell under a hole
    spawns.
  - `dropDue` releases a drop every `S.drops.every` moves, or with `every 0` only once none is on the board. Any spawner
    whose kind allows it can take the drop.
  - `gravity`: straight fall through teleporters, spawns, and diagonal fill for unfed cells.
  - `cascade` loops until no group is left, with no cap.
- `src/layouts.js`:
  - Tokens are `S` / `S0..S2` / `iA..` `eA..` / `X` / `D0..D2` / `b1..b3` / `c` / `o` / `#` / `z`.
  - `MAX_W = 9`, `MAX_H = 11`.
  - `check()` already requires every spawner and placed drop to reach an exit by `exitDistance`. That distance counts
    sideways swaps (`swap = 1`), so funnel side columns pass.
- `tools/gen-boards.mjs` takes its template sizes from the hand-made boards (`SIZES.other`), so new hand-made tall
  boards widen what it makes. Its kinds are interior, shape, teleport and drop (`kindOf`).
- `tools/tune-boards.mjs` tunes one board at a time in one process. Measured on 2026-12-21: 5.6 s per generated board
  (648 of them), 9.3 s per box field (154). Its state file is `tools/.tune-state.json`.
- First-time cards: `INTRO` in `src/seen.js` lists the first level each card can show. A test recomputes it from
  `makeAttempt`, so board changes move it and the test says where.

## Approaches

- **A. Everything at once** (chosen by the owner): one spec, one plan, one branch, one retune, one test round. He
  resets his progress once and plays the whole new mix.
- B. Three parts in a row (rules and tuning, drops, boards), each tested and deployed. More test rounds, clearer cause and
  effect.
- C. Like B with hand-drawn boards only. Too few boards for variety past level 600.

The owner picked A. The plan should still order tasks so the balance-changing rules land and get measured before the new
boards, so a wrong balance can be traced.

## Design

### 1. Drop entries (owner's goal; mechanism is my call)

- **Drop entry:** a spawner where drops may appear. Tiles still spawn at every spawner as today.
- **Derived, not drawn** (my call, so all 89 existing drop boards get it without redrawing): a spawner is a drop entry
  when its straight fall path ends at an exit. The fall path runs from the spawner down via `above` and through
  teleporters, with no swaps and no diagonal slides. `S0..S2` keep limiting which kind a spawner takes. A board may
  also mark entries explicitly; the builder decides whether that needs a token. Without one, derivation is enough.
- `dropDue` only hands drops to drop entries.
- `check()` gains a rule: a drop board needs at least one drop entry per drop kind it uses. Placed drops (`D0..D2`) keep
  today's reachability rule.
- Boards that fail the new rule are fixed by hand where it's easy (move or add an exit, add a teleporter), otherwise
  dropped from the drop pool, keeping their non-drop use where they have one. Generated drop boards that fail are dropped
  (the library is append-only, so dropping means the tuner's usual drop, not editing rows).

### 2. More drops, several at once (my call on the numbers)

- Total per level: 3 to 8 drops, from difficulty and the board's effort, split over the kinds (at least 2 each when
  there are two kinds).
- On the board at once: 2, or 3 from `d >= 0.5`. A new drop comes every 2 moves while fewer than that are on the board.
  The template's own `every` still applies where it is larger (some boards pace drops on purpose).
- Drop levels at about 1 in 8 levels from `DROP_FROM` (21). Today it's about 1 in 15. The builder chooses the
  mechanism (for example a drop-tag preference in `templateBoard`) and checks the share over levels 1 to 300.

### 3. Sorting drop boards (owner)

More boards with 2 or 3 drop kinds, where each kind's entry sits in its own section, so the shape funnels each kind to
"its" exits. Any exit still takes any kind (no rule change). These come from the new hand-drawn boards (section 7).

### 4. Teleporter journeys (owner)

- Teleporter levels at about 1 in 5 from `TP_FROM` (16), up from about 1 in 9.
- A journey is a board of 2 to 4 sections, joined only by teleporters (holes or walls between them). It comes in two
  forms: with drops (entry in the first section, exits in the last) and without (the sections are the puzzle).
- Existing example: hand-made `canal`.
- They come from the new hand-drawn boards, then from the generator (section 8).

### 5. Tall boards (owner: limit 13; my call on the share)

- `MAX_H = 13`, width stays 9.
- About 1 level in 4 uses a board 11 to 13 rows tall, from new hand-drawn tall boards, generated ones, and plain boards
  (the plain board's tall shape may reach 11 to 13 at 7 to 9 wide).
- Not on the first 10 levels.
- `fit()` already scales the cell size. A 9 x 13 board on the iPhone 12 mini in Safari (291 x 415 play area) gets 30 px
  tiles with no shrink. Smaller screens shrink the tiles; accept that.

### 6. Colours (owner: 4 in normal levels; numbers my call)

- **Normal levels:** 4, 5 or 6 colours. 6 stays for `d > 0.8`. Otherwise 4 colours on about 1 in 3 levels in chapters 1
  and 2, and about 1 in 5 later. The draw is seeded per level, not on retry.
- **Goal scaling:** fewer colours mean more cascades, so the bot needs fewer moves for the same goal. A per-`k` goal
  factor (replacing or extending today's `5 / kBase`) is calibrated with the sim, so 4-colour levels keep the median
  ratio near 100 %. Drop and blocker goals are not scaled.
- **Fail easing:** from the 6th fail `k - 1`, now at least 2 (was 4). Goals keep ignoring fails, as today.

### 7. Overload levels (owner: like a breather; numbers my call)

- About 1 breather in 3 from `SHAPES_FROM` (11) becomes an overload level: 3 colours mostly, 4 sometimes, 2 rarely (about
  1 overload in 5).
- **Goal:** huge but light, for example 120 to 200 tiles of a colour. Or, on a box field or drop board slot, the whole
  field or 8 to 12 drops. The move limit comes from the bot as usual. Difficulty is the breather's (`d - 0.1`), so the
  sim should show them easy.
- **No endless cascades:** with 2 colours a refill can keep matching. The builder must guarantee termination (for
  example a wave cap per move, or the refill breaking matches more often at low `k`) and keep a single move's animation
  short enough to watch, a few seconds at most.
- **First-time card:** `overload` ("Overload: few colours, a huge goal. Let it rip." or similar; copy in `lang/en.json`),
  with its `INTRO` level.
- Score and cred as usual. High scores here are fine.

### 8. New boards

- **Hand-drawn:** 20 to 30 boards in `src/layouts.js` (`HAND_MADE`), with sensible bands, tags and `every`:
  - about 8 to 10 journeys (half with drops);
  - about 5 to 7 sorting boards with 2 or 3 drop kinds;
  - about 8 to 10 tall boards (11 to 13 rows; some plain shapes, some with teleporters).

  Each passes `check()`, including the new drop entry rule, and plays sensibly in the sim (no stuck drops, no endless
  reshuffles). They must not copy any existing game's levels.
- **Generator:** `tools/gen-boards.mjs` / `tools/boardgen.mjs` learn to make journeys (sections joined by teleporters)
  and tall boards up to 13 rows. They append to `src/generated-boards.js` (append-only), then go through the tuner.

### 9. Tuner in parallel (my call)

- `tools/tune-boards.mjs` gains `--shard i/N`: it tunes every Nth name with its own state file, and a merge step writes
  the library once.
- A small driver, or documented commands, runs 8 shards at once.
- `CLAUDE.md` documents it. A full retune then takes about 15 minutes.

### 10. Balance and acceptance

- Full retune of the generated boards and box fields after the rule changes, and again for new generated boards.
- `node tools/sim.mjs 1-300` at the end:
  - median ratio 90 to 110 %;
  - levels outside 70 to 140 % at most about 45;
  - overload levels show margins well above normal;
  - measured shares over levels 1 to 300 near the targets: drop about 1/8, teleporter about 1/5, tall 11 to 13 rows about
    1/4, 4 colours as in section 6, overload about 1 breather in 3.
- `node --test` green. The `INTRO` table updated to what the test computes.
- Browser check of a 9 x 13 board, a journey and an overload level at 375 x 635 (the owner's phone in Safari) and 402 x 706.

## Calls settled after the builder check (my calls)

1. **Overload move limit:** from the bot as usual (`limitFor`, `MIN_LIMIT`), no special branch. Their low difficulty gives
   the generous end of the margin.
2. **No endless cascades, everywhere:** the rule applies to every level, not only overload levels, because fail easing
   can reach 2 colours on any level. After a cap of waves in one move (the builder sets it, about 30), refills pick
   colours that make no match, so the cascade ends. Every tile cleared before that counts toward goals as usual.
3. **Existing drop boards:** first measure how many pass the drop entry rule. Fix by hand only the cheap ones. Losing
   many is acceptable; the drop share then comes from the tag weight and the new boards.
4. **4-colour goal factor:** one number per `k`, global. Per-board differences are absorbed by the retune (the tuner
   samples levels with mixed `k`).
5. **Shares overlap:** a tall journey with drops counts for tall, teleporter and drop. Priority when `pickBoard` chooses:
   overload, then box field, then drop, then teleporter, then the rest. Tune the weights by measuring.
6. **9 x 13 on the owner's phone is verified:** `fit()` at a 291 x 415 play area gives `cs = floor(min(277 / 9.22,
   401 / 13.22)) = 30`. If a later layout change breaks it, the height limit 13 wins and the tiles shrink.
7. **The laptop has 8 cores** (`nproc`), so 8 shards.

## Left to the builder

- Exact formulas and weights to hit the shares; the wave cap or refill rule for 2 colours; whether explicit drop entry
  marks need a token.
- Which existing drop boards to fix by hand and which to drop.
- The new boards' exact drawings, names, bands and `every`.
- How the generator builds journeys.
- Doc updates: `docs/architecture.md`, `CLAUDE.md` (tuner shards, `MAX_H`), `ROADMAP.md`.
