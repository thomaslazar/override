# Harder levels and a louder low-moves warning

Date: 2026-12-15. Issue #9 ("Levels not challenging enough").

## Why

Play logs from 2026-12-12 and 2026-12-15 show levels are almost never lost: 93 % of levels 181 to 352 were won on
the first try, a win left a median 28 % of its moves unused, and the owner plays about as well as the bot
(own moves / bot need: median 1.06, p90 1.35). The move limit `ceil(1.3 × need + 2)` almost never binds.
The owner wants levels harder but not unfair. Most of the owner's losses came from not noticing that moves
were running out, although the game already flashes a warning at 25 % and at 3 moves left (the same as Splice).

## Goals

- Tighter move limits, with a rhythm: relaxed at a chapter's start and on breathers, tight on the hard levels
  and spikes. Target: about 75 to 85 % of levels won on the first try.
- Every level stays beatable: the limit stays above the bot's median need.
- Fail easing starts one fail earlier.
- A low-moves warning the player cannot miss while looking at the tiles.

## Non-goals

- No change to goals, boards, colours or the tuner (no retune).
- No sound effects (Override has none; music mood like Splice's is left for later).
- Drop level design (issue #8) is separate.

## Design

**Move limit.** `limitFor(need, fails, d)` with `d` the level's difficulty (`difficulty(level)`, 0 to 1, already
lower on breathers and higher on spikes):

    base  = max(MIN_LIMIT, ceil((1.3 − 0.2 × d) × need + 1))
    limit = ceil(base × (1 + min(0.4, max(0, fails − 2) × 0.1)))

So d 0 gives 1.3 × need + 1, d 1 gives 1.1 × need + 1. `MIN_LIMIT` stays 10.

**Fail easing** starts from the 3rd fail (`fails − 2`, was `fails − 3`): +10 % per further fail, capped at +40 %.
One colour fewer still comes from the 6th fail.

**Warning.**
- Board frame: while moves are at 25 % of the limit or fewer, the board gets an orange glow; at 3 or fewer a red
  glow that pulses. It stays on until the level ends. Reduced motion: steady glow, no pulse.
- Countdown flash: the centred flash at 25 % stays ("Patrol closing in"). From 3 moves left it flashes on every
  move: "3 moves left", "2 moves left", "Last move". Never on the winning move.
- Move counter: larger while in the warning zone (orange, then red and pulsing as today).

## Approaches

1. One tighter factor everywhere (1.2 × need): simple, but no rhythm and breathers get hard too.
2. Factor by difficulty (chosen by the owner): harder where the level is meant to be hard, relaxed elsewhere,
   one formula, no retune.
3. Harder goals instead of fewer moves: needs a retune of every board; rejected.

## Left to the builder

Exact glow colours and sizes, within the existing orange `#ff9a3c` and red `#ff4f4f`.
