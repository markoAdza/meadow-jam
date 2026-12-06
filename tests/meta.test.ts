import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, collect, metricValue, ready } from '../src/game/achievements';
import { SHELVES, SLOTS, type Shelf } from '../src/game/cosmetics';
import { createDaily, extendDayStreak, recordWin, visibleDayStreak } from '../src/game/daily';
import { Game } from '../src/game/game';
import { generateLevel, replayPlan } from '../src/game/generator';
import { NAME_MAX, applyWin, buyHelper, buyItem, cleanName, equip, equipAll, setFamilyName } from '../src/game/meta';
import { defaultProfile, mergeProfile } from '../src/game/profile';
import { NOTES } from '../src/config/personal';

function winLevel(level: number): Game {
  const def = generateLevel(level);
  const g = new Game(def);
  replayPlan(def); // sanity
  for (const pid of def.plan) {
    if (g.s.iced[pid]) g.tap(pid);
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
      const r = a.reward;
      if (r.kind === 'item') expect(SHELVES[r.shelf].items.some((x) => x.id === r.id), `${a.id} → ${r.shelf}:${r.id}`).toBe(true);
    }
    // Achievement-only items are all reachable.
    for (const shelf of Object.keys(SHELVES) as Shelf[]) {
      for (const item of SHELVES[shelf].items.filter((x) => x.price === null)) {
        expect(
          ACHIEVEMENTS.some((a) => a.reward.kind === 'item' && a.reward.shelf === shelf && a.reward.id === item.id),
          `${shelf}:${item.id}`,
        ).toBe(true);
      }
    }
  });

  it('every shelf has unique ids', () => {
    for (const shelf of Object.keys(SHELVES) as Shelf[]) {
      const ids = SHELVES[shelf].items.map((x) => x.id);
      expect(new Set(ids).size, shelf).toBe(ids.length);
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
    expect(buyItem(p, 'hat', 'flower')).toBe('ok');
    expect(p.owned.hats).toContain('flower');
    expect(buyItem(p, 'hat', 'flower')).toBe('owned');
    expect(buyItem(p, 'hat', 'crown')).toBe('unavailable');
    p.acorns = 0;
    expect(buyItem(p, 'theme', 'autumn')).toBe('poor');
    p.acorns = 5000;
    expect(buyItem(p, 'theme', 'autumn')).toBe('ok');
    expect(p.theme).toBe('autumn');
  });

  it('sells every dress-up slot into its own pocket', () => {
    const p = defaultProfile();
    p.acorns = 100_000;
    for (const slot of SLOTS) {
      const first = SHELVES[slot].items.find((x) => x.price !== null && x.price > 0)!;
      expect(buyItem(p, slot, first.id), slot).toBe('ok');
      expect(p.owned[SHELVES[slot].owned]).toContain(first.id);
    }
  });

  it('dresses each family on its own, only in things she owns', () => {
    const p = defaultProfile();
    p.acorns = 1000;
    expect(equip(p, 0, 'hat', 'bow')).toBe(false);
    buyItem(p, 'hat', 'bow');
    buyItem(p, 'neck', 'scarf');
    expect(equip(p, 0, 'hat', 'bow')).toBe(true);
    expect(equip(p, 3, 'neck', 'scarf')).toBe(true);
    expect(p.looks[0]).toMatchObject({ hat: 'bow', neck: null });
    expect(p.looks[3]).toMatchObject({ hat: null, neck: 'scarf' });
    expect(equip(p, 0, 'hat', null)).toBe(true);
    expect(p.looks[0].hat).toBeNull();
    expect(equipAll(p, 'neck', 'scarf')).toBe(true);
    expect(p.looks.every((l) => l.neck === 'scarf')).toBe(true);
    expect(equipAll(p, 'face', 'monocle')).toBe(false);
    // Everyone starts with the free hearts trail.
    expect(p.looks.every((l) => l.trail === 'hearts')).toBe(true);
  });

  it('names a family only when it wears a tag, and keeps names tidy', () => {
    const p = defaultProfile();
    expect(setFamilyName(p, 1, 'Clover')).toBe(false);
    p.owned.tags.push('paper');
    equip(p, 1, 'tag', 'paper');
    expect(setFamilyName(p, 1, `  The   Clover${String.fromCharCode(7)} Gang of Many Bunnies  `)).toBe(true);
    expect(Array.from(p.looks[1].name).length).toBeLessThanOrEqual(NAME_MAX);
    expect(p.looks[1].name.startsWith('The Clover')).toBe(true);
    expect(cleanName('🐰🐰🐰🐰🐰🐰🐰🐰🐰🐰🐰🐰🐰🐰')).toBe('🐰'.repeat(NAME_MAX));
    equip(p, 1, 'tag', null);
    expect(p.looks[1].name).not.toBe(''); // kept for when the tag goes back on
  });

  it("carries an old save's one hat onto every family", () => {
    const p = mergeProfile({ v: 1, acorns: 40, hat: 'straw', owned: { hats: ['straw'], themes: ['spring'], decor: ['pond'] } });
    expect(p.looks.length).toBe(8);
    expect(p.looks.every((l) => l.hat === 'straw' && l.trail === 'hearts' && l.name === '')).toBe(true);
    expect(p.owned).toMatchObject({ hats: ['straw'], decor: ['pond'], neck: [], face: [], cart: [], tags: [], trails: ['hearts'] });
    expect('hat' in p).toBe(false);
    // A save that already has looks keeps them.
    const again = mergeProfile(JSON.parse(JSON.stringify({ ...p, v: 1 })));
    expect(again.looks).toEqual(p.looks);
  });

  it('merges old saves', () => {
    const p = mergeProfile({ v: 1, acorns: 5, stats: { babies: 3 } });
    expect(p.acorns).toBe(5);
    expect(p.stats.babies).toBe(3);
    expect(p.stats.levelsWon).toBe(0);
    expect(mergeProfile('junk').level).toBe(1);
  });
});
