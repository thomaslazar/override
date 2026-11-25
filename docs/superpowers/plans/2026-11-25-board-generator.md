# Board Generator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Far more distinct, fair, tuned board layouts: an offline generator and tuner fill a large library of
generated boards (interior-block boards for plain slots, shaped boards with some teleporters and drops for template
slots), the research's 30 hand-made candidates join, and level picking spreads repeats over hundreds of levels.

**Architecture:**
- **Pure generator logic** in `tools/boardgen.mjs`:
  - rules: fill rule, run of 3, metrics;
  - motifs;
  - composition;
  - teleporter and drop decoration.
- **A CLI**, `tools/gen-boards.mjs`, writes `src/generated-boards.js`. It is append-only and seeded.
- **`tools/tune-boards.mjs`** sets each board's `effort` with the bot through a `forceBoard` hook in
  `src/levels.js`.
- **`src/layouts.js`** merges the generated boards into `TEMPLATES`.
- **`pickBoard` is rewritten** for interior plain slots, the hand-made share and long recency windows.

**Tech Stack:** vanilla ES modules, Node `node --test`, no dependencies.

**Spec:** `docs/superpowers/specs/2026-11-25-board-generator-design.md`. Research (motifs M1 to M23, rules R1 to R3,
composition rules 1 to 12, teleporter and drop rules, 30 candidates): `docs/research/2026-11-25-board-generator-research.md`.

## Global Constraints

- **Code:**
  - vanilla ES modules, no dependencies, deterministic and seeded (`rngFor`/`mulberry32` from `src/core.js`);
  - the board model, `parse`, `check`, gravity and the `T(name, dMin, dMax, tags, mirror, effort, ...rows)`
    format stay unchanged;
  - generated boards are templates like any other.
- **`src/generated-boards.js`:**
  - under about 250 KB; on a conflict, size wins over count;
  - in `SHELL` in `sw.js`, with `CACHE` renamed to `override-9`. The workflow already copies `src/`.
- **Names:**
  - generated boards are named `g-<number>`;
  - names are stable and append-only: a rerun keeps every board already in the file and only adds new ones.
- **Tags:**
  - every generated board carries the tag `gen`;
  - interior boards also carry `interior`;
  - generated teleporter and drop boards also carry `teleport` or `drop`, so the existing gates apply.
- **Every generated board satisfies:**
  - `check` unmirrored and mirrored;
  - the fill rule;
  - every live cell in a run of 3 live cells, in a row or a column;
  - at most 2 motif kinds and 4 motif instances;
  - dead share 4 to 20 % for interior boards;
  - Hamming distance to every existing template and every accepted board, both mirrors, above the tool's
    threshold.
- **Style mix:** about a quarter mirrored, half balanced asymmetric, a quarter one-sided. Teleporter and drop
  boards are each 10 to 15 % of the generated set (spec).
- **Tuning:**
  - `effort = effort x 90 / average ratio`, up to 3 rounds, over up to 7 levels in the band;
  - drop a board whose ratio is outside 70 to 130 %, whose prepare takes over 3000 ms, or that reshuffles in
    2 of 3 bot games.
- **Picking:**
  - plain slots from `SHAPES_FROM` (11) on: half take an interior board of exactly `paramsFor(level).w x h`
    when one fits its band, else a plain board;
  - template slots: a hand-made board with probability 1/3, generated otherwise, the other pool when one is
    empty; forced picks use both;
  - no repeat within 50 picks of the same slot kind, no signature repeat within 10, where the pool allows;
  - the thin-pool rule stays;
  - `mirror` flips on reuse.
- **Repo rules:**
  - no em-dashes in docs or copy;
  - Conventional Commits, no attribution lines of any kind;
  - keep `docs/architecture.md` in step;
  - rerun `node --test` and `node tools/sim.mjs` after rule or balance changes;
  - browser checks start with `localStorage.setItem('override-music', '0')` in an init script.

## Review Focus

1. A save or pick cache naming a board that no longer exists. Expect `boardFor` to return a plain board, no
   throw. (Task 1)
2. A plain slot whose level size has no interior board in band. Expect the plain board, never a board of
   another size. (Task 6)
3. Levels below 11 never get interior or generated boards. (Task 6)
4. A generator rerun with a larger count. Expect every existing `g-` board byte-identical and in the same
   order. (Task 4)
5. Prepare time and fallbacks with a pool of hundreds more boards. Expect the sim median ratio near 95 %, no
   fallbacks, and prepare at most about 3 s. (Task 7)

---

### Task 1: Generated-boards file, merge, forceBoard hook, unknown-name guard

**Files:**
- Create: `src/generated-boards.js`
- Modify: `src/layouts.js`, `src/levels.js`, `sw.js`, `tests/shell.test.mjs`
- Test: `tests/layouts.test.mjs`, `tests/levels.test.mjs`

**Interfaces:**
- Produces:
  - `export const GENERATED = []` in `src/generated-boards.js`. Each entry is
    `[name, dMin, dMax, tags (space-separated string), mirror (0|1), effort, rows ('|'-joined row strings), every (number or 0), sig (string)]`.
  - `TEMPLATES` in `src/layouts.js` = hand-made templates, then `GENERATED` mapped to
    `{ name, dMin, dMax, tags: tags.split(' '), mirror: !!mirror, effort, rows: rows.split('|'), sig, ...(every ? { every } : {}) }`.
  - `export const HAND = <count of hand-made templates>` in `src/layouts.js`.
  - `export function forceBoard(b)` in `src/levels.js`: `b` is `{ kind: 'template', name, mirror }` or `null`.
    While it is set, `boardFor` returns it and leaves `picks` alone.
- `boardFor` returns `{ kind: 'square', pattern: 'pairs' }` for a template name not in `TEMPLATES`.

- [ ] **Step 1: Write failing tests**
  - `tests/levels.test.mjs`, test `forceBoard pins a board and unpins`:
    `forceBoard({ kind: 'template', name: 'heart', mirror: false }); assert.equal(boardFor(30).name, 'heart'); forceBoard(null); assert.notEqual(boardFor(30), undefined)`.
  - Test `unknown template name falls back to a plain board`. Through `makeAttempt` with `forceBoard({ kind: 'template', name: 'g-nope', mirror: false })`:
    `makeAttempt(30)` does not throw, and its board is plain.
  - `tests/shell.test.mjs`:
    - `src/generated-boards.js` is in `SHELL`;
    - the cache-name test expects `override-9`.
- [ ] **Step 2: Run `node --test`.** Expected: the new tests fail.
- [ ] **Step 3: Implement.**
  - Create the file with an empty `GENERATED`.
  - Merge it in `layouts.js`.
  - Add `forceBoard` and the guard in `levels.js`: where the template is looked up, a missing name yields the
    plain board.
  - Add the file to `SHELL` and rename `CACHE` to `override-9`. Update `CLAUDE.md`'s cache-name line.
- [ ] **Step 4: Run `node --test`.** Expected: all pass.
- [ ] **Step 5: Commit:** `feat: generated-boards file merged into templates, forceBoard hook, unknown names fall back`.

### Task 2: Generator rules and metrics (`tools/boardgen.mjs`, part 1)

**Files:** Create `tools/boardgen.mjs`. Test `tests/boardgen.test.mjs`.

**Interfaces:**
- **Board shape:** a grid is an array of `h` arrays of `w` tokens. Tokens are `'.'`, `'o'`, `'#B'`, and the
  `parse` tokens (`S`, `iA`/`eA`, `X`, drop spawners).
- `toRows(grid) -> string[]`: the rows as `parse` reads them.
- `fills(grid) -> boolean`: the research's one-pass fill rule, for boards without `S`.

  > A live cell fills when it is the top of its column, or the cell it pulls from (straight up, through
  > gaps) fills, or that cell is a block and a live cell that fills sits diagonally above it.

  Holes on boards with `S` act as blocks.
- `runsOf3(grid) -> boolean`: every live cell lies in a horizontal or vertical run of at least 3 live cells.
- `deadShare(grid) -> number`: dead cells (`o`, `#B`) over `w*h`.
- `symmetry(grid) -> number`: the share of cells equal to their left-right mirror cell.
- `distance(a, b) -> number`: Hamming distance over the dead mask, min over `b` and `b` mirrored; `Infinity`
  for different sizes.
- `deadMask(t) -> string`, for a template (`parse(t)`).

- [ ] **Step 1: Write failing tests**
  - `fills rejects the research's counter-examples`: R1 (3-wide flat underside), R2 (2-wide at a side wall),
    R3 (upright triangle). Each is stamped on an open 9 x 9; `fills` is false.
  - `fills accepts the inverse triangle and gaps of any shape`.
  - `fills agrees with check on 500 random boards`: seeded random boards with up to 15 % blocks and 15 % holes,
    no `S`. For each, `fills(g) === !check(parse({ rows: toRows(g) })).some(e => /never/.test(e))`. The builder
    adjusts the regex to `check`'s actual message for unreachable cells.
  - `runsOf3`: false for a live cell boxed in to a 2-run both ways, true for an open board.
  - `symmetry` of a mirrored board is 1; `distance(x, mirror(x))` is 0.
- [ ] **Step 2: Run `node --test tests/boardgen.test.mjs`.** Expected: FAIL.
- [ ] **Step 3: Implement the functions above.**
- [ ] **Step 4: Run the test.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: board generator rules: fill rule, runs of three, symmetry, distance`.

### Task 3: Motifs, composition, teleporters and drops (`tools/boardgen.mjs`, part 2)

**Files:** Modify `tools/boardgen.mjs`. Test `tests/boardgen.test.mjs`.

**Interfaces:**
- Consumes: Task 2's functions.
- Produces: `generate(rnd, { w, h, kind }) -> { grid, sig, tags, mirror, every } | null`.
  - `kind` is one of `'interior'`, `'shape'`, `'teleport'`, `'drop'`.
  - The result already passes `check` both ways, `fills` (non-`S` boards), `runsOf3` and the limits.
  - It returns `null` after a bounded number of failed tries.
- **`MOTIFS`:** the research's M1 to M23, transcribed as small token grids with name and kind (`block` or
  `gap`).
- **`sig`:** `'<kind>:<motif names sorted>:<anchor quadrant>:<style>'`, where style is `mirror`, `balanced` or
  `onesided`.
- **`mirror`:** true when the board is not left-right symmetric, so picking may flip it.

- [ ] **Step 1: Write failing tests**
  - `generate is deterministic`: the same seed and options give equal output.
  - `interior boards keep the full rectangle`: no dead cell on the border, dead share 4 to 20 %, tags
    include `interior` and `gen`.
  - `every output is fair and clean`: over 200 seeded calls per kind, each non-null result passes:
    - `check` both ways;
    - `runsOf3`;
    - motif instances at most 4, kinds at most 2;
    - `fills` when it has no `S`.
  - `style mix`: over 400 calls, the share of results with symmetry 1 is between 15 and 35 %.
  - `teleport and drop boards`:
    - teleport results have pairs and every live top-row cell is `S` or an egress;
    - drop results have at least one `X`, a drop point at every local minimum of the floor profile, and a
      numeric `every` (3 on open boards, 0 on single-file runs).
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement composition by research section 3, and teleporters and drops by section 4.**
  - Choose a style.
  - Stamp the dominant motif on a third or an edge.
  - Add a counterweight on the diagonal, or 2 to 4 repeats with one changing parameter.
  - Shaped boards also cut the outline with edge or corner motifs.
  - For teleport and drop kinds, follow section 4: an ingress on the last live cell of its column; an egress
    under a roof; pairs ordered and parallel; drop points at the floor minima; gaps preferred on drop boards.
  - Reject and retry until all checks pass.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: board generator motifs, composition, teleporters and drops`.

### Task 4: CLI `tools/gen-boards.mjs`: bins, saturation stop, append-only write

**Files:** Create `tools/gen-boards.mjs`. Test `tests/boardgen.test.mjs`.

**Interfaces:**
- Consumes: `generate`, `distance`, `deadMask`, `TEMPLATES`, `GENERATED`.
- Produces:
  - `export function extend(existing, { seed, sizes, budgetBytes, minDistance, stopAfter }) -> entries[]`:
    `existing` plus new entries in the `GENERATED` tuple format.
  - CLI: `node tools/gen-boards.mjs [--seed N] [--stop-after N]` rewrites `src/generated-boards.js` and prints
    counts per bin.
- **Provisional band and effort for new entries:**
  - interior boards: `dMin 0, dMax 1`, effort 1;
  - shape: `0.1 to 0.9`, effort 0.9;
  - teleport and drop: `0.4 to 1`, effort 0.8.

  Tuning replaces them.
- **Sizes:**
  - interior boards come in every size `paramsFor` makes for levels 11 to 400: 5x9, 6x8, 6x10, 7x7, 7x9,
    7x11, 8x8, 8x10, 9x5, 9x6, 9x7, 9x9. Each size gets its share in proportion to how often it occurs, and
    at least 10 per size;
  - shape, teleport and drop boards come in the hand-made library's sizes.
- **Mix:** about 60 % interior, 40 % others. `every` is written only for drop boards.

- [ ] **Step 1: Write failing tests**
  - `extend keeps existing entries`: `extend(prev, ...)` starts with `prev` unchanged and in order, and new
    names continue the numbering.
  - `extend output is distinct`: every pair of entries, and every entry against every hand-made template of
    the same size, has a distance of at least `minDistance`.
  - `extend stops`: with `stopAfter: 50` and a tiny size set, it ends and returns a finite list.
  - `budget`: `JSON.stringify(result).length` stays at most `budgetBytes`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Keep a few boards per bin (bins from `sig` plus size class).
  - Stop after `stopAfter` consecutive tries without an accepted board, or at the budget.
  - The CLI writes the file with a header comment saying it is generated, and how to regenerate it.
  - The defaults are the builder's call (`minDistance`, `stopAfter`); the report prints them.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Generate.** Run `node tools/gen-boards.mjs`, then `node --test`. Expected:
  - all tests pass, including `tests/layouts.test.mjs` over every generated board;
  - the drop-count cap in that test is raised, as the spec says.

  Report the counts per bin and the file size.
- [ ] **Step 6: Commit:** `feat: board generator CLI and first generated library`.

### Task 5: Tuning tool `tools/tune-boards.mjs`

**Files:** Create `tools/tune-boards.mjs`.

**Interfaces:**
- Consumes: `forceBoard`, `prepare` (`src/bot.js`), `difficulty`, `paramsFor`, `SHAPES_FROM`, and the
  `GENERATED`/`TEMPLATES` entries.
- **CLI:** `node tools/tune-boards.mjs [--names a,b] [--hand] [--resume]`.
  - It tunes `GENERATED` entries, or the named templates, or the research candidates staged in a
    candidates file with `--hand`.
  - It writes `effort`, `dMin` and `dMax` back to `src/generated-boards.js` and removes dropped entries.
  - Progress and results go to `tools/.tune-state.json`, which is gitignored, so `--resume` continues.
- **Ratio:** a level's ratio is `S.need / (8 + 14 * difficulty(level))` from `prepare(level)`, as in
  `tools/sim.mjs`.
- **Levels for a board:** up to 7 levels from 11 to 400 whose difficulty lies in `[dMin, dMax]`. For
  `interior` boards, only levels whose `paramsFor` size equals the board's size.
- **Reshuffle check:** replay 3 bot games as `tools/sim.mjs`'s `cascades` does, and count `shuffle` steps.
- **Rounds:** up to 3 of `effort = effort * 90 / meanRatio`.
- **Drop rule:** final mean ratio outside 70 to 130 %, any prepare over 3000 ms, or reshuffles in 2 of 3
  games.
- **Band:** narrow `dMin`/`dMax` to the span of the levels whose own ratio was within 60 to 140 %. Drop the
  board if none were.
- **Names:** a dropped board's name is never reused (the numbering in Task 4 continues from the highest number
  ever issued, stored in the file header).

- [ ] **Step 1: Self-check.** No unit test, since it drives the bot. Add a `--dry` flag that tunes 3 boards
  and prints before and after. Run `node tools/tune-boards.mjs --names g-1,g-2,g-3 --dry`. Expected: three
  lines with the old and new effort, mean ratio and band, and no file written.
- [ ] **Step 2: Commit:** `feat: board tuning tool`.

### Task 6: Pick rules in `src/levels.js`

**Files:** Modify `src/levels.js`. Test `tests/levels.test.mjs`.

**Interfaces:**
- Consumes: the `TEMPLATES` tags `gen`, `interior`, and `sig`; `HAND`.
- `pickBoard(level, fb, tags)` returns the same shapes as today: `{ kind: 'square', pattern }` or
  `{ kind: 'template', name, mirror }`.

- [ ] **Step 1: Write failing tests** (over levels 1 to 500 unless said)
  - `no interior or generated boards before SHAPES_FROM`.
  - `interior boards only in plain slots, at the level's own size`. For each level whose board has the
    `interior` tag, `parse(t)` has `w x h` equal to `paramsFor(level)`'s `w x h`, and `d` lies in its band.
  - `a size without an interior board in band takes the plain board`. Stub this with `forceBoard`, or pick a
    level and size that has none.
  - `interior share of plain slots is 35 to 65 %`.
  - `hand-made share of template slots is 20 to 45 %`.
  - `no board repeats within 50 picks of its slot kind`, where the pool for that pick had more than 50
    candidates. Asserted as: the median repeat gap among template picks is at least 50.
  - `no signature repeats within 10 template picks`, where the pool allowed it.
  - The existing tests stay green: teleporter and drop gates, mirror flip, fallbacks. Adjust their lookups to
    use `TEMPLATES`, which now includes the generated boards.
- [ ] **Step 2: Run `node --test tests/levels.test.mjs`.** Expected: the new tests fail.
- [ ] **Step 3: Implement in `pickBoard`.**
  - **Plain-slot branch, from `SHAPES_FROM` on:** with a draw below .5, an `interior` board of the level's
    `paramsFor(level, 0, 0)` size, in band, outside the last 50 interior picks. Else the plain board.
  - **Template-slot pool:** `open` minus `interior`. Split it into hand-made (no `gen`) and generated.
    - Choose hand-made with a draw below 1/3, falling back to the other pool when one is empty.
    - Forced picks (`TP_FROM`, `DROP_FROM`, every-5th-level tags) use both pools.
  - **Recency:** names outside the last `min(50, pool - 1)` picks of that slot kind; signatures outside the
    last 10 where that leaves a board.
  - **The thin-pool rule stays**, checked against the last two picks of the same slot kind.
  - Raise `RECENT` (or replace it) and widen the `before` scan to cover 50 picks per kind.
  - Add new rng draws after the existing ones.
- [ ] **Step 4: Run `node --test`.** Expected: all pass.
- [ ] **Step 5: Commit:** `feat: levels pick interior boards for plain slots and spread template repeats`.

### Task 7: The 30 hand-made candidates, the tuning run, balance and docs

**Files:**
- Modify: `src/layouts.js` (the candidates), `src/generated-boards.js` (tuned values), `docs/architecture.md`,
  `CLAUDE.md`, `ROADMAP.md`, `.gitignore`.

- [ ] **Step 1: Candidates.** Copy the 30 candidates from research section 6 into `src/layouts.js` with their
  guessed bands and efforts. Run `node --test`. Expected: pass, including `check` both ways and unique names.
- [ ] **Step 2: Tune the candidates.** Run `node tools/tune-boards.mjs --names <the 30>`, writing their tuned
  effort and band into `src/layouts.js` (or editing by hand from the tool's report). Remove the ones it drops
  and list them in the commit body. Commit: `feat: thirty new hand-made boards, tuned`.
- [ ] **Step 3: Tune the generated library.** Run `node tools/tune-boards.mjs --resume` in the background. It
  runs for hours. Then run `node --test`. Commit: `chore: tune the generated boards`.
- [ ] **Step 4: Balance.** Run `node tools/sim.mjs 1-300`. Expected: median ratio near 95 % (within 85 to
  105 %), no fallbacks, prepare at most about 3 s. Fix outliers by rerunning the tuner on their boards.
- [ ] **Step 5: Repeat report.** With a throwaway script, compute over levels 1 to 500:
  - the median gap before a board repeats, by slot kind;
  - the counts of plain, interior, hand-made and generated picks.

  Put the numbers in the docs.
- [ ] **Step 6: Docs.**
  - `docs/architecture.md`: generated library, tools, pick rules, `forceBoard`.
  - `CLAUDE.md`:
    - the tool commands;
    - the data file in Files;
    - cache `override-9`;
    - `tools/.tune-state.json` gitignored.
  - `ROADMAP.md`: layered generation done.

  Commit: `docs: board generator`.
- [ ] **Step 7: Browser check.** On `http://localhost:8081/?level=N`, load a few levels with interior,
  generated, teleporter and drop boards. Mute music first with the init script, check the console for no
  errors, and close the browser.
