/**
 * The meadow grid. Pure geometry, no game rules.
 *
 * Coordinates: x grows right, y grows down. A parent sits on a straight line of `len` cells
 * (the animal's head cell plus its cart) and faces along that line. Turning around never
 * changes which cells it covers, so it can't newly block anyone.
 */

/** 0 up, 1 right, 2 down, 3 left. */
export type Dir = 0 | 1 | 2 | 3;
export type Axis = 'h' | 'v';

export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;
export const dirsOf = (axis: Axis): [Dir, Dir] => (axis === 'h' ? [1, 3] : [0, 2]);

export interface ParentDef {
  id: number;
  /** Index into SPECIES. */
  species: number;
  /** Top-left cell of the line. */
  x: number;
  y: number;
  axis: Axis;
  /** Cells covered = babies carried (2–4). */
  len: number;
  /** Starting facing; along the axis. */
  dir: Dir;
  /** Species shown as "?" until the parent can leave. */
  hidden?: boolean;
  /** Asleep until this many families have gone home. */
  sleep?: number;
  /** Frozen: can't move until a parent next to it walks out. */
  ice?: boolean;
}

export interface Cell {
  x: number;
  y: number;
}

export function cellsOf(p: Pick<ParentDef, 'x' | 'y' | 'axis' | 'len'>): Cell[] {
  const out: Cell[] = [];
  for (let i = 0; i < p.len; i++) out.push(p.axis === 'h' ? { x: p.x + i, y: p.y } : { x: p.x, y: p.y + i });
  return out;
}

/** The cell the animal itself stands on (the front of the line). */
export function headOf(p: Pick<ParentDef, 'x' | 'y' | 'axis' | 'len'>, dir: Dir): Cell {
  if (p.axis === 'h') return { x: dir === 1 ? p.x + p.len - 1 : p.x, y: p.y };
  return { x: p.x, y: dir === 2 ? p.y + p.len - 1 : p.y };
}

/** Cell → occupant: -1 empty, -2 rock, otherwise the parent id. */
export class Occupancy {
  readonly cells: Int16Array;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.cells = new Int16Array(w * h).fill(-1);
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  get(x: number, y: number): number {
    return this.cells[y * this.w + x];
  }

  set(x: number, y: number, v: number): void {
    this.cells[y * this.w + x] = v;
  }

  fits(p: Pick<ParentDef, 'x' | 'y' | 'axis' | 'len'>): boolean {
    for (const c of cellsOf(p)) if (!this.inside(c.x, c.y) || this.get(c.x, c.y) !== -1) return false;
    return true;
  }

  place(p: Pick<ParentDef, 'x' | 'y' | 'axis' | 'len'>, v: number): void {
    // Hot path for the solvers: no cell objects.
    const step = p.axis === 'h' ? 1 : this.w;
    for (let i = 0, at = p.y * this.w + p.x; i < p.len; i++, at += step) this.cells[at] = v;
  }

  /** True when every cell from the head to the edge is free. */
  pathClear(p: Pick<ParentDef, 'x' | 'y' | 'axis' | 'len'>, dir: Dir): boolean {
    return this.firstBlocker(p, dir) === null;
  }

  /** The first occupied cell in front of the head, or null when the way out is free. */
  firstBlocker(p: Pick<ParentDef, 'x' | 'y' | 'axis' | 'len'>, dir: Dir): (Cell & { what: number; steps: number }) | null {
    const head = headOf(p, dir);
    let x = head.x + DX[dir];
    let y = head.y + DY[dir];
    let steps = 0;
    while (this.inside(x, y)) {
      const v = this.get(x, y);
      if (v !== -1) return { x, y, what: v, steps };
      x += DX[dir];
      y += DY[dir];
      steps++;
    }
    return null;
  }

  /** Free cells between the head and the edge in `dir` (used for the exit walk length). */
  distanceToEdge(p: Pick<ParentDef, 'x' | 'y' | 'axis' | 'len'>, dir: Dir): number {
    const head = headOf(p, dir);
    switch (dir) {
      case 0:
        return head.y + 1;
      case 1:
        return this.w - head.x;
      case 2:
        return this.h - head.y;
      case 3:
        return head.x + 1;
    }
  }
}
