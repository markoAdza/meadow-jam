/** Acorns: what levels pay and what things cost. No ads, no energy, no waiting. */
import type { LevelDef } from './game';

export type HelperKind = 'undo' | 'spot' | 'shuffle' | 'lift';
export const HELPER_KINDS: HelperKind[] = ['undo', 'spot', 'shuffle', 'lift'];
export const HELPER_CAP = 9;

export const HELPER_PRICE: Record<HelperKind, number> = { undo: 40, spot: 90, shuffle: 60, lift: 110 };

export const HELPER_INFO: Record<HelperKind, { name: string; text: string }> = {
  undo: { name: 'Undo', text: 'Take back your last move.' },
  spot: { name: 'Extra spot', text: 'One more waiting spot for this level.' },
  shuffle: { name: 'Shuffle', text: 'Babies whose parents are waiting hop to the front.' },
  lift: { name: 'Lift out', text: 'Pick any parent out of the meadow, even a stuck one.' },
};

/** Acorns for each tap in a combo chain (paid when the level is won). */
export const comboAcorns = (combo: number) => (combo >= 2 ? combo * 2 : 0);

export interface WinSummary {
  base: number;
  combo: number;
  hard: number;
  spare: number;
  total: number;
}

export function levelReward(def: LevelDef, comboEarned: number, tapsLeft: number | null): WinSummary {
  // Levels get properly hard, so they pay a bit more as they climb.
  const base = 12 + Math.floor(def.level / 4);
  const hard = def.hard ? base : 0;
  const spare = def.hard && tapsLeft ? tapsLeft * 3 : 0;
  return { base, combo: comboEarned, hard, spare, total: base + comboEarned + hard + spare };
}

/** Acorns for each daily goal and for finishing all three. */
export const DAILY_GOAL_ACORNS = 15;
export const DAILY_BONUS_ACORNS = 50;
