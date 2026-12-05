# Board generator research: motifs, asymmetry, placement rules, candidates

Date: 2026-11-25. Builds on `2026-11-16-board-designs.md` and `2026-11-16-board-shapes-second-pass.md`.
Those covered the big games’ early and middle boards and gave the 153 templates. This pass looks at later
levels (level 900 to 15000) of games they did not cover or only touched, at procedural generation sources,
and at Override’s own gravity code, to feed three things: more varied square boards, a board generator, and
more hand-made templates. No new mechanics: only `.`, `o`, `#`, `S`, teleporter pairs and `X`.

Numbers about Override in this doc come from throwaway scripts run against `src/layouts.js` and
`src/core.js` on this branch (not kept in the repo). Where a claim was checked that way it says “checked”.

Three facts about the current library frame the rest:

- 112 of the 153 templates are left-right symmetric (113 have `mirror` false). The median symmetry score (share of
  cells equal to their mirror cell) is 1.00 over all templates and 0.66 over the 40 asymmetric ones.
- Only 9 templates use `#` blocks at all. Interior blocks are almost unused.
- No template has a live cell outside every run of three live cells (a cell that can never match). Checked.

## 1. Sources viewed

### Board images

Method as in the earlier pass: Bing image search in a Playwright browser, the result thumbnails (mostly
YouTube video stills) rebuilt as a contact sheet of 16 enlarged centre crops, 9 sheets in all. Boards are
described from those stills; shapes are right to a cell or so and nothing is copied 1:1.

- **Royal Kingdom, levels 2181 to 4100** (new to us).
  Query: https://www.bing.com/images/search?q=royal+kingdom+level+300+board+gameplay
  - 3596 to 3600, https://www.youtube.com/watch?v=m6JPqnfkKWQ : left half open, right third filled with
    stacked large fixed objects and two thin columns low on the left. One heavy side, one open side.
  - 3601 to 3615, https://www.youtube.com/watch?v=2rHce3wy7CQ : a rectangle with a 3 x 2 fixed bench low
    in the middle, a 2 x 1 chest high on the left edge, another low on the right, a small patch low left.
    Heavy pieces sit on a diagonal, not on a mirror axis.
  - 3361 to 3400, https://www.youtube.com/watch?v=FadZE2-ADVo : a full rectangle with only the top right
    corner cut as a staircase.
  - 1001 to 1020, https://www.youtube.com/watch?v=ykiAthsrFQY : a 2-wide notch in the bottom middle and a
    2 x 2 object above it.
- **Royal Match, levels 900 to 2019 and 9000.**
  Query: https://www.bing.com/images/search?q=royal+match+level+9000+gameplay+no+boosters
  - 2019, https://www.youtube.com/watch?v=F85rM0Q9EX4 : a 4-wide block top left that steps right as it
    goes down, with two different fixed objects in the two bottom corners.
  - 97, https://www.youtube.com/watch?v=28mLBQb0wxg : four cabinets, the left upper one a row lower than
    the right upper one. A symmetric idea broken by one row.
  - 901, https://www.youtube.com/watch?v=bsZXzgq_X_o : fixed pots on the side walls at uneven heights
    (three left, one right).
  - 909, https://www.youtube.com/watch?v=VZ17a51GfYI : wide top band, narrow neck, wide bottom band.
  - 998, https://www.youtube.com/watch?v=YtLu1a88pr4 : a full rectangle, one 1 x 2 fixed box on the right
    edge and nested cabinets low in the middle.
  - 904, 905, 906, https://www.youtube.com/watch?v=fV52Wf8NdO4 ,
    https://www.youtube.com/watch?v=BML49O4KQlc , https://www.youtube.com/watch?v=BgRQofW14jo : two rooms
    over each other; two different halves; a V of blockers at the bottom.
  - 9000, https://www.youtube.com/watch?v=0VetJK4wUAc : four rooms, each with a slot hole. Milestone art.
- **Project Makeover, levels 3000 to 3020** (new to us; the best source for interior holes).
  Query: https://www.bing.com/images/search?q=project+makeover+level+3000+gameplay+no+boosters
  - 3000 to 3005, https://www.youtube.com/watch?v=w_fksqGPSP4 ,
    https://www.youtube.com/watch?v=W7pBcfZd5oM : near-rectangles with several 1 x 2 and 2 x 1 slot holes
    at scattered, unmirrored places, 2 x 2 fixed objects off the axis, and edge notches of different depth
    on each side.
  - 3016 to 3020, https://www.youtube.com/watch?v=zAa4JiuKodk : a notch on the left and one on the right
    at different heights; a V-shaped line of blockers inside a rectangle; a stepped pyramid top.
  - Level 300 and 302, https://game-solver.com/project-makeover/level-300-no-boosters/ : a 1-wide road
    that runs round the board as a frame.
- **Candy Crush Saga, levels 8641 to 15000.**
  Queries: https://www.bing.com/images/search?q=candy+crush+saga+level+15000+gameplay and a second with
  level numbers 8641, 10433, 11852.
  - 11852, https://www.youtube.com/watch?v=XuRWtXj71aY : two offset rectangles, the left one starting
    higher, each column with its own dispenser.
  - 8641, https://www.youtube.com/watch?v=draLdY8b1Z4 : a 3-wide column and a separate 2-wide column.
  - 10433, https://www.youtube.com/watch?v=wKQZEEhJTY8 : a 1-wide column of fixed pieces down the left
    side with a recess.
  - 15000, https://www.youtube.com/watch?v=kWYFp6MbEyI : a 3-row band over 1-wide tubes that spell “15K”.
    Milestone art, and 1-wide tubes play badly for us (see organ in the second pass).
- **Toy Blast, levels 2299 to 8130.**
  Query: https://www.bing.com/images/search?q=toy+blast+level+4000+OR+5000+OR+6000+gameplay
  - 2307, https://www.youtube.com/watch?v=cp8p3AJmmis : an L-shaped hole inside the board and a bottom
    split into two rooms.
  - 8130, https://www.youtube.com/watch?v=J7TAEmpeYdk : a short top band, a main block on the right and a
    smaller room low on the left.
- **Lily’s Garden, levels 2025 to 2505.**
  Query: https://www.bing.com/images/search?q=lily%27s+garden+level+2500+gameplay+youtube
  - https://www.youtube.com/watch?v=BxbqnXTlwE4 : three battlements of different heights over a body that
    tapers to a point; a board wound round a C-shaped hole.
  - 2505, https://www.youtube.com/watch?v=aQ__pVuM4DI : two towers of different width and top height.
- **Fishdom 10433 and Gardenscapes 11852** (landscape captures, in the Candy Crush sheet),
  https://www.youtube.com/watch?v=TqDjDg-9CgA , https://www.youtube.com/watch?v=1-NubaVAw_U : outlines
  with bites at different heights on each side, a stepped top, a column of fixed pieces on one side.
- **Matchington Mansion 3000**, https://www.youtube.com/watch?v=MNCY6UwUXp0 , and **Homescapes 9000**,
  https://www.youtube.com/watch?v=AszDqcvEMeE : milestone digits and stacked T rooms. Nothing new.

### Text sources

- Avalon, EA SEED: “Improving Conditional Level Generation using Automated Validation in Match-3 Games”,
  https://arxiv.org/abs/2409.06349 (read in full).
- Volz and others (modl.ai, King): “Capturing Local and Global Patterns in Procedural Content Generation
  via Machine Learning”, https://arxiv.org/abs/2005.12579 (read in full).
- Mugrai and others: “Automated Playtesting of Matching Tile Games”, https://arxiv.org/abs/1907.06570 (read).
- Eckmann, Schiesser, von Mammen: “The Royal Crush: Analysis of Match-3 Mechanics”, CoG 2024,
  https://downloads.hci.informatik.uni-wuerzburg.de/2024-CoG-RoyalCrush.pdf (read).
- Gamigion, “Match-3 level design principles”, https://www.gamigion.com/match-3-level-design-principles/ (read).
- Game World Observer, “Playrix: creating levels and elements for match-3 games”,
  https://gameworldobserver.com/2019/09/27/playrix-levels-elements-match-3 (read).
- Room 8 Studio, “Smart casual: the state of tile puzzle games level design, part 1”,
  https://room8studio.com/news/smart-casual-the-state-of-tile-puzzle-games-level-design-part-1/ (read).
- Wooga, “Tropicats behind the scenes: how a match-3 level is made”,
  https://www.wooga.com/blog/tropicats-behind-the-scenes-how-a-match-3-level-is-made-977a77ca9b4b (read; thin).
- Smashing Magazine, “Design principles: compositional, symmetrical and asymmetrical balance”,
  https://www.smashingmagazine.com/2015/06/design-principles-compositional-balance-symmetry-asymmetry/ (read).
- Seen as search summaries only, not read: Gudmundsson and others, “Human-like playtesting with deep
  learning”, https://www.gwern.net/doc/reinforcement-learning/imitation-learning/2018-gudmundsson.pdf ;
  Lucas and Volz, “Tile pattern KL-divergence for analysing and evolving game levels”,
  https://arxiv.org/abs/1905.05077 ; Khalifa and others on constrained MAP-Elites, https://par.nsf.gov/servlets/purl/10132527 ;
  the AP report on King’s AI playtesting, https://wtop.com/national/2025/05/how-candy-crush-uses-ai-to-keep-players-coming-back-to-its-puzzles/ ;
  Pocket Gamer on Candy Crush blockers, https://www.pocketgamer.biz/crafting-candy-crushs-difficulty-blockers-level-design-ai-and-the-complexity-staircase .
  Claims from these are marked “(summary)”.

### Blocked or empty

- https://gamedev.net/tutorials/programming/general-and-gameplay-programming/procedural-generation-of-puzzle-game-levels-r3862
  returned 403.
- The Pocket Gamer page redirected and was not followed.
- A Bing image search limited to candycrush.fandom.com returned no wiki level images, only video stills.
- No devlog was found that describes a hand-written match-3 board generator. The published work is machine
  learning on large level sets, plus bots for testing.
- Not reached in this pass: Cookie Jam Blast, Bejeweled Stars, Jewel Legend. The first Lily’s Garden query
  returned junk and was rerun.

## 2. Interior block motifs

Override has two kinds of dead cell, and they behave differently. This is the most important thing for a
generator to know.

- **Block `#`**: stops a column. The cell under it is not fed from above, so gravity fills it only from a
  live cell diagonally above it (row above, one column left or right).
- **Hole `o` on a board without `S` marks**: a gap. `above` skips holes, so tiles fall straight through
  and the cell under a gap is fed as if the gap were not there. Matches do not cross it. A gap of any
  shape is fair.
  _Update 2026-12-05: holes are now walls. Nothing falls through one, and the live cell straight under a hole
  spawns, as in the top row. `fills` and `above` follow this; the text above is the old rule._
- **Hole `o` on a board with `S` marks**: behaves like a block for gravity (holes separate regions there).

The fill rule, as one pass from the top row down (checked: it agrees with `check`’s “never gets a tile”
test on 4000 of 4000 random boards with up to 15 % blocks and 15 % holes, no `S`, no teleporters):

> A live cell fills when it is the top of its column, or the cell it pulls from (straight up, through
> gaps) fills, or that cell is a block and a live cell that fills sits diagonally above it.

From it follow the three block rules every motif below obeys (each checked with a failing counter-example):

- **R1, flat underside at most 2 wide.** Under `# # #` the middle cell never fills.
- **R2, at a side wall at most 1 wide.** Under `# #` touching the wall the wall cell never fills.
- **R3, a block mass may only narrow downward.** An upright triangle (`. # .` over `# # #`) fails, the
  same triangle upside down is fair. The earlier rule “a roof may widen by at most one cell per row” is
  this rule seen from the side.

Each motif was stamped on an open 9 x 9 board and run through `parse` and `check`, both mirrors: all fair.
Grids show the motif with one ring of context.

**M1 stud**
```
. . .
. # .
. . .
```
- Play: one fixed cell; breaks rows and columns of four, bends the fall of one column.
- Where: anywhere from row 1 down; 1 to 3 on a board, never as scattered noise (see section 3).
- Fair: the cell under it needs one live diagonal upper neighbour.

**M2 pillar**
```
. # .
. # .
. # .
```
- Play: splits rows locally into two short halves; the columns beside it stay fully fed.
- Where: off-centre; 2 to 4 tall; leave 2 or more live columns between a pillar and a wall or another pillar.
- Fair: only its bottom end matters, as for a stud.

**M3 bar**
```
. . . .
. # # .
. . . .
```
- Play: a shelf; the two cells under it fill sideways, so cascades under it are slower.
- Where: anywhere at least one column from each wall.
- Fair: R1 and R2: 2 wide at most, a live cell beside each end.

**M4 wall stud**
```
# . .
. . .
# . .
```
- Play: bites into the edge columns; repeated at uneven heights it gives an irregular wall (Royal Match 901).
- Where: column 0 or the last column, any row, top row too.
- Fair: 1 wide (R2); the cell under it fills from the second column.

**M5 crate**
```
. . . .
. # # .
. # # .
. . . .
```
- Play: a heavy 2 x 2; reads as furniture. Two crates at different heights make a diagonal (Royal Match 97).
- Where: one column or more from a wall; 2 by 3 works as well.
- Fair: R1 on its underside; never touching a wall with its full width.

**M6 ell**
```
. # . .
. # . .
. # # .
. . . .
```
- Play: a corner that shields a small area from one side.
- Where: anywhere; the foot points away from the nearer wall.
- Fair: foot at most 2 wide in all and not against a wall (an ell whose foot touches the wall fails).

**M7 keystone**
```
. # # # .
. . # . .
. . . . .
```
- Play: a wide roof made fair by tapering; tiles run off both shoulders. Also 5, 3, 1 wide.
- Where: upper half, so the fall round it is seen.
- Fair: R3: each row at least one cell narrower on each side than the row above, down to 1 or 2.

**M8 tee**
```
. # # # .
. . # . .
. . # . .
. . . . .
```
- Play: a roof with a divider; two small bays under the arms that fill sideways.
- Where: upper or middle rows, off-centre.
- Fair: arms 1 cell each side of the stem, stem 1 wide (its end is a stud).

**M9 plus**
```
. . # . .
. # # # .
. . # . .
```
- Play: a compact 5-cell block; holds one tile on each arm.
- Where: on a third line; one per board.
- Fair: as the tee.

**M10 stair**
```
# . . .
. # . .
. . # .
. . . #
```
- Play: a diagonal line; tiles slide along it, a clear flow line.
- Where: 3 to 5 steps, from the upper half toward a bottom corner.
- Fair: always; each cell under a step has a live cell diagonally above on the open side.

**M11 tick**
```
. . . . . . #
# . . . . # .
. # . . # . .
. . # # . . .
```
- Play: a bowl that holds tiles; matches inside it do not drain past it. One arm longer than the other.
- Where: middle rows, at least one column from each wall.
- Fair: the bottom is a bar (R1); the arms are stairs.

**M12 broken wall**
```
. . . . . . . . .
# . # # . # # . .
. . . . . . . . .
```
- Play: splits the board into an upper and a lower part joined by gaps; the lower part gets fewer cascades.
- Where: one row in the middle third; gaps at uneven spacing, one end open.
- Fair: runs of 2 at most, a run touching a wall 1 at most, every gap at least 1 wide.

**M13 stalls**
```
. . . . . .
. # . . # .
. # . . # .
```
- Play: pillars standing on the floor; bays of 2 or more columns between them, fed straight from above.
- Where: bottom rows only; bays 2 wide or more (a 1-wide bay only matches vertically).
- Fair: always (nothing is under them).

**M14 larder (pocket with one entrance)**
```
. . . . .
. . # # .
. # . . .
. # . . .
```
(the right edge is the board’s wall, the bottom its floor)
- Play: a 3 x 3 room in a bottom corner, open through a 1-wide chimney by the wall and one diagonal leak.
- Where: a bottom corner only.
- Fair: roof 2 wide (R1), not touching the wall, so the wall column stays an entrance.

**M15 slot (gap)**
```
. o .
. o .
. . .
```
- Play: a 1-wide gap, 2 or 3 tall; cuts rows, leaves the column fed. The Project Makeover staple.
- Where: anywhere, top and bottom row too; 2 to 4 per board at unmirrored places.
- Fair: always without `S` marks. With `S` marks treat it as a pillar.

**M16 dash (gap)**
```
. . . . .
. o o o .
. . . . .
```
- Play: cuts columns in two for matching while tiles still fall through.
- Where: anywhere; any width. Leave 3 live cells in the row or column beside it so no cell is stranded.
- Fair: always without `S` marks. With `S` marks a dash of 3 fails (checked): then R1 applies.

**M17 window (gap)**
```
. . . .
. o o .
. o o .
. . . .
```
- Play: an inner hole of 2 x 2 to 2 x 3; the board becomes a ring or a C round it.
- Where: off-centre; one large window, or one large and one single-cell gap far from it.
- Fair: always without `S` marks.

**M18 gap hook**
```
. o o o o .
. o . . . .
. o . . o .
. . . . . .
```
- Play: an L or C of gaps; walls off a bay on two sides for matching while it stays fed.
- Where: middle of a square board; arms 3 to 4 long.
- Fair: always without `S` marks.

**M19 edge bite**
```
o . .
o o .
o . .
```
- Play: a notch in the outline. Bites at different heights on the two sides give an irregular silhouette.
- Where: a side wall, 1 to 3 rows tall, 1 or 2 deep.
- Fair: always without `S` marks. With `S` marks its underside obeys R2.

**M20 chamfer**
```
. o o o
. . o o
. . . o
```
- Play: one corner cut as a staircase; the stepped columns still spawn at their own tops.
- Where: one top corner (two different corners count as two motifs). Royal Kingdom 3361.
- Fair: always; with `S` marks every step’s top cell needs an `S`.

**M21 floor step**
```
o . .
o o .
o o o
```
- Play: a slanted floor; columns end at different heights. On drop boards it makes a slope.
- Where: one bottom corner, or the whole floor in steps.
- Fair: always.

**M22 slit**
```
. o .
. o .
. o .
. . .
```
(starting at the top or the bottom edge)
- Play: a partial split: two halves joined only above or below it. One from the top left and one from the
  bottom right give an S-shaped board.
- Where: off-centre, 3 to 5 long, never full height.
- Fair: always without `S` marks; the cell under a top slit becomes the top of its column and spawns.

**M23 awning (teleporter-fed roof)**
```
. # # # # .
. eA eB eC eD .
. . . . . .
```
- Play: a roof of any width; the cells under it are fed by teleporters from elsewhere, so R1 does not apply.
- Where: boards with `S` marks; ingresses on bottom cells of other columns.
- Fair: one egress under every roof cell that has no live diagonal upper neighbour; no gravity loop.

Not usable: a closed ring of blocks with live cells inside and no egress, an upright triangle, any flat
underside of 3, any 1-wide dead-end lane taller than 3 (plays badly, see organ).

One more check result: a single live cell wedged between two blocks under a third (`. # .` over `# . #`)
passes `check`, because it fills diagonally. It can still only match downward. So `check` is not enough
on its own: add the rule “every live cell lies in a run of 3 live cells, horizontal or vertical”.

## 3. Asymmetry: rules that make it look intended

What the later levels do, turned into rules. Symmetry is the genre’s default (Volz and others measured a
median of 100 % left-right symmetry over 504 Candy Crush jelly levels, https://arxiv.org/abs/2005.12579 ;
our own library is 73 % symmetric), so the asymmetric boards need visible order of another kind.

1. **One dominant motif.** One motif of 4 to 10 dead cells carries the board. Everything else is smaller.
   (Gamigion: a level should be clear at first glance, https://www.gamigion.com/match-3-level-design-principles/ ;
   Playrix: every level has a central idea, https://gameworldobserver.com/2019/09/27/playrix-levels-elements-match-3 .)
2. **Place it on a third, not in the middle and not at random.** Anchor columns near w / 3 or 2w / 3, rows
   likewise, or anchor it to an edge or a corner. An edge-anchored shape reads as outline.
3. **Add one counterweight.** A small motif (1 to 3 cells, a quarter to a third of the main mass) in the
   diagonally opposite quadrant. (Royal Kingdom 3601, Royal Match 2019; Smashing Magazine: one heavy
   element is balanced by lighter ones farther from the fulcrum.) Test: the centroid of the dead cells
   lies in the middle third of the board, or all dead cells touch the outline.
4. **Repeat with one variation.** Repeat one motif 2 to 4 times and change one parameter only, in one
   direction: height 1, 2, 4; spacing 2, 3, 4; each copy one row lower. This is translation symmetry in
   place of mirror symmetry.
5. **Align.** All motif edges share a small set of rows and columns, or step by a constant (one column per
   row gives a diagonal). Two motifs that miss a shared line by one cell look like a mistake.
6. **Give the eye a flow line.** Motifs on one diagonal, or an S from a top corner to the opposite bottom
   corner. Gravity adds to it: stairs and keystones show tiles sliding along the line.
7. **Break a symmetry on purpose, once.** Start from a mirrored layout and change one thing: shift one
   side 1 or 2 rows (Royal Match 97), drop one of a pair, lengthen one arm (the tick). Target a symmetry
   score of 0.75 to 0.95: clearly related sides, clearly not equal. The 30 candidates below have a
   median of 0.86.
8. **Different operations on the two sides.** A chamfer top right and a single notch bottom left, not
   two chamfers. (Project Makeover 3016 to 3020, Fishdom 10433.)
9. **No noise.** At most 2 motif kinds per board and at most 4 motif instances. Every dead cell belongs
   to a motif; no lone dead cells except one counterweight stud. Smashing Magazine calls the alternative
   “mosaic” balance: uniform emphasis, no focal point. Volz and others also found that blockers in real
   levels come in groups.
10. **Cut what cannot play.** Remove any live cell outside every run of 3 (Gamigion: an unused part of the
    board can be cut out). Lanes and bays are 2 wide or more.
11. **Keep most of the board.** Dead share 4 % to 20 % for interior-motif boards (the candidates: median
    9 %; the existing library: median 17 %, up to 49 %). Interior motifs work by contrast with open space.
12. **Vary across levels, not only within.** Give each board a signature (motif kinds, anchor quadrant,
    symmetric or not) and do not repeat a signature within the recent window; flip `mirror` on reuse as
    now. Room 8 advises not repeating an idea for at least 50 levels
    (https://room8studio.com/news/smart-casual-the-state-of-tile-puzzle-games-level-design-part-1/ ).

A suggested mix for generated boards, given the owner’s note on symmetry: about a quarter mirrored, half
“balanced asymmetric” (rules 1 to 7), a quarter strongly one-sided (edge or corner anchored, rule 8).

## 4. Teleporter and drop placement on generated boards

Grounded in `above`, `gravity`, `check` and `exitDistance`.

### Teleporters

- **An ingress ends its column.** `above` of the cell under an ingress is `-1`, so that cell is unfed and
  fills only diagonally. Put an ingress on the last live cell of its column: the bottom row, or directly
  over a hole or block.
- **An egress starts a region.** `above(egress)` is the ingress, whatever sits over the egress. So an
  egress belongs directly under a roof (`#`, or `o` on a board with `S` marks) or in the top row. It must
  not be a spawner (`check`).
- **Mark spawners.** A teleporter board marks `S`; then every live top-row cell is `S` or an egress, and
  holes act as blocks (R1 to R3 apply to their undersides).
- **One egress per unfed roof cell.** Under a roof wider than R1 allows, each cell without a live diagonal
  upper neighbour needs an egress. The awning (M23) passes `check` with a 4-wide roof this way.
- **No loops.** Walking up from an egress (through its ingress, on up) must reach a spawner. Generator
  rule: give each region a rank by feed order, spawner-fed regions first; a pair may only lead from a
  lower rank to a higher one, and never from a column back into a cell above itself in the same column.
  `check` reports any loop that slips through.
- **Diagonal slides ignore teleporters.** A teleporter-fed room that touches another room side by side
  leaks tiles diagonally. Separate rooms with a full block or hole column, or accept the leak as part of
  the motif (sidedoor below does).
- **Keep pairs parallel and in order** (iA..iD left to right maps to eA..eD left to right) unless crossing
  is the idea of the board. 2 to 4 pairs, one hop. Long chains are slow to prepare (delta took up to 11 s)
  and a loop-like feed made need swing from 25 % to 270 % (harbor, dropped in the second pass).
- **Three uses on irregular boards**: feed a pocket or roofed bay (sidedoor, awning); join islands (cargo,
  canal exist); chain lanes into a run (snake exists). The first is the cheapest way to get new boards:
  any motif that fails R1 can be rescued by egresses.

### Drops

- **A block top is a floor.** A drop falls like a tile and stops on the first cell with nothing live to
  fall into. On a drop board every block top is a ledge where drops rest until a match-making swap moves
  them. Gaps (`o` without `S`) are not: drops fall through. So generated drop boards should use gaps and
  outline motifs, and at most one stud or bar. Peg boards were dropped twice for balance (stilts, sieve).
- **Drop points go where drops come to rest**: the lowest live cell of a column. A drop point higher up
  takes every drop that passes, which is legal but hides the cells below from drops.
- **Every pit needs a drop point.** Take the floor profile (lowest live row per column). A drop can be
  swapped sideways and then falls if the neighbour column’s floor is lower. So a drop is only stuck in a
  local minimum. Rule: every local minimum of the floor profile holds a drop point, and wide flat floors
  have one at least every second column (`X . X . X`). The second pass found the same from tuning: fewer
  than 3 drop points made prepare slow.
- **Bound the walk.** `check` only asks that `exitDistance` is finite from each spawner. A generator
  should ask more: every resting cell within 2 swaps of a drop point, and the mean `exitDistance` over
  spawners at most about the board height plus 2.
- **No 1-wide lanes over drop points** (comb played at 168 %), and no drop tower 5 wide above d 0.65
  (dumbwaiter).
- **Asymmetric drop boards**: slope the floor toward one side (slipway), or funnel to an off-centre pit
  (spout). Keep spawners on every column top so drops enter everywhere (the default without `S`).
- **`every`**: 3 on open boards, 0 on single-file runs, as in the library.

## 5. Procedural generation techniques

What was found, and whether it fits a 9 x 11 board with 153 hand-made examples and a deterministic,
dependency-free codebase.

- **Constructive stamping plus generate-and-test. Fits best.** Pick a canvas size, stamp 1 to 4 motifs from
  section 2 by the placement rules of section 3, then reject with `check`. `check` costs about 0.09 ms
  per board here and the one-pass fill rule about 3 microseconds, so thousands of tries per board are
  affordable even on a phone. Of 4000 uniformly random boards 80 % passed `check`, which shows that
  `check` is a safety net and not a taste filter: the composition rules must do the designing. No source
  describes this for match-3 directly; it is the standard constructive method and it matches how the
  viewed levels are built from a few furniture-like pieces.
- **Validate with the solver, label with the solver. Fits, we already have it.** Avalon labels each level
  with the median moves of a scripted bot over 30 plays and counts a level valid only when the bot
  finishes inside the move limit; conditioning on that raised valid output from 43.75 % to 51.39 %
  (https://arxiv.org/abs/2409.06349 ). Override’s `prepare` already sets the move limit from `src/bot.js`.
  For generated boards the missing piece is `effort`: the second pass tuned it by hand to
  effort x 90 / ratio. That loop can run in a tool over each generated board and store the result.
- **Offline library over runtime generation. Recommended.** Because effort needs bot runs on several
  levels, and saves must stay stable, the generator is better as a tool that writes boards (rows, band,
  effort, signature) into a data file, tuned with `tools/sim.mjs`, than as code that invents a board when
  a level starts. Room 8 reports that shipped procedural match-3 levels were “either impossible to pass,
  too easy, or just dull”; the three answers are `check`, the bot, and the rules of section 3.
- **Design half, mirror, then break. Fits.** Avalon gets 100 % symmetry by generating only half a board
  and mirroring it in post-processing. Use that for the mirrored quarter, and add one “break” step
  (rule 7) for the balanced asymmetric half.
- **Metrics from the machine learning papers. Fit as filters.** Symmetry score (share of cells equal to
  their mirror cell; Volz and others), pairwise Hamming distance and duplicate checks against the
  existing set (Avalon’s diversity and plagiarism scores), live-cell count against the library’s
  quartiles (Avalon’s tile distribution). The throwaway script used here already compares each candidate
  with all 153 templates in both mirrors.
- **Quality-diversity bins (MAP-Elites, summary). Fits the offline tool.** Bin generated boards by motif
  kind, anchor quadrant, size and symmetry band, and keep the best few per bin. This guarantees variety
  where plain rejection sampling drifts to the easiest motif.
- **Tile-pattern statistics (Lucas and Volz, summary). Optional.** Compare the 3 x 3 window patterns of a
  generated board with those of the hand-made library and reject outliers. Cheap, and it catches noise,
  but it would also reject the new interior-block style, since only 9 templates use blocks. Skip at first.
- **Learned generators (conditional VAE, GAN, Markov random field). Do not fit.** They need hundreds of
  levels, about half of Avalon’s output was still invalid, and Volz and others found that GANs capture
  left-right symmetry only inconsistently and no other global pattern. Their own fix was hand-added
  structure (mirror positions in the neighbourhood).
- **Wave function collapse. Does not fit.** It reproduces local adjacency only; our boards are small and
  live from one global idea.
- **Player-data difficulty models and personas. Do not fit.** Gudmundsson and others predict pass rate
  with a network trained on player data (summary); Mugrai and others evolve MCTS personas
  (https://arxiv.org/abs/1907.06570 ). We have no player data at scale and the greedy bot already serves.
  One cheap idea from King’s practice (summary): count reshuffles per attempt as a warning sign. The sim
  could reject generated boards whose runs reshuffle.
- **Fixed blocks and difficulty.** Eckmann and others found that fixed blockers alone add a modest, fairly
  constant difficulty, and more when combined with removable obstacles. For us: interior `#` motifs lower
  cascades, so they need a lower `effort`, as pillars (0.85) and pachinko (0.45) already show.

Proposed pipeline, in order: size; choose mirrored, balanced or one-sided; stamp the dominant motif on a
third or an edge; stamp the counterweight or the repeats; apply the fill rule and the run-of-3 rule while
stamping; `check` both mirrors; signature and distance filters; bot runs for `effort` and band; store.

For square boards (plan part 1) the same motif stamps can replace or join the five `PATTERNS`: a square
board draws one interior motif set (M1 to M18, gaps and blocks) from the layout stream before blockers are
placed, and `patternScore` then orders blocker cells by distance to the motif, so encrypted cells cluster
round it.

## 6. Hand-made template candidates

30 candidates in the `T(...)` format of `src/layouts.js`: 25 shape and walled boards (18 with interior
blocks or gaps on a full rectangle, 7 outline shapes), 2 teleporter boards, 3 drop boards. All are
asymmetric (`mirror` true). All 30 pass `parse` and `check`, unmirrored and mirrored; no name is in use;
none equals an existing template’s dead-cell mask in either mirror (the nearest is 3 cells away).

Not done: balance. `effort` and the bands are guesses by likeness to existing boards (pillars 0.85,
pachinko 0.45, pocket 0.4). Each needs the harness from the second pass (force it onto levels in its band,
compare need with 8 + 14 d) and `node tools/sim.mjs` before it goes in. Expect breach, larder, sidedoor,
awning and the three drop boards to need the most tuning.

```js
T('offcut', 0.1, 0.6, ['shape'], true, 0.85,
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. # # . . . . . .',
  '. # . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . # . .',
  '. . . . . . . . .',
  '. . . . . . . . .'),
T('flight', 0.2, 0.7, ['shape'], true, 0.8,
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . # . . . . . .',
  '. . . # . . . . .',
  '. . . . # . . . .',
  '. . . . . # . . .',
  '. . . . . . . . .',
  '. . . . . . . . .'),
T('breach', 0.4, 0.9, ['walled'], true, 0.5,
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '# . # # . # # . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .'),
T('bracket', 0.2, 0.7, ['shape', 'tall'], true, 0.8,
  '. . . . . . . .',
  '. . . . . . . .',
  '. . # . . . . .',
  '. . # . . . . .',
  '. . # . . . . .',
  '. . # # . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .'),
T('stalls', 0.2, 0.7, ['shape'], true, 0.8,
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. # . . # . . . .',
  '. # . . # . . . .',
  '. # . . # . . . .'),
T('keystone', 0.2, 0.7, ['shape'], true, 0.8,
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . # # # . .',
  '. . . . . # . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. # . . . . . . .',
  '. # . . . . . . .',
  '. . . . . . . . .'),
T('slots', 0.1, 0.6, ['shape'], true, 0.85,
  '. . . . . . . . .',
  '. . o . . . . . .',
  '. . o . . . o . .',
  '. . . . . . o . .',
  '. . . . . . . . .',
  '. . . o o . . . .',
  '. . . . . . . . .',
  '. . . . . . . o .',
  '. . . . . . . . .'),
T('bites', 0.1, 0.6, ['shape'], true, 0.8,
  '. . . . . . . o o',
  '. . . . . . . . o',
  'o . . . . . . . .',
  'o o . . . . . . .',
  'o . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . o o',
  '. . . . . . . o o',
  '. . . . . . . . .'),
T('chamfer', 0, 0.5, ['shape', 'tall'], true, 0.9,
  '. . . . . o o o',
  '. . . . . . o o',
  '. . . . . . . o',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  '. o . . . . . .'),
T('drift', 0.2, 0.7, ['shape', 'tall'], true, 0.7,
  '. . . . o o o o',
  '. . . . o o o o',
  '. . . . . . . o',
  'o . . . . . . o',
  'o . . . . . . .',
  'o o . . . . . .',
  'o o . . . . . .',
  'o o o . . . . .',
  'o o o . . . . .'),
T('lever', 0.3, 0.8, ['shape'], true, 0.6,
  '. . . . o o o o o',
  '. . . . o o o o o',
  '. . . . o o . . .',
  '. . . . o o . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . o o . . .',
  '. . . . o o . . .',
  '. . . . o o . . .'),
T('hook', 0.3, 0.8, ['shape'], true, 0.7,
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . o o o o . . .',
  '. . o . . . . . .',
  '. . o . . . . . .',
  '. . o . . o o . .',
  '. . . . . . . . .',
  '. . . . . . . . .'),
T('cleats', 0.1, 0.6, ['shape', 'tall'], true, 0.9,
  '. . . . . . . .',
  '# . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . #',
  '. . . . . . . .',
  '# . . . . . . .',
  '. . . . . . . .',
  '# . . . . . . .',
  '. . . . . . . .'),
T('crates', 0.2, 0.7, ['shape'], true, 0.8,
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. # # . . . . . .',
  '. # # . . . . . .',
  '. . . . . . # # .',
  '. . . . . . # # .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .'),
T('racks', 0.2, 0.7, ['shape'], true, 0.75,
  '. . . . . . . . .',
  '. . . . . . . o o',
  '. . . . . . . o o',
  '. . . . . . . . .',
  '. . . . . . . o o',
  '. . . . . . . o o',
  '. . . . . . . . .',
  '. . # . . . . . .',
  '. . # . . . . . .'),
T('dovetail', 0, 0.5, ['shape', 'tall'], true, 0.9,
  '. . . . . . .',
  '. . . . . . o',
  '. . . . . . o',
  '. . . . . . .',
  'o . . . . . .',
  'o . . . . . .',
  'o . . . . . .',
  '. . . . . . .',
  '. . . . . . .'),
T('bobbin', 0.2, 0.7, ['shape', 'tall'], true, 0.7,
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  'o . . . o o o o',
  'o . . . o o o o',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .'),
T('dashes', 0.1, 0.6, ['shape'], true, 0.85,
  '. . . . . . . .',
  '. o o . . . . .',
  '. . . . . . . .',
  '. . . o o . . .',
  '. . . . . . . .',
  '. . . . . o o .',
  '. . . . . . . .',
  '. . . . . . . .'),
T('gavel', 0.2, 0.7, ['shape'], true, 0.8,
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . # # # . . . .',
  '. . . # . . . . .',
  '. . . # . . . . .',
  '. . . . . . . # .',
  '. . . . . . . . .',
  '. . . . . . . . .'),
T('tick', 0.3, 0.8, ['shape'], true, 0.7,
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . # .',
  '. # . . . . # . .',
  '. . # . . # . . .',
  '. . . # # . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .'),
T('larder', 0.4, 0.9, ['walled'], true, 0.6,
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . # # .',
  '. . . . # . . .',
  '. . . . # . . .',
  '. . . . # . . .'),
T('risers', 0.2, 0.7, ['shape'], true, 0.8,
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . #',
  '. . . . . . . . #',
  '. . . . . # . . #',
  '. . # . . # . . #',
  '. . . . . . . . .',
  '. . . . . . . . .'),
T('portholes', 0.1, 0.6, ['shape', 'tall'], true, 0.8,
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . o o .',
  '. . . . . o o .',
  '. . . . . o o .',
  '. . . . . . . .',
  '. o . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .'),
T('slits', 0.3, 0.8, ['shape'], true, 0.7,
  '. . . o . . . . .',
  '. . . o . . . . .',
  '. . . o . . . . .',
  '. . . o . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . o . .',
  '. . . . . . o . .',
  '. . . . . . o . .'),
T('rivet', 0.2, 0.7, ['shape'], true, 0.8,
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . # . .',
  '. . . . # # # .',
  '. . . . . # . .',
  '. . . . . . . .',
  '. # . . . . . .',
  '. . . . . . . .'),
T('sidedoor', 0.4, 0.9, ['teleport', 'walled'], true, 0.6,
  'S S S S S S S S',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . # # #',
  '. . . . . eA eB eC',
  '. . . . . . . .',
  '. . . . . . . .',
  'iA iB iC . . . . .'),
T('awning', 0.4, 0.9, ['teleport'], true, 0.7,
  'S S S S S S S S S',
  '. . . . . . . . .',
  '. . # # # # . . .',
  '. . eA eB eC eD . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  '. . . . . iA iB iC iD'),
{ ...T('slipway', 0.3, 0.8, ['drop'], true, 0.5,
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  '. . . . . . . .',
  'X . . . . . . .',
  'o X . . . . . .',
  'o o X . X . X .'), every: 3 },
{ ...T('grate', 0.3, 0.8, ['drop', 'tall'], true, 0.5,
  '. . . . . . .',
  '. . . . . . .',
  '. o . . . . .',
  '. o . . o o .',
  '. . . . . . .',
  '. . . . . . .',
  '. . o . . . .',
  '. . . . . . .',
  'X . X . X . X'), every: 3 },
{ ...T('spout', 0.3, 0.8, ['drop', 'funnel'], true, 0.5,
  'o . . o o . . . o',
  '. . . . o . . . .',
  '. . . . . . . . .',
  '. . . . . . . . .',
  'o . . . . . . . .',
  'o o . . . . . . o',
  'o o o . . . . o o',
  'o o o X . X X o o'), every: 3 },
```

Notes on the candidates:

- **Interior blocks**: offcut (ell plus stud on the diagonal), flight (stair), breach (broken wall),
  bracket (ell), stalls, keystone (plus a pillar as counterweight), cleats (wall studs at uneven heights),
  crates (two crates two rows apart), gavel (tee plus stud), tick, larder (pocket), risers (pillars of
  height 1, 2, 4 rising to the wall), rivet (plus and stud).
- **Interior gaps**: slots (Project Makeover style), hook, dashes (three dashes on a diagonal), portholes
  (window and a single gap), slits (S-shaped partial split).
- **Outline**: bites, chamfer (one corner and one floor notch), drift (a body that steps right as it goes
  down), lever (two towers of different height joined by a bridge), racks (two bites on one side, a pillar
  low on the other), dovetail (notches at different heights), bobbin (band, off-centre neck, band).
- **Teleporters**: sidedoor (a walled room low on one side, fed from the bottom of the three columns on
  the other side), awning (M23).
- **Drops**: slipway (stepped floor, a drop point on each step and every second flat cell), grate (gaps
  only, drops fall through), spout (uneven battlements over an off-centre funnel).

Three drawn candidates were left out as too close in idea to existing boards, although they pass:
wedge (landslide), crank (zed), pennant (boot).

## Summary for the generator

1. Blocks and gaps are different tools. Gaps (`o`, no `S` marks) are fair in any shape and are the safe
   default for interior variety; blocks need R1 to R3, and a one-pass fill rule predicts `check` exactly.
2. Asymmetry reads as intended when one motif dominates, sits on a third or an edge, has one small
   counterweight on the diagonal or repeats with one changing parameter, and no dead cell is left alone.
3. Build the generator as an offline tool: stamp, `check`, filter by signature and distance, then let the
   bot set `effort`. `check` is cheap (0.09 ms) but passes 80 % of random noise, so it cannot be the
   only judge.
