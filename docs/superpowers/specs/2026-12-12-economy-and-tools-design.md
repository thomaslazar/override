# Economy, tools and rocket targeting: design

Date: 2026-12-12. Issue: https://github.com/thomaslazar/override/issues/6 ("If a level has no destroy box goals
rockets should prioritise tile goals").

## Why

The owner's play log (three runs, 2026-11-30 to 2026-12-12) shows that cred stops mattering after the first levels:
about 50 cred per level against prices of 30 to 100, and only 8 to 18 % of earned cred spent. Gear is bought almost
only after a near miss, and then all three offers at once, which turns the retry into a sure win (45 of 47). Shuffle
is used 6 times in three runs; swap only on drop levels (23 of 23), because a drop item can only move sideways when
the swapped tile lands in a match. Rockets always hit boxes and cages first, even when they are not a goal, which
wastes them on tile-goal levels (issue #6). The selection outline left over from tap-to-select looks odd on phones.

## Goals

1. **Rocket targeting** (issue #6): each rocket draws on its own, by weighted groups, with goals preferred.
2. **No selection outline**: the white outline drawn on a selected tile goes.
3. **Drop items swap freely**: a drop item swaps with any plain neighbour, match or not, for one move.
4. **Continue after a loss**: the loss sheet offers +5 moves for cred.
5. **Prices ×5**, pay unchanged.
6. **Line cut replaces shuffle**: a tool that clears a row or a column.

## Non-goals

- Goal easing on retries (goals never ease; moves ease from the 4th fail, colours from the 6th, unchanged).
- New gear, cosmetics or other cred sinks; the music issue (#7).
- Retuning the board libraries: move limits come from the bot at play time, so they follow the new rules.

## Anti-goals

- Rockets forced apart (one per goal). Each rocket draws independently.
- A free drop swap that keeps a dead board from reshuffling.
- Continue as an endless free pass: it costs cred and gets dearer within an attempt.

## Approaches

Rocket targeting:
- A. Fixed order with goals first. Predictable, but non-goal boxes would never be hit while a goal tile exists.
- B. Spread: the three rockets of a special split between open goals. Rejected by the owner: no forced spread.
- **C. Weighted groups, each rocket on its own (chosen)**: goals preferred, non-goal blockers still hit sometimes.

Drop items: free swaps in the rules (chosen) or rockets aimed under drops only. The owner chose free swaps.

Shuffle's replacement: line cut (chosen), colour purge (strong on tile goals only), drop push (redundant once drops
swap freely).

## How (decided)

### 1. Rocket targeting

Each rocket of a special picks a target in two steps. First a group, by weight, among groups that have a cell
right now; then a random cell inside the group (so a big group does not win by count). Seeded as today.

| Group | Weight |
|---|---|
| Boxes, while a crack goal is open | 4 |
| Cages, while a firewall goal is open | 4 |
| Tiles of a colour an open tile goal needs (one group per goal) | 4 |
| Cells directly under a drop item, while a drop goal is open | 4 |
| Boxes and cages that are not a goal | 1 |
| Plain tiles | 0.25 |

- **Goals count what the move already clears.** A tile goal is open only while `need - got` exceeds the goal-colour
  tiles already in this wave (the match, blasts already fired, and earlier rockets' targets). Boxes keep today's
  rule: a box is skipped once the hits headed for it this wave use up its layers; a cage once it is being freed.
- A cell is never picked twice in one wave (today's exclude rule). Drop items are never targets.

### 2. Selection outline

The outline drawn on the selected tile goes. Tap-then-tap swapping and the second tap that fires a worm or bomb keep
working, without the outline.

### 3. Drop items swap freely

- A drop item swapped with a plain tile (no special) is always a legal move and costs one move, match or not. If a
  match forms, it resolves as today; if not, gravity runs (so a drop moved onto its exit leaves).
- A drop with a worm, bomb or rocket fires as today; a drop with a zero-day stays illegal; two drops stay illegal.
- `hasMove` and the dead-board reshuffle ignore free drop swaps (a board with no match still reshuffles), and so do
  move hints. The bot considers free drop swaps, so its move limits include them.

### 4. Continue after a loss

- The loss sheet gets a second button: "+5 moves" with its price. It adds 5 moves to the same board and play goes on.
- Price: 300 cred for the first continue of an attempt, doubling each further one (600, 1200 ...). Disabled when the
  wallet is short. The count lives on the attempt state, so a reload keeps it.
- Retry stays as it is. The play log records each continue (`cont`, the count) and reopens the attempt.

### 5. Prices ×5

Every price ×5: worm 200, bomb 250, rocket 200, zero-day 500, moves 300, hammer 300, swap 400. Payout stays
`score / 100`. Existing wallets keep their cred.

### 6. Line cut

- New tool `cut` replaces `shuffle` in the shop, the tool bar, loot and the starter set. Price 400.
- Tap the tool: armed, horizontal. Tap again: vertical. A third tap: off. The icon shows the direction.
- While armed, pressing a cell highlights its row or column; releasing clears it like a line special: tiles clear,
  boxes crack a layer, cages are freed, specials in the line fire, drop items are skipped. No move is spent (as all
  tools).
- Stocked shuffles are dropped (the deck repair drops unknown ids). Loot weight for `cut`: 1 (shuffle had 3);
  starter: 1 cut instead of 1 shuffle.

## Left to the builder

- Group weights as numbers in one table in `src/core.js`; how the pending goal counts are passed into targeting.
- Icon drawing, the highlight style, lang copy (no em-dashes, typographic apostrophes).
- The exact log field shape for continues, as long as `tools/plays.mjs` still reads old logs.

## Checks

`node --test`; `node tools/sim.mjs 1-300` before and after (median ratio near 100 %, prepare time in budget);
a browser check of the tool bar, line cut and the continue button at 402 x 706.

## Docs

`docs/architecture.md` (targeting, swaps, tools, continue, prices), `ROADMAP.md`, `CLAUDE.md` if files change.
