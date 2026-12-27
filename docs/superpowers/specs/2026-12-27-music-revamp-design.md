# Music revamp: design

Replaces the composer, the instruments and most of the player of `2026-11-19-music-design.md`. Settled with the
owner over 23 versions of a throwaway listening page (`spike/music/`, not in git). The page is the reference for
how everything should sound; where this document and the page disagree on a sound, the page wins.

## Why

Issue #7 and the owner: every track sounds the same, instruments of one type always sound alike, the leads are
boring, and there is a blip when the track changes between blocks of five levels.

## Goals

- Six styles that differ in sound, rhythm, harmony and form: futurepop, EBM, dark electro, darksynth, industrial, noir.
- Neighbouring tracks never share a style; tracks of one style never share neighbouring melody types, chord
  sequences or lead sounds.
- A lead that belongs to the track, drums with character, instruments that leave each other room.
- No blip at a track change, and no dropouts in Firefox.

Not goals: vocals, a guitar, recorded samples, new settings, a choice of style for the player.

Rules that stay: no audio files, no square waves, seeded and pure composer, one track per block of five levels,
the Music tab, the switch on a bar line, the iOS recovery, `override-music` and `override-volume`.

## Approaches

1. More sounds, same composer: small, but melodies and forms stay boring.
2. **New composer and new instruments (picked).** Largest, needs the owner's ears; fixes all complaints.
3. Hand-written hooks with generated arrangements: catchy sooner, but the riffs would be recognised.

## Tracks and styles

- `trackOf` stays. Style order of tracks 1 to 6: futurepop, dark electro, darksynth, EBM, noir, industrial.
  Every later group of six is a seeded shuffle whose first style differs from the last one of the group before.
- The n-th track of a style is that style's song number n, the numbers used on the listening page.

## Composer

As on the page: section forms per style, layers fading in and out over borders, bass roots with the smallest leaps,
a figure for the arp without plunges, seven melody types (anthem, riff, call, long, stairs, pedal, run) with a
second tune for breaks, choices dealt like cards. Every fault the owner heard is an automatic test.

New drum rhythms, not on the page yet:

| Style | Change |
|---|---|
| Futurepop | quiet 16th hats between the main ones in the last chorus |
| EBM | section fills are snare rolls, never toms |
| Dark electro | two stomping four-on-the-floor kicks join; no ghost snares, a half-time snare joins; the fill is two low booms |
| Darksynth | six falling toms as the fill |
| Industrial | every second track in half time; the fill is two metal hits and a snare |
| Noir | swing of 54 to 58%, hats and snares vary a little in loudness; no fills |
| All | choruses use another hat pattern than the verses |

## Sound

- Lead: one voice per song that never stops running, six recipes (wide, wide with octave, tight, wide and dark,
  driven, driven hard), three per style; its own room and echo, dipping with the kick.
- Drums: every hit is computed once per song before it starts, with distortion, room and grit inside, and varied a
  little per track. The hard-clipped kick and the old drum machine are dropped; the old metal sheet becomes a recipe.
- Balance rules, measured as perceived loudness and again above 250 Hz (what a phone plays): the melody leads arp
  and chords; arp and chords step back while it plays; a kick never sticks out above 250 Hz.
- No compressor over the mix, only a safety limiter. Shared nodes are held at two channels, or Firefox restarts
  them and cuts a few ms of silence into the sound.

## Player

- Each song has its own node graph. At a switch the old one fades out and closes its filter over 1.5 to 2.5 bars,
  is silent 30 ms before the bar line, and is then thrown away with its echoes. The new graph starts at full level.
  Nothing is shared, so nothing can jump: that is the fix for the blip.
- Drum hits are computed when a track is asked for. If they are not ready at the bar line, the switch waits a bar.
- Overall loudness stays near the old player's, so nobody's volume setting becomes wrong.
- Everything about unlocking, sleeping, hidden tabs and rebuilding a stuck context stays as it is.

## Music tab

Same picker, facts and grid. Lanes: kick, snare (with toms), hats, open hat, metal, bass, arp, chords, melody. New names for
styles and sections go into `lang/en.json`.

## Risks

- Phone load and the time to compute the drums are untested on a phone. The owner tests a deployed version; if it
  crackles, fewer unison voices and one shared reverb are the first things to cut.
- Nobody has heard the new rhythms yet.
