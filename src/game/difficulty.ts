/**
 * How hard a level really is, with parents that only walk the way they face.
 * `fixedPeel` is shared with the generator. `naivePlay` and `carefulPlay` are two stand-in players:
 * the generator picks levels they fail at the level's target rate, and the tests keep that honest.
 */
import { Game, type LevelDef } from './game';
import { Occupancy, type Cell, type ParentDef } from './grid';
import { Rng } from './rng';

type Placed = Pick<ParentDef, 'id' | 'x' | 'y' | 'axis' | 'len' | 'dir'>;

export interface Peel {
  /** Rounds of "everyone who can leave, leaves", minus one. 0 = all free at the start. -1 = can't be emptied. */
  depth: number;
  /** Parent ids whose way out is clear at the start. */
  free: Set<number>;
}

export function fixedPeel(w: number, h: number, rocks: readonly Cell[], parents: readonly Placed[]): Peel {
  const occ = new Occupancy(w, h);
  for (const r of rocks) occ.set(r.x, r.y, -2);
  for (const p of parents) occ.place(p, p.id);
  const left = new Set(parents.map((p) => p.id));
  const byId = new Map(parents.map((p) => [p.id, p]));
  const free = new Set(parents.filter((p) => occ.pathClear(p, p.dir)).map((p) => p.id));
  let rounds = 0;
  while (left.size > 0) {
    const round = [...left].filter((id) => occ.pathClear(byId.get(id)!, byId.get(id)!.dir));
    if (round.length === 0) return { depth: -1, free };
    for (const id of round) {
      left.delete(id);
      occ.place(byId.get(id)!, -1);
    }
    rounds++;
  }
  return { depth: rounds - 1, free };
}

/** First line position of each species' babies. */
export function firstNeed(queue: readonly number[]): Map<number, number> {
  const m = new Map<number, number>();
  queue.forEach((sp, i) => {
    if (!m.has(sp)) m.set(sp, i);
  });
  return m;
}

/** Babies at or past this line position are "late": a parent waiting for them hogs a spot for a while. */
export const DECOY_FROM = 8;

/** Parents free at the start whose family isn't needed until late in the line. */
export function countDecoys(free: Set<number>, parents: readonly Pick<ParentDef, 'id' | 'species'>[], queue: readonly number[]): number {
  const need = firstNeed(queue);
  return parents.filter((p) => free.has(p.id) && (need.get(p.species) ?? 0) >= DECOY_FROM).length;
}

export interface Structure {
  depth: number;
  freeAtStart: number;
  decoys: number;
}

export function structure(def: LevelDef): Structure {
  const peel = fixedPeel(def.w, def.h, def.rocks, def.parents);
  return { depth: peel.depth, freeAtStart: peel.free.size, decoys: countDecoys(peel.free, def.parents, def.queue) };
}

/**
 * A player who doesn't plan ahead: send out a free parent for the baby at the front,
 * else one needed soon, else any free parent. Returns true if that wins.
 */
export function naivePlay(def: LevelDef, seed: number): boolean {
  const g = new Game(def);
  const rng = new Rng(seed);
  for (let step = 0; step < 400 && g.s.status === 'play'; step++) {
    const occ = g.occupancy();
    const free = def.parents.filter((p) => g.s.inJam[p.id] && !g.asleep(p.id) && !g.s.iced[p.id] && g.canLeave(p.id, occ));
    if (free.length === 0) return false;
    const known = (pid: number) => g.revealed(pid, occ);
    const front = g.babyVisible(g.s.qi) ? g.s.queue[g.s.qi] : -1;
    const soon = new Set<number>();
    for (let q = g.s.qi; q < Math.min(g.s.queue.length, g.s.qi + 4); q++) if (g.babyVisible(q)) soon.add(g.s.queue[q]);
    const pick =
      free.find((p) => known(p.id) && p.species === front) ?? free.find((p) => known(p.id) && soon.has(p.species)) ?? rng.pick(free);
    g.tap(pick.id);
  }
  return g.s.status === 'won';
}

/** Parents she could send out right now: in the meadow, awake, thawed, way out clear. */
function movable(g: Game, occ = g.occupancy()) {
  return g.def.parents.filter((p) => g.s.inJam[p.id] && !g.asleep(p.id) && !g.s.iced[p.id] && g.canLeave(p.id, occ));
}

/** How much random weight the careful player gives each option: a person weighs close calls differently each game. */
const NOISE = 14;

/**
 * A player who thinks one move ahead, the way a careful person plays:
 *  - never makes a move that fills the last spot,
 *  - sends out the family the front baby needs, or one that goes home right away,
 *  - otherwise a family the visible line needs soon, and one that frees up parents the line wants,
 *  - and holds back parents whose babies aren't in sight yet (the decoys).
 * Mystery parents and babies in bushes are unknown to it, like they are to her.
 * Returns true if that wins.
 */
export function carefulPlay(def: LevelDef, seed: number): boolean {
  const g = new Game(def);
  const rng = new Rng(seed);
  for (let step = 0; step < 400 && g.s.status === 'play'; step++) {
    const occ = g.occupancy();
    const free = movable(g, occ);
    if (free.length === 0) return false;
    // What she can see of the line: species → how soon it's needed.
    const soon = new Map<number, number>();
    for (let q = g.s.qi, k = 0; q < g.s.queue.length && k < 10; q++, k++) {
      if (!g.babyVisible(q)) continue;
      const sp = g.s.queue[q];
      if (!soon.has(sp)) soon.set(sp, k);
    }
    // Who each parent is directly in the way of.
    const blocking = new Map<number, number[]>();
    for (const q of def.parents) {
      if (!g.s.inJam[q.id]) continue;
      const b = occ.firstBlocker(q, q.dir);
      if (b && b.what >= 0) blocking.set(b.what, [...(blocking.get(b.what) ?? []), q.id]);
    }
    let best = -Infinity;
    let pick = free[0].id;
    for (const p of free) {
      const known = g.revealed(p.id, occ);
      const child = g.fork();
      child.tap(p.id);
      let score = rng.next() * NOISE;
      if (child.s.status === 'won') score += 10_000;
      else if (child.s.status === 'stuck') score -= 10_000;
      score += (child.s.departures - g.s.departures) * 60;
      const spareAfter = child.s.spots.filter((x) => x === null).length;
      score += spareAfter * 10;
      if (known) {
        const k = soon.get(p.species);
        if (k === undefined) score -= 35;
        else score += 30 / (1 + k);
      } else score -= 10;
      // Parents this move frees up (unblocked or thawed), weighted by how soon the line needs them.
      if (child.s.status === 'play') {
        const opened = new Set([...(blocking.get(p.id) ?? []), ...g.neighborsOf(p.id).filter((n) => g.s.inJam[n] && g.s.iced[n])]);
        if (opened.size > 0) {
          occ.place(def.parents[p.id], -1);
          for (const id of opened) {
            const q = def.parents[id];
            if (child.asleep(id) || child.s.iced[id] || !occ.pathClear(q, q.dir) || !g.revealed(id, occ)) continue;
            const k = soon.get(q.species);
            score += k === undefined ? 1 : 12 / (1 + k);
          }
          occ.place(def.parents[p.id], p.id);
        }
      }
      if (score > best) {
        best = score;
        pick = p.id;
      }
    }
    g.tap(pick);
  }
  return g.s.status === 'won';
}
