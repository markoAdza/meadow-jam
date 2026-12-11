# Meadow Jam: project guide for Claude

A cozy jam puzzle with animal families.
- Parents pulling carts are jammed in a meadow. Tap one and, if its way is clear, it walks out to a waiting spot. If it's blocked, it bumps and turns around.
- Babies wait in a line, and the front baby hops into a parked parent of its own species. A full cart walks home.
- Levels are endless and numbered. Every 5th level from 10 is a "hard" level, and every 10th is "very hard" (all but impossible, by request).
- There are no helpers and no undo. If every waiting spot fills up she's stuck and starts the level over.
- From level 100 (`TOUGH_FROM`) the meadow is tough by request: 4 waiting spots, and 3 on hard levels. Levels before 100 have 5 spots.
- Very hard levels (every 10th from 10, `veryHardParams`) have 3 spots and none to spare, a big packed meadow, and no hidden parents or bushes (pure planning). New mechanics are never introduced on them.

It's a personal gift, played on an iPhone as a home-screen PWA served from GitHub Pages. It's the sister game of Mellow (`../mellow-blocks`).
Calm, warm and storybook-like. Never loud or busy.

## Commands
- `npm run dev`: dev server on the LAN (`--host`). On a phone, open `http://<pc-ip>:5173/meadow-jam/`.
- `npm test`: Vitest unit tests for the rules, the generator (levels 1–300 are winnable) and the meta game.
- `npm run typecheck`, `npm run build` (typecheck + Vite build + PWA icons/service worker).
- `npx playwright test`: WebKit at iPhone SE / 15 / 15 Pro Max.
  - Plays levels 1–4 by tapping, then the hard, mechanic, stuck and meta screens.
  - Writes screenshots to `e2e/screens/`. Read them to review visual changes.
- Deploy: push to `main`. `.github/workflows/deploy.yml` tests, builds and publishes to GitHub Pages.

## Architecture
`src/game/` is **pure logic with no DOM**. Unit-test everything here.

| File | Role |
|---|---|
| `grid.ts` | Directions, parent cells and occupancy |
| `species.ts` | The 8 families and their unlock levels |
| `level.ts` | The difficulty curve: `paramsFor(level)`, tiers, `spotsFor`, `MECHANIC_START` |
| `generator.ts` | Builds level N deterministically (see below) |
| `difficulty.ts` | Two stand-in players (`naivePlay`, `carefulPlay`) the generator aims its difficulty with |
| `solver.ts` | Independent DFS, used only by tests |
| `game.ts` | The rules: tap/exit, boarding, combos, ice thawing, events for the view |
| `economy.ts` | Acorn rewards and prices |
| `achievements.ts` | Data-driven goals and their rewards |
| `daily.ts` | 3 seeded goals a day plus the day streak |
| `cosmetics.ts` | Hats, themes and home-meadow decor |
| `profile.ts` | The save shape |
| `meta.ts` | Applying a win, buying things |

How the generator works:
- Scatter parents, then peel out an exit order. That order is "the plan".
- Point facings so the plan works. Then build the baby line from the plan, with at most `window` families "open" at once (`window ≤ spots`; equal on very hard levels).
- Frozen parents thaw when a neighbor walks out, so only parents with a neighbor earlier in the plan are frozen.
- Replay the plan through the real rules as a final check. **Every level is winnable by construction.**
- Build several drafts and keep the one a stand-in player fails closest to the level's target rate: the naive player before 100, the careful one from 100.
  - Very hard levels use the careful player at any level, aim for it never winning, and look through more drafts.
  - Measured (100–200): the careful player fails ~15% of breathers, ~50% of normal levels and ~65% of hard ones. It fails ~99% of very hard levels (10–300).
  - Generation costs ~100ms a level on desktop, so the app prefetches the next level (`prefetch`).

The rest of `src/`:
- `src/render/view.ts`: the board canvas.
  - The logic resolves a tap instantly. The view replays the returned events as a timeline.
  - `ViewHooks.onLand` and `onHome` keep the sounds in sync.
- `src/render/home.ts`: the home meadow (decor and wandering families). `sprites.ts`: procedural animal heads and hats, cached offscreen.
- `src/app.ts`: the controller. Screens, level flow, coach, all sheets and persistence.
- `src/audio/sfx.ts`: all sounds synthesized with Web Audio. `music.ts` plays the optional `public/audio/music.mp3`.
- `src/config/personal.ts`: her name and the unlockable notes (user-edited content).
- Design tokens live in `src/config/theme.ts` (canvas) and `src/styles/main.css` `:root` (DOM). **Keep them in sync.**
- Saves go to localStorage (`meadowjam.profile.v1`), including the in-progress level after every tap. `mergeProfile` must keep old saves loading.
  - Old saves still holding helpers get them back as acorns once (`helperRefund`, shown on the one-time "The meadow got tougher" card).
  - `GameData.tries` counts restarts, for first-try wins.

## Design system ("gouache meadow")
- **Palette:**
  - Base: paper `#F4EFD8` and ink `#2E3A4B`.
  - Accents: honey `#EFB23A`, berry `#C9546C`, leaf `#7FA36B`.
  - Each species is one color plus one silhouette, so it reads without color.
  - Themes (spring, autumn, blossom, snow, night) restyle the meadow. Night is dark, so the HUD ink flips.
- **Type:** Grandstander (display: titles, numbers) and Nunito (UI), both self-hosted. Use tabular numbers.
- **Buttons:** ink-outlined, with a bottom lip that presses down.
- **Copy:** sentence case and plain words. No all-caps labels, no "A · B" meta strings, no arrows in buttons.

## Motion and feel rules (do not break)
- **Durations:** UI motion 120–300ms. Sheets ~460ms. Celebrations ≤ ~1s.
- **No screen shake.** Juice comes from:
  - Parents walking out.
  - Babies hopping in with rising notes.
  - The family-home chime and the combo text.
- Respect `prefers-reduced-motion`. Gate `:hover` behind `(hover: hover) and (pointer: fine)`.
- Use `touch-action: none` on the board only. Don't disable page zoom.
- **Sound:** one AudioContext. Never ramp gain to 0 (use 0.001), and keep gains low. `audioSession.type = 'ambient'` so her own music keeps playing.

## Gotchas
- `base` is `/meadow-jam/` (GitHub Pages). Asset URLs must go through `import.meta.env.BASE_URL`.
- `window.__meadow` (the App) is exposed in dev or with `?e2e`. It has `autoStep()` (plays the plan), `state()` and `debug(patch)`. The e2e test relies on it.
- `[hidden]` is forced to `display:none !important` globally. Don't fight it with a display rule.
- Changing `generator.ts`, `level.ts` or `difficulty.ts` (the careful player picks the drafts) changes level layouts. A test pins levels 1–39. A saved in-progress level carries a layout fingerprint (`levelSig`). If it no longer matches, that level restarts fresh; her level number, acorns and everything else stay.
- Anything in `personal.ts` ships in the public JS bundle and the public repo.
