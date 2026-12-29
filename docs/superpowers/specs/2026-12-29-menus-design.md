# Menus and windows: bigger buttons, a pause screen, a full How to play

Date: 2026-12-29. Branch: `feat/menus`. Mock-up (throwaway, gitignored): `spike/menus/`.

## Why

The owner plays on an iPhone and sometimes hits “+5 moves” when he wants “Try again”: the two buttons are about 30 px
tall, 10 px apart and look the same. All buttons in menus and windows are that small. In the menu, “Restart level” sits
close to “Start over”, which deletes everything, and Settings is a long list in no real order.

## Goals

- No more wrong taps: every button in a window or menu is at least 44 px tall, main ones 48 px.
- One colour rule everywhere: green filled = the way forward, always last and full width; yellow = spends cred;
  red = deletes or gives something up; outlined green = everything else.
- What you need mid-level comes first; rare things are further away.
- How to play explains every special, board element and tool, with its picture.

## Non-goals

- No change to rules, prices, gear or the shop's offer. No new art.
- The board screen (HUD, soft keys, tools) and the tutorial stay.

## Kept as they are

All icons, the padlock, the animated PWNED and the score count on the win screen, DECKER's lines, the loot line, the
balance marker, the Music tab's pattern grid.

## Approaches

- **Lost screen:** A stacked full-width buttons; B side by side (a thumb near the middle can slip); C asks before
  spending cred (an extra tap on every buy). The owner chose A with C's smaller gap (12 px), as the button size is enough.
- **Menu:** A the four tabs, tidied up (Restart still shares a page with Start over); B a pause screen with a page per
  topic (Settings is one tap further). The owner chose B.

## Design

**Lost.** Title, “Still missing” with the icon and rest of each open goal, then “+5 moves for ₡ n” (yellow, with “You
have ₡ n” below; disabled when cred is short), then “Try again” (green).

**Won.** As today, with “Next level” full width.

**Level start.** A full page: level, goals, moves, gear, Shop (yellow, shows the cred), loot, DECKER's line; Start is
fixed at the bottom. Gear switched on is filled and outlined; unowned gear shows its price.

**Shop.** A full page: cred on top, one row per item (icon, name, number owned, what it does, price button), Back fixed
at the bottom.

**Pause screen** (the Menu key). Title “Paused”, chapter, level and moves left. Restart level; then Go to level, Music,
Settings, How to play, each a page of its own with Back fixed at the bottom. “Keep playing” is fixed at the bottom of
the pause screen. Escape goes back one page, then closes.

- **Go to level:** the picker and best level, as today.
- **Music:** today's Music tab. Leaving the page stops a picked track, as closing the menu does today.
- **Settings:** rows with a switch, in groups: Sound (Music, Volume), Look (Colour-blind tiles), Difficulty (No help
  after losses), Testing (Balance marker, Play log with its download and clear buttons), Language, Reset (Start over,
  red). Storage keys and defaults do not change.
- **How to play:** The basics (with Replay tutorial), Specials, On the board (encrypted cells, firewalls, drop items,
  teleporters, holes, walls, spawn points), Tools, When you lose, About (share, source, licence, fonts). Texts are
  reused from the first-time cards and the shop where they exist. Each entry has its picture, drawn with the board's
  own code.

**Are you sure?** Buttons name the action (“Restart”, “Delete everything”) in red, above “Cancel” in green. Restart
says how many moves were left; Start over says what is deleted.

## Constraints

- Fits 375 x 548, 375 x 634 and 412 x 820; pages scroll under the fixed bottom button; safe areas respected; `#topbar`
  stays on top.
- Switches are real switches for screen readers and work by keyboard. Reduced motion as today.
- All text in `lang/en.json`.

## Left to the builder

Exact sizes within the rules above, switch look, wording of small labels (as in the mock-up unless it does not fit).
