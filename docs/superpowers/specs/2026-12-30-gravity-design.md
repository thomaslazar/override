# Gravity: straight falls first

Issue #10. Approved by the owner on 2026-12-30.

## Why

On drop levels a player clears everything below a drop and expects it to fall. Instead tiles slide in from the side
and the drop stays. The player must be able to predict where a drop goes.

## Causes

Both happen only in columns that no spawner feeds (under a block, an encrypted cell or a firewalled tile, or without a spawner).

1. An empty cell looks only one cell up. With a gap of two or more, the lower cells take side tiles before the drop
   above them arrives.
2. An empty cell may take a side tile that could itself fall straight down. This pulls drops into the next column.

Measured with the bot on 85 drop levels: 13 levels were affected, half of the cases on the board `well`. Ordinary
tiles fall short in the same way on about 5 to 10 % of moves.

## The rule

- An empty cell takes a tile diagonally only when nothing in its own column can still fall into it: going up from it
  through empty cells and teleporters, the first thing met is neither a tile that can move nor an empty spawner.
- A tile that can fall straight (the cell that pulls from it is empty) is never taken sideways.
- Everything else stays: spawning, the preference and alternation between two side tiles, roofed pockets, and drops
  that slide on after they have landed.

Falling always ends. The new rule only forbids moves the old one allowed, so the guard against cycles through
teleporters (`downstream`) and the pass cap keep working, and both stay. A cell never waits for nothing: whatever it
waits for moves toward it in the same pass.

## Approaches

- **Straight falls first, for all tiles (chosen):** fixes both causes, and every column behaves alike.
- **Only for drops:** fixes the report, but a column with a drop behaves differently from its neighbour.
- **All straight falls on the board before any side fill:** rejected, it ran into the pass cap on the board `corner`.
- **Drops never slide:** rejected, it left 8 % more empty cells.

## Not in scope

Retuning the board library. Move limits come from the bot when a level is prepared, so they follow the new rule.
