# 🏝️ Shipwrecked

An island survival game built with **Astro Islands**: three islands, three UI frameworks, one shared game.

**Play it:** https://YOUR-PROJECT.vercel.app  <!-- TODO: replace after deploying -->

---

## The game

A ship has wrecked. Four survivors wash ashore across three islands, and the monsoon arrives in **40 days**.

- Assign each survivor a job: 🪓 **wood**, 🍌 **food** or 🔨 **raft**.
- Everyone eats every day. Hungry survivors get weak, then die.
- Each island has a button you can press twice a day: **Chop**, **Gather**, **Hammer**.
- Storms, supply crates, fevers, termites, calm seas and a stray castaway make every run different.
- **Win:** finish the 140-plank raft. **Lose:** everyone starves, or the monsoon arrives first.

A typical run lasts about 3 minutes. Press <kbd>Space</kbd> to play or pause and <kbd>R</kbd> to restart. Add `?seed=123` to the URL to replay the same run.

## Islands

| Island | Framework | Directive | Why this directive | Player job |
|---|---|---|---|---|
| 🌲 Forest | React | `client:load` | Needed immediately: you plan jobs before pressing Play | Assign jobs, chop wood |
| 🌴 Farm | Vue 3 | `client:visible` | Below the fold on phones; load its JS only when seen | Gather food, watch the food supply |
| ⚓ Harbor | Svelte 5 | `client:idle` | Important, but not needed on the first frame | Hammer planks, track the raft and monsoon |

The **page itself** (`src/pages/index.astro`) is not an island. It shows a live HUD, the Play/Pause/Restart controls, a captain's log and the win/lose dialog, all driven by its own `<script>`.

Shared state lives in **nanostores** (`src/stores/`). One-off events (storms, wins) go through a hand-written **Subject/Observer** (`src/lib/events.ts`). The game loop is plain TypeScript (`src/lib/game.ts`), and the rules are pure functions (`src/lib/rules.ts`) with Vitest tests. See [`NOTES.md`](NOTES.md) for a guided code tour and [`docs/DESIGN.md`](docs/DESIGN.md) for the design and balance notes.

## Run it locally

Requires **Node 24** (Astro needs at least 22.23.4; `engines` pins 24.x for Vercel).

```bash
npm install
npm run dev        # http://localhost:4321
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Static production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Vitest: rules, event bus, stores, game clock, balance bots |
| `npx astro check` | Type-check `.astro` and `.ts` files |
| `npm run typecheck` | `astro check`, `svelte-check` and `vue-tsc` together |

## Deploy (Vercel)

The site is fully static, so no adapter is needed.

1. Push this repository to GitHub.
2. On [vercel.com](https://vercel.com), choose **Add New… → Project** and import the repository.
3. Vercel detects **Astro**. Keep the defaults: build command `npm run build`, output directory `dist`.
4. Under **Settings → Build & Deployment → Node.js Version**, choose **24.x**. This also matches `engines` in `package.json`.
5. Click **Deploy**, then paste the production URL at the top of this README.

Every push to `main` redeploys automatically, and pull requests get preview URLs.

## Project structure

```
src/
  config.ts              all tuning numbers (GameConfig)
  pages/index.astro      container page: HUD, controls, log, islands
  layouts/BaseLayout.astro
  components/            ForestIsland.tsx · FarmIsland.vue · HarborIsland.svelte
  stores/game.ts         nanostores: $game + computed + actions
  lib/
    types.ts             Survivor, GameState, GameEvent, ...
    rules.ts             pure game rules (tick, events, win/lose)
    game.ts              browser-only clock, best run, initGame()
    events.ts            Subject/Observer event bus
    rng.ts               seeded random numbers, ?seed= parsing
  styles/theme.css       shared island theme
docs/DESIGN.md           game design and balance
NOTES.md                 code tour for grading
```

## What I learned

<!-- Write this section yourself. -->
