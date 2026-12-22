# Level Variety Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Guided drop levels with more drops, more teleporter journeys, tall boards up to 13 rows, 4-colour normal levels and
overload breathers, plus 20 to 30 new boards and a generator that makes journeys and tall boards.

**Architecture:** The rule changes go in the pure modules: `src/core.js` (cascade cap, drop entries), `src/levels.js`
(colours, overload, drop counts, shares, tall plain boards) and `src/layouts.js` (`MAX_H`, `entries`, check rule). The boards
go in `src/layouts.js` (hand-made) and `src/generated-boards.js` (generator). The tuner gets shards. The balance-changing
rules land and get measured first (Tasks 1 to 6), then the boards (7 to 8), then the full retune and acceptance (9).

**Tech Stack:** vanilla ES modules, `node --test`, `tools/sim.mjs`, `tools/tune-boards.mjs`, `tools/gen-boards.mjs`, `tools/shot.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-21-level-variety-design.md`. Read it, including "Calls settled after the builder check".

## Global Constraints

- Pure modules stay pure (no DOM, no storage). Everything seeded: the same level, fails, salt and deal give the same attempt.
- Visible text only in `lang/en.json`. No em-dashes. Typographic apostrophes (’).
- `src/generated-boards.js` and `src/generated-fields.js` are append-only. Drop a board through the tuner's usual drop, not by editing rows.
- Tuner: always pass `--resume`. Never run two unsharded tuner processes at once.
- `MAX_W = 9`, `MAX_H = 13`.
- Conventional Commits, no attribution lines. `node --test` (not `node --test tests/`) green before every commit.
- Keep `docs/architecture.md` in step with the code. Add `CLAUDE.md` facts (commands, constants) where they change.
- Balance targets (spec section 10): over levels 1 to 300, sim median ratio 90 to 110 %, at most about 45 levels outside 70 to 140 %.
- Share targets over levels 1 to 300: drop about 1/8 (from 21), teleporter about 1/5 (from 16), 11 to 13 rows about 1/4
  (not before 11), 4 colours about 1/3 in chapters 1 and 2 and about 1/5 later (never `d > 0.8`), overload about 1 breather in 3 (from 11).

## Review Focus

1. A 2-colour board (overload or 6th-fail easing) whose refill keeps matching: one move must end, and quickly. Pinned in Task 2.
2. A drop board where some spawners' falls miss every exit: drops appear only at entries; with none for a kind, `check()` rejects it. Pinned in Task 4.
3. A retry (fails 1 to 5) must keep the level's colour count, overload status and board. Only the 6th fail eases colours. Pinned in Task 3.
4. A 9 x 13 board on a 375 x 635 screen must keep 30 px tiles and show the whole board. Browser check in Task 9.
5. A saved run from before the update (`override-run` with an 11-row maximum) still loads; nothing in the save format changes. Checked in Task 9.

---

### Task 1: Tuner shards

**Files:**
- Modify: `tools/tune-boards.mjs`
- Create: `tools/tune-all.sh`
- Modify: `CLAUDE.md` (Commands: tuner)

**Interfaces:**
- Produces:
  - `node tools/tune-boards.mjs [--fields] --resume --shard i/N` tunes the names at positions `p % N === i`. Its state goes in
    `tools/.tune-state-<i>.json`, and it never writes the library.
  - `node tools/tune-boards.mjs [--fields] --merge N` folds the N shard state files into `tools/.tune-state.json` and
    applies them once, the same way a normal run applies.
  - `tools/tune-all.sh [--fields] [N=8]` runs N shards in parallel, waits, then merges.

- [ ] Step 1: Implement `--shard` and `--merge`. A shard never calls `apply()`. `--merge` reads the shard files (missing ones are skipped), writes the merged state, then calls `apply()`.
- [ ] Step 2: Write `tools/tune-all.sh`: start N background shard processes, `wait`, then run the merge. Use the same flags for all of them.
- [ ] Step 3: Verify the shards cover the names: `node tools/tune-boards.mjs --dry --resume --shard 0/8 --names g-639,g-542,g-627,g-292,g-262,g-330,g-357,g-647,g-292` processes only the names whose position is 0 mod 8. Check the printed `[k/K]` lines.
- [ ] Step 4: Time a real sharded field run: `time tools/tune-all.sh --fields`. Expected: about 154 × 9.3 s / 8 ≈ 3 min. The state file and `src/generated-fields.js` update. `node --test` stays green.
- [ ] Step 5: Document in `CLAUDE.md` and commit `feat(tools): tune boards in parallel shards`.

### Task 2: Cascades always end

**Files:**
- Modify: `src/core.js` (`cascade`, `spawnColour` or the gravity spawn)
- Test: `tests/core.test.mjs`

**Interfaces:**
- Produces: `export const WAVE_CAP = 30` in `src/core.js`. After `WAVE_CAP` waves in one resolve, new tiles take colours that make no match where any such colour exists, so the cascade ends. Tiles cleared before that count as usual.

- [ ] Step 1: Write failing tests:
  - `test('a 2-colour board ends every move within WAVE_CAP + a few waves', …)`: build a 9 x 9, `k = 2` board (`mk` helper or `makeAttempt` with `S.k = 2`). Play 50 random legal moves with `nice: false` and seeded RNG. Assert each move's wave count `<= WAVE_CAP + 3` and that the move returns.
  - `test('waves below the cap are unchanged', …)`: on a normal 5-colour seeded attempt, the steps of 20 moves equal a snapshot taken before the change. Record the snapshot in the test from the current code first.
- [ ] Step 2: Run `node --test tests/core.test.mjs`. Expected: the 2-colour test hangs or fails. Guard it with a per-move timeout of 2 s so it fails, not hangs.
- [ ] Step 3: Implement. Count the waves in `cascade`; past `WAVE_CAP`, spawn colours that make no group. Reuse the near-pair and colour logic in `core.js`.
- [ ] Step 4: Run `node --test`. Expected: all pass. Run `node tools/sim.mjs 1-60`: ratios unchanged (normal boards never reach 30 waves).
- [ ] Step 5: Commit `fix: a move's cascade always ends (WAVE_CAP)`.

### Task 3: Colours: 4 in normal levels, overload levels, easing to 2

**Files:**
- Modify: `src/levels.js` (`paramsFor`, goal size in `makeAttempt`, new exports)
- Modify: `src/seen.js` (`CARD_IDS`, `INTRO`, `cardsFor`), `lang/en.json` (`card_overload`, `card_overload_text`)
- Test: `tests/levels.test.mjs`, `tests/seen.test.mjs`

**Interfaces:**
- Produces:
  - `export const overload = level => boolean`: true on about 1 breather in 3 from `SHAPES_FROM`, seeded by level.
  - `paramsFor(level, fails, drop)` gains `over: boolean` and returns `k`:
    - overload: 3, sometimes 4, 2 on about 1 overload in 5;
    - otherwise 6 when `d > .8`, else 4 on about 1/3 of levels in chapters 1 and 2 and about 1/5 later, else 5;
    - from 6 fails `max(2, k - 1)`.
  - `export const KGOAL = { 2: …, 3: …, 4: …, 5: 1, 6: … }`: the tile goal factor per `k`, replacing `5 / kBase`. Calibrated in step 4.
  - Overload tile goal: `OVER_GOAL` factor on top, aiming at 120 to 200 tiles. Overload board slots keep their kind:
    a box field slot tears down the whole field, a drop slot gets 8 to 12 drops through Task 5's `dropPlan`.
  - Card id `'overload'`, shown when `S.over` is true (`makeAttempt` sets `S.over`).

- [ ] Step 1: Write failing tests:
  - `overload is a third of breathers from SHAPES_FROM`: over breathers 11 to 600 the share is 0.25 to 0.42; never on non-breathers; never below 11.
  - `4 colours: about a third of chapter 1 and 2 levels, a fifth later, never above d 0.8`: shares within ±0.08 over levels 1 to 60 and 61 to 600 (non-overload).
  - `colour count ignores fails 1 to 5 and eases from 6 down to 2`: `paramsFor(L, f).k` is equal for f 0 to 5, and `paramsFor(L, 6).k === max(2, k - 1)`.
  - `overload card`: `cardsFor({...S, over: true}, {}, [])` includes `'overload'`. Update `INTRO` from the test's computed table.
- [ ] Step 2: Run `node --test tests/levels.test.mjs tests/seen.test.mjs`. Expected: FAIL.
- [ ] Step 3: Implement, with the copy `card_overload`: "Overload" and `card_overload_text`: "Few colours, a huge goal. Let it rip."
- [ ] Step 4: Calibrate `KGOAL` and `OVER_GOAL` with `node tools/sim.mjs 1-300`:
  - the median ratio of 4-colour levels is within 10 points of the 5-colour median;
  - overload tile goals land at 120 to 200;
  - overload margins are above the median margin.

  Write the numbers into the commit message.
- [ ] Step 5: `node --test` green. Commit `feat: 4-colour levels and overload breathers`.

### Task 4: Drop entries

**Files:**
- Modify: `src/layouts.js` (`parse` sets `L.entry`, new `entries`, `check` rule)
- Modify: `src/core.js` (`dropDue`), `src/levels.js` (`makeAttempt` sets `S.entry`)
- Test: `tests/drops.test.mjs`, `tests/layouts.test.mjs`

**Interfaces:**
- Produces:
  - `export function entries(L): number[]` in `src/layouts.js`. It returns the spawner cells (marked or implicit, per `isSpawner`) whose straight fall path ends at an exit. The path follows `above` downward: from a cell to the cell below whose `above` is it, through teleporters, with no swaps and no diagonals. It stops at a dead cell or the board edge.
  - `parse` sets `L.entry = entries(L)` when the board has exits. `makeAttempt` copies it to `S.entry`.
  - `dropDue(S, i)` returns -1 unless `S.entry?.includes(i)`. A board without `S.entry` (no exits) never drops anyway.
  - `check()` adds `no drop entry for kind <d>` when a drop board's kinds (from `S0..S2` and `D0..D2`, or any) have no entry that allows them.

- [ ] Step 1: Write failing tests:
  - `entries on a funnel`: a 7 x 7 board with only the middle bottom cell an exit, top row all spawners → `entries` returns only the middle column's top cell.
  - `entries through a teleporter`: a spawner whose column ends in an ingress whose egress column ends on an exit is an entry.
  - `drops only at entries`: on the funnel board with `S.drops`, 200 seeded refills never place a drop outside the entry.
  - `check rejects a drop board without an entry`: exits only under a hole column that no spawner feeds → `check` lists `no drop entry`.
- [ ] Step 2: Run them. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Measure the existing boards: write `tools/drop-audit.mjs` (kept), which lists every drop template that fails the new rule. For each failing hand-made board:
  - fix the cheap ones by drawing (add or move an exit, add a teleporter);
  - otherwise remove its `drop` tag and exits if the board works as a normal board, else delete it from `HAND_MADE` (hand-made boards are not append-only).

  Failing generated boards go into a `DROPPED` list the picker skips (the same way the tuner drops boards), or get dropped by the tuner. Choose whichever the code already supports, and say which in the report.
- [ ] Step 5: `node --test` green, including `layouts.test.mjs`'s check over all templates. Run `node tools/sim.mjs 21-300`: no drop level has an unreachable goal. Commit `feat: drops enter only where their fall reaches an exit`.

### Task 5: More drops, several at once, more drop levels

**Files:**
- Modify: `src/levels.js` (`makeAttempt` drop goals; `templateBoard` drop share), `src/core.js` (`dropDue` max on board)
- Test: `tests/drops.test.mjs`, `tests/levels.test.mjs`

**Interfaces:**
- Produces:
  - `export function dropPlan(d, effort, kinds, over = false): { need: number, max: number, every: number }` in `src/levels.js`:
    - `need` is per kind, so the total is 3 to 8 (8 to 12 when `over`), at least 2 per kind with 2 or more kinds;
    - `max` is 2, or 3 from `d >= .5`;
    - `every` is 2.
  - `S.drops = { every: max(tpl.every, plan.every), wait, max }`.
  - `dropDue` releases while the drops on the board are fewer than `S.drops.max` and `wait >= every`. `tpl.every === 0` keeps its meaning (the next drop only when none is on the board) unless `max > 1`, in which case it reads as "when fewer than `max` are on the board".

- [ ] Step 1: Write failing tests:
  - `dropPlan totals`: totals are 3 to 8 over `d` from 0 to 1 and effort from 0.5 to 1.5, and 8 to 12 when `over`.
  - `several drops at once`: on a drop board with `max 3`, after enough moves 3 drops are on the board at once.
  - `drop share`: drop levels are 0.10 to 0.16 of levels 21 to 300.
- [ ] Step 2: Run. Expected: FAIL.
- [ ] Step 3: Implement. For the share, prefer drop-tagged templates on some template slots, with a seeded draw by level. Priority (spec): overload, then field, then drop, then teleporter.
- [ ] Step 4: `node --test`; `node tools/sim.mjs 21-300`: drop levels keep the median ratio within 90 to 110 %. Commit `feat: more drops per level, several at once, more drop levels`.

### Task 6: Tall boards up to 13 rows

**Files:**
- Modify: `src/layouts.js` (`MAX_H = 13`), `src/levels.js` (`paramsFor` plain shapes)
- Test: `tests/layouts.test.mjs`, `tests/levels.test.mjs`

**Interfaces:**
- Produces: `MAX_H = 13`. Plain boards gain a tall shape of 11 to 13 rows at 7 to 9 wide from level 11. The tall share target is reached together with the templates from Tasks 7 and 8; this task covers the plain-board part.

- [ ] Step 1: Write failing tests:
  - `check accepts 9 x 13 and rejects 9 x 14` (extend the existing `[[5, 11], [9, 11]]` case).
  - `plain tall boards`: among plain boards of levels 11 to 600, 11 to 13 rows occur on 0.15 to 0.35, never before 11, and every size passes `paramsFor`'s clamp.
- [ ] Step 2: Run. Expected: FAIL.
- [ ] Step 3: Implement. Keep the existing hash streams, so other levels keep their draws where possible.
- [ ] Step 4: `node --test`; `node tools/sim.mjs 11-300`: tall plain levels within the ratio band. Commit `feat: boards up to 13 rows`.

### Task 7: Hand-drawn boards

**Files:**
- Modify: `src/layouts.js` (`HAND_MADE`)
- Test: `tests/layouts.test.mjs` (it already checks all templates)

**Interfaces:**
- Consumes: token format in the `src/layouts.js` header comment; `entries` and the check rule (Task 4); `MAX_H` 13 (Task 6).
- Produces: 20 to 30 new hand-made templates. Tags: `teleport` and `journey` for journeys (`journey` is a new tag with no
  special rule, used for measuring); `drop` where it has exits; `tall` for 11 to 13 rows. Each has bands, `effort`
  (start at 1, tuned in Task 9 or by sim), and `every` on drop boards.
  - About 8 to 10 journeys: 2 to 4 sections joined only by teleporters, with holes or walls between them. Half have drops
    (entry in the first section, exits in the last).
  - About 5 to 7 sorting boards: 2 or 3 drop kinds, each kind's `S0..S2` entry in its own section, so it falls to "its" exits.
  - About 8 to 10 tall boards (11 to 13 rows), some plain shapes and some with teleporters.

  Original designs only: no copies of other games' levels.

- [ ] Step 1: Draw the boards.
- [ ] Step 2: `node --test` (the template check covers them). Fix until green.
- [ ] Step 3: For each new board, `node tools/sim.mjs` on the levels it lands on (find them with a small script over `makeAttempt(L).board`), or force it with `forceBoard` in a scratch script over 3 levels in its band. Assert: no drop goal unreachable, reshuffles below 2 per game, ratio within 70 to 140 %. Adjust `effort` and bands.
- [ ] Step 4: Measure the shares over levels 1 to 300 (scratch script): teleporter about 1/5, tall about 1/4. Adjust the teleporter and tall preference weights in `templateBoard` if they are off by more than 0.05, keeping Task 5's priority.
- [ ] Step 5: Commit `feat: journey, sorting and tall boards`.

### Task 8: Generator: journeys and tall boards

**Files:**
- Modify: `tools/boardgen.mjs`, `tools/gen-boards.mjs`
- Test: `tests/boardgen.test.mjs`
- Output: `src/generated-boards.js` (append)

**Interfaces:**
- Produces: a `journey` kind in the generator. It makes 2 to 4 sections joined only by teleporters, with or without drops,
  using drop entries, and passes `check()`. Template sizes include the new hand-made tall sizes, up to 13 rows. New boards
  are appended with tags `gen`, `teleport`, `journey` (`drop` when they have exits) and `tall` when 11 rows or more.

- [ ] Step 1: Write failing tests in `tests/boardgen.test.mjs`:
  - `journey boards pass check and have 2 to 4 sections joined only by teleporters`: count connected live regions ignoring teleporters, then join them through teleporters into one.
  - `tall generated boards reach 13 rows`.
- [ ] Step 2: Run. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Generate: `node tools/gen-boards.mjs --seed <new> --stop-after <N>` to append about 80 to 150 boards, with journeys and tall boards well represented. `node --test` green.
- [ ] Step 5: Tune the new names with `tools/tune-all.sh` (shards over the new names only: use `--names` with `--shard`). Commit `feat(tools): generator makes journeys and tall boards`, with the tuned library.

### Task 9: Retune, acceptance, docs

**Files:**
- Modify: `src/generated-boards.js`, `src/generated-fields.js` (tuner output), `src/seen.js` (`INTRO`), `docs/architecture.md`, `CLAUDE.md`, `ROADMAP.md`

- [ ] Step 1: Full retune. Clear the state entries for all generated names and fields (back up `tools/.tune-state.json` first), then run `tools/tune-all.sh` and `tools/tune-all.sh --fields`. Record the times.
- [ ] Step 2: `node tools/sim.mjs 1-300 > <scratch>/sim.txt` and a share script. Acceptance, per the Global Constraints:
  - the median ratio and the out-of-band count;
  - every share target;
  - overload margins above the median.

  If one misses, adjust the weights or factors and re-run. Record the final numbers in the report.
- [ ] Step 3: Update `INTRO` from `tests/seen.test.mjs`'s computed table. `node --test` green.
- [ ] Step 4: Browser checks with `python3 tools/serve.py` and `tools/shot.mjs`, music off (`localStorage['override-music']='0'`):
  - a 9 x 13 level at 375 x 635 and 402 x 706: tiles 30 px or more on 375 wide, the whole board visible;
  - a journey level;
  - an overload level after `--moves 3`;
  - a saved `override-run` from master loads (copy a run from the old build into localStorage, reload: no errors).

  Look at the screenshots. Stop the server.
- [ ] Step 5: Docs:
  - `docs/architecture.md`: drop entries, `dropPlan`, `WAVE_CAP`, colours, overload, `MAX_H`, tuner shards, generator journeys;
  - `CLAUDE.md`: `MAX_H` mentions, tuner shards, `tools/drop-audit.mjs`;
  - `ROADMAP.md`: a Done entry, belts under Later.

  Commit `chore: retune and docs for level variety`.
