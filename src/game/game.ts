/**
 * The rules of one level. Pure logic, no DOM.
 *
 * Tap a parent:
 *  - asleep: nothing happens (no tap is counted),
 *  - frozen: the tap cracks the ice,
 *  - way out clear: it leaves the meadow and parks in the first free waiting spot,
 *  - blocked: it bumps into whatever is in the way and stays put (the tap still counts).
 * Parents only ever walk the way they face.
 * After every arrival the front baby hops into the oldest parked parent of its family
 * that still has room; a full family goes home and frees its spot. Repeats until it can't.
 */
import { Occupancy, type Cell, type Dir, type ParentDef } from './grid';
import type { Mechanic } from './level';
import { MAX_SPOTS } from './level';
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
  breather: boolean;
  /** Hard levels only. */
  tapLimit: number | null;
  /** Fewest taps the generator's own plan needs. */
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

export type Status = 'play' | 'won' | 'stuck' | 'outOfTaps';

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
  /** Combo acorns earned so far (paid out on a win; undo takes them back). */
  bonus: number;
  status: Status;
}

/** Bumped when the rules change, so saved in-progress levels from older rules start fresh. */
const RULES_VERSION = 2;

/** Changes whenever the generator would build level N differently. */
export function levelSig(def: LevelDef): number {
  const parents = def.parents.map((p) => [p.species, p.x, p.y, p.axis, p.len, p.dir, p.sleep ?? 0, p.ice ? 1 : 0, p.hidden ? 1 : 0]);
  return hashString(JSON.stringify([RULES_VERSION, def.w, def.h, def.rocks, parents, def.queue, def.spots, def.tapLimit]));
}

export interface GameData {
  level: number;
  /** Fingerprint of the layout, so a save from an older generator isn't resumed on a new one. */
  sig?: number;
  state: GameState;
  history: GameState[];
  extraSpot: boolean;
  helpersUsed: number;
  rescued: number[];
}

export type GameEvent =
  | { kind: 'exit'; pid: number; dir: Dir; spot: number; lifted?: boolean }
  /** Blocked: `what` is the parent in the way, or -2 for a rock. */
  | { kind: 'bump'; pid: number; dir: Dir; blocker: Cell & { what: number; steps: number } }
  | { kind: 'crack'; pid: number }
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

const HISTORY_MAX = 40;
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
  history: GameState[];
  extraSpot: boolean;
  helpersUsed: number;
  /** Babies brought home this level, per species. */
  rescued: number[];

  constructor(def: LevelDef, data?: GameData | null) {
    this.def = def;
    if (data && data.level === def.level && data.sig === levelSig(def)) {
      this.s = clone(data.state);
      this.history = data.history.map(clone);
      this.extraSpot = data.extraSpot;
      this.helpersUsed = data.helpersUsed;
      this.rescued = [...data.rescued];
    } else {
      this.s = initialState(def);
      this.history = [];
      this.extraSpot = false;
      this.helpersUsed = 0;
      this.rescued = [];
    }
  }

  toData(): GameData {
    return {
      level: this.def.level,
      sig: levelSig(this.def),
      state: clone(this.s),
      history: this.history.map(clone),
      extraSpot: this.extraSpot,
      helpersUsed: this.helpersUsed,
      rescued: [...this.rescued],
    };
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

  get tapsLeft(): number | null {
    return this.def.tapLimit === null ? null : Math.max(0, this.def.tapLimit - this.s.taps);
  }

  get jamCount(): number {
    return this.s.inJam.filter(Boolean).length;
  }

  // ───────── actions ─────────

  tap(pid: number): ActionResult {
    const s = this.s;
    if (s.status !== 'play' || !s.inJam[pid]) return NOTHING(s);
    if (this.asleep(pid)) return { ...NOTHING(s), events: [{ kind: 'sleepy', pid }] };

    if (s.iced[pid]) {
      this.push();
      s.iced[pid] = false;
      s.taps++;
      s.combo = 0;
      return this.finish([{ kind: 'crack', pid }], 0);
    }

    const occ = this.occupancy();
    const p = this.def.parents[pid];
    const blocker = occ.firstBlocker(p, p.dir);
    if (blocker) {
      // Pushed so Undo can give the tap back on hard levels.
      this.push();
      s.taps++;
      s.bumps++;
      s.combo = 0;
      return this.finish([{ kind: 'bump', pid, dir: p.dir, blocker }], 0);
    }

    const spot = this.freeSpot();
    if (spot < 0) return NOTHING(s); // can't happen: a full row of spots means the level is stuck
    this.push();
    s.taps++;
    const events: GameEvent[] = [];
    this.park(pid, spot, events, p.dir, false);
    const departed = this.board(events);
    s.combo = departed > 0 ? s.combo + 1 : 0;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    s.bonus += comboAcorns(s.combo);
    return this.finish(events, departed);
  }

  /** Helper: take back the last action (taps included). */
  undo(): boolean {
    const prev = this.history.pop();
    if (!prev) return false;
    // Extra spot is a bought helper, so it survives an undo.
    while (prev.spots.length < this.s.spots.length) prev.spots.push(null);
    this.s = prev;
    return true;
  }

  canAddSpot(): boolean {
    return !this.extraSpot && this.s.spots.length < MAX_SPOTS && (this.s.status === 'play' || this.s.status === 'stuck');
  }

  /** Helper: one more waiting spot for the rest of this level. */
  addSpot(): ActionResult {
    if (!this.canAddSpot()) return NOTHING(this.s);
    this.extraSpot = true;
    this.helpersUsed++;
    this.s.spots.push(null);
    if (this.s.status === 'stuck') this.s.status = 'play';
    return this.finish([], 0);
  }

  canShuffle(): boolean {
    if (this.s.status !== 'play' && this.s.status !== 'stuck') return false;
    return this.shuffledQueue() !== null;
  }

  /** Helper: babies coming up soon whose parents are already waiting move to the front. */
  shuffle(): ActionResult {
    const next = this.shuffledQueue();
    if (!next) return NOTHING(this.s);
    this.push();
    this.helpersUsed++;
    this.s.queue = next;
    if (this.s.status === 'stuck') this.s.status = 'play';
    const events: GameEvent[] = [];
    const departed = this.board(events);
    return this.finish(events, departed);
  }

  private shuffledQueue(): number[] | null {
    const s = this.s;
    const room = new Map<number, number>();
    for (const x of s.spots) {
      if (!x) continue;
      const sp = this.def.parents[x.pid].species;
      room.set(sp, (room.get(sp) ?? 0) + this.def.parents[x.pid].len - x.load);
    }
    const end = Math.min(s.queue.length, s.qi + 12);
    const window = s.queue.slice(s.qi, end);
    const front: number[] = [];
    const rest: number[] = [];
    for (const b of window) {
      const r = room.get(b) ?? 0;
      if (r > 0) {
        front.push(b);
        room.set(b, r - 1);
      } else rest.push(b);
    }
    const reordered = [...front, ...rest];
    if (front.length === 0 || reordered.every((b, i) => b === window[i])) return null;
    return [...s.queue.slice(0, s.qi), ...reordered, ...s.queue.slice(end)];
  }

  canLift(): boolean {
    return this.s.status === 'play' && this.freeSpot() >= 0 && this.jamCount > 0;
  }

  /** Helper: pick any parent out of the meadow, even a blocked, sleepy or frozen one. */
  lift(pid: number): ActionResult {
    const s = this.s;
    const spot = this.freeSpot();
    if (s.status !== 'play' || !s.inJam[pid] || spot < 0) return NOTHING(s);
    this.push();
    this.helpersUsed++;
    s.iced[pid] = false;
    const events: GameEvent[] = [];
    this.park(pid, spot, events, this.def.parents[pid].dir, true);
    const departed = this.board(events);
    return this.finish(events, departed);
  }

  // ───────── internals ─────────

  private push(): void {
    this.history.push(clone(this.s));
    if (this.history.length > HISTORY_MAX) this.history.shift();
  }

  private park(pid: number, spot: number, events: GameEvent[], dir: Dir, lifted: boolean): void {
    const s = this.s;
    s.inJam[pid] = false;
    s.spots[spot] = { pid, load: 0, seq: s.seq++ };
    events.push({ kind: 'exit', pid, dir, spot, lifted: lifted || undefined });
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
    else if (this.def.tapLimit !== null && s.taps >= this.def.tapLimit) s.status = 'outOfTaps';
    else s.status = 'play';
    return { events, status: s.status, departed, combo: s.combo };
  }
}
