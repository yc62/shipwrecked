# 🏝️ Shipwrecked

**Live game:** https://island-survival-wheat.vercel.app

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

## What I learned (Written by me)

### 1. Islands and hydration

Astro runs everything into plain HTML when it builds and sends no JavaScript. To make a component interactive, I choose a `client:*` directive. This turns the component into an island by making its framework and JS only download in the browser when needed, and then attach state and event handlers to the HTML that is already there.

I picked different way of loading for each island (`src/pages/index.astro:126`, `:132`, `:138`):

```astro
<ForestIsland client:load config={config} />
<FarmIsland client:visible config={config} />
<HarborIsland client:idle config={config} />
```

The Forest uses `client:load` because the game starts paused and player have to assign jobs right away. The Farm uses `client:visible`, where on narrower screens, the layout stacks and pushes the Farm below the fold. Using `client:visible` means Vue doesn't download until the user scrolls down to it. I confirmed this in DevTools, the Farm's `<astro-island>` tag held onto its `ssr` attribute until I scroll up. The Harbor uses `client:idle`. It doesn't appear on frame one, so it waits until the browser has a free moment.

### 2. Island to island

Even though the islands use different frameworks, they share state through a single nanostores module. `src/stores/game.ts:5-7:`, explains why it works.

```ts
 * This module is evaluated once per page. React, Vue and Svelte islands all
 * import `$game` from here and get the very same store object, so a write in
 * the Forest is instantly visible to the Harbor. Each framework just has its
```

If I create a store inside a component instead, every island would get its own separate copy, and nothing would be shared. For example, a job button in the Forest (`src/components/ForestIsland.tsx:105`) calls `onClick={(): void => assignJob(survivor.id, job)}`, which runs `src/stores/game.ts:125-127`:```ts
export const assignJob = (survivorId: number, job: Job): void => {
  $game.set(rules.assignJob($game.get(), survivorId, job));
};

The Farm and the Harbor both read the computed `$workers` store, so their "+X a day" lines update. For one-off events (storm, crate, someone leaving) I wrote my own Subject/Observer in `src/lib/events.ts:72-78`:

```ts
export const onGameEvent = (
  types: readonly GameEventType[],
  observer: Observer<GameEvent>,
): Unsubscribe =>
  gameEvents.subscribe((event: GameEvent): void => {
    if (types.includes(event.type)) observer(event);
  });
```

The limit is that it only works inside one tab and one build, a refresh resets the game, and an island that hydrates late misses events that already happened.

### 3. Island to container, both ways 

**Container to island:** the frontmatter generates a `config` object at build time (`src/pages/index.astro:27-32`) and passes down to every island. At run time, the Play/Pause/Restart buttons are just plain HTML on the page (`index.astro:88-93`), and the islands react to them by listening tot he `$isPlaying` store by enabling or disabling their buttons.

**Island to container:** the page has its own `<script>` that subscribes to the same stores and updates its *own* HTML, for example `src/pages/index.astro:391-396`:

```ts
$day.subscribe((day: number): void => {
  setText('day', day);
  const daysLeft: number = config.daysToEscape - day + 1;
  hud('day-box').classList.toggle('danger', daysLeft <= 5);
  restartDayBar();
});
```

The container is not an island but a frontmatter that runs once at build time.

### 4. State

Local state stays in the island that uses it, like the id counter for the floating "+1" labels (`src/components/ForestIsland.tsx:137`): `const nextFloatId: RefObject<number> = useRef<number>(0);`. Shared game state lives in one `$game` store so nothing can disagree. The best run is persisted in localStorage, wrapped in `try` because storage can be blocked (`src/lib/game.ts:34-42`). The random seed lives in the URL so a run can be shared as a link (`src/lib/rng.ts:39-43`):

```ts
export const parseSeed = (search: string): number | undefined => {
  const raw: string | null = new URLSearchParams(search).get('seed');
  if (raw === null || !/^\d+$/.test(raw)) return undefined;
  return Number(raw);
};
```

There is no server state, because the site is static.

### 5. Reactivity

Each framework subscribes to the same stores. React uses a hook (`src/components/ForestIsland.tsx:123-125`):

```tsx
const survivors: Survivor[] = useStore($survivors);
const wood: number = useStore($wood);
const isPlaying: boolean = useStore($isPlaying);
```

Vue's `useStore` returns a `ref`, and a `computed` re-runs when a` ref` it reads changes (`src/components/FarmIsland.vue:51-53`). Svelte 5 uses `fromStore(...).current` together with `$derived` (`src/components/HarborIsland.svelte:47-49`). The page script ust calls `subscribe` and writes one DOM node.

### 6. Code I barely understood at first

`configureGame` in `src/stores/game.ts:57-63`:

```ts
let configured: boolean = false;
export const configureGame = (config: GameConfig, force: boolean = false): void => {
  if (configured && !force && !import.meta.env.SSR) return;
  configured = true;
  $config.set(config);
  $game.set(rules.createInitialState(config));
};
```

Since I can't gurantee which island will hydrate first in the browser, every island has to call `configureGame` before reading from a store. THat guard on line 59 make sure that only the first call actually initialize things on the client. If not, a late hydrating island like the Farm would remove jobs I already assigned in the forest. On the server `ssr`, it skips that gurard and resetse every time because module starte goes across builds. The `force` flag is just there so my test suite can reset the board clean. I verfied this behavior with the test in `src/stores/game.test.ts:91-96` and keep an eye on the hydration errors whether it appears or not.

### 7. Something that broke

Because the Farm uses client:visible, it hydrates most of the time in the mid game. When I scrolled down to it on day 12, Vue threw a "Hydration class mismatch" warning: the server-rendered HTML was stuck on day 1, while the live store was already on day 12. Since Vue doesn't automatically updates  mismatched classes or attributes during hydration, the Gather button could end up permanently disabled.

To fix it, I made the component render a static placeholder on both the server and the client pass, only switching to live store values once onMounted fires (src/components/FarmIsland.vue:94-95 and :135):

```ts
const view: ComputedRef<FarmView> = computed((): FarmView => {
  if (!hydrated.value) return PLACEHOLDER;
```

`hydrated.value = true` only runs in `onMounted`. After the fix, the warning was gone, and I applied the same gate to the Harbor.

---


### More

- [`NOTES.md`](NOTES.md): a guided code tour with verified line ranges for each topic above.
- [`docs/DESIGN.md`](docs/DESIGN.md): the game design, balance numbers and how the balance bots tuned them.
- [`docs/DEPLOY.md`](docs/DEPLOY.md): deploying to Vercel.
- [`docs/screenshots/`](docs/screenshots/): screenshots of the game running.
