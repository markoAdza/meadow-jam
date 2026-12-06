/**
 * Builds level N. Same N → same level, on any device.
 *
 * 1. Scatter rocks and parents (with carts) over the meadow.
 * 2. Peel: repeatedly take out everyone who has a clear way out. Anyone stuck in a loop is dropped,
 *    so the meadow can always be emptied. A random peel order becomes the plan.
 * 3. Face each parent toward its clear side at its turn in the plan; on some levels a few face the
 *    blocked side so they must be turned around.
 * 4. Write the baby line by playing the plan forward with at most `window` families waiting at once.
 *    Following the plan never needs more than `window` spots, so every level can be won.
 * 5. Replay the plan through the real rules as a final check, and count its taps.
 */
import { Game, type LevelDef } from './game';
import { Occupancy, dirsOf, opposite, type Cell, type Dir, type ParentDef } from './grid';
import { SPOTS, mechanicsIntroducedAt, paramsFor, type LevelParams, type Mechanic } from './level';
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
  let best: Draft | null = null;
  for (let attempt = 0; attempt < 80; attempt++) {
    const d = tryBuild(params, rng, speciesSet);
    if (!d) continue;
    if (d.ok) {
      best = d;
      break;
    }
    if (!best || d.score > best.score) best = d;
  }
  if (!best) throw new Error(`Could not build level ${level}`);
  if (cache.size > 64) cache.clear();
  cache.set(level, best.def);
  return best.def;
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

  // Peel by rounds to measure depth, dropping anyone caught in a deadlock.
  const live = new Set(raws.map((r) => r.id));
  const work = cloneOcc(occ);
  let depth = 0;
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
    depth++;
  }
  const maxDepth = depth - 1;
  // Re-index the survivors.
  raws = raws.filter((r) => r.len > 0).map((r, i) => ({ ...r, id: i }));
  const n = raws.length;
  const layout = new Occupancy(p.w, p.h);
  for (const r of rocks) layout.set(r.x, r.y, -2);
  for (const r of raws) layout.place(r, r.id);

  // Random peel order = the plan. Record the clear sides at each parent's turn.
  const order: number[] = [];
  const clearAtTurn: Dir[][] = [];
  const left = new Set(raws.map((r) => r.id));
  const peel = cloneOcc(layout);
  while (left.size > 0) {
    const avail = [...left].filter((id) => dirsOf(raws[id].axis).some((d) => peel.pathClear(raws[id], d)));
    if (avail.length === 0) return null; // can't happen after the deadlock pass
    const id = rng.pick(avail);
    clearAtTurn[id] = dirsOf(raws[id].axis).filter((d) => peel.pathClear(raws[id], d));
    order.push(id);
    left.delete(id);
    peel.place(raws[id], -1);
  }

  // Facings.
  for (const r of raws) r.dir = rng.pick(clearAtTurn[r.id]);
  const turnable = raws.filter((r) => clearAtTurn[r.id].length === 1);
  const turned = rng.shuffle([...turnable]).slice(0, p.turns);
  for (const r of turned) r.dir = opposite(clearAtTurn[r.id][0]);

  // Families: every chosen species at least once, the newest one at least twice.
  const species: number[] = [];
  for (let i = 0; i < n; i++) species.push(i < speciesSet.length ? speciesSet[i] : rng.pick(speciesSet));
  if (speciesIntroducedAt(p.level).length && n > speciesSet.length) species[speciesSet.length] = speciesSet[0];
  rng.shuffle(species);

  const parents: ParentDef[] = raws.map((r) => ({
    id: r.id,
    species: species[r.id],
    x: r.x,
    y: r.y,
    axis: r.axis,
    len: r.len,
    dir: r.dir!,
  }));

  // Baby line from the plan.
  const window = Math.max(1, Math.min(SPOTS - 1, p.window));
  const queue: number[] = [];
  const departuresBefore: number[] = [];
  {
    type Open = { pid: number; sp: number; cap: number; load: number; seq: number };
    let open: Open[] = [];
    let next = 0;
    let seq = 0;
    let departures = 0;
    while (next < n || open.length > 0) {
      while (open.length < window && next < n) {
        const pid = order[next++];
        departuresBefore[pid] = departures;
        open.push({ pid, sp: parents[pid].species, cap: parents[pid].len, load: 0, seq: seq++ });
      }
      // Easy levels serve the oldest family more often, so the line reads in order.
      const pickFrom = open[rng.next() < 0.45 ? 0 : rng.int(open.length)];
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
  const iced = rest.slice(0, p.ice);
  for (const id of iced) parents[id].ice = true;
  const hidden = rest.slice(p.ice, p.ice + p.hidden);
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
    spots: SPOTS,
    hard: p.hard,
    breather: p.breather,
    tapLimit: null,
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
  def.tapLimit = p.hard ? par + p.slack : null;

  const present: Record<Mechanic, boolean> = {
    tap: true,
    blocked: maxDepth >= 1,
    match: true,
    turn: turned.length > 0,
    rocks: rocks.length > 0,
    hard: p.hard,
    hidden: hidden.length > 0,
    sleepy: sleepers.length > 0,
    bushes: bush.length > 0,
    ice: iced.length > 0,
  };
  def.intro = mechanicsIntroducedAt(p.level).filter((m) => present[m]);

  const wantIntro = mechanicsIntroducedAt(p.level).every((m) => present[m]);
  const depthOk = maxDepth >= p.minDepth && maxDepth <= p.maxDepth;
  const countOk = n >= Math.max(3, p.parents - 1);
  const turnsOk = turned.length >= Math.min(p.turns, 1);
  const score =
    (depthOk ? 4 : -Math.abs(maxDepth - p.maxDepth)) + (wantIntro ? 4 : 0) + (turnsOk ? 2 : 0) - Math.abs(n - p.parents) * 0.6;
  return { def, score, ok: depthOk && countOk && turnsOk && wantIntro };
}

function cloneOcc(o: Occupancy): Occupancy {
  const c = new Occupancy(o.w, o.h);
  c.cells.set(o.cells);
  return c;
}

/**
 * Plays the plan with the real rules: crack ice, turn if facing the wrong way, then leave.
 * Returns the taps used, or null if the plan doesn't win.
 */
export function replayPlan(def: LevelDef, onStep?: (game: Game, pid: number) => void): number | null {
  const g = new Game({ ...def, tapLimit: null });
  for (const pid of def.plan) {
    if (g.s.status !== 'play') return null;
    if (g.asleep(pid)) return null;
    onStep?.(g, pid);
    if (g.s.iced[pid]) g.tap(pid);
    if (!g.canLeave(pid)) g.tap(pid);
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
