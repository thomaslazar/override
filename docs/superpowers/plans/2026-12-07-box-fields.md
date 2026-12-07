# Box fields Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Field boards (boxes and cages placed exactly, layers per box) built by a generator, tuned with the bot and mixed into the run.

**Architecture:** Templates gain placed-box and cage tokens (`src/layouts.js`); `makeAttempt` places them exactly and draws field goals (`src/levels.js`); a pure generator (`tools/fieldgen.mjs`) composes fields from lanes, shape, texture, hardness and kind, and `tools/gen-fields.mjs` writes them to `src/generated-fields.js`; `pickBoard` gives fields their own slot from level 26; the existing tuner tunes them.

**Tech Stack:** Vanilla ES modules, `node --test`, `tools/tune-boards.mjs`, `tools/sim.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-07-box-fields-design.md`

## Global Constraints

- No dependencies, no build step. Conventional Commits. No attribution of any kind in commits or docs. No em-dashes in docs or UI copy.
- Boxes and cages behave exactly as today (no rule changes in `src/core.js`).
- Levels before the first field level (`FIELD_FROM = 26`) keep exactly the same board and goals. From 26 on, a level either keeps its old board or gets a field; new random draws are appended after existing ones in each stream.
- Field levels: layers as drawn (no `+1` layer, no `p.hp` limit, no count scaling, no `w - 2` per row or third-of-zone caps).
- Goal mix per field level from the goal stream: about 60 % crack goal (+ cage goal if cages), 25 % those plus a tile goal, 15 % only a tile goal (boxes and cages stay as obstacles).
- Every box reachable on every field: flood from the free cells through orthogonal neighbours reaches every box and cage.
- Fields live in `src/generated-fields.js` (about 150 boards), in `SHELL` (`sw.js`, rename `CACHE` to `override-11`), the workflow copy step and `tests/shell.test.mjs`.
- Sizes: the plain board sizes the run uses (from `paramsFor`, levels 26 to 400).
- Keep `docs/architecture.md` in step; `CLAUDE.md` names the new tool and file.

## Review Focus

- A retry of a field level (fails 1, 2) keeps the same board, boxes, layers and goals: Task 1 test.
- A field with cages and a tile-only goal: cages stay locked obstacles and the level is winnable: Task 1 test plus the Task 4 tune run.
- A mirrored field: boxes, layers and cages mirror with the row: Task 1 test.
- Levels 1 to 300 that do not become fields keep their exact board: Task 3 snapshot test.
- A field whose free lanes are 1 wide still has a legal move after the fill: `check` (Task 2 test over all generated fields).

---

### Task 1: Placed boxes and cages in templates; field levels in `makeAttempt`

**Files:**
- Modify: `src/layouts.js` (token comment, `parse`, `check`), `src/levels.js` (`makeAttempt`)
- Test: `tests/layouts.test.mjs`, `tests/levels.test.mjs`
- Docs: `docs/architecture.md` (template tokens, field placement and goals)

**Interfaces:**
- Produces: tokens `b1`, `b2`, `b3` (live cell holding an encrypted box with that many layers) and `c` (live cell whose tile starts locked). `parse(t, mirror)` returns `boxes: [{ i, hp }]` and `cages: [i]` (empty arrays when none). A template with any is a field and has tag `field`. `check(L)` adds `box <r>,<c> can never be reached` when the flood (below) misses a box or cage. `fieldGoals(level, salt)` is internal to `levels.js`.

- [ ] **Step 1: Write the failing tests**

In `tests/layouts.test.mjs`:

```js
test('field tokens: boxes with layers and cages parse and mirror', () => {
  const t = { name: 'f-test', tags: ['field'], mirror: true, rows: ['. . . .', 'b1 . b3 .', '. c . .', '. . . .'] };
  const L = parse(t), M = parse(t, true);
  assert.deepEqual(L.boxes, [{ i: 4, hp: 1 }, { i: 6, hp: 3 }]);
  assert.deepEqual(L.cages, [9]);
  assert.deepEqual(M.boxes.map(b => b.i).sort((a, b) => a - b), [5, 7]);
  assert.deepEqual(M.cages, [10]);
  assert.deepEqual(check(L), []);
});

test('check rejects a box that can never be reached', () => {
  const t = { name: 'f-sealed', tags: ['field'], rows: ['. . . .', 'o o o .', 'o b2 o .', 'o o o .'] };
  assert.ok(check(parse(t)).some(m => /can never be reached/.test(m)));
});
```

In `tests/levels.test.mjs` (use `forceBoard` with a field template from the test, or the first `field` template once Task 2 exists; for now register a test template via `forceBoard({ kind: 'template', name })` only if the name is in `TEMPLATES`, so add one hand-made field to `HAND_MADE` in `src/layouts.js` named `checker`, 9 x 9: top row free, three free columns on the right, a checker of `b1`/`b2` on the rest, band 0.3 to 1, effort 1):

```js
test('a field level places its boxes and cages as drawn and keeps them on a retry', () => {
  forceBoard({ kind: 'template', name: 'checker', mirror: false });
  const L = parse(TEMPLATES.find(t => t.name === 'checker'));
  for (const fails of [0, 1, 2]) {
    const S = makeAttempt(60, fails);
    for (const { i, hp } of L.boxes) assert.equal(S.enc[i], hp);
    for (const i of L.cages) assert.ok(S.grid[i].lock);
    assert.equal(S.enc.filter(Boolean).length, L.boxes.length);
  }
  forceBoard(null);
});

test('field goals: crack (and cage) goals, sometimes a tile goal, sometimes only tiles', () => {
  forceBoard({ kind: 'template', name: 'checker', mirror: false });
  const kinds = { crack: 0, mixed: 0, tiles: 0 };
  for (let salt = 0; salt < 200; salt++) {
    const g = makeAttempt(60, 0, salt).goals.map(x => x.kind);
    kinds[g.includes('crack') ? (g.includes('tiles') ? 'mixed' : 'crack') : 'tiles']++;
  }
  forceBoard(null);
  assert.ok(kinds.crack > 90 && kinds.crack < 150 && kinds.mixed > 25 && kinds.mixed < 75 && kinds.tiles > 10 && kinds.tiles < 50, JSON.stringify(kinds));
});
```

- [ ] **Step 2: Run** `node --test tests/layouts.test.mjs tests/levels.test.mjs`. Expected: the new tests FAIL (bad token `b1`, no `checker`).

- [ ] **Step 3: Implement.**
  - `parse`: the new tokens (mirror with the row like every token); `boxes`, `cages` on the result.
  - `check`: flood from every live cell that is not a box or cage, through orthogonal live neighbours (holes and blocks stop it, teleporters ignored); every box and cage must be reached.
  - `makeAttempt`: when the template is a field, skip random blocker placement and the `+1` layer bump; set `S.enc[i] = hp` for each box and lock each cage's tile after the fill; goals from a draw appended last to the goal stream (`gr`): below .6 crack goal (+ firewall goal for cages), below .85 those plus one tile goal (sized as today), else one tile goal only (no crack or firewall goal). Drop kinds do not occur on fields.
  - The hand-made `checker` template (Step 1). Field templates stay out of the existing pools (`OPEN`, `INTERIOR`) so no level changes board in this task; Task 3 gives them their slot.

- [ ] **Step 4: Run** `node --test`. Expected: all pass (`check` both mirrors for `checker`).

- [ ] **Step 5: Docs** (`docs/architecture.md`: tokens, field placement, field goals).

- [ ] **Step 6: Commit** `feat: field boards place boxes and cages as drawn`.

### Task 2: Field generator and library

**Files:**
- Create: `tools/fieldgen.mjs` (pure), `tools/gen-fields.mjs` (writer), `src/generated-fields.js`, `tests/fieldgen.test.mjs`
- Modify: `src/layouts.js` (TEMPLATES includes FIELDS), `sw.js` (`SHELL`, `CACHE` `override-11`), `.github/workflows/pages.yml` (copy step), `tests/shell.test.mjs`, `CLAUDE.md`, `docs/architecture.md`

**Interfaces:**
- Consumes: Task 1 tokens, `parse`, `check`.
- Produces: `PARTS = { lanes, shapes, textures, hardness, kinds }` (arrays of names) and `field(w, h, recipe) -> string[]` (template rows) in `tools/fieldgen.mjs`, where `recipe = { lanes, shape, texture, hardness, kind }` names one of each. `src/generated-fields.js` exports `FIELDS` in the `GENERATED` tuple format (`[name, dMin, dMax, tags, mirror, effort, rows, every, sig]`), names `f-<n>`, tags `gen field`, sig `field:<lanes>:<shape>:<texture>:<hardness>:<kind>`, provisional band `[0.3, 1]`, effort 1. `node tools/gen-fields.mjs [--seed N] [--count N]` writes it (default count 150, append-only like `gen-boards.mjs`: existing entries stay, new names continue from the `last:` header).

- [ ] **Step 1: Write the failing tests** in `tests/fieldgen.test.mjs`:

```js
test('the parts the spec names are all there', () => {
  for (const x of ['top', 'bottom', 'left', 'right', 'middle-h', 'middle-v', 'two-h', 'bottom+sides']) assert.ok(PARTS.lanes.includes(x), x);
  for (const x of ['full', 'circle', 'diamond', 'pyramid-up', 'pyramid-down', 'hourglass', 'hourglass-side', 'ring', 'cross', 'stripes']) assert.ok(PARTS.shapes.includes(x), x);
  for (const x of ['checker', 'solid', 'stripes-h', 'stripes-v', 'sparse']) assert.ok(PARTS.textures.includes(x), x);
  for (const x of ['1', '2', '3', 'hard-middle', 'hard-ring', 'rows']) assert.ok(PARTS.hardness.includes(x), x);
  for (const x of ['box', 'cage', 'mixed']) assert.ok(PARTS.kinds.includes(x), x);
});

test('every recipe on a 9 x 9 builds a field that passes check both ways', () => {
  for (const lanes of PARTS.lanes) for (const shape of PARTS.shapes) {
    const rows = field(9, 9, { lanes, shape, texture: 'checker', hardness: 'hard-middle', kind: 'mixed' });
    for (const m of [false, true]) assert.deepEqual(check(parse({ name: 't', tags: ['field'], rows }, m)), [], `${lanes} ${shape}`);
  }
});

test('every generated field passes check both ways and has boxes', () => {
  for (const t of TEMPLATES.filter(t => t.tags.includes('field'))) for (const m of [false, true]) {
    const L = parse(t, m);
    assert.deepEqual(check(L), [], t.name);
    assert.ok(L.boxes.length + L.cages.length >= 6, t.name);
  }
});
```

- [ ] **Step 2: Run** `node --test tests/fieldgen.test.mjs`. Expected: FAIL (no module).

- [ ] **Step 3: Implement** `fieldgen.mjs` and `gen-fields.mjs`. The shape is a mask over the cells left after the lanes; the texture keeps some mask cells as boxes; hardness sets each box's layers (`hard-middle`: 3 near the centre to 1 at the edge of the shape; `hard-ring`: a ring of 3 in 1s; `rows`: alternating 1 and 2); kind `cage` makes every box a cage, `mixed` puts cages on one checker parity and boxes on the other. A recipe whose rows fail `check` or have fewer than 6 boxes and cages is skipped by the writer. The writer spreads recipes over sizes and parts (no two entries with the same sig and size), stops at `--count`.

- [ ] **Step 4: Run** `node tools/gen-fields.mjs`, then `node --test`. Expected: about 150 fields written; all tests pass.

- [ ] **Step 5: Wire up** `TEMPLATES` (append `FIELDS` after `GENERATED`), `SHELL`, `CACHE` `override-11`, workflow copy, `tests/shell.test.mjs`, `CLAUDE.md` (tool and file), `docs/architecture.md`.

- [ ] **Step 6: Run** `node --test`. Expected: all pass.

- [ ] **Step 7: Commit** `feat: field generator and a library of 150 fields`.

### Task 3: Fields in the run

**Files:**
- Modify: `src/levels.js` (`pickBoard`, `FIELD_FROM`)
- Create: `tests/fixtures/boards-before-fields.json` (levels 1 to 300, `boardFor(l)` before this task, written by a throwaway script run on the commit before this task)
- Test: `tests/levels.test.mjs`
- Docs: `docs/architecture.md` (slot picking)

**Interfaces:**
- Consumes: `field` tag (Task 1), `FIELDS` in `TEMPLATES` (Task 2).
- Produces: `export const FIELD_FROM = 26`.

- [ ] **Step 1: Write the fixture** with the current `boardFor` (before any `pickBoard` change), then the failing tests:

```js
test('levels keep their board unless they became a field, and fields start at FIELD_FROM', () => {
  const before = JSON.parse(readFileSync(new URL('./fixtures/boards-before-fields.json', import.meta.url)));
  let fields = 0;
  for (let l = 1; l <= 300; l++) {
    const b = boardFor(l), isField = b.kind === 'template' && TEMPLATES.find(t => t.name === b.name).tags.includes('field');
    if (isField) { fields++; assert.ok(l >= FIELD_FROM, `level ${l}`) } else assert.deepEqual(b, before[l], `level ${l}`);
  }
  assert.ok(fields >= 25 && fields <= 70, `fields ${fields}`);
});

test('no field repeats within its window', () => {
  const seen = [];
  for (let l = FIELD_FROM; l <= 400; l++) { const b = boardFor(l); if (b.kind === 'template' && b.name.startsWith('f-')) { assert.ok(!seen.slice(-20).includes(b.name), `${b.name} at ${l}`); seen.push(b.name) } }
});
```

- [ ] **Step 2: Run** `node --test tests/levels.test.mjs`. Expected: FAIL (no `FIELD_FROM`).

- [ ] **Step 3: Implement** in `pickBoard`: a draw appended after the existing ones; on a template slot from `FIELD_FROM` (not `TP_FROM`, `DROP_FROM`), below .25 (below .5 on a spike, `pos % 5 === 0`) pick a field in band from the field pool with its own `fresh` window (fields become their own slot kind next to template and interior in `prior`); the hand-made `checker` counts as a field. Fields are never forced by tags and never a fallback (`fb` 1 keeps a non-field).

- [ ] **Step 4: Run** `node --test`. Expected: all pass.

- [ ] **Step 5: Docs** (`docs/architecture.md` slot picking; core-loop spec board section: a line on field boards).

- [ ] **Step 6: Commit** `feat: field boards in the run from level 26`.

### Task 4: Tune the fields and check balance

**Files:**
- Modify: `tools/tune-boards.mjs` (also tune and write `src/generated-fields.js`: `--fields` tunes the field names and writes that file with its own renderer header), `src/generated-fields.js` (by the tuner), `ROADMAP.md`, `docs/architecture.md` (counts)
- Local only: `tools/.tune-state.json`

- [ ] **Step 1: Implement** `--fields` in the tuner (levels for a field board start at `FIELD_FROM`; everything else as for other generated boards). Run `node tools/tune-boards.mjs --fields --names f-1 --dry` as a smoke test.

- [ ] **Step 2: Run** `node tools/tune-boards.mjs --fields --resume` in the background (hours; progress in the state file). Report the boards it drops.

- [ ] **Step 3: Run** `node --test` and `node tools/sim.mjs 1-300`. Expected: all pass; median ratio 85 to 105 %, no fallbacks, field levels' ratios not outliers (compare the field rows with the rest).

- [ ] **Step 4: Update counts** in `ROADMAP.md` and `docs/architecture.md`.

- [ ] **Step 5: Commit** `chore: tune the field boards`.
