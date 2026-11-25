# Board generator: design

Date: 2026-11-25. Branch: `feat/board-generator`. Research: `docs/research/2026-11-25-board-generator-research.md`.

## Why

The owner is 240 levels in. Board layouts now repeat:

- 36 % of levels 1 to 240 are plain square boards, and they come in only five blocker patterns;
- 99 hand-made templates fill the rest, and a template comes back after a median of 23 levels (a quarter of
  repeats within 6).

The owner wants a wider variety of level designs. They do not want new pieces, blockers or mechanics.

## Goals

- **Many more distinct boards:** far longer gaps before a layout repeats. The repeat gap should move from
  tens of levels to hundreds.
- **More variety on square boards** through fixed blocks and gaps in the middle. The plain square boards
  stay.
- **Generated boards that look designed.** Most are asymmetric (the owner: "don't go too heavy on the
  symmetry stuff, because that is also boring in the long haul").
- **Teleporters and drops on some generated boards.**
- **Every board fair and tuned like the hand-made ones:** it passes `check` both ways, and the bot sets its
  `effort` and band.
- **The research's 30 hand-made candidates join the library, tuned.** They go into `src/layouts.js` as
  hand-made templates. Candidates the tuning drops are reported, not added; that does not fail the build.

## Non-goals

- New mechanics, pieces, blockers or goals.
- Generating boards while the game runs.
- Removing or changing existing templates or the plain square boards.

## Anti-goals

These would make it a failure even if it technically works:

- **Boards that read as noise.** Scattered dead cells with no idea, lone holes, mosaic-like spread.
- **Boards that look like each other.** A thousand boards that feel like ten.
- **Unbalanced boards.** Levels far too hard or too easy, or slow to prepare (over about 3 s).
- **Hand-made boards vanishing** under the mass of generated ones.

## Constraints

- **Deterministic and seeded, no dependencies, vanilla ES modules.** The tool is a Node script in `tools/`.
- **The board model, `parse`, `check`, gravity and the template format stay as they are.**
  - A generated board is a template like any other: `T(name, dMin, dMax, tags, mirror, effort, ...rows)`.
  - Generated boards live in their own data file, which `src/layouts.js` merges into `TEMPLATES`.
  - The data file goes into `SHELL` in `sw.js`, and `CACHE` is renamed. The workflow already copies `src/`.
- **Changing the library changes which board many levels get.**
  - This happened with every earlier library. Accepted.
  - A level in progress keeps its board: the save (`toSave`) stores the whole state, cells included.
  - Generated names are stable and append-only. A rerun of the tool keeps every board already in the file
    and only adds new ones. Removing one is a deliberate edit.
  - `boardFor` falls back to a plain board for a name it cannot find, so a stale name never crashes.
- **Size budget:** the generated data file stays under about 250 KB. On a conflict the size wins over
  the count.
- **The rules from the research hold for every generated board:**
  - section 2: the fill rule and block rules R1 to R3, gaps versus blocks;
  - section 3: composition rules 1 to 12;
  - section 4: teleporter and drop placement.

## Approaches

- **A. Offline generator, tuned library (chosen by the owner).**
  - A tool generates boards, the bot tunes each one, weak ones are dropped, and the rest are stored as
    templates.
  - Every board is balanced and reviewable, and runtime cost is nil.
  - The set is finite but large, and the tool can be rerun for more.
- **B. Generation while playing.** Every level gets a fresh board, so nothing ever repeats. But nothing is
  tuned in advance, prepare gets slower, and some levels come out unfair. Rejected.
- **C. Only more hand-made boards.** Every board looks intended, but repeats come back after a few hundred
  levels. Its 30 research candidates are included in A.

## Design

### 1. The generator: `tools/gen-boards.mjs`

A pipeline, as in research section 5:

1. **Pick a canvas size** from the library's distribution of sizes. 9 x 9 squares are about a third,
   tall and wide boards the rest.
2. **Pick a style.** About a quarter mirrored, half balanced asymmetric (rules 1 to 7), a quarter strongly
   one-sided (rule 8).
3. **Stamp motifs from the research's motif library (M1 to M23).**
   - One dominant motif on a third or an edge.
   - Then a counterweight, or repeats with one changing parameter.
   - At most 2 motif kinds and 4 instances per board.
   - Apply the fill rule and the run-of-3 rule while stamping.
4. **Some boards get teleporters or drops by the section 4 rules:**
   - teleporter boards mark `S`;
   - drop boards prefer gaps, put a drop point in every floor pit and keep the exit walk short;
   - each kind is about 10 to 15 % of the output.
5. **Run `check` unmirrored and mirrored.**
6. **Filter:**
   - the dead share is 4 to 20 % for interior boards (outline boards as in the library);
   - every live cell lies in a run of 3;
   - the symmetry score suits the chosen style;
   - the Hamming distance to every existing template and every accepted board, in both mirrors, is above a
     threshold.
7. **Bin and keep the most distinct few per bin.** Bins are quality-diversity bins: motif kind, anchor
   quadrant, size class, symmetry band, and teleporter or drop. Each board gets a signature from its bin.
8. **Stop when variety runs out.** The tool keeps going while new boards still pass the distance filter. It
   stops after a long run of tries without an accepted board, or at the size budget.
   - So the count answers the owner's question: as many as stay distinct.
   - It reports how many it found, per bin.
   - Expected several hundred, at most about 1000.

The generator is seeded: the same seed gives the same boards. It writes `src/generated-boards.js`.

### 2. Tuning: `tools/tune-boards.mjs`

- For each generated board, and for the research's 30 candidates:
  - force the board onto up to seven levels in a provisional band;
  - run the bot (as `tools/sim.mjs` does);
  - set `effort = effort x 90 / average ratio`, as the second pass did by hand, and repeat up to three times.
- **Drop a board** that cannot reach a ratio of 70 to 130 %, needs over about 3 s to prepare, or reshuffles
  in most runs.
- Set the band (`dMin`, `dMax`) from where the board tunes cleanly.
- Write the result back to the data file. Long runs may take hours; they run in the background, can be
  resumed, and report progress.

### 3. Plain boards get interior variety

- **The "square" slots are plain boards of every size.** `paramsFor` sizes them at 12 sizes from 5 x 9 to
  9 x 9: squares, tall and wide.
- **Interior boards for every size.** The generator makes interior boards (a full rectangle with an interior
  motif, tag `interior`) for each of those sizes.
- **Plain slots from `SHAPES_FROM` on:** about half keep today's plain board with its blocker pattern. The
  other half take an interior board of exactly the level's size, so the difficulty curve holds. Before
  `SHAPES_FROM`, plain boards only.
- **Interior boards are templates:** their own tuned `effort`, `dMin` and `dMax`, and blockers and goals as
  on templates.
  - They appear only in plain slots, never in template slots.
  - A size with no interior board in band takes the plain board.
- **Hand-made full-rectangle boards with blocks** (pillars, pachinko and the research's full-rectangle
  candidates) stay in the template slots.

### 4. Choosing a board for a level

- **Template slots draw from hand-made and generated (non-interior) boards.**
  - Each pick takes a hand-made board with probability 1/3 (the 153 plus the 30 new ones), so hand-made
    boards do not vanish. The rest are generated.
  - When one pool has nothing fitting (band, tag, gate), the other is used.
  - Forced picks (`TP_FROM`, `DROP_FROM`, every-5th-level tags) use both pools together.
- **The recent-board window grows:**
  - no board repeats within the last 50 picks from its own kind of slot (template or interior), where the
    pool allows;
  - no signature repeats within the last 10.
  - `mirror` still flips on reuse.
  - The thin-pool rule stays: a pick equal to one of the last two from its slot kind takes a plain board.
- **Teleporter and drop gates stay** (`TP_FROM`, `DROP_FROM`), and so do the every-5th-level tags.

### 5. Tests and checks

- `tests/layouts.test.mjs` runs over generated boards too: `check` both ways, sizes, tags. The drop test's
  cap on drop templates is raised.
- **A generator test:**
  - the same seed gives the same output;
  - every output passes the fill rule, the run-of-3 rule, and the motif-count and dead-share limits;
  - no two outputs are within the distance threshold.
- **`tests/shell.test.mjs`:** the data file is in `SHELL`.
- **A new `tools/sim.mjs` run** over levels 1 to 300: the median ratio stays near today's 95 %, no
  fallbacks, prepare times as today.
- **Report repeat gaps** over levels 1 to 500, as measured for this spec: the median gap before a board
  repeats.

### 6. Docs

- `docs/architecture.md`: the generated library, the tools, the pick rules.
- `CLAUDE.md`: the two tools and the data file.
- `ROADMAP.md`: layered generation is done.

## Calls made in this design (the owner can override)

- Interior boards take half the plain slots, at the level's own size, from `SHAPES_FROM` on.
- Hand-made boards take one in three template slots.
- No repeat within 50 template levels, no signature repeat within 10.
- The style mix: a quarter mirrored, half balanced asymmetric, a quarter one-sided.
- Teleporter and drop boards are each 10 to 15 % of the generated set.
- The drop thresholds for tuning (70 to 130 %, about 3 s).

## Left to the builder

- The motif encoding and stamping code.
- The distance threshold and the bin edges. Tune them so the output stays distinct and the count is
  reported.
- How tuning is batched and resumed.
- The generated boards' names. Short and unique, for example `g-` plus a number, so the play-log report can
  name them.
