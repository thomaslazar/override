# New player experience: tutorial and first-time screens

Date: 2026-12-19. Related: Splice has a similar first-start tutorial (not pushed yet), Splice issue #5.

## Why

The owner wants to hand the game to other players for feedback (see the "Brainstorm items and loot" roadmap
entry). Today a new player gets one paragraph under Info, three one-line tips in the comms line (encrypted
cells, firewalls, drops) and nothing on specials, tools, gear, cred, the shop or the continue. Returning players
who forgot how the game works need a quick refresher too.

## Goals

- A short tutorial that teaches only the very basics: matching, specials, combining specials, goals and moves.
- It runs on the very first start, again after Start over, and on demand from the menu.
- Everything else (goals, board features, items, tools, the continue, cred) is explained by a first-time
  screen at the moment it first matters, once.

## Non-goals and anti-goals

- No story or setting intro (not asked for; could come later).
- The tutorial must not drag: a Skip button on every step, because many players know match-3.
- The tutorial gives no score, cred, loot, best score or play log entry, and never counts as a level.
- No wall of text: each step and each first-time card is one or two short sentences.

## Approaches

1. **Level 0 in the existing game (chosen).** A fixed hand-placed board played with the normal rules, state,
   animations and input, with a scripted step list on top. The highlight reuses the hint wriggle.
2. A separate tutorial screen with its own mini board: rebuilds the game and drifts from the real rules.
3. Tips over a normal generated level 1: cannot guarantee a special is possible at the right step.

## Tutorial

Board: hand-placed (owner left the exact layout to the builder), 5 colours, no blockers. Steps a and b play on
the first layout. The free matches can leave any board, so steps c, d and e each start from their own
hand-placed layout, swapped in with a short fade (my call: simpler and certain, a small visible jump is fine in a
tutorial). Refills are seeded, so a run with the same swaps plays the same. A move limit shows only from step e.

Tutorial mode (my calls): a flag in the UI that disables every save, score, payout, loot, best score and play log
entry while the tutorial runs. Closing the app mid-tutorial: on a first start it runs again from the start next
time; on a replay the game simply comes back on the player's level (its save was never touched). Done is stored
in a new key `override-tutorial`. Skip counts as done. A player with a saved run (`override-run`) and no flag
does not get the tutorial automatically (existing players); they can replay it from the menu.

Steps (owner's flow, letters as discussed):

- **a. First match.** Text "Swap two tiles to make a line of three." One match is highlighted with the hint
  wriggle (the two tiles nudge toward each other) until it is made. Only that swap is accepted.
- **b. Free matches.** "Now make a few on your own." The player makes 2 or 3 matches freely (the step ends
  after 3; the board guarantees enough moves).
- **c. Make a special** (on its own layout; my call: the possible special is a worm). A list shows what patterns make: 4 in a line a worm, an L or T a logic bomb, a square
  of four a rocket, 5 in a line a zero-day. The one possible on the board is highlighted in the list and its
  swap wriggles on the board. Only that swap is accepted. The special stays on the board.
- **Free matches.** 2 or 3 more free matches (builder's call: the board is set so they cannot touch the special;
  if they set it off anyway, the next step places both specials itself).
- **d. Combine specials.** A second special (my call: a logic bomb) pops in next to the worm the player made, and the swap of the two
  wriggles: "Swap two specials together for a bigger blast." Only that swap is accepted.
- **e. Goals and moves** (my call: a tile goal, "Collect these"). The goal counter and the patrol count appear with one line each ("Collect these to
  open the lock." / "Finish before the patrol comes back."), then the player finishes a small goal in a few
  moves on their own. Losing is impossible in practice (the limit is generous); if it happens, the step
  restarts.
- **Done.** "That’s the basics. Jack in." Then level 1 on a first start or after Start over; on a replay from
  the menu, back to the level the player was on (its saved board is kept).

Skip on every step ends the tutorial the same way as Done.

Entry points:
- First start: no saved run (`override-run` missing) and the tutorial not yet done.
- Start over: clears the tutorial-done flag with the rest, so the tutorial runs next.
- Menu, Run tab: "Replay tutorial".

## First-time screens

> Changed 2026-12-22 by the owner: only board mechanics keep a card (encrypted cells, firewalls, drops with their
> exits as one card, teleporters, holes, walls, spawn points, box fields). Item, tool, gear, cred, continue, overload and
> tile goal cards are gone as self-explanatory. The cards show in the strip above the board once the level is loaded,
> with the cells they are about highlighted, and the board waits for Got it. The three-per-level cap is gone (no level
> has more than two). See `docs/architecture.md`.

A card (the existing sheet) shown once per thing; the set of things seen is stored in `override-seen`
(a new `override-` key), cleared by Start over. The card has a title, one or two lines and an OK button.

Before a level starts (on its start screen, after the goals), one card per new thing on that level:
- goals: tile goal, encrypted cells (crack), firewalls (cages), drop items;
- board features: exits (drop points), teleporters, holes and walls, spawn points, box fields.

When it first matters:
- each tool (hammer, swap, line cut): on the first level start screen where it is in stock (my call: with the
  level's other cards, not mid-play);
- gear (worm, bomb, rocket, zero-day, +moves): the first time a start screen offers it;
- the continue: on the first loss;
- cred and the shop: on the first win that pays cred.

These replace the three one-line tips in the comms line (`hintCrack`, `hintFirewall`, `hintDrop`); the comms
line then always shows its normal lines. The Info tab's How to play text stays.

Existing players (my call): no backfill of `override-seen`; they see the cards on their next levels, at most three
per level. Start over clears it anyway.

Several new things on one level: one card per thing in a row, at most three; the rest come on later levels
(builder's call).

## Left to the builder

The tutorial board layout and seed, the highlight look of the pattern list, exact copy (within the copy rules:
no em-dashes, typographic apostrophes, all text in `lang/en.json`), how the step text is placed over the board
(it must not cover the highlighted tiles), and the card art.
