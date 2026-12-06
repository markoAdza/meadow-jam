import type { OwnedKey } from './cosmetics';
import type { DailyState, DayStreak } from './daily';
import { HELPER_CAP, type HelperKind } from './economy';
import type { GameData } from './game';
import { SPECIES } from './species';

export interface Settings {
  sound: boolean;
  music: boolean;
  haptics: boolean;
}

export interface Stats {
  levelsWon: number;
  hardWon: number;
  babies: number;
  families: number;
  /** Babies brought home per species index. */
  rescued: number[];
  bestCombo: number;
  noHelperWins: number;
  cleanWins: number;
  /** Wins where the waiting spots got down to one free. */
  closeCalls: number;
  /** Hard levels won with 3+ taps to spare. */
  spareHard: number;
  goalsDone: number;
  acornsEarned: number;
  helpersUsed: number;
}

/** What one family (species) wears. Item ids from cosmetics.ts; null = nothing. */
export interface FamilyLook {
  hat: string | null;
  neck: string | null;
  face: string | null;
  cart: string | null;
  tag: string | null;
  /** Shown on its name tag. Kept even if the tag comes off. */
  name: string;
  trail: string | null;
}

export const emptyLook = (): FamilyLook => ({ hat: null, neck: null, face: null, cart: null, tag: null, name: '', trail: 'hearts' });

export interface Profile {
  v: 1;
  /** The level she plays next. */
  level: number;
  acorns: number;
  helpers: Record<HelperKind, number>;
  stats: Stats;
  /** Achievement ids whose reward was collected. */
  collected: string[];
  owned: Record<OwnedKey, string[]>;
  /** One look per species index. */
  looks: FamilyLook[];
  /** Legacy: the one hat every family wore before looks. Only read when migrating. */
  hat?: string | null;
  theme: string;
  notes: { unlocked: string[]; seen: string[] };
  daily: DailyState | null;
  days: DayStreak;
  /** Mechanic and species intro cards already shown. */
  seen: string[];
  settings: Settings;
  /** In-progress level, saved after every move. */
  game: GameData | null;
}

export function defaultProfile(): Profile {
  return {
    v: 1,
    level: 1,
    acorns: 0,
    helpers: { undo: 2, spot: 1, shuffle: 1, lift: 1 },
    stats: {
      levelsWon: 0,
      hardWon: 0,
      babies: 0,
      families: 0,
      rescued: [],
      bestCombo: 0,
      noHelperWins: 0,
      cleanWins: 0,
      closeCalls: 0,
      spareHard: 0,
      goalsDone: 0,
      acornsEarned: 0,
      helpersUsed: 0,
    },
    collected: [],
    owned: { hats: [], neck: [], face: [], cart: [], tags: [], trails: ['hearts'], themes: ['spring'], decor: [] },
    looks: SPECIES.map(emptyLook),
    theme: 'spring',
    notes: { unlocked: [], seen: [] },
    daily: null,
    days: { current: 0, best: 0, last: null },
    seen: [],
    settings: { sound: true, music: true, haptics: true },
    game: null,
  };
}

/** Fills in anything missing from an older or partial save. */
export function mergeProfile(raw: unknown): Profile {
  const base = defaultProfile();
  if (!raw || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return base;
  const p = raw as Partial<Profile>;
  const owned = { ...base.owned, ...p.owned };
  for (const k of Object.keys(base.owned) as OwnedKey[]) if (!Array.isArray(owned[k])) owned[k] = [...base.owned[k]];
  if (!owned.trails.includes('hearts')) owned.trails.unshift('hearts');
  // Before looks, every family wore the one global hat: keep that look.
  const legacyHat = typeof p.hat === 'string' ? p.hat : null;
  const saved = Array.isArray(p.looks) ? p.looks : null;
  const looks = SPECIES.map((_, i) => ({ ...emptyLook(), ...(saved ? saved[i] : { hat: legacyHat }) }));
  const merged: Profile = {
    ...base,
    ...p,
    helpers: { ...base.helpers, ...p.helpers },
    stats: { ...base.stats, ...p.stats },
    owned,
    looks,
    notes: { ...base.notes, ...p.notes },
    days: { ...base.days, ...p.days },
    settings: { ...base.settings, ...p.settings },
  };
  delete merged.hat;
  return merged;
}

export function addHelper(p: Profile, kind: HelperKind, n = 1): number {
  const before = p.helpers[kind];
  p.helpers[kind] = Math.min(HELPER_CAP, before + n);
  return p.helpers[kind] - before;
}

export function addAcorns(p: Profile, n: number): void {
  p.acorns += n;
  p.stats.acornsEarned += n;
}

export const speciesMet = (p: Profile) => p.stats.rescued.filter((n) => n > 0).length;
