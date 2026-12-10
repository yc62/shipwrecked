# 🏝️ Shipwrecked

**Live game:** https://YOUR-PROJECT.vercel.app  <!-- TODO: replace with your Vercel URL after deploying -->

## Build and run locally

Requires **Node 24** (Astro 7 needs at least 22.23.4; `package.json` pins `24.x` for Vercel).

```bash
npm install
npm run dev          # dev server at http://localhost:4321
npm run build        # static production build into dist/
npm run preview      # serve the production build locally
npx astro check      # type-check .astro and .ts files (0 errors)
npm run typecheck    # astro check + svelte-check + vue-tsc
npm test             # Vitest: rules, event bus, stores, game clock, balance bots
```

## The game

A ship has wrecked and four survivors wash ashore across three islands. The monsoon arrives on day 20, so they must build a 140-plank raft before then. The game waits until you press **Play**. In the **Forest** you give each survivor a job (wood, food or raft); after that, jobs produce automatically every day. Each day lasts 10 seconds, and at the end of it everyone eats 1 food. Anyone who goes hungry leaves the camp. Each island also has one button you can click to help: *Chop wood* (Forest), *Gather food* (Farm) and *Hammer* a plank (Harbor). A short refill bar shows when a button works again. From day 3 a random event may hit: a storm tears planks off the raft, a supply crate washes up, or a worker catches a fever. The captain's log sums up every day ("Day 3: food 8 → 7 (−1) · …"). You **win** by finishing the raft and **lose** if everyone leaves or the monsoon arrives first. You can pause at any time (<kbd>Space</kbd>) or restart (<kbd>R</kbd>), and `?seed=123` in the URL replays the same run.

## Islands

| Island | File | Framework | Directive | Role |
|---|---|---|---|---|
| 🌲 Forest | [`src/components/ForestIsland.tsx`](src/components/ForestIsland.tsx) | React | `client:load` | Give every survivor a job; *Chop* wood. Shows what each survivor makes, fevers, and who left. |
| 🌴 Farm | [`src/components/FarmIsland.vue`](src/components/FarmIsland.vue) | Vue 3 | `client:visible` | *Gather* food; shows food, foragers' output and what the camp eats, and warns when tonight's meal is short. |
| ⚓ Harbor | [`src/components/HarborIsland.svelte`](src/components/HarborIsland.svelte) | Svelte 5 | `client:idle` | *Hammer* wood into planks (the win condition); shows raft progress, builders' output and the monsoon countdown. |
| Container | [`src/pages/index.astro`](src/pages/index.astro) | Astro (not an island) | — | Build-time props, the 3-line how-to, Play/Pause/Restart, live HUD with end-of-day +/− badges, captain's log with a daily summary, toasts and the win/lose dialog. |

Shared code: [`src/stores/game.ts`](src/stores/game.ts) (nanostores), [`src/lib/events.ts`](src/lib/events.ts) (Subject/Observer), [`src/lib/game.ts`](src/lib/game.ts) (game loop), [`src/lib/rules.ts`](src/lib/rules.ts) (pure rules), [`src/lib/report.ts`](src/lib/report.ts) (daily summary) and [`src/config.ts`](src/config.ts) (all tuning values).

## What I learned

<!--
  TO DO: write this section yourself, in your own words.
  Requirements (from the assignment):
  - About 500-800 words.
  - At least 10 references to your own code: file path + line numbers + the snippet quoted
    (e.g. src/stores/game.ts:143-146 followed by the quoted function).
  - Cover ALL seven topics, each pointing at specific code:
      1. Islands and hydration (what an island is; what each client:* directive does)
      2. Island to island (how they talk; why a module-level store is shared but a store
         created inside a component would not be; limits of the mechanism)
      3. Island to container, both ways (live HUD; controls/props to islands; why the container
         is not an island; what JS it ships and does not ship)
      4. State (local vs shared vs URL/localStorage/server, and why each lives where it does)
      5. Reactivity (how React, Vue and Svelte each re-render when shared state changes)
      6. One piece of code you barely understood at first (quote, explain line by line, what you checked)
      7. Something that broke (bug, how you found the cause, the fix)
  NOTES.md lists verified line ranges for every topic.
-->

---

### More

- [`NOTES.md`](NOTES.md): a guided code tour with verified line ranges for each topic above.
- [`docs/DESIGN.md`](docs/DESIGN.md): the game design, balance numbers and how the balance bots tuned them.
- [`docs/DEPLOY.md`](docs/DEPLOY.md): deploying to Vercel.
- [`docs/screenshots/`](docs/screenshots/): screenshots of the game running.
