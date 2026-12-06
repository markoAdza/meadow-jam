/**
 * Independent check that a level can be won (and within its tap budget), without using the
 * generator's plan. Depth-first search over "send this parent out next", memoized on the board.
 * Used by the tests; not shipped in the game's hot path.
 */
import { Game, type LevelDef } from './game';
import { dirsOf } from './grid';

export interface SolveResult {
  solved: boolean;
  /** Taps of the best solution found. */
  taps: number;
  order: number[];
  nodes: number;
}

export function solve(def: LevelDef, opts: { maxNodes?: number; limit?: number | null } = {}): SolveResult {
  const maxNodes = opts.maxNodes ?? 150_000;
  const limit = opts.limit === undefined ? def.tapLimit : opts.limit;
  const seen = new Map<string, number>();
  let nodes = 0;
  let best: SolveResult = { solved: false, taps: Infinity, order: [], nodes: 0 };

  const free: LevelDef = { ...def, tapLimit: null };
  const root = new Game(free);

  const key = (g: Game) =>
    g.s.inJam.map((x) => (x ? 1 : 0)).join('') + '|' + g.s.qi + '|' + g.s.spots.map((x) => (x ? `${x.pid}:${x.load}` : '-')).join(',');

  const dfs = (g: Game, order: number[]): void => {
    if (nodes++ > maxNodes || best.solved) return;
    if (g.s.status === 'won') {
      if (g.s.taps < best.taps) best = { solved: true, taps: g.s.taps, order: [...order], nodes };
      return;
    }
    if (g.s.status !== 'play') return;
    if (limit !== null && limit !== undefined && g.s.taps + g.jamCount > limit) return;
    const k = key(g);
    const prev = seen.get(k);
    if (prev !== undefined && prev <= g.s.taps) return;
    seen.set(k, g.s.taps);

    const occ = g.occupancy();
    const front = new Set(g.s.queue.slice(g.s.qi, g.s.qi + 4));
    const moves: { pid: number; cost: number; score: number }[] = [];
    for (const p of def.parents) {
      if (!g.s.inJam[p.id] || g.asleep(p.id)) continue;
      const [a, b] = dirsOf(p.axis);
      const facing = g.s.dirs[p.id];
      const other = facing === a ? b : a;
      const ice = g.s.iced[p.id] ? 1 : 0;
      let cost = 0;
      if (occ.pathClear(p, facing)) cost = 1 + ice;
      else if (occ.pathClear(p, other)) cost = 2 + ice;
      else continue;
      moves.push({ pid: p.id, cost, score: (front.has(p.species) ? 10 : 0) - cost });
    }
    moves.sort((x, y) => y.score - x.score);
    for (const m of moves) {
      const child = new Game(free, { ...g.toData(), history: [] });
      // Tap through ice and a possible turn, then out.
      if (child.s.iced[m.pid]) child.tap(m.pid);
      if (!child.canLeave(m.pid)) child.tap(m.pid);
      child.tap(m.pid);
      order.push(m.pid);
      dfs(child, order);
      order.pop();
      if (best.solved) return;
    }
  };

  dfs(root, []);
  return { ...best, nodes };
}
