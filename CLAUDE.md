# Override: agent notes

Override is an ad-free match-3 for phones: vanilla HTML, CSS and ES modules, no build step, no
dependencies, installable as a PWA, deployed to GitHub Pages. Sibling of Kiln and Splice.

This file holds development facts only: commands, files, conventions, rules. Game design and
architecture go in dedicated files under `docs/`.

Read before changing behaviour:
- `docs/architecture.md`: modules, state, algorithms, UI internals. Update it with the code.
- `docs/superpowers/specs/2026-11-11-core-loop-design.md`: rules, levels, fairness.
  Where the architecture notes and the spec disagree, the spec wins.
- `docs/HANDOVER.md`: setting, role, fairness rules, later ideas.
- `docs/music.md`: the music system, for reuse in other games, new styles and sound faults. Read it before touching
  any music file; update it with new findings.
- `CONTRIBUTING.md`: code, copy and commit conventions. Follow them.

## Commands

- Run: `python3 tools/serve.py` (port 8081, sends `Cache-Control: no-store` so phones, Safari included, always load
  fresh files; `python3 -m http.server 8081` also works) and open http://localhost:8081/ (`file://` does not work;
  avoid ports 8000 and 8080, the siblings' service workers control them). `?level=N` starts
  level N fresh. Off GitHub Pages the service worker is unregistered and `override-` caches
  are deleted, so a reload shows the files on disk.
- Test: `node --test` (not `node --test tests/`).
- Balance: `node tools/sim.mjs [levels] [runs] [--refill nice]`, e.g. `node tools/sim.mjs 1-30`.
  Levels are `1-60`, `3,25,50` or a mix (default 1, 3, 5, 10 ... 60). Run `r` plays with
  `fails = r`. Per level it prints board name (`S.board`), size (`WxH`), colours, goals, need, limit, margin, salt, drop and time, plus target (8 + 14 d),
  ratio (need / target), w/m (waves per move) and 4+ (share of moves with 4+ waves), and a summary line.
  `--refill nice` also re-solves with the helpful refill on and prints what it saves.
- Board library: `node tools/gen-boards.mjs [--seed N] [--stop-after N]` adds generated boards (append-only; kinds interior, shape,
  teleport, drop and journey, half of the non-interior ones in the tall sizes; `--stop-after 30` adds about 100);
  `node tools/tune-boards.mjs [--fields] [--names a,b] [--resume] [--dry]` tunes effort and band with the bot and drops boards
  that will not balance (hours for the whole library; progress in `tools/.tune-state.json`, gitignored; to retune a
  name, delete its entry first; always pass `--resume`, a run without it rewrites the state file with only the new
  names). `--fields` tunes the box fields in `src/generated-fields.js` instead.
  `tools/tune-all.sh [--fields] [--names a,b] [N=4]` runs the tuner in N parallel shards (`--shard i/N`, state in
  `tools/.tune-state-<i>.json`, no library writes), re-tunes alone any board a shard dropped only for prepare time, then
  merges them (`--merge N`) into the state file and the library. On this laptop (4 cores, 8 threads) 4 shards beat 8:
  all 154 fields take about 11 min (28 with 8), all 738 boards about 80 min. A full retune: delete the names' state entries first.
- Drop entry audit: `node tools/drop-audit.mjs [-v]` lists drop templates that fail `check` (a drop kind without a drop entry),
  and with `-v` each board's entries / spawners (both mirrors).
- Box field library: `node tools/gen-fields.mjs [--seed N] [--count N | --checker N]` fills `src/generated-fields.js` up to `count`
  fields (default 150, the tuner may drop some; append-only) from the parts in `tools/fieldgen.mjs`; `--checker N` instead appends N pure checker fields.
- Play log report: `node tools/plays.mjs <file> [file ...]` over logs exported from Settings, by level and by board.
- Browser checks: headless Chromium with `--virtual-time-budget` stalls the worker; use real time.
  `node tools/shot.mjs <url> <out.png> [--size WxH] [--dpr N] [--won] [--lost] [--moves N] [--eval JS] [--reduced-motion]`
  screenshots a page (its Chromium profile lives under `$HOME/override-shots`, because snap
  Chromium cannot use `/tmp`). Check 402 x 706, 375 x 548 and 412 x 820 and look at enlarged crops.
- Music probe: start the server and open http://localhost:8081/tools/music-probe.html. It renders songs offline and prints
  levels and faults; nothing plays. `?style=ebm,noir` (default all), `&n=1-3` songs (default 1), `&where=start` or `chorus`
  (default both), `?leave` checks `leave()` and `stay()` instead, `&post` also sends the text to `/result`.
- Sound changes: check in Firefox too, not only in Chromium.
- Link preview card: start the server, run `node tools/shot.mjs http://localhost:8081/tools/og.html icons/og.png --size 1200x630 --dpr 1`,
  then quantise to keep it near 200 KB: `python3 -c "from PIL import Image; Image.open('icons/og.png').convert('RGB').quantize(128).save('icons/og.png', optimize=True)"`.

## Files

- `index.html`: markup (thin strip with the obstacle plate, deck with image pieces and stickers, screen with two log lines, HUD, board canvas, soft keys, sheet (also the level start screen), menu; no rain). `style.css`: all styles, dark only (terminal windows; the whole log hides below 620 px height).
  `#topbar` keeps iOS 26 from blurring the top edge: it must stay opaque, fixed and full width; never use the status bar style `black-translucent`.
- `src/core.js`: rules, pure (no DOM, no storage). Tested in `tests/core.test.mjs`, `tests/refill.test.mjs`,
  `tests/score.test.mjs`, `tests/finale.test.mjs`, `tests/layout-core.test.mjs` (holes, blocks, spawners, teleporters)
  and `tests/drops.test.mjs` (drop tiles and drop goals).
- `src/levels.js`: chapters, difficulty, `paramsFor`, `boardFor` (square pattern or template), `makeAttempt`, pure. Tested in `tests/levels.test.mjs`.
- `src/layouts.js`: board templates (shapes, teleporters, drops, journeys), `parse`, `check`, `exitDistance`, pure; boards are 5 to `MAX_W` (9) wide
  and 5 to `MAX_H` (13) tall. Tested in `tests/layouts.test.mjs`.
- `src/generated-boards.js`: the generated board library (`g-<n>`, tuned data, append-only; in `SHELL`). Built by `tools/gen-boards.mjs`, tuned by `tools/tune-boards.mjs`.
- `src/generated-fields.js`: the generated box field library (`f-<n>`, tag `field`, append-only; in `SHELL`). Built by `tools/gen-fields.mjs`
  (parts in `tools/fieldgen.mjs`, tested in `tests/fieldgen.test.mjs`).
- `src/bot.js`: greedy bot over the core API, pure; sets each attempt's move limit. Tested in
  `tests/bot.test.mjs`. `tools/sim.mjs`: balance report with it.
- `src/deck.js`: cred, stock, loot and gear offers, pure (`tests/deck.test.mjs`).
- `src/plays.js`: opt-in play log (pure, tested in `tests/plays.test.mjs`); `tools/plays.mjs`: report over
  exported logs (`tests/plays-report.test.mjs`).
- `src/tutorial.js`: new-player tutorial boards (hand-written, 7 x 7) and the guided swaps, pure. Tested in `tests/tutorial.test.mjs`.
- `src/seen.js`: first-time card rules (which board mechanics a level shows first, their cells to highlight, the seen list), pure. Tested in `tests/seen.test.mjs`.
- `src/worker.js`: Web Worker that runs `prepare(level, fails, pick)` off the main thread.
- `src/ui.js`: language, worker client, view model, step animation, drawing (canvas), effects, win art, input, sheets, menu, saving.
- `src/music.js`: generated tracks, one per block of five levels (`trackOf`, `songFor`, `styleFor`, `lanes`), pure. Tested in `tests/music.test.mjs`.
- `src/compose.js`: composer (`compose(style, n)`, `events(song, bar)`), pure; `src/melody.js`: its lead melodies. Tested in `tests/compose.test.mjs`.
- `src/drums.js`: drum hit recipes, rendered offline per song (`HITS`, `kitHits`). `src/voice.js`: the lead voice (`RECIPES`). Tested in
  `tests/drums.test.mjs` (recipes) and `tests/instruments.test.mjs` (hit cache).
- `src/instruments.js`: one node graph per song (`prepare`, `instruments`, `redirectable`). Tested in `tests/instruments.test.mjs`.
- `src/audio.js`: Web Audio player: scheduler, track changes, unlocking, sleep. Tested in `tests/audio.test.mjs` (stubbed `AudioContext`).
- `src/palette.js`: `PALETTES` (standard and colour-blind tile colours) and `paletteFor`, pure. Tested in `tests/palette.test.mjs`.
- `lang/`: all visible text. `languages.json` maps codes to own-language names (only `en` now);
  `<code>.json` holds flat `"key": "text"` pairs with `{placeholders}`. `tests/lang.test.mjs` checks them.
  `tests/helpers.mjs` has shared test builders.
- `fonts/`: Barlow Semi Condensed (latin 400 and 600) and Share Tech Mono (latin 400, terminal text), woff2, self-hosted, with `OFL.txt`.
- `art/`: generated WebP images (lock plates, deck frame, plug, keys, stickers). Everything drawn on the board is code. `docs/art.md` has the prompts, cut-out steps and rules. All of `art/` and `fonts/` must be in `SHELL` and the workflow copy; `tests/shell.test.mjs` checks this.
- `manifest.webmanifest`, `sw.js`, `icons/`: PWA. `sw.js` is network first (revalidates; 3 s
  bounds the wait for response headers only, cache is the offline or slow fallback). `CACHE` is `override-13`; rename it when `sw.js`
  changes how it caches or `SHELL` changes, so `activate` drops the old cache (only `override-`
  caches). `icons/og.png` (1200 x 630) is the link preview card, rendered from `tools/og.html`; not in `SHELL`.
  App icons (a 3 x 3 board with a lit row of three メ; `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` 180, `icon-maskable-512.png`) are rendered
  from `tools/icon.html?size=N` (add `&mask=1` for the maskable one) with `tools/shot.mjs --size NxN --dpr 1`.
- `.github/workflows/pages.yml`: runs `node --test` on pull requests and pushes; on push to
  `master` it deploys to https://thomaslazar.github.io/override/. New site files must be added
  to its copy step and, if needed offline, to `SHELL` in `sw.js`. `.github/pull_request_template.md`: PR checklist.
- `README.md`, `ROADMAP.md`, `CONTRIBUTING.md`, `LICENSE.md` (PolyForm Noncommercial 1.0.0).
- `spike/`: the throwaway prototype. Not part of the game.
- `docs/`: `architecture.md` (how the code works); `music.md` (music guide); `HANDOVER.md`; `art.md` (image workflow); `research/`; `superpowers/` holds the specs and plans (the visual overhaul spec wins on looks).

## Working rules

- Every `localStorage` key and cache name starts with `override-` (now `override-v1`,
  `override-run`, `override-lang`, `override-palette`, `override-plays`, `override-best`, `override-deck`, `override-music`, `override-volume`, `override-seen`, `override-tutorial`, `override-balance`, `override-no-help`, `override-13`; the old `override-theme` is ignored, not deleted); the origin is shared with
  Kiln and Splice, and `sw.js` only deletes `override-` caches.
- Conventional Commits. Ask before committing unless the owner has said otherwise for the
  current work. Work happens on one branch per plan, merged into `master` locally; no pull
  requests. The process:
  - A brainstorm that leads to a spec, plan and implementation runs on its own branch.
  - The owner tests that branch, and it is iterated on (fixes and additions on the same branch)
    until the owner is content.
  - **Merge into `master` only on the owner's go-ahead.**
  - **Never push to origin without the owner's go-ahead for that push.**
- **No attribution of any kind.** Never add `Co-Authored-By:` trailers or "Generated with"
  lines (Claude, Claude Code or any other tool) to commits, PR bodies, issues or docs.
- No em-dashes in UI copy or docs. Use typographic apostrophes (’) in visible text.
- Rerun `node --test` and the sim after rule or balance changes.
- Keep `docs/architecture.md` in step with the code; design decisions go in a spec under `docs/superpowers/specs/`.
- New site files go into the workflow's copy step and, if needed offline, into `SHELL`.
