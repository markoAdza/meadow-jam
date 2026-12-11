/**
 * The difficulty curve: what level N looks like. Endless and deterministic.
 * Climbs until about level 80 and holds there. From level 100 the meadow gets tough:
 * fewer waiting spots, bigger and fuller meadows, and levels aimed at a careful player failing.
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
  // Hard levels start at HARD_FROM, but level 10 is very hard: the first plain hard level teaches them.
  hard: 15,
  hidden: 15,
  sleepy: 22,
  // Not 30 and 40: those are very hard levels, no place to meet something new.
  bushes: 31,
  ice: 41,
};

/** First hard level (every 5th from here). Every 10th from here is very hard. */
export const HARD_FROM = 10;

/** Waiting spots before the tough levels. */
export const SPOTS = 5;
/** First level of the tough meadow: 4 waiting spots, 3 on hard levels. */
export const TOUGH_FROM = 100;

export type Tier = 'normal' | 'breather' | 'hard' | 'veryHard';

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
  /** A hard level with no spare spot: only (nearly) one right order. */
  veryHard: boolean;
  tier: Tier;
  /** Waiting spots on this level. */
  spots: number;
  /** Chance a parent faces the side that is blocked at the start, when both sides work in the plan. */
  dig: number;
  /** Parents near the edge whose babies come late, so sending them out early ties up a spot. */
  decoys: number;
  hidden: number;
  sleepy: number;
  /** Share of the baby line hidden in bushes. */
  bushes: number;
  ice: number;
  breather: boolean;
  /** How often a player who doesn't plan ahead should lose (0–1). The generator aims for this. */
  targetFail: number;
  /** From TOUGH_FROM: how often a careful one-move-ahead player should lose. Replaces targetFail there. */
  targetCareful: number;
}

export const isHardLevel = (level: number) => level >= HARD_FROM && level % 5 === 0;
/** Every 10th level from 10: very hard. Built to be all but impossible, yet always winnable. */
export const isVeryHardLevel = (level: number) => level >= HARD_FROM && level % 10 === 0;
export const isBreather = (level: number) =>
  !isHardLevel(level) && (level >= TOUGH_FROM ? level % 14 === 0 : level > 7 && level % 7 === 0);
export const tierOf = (level: number): Tier =>
  isVeryHardLevel(level) ? 'veryHard' : isHardLevel(level) ? 'hard' : isBreather(level) ? 'breather' : 'normal';
/** Waiting spots on a level: 3 on very hard levels; else 5 before the tough meadow, then 4, and 3 on hard levels. */
export const spotsFor = (level: number) =>
  isVeryHardLevel(level) ? 3 : level < TOUGH_FROM ? SPOTS : isHardLevel(level) ? 3 : 4;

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
      veryHard: false,
      tier: 'normal',
      spots: SPOTS,
      dig: L === 4 ? 0.6 : 0,
      decoys: 0,
      hidden: 0,
      sleepy: 0,
      bushes: 0,
      ice: 0,
      breather: false,
      targetFail: 0,
      targetCareful: 0,
    };
    return t;
  }

  if (isVeryHardLevel(L)) return veryHardParams(L);
  if (L >= TOUGH_FROM) return toughParams(L);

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
    veryHard: false,
    tier: tierOf(L),
    spots: SPOTS,
    dig: L < 8 ? 0.35 : breather ? 0.4 : L < 15 ? 0.7 : 0.85,
    decoys,
    hidden: has(L, 'hidden') ? clampInt(1 + (ramp - 15) / 10, 1, 4) : 0,
    sleepy: has(L, 'sleepy') ? clampInt(1 + (ramp - 22) / 13, 1, 3) : 0,
    bushes: has(L, 'bushes') ? Math.min(0.4, 0.2 + (ramp - 30) / 120) : 0,
    ice: has(L, 'ice') ? clampInt(1 + (ramp - 40) / 12, 1, 3) : 0,
    breather,
    targetFail,
    targetCareful: 0,
  };
}

/**
 * The tough meadow (level 100 on). Climbs from 100 to 200, then holds.
 *  - normal:    4 spots, the plan keeps 3 families open (one spare spot).
 *  - breather:  4 spots, 2 open. Every 14th level.
 *  - hard:      3 spots, 2 open. Every 5th level. A single decoy parked fills the spare.
 * Very hard levels (every 10th) have their own recipe: see veryHardParams.
 */
function toughParams(L: number): LevelParams {
  const t = Math.min(1, (L - TOUGH_FROM) / 100);
  const tier = tierOf(L);
  const hard = tier === 'hard';
  const breather = tier === 'breather';
  const [w, h] = L < 150 ? [8, 9] : [8, 10];
  const sizes: [number, number, number] = breather ? [3, 4, 3] : [2, 4, 5];
  const avgLen = (2 * sizes[0] + 3 * sizes[1] + 4 * sizes[2]) / (sizes[0] + sizes[1] + sizes[2]);
  const density = breather ? 0.72 : 0.8 + 0.05 * t;
  const parents = Math.max(5, Math.round((density * w * h) / avgLen));
  const spots = spotsFor(L);
  const window = hard || breather ? 2 : 3;
  const maxDepth = breather ? 4 : 6 + Math.round(2 * t);
  const minDepth = breather ? 1 : 3;
  const targetCareful = hard ? 0.65 + 0.2 * t : breather ? 0.2 : 0.45 + 0.2 * t;
  return {
    level: L,
    w,
    h,
    parents,
    species: 8,
    sizes,
    window,
    minDepth,
    maxDepth,
    rocks: clampInt(4 + 2 * t, 4, 6),
    hard,
    veryHard: false,
    tier,
    spots,
    dig: breather ? 0.6 : 0.95,
    decoys: breather ? 2 : hard ? 5 + Math.round(2 * t) : 4 + Math.round(2 * t),
    hidden: breather ? 2 : 3 + Math.round(t),
    sleepy: breather ? 2 : 3 + Math.round(t),
    bushes: breather ? 0.2 : 0.3 + 0.1 * t,
    ice: breather ? 1 : 2 + Math.round(2 * t),
    breather,
    targetFail: 0,
    targetCareful,
  };
}

/**
 * Very hard: every 10th level from 10, at any point in the game. Meant to be all but impossible.
 *  - 3 waiting spots and the plan keeps 3 families open, so there is no spare spot at all.
 *  - A big, packed meadow, deep digging and lots of decoys parked by the edge.
 *  - The generator keeps the draft a careful one-move-ahead player loses every time.
 *  - No hidden parents or bushes: it is pure planning, never a guess, and always winnable.
 * Uses only the mechanics she has already met (rocks, sleepy and ice when unlocked).
 */
function veryHardParams(L: number): LevelParams {
  const t = Math.min(1, L / 200);
  const [w, h] = L < 50 ? [7, 9] : L < 150 ? [8, 9] : [8, 10];
  const sizes: [number, number, number] = [2, 4, 5];
  const avgLen = (2 * sizes[0] + 3 * sizes[1] + 4 * sizes[2]) / (sizes[0] + sizes[1] + sizes[2]);
  const density = 0.82 + 0.04 * t;
  return {
    level: L,
    w,
    h,
    parents: Math.max(5, Math.round((density * w * h) / avgLen)),
    species: 8,
    sizes,
    window: 3,
    minDepth: 3,
    maxDepth: 8,
    rocks: clampInt(4 + 2 * t, 4, 6),
    hard: true,
    veryHard: true,
    tier: 'veryHard',
    spots: 3,
    dig: 1,
    decoys: 5 + Math.round(2 * t),
    hidden: 0,
    sleepy: has(L, 'sleepy') ? 3 + Math.round(t) : 0,
    bushes: 0,
    ice: has(L, 'ice') ? 2 + Math.round(2 * t) : 0,
    breather: false,
    targetFail: 0,
    targetCareful: 1,
  };
}
