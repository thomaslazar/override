# Economy, tools and rocket targeting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Weighted goal-aware rocket targeting (issue #6), free drop swaps, line cut instead of shuffle, prices ×5,
continue after a loss, and no selection outline.

**Architecture:** Rules change in the pure core (`src/core.js`: `rocketTargets`, `swapLegal`, `validMoves`, `tool`,
`validSave`), the economy in `src/deck.js`, the log in `src/plays.js`, the UI wiring in `src/ui.js`. The bot plays
through the core, so move limits follow.

**Tech Stack:** vanilla ES modules, `node --test`, `tools/sim.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-12-economy-and-tools-design.md`

## Global Constraints

- Pure modules stay pure: no DOM, no storage, no `Math.random` in `src/` (seeded `rngFor` only).
- Visible text only in `lang/en.json`; no em-dashes; typographic apostrophes (’).
- No attribution lines in commits. Conventional Commits.
- `node --test` green after every task. Do not run the full sim inside a task (Task 6 does).
- Rocket group weights (spec table): goal box 4, goal cage 4, open tile goal colour 4 (one group per goal), cell under
  a drop while a drop goal is open 4, non-goal box or cage 1, plain tile 0.25.
- Prices: worm 200, bomb 250, rocket 200, zero 500, moves 300, hammer 300, swap 400, cut 400. Payout unchanged.
- Continue: +5 moves, price 300 doubling per continue within an attempt (300, 600, 1200 ...).

## Review Focus

- A tile goal completed by the match or an earlier rocket in the same wave must not attract later rockets.
- A board whose only "moves" are free drop swaps must still reshuffle (no stuck board).
- A drop swapped onto its exit without a match must leave (gravity runs).
- Old saves and decks: a save without `cont` loads; a deck with `shuffle` stock loads (the id is dropped).
- Line cut over a row with a drop, a cage and an encrypted cell: drop untouched, cage freed, box cracked once.

---

### Task 1: Rocket targeting by weighted groups (issue #6)

**Files:** Modify `src/core.js` (`rocketTargets`, ~line 219). Test: `tests/rockets.test.mjs`.

**Interfaces:** `rocketTargets(S, from, count, exclude, taken = () => 0)` keeps its signature and return (array of
cell indices, at most `count`, distinct, none in `exclude` unless an encrypted cell with layers left after `taken`).

- [ ] Step 1: tests in `tests/rockets.test.mjs` (build states with the helpers already used in that file):
  - `rockets skip non-goal boxes most of the time when only a tile goal is open`: a board with several boxes, a
    `tiles` goal open, no `crack` goal; over many seeds (vary `S.spawns`), targets on goal-colour tiles outnumber
    targets on boxes by at least 2 to 1, and boxes are hit at least once.
  - `a box goal and a tile goal both attract rockets`: both groups get hits over many seeds.
  - `a tile goal completed in this wave stops attracting rockets`: `need - got = 2` and the `exclude` set already
    holds 2 tiles of that colour; no target has that colour while other groups exist.
  - `rockets never target drops and never repeat a cell` (keep or extend the existing check).
- [ ] Step 2: run `node --test tests/rockets.test.mjs`, expect the new tests to fail.
- [ ] Step 3: implement. Build candidate groups (weights from Global Constraints) from live cells (same skip rules as
  today: `from`, dead, drops, empty non-encrypted, encrypted with `S.enc[i] <= taken(i)`, non-encrypted in
  `exclude`). Pending per tile goal: tiles in `exclude` that are not locked, not zero-days, not drops, with
  `t === g.t`; the goal is open while `g.need - g.got - pending > 0`, and each pick of a goal-colour tile adds 1 to
  its pending. Crack goal open: `g.got < g.need`; firewall likewise; drop goal likewise. For each of `count` picks:
  drop empty groups, draw a group by weight, then a cell inside, both from `rngFor(S.seed, 19, S.spawns, from,
  out.length)` (one rng per pick: first draw the group, second the cell); remove the cell from every group. Keep the
  weights in one `const ROCKET_W = {...}` next to the function.
- [ ] Step 4: `node --test` all green (update any existing rockets test whose exact targets change only if it pinned
  the old fixed order; keep its intent).
- [ ] Step 5: commit `fix: rockets prefer open goals by weight, each on its own (#6)`.

### Task 2: Drop items swap freely

**Files:** Modify `src/core.js` (`swapLegal`, `validMoves`, `hasMove`, `resolve`), `src/bot.js` (call
`validMoves(S, true)`), `src/ui.js` hint stays `validMoves(S)`. Test: `tests/drops.test.mjs`.

**Interfaces:** `swapLegal(S, a, b, free = true)`, `validMoves(S, free = false)`, `hasMove(S)` uses `free = false`.

- [ ] Step 1: tests in `tests/drops.test.mjs`:
  - `a drop swaps with a plain neighbour without a match and spends a move` (`move` returns ok, moves −1, the drop
    is at the new cell after settling or has left).
  - `a drop swapped onto its exit without a match leaves` (drop goal `got` +1).
  - `a drop with a zero-day or with another drop stays illegal`.
  - `hasMove ignores free drop swaps` (board with a drop and no matching swap: `hasMove` false, `validMoves(S)` has no
    drop swap, `validMoves(S, true)` has one).
- [ ] Step 2: run, expect fail.
- [ ] Step 3: implement. `swapLegal`: when one side is a drop and the other a plain tile (no special), return
  `free ? true : <today's match check>`. `resolve`: the drop-and-plain branch runs `gravity(S, steps)` before
  `cascade` when no group is found. `validMoves(S, free)` passes `free` to `swapLegal`; `hasMove` keeps the strict
  rule. Bot: `validMoves(S, true)`.
- [ ] Step 4: `node --test` green.
- [ ] Step 5: commit `feat: drop items swap with any plain neighbour for a move`.

### Task 3: Line cut tool, prices ×5, continue price (core and deck)

**Files:** Modify `src/core.js` (`tool`, `validSave`), `src/deck.js` (`ITEMS`, `STARTER`, `LOOT`, new
`continuePrice`), `lang/en.json` (`itemCut`, `aboutCut`; remove `itemShuffle`, `aboutShuffle` only if nothing else uses
them). Tests: `tests/core.test.mjs` or `tests/layout-core.test.mjs` for the tool, `tests/deck.test.mjs`.

**Interfaces:** `tool(S, 'cut', a, dir)` with `dir` `'h'` or `'v'`; `continuePrice(n)` = `300 * 2 ** n` (n = continues
already bought this attempt); `ITEMS` has `cut` (kind `tool`, price 400) and no `shuffle`. `validSave` accepts an
optional `cont` (integer 0 to 99).

- [ ] Step 1: tests:
  - `line cut clears a row: tiles cleared, a box cracked once, a cage freed, a drop untouched, no move spent`, and
    the same for a column with `'v'`; an invalid cell or dir returns `{ ok: false }`.
  - `prices are five times the old ones; cut replaces shuffle` (exact prices from Global Constraints).
  - `deckFrom drops stocked shuffles`, `continuePrice doubles: 300, 600, 1200`.
  - `validSave accepts cont, rejects a bad one`.
- [ ] Step 2: run, expect fail.
- [ ] Step 3: implement. `cut`: cells of the row or column of `a` that are live and not drops; locked tiles among them
  are unlocked like the hammer does (`fired`/lock-id set as in the `hammer` branch); one `wave`, then `gravity` and
  `cascade` as the hammer. `shuffle` branch removed from `tool` (`reshuffle` itself stays: the dead-board rule uses it).
  `STARTER`: `cut: 1` instead of `shuffle: 1`; `LOOT`: `cut: 1` instead of `shuffle: 3`, and `lootFor`'s fallback
  returns `'cut'`.
- [ ] Step 4: `node --test` green.
- [ ] Step 5: commit `feat: line cut replaces shuffle; prices five times; continue price`.

### Task 4: UI: line cut, no selection outline

**Files:** Modify `src/ui.js` (tool bar `TOOLS`, arming, pointer handlers, drawing, `itemName`/`itemText`/icon),
`lang/en.json` (`toolCutH`, `toolCutV` toasts). No unit test (UI); browser check.

**Interfaces:** consumes `tool(S, 'cut', a, dir)` from Task 3.

- [ ] Step 1: `TOOLS = ['hammer', 'swap', 'cut']`. Tapping `cut` cycles: off → `'h'` → `'v'` → off (state
  `cutDir`); toast `toolCutH`/`toolCutV`. The icon shows a horizontal line, rotated 90° when vertical.
- [ ] Step 2: while armed `cut` and a press is down, draw a faint highlight over the pressed cell's row or column;
  on release call `play(p, cutDir, 'cut')`; a drag does not swap while `cut` is armed (as the hammer).
- [ ] Step 3: remove the selected-tile outline (the `if (sel >= 0) { ... strokeRect ... }` line in the draw loop).
  Keep `sel` logic.
- [ ] Step 4: browser check: `python3 tools/serve.py`, `node tools/shot.mjs http://localhost:8081/?level=12 <out>`
  with an `--eval` that arms cut, and look at the screenshot; music off (`override-music` = `0`).
- [ ] Step 5: `node --test` green; commit `feat: line cut in the tool bar; no selection outline`.

### Task 5: Continue after a loss

**Files:** Modify `src/ui.js` (`lose`), `src/plays.js` (new `logContinue`), `tools/plays.mjs` (ignore or count
`cont`), `lang/en.json` (`continueMoves`, e.g. "+5 moves"). Test: `tests/plays.test.mjs`.

**Interfaces:** consumes `continuePrice(n)` from Task 3. `logContinue(log, level)`: on the last attempt, if it is
`lost` and for `level`, set `end` back to `null`, `left` to `null`, and `cont` to `(cont ?? 0) + 1`.

- [ ] Step 1: test `logContinue reopens the lost attempt and counts`.
- [ ] Step 2: run, expect fail; implement `logContinue`.
- [ ] Step 3: `lose()`: second button "+5 moves" with the price (`cred(...)` helper as in the shop), disabled when
  `deck.cred < continuePrice(S.cont ?? 0)`. On tap: pay, `S.cont = (S.cont ?? 0) + 1`, `S.moves += 5`,
  `S.limit += 5`, `save()`, `saveDeck()`, `logContinue` + `savePlays()`, close the sheet, `hud()`, `toolBar()`.
- [ ] Step 4: browser check of the loss sheet (force a loss with `--eval` setting moves to 0 in the save, reload).
- [ ] Step 5: `node --test` green; commit `feat: continue after a loss for cred`.

### Task 6: Balance check and docs

**Files:** `docs/architecture.md`, `ROADMAP.md`, `CLAUDE.md` (only if a listed fact changed).

- [ ] Step 1: `node tools/sim.mjs 1-300`; compare with the baseline (median ratio, outside 70 to 140 %, max ms).
  Report the numbers; no retune unless the median moves outside 90 to 110 %.
- [ ] Step 2: update docs: rocket targeting, free drop swaps, tools (`cut`), prices, continue, log `cont`.
- [ ] Step 3: commit `docs: economy, tools and rocket targeting`.
