# Roadmap

What comes next for Override. Specs and plans for built work are in `docs/superpowers/`; each
item below gets its own spec, plan and branch. The visual pass (terminal look, generated art, effects, colour-blind palette) is done; names in
the fiction are still working names.

## Next, in order

Box fields: 154 tuned fields (150 generated plus 36 pure checker fields, 32 dropped by the tuner; pure checker fields take about 1 in 3 field picks; a template slot becomes a field 1 in 3) from level 26; the hand-made `checker` is a test fixture the run never picks.

1. **More blockers.** The genre’s usual set, in the fiction:
   - **ICE:** a hardened cell that matches next to it do not touch; only worms, bombs and
     zero-days break it. One to three layers. The wall around a set piece.
   - **Logs** (a mark under a tile, cleared by a match on top of it, one or two layers) with a
     goal to scrub them all. The genre’s most common goal.
   - **Trace:** spreads to a neighbouring cell on every move that clears none of it.
   - **Tripwire:** a tile with a countdown; when it reaches zero the level is lost unless it
     was cleared. Used sparingly, never on early levels.
   - **Spreading access:** the reverse of trace, a goal that spreads wherever you match next to
     it (“plant access”, from the handover).
   - **Malware** (an idea from a friend of the owner): ICE that infects your deck when you jack
     in. Every few moves a fake pop-up ad for an in-game company covers part of the deck screen,
     like a roofing firm’s “Hot shingles in your neighbourhood!” or a Splice corporation’s
     product. Closing it means hunting for the tiny `[x]`. A parody of the ad-riddled genre in
     an ad-free game. Fairness: a pop-up never costs a move, never hides the move counter for
     long, and never makes a level unbeatable; it only gets in the way. Open: whether pop-ups
     are pure screen clutter (no rule change, the bot ignores them) or cover board cells until
     closed, how often they appear, and the ad copy (a pool of seeded lines in `lang/`).
   - Later candidates: conveyor buses that move tiles each turn, tunnels that link two cells,
     nodes that keep producing a blocker.

2. **New player experience (NPE).** No dedicated tutorial mission like Splice's; teach in place.
   - An intro card the first time something new shows up: each blocker (encrypted cells, firewalls,
     later ICE, logs, trace, malware), each special (worm, logic bomb, zero-day) the first time one is
     made, each goal kind, and later mechanics (drops, teleporters). A short terminal window with the
     piece drawn as on the board, one or two lines of what it does and how to beat it, and OK.
   - Shown once per player (seen list in a new `override-` key), with a way to see them again from
     How to play in the menu. Never costs a move; the board waits under it.
   - Today only the comms line mentions encrypted cells (level 4), firewalls (level 7) and drops
     (level 21); the cards replace that.
   - The idle hint exists (the swap wriggles after 10 s when only one or two exist); open whether it
     should show on any board and be switchable in settings.
   - Open: whether the first levels also get a guided first move (a pointing hand on a set swap).

3. **Sticker collecting.** One sticker per corporation hacked, collected on a sticker wall.
   The deck's four stickers are fixed decoration today; see `docs/art.md` for how they are made.

4. **More win screens.** PWNED is the only win art today. Add a few more in the same block-letter
   ASCII style, picked at random per win: REKT, OWNED, ROOTED, ACCESS GRANTED, GG and similar,
   each with its own small ASCII picture next to the padlock (an open door, a skull, a terminal).
   Decoration, not translated, static under reduced motion like PWNED.

5. **More obstacle plates.** Camera hub, server rack and card reader, each a locked and an
   open plate in the same framing as the maglock (`docs/art.md`).

6. **Runs and crew.** Chapters as small runs feeding a big final run; a map of the run showing
   progress; crew members on comms with names; backgrounds that change with the obstacle
   (maglock, camera hub, server rack) and react to progress, like a door unlocking on the
   last level of a run.

7. **Sound effects.** For matches, specials and the payout; mute in settings (Music has its own switch).

8. **More specials** (from `docs/research/2026-11-18-specials-and-boosters.md`).

## Done

- **Gravity: straight falls first** (2026-12-30, issue #10). Spec: `docs/superpowers/specs/2026-12-30-gravity-design.md`. Drops and
  tiles fall straight down their column before side tiles fill what is left.
- **Level variety** (2026-12-22, issue #8). Spec: `docs/superpowers/specs/2026-12-21-level-variety-design.md`. Drops
  enter only at drop entries (spawners whose straight fall reaches an exit), 3 to 8 drops a level, up to 2 or 3 on the
  board at once, on about 1 level in 8; teleporters on about 1 in 5, many of them journeys (sections joined only by
  teleporters); boards up to 13 rows, 11 to 13 rows on about 1 level in 4; 4-colour levels; overload breathers (2 to 4
  colours, a huge goal, easy); every cascade ends (`WAVE_CAP`). 20 hand-drawn boards and generated journeys and tall
  boards; the tuner runs in parallel shards (`tools/tune-all.sh`).
- **New player experience** (2026-12-19). Spec: `docs/superpowers/specs/2026-12-19-npe-design.md`. A short skippable
  tutorial on a first start (match, make a worm, combine specials, goals and moves), replayable from Menu, Run, and first-time cards that
  explain a goal, board feature, tool, gear item, the continue and cred the first time each matters. The comms tips are
  gone; `CACHE` is `override-12`.
- **Goal colour comes back** (2026-12-15). The helpful refill boosts a tile goal’s colour by up to +2 when it
  runs short on the board, so a goal colour cleared off the board no longer starves the goal. Player only; the bot
  and the move limits are unchanged.
- **Harder levels and a louder low-moves warning** (2026-12-15, issue #9). Spec: `docs/superpowers/specs/2026-12-15-harder-levels-design.md`.
  The move limit falls from 1.3 x need on chapter starts and breathers to 1.1 x need on spikes, fail easing starts
  from the 3rd fail, and low moves make the board glow and flash a countdown from 3 left.
- **Economy, tools and rocket targeting** (2026-12-12). Spec: `docs/superpowers/specs/2026-12-12-economy-and-tools-design.md`.
  Prices five times higher, line cut (row or column, tap to turn) replaces shuffle, drop items swap with any plain
  neighbour for a move, rockets pick weighted targets that favour open goals, and a lost level can continue for
  +5 moves at 300 cred, doubling each time.
- **Music** (2026-11-19, revamped 2026-12-27). Spec: `docs/superpowers/specs/2026-12-27-music-revamp-design.md`.
  A generated track per block of five levels, looping across the block, in six styles (futurepop, EBM, dark electro,
  darksynth, industrial, noir), a Music page in the menu to play any track and see its patterns, and Music and Volume in Settings.
- **Funds, gear and shop, and rockets** (2026-11-18). Spec:
  `docs/superpowers/specs/2026-11-18-cred-gear-rockets-design.md`. Cred from the level score (paid once per best),
  a shop with fixed prices, loot on first wins, gear on the level start screen (worm, bomb, rocket, zero-day, extra
  moves), tools during a level (hammer, free swap, shuffle) in the soft-key row, and rockets from 2 x 2 squares that
  fire at targets that matter.
- **Board layouts, drops and teleporters** (merged 2026-11-16). Spec:
  `docs/superpowers/specs/2026-11-14-board-layouts-design.md`. Holes, blocks, spawners anywhere, blocker
  patterns, teleporters (from level 16), drop tiles and drop points (from level 21), the template library.
  Research: `docs/research/2026-11-11-level-layouts.md`, `docs/research/2026-11-11-layout-gallery.md`.
- **Board shapes and the level start screen** (merged 2026-11-16). Spec:
  `docs/superpowers/specs/2026-11-16-board-shapes-design.md`. Boards from 5 to 9 wide and 5 to 11 tall,
  islands and compositions, 153 templates, the thin photo strip, the compact terminal, a start screen
  before every level (DECKER’s line and the mechanic hints moved there). Research:
  `docs/research/2026-11-16-board-designs.md`, `docs/research/2026-11-16-board-shapes-second-pass.md`.
- **Level score.** A score per level from what you clear: tiles, specials fired, combos, blockers
  broken, with cascades worth more. Shown in the HUD and on the win sheet, best score per level kept.
  Stars were dropped. Goals still decide win or loss; the score never does.
- **End-of-level finale.** When a level is won with moves to spare, every special left fires, then spare
  moves go in rounds of 5, each turning that many random tiles into worms or bombs that fire together.
  Part of the pure core (`finale(S)`, seeded), saved before it animates; a tap skips the animation.

## Later

- **Brainstorm items and loot (open question):** cred and items rarely matter. A fresh run to level 225
  (play log of 2026-12-19) earned 10,417 cred and spent 2,200, and never bought from the shop. Gear picked on
  the start screen is not a real choice: it is picked before the level shows whether it is hard, so it is
  skipped or taken in full after a loss. Ideas so far, none decided: gear used from the tool bar during a
  level, buying straight from the tool bar, cred as a safety net only. Harder levels or less pay were judged
  unlikely to help. Gather ideas from other players before designing.
- **Music guitar:** a guitar made from recorded samples. The code guitar drowned out the rest and was removed.
- **Casing levels:** lighter scouting levels before a run, whose results change the run.
- **Runs with mechanical impact:** a finished small run gives the final run an edge (a starting
  special, fewer blockers), like intel in Splice.
- **German and other translations.** The language system is in place; add `de.json`.
- **Statistics:** levels won, best scores, specials made.
- **Drop point per kind:** a drop point that takes only one drop kind, so two kinds must reach
  different exits.
- **Belts:** conveyors that move tiles each move, possibly as chaos on normal levels (parked in the level variety spec).
- **Blocks stop blasts:** blocks that stop worm and bomb blasts instead of letting them pass over,
  so a wall shields what is behind it.
- **Layered generation (B):** done. A generator and a tuning tool built a library of 738 boards (`src/generated-boards.js`: 423 interior boards for plain slots, 315 for template slots); see `docs/architecture.md`.

## Not doing

These are the genre’s pay-to-win parts, which Override exists to leave out:

- Lives, energy or waiting timers.
- Buying currency, moves or gear with money.
- Extra moves offered on a loss.
- Ads, accounts, tracking, limited offers.

## Polish

- Levels that run long for the bot: cisterns (level 119), decks (level 143); many boards sit at the
  lowest effort already.
- Older templates come up less often since the library grew to 153.

- Cred and gear, small issues from the build (2026-11-18):
  - Two open tabs can overwrite each other’s stock (the deck is read once at load).
  - Rockets aim at “the tile under a drop” assuming tiles fall down.
  - Reloading the win screen shows `+ ₡ 0`.
  - At 375 px wide the “Prototype, work in progress” note under the board wraps.
  - A selected tool stays selected through the menu.
  - The shop does not hold back cred for paid gear slots switched on.
- Toast sits over the Share button in the menu.
- Sheets and the menu have no dialog roles for screen readers.

## Tuning (by playtest)

- Move limit factor `K` and constant `C` in `src/bot.js`.
- Refill weights `REFILL` in `src/core.js`; `node tools/sim.mjs --refill nice` shows what the
  help is worth.
- Difficulty mappings in `paramsFor` (`src/levels.js`): colours are 5, or 6 above d = 0.8.
- `DAMP` (`src/core.js`, chance a settled refill line survives) and `GOAL` (`src/levels.js`, tile goal
  factor); tune with `node tools/sim.mjs` (target, ratio, w/m, 4+ columns).
- Use the play log: turn it on in Settings, play, Download log, run
  `node tools/plays.mjs <file> [file ...]`.
