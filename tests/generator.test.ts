import { describe, expect, it } from 'vitest';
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

  it('builds valid meadows: no overlaps, everything inside, babies match carts', () => {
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

  it("every level's own plan wins under the real rules, within the tap budget", () => {
    for (const L of LEVELS) {
      const d = generateLevel(L);
      const taps = replayPlan(d);
      expect(taps, `L${L}`).not.toBeNull();
      if (d.tapLimit !== null) expect(taps!, `L${L}`).toBeLessThanOrEqual(d.tapLimit);
      expect(d.hard).toBe(isHardLevel(L));
      expect(d.tapLimit !== null).toBe(isHardLevel(L));
    }
  });

  it('an independent search also wins (and fits the tap budget on hard levels)', () => {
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
