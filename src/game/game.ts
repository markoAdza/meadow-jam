/**
 * The rules of one level. Pure logic, no DOM.
 *
 * Tap a parent:
 *  - asleep: nothing happens,
 *  - frozen: nothing happens. The ice cracks when a parent next to it walks out,
 *  - way out clear: it leaves the meadow and parks in the first free waiting spot,
 *  - blocked: it bumps into whatever is in the way and stays put.
 * Parents only ever walk the way they face.
 * After every arrival the front baby hops into the oldest parked parent of its family
 * that still has room; a full family goes home and frees its spot. Repeats until it can't.
 * Every spot full means stuck: there are no helpers and no undo, only starting over.
 */
import { Occupancy, cellsOf, type Cell, type Dir, type ParentDef } from './grid';
import type { Mechanic } from './level';
import { comboAcorns } from './economy';
import { hashString } from './rng';

export interface LevelDef {
  level: number;
  w: number;
  h: number;
  rocks: Cell[];
  parents: ParentDef[];
  /** Baby line, front first: species indices. */
  queue: number[];
  /** Line positions that start hidden in bushes. */
  bush: number[];
  spots: number;
  hard: boolean;
  /** Hard with no spare waiting spot. */
  veryHard: boolean;
  breather: boolean;
  /** Taps the generator's own plan needs (tests only). */
  par: number;
  /** The generator's winning order of parent ids (used by tests and the e2e autoplay). */
  plan: number[];
  species: number[];
  intro: Mechanic[];
  newSpecies: number[];
}

export interface Parked {
  pid: number;
  load: number;
  /** Arrival order, so the oldest parked parent is served first. */
  seq: number;
}

export type Status = 'play' | 'won' | 'stuck';

/** Everything that changes during a level. Plain JSON, saved after every tap. */
export interface GameState {
  inJam: boolean[];
  iced: boolean[];
  spots: (Parked | null)[];
  queue: number[];
  qi: number;
  taps: number;
  bumps: number;
  departures: number;
  combo: number;
  maxCombo: number;
  seq: number;
  /** Fewest free spots seen while families were waiting. */
  minFree: number;
  /** Combo acorns earned so far (paid out on a win). */
  bonus: number;
  status: Status;
}

/** Bumped when the rules change, so saved in-progress levels from older rules start fresh. */
const RULES_VERSION = 3;

/** Changes whenever the generator would build level N differently. */
export function levelSig(def: LevelDef): number {
  const parents = def.parents.map((p) => [p.species, p.x, p.y, p.axis, p.len, p.dir, p.sleep ?? 0, p.ice ? 1 : 0, p.hidden ? 1 : 0]);
  return hashString(JSON.stringify([RULES_VERSION, def.w, def.h, def.rocks, parents, def.queue, def.spots]));
}

export interface GameData {
  level: number;
  /** Fingerprint of the layout, so a save from an older generator isn't resumed on a new one. */
  sig?: number;
  state: GameState;
  /** Times this level was started over. A win with 0 is a first-try win. */
  tries: number;
  rescued: number[];
}

export type GameEvent =
  | { kind: 'exit'; pid: number; dir: Dir; spot: number }
  /** Blocked: `what` is the parent in the way, or -2 for a rock. */
  | { kind: 'bump'; pid: number; dir: Dir; blocker: Cell & { what: number; steps: number } }
  /** The ice on `pid` cracked because a neighbor walked out. */
  | { kind: 'crack'; pid: number }
  /** Tapped a frozen parent: it can't move yet. */
  | { kind: 'frozen'; pid: number }
  | { kind: 'sleepy'; pid: number }
  | { kind: 'board'; pid: number; spot: number; q: number; species: number; load: number }
  | { kind: 'depart'; pid: number; spot: number; species: number };

export interface ActionResult {
  events: GameEvent[];
  status: Status;
  /** Families that went home because of this action. */
  departed: number;
  combo: number;
}

const NOTHING = (s: GameState): ActionResult => ({ events: [], status: s.status, departed: 0, combo: s.combo });

export function initialState(def: LevelDef): GameState {
  return {
    inJam: def.parents.map(() => true),
    iced: def.parents.map((p) => !!p.ice),
    spots: Array.from({ length: def.spots }, () => null),
    queue: [...def.queue],
    qi: 0,
    taps: 0,
    bumps: 0,
    departures: 0,
    combo: 0,
    maxCombo: 0,
    seq: 0,
    minFree: def.spots,
    bonus: 0,
    status: 'play',
  };
}

const clone = (s: GameState): GameState => ({
  ...s,
  inJam: [...s.inJam],
  iced: [...s.iced],
  spots: s.spots.map((x) => (x ? { ...x } : null)),
  queue: [...s.queue],
});

export class Game {
  readonly def: LevelDef;
  s: GameState;
  /** Times this level was started over. */
  tries: number;
  /** Babies brought home this level, per species. */
  rescued: number[];
  /** Each parent's orthogonal neighbors (other parents touching its cells). */
  private neighbors: number[][] | null = null;

  constructor(def: LevelDef, data?: GameData | null) {
    this.def = def;
    if (data && data.level === def.level && data.sig === levelSig(def)) {
      this.s = clone(data.state);
      this.tries = data.tries ?? 0;
      this.rescued = [...data.rescued];
    } else {
      this.s = initialState(def);
      this.tries = 0;
      this.rescued = [];
    }
  }

  toData(): GameData {
    return {
      level: this.def.level,
      sig: levelSig(this.def),
      state: clone(this.s),
      tries: this.tries,
      rescued: [...this.rescued],
    };
  }

  /** A copy to try moves on (solvers and the difficulty players). */
  fork(): Game {
    // Skips the constructor (and its fresh state), since everything is copied over.
    const g = Object.create(Game.prototype) as Game;
    (g as { def: LevelDef }).def = this.def;
    g.s = clone(this.s);
    g.tries = this.tries;
    g.rescued = [...this.rescued];
    g.neighbors = this.neighbors;
    return g;
  }

  /** Starts the level over (counts a try). */
  restart(): void {
    this.s = initialState(this.def);
    this.rescued = [];
    this.tries++;
  }

  // ───────── queries ─────────

  parent(pid: number): ParentDef {
    return this.def.parents[pid];
  }

  occupancy(): Occupancy {
    const occ = new Occupancy(this.def.w, this.def.h);
    for (const r of this.def.rocks) occ.set(r.x, r.y, -2);
    for (const p of this.def.parents) if (this.s.inJam[p.id]) occ.place(p, p.id);
    return occ;
  }

  asleep(pid: number): boolean {
    const n = this.def.parents[pid].sleep ?? 0;
    return this.s.inJam[pid] && n > this.s.departures;
  }

  /** Families still to go home before this sleeper wakes. */
  sleepLeft(pid: number): number {
    return Math.max(0, (this.def.parents[pid].sleep ?? 0) - this.s.departures);
  }

  canLeave(pid: number, occ = this.occupancy()): boolean {
    const p = this.def.parents[pid];
    return occ.pathClear(p, p.dir);
  }

  /** Hidden parents show their family once either way out is clear. */
  revealed(pid: number, occ = this.occupancy()): boolean {
    const p = this.def.parents[pid];
    if (!p.hidden || !this.s.inJam[pid]) return true;
    const [a, b] = p.axis === 'h' ? ([1, 3] as Dir[]) : ([0, 2] as Dir[]);
    return occ.pathClear(p, a) || occ.pathClear(p, b);
  }

  /** Babies in bushes stay a mystery until they're three from the front. */
  babyVisible(q: number): boolean {
    return q - this.s.qi < 3 || !this.def.bush.includes(q);
  }

  freeSpot(): number {
    return this.s.spots.findIndex((x) => x === null);
  }

  get spotCount(): number {
    return this.s.spots.length;
  }

  /** Parents whose cells touch `pid`'s cells side by side. */
  neighborsOf(pid: number): readonly number[] {
    this.neighbors ??= parentNeighbors(this.def.parents);
    return this.neighbors[pid];
  }

  get jamCount(): number {
    return this.s.inJam.filter(Boolean).length;
  }

  // ───────── actions ─────────

  tap(pid: number): ActionResult {
    const s = this.s;
    if (s.status !== 'play' || !s.inJam[pid]) return NOTHING(s);
    if (this.asleep(pid)) return { ...NOTHING(s), events: [{ kind: 'sleepy', pid }] };
    if (s.iced[pid]) return { ...NOTHING(s), events: [{ kind: 'frozen', pid }] };

    const occ = this.occupancy();
    const p = this.def.parents[pid];
    const blocker = occ.firstBlocker(p, p.dir);
    if (blocker) {
      s.taps++;
      s.bumps++;
      s.combo = 0;
      return this.finish([{ kind: 'bump', pid, dir: p.dir, blocker }], 0);
    }

    const spot = this.freeSpot();
    if (spot < 0) return NOTHING(s); // can't happen: a full row of spots means the level is stuck
    s.taps++;
    const events: GameEvent[] = [];
    this.park(pid, spot, events, p.dir);
    const departed = this.board(events);
    s.combo = departed > 0 ? s.combo + 1 : 0;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    s.bonus += comboAcorns(s.combo);
    return this.finish(events, departed);
  }

  // ───────── internals ─────────

  private park(pid: number, spot: number, events: GameEvent[], dir: Dir): void {
    const s = this.s;
    s.inJam[pid] = false;
    s.spots[spot] = { pid, load: 0, seq: s.seq++ };
    events.push({ kind: 'exit', pid, dir, spot });
    // Walking away cracks the ice on frozen neighbors.
    for (const n of this.neighborsOf(pid)) {
      if (s.inJam[n] && s.iced[n]) {
        s.iced[n] = false;
        events.push({ kind: 'crack', pid: n });
      }
    }
  }

  /** Front babies hop in until one has nowhere to go. Returns families sent home. */
  private board(events: GameEvent[]): number {
    const s = this.s;
    let departed = 0;
    while (s.qi < s.queue.length) {
      const sp = s.queue[s.qi];
      let best = -1;
      for (let i = 0; i < s.spots.length; i++) {
        const x = s.spots[i];
        if (!x || this.def.parents[x.pid].species !== sp || x.load >= this.def.parents[x.pid].len) continue;
        if (best < 0 || x.seq < s.spots[best]!.seq) best = i;
      }
      if (best < 0) break;
      const x = s.spots[best]!;
      x.load++;
      events.push({ kind: 'board', pid: x.pid, spot: best, q: s.qi, species: sp, load: x.load });
      s.qi++;
      if (x.load >= this.def.parents[x.pid].len) {
        s.spots[best] = null;
        s.departures++;
        departed++;
        this.rescued[sp] = (this.rescued[sp] ?? 0) + x.load;
        events.push({ kind: 'depart', pid: x.pid, spot: best, species: sp });
      }
    }
    return departed;
  }

  private finish(events: GameEvent[], departed: number): ActionResult {
    const s = this.s;
    const free = s.spots.filter((x) => x === null).length;
    if (s.qi < s.queue.length) s.minFree = Math.min(s.minFree, free);
    if (s.qi >= s.queue.length && s.inJam.every((x) => !x)) s.status = 'won';
    else if (free === 0) s.status = 'stuck';
    else s.status = 'play';
    return { events, status: s.status, departed, combo: s.combo };
  }
}

/** For each parent, the other parents with a cell right next to one of its cells. */
export function parentNeighbors(parents: readonly Pick<ParentDef, 'id' | 'x' | 'y' | 'axis' | 'len'>[]): number[][] {
  const at = new Map<string, number>();
  for (const p of parents) for (const c of cellsOf(p)) at.set(`${c.x},${c.y}`, p.id);
  return parents.map((p) => {
    const out = new Set<number>();
    for (const c of cellsOf(p))
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = at.get(`${c.x + dx},${c.y + dy}`);
        if (n !== undefined && n !== p.id) out.add(n);
      }
    return [...out];
  });
}
