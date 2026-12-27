Replaced by `2026-12-27-music-revamp-design.md`.

# Music

Status: for the owner's review. Branch: `feat/music`.

## Intent

Override gets generated music, one track per level, in a gritty cyberpunk sound: sawtooth basses and
leads, and a grungy distorted guitar made in code. The owner wants three styles, each on its own and
mixed with each other, and more variety than Splice, whose dark techno is good but wears thin after a
while ("a bit of pep and divergence").

## Goals

- One track per level, generated from the level number, the same on every retry and different on the
  next level.
- Three styles and blends of them:
  - **Darksynth** (Perturbator, Carpenter Brut): driving sawtooth bass, big detuned saw leads, gated
    drums, about 110 to 130 bpm.
  - **Industrial** (Nine Inch Nails): distorted guitar chugs and power chords, mechanical drums,
    metallic hits, more grind than melody.
  - **Noir** (Cyberpunk 2077, Deus Ex): heavy sub bass, dark pads, a slower or half-time feel,
    tension over drive.
  - **Blend:** a level may take its parts from different styles (for example darksynth drums under an
    industrial guitar).
- Variety between levels: style, tempo, key, chord progression, drum feel (straight, half-time,
  broken), lead instrument. Neighbouring levels never share a style (the same rule as goal colours).
- Variety within a track: a short intro (1 or 2 bars, so the groove is there within seconds), then 4 to
  6 distinct sections before anything repeats: for example a breakdown with only guitar and kick, a
  half-time drop, a lead that changes on its repeat, fills that differ per section.
- A Music tab in the menu, in the form of Splice's: a player for any level's track up to the best level
  (any level on a local build), with the track's facts and its patterns lit step by step.
- A Music switch and a volume slider in Settings.

## Non-goals

- Sound effects (matches, specials, payout): a later round. The owner wants to concentrate on music.
- Music that reacts to play (intensity as moves run low): left out for now, levels are quick.
- Win and loss endings (a rising run, a power-down): left out for now.
- One track per run of levels: later, if one track per level turns out too short (see Later).

## Anti-goals

- **No glitch sounds.** None of Splice's falling square-wave blip (`blip`), no static noise bursts
  (`grit`), no bitcrusher (`crush`). The owner dislikes them.
- **Not chiptune.** No square or pulse leads, no 8-bit arps.
- Not Splice's dark techno: not a kick on every beat on every level, not one chord most of the time, not
  the same section order on every track.
- No audio files: every sound is made in code, as in Splice.

## Constraints

- Vanilla ES modules, no dependencies, no build step (CLAUDE.md).
- The generator is pure (no DOM, no audio) and seeded from the level with its own channel
  (`hash(level, 59)`, unused so far), so the music never shifts a level's other draws.
- iOS: audio starts only from a gesture; the silent switch must mute it; suspending must not squeak.
  Splice's player already handles all three.
- Storage keys start with `override-`: `override-music` (on or off, on by default) and
  `override-volume` (0 to 100 in steps of 5, default 100).
- New files go into `SHELL` in `sw.js` (rename `CACHE` to `override-8`) and into the workflow's copy step.
- No em-dashes in copy; typographic apostrophes; all visible text in `lang/en.json`.

## Approaches

1. **Reuse Splice's player, new music and instruments (picked by the owner).** Take Splice's
   `src/audio.js` scheduler and its iOS handling (unlock on gesture, ambient audio session, fade before
   suspend, lookahead on the audio clock); rewrite the generator and every instrument. Keeps what is
   proven on the owner's phone.
2. A new engine from scratch. Solves the same iOS problems again for no gain.
3. Recorded samples for guitar and drums. The most real guitar, but audio files, a bigger download and
   licence questions; a fallback only if the code guitar disappoints.

## How it plays (decided with the owner)

- **Per level.** The level's track starts when the player presses Start on the level start screen,
  fading in on the next bar line.
- **Fail, try again, restart level:** the same track keeps playing, not restarted. The loss sheet and the
  start screen do not stop it.
- **Win:** the track plays on through the win sheet and the next level's start screen; the next track
  starts on Start.
- **Menu:** the track keeps playing (except while the Music tab plays another one, see below).
- **Hidden page:** the audio pauses (Splice's fade then suspend) and continues on return.
- **Music off:** silence; the Music tab still plays when asked, like Splice.

## Sound (the builder's calls, within the styles above)

- **Guitar:** a plucked string by Karplus-Strong, rendered once into buffers when the music starts (per
  needed pitch, or one per string and pitch-shifted by playback rate), through heavy distortion (a
  wave shaper) and a speaker cabinet (low-pass and a mid peak). Palm-muted chugs (short, damped) and
  power chords (root, fifth, octave). Tried early; if it does not convince the owner, recorded samples
  are the fallback (approach 3) and come back to the owner first.
- **Darksynth:** detuned saw stacks for leads, saw bass with a filter envelope, gated snare (short
  reverb, hard cut), driving 8th or 16th bass.
- **Industrial:** guitar, distorted drums, metallic hits (a short inharmonic tone, not a glitch blip),
  steady mechanical patterns.
- **Noir:** sine or triangle sub bass, slow saw pads through a low-pass, sparse drums, half time.
- Splice's reverb (generated impulse), delay, compressor and kick ducking can stay.

## Music tab

A new menu tab, Music, between Run and Settings. Like Splice's:

- a level picker (minus, number, plus) up to the best level, any level on a local build;
- play and stop;
- the track's facts: style or blend, tempo, key, scale;
- its patterns lit step by step, with the section name and the bar;
- it opens on the current level, so the running track shows live;
- while it plays another level's track, the game's track stops; closing the menu goes back to the
  level's own track (or silence when music is off).

No ICE choice, moods or endings (Splice's tab has them; Override has none of them).

## Order of work

The first deliverable is the engine and the Music tab, so the owner can listen early on the local server
from their phone (`http://<laptop-ip>:8081`, over the home wifi) before the rest is wired in. Then the
playback in the game, Settings, docs.

## Tests

- `tests/music.test.mjs`: the same level gives the same track; neighbouring levels differ in style;
  every track has a short intro and 4 to 6 sections before it loops; no part uses a square wave; every
  pattern has 16 steps per bar; tempo, key and notes in range.
- The player is not unit tested (Web Audio), as in Splice; checked by ear on the owner's phone.

## Later

- Done 2026-12-08 (owner: a level is too short for a song to get off the ground): one track per block of five
  levels, breather to spike (1 to 5, 6 to 10, ...), the same song looping across the block (`trackOf`). The Music
  tab picks tracks. When runs come (roadmap item 6) the track can follow the run instead. A song that climbs
  with the block (intro on the breather, peak on the spike) was offered as a later step.
- Sound effects, reaction to play, endings.
- The comms lines in story order per run.

## Calls made after the builder check (my calls, for the owner to check)

- **Neighbour rule:** a track has a main style (the style of most of its parts; a blend names one). Level
  n and level n + 1 never share the main style; built like `goalColours` (odd levels draw freely, even
  levels avoid both neighbours). Tested over levels 1 to 300.
- **Loudness:** volume 100 is about as loud as Splice at 100. The guitar and saw stacks are mixed down to
  fit, with the compressor plus a limiter at the end so a full blend never clips.
- **Guitar first:** the first deliverable includes the guitar, so the owner can judge it before the
  other styles are polished. Its buffers render after the first unlock, in small pieces, so the Start
  tap never stalls; a track whose guitar is not ready yet starts without it for a bar or two.
- **Phone listening:** a local build is any host but `github.io` (`DEV` in `src/ui.js`), so the phone on
  `http://<laptop-ip>:8081` gets every level in the Music tab and the level picker.
- **When a track starts:** whenever a level is in play and audio is unlocked. That is the Start tap
  normally; after a reload that resumes a saved board (no start screen), the first tap on the page.
  Switching Music on in Settings starts the level's track at once.
- **Section length:** 4 or 8 bars by section kind (the intro 1 or 2), so a track runs about 1 to 2 minutes
  before it repeats. If that repeats too soon in play, longer sections or more of them are a tuning step.

## Left to the builder

Tempo ranges per style, the section kinds and their order rules, chord progressions, scales, the exact
instruments and mix, how blends pick their parts, how the Music tab draws its patterns (follow Splice's
look), and the file split (`src/music.js` pure generator, `src/audio.js` player, as in Splice).

## Changed after the first listen (owner feedback, 2026-11-19)

- **Guitar** (research: `docs/research/2026-11-19-guitar-synthesis.md`): fix the lopsided distortion curve (scale by
  the larger side, small bias); palm mutes rendered as damped strings (short, darker buffers), not a volume ramp
  in front of the clipper; several renders per pitch with different seeds and pick positions, a different one per
  take, takes near hard-panned with small random timing and level; the guitar bypasses the synths' section filter;
  a chord stops at the next guitar note (short fade) and its strings are strummed a few ms apart. Turned down (it
  was overpowering) with less harsh mids.
- **Guitar riffs:** a few riff variations per track, with notes other than the root (fifth, octave, the flat second
  and others by scale), varying by section like the lead. The guitar fades or swells in when a section brings it
  and lets its last chord ring out when the next section drops it, never a hard on or off.
- **Lead and bass fit:** the lead's rhythm is built on the bass's grid (notes on bass hits, deliberate rests,
  occasional syncopation), with held notes, a short motif that repeats and answers itself, and chord tones on strong
  beats. Songs 3 and 11 were the examples of the old, disjointed rhythm.
- **Transitions:** the old track closes its filter and fades over two bars; every track opens with a two-bar intro
  (filter opening, no kick in its first bar). Noir runs at 100 to 116 bpm (near the other styles) in half time, so changes
  between styles feel like a change of intensity, not a break.
- **Instrument variety:** each track draws its own instrument settings (guitar amp gain, tone, cab, effects;
  bass waveform, filter, drive; lead voices, detune, filter, delay; pad and drum colour), so no two tracks sound
  alike even in the same style. Anti-goals still bind (no square, no glitch, no bitcrusher, not chiptune).

## Changed after the second listen (owner feedback, 2026-11-22)

- **Guitar:** the palm-muted chugs sounded choppy (struck and muted at once). No more palm mutes: every hit is an
  open string, a single note or a power chord, that rings until the next guitar hit. Riffs have fewer hits (three to
  five a bar, driving 8ths in the climax) so the notes have room to ring.- **Guitar against the bass:** the ringing guitar was too loud and covered the bass. Turned down, moved up an octave
  (standard tuning range, above the bass) with no low cabinet thump. Licks and a locked bass stay in the key (a
  fixed interval over a non-tonic chord could fall outside it).
- **Bass under the guitar:** the bass no longer copies the guitar riff (that sounded flat); on industrial tracks it
  pulses the root in 8ths under it.
- **Metal hit:** the pitched, ringing inharmonic ping was annoying; it is now an unpitched, dry clank (noise through
  two resonant band-passes).
- **Guitar rhythm:** riff hits sit on the 8ths, where the bass plays, so guitar and bass lock together (off-grid
  16ths against the bass's 8ths sounded disjointed, as the lead did before).
- **Industrial bass:** a root on every 8th was repetitive and tiring. Each track now gets its own bass groove (beats
  1 and 3, a few more hits, some on 16ths, octave jumps, a turn at the end) and the guitar takes its hits from the
  bass's notes.
- **Music tab:** picking a track switches at once (80 ms fade), not on a bar line two bars on.
- **Guitar, last round before removal** (an advisor measured the string): the render fell 25 to 35 dB within half a
  second, so the amp saturated only for the attack and each hit was a fizz and a thin pluck. Now the excitation is
  low-passed, the render is normalised by its sustained level, the decay is slower and the drive higher, so it
  holds a saturated level for seconds. The part is sustained power chords only (one or two a bar, 8ths in the
  climax), not in verses. The cabinet has body (220 Hz) and a notch on the fizz (3.6 kHz); both takes use the same
  render, panned ±.7. If this does not convince, the fallback is a saw "synth guitar" through the same amp.
- **Blends** (owner: most blends sounded awkward, level 19 a heavy bass, then near silence, then the bass again; an
  advisor surveyed levels 1 to 200): blends now borrow only the lead or the pad. Drums and bass carry a style's feel,
  kit and groove, and borrowed ones clashed (an industrial bass bare under a noir kit). A guitar comes only with an
  industrial (or, sometimes, darksynth) main style. Intros never carry bass. The first section after the intro has
  kick and bass, no drop follows a breakdown, and a breakdown stays 4 bars unless nothing else can fill the length.
  The industrial bass has fewer hits (beats 1 and 3 plus 4 to 6), notes stay below D3, and its filter envelope and
  drive are capped (4 and .8).
- **Bass too much** (owner: overpowering, the same line in every industrial track, darksynth too; an advisor
  measured 10 to 16 dB of bass over the lead): bass, grind and sub turned down, lead up; the sub only where the bass
  rests (intros, breakdowns, noir); bass notes are short plucks; two-bar phrases with an answer bar; sections thin
  the bass (verses on beats 1 and 3); darksynth picks one of five patterns; the industrial groove forces only beat 1.
- **Blends dropped** (owner, 2026-11-22: they don't work well): every part comes from the track's own style.

## Changed after the third listen (owner feedback, 2026-11-22)

- Owner: "stuff constantly comes out of nowhere and doesn't fit, or some things overpower other things" (a melody
  out of the blue in the climax, a shredding guitar in a drop, a drop where nothing happens, a melody drowned by
  pad and bass). An advisor reviewed each style whole.
- **Fixed forms per style** replace the random section draw: intro, groove, theme (the lead's melody), the middle
  (darksynth drive, industrial guitar riff; none in noir), break, build, peak. One foreground at a time; the lead
  states its theme early and returns at the peak; no drop and no half-time sections.
- **Variation stays:** tempo, key, scale, chords, drum, bass, lead and guitar patterns and every instrument's colour
  are still per track; within the form the groove is 4 or 8 bars, half the darksynth and industrial tracks take the
  break before the middle, half the intros bring a kick in.
- **Entries:** the guitar's first chord swells in over the bar before its section.
- **Levels:** the lead is louder, not ducked, and as loud with one voice as with four; pad and guitar step back
  under it; on industrial pad and guitar never play together.
- **Noir lead muted** (owner: in noir the lead is now the thing in your face): quieter (.2 against .32) and darker
  (low-pass 1 to 1.8 kHz, little filter envelope).
- **Guitar all song or not at all** (owner, level 9: the guitar appeared suddenly, drowned everything and the melody
  vanished): a guitar track has its guitar in every section with drums, as the bed in place of the pad, at a lower
  level (.04, .03 under the lead); the industrial riff section keeps the lead.
- **Guitar on the backburner** (owner: "we can't seem to find a middle ground where it doesn't just drown out
  everything"): no track plays it. The code stays (`GUITAR` in music.js); industrial's middle is a drive with the
  pad and the metal clank.
- **Industrial bass rhythm** (owner, level 2: the bass behaves weird and dissonant): its hits landed on random 16ths
  between the beats; now they sit on the 8ths, with at most a 16th lead-in into the next bar. Bass notes are kept
  in key (a fifth over a diminished chord fell outside it).
- **Thin bass** (owner, level 2: only the first bass note sounds while others light up): thinning kept only notes on
  beats 1 and 3, so a pattern without a beat-3 note played one note a bar. It now plays every other note of the
  pattern, and the Music tab shows the thinned line in those sections.
- **Music tab shows what plays** (owner: "make sure all lines show what is actually currently playing"): the player
  and the grid read the same per-bar plan, so the answer bar, the lead's alternating bars, thinning, fills and the
  intro's late kick all show as they sound.
- **Pad** (owner: overwhelmingly loud in some noir tracks, and same-y): noir's four-note chords were 2.5 dB louder
  than the triads; the pad is now levelled by note count and noir's pad bus is 75%. Each track draws its own pad
  character: wave (sawtooth, triangle, sine), attack, voice spread, filter drift, and on some darksynth and
  industrial tracks an 8th-note pulse.
- **Music tab:** pad and sub rows (where their chords start, the pad's pulses).
- **Guitar as lead** (owner: try the guitar in place of the lead on some industrial songs): half the industrial
  tracks play the melody on the guitar, single ringing notes; the riff bed stays off.
- **After sleep** (owner: the music stops when the phone sleeps and does not come back without a reload): a
  context that a gesture cannot resume is replaced on the next gesture.
- **Melody leaps** (owner, level 4 peak: the guitar makes a weird jump mid-pattern): a guitar melody bar that went
  above E5 dropped single notes an octave, breaking the line; now the whole bar moves. The melody generator also
  leapt far on beats (any chord tone in the octave); it now takes a near chord tone, so leaps over 9 semitones fell
  from 4% to under 1% of moves. The guitar melody is a little quieter (.8 `GTR`).
