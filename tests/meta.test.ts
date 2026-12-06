import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, collect, metricValue, ready } from '../src/game/achievements';
import { DECOR, HATS, THEMES } from '../src/game/cosmetics';
import { createDaily, extendDayStreak, recordWin, visibleDayStreak } from '../src/game/daily';
import { Game } from '../src/game/game';
import { generateLevel, replayPlan } from '../src/game/generator';
import { applyWin, buyHelper, buyItem } from '../src/game/meta';
import { defaultProfile, mergeProfile } from '../src/game/profile';
import { NOTES } from '../src/config/personal';

function winLevel(level: number): Game {
  const def = generateLevel(level);
  const g = new Game(def);
  replayPlan(def); // sanity
  for (const pid of def.plan) {
    if (g.s.iced[pid]) g.tap(pid);
    if (!g.canLeave(pid)) g.tap(pid);
    g.tap(pid);
  }
  expect(g.s.status).toBe('won');
  return g;
}

describe('winning a level', () => {
  it('pays acorns, moves on, counts babies and unlocks the first note', () => {
    const p = defaultProfile();
    const g = winLevel(1);
    const r = applyWin(p, g, '2026-12-06');
    expect(p.level).toBe(2);
    expect(p.acorns).toBeGreaterThan(0);
    expect(p.acorns).toBe(r.reward.total + r.dailyDone.reduce((a, d) => a + ('acorns' in d.reward ? d.reward.acorns : 0), 0) + r.dailyBonus);
    expect(p.stats.babies).toBe(g.def.queue.length);
    expect(r.notes.map((n) => n.id)).toEqual(['n1']);
    expect(NOTES[0].body).toBe('Lets go Champ!');
    expect(p.daily?.date).toBe('2026-12-06');
  });

  it('pays double plus spare taps on hard levels', () => {
    const p = defaultProfile();
    const g = winLevel(10);
    const r = applyWin(p, g, '2026-12-06');
    expect(r.reward.hard).toBe(r.reward.base);
    expect(r.reward.spare).toBe((g.tapsLeft ?? 0) * 3);
    expect(p.stats.hardWon).toBe(1);
  });
});

describe('achievements', () => {
  it('have unique ids and real reward items', () => {
    const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
    expect(ids.size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) {
      if (a.reward.kind === 'hat') expect(HATS.some((h) => h.id === (a.reward as { id: string }).id)).toBe(true);
      if (a.reward.kind === 'theme') expect(THEMES.some((h) => h.id === (a.reward as { id: string }).id)).toBe(true);
      if (a.reward.kind === 'decor') expect(DECOR.some((h) => h.id === (a.reward as { id: string }).id)).toBe(true);
    }
    // Achievement-only items are all reachable.
    for (const list of [HATS, THEMES, DECOR]) {
      for (const item of list.filter((x) => x.price === null)) {
        expect(ACHIEVEMENTS.some((a) => 'id' in a.reward && a.reward.id === item.id), item.id).toBe(true);
      }
    }
  });

  it('become ready and are collected once', () => {
    const p = defaultProfile();
    p.stats.levelsWon = 10;
    expect(ready(p).map((a) => a.id)).toContain('levels-10');
    const before = p.acorns;
    expect(collect(p, 'levels-10')).not.toBeNull();
    expect(p.acorns).toBe(before + 60);
    expect(collect(p, 'levels-10')).toBeNull();
    expect(ready(p).map((a) => a.id)).not.toContain('levels-10');
  });

  it('turns a duplicate cosmetic into acorns', () => {
    const p = defaultProfile();
    p.stats.levelsWon = 100;
    p.owned.hats.push('crown');
    const before = p.acorns;
    collect(p, 'levels-100');
    expect(p.owned.hats.filter((h) => h === 'crown').length).toBe(1);
    expect(p.acorns).toBe(before + 200);
  });

  it('reads collection metrics from the profile', () => {
    const p = defaultProfile();
    p.stats.rescued = [5, 0, 3];
    expect(metricValue(p, 'speciesMet')).toBe(2);
    expect(metricValue(p, 'themes')).toBe(1);
  });
});

describe('daily goals', () => {
  it('are the same for the same date and progress with wins', () => {
    const a = createDaily('2026-12-06', 20);
    expect(createDaily('2026-12-06', 20)).toEqual(a);
    const ev = { babies: 200, families: 50, combo: 9, clean: true, noHelper: true, hard: true };
    for (let i = 0; i < 6; i++) recordWin(a, ev);
    expect(a.goals.every((g) => g.done)).toBe(true);
  });

  it('keeps a day streak', () => {
    let ds = { current: 0, best: 0, last: null as string | null };
    ds = extendDayStreak(ds, '2026-12-05');
    ds = extendDayStreak(ds, '2026-12-06');
    expect(ds.current).toBe(2);
    expect(visibleDayStreak(ds, '2026-12-07')).toBe(2);
    expect(visibleDayStreak(ds, '2026-12-09')).toBe(0);
  });
});

describe('shop', () => {
  it('sells helpers and items for acorns', () => {
    const p = defaultProfile();
    expect(buyHelper(p, 'undo')).toBe('poor');
    p.acorns = 1000;
    expect(buyHelper(p, 'undo')).toBe('ok');
    expect(p.helpers.undo).toBe(3);
    expect(buyItem(p, 'hats', 'flower')).toBe('ok');
    expect(p.hat).toBe('flower');
    expect(buyItem(p, 'hats', 'flower')).toBe('owned');
    expect(buyItem(p, 'hats', 'crown')).toBe('unavailable');
  });

  it('merges old saves', () => {
    const p = mergeProfile({ v: 1, acorns: 5, stats: { babies: 3 } });
    expect(p.acorns).toBe(5);
    expect(p.stats.babies).toBe(3);
    expect(p.stats.levelsWon).toBe(0);
    expect(mergeProfile('junk').level).toBe(1);
  });
});
