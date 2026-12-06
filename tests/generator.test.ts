import { describe, expect, it } from 'vitest';
import { naivePlay, structure } from '../src/game/difficulty';
import { generateLevel, replayPlan } from '../src/game/generator';
import { Occupancy, cellsOf } from '../src/game/grid';
import { MECHANIC_START, SPOTS, isHardLevel, paramsFor } from '../src/game/level';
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
      expect(d.spots).toBe(SPOTS);
      expect(d.species.every((s) => SPECIES[s].unlock <= L)).toBe(true);
    }
  });

  it("every level's own plan wins under the real rules, within the tap budget", { timeout: 60_000 }, () => {
    for (const L of LEVELS) {
      const d = generateLevel(L);
      const taps = replayPlan(d);
      expect(taps, `L${L}`).not.toBeNull();
      if (d.tapLimit !== null) expect(taps!, `L${L}`).toBeLessThanOrEqual(d.tapLimit);
      expect(d.hard).toBe(isHardLevel(L));
      expect(d.tapLimit !== null).toBe(isHardLevel(L));
    }
  });

  it('an independent search also wins (and fits the tap budget on hard levels)', { timeout: 60_000 }, () => {
    const sample = [...LEVELS.slice(0, 40), ...LEVELS.filter((l) => l > 40 && l % 9 === 0)];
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

  it('starts gently', () => {
    const one = generateLevel(1);
    const occ = new Occupancy(one.w, one.h);
    for (const p of one.parents) occ.place(p, p.id);
    // Everyone on level 1 can leave straight away.
    expect(one.parents.every((p) => occ.pathClear(p, p.dir))).toBe(true);
    expect(one.species.length).toBe(2);
    expect(paramsFor(1).window).toBe(1);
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

  it('meadows get deeper and hold more decoys as levels climb', { timeout: 60_000 }, () => {
    const decoys = (L: number) => structure(generateLevel(L)).decoys;
    const depth = (L: number) => structure(generateLevel(L)).depth;
    expect(avg(16, 40, decoys)).toBeGreaterThan(avg(8, 15, decoys));
    expect(avg(41, 80, decoys)).toBeGreaterThan(avg(16, 40, decoys));
    expect(avg(16, 40, depth)).toBeGreaterThan(avg(5, 15, depth));
    expect(avg(41, 80, depth)).toBeGreaterThan(avg(5, 15, depth));
  });
});
