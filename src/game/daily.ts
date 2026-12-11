/**
 * Three small goals a day plus a day streak. Same date → same goals on any device.
 * Adapted from Mellow's daily goals.
 */
import { DAILY_GOAL_ACORNS } from './economy';
import { Rng, hashString } from './rng';

export type GoalKind = 'babies' | 'families' | 'levels' | 'combo' | 'clean' | 'firstTry' | 'hard';

export type GoalReward = { acorns: number };

export interface DailyGoal {
  kind: GoalKind;
  target: number;
  progress: number;
  reward: GoalReward;
  done: boolean;
}

export interface DailyState {
  date: string;
  goals: DailyGoal[];
  bonusClaimed: boolean;
}

export interface DayStreak {
  current: number;
  best: number;
  last: string | null;
}

interface Template {
  targets: [number, number, number];
  mode: 'sum' | 'max';
}

const TEMPLATES: Record<GoalKind, Template> = {
  babies: { targets: [25, 50, 90], mode: 'sum' },
  families: { targets: [8, 15, 28], mode: 'sum' },
  levels: { targets: [2, 3, 5], mode: 'sum' },
  combo: { targets: [2, 3, 4], mode: 'max' },
  clean: { targets: [1, 2, 3], mode: 'sum' },
  firstTry: { targets: [1, 2, 3], mode: 'sum' },
  hard: { targets: [1, 1, 1], mode: 'sum' },
};

export function goalText(g: Pick<DailyGoal, 'kind' | 'target'>): string {
  const n = g.target;
  switch (g.kind) {
    case 'babies':
      return `Bring ${n} babies home`;
    case 'families':
      return `Send ${n} families home`;
    case 'levels':
      return `Win ${n} levels`;
    case 'combo':
      return `Make a ×${n} family chain`;
    case 'clean':
      return n === 1 ? 'Win a level without a bump' : `Win ${n} levels without a bump`;
    case 'firstTry':
      return n === 1 ? 'Win a level on the first try' : `Win ${n} levels on the first try`;
    case 'hard':
      return 'Win a hard level';
  }
}

export function dateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function previousDateKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d - 1));
}

const COMMON: GoalKind[] = ['babies', 'families', 'levels', 'combo', 'clean', 'firstTry'];

/** Acorns per goal slot: the top goal is the hardest and pays the most. */
const SLOT_ACORNS = [DAILY_GOAL_ACORNS * 2, DAILY_GOAL_ACORNS * 2, DAILY_GOAL_ACORNS * 4];

export function createDaily(date: string, level: number): DailyState {
  const rng = new Rng(hashString(`meadow-jam:${date}`));
  const kinds = rng.shuffle([...COMMON]).slice(0, 3);
  // Hard levels exist from level 10; now and then the top goal asks for one.
  if (level >= 10 && rng.next() < 0.3) kinds[2] = 'hard';
  // Chains need a little experience.
  if (level < 6)
    for (let i = 0; i < 3; i++)
      if (kinds[i] === 'combo') kinds[i] = COMMON.find((k) => k !== 'combo' && !kinds.includes(k)) ?? 'babies';
  return {
    date,
    bonusClaimed: false,
    goals: kinds.map((kind, slot) => ({
      kind,
      target: TEMPLATES[kind].targets[slot],
      progress: 0,
      reward: { acorns: SLOT_ACORNS[slot] },
      done: false,
    })),
  };
}

export interface WinEvent {
  babies: number;
  families: number;
  combo: number;
  clean: boolean;
  firstTry: boolean;
  hard: boolean;
}

function bump(goal: DailyGoal, value: number): boolean {
  if (goal.done || value <= 0) return false;
  goal.progress = TEMPLATES[goal.kind].mode === 'max' ? Math.max(goal.progress, value) : goal.progress + value;
  if (goal.progress >= goal.target) {
    goal.progress = goal.target;
    goal.done = true;
    return true;
  }
  return false;
}

/** Updates progress for a won level. Returns the goals that just got finished. */
export function recordWin(state: DailyState, ev: WinEvent): DailyGoal[] {
  const done: DailyGoal[] = [];
  for (const g of state.goals) {
    const value = {
      babies: ev.babies,
      families: ev.families,
      levels: 1,
      combo: ev.combo,
      clean: ev.clean ? 1 : 0,
      firstTry: ev.firstTry ? 1 : 0,
      hard: ev.hard ? 1 : 0,
    }[g.kind];
    if (bump(g, value)) done.push(g);
  }
  return done;
}

export const allDone = (state: DailyState) => state.goals.every((g) => g.done);

export function extendDayStreak(ds: DayStreak, date: string): DayStreak {
  if (ds.last === date) return ds;
  const current = ds.last === previousDateKey(date) ? ds.current + 1 : 1;
  return { current, best: Math.max(ds.best, current), last: date };
}

export function visibleDayStreak(ds: DayStreak, today: string): number {
  if (!ds.last) return 0;
  if (ds.last === today || ds.last === previousDateKey(today)) return ds.current;
  return 0;
}
