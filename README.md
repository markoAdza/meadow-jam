# Meadow Jam

A cozy puzzle about animal families.

Parents pulling little carts are jammed in a meadow:
- Tap one to send it out to a waiting spot. If something's in the way, it bumps and turns around.
- Babies hop into a parked parent of their own kind.
- A full family walks home.

The levels never end. Along the way there are achievements, daily goals, acorns to spend, hats, themes and a home meadow to decorate.

## Make it yours
1. Open `src/config/personal.ts`.
   - `HER_NAME` is her name.
   - There are 10 notes. Each unlocks after a number of won levels (1, 5, 10, 20, 35, 50, 75, 100, 150, 250).
   - Everything in `[square brackets]` is a placeholder for your own words.
2. (Optional) Add music.
   - Save a calm track as `public/audio/music.mp3`.
   - The Music toggle switches on by itself once the file exists.

Everything in `personal.ts` is public: it ships in the app and in this repo.

## Run it
```bash
npm install
npm run dev     # then open the printed Network URL on a phone on the same Wi-Fi
npm test        # rules, generator and meta tests
npm run build   # production build in dist/
npx playwright test   # plays it on iPhone-sized WebKit and saves screenshots to e2e/screens/
```

## Put it on her iPhone
1. Push to `main`. GitHub Actions builds and deploys to `https://markoadza.github.io/meadow-jam/`.
2. On the iPhone, open that link in **Safari**.
3. Tap **Share**, then **Add to Home Screen**.

It now opens full-screen like an app, works offline and remembers her progress. Updates arrive on their own the next time she opens it with internet.
