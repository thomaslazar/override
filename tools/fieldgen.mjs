// Box field generator: a board built from parts, as template rows (pure). Used by tools/gen-fields.mjs.
// Free lanes (cells without boxes, where the first matches happen) are cut first; the shape is a mask over the
// cells left; the texture keeps some mask cells as boxes; hardness sets each box's layers; the kind makes them
// encrypted boxes ('b1'..'b3'), cages ('c') or both.

// Lanes: '+'-joined parts, each a side or band with an optional width ('top-2'); 'sides' is left and right,
// 'two-h' two horizontal lanes that split the board into three fields.
export const PARTS = {
  lanes: ['top', 'top-2', 'top-3', 'bottom', 'bottom-2', 'left', 'left-2', 'right', 'right-2', 'middle-h', 'middle-h-2',
    'middle-v', 'two-h', 'sides', 'bottom+sides', 'top+sides', 'top+right', 'bottom+left', 'middle-h+middle-v', 'top+bottom'],
  shapes: ['full', 'circle', 'diamond', 'pyramid-up', 'pyramid-down', 'hourglass', 'hourglass-side', 'ring', 'cross',
    'stripes', 'frame', 'x'],
  textures: ['checker', 'solid', 'stripes-h', 'stripes-v', 'sparse'],
  hardness: ['1', '2', '3', 'hard-middle', 'hard-ring', 'rows', 'cols', 'hard-edge'],
  kinds: ['box', 'cage', 'mixed'],
};
// The pure checker family (the owner's first drawing): shape full, texture checker, wide lanes; one layer except
// on boards of 63+ cells (`HARD_FROM`); mostly boxes. A repeated option is drawn more often.
export const CHECKER = {
  lanes: ['top+right-3', 'top+right-2', 'bottom+sides-2', 'middle-v-2', 'middle-v-3', 'middle-h', 'middle-h-2', 'top+bottom', 'top+sides-2'],
  hardness: ['1', '1', '1', '2', 'hard-middle', 'hard-ring'],
  kinds: ['box', 'box', 'box', 'cage', 'mixed'],
};
export const HARD_FROM = 63;

// Whether cell (r, c) of a w x h board is in lane part `p` ('top', 'middle-h-2', ...).
function inLane(p, r, c, w, h){
  const m = p.match(/^(.*?)(?:-(\d))?$/), k = +(m[2] ?? 1), band = (x, n) => x >= Math.floor((n - k) / 2) && x < Math.floor((n - k) / 2) + k;
  switch (m[1]) {
    case 'top': return r < k;
    case 'bottom': return r >= h - k;
    case 'left': return c < k;
    case 'right': return c >= w - k;
    case 'sides': return c < k || c >= w - k;
    case 'middle-h': return band(r, h);
    case 'middle-v': return band(c, w);
    case 'two-h': return r === Math.round(h / 3) - (h > 6 ? 0 : 1) || r === h - Math.round(h / 3);
  }
  throw new Error(`bad lane ${p}`);
}

// Shapes over u, v in [-1, 1] (the bounding box of the cells left after the lanes, cell centres).
const SHAPES = {
  full: () => true,
  circle: (u, v) => u * u + v * v <= 1.1,
  diamond: (u, v) => Math.abs(u) + Math.abs(v) <= 1.1,
  'pyramid-up': (u, v) => Math.abs(u) <= (v + 1) / 2 + .15,
  'pyramid-down': (u, v) => Math.abs(u) <= (1 - v) / 2 + .15,
  hourglass: (u, v) => Math.abs(u) <= Math.abs(v) + .25,
  'hourglass-side': (u, v) => Math.abs(v) <= Math.abs(u) + .25,
  ring: (u, v) => u * u + v * v <= 1.1 && u * u + v * v >= .3,
  cross: (u, v) => Math.abs(u) <= .4 || Math.abs(v) <= .4,
  stripes: (u, v, r, c) => (r + c) % 4 < 2,
  frame: (u, v) => Math.max(Math.abs(u), Math.abs(v)) >= .55,
  x: (u, v) => Math.abs(u - v) <= .45 || Math.abs(u + v) <= .45,
};
const TEXTURES = {
  checker: (r, c) => (r + c) % 2 === 0,
  solid: () => true,
  'stripes-h': r => r % 2 === 0,
  'stripes-v': (r, c) => c % 2 === 0,
  sparse: (r, c) => r % 2 === 0 && c % 2 === 0,
};
// Layers from the box's depth in the shape (1 next to a cell outside it or the board edge).
const HARDNESS = {
  1: () => 1, 2: () => 2, 3: () => 3,
  'hard-middle': d => Math.min(3, d),
  'hard-ring': d => d === 2 ? 3 : 1,
  rows: (d, r) => 1 + r % 2,
  cols: (d, r, c) => 1 + c % 2,
  'hard-edge': d => d === 1 ? 2 : 1,
};

// The shape's mask (h rows of w booleans) over the cells the lanes leave, and how many cells they leave.
function maskOf(w, h, lanes, shape){
  const parts = lanes.split('+'), free = (r, c) => parts.some(p => inLane(p, r, c, w, h));
  const left = [], mask = Array.from({ length: h }, () => Array(w).fill(false));
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (!free(r, c)) left.push([r, c]);
  if (!left.length) return { mask, left: 0 };   // lanes cover the whole board: no field
  const [r0, r1, c0, c1] = [Math.min(...left.map(x => x[0])), Math.max(...left.map(x => x[0])), Math.min(...left.map(x => x[1])), Math.max(...left.map(x => x[1]))];
  const norm = (x, a, b) => b > a ? 2 * (x - a) / (b - a) - 1 : 0;
  for (const [r, c] of left) mask[r][c] = SHAPES[shape](norm(c, c0, c1), norm(r, r0, r1), r, c);
  return { mask, left: left.length };
}

// Shapes whose outline is the point: they need room to read as their name.
export const SILHOUETTES = ['circle', 'diamond', 'pyramid-up', 'pyramid-down', 'hourglass', 'hourglass-side', 'ring', 'cross', 'frame', 'x'];

// Why a recipe does not read as its shape on a w x h board, empty when it does: the mask covers under 40 % of the
// cells the lanes leave, a silhouette's mask spans under 4 x 4, or a texture other than sparse keeps under
// 40 % of the mask (a checker keeps about half).
export function shapeFaults(w, h, { lanes, shape, texture }){
  const { mask, left } = maskOf(w, h, lanes, shape), cells = [];
  mask.forEach((row, r) => row.forEach((x, c) => { if (x) cells.push([r, c]) }));
  if (!cells.length) return ['no mask'];
  const out = [], span = k => Math.max(...cells.map(x => x[k])) - Math.min(...cells.map(x => x[k])) + 1;
  if (cells.length < .4 * left) out.push('mask under 40 % of the field');
  if (SILHOUETTES.includes(shape) && (span(0) < 4 || span(1) < 4)) out.push('mask under 4 x 4');
  if (texture !== 'sparse' && cells.filter(([r, c]) => TEXTURES[texture](r, c)).length < .4 * cells.length) out.push('texture keeps under 40 % of the mask');
  return out;
}

// Template rows for a w x h field from `recipe` ({ lanes, shape, texture, hardness, kind }).
export function field(w, h, { lanes, shape, texture, hardness, kind }){
  const { mask } = maskOf(w, h, lanes, shape);
  // depth: steps to the nearest cell outside the mask (or off the board)
  const depth = Array.from({ length: h }, () => Array(w).fill(0)), q = [];
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (mask[r][c]
    && [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].some(([a, b]) => a < 0 || b < 0 || a >= h || b >= w || !mask[a][b])) { depth[r][c] = 1; q.push([r, c]) }
  for (let j = 0; j < q.length; j++) {
    const [r, c] = q[j];
    for (const [a, b] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) if (a >= 0 && b >= 0 && a < h && b < w && mask[a][b] && !depth[a][b]) { depth[a][b] = depth[r][c] + 1; q.push([a, b]) }
  }
  // mixed: cages on one parity, boxes on the other (a parity the texture does not already fix)
  const alt = (r, c) => (texture === 'checker' ? r : texture === 'sparse' ? (r + c) / 2 : r + c) % 2 === 1;
  return Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => {
    if (!mask[r][c] || !TEXTURES[texture](r, c)) return '.';
    return kind === 'cage' || (kind === 'mixed' && alt(r, c)) ? 'c' : `b${HARDNESS[hardness](depth[r][c], r, c)}`;
  }).join(' '));
}

// Whether the field can be torn down without starving the refill: a free cell is fed when it is in the top row,
// or the cell above (straight) or diagonally above is free and fed (gravity's diagonal fill); a box or cage next
// to a fed cell can be opened, and then counts as free. True when every box and cage opens this way.
export function peels(rows){
  const g = rows.map(r => r.trim().split(/\s+/).map(x => x === '.')), h = g.length, w = g[0].length, fed = g.map(r => r.map(() => false));
  for (let changed = true; changed;) {
    changed = false;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      if (!g[r][c] || fed[r][c]) continue;
      if (r === 0 || [c - 1, c, c + 1].some(b => b >= 0 && b < w && g[r - 1][b] && fed[r - 1][b])) { fed[r][c] = true; changed = true }
    }
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      if (g[r][c]) continue;
      if ([[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].some(([a, b]) => a >= 0 && b >= 0 && a < h && b < w && fed[a][b])) { g[r][c] = true; changed = true }
    }
  }
  return g.every(r => r.every(Boolean));
}
