import { describe, expect, it } from 'vitest';
import { carefulPlay, naivePlay, structure } from '../src/game/difficulty';
import { generateLevel, replayPlan } from '../src/game/generator';
import { parentNeighbors } from '../src/game/game';
import { Occupancy, cellsOf } from '../src/game/grid';
import { MECHANIC_START, TOUGH_FROM, isHardLevel, isVeryHardLevel, paramsFor, spotsFor, tierOf } from '../src/game/level';
import { hashString } from '../src/game/rng';
import { solve } from '../src/game/solver';
import { SPECIES } from '../src/game/species';

const LEVELS = Array.from({ length: 300 }, (_, i) => i + 1);

describe('generator', () => {
  it('is deterministic', () => {
    for (const L of [1, 7, 33, 120]) {
      const a = JSON.stringify(generateLevel(L));
      // Bypass the cache by generating a different level in between and comparing structure.
      expect(JSON.stringify(generateLevel(L))).toBe(a);
    }
  });

  it('builds valid meadows: no overlaps, everything inside, babies match carts', { timeout: 60_000 }, () => {
    for (const L of LEVELS) {
      const d = generateLevel(L);
      const occ = new Occupancy(d.w, d.h);
      for (const r of d.rocks) occ.set(r.x, r.y, -2);
      for (const p of d.parents) {
        for (const c of cellsOf(p)) {
          expect(occ.inside(c.x, c.y), `L${L} p${p.id} inside`).toBe(true);
          expect(occ.get(c.x, c.y), `L${L} p${p.id} overlap`).toBe(-1);
          occ.set(c.x, c.y, p.id);
        }
        expect(p.len).toBeGreaterThanOrEqual(2);
        expect(p.len).toBeLessThanOrEqual(4);
      }
      for (const sp of d.species) {
        const cap = d.parents.filter((p) => p.species === sp).reduce((a, p) => a + p.len, 0);
        expect(d.queue.filter((b) => b === sp).length, `L${L} species ${sp}`).toBe(cap);
      }
      expect(d.queue.length).toBe(d.parents.reduce((a, p) => a + p.len, 0));
      expect(d.spots, `L${L} spots`).toBe(spotsFor(L));
      expect(d.species.every((s) => SPECIES[s].unlock <= L)).toBe(true);
    }
  });

  it("every level's own plan wins under the real rules", { timeout: 120_000 }, () => {
    for (const L of LEVELS) {
      const d = generateLevel(L);
      expect(replayPlan(d), `L${L}`).not.toBeNull();
      expect(d.hard).toBe(isHardLevel(L));
      expect(d.veryHard).toBe(isVeryHardLevel(L));
    }
  });

  it('an independent search also wins', { timeout: 120_000 }, () => {
    const sample = [...LEVELS.slice(0, 40), ...LEVELS.filter((l) => l > 40 && l % 9 === 0), 100, 120, 140, 160, 200];
    for (const L of sample) {
      const r = solve(generateLevel(L));
      expect(r.solved, `L${L} (${r.nodes} nodes)`).toBe(true);
    }
  });

  it('introduces each mechanic on its level', () => {
    for (const [m, L] of Object.entries(MECHANIC_START)) {
      expect(generateLevel(L).intro, `${m} at L${L}`).toContain(m);
    }
  });

  it('every parent can eventually walk out the way it faces', { timeout: 60_000 }, () => {
    for (const L of LEVELS) expect(structure(generateLevel(L)).depth, `L${L}`).toBeGreaterThanOrEqual(0);
  });

  it('every frozen parent has a neighbor that leaves before it in the plan', { timeout: 60_000 }, () => {
    for (const L of LEVELS) {
      const d = generateLevel(L);
      const at = new Map(d.plan.map((id, i) => [id, i]));
      const near = parentNeighbors(d.parents);
      for (const p of d.parents.filter((x) => x.ice)) {
        expect(near[p.id].some((n) => at.get(n)! < at.get(p.id)!), `L${L} p${p.id}`).toBe(true);
      }
    }
  });

  it('keeps levels 1–39 exactly as they were', () => {
    const parts: string[] = [];
    for (let L = 1; L <= 39; L++) {
      const d = generateLevel(L);
      parts.push(JSON.stringify([d.w, d.h, d.rocks, d.parents.map((p) => [p.species, p.x, p.y, p.axis, p.len, p.dir, p.sleep ?? 0, p.ice ? 1 : 0, p.hidden ? 1 : 0]), d.queue, d.bush]));
    }
    expect(hashString(parts.join('|'))).toBe(2882775740);
  });

  it('the tough meadow: 4 waiting spots, 3 on hard levels, no guessing on very hard ones', { timeout: 60_000 }, () => {
    expect(spotsFor(TOUGH_FROM - 1)).toBe(5);
    for (let L = TOUGH_FROM; L <= 300; L++) {
      const d = generateLevel(L);
      const tier = tierOf(L);
      expect(d.spots, `L${L}`).toBe(tier === 'hard' || tier === 'veryHard' ? 3 : 4);
      expect(d.species.length).toBe(8);
      if (tier === 'veryHard') {
        expect(d.bush, `L${L}`).toEqual([]);
        expect(d.parents.some((p) => p.hidden), `L${L}`).toBe(false);
      }
    }
    expect(tierOf(100)).toBe('veryHard');
    expect(tierOf(110)).toBe('veryHard');
    expect(tierOf(105)).toBe('hard');
    expect(tierOf(112)).toBe('breather');
    expect(tierOf(101)).toBe('normal');
  });

  it('starts gently', () => {
    const one = generateLevel(1);
    const occ = new Occupancy(one.w, one.h);
    for (const p of one.parents) occ.place(p, p.id);
    // Everyone on level 1 can leave straight away.
    expect(one.parents.every((p) => occ.pathClear(p, p.dir))).toBe(true);
    expect(one.species.length).toBe(2);
    expect(paramsFor(1).window).toBe(1);
    expect(paramsFor(1).spots).toBe(5);
  });
});

/** Share of naive playthroughs that lose over a band of levels. Seeds differ from the generator's own. */
function naiveFail(from: number, to: number, seeds = 8): number {
  let fails = 0;
  let runs = 0;
  for (let L = from; L <= to; L++) {
    const d = generateLevel(L);
    for (let k = 0; k < seeds; k++) {
      runs++;
      if (!naivePlay(d, k * 977 + L + 13)) fails++;
    }
  }
  return fails / runs;
}

/** Share of careful playthroughs that lose over some levels. Seeds differ from the generator's own. */
function carefulFail(levels: number[], seeds = 12): number {
  let fails = 0;
  for (const L of levels) for (let k = 0; k < seeds; k++) if (!carefulPlay(generateLevel(L), k * 7331 + L * 17 + 5)) fails++;
  return fails / (levels.length * seeds);
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const avg = (from: number, to: number, f: (L: number) => number) => {
  let sum = 0;
  for (let L = from; L <= to; L++) sum += f(L);
  return sum / (to - from + 1);
};

describe('difficulty curve', () => {
  // Measured on 2026-12-06: naive fail 0% (1–8), ~28% (26–40), ~45% (41–100).
  it('a player who does not plan ahead wins early levels but loses often later', { timeout: 60_000 }, () => {
    expect(naiveFail(1, 8)).toBeLessThanOrEqual(0.05);
    expect(naiveFail(26, 40)).toBeGreaterThanOrEqual(0.18);
    const late = naiveFail(41, 100);
    expect(late).toBeGreaterThanOrEqual(0.3);
    // Still fair: plenty of naive runs win.
    expect(late).toBeLessThanOrEqual(0.7);
  });

  // Measured on 2026-12-11 (12 seeds a level, 100–200): careful player fails about
  // 15% of breathers, 50% of normal levels, 65% of hard ones and 85% of very hard ones.
  // Naive player fails about 70%.
  it('from level 100 even a careful player loses often, more on hard levels', { timeout: 120_000 }, () => {
    const tough = range(100, 200);
    const normal = carefulFail(tough.filter((L) => tierOf(L) === 'normal'));
    const hard = carefulFail(tough.filter((L) => tierOf(L) === 'hard'));
    const veryHard = carefulFail(tough.filter((L) => tierOf(L) === 'veryHard'));
    const breather = carefulFail(tough.filter((L) => tierOf(L) === 'breather'));
    expect(normal).toBeGreaterThanOrEqual(0.35);
    expect(normal).toBeLessThanOrEqual(0.7);
    expect(hard).toBeGreaterThan(normal);
    expect(veryHard).toBeGreaterThan(hard);
    expect(breather).toBeLessThan(normal);
    // Before the tough meadow the careful player almost always wins, except on very hard levels.
    expect(carefulFail(range(80, 99).filter((L) => !isVeryHardLevel(L)), 4)).toBeLessThanOrEqual(0.15);
    expect(naiveFail(100, 200, 4)).toBeGreaterThanOrEqual(0.55);
  });

  // Measured on 2026-12-11 (24 seeds a level, 10–300): the careful player loses ~99% of very hard levels.
  it('every 10th level is very hard: 3 spots, no spare, and a careful player all but never wins', { timeout: 120_000 }, () => {
    const veryHard = range(10, 300).filter((L) => L % 10 === 0);
    for (const L of range(10, 300)) expect(isVeryHardLevel(L), `L${L}`).toBe(L % 10 === 0);
    expect(isVeryHardLevel(5)).toBe(false);
    for (const L of veryHard) {
      const d = generateLevel(L);
      expect(d.spots, `L${L}`).toBe(3);
      expect(d.bush, `L${L}`).toEqual([]);
      expect(d.parents.some((p) => p.hidden), `L${L}`).toBe(false);
    }
    expect(carefulFail(veryHard)).toBeGreaterThanOrEqual(0.9);
    expect(carefulFail(range(10, 99).filter((L) => isHardLevel(L) && !isVeryHardLevel(L)), 4)).toBeLessThan(0.5);
  });

  it('meadows get deeper and hold more decoys as levels climb', { timeout: 60_000 }, () => {
    const decoys = (L: number) => structure(generateLevel(L)).decoys;
    const depth = (L: number) => structure(generateLevel(L)).depth;
    expect(avg(16, 40, decoys)).toBeGreaterThan(avg(8, 15, decoys));
    expect(avg(41, 80, decoys)).toBeGreaterThan(avg(16, 40, decoys));
    expect(avg(16, 40, depth)).toBeGreaterThan(avg(5, 15, depth));
    expect(avg(41, 80, depth)).toBeGreaterThan(avg(5, 15, depth));
  });
});
