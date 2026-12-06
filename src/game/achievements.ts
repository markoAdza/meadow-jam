/**
 * Achievements: goals to reach, each with a reward she collects.
 * Data-driven: a metric read from the profile, a target, and a reward.
 */
import { DECOR, HATS, THEMES } from './cosmetics';
import type { HelperKind } from './economy';
import { addAcorns, addHelper, speciesMet, type Profile } from './profile';
import { SPECIES } from './species';

export type Category = 'milestone' | 'skill' | 'daily' | 'collection';

export type Reward =
  | { kind: 'acorns'; n: number }
  | { kind: 'helper'; helper: HelperKind; n: number }
  | { kind: 'hat'; id: string }
  | { kind: 'theme'; id: string }
  | { kind: 'decor'; id: string };

export type Metric =
  | 'levelsWon'
  | 'babies'
  | 'hardWon'
  | 'bestCombo'
  | 'noHelperWins'
  | 'cleanWins'
  | 'closeCalls'
  | 'spareHard'
  | 'goalsDone'
  | 'dayStreak'
  | 'speciesMet'
  | 'everyFamily'
  | 'hats'
  | 'decor'
  | 'themes';

export interface Achievement {
  id: string;
  cat: Category;
  title: string;
  text: string;
  metric: Metric;
  target: number;
  reward: Reward;
}

export function metricValue(p: Profile, m: Metric): number {
  const s = p.stats;
  switch (m) {
    case 'dayStreak':
      return p.days.best;
    case 'speciesMet':
      return speciesMet(p);
    case 'everyFamily':
      return SPECIES.length === 0 ? 0 : Math.min(...SPECIES.map((_, i) => s.rescued[i] ?? 0));
    case 'hats':
      return p.owned.hats.length;
    case 'decor':
      return p.owned.decor.length;
    case 'themes':
      return p.owned.themes.length;
    default:
      return s[m];
  }
}

const acorns = (n: number): Reward => ({ kind: 'acorns', n });
const helper = (h: HelperKind, n = 1): Reward => ({ kind: 'helper', helper: h, n });

const fmt = (n: number) => n.toLocaleString('en-US');

export const ACHIEVEMENTS: readonly Achievement[] = [
  // Milestones
  ...(
    [
      [10, 'Finding your feet', acorns(60)],
      [25, 'Meadow regular', helper('lift', 2)],
      [50, 'Halfway to a hundred', { kind: 'decor', id: 'cottage' }],
      [100, 'A hundred homecomings', { kind: 'hat', id: 'crown' }],
      [150, 'Shepherd of the meadow', acorns(400)],
      [250, 'Legend of the lane', { kind: 'theme', id: 'night' }],
      [500, 'Five hundred!', acorns(1500)],
      [1000, 'Forever meadow', acorns(4000)],
    ] as [number, string, Reward][]
  ).map(([n, title, reward]): Achievement => ({
    id: `levels-${n}`,
    cat: 'milestone',
    title,
    text: `Win ${fmt(n)} levels`,
    metric: 'levelsWon',
    target: n,
    reward,
  })),
  ...(
    [
      [50, 'Little helpers', acorns(40)],
      [250, 'Full nest', helper('shuffle', 2)],
      [1000, 'Baby whisperer', acorns(250)],
      [2500, 'Big happy family', helper('spot', 3)],
      [5000, 'Village of babies', acorns(800)],
      [10000, 'Ten thousand smiles', acorns(2000)],
    ] as [number, string, Reward][]
  ).map(([n, title, reward]): Achievement => ({
    id: `babies-${n}`,
    cat: 'milestone',
    title,
    text: `Bring ${fmt(n)} babies home`,
    metric: 'babies',
    target: n,
    reward,
  })),
  ...(
    [
      [1, 'Brave little paw', helper('undo', 2)],
      [10, 'Tough cookie', acorns(200)],
      [25, 'Fearless', { kind: 'theme', id: 'snow' }],
      [50, 'Unshakeable', acorns(800)],
    ] as [number, string, Reward][]
  ).map(([n, title, reward]): Achievement => ({
    id: `hard-${n}`,
    cat: 'milestone',
    title,
    text: n === 1 ? 'Win a hard level' : `Win ${n} hard levels`,
    metric: 'hardWon',
    target: n,
    reward,
  })),

  // Skill
  { id: 'combo-3', cat: 'skill', title: 'In a row', text: 'Make a ×3 family chain', metric: 'bestCombo', target: 3, reward: acorns(50) },
  { id: 'combo-5', cat: 'skill', title: 'Conga line', text: 'Make a ×5 family chain', metric: 'bestCombo', target: 5, reward: helper('lift') },
  { id: 'combo-7', cat: 'skill', title: 'Parade!', text: 'Make a ×7 family chain', metric: 'bestCombo', target: 7, reward: acorns(300) },
  { id: 'clean-5', cat: 'skill', title: 'Gentle touch', text: 'Win 5 levels without a bump', metric: 'cleanWins', target: 5, reward: acorns(50) },
  { id: 'clean-25', cat: 'skill', title: 'Careful planner', text: 'Win 25 levels without a bump', metric: 'cleanWins', target: 25, reward: helper('undo', 3) },
  { id: 'clean-100', cat: 'skill', title: 'Never a bump', text: 'Win 100 levels without a bump', metric: 'cleanWins', target: 100, reward: acorns(600) },
  { id: 'solo-10', cat: 'skill', title: 'On my own', text: 'Win 10 levels without helpers', metric: 'noHelperWins', target: 10, reward: acorns(60) },
  { id: 'solo-50', cat: 'skill', title: 'Self-made', text: 'Win 50 levels without helpers', metric: 'noHelperWins', target: 50, reward: helper('spot', 2) },
  { id: 'solo-200', cat: 'skill', title: 'Who needs help?', text: 'Win 200 levels without helpers', metric: 'noHelperWins', target: 200, reward: acorns(900) },
  { id: 'close-1', cat: 'skill', title: 'Phew!', text: 'Win with just one spot left free', metric: 'closeCalls', target: 1, reward: helper('shuffle') },
  { id: 'close-10', cat: 'skill', title: 'Cool under pressure', text: 'Win 10 times with just one spot free', metric: 'closeCalls', target: 10, reward: acorns(200) },
  { id: 'spare-1', cat: 'skill', title: 'Taps to spare', text: 'Win a hard level with 3 taps left', metric: 'spareHard', target: 1, reward: acorns(80) },
  { id: 'spare-10', cat: 'skill', title: 'Mastermind', text: 'Win 10 hard levels with 3 taps left', metric: 'spareHard', target: 10, reward: { kind: 'hat', id: 'wreath' } },

  // Daily
  { id: 'goals-1', cat: 'daily', title: 'Good start', text: 'Finish a daily goal', metric: 'goalsDone', target: 1, reward: acorns(20) },
  { id: 'goals-10', cat: 'daily', title: 'Goal getter', text: 'Finish 10 daily goals', metric: 'goalsDone', target: 10, reward: helper('lift') },
  { id: 'goals-50', cat: 'daily', title: 'Busy bee', text: 'Finish 50 daily goals', metric: 'goalsDone', target: 50, reward: { kind: 'decor', id: 'rainbow' } },
  { id: 'goals-150', cat: 'daily', title: 'Daily devotion', text: 'Finish 150 daily goals', metric: 'goalsDone', target: 150, reward: acorns(1000) },
  { id: 'days-3', cat: 'daily', title: 'Three in a row', text: 'Finish all daily goals 3 days in a row', metric: 'dayStreak', target: 3, reward: acorns(100) },
  { id: 'days-7', cat: 'daily', title: 'A whole week', text: 'Finish all daily goals 7 days in a row', metric: 'dayStreak', target: 7, reward: helper('spot', 2) },
  { id: 'days-14', cat: 'daily', title: 'Two weeks strong', text: 'Finish all daily goals 14 days in a row', metric: 'dayStreak', target: 14, reward: acorns(500) },
  { id: 'days-30', cat: 'daily', title: 'Month of meadows', text: 'Finish all daily goals 30 days in a row', metric: 'dayStreak', target: 30, reward: acorns(1500) },

  // Collection
  { id: 'meet-4', cat: 'collection', title: 'New friends', text: 'Meet 4 animal families', metric: 'speciesMet', target: 4, reward: acorns(40) },
  { id: 'meet-all', cat: 'collection', title: 'Everyone together', text: `Meet all ${SPECIES.length} animal families`, metric: 'speciesMet', target: SPECIES.length, reward: acorns(300) },
  { id: 'every-100', cat: 'collection', title: 'Fair to all', text: 'Bring 100 babies of every family home', metric: 'everyFamily', target: 100, reward: acorns(800) },
  { id: 'hats-1', cat: 'collection', title: 'Hat on', text: 'Get your first hat', metric: 'hats', target: 1, reward: acorns(40) },
  { id: 'hats-4', cat: 'collection', title: 'Hat rack', text: 'Collect 4 hats', metric: 'hats', target: 4, reward: acorns(150) },
  { id: 'hats-all', cat: 'collection', title: 'Milliner', text: `Collect all ${HATS.length} hats`, metric: 'hats', target: HATS.length, reward: acorns(600) },
  { id: 'decor-3', cat: 'collection', title: 'Homey', text: 'Place 3 decorations at home', metric: 'decor', target: 3, reward: acorns(80) },
  { id: 'decor-8', cat: 'collection', title: 'Garden party', text: 'Place 8 decorations at home', metric: 'decor', target: 8, reward: acorns(300) },
  { id: 'decor-all', cat: 'collection', title: 'Dream meadow', text: 'Finish the whole home meadow', metric: 'decor', target: DECOR.length, reward: acorns(1000) },
  { id: 'themes-3', cat: 'collection', title: 'Change of season', text: 'Own 3 meadow themes', metric: 'themes', target: 3, reward: acorns(200) },
  { id: 'themes-all', cat: 'collection', title: 'All year round', text: `Own all ${THEMES.length} meadow themes`, metric: 'themes', target: THEMES.length, reward: acorns(800) },
];

export const CATEGORY_LABEL: Record<Category, string> = {
  milestone: 'Progress',
  skill: 'Skill',
  daily: 'Daily',
  collection: 'Album',
};

export const isComplete = (p: Profile, a: Achievement) => metricValue(p, a.metric) >= a.target;

/** Finished but not yet collected. */
export function ready(p: Profile): Achievement[] {
  return ACHIEVEMENTS.filter((a) => !p.collected.includes(a.id) && isComplete(p, a));
}

export function rewardText(r: Reward): string {
  switch (r.kind) {
    case 'acorns':
      return `${fmt(r.n)} acorns`;
    case 'helper': {
      const name = { undo: 'Undo', spot: 'Extra spot', shuffle: 'Shuffle', lift: 'Lift out' }[r.helper];
      return r.n > 1 ? `${r.n}× ${name}` : name;
    }
    case 'hat':
      return HATS.find((h) => h.id === r.id)?.name ?? 'A hat';
    case 'theme':
      return THEMES.find((t) => t.id === r.id)?.name ?? 'A theme';
    case 'decor':
      return DECOR.find((d) => d.id === r.id)?.name ?? 'A decoration';
  }
}

/** Gives the reward. Owned cosmetics turn into acorns so nothing is wasted. */
export function grant(p: Profile, r: Reward): void {
  switch (r.kind) {
    case 'acorns':
      addAcorns(p, r.n);
      return;
    case 'helper':
      if (addHelper(p, r.helper, r.n) < r.n) addAcorns(p, 30);
      return;
    case 'hat':
      if (p.owned.hats.includes(r.id)) addAcorns(p, 200);
      else p.owned.hats.push(r.id);
      return;
    case 'theme':
      if (p.owned.themes.includes(r.id)) addAcorns(p, 300);
      else p.owned.themes.push(r.id);
      return;
    case 'decor':
      if (p.owned.decor.includes(r.id)) addAcorns(p, 200);
      else p.owned.decor.push(r.id);
      return;
  }
}

export function collect(p: Profile, id: string): Achievement | null {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a || p.collected.includes(id) || !isComplete(p, a)) return null;
  p.collected.push(id);
  grant(p, a.reward);
  return a;
}
