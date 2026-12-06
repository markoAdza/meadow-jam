/**
 * The difficulty curve: what level N looks like. Endless and deterministic.
 * Climbs until about level 80, then holds at "a real puzzle, still cozy" with variety.
 * Parents only walk the way they face, so most of the challenge is the order you free them in.
 */

export type Mechanic = 'tap' | 'blocked' | 'match' | 'facing' | 'rocks' | 'hard' | 'hidden' | 'sleepy' | 'bushes' | 'ice';

/** First level of each mechanic. Each gets a one-card intro (or coach tip) on that level. */
export const MECHANIC_START: Record<Mechanic, number> = {
  tap: 1,
  blocked: 2,
  match: 3,
  facing: 4,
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
  /** Peel depth with fixed facings: 0 = everyone can leave at the start. */
  minDepth: number;
  maxDepth: number;
  rocks: number;
  hard: boolean;
  /** Chance a parent faces the side that is blocked at the start, when both sides work in the plan. */
  dig: number;
  /** Parents near the edge whose babies come late, so sending them out early ties up a spot. */
  decoys: number;
  hidden: number;
  sleepy: number;
  /** Share of the baby line hidden in bushes. */
  bushes: number;
  ice: number;
  /** Taps allowed above the plan's minimum on hard levels. */
  slack: number;
  breather: boolean;
  /** How often a player who doesn't plan ahead should lose (0–1). The generator aims for this. */
  targetFail: number;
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
      maxDepth: L === 1 ? 0 : L === 4 ? 2 : 1,
      rocks: 0,
      hard: false,
      dig: L === 4 ? 0.6 : 0,
      decoys: 0,
      hidden: 0,
      sleepy: 0,
      bushes: 0,
      ice: 0,
      slack: 0,
      breather: false,
      targetFail: 0,
    };
    return t;
  }

  const ramp = Math.min(L, 80); // the climb stops here
  const [w, h] = L < 8 ? [5, 6] : L < 12 ? [5, 7] : L < 18 ? [6, 7] : L < 26 ? [6, 8] : L < 36 ? [7, 8] : [7, 9];
  const sizes: [number, number, number] = ramp < 8 ? [4, 3, 1] : ramp < 20 ? [3, 3, 2] : [3, 4, 3];
  const avgLen = (2 * sizes[0] + 3 * sizes[1] + 4 * sizes[2]) / (sizes[0] + sizes[1] + sizes[2]);
  // A real jam: the meadow fills up as levels go on.
  const density = 0.58 + Math.min(0.22, (ramp - 5) * 0.0045);
  let parents = Math.max(5, Math.round((density * w * h) / avgLen));
  // Window 4 leaves a single spare waiting spot.
  let window = L < 8 ? 2 : L < 12 ? 3 : hard || L % 2 === 0 ? 4 : 3;
  let maxDepth = ramp < 8 ? 2 : ramp < 15 ? 3 : ramp < 30 ? 4 : 6;
  let minDepth = ramp < 25 ? 1 : 2;
  // Climbs from level 8 to about level 60, then holds. Hard levels aim a little higher.
  let targetFail = L < 8 ? 0 : Math.min(0.48, 0.08 + (ramp - 8) * 0.009) + (hard ? 0.08 : 0);
  let decoys = L < 8 ? 0 : L < 20 ? 1 : L < 40 ? 2 : 3;

  if (breather) {
    parents = Math.max(5, Math.round(parents * 0.75));
    window = Math.max(1, window - 1);
    maxDepth = Math.max(1, maxDepth - 2);
    minDepth = 1;
    decoys = Math.max(0, decoys - 2);
    targetFail = 0;
  }

  const species = L < 6 ? 3 : L < 10 ? 4 : L < 16 ? 5 : L < 26 ? 6 : L < 50 ? 7 : 8;

  return {
    level: L,
    w,
    h,
    parents,
    species,
    sizes,
    window,
    minDepth,
    maxDepth,
    rocks: has(L, 'rocks') ? clampInt(1 + (ramp - 8) / 10, 1, 5) : 0,
    hard,
    dig: L < 8 ? 0.35 : breather ? 0.4 : L < 15 ? 0.7 : 0.85,
    decoys,
    hidden: has(L, 'hidden') ? clampInt(1 + (ramp - 15) / 10, 1, 4) : 0,
    sleepy: has(L, 'sleepy') ? clampInt(1 + (ramp - 22) / 13, 1, 3) : 0,
    bushes: has(L, 'bushes') ? Math.min(0.4, 0.2 + (ramp - 30) / 120) : 0,
    ice: has(L, 'ice') ? clampInt(1 + (ramp - 40) / 12, 1, 3) : 0,
    slack: hard ? (L < 40 ? 3 : 2) : 0,
    breather,
    targetFail,
  };
}
