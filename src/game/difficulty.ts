/**
 * How hard a level really is, with parents that only walk the way they face.
 * `fixedPeel` is shared with the generator; `structure` and `naivePlay` are for the tests,
 * which use them to keep the difficulty curve honest.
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
  const g = new Game({ ...def, tapLimit: null });
  const rng = new Rng(seed);
  for (let step = 0; step < 400 && g.s.status === 'play'; step++) {
    const occ = g.occupancy();
    const free = def.parents.filter((p) => g.s.inJam[p.id] && !g.asleep(p.id) && g.canLeave(p.id, occ));
    if (free.length === 0) return false;
    const known = (pid: number) => g.revealed(pid, occ);
    const front = g.babyVisible(g.s.qi) ? g.s.queue[g.s.qi] : -1;
    const soon = new Set<number>();
    for (let q = g.s.qi; q < Math.min(g.s.queue.length, g.s.qi + 4); q++) if (g.babyVisible(q)) soon.add(g.s.queue[q]);
    const pick =
      free.find((p) => known(p.id) && p.species === front) ?? free.find((p) => known(p.id) && soon.has(p.species)) ?? rng.pick(free);
    if (g.s.iced[pick.id]) g.tap(pick.id);
    g.tap(pick.id);
  }
  return g.s.status === 'won';
}
