# Architecture

How the code is built: modules, state, algorithms and the UI's moving parts. Game rules and
design decisions live in the specs under `docs/superpowers/specs/` (the core loop spec wins on
rules, the visual overhaul spec on looks); setting and fairness in `docs/HANDOVER.md`. Keep
this file in step with the code.

## Core (`src/core.js`)

Sections are marked `/* ---------- name ---------- */`. `S` is a plain, JSON-safe attempt (shape in
the spec): `n` board side (7..9), `k` colours, `types` glyph slot per colour, `grid` (tile or
null, index `r * n + c`), `enc` (encrypted hits left per cell), `goals`, `moves`, `limit`,
`need`, `seed`, `salt`, `drop`, `deal` (which seeded board), `pick` (set by the UI), counters `spawns`, `shuffles`, `ids`, and `nice` (helpful refill on for the
player, off for the bot). A tile is `{ id, t, s, lock }`; `s` is `null`, `'h'`/`'v'` (worm),
`'b'` (logic bomb), `'r'` (rocket) or `'z'` (zero-day, `t === -1`); `lock` is a firewall. A drop tile is
`{ id, t: -1, s: null, lock: false, d }` (`d` its kind, `0..DROP_KINDS - 1`, `DROP_KINDS = 3`; `isDrop(x)`).
Optional static layout (absent on square boards and old saves): `cell` (per cell `0` live, `1` hole,
`2` block; `dead(S, i)`) and `spawn` (`[{ i, d }]`, `d` drop kind or `-1`; `isSpawner(S, i)`, which
without `spawn` means every live cell in the top row or straight under a hole). A dead cell never holds a tile, never fills and is
never matched; blasts pass over it. A hole is a wall: nothing falls through it (`above` is `-1` under one, without marked spawners the cell under it spawns); with marked spawners a hole
separates regions, each fed by its own spawners or teleporters. `tp` (`[[ingress, egress]]`): one-way teleporters; `above(S, egress)`
is the ingress and `above` of the cell below an ingress is `-1`, so `gravity` with `pending` and `canFall` follow them while
diagonal slides, matches and blasts keep to board adjacency. `validSave` checks all three when present
(a dead cell must be empty; spawners and teleporter cells are live, a spawner cell appears once, a
teleporter cell once across all pairs, pairs are complete). `exit` (drop point cells, live, each once) and
`drops` (`{ every, wait }`: a drop every `every` moves, `wait` counting moves since the last one; `every: 0`
means the next comes once no drop is on the board) are optional too, and so is `entry` (drop entry cells, live;
set with `drops`); `validSave` checks them, drop tiles and drop goals `{ kind: 'drop', d, need, got }`. `fromSave` gives a
save with `drops` but no `entry` (from before drop entries) every spawner as an entry.

- **random**: `mulberry32`, `hash`, `rngFor`. No `Math.random` anywhere in `src/`.
- **matching**: `findGroups` merges horizontal and vertical runs of 3+ and 2 x 2 squares of one colour
  (`{ sq: true, cells }`) that share a cell into one group; encrypted cells, empty cells, zero-days and drops
  never match. `specialOf(group, swipe)` looks at the line runs first: 5+ run makes a zero-day, an L or T (a
  horizontal and a vertical run) a bomb, a run of 4 a worm along the swipe (or its own direction); else a group
  with a square makes a rocket. `spotOf` puts it on a swapped cell, else the crossing (bomb), else the square's
  top-left cell (rocket), else the middle of the longest line. `lineAt` (used by `swapLegal`, `setsUp` and
  damping) also counts a square; `fillBoard` deals no square; with 2 colours a cell can rule out both (a line of each to the left and above), and the fill then starts over. `swapLegal(S, a, b, free = true)` needs a match, or a special.
  A swap with a drop is legal when the other tile lands in a line, or is a worm or bomb (it fires); a zero-day
  needs the line; drop with drop never. With `free` (default) a drop swapped with a plain tile is always legal and,
  without a match, settles (gravity runs, then the cascade) for a move. `validMoves(S, free = false)` passes it on:
  `move` uses `swapLegal`'s free default, the bot uses `validMoves(S, true)`, the hint and `hasMove` are strict, so a
  board with only drop swaps left still reshuffles.
- **move**: `move(S, a, b)` returns `{ ok, steps }`. `a === b` taps a worm, bomb or rocket: it fires in place for one
  move (a `wave` from that cell, gravity, cascade at chain 2); a zero-day, a locked or a plain tile is not ok. Steps are `swap`, `back`, `combo`,
  `convert`, `wave`, `fall`, `recolour` (late cascade: `tiles: [{ id, t }]`), `exit`, `shuffle` (contract in the plan). Flow: swap; a drop swapped with a plain tile is always legal and, without a match, settles (gravity) for a move; a drop swap
  with a match resolves as the other tile's match (no combo), or fires the worm or bomb like a lone special swap; a lone special (worm, bomb or
  zero-day; the zero-day takes the other tile's colour) swapped into a match joins that match's first wave (so the
  special it makes survives); any
  other swap with a special is a `combo` then cascade; a plain match spends the move and cascades; no match swaps
  back and costs nothing. After a cascade, if goals are not met and moves remain but no move
  exists, `reshuffle` runs.
- **gear**: `applyGear(S, gear)` takes `[{ id, n? }]` (from `gearFor` in `deck.js`). `worm`, `bomb`, `rocket`
  and `zero` each turn one random plain tile (no special, drop or firewall, cell not encrypted) into that special,
  keeping its colour (a zero-day gets `t: -1`), so no match appears; seeded by `rngFor(S.seed, 37, k)` per item,
  worm direction too. `moves` adds `n` to `S.moves` and `S.limit`; `S.base` keeps the limit from before the gear
  (the bot's). Fewer plain tiles than items: the rest is skipped. It returns the ids it applied (`moves` always
  applies) and `S.gear` records them; `GEAR_IDS` lists the gear ids (`validSave` checks `gear` and `base` with it,
  `deck.js` offers from it).
- **tools**: `tool(S, kind, a, b)` returns `{ ok, steps }` like `move` and never spends a move; it refuses with no
  change at 0 moves or after a win. `hammer` on a tile that is not a drop, or on an encrypted cell, runs a one-cell
  `wave` (a firewall is only unlocked, an encrypted cell loses a layer, a special fires), then gravity and a
  cascade at chain 2. `swap` takes two movable neighbours (drops too, firewalls not), swaps them and resolves
  through `resolve`, the body `move` uses, without paying; a swap that resolves nothing stays (no `back`), and
  gravity then lets a drop swapped onto a drop point leave. `shuffle` is `reshuffle`. Afterwards, as after a move,
  the free reshuffle runs when the level is not won and no move exists.
- **combos**: `ww` row and column, `bw` three rows and three columns, `bb` 5x5, `zw`/`zb`/`zr`
  zero-day with a worm, bomb or rocket converts every tile of that colour into worms (random h or v),
  bombs or rockets, then fires them, `zz` clears the board. With a rocket (the kind names it first):
  `rr` fires 8 rockets from the dragged tile's cell, `rw`/`rb` fire 3 and set off a worm (h or v by
  `rngFor(S.seed, 23, S.spawns, target)`) or a 3x3 blast at each target; each of their flights carries `s`
  (`h`, `v` or `b`), what goes off there. Zero-day with a plain tile clears that colour.
  When two swapped specials also land in a match, `combo` adds the match to its wave through `collect` (shared with
  `cascade`): it clears, cracks its neighbours and makes its special, which is placed after the clear.
  A zero-day fired by a blast clears a random colour still on the board (seeded by its id).
- **wave**: fires specials in a chain (each id once), cracks encrypted cells (one hit per fired
  area covering it, plus one if it neighbours matched cells or a zero-day's tiles; `cracked` holds one entry per hit
  with the hp left and its depth `d`), unlocks firewalled tiles (a firewalled tile hit is unlocked,
  not cleared), clears the rest and counts goals, then places the new specials. A special
  created on a cell whose firewalled tile was only unlocked consumes that tile: it appears in
  the wave's `cleared` and counts for the tiles goal. No wave clears a drop (blasts and zero-days pass it
  by; a zero-day's random colour is never a drop's). `depth` (only when a special fired) maps a cell to how many
  specials deep it was hit: a cell a special at depth d blasts gets d + 1, the match itself is 0 (absent); each crack
  pops at its own hit's depth.
- **rockets**: a fired rocket hits `rocketTargets(S, from, 3, cells)` (exported): distinct cells, never dead,
  a drop, empty and not encrypted, the rocket's own cell or one the wave already clears (`cells`); an encrypted
  cell stays a target while it has more layers than the hits it already gets this wave (blasts so far, plus one if it
  neighbours the match: `taken`). Each rocket draws on its own, pick by pick: a group by weight, then a cell in it
  (`rngFor(S.seed, 19, S.spawns, from, k)` for pick k). Groups: boxes while a crack goal is open (4), cages while a
  firewall goal is open (4), tiles of the colour of an open tile goal (4, one group per goal), the cell under a drop
  while a drop goal is open (4), other boxes and cages (1), plain tiles (0.25; `ROCKET_W`). A tile goal counts what
  the wave already clears (`cells`, earlier picks) and stops attracting once that covers it; a goal-colour tile under
  a drop sits in the tile-goal group. Fewer candidates, fewer targets. Targets join the wave like a blast's cells (cleared, unlocked or cracked one layer; a special hit
  fires). Rockets ignore board adjacency (they fly over holes, blocks and teleporters). A wave step with
  rockets carries `rockets: [{ from, to }]` (combo flights first), for the UI.
- **gravity** (exported): passes until stable, bottom row first: an empty live cell takes the tile from
  `above(S, i)` if movable, else spawns with `spawnColour` if it is a spawner, else fills diagonally
  once nothing in its own column can still fall into it (straight falls first; `pending`: going up via `above`
  through empty cells and teleporters, the first thing met is neither a movable tile nor an empty spawner,
  a walk bounded by `n n` steps so a teleporter loop ends it). A source that can fall straight itself (the
  cell that pulls from it is empty, `canFall`) is never taken sideways. Dead cells count as occupied when choosing a diagonal source, and a tie alternates sides by pass and row (no side bias); a source downstream of the empty cell is skipped: a tile leaving that cell could come back round to it (falling straight, through teleporters or sliding diagonally), so taking from it would cycle the same tiles through a teleporter forever. Without teleporters everything flows down and nothing is skipped. At most
  `8 n n` passes, so a teleporter loop (templates must not have one) cannot cycle a gap forever.
  Per settle it caches `above` and the spawner test per cell (they cannot change while tiles
  fall), which keeps long teleporter chains (the snake) cheap. Drops fall like tiles (diagonal slides too).
  After every pass that moved something, and again when a pass settles (gravity not calm), every drop on a
  drop point leaves, so a drop goes the moment it lands: an
  `{ k: 'exit', i, id, d, points, got }` step, its goal counts, `SCORE.exit` added flat (no chain factor),
  then gravity goes on and refills the cell. A spawner spawns a drop instead of a tile when one is due
  (`dropDue`: only on a drop entry (`S.entry`), by `S.drops` (a drop only while fewer than `S.drops.max` are on the board; `max` absent: 1 with `every` 0, unlimited otherwise, for old saves), of a kind the spawner allows, the first drop goal that still needs more than
  the drops of its kind on the board); the drop goes to one of the empty entries allowing its kind, evenly (each in
  turn takes it with chance 1 / those still empty); a spawned drop resets `wait`. `move` adds 1 to `wait` per spent move.
  Roofed pockets stay empty. Encrypted cells and firewalled tiles never move. Damping at settle time:
  each tile spawned in a gravity call that ends up in a line keeps its colour with chance `DAMP` (0.2),
  else is recoloured (seeded) to a colour that makes no line (kept if none exists), and their spawn records are patched. Player and
  bot share it, so the bot-set limits cover it.
  Cascades always end: `WAVE_CAP` (30). From the 30th wave of one resolve on, `S.late` is set during gravity and damping
  never lets a line survive, may also recolour old plain tiles and specials that sit in a line (in up to 20 passes, so a boxed-in
  tile frees up when its neighbours change), and reports those in one `recolour` step (`tiles: [{ id, t }]`, the UI sets the
  sprite colour). Spawn records are patched as before. Normal 5-colour play never gets there (sim unchanged); it is for 2 and 3 colours.
  A guarantee, not luck: tiles still in a line after the passes are set to parity colours `(r + c) % 2` (no line of 3 or square of 4),
  first those in a line, then every recolourable tile on the board (firewalled tiles, zero-days and drops stay). The finale's
  calm cascades are capped the same way, and one finale burst stops after `FINALE_WAVES` (120) waves (20 on 2 colours). The UI plays waves past the
  3rd faster (`animate`: speed factor `1 + 1.5 (wave - 3)`, at most 16, on waits and tile motion), so a capped move stays
  about 4 to 5 s in desktop Chromium (the earlier `1 + (wave - 5) / 1.5`, at most 8, took 9 s for 30 waves on a 2-colour 8 x 8).
- **refill** (here, not in `levels.js`, to avoid an import cycle): `REFILL = { A: 1.5, B: 0.5, M: 2, S: 2 }`.
  `pressure(S)` is 0 when goal progress keeps pace with moves used, up to 1 when far behind (0
  without a limit). `setsUp(S, i, t)` is true when colour t at i makes a near pair without a
  direct match (no free cascades). `refillWeights` start at 1; with `nice`, +`A` + `M * pressure`
  for a colour that sets up a pair, +`B` for a colour a tiles goal still needs, plus up to +`S` as that colour's tiles on the board fall short
  of `min(still needed, tiles / k)` (none left: +`S` in full), so a goal colour cleared off the board comes back. Weights only
  ever add; the only thing against the player is the shared settle-time damping (see gravity). `spawnColour` draws from `rngFor(S.seed, 7, S.spawns++)`.
- **reshuffle**: seeded shuffle of movable tiles (drops stay put) until there is no match and a move exists;
  after 200 tries it also redraws plain colours (400 max).
- **score**: `SCORE = { exit: 200, tile: 10, crack: 20, unlock: 30, create: 50, fire: 50, zero: 100 }`.
  `pointsOf(step, chain, k = 5)` sums a wave's cleared tiles, cracks, unlocks, created and fired specials
  (a fired zero-day at `zero`), times the chain factor: the wave's place in the cascade (1 for the
  move's first wave), capped by colour count, times a colour score factor, rounded. `BY_COLOURS` gives
  `[cap, factor]`: 2 colours `[1, .15]`, 3 `[2, .4]`, 4 `[3, .6]`, 5 `[5, 1]`, 6 `[5, 2]`, so few-colour
  (overload) levels, which cascade far more, score and pay about like normal ones and 6-colour levels the most.
  Exits stay a flat `SCORE.exit`. Each wave step carries `points`; `S.score` is the total
  (a save without it loads as 0). The score never decides win or loss.
- **finale**: `finale(S)` (precondition `won(S)`) sets `S.spare` to the moves left and `S.moves` to 0,
  then returns `{ steps }` starting with a `{ k: 'finale' }` marker: every special on the board fires
  (a wave, then gravity and cascade, repeated until none is left, 500 rounds max), then the spare
  moves go in rounds of up to `FINALE_BATCH` (5): each round turns that many distinct seeded random
  plain, unlocked tiles (never drops) into bombs (1/3) or worms (h or v) with one `convert` step (`spent` = the
  moves it uses) and fires the board again. From 5 colours its gravity is calm (no settle-time damping), so lucky
  lines are allowed, and its matches make specials. With 4 or fewer colours its gravity is damped and its matches
  make no specials (`cascade`'s `make` false), so a round settles in a few waves; on 2 colours a burst also
  stops after 20 waves; drops stay (no exits, none due once won). All of it scores; the result is fixed when the level is won.
- **saves**: `validSave` (version `v: 1`), `toSave`, `fromSave`; an invalid save is dropped.


## Levels (`src/levels.js`)

- Chapters of `CHAPTER` = 30 levels. `difficulty(level)` ramps over the chapter from a base
  (`min(.25, .05 * (chapter - 1))`) to .85, +.1 on every 5th level, -.1 on the level after
  (`breather`). Encrypted cells from `ENC_FROM` (4), firewalls from `FW_FROM` (7).
- `overload(level)`: about 1 breather in 3 from `SHAPES_FROM` (`hash(level, 41) % 3 === 0`) is an overload level.
- `paramsFor(level, fails, drop)` gives `{ d, k, over, w, h, n, enc, hp, fw }`: colours (stream `hash(level, 1, 11)`, so the
  other draws stay) on an overload level 2 (1 in 5), 3 (3 in 5) or 4; else 6 when d > .8, else 4 on 1 level in 3 in
  chapters 1 and 2 and 1 in 5 later, else 5; from the 6th fail one fewer, at least 2 (fails 1 to 5 never change it); plain board a rectangle `w` x `h` (5 to `MAX_W`, `MAX_H`; `n` = max) (tall ones about the old square's area, 7..9 by difficulty and `hash(level, 1)`), shaped by `hash(level, 1, 7)`: 30 % square, 45 % tall,
  25 % wide (always 9 wide, 5 to 7 high, 45 to 63 cells; `hash(level, 1, 10)`), tall 1 or 2 off the side (`hash(level, 1, 8)`); from level 11 (`SHAPES_FROM`) 1 plain board in 4 (`hash(level, 1, 12)`) is very tall instead: 7 to 9 wide, 11 to 13 high (`hash(level, 1, 13)`, `(…, 14)`), with 12 or 13 rows counting as effort w * h / `TALL_CELLS` for tile goals (not overload, which scales by cells already) and 1.4 x the encrypted cells; encrypted cell count, hits and firewall count scale with `d`.
  `drop` lowers `d` (the bot's easing). Tune by playtest.
- `boardFor(level, fb, tags)` picks the board from `level` only (stream `rngFor(level, 31)`, so the
  older streams keep their draws): `{ kind: 'square', pattern }` or `{ kind: 'template', name, mirror }`.
  Square only before `SHAPES_FROM` (11, a breather, always a template); after it a template with
  chance .5 rising to .8 over the chapter, from those whose band holds `difficulty(level)`.
  Templates tagged `teleport` wait for `TP_FROM` (16, a breather, always a teleporter template), `drop` for `DROP_FROM` (21, a breather, always a drop template). Every 5th level
  prefers the tags `walled`, `split`, `funnel` (or the given `tags`). Before that, on an own pick (no `tags`): a drop slot
  (`DROP_SHARE`, stream `rngFor(level, 32)`) prefers `drop`; else, from after `TP_FROM`, a teleporter slot (`TP_SHARE` .5,
  stream `rngFor(level, 33)`) prefers `teleport` without drop boards (overload levels keep them), so the drop share stays.
  Then a tall slot (`TALL_SHARE` .2, stream `rngFor(level, 34)`) keeps only boards of 11 to 13 rows when the pool has
  any. Priority: overload, box field (replaces the template afterwards), drop, teleporter, the rest. Measured over
  levels 1 to 300 (2026-12-21): teleporter boards 21 % of levels from 16, boards of 11 to 13 rows 25 %, drop boards
  13 % of levels from 21. `fb` 1: a template of a lower
  band (smaller `dMin`), or the easiest one, among templates with the same drop-ness (a fallback never
  adds or removes a drop goal); `fb` 2: square.
- Pick rules (`pickBoard`), from `SHAPES_FROM` on:
  - A plain slot takes, half the time, an interior board (tag `interior`) of exactly `paramsFor(level).w x h`
    when one fits its band; otherwise the plain board.
  - A template slot takes a hand-made board with probability 1/3, else a generated one (tag `gen`); the other
    pool when one is empty. Tag-forced picks (`TP_FROM`, `DROP_FROM`, every 5th level) and `fb` 1 fallbacks use both pools; `forceBoard` (the tuner) pins one board and skips picking.
  - From `FIELD_FROM` (26) a template slot (fb 0, default tags) becomes a box
    field (tags `field` and `gen`; the hand-made `checker` is a test fixture and never picked) when a draw appended to the stream is below 1 / 3 (.5 on
    every 5th level), picked in band from its own `fresh` window. Fields are never forced by tags and never an
    `fb` 1 fallback (that keeps the template the slot would have had). The pure checker fields (sig shape `full`,
    texture `checker`) are a pool of their own: a further draw appended to the stream takes them 1 in 3 when any
    is in band (always when no other field is), each pool with its own `fresh` window; a field already among the last
    `WINDOW` picks of its pool is never picked (a pool is one or two fields at some `d`, which `fresh` would repeat), and
    with none left the slot keeps its template (about a third of the field
    levels in 26 to 500). The template a field replaced still counts:
    `boardFor` caches it in `base` next to `picks`, and the template and interior windows and the flip history
    read `base`, so every non-field level keeps the board it had before fields (`tests/fixtures/boards-before-fields.json`).
    About 38 field levels in 1 to 300, 76 in 1 to 500. A field needs `d` inside its band like any template, so a
    level whose `d` no field's band covers (often a chapter opening, at low `d`) gets the template instead. Accepted
    trade-off: a flippable template whose slot a field took flips in `base` without being shown, so its next use
    can show the same side as the use before.
  - A board is not picked again within `WINDOW` (50) picks of the same slot kind (template, interior or field),
    and no shape signature repeats within `SIGS` (10), where the pool allows. A thin pool still falls back to the
    other rule: the pool minus the last picks, at least one board stays.
  - A flippable template flips side on each use. This needs the earlier levels' own boards, so `boardFor` fills a
    module cache `picks` (and `base`, the same without fields) in level order (fb 0, default tags) and reads it.
  - A pick that would still repeat one of the last two template boards (a thin pool at low difficulty) gives a
    square board instead (not on spikes, `TP_FROM` or `DROP_FROM`).
  - Measured over levels 1 to 500 on `base` (the sequence without fields, before fields existed): 95 plain, 81 interior, 177 hand-made and 147 generated picks (the rest are
    squares, and levels before `SHAPES_FROM`). Interior share of plain slots from level 11 to 500: 49 % (81 of 166).
    Median gap before a board repeats, in picks of its slot kind: template 96, interior 62; plain squares
    (few patterns) 3. Reproduce with a throwaway script over `boardFor`.
- `makeAttempt(level, fails, salt, drop, deal, fb)`: the board comes from `boardFor(level, fb)`; a
  template sets `n`, `w`, `h` (over `paramsFor`'s), `S.cell`, `S.spawn` and `S.tp` (when it has pairs). A plain
  rectangle gets `S.cell` with padding holes (right of `w`, below `h`); a plain square gets none. Plain patterns,
  pairs, firewall spots and the at most `w - 2` encrypted cells per row stay inside `w` x `h`. A template with
  drop points also sets `S.exit`, `S.entry` (the layout's drop entries), `S.drops = { every, wait, max }` (`every` is the larger of the template's and `dropPlan`'s 2, `max` 2, or 3 from d 0.5; `wait` starts at
  `every`, so the first drop comes with the first refill, or 0 when the template places starting drops,
  which replace the dealt tiles on their cells), and one drop goal per kind, first in `goals`: the kinds its
  kind-limited spawners and starting drops name, else one kind (two from d 0.7) chosen by level. Their
  `need` comes from `dropPlan(d, effort, kinds, over)`: 3 to 8 drops in all by difficulty and effort (8 to 12 on an overload level), at least 2 per kind with two or more kinds. With two drop kinds there is no firewall goal, with three no encrypted cells,
  and a tile goal comes only when fewer than three goals stand (with chance .5, one colour), so a level keeps
  at most three goals. `S.board` is the template name,
  `square`, `tall` or `wide` for a plain board (`<shape>:<pattern>` with blockers). Blockers (encrypted cells, firewall
  spots) and goals depend on level, salt and drop; tiles on `deal`, not on fails, so a deal is
  the same board on every retry until easing drops a colour. Square blocker patterns (encrypted
  cells in mirrored pairs from row 2, at most w - 2 per row): `pairs` is the old random placement,
  `ring`, `wall` (a middle row), `cross` and `diagonal` (an X) fill the cells nearest the shape
  first, with jitter from the layout stream; firewalls are random from row 1. Square levels without
  blockers draw exactly as before. On a template blockers go only on zone cells that are not
  spawners, in a shuffled order, at most w - 2 encrypted per row and at most a third of the zone in all
  (a packed pocket stalls). The counts from `paramsFor` are scaled from its `w * h` board to the
  template's live cells and by the template's `effort`, which also scales the tile goals: boards with
  few cascades (wall, pocket, split) or few cells (notch) get less to do, tuned with the sim to the
  effort target `8 + 14 d`. A template level whose blockers number under `n` always gets a tile goal. The tile goal is decided before the fill; a level without one (rockets favour open goals, so it would end early) gets one layer more on every encrypted cell (up to 3) and, without drop goals, twice the firewalls.
  In a small zone (under `2n` cells, a walled pocket) encrypted cells take one
  hit: few matches reach such a zone, and the bot only values a crack once it breaks. Goals use the
  fails-0 colour count for their size, and goal colours never include the colour that easing
  drops from the 6th fail (goal slots below `max(2, k - 1)`). Goal kinds are decided first and blockers are placed only with their goal
  (no crack goal, no encrypted cells; no firewall goal, no firewalls); level `FW_FROM` always gets a
  firewall goal. Tile goals are `GOAL` (1.8, raised from 1.2 when rockets made goals faster) times the base size
  `effort * (15 + 25 d)`, times `KGOAL[k]` for the fails-0 colour count (fewer colours cascade more; 5 is 1, calibrated with
  the sim so 4-colour levels keep the median ratio). An overload level (`S.over`, never on `TP_FROM`, `DROP_FROM` or `FIELD_FROM`) places no
  blockers; its goal is one tile goal of `effort * live cells * OVER_GOAL[k]` (tiles per live cell by colour count:
  2 colours 15, 3 colours 3.2, 4 colours 0.8, so the bot needs about 5 to 10 moves; 999 at most, the save's limit), on a box field that plus the whole
  field (crack and cage goals), on a drop board the drops only. Its move limit is the bot's plus `OVER_SPARE` (3, `bot.js`). Goal kinds: `crack` (all encrypted cells), `firewall`, `tiles` (one
  colour, or two at 60% each on harder levels). Tile goals show in `goalColours(level)` (`levels.js`): the colour
  slots in `S.types` are remapped (the deal is unchanged) so neighbouring levels never share a goal colour; odd
  levels draw two colours freely, even levels draw from what both odd neighbours leave.
  Box fields (templates with `b1`..`b3` or `c` cells, tag `field`) skip all of the above placement: boxes go
  exactly where drawn with the drawn layers, cages are the drawn `c` cells, locked after the fill. No caps, no
  `p.hp`, no count scaling, no extra layer or firewalls on a level without a tile goal. A field level's goals come
  from one draw of the goal stream, taken where other boards draw whether they get a tile goal (so no other
  board's draws move): below .6 a crack goal (every box) and a firewall goal (every cage, when there are any),
  below .85 those plus one tile goal, else only one tile goal (sized as on other templates, never the two-colour
  split); then the boxes and cages stay as obstacles. A field whose teardown (box layers plus cages) is below the
  level's effort target `8 + 14 d` gets the tile goal whatever the draw (no extra draw), since `effort` scales only
  that goal. Fields are not in `OPEN`; they come up through their own run slot (see board picking above) or
  `forceBoard`.

## Generated boards (`src/generated-boards.js`, `tools/`)

- `src/generated-boards.js` is data: 738 boards named `g-<number>`, tag `gen` (also `interior`, `shape`, `teleport`,
  `drop`, `journey`, `tall`), in the `T(name, dMin, dMax, tags, mirror, effort, ...rows)` format as an array of entries that
  `layouts.js` turns into templates. The header line `// last: N` is the highest number ever issued.
  The file is append-only: a rerun keeps every entry and only adds new ones; a dropped board's name is never
  reused. It is in `SHELL` and under about 250 KB.
- `node tools/gen-boards.mjs [--seed N] [--stop-after N]` runs the generator (`tools/boardgen.mjs`) into a
  distinct, binned library (check both mirrors, fill rule, every live cell in a run of 3, at most 2 motif kinds
  and 4 motif instances, interior dead share 4 to 20 %, Hamming distance to every other board above a threshold)
  and rewrites the file with provisional bands and efforts. Kinds: half interior, then shape, teleport, drop and
  journey; half of the non-interior boards take a tall size (11 rows or more) of the hand-made boards. Journeys
  and tall boards never wait for the interior share (about 60 % for the others). Boards of 11 rows or more get tag
  `tall`.
- A journey (kind `journey`, tags `gen teleport journey`, plus `drop` with drop points) cuts the canvas with 1-wide
  hole lines (guillotine cuts, each section at least 3 x 3) into 2 to 4 sections (4 only from 11 rows). The first
  section touches the top edge and has the spawners; each later one, in a random order, is fed from the floor of
  the one before by 2 to 4 teleporter pairs on its top row (its whole top row when 4 wide or less, else spawners
  beside them), 8 pairs at most. With drops the next link's ingresses sit over the columns the last egresses fall
  down, the drop points sit on the last section's floor under its egresses, and a board whose drop entries are not
  all in the first section is redrawn. Sig `journey:<cuts>:<sections>:<drop|plain>`.
- `node tools/tune-boards.mjs [--fields] [--names a,b] [--resume] [--dry]` sets each board's `effort`, `dMin` and `dMax`
  with the bot: it forces the board onto up to 15 levels of its band (`forceBoard`), scales `effort` by
  90 / mean ratio for up to 3 rounds, and drops a board whose mean ratio is outside 70 to 130 %, whose
  `prepare` takes over 3000 ms, or that reshuffles in 2 of 3 bot games. In difficulty order, the longest run of
  samples within 60 to 140 % sets the band: an end keeps its provisional value when the run reaches the outermost
  sample, else it is cut at the run's last passing sample, so a failing side moves the band away from it. A generated board starts each tuning from its
  kind's provisional band (`BAND` in `tools/gen-boards.mjs`; a field from 0 to 1), not its tuned one: before 2026-12-22 a
  retune started from the tuned band and could only narrow it. Even so, a full retune on the 2026-12-22 rules cut most
  bands (the samples fail at high `d`), so fewer generated boards are in band, hand-made boards fill the slots, and the sim
  got worse (74 levels of 1 to 300 outside 70 to 140 % instead of 51); that retune was not applied. Progress lives in
  `tools/.tune-state.json` (gitignored); `--resume` continues it and skips names already in it, so remove a
  name from the file to retune it. Always pass `--resume`: a run without it rewrites the state file with only
  the names it tunes. A full run takes hours. `tools/tune-all.sh [--fields] [--names a,b] [N=4]` runs N shards in parallel and merges them;
  shards share the cores, so their prepare times run long, and a board a shard dropped only for its
  prepare time (and not already in the merged state) is tuned again alone before the merge. On the 4-core, 8-thread
  laptop (2026-12-22) 4 shards beat 8: the 154 fields took 11 min with 4 (1 board re-tuned alone) and 28 min with 8
  (55 re-tuned alone); the 738 boards took 80 min with 4 (55 min in shards, 49 re-tuned alone in 25 min). `--fields` tunes the box fields instead and writes
  `src/generated-fields.js` with `tools/gen-fields.mjs`'s renderer (same header and `last:`): their levels start at
  `FIELD_FROM` and their band starts at 0 to 1 instead of the provisional .3 to 1, so a field the bot balances at
  low `d` also reaches chapter openings. A field's `effort` only scales its tile goal (the teardown goals come
  from the boxes and cages drawn), so a field whose teardown alone is too much gets dropped (one with too little
  always gets a tile goal, see goals above). Hand-made fields
  (`checker`) are only reported. Field and board names (`f-`, `g-`) share the state file without colliding.
- Balance after tuning: `node tools/sim.mjs 1-300` gives median ratio 100 %, no fallbacks, prepare at most
  2.7 s. A few single levels of a generated board sit below 70 % (one bot sample; the tuned mean is 85 to 95 %).

## Generated box fields (`src/generated-fields.js`, `tools/`)

- `src/generated-fields.js` is data: `FIELDS`, 154 box fields (150 generated and 36 pure checker fields; the tuner, `tools/tune-boards.mjs --fields`, dropped 32) named `f-<number>`, tags `gen field`, in the same
  entry format as `GENERATED` (provisional band 0.3 to 1, effort 1, `every` 0), sig
  `field:<lanes>:<shape>:<texture>:<hardness>:<kind>`, header `// last: N`, append-only. `TEMPLATES` appends it
  after `GENERATED`. It is in `SHELL` (the workflow copies all of `src`).
- `tools/fieldgen.mjs` (pure) builds one field: `field(w, h, recipe)` gives template rows from one part of each
  kind in `PARTS`. Lanes (free cells, `+`-joined parts with an optional width: `top`, `top-2`, `bottom`, `left`,
  `right`, `sides`, `middle-h`, `middle-v`, `two-h`, `bottom+sides`, `middle-h+middle-v` and others) are cut
  first; the shape (`full`, `circle`, `diamond`, `pyramid-up`/`-down`, `hourglass`, `hourglass-side`, `ring`,
  `cross`, `stripes`, `frame`, `x`) is a mask over the bounding box of the cells left; the texture (`checker`,
  `solid`, `stripes-h`, `stripes-v`, `sparse`) keeps some mask cells; hardness sets layers from a box's depth
  in the mask (`1`, `2`, `3`, `hard-middle` 1 at the edge to 3 inside, `hard-ring` 3 at depth 2 in 1s, `rows`,
  `cols`, `hard-edge`); the kind makes boxes, cages or both (`mixed`: cages on one parity the texture leaves).
  `peels(rows)` is the refill rule: a free cell is fed in the top row or when the cell straight or diagonally
  above is free and fed; a box next to a fed cell opens and counts as free; every box must open. A solid field
  under a lone bottom lane fails it (nothing would ever refill the lane).
  `shapeFaults(w, h, recipe)` is the look rule: the mask covers at least 40 % of the cells the lanes leave, a
  silhouette's mask (every shape but `full` and `stripes`) spans at least 4 x 4, and a texture other than
  `sparse` keeps at least 40 % of the mask.
- `node tools/gen-fields.mjs [--seed N] [--count N]` draws sizes (every plain-board size of levels 11 to 400)
  and parts at random from the options used least so far (within 2), a silhouette's texture from solid and
  checker (twice as often) and the stripes, never sparse. It keeps a field when its sig and size and its rows
  (either way round) are new, it passes `shapeFaults`, `check` both ways, has at least 6 boxes and cages, and
  peels; it stops when the library holds `count` (default 150; the tuner may then drop some). To start over, replace the file with
  `export const FIELDS = [];` (`layouts.js` imports it, so it must exist). `tools/gen-boards.mjs` leaves tag `field` templates out of its shape
  seeds and sizes.
- `node tools/gen-fields.mjs --checker N [--seed N]` instead appends `N` pure checker fields (the owner's first
  drawing): shape `full`, texture `checker`, lanes from `CHECKER.lanes` in `tools/fieldgen.mjs` (`top+right-3`,
  `top+right-2`, `bottom+sides-2`, `top+sides-2`, `middle-v-2`, `middle-v-3`, `middle-h`, `middle-h-2`,
  `top+bottom`; mirror covers left and right), hardness `1` (mostly) or `2`, `hard-middle`, `hard-ring` on boards
  of `HARD_FROM` (63) cells or more, kind mostly `box`. Sizes and lanes are spread over this family alone; the same
  faults apply. f-151 to f-186 came from it.

## Templates (`src/layouts.js`)

- `TEMPLATES`: whole boards drawn as rows of space-separated tokens (`.` live, `o` hole, `#` block,
  `z` blocker zone, `S` spawner, `S0`..`S2` drop spawner, `iA`/`eA` teleporter pair, `X` drop point,
  `D0`..`D2` starting drop tile, `b1`..`b3` encrypted box with that many layers, `c` cage: a live cell whose tile
  starts locked) with `name`, a difficulty band `dMin`..`dMax`, `tags`, `mirror`
  (not symmetric, may be flipped) and `effort` (factor on blocker counts and tile goals). Any `S` means only marked cells spawn, so such a template marks
  its top row too. Stage 1 has shapes (notch, pillars, diamond, hourglass, frame) and walled or split
  boards (split, wall, pocket). Teleporter templates mark their spawners explicitly: `crossing` (a
  block row with four pairs that cross left to right and back), `snake` (one spawner top left, each
  column's bottom ported to the next column's top, so tiles snake across the board; flippable) and
  `relay` (split by a block column; the second half has no spawner and is fed by four pairs from the
  bottom of the first; flippable). Drop templates (tag `drop`, with `X` drop points) carry `every`, their drop
  schedule: `chute` (an open board whose bottom row has blocks in the corners and only two drop points, so most drops need
  swaps sideways, every 3), `corner` (the corner run: the
  snake with a drop point bottom right, every 0; flippable), `funnel` (the mirrored funnel: a corner run on each
  side of a block column, kind 0 from the top left, kind 1 from the top right, both ending on drop points by the
  middle, every 3) and `sluice` (a block row with gaps above a bottom row of drop points, every 0). A drop
  resting on a bottom cell that is not a drop point moves only by a swap that makes a match (or a worm or bomb
  swap), so a drop template keeps several drop points within a few swaps of where drops land.
  Second library (from `docs/research/2026-11-16-board-designs.md`, 26 boards): shapes and walled boards
  heart, ziggurat, bucket, battlements, offset, bowtie (spawners part way down the sides), goblet, arch, slope,
  terrace, valley, mask, plus, butterfly, vase, gate, tee, safe; teleporter boards donut (a hole that tiles
  cross by teleporter) and delta; drop boards hopper, scree, locket, ledge, yoke (one drop kind per leg) and
  pachinko (block pegs). `effort` and bands are tuned with `tools/sim.mjs` over levels 1 to 150.
  Third library (from `docs/research/2026-11-16-board-shapes-second-pass.md`, 112 boards): non-square boards,
  70 tall (towers, letters, lanes, stacked rooms), 36 wide (bands, crowns, bridges) and a few 9 x 9 island boards;
  81 shapes and walled boards, 15 teleporter boards (top rows marked `S`), 16 drop boards. Tags: `teleport` and `drop` gate
  boards by level, `walled`, `split`, `funnel` are the every-5th-level picks; `shape`, `tall`, `wide`, `island`,
  `tower`, `letter`, `lanes`, `snake` are descriptive only (singular, one spelling each). Each was tuned by forcing it onto up to seven levels in its band
  (effort about effort x 90 / average ratio), then checked with `tools/sim.mjs 1-150`.
  Fourth library (30 boards from `docs/research/2026-11-25-board-generator-research.md`, tuned with `tune-boards --dry`):
  offcut, flight, breach and others. Fifth library (2026-12-21, level variety): 20 boards. Journeys (tag `journey`,
  descriptive only, for measuring; with `teleport`): sections joined only by teleporters, holes or walls between them;
  barge, junction, cloister, bells without drops, tiers, orbit, ladder, shaft, twin with drops (entries in the first
  section, drop points in the last). Sorting boards: wishbone, tributary, prongs, trident (and twin): 2 or 3 drop
  kinds, each kind's `S0`..`S2` entries in its own section, so it falls to its own drop points. Tall boards of 11 to
  13 rows: lantern, monolith, spindle, colonnade, eaves, stovepipe, portal (a teleporter hole), with most journeys and
  sorting boards also 11 to 13 rows. 203 hand-made templates in all, then `checker`, the first box field (a
  checker of 1- and 2-layer boxes under a free top row, beside three free columns; flippable).
  `TEMPLATES` is `HAND_MADE` followed by `GENERATED` (see Generated boards); `HAND` is the number of hand-made ones.
- `parse(t, mirror)` gives `{ n, w, h, cell, spawn, tp, exit, zone, drops, boxes, cages }` (`boxes`: `[{ i, hp }]`,
  `cages`: `[i]`, empty when none): rows give `h`, tokens per row `w`
  (all rows equal, else it throws), `n = max(w, h)`; cells right of `w` and below `h` are holes in `cell`
  (padding, top left anchor); mirror flips within `w`. `cell` and `spawn` are left
  out when the template needs none (square, no holes). `S.w`, `S.h` are the visible rectangle, `S.n` the grid;
  missing in a save means square. `validSave` takes n 5..13 and w, h in 5..n with max(w, h) = n. `zone` is the `z` cells, or every live
  cell without a feature. A pair letter used twice on one side throws.
- `check(layout)` lists problems: a side outside `MIN_SIDE..MAX_W` / `MAX_H` (5..9 wide, 5..13 tall), a spawner on a dead cell, a teleporter pair that is
  incomplete, on a dead cell or shares a cell with another pair, an egress that also spawns (it must be
  fed by its ingress only), an egress in a gravity loop (walking `above` up from it comes back to it;
  filling an empty board does not show a loop), a live cell that an
  empty board never fills by `gravity` (straight, through teleporters, or diagonal), no legal move after `fillBoard`,
  on a board with drop points a spawner or starting drop with no path to one (`exitDistance`) or a drop kind with no
  drop entry that allows it (`no drop entry for kind <d>`; the kinds are those of `S0..S2` and `D0..D2`, else `any`), and a box or cage
  that can never be reached (`box r,c can never be reached`: a flood from every other live cell through live
  orthogonal neighbours, teleporters ignored, misses it; checked before the other checks can return early). The dummy
  board has no `drops` schedule, so nothing spawns drops while it settles.
- `entries(layout)`: the drop entries, the spawner cells (marked or implicit, per `isSpawner`) whose straight fall
  reaches a drop point: from a cell to the cell below that pulls from it (`above`), or from an ingress to its egress; no
  swaps, no diagonals; it stops at a dead cell or the board edge. `parse` sets `entry` on a layout with drop points and
  `makeAttempt` copies it to `S.entry`, so a funnel's side columns never get a fresh drop. It takes a layout or a
  state (both have `n`, `cell`, `spawn`, `tp`, `exit`). `tools/drop-audit.mjs` lists each drop template's entries
  and the ones that fail `check`.
- `exitDistance(layout, swap = 1)`: cost from each cell to the nearest drop point (`Infinity`: none), cheapest
  paths back from the drop points: 1 per cell a drop falls (through teleporters), `swap` per swap with a
  live neighbour (any side).
  A test runs it over every template, both mirrors.


## Bot (`src/bot.js`)

- Constants: `CAP` 80 (moves before giving up), `K` 1.3, `K_HARD` 0.2, `C` 1 (the human factor), `RUNS` 3,
  `SALTS` 10 (per drop on a square), `TEMPLATE_SALTS` 3 (per drop on a template), `MIN_LIMIT` 10. The salt search stops a salt at its first capped run (same results).
- `pick(S, rnd)` (exported): one-move lookahead. Every legal move in both directions is played
  on a copy whose seed is `hash(991, S.level, S.spawns, S.moves)`, independent of the real
  refill seed, so the bot cannot see future refills. Value: goal progress first (1000 per
  goal), +15 per special on the board, +.5 per tile spawned, plus a tiny random tie-break. A drop on the
  board counts towards its goal by `1 - dist / (far + 1)`, `dist` its `exitDistance` with a swap costing
  `n` (falls first: a swap needs a match, and along a snake the flow is the way), `far` the board's
  farthest finite cost; computed once per board (keyed by the shared `S.exit`). So a step closer outweighs a
  plain clear, a drop that leaves is worth a whole one, and a new drop never lowers the value.
- `solve(S, seed, nice)` plays a copy to a win with no limit (`Infinity` at `CAP`). Copies share the static
  board arrays (`cell`, `spawn`, `tp`, `exit`) and copy `drops`.
- `limitFor(need, fails, d)` = `max(MIN_LIMIT, ceil(need * (K - K_HARD * d) + C))` with `d` the level's
  `difficulty` (1.3 x need on chapter starts and breathers, 1.1 x need on spikes), then +10% per fail from the
  3rd, capped at +40%.
- `search(level, run)` (exported, `run` defaults to `solve`): on the level's own board (`fb` 0) tries salts on deal 0,
  then lowers difficulty by `drop` steps of 0.1 (to 0.5 on a template, 1 on a square), until all `RUNS` bot runs
  finish (layout and goals). A template that never does falls back to a lower-band template (`fb` 1), then a square
  (`fb` 2).
- `prepare(level, fails, pick)`: the first call for a level runs `search`. Then the bot plays `DEALS` (12) seeded tile boards
  (deals) of that layout once each; the easiest and the hardest are dropped, the median sets `need` for every attempt
  of the level, and up to `KEEP` (10) deals are kept. Work budget: `work` counts the steps of every candidate move
  `pick` simulates (seeded, no clock). A pick stops trying candidates past `PICK_WORK` (3000, above any normal pick,
  measured max about 2400) and keeps the best so far. A preparation starts another game (search run or deal) only
  while its work plus its costliest game so far stays within `PREP_WORK` (150000, about 2 to 3 s in node); the first
  game always plays, a salt then takes the finished runs it has, a template stops trying salts, and fewer deals set
  `need`. Cascade-heavy levels (2-colour overload on big boards: up to 110 s before) stay under about 3 s; on levels
  1 to 300 six needs moved by one move. `{salt, drop, fb, need, deals}` is memoised (last 8 levels). An
  attempt plays `deals[pick % deals.length]` on board `fb` with `limitFor(need, fails, difficulty(level))` (plus `OVER_SPARE` on an overload level, or
  `FOUR_SPARE` (2) on a normal 4-colour level, where the bot sees chain reactions people miss; its tile goals are
  cut to `FOUR_TILES` (7) per move of the first try's limit), so the move count only changes by the fail
  easing. `prepare(level, fails, pick, help)` with `help` false (Settings, No help after losses, `override-no-help`) eases nothing:
  no extra moves, no colour fewer; `S.fails` still counts. The bot plays with `nice` off.


## Economy (`src/deck.js`)

Pure; the UI owns storage (`override-deck`). `deckFrom` repairs a stored `{ cred, items }` field by field (a bad cred or
item count becomes 0, unknown ids are dropped, every id present); a missing or non-object value gives cred 0 and the
starter stock. Prices (`ITEMS`): worm 200, bomb 250, rocket 200, zero 500, moves 300, hammer 300, swap 400, cut 400 (five times the first set). `continuePrice(n)` = `300 * 2 ** n`, the cost of +5 moves after a loss, `n` continues already bought this attempt. `payout(score, best)` is the cred for a win: score / 100 on a first
win, the gain over the best on a replay. `lootFor(level)` (seed channel 47) is the one reward item: always on every
5th level and the chapter's last, 35 % in the chapter's ten hardest, else 10 %, weighted by item. `gearFor(level)`
(channel 53) offers three of worm, bomb, rocket, zero, moves; `moves` carries 3 to 5. `buy`, `take`, `add` change a deck in place.

## Worker and UI (`src/worker.js`, `src/ui.js`)

- Boards: each attempt plays one of a level's 10 deals by `pick` (stored in `S.pick`). A level's first attempt
  picks at random (`crypto`), every retry or restart takes the next (mod 10), so a board repeats only after 10
  attempts. The next level's pick is fixed when it is prefetched.
- Worker protocol: the UI posts `{ level, fails, pick }`, the worker answers `{ level, fails, pick, S }`
  from `prepare`, in order. `worker.onerror`/`onmessageerror` show a
  non-dismissable "Reload" sheet. The UI keeps `ready` (answers by `level:fails:pick`), `ask` (once per
  key), `want` (a promise for the latest key only, delivering a copy) and `prefetch(level,
  fails, pick)`, which asks for the next level and the next retry after every start.
- `brief(level, fails, pick)` (`pick` only from a reload): the level start screen, on every start path (next level `brief(level + 1, 0)`, try
  again `brief(S.level, S.fails + 1)`, Restart level (menu, asks first) `brief(S.level, S.fails)`, not a fail;
  the level picker, `?level=N`, and boot when no attempt is saved). Boot with a saved attempt resumes
  play without it. It picks the board, closes sheets, saves only `{ level, fails, pick }` to `override-v1` (a reload
  shows the screen again, with the same deal) and opens the sheet as a full page (class `page`: opaque, the board is not seen; content scrolls, Start stays at the bottom) with the
  chapter and level, a preparing line and a disabled Start. When `want` answers (at once if prefetched; after
  20 s the Reload sheet instead) it shows the goals (`icon(goal, types)`, full counts), the move limit, the gear box,
  "Loot on first win: {item}" (when `lootFor(level)` and no stored best) and DECKER's `commsLine({ level })`, and
  enables Start. The sheet is drawn by `show()`, which the shop's Back calls again, so switched-on slots survive the
  shop. Gear box (`gearBox`): the three `gearFor(level)` slots (`itemIcon`, name or `+n moves`, owned count or price;
  switched on = filled with a bright border and `aria-pressed`) and a Shop button with the cred (`cred(n)`: the
  code-drawn ₡ mark, `credMark`, and the amount). A slot not in
  stock switches on only while the cred covers every switched-on slot that must be paid; a paid slot the cred no
  longer covers after shopping switches off. Switched-on slots are per visit (retries included) and never saved.
  Start sets `S`, picks the switched-on slots stock or cred covers (slot order), `applyGear(S, chosen)` (always, so
  `S.gear` is set), then takes from stock or charges cred only for the ids it applied, `saveDeck()`, opens the play log attempt (`logStart(true)`, which records `gear`), sets
  `run.best` and `run.fails`, saves, then `start()`.
- Shop (`shop(back)`, from the start screen only): a full page with the cred on top and Back at the bottom; one row
  per `ITEMS` entry (icon, name, owned, one-line effect, a price button labelled for screen readers, disabled when
  short). Buying calls `buy`, `saveDeck()` and updates the rows in place.
- Deck: module state `deck` in `ui.js`, loaded once with `deckFrom(JSON.parse(override-deck))` (junk gives the
  starter set), saved with `saveDeck()` after every change. `itemIcon(id, s)` returns an `s` px canvas: gear is the
  special as on the board (fixed colours), tools are line icons (hammer, swap arrows, line cut: a horizontal bar with end ticks, turned 90 degrees when armed for a column); `paint(s, draw)`
  runs any board drawing function on a small canvas (goal icons use it too).
- View model: `sprites` (by tile id, with target `tx`, `ty`), `vEnc`, `fx`. `sync()` rebuilds
  the view from `S`; it runs at level start and after every move's animation, so the view
  always equals the state. `animate(steps)` plays the `move` steps in order (swap and back,
  combo flash, convert, wave with flashes, cracks, unlocks, pops and created specials (blasts: worm beams
  shoot out both ways, bombs flash and send two shock rings, sparks fly from every fired special and cleared
  tile, the board shakes; `BOOM.spark`/`BOOM.shake` scale it; outside the finale a wave plays as a cascade by
  `depth`: the match's tiles pop first, then after `CASCADE_MS[0]` (150 ms) the specials it set off fire and their
  hits pop, and each deeper special in the chain follows `CASCADE_MS[1]` (90 ms) later; a rocket's flights
  draw a bright streak per flight when its turn comes, `flight` fx, and waits 180 ms, 90 in the finale, none with reduced motion, before the hits pop,
  then a flight with `s` (from `rw`/`rb`) flashes a worm beam or bomb blast at its target; a rocket combo only launches at the swap cell; flights carrying a worm or bomb take 340 ms instead of 180 with a bigger head, and the blast goes off where they land), fall (a run of
  gravity passes plays as one drop: tiles accelerate, `GRAV`, and hop once on landing, `HOP`; new
  tiles start stacked above their spawner and are clipped to below its top edge, `top`, cleared on landing
  and on a shuffle; a move through a teleporter goes into the sprite's `hops`: the tile sinks out through
  the ingress's bottom edge (clipped there), then drops in above the egress, clipped to below its top edge), exit (played
  inside the fall run: the drop's target becomes the row below its drop point, so it keeps falling with no landing
  hop, clipped at the drop point's bottom edge; when it is through, the sprite goes, a light bar flares on the edge
  with sparks and the HUD takes its `points` and `got`), shuffle with a toast (always the dead-board reshuffle). `animate(steps, speed)`: `speed` divides every
  wait and speeds tile motion (`pace`). `play(a, b)` calls `move`, logs the move (before the finale), runs
  `finale(S)` at once if the move won, saves (closing mid-cascade or mid-finale loses nothing), animates the
  move, then `playFinale`, syncs, then shows the win or loss sheet. `play(a, b, kind)` with a tool kind calls
  `tool` instead (it returns at once when the stock holds none of that tool): when refused it toasts "Can’t use that there." and the item stays; else it takes one from stock
  (`take`, `saveDeck()`) and goes on like a move (the log entry gets `tool: kind`; no patrol warning, no loss). A won save without `spare` (from before
  the finale) runs `finale` silently at boot.
- Finale: `playFinale(steps)` plays the steps sped up so the whole finale takes
  at most about `FINALE_MS` (10 s; `finaleMs` estimates the normal length from `STEP_MS`). A tap anywhere
  (document capture `pointerdown`, ignores the grace, stops the event) skips: the animation stops at the next
  step and `sync()` shows the saved end state. Reduced motion skips the animation.
- HUD score: `#score` under the goals shows `score n`, plus `· best n` when the level has a best
  (plain digits, no grouping). While a move animates, `shown` holds the HUD's score,
  moves and goal progress: it starts at the score and goal counts before the move and the moves left after it, each
  wave and exit step adds its `points` and takes its `got` (the goal counts after that step, recorded by `core.js`), and each finale `convert` step spends its `spent` spare moves, so the count ends at `S.score` and 0; in the finale a drop waits at most 150 ms, so the next round
  converts and fires while tiles still fall (state is unchanged, only the look overlaps);
  the round's specials light up 50 ms apart and blast 60 ms apart, each cleared tile popping with its
  nearest special;
  `sync()` then clears it.
- Best scores: `override-best` is `{ "<level>": score }`, read once at boot (junk becomes `{}`);
  `bestOf(level)` is an integer or `null`. `win()` reads the previous best `prev`, pays `payout(score, prev)` cred
  and, when `prev` is `null`, the level's loot, then stores the higher best and the deck together before showing the
  sheet. A reload of a won level finds the best stored and pays 0.
- Win rows: below the win text, a grid of `score` (large, glowing, counting up from 0 over 1.2 s, eased),
  `best` (the previous best; omitted on a first win), `cred` (`+ ₡ n`) with dotted leaders, "{item} added" for loot, then `>> NEW BEST <<` (amber,
  blinking with `alertflash`) when beaten. A tap on the sheet ends the count-up. Reduced motion shows the
  final number at once and no blink.
- Input: pointer down then drag past a third of a cell swaps with that neighbour; tap a tile,
  then an adjacent tile, also swaps. Tapping a selected worm or bomb again fires it (`move(S, i, i)`). Dead cells take no input (`cellAt` returns -1, a drag onto one
  does nothing); worm sparks skip them. Only the `S.w` x `S.h` rectangle is drawn and touched: `fit()` sets `cs = floor(min((wrap width - 12) / (w + .22), (wrap height - 12) / (h + .22)))`, a margin `M = ceil(.11 cs) + 6` px and a canvas of `w * cs + 2M` by `h * cs + 2M` (centred by `#wrap`; `#deck` has `min-width:0` so a wide canvas cannot widen the deck); the cells start at (`M`, `M`), for drawing and for `cellAt`, the draw loop skips padding cells, `cellAt` and drag targets stop at the rectangle, and worm sparks, beams and the clear-all flash span `w` or `h`. Old saves get `S.w`, `S.h` = `S.n` on load. Gates: `busy`, a 400 ms `grace` after a sheet closes or a
  level starts, any open sheet or menu (`blocked()`), a won or lost state.
- Tool bar: `#tools` in `#soft` next to Menu, one button per tool (`itemIcon` 18 px and the count, `aria-label`
  "{item}, {n} left", `aria-pressed`), drawn by `toolBar()` from `hud()`; disabled at 0 in stock, at 0 moves, while
  `busy`, after a win or loss. A tap arms hammer or swap (`armed`, highlighted, a toast says what to do; tap again
  disarms). Cut (`cutDir`) cycles on each tap: row (`'h'`), column (`'v'`), off; the icon turns for a column. There is no
  selection outline (the tapped tile is not marked). Armed, board input goes to the tool: hammer takes the next tapped cell (drags
  are ignored); cut shades the row or column under the pressed cell and, on release, runs `play(p, cutDir, 'cut')`
  (`tool(S, 'cut', cell, 'h' | 'v')` clears every live cell of that line except drops and empty plain cells, and only
  unlocks firewalled tiles; drags are ignored); swap takes a drag or a tap on two neighbours (a second tap on a special does not fire it). `play`
  and `start` disarm.
- Hint: after `HINT_MS` (10 s) without input, if the board has at most `HINT_MAX` (2) legal swaps, the first
  (`validMoves`) wriggles, the two tiles nudging toward each other; reduced motion outlines them instead. Input,
  moves, sheets and the menu reset the wait.
- Tutorial (`tutorial(back)`, boards and swaps from `src/tutorial.js`): a mode flag `tut` (`{ step, count, back }`).
  Boot runs it with `back = () => brief(1, 0)` when `override-tutorial` and `override-run` are both missing (not with
  a local `?level=N`); Menu, How to play, Replay tutorial runs it with `back = enter` (reloads the saved game: its board,
  or its start screen). While `tut` is set `save()` is a no-op and `play` logs nothing, so its level 0 states are never
  stored; the HUD hides the tools and the menu button, and the goals and patrol until step `e` (`visibility`, so
  nothing moves). `#coach` (between the HUD and the board, taking its own room, so it never covers a tile) shows the
  step's line and Skip; step `c` adds the pattern list (`itemIcon` and "4 in a line: Worm" etc., the worm row lit).
  Guided steps (`TUT_SWAP` a, c, d): their swap wriggles at once (the hint with no idle wait) and `play` rejects any
  other swap, a special's double tap included. After each successful move `tutMoved()` replaces win and loss: a
  guided step moves on, `b` and `free` move on after `TUT_FREE` moves, `b`, `free` and `d` load the next step's
  board (`tutLoad`: the canvas fades out 200 ms, `#board.fade`; reduced motion instant), `e` opens the lock and
  shows "That’s the basics. Jack in." with a Jack in button on a win, and restarts on a loss. No first-time cards (the score line is hidden),
  payout, best score or play log. Jack in or Skip (`tutEnd`) stores `override-tutorial` = `'1'` and calls `back()`.
- First-time cards (`src/seen.js`, `override-seen`: JSON list of card ids, filtered to strings on load). Only board mechanics
  have cards (`CARD_IDS`: `crack`, `firewall`, `drop` (drops and their exits), `teleport`, `hole`, `wall`, `spawn`, `field`);
  items, tools, cred, the continue and overload are self-explanatory. `cellsFor(S)` maps each id to the cells it is about
  (encrypted cells for a crack goal, firewalled tiles for a firewall goal, drops and exits, both ends of each teleporter, visible
  holes only (inside `w` x `h`), walls, spawners, encrypted cells on a box field `f-*`); `cardsFor(S)` returns the ids with cells.
  `fresh(ids, won)` drops ids whose `INTRO` level (the first level that card can show on, checked against `makeAttempt` by a test)
  is at or below `won`, the highest level in `override-best`: a player who has won past it has met the thing. `unseen(ids, seen)`
  drops seen ids; `markSeen` adds ids. In a fresh run no level has more than two (16: teleporters and spawn points).
  `start()` queues them (`cards`) once the board is shown; `coach()` shows the first in the strip above the board (`#coach`, the
  tutorial's line) with Got it, marked seen and saved when shown, while the draw loop outlines its cells (pulsing; reduced motion
  steady) and `blocked()` holds the board's input. `brief()` and `tutorial()` clear the queue. Copy is `card_<id>` and
  `card_<id>_text` in `lang/`. Start over clears `override-seen` with `override-tutorial`.
  The NPE files `src/tutorial.js` and `src/seen.js` are in `SHELL`; `CACHE` is `override-13`.
- Patrol warnings: at 25 % of the limit or fewer the move count turns amber and larger and the board canvas
  glows amber (`#board.warn`); at 3 or fewer both turn red and pulse (`.low`; reduced motion: steady). Crossing
  the 25 % line during a move flashes `#alert` once, centred ("Patrol closing in"); from 3 left every move
  flashes a countdown ("3 moves left", "2 moves left", "Last move"). Never on the winning move, never on load.
- Sheets: `showSheet(title, text, buttons, { dismiss, art, page })`, buttons as `[label, fn, kind]`: `main` (green
  filled, the way forward, last), `pay` (spends cred), `bad` (deletes or gives up) or none (outlined). Window and menu
  buttons share these `.btn` styles (at least 48 px tall, buy buttons 44). `page` makes a full page: `.scroll` over a
  fixed `.foot`; it returns `.scroll`, where callers add content above the buttons. A full page lies at z-index 8, under
  `#topbar` (9, else iOS 26 blurs the scrolling content); a small window at 9. For 400 ms after a window opens, or the
  menu opens or changes page (not on a redraw), pointer clicks there, backdrop included, do nothing (`guard`: a tap meant
  for the board, or a double tap); keys work at once. `confirmSheet(title, text, action,
  fn)`: the action in red over Cancel, dismissable. One sheet for win ("Door’s open" with a note at a new chapter),
  loss (what is still missing, `openGoals(S)` in `core.js`; +5 moves for `continuePrice(S.cont ?? 0)` cred over Try again, disabled when short: it adds 5 to `S.moves` and `S.limit`,
  bumps `S.cont` (saved, `validSave` checks 0 to 99), charges the deck, reopens the log attempt) and
  the confirmations, which over the menu leave it dimmed behind them.
- Menu (`renderMenu`): a pause screen (`page` `home`) with a page per topic (`level`, `music`, `settings`, `help`), each a
  `.scroll` over a fixed `.foot` (shared CSS with full-page sheets): Keep playing on `home`, Back elsewhere. The Menu key
  always opens `home`; Escape closes an open window first, then goes back to `home`, then closes. Redrawing the page on
  screen (a switch) keeps the scroll position and the focus (the n-th control); another page starts at the top. `go(p)`
  leaves the Music page through `dropTrack()`, as `closeMenu` does.
  - `home`: chapter, level and moves left; Restart level (asks first); Go to level, Music, Settings, How to play.
  - `level`: level picker up to the best level, or `MAX_LEVEL` 9999 on a local build, via `clampLevel` in
    `src/levels.js`; best level.
  - `settings`: switches (`toggle`: the row is a button with `role="switch"` and `aria-checked`) in groups Sound (Music,
    Volume), Look (Colour-blind tiles, `override-palette` `colourblind`/`standard`), Difficulty (No help after losses,
    `override-no-help`, off by default), Testing (Balance marker, `override-balance`: a red dot after the level number on
    the start screen and in the log line when `balance(level, S.need)` in `src/levels.js` says the bot needs over 140 % of
    the target 8 + 14 d, green under 70 %, the sim's band; Play log, with attempts count, Download log, Clear log),
    Language, Reset (Start over, a full reset that removes `override-v1`, `override-run`, `override-best`, `override-deck`,
    `override-seen` and `override-tutorial` and reloads, so the tutorial runs next; settings and the play log stay).
  - `help`: The basics (Replay tutorial), Specials, On the board, Tools, When you lose, About (Share, GitHub, licence,
    font). Each entry has a 32 px `paint` picture (hidden from screen readers) from the board's own drawing functions:
    `itemIcon`, and `BOARD_PICS` (`drawEnc`, `drawFw`, `drawDrop`, `drawPortal`, `drawBlock`, `spawnMark`, and `piece`: a
    small board from `drawPanel` and `drawCell`). Board entries reuse the `card_<id>` texts (all but `field`).
  - The play log: `override-plays`, opt-in, `src/plays.js`; an attempt records the board name and its goals, with `t` for a tile
  goal and `d` for a drop goal, `gear` (applied ids), `limit` (the bot's, `S.base`) and `extra` (moves gear added), `cont` (continues bought; the attempt reopens, `left` null, until it ends again),
  money: `wallet` (`{cred, items}` after gear is paid, nonzero stock), `bought` (gear paid with cred), `shop` (shop buys since
  the last attempt, held in the log's `shop` until then), and on a win `got` (payout), `loot` and `cred` (after the payout);
  `left` is the moves used (`S.limit - (S.spare ?? S.moves)`; on a loss all of them); a tool use is a move entry with `tool`, which `tools/plays.mjs` leaves out of used moves and per-move stats and
  counts in its `tools` column).
- Look: dark only, a hacker terminal. The strip (a thin band, `clamp(60px,10dvh,84px)`) shows the obstacle plate (locked; `unlockScene`
  toggles `#strip.open` for the open plate on a win). The canvas draws tiles as glowing
  characters (`GLYPHS` ロ ハ メ ト Ξ ミ ム, one per slot) so colour is never the only cue; specials are `drawWorm`
  (data packet along its line), `drawBomb` (chip with lit pins), `drawRocket` (slim rocket outline tilted up and right, fins, a
  flickering exhaust, the colour's glyph in the free corner), `drawZero` (turning ring in the
  level's colours); blockers are `drawEnc` (static slab, amber outline for hits left) and
  `drawFw` (flames and cage bars). `#screen` shows a dot matrix of switched-off pixels (a 3 px radial-gradient
  layer at .18 under the scanlines). The board is one lit panel (`panelImage()`): `outline(S.cell, w, h, n)` in
  `layouts.js` traces closed loops of corners around the live cells (kind `out` or `in`; where two holes touch at
  a corner the loop turns inward, so each hole keeps its own loop), each corner moves out 4.5/44 of a cell and is
  rounded 0.055 of a cell (outer) or 0.02 (inner), the panel is filled dark with a faint radial phosphor gradient
  (.06 to .015) and scanlines, and its edge glows. It is drawn once per board and canvas size to an offscreen
  canvas and copied each frame (`drawPanel` draws it, `drawCell` an empty cell's faint square). Dead cells: a hole is not drawn at all (the canvas stays transparent and the
  screen's dots show through); a block is `drawBlock` (a dark riveted steel plate with faint hatching, no
  glow). `spawnMark` draws a small down chevron on the top edge of every spawning cell (`isSpawner`), top row
  included; a drop entry (`S.entry`) gets a larger one in the accent colour. `tpMark` (through `drawPortal`) draws a
  teleporter end as a small port bracket with the pair's letter (A, B, ... by pair order), open to the
  bottom edge on the ingress and to the top edge on the egress, in the pair's colour (`TP_COL`), under the tiles.
  `exitMark` draws a drop point as an amber slot along the cell's bottom edge with two chevrons pointing out of
  the board (no template puts a drop point on a teleporter ingress, which would share that edge). Drop tiles are
  `drawDrop(d)`: solid, unlit hardware objects with a dark drop shadow, no glyph and no glow, so they read as
  nothing you can pop, and each kind has its own silhouette (colour is never the cue): 0 a keycard (a wide card
  with a chip and a cut corner), 1 a drive (an upright stick, plug pointing down, a blinking light), 2 a disk (a
  square cartridge with a cut corner, a metal shutter and a label). `drawTile` checks `isDrop` first (a drop has
  `t` -1 like a zero-day). HUD goals: one icon and count per goal (`icon(goal)`: a drop goal shows its piece, so
  there is one counter per drop kind). The comms line (`commsLine(S)` in `ui.js`, shown on the level start screen, not the play screen) is flavour only: DECKER’s seeded pick of 12 lines. The
  old teaching tips (encrypted cells, firewalls, drops) are gone; first-time cards teach those. Effects: worm streak, bomb shockwave, area flash, crack. Worm combos draw the worms' own beams (`ww` one row and column, `bw` three of each plus the bomb's rings).
  Sheets (the level start screen too), menu and toast are terminal windows; the win sheet has the `PADLOCK`
  and `PWNED` art (`animateArt`, decoration, not translated). `prefers-reduced-motion` skips idle
  animation, effects and cycling (win art static). Tile colours come from `paletteFor`.
- Saving: `override-v1` holds `S` whole, written after every move. `override-run` is
  `{ best, fails }`. `override-best` holds the best score per level. A save that fails `validSave` but holds an integer `level` restarts that
  level fresh (keeping a valid `fails`). `?level=N` works off GitHub Pages only (`DEV`).
- Text is `t(key, {placeholders})` over `lang/en.json`; never put visible text in code.

## Music (`src/music.js` to `src/audio.js`)

Every sound is made in code. Design: `docs/superpowers/specs/2026-12-27-music-revamp-design.md`. How to reuse it in
another game, add a style or find a sound fault: `docs/music.md`.

Modules:

- `music.js` (pure): the tracks. Exports `BLOCK` (5), `trackOf`, `styleFor`, `songFor`, `LANES`, `lanes(song, bar)`
  (per lane, how loud each of 16 steps plays, for the Music page), `STEPS`.
- `compose.js` (pure): `compose(style, n)` makes a song, `events(song, bar)` its notes (`{ i, s, len, n, v }`),
  `sectionAt`; `STYLES`, `SCALES`, `LEADS`, `KITS`, `STEPS`.
- `melody.js` (pure): `melody(r, prog, shape, taste)`, eight bars of notes; `SHAPE_NAMES`.
- `drums.js`: `HITS` (recipes) and `kitHits(song, ctx)` (a song's hits as AudioBuffers).
- `voice.js`: `RECIPES` and `voice()`, the lead.
- `instruments.js`: `prepare(ctx, song)`, `instruments(ctx, song, prepared, out)` (one song's node graph: `play`,
  `cut`, `leave`, `stay`, `close`), `redirectable` (a ramp that can be redirected while it runs).
- `audio.js`: the player: `unlock`, `playSong`, `stopSong`, `setOn`, `setHidden`, `setVolume`, `position`,
  `needsTap`, `audioState`.

Tracks:

- One track per block of five levels, breather to spike. `songFor(track)` is `compose(styleFor(track),
  ceil(track / 6))` with `level` and `id` set to the track.
- Tracks 1 to 6 are futurepop, dark electro, darksynth, EBM, noir, industrial. Each later group of six is a seeded
  shuffle of the six, adjusted so that neighbouring tracks never share a style. The n-th group holds song n of each.

A song (same style and number, same song; adding or reordering a random draw changes songs tuned by ear):

- Tempo, scale and root from the style's ranges. Chord sequence, drum patterns, form, melody type, lead, kit and
  (ebm, dark electro) bass figure are dealt like cards: every choice comes up once before any repeats.
- A form is a list of sections (name, 4 or 8 bars, layers, section filter); `lead!` doubles the melody an octave
  away. Past the end it loops to the section after the intro.
- Bass: a dealt pattern, or for ebm and dark electro a cell of notes on a regular figure. The second bar has the
  same rhythm with other notes at its end. `low` picks each bar root's octave for the smallest leaps.
- Melody: one of seven types (anthem, riff, call, long, stairs, pedal, run) over the four chords, the best of 40
  drafts, plus a second tune of another type for breaks. A quiet preview starts four bars before a melody section.
- Arp: a figure of 3 to 8 chord tones run against the 16ths.
- Arrangement, in `events`: hats, metal, arp and pad fade across section borders, arp and chords step back under the
  melody (per sound, `ASIDE`), a section without bass keeps a held note (except the intro, unless it has a pad),
  and crash, impact and riser mark the way in.
- Drums: another hat pattern under the melody. A section's last bar has the style's fill when the next one has a
  kick (not after a melody section shorter than 8 bars); a build has a snare roll instead. Every second industrial
  song is half-time. Noir swings (54 to 58%), its hats and snares vary in loudness, and it has no fills.

Rules the tests guard (`tests/compose.test.mjs`, each a fault once heard):

- The bass rhythm repeats every half bar and both bars have the same holes: a lone hole in a running bass sounds
  like a dropped note. No leap over 7 semitones across a bar line, for the same reason.
- Nothing in the bass jumps or gets louder on the 16th right after a beat, and an arp's top note does not always
  fall there: an accent right after the beat sounds late.
- The bass plays on an off-beat loud kick and never only between the beats; the arp never plunges.
- A fill or roll is followed by a drum hit or crash on beat 1. Section borders keep two instruments.
- Melodies stay on the chord on strong notes, do not sit on one note, and reach beat 1 often enough.
- Neighbouring songs of a style share neither melody type nor chords; hooks rarely repeat; no square waves.

Sound:

- Before a song starts, `prepare` computes its drum hits (offline renders, with distortion, room and grit inside, so
  one hit can never push another down) and its two reverbs, in short tasks with a break between them so animations
  go on. Hits are varied a little per song, levelled to equal loudness (kicks mostly by what is above 250 Hz) and
  cached, at most 60. Crash, impact and riser are made live.
- The lead is one voice per song (a second for the octave double) whose oscillators never stop, so no two notes
  start alike; a note directly after another leans in. It uses only `setTargetAtTime` chains, because Firefox has no
  `cancelAndHoldAtTime`. Six recipes, three per style. It has its own reverb and echo.
- A loud kick ducks pads, bass and lead. The section filter closes and opens bass, arp, chords and lead.
- Balance: levels are tables in `instruments.js`, set from renders with `tools/music-probe.html`, by perceived
  loudness and again above 250 Hz, which is what a phone plays: the melody leads arp and chords, and the kick does
  not stick out.
- No compressor over the mix (it turned the bass down on every snare), only a safety limiter.
- Every node that several sounds share is held at two channels: when a mix flips between mono and stereo, Firefox
  restarts the filters and limiter behind it and cuts a few ms of silence into the sound.

Player (`audio.js`):

- A scheduler looks .2 s ahead every 25 ms. Each song has its own graph; the songs share only the output gain
  (on/off, volume, fade). Without a gesture the wanted track waits.
- `playSong` with the playing id keeps it. Another one is prepared (one at a time, so tracks skipped in the picker
  are not computed) and takes over on the bar line 1.5 to 2.5 bars on. Once it is ready, the old graph fades out and
  closes its filter, silent 30 ms before the line, and is then closed with its echoes. The new one starts at full
  level. Nothing is shared, so nothing can jump: there is no blip. Not ready .3 s before the line: the line moves on
  a bar and the old track stays. `playSong(s, true)` (Music page) fades the old one in 80 ms instead.
- A failed `prepare` leaves the old track playing; the next request or gesture tries again.
- iOS: the audio session is `ambient` (silent switch respected, mixes with other audio). A tab that was left can
  report 'running' and stay silent, so on iOS (`IOS`) the first gesture after a hidden spell builds a fresh context;
  the track goes on from the start of the bar it was in (a song about to take over starts right away). iOS lets
  only a tap start audio (not a swipe, a scroll or pointerdown), so a swipe after returning cannot bring the music
  back; the next tap does (a failed resume marks the context stuck and that tap rebuilds it). While it waits
  (`needsTap()`), the log's last line reads "tap to resume music". The home-screen app (`navigator.standalone`)
  comes back by itself and skips the rebuild.
- Off or hidden: fade out, then suspend. Sleep: when a resume (on return to the page or on a gesture) has not
  brought the context back within half a second (iOS can leave it 'interrupted' or 'suspended'), the next gesture
  closes it, builds a new one and goes on with the track. Every gesture also re-reads `document.hidden` (Safari does
  not always send the visibilitychange back), and the rebuild waits for a gesture other than pointerdown.

UI (`ui.js`):

- Window capture listeners (pointerup, touchend, keydown, pointerdown) call `unlock`. `start()` calls `playLevel()`
  (`playSong` with the song of `trackOf(S.level)` when music is on; the song is kept and composed again only when the
  track changes), so retries and the next level in the same block keep the track looping. `visibilitychange` calls `setHidden`, `pageshow` too.
- Music page (`musicPage`): track picker (up to the track of `run.best`, any when `DEV`; it moves a track playing from
  the page), play and stop (works with music off), style, BPM, key, scale and levels, section and bar (and the context
  state when not running), and a grid of the nine `LANES` lit from `position()` on `requestAnimationFrame`. It is
  redrawn every bar and shows the last chorus's first bar when idle; a lane with nothing in the playing bar greys out.
  Leaving the page or closing the menu (`dropTrack`) returns to the level's track, or stops it if music is off.
- Settings, Sound: Music off/on and Volume (0 to 100, step 5). Keys: `override-music` (`'0'` off), `override-volume`.

Drop share: `pickBoard` makes a template slot from `DROP_FROM` a drop slot with chance `DROP_SHARE` (own rng stream
`rngFor(level, 32)`, not on an overload level), forcing the `drop` tag; other template slots draw no drop board, so drop levels
are about 13 % of levels 21 to 300 (0.10 to 0.16, tested). A box field slot still wins over a drop slot.
