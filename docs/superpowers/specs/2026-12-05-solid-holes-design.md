# Solid holes and a lit board: design

Date: 2026-12-05. Issue: https://github.com/thomaslazar/override/issues/1 ("Tiles dropping big").

## Why

The owner saw tiles fall through the hatched areas of shaped boards (`postbox` on level 11, `casement` on
level 14). Those areas are holes: cells that are not part of the board. Today a hole without any `S` in its
template is a gap, and gravity drops tiles straight through it. On screen that reads as tiles moving inside a
blocked-off area. The faint hatching also does not read as "nothing can go here".

The owner wants:

- **A hole is a hole in the map:** no tile is ever in it and no tile passes through it.
- **Tiles come in wherever a cell has open space above it,** and every such cell shows a spawn mark, the
  top row included, so a mark under a hole looks like part of one system.
- **A new look:** the board is the lit part of the deck's display, and holes are switched-off screen.

## Goals

- No tile is drawn in or passes through a hole, on any board.
- Every board still passes `check` both ways; no board is dropped for unreachable cells.
- Spawn marks on every spawning cell.
- The chosen look (mockup round 6, "a sixth", on the .18 dots; files in
  `.superpowers/brainstorm/255635-1796499018/content/walls-v6.html`).
- Boards whose play changes are retuned; balance stays where it is today.

## Non-goals

- New mechanics, pieces or blockers. The block (riveted steel plate) keeps its look and its rule (cells
  below it fill diagonally).
- Changing boards that already mark spawners with `S` (teleporter and drop boards): their holes already act
  as walls.
- Music across five levels (agreed separately; its own small change after this one).

## Rules

- **Holes stop tiles.** `above(S, i)` no longer skips holes: if the cell above is a hole, nothing falls in
  from above.
- **A live cell spawns when the cell straight above it is a hole or it is in the top row** (boards without
  `S`). Today only the top of a column spawns; now a cell right under a hole spawns too. Boards with `S`
  keep their explicit spawners.
- So a hole behaves like the board's top edge: tiles fall in from it. Cells under a block keep filling
  diagonally; R1 to R3 stay block rules only.
- A level in progress keeps its cells (the save stores them); after the update it plays with the new
  gravity. Accepted.

## Look

- **Screen background:** the whole terminal screen (`#screen`) gets an even dot matrix of switched-off
  pixels, one CSS layer under the existing scanlines:
  `radial-gradient(circle, rgba(160,190,175,.18) .6px, transparent .9px) 0 0/3px 3px` over `var(--screen)`.
  The 3 px pitch lands on whole device pixels at dpr 2 and 3.
- **Board:** the canvas draws the playable area as one lit panel (faint green phosphor gradient and
  scanlines) with a glowing outline traced along the board's outer edge, moved out about 4.5 px. Holes are
  not drawn at all: the canvas stays transparent there and the screen's dots show through. `drawHole` goes.
- **Corners:** outer corners 0.055 of a cell, inner corners (round a hole) 0.02 of a cell, round. The
  outline is traced per corner (as `contours()` and `outline()` in the mockup), not grown with a round-joined
  stroke, which cannot get that tight.
- **Spawn marks:** the existing small chevron on the cell's top edge, on every spawning cell, top row
  included.
- Cells, tiles, blocks, encryption, teleporter and drop marks stay as they are.

## Tuning

- Every board whose play changes is retuned with `tools/tune-boards.mjs`: all templates without `S` that have
  a hole with a live cell above it (434 of 844 today, hand-made and generated). Bands follow the current
  rule (kept when all sampled levels pass). Boards the tuner drops are reported.
- Then `node tools/sim.mjs 1-300`: median ratio near today's 100 %, no fallbacks, prepare about 3 s at most.

## Tests

- Core: a tile above a hole stays put; a cell under a hole spawns; the top row spawns; a template with `S`
  keeps its spawners and gravity.
- Layouts: every template passes `check` both ways under the new rule (the existing test).
- UI: a browser check at 402 x 706, 375 x 548 and 412 x 820 (music muted) on `postbox`, `casement`, a
  generated board with a wide middle hole and a teleporter board: outline, corners, dots, spawn marks, no
  tile crossing a hole, text readable.

## Docs

`docs/architecture.md` (gravity, spawners, board drawing, screen background), the core-loop spec's board
rules, the generator research note that holes without `S` are gaps (now walls), and `CLAUDE.md` if a command
or file changes.

## Calls made here (the owner can override)

- Holes at the edge of the board and in the middle follow the same rule.
- Every cell right under a hole spawns, not only cells that would otherwise never fill. One rule, easy to
  read on screen; boards get a little easier, which the retune absorbs.
- The glow keeps today's strength, slightly stronger than the round 6 mockup.

## Left to the builder

- Caching the lit panel and outline per board (they change only with the board).
- The two holes touching only at a corner case in the outline tracer: handle it or confirm no board has it.
- How far the canvas extends past the cells for the outline and glow.
