import { expect, test, type Page } from '@playwright/test';

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screens/${test.info().project.name}-${name}.png` });

/* eslint-disable @typescript-eslint/no-explicit-any */
const state = (page: Page) => page.evaluate(() => (window as any).__meadow.state);

/** Screen point of a parent's head on the board. */
async function clickParent(page: Page, pid: number): Promise<void> {
  const pt = await page.evaluate((id) => {
    const app = (window as any).__meadow;
    const c = app.view.parentCenter(id);
    const r = document.getElementById('board')!.getBoundingClientRect();
    return { x: r.left + c.x, y: r.top + c.y };
  }, pid);
  await page.mouse.click(pt.x, pt.y);
}

/** Next parent of the level's own winning plan (still in the meadow). */
const planPid = (page: Page) =>
  page.evaluate(() => {
    const g = (window as any).__meadow.game;
    if (!g || g.s.status !== 'play') return null;
    for (const pid of g.def.plan) if (g.s.inJam[pid]) return pid as number;
    return null;
  });

/** Plays the current level to the end by tapping real screen positions. */
async function playLevel(page: Page, gap = 120): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const pid = await planPid(page);
    if (pid === null) break;
    await clickParent(page, pid);
    await page.waitForTimeout(gap);
  }
  await expect.poll(async () => (await state(page)).status, { timeout: 8000 }).toBe('won');
  await expect.poll(async () => (await state(page)).sheet, { timeout: 8000 }).toBe(true);
}

async function jumpTo(page: Page, level: number): Promise<void> {
  await page.evaluate((l) => {
    const app = (window as any).__meadow;
    app.debug({ level: l, game: null });
    app.startLevel(l);
  }, level);
  await page.waitForTimeout(500);
}

async function dismissDialogs(page: Page): Promise<void> {
  for (let i = 0; i < 4; i++) {
    const btn = page.getByRole('button', { name: 'Got it' });
    if (!(await btn.isVisible().catch(() => false))) break;
    await btn.click();
    await page.waitForTimeout(350);
  }
}

test('full flow with screenshots', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('./?e2e');
  await page.waitForTimeout(1500);
  await shot(page, '01-home-fresh');

  await page.getByRole('button', { name: /Play level 1/ }).click();
  await page.waitForTimeout(900);
  await shot(page, '02-level1');

  // Level 1, tapped like a person would.
  const first = await planPid(page);
  await clickParent(page, first!);
  await page.waitForTimeout(260);
  await shot(page, '03-level1-moving');
  await playLevel(page);
  await page.waitForTimeout(500);
  await shot(page, '04-win-level1');

  // First note: "Lets go Champ!"
  await page.getByRole('button', { name: 'Read your note' }).click();
  await page.waitForTimeout(500);
  await expect(page.locator('.note-card')).toHaveText('Lets go Champ!');
  await shot(page, '05-note');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForTimeout(800);

  // Levels 2–4: blocking, matching, turning around.
  for (const L of [2, 3, 4]) {
    expect((await state(page)).level).toBe(L);
    await dismissDialogs(page);
    if (L === 4) await shot(page, '06-level4-turn');
    await playLevel(page, 90);
    await page.getByRole('button', { name: `Play level ${L + 1}` }).click();
    await page.waitForTimeout(700);
  }

  // A mid level, mid-way.
  await jumpTo(page, 12);
  await dismissDialogs(page);
  for (let i = 0; i < 5; i++) {
    const pid = await planPid(page);
    if (pid === null) break;
    await clickParent(page, pid);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(200);
  await shot(page, '07-level12-busy');
  await page.waitForTimeout(1600);
  await shot(page, '08-level12-settled');

  // First hard level: intro card, then the tap budget.
  await jumpTo(page, 10);
  await shot(page, '09-hard-intro');
  await dismissDialogs(page);
  await shot(page, '10-hard-level');
  await playLevel(page, 90);
  await shot(page, '11-hard-win');

  // Each later mechanic's first level.
  for (const [L, name] of [
    [15, 'hidden'],
    [22, 'sleepy'],
    [30, 'bushes'],
    [40, 'ice'],
    [120, 'late'],
  ] as [number, string][]) {
    await jumpTo(page, L);
    if (L !== 120) await shot(page, `12-${name}-intro`);
    await dismissDialogs(page);
    await page.waitForTimeout(300);
    await shot(page, `13-${name}-board`);
  }

  // Get stuck on purpose: keep sending out parents nobody in front needs.
  await jumpTo(page, 25);
  await dismissDialogs(page);
  for (let i = 0; i < 40; i++) {
    const pid = await page.evaluate(() => {
      const g = (window as any).__meadow.game;
      if (g.s.status !== 'play') return null;
      const occ = g.occupancy();
      const need = new Set(g.s.queue.slice(g.s.qi, g.s.qi + 6));
      const free = g.def.parents.filter((p: any) => g.s.inJam[p.id] && !g.asleep(p.id) && occ.pathClear(p, g.s.dirs[p.id]));
      const bad = free.find((p: any) => !need.has(p.species)) ?? free[0] ?? g.def.parents.find((p: any) => g.s.inJam[p.id] && !g.asleep(p.id));
      return bad ? bad.id : null;
    });
    if (pid === null) break;
    await clickParent(page, pid);
    await page.waitForTimeout(100);
  }
  await expect.poll(async () => (await state(page)).sheet, { timeout: 8000 }).toBe(true);
  await shot(page, '14-stuck');
  const extra = page.locator('#sheets').getByRole('button', { name: /Extra spot/ });
  if (await extra.isVisible()) {
    await extra.click();
    await page.waitForTimeout(700);
    await shot(page, '15-extra-spot');
  }

  // Meta screens.
  await page.evaluate(() => {
    const app = (window as any).__meadow;
    app.sheets.close();
    app.debug({ acorns: 1840, owned: { hats: ['flower', 'bow'], themes: ['spring', 'autumn'], decor: ['flowers', 'pond', 'bench', 'swing', 'windmill', 'cottage'] }, hat: 'bow' });
    app.p.stats.levelsWon = 26;
    app.p.stats.babies = 640;
    app.p.stats.rescued = [140, 120, 100, 80, 60, 50, 40, 0];
    app.p.stats.bestCombo = 4;
    app.goHome();
  });
  await page.waitForTimeout(1200);
  await shot(page, '16-home-decorated');

  await page.locator('#nav-achievements').click();
  await page.waitForTimeout(600);
  await shot(page, '17-achievements');
  await page.locator('#sheets').getByRole('button', { name: 'Collect', exact: true }).first().click({ timeout: 6000 });
  await page.waitForTimeout(500);
  await shot(page, '18-achievement-collected');

  await page.evaluate(() => (window as any).__meadow.openShop('hats'));
  await page.waitForTimeout(600);
  await shot(page, '19-shop-hats');
  await page.evaluate(() => (window as any).__meadow.openShop('decor'));
  await page.waitForTimeout(600);
  await shot(page, '20-shop-home');
  await page.evaluate(() => (window as any).__meadow.openAlbum());
  await page.waitForTimeout(600);
  await shot(page, '21-families');
  await page.evaluate(() => (window as any).__meadow.openNotes());
  await page.waitForTimeout(600);
  await shot(page, '22-notes');

  // Night theme on the board.
  await page.evaluate(() => {
    const app = (window as any).__meadow;
    app.sheets.close();
    app.debug({ theme: 'night' });
  });
  await jumpTo(page, 33);
  await dismissDialogs(page);
  await page.waitForTimeout(400);
  await shot(page, '23-night');

  expect(errors).toEqual([]);
});
