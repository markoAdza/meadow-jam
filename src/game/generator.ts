/**
 * Builds level N. Same N → same level, on any device.
 *
 * 1. Scatter rocks and parents (with carts) over the meadow.
 * 2. Peel: repeatedly take out everyone who has a clear way out. Anyone stuck in a loop is dropped,
 *    so the meadow can always be emptied. The peel order becomes the plan. Parents that are free
 *    at the start are mostly saved for later in the plan, so they become decoys.
 * 3. Face each parent toward a side that is clear at its turn in the plan. When both sides work,
 *    later levels prefer the side that is blocked at the start, so she has to dig.
 *    Parents never turn around, so this facing is for good.
 * 4. Write the baby line by playing the plan forward with at most `window` families waiting at once.
 *    Following the plan never needs more than `window` spots, so every level can be won.
 *    `window` may equal the spot count (very hard levels): the last spot always frees up in the
 *    same tap that fills it, because the line only ever asks for families already out.
 * 5. Freeze only parents with a neighbor that leaves earlier in the plan (that neighbor thaws them).
 * 6. Replay the plan through the real rules as a final check, and count its taps.
 * 7. Build several such drafts and keep the one a stand-in player (difficulty.ts) fails closest to
 *    as often as the level's target. Before level 100 that's the naive player; from 100 it's the
 *    careful one, since the naive player loses nearly everything there. Very hard levels (every 10th)
 *    look through more drafts for one the careful player never wins.
 */
import { carefulPlay, countDecoys, fixedPeel, naivePlay } from './difficulty';
import { Game, parentNeighbors, type LevelDef } from './game';
import { Occupancy, dirsOf, type Cell, type Dir, type ParentDef } from './grid';
import { mechanicsIntroducedAt, paramsFor, type LevelParams, type Mechanic } from './level';
import { Rng, hashString } from './rng';
import { speciesIntroducedAt, unlockedSpecies } from './species';

interface Draft {
  def: LevelDef;
  score: number;
  ok: boolean;
}

const cache = new Map<number, LevelDef>();

export function generateLevel(level: number): LevelDef {
  const hit = cache.get(level);
  if (hit) return hit;
  const params = paramsFor(level);
  const rng = new Rng(hashString(`meadow-jam:${params.level}`));
  const speciesSet = pickSpecies(params, rng);
  const careful = params.targetCareful > 0;
  const target = careful ? params.targetCareful : params.targetFail;
  // Among valid drafts, keep the one whose stand-in player's fail rate is closest to this level's target.
  let pick: { def: LevelDef; miss: number } | null = null;
  let fallback: Draft | null = null;
  let valid = 0;
  // Very hard levels look harder for a draft the careful player never wins.
  const drafts = careful ? (params.veryHard ? VERY_HARD_DRAFTS : CAREFUL_DRAFTS) : 10;
  const runs = params.veryHard ? VERY_HARD_RUNS : CAREFUL_RUNS;
  for (let attempt = 0; attempt < (params.veryHard ? 240 : 100); attempt++) {
    const d = tryBuild(params, rng, speciesSet);
    if (!d) continue;
    if (!d.ok) {
      if (!fallback || d.score > fallback.score) fallback = d;
      continue;
    }
    valid++;
    const miss: number =
      target <= 0 ? 0 : careful ? carefulMiss(d.def, target, pick?.miss ?? Infinity, runs) : Math.abs(naiveFailRate(d.def) - target);
    if (!pick || miss < pick.miss) pick = { def: d.def, miss };
    if (pick.miss < (params.veryHard ? 0.5 / runs : 0.09) || valid >= drafts) break;
  }
  const def = pick?.def ?? fallback?.def;
  if (!def) throw new Error(`Could not build level ${level}`);
  if (cache.size > 320) cache.clear();
  cache.set(level, def);
  return def;
}

/** Share of a few seeded naive playthroughs that lose. Deterministic per level. */
export function naiveFailRate(def: LevelDef, runs = NAIVE_RUNS): number {
  let fails = 0;
  for (let k = 0; k < runs; k++) if (!naivePlay(def, def.level * 7919 + k * 104729)) fails++;
  return fails / runs;
}

const NAIVE_RUNS = 10;

/** Share of a few seeded careful playthroughs that lose. Deterministic per level. */
export function carefulFailRate(def: LevelDef, runs = CAREFUL_RUNS): number {
  let fails = 0;
  for (let k = 0; k < runs; k++) if (!carefulPlay(def, carefulSeed(def, k))) fails++;
  return fails / runs;
}

const CAREFUL_RUNS = 8;
const CAREFUL_DRAFTS = 16;
const VERY_HARD_RUNS = 16;
const VERY_HARD_DRAFTS = 60;
const carefulSeed = (def: LevelDef, k: number) => def.level * 6151 + k * 92821;

/**
 * |careful fail rate − target|, the same as `carefulFailRate` would give. It stops early with
 * Infinity once the remaining runs can't bring the miss under `beat`, so losing drafts cost less.
 */
function carefulMiss(def: LevelDef, target: number, beat: number, runs = CAREFUL_RUNS): number {
  let fails = 0;
  for (let k = 0; k < runs; k++) {
    if (!carefulPlay(def, carefulSeed(def, k))) fails++;
    const left = runs - k - 1;
    const best = Math.max(0, target - (fails + left) / runs, fails / runs - target);
    if (best >= beat) return Infinity;
  }
  return Math.abs(fails / runs - target);
}

function pickSpecies(p: LevelParams, rng: Rng): number[] {
  const fresh = speciesIntroducedAt(p.level);
  const others = rng.shuffle(unlockedSpecies(p.level).filter((s) => !fresh.includes(s)));
  return [...fresh, ...others].slice(0, Math.max(fresh.length, Math.min(p.species, fresh.length + others.length)));
}

function tryBuild(p: LevelParams, rng: Rng, speciesSet: number[]): Draft | null {
  const occ = new Occupancy(p.w, p.h);

  // Rocks stay off the outer ring of the first rock levels so they read as "in the way", not decor.
  const rocks: Cell[] = [];
  for (let tries = 0; rocks.length < p.rocks && tries < 200; tries++) {
    const x = rng.int(p.w);
    const y = rng.int(p.h);
    if (occ.get(x, y) !== -1) continue;
    occ.set(x, y, -2);
    rocks.push({ x, y });
  }

  // Scatter parents.
  type Raw = Omit<ParentDef, 'species' | 'dir'> & { dir?: Dir };
  let raws: Raw[] = [];
  const sizeTable = [2, 3, 4];
  const tryPlace = (len: number, axis: 'h' | 'v', x: number, y: number): boolean => {
    const cand = { id: raws.length, x, y, axis, len } as Raw;
    if (!occ.fits(cand)) return false;
    occ.place(cand, cand.id);
    raws.push(cand);
    return true;
  };
  for (let tries = 0; raws.length < p.parents && tries < 900; tries++) {
    const len = rng.weighted(sizeTable, (s) => p.sizes[s - 2]);
    const axis = rng.next() < 0.5 ? 'h' : 'v';
    tryPlace(len, axis, rng.int(axis === 'h' ? p.w - len + 1 : p.w), rng.int(axis === 'v' ? p.h - len + 1 : p.h));
  }
  // Fill leftover gaps with short carts so the meadow feels packed.
  if (raws.length < p.parents) {
    const cells = rng.shuffle(Array.from({ length: p.w * p.h }, (_, i) => i));
    for (const c of cells) {
      if (raws.length >= p.parents) break;
      const x = c % p.w;
      const y = Math.floor(c / p.w);
      const first = rng.next() < 0.5 ? 'h' : 'v';
      for (const len of [3, 2]) {
        if (tryPlace(len, first, x, y) || tryPlace(len, first === 'h' ? 'v' : 'h', x, y)) break;
      }
    }
  }
  if (raws.length < 3) return null;

  // Peel by rounds (either way out counts), dropping anyone caught in a deadlock.
  const live = new Set(raws.map((r) => r.id));
  const work = cloneOcc(occ);
  while (live.size > 0) {
    const round = [...live].filter((id) => dirsOf(raws[id].axis).some((d) => work.pathClear(raws[id], d)));
    if (round.length === 0) {
      const drop = rng.pick([...live]);
      live.delete(drop);
      work.place(raws[drop], -1);
      occ.place(raws[drop], -1);
      raws[drop] = { ...raws[drop], len: 0 };
      continue;
    }
    for (const id of round) {
      live.delete(id);
      work.place(raws[id], -1);
    }
  }
  // Re-index the survivors.
  raws = raws.filter((r) => r.len > 0).map((r, i) => ({ ...r, id: i }));
  const n = raws.length;
  const layout = new Occupancy(p.w, p.h);
  for (const r of rocks) layout.set(r.x, r.y, -2);
  for (const r of raws) layout.place(r, r.id);

  // Which sides are clear before anyone moves.
  const clearAtStart: Dir[][] = raws.map((r) => dirsOf(r.axis).filter((d) => layout.pathClear(r, d)));
  const freeAtStart = new Set(raws.filter((r) => clearAtStart[r.id].length > 0).map((r) => r.id));

  // Peel order = the plan. Parents free at the start mostly wait, so they come late in the line.
  const order: number[] = [];
  const clearAtTurn: Dir[][] = [];
  const left = new Set(raws.map((r) => r.id));
  const peel = cloneOcc(layout);
  const holdBack = p.decoys > 0 ? 0.12 : 1;
  while (left.size > 0) {
    const avail = [...left].filter((id) => dirsOf(raws[id].axis).some((d) => peel.pathClear(raws[id], d)));
    if (avail.length === 0) return null; // can't happen after the deadlock pass
    const id = rng.weighted(avail, (x) => (order.length >= 2 && freeAtStart.has(x) ? holdBack : 1));
    clearAtTurn[id] = dirsOf(raws[id].axis).filter((d) => peel.pathClear(raws[id], d));
    order.push(id);
    left.delete(id);
    peel.place(raws[id], -1);
  }

  // Facings, for good. Both sides open at its turn → maybe face the one that's blocked right now.
  for (const r of raws) {
    const opts = clearAtTurn[r.id];
    const blockedNow = opts.filter((d) => !clearAtStart[r.id].includes(d));
    r.dir = opts.length === 2 && blockedNow.length === 1 && rng.next() < p.dig ? blockedNow[0] : rng.pick(opts);
  }
  const placed = raws.map((r) => ({ ...r, dir: r.dir! }));
  const fixed = fixedPeel(p.w, p.h, rocks, placed);
  if (fixed.depth < 0) return null; // can't happen: the plan empties the meadow

  // Families: every chosen species at least once, the newest one at least twice.
  const species: number[] = [];
  for (let i = 0; i < n; i++) species.push(i < speciesSet.length ? speciesSet[i] : rng.pick(speciesSet));
  if (speciesIntroducedAt(p.level).length && n > speciesSet.length) species[speciesSet.length] = speciesSet[0];
  rng.shuffle(species);

  const window = Math.max(1, Math.min(p.spots, p.window));
  // Decoys only trick her if their family isn't needed early by someone else: swap families so it isn't.
  if (p.decoys > 0) {
    const planIdx: number[] = [];
    order.forEach((id, i) => (planIdx[id] = i));
    const late = (id: number) => planIdx[id] > window;
    const early = new Set(order.slice(0, window + 1).map((id) => species[id]));
    for (const c of order.filter((id) => fixed.free.has(id) && late(id))) {
      if (!early.has(species[c])) continue;
      const swap = order.find((x) => late(x) && !fixed.free.has(x) && !early.has(species[x]));
      if (swap === undefined) break;
      [species[c], species[swap]] = [species[swap], species[c]];
    }
  }

  const parents: ParentDef[] = placed.map((r) => ({
    id: r.id,
    species: species[r.id],
    x: r.x,
    y: r.y,
    axis: r.axis,
    len: r.len,
    dir: r.dir,
  }));

  // Baby line from the plan.
  const queue: number[] = [];
  const departuresBefore: number[] = [];
  {
    type Open = { pid: number; sp: number; cap: number; load: number; seq: number };
    let open: Open[] = [];
    let next = 0;
    let seq = 0;
    let departures = 0;
    // Early levels serve the oldest family more often, so the line reads in order.
    const oldest = p.level < 20 ? 0.45 : 0.32;
    while (next < n || open.length > 0) {
      while (open.length < window && next < n) {
        const pid = order[next++];
        departuresBefore[pid] = departures;
        open.push({ pid, sp: parents[pid].species, cap: parents[pid].len, load: 0, seq: seq++ });
      }
      const pickFrom = open[rng.next() < oldest ? 0 : rng.int(open.length)];
      const sp = pickFrom.sp;
      const target = open.filter((o) => o.sp === sp && o.load < o.cap).sort((a, b) => a.seq - b.seq)[0];
      target.load++;
      queue.push(sp);
      if (target.load >= target.cap) {
        open = open.filter((o) => o !== target);
        departures++;
      }
    }
  }

  // Special parents.
  const pool = rng.shuffle(parents.map((x) => x.id));
  const sleepers = pool.filter((id) => departuresBefore[id] >= 1).slice(0, p.sleepy);
  for (const id of sleepers) parents[id].sleep = 1 + rng.int(Math.min(departuresBefore[id], 4));
  const rest = pool.filter((id) => !sleepers.includes(id));
  // Frozen parents need a neighbor that walks out before their turn in the plan: that cracks the ice.
  const planAt: number[] = [];
  order.forEach((id, i) => (planAt[id] = i));
  const near = p.ice > 0 ? parentNeighbors(parents) : [];
  const iced = rest.filter((id) => near[id]?.some((nb) => planAt[nb] < planAt[id])).slice(0, p.ice);
  for (const id of iced) parents[id].ice = true;
  const hidden = rest.filter((id) => !iced.includes(id)).slice(0, p.hidden);
  for (const id of hidden) parents[id].hidden = true;

  const bush: number[] = [];
  if (p.bushes > 0) for (let q = 3; q < queue.length; q++) if (rng.next() < p.bushes) bush.push(q);

  const def: LevelDef = {
    level: p.level,
    w: p.w,
    h: p.h,
    rocks,
    parents,
    queue,
    bush,
    spots: p.spots,
    hard: p.hard,
    veryHard: p.veryHard,
    breather: p.breather,
    par: 0,
    plan: order,
    species: speciesSet,
    intro: [],
    newSpecies: speciesIntroducedAt(p.level),
  };

  // Final check through the real rules.
  const par = replayPlan(def);
  if (par === null) return null;
  def.par = par;

  const decoys = countDecoys(fixed.free, parents, queue);
  // A parent facing a wall while its back is clear: the facing lesson.
  const facesWall = parents.some((x) => !fixed.free.has(x.id) && clearAtStart[x.id].length > 0);
  const present: Record<Mechanic, boolean> = {
    tap: true,
    blocked: fixed.depth >= 1,
    match: true,
    facing: facesWall,
    rocks: rocks.length > 0,
    hard: p.hard,
    hidden: hidden.length > 0,
    sleepy: sleepers.length > 0,
    bushes: bush.length > 0,
    ice: iced.length > 0,
  };
  def.intro = mechanicsIntroducedAt(p.level).filter((m) => present[m]);

  const wantIntro = mechanicsIntroducedAt(p.level).every((m) => present[m]);
  const depthOk = fixed.depth >= p.minDepth && fixed.depth <= p.maxDepth;
  const depthMiss = fixed.depth < p.minDepth ? p.minDepth - fixed.depth : Math.max(0, fixed.depth - p.maxDepth);
  const countOk = n >= Math.max(3, p.parents - 1);
  const decoysOk = decoys >= p.decoys;
  const score =
    (depthOk ? 4 : -depthMiss) + (wantIntro ? 4 : 0) + (decoysOk ? 2 : -(p.decoys - decoys)) - Math.abs(n - p.parents) * 0.6;
  return { def, score, ok: depthOk && countOk && decoysOk && wantIntro };
}

function cloneOcc(o: Occupancy): Occupancy {
  const c = new Occupancy(o.w, o.h);
  c.cells.set(o.cells);
  return c;
}

/**
 * Plays the plan with the real rules. Returns the taps used, or null if the plan doesn't win.
 */
export function replayPlan(def: LevelDef, onStep?: (game: Game, pid: number) => void): number | null {
  const g = new Game(def);
  for (const pid of def.plan) {
    if (g.s.status !== 'play') return null;
    if (g.asleep(pid) || g.s.iced[pid]) return null;
    onStep?.(g, pid);
    if (!g.canLeave(pid)) return null;
    g.tap(pid);
  }
  return g.s.status === 'won' ? g.s.taps : null;
}

/** The plan's next parent still in the meadow (e2e autoplay). Only a guide once she has left the plan. */
export function nextPlanMove(game: Game): number | null {
  for (const pid of game.def.plan) if (game.s.inJam[pid]) return pid;
  return null;
}
