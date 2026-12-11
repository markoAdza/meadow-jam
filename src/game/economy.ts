/** Acorns: what levels pay and what things cost. No ads, no energy, no waiting, no helpers. */
import type { LevelDef } from './game';

/** What each helper used to cost. Old saves still holding helpers get these back as acorns. */
export const LEGACY_HELPER_PRICE: Record<string, number> = { undo: 40, spot: 90, shuffle: 60, lift: 110 };

/** Acorns for each tap in a combo chain (paid when the level is won). */
export const comboAcorns = (combo: number) => (combo >= 2 ? combo * 2 : 0);

export interface WinSummary {
  base: number;
  combo: number;
  hard: number;
  total: number;
}

export function levelReward(def: Pick<LevelDef, 'level' | 'hard' | 'veryHard'>, comboEarned: number): WinSummary {
  // Levels get properly hard, so they pay a bit more as they climb. Hard pays double, very hard triple.
  const base = 12 + Math.floor(def.level / 4);
  const hard = def.veryHard ? base * 2 : def.hard ? base : 0;
  return { base, combo: comboEarned, hard, total: base + comboEarned + hard };
}

/** Acorns for each daily goal and for finishing all three. */
export const DAILY_GOAL_ACORNS = 15;
export const DAILY_BONUS_ACORNS = 50;
