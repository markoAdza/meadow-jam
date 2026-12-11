import { describe, expect, it } from 'vitest';
import { Game, type LevelDef } from '../src/game/game';
import { Occupancy, cellsOf, headOf, type ParentDef } from '../src/game/grid';

function level(parents: Omit<ParentDef, 'id'>[], queue: number[], extra: Partial<LevelDef> = {}): LevelDef {
  return {
    level: 99,
    w: 5,
    h: 5,
    rocks: [],
    parents: parents.map((p, id) => ({ ...p, id })),
    queue,
    bush: [],
    spots: 5,
    hard: false,
    veryHard: false,
    breather: false,
    par: 0,
    plan: [],
    species: [0, 1],
    intro: [],
    newSpecies: [],
    ...extra,
  };
}

describe('grid', () => {
  it('lays out cells and heads along the axis', () => {
    const p = { x: 1, y: 2, axis: 'h' as const, len: 3 };
    expect(cellsOf(p)).toEqual([
      { x: 1, y: 2 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
    ]);
    expect(headOf(p, 1)).toEqual({ x: 3, y: 2 });
    expect(headOf(p, 3)).toEqual({ x: 1, y: 2 });
  });

  it('finds the first blocker in front of the head', () => {
    const occ = new Occupancy(5, 5);
    const a = { x: 0, y: 0, axis: 'h' as const, len: 2 };
    occ.place(a, 0);
    occ.set(4, 0, -2);
    expect(occ.firstBlocker(a, 1)).toMatchObject({ x: 4, y: 0, what: -2, steps: 2 });
    expect(occ.pathClear(a, 3)).toBe(true);
  });
});

describe('rules', () => {
  // Duck (0) at the left facing right is blocked by bunny (1) standing in column 3.
  const blockedDuck = () =>
    level(
      [
        { species: 0, x: 0, y: 2, axis: 'h', len: 2, dir: 1 },
        { species: 1, x: 3, y: 1, axis: 'v', len: 2, dir: 0 },
      ],
      [1, 1, 0, 0],
    );

  it('a blocked parent bumps and keeps facing the same way', () => {
    const g = new Game(blockedDuck());
    const r = g.tap(0);
    expect(r.events[0]).toMatchObject({ kind: 'bump', pid: 0, dir: 1, blocker: { x: 3, y: 2, what: 1, steps: 1 } });
    expect(g.s.inJam[0]).toBe(true);
    expect(g.s.taps).toBe(1);
    expect(g.s.bumps).toBe(1);
    expect(g.s.combo).toBe(0);
    // Still blocked: tapping again just bumps again.
    expect(g.tap(0).events[0].kind).toBe('bump');
    expect(g.canLeave(0)).toBe(false);
    expect(g.s.status).toBe('play');
  });

  it('a rock in the way counts as a bump too', () => {
    const g = new Game(level([{ species: 0, x: 0, y: 0, axis: 'h', len: 2, dir: 1 }], [0, 0], { rocks: [{ x: 4, y: 0 }] }));
    expect(g.tap(0).events[0]).toMatchObject({ kind: 'bump', blocker: { what: -2 } });
  });

  it('a parent with a clear way parks and its babies hop in, then the family goes home', () => {
    const g = new Game(blockedDuck());
    const r = g.tap(1);
    expect(r.events.map((e) => e.kind)).toEqual(['exit', 'board', 'board', 'depart']);
    expect(r.departed).toBe(1);
    expect(r.combo).toBe(1);
    expect(g.s.spots.every((x) => x === null)).toBe(true);
    // Now the duck's way is clear.
    const r2 = g.tap(0);
    expect(r2.status).toBe('won');
    expect(g.rescued).toEqual([2, 2]);
  });

  it('babies board the oldest parked parent of their family first', () => {
    const g = new Game(
      level(
        [
          { species: 0, x: 0, y: 0, axis: 'h', len: 2, dir: 3 },
          { species: 0, x: 0, y: 2, axis: 'h', len: 2, dir: 3 },
          { species: 1, x: 0, y: 4, axis: 'h', len: 2, dir: 3 },
        ],
        [1, 0, 0, 0, 0, 1],
      ),
    );
    g.tap(0);
    g.tap(1);
    expect(g.s.qi).toBe(0); // a bunny baby is at the front
    const r = g.tap(2);
    const boards = r.events.filter((e) => e.kind === 'board');
    expect(boards.map((b) => b.pid)).toEqual([2, 0, 0, 1, 1, 2]);
  });

  it('gets stuck when every spot is taken and the front baby fits no one', () => {
    const parents: Omit<ParentDef, 'id'>[] = [];
    for (let y = 0; y < 5; y++) parents.push({ species: 0, x: 0, y, axis: 'h', len: 2, dir: 3 });
    parents.push({ species: 1, x: 3, y: 0, axis: 'h', len: 2, dir: 1 });
    const queue = [1, 1, ...Array(10).fill(0)];
    const g = new Game(level(parents, queue, { w: 5, h: 5 }));
    for (let i = 0; i < 4; i++) expect(g.tap(i).status).toBe('play');
    expect(g.tap(4).status).toBe('stuck');
    // Stuck is final: taps do nothing. Starting over counts a try.
    expect(g.tap(5).events).toEqual([]);
    g.restart();
    expect(g.s.status).toBe('play');
    expect(g.s.taps).toBe(0);
    expect(g.tries).toBe(1);
  });

  it('three spots fill up sooner', () => {
    const parents: Omit<ParentDef, 'id'>[] = [];
    for (let y = 0; y < 3; y++) parents.push({ species: 0, x: 0, y, axis: 'h', len: 2, dir: 3 });
    parents.push({ species: 1, x: 3, y: 0, axis: 'h', len: 2, dir: 1 });
    const g = new Game(level(parents, [1, 1, 0, 0, 0, 0, 0, 0], { spots: 3 }));
    expect(g.s.spots.length).toBe(3);
    g.tap(0);
    g.tap(1);
    expect(g.tap(2).status).toBe('stuck');
  });

  it('sleepy parents ignore taps until enough families went home', () => {
    const g = new Game(
      level(
        [
          { species: 0, x: 0, y: 0, axis: 'h', len: 2, dir: 3, sleep: 1 },
          { species: 1, x: 0, y: 2, axis: 'h', len: 2, dir: 3 },
        ],
        [1, 1, 0, 0],
      ),
    );
    expect(g.tap(0).events[0].kind).toBe('sleepy');
    expect(g.s.taps).toBe(0);
    g.tap(1);
    expect(g.asleep(0)).toBe(false);
    expect(g.tap(0).status).toBe('won');
  });

  it('a frozen parent ignores taps until a neighbor walks out', () => {
    // Duck (frozen) on row 0; bunny right below it touches it; mouse far away doesn't.
    const g = new Game(
      level(
        [
          { species: 0, x: 0, y: 0, axis: 'h', len: 2, dir: 3, ice: true },
          { species: 1, x: 4, y: 3, axis: 'v', len: 2, dir: 2 },
          { species: 1, x: 0, y: 1, axis: 'h', len: 2, dir: 3 },
        ],
        [1, 1, 1, 1, 0, 0],
      ),
    );
    const r = g.tap(0);
    expect(r.events).toEqual([{ kind: 'frozen', pid: 0 }]);
    expect(g.s.taps).toBe(0);
    expect(g.s.inJam[0]).toBe(true);
    // A far-away parent leaving doesn't help.
    g.tap(1);
    expect(g.s.iced[0]).toBe(true);
    // The neighbor leaving cracks the ice.
    const r2 = g.tap(2);
    expect(r2.events.map((e) => e.kind)).toContain('crack');
    expect(r2.events.find((e) => e.kind === 'crack')).toMatchObject({ pid: 0 });
    expect(g.s.iced[0]).toBe(false);
    expect(g.tap(0).status).toBe('won');
  });

  it('combo counts taps in a row that send a family home', () => {
    const g = new Game(
      level(
        [
          { species: 0, x: 0, y: 0, axis: 'h', len: 2, dir: 3 },
          { species: 1, x: 0, y: 2, axis: 'h', len: 2, dir: 3 },
          { species: 0, x: 0, y: 4, axis: 'h', len: 2, dir: 3 },
        ],
        [0, 0, 1, 1, 0, 0],
      ),
    );
    expect(g.tap(0).combo).toBe(1);
    expect(g.tap(1).combo).toBe(2);
    expect(g.tap(2).combo).toBe(3);
    expect(g.s.maxCombo).toBe(3);
  });

  it('saves and restores mid-level', () => {
    const g = new Game(blockedDuck());
    g.tap(1);
    g.tries = 2;
    const copy = new Game(blockedDuck(), JSON.parse(JSON.stringify(g.toData())));
    expect(copy.s).toEqual(g.s);
    expect(copy.tries).toBe(2);
    expect(copy.tap(0).status).toBe('won');
  });

  it('a fork plays on without touching the original', () => {
    const g = new Game(blockedDuck());
    const f = g.fork();
    f.tap(1);
    expect(f.s.inJam[1]).toBe(false);
    expect(g.s.inJam[1]).toBe(true);
  });

  it('starts fresh when the saved layout no longer matches', () => {
    const g = new Game(blockedDuck());
    g.tap(1);
    const changed = blockedDuck();
    changed.queue = [...changed.queue].reverse();
    const fresh = new Game(changed, JSON.parse(JSON.stringify(g.toData())));
    expect(fresh.s.taps).toBe(0);
  });
});
