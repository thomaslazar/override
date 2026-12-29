// Override UI: language, worker client, rendering, step animation, input, sheets, saving.
import { move, tool, finale, won, lost, fromSave, toSave, hash, mulberry32, validMoves, dead, isDrop, applyGear, isSpawner, openGoals } from './core.js';
import { outline } from './layouts.js';
import { ITEMS, CONTINUE_MOVES, continuePrice, deckFrom, payout, lootFor, gearFor, buy, take, add } from './deck.js';
import { paletteFor } from './palette.js';
import { songFor, trackOf, BLOCK, LANES, lanes } from './music.js';
import * as SND from './audio.js';
import { PLAYS_MAX, logFrom, attemptOf, startAttempt, resume, logMove, logShop, logWallet, logPayout, logContinue, entryOf, close, setOn, trim, fileOf } from './plays.js';
import { cardsFor, cellsFor, unseen, markSeen, fresh } from './seen.js';
import { chapterOf, MAX_LEVEL, clampLevel, balance } from './levels.js';
import { TUT_FREE, TUT_SWAP, tutorialBoard } from './tutorial.js';

const $ = s => document.querySelector(s);
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEV = !location.hostname.endsWith('github.io');
const store = { get(k){ try { return localStorage.getItem(k) } catch { return null } }, set(k, v){ try { localStorage.setItem(k, v) } catch {} } };
const getJSON = async u => (await fetch(u)).json();
const sleep = ms => new Promise(r => setTimeout(r, RM ? 0 : ms));

/* ---------- language ---------- */
// Texts live in lang/<code>.json; lang/languages.json lists them. Missing keys fall back to English.
const LANGS = await getJSON('lang/languages.json');
const EN = await getJSON('lang/en.json');
let T = EN;
async function setLang(code){ T = code === 'en' ? EN : { ...EN, ...await getJSON(`lang/${code}.json`) }; document.documentElement.lang = code }
const pickLang = () => { const s = store.get('override-lang'); if (s && LANGS[s]) return s; for (const l of navigator.languages || []) { const c = l.slice(0, 2); if (LANGS[c]) return c } return 'en' };
const t = (k, o = {}) => (T[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => o[x] ?? '');
await setLang(pickLang());

/* ---------- attempts (worker) ---------- */
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const ready = new Map(), waiting = new Map(), asked = new Set();
// Each level has KEEP seeded boards (deals); an attempt plays one, picked by index. A level's first attempt picks
// at random, every later attempt (retry or restart) takes the next, so a board repeats only after 10 attempts.
const PICKS = 10, planned = new Map();
const randomPick = () => crypto.getRandomValues(new Uint32Array(1))[0] % PICKS;
const pickFor = level => planned.get(level) ?? (S?.level === level && Number.isInteger(S.pick) ? (S.pick + 1) % PICKS : randomPick());
const helpOn = () => store.get('override-no-help') !== '1';   // help after losses (Settings)
const keyOf = (level, fails, pick, help = helpOn()) => `${level}:${fails}:${pick}:${help}`;
worker.onmessage = e => {
  const { level, fails, pick, help, S } = e.data, k = keyOf(level, fails, pick, help);
  S.pick = pick; ready.set(k, S);
  waiting.get(k)?.(S); waiting.delete(k);
};
const failed = () => { showSheet(t('loadFailed'), '', [[t('reload'), () => location.reload(), 'main']]) };
worker.onerror = worker.onmessageerror = failed;
function ask(level, fails, pick){ const k = keyOf(level, fails, pick); if (!ready.has(k) && !asked.has(k)) { asked.add(k); worker.postMessage({ level, fails, pick, help: helpOn() }) } }
// Resolves with a fresh copy of the attempt; only the latest want() is delivered.
let wantKey = null;
function want(level, fails, pick){
  const k = keyOf(level, fails, pick); wantKey = k; ask(level, fails, pick);
  return new Promise(res => {
    const give = S => { if (wantKey === k) res(JSON.parse(JSON.stringify(S))) };
    ready.has(k) ? give(ready.get(k)) : waiting.set(k, give);
  });
}
// Next level (its random pick is fixed now, so the prefetched board is the one played) and the next retry.
const prefetch = (level, fails, pick) => {
  if (!planned.has(level + 1)) planned.set(level + 1, randomPick());
  ask(level + 1, 0, planned.get(level + 1)); ask(level, fails + 1, (pick + 1) % PICKS);
};

/* ---------- state ---------- */
let S = null, run = { best: 1, fails: 0 }, busy = false, grace = 0;
let tut = null;   // the tutorial while it runs: { step, count, back }; its boards (level 0) are never saved
try { const o = JSON.parse(store.get('override-run')); if (Number.isInteger(o?.best) && o.best >= 1 && Number.isInteger(o.fails) && o.fails >= 0) run = o } catch {}
const saveRun = () => store.set('override-run', JSON.stringify(run));
const save = () => { if (!tut) store.set('override-v1', JSON.stringify(toSave(S))) };
// Best score per level: { "<level>": score }, read once; junk becomes {}.
let bests = {}; try { const o = JSON.parse(store.get('override-best')); if (o && typeof o === 'object' && !Array.isArray(o)) bests = o } catch {}
const topWon = () => Math.max(0, ...Object.keys(bests).map(Number).filter(Number.isInteger));
const bestOf = level => Number.isInteger(bests[level]) && bests[level] >= 0 ? bests[level] : null;
const fmt = n => String(n);
// Cred and stock: { cred, items }, validated by deckFrom (junk gives the starter set). Saved on every change.
let deck; try { deck = deckFrom(JSON.parse(store.get('override-deck'))) } catch { deck = deckFrom(null) }
let cards = [];   // first-time cards still to show on this level, the first one open
let seen = []; try { const o = JSON.parse(store.get('override-seen')); if (Array.isArray(o)) seen = o.filter(x => typeof x === 'string') } catch {}
const saveSeen = () => store.set('override-seen', JSON.stringify(seen));
export const saveDeck = () => store.set('override-deck', JSON.stringify(deck));
const priceOf = id => ITEMS.find(x => x.id === id).price;
/* ---------- play log ---------- */
let music = store.get('override-music') !== '0', volume = 100;   // volume: percent of the mix level
{ const v = parseInt(store.get('override-volume'), 10); if (v >= 0 && v <= 100) volume = v }
SND.setOn(music); SND.setVolume(volume / 100);
for (const ev of ['pointerup', 'touchend', 'keydown', 'pointerdown']) addEventListener(ev, SND.unlock, { capture: true, passive: true });
let tune = null;   // the level's song, composed again only when the track changes
const playLevel = () => {   // one track per block: the next level in it keeps the song
  if (!music || !S) return;
  const n = trackOf(S.level); if (tune?.id !== n) tune = songFor(n);
  SND.playSong(tune);
};
let plog; try { plog = logFrom(JSON.parse(store.get('override-plays'))) } catch { plog = logFrom(null) }
let t0 = Date.now(), base = 0;   // seconds played: base from before a reload, plus time since t0 (page visible)
const secs = () => Math.round(base + (document.hidden ? 0 : (Date.now() - t0) / 1000));
// pause the clock while the page is hidden: fold elapsed time into base, restart t0 on return
addEventListener('pageshow', () => SND.setHidden(document.hidden));   // back from Safari's page cache
// While the music waits for a tap after the page comes back (iOS), the log's last line says so.
const tapHint = () => { const need = music && SND.needsTap(); $('#log3').textContent = need ? t('logTapMusic') : t('logInject'); if (need) setTimeout(tapHint, 500) };
document.addEventListener('visibilitychange', () => { SND.setHidden(document.hidden); if (document.hidden) { base += (Date.now() - t0) / 1000 } else { t0 = Date.now(); setTimeout(tapHint, 700) } });
const savePlays = () => { trim(plog, PLAYS_MAX); store.set('override-plays', JSON.stringify(plog)) };
const openAttempt = () => { const a = plog.attempts.at(-1); return a && a.end === null ? a : null };
// fresh: a new attempt (level start, restart); else continue the saved one after a reload.
function logStart(fresh){
  if (!plog.on) return;
  if (won(S) || lost(S)) { const o = openAttempt(); if (!fresh && o && o.level === S.level && o.fails === S.fails) { base = o.t; t0 = Date.now(); logEnd(won(S) ? 'won' : 'lost') } return }
  if (fresh || !resume(plog, S)) startAttempt(plog, attemptOf(S, new Date().toISOString()));
  base = openAttempt().t; t0 = Date.now(); savePlays();
}
function logEnd(end){ if (plog.on) { close(plog, end, S, secs()); savePlays() } }
function load(){
  let o = null; try { o = JSON.parse(store.get('override-v1')) } catch {}
  const q = DEV && +new URLSearchParams(location.search).get('level');
  if (Number.isInteger(q) && q >= 1) return { level: q, fails: 0 };
  const s = fromSave(o);
  if (s) return { S: s };
  return { level: Number.isInteger(o?.level) && o.level >= 1 && o.level <= 1e6 ? o.level : 1, fails: Number.isInteger(o?.fails) && o.fails >= 0 ? o.fails : 0,
    pick: Number.isInteger(o?.pick) && o.pick >= 0 && o.pick < PICKS ? o.pick : undefined };
}
// Level start screen for (level, fails): chapter, level, goals, moves, gear slots, loot, DECKER's line. The attempt
// starts on Start, so until then the save holds only the level, fails and pick (a reload shows this screen again, same
// deal). Gear switched on is per visit and never saved: paid and taken from stock on Start.
let stuck;
async function brief(level, fails, saved){
  busy = true; closeSheets(); clearTimeout(stuck); cards = []; coach();
  const pick = saved ?? pickFor(level); planned.delete(level);
  store.set('override-v1', JSON.stringify({ level, fails, pick }));
  const gear = gearFor(level), on = new Set();
  let s = null;
  const go = () => {
    S = s;
    // offers switched on that stock or cred covers (offer ids are distinct); paid only for what applyGear placed
    let cred = deck.cred;
    const chosen = gear.filter((x, k) => {
      if (!on.has(k)) return false;
      if (deck.items[x.id] > 0) return true;
      if (cred < priceOf(x.id)) return false;
      cred -= priceOf(x.id); return true;
    });
    const bought = [];
    for (const id of applyGear(S, chosen)) if (!take(deck, id)) { deck.cred -= priceOf(id); bought.push(id) }
    saveDeck();
    logStart(true); if (plog.on) { logWallet(plog, deck, bought); savePlays() } run.best = Math.max(run.best, level); run.fails = fails; saveRun(); save(); start();
  };
  const show = () => {
    const c = commsLine({ level }), say = el('p', null, 'comms');
    say.append(el('b', c.who), ' ' + c.line);
    const body = showSheet(t('level', { c: chapterOf(level).n, n: level }), '', [[t('start'), go, 'main']], { page: true });
    body.classList.add('mid');
    if (!s) { body.append(el('p', t('preparing'), 'preparing')); $('#card .foot .btn').disabled = true; return }
    const mark = el('span'); balMark(mark, level, s.need); body.querySelector('h2').append(' ', mark);
    const goals = el('div', null, 'goals');
    for (const goal of s.goals) { const d = el('span', null, 'goal'); d.append(icon(goal, s.types), String(goal.need)); goals.append(d) }
    body.append(goals, el('p', t('briefMoves', { n: s.moves }), 'movecount'), gearBox(gear, on, show));
    const loot = lootFor(level);
    if (loot && bestOf(level) === null) body.append(el('p', t('loot', { item: itemName(loot) }), 'loot'));
    body.append(say);
  };
  show();
  stuck = setTimeout(failed, 20000);   // never hang on the start screen: offer a reload instead
  s = await want(level, fails, pick); clearTimeout(stuck);
  show();
}
// The three gear slots: tap to switch on or off. A slot not in stock shows its price and switches on only while
// the cred covers every switched-on slot that must be paid.
function gearBox(gear, on, back){
  const box = el('div', null, 'gear'), slots = el('div', null, 'slots'), shopB = btn('', () => shop(back), 'btn pay');
  const owned = k => deck.items[gear[k].id] > 0, owe = () => [...on].reduce((a, k) => a + (owned(k) ? 0 : priceOf(gear[k].id)), 0);
  const views = gear.map((x, k) => {
    const b = el('button', null, 'slot'), what = el('span', null, 'what');
    b.append(itemIcon(x.id, 34), el('span', x.id === 'moves' ? t('gearMoves', { n: x.n }) : itemName(x.id), 'name'), what);
    b.onclick = () => { on.has(k) ? on.delete(k) : on.add(k); refresh() };
    slots.append(b); return { b, what };
  });
  const refresh = () => {
    for (const k of [...on]) if (!owned(k) && owe() > deck.cred) on.delete(k);   // cred spent in the shop
    shopB.replaceChildren(t('shop') + ' · ', cred(deck.cred));
    views.forEach(({ b, what }, k) => {
      const id = gear[k].id, n = deck.items[id], lit = on.has(k);
      b.classList.toggle('on', lit); b.setAttribute('aria-pressed', String(lit));
      b.disabled = !lit && !n && owe() + priceOf(id) > deck.cred;
      what.replaceChildren(n ? t('owned', { n }) : cred(priceOf(id)));
    });
  };
  refresh(); box.append(el('p', t('gear')), slots, shopB); return box;
}
// Shop (from the start screen only): buy any item with cred; Back returns to the start screen as it was.
function shop(back){
  const body = showSheet(t('shop'), '', [[t('back'), back]], { page: true });
  const have = el('p', null, 'credline'), list = el('div', null, 'shop');
  const rows = ITEMS.map(({ id, price }) => {
    const text = el('div', null, 'about'), name = el('p'), n = el('span');
    const buyB = btn('', () => { if (buy(deck, id)) { saveDeck(); logShop(plog, id); savePlays(); refresh() } }, 'btn pay buy');
    name.append(el('b', itemName(id)), ' · ', n); text.append(name, el('small', itemText(id)));
    buyB.append(cred(price)); buyB.setAttribute('aria-label', t('buyLabel', { item: itemName(id), n: price }));
    list.append(itemIcon(id, 32), text, buyB);
    return { id, price, n, buyB };
  });
  const refresh = () => {
    have.replaceChildren(t('youHave') + ' ', cred(deck.cred));
    for (const r of rows) { r.n.textContent = deck.items[r.id]; r.buyB.disabled = deck.cred < r.price }
  };
  refresh(); body.append(have, list);
}
function start(){
  busy = false; grace = performance.now() + 400; sel = -1; armed = null;
  sync(); fit(); hud(); unlockScene(false); playLevel();
  prefetch(S.level, S.fails, Number.isInteger(S.pick) ? S.pick : 0);
  if (won(S)) win(); else if (lost(S)) lose(true);
  else { cards = unseen(fresh(cardsFor(S), topWon()), seen); coach() }
}

/* ---------- view model ---------- */
let sprites = new Map(), vEnc = [], fx = [], sel = -1;
// Hint: after HINT_MS without input, if the board has at most HINT_MAX swaps, the first one wriggles
// (reduced motion: outlined instead). Any input, move, sheet or menu resets the wait.
const HINT_MS = 10000, HINT_MAX = 2;
// a wave's beats: match to the first specials, then each deeper special in a chain
const CASCADE_MS = [150, 90];
let idleAt = 0, hint;   // hint: undefined = not checked yet, null = none to show, [a, b] = cells
const idle = () => { idleAt = performance.now(); hint = undefined };
// Rebuilds the view from S: used at level start and after every move's animation (keeps view and state equal).
function sync(){
  sprites = new Map(); vEnc = S.enc.slice();
  S.grid.forEach((x, i) => { if (x) sprites.set(x.id, { ...x, x: i % S.n, y: Math.floor(i / S.n), tx: i % S.n, ty: Math.floor(i / S.n) }) });
}
const place = (sp, i) => { sp.tx = i % S.n; sp.ty = Math.floor(i / S.n) };
const settled = () => [...sprites.values()].every(p => p.x === p.tx && p.y === p.ty && !p.falling);
const settle = () => new Promise(res => { const f = () => settled() ? res() : requestAnimationFrame(f); f() });
const idAt = new Map();   // cell -> sprite id during animation
// speed: a factor on every wait and on tile motion (the finale plays faster). skip stops at the next step.
let pace = 1, skip = false, shown = null;   // shown: the HUD's score, moves and goal progress while a move animates
async function animate(steps, speed = 1){
  let fast = speed, waves = 0;   // from the 4th wave in one move every wait and the tile motion speed up, so a capped move (30 waves) stays about 4 s
  const wait = ms => sleep(ms / fast); pace = speed;
  idAt.clear(); for (const [id, p] of sprites) idAt.set(p.ty * S.n + p.tx, id);
  let inFinale = false;   // in the finale each convert step spends s.spent spare moves
  try { for (let j = 0; j < steps.length && !skip; j++) {
    const s = steps[j];
    if (s.k === 'fall' || s.k === 'exit') {
      // one gravity pass moves tiles a single row: play a whole run of passes as one drop. A drop that
      // leaves keeps falling straight through the bottom edge of its drop point (no landing hop).
      const above = new Map();   // spawner cell -> new tiles queued above it in this run
      for (; j < steps.length && (steps[j].k === 'fall' || steps[j].k === 'exit'); j++) {
        const st = steps[j];
        if (st.k === 'exit') { const sp = sprites.get(st.id); sp.ty = row(st.i) + 1; sp.falling = true; sp.sink = st; idAt.delete(st.i); continue }
        for (const m of st.moves) {
          const sp = sprites.get(m.id);
          if (S.tp?.some(p => p[0] === m.from && p[1] === m.to)) (sp.hops ??= []).push(m);   // through a teleporter
          else if (m.from % S.n !== m.to % S.n) (sp.bends ??= []).push({ r: row(m.from), c0: m.from % S.n, c: m.to % S.n });   // a diagonal slide
          place(sp, m.to); sp.falling = true; if (idAt.get(m.from) === m.id) idAt.delete(m.from); idAt.set(m.to, m.id);
        }
        for (const p of st.spawns) {
          const x = p.i % S.n, y = Math.floor(p.i / S.n), k = (above.get(p.i) || 0) + 1; above.set(p.i, k);
          sprites.set(p.tile.id, { ...p.tile, x, y: y - k, tx: x, ty: y, top: y, vy: 0, falling: true }); idAt.set(p.i, p.tile.id);
        }
      }
      // in the finale and deep in a long cascade (fast 8 and up) the next step starts while tiles still drop
      j--; await (inFinale || fast >= 8 ? Promise.race([settle(), wait(150)]) : settle()); continue;
    }
    if (s.k === 'swap' || s.k === 'back') {
      const A = idAt.get(s.a), B = idAt.get(s.b);
      place(sprites.get(A), s.b); place(sprites.get(B), s.a); idAt.set(s.a, B); idAt.set(s.b, A);
      await settle();
    }
    if (s.k === 'combo') { flash(s.i, s.kind[0] === 'r' ? 'r' : s.kind); await wait(120) }   // rocket combos launch here, the blasts go off at the targets
    if (s.k === 'finale') inFinale = true;
    if (s.k === 'convert') { if (inFinale && shown) { shown.moves = Math.max(0, shown.moves - (s.spent ?? 1)); hud() } if (inFinale) for (const c of s.cells) { sprites.get(idAt.get(c.i)).s = c.s; await wait(50) }   // they light up one by one
      else { for (const c of s.cells) sprites.get(idAt.get(c.i)).s = c.s; if (s.cells.length) await wait(450) } }
    if (s.k === 'wave') {
      fast = speed * Math.min(16, 1 + Math.max(0, ++waves - 3) * 1.5); pace = fast;   // measured: a 30-wave 2-colour move took 9 s with 1 + (w - 5) / 1.5, max 8
      const colOf = i => { const q = sprites.get(idAt.get(i)); return q && q.t >= 0 ? PAL.t[S.types[q.t]] : undefined };
      const cols = new Map(s.fired.map(f => [f.i, colOf(f.i)]));   // taken now: a special's own tile may pop before it fires
      const fire = f => flash(f.i, f.s, cols.get(f.i));
      const pop = c => { const p = sprites.get(c.id); fx.push({ k: 'pop', p, at: performance.now() }); sparks(p.x + .5, p.y + .5, p.t >= 0 ? PAL.t[S.types[p.t]] : '#ffffff', 5, 5); sprites.delete(c.id); idAt.delete(c.i) };
      const crack = c => { vEnc[c.i] = c.hp; fx.push({ k: 'crack', i: c.i, at: performance.now() }) };
      const unlock = i => { sprites.get(idAt.get(i)).lock = false };
      const flights = async fl => {   // rockets streak to their targets before the hits pop
        if (!fl?.length) return;
        const col = cols.get(fl[0].from) ?? GLOW, ms = inFinale ? 90 : fl.some(f => f.s) ? 340 : 180;   // carrying a worm or bomb: slower, so you see it land
        for (const f of fl) fx.push({ k: 'flight', ...f, col, ms, at: performance.now() });
        if (!RM) await wait(ms);
        for (const f of fl) if (f.s) flash(f.to, f.s, col);   // rocket + worm or bomb: it goes off at each target
      };
      if (inFinale && s.fired.length > 1) {
        await flights(s.rockets);
        s.cracked.forEach(crack); s.unlocked.forEach(unlock);
        // the finale's blasts go off one after the other: each cleared tile pops with the nearest special
        const at = i => [Math.floor(i / S.n), i % S.n], near = (a, b) => { const [r, c] = at(a), [q, d] = at(b); return Math.max(Math.abs(r - q), Math.abs(c - d)) };
        const groups = s.fired.map(f => ({ f, c: [] }));
        for (const c of s.cleared) groups.reduce((g, x) => near(c.i, x.f.i) < near(c.i, g.f.i) ? x : g).c.push(c);
        for (let g = 0; g < groups.length && !skip; g++) { if (g) await wait(60); fire(groups[g].f); groups[g].c.forEach(pop) }
        if (skip) return;
      } else {
        // a cascade: the match pops first, then each special goes off a beat later, and the specials its
        // blast sets off a shorter beat after that (s.depth: cell -> how many specials deep it was hit)
        const dOf = i => s.depth?.[i] ?? 0;
        const top = Math.max(0, ...s.cleared.map(c => dOf(c.i)), ...s.cracked.map(c => c.d ?? dOf(c.i)), ...s.fired.map(f => dOf(f.i) + 1));
        for (let d = 0; d <= top; d++) {
          if (d) await wait(d === 1 ? CASCADE_MS[0] : CASCADE_MS[1]);
          const by = s.fired.filter(f => dOf(f.i) === d - 1);
          // a rocket combo's flights leave the swap cell, whose specials are not in s.fired: they fly first
          await flights(s.rockets?.filter(f => d ? by.some(b => b.i === f.from) : !s.fired.some(b => b.i === f.from)));
          by.forEach(fire);
          s.cracked.filter(c => (c.d ?? dOf(c.i)) === d).forEach(crack);
          s.unlocked.filter(i => dOf(i) === d).forEach(unlock);
          s.cleared.filter(c => dOf(c.i) === d).forEach(pop);
        }
      }
      for (const c of s.created) { const y = Math.floor(c.i / S.n), x = c.i % S.n; sprites.set(c.tile.id, { ...c.tile, x, y, tx: x, ty: y }); idAt.set(c.i, c.tile.id) }
      if (shown) { shown.score += s.points ?? 0; shown.got = s.got }
      hud(); await wait(inFinale ? 120 : 190);
    }
    if (s.k === 'recolour') for (const x of s.tiles) sprites.get(x.id).t = x.t;   // late cascade: old tiles in a line change colour
    if (s.k === 'shuffle') {
      toast(t('noMoves')); await wait(600)   // a shuffle step is always the dead-board reshuffle
      for (const x of s.tiles) { const p = sprites.get(x.id); p.t = x.t; delete p.top; place(p, x.i); idAt.set(x.i, x.id) }
      await settle();
    }
  } } finally { pace = 1 }
}
// Finale at normal speed, roughly (a run of fall passes is one drop, cut short at 150 ms); sped up to fit FINALE_MS.
const FINALE_MS = 10000, STEP_MS = { fall: 150, combo: 120 };
const finaleMs = steps => steps.reduce((x, s, j) => x + (s.k === 'fall' && steps[j - 1]?.k === 'fall' ? 0
  : s.k === 'wave' ? 120 + 60 * Math.max(0, s.fired.length - 1) : s.k === 'convert' ? 50 * s.cells.length : STEP_MS[s.k] ?? 0), 0);
const skipFinale = e => { skip = true; e.stopPropagation(); e.preventDefault() };   // the tap only skips
async function playFinale(steps){
  if (steps.length < 2 || RM) return;
  skip = false;
  document.addEventListener('pointerdown', skipFinale, true);   // a tap anywhere skips (ignores the input grace)
  try { await animate(steps, Math.max(1, finaleMs(steps) / FINALE_MS)); if (!skip) await settle() }
  finally { document.removeEventListener('pointerdown', skipFinale, true); skip = false }
}

/* ---------- moves ---------- */
// kind: a tool ('hammer', 'swap', 'cut') instead of a move; it costs no move, takes one from stock and cannot lose.
async function play(a, b, kind){
  if (busy || performance.now() < grace || !S || won(S) || lost(S)) return;
  if (kind && !(deck.items[kind] > 0)) return;
  const guide = tut && TUT_SWAP[tut.step];   // a guided step takes only its swap
  if (guide && !(a === guide[0] && b === guide[1] || a === guide[1] && b === guide[0])) return;
  busy = true; armed = null;
  const before = S.moves, from = S.score, got = S.goals.map(g => g.got), r = kind ? tool(S, kind, a, b) : move(S, a, b);
  if (kind && !r.ok) { busy = false; hud(); toast(t('toolNo')); return }   // the item stays
  if (kind) { take(deck, kind); saveDeck() }
  shown = { score: from, moves: S.moves, got };   // the HUD ticks from here while the steps play, not from the final state
  hud();
  const cur = r.ok && plog.on && !tut ? openAttempt() : null, entry = cur && entryOf(S, r.steps, cur.moves.length + 1, kind);   // before the finale
  const end = r.ok && won(S) ? finale(S) : null;   // the finale runs now: the save holds the end state
  if (r.ok) {                 // saved before animating: closing mid-cascade loses nothing
    save();
    if (cur) { logMove(plog, entry); cur.t = secs(); savePlays() }
  }
  if (r.ok && !won(S)) {   // the patrol warnings flash once each, as the count crosses the line (never on the winning move)
    const quarter = Math.ceil(S.limit * .25);   // from 3 left: a countdown on every move
    if (S.moves <= 3 && S.moves > 0) alert('crit'); else if (before > quarter && S.moves <= quarter) alert('warn');
  }
  try { await animate(r.steps); if (end) await playFinale(end.steps) } finally { shown = null; sync(); busy = false; hud() }
  if (!r.ok) return;
  if (tut) tutMoved();
  else if (won(S)) { logEnd('won'); win() } else if (lost(S)) { logEnd('lost'); lose() }
}
let alertT;
function alert(kind){
  const el = $('#alert'); el.textContent = kind === 'warn' ? t('alertWarn') : S.moves === 1 ? t('alertLast') : t('alertLeft', { n: S.moves }); el.dataset.kind = kind;
  el.hidden = true; void el.offsetWidth; el.hidden = false;   // restart the animation
  clearTimeout(alertT); alertT = setTimeout(() => { el.hidden = true }, 2800);
}
function unlockScene(open){ $('#strip').classList.toggle('open', open) }
// Win screen: score rows (score counting up, the previous best, NEW BEST when beaten); a tap on the sheet ends the count.
let countUp = null;
$('#sheet').addEventListener('pointerdown', () => countUp?.());
function win(){
  unlockScene(true);
  // paid once: from the previous best, stored together with the new best, so a reload of a won level pays 0
  const prev = bestOf(S.level), end = S.score, got = payout(end, prev), loot = prev === null ? lootFor(S.level) : null;
  bests[S.level] = Math.max(prev ?? 0, end); deck.cred += got; if (loot) add(deck, loot);
  store.set('override-best', JSON.stringify(bests)); saveDeck(); hud();
  if (plog.on) { logPayout(plog, S.level, got, loot, deck.cred); savePlays() }
  winSheet(got, loot, prev, end);
}
function winSheet(got, loot, prev, end){
  const text = t('winText', { n: S.spare ?? S.moves }) + (chapterOf(S.level + 1).pos === 1 ? ' ' + t('winChapter', { n: chapterOf(S.level + 1).n }) : '');
  const body = showSheet(t('winTitle'), text, [[t('next'), () => { run.fails = 0; brief(S.level + 1, 0) }, 'main']], { art: true });
  const rows = el('div', null, 'scores'), row = (label, n, cls) => { const r = el('div', null, cls); r.append(el('span', label), el('i'), el('b', fmt(n))); rows.append(r); return r.lastChild };
  const v = row(t('score'), RM ? end : 0, 'now');
  if (prev !== null) row(t('best'), prev, 'best');
  row(t('credLabel'), 0, 'paid').replaceChildren('+ ', cred(got));
  if (loot) rows.append(el('p', t('lootAdded', { item: itemName(loot) }), 'loot'));
  body.append(rows);
  if (prev !== null && end > prev) body.append(el('div', t('newBest'), 'newbest'));
  const stop = () => { countUp = null; v.textContent = fmt(end) };
  if (RM) return; countUp = stop;
  const t1 = performance.now(), tick = ts => {
    if (countUp !== stop) return;
    const p = Math.max(0, Math.min(1, (ts - t1) / 1200));
    v.textContent = fmt(Math.round(end * (1 - (1 - p) ** 3)));
    p < 1 ? requestAnimationFrame(tick) : stop();
  };
  requestAnimationFrame(tick);
}
function lose(){
  loseSheet();
}
function loseSheet(){
  const price = continuePrice(S.cont ?? 0);
  const body = showSheet(t('loseTitle'), '', [[t('continueMoves', { n: CONTINUE_MOVES }), () => {
    deck.cred -= price; S.cont = (S.cont ?? 0) + 1; S.moves += CONTINUE_MOVES; S.limit += CONTINUE_MOVES; save(); saveDeck();
    if (plog.on) { logContinue(plog, S.level); savePlays() }
    hud();
  }, 'pay'], [t('retry'), () => brief(S.level, S.fails + 1), 'main']]);
  const miss = el('div', null, 'goals');
  for (const goal of openGoals(S)) { const d = el('span', null, 'goal'); d.append(icon(goal), String(goal.left)); miss.append(d) }
  body.append(el('p', t('stillMissing')), miss);
  const b = $('#card .btn.pay'), have = el('small', t('youHave') + ' '); have.append(cred(deck.cred));
  b.append(' ', cred(price), have); b.disabled = deck.cred < price;
}

/* ---------- drawing ---------- */
const cv = $('#board'); let g = cv.getContext('2d');
let cs = 40, dpr = 1, M = 0, PAL = {}, panel = null;   // M: canvas margin round the cells for the outline and its glow
function readPal(){
  const st = getComputedStyle(document.documentElement);
  for (const k of ['cell', 'ink', 'dim', 'enc', 'encInk', 'fw', 'sel', 'acc', 'screen']) PAL[k] = st.getPropertyValue('--' + k).trim();
  PAL.t = paletteFor(store.get('override-palette'));
}
function fit(){
  const wr = $('#wrap'), bw = S?.w ?? S?.n ?? 8, bh = S?.h ?? S?.n ?? 8;
  dpr = devicePixelRatio || 1; cs = Math.floor(Math.min((wr.clientWidth - 14) / (bw + .22), (wr.clientHeight - 14) / (bh + .22)));
  M = Math.ceil(cs * .11) + 6; panel = null;
  const w = bw * cs + 2 * M, h = bh * cs + 2 * M;
  cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
}
// The lit board: one panel (faint phosphor gradient and scanlines) under the cells, its outline traced per corner
// 4.5/44 of a cell outside them (outer corners 0.055 of a cell, inner 0.02) and glowing. Holes stay transparent,
// so the screen's dots show through. Drawn once per board and size, then copied each frame.
function panelImage(){
  if (panel && panel.cell === S.cell && panel.w === S.w && panel.h === S.h && panel.c.width === cv.width && panel.c.height === cv.height) return panel.c;
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
  const x = c.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, M * dpr, M * dpr);
  drawPanel(x, S.cell, S.w, S.h, S.n);
  panel = { cell: S.cell, w: S.w, h: S.h, c };
  return c;
}
// the panel itself, for any cell map, from x's origin (How to play draws small pieces of it)
function drawPanel(x, cells, w, h, n){
  const p = new Path2D(), off = cs * 4.5 / 44, W = w * cs, H = h * cs;
  for (const L of outline(cells, w, h, n)) {
    const n = L.length, V = L.map((q, i) => {
      const a = L[(i + n - 1) % n], b = L[(i + 1) % n], d1 = [Math.sign(q[0] - a[0]), Math.sign(q[1] - a[1])], d2 = [Math.sign(b[0] - q[0]), Math.sign(b[1] - q[1])];
      return { x: q[0] * cs + off * (d1[1] + d2[1]), y: q[1] * cs + off * (-d1[0] - d2[0]), r: cs * (q[2] === 'out' ? .055 : .02) };
    });
    const mid = (u, v) => [(u.x + v.x) / 2, (u.y + v.y) / 2];
    p.moveTo(...mid(V[n - 1], V[0]));
    for (let i = 0; i < n; i++) { const v = V[i], w = V[(i + 1) % n]; p.arcTo(v.x, v.y, ...mid(v, w), v.r); p.lineTo(...mid(v, w)) }
    p.closePath();
  }
  x.save(); x.fillStyle = x.strokeStyle = 'rgba(125,255,176,.55)'; x.lineWidth = 2; x.shadowColor = '#31ff8a'; x.shadowBlur = 5 * dpr; x.fill(p, 'evenodd'); x.stroke(p); x.restore();
  x.save(); x.fillStyle = '#06120c'; x.fill(p, 'evenodd'); x.clip(p, 'evenodd');
  const gr = x.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, H * .7); gr.addColorStop(0, 'rgba(49,255,138,.06)'); gr.addColorStop(1, 'rgba(49,255,138,.015)');
  x.fillStyle = gr; x.fillRect(-M, -M, W + 2 * M, H + 2 * M);
  x.fillStyle = 'rgba(0,0,0,.22)'; for (let y = -M; y < H + M; y += 3) x.fillRect(-M, y, W + 2 * M, 1);
  x.restore();
  x.strokeStyle = 'rgba(125,255,176,.45)'; x.lineWidth = 1; x.stroke(p);
}
// an empty cell's faint square, from its top left corner
function drawCell(x, y){ g.fillStyle = PAL.cell; g.beginPath(); g.roundRect(x + cs * .04, y + cs * .04, cs * .92, cs * .92, cs * .1); g.fill() }
const GLYPHS = ['ロ', 'ハ', 'メ', 'ト', 'Ξ', 'ミ', 'ム'];   // one character per glyph slot (types)
const MONO = getComputedStyle(document.documentElement).getPropertyValue('--mono');
const tint = (c, a) => { const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})` };
const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r) };
const now = () => RM ? 0 : performance.now();
function glyph(ty, cx, cy, sz, a = 1){
  g.save(); g.globalAlpha *= a; g.font = `700 ${sz}px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = PAL.t[ty]; g.shadowColor = PAL.t[ty]; g.shadowBlur = sz * .35; g.fillText(GLYPHS[ty], cx, cy + sz * .04); g.restore();
}
// worm: a data packet along the line it clears, chevrons both ways, dashes running along it
function drawWorm(ty, cx, cy, sz, v){
  const c = PAL.t[ty], L = sz * .45, H = sz * .27, T = now();
  g.save(); g.translate(cx, cy); if (v) g.rotate(Math.PI / 2);
  rr(-L, -H, 2 * L, 2 * H, H); g.fillStyle = tint(c, .25); g.fill();
  g.lineWidth = sz * .05; g.strokeStyle = c; g.shadowColor = c; g.shadowBlur = sz * .25; g.stroke();
  g.lineWidth = sz * .06;
  for (const d of [-1, 1]) { g.beginPath(); g.moveTo(d * (L - sz * .1), -H * .55); g.lineTo(d * (L + sz * .02), 0); g.lineTo(d * (L - sz * .1), H * .55); g.stroke() }
  const p = (T / 1000) % 1; g.fillStyle = '#fff';
  for (const o of [0, .5]) { const x = -L + ((p + o) % 1) * 2 * L; g.fillRect(x - sz * .04, -H - sz * .02, sz * .08, sz * .04) }
  g.restore(); glyph(ty, cx, cy, sz * .36);
}
// logic bomb: a chip with 12 pins lighting up in turn, a blinking fuse light
function drawBomb(ty, cx, cy, sz){
  const c = PAL.t[ty], a = sz * .3, T = now(), ph = Math.floor(T / 120) % 12;
  g.save(); g.shadowColor = c; g.shadowBlur = sz * .25;
  for (let i = 0; i < 12; i++) {
    const side = Math.floor(i / 3), k = i % 3 - 1, o = a + sz * .07, q = k * a * .6;
    const [x, y] = [[q, -o], [o, q], [-q, o], [-o, -q]][side], hz = side % 2;
    g.fillStyle = i === ph ? '#fff' : c;
    g.fillRect(cx + x - (hz ? sz * .06 : sz * .035), cy + y - (hz ? sz * .035 : sz * .06), hz ? sz * .12 : sz * .07, hz ? sz * .07 : sz * .12);
  }
  rr(cx - a, cy - a, 2 * a, 2 * a, sz * .05); g.fillStyle = tint(c, .3); g.fill(); g.lineWidth = sz * .05; g.strokeStyle = c; g.stroke();
  if (Math.floor(T / 500) % 2) { g.fillStyle = '#ff4040'; g.shadowColor = '#ff4040'; g.beginPath(); g.arc(cx + a * .7, cy - a * .7, sz * .05, 0, 7); g.fill() }
  g.restore(); glyph(ty, cx, cy, sz * .34);
}
// rocket: a slim rocket outline in the tile's colour, tilted to fly up and right, fins and a flickering exhaust
function drawRocket(ty, cx, cy, sz){
  const c = PAL.t[ty], u = sz / 100, fl = 1 + .3 * Math.sin(now() / 60);
  g.save(); g.translate(cx, cy); g.rotate(Math.PI / 4); g.lineJoin = 'round'; g.shadowColor = c; g.shadowBlur = sz * .25;
  g.beginPath(); g.moveTo(-6 * u, 24 * u); g.lineTo(0, 24 * u + 16 * u * fl); g.lineTo(6 * u, 24 * u); g.fillStyle = '#fff'; g.fill();   // exhaust
  g.beginPath(); for (const d of [-1, 1]) { g.moveTo(d * 9 * u, 4 * u); g.lineTo(d * 21 * u, 22 * u); g.lineTo(d * 21 * u, 30 * u); g.lineTo(d * 9 * u, 22 * u) }   // fins
  g.fillStyle = c; g.fill();
  g.beginPath(); g.moveTo(0, -40 * u); g.bezierCurveTo(14 * u, -26 * u, 12 * u, 4 * u, 9 * u, 24 * u); g.lineTo(-9 * u, 24 * u); g.bezierCurveTo(-12 * u, 4 * u, -14 * u, -26 * u, 0, -40 * u);   // body
  g.fillStyle = tint(c, .3); g.fill(); g.lineWidth = sz * .05; g.strokeStyle = c; g.stroke();
  g.beginPath(); g.arc(0, -12 * u, 5 * u, 0, 7); g.fillStyle = '#fff'; g.fill();   // window
  g.restore(); glyph(ty, cx + 24 * u, cy + 24 * u, sz * .28);   // the colour's glyph in the free corner
}
// zero-day: a turning ring in the level's colours around a white core
function drawZero(cx, cy, sz, types = S.types.slice(0, S.k)){
  const T = now(); g.save(); g.translate(cx, cy); g.rotate(T / 320);
  const n = types.length;
  for (let i = 0; i < n; i++) {
    const c = PAL.t[types[i]]; g.beginPath(); g.arc(0, 0, sz * .36, i * 2 * Math.PI / n + .06, (i + 1) * 2 * Math.PI / n - .06);
    g.strokeStyle = c; g.lineWidth = sz * .12; g.shadowColor = c; g.shadowBlur = sz * .2; g.stroke();
  }
  g.restore(); g.save(); g.beginPath(); g.arc(cx, cy, sz * .22, 0, 7); g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = sz * .4; g.fill();
  g.shadowBlur = 0; g.fillStyle = '#111'; g.font = `700 ${sz * .26}px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('0', cx, cy + sz * .02); g.restore();
}
// firewall: a flame frame with cage bars over the tile (the tile stays at full colour)
function drawFw(cx, cy, sz){
  const a = sz * .44, T = now();
  g.save(); g.strokeStyle = PAL.fw; g.shadowColor = '#ff3b00'; g.shadowBlur = sz * .2; g.globalAlpha *= .8 + .2 * Math.sin(T / 90); g.lineWidth = sz * .035;
  g.beginPath(); for (const k of [-.5, 0, .5]) { g.moveTo(cx + k * a * .9, cy - a * .9); g.lineTo(cx + k * a * .9, cy + a * .9) } g.stroke(); g.restore();
  g.save(); rr(cx - a, cy - a, 2 * a, 2 * a, sz * .08);
  const gr = g.createLinearGradient(0, cy - a, 0, cy + a); gr.addColorStop(0, '#ffcc33'); gr.addColorStop(1, '#d42a00');
  g.strokeStyle = gr; g.lineWidth = sz * .07; g.shadowColor = '#ff4000'; g.shadowBlur = sz * .3; g.stroke();
  for (let i = 0; i < 4; i++) {
    const h = sz * (.08 + .06 * Math.abs(Math.sin(T / 120 + i * 1.7))), x = cx - a * .7 + i * a * .47;
    g.beginPath(); g.moveTo(x, cy - a); g.quadraticCurveTo(x + sz * .04, cy - a - h, x + sz * .08, cy - a); g.fillStyle = '#ffb000'; g.shadowColor = '#ff6000'; g.shadowBlur = sz * .2; g.fill();
  }
  g.restore();
}
// drop tiles: hardware to carry out, never popped, so solid unlit objects (no glyph, no glow), each kind its own
// silhouette: 0 a keycard (wide card, chip, cut corner), 1 a drive (upright stick, plug pointing down), 2 a disk
// (square cartridge with a metal shutter and a label)
function drawDrop(d, cx, cy, sz){
  const u = sz / 100, line = Math.max(1, 3 * u);
  g.save(); g.translate(cx, cy); g.lineJoin = 'round'; g.lineWidth = line; g.strokeStyle = '#0b0d10';
  g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 6 * u; g.shadowOffsetY = 3 * u;
  const body = (path, fill) => { path(); g.fillStyle = fill; g.fill(); g.shadowColor = 'transparent'; g.stroke() };
  if (d === 0) {
    const w = 39 * u, h = 26 * u, k = 10 * u;
    body(() => { g.beginPath(); g.moveTo(-w + k, -h); g.lineTo(w, -h); g.lineTo(w, h); g.lineTo(-w, h); g.lineTo(-w, -h + k); g.closePath() }, '#e3e8ee');
    g.fillStyle = '#2b3138'; g.fillRect(-w + line / 2, -h + 9 * u, 2 * w - line, 9 * u);   // stripe
    rr(-w + 8 * u, 2 * u, 18 * u, 15 * u, 3 * u); g.fillStyle = PAL.acc; g.fill(); g.strokeStyle = '#7a5a10'; g.lineWidth = 1.5 * u; g.stroke();   // chip
    g.beginPath(); g.moveTo(-w + 17 * u, 2 * u); g.lineTo(-w + 17 * u, 17 * u); g.moveTo(-w + 8 * u, 9.5 * u); g.lineTo(-w + 26 * u, 9.5 * u); g.stroke();
    g.fillStyle = '#9aa5b1'; for (const y of [5, 11]) g.fillRect(-w + 32 * u, y * u, 36 * u, 3 * u);   // printed lines
  } else if (d === 1) {
    g.scale(1.15, 1.15); const w = 18 * u, top = -38 * u, bot = 18 * u;
    rr(-12 * u, bot - 2 * u, 24 * u, 20 * u, 2 * u); g.fillStyle = '#c3cbd4'; g.fill(); g.shadowColor = 'transparent'; g.stroke();   // plug
    g.fillStyle = '#4a525c'; g.fillRect(-7 * u, bot + 5 * u, 5 * u, 5 * u); g.fillRect(2 * u, bot + 5 * u, 5 * u, 5 * u);
    body(() => rr(-w, top, 2 * w, bot - top, 6 * u), '#5d6b7a');
    rr(-w + 6 * u, top + 16 * u, 2 * w - 12 * u, 28 * u, 2 * u); g.fillStyle = '#e3e8ee'; g.fill();   // label
    g.fillStyle = '#5d6b7a'; for (const y of [22, 30, 38]) g.fillRect(-w + 9 * u, top + y * u, 2 * w - 18 * u, 2.5 * u);
    const on = Math.floor(now() / 700) % 2 === 0; g.fillStyle = on ? PAL.acc : '#3a3320';
    g.beginPath(); g.arc(0, top + 8 * u, 3.5 * u, 0, 7); g.fill();   // activity light
  } else {
    const a = 34 * u, k = 9 * u;
    body(() => { g.beginPath(); g.moveTo(-a, -a); g.lineTo(a - k, -a); g.lineTo(a, -a + k); g.lineTo(a, a); g.lineTo(-a, a); g.closePath() }, '#3d4652');
    g.fillStyle = '#c3cbd4'; g.fillRect(-15 * u, -a + line / 2, 32 * u, 26 * u);   // shutter
    g.fillStyle = '#3d4652'; g.fillRect(5 * u, -a + 5 * u, 7 * u, 16 * u);
    rr(-a + 7 * u, 2 * u, 2 * a - 14 * u, 27 * u, 2 * u); g.fillStyle = '#e3e8ee'; g.fill();   // label
    g.fillStyle = PAL.acc; g.fillRect(-a + 7 * u, 2 * u, 2 * a - 14 * u, 5 * u);
    g.fillStyle = '#9aa5b1'; for (const y of [12, 19]) g.fillRect(-a + 12 * u, y * u, 2 * a - 24 * u, 2.5 * u);
  }
  g.restore();
}
// drop point mark: a slot along the cell's bottom edge with a chevron pointing out of the board
function exitMark(i){
  const x = (i % S.n + .5) * cs, y = (row(i) + 1) * cs - cs * .05, w = cs * .22, h = Math.max(cs * .065, 2.5);
  g.save(); g.fillStyle = g.strokeStyle = PAL.acc; g.globalAlpha = .75;
  g.fillRect(x - cs * .38, y - Math.max(1.5, cs * .03), cs * .76, Math.max(1.5, cs * .03));
  g.lineWidth = Math.max(1.2, cs * .035); g.lineJoin = g.lineCap = 'round';
  for (const o of [2.1, 1]) { g.beginPath(); g.moveTo(x - w / 2, y - h * o - h * .9); g.lineTo(x, y - h * o); g.lineTo(x + w / 2, y - h * o - h * .9); g.stroke() }
  g.restore();
}
function drawTile(x, cx, cy, sc = 1){
  const sz = cs * sc;
  if (isDrop(x)) drawDrop(x.d, cx, cy, sz);
  else if (x.s === 'z') drawZero(cx, cy, sz);
  else if (x.s === 'h' || x.s === 'v') drawWorm(S.types[x.t], cx, cy, sz, x.s === 'v');
  else if (x.s === 'b') drawBomb(S.types[x.t], cx, cy, sz);
  else if (x.s === 'r') drawRocket(S.types[x.t], cx, cy, sz);
  else glyph(S.types[x.t], cx, cy, sz * .5);
  if (x.lock) drawFw(cx, cy, sz);
}
// encrypted cell: jittering static, the amber outline shows hits left (double, single, dashed)
function drawEnc(cx, cy, hp, size = cs){
  const a = size * .44, j = Math.floor(now() / 150), ch = '#%&@$?!*', dens = [0, .25, .5, .8][Math.min(3, hp)];
  g.save(); rr(cx - a, cy - a, 2 * a, 2 * a, size * .08); g.fillStyle = PAL.enc; g.fill(); g.clip();
  g.font = `${size * .16}px ${MONO}`; g.fillStyle = 'rgba(140,160,200,.55)';
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (((x * 7 + y * 13 + j) % 10) / 10 < dens) g.fillText(ch[(x + y + j) % 8], cx - a + x * a * .4 + 2, cy - a + y * a * .4 + size * .14);
  g.restore(); g.save(); rr(cx - a, cy - a, 2 * a, 2 * a, size * .08); g.strokeStyle = PAL.encInk; g.lineWidth = size * .04;
  if (hp === 1) g.setLineDash([size * .08, size * .06]); g.stroke();
  if (hp >= 3) { rr(cx - a + size * .06, cy - a + size * .06, 2 * a - size * .12, 2 * a - size * .12, size * .06); g.stroke() }
  g.restore();
}
// block: a dark riveted steel plate with hazard hatching, flush with the cell (no glow: it is not a tile)
function drawBlock(cx, cy){
  const a = cs * .46;
  g.save(); rr(cx - a, cy - a, 2 * a, 2 * a, cs * .06); g.fillStyle = '#1b1f24'; g.fill(); g.clip();
  g.strokeStyle = 'rgba(160,170,180,.13)'; g.lineWidth = cs * .07; g.beginPath();
  for (let k = -2; k <= 2; k++) { g.moveTo(cx - a + k * a * .6, cy + a); g.lineTo(cx + a + k * a * .6, cy - a) } g.stroke();
  g.restore(); g.save(); rr(cx - a, cy - a, 2 * a, 2 * a, cs * .06); g.strokeStyle = '#4a525c'; g.lineWidth = cs * .04; g.stroke();
  g.fillStyle = '#69737e'; for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.arc(cx + x * a * .72, cy + y * a * .72, cs * .045, 0, 7); g.fill() }
  g.restore();
}
// spawner mark: a small down chevron on the cell's top edge of every spawning cell, top row included; a drop entry
// (S.entry) gets a larger one in the accent colour, like the exit marks
const spawnMark = (cx, y, entry) => { const w = cs * (entry ? .19 : .12); g.save(); g.fillStyle = entry ? PAL.acc : PAL.dim; g.beginPath(); g.moveTo(cx - w, y); g.lineTo(cx + w, y); g.lineTo(cx, y + w * .8); g.fill(); g.restore() };
const marked = i => !!isSpawner(S, i);
// teleporter mark: a port bracket with the pair's letter, open to the cell's bottom edge on the ingress and to
// its top edge on the egress; both ends of a pair share letter and colour (letters are marks, not text)
const TP_COL = ['#5ad1ff', '#ffb347', '#c792ff', '#7dffb0', '#ff7aa8', '#ffe066', '#e9f0ff', '#7fa8ff'];
const tpMark = (i, k, egress) => drawPortal((i % S.n + .5) * cs, (row(i) + (egress ? .04 : .96)) * cs, k, egress);
function drawPortal(x, y, k, egress){
  const h = Math.max(cs * .22, 8), w = h * 1.6, s = egress ? 1 : -1;
  g.save(); g.strokeStyle = g.fillStyle = TP_COL[k % TP_COL.length]; g.lineWidth = Math.max(1.2, cs * .035); g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x - w / 2, y + s * h); g.lineTo(x + w / 2, y + s * h); g.lineTo(x + w / 2, y); g.stroke();
  // centre the glyph's ink inside the bracket (a 'middle' baseline sits capitals high, touching the ingress roof)
  const ch = String.fromCharCode(65 + k); g.font = `700 ${h * 1.05}px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const m = g.measureText(ch); g.fillText(ch, x, y + s * h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); g.restore();
}
const flash = (i, kind, col) => { fx.push({ k: 'flash', i, kind, col, at: performance.now() }); boom(i, kind, col) };
/* ---------- particles and shake (visual only) ---------- */
// Tuning: BOOM sets how wild blasts look; sparks fly in cells/s, fall with SPARK_G, live 250 to 650 ms.
const BOOM = { spark: 1, shake: 1 }, SPARK_G = 14, fxRnd = mulberry32(hash(31, 7));
let shake = { amp: 0, at: 0 };
const kick = amp => { if (amp * BOOM.shake > shake.amp * (1 - Math.min(1, (performance.now() - shake.at) / 260))) shake = { amp: amp * BOOM.shake, at: performance.now() } };
function sparks(x, y, col, count, speed, spread = 2 * Math.PI, dir = 0){
  if (RM) return;
  for (let k = 0; k < Math.round(count * BOOM.spark); k++) {
    const a = dir + (fxRnd() - .5) * spread, v = speed * (.35 + fxRnd() * .9);
    fx.push({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, col: fxRnd() < .25 ? '#ffffff' : col, life: 250 + fxRnd() * 400, w: .07 + fxRnd() * .08, at: performance.now() });
  }
}
function boom(i, kind, col){
  const n = S.n, r = Math.floor(i / n), c = i % n, cx = c + .5, cy = r + .5, cl = col || GLOW;
  if (kind === 'h' || kind === 'v') {   // worm: sparks shower off the whole line, kicked sideways
    for (let k = 0; k < (kind === 'h' ? S.w : S.h); k++) { if (dead(S, kind === 'h' ? r * n + k : k * n + c)) continue; const x = kind === 'h' ? k + .5 : cx, y = kind === 'h' ? cy : k + .5; sparks(x, y, cl, 3, 6, 1.2, kind === 'h' ? -Math.PI / 2 : 0); sparks(x, y, cl, 2, 6, 1.2, kind === 'h' ? Math.PI / 2 : Math.PI) }
    kick(4);
  } else if (kind === 'b') { sparks(cx, cy, cl, 34, 11); kick(8) }
  else if (kind === 'r') { sparks(cx, cy, cl, 14, 7); kick(3) }
  else if (kind === 'bb' || kind === 'bw' || kind === 'ww') { sparks(cx, cy, cl, 50, 14); kick(11) }
  else if (kind === 'z' || kind === 'zw' || kind === 'zb' || kind === 'zz' || kind === 'zr') { for (let t = 0; t < S.k; t++) sparks(cx, cy, PAL.t[S.types[t]], 12, 12); kick(kind === 'zz' ? 14 : 9) }
}
const GLOW = '#c9ffd9';
function flashShape(kind, r, c, n, p, col){
  const w = S.w * cs, h = S.h * cs;
  if (kind === 'ww' || kind === 'bw') {   // worm combos: the worms' own beams, three wide with a bomb, plus the bomb's rings
    for (const d of kind === 'bw' ? [-1, 0, 1] : [0]) { if (r + d >= 0 && r + d < S.h) flashShape('h', r + d, c, n, p, col); if (c + d >= 0 && c + d < S.w) flashShape('v', r, c + d, n, p, col) }
    if (kind === 'bw') flashShape('b', r, c, n, p, col);
    return;
  }
  if (kind === 'h' || kind === 'v') {   // worm: a beam shoots out both ways from the worm, then burns out
    const len = kind === 'h' ? w : h, reach = Math.min(1, p / .3) * len, fade = p < .3 ? 1 : 1 - (p - .3) / .7, th = cs * (.35 + .25 * (1 - fade));
    const o = (kind === 'h' ? c : r) * cs + cs / 2, a = Math.max(0, o - reach), b = Math.min(len, o + reach), m = (kind === 'h' ? r : c) * cs + cs / 2;
    const bar = (t, colr, blur) => { g.fillStyle = g.shadowColor = colr; g.shadowBlur = blur; if (kind === 'h') g.fillRect(a, m - t / 2, b - a, t); else g.fillRect(m - t / 2, a, t, b - a) };
    g.globalAlpha = fade; bar(th, col || GLOW, cs * .5); bar(th * .3, '#ffffff', cs * .3);
    g.globalAlpha = fade * .9; g.fillStyle = '#ffffff'; for (const e of [a, b]) { g.beginPath(); kind === 'h' ? g.arc(e, m, th * .55, 0, 7) : g.arc(m, e, th * .55, 0, 7); g.fill() }
    g.shadowBlur = 0; return;
  }
  if (kind === 'b' || kind === 'bb') {   // bomb: white flash, then two shock rings racing out
    const X = (c + .5) * cs, Y = (r + .5) * cs, big = kind === 'bb' ? 5 : 3;
    if (p < .25) { g.globalAlpha = 1 - p / .25; g.fillStyle = '#ffffff'; g.shadowColor = col || GLOW; g.shadowBlur = cs; g.beginPath(); g.arc(X, Y, cs * big * .45 * (.5 + p * 2), 0, 7); g.fill(); g.shadowBlur = 0 }
    for (const [lag, lw] of [[0, .16], [.18, .07]]) {
      const q = Math.max(0, (p - lag) / (1 - lag)), h = (.6 + (big + .6) * Math.sqrt(q)) * cs / 2;
      g.globalAlpha = (1 - q) * (q > 0 ? 1 : 0); g.strokeStyle = g.shadowColor = lag ? '#ffffff' : (col || GLOW); g.shadowBlur = cs * .4; g.lineWidth = cs * lw * (1 - q * .6);
      g.strokeRect(X - h, Y - h, 2 * h, 2 * h);
    }
    g.shadowBlur = 0; return;
  }
  g.fillStyle = GLOW; g.globalAlpha = (1 - p) * .35;
  if (kind[0] === 'z') g.fillRect(0, 0, w, h);
}
// Falling tiles accelerate (GRAV cells/s²), fall straight down their column and move sideways only over the row of a
// diagonal fill (so they never cross a hole), and hop once on landing.
// A tile with teleporter hops first sinks out through the bottom of the ingress, then drops in above the egress.
const GRAV = 70, HOP = .22, row = i => Math.floor(i / S.n);
function fall(p, dt){
  const h = p.hops?.[0], tx = h ? h.from % S.n : p.tx, ty = h ? row(h.from) + 1 : p.ty;
  p.vy = (p.vy || 0) + GRAV * dt; p.y += p.vy * dt;
  const b = !p.hops?.length && p.bends?.[0];   // shortcut: a slide mixed with a teleporter hop drifts as before, rare
  if (b) { const u = p.y - b.r; p.x = u <= 0 ? b.c0 : u >= 1 ? b.c : b.c0 + (b.c - b.c0) * u; if (u >= 1) p.bends.shift() }
  else { const left = Math.max(1e-3, ty - p.y); p.x += (tx - p.x) * Math.min(1, p.vy * dt / left) }
  if (p.y < ty) return;
  if (h) { p.hops.shift(); p.x = h.to % S.n; p.top = row(h.to); p.y += p.top - 1 - ty; return }
  p.y = p.ty; p.x = p.tx; p.bends = null; delete p.top;
  if (p.sink) { p.gone = true; return }   // a leaving drop is through the drop point's bottom edge
  if (p.vy > 6 && !p.hopped) { p.vy *= -HOP; p.hopped = true }
  else { p.vy = 0; p.hopped = p.falling = false }
}
let last = performance.now();
function frame(ts){
  const dt = Math.min(.05, (ts - last) / 1000) * pace; last = ts;
  if (S) {
    const n = S.n, step = 11 * dt;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(dpr, 0, 0, dpr, M * dpr, M * dpr);
    const sp = RM ? 1 : Math.min(1, (ts - shake.at) / 260);
    if (sp < 1) { const a = shake.amp * (1 - sp) ** 2; g.translate((fxRnd() - .5) * 2 * a, (fxRnd() - .5) * 2 * a) }
    g.drawImage(panelImage(), -M, -M, cv.width / dpr, cv.height / dpr);
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n, d = S.cell?.[i];
      if (c >= S.w || r >= S.h) continue;   // padding of the n x n grid
      if (d === 1) continue;   // a hole: not drawn
      if (d === 2) { drawBlock(c * cs + cs / 2, r * cs + cs / 2); continue }
      drawCell(c * cs, r * cs);
      if (vEnc[i]) drawEnc(c * cs + cs / 2, r * cs + cs / 2, vEnc[i]);
      if (marked(i)) spawnMark(c * cs + cs / 2, r * cs + cs * .04, S.entry?.includes(i));
    }
    S.tp?.forEach(([a, b], k) => { tpMark(a, k, false); tpMark(b, k, true) });
    S.exit?.forEach(exitMark);
    if (blocked() || won(S) || lost(S)) idle();
    else if (tut && TUT_SWAP[tut.step]) hint = TUT_SWAP[tut.step];   // a guided step's swap wriggles at once
    else if (hint === undefined && ts - idleAt > HINT_MS) { const v = validMoves(S); hint = v.length && v.length <= HINT_MAX ? v[0] : null }
    const wig = hint ? wiggle(ts) : null;
    for (const p of sprites.values()) {
      if (RM) { p.x = p.tx; p.y = p.ty; p.vy = 0; p.falling = false; p.hops = p.bends = null; delete p.top; if (p.sink) p.gone = true }
      else if (p.falling) fall(p, dt);
      else { p.x += Math.max(-step, Math.min(step, p.tx - p.x)); p.y += Math.max(-step, Math.min(step, p.ty - p.y)) }
      if (p.gone) {   // the drop left: a light bar flares on the edge, the goal and score count
        sprites.delete(p.id); fx.push({ k: 'exit', x: p.x, y: p.y - 1, at: performance.now() });
        sparks(p.x + .5, p.y, PAL.acc, 10, 7, 1.6, -Math.PI / 2);
        if (shown) { shown.score += p.sink.points ?? 0; shown.got = p.sink.got }
        hud(); continue;
      }
      // shown only below the top of its spawner or egress and above the bottom of the ingress it sinks into
      const lo = p.top ?? 0, hi = p.hops?.length ? row(p.hops[0].from) + 1 : p.sink ? p.ty : S.h;
      if (p.y <= lo - 1 || p.y >= hi) continue;
      const w = wig?.get(p.id), cut = p.y < lo || p.y > hi - 1;
      if (cut) { g.save(); g.beginPath(); g.rect(0, lo * cs, S.w * cs, (hi - lo) * cs); g.clip() }
      drawTile(p, (p.x + (w?.[0] ?? 0)) * cs + cs / 2, (p.y + (w?.[1] ?? 0)) * cs + cs / 2);
      if (cut) g.restore();
    }
    if (cards.length && !tut) {   // the open card's cells pulse (reduced motion: steady)
      g.save(); g.strokeStyle = PAL.sel; g.lineWidth = 3; g.globalAlpha = RM ? .9 : .55 + .45 * Math.sin(ts / 180);
      for (const i of cellsFor(S)[cards[0]] ?? []) g.strokeRect(i % n * cs + 2, Math.floor(i / n) * cs + 2, cs - 4, cs - 4);
      g.restore();
    }
    if (hint && RM) { g.strokeStyle = PAL.sel; g.lineWidth = 2.5; g.setLineDash([5, 4]); for (const i of hint) g.strokeRect(i % n * cs + 2, Math.floor(i / n) * cs + 2, cs - 4, cs - 4); g.setLineDash([]) }
    if (armed === 'cut' && press && press.p >= 0) { const r = Math.floor(press.p / n), c = press.p % n; g.save(); g.globalAlpha = .22; g.fillStyle = PAL.sel; for (let k = 0; k < (cutDir === 'h' ? S.w : S.h); k++) { const x = cutDir === 'h' ? k : c, y = cutDir === 'h' ? r : k; if (!dead(S, y * n + x)) g.fillRect(x * cs, y * cs, cs, cs) } g.restore() }
    fx = fx.filter(f => {
      const p = (ts - f.at) / (f.k === 'spark' ? f.life : f.k === 'flash' ? (/^(h|v|ww|bw)$/.test(f.kind) ? 420 : f.kind === 'b' || f.kind === 'bb' ? 460 : 320) : f.k === 'exit' ? 380 : f.k === 'flight' ? f.ms : 240); if (p >= 1 || RM) return false;
      g.globalAlpha = 1 - p;
      if (f.k === 'spark') {   // a glowing streak along its velocity, falling and slowing
        const t = (ts - f.at) / 1000, x = f.x + f.vx * t * (1 - t * .6), y = f.y + f.vy * t + SPARK_G * t * t / 2, vy = f.vy + SPARK_G * t;
        g.strokeStyle = g.shadowColor = f.col; g.shadowBlur = cs * .25; g.lineWidth = cs * f.w; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x * cs, y * cs); g.lineTo((x - f.vx * .05) * cs, (y - vy * .05) * cs); g.stroke(); g.shadowBlur = 0;
      }
      else if (f.k === 'pop') drawTile(f.p, f.p.x * cs + cs / 2, f.p.y * cs + cs / 2, 1 + p * .9);
      else if (f.k === 'flight') {   // a bright streak: the head runs from the rocket to its target, the tail follows
        const [r0, c0] = [Math.floor(f.from / n), f.from % n], [r1, c1] = [Math.floor(f.to / n), f.to % n], e = 1 - (1 - p) ** 2, b = Math.max(0, e - .4);
        const X = t => (c0 + (c1 - c0) * t + .5) * cs, Y = t => (r0 + (r1 - r0) * t + .5) * cs;
        g.globalAlpha = 1; g.lineCap = 'round'; g.shadowColor = f.col; g.shadowBlur = cs * .4;
        for (const [col, lw] of [[f.col, .16], ['#ffffff', .06]]) { g.strokeStyle = col; g.lineWidth = cs * lw; g.beginPath(); g.moveTo(X(b), Y(b)); g.lineTo(X(e), Y(e)); g.stroke() }
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(X(e), Y(e), cs * (f.s ? .16 : .09), 0, 7); g.fill(); g.shadowBlur = 0;
      }
      else if (f.k === 'exit') {   // a light bar flares on the drop point's bottom edge
        const X = f.x * cs, Y = f.y * cs;
        g.globalAlpha = 1 - p; g.fillStyle = '#ffffff'; g.shadowColor = PAL.acc; g.shadowBlur = cs * .6;
        g.fillRect(X + cs * (.1 - .1 * p), Y + cs * .9, cs * (.8 + .2 * p), cs * .08); g.shadowBlur = 0;
      }
      else {
        const r = Math.floor(f.i / n), c = f.i % n;
        if (f.k === 'crack') { g.strokeStyle = PAL.encInk; g.lineWidth = 3; g.strokeRect(c * cs + 2 - p * 6, r * cs + 2 - p * 6, cs - 4 + p * 12, cs - 4 + p * 12) }
        if (f.k === 'flash') { flashShape(f.kind, r, c, n, p, f.col) }
      }
      g.globalAlpha = 1; return true;
    });
  }
  requestAnimationFrame(frame);
}

/* ---------- hud, comms, sheets ---------- */
// A small canvas (s CSS px square) drawn with the board's drawing functions.
function paint(s, draw){
  const c = document.createElement('canvas'), d = devicePixelRatio || 1; c.width = c.height = s * d; c.style.width = c.style.height = s + 'px';
  const g2 = g, cs2 = cs; g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); cs = s;
  try { draw(s) } finally { g = g2; cs = cs2 }
  return c;
}
const icon = (goal, types = S.types) => {
  const c = paint(22, s => {
    if (goal.kind === 'crack') drawEnc(s / 2, s / 2, 2, s);
    else if (goal.kind === 'firewall') drawFw(s / 2, s / 2, s);
    else if (goal.kind === 'drop') drawDrop(goal.d, s / 2, s / 2, s * 1.15);
    else glyph(types[goal.t], s / 2, s / 2, s * .8);
  });
  c.setAttribute('role', 'img');   // else only the number beside it is read out
  c.setAttribute('aria-label', goal.kind === 'crack' ? t('card_crack') : goal.kind === 'firewall' ? t('card_firewall') : goal.kind === 'drop' ? t('card_drop') : t('goalTiles'));
  return c;
};
// Item icons: gear as the special on the board (fixed colours), tools as simple terminal line icons.
export const itemIcon = (id, s = 22) => paint(s, sz => {
  const c = sz / 2;
  if (id === 'worm') return drawWorm(2, c, c, sz, false);
  if (id === 'bomb') return drawBomb(0, c, c, sz);
  if (id === 'rocket') return drawRocket(4, c, c, sz);
  if (id === 'zero') return drawZero(c, c, sz, [0, 1, 2, 3, 4]);
  const u = sz / 100, ink = '#7dffb0';
  g.save(); g.strokeStyle = g.fillStyle = id === 'moves' ? PAL.acc : ink; g.shadowColor = g.strokeStyle; g.shadowBlur = sz * .2;
  g.lineWidth = 8 * u; g.lineCap = g.lineJoin = 'round'; g.translate(c, c); g.beginPath();
  const arrow = (x0, y0, x1, y1) => { const a = Math.atan2(y1 - y0, x1 - x0), h = 14 * u;
    g.moveTo(x0, y0); g.lineTo(x1, y1); g.moveTo(x1 - h * Math.cos(a - .6), y1 - h * Math.sin(a - .6)); g.lineTo(x1, y1); g.lineTo(x1 - h * Math.cos(a + .6), y1 - h * Math.sin(a + .6)) };
  if (id === 'moves') { g.moveTo(-28 * u, 0); g.lineTo(28 * u, 0); g.moveTo(0, -28 * u); g.lineTo(0, 28 * u) }
  else if (id === 'hammer') { g.rotate(-Math.PI / 4); g.moveTo(0, -12 * u); g.lineTo(0, 38 * u); g.stroke(); g.beginPath(); g.rect(-24 * u, -32 * u, 48 * u, 20 * u) }
  else if (id === 'swap') { arrow(-30 * u, -12 * u, 30 * u, -12 * u); arrow(30 * u, 12 * u, -30 * u, 12 * u) }
  else if (id === 'cut') { g.moveTo(-40 * u, 0); g.lineTo(40 * u, 0); g.moveTo(-40 * u, -14 * u); g.lineTo(-40 * u, 14 * u); g.moveTo(40 * u, -14 * u); g.lineTo(40 * u, 14 * u) }
  g.stroke(); g.restore();
});
// Cred: a C with two vertical strokes (the fonts have no U+20A1), amber, followed by the amount.
const credMark = () => paint(12, s => {
  const u = s / 100; g.save(); g.strokeStyle = PAL.acc; g.shadowColor = PAL.acc; g.shadowBlur = 3; g.lineWidth = 11 * u; g.lineCap = 'round';
  g.beginPath(); g.arc(50 * u, 50 * u, 36 * u, Math.PI * .27, Math.PI * 1.73); g.stroke();
  g.beginPath(); for (const x of [42, 60]) { g.moveTo(x * u, 6 * u); g.lineTo(x * u, 94 * u) } g.stroke(); g.restore();
});
function cred(n){
  const e = el('span', null, 'cred'), m = credMark(); m.setAttribute('aria-hidden', 'true');
  e.setAttribute('aria-label', t('credAmount', { n })); e.append(m, el('span', fmt(n))); return e;
}
const itemName = id => ({ worm: t('itemWorm'), bomb: t('itemBomb'), rocket: t('itemRocket'), zero: t('itemZero'), moves: t('itemMoves'),
  hammer: t('itemHammer'), swap: t('itemSwap'), cut: t('itemCut') })[id];
const itemText = id => ({ worm: t('aboutWorm'), bomb: t('aboutBomb'), rocket: t('aboutRocket'), zero: t('aboutZero'), moves: t('aboutMoves'),
  hammer: t('aboutHammer'), swap: t('aboutSwap'), cut: t('aboutCut') })[id];
// playtest marker (Settings): red dot when the bot needs over 140 % of the level's target, green under 70 %
function balMark(mark, level, need){
  const bal = level && store.get('override-balance') === '1' && balance(level, need);
  mark.textContent = bal ? '●' : ''; mark.className = 'bal ' + (bal || ''); mark.title = bal === 'hard' ? t('balanceHard') : bal ? t('balanceEasy') : '';
  if (bal) mark.setAttribute('aria-label', mark.title); else mark.removeAttribute('aria-label');
}
function hud(){
  $('#deckName').textContent = t('deck'); $('#patrolLabel').textContent = t('patrol'); $('#menuBtn').textContent = t('menu'); $('#wip').textContent = t('wip'); $('#log3').textContent = t('logInject');
  $('#turnText').textContent = t('turnPhone');
  $('#levelLabel').textContent = tut ? '' : t('level', { c: chapterOf(S.level).n, n: S.level });
  balMark($('#balMark'), !tut && S.level, S.need);
  // the tutorial hides the tools and the menu, and the goals and patrol until step e
  for (const [q, off] of [['#tools', tut], ['#menuBtn', tut], ['#score', tut], ['#goals', tut && tut.step !== 'e'], ['#patrol', tut && tut.step !== 'e']]) $(q).style.visibility = off ? 'hidden' : '';
  const el = $('#goals'); el.textContent = '';
  S.goals.forEach((goal, k) => {
    const got = shown?.got?.[k] ?? goal.got;
    const d = document.createElement('span'); d.className = 'goal' + (got >= goal.need ? ' done' : '');
    d.append(icon(goal), String(Math.max(0, goal.need - got))); el.append(d);
  });
  $('#moves').textContent = shown ? shown.moves : S.moves;
  const best = bestOf(S.level);
  $('#score').textContent = best === null ? t('hudScore', { s: fmt(shown ? shown.score : S.score) }) : t('hudScoreBest', { s: fmt(shown ? shown.score : S.score), b: fmt(best) });
  const warn = !won(S) && S.moves <= Math.ceil(S.limit * .25), low = !won(S) && S.moves <= 3;
  for (const el of [$('#patrol'), $('#board')]) { el.classList.toggle('warn', warn); el.classList.toggle('low', low) }
  toolBar();
}
export function commsLine(S){
  const lines = [t('comms1'), t('comms2'), t('comms3'), t('comms4'), t('comms5'), t('comms6'), t('comms7'), t('comms8'), t('comms9'), t('comms10'), t('comms11'), t('comms12')];
  return { who: t('decker'), line: lines[hash(S.level, 23) % lines.length] };
}
let toastTimer; function toast(s){ const el = $('#toast'); el.textContent = s; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 1600) }
let dismissable = false;
let artTimer;
const closeSheet = () => { $('#sheet').classList.remove('on'); clearInterval(artTimer); grace = performance.now() + 400 };
// a track picked on the Music page ends when the page or the menu is left: back to the level's own music, or silence
const dropTrack = () => { if (juked) { juked = false; SND.setOn(music); if (music) playLevel(); else SND.stopSong() } };
const closeMenu = () => { $('#menu').hidden = true; grace = performance.now() + 400; dropTrack() };
const closeSheets = () => { closeSheet(); closeMenu() };
// buttons: [label, fn, kind] with kind 'main', 'pay', 'bad' or none. dismiss: tap outside the card or Escape closes it (win
// and loss sheets never dismiss). page: a full page, content scrolls over fixed buttons. Returns where callers add content.
let opened = 0;
function showSheet(title, text, buttons, { dismiss, art, page } = {}){
  const card = $('#card'), body = el('div', null, 'scroll'), foot = el('div', null, 'foot');
  card.textContent = ''; card.append(body, foot); $('#sheet').classList.toggle('page', !!page); dismissable = !!dismiss; clearInterval(artTimer);
  if (art) { const l = document.createElement('pre'), w = document.createElement('canvas'); l.setAttribute('aria-hidden', 'true'); w.setAttribute('aria-hidden', 'true'); l.className = 'ascL'; w.className = 'ascW'; body.append(l, w); animateArt(l, w) }
  body.append(el('h2', title));
  if (text) body.append(el('p', text));
  for (const [label, fn, kind] of buttons) foot.append(btn(label, () => { closeSheet(); fn() }, kind ? 'btn ' + kind : 'btn'));
  opened = performance.now(); $('#sheet').classList.add('on');
  return body;
}
// A tap meant for the board, or the second of a double tap, can land on a window or menu page that has just opened:
// pointer clicks (the windows' backdrop too) wait 400 ms, so it buys, restarts, switches and closes nothing. Keys
// (detail 0) work at once.
const guard = e => { if (e.detail && performance.now() - opened < 400) { e.stopImmediatePropagation(); e.preventDefault() } };
for (const q of ['#sheet', '#menu']) $(q).addEventListener('click', guard, true);
// win art: an ASCII padlock that clicks open and colour-cycling block letters (art, not text: no translation)
const PWNED = [' ██████  ██     ██ ███    ██ ███████ ██████  ', ' ██   ██ ██     ██ ████   ██ ██      ██   ██ ', ' ██████  ██  █  ██ ██ ██  ██ █████   ██   ██ ', ' ██      ██ ███ ██ ██  ██ ██ ██      ██   ██ ', ' ██       ███ ███  ██   ████ ███████ ██████  '];
const PADLOCK = [['', '     .---.', '    / .-. \\', '    | | | |', " .--'-'-'-'--.", ' |    [ ]    |', ' |    ( )    |', " '-----------'"],
  ['     .---.', '    / .-. \\', '    | | |_|', '    | |', " .--'-'------.", ' |    [ ]    |', ' |    (*)    |', " '-----------'"]].map(f => f.join('\n'));
function animateArt(l, w){
  let k = 0; const cols = PWNED[0].length, d = devicePixelRatio || 1, px = 6;   // block letters drawn as pixels: fonts differ in block glyph widths
  w.width = cols * px * d; w.height = PWNED.length * px * 1.4 * d; w.style.width = cols * px + 'px';
  const x2 = w.getContext('2d'); x2.scale(d, d);
  const tick = () => {
    k++; l.textContent = PADLOCK[RM || k % 8 >= 4 ? 1 : 0];
    x2.clearRect(0, 0, w.width, w.height);
    PWNED.forEach((row, i) => {
      const c = PAL.t[(i + k) % 7]; x2.fillStyle = c; x2.shadowColor = c; x2.shadowBlur = 6;
      for (let x = 0; x < cols; x++) if (row[x] === '█') {
        x2.globalAlpha = k % 9 === 0 && !RM && hash(k, i, x) % 5 === 0 ? .45 : 1;
        x2.fillRect(x * px, i * px * 1.4, px - .5, px * 1.4 - .5);
      }
    });
    x2.globalAlpha = 1;
  };
  tick(); if (!RM) artTimer = setInterval(tick, 140);
}
$('#sheet').onclick = e => { if (e.target === $('#sheet') && dismissable) closeSheet() };
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('#sheet').classList.contains('on')) { if (dismissable) closeSheet() }
  else if (!$('#menu').hidden) page === 'home' ? closeMenu() : go('home');
});

/* ---------- menu ---------- */
// A pause screen ('home') with a page per topic. drawn: the page on screen (null: the menu just opened).
let page = 'home', drawn = null;
const go = p => { if (page === 'music') dropTrack(); page = p; renderMenu() };
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e };
const btn = (label, fn, cls = 'btn') => { const b = el('button', label, cls); b.onclick = fn; return b };
const confirmSheet = (title, text, action, fn) => showSheet(title, text, [[action, fn, 'bad'], [t('cancel'), () => {}, 'main']], { dismiss: true });
// Music page: any level's track (up to the best reached; every level on a local build), its facts and patterns lit as it plays.
// It plays even with music off; leaving the page goes back to the level's own track (or silence).
let juked = false;
const MNAME = {
  futurepop: () => t('style_futurepop'), ebm: () => t('style_ebm'), darkelectro: () => t('style_darkelectro'),
  darksynth: () => t('style_darksynth'), industrial: () => t('style_industrial'), noir: () => t('style_noir'),
  minor: () => t('scale_minor'), phrygian: () => t('scale_phrygian'), dorian: () => t('scale_dorian'), harmonic: () => t('scale_harmonic'),
  kick: () => t('lane_kick'), snare: () => t('lane_snare'), hat: () => t('lane_hat'), open: () => t('lane_open'), metal: () => t('lane_metal'),
  bass: () => t('lane_bass'), arp: () => t('lane_arp'), chords: () => t('lane_chords'), lead: () => t('lane_lead'),
  intro: () => t('sec_intro'), verse: () => t('sec_verse'), lift: () => t('sec_lift'), chorus: () => t('sec_chorus'), 'chorus 2': () => t('sec_chorus2'),
  teaser: () => t('sec_teaser'), march: () => t('sec_march'), command: () => t('sec_command'), drill: () => t('sec_drill'), crawl: () => t('sec_crawl'),
  ritual: () => t('sec_ritual'), grind: () => t('sec_grind'), cruise: () => t('sec_cruise'), theme: () => t('sec_theme'), drive: () => t('sec_drive'),
  machine: () => t('sec_machine'), pressure: () => t('sec_pressure'), street: () => t('sec_street'), break: () => t('sec_break'), build: () => t('sec_build'),
};
const mn = k => MNAME[k]();
function musicPage(body){
  const max = trackOf(DEV ? MAX_LEVEL : run.best), here = trackOf(S.level), inp = el('input'), facts = el('p'), where = el('p', null, 'where'), grid = el('div', null, 'mgrid');
  Object.assign(inp, { type: 'number', min: 1, max, value: juked && SND.position().song ? SND.position().song.level : here, inputMode: 'numeric' }); inp.setAttribute('aria-label', t('pickTrack'));
  const lv = () => clampLevel(inp.value, max, here), cached = [0, null], song = () => { const n = lv(); return cached[0] === n ? cached[1] : (cached[0] = n, cached[1] = songFor(n)) };
  const mine = () => { const p = SND.position(); return p.state !== 'idle' && p.song.id === song().id ? p : null };   // the chosen track, playing or still being prepared
  const live = () => { const p = mine(); return p?.state === 'play' ? p : null };
  let pressed = null;   // what the button said when the finger came down: leaving the field starts a typed track before the click arrives
  const play = btn('', e => {
    const stop = (e.detail ? pressed : null) ?? !!mine(); pressed = null;   // detail 0: a key, not a pointer
    SND.unlock(); juked = true;
    if (stop) SND.stopSong(); else { SND.setOn(true); SND.playSong(song(), true) }
  });
  play.onpointerdown = () => { pressed = !!mine() };
  play.onpointercancel = () => { pressed = null };
  play.onpointerleave = e => { if (e.buttons) pressed = null };   // dragged off; a lifted finger also leaves, just before its click
  let last, shown, quiet = new Set();   // quiet: lanes with nothing to play this bar (greyed); shown: the playing bar the grid shows
  const draw = (bar = null) => {
    shown = bar; const g = song(), R = lanes(g, bar ?? g.bars - g.sections.at(-1).bars);   // idle: the first bar of the last chorus
    quiet = new Set(LANES.filter(k => !R[k].some(Boolean)));
    const notes = t('noteNames').split(','), bold = x => `<b>${x}</b>`;
    facts.innerHTML = bold(mn(g.style))
      + '<br>' + t('musicMeta', { bpm: bold(g.bpm), key: bold(notes[g.root % 12]), scale: bold(mn(g.scale)) })
      + '<br>' + t('musicLevels', { from: bold((g.level - 1) * BLOCK + 1), to: bold(g.level * BLOCK) });
    const cells = [];
    for (const k of LANES) {
      const l = el('span', mn(k)); l.dataset.k = k; cells.push(l);
      R[k].forEach((v, i) => { const c = el('i'); c.dataset.k = k; c.dataset.i = i; if (v) { c.className = 'on'; c.style.setProperty('--v', v) } cells.push(c) });
    }
    grid.replaceChildren(...cells); last = null;
  };
  const follow = () => { inp.value = lv(); draw(); if (juked && SND.position().state !== 'idle') SND.playSong(song(), true) };   // the picker moves the playing track
  const step = d => { inp.value = clampLevel(+lv() + d, max, here); follow() };
  const dn = btn('−', () => step(-1)), up = btn('+', () => step(1));
  dn.setAttribute('aria-label', t('trackDown')); up.setAttribute('aria-label', t('trackUp'));
  inp.onchange = follow; inp.onkeydown = e => { if (e.key === 'Enter') inp.blur() };
  const row = el('div', null, 'pick'); row.append(dn, inp, up);
  const frame = () => {   // light the step that sounds now; stops with the page or the menu
    if ($('#menu').hidden || !where.isConnected) return;
    const p = live(), key = (p ? p.total + ':' + p.step : mine() ? 'load' : '') + SND.audioState();
    if ((p?.total ?? null) !== shown) draw(p?.total);
    if (key !== last) {
      last = key; const X = p?.section;
      for (const c of grid.children) { c.classList.toggle('off', !!X && quiet.has(c.dataset.k)); if (c.tagName === 'I') c.classList.toggle('now', !!p && +c.dataset.i === p.step) }
      const a = SND.audioState();
      where.textContent = (p ? t('musicWhere', { part: mn(X.name), n: p.bar + 1, of: X.bars }) : t('musicIdle')) + (a !== 'running' && !a.startsWith('none') ? ' ' + t('musicAudio', { state: a }) : '');
      play.textContent = mine() ? t('musicStop') : t('musicPlay');
    }
    requestAnimationFrame(frame);
  };
  body.append(el('label', t('pickTrack')), row, play, facts, where, grid); draw(); requestAnimationFrame(frame);
}
function homePage(body){
  const line = t('level', { c: chapterOf(S.level).n, n: S.level }) + ' · ' + (S.moves === 1 ? t('alertLast') : t('alertLeft', { n: S.moves }));
  const list = el('div', null, 'list');
  list.append(btn(t('restart'), () => confirmSheet(t('restartTitle', { n: S.level }), t('restartText', { n: S.moves }), t('restartAction'), () => brief(S.level, S.fails))));
  for (const [p, label] of [['level', t('pickLevel')], ['music', t('music')], ['settings', t('settings')], ['help', t('howTitle')]]) list.append(btn(label, () => go(p), 'btn nav'));
  body.append(el('p', line), list);
}
// level picker: up to the best level reached, any level on a local build
function levelPage(body){
  const max = DEV ? MAX_LEVEL : run.best, inp = el('input'), play = btn('', () => { closeMenu(); brief(clampLevel(inp.value, max, S.level), 0) });
  Object.assign(inp, { type: 'number', min: 1, max, value: S.level, inputMode: 'numeric' }); inp.setAttribute('aria-label', t('pickLevel'));
  const show = () => { play.textContent = t('playLevel', { n: clampLevel(inp.value, max, S.level) }) };
  const step = d => { inp.value = clampLevel(+clampLevel(inp.value, max, S.level) + d, max, S.level); show() };
  const dn = btn('\u2212', () => step(-1)), up = btn('+', () => step(1));
  dn.setAttribute('aria-label', t('levelDown')); up.setAttribute('aria-label', t('levelUp'));
  inp.oninput = show; inp.onchange = () => { inp.value = clampLevel(inp.value, max, S.level); show() };
  inp.onkeydown = e => { if (e.key === 'Enter') play.click() };
  const row = el('div', null, 'pick'); row.append(dn, inp, up); show();
  body.append(row, play, el('p', t('bestLevel', { n: run.best })));
}
// a settings row: the whole row is the switch, name and short text left, the switch drawn right
function toggle(name, text, on, fn){
  const b = btn('', fn, 'set'), label = el('span'), knob = el('span', null, 'sw');
  b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(on)); knob.setAttribute('aria-hidden', 'true');
  label.append(el('span', name)); if (text) label.append(el('small', text));
  b.append(label, knob); return b;
}
function settingsPage(body){
  const group = (title, ...rows) => body.append(el('h3', title), ...rows);
  const vol = el('input'), volRow = el('label', t('volume')); Object.assign(vol, { type: 'range', min: 0, max: 100, step: 5, value: volume });
  vol.oninput = () => { volume = +vol.value; SND.setVolume(volume / 100); store.set('override-volume', String(volume)) };
  volRow.append(vol);
  group(t('setSound'), toggle(t('music'), '', music, () => {
    music = !music; store.set('override-music', music ? '1' : '0'); SND.setOn(music); if (music) playLevel(); else SND.stopSong(); renderMenu();
  }), volRow);
  const blind = store.get('override-palette') === 'colourblind';
  group(t('setLook'), toggle(t('colourblind'), t('colourblindText'), blind, () => { store.set('override-palette', blind ? 'standard' : 'colourblind'); readPal(); hud(); renderMenu() }));
  group(t('setDifficulty'), toggle(t('noHelp'), t('noHelpText'), !helpOn(), () => { store.set('override-no-help', helpOn() ? '1' : '0'); renderMenu() }));
  const marked = store.get('override-balance') === '1';
  group(t('setTesting'), toggle(t('balanceMarker'), t('balanceMarkerText'), marked, () => { store.set('override-balance', marked ? '0' : '1'); hud(); renderMenu() }),
    toggle(t('playLog'), t('playLogText'), plog.on, () => {
      const on = !plog.on;
      if (on && !plog.id) plog.id = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
      setOn(plog, on); if (on) logStart(true); savePlays(); renderMenu();
    }));
  if (plog.on) body.append(el('p', t('playLogCount', { n: plog.attempts.length })), btn(t('playLogDownload'), downloadLog));
  if (plog.attempts.length) body.append(btn(t('playLogClear'), () => confirmSheet(t('playLogClearAsk'), '', t('playLogClear'), () => { plog.attempts = plog.attempts.filter(x => plog.on && x === openAttempt()); savePlays(); renderMenu() }), 'btn bad'));
  const sel = el('select'); for (const [c, n] of Object.entries(LANGS)) { const o = el('option', n); o.value = c; o.selected = c === document.documentElement.lang; sel.append(o) }
  sel.setAttribute('aria-label', t('language'));
  sel.onchange = async () => { store.set('override-lang', sel.value); await setLang(sel.value); hud(); renderMenu() };
  group(t('language'), sel);
  group(t('setReset'), btn(t('startOver'), () => confirmSheet(t('startOverTitle'), t('startOverText', { n: run.best }), t('deleteAll'), () => { for (const k of ['override-v1', 'override-run', 'override-best', 'override-deck', 'override-seen', 'override-tutorial']) try { localStorage.removeItem(k) } catch {} location.reload() }), 'btn bad'));
}
// How to play's pictures of board things, 32 px, drawn by the board's own functions (paint sets cs to the size and
// puts it back, so a picture may pick another cell size)
const PIC = 32;
// a lit piece of the board, w x h cells with `cells` as its map, centred in the picture
function piece(cells, w, h, size){
  cs = size; const x = (PIC - w * cs) / 2, y = (PIC - h * cs) / 2;
  g.translate(x, y); drawPanel(g, cells, w, h, w);
  for (let i = 0; i < w * h; i++) if (!cells[i]) drawCell(i % w * cs, Math.floor(i / w) * cs);
}
const BOARD_PICS = {
  crack: () => drawEnc(PIC / 2, PIC / 2, 2, PIC),
  firewall: () => drawFw(PIC / 2, PIC * .56, PIC * .86),   // lower and smaller: the flames stand above the frame
  drop: () => drawDrop(0, PIC / 2, PIC / 2, PIC * 1.15),
  teleport: () => { cs = PIC * 2; drawPortal(PIC / 2, PIC * .72, 0, false) },
  hole: () => piece([0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0], 4, 4, 7.5),
  wall: () => drawBlock(PIC / 2, PIC / 2),
  spawn: () => { piece([0], 1, 1, 26); spawnMark(cs / 2, cs * .04, false) },
};
function helpPage(body){
  const group = title => body.append(el('h3', title)), say = text => body.append(el('p', text));
  const entry = (pic, name, text) => {
    const row = el('div', null, 'it'), words = el('p'); pic.setAttribute('aria-hidden', 'true');
    words.append(el('b', name), text); row.append(pic, words); body.append(row);
  };
  group(t('howBasicsTitle')); say(t('howBasics'));
  body.append(btn(t('tutReplay'), () => { closeMenu(); tutorial(enter) }));
  group(t('howSpecials'));
  for (const [id, text] of [['worm', t('howWorm')], ['bomb', t('howBomb')], ['rocket', t('howRocket')], ['zero', t('howZero')]]) entry(itemIcon(id, PIC), itemName(id), text);
  say(t('howSwap'));
  group(t('howBoard'));
  for (const id in BOARD_PICS) entry(paint(PIC, BOARD_PICS[id]), t(`card_${id}`), t(`card_${id}_text`));
  group(t('howTools'));
  for (const id of TOOLS) entry(itemIcon(id, PIC), itemName(id), itemText(id));
  group(t('howLoseTitle')); say(t('howLose'));
  const a = el('a', t('github')); a.href = 'https://github.com/thomaslazar/override'; a.target = '_blank'; a.rel = 'noopener';
  group(t('howAbout')); say(t('howPrivacy'));
  body.append(btn(t('share'), share), a, el('p', t('licence')), el('p', t('font')));
}
const PAGES = {
  home: [() => t('paused'), homePage], level: [() => t('pickLevel'), levelPage], music: [() => t('music'), musicPage],
  settings: [() => t('settings'), settingsPage], help: [() => t('howTitle'), helpPage],
};
// Redrawing the page on screen (a switch, a button on it) keeps the scroll position and the focus.
function renderMenu(){
  const m = $('#menu'), same = drawn === page, keys = () => [...m.querySelectorAll('button,input,select,a')];
  const top = same ? m.firstChild.scrollTop : 0, at = same ? keys().indexOf(document.activeElement) : -1;
  const body = el('div', null, 'scroll'), foot = el('div', null, 'foot'), [title, fill] = PAGES[page];
  m.replaceChildren(body, foot); drawn = page;
  if (!same) opened = performance.now();   // another page under the finger (see guard); a redraw is not one
  body.append(el('h2', title())); fill(body);
  foot.append(page === 'home' ? btn(t('keepPlaying'), closeMenu, 'btn main') : btn(t('back'), () => go('home')));
  body.scrollTop = top; keys()[at]?.focus({ preventScroll: true });
}
$('#menuBtn').onclick = () => { if (busy || !S || tut) return; page = 'home'; drawn = null; $('#menu').hidden = false; renderMenu() };
async function downloadLog(){
  const ua = navigator.userAgent, first = l => l.find(n => ua.includes(n)), device = [first(['Android', 'iPhone', 'iPad', 'Windows', 'Mac OS', 'Linux']), first(['Firefox', 'Edg', 'Chrome', 'Safari'])].filter(Boolean).join(' ');
  const f = fileOf(plog, device, new Date()), file = new File([f.text], f.name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }) } catch {} return }
  const a = el('a'); a.href = URL.createObjectURL(file); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function share(){
  const url = location.origin + location.pathname;
  if (navigator.share) { try { await navigator.share({ title: 'Override', text: t('shareText'), url }) } catch {} return }
  try { await navigator.clipboard.writeText(url); toast(t('linkCopied')) }
  catch { showSheet(t('share'), url, [[t('cancel'), () => {}, 'main']], { dismiss: true }) }
}

/* ---------- tutorial ---------- */
// Steps a, c, d take one guided swap; b and free take TUT_FREE moves on the board left behind; e is a small level.
// Nothing is saved, logged or paid. Done or Skip marks it done and calls back().
function tutorial(back){
  closeSheets(); cards = []; tut = { step: 'a', count: 0, back }; tutLoad('a');
}
async function tutLoad(step){
  busy = true;
  if (!RM && S) { cv.classList.add('fade'); await sleep(200) }
  Object.assign(tut, { step, count: 0 }); S = tutorialBoard(step);
  busy = false; grace = performance.now() + 400; sel = -1; armed = null;
  unlockScene(false); sync(); fit(); hud(); coach(); cv.classList.remove('fade');
}
function tutMoved(){
  const { step } = tut, free = step === 'b' || step === 'free';
  if (free && ++tut.count < TUT_FREE) return;
  if (step === 'a' || step === 'c') { tut.step = step === 'a' ? 'b' : 'free'; tut.count = 0; hud(); coach() }
  else if (step === 'b') tutLoad('c');
  else if (step === 'free') tutLoad('d');
  else if (step === 'd') tutLoad('e');
  else if (won(S)) { unlockScene(true); coach() }
  else if (lost(S)) tutLoad('e');
}
function tutEnd(){
  if (busy) return;   // not mid-move: the move's end would run on the game it hands back to
  store.set('override-tutorial', '1');
  unlockScene(false);
  const { back } = tut; tut = null; coach(); cv.classList.remove('fade'); back();
}
const TUT_TEXT = { a: () => t('tutA'), b: () => t('tutB'), c: () => t('tutC'), free: () => t('tutFree'), d: () => t('tutD'), e: () => t('tutE') };
const TUT_PATS = [['worm', o => t('tutPat4', o)], ['bomb', o => t('tutPatL', o)], ['rocket', o => t('tutPatSq', o)], ['zero', o => t('tutPat5', o)]];
// the step's line above the board (it takes its own room, so it never covers the tiles), Skip or, at the end, Jack in
function coach(){
  const c = $('#coach'); c.hidden = !tut && !cards.length;
  if (!tut && cards.length) {   // a first-time card: marked seen as shown (a reload never repeats it); the board waits for Got it
    const id = cards[0]; seen = markSeen(seen, [id]); saveSeen();
    const p = el('p'); p.append(el('b', t(`card_${id}`)), ' ' + t(`card_${id}_text`));
    return c.replaceChildren(p, btn(t('gotIt'), () => { cards.shift(); idle(); coach() }, 'btn main'));
  }
  if (!tut) return c.replaceChildren();
  const done = tut.step === 'e' && won(S);
  c.replaceChildren(el('p', done ? t('tutDone') : TUT_TEXT[tut.step]()));
  if (tut.step === 'c') {
    const list = el('div', null, 'pats');
    for (const [id, line] of TUT_PATS) { const r = el('div', null, id === 'worm' ? 'on' : null); r.append(itemIcon(id, 20), el('span', line({ item: itemName(id) }))); list.append(r) }
    c.append(list);
  }
  c.append(done ? btn(t('tutGo'), tutEnd, 'btn main') : btn(t('tutSkip'), tutEnd));
}

/* ---------- input ---------- */
let press = null;
// the two hinted tiles nudge toward each other: a 0.6 s wriggle every 1.8 s
function wiggle(ts){
  const [a, b] = hint, ph = ((ts - idleAt - (tut && TUT_SWAP[tut.step] ? 0 : HINT_MS)) % 1800) / 600, m = new Map();
  if (RM || ph >= 1 || !S.grid[a] || !S.grid[b]) return m;
  const amp = .1 * Math.sin(ph * Math.PI * 4) * Math.sin(ph * Math.PI), dx = (b % S.n - a % S.n) * amp, dy = (Math.floor(b / S.n) - Math.floor(a / S.n)) * amp;
  m.set(S.grid[a].id, [dx, dy]); m.set(S.grid[b].id, [-dx, -dy]);
  return m;
}
const blocked = () => busy || cards.length > 0 || performance.now() < grace || !S || $('#sheet').classList.contains('on') || !$('#menu').hidden;
const cellAt = e => { const b = cv.getBoundingClientRect(), r = Math.floor((e.clientY - b.top - M) / cs), c = Math.floor((e.clientX - b.left - M) / cs); return r >= 0 && c >= 0 && r < S.h && c < S.w && !dead(S, r * S.n + c) ? r * S.n + c : -1 };
const adjacent = (a, b) => Math.abs(Math.floor(a / S.n) - Math.floor(b / S.n)) + Math.abs(a % S.n - b % S.n) === 1;
cv.onpointerdown = e => { idle(); if (blocked()) return; const p = cellAt(e); if (p < 0) return; press = { p, x: e.clientX, y: e.clientY, id: e.pointerId }; cv.setPointerCapture(e.pointerId) };
cv.onpointermove = e => {
  if (press && e.pointerId === press.id && armed === 'cut') { press.p = cellAt(e); return }   // the highlight follows the finger; -1 off the board
  if (!press || e.pointerId !== press.id || armed === 'hammer') return;
  const dx = e.clientX - press.x, dy = e.clientY - press.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < cs * .35) return;
  const r = Math.floor(press.p / S.n) + (Math.abs(dx) > Math.abs(dy) ? 0 : Math.sign(dy)), c = press.p % S.n + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0);
  const a = press.p; press = null; sel = -1;
  if (r >= 0 && c >= 0 && r < S.h && c < S.w && !dead(S, r * S.n + c)) play(a, r * S.n + c, armed);
};
cv.onpointerup = () => {
  if (!press) return; const p = press.p; press = null;
  if (p < 0) return;   // a cut released off the board is cancelled
  const x = S.grid[p];
  if (armed === 'hammer') { sel = -1; play(p, undefined, 'hammer') }
  else if (armed === 'cut') { sel = -1; play(p, cutDir, 'cut') }
  else if (sel >= 0 && adjacent(sel, p)) { const s = sel; sel = -1; play(s, p, armed) }
  else if (armed) sel = sel === p ? -1 : p;
  else if (sel === p && x?.s && x.s !== 'z' && !x.lock) { sel = -1; play(p, p) }   // a second tap fires a worm or bomb
  else sel = sel === p ? -1 : p;
};
cv.onpointercancel = () => press = null;
// Tool bar: tap arms a tool (tap again disarms); armed, board input goes to it. Cut cycles off, row, column.
const TOOLS = ['hammer', 'swap', 'cut'];
let armed = null, cutDir = null;
const toolBtns = TOOLS.map(id => {
  const b = document.createElement('button'); b.className = 'tool'; b.append(itemIcon(id, 18), el('span'));
  b.onclick = () => {
    if (blocked()) return; idle(); sel = -1;
    if (id === 'cut') { cutDir = armed !== 'cut' ? 'h' : cutDir === 'h' ? 'v' : null; armed = cutDir && 'cut' }
    else { cutDir = null; armed = armed === id ? null : id }
    toolBar();
    if (armed) toast(armed === 'hammer' ? t('toolHammer') : armed === 'swap' ? t('toolSwap') : cutDir === 'h' ? t('toolCutH') : t('toolCutV'));
  };
  return b;
});
$('#tools').append(...toolBtns);
function toolBar(){
  const off = busy || S.moves <= 0 || won(S) || lost(S);
  toolBtns.forEach((b, k) => { const id = TOOLS[k], n = deck.items[id];
    b.disabled = off || n <= 0; b.lastChild.textContent = n;
    b.firstChild.style.transform = id === 'cut' && armed === 'cut' && cutDir === 'v' ? 'rotate(90deg)' : '';
    b.classList.toggle('on', armed === id); b.setAttribute('aria-pressed', armed === id);
    b.setAttribute('aria-label', t('toolUse', { item: itemName(id), n }) + (id === 'cut' && armed === 'cut' ? '. ' + (cutDir === 'h' ? t('toolCutH') : t('toolCutV')) : '')) });
}

/* ---------- boot ---------- */
readPal(); fit();
document.fonts.ready.then(() => { if (S) hud() });
// the saved game: its board, or its level start screen
function enter(){
  const f = load();
  if (f.S) { S = f.S; S.w ??= S.n; S.h ??= S.n; if (won(S) && S.spare === undefined) { finale(S); save() } logStart(false); start() } else brief(f.level, f.fails, f.pick);
}
// a first start (no run, tutorial not done) gets the tutorial; a local ?level=N skips it
if (!store.get('override-tutorial') && !store.get('override-run') && !(DEV && new URLSearchParams(location.search).has('level'))) tutorial(() => brief(1, 0));
else enter();
requestAnimationFrame(frame);
new ResizeObserver(() => S && fit()).observe($('#wrap'));   // the HUD's height changes too, not only the window
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('gesturechange', e => e.preventDefault());
// a second tap on a special fires it: keep mobile browsers from reading the two taps as a double-tap zoom
// (pointer events still fire; only the touch default, the zoom and the synthetic click, is dropped)
cv.addEventListener('touchend', e => e.preventDefault(), { passive: false });
document.addEventListener('dblclick', e => e.preventDefault());
if ('serviceWorker' in navigator) {
  if (DEV) navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).then(() => caches.keys()).then(ks => ks.filter(k => k.startsWith('override-')).forEach(k => caches.delete(k)));
  else navigator.serviceWorker.register('sw.js');
}
