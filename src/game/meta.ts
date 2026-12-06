/** What happens to the profile around a level: winning, daily goals, notes, and the shop. */
import { NOTES, type PersonalNote } from '../config/personal';
import { ready, type Achievement } from './achievements';
import { SHELVES, type Shelf, type Slot } from './cosmetics';
import { allDone, createDaily, extendDayStreak, recordWin, type DailyGoal } from './daily';
import { DAILY_BONUS_ACORNS, HELPER_CAP, HELPER_PRICE, levelReward, type HelperKind, type WinSummary } from './economy';
import type { Game } from './game';
import { addAcorns, addHelper, type Profile } from './profile';

export interface WinReport {
  level: number;
  reward: WinSummary;
  dailyDone: DailyGoal[];
  dailyBonus: number;
  notes: PersonalNote[];
  achievements: Achievement[];
  babies: number;
}

export function ensureDaily(p: Profile, today: string): void {
  if (!p.daily || p.daily.date !== today) p.daily = createDaily(today, p.level);
}

export function grantGoal(p: Profile, g: DailyGoal): void {
  if ('helper' in g.reward) {
    if (addHelper(p, g.reward.helper) === 0) addAcorns(p, 30);
  } else addAcorns(p, g.reward.acorns);
}

export function applyWin(p: Profile, game: Game, today: string): WinReport {
  const def = game.def;
  const s = game.s;
  const before = new Set(ready(p).map((a) => a.id));

  const reward = levelReward(def, s.bonus, game.tapsLeft);
  addAcorns(p, reward.total);

  const st = p.stats;
  const babies = game.rescued.reduce((a, n) => a + (n ?? 0), 0);
  st.levelsWon++;
  if (def.hard) st.hardWon++;
  st.babies += babies;
  st.families += def.parents.length;
  game.rescued.forEach((n, i) => {
    if (n) st.rescued[i] = (st.rescued[i] ?? 0) + n;
  });
  for (let i = 0; i < st.rescued.length; i++) st.rescued[i] ??= 0;
  st.bestCombo = Math.max(st.bestCombo, s.maxCombo);
  if (game.helpersUsed === 0) st.noHelperWins++;
  if (s.bumps === 0) st.cleanWins++;
  if (s.minFree <= 1) st.closeCalls++;
  if (def.hard && (game.tapsLeft ?? 0) >= 3) st.spareHard++;
  st.helpersUsed += game.helpersUsed;

  ensureDaily(p, today);
  const dailyDone = recordWin(p.daily!, {
    babies,
    families: def.parents.length,
    combo: s.maxCombo,
    clean: s.bumps === 0,
    noHelper: game.helpersUsed === 0,
    hard: def.hard,
  });
  for (const g of dailyDone) {
    st.goalsDone++;
    grantGoal(p, g);
  }
  let dailyBonus = 0;
  if (allDone(p.daily!) && !p.daily!.bonusClaimed) {
    p.daily!.bonusClaimed = true;
    dailyBonus = DAILY_BONUS_ACORNS;
    addAcorns(p, dailyBonus);
    p.days = extendDayStreak(p.days, today);
  }

  const notes = NOTES.filter((n) => n.wins <= st.levelsWon && !p.notes.unlocked.includes(n.id));
  for (const n of notes) p.notes.unlocked.push(n.id);

  p.level = def.level + 1;
  p.game = null;

  const achievements = ready(p).filter((a) => !before.has(a.id));
  return { level: def.level, reward, dailyDone, dailyBonus, notes, achievements, babies };
}

// ───────── shop ─────────

export type BuyResult = 'ok' | 'poor' | 'owned' | 'full' | 'unavailable';

function pay(p: Profile, price: number): boolean {
  if (p.acorns < price) return false;
  p.acorns -= price;
  return true;
}

export function buyHelper(p: Profile, kind: HelperKind): BuyResult {
  if (p.helpers[kind] >= HELPER_CAP) return 'full';
  if (!pay(p, HELPER_PRICE[kind])) return 'poor';
  addHelper(p, kind);
  return 'ok';
}

export function buyItem(p: Profile, shelf: Shelf, id: string): BuyResult {
  const { items, owned } = SHELVES[shelf];
  const item = items.find((x) => x.id === id);
  if (!item || item.price === null) return 'unavailable';
  if (p.owned[owned].includes(id)) return 'owned';
  if (!pay(p, item.price)) return 'poor';
  p.owned[owned].push(id);
  if (shelf === 'theme') p.theme = id;
  return 'ok';
}

export const owns = (p: Profile, shelf: Shelf, id: string): boolean => p.owned[SHELVES[shelf].owned].includes(id);

/** Puts an owned item on one family (null takes it off). */
export function equip(p: Profile, species: number, slot: Slot, id: string | null): boolean {
  const look = p.looks[species];
  if (!look) return false;
  if (id !== null && !owns(p, slot, id)) return false;
  look[slot] = id;
  return true;
}

/** Dresses every family the same in this slot. */
export function equipAll(p: Profile, slot: Slot, id: string | null): boolean {
  if (id !== null && !owns(p, slot, id)) return false;
  for (const look of p.looks) look[slot] = id;
  return true;
}

export const NAME_MAX = 12;

/** Trims and shortens a family name; drops control characters. */
export function cleanName(raw: string): string {
  const visible = Array.from(raw).filter((ch) => (ch.codePointAt(0) ?? 0) >= 32 && ch.codePointAt(0) !== 127);
  const flat = visible.join('').replace(/\s+/g, ' ').trim();
  return Array.from(flat).slice(0, NAME_MAX).join('').trim();
}

/** Names a family. Its name shows on its tag, so it needs to wear one. */
export function setFamilyName(p: Profile, species: number, raw: string): boolean {
  const look = p.looks[species];
  if (!look || look.tag === null) return false;
  look.name = cleanName(raw);
  return true;
}
