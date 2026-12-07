# Box fields: design

Date: 2026-12-07.

## Why

The owner remembers levels from other match-3 games where most of a plain board is a field of boxes and only a
few free rows or columns are left to make the first matches. Tearing that field down is the level. Today boxes
(encrypted cells) and cages (firewalls) land at random inside a board's allowed area, a few at a time, so no
board looks or plays like that. The owner wants these fields as more variety in the normal run, in many shapes,
sizes and hardness patterns, built by a generator.

## Goals

- A new kind of board, the **box field**: a board whose boxes and cages are placed exactly where the layout
  says, each box with its own layer count (1 to 3).
- A generator that builds field boards from parts, in many sizes and configurations:
  - **Free lanes** (cells without boxes, where the first matches happen): top, bottom, left, right, a lane
    through the middle (horizontal or vertical), two horizontal lanes splitting the board into three fields,
    and combinations (for example bottom row plus two columns left and right). Lanes are 1 to 3 wide.
  - **Field shape**: the whole rest of the board, circle, diamond, pyramid (up, down), hourglass (upright and
    on its side), ring, cross, stripes, and more.
  - **Texture** inside the shape: checkerboard, solid, horizontal or vertical stripes, sparse checker.
  - **Hardness**: uniform (1, 2 or 3 layers), harder towards the middle and easier towards the edges, a ring of
    harder boxes, alternating rows, and more.
  - **Box kind**: encrypted boxes, cages (a tile locked inside, one hit frees it), or both (for example
    encrypted on one checker colour and cages on the other).
- Field boards mix into the normal run, as one more board kind among square, interior and template boards.
- Most field levels are about tearing the field down (a crack goal, and a cage goal when there are cages).
  Some add a tile goal (harder, more variety), and some only have a tile goal, so the field is an obstacle
  instead of the goal.
- Every field board is checked and balanced with the bot before it ships, like the generated boards today.
- After the generator runs, the owner gets an artifact with 10 to 15 example field boards drawn as they will
  look, to judge the variety.

## Non-goals

- New blocker types or new rules. Boxes and cages behave exactly as today.
- A separate level track or menu entry. Fields are part of the run.
- Changing existing boards or their balance.

## Anti-goals

- A field that starves the refill or cannot be finished (a box no match or blast can ever reach).
- Fields so similar they read as one board repeated.
- Field levels that feel free (a field of 1-layer boxes with a big move limit) or hopeless.

## Approaches

- **A. Offline generator into the board library (chosen by the owner).** `tools/gen-fields.mjs` composes
  boards from the parts above and appends them to the generated library; `tools/tune-boards.mjs` sets each
  one's effort and band with the bot and drops those that will not balance. Every board is checked before it
  ships, and the existing generator, tuner and sim are reused. Cost: a tune run of hours; a large but fixed set.
- B. Generate at play time from the level seed. Endless variety, but no per-board balance: bad combinations
  only show while playing, and preparing a level gets slower.
- C. Only hand-drawn fields. Crafted, but the small fixed set the owner does not want.

## How (decided)

- **Placed boxes in templates.** Templates gain tokens for a box with 1, 2 or 3 layers and for a cage (a live
  cell whose tile starts locked). A template with any of them is a field board (tag `field`); its boxes and
  cages are placed exactly, skipping the random blocker placement and its caps (at most `w - 2` per row, at most
  a third of the zone). The layout's layer counts are used as drawn.
- **Sizes**: the plain board sizes the run uses (square and rectangular, up to 9 x 11), so a field fills the
  same play area as other boards. Fields have no holes or blocks; a variant may use them later.
- **Goals per field level** (decided per level from the level's goal stream, so a retry keeps them):
  - about 60 %: crack goal (every box) plus cage goal (every cage) when there are cages;
  - about 25 %: those plus a tile goal;
  - about 15 %: only a tile goal, the field as an obstacle.
  Builder's call how the share is drawn; the tuner balances whatever mix the board gets.
- **In the run**: from a first field level (proposed 26, a breather, after drops at 21) template slots take a
  field board about 1 in 4, and every 5th level (a spike) may prefer one. The board-variety rules (no repeat
  within the window, mirror alternation) apply to fields like other templates.
- **Check**: every field passes `check` both ways (every live cell gets a tile; a legal move exists after the
  fill) and the generator rejects a field where a box can never be hit: no free cell or other box next to it
  that can ever clear, and no blast line through it. Builder's call how strict; the bot's tune run is the final
  word (it drops boards that will not balance).
- **Preview**: after generating, an artifact with 10 to 15 example fields drawn in the game's look (lanes,
  boxes with their layer counts, cages), one per card with its parts named.

## Calls made after the builder check (the owner can override)

- **Layers as drawn.** Field levels skip the random-placement rules: no `+1` layer on blocker-only levels, no
  `p.hp` limit, no count scaling. Difficulty comes from the board's band (set by the tuner), the tile goal's
  size (`effort`) and the move limit; the generator spreads boards over 1 to 3 layers so the tuner has easy and
  hard ones to place.
- **Tile-only fields keep their boxes as obstacles**, cages included (no cage goal then). Rockets aim at
  blockers first as today. Every box must be reachable on every field, goal or not.
- **Existing levels:** everything before the first field level stays exactly as it is. From there, some
  template slots become field boards, which is the point. New random draws are appended after the existing
  ones in each stream, so the other draws (and so the other boards and goals) do not shift.
- **Tile goal floor:** a field whose teardown (box layers plus cages) is below the level's effort target
  `8 + 14 d` always gets a tile goal as well, since `effort` scales only that goal; decided without a draw.
- **Goal draw:** a field branch in `makeAttempt` takes its share from the level's goal stream, appended last.
- **Slot:** fields are their own slot kind with their own no-repeat window (like interior boards), drawn from
  a new draw appended to `pickBoard`'s stream; mirror alternation as for other templates.
- **Library:** a separate `src/generated-fields.js` (in `SHELL`, the workflow copy and `tests/shell.test.mjs`),
  about 150 boards, so the existing library's size budget is untouched.
- **Reachability:** a static check in the generator: flood from the free cells through orthogonal neighbours
  (a box next to a cleared cell can be hit, and once open it opens its neighbours); every box must be reached.
  `check` and the tune run cover the rest (a legal move after the fill, balance).
- **Mirror:** `parse` mirrors the new tokens with the row like every other token.
- **Share raised** (owner request 2026-12-08): template slots take a field 1 in 3 instead of 1 in 4 (spikes stay 1 in 2),
  and the tuner samples 15 levels per board and cuts the band from the failing side, so fields land where they balance.
- **Pure checker family** (owner request 2026-12-08): fields with shape `full`, texture `checker` and wide lanes, as in
  the first drawing, added to the library (`gen-fields.mjs --checker N`) and given about 1 in 3 field picks, own window.

## Left to the builder

- Token spelling for placed boxes and cages, as long as it does not clash with existing tokens.
- The exact list of shapes, textures and hardness patterns, as long as each named above is present.
- The first field level and the exact share, within the proposals above, after a sim over 1 to 300.

## Docs

`docs/architecture.md` (template tokens, field boards, placement, goals, slot picking), `CLAUDE.md` (the new
tool), `ROADMAP.md`, and the core-loop spec where it describes blocker placement.
