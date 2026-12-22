// Drop entry audit: node tools/drop-audit.mjs
// For every drop template (both mirrors): its spawners, its drop entries (spawners whose straight fall reaches a
// drop point) and the check() problems about drop entries. Lists the boards that fail, then a count.
import { TEMPLATES, parse, check } from '../src/layouts.js';
import { isSpawner } from '../src/core.js';

const drop = TEMPLATES.filter(t => t.tags.includes('drop'));
let fail = 0, narrowed = 0;
for (const t of drop) {
  const bad = new Set(), counts = [];
  for (const m of t.mirror ? [false, true] : [false]) {
    const L = parse(t, m), S = { n: L.n, cell: L.cell, spawn: L.spawn };
    const spawners = Array.from({ length: L.n * L.n }, (_, i) => i).filter(i => isSpawner(S, i));
    counts.push(`${L.entry.length}/${spawners.length}`);
    for (const e of check(L)) bad.add(e);
  }
  const entryBad = [...bad].filter(e => /drop entry/.test(e));
  if (bad.size) { fail++; console.log(`FAIL ${t.name}${t.tags.includes('gen') ? '' : ' (hand-made)'}: ${[...bad].join('; ')}`) }
  else if (counts.some(c => c.split('/')[0] !== c.split('/')[1])) narrowed++;
  if (process.argv.includes('-v')) console.log(`${t.name} entries ${counts.join(' ')}${entryBad.length ? ' ' + entryBad.join('; ') : ''}`);
}
const hand = drop.filter(t => !t.tags.includes('gen')).length;
console.log(`${drop.length} drop boards (${hand} hand-made, ${drop.length - hand} generated): ${fail} fail, ${narrowed} pass with fewer entries than spawners`);
