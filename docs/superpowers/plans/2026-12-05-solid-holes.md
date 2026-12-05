# Solid holes and a lit board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Holes stop tiles and spawn below them, every spawner shows its mark, the screen gets the dot-matrix look with a lit board outline, and changed boards are retuned.

**Architecture:** Two small rule changes in `src/core.js` (`above`, `isSpawner`) for boards without explicit `S`; drawing changes in `src/ui.js` (board panel, outline, spawn marks, no hole drawing) and one CSS layer on `#screen`; then a retune of affected boards with the existing tools.

**Tech Stack:** Vanilla ES modules, canvas 2D, CSS; `node --test`; `tools/tune-boards.mjs`, `tools/sim.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-05-solid-holes-design.md`

## Global Constraints

- No dependencies, no build step. Conventional Commits. No attribution of any kind in commits or docs. No em-dashes in docs or UI copy.
- Boards with explicit `S` spawners (`S.spawn` set) keep today's behaviour exactly.
- Screen background: `radial-gradient(circle,rgba(160,190,175,.18) .6px,transparent .9px) 0 0/3px 3px` over `var(--screen)`, under the existing `#screen::after` scanlines.
- Outline corners: outer 0.055 of a cell, inner (round a hole) 0.02 of a cell, round. Outline sits about 4.5 px outside the cells (scale with the cell size: 4.5 / 44 of a cell). Glow at today's strength.
- Mockup reference: `.superpowers/brainstorm/255635-1796499018/content/walls-v6.html` (card `sixth`; `contours()` and `outline()` trace the outline).
- Browser checks: before loading the game, `page.addInitScript(() => localStorage.setItem('override-music','0'))`; close the browser when done.
- Keep `docs/architecture.md` in step with the code.

## Review Focus

- A live save from before the update (cells stored with the old gravity in mind) must load and play without an endless empty cell: covered by `check` passing for every template under the new rule (Task 1).
- Boards where two holes touch only at a corner (diagonal): the outline tracer must not break or draw garbage (Task 2 test via a check over all templates).
- Teleporter and drop boards (explicit `S`): no change in gravity or spawners (Task 1 test).
- Small screens (375 x 548, log hidden): outline and glow stay inside the canvas, not clipped (Task 2 browser check).
- The finale and the shuffle tool on a board with middle holes: tiles still settle (Task 1 runs the existing finale and drops tests; Task 3 sim covers play).

---

### Task 1: Holes stop tiles; cells under holes spawn

**Files:**
- Modify: `src/core.js` (`above`, `colTop`/`isSpawner`, lines ~28-40)
- Test: `tests/layout-core.test.mjs`
- Docs: `docs/architecture.md` (gravity and spawner notes), `docs/superpowers/specs/2026-11-11-core-loop-design.md` (board rules where it says holes pass tiles), `docs/research/2026-11-25-board-generator-research.md` (the "holes without S are gaps" rule: add a dated note that holes are now walls with spawners below)

**Interfaces:**
- Produces: `above(S, i)`: without `S.spawn`, returns `-1` when the cell straight above `i` is a hole (`S.cell[j] === 1`) or `i` is in the top row; teleporter handling unchanged. `isSpawner(S, i)`: without `S.spawn`, `{ i, d: -1 }` for a live cell in the top row or with a hole straight above it, else `null`. With `S.spawn`: both unchanged.

- [ ] **Step 1: Replace the test `tiles fall straight through holes; the top live cell of a column spawns`** with:

```js
test('holes stop tiles: a cell under a hole spawns, nothing falls through', () => {
  const S = mk(['o . o', 'A o B', '. C .']);
  assert.equal(above(S, 6), 3);            // (2,0) pulls from (1,0)
  assert.equal(above(S, 7), -1);           // (2,1) sits under the hole at (1,1)
  assert.ok(isSpawner(S, 3) && isSpawner(S, 1) && isSpawner(S, 5), 'cells under a hole or the top edge spawn');
  assert.ok(isSpawner(S, 7), 'the cell under the middle hole spawns');
  assert.ok(!isSpawner(S, 6));
  const steps = []; gravity(S, steps);
  assert.ok(steps.every(s => s.k !== 'fall' || s.moves.every(m => m.from !== 1)), 'the tile above the hole stays');
});
```

and add:

```js
test('a wide middle hole: every cell under it spawns and gets a tile', () => {
  const S = mk(['A B C D E', 'B o o o A', '. . . . .', 'D E A B C', 'E A B C D']);
  for (const i of [11, 12, 13]) assert.ok(isSpawner(S, i), `cell ${i} under the hole spawns`);
  const steps = []; gravity(S, steps);
  for (const i of [10, 11, 12, 13, 14]) assert.ok(S.grid[i], `cell ${i} filled`);
});

test('with marked spawners nothing changes: no implicit spawner under a hole', () => {
  const S = mk(['.S .S .S', 'A o B', '. . .']);
  assert.equal(isSpawner(S, 7), null);
});
```

- [ ] **Step 2: Run** `node --test tests/layout-core.test.mjs`. Expected: the new and replaced tests FAIL (`above(S, 7)` is 1, cell 7 not a spawner).

- [ ] **Step 3: Implement** the two changes in `src/core.js` per Interfaces. Keep the teleporter branch of `above` first. Update the comments above `isSpawner`.

- [ ] **Step 4: Run** `node --test`. Expected: all pass, including `tests/layouts.test.mjs` (every template passes `check` both ways). If a template fails `check` (a cell never gets a tile), report its name and the message; fix hand-made ones by narrowing a hole or marking it, and leave generated ones to Task 3 to drop. Do not weaken `check`.

- [ ] **Step 5: Docs** as listed in Files.

- [ ] **Step 6: Commit** `feat: holes stop tiles and cells under them spawn`.

### Task 2: Dot-matrix screen, lit board outline, spawn marks everywhere

**Files:**
- Modify: `style.css` (`#screen`), `src/ui.js` (`fit`, the board draw loop ~lines 630-650, `marked`, remove `drawHole`), `docs/architecture.md` (drawing notes)
- Test: `tests/layouts.test.mjs` (outline tracer over all templates) if the tracer is a pure function; put it in `src/layouts.js` or a new `src/outline.js` exported pure function so it is testable

**Interfaces:**
- Consumes: `isSpawner(S, i)` from Task 1.
- Produces: `outline(cell, w, h, n) -> Array<Array<[x, y, kind]>>`: closed loops of corner points in cell units around the live (non-hole) area, `kind` `'out'` (convex) or `'in'` (concave). Name and file are the builder's call; the ui draws each loop with the radii from Global Constraints.

- [ ] **Step 1: Write the failing test**: for every template in `TEMPLATES` (both mirrors), `outline(...)` returns loops that are closed, axis-aligned, and whose enclosed area in cells equals the number of non-hole cells (shoelace sum, outer loops positive, hole loops negative). Include a hand-made case where two holes touch only at a corner.

- [ ] **Step 2: Run** `node --test tests/layouts.test.mjs`. Expected: FAIL (no `outline`).

- [ ] **Step 3: Implement** `outline`, then the drawing:
  - `#screen` background per Global Constraints.
  - `fit()`: the canvas grows by a margin on each side (about 0.15 of a cell) so the outline and its glow are not clipped; the board's cell origin moves by that margin. Input mapping (`cellAt` and the swipe handler) must use the same origin.
  - Board draw: one lit panel (fill the outline path with a faint green gradient, alpha about .06 at the top to .015 at the bottom, and faint scanlines) under the cells; the glowing outline stroked along it at today's glow strength; holes not drawn (`drawHole` removed); blocks drawn as today.
  - Spawn marks: `marked(i)` is `!!isSpawner(S, i)` for every cell (top row included).
  - Cache the panel and outline per board (they only change with the board) if drawing them every frame costs noticeably.

- [ ] **Step 4: Run** `node --test`. Expected: all pass.

- [ ] **Step 5: Browser check** (music muted first, see Global Constraints) with `python3 tools/serve.py` on port 8081: `?level=11` (postbox) and `?level=14` (casement), press Start; also a generated board with a wide middle hole and a teleporter board (find levels with a throwaway `boardFor` script). Sizes 402 x 706, 375 x 548, 412 x 820. Look at enlarged crops: outline with tight corners, no clipping, dots on the whole screen, spawn marks on top-row and under-hole cells, no tile drawn crossing a hole during a fall, swipes land on the right cells, text readable. Compare with the mockup card `sixth`. Close the browser.

- [ ] **Step 6: Docs** (`docs/architecture.md`: screen background, board panel, outline, spawn marks; drop the hole-hatching notes).

- [ ] **Step 7: Commit** `feat: lit board outline on a dot-matrix screen, spawn marks on every spawner`.

### Task 3: Retune the boards whose play changed

**Files:**
- Modify: `src/generated-boards.js` (through the tuner), `src/layouts.js` (hand-made efforts and bands), `docs/architecture.md` and `ROADMAP.md` if board counts change
- Local only: `tools/.tune-state.json` (gitignored)

**Interfaces:**
- Consumes: Task 1's rules.

- [ ] **Step 1: List affected boards** with a throwaway script (not committed): a template without any `S` token is affected when some hole has a live cell straight below it and a live cell somewhere above it in the same column. Expect about 434 (generated and hand-made). Save the two name lists (generated, hand-made) to the scratch dir.

- [ ] **Step 2: Generated boards**: delete their entries from `tools/.tune-state.json`, then run `node tools/tune-boards.mjs --names <generated list> --resume` in the background (hours; it writes the data file at the end; progress in the log). Boards it drops are reported.

- [ ] **Step 3: Hand-made boards**: `node tools/tune-boards.mjs --names <hand-made list> --dry` and copy each board's new effort and band into its `T(...)` line in `src/layouts.js` (the tool never writes hand-made boards). A hand-made board the tool would drop: report it, do not delete it.

- [ ] **Step 4: Run** `node --test` and `node tools/sim.mjs 1-300`. Expected: all tests pass; summary median ratio within 85 to 105 %, no fallbacks, prepare max about 3 s. Retune outliers once with `--names` (delete their state entries first).

- [ ] **Step 5: Update counts** in `docs/architecture.md` and `ROADMAP.md` if boards were dropped.

- [ ] **Step 6: Commit** `chore: retune boards after holes became walls`.
