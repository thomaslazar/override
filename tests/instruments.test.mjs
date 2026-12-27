import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redirectable } from '../src/instruments.js';   // importing it must work without a browser
import { kitHits } from '../src/drums.js';
import { compose, STYLES } from '../src/compose.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a}, not ${b}`);
const line = (a, b, x) => a + (b - a) * x;
const stub = () => { const calls = []; return { calls, ...Object.fromEntries(['setValueAtTime', 'linearRampToValueAtTime', 'cancelScheduledValues'].map(k => [k, (...a) => calls.push([k, ...a])])) }; };
// what one redirection must do: end the running ramp where it stands, drop the rest, ramp on from there
const redirected = (calls, v, from, goal, to) => {
  const [a, b, c] = calls.slice(-3);
  assert.equal(a[0], 'linearRampToValueAtTime'); near(a[1], v); near(a[2], from);
  assert.equal(b[0], 'cancelScheduledValues'); assert.ok(b[1] > from && b[1] < from + .001);
  assert.deepEqual(c, ['linearRampToValueAtTime', goal, to]);
};

test('redirectable: a ramp taken over half way, and again half way back', () => {
  const p = stub(), go = redirectable(p, 1, 'linearRampToValueAtTime', line);
  assert.deepEqual(p.calls, [['setValueAtTime', 1, 0]]);
  go(1, 3, 0); redirected(p.calls, 1, 1, 0, 3);
  go(2, 2.4, 1); redirected(p.calls, .5, 2, 1, 2.4);
  go(2.2, 3.2, 0); redirected(p.calls, .75, 2.2, 0, 3.2);
  go(5, 6, 1); redirected(p.calls, 0, 5, 1, 6);   // long over
});
test('redirectable: taken over before it starts, and twice at the same moment', () => {
  const p = stub(), go = redirectable(p, 1, 'linearRampToValueAtTime', line);
  go(2, 4, 0); go(1, 1.3, 1); redirected(p.calls, 1, 1, 1, 1.3);
  go(3, 5, 0); redirected(p.calls, 1, 3, 0, 5);
  go(4, 6, 0); go(4, 5, 1); redirected(p.calls, .5, 4, 1, 5);
});
test('redirectable: exponential ramps are read on their own curve', () => {
  const p = stub(), go = redirectable(p, 16, 'linearRampToValueAtTime', (a, b, x) => a * (b / a) ** x);
  go(0, 2, 1); go(1, 2, 16); redirected(p.calls, 4, 1, 16, 2);
});

test('drum hits: cached, at most 60 kept, a failed render is tried again', async t => {
  let renders = 0, fail = false;
  const param = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {} });
  const node = () => ({ connect: x => x, start() {}, frequency: param(), gain: param(), Q: param() });
  const buffer = (ch, n) => { const d = new Float32Array(n).fill(.1); return { getChannelData: () => d, copyToChannel() {} }; };
  class Fake {
    constructor(ch, n) { this.n = n; this.destination = node(); }
    async startRendering() { renders++; if (fail) throw new Error('no memory'); return buffer(1, this.n); }
  }
  for (const k of ['Gain', 'BiquadFilter', 'Convolver', 'Oscillator', 'BufferSource', 'WaveShaper']) Fake.prototype['create' + k] = node;
  Fake.prototype.createBuffer = buffer;
  globalThis.OfflineAudioContext = Fake; t.after(() => { delete globalThis.OfflineAudioContext; });
  const ctx = { sampleRate: 8000, createBuffer: buffer }, song = compose('ebm', 1);

  fail = true; await assert.rejects(kitHits(song, ctx), /no memory/);
  fail = false; renders = 0;
  const hits = await kitHits(song, ctx), one = renders;
  assert.equal(one, Object.keys(hits).length);
  assert.equal((await kitHits(song, ctx)).kick, hits.kick); assert.equal(renders, one);
  const others = STYLES.flatMap(s => [2, 3, 4].map(n => compose(s, n)));
  for (const s of others) await kitHits(s, ctx);
  assert.ok(renders > 60 + one);
  renders = 0; await kitHits(others.at(-1), ctx); assert.equal(renders, 0);
  await kitHits(song, ctx); assert.equal(renders, one);   // pushed out, so computed again
});
