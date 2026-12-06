/**
 * The difficulty curve: what level N looks like. Endless and deterministic.
 * Ramps up until about level 60, then holds at "challenging but chill" with variety.
 */

export type Mechanic = 'tap' | 'blocked' | 'match' | 'turn' | 'rocks' | 'hard' | 'hidden' | 'sleepy' | 'bushes' | 'ice';

/** First level of each mechanic. Each gets a one-card intro on that level. */
export const MECHANIC_START: Record<Mechanic, number> = {
  tap: 1,
  blocked: 2,
  match: 3,
  turn: 4,
  rocks: 8,
  hard: 10,
  hidden: 15,
  sleepy: 22,
  bushes: 30,
  ice: 40,
};

export const SPOTS = 5;
export const MAX_SPOTS = 6;

export interface LevelParams {
  level: number;
  w: number;
  h: number;
  parents: number;
  species: number;
  /** Relative weights of cart sizes 2, 3, 4. */
  sizes: [number, number, number];
  /** Most families the baby line keeps "open" at once (≤ SPOTS − 1). */
  window: number;
  /** Peel depth: 0 = everyone can leave at the start. */
  minDepth: number;
  maxDepth: number;
  rocks: number;
  hard: boolean;
  /** Parents that start facing the blocked way and must be turned. */
  turns: number;
  hidden: number;
  sleepy: number;
  /** Share of the baby line hidden in bushes. */
  bushes: number;
  ice: number;
  /** Taps allowed above the plan's minimum on hard levels. */
  slack: number;
  breather: boolean;
}

export const isHardLevel = (level: number) => level >= MECHANIC_START.hard && level % 5 === 0;
export const isBreather = (level: number) => level > 7 && level % 7 === 0 && !isHardLevel(level);

/** Mechanics introduced exactly on `level`. */
export function mechanicsIntroducedAt(level: number): Mechanic[] {
  return (Object.keys(MECHANIC_START) as Mechanic[]).filter((m) => MECHANIC_START[m] === level);
}

const has = (level: number, m: Mechanic) => level >= MECHANIC_START[m];
const clampInt = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));

export function paramsFor(level: number): LevelParams {
  const L = Math.max(1, Math.floor(level));
  const hard = isHardLevel(L);
  const breather = isBreather(L);

  // Hand-tuned tutorial on a small meadow.
  if (L <= 4) {
    const t: LevelParams = {
      level: L,
      w: 4,
      h: 5,
      parents: [3, 4, 5, 5][L - 1],
      species: L <= 2 ? 2 : 3,
      sizes: L <= 2 ? [1, 0, 0] : [3, 2, 0],
      window: 1,
      minDepth: L === 1 ? 0 : 1,
      maxDepth: L === 1 ? 0 : 1,
      rocks: 0,
      hard: false,
      turns: L === 4 ? 1 : 0,
      hidden: 0,
      sleepy: 0,
      bushes: 0,
      ice: 0,
      slack: 0,
      breather: false,
    };
    return t;
  }

  const ramp = Math.min(L, 60); // the climb stops here
  const [w, h] = L < 10 ? [5, 6] : L < 18 ? [5, 7] : L < 30 ? [6, 7] : L < 45 ? [6, 8] : L < 60 ? [7, 8] : [7, 9];
  const sizes: [number, number, number] = ramp < 8 ? [4, 3, 1] : ramp < 20 ? [3, 3, 2] : [3, 4, 3];
  const avgLen = (2 * sizes[0] + 3 * sizes[1] + 4 * sizes[2]) / (sizes[0] + sizes[1] + sizes[2]);
  // A real jam: the meadow fills up as levels go on.
  const density = 0.52 + Math.min(0.24, (ramp - 5) * 0.0065);
  let parents = Math.max(5, Math.round((density * w * h) / avgLen));
  let window = ramp < 15 ? 2 : ramp < 35 ? 3 : 3 + (L % 3 === 0 ? 1 : 0);
  let maxDepth = ramp < 10 ? 2 : ramp < 25 ? 3 : 5;

  if (breather) {
    parents = Math.max(5, Math.round(parents * 0.75));
    window = Math.max(1, window - 1);
    maxDepth = Math.max(1, maxDepth - 1);
  }
  if (hard) window = Math.min(SPOTS - 1, window + (ramp >= 30 ? 1 : 0));

  const species = L < 6 ? 3 : L < 10 ? 4 : L < 20 ? 5 : L < 35 ? 6 : 7;

  return {
    level: L,
    w,
    h,
    parents,
    species,
    sizes,
    window,
    minDepth: 1,
    maxDepth,
    rocks: has(L, 'rocks') ? clampInt(1 + (ramp - 8) / 12, 1, 5) : 0,
    hard,
    turns: hard ? clampInt(1 + ramp / 25, 1, 4) : L % 3 === 0 ? 1 : 0,
    hidden: has(L, 'hidden') ? clampInt(1 + (ramp - 15) / 12, 1, 4) : 0,
    sleepy: has(L, 'sleepy') ? clampInt(1 + (ramp - 22) / 16, 1, 3) : 0,
    bushes: has(L, 'bushes') ? Math.min(0.4, 0.2 + (ramp - 30) / 150) : 0,
    ice: has(L, 'ice') ? clampInt(1 + (ramp - 40) / 15, 1, 3) : 0,
    slack: hard ? clampInt(4 - ramp / 25, 2, 4) : 0,
    breather,
  };
}
