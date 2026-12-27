# Music Revamp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the game's music with the six-style generator and instruments settled on the listening page, without the blip at track changes.

**Architecture:** Pure composer (`src/compose.js`, `src/melody.js`) behind a thin `src/music.js` (tracks, styles, Music tab lanes). Sound in `src/drums.js` (hits computed ahead), `src/voice.js` (lead) and `src/instruments.js` (one node graph per song). `src/audio.js` keeps the scheduler and iOS handling and crossfades between two graphs.

**Tech Stack:** vanilla ES modules, Web Audio, `node --test`, Playwright and Firefox for sound checks.

**Spec:** `docs/superpowers/specs/2026-12-27-music-revamp-design.md`

**Reference code:** `spike/music/` (gitignored, on this laptop only: never edit, delete or commit it). Port it, do not redesign it: numbers in it were tuned by ear over 23 rounds. Its code is dense; ported code follows the style of the other `src/` files, with comments that say why. Leave out every "spike" or "throwaway" remark and everything only the page needs.

## Global Constraints

- No audio files, no dependencies, no build step. No square waves: no `'square'` anywhere, no hard-clip curve, no `clipped` kick.
- `src/compose.js`, `src/melody.js`, `src/music.js` are pure: no DOM, no audio, no storage, no `Math.random`, no `Date`.
- Every node that several sounds share has `channelCount = 2`, `channelCountMode = 'explicit'`. No compressor over the mix except the limiter (-1 dB, 20:1, 1 ms, 50 ms). Never stop a sound before it has faded.
- Firefox has no `cancelAndHoldAtTime`: never rely on it without a fallback.
- Visible text only in `lang/en.json`, read by literal `t('key')` calls. No em-dashes in copy or docs, typographic apostrophes (’) in visible text.
- New `src/` files go into `SHELL` in `sw.js`; `CACHE` becomes `override-13`.
- Conventional Commits, no attribution lines of any kind. Never push, never merge. Work on `feat/music-revamp`.
- `node --test` (not `node --test tests/`) passes after every task, and the game runs after every task.
- Browser checks: volume 0 or offline renders; close the Playwright browser afterwards. Never stop a Firefox you did not start. Each check script finishes in about a minute; independent parts run in parallel.

## Review Focus

- A track change asked for while another change is still pending, or taken back before the bar line: the right song plays at full level, nothing doubles.
- Music switched off, the tab hidden, or the context rebuilt while drum hits are still being computed: no sound starts late, no error.
- Very high track numbers (level 5000 and up): songs stay valid, `songFor` stays under 20 ms.
- A first tap that arrives before the drums are ready: music starts by itself once they are.
- The Music tab picker stepped quickly through many tracks: only the last one plays, old graphs are closed.

---

### Task 1: The composer

**Files:** Create `src/melody.js` (from `spike/music/melody.js`), `src/compose.js` (from `spike/music/compose.js`), `tests/compose.test.mjs` (from `check.mjs` and `accents.mjs`).

**Interfaces:**
- `melody(r, prog, shape, { few, many }) -> bar[8] of { s, len, d }[]`, `SHAPE_NAMES`.
- `STYLES` (`['futurepop', 'ebm', 'darkelectro', 'darksynth', 'industrial', 'noir']`), `STEPS = 16`, `SCALES`, `LEADS` (the spike's `VOICES`), `KITS` (moved here from `kit.js`; the metal id `old` is now `sheet`).
- `compose(style, n) -> song` with the spike's fields; `patch` is `{ bed, arp }`, `lead` replaces `leadMode`, `kit` is `{ kick, snare, hat, metal }`. Drop `patch.lead` and the `leads` lists but keep every random draw and the arp index (all `leads` lists had 3 entries), so the notes match the spike.
- `events(song, bar) -> { i, s, len, n, v }[]` with `i` in kick, snare, tom, hat, open, metal, bass, arp, stab, pad, choir, lead, lead2, soft, crash, impact, riser. `sectionAt(song, bar) -> { X, b, i, next, prev }`.

- [ ] Write `tests/compose.test.mjs`: for songs 1 to 200 of each style, every fault in `check.mjs` is an assertion (one named `test` per group: bass, arp, tunes, borders, rolls, neighbours, valid notes for every lead id), plus from `accents.mjs`: no bass or arp accent right after the beat, no loud off-beat kick the bass ignores, tunes on beat 1 in at least 3 bars of 8. Also: same input gives a deep-equal song; no `square` in any song; at least 190 different hooks of 200; every `kit` and `lead` id is in `KITS` and `LEADS` of its style.
- [ ] Run it, see it fail, port the code, see it pass (whole file under 15 s).
- [ ] Prove parity with a scratch script (not committed): for songs 1 to 50 of each style, `events` of every bar deep-equal the spike's.
- [ ] Commit `feat: composer for six music styles`.

### Task 2: Drum rhythms

**Files:** Modify `src/compose.js`, `tests/compose.test.mjs`.

**Interfaces:** adds `song.swing` (.5 for all but noir; noir .54 to .58) and `song.half` (industrial: true for every second song). New random choices use `deal` or their own `mulberry32` stream, so melody, bass notes, chords and lead stay as they were wherever the bass is not locked to a changed kick.

Exact changes:
- All: `P.hat2`, dealt so that it differs from `P.hat`, plays in sections with `lead`.
- Futurepop: where `on.lead === 2`, steps without a hat get a hat at .2.
- Fill in the section's last bar (the condition stays): futurepop and EBM snares on 12 to 15 as futurepop has now; dark electro `tom` on 12 (n 50, v .8) and 14 (n 45, v 1); darksynth `tom` on 10 to 15 (n `62 - 3 (s - 10)`, v `.5 + .09 (s - 10)`); industrial `metal` on 12 (.8) and 14 (1) and `snare` on 15 (.8); the pattern's own kick, snare and metal rest from the fill's first step. The softer first-section factor (.6) stays.
- Dark electro: kicks add `X... X... X... X...` and `X... X... X... X.x.`; snares become `.... X... .... X...` and `.... .... X... ....`.
- Industrial with `half`: kick from `X... ..x. .... ..x.` and `X..x .... .... X...`, snare `.... .... X... ....`.
- Noir: hat and snare `v` times .8 to 1, from a stream seeded by song, bar and step.

- [ ] Add tests: each rule above, over songs 1 to 60; no `tom` in futurepop, EBM, industrial and noir; swing range; two calls of `events` for one bar are equal. Task 1's tests keep passing (the roll test counts metal as a hit to land from).
- [ ] Fail, implement, pass. Commit `feat: drum rhythms and fills per music style`.

### Task 3: The instruments

**Files:** Create `src/drums.js` (from `kit.js`), `src/voice.js` (from `voice.js`), `src/instruments.js` (from `engine.js`), `tools/music-probe.html`, `tests/drums.test.mjs`.

**Interfaces:**
- `drums.js`: `HITS` (recipes per kind: kick, snare, hat, open, metal, tom), `kitHits(song, ctx) -> Promise<{ kick, snare, hat, open, tom, metal? }>` of `AudioBuffer`s, cached (the spike's `dress`, but it returns the map and never writes to the song). Importing the module in Node must work.
- `voice.js`: as in the spike.
- `instruments.js`: `instruments(ctx, song, hits, out) -> { play(event, time), cut(time, position), leave(from, to), stay(at), close() }`. `play` adds the swing: odd steps come `(2 swing - 1)` of a 16th later. `leave` ramps the song's output from its present level to 0 and a low-pass of its own from 18000 to 300 Hz, both ending at `to`; `stay` takes both back within .3 s. Work out the present value from the ramp's own numbers, not from `cancelAndHoldAtTime` or `.value`. `close` stops and disconnects everything.
- Optional last argument `{ solo, dry }` for measuring, as in the spike.

Not ported: the old drum machine (`KIT` keeps only `duck`), `shaper` buses only it used, the clipped kick, `HITS`' `hard` curve, live switching. The struck sheet becomes the recipe `metal.sheet`: `{ len: .4, noise: [[1750, 5, .6, .012], [3100, 7, .8, .012], [5200, 6, .6, .012]], roomPost: [.22, 0, .35, 300, 8000] }`.

- [ ] `tests/drums.test.mjs`: every id in `KITS` has a recipe of its kind; every recipe has a positive `len` and at least one sound; frequencies are 20 to 16000 Hz; no `'square'` and no `'hard'` in the text of the three files.
- [ ] Port. Then `tools/music-probe.html`: renders tracks offline with the real modules and prints, per track, peak, loudness, bad samples, dropouts (the test in `probe.html`), and each part's loudness full range and above 250 Hz (`twoWay` in `measure.js`). `?style=ebm&n=1-3` picks songs. It posts its text to `/result?end` as well when `?post` is set, so `ff.py` can read it from Firefox.
- [ ] Check in Chromium and Firefox, songs 1 to 3 of every style, the last chorus and the first eight bars: no bad samples, no dropouts, peak at most .98; melody at least 3 dB over arp and chords above 250 Hz (1 dB is accepted for noir 1); the kick above 250 Hz at most 3 dB over the snare. Compare with the spike's numbers for the same songs; a part that moved more than 1.5 dB is a porting error (kicks and fills changed by Task 2 aside).
- [ ] New fills and half-time tracks: toms, booms and metal hits sit within 3 dB of the snare; set `HIT_LV` if not.
- [ ] Commit `feat: instruments for the new music`.

### Task 4: Player, tracks and Music tab

**Files:** Rewrite `src/audio.js` and `src/music.js`; modify `src/ui.js` (Music tab, imports), `lang/en.json`, `sw.js`, `tests/music.test.mjs`.

**Interfaces:**
- `music.js`: `BLOCK = 5`, `trackOf(level)`, `styleFor(track)`, `songFor(track)` = `compose(style, n)` plus `level: track` and `id: track`, `LANES = ['kick', 'snare', 'hat', 'open', 'metal', 'bass', 'arp', 'chords', 'lead']`, `lanes(song, bar) -> { [lane]: number[16] }` (levels 0 to 1 from `events`; tom counts as snare; stab, pad and choir as chords; soft and lead as lead; lead2 and effects are left out). Re-exports `STEPS`.
- `audio.js` keeps its exports and their meaning: `unlock`, `needsTap`, `audioState`, `playSong(song, now)`, `stopSong`, `setOn`, `setHidden`, `setVolume`, `position()`; `position()` also returns `total`, the bar counted from the song's start.

Player rules:
- Keep `unlock`, `wake`, `needsTap`, `IOS`, `stuck`, `back`, `from`, the ambient audio session, `onstatechange` and the comments that explain them.
- `cur` is the playing song with its graph, step and next time; `next` the wanted one with its hits, or their promise. A result that arrives for a song no longer wanted, or for a closed context, is dropped. `LOOK` .2 s, `TICK` 25 ms.
- Switch: bar line 1.5 to 2.5 bars on (the present arithmetic). Hits not ready about .3 s before it: move the bar line on by a bar, without having begun the fade; so the fade starts only once the hits are there. `cur` leaves until 30 ms before the line and is closed after it; the new graph starts on the line.
- `now` (Music tab): `cur` leaves within 80 ms, `next` starts as soon as its hits are there.
- Asked back to `cur` before the line: `stay`, drop `next`.
- `stopSong` leaves within .4 s, then closes.
- One output gain carries on or off, volume and the suspend fade. A constant there sets the loudness: the average over tracks 1 to 6 within 1 dB of the old player's (measure the old one before rewriting it).

- [ ] `tests/music.test.mjs`, rewritten: `trackOf` values of today; the order of tracks 1 to 6 from the spec; neighbours never share a style and every group of six holds all six, tracks 1 to 300; equal results for equal tracks; `songFor(1000)` under 20 ms; `lanes` has 16 finite values from 0 to 1 per lane and agrees with `events` on a kick, a bass and a lead bar; every style and section name of tracks 1 to 60 has `style_…` and `sec_…` text in `lang/en.json`. Fail, implement, pass.
- [ ] Music tab: lanes from `lanes(song, total)`, idle shows the first bar of `chorus 2`. Section keys drop spaces (`sec_chorus2`: "chorus 2"). Remove text and `MNAME` entries nothing uses. The grid must fit 375 px width.
- [ ] `sw.js`: new files in `SHELL`, `CACHE` `override-13`; check `CLAUDE.md`'s cache name.
- [ ] Browser check with the real page: a level start plays; the picker stepped ten times in a second leaves one graph playing the last track; stop, off, on, volume and hidden work; no console errors; screenshots of the Music tab at 402 x 706 and 375 x 548.
- [ ] Record the real output around the switches 1 to 2, 2 to 3 and 4 to 5: no 10 ms block between the old song's fade and the bar line is louder than the block 100 ms before it; nothing of the old song after the line.
- [ ] Cover each Review Focus line with a check in the browser, with the result in the report.
- [ ] Commit `feat: play the new music, one graph per track`.

### Task 5: Docs

**Files:** `docs/architecture.md` (the Music section, rewritten to the new modules), `CLAUDE.md` (Files list, cache name, `tools/music-probe.html` under Commands), `ROADMAP.md` (the guitar note: the guitar is gone), `docs/superpowers/specs/2026-11-19-music-design.md` (one line on top: replaced by the new spec).

- [ ] Write them, facts only, checked against the code. `grep` for names that no longer exist (`barPlan`, `GUITAR`, `leadMidi`, `inKey`, `gtr`). Commit `docs: the new music system`.
