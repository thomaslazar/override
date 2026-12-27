import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HITS } from '../src/drums.js';
import { RECIPES } from '../src/voice.js';
import { KITS, LEADS } from '../src/compose.js';

const all = Object.entries(HITS).flatMap(([kind, list]) => Object.entries(list).map(([id, p]) => [`${kind}.${id}`, p]));

test('every kit id has a recipe of its kind, every lead a voice', () => {
  for (const [style, kit] of Object.entries(KITS)) for (const [kind, ids] of Object.entries(kit)) for (const id of ids) {
    assert.ok(HITS[kind][id], `${style} ${kind} ${id}`);
    if (kind === 'hat') assert.ok(HITS.open[id], `${style} open ${id}`);
  }
  for (const [style, ids] of Object.entries(LEADS)) for (const id of ids) assert.ok(RECIPES[id], `${style} lead ${id}`);
});

test('every recipe has a length, a sound and frequencies that can be heard', () => {
  for (const [name, p] of all) {
    assert.ok(p.len > 0, name);
    const { tones = [], noise = [], fm = [], preEq = [], eq = [] } = p;
    assert.ok(tones.length + noise.length + fm.length > 0, name);
    const hz = [...tones.flatMap(t => [t[0], t[1]]), ...noise.map(n => n[0]), ...fm.flatMap(n => [n[0], n[1]]), ...[...preEq, ...eq].map(e => e[1]), ...[p.roomPre, p.roomPost].filter(Boolean).flatMap(q => [q[3], q[4]])];
    for (const f of hz) assert.ok(f >= 20 && f <= 16000, `${name}: ${f} Hz`);
  }
});

test('no square waves and no hard clipping', () => {
  for (const f of ['drums', 'voice', 'instruments']) assert.doesNotMatch(readFileSync(`src/${f}.js`, 'utf8'), /['"`](square|hard)['"`]/, f);
});
