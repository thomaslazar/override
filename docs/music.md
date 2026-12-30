# The music system: how it works, how to reuse it, how to add a style

A guide for whoever ports this music to another game (Splice first), adds or changes a style, or hunts a sound fault.
It is meant to be copied along with the code. `architecture.md` has the short reference for Override itself.

Everything is made in code: no audio files, no dependencies, no build step. A song is a pure function of a style and
a number, so the same track always sounds the same.

Contents: [1 Overview](#1-overview) · [2 Use it in another game](#2-use-it-in-another-game) ·
[3 Back into Splice](#3-back-into-splice) · [4 How a song is made](#4-how-a-song-is-made) ·
[5 Add a style](#5-add-a-style) · [6 Change a sound](#6-change-a-sound) · [7 Levels](#7-levels) ·
[8 What we learned](#8-what-we-learned) · [9 Fault finder](#9-fault-finder) · [10 How to test](#10-how-to-test) ·
[11 Open points](#11-open-points)

## 1 Overview

```
compose(style, n)  ->  song (plain data)
events(song, bar)  ->  notes of one bar { i, s, len, n, v }
                          |
prepare(ctx, song) ->  drum hits and reverbs, computed before the song starts
instruments(...)   ->  one node graph per song: play, cut, leave, stay, close
                          |
audio.js           ->  scheduler, track changes, unlock, sleep, volume
```

| File | Job | Needs |
|---|---|---|
| `src/compose.js` | styles as data, `compose`, `events`, `sectionAt` | `mulberry32`, `melody.js` |
| `src/melody.js` | the tune: seven ways to build one | nothing |
| `src/drums.js` | drum recipes, rendered offline to buffers | `mulberry32`, `OfflineAudioContext` |
| `src/voice.js` | the lead: one voice that never stops, six recipes | nothing |
| `src/instruments.js` | all other sounds, effects, levels | `mulberry32`, `drums.js`, `voice.js` |
| `src/audio.js` | the player | `compose.js`, `instruments.js` |
| `src/music.js` | **Override only**: which level gets which track, grid for the Music page | `rngFor`, `compose.js` |

The first six files know nothing about the game: no DOM ids, no storage, no text. `compose.js` and `melody.js` run
in Node.

An event: `i` instrument, `s` step (0 to 15), `len` in steps, `n` MIDI note (an array for chords, 0 for most drums),
`v` level 0 to 1. Instruments: `kick snare tom hat open metal bass arp stab pad choir lead lead2 soft crash impact
riser` (`soft` is the lead played quietly, `lead2` its octave).

## 2 Use it in another game

Tested on 2026-12-30: these files in an empty project with the page below play, and change tracks on a bar line.

1. Copy the first six files of the table into `src/`. Copy `tools/music-probe.html` and
   `tests/{compose,drums,instruments,audio}.test.mjs` too: they are the safety net.
2. Give them a `src/core.js` that exports `mulberry32` (or change the three import lines):
   ```js
   export function mulberry32(a) {
     return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 };
   }
   ```
   Another generator works, but every song comes out different from the ones that were tuned by ear.
3. Wire up the player:
   ```js
   import { compose } from './compose.js';
   import * as player from './audio.js';

   // all four: iOS counts only some of them as a gesture that may start sound
   for (const ev of ['pointerup', 'touchend', 'keydown', 'pointerdown']) addEventListener(ev, player.unlock, { capture: true, passive: true });
   document.addEventListener('visibilitychange', () => player.setHidden(document.hidden));
   addEventListener('pageshow', () => player.setHidden(document.hidden));   // back from Safari's page cache

   const play = (style, n) => player.playSong({ ...compose(style, n), id: `${style}:${n}` });
   ```
   **The `id` is required.** The player compares ids to decide whether the wanted song is already playing.
4. Add the files to the service worker's file list and rename its cache. If the deploy copies files one by one, add
   them there too.

The player:

| Call | Does |
|---|---|
| `unlock(e)` | from every gesture; safe to call often |
| `playSong(song)` | same id: keeps playing. Another id: takes over on a bar line 1.5 to 2.5 bars on |
| `playSong(song, true)` | takes over at once (for a track picker) |
| `stopSong()` | fades out in .4 s |
| `setOn(bool)`, `setVolume(0..1)`, `setHidden(bool)` | setting, slider, page hidden |
| `position()` | `{ state: 'idle' \| 'load' \| 'play', song, section, bar, total, step }` for a display |
| `needsTap()` | the music waits for a tap (after an iPhone was asleep): show a hint |
| `audioState()` | the context's state as text, for finding faults on a phone |

Which song when is the game's own decision (`music.js` in Override: one track per five levels, all six styles once in
every six tracks, neighbours never alike). Two rules:

- **Number the songs of a style 1, 2, 3, ...** Do not pass a hash or a random seed as `n`. Choices are dealt like
  cards, so only consecutive numbers are guaranteed to differ, and dealing gets slower with `n` (47 ms at a million).
- Change songs rarely. Starting one costs work (section 8, Performance), and a song needs time to unfold: a form
  is 32 to 48 bars.

## 3 Back into Splice

Checked against Splice at `cc64635`. Nothing has been ported yet; the steps marked * are designs, not tested code.

What fits already: Splice's `src/core.js` has the same `mulberry32` (same numbers), its page already calls `unlock`
on the same four events, and `playSong`, `stopSong`, `setOn`, `setHidden`, `setVolume` have the same names.

What is missing or different:

| Splice has | Here | What to do |
|---|---|---|
| `songFor(level, ice)` in its own `music.js` | `compose(style, n)` | New `songFor`: choose the style (for example by host tier or theme), number the songs of each style in order, set `id` to `level:ice` |
| `position()` with `id`, `step` from the song's start | `song.id`, `step` within the bar, `total` bars | adapt the Music tab |
| the Music tab draws `kick`, `hat`, `arps`, `gate`, ... | `events(song, bar)` | take `LANES` and `lanes()` from Override's `music.js` |
| `setMood(0..2)`: open filter, 16th hats, alarm | none | * add the extra hats and the alarm to `cur.bar` in `play()` of `audio.js`, where a bar's events are fetched; take the alarm's square wave out |
| `winSong()`: a rising run, then a fade | none | * play the run with `graph.play({ i: 'arp', ... })`, then `retire(2.4)` |
| `loseSong()`: the filter closes under a falling tone | `graph.leave(from, to)` already closes a filter while it fades | * `retire(1.4)`, plus a falling tone as a new entry in `PLAY` |
| a song that ended starts over with `playSong` | the same id keeps playing | after `retire`, `cur` is empty, so `playSong` starts it again |
| ICE bends the track | none | * see below |

ICE as a change to the song before it is played *. Copy the song first, and put the ICE into its `id`:

| ICE | Change |
|---|---|
| black | delete `arp` from every section's `on` |
| lock, seal | `song.arp.fig = [0]`; seal also `song.arp.every = 2` |
| scrambler | a new `song.arp.fig` with more steps |
| blink | drop arp events from step 10 on in `events` |
| lag | `song.knob.echo = 6` and more `echo` in the mix |
| monochrome | `song.knob.bright = .5` |
| jam | `song.knob.echo` low; repeat the bass note of step 12 |
| jitter, static | need a vibrato or a bit crusher on the arp bus in `instruments.js` |

Splice plays one track per level. Keep a track for several levels, or measure the start of a song on a phone first.
Splice's own dark techno exists as a trial seventh style in section 5.

## 4 How a song is made

**Tempo, scale, root** come from the style's ranges.

**Dealt like cards** (`deal`): chord sequence, drum patterns, bass, form, melody type, lead, drum kit. Every entry of
a list comes up once before any repeats, and two songs in a row never share one. This matters more than long lists:
plain random picks repeated themselves next to each other all the time.

**Form**: a list of sections, `[name, bars, layers, filter]`. The filter runs from 0 (closed) to 1; a pair sweeps over
the section. `lead!` is the bigger version for the last chorus. Past its end a song goes back to the section after the
intro.

**Drums**: patterns as strings, `X` loud, `x` medium, `o` ghost, `.` rest. Under the melody another hat pattern plays.
The last bar of a section hands over with the style's fill.

**Bass**: either a dealt pattern (`bass: [...]`) or, with `bass: null`, notes from a small random cell on a regular
figure. The second bar has the same rhythm and another ending. `low` puts each bar's root in the octave with the
smallest leaps.

**Arp**: 3 to 8 chord tones run against the 16ths, so odd lengths drift over the bar.

**Melody**: one of seven types over eight bars; the best of 40 drafts, by a score. Few drafts on purpose: the best of
400 was always the same kind of tune.

| Type | Idea |
|---|---|
| `anthem` | idea, answer, idea, ending; then higher: the sing-along chorus |
| `riff` | one short figure, only its tail changes |
| `call` | a question on beat 1, an answer from another register |
| `long` | few long notes in one arc |
| `stairs` | the same figure one step higher every bar |
| `pedal` | a fixed low note answers a moving line |
| `run` | a quick run that lands on a long note |

Breaks get a second tune of another type. The octave is chosen per song so that the middle of the tune sits on the
style's `REGISTER`.

**Arrangement** (`events`): hats, metal, arp and pad start two bars before their section and end two bars after it.
Arp and chords step back while the melody plays. The melody is hinted at quietly four bars before its section. A
section without bass keeps one held note.

**What changes existing songs.** Every draw comes from the style's position in `STYLES` and the song number.

| Change | Effect on songs already tuned |
|---|---|
| a new style at the **end** of `STYLE` | none (tested: 40 songs of each of the six, note for note) |
| a style inserted, moved or removed | every style after it changes |
| an entry added to a list of a style | that list is dealt anew in that style |
| a new `r()` call in `compose` | everything drawn after it changes. Use a generator of its own (see `swing`) |
| levels, patches, recipes, knob use in `instruments.js` | sound only, the notes stay |

## 5 Add a style

**What makes a style.** What we found to separate them, in order of effect: drum sounds and beat, bass sound and
rhythm, tempo, scale and chords, form, lead sound. Patterns alone do not do it: six styles on one drum synth sounded
like one style.

| Style | BPM | Scales | Beat and bass | Drums | Lead | Direction |
|---|---|---|---|---|---|---|
| futurepop | 130-138 | minor | four on the floor, bass between the kicks | clean kick, clap, metallic hats | wide, bright | Apoptygma Berzerk |
| ebm | 126-140 | minor, harmonic, phrygian | four on the floor, running 16th bass, marching snare | hard short kick, dry crack | tight or driven | Funker Vogt |
| darkelectro | 94-112 | phrygian, harmonic | broken or stomping, slow bass | long boomy kick, burst in a dark room, metal | dark, wide | :wumpscut: |
| darksynth | 100-124 | minor, harmonic | driving 8ths and 16ths | punchy kick, gated snare, falling toms | wide or driven | Perturbator, Carpenter Brut |
| industrial | 104-128 | phrygian, minor | broken, every second song half-time | crunched kick, trashy snare, metal | driven | Nine Inch Nails |
| noir | 84-100 | dorian, minor, harmonic | half-time, sparse, swings | soft thump, snap with echo | dark, wide | Cyberpunk 2077, Deus Ex |

What shapes a drum kit, for a new one:

| | Clean and danceable | Dry and hard | Dirty and big | Crunchy | Soft |
|---|---|---|---|---|---|
| Kick | 260 to 50 Hz in 40 ms, hardly any drive | 450 to 55 Hz, a knock at 200 Hz, asymmetric drive | 380 to 46 Hz slowly, room **before** heavy drive, 10 bit | 600 to 52 Hz slowly, so that the drive catches the sweep | 120 to 42 Hz, no click |
| Snare | noise at 3 to 5 kHz with a clap | short crack, small room | noise at 1.8 kHz, dark room before the drive | wavefolder, crushed | a snap, nothing under 500 Hz |
| Hats | FM pairs above 6 kHz | few | low-passed, 8 bit | crushed | filtered ticks |

**Where a style lives.** All of these need an entry; the third column is what happens without one.

| File | Table | Missing entry |
|---|---|---|
| `compose.js` | `STYLE` (last!) | |
| | `FILLS` | throws at the first fill (not needed with `quiet: 1`) |
| | `LEADS`, `KITS` | `compose` throws |
| | `REGISTER` | broken lead notes; the test finds them |
| | `ASIDE`, per arp and bed used | style missing: throws; sound missing: that sound does not step back |
| `instruments.js` | `BASS`, `TOP`, `SPACE`, `DUCK`, `MIX`, `TRIM`, `HIT_LV` | throws; without `TRIM` it plays at untuned levels |
| | `usual` (notes per bar of a normal bass, near the end of the file) | the bass throws, **and the probe page hangs without a message** |
| | `bassDrive` | falls back to a hard drive |
| tests | `FILL` in `compose.test.mjs`; the tom test if the style uses toms | fails |
| Override | `FIRST` and the sixes in `music.js`, `style_...` and `sec_...` texts in `lang/en.json` and `ui.js`, `music.test.mjs` | not played, or no name |

`styleFor` assumes six styles in several places (`/ 6`, `% 6`, `[5]`, and `songFor`). A seventh one in the rotation
changes which style later tracks have.

Some behaviour is tied to a style's name, not to a table: grep for the quoted names. Swing and uneven hits
(noir), choir in breaks and held bass (darkelectro), a 3.4 s reverb and the late open hat (both), quiet 16th hats
(futurepop), the bass cell of the `bass: null` styles (ebm, or the one for everything else).

Optional fields of a style: `legato` (bass notes held to the next), `fig` and `every` (arp lengths and steps per
note), `quiet` (no fills), `half` (kick and snare lists for every second song), `stab`, `metal`.

**Worked example: dark techno**, close to Splice's music. It passes all composition tests and measures within about
1 dB of EBM, without faults. **Nobody has heard it, and it is not in the game.**

`compose.js`, at the end of `STYLE`:

```js
techno: {
  bpm: [122, 134], scales: ['minor', 'phrygian', 'dorian'], roots: [36, 43], few: 1, many: 2, shapes: ['riff', 'pedal', 'long', 'call'],
  progs: [[0, 0, 5, 6], [0, 5, 3, 6], [0, 0, 1, 0], [0, 3, 5, 4], [0, 0, 0, 5], [0, 6, 5, 6]],
  kick: ['X... X... X... X...', 'X... X... X... X.x.'], snare: ['.... X... .... X...', '.... X... .... X..o'], hat: ['..x. ..x. ..x. ..x.', 'x.xo x.xo x.xo x.xo', 'ooxo ooxo ooxo ooxo'],
  bass: ['..X. ..X. ..X. ..X.', '.xXx .xXx .xXx .xXx', '..Xx ..Xx ..Xx ..Xx'], fig: [3, 5, 6, 8], every: 1,
  beds: ['dark', 'cold'], arps: ['zap', 'pluck'],
  forms: [
    [['intro', 8, 'kick hat pad', [.3, .5]], ['build', 8, 'kick hat bass pad', [.45, .65]], ['main', 8, 'kick snare hat open bass arp pad', .8], ['drive', 8, 'kick snare hat open bass arp pad lead', .95], ['break', 8, 'hat arp pad soft', [.4, .8]], ['drive 2', 8, 'kick snare hat open bass arp pad lead!', 1]],
    [['intro', 8, 'kick hat arp', [.3, .55]], ['main', 8, 'kick snare hat bass arp', .7], ['drive', 8, 'kick snare hat open bass arp pad lead', .95], ['break', 8, 'hat pad soft', [.45, .7]], ['drive 2', 8, 'kick snare hat open bass arp pad lead!', 1]]],
},
```

In the other tables of `compose.js`:

```js
FILLS:    techno: SNARES,
LEADS:    techno: ['tight', 'dusk', 'driven'],
KITS:     techno: { kick: ['punchy', 'hard'], snare: ['clap', 'crack'], hat: ['metallic', 'gritty'], metal: ['plate'] },
REGISTER: techno: 69,
ASIDE:    techno: { zap: .7, pluck: .7, dark: .6, cold: .9 },
```

`instruments.js`:

```js
BASS:   techno: { osc: [['sawtooth', 1, 0, .7, 0], ['sine', 1, 0, .7, 0]], lp: [2000, 2000, 500, .001, .12, 4], amp: [.003, .12, .5, .05] },
TOP:    techno: .5,
SPACE:  techno: [2.2, .5, 3, .22, .45, .45, .08, 1.2],
DUCK:   techno: .4,
MIX:    techno: { drums: .85, bass: .24, arp: .24, pad: .2, stab: .3, lead: .29, verb: .3, echo: .3 },
TRIM:   techno: { snare: 1.4, hat: 2.4, open: 1.5, lead: .7, lead2: .55 },
HIT_LV: techno: { ...CYMBALS, kick: 1.15, snare: .45 },
usual:  techno: 8,
```

**Order of work**

1. Notes first: the `compose.js` tables, then `node --test tests/compose.test.mjs`. A failing rule names style and song.
2. Copy the sound tables from the nearest style.
3. Open the probe with `?style=<name>,<nearest>&n=1-3` and correct levels by the rules in section 7.
4. Let someone listen to songs 1 to 3 on headphones **and** on a phone.

## 6 Change a sound

The recipe formats are explained in comments above each table.

- **Bass, arp, pads, stabs** (`PATCH`, `BASS`): oscillators, one filter course, one level course, optional FM. A new
  arp or bed also needs an entry in `LEVEL` (default 1) and in `ASIDE` of each style that uses it.
- **Lead** (`RECIPES` in `voice.js`): a recipe can inherit with `base`. New ones need `LEAD_LEVEL`. If its notes should
  run into each other, add it to `legato` in `events`.
- **Drums** (`HITS` in `drums.js`): a new hit only needs a recipe and a place in `KITS`; it is levelled automatically.
  A hat needs an entry under `hat` **and** `open`.
- **Per song** (`knob`): brightness, detune, bass drive, reverb and echo vary a little, so two songs with the same
  patch still differ. Drum hits vary in `vary`.

What makes a drum sound dirty: give the distortion something to work on. A clean low tone through `tanh` only gets
longer, not dirtier. Mix noise and room in **before** the drive, lift the mids before it, and let the pitch still
sweep while it clips.

## 7 Levels

Measured with the probe, never by the peak or raw level: ears hear bright sounds as louder. The first balance was
made by raw level and had the hats inaudible and the lead far too loud.

Targets, as the loudest moment of each part in the last chorus against the kick:

| Part | Under the kick |
|---|---|
| snare | about 4 dB |
| bass, lead | about 5 dB |
| arp, chords, stabs | 9 to 11 dB, more while the melody plays |
| metal | about 11 dB |
| hats | about 14 dB |

The probe prints every part twice, full range / above 250 Hz. **The second number is what a phone plays.**

- Above 250 Hz the melody should be 3 dB or more over arp, pad and stab, and the kick at most 3 dB over the snare.
  The probe marks both.
- Two kicks equally loud over the full range can differ by 11 dB on a phone. `level()` therefore counts everything
  above 250 Hz four times for kicks.
- Peaks under .98 (`TOP` per style). The limiter is a safety net and should hardly work.

Known and accepted: the melody is less than 3 dB over the stabs in EBM 1 and industrial 1 and 3.

| Knob | Where |
|---|---|
| whole style | `TOP` |
| a bus | `MIX` |
| one part | `TRIM`; drums `HIT_LV` |
| one patch in all styles | `LEVEL`, `LEAD_LEVEL` |
| arp and chords under the melody | `ASIDE` |
| lead space | `SPACE` |

## 8 What we learned

Found over 23 versions of a listening page, a review by a second model, and the build. Each line was a fault someone
heard, or an attempt that failed.

### Composition

- **A single hole in a running bass sounds like a broken player.** Rests must be regular. Same for a bass that drops
  most of an octave at a bar line.
- **A high or loud note right after the beat sounds late**, even when it is exactly in time. Put accents on the beat
  or the half beat. This goes for bass, arp and melody.
- A loud off-beat kick needs a bass note with it.
- A bass that only plays between the beats and never on a beat or half beat sounds off.
- An arp that climbs and then plunges back sounds like a dropped note. Small steps, ending near the start.
- A snare roll must land on something. Without a kick on the next beat 1 there is a hole.
- A melody needs beat 1 often enough, and no stray last 16th.
- Hard section changes sound like another song. Let layers overlap two bars and the filter glide.
- An intro needs a beat or chords. A bass note and random metal hits alone sounded broken.

### Lead

This took the most attempts. What failed, and why:

| Attempt | Why it failed |
|---|---|
| darker and further back | the problem was midrange, not treble. Low-passed saws at 2 to 4 kHz are the sound of an 80s keyboard |
| chorus effect, ten variations | that effect is itself an 80s sound |
| no lead: the arp, chords or fragments carry the tune | the tune got lost. It needs one voice in front |
| richer computed waves | richness was never missing |
| guitar | a pure tone through hard drive becomes a square wave. Do not synthesise one |
| choir as chords | artificial. Fine as a faint colour in a break |
| two detuned saws into distortion | they cancel each other: 15 dB of wobble. One steady centre voice fixes it |
| short plucked lead | too quiet to carry the tune |

What worked, all of it together:

1. **Oscillators that never stop.** New oscillators start in step, so every note began identically. That is what makes
   a cheap keyboard.
2. **Bright**: a filter that opens to 5 to 10 kHz and never closes below a few times the note's pitch.
3. **Gaps** between notes; short notes sound for 65 % of their length.
4. **Its own reverb and echo**, more of it than feels right, and it dips with the kick.
5. **One register per style.** Before, the middle of the tune was anywhere within two octaves.
6. **The arp keeps playing**, and a quiet preview comes before the melody section.
7. Vibrato only on long notes, late, at a slightly different speed each time.

### Mix

- **No compressor over the whole mix.** Every snare turned the bass down by up to 3 dB.
- **No distortion shared by several drums**, for the same reason. Put it into each hit.
- Only loud kicks duck, and they do not duck the arp or stabs: a kick on one note made that note drop out.
- A snare with energy at 150 to 400 Hz covers the bass. Its body may last 40 to 70 ms; length and fullness belong
  above 900 Hz.
- Struck sine tones (bell, anvil, cowbell) ring over everything. Metal is made of noise here.
- A filter must not close below a note's second harmonic, or high notes die earlier than low ones.
- Taste rule of the owner: no square waves.

### Browsers

- **Firefox: keep every shared node at two channels** (`share()`). When a stereo echo starts or ends, a mix flips
  between mono and stereo; Firefox then restarts the limiter and cuts a few ms of silence into everything. We hunted
  this for a dozen versions as a "bass drop", because it was only tested in Chromium.
- Firefox has no `cancelAndHoldAtTime`. Use `setTargetAtTime` chains, or `redirectable()` for a ramp that may change
  its goal.
- `cancelScheduledValues` alone drops the running ramp and jumps back to its start.
- **A fade must end before the next song starts**, not at the same time: rounding put it a hair late in about half
  the cases, and the old song came back at full level for .1 s. Hence one graph per song and silence 30 ms before the
  bar line.
- Stop an oscillator only when its note is inaudible, or it clicks.
- iOS: only a tap may start audio, not a swipe. A tab that was left can say `running` and stay silent, so the first
  tap builds a new context. `navigator.audioSession.type = 'ambient'` respects the silent switch. A hard suspend
  squeaked, so fade first.

### Performance

- One song costs 24 to 34 % of real time in choruses, on the laptop in Chromium. On the owner's iPhone it played
  without crackling or stutter.
- Drum hits took about 37 ms each on the laptop. They are cached (60 hits, about ten songs).
- Filling and assigning a reverb blocks the page. `prepare` splits all of it into short steps.
- Finished notes are unplugged from their buses, or they keep costing.

If a phone struggles, cut in this order (none tried yet): `latencyHint: 'playback'`; the second lead voice only in
the last chorus; `oversample: 'none'`; fewer lead saws; shorter or shared reverbs; two saws per chord note; one echo.

## 9 Fault finder

| You hear | Look at |
|---|---|
| "a note drops out", regularly | bass or arp pattern (tests), then ducking, then the filter closing |
| a drop at bar changes or snares, only in Firefox | a shared node without `share()` |
| an instrument gets quieter when another plays | something shared: compressor, drive, duck. If the level is steady, it is covered: compare the ranges |
| clicks at note ends | the oscillator stops too early |
| "off rhythm" although the timing is right | an accent right after the beat |
| wobble on a held note | detuned voices into distortion |
| "du du du" lead | dips between connected notes: check `tied` in `voice.js` |
| a blip at a track change | something shared between the two songs |
| "too loud" on a phone only | the number above 250 Hz |
| "cheap keyboard" | the seven points under Lead |
| all songs alike | drum and bass sounds first, then melody types, then patterns |
| the probe page never finishes | a missing table entry (usually `usual`): play the style on a page and read the console |

**Listen to the exact words.** "Right after the bar change" and "with the snare on" were both right from the start.
Useful questions: which browser, headphones or phone, low or high sound, which section. Then mute one instrument at a
time. A mute button and a volume slider are different tests: ours muted more than the slider did, and that showed it.

## 10 How to test

- **Rules**: `node --test`. `compose.test.mjs` checks 200 songs per style; every fault of section 8 that can be read
  from the notes is a test. New fault heard: add a test first.
- **Sound**: serve the repo, open `tools/music-probe.html?style=ebm&n=1-3`. It prints peak, loudness, bad samples,
  dropouts, load and every part's level, and plays nothing. `?leave` checks the fades.
- **Both in Chromium and in Firefox.** `&post` sends the text to a server, for a browser that can only be given an
  address.
- Measure a part **with** the others playing too: ducking and limiting do not show in a solo.
- Through a limiter, compare only renders that both went through it (it adds a small delay).
- **Ears decide.** Numbers find faults, they do not find good sounds. What worked: a throwaway page with one card per
  style, a version number at the top, mute buttons, a jump to the melody, and a switch between two to four variants
  **while the song plays**. Change one thing per version.

## 11 Open points

- A high "ding" when leaving the app on an iPhone was reported once and not found: 14 recorded fades on the laptop
  were clean. It has not been noticed since.
- The probe calls `ctx.suspend` on an offline context, which Firefox lacks. There every note is created at once, so
  its load number is about twice as high.
- A drum render that never finishes would block later tracks until a reload. Not seen so far.
- Wanted acoustic sounds (piano for noir, guitar) would need recordings. Only CC0 ones can go into a public repo.

Designs: `superpowers/specs/2026-12-27-music-revamp-design.md`; the version before it:
`superpowers/specs/2026-11-19-music-design.md`.
