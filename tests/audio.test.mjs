// The real player with its real graphs on a stubbed AudioContext: no sound, a clock that only run() moves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { songFor } from '../src/music.js';

const RATE = 4000, real = { setTimeout, clearTimeout, setInterval, clearInterval };
const turn = () => new Promise(go => setImmediate(go));
const param = () => { const p = { value: 0 }; for (const k of ['setValueAtTime', 'setTargetAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'cancelScheduledValues']) p[k] = () => p; return p; };
const buffer = (ch, n) => { const d = Array.from({ length: ch }, () => new Float32Array(n).fill(.1)); return { duration: n / RATE, getChannelData: c => d[c], copyToChannel() {} }; };
const node = () => ({ connect: x => x, disconnect() {}, start() {}, stop() {}, ...Object.fromEntries(['gain', 'frequency', 'detune', 'offset', 'Q', 'pan', 'delayTime', 'playbackRate', 'threshold', 'ratio', 'attack', 'release', 'knee'].map(k => [k, param()])) });

let copies = 0;
async function setup(t) {
  let zero = 0, now = 0, id = 0, pump = null, ctx = null;
  const later = new Map(), world = { made: 0, open: new Set(), failing: false, broken: false };
  class Base {
    sampleRate = RATE; currentTime = 0; destination = node();
    createBuffer(ch, n) { return buffer(ch, n); }
  }
  for (const k of ['Gain', 'BiquadFilter', 'StereoPanner', 'WaveShaper', 'Delay', 'Convolver', 'Oscillator', 'BufferSource', 'ConstantSource']) Base.prototype['create' + k] = node;
  class Live extends Base {
    state = 'running';
    createBufferSource() { if (world.broken) throw new Error('broken'); return node(); }
    constructor() { super(); ctx = this; }
    createDynamicsCompressor() {   // every graph has exactly one, its limiter
      const n = node(); n.disconnect = () => world.open.delete(n);
      world.made++; world.open.add(n); return n;
    }
    async to(s) { this.state = s; this.onstatechange?.(); }
    resume() { return this.to('running'); }
    suspend() { return this.to('suspended'); }
    close() { return this.to('closed'); }
  }
  class Offline extends Base {
    constructor(ch, n) { super(); this.n = n; }
    async startRendering() { if (world.failing) throw new Error('no memory'); return buffer(1, this.n); }
  }
  Object.assign(globalThis, {
    AudioContext: Live, OfflineAudioContext: Offline,
    setTimeout: (f, ms = 0) => { if (ms) later.set(++id, [now + ms, f]); else { zero++; setImmediate(() => { zero--; f(); }); } return id; },
    clearTimeout: x => later.delete(x), setInterval: f => { pump = f; return 1; }, clearInterval: () => { pump = null; },
  });
  t.after(() => { Object.assign(globalThis, real); delete globalThis.AudioContext; delete globalThis.OfflineAudioContext; });
  world.ready = async () => { do { await turn(); await turn(); } while (zero); };   // every prepare has come to its end
  world.run = sec => {   // the page and the audio clock go on, in the scheduler's ticks
    for (const end = now + sec * 1000; now < end;) {
      now += 25; if (ctx.state === 'running') ctx.currentTime += .025;
      for (const [k, [at, f]] of later) if (at <= now) { later.delete(k); f(); }
      pump?.();
    }
  };
  world.snd = await import(`../src/audio.js?copy=${++copies}`);   // the player has state: a copy of its own per test
  world.at = () => { const p = world.snd.position(); return `${p.state} ${p.song?.id ?? '-'}`; };
  world.begin = async n => { world.snd.playSong(songFor(n)); world.snd.unlock({ type: 'pointerup' }); await world.ready(); world.run(3); assert.equal(world.at(), `play ${n}`); };
  return world;
}
const only = (w, n) => { assert.equal(w.at(), `play ${n}`); assert.equal(w.open.size, 1); };

test('a second change asked for before the bar line: the last one plays, the other never gets a graph', async t => {
  const w = await setup(t); await w.begin(1);
  w.snd.playSong(songFor(2)); await w.ready(); w.run(1); only(w, 1);   // leaving
  w.snd.playSong(songFor(3)); await w.ready(); w.run(6);
  only(w, 3); assert.equal(w.made, 2);
});
test('a song that is not ready in time moves the bar line', async t => {
  const w = await setup(t); await w.begin(1);
  w.snd.playSong(songFor(2)); w.run(8); only(w, 1);
  await w.ready(); w.run(6); only(w, 2);
});
test('asked back before the bar line: the old song goes on, alone', async t => {
  const w = await setup(t); await w.begin(1);
  w.snd.playSong(songFor(2)); await w.ready(); w.run(1);
  w.snd.playSong(songFor(1)); w.run(8);
  only(w, 1); assert.equal(w.made, 1); assert.ok(w.snd.position().total > 4);   // not started over
});
test('off and on again during a change: the wanted song plays', async t => {
  const w = await setup(t); await w.begin(1);
  w.snd.playSong(songFor(2)); w.snd.setOn(false); await w.ready(); w.run(8);
  only(w, 1); assert.equal(w.snd.audioState(), 'suspended');
  w.snd.setOn(true); await w.ready(); w.run(8);
  only(w, 2); assert.equal(w.snd.audioState(), 'running');
});
test('a failed prepare: the old song plays on, the next song and a new try work', async t => {   // a rejection nobody handles fails the test by itself
  const w = await setup(t); await w.begin(1);
  w.failing = true; w.snd.playSong(songFor(20)); await w.ready(); w.run(8); only(w, 1);
  w.failing = false; w.snd.playSong(songFor(21)); await w.ready(); w.run(6); only(w, 21);
  w.failing = true; w.snd.playSong(songFor(22), true); await w.ready(); w.run(2); assert.equal(w.at(), 'load 22'); assert.equal(w.open.size, 0);
  w.failing = false; w.snd.unlock({ type: 'pointerup' }); await w.ready(); w.run(2); only(w, 22);
});
test('stopped while a song is prepared: nothing plays', async t => {
  const w = await setup(t); await w.begin(1);
  w.snd.playSong(songFor(2), true); assert.equal(w.at(), 'load 2'); w.snd.stopSong();
  await w.ready(); w.run(3);
  assert.equal(w.at(), 'idle -'); assert.equal(w.open.size, 0); assert.equal(w.made, 1);
});
test('ten tracks in a row in the Music page: one graph, the last track', async t => {
  const w = await setup(t); await w.begin(1);
  for (let n = 2; n <= 11; n++) { w.snd.playSong(songFor(n), true); w.run(.1); if (n % 3 === 0) await w.ready(); }
  await w.ready(); w.run(2);
  only(w, 11);
});
test('steps that throw are left out, not repeated: the song keeps its time', async t => {
  const a = await setup(t); await a.begin(1);
  const steps = w => { const p = w.snd.position(); return p.total * 16 + p.step; }, from = steps(a);
  a.broken = true; let thrown = 0;
  for (let i = 0; i < 80; i++) try { a.run(.025); } catch { thrown++; }
  const went = steps(a) - from, due = 2 / (15 / songFor(1).bpm);
  assert.ok(thrown > 5 && thrown <= due + 3, `${thrown} errors`); assert.ok(Math.abs(went - due) <= 1, `${went} steps, not ${due}`);
  a.broken = false; a.run(2); only(a, 1);
});
