// Plays the songs of music.js with Web Audio. Every sound is made here: no audio files.
// Browsers only start audio from a user gesture, so nothing plays until unlock() runs in one.
// The scheduler looks ahead (LOOK seconds, every TICK ms) and places notes on the audio clock.
// Every song has a node graph of its own (instruments.js). At a change the old one walks off and is thrown away with its
// echoes, and the new one starts at full level; they share nothing, so nothing can jump.
import { STEPS, events, sectionAt } from './compose.js';
import { prepare, instruments, redirectable } from './instruments.js';

const LOOK = .2, TICK = 25, FADE = .06;   // FADE: seconds to fade out before suspending (a hard suspend squeaked on iOS)
const LEVEL = .9;   // as loud as the player before this one, averaged over tracks 1 to 6, so that nobody’s volume setting is wrong
let ctx = null, on = true, hidden = false, vol = 1, nap = 0, asleep = false, timer = 0;
let out = null, level = 0, setLevel = null;   // the output gain, where it is headed and what sends it there
let cur = null;    // the playing song: { song, graph, step, at, swap, leaving, bar }; step comes next, at its time; swap: the step at which next takes over (0: none)
let next = null;   // the wanted song: { song, from, ready }; from: the step it starts on, ready: the result of prepare
let gone = [], free = 0, busy = null;   // graphs fading out, [graph, when to close it]; when the last one is silent; the context a prepare runs on
const IOS = /iP(hone|ad|od)/.test(globalThis.navigator?.userAgent ?? '') || (globalThis.navigator?.platform === 'MacIntel' && globalThis.navigator.maxTouchPoints > 1);   // iPadOS reports a Mac
let stuck = false, back = false;   // a context that did not resume; an iOS tab that was left
const sp = song => 15 / song.bpm;   // seconds per step

/* ---------- graph ---------- */
function build() {
  const nav = globalThis.navigator;
  if (nav?.audioSession) try { nav.audioSession.type = 'ambient'; } catch (e) {}   // iOS: respect the silent switch, mix with other audio
  ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
  out = ctx.createGain(); out.channelCount = 2; out.channelCountMode = 'explicit';   // all that the songs share: on or off, the volume setting and the fade around a suspend
  level = 0; setLevel = redirectable(out.gain, 0, 'linearRampToValueAtTime', (a, b, x) => a + (b - a) * x);
  out.connect(ctx.destination);
  ctx.onstatechange = () => {
    if (ctx.state !== 'running') return;
    if (cur) cur.at = Math.max(cur.at, ctx.currentTime + .05);
    if (!on || hidden) wake();   // switched off or hidden while it was still coming back
  };
}
function fadeTo(v) {   // unlock comes here on every tap, so only a new goal touches the gain
  if (v === level) return;
  level = v; const t = ctx.currentTime; setLevel(t, t + FADE, v);
}

/* ---------- scheduler ---------- */
// Prepares the wanted song. One at a time: tracks skipped meanwhile (the picker) are never computed. A result for a song
// no longer wanted or for an old context is dropped; after a failure the next gesture or request tries again.
async function load() {
  const c = ctx; if (!c || busy === c) return;
  busy = c;
  while (ctx === c && next && !next.ready) {
    const n = next, ready = await prepare(c, n.song).catch(() => null);
    if (next === n && ctx === c) { if (!ready) break; n.ready = ready; }
  }
  if (busy === c) busy = null;
}
function play(step, at) {
  const { song, graph } = cur, s = step % STEPS, bar = Math.floor(step / STEPS);
  if (!s) { cur.bar = events(song, bar); graph.cut(at, sectionAt(song, bar)); }
  for (const e of cur.bar) if (e.s === s) graph.play(e, at);
}
function start(t) {
  const { song, ready, from } = next;
  cur = { song, graph: instruments(ctx, song, ready, out), step: from, at: t, swap: 0, leaving: false, bar: [] }; next = null;
}
function retire(sec) {   // the playing song fades out now; a waiting one starts once it is silent
  const t = ctx.currentTime;
  cur.graph.leave(t, t + sec); gone.push([cur.graph, t + sec + .05]); free = t + sec; cur = null;
}
function sweep(t) { gone = gone.filter(([graph, end]) => end > t || graph.close()); }
function stay() { if (cur.leaving) cur.graph.stay(ctx.currentTime); cur.leaving = false; }
// The change: the bar line moves on by a bar for as long as the next song is not ready .3 s before it. Only once it is
// ready does the playing one start to leave.
function change(now) {
  const line = cur.at + (cur.swap - cur.step) * sp(cur.song);
  if (!(next.ready && cur.leaving) && line - now < .3) { cur.swap += STEPS; stay(); }
  else if (next.ready && !cur.leaving) { cur.graph.leave(now, line - .03); cur.leaving = true; }
}
function pump() {
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  sweep(now);
  if (!cur && next?.ready && now >= free) start(now + .06);
  if (!cur) return;
  cur.at = Math.max(cur.at, now + .01);   // after a stall, skip the time that is already past
  if (next) change(now);
  while (cur.at < now + LOOK) {
    if (cur.swap && cur.step === cur.swap) { gone.push([cur.graph, cur.at]); start(cur.at); }   // the next track takes over on the bar line
    const { step, at } = cur;
    cur.step++; cur.at += sp(cur.song);   // first, so that a step that throws is not played again and again
    play(step, at);
  }
}
function wake() {
  if (!ctx) return;
  const run = on && !hidden, c = ctx;
  clearTimeout(nap);
  if (run) {
    timer ||= setInterval(pump, TICK);
    if (c.state !== 'running' || asleep) {   // a resume that has not brought it back within half a second marks the context stuck
      asleep = false; c.resume().catch(() => {}); setTimeout(() => { if (c === ctx && on && !hidden && c.state !== 'running') stuck = true }, 500);
    }
    fadeTo(vol * LEVEL);
  } else {
    clearInterval(timer); timer = 0;
    if (c.state === 'running') {
      fadeTo(0);
      nap = setTimeout(() => { asleep = true; c.suspend().catch(() => {}); sweep(Infinity); free = 0; }, FADE * 1000 + 40);   // asleep: its state still says running for a moment
    }
  }
}

/* ---------- api ---------- */
// Call from a pointerdown or keydown handler; safe to call often.
// After a phone sleeps or Safari's tab is left, iOS can leave the context 'interrupted' or 'suspended' for good: once
// a resume has failed (wake marks it stuck), the next gesture builds a fresh context and starts the track again.
// A gesture also means the page is visible: Safari does not always send the visibilitychange back, and a player
// that still thinks it is hidden would never resume. On iOS a Safari tab that was left can report 'running' and
// stay silent, so there the first gesture after a hidden spell builds a fresh context (as does any stuck one); the
// track goes on from the start of its bar. iOS counts only a tap (no pointerdown, no swipe or scroll) as a gesture
// that may start audio; a rebuild or resume on any other fails, wake marks it stuck, and the next tap rebuilds.
export function unlock(e) {
  hidden = !!globalThis.document?.hidden;
  if (ctx && !hidden && ((stuck && ctx.state !== 'running') || back) && e?.type !== 'pointerdown') {
    if (next) next = { ...next, ready: null };   // a song that was about to take over starts right away
    else if (cur) next = { song: cur.song, from: Math.floor(cur.step / STEPS) * STEPS, ready: null };
    clearTimeout(nap); ctx.onstatechange = null; try { ctx.close().catch(() => {}) } catch (e) {}
    ctx = null; cur = null; gone = []; free = 0; asleep = false; back = false; stuck = false;
  }
  if (!ctx) try { build(); } catch (e) { return; }
  load(); wake();
}
// True while the music waits for a tap to come back (the game shows a hint).
export const needsTap = () => !!ctx && on && !hidden && (back || ctx.state !== 'running');
export const audioState = () => (ctx?.state ?? 'none') + (hidden ? ', hidden' : '');   // the Music page shows it when it is not running
// The same track keeps playing; a new one takes over on a bar line about two bars on, while the old one closes its
// filter and fades out over those bars. now (the Music page): the old one fades out in 80 ms and the new one starts.
export function playSong(s, now) {
  if (cur?.song.id === s.id) { next = null; cur.swap = 0; stay(); return; }   // asked back before the switch: keep this one
  if (next?.song.id !== s.id) next = { song: s, from: 0, ready: null };
  if (cur && now) retire(.08);
  else if (cur) cur.swap ||= Math.ceil((cur.step + 24) / STEPS) * STEPS;   // 1.5 to 2.5 bars on; a change already under way keeps its bar line
  load();
}
export function stopSong() { next = null; if (cur) retire(.4); }
export function setOn(v) { on = !!v; wake(); }
export function setHidden(v) { if (v && ctx) back = IOS && !globalThis.navigator?.standalone; hidden = !!v; wake(); }   // the home-screen app comes back by itself
// 0..1, on top of the mix level (LEVEL); the Music volume slider
export function setVolume(v) { vol = Math.max(0, Math.min(1, v)); wake(); }
// For the Music page, what sounds now: the scheduler runs up to LOOK seconds ahead. bar is within the section, total from the
// song's start, step within the bar. 'load': the wanted song is being prepared and nothing plays.
export function position() {
  if (!cur) return { state: next && ctx ? 'load' : 'idle', song: next?.song ?? null, section: null, bar: 0, total: 0, step: 0 };
  const { song, step, at } = cur, n = Math.max(0, step - Math.round(Math.max(0, at - ctx.currentTime) / sp(song))), total = Math.floor(n / STEPS), { X, b } = sectionAt(song, total);
  return { state: 'play', song, section: X, bar: b, total, step: n % STEPS };
}
