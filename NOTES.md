# Shipwrecked: Code Tour (NOTES)

A guided list of the places in the code that show each course requirement.
Line ranges match the final phase-6 commit. If you edit a file, re-check its numbers.

**Map of the architecture**

```
           build time                          browser
 index.astro frontmatter ── config prop ──▶ ForestIsland (React,  client:load)
          │                              ├▶ FarmIsland   (Vue,    client:visible)
          │ data-config                  └▶ HarborIsland (Svelte, client:idle)
          ▼                                        │  ▲
 index.astro <script> ── initGame() ──▶ lib/game.ts (clock, once)
   HUD / log / dialog ◀── subscribe ──┐        │ tick() (pure, lib/rules.ts)
   Play/Pause/Restart ── controller ──┘        ▼
                              stores/game.ts  ($game + computed)  ◀─ islands read & write
                              lib/events.ts   (gameEvents Subject) ─▶ islands & page listen
```

---

## 1. Islands and client directives

| # | Location | What it shows |
|---|---|---|
| 1 | `src/pages/index.astro` **124–142** | Three islands from three frameworks on one page, each with a different directive (`client:load`, `client:visible`, `client:idle`) and a comment explaining why. |
| 2 | `src/components/ForestIsland.tsx` **1–19** · `FarmIsland.vue` **1–19** · `HarborIsland.svelte` **1–21** | Each island's header: its job in the game, why its directive fits, and what it sends, reads and hears. |

## 2. Island ↔ island communication

| # | Location | What it shows |
|---|---|---|
| 3 | `src/stores/game.ts` **1–19** | Why one module-level store is shared by React, Vue and Svelte: ES modules are evaluated once per page, so every island imports the *same* `$game` object. |
| 4 | `ForestIsland.tsx` **117** → `stores/game.ts` **148–151** → `FarmIsland.vue` **57** and `HarborIsland.svelte` **53** | One concrete path: clicking a job in the **Forest** calls `assignJob`, which updates `$game`. The **Farm** (foragers) and **Harbor** (builders) re-render through `$workers`. |
| 5 | `stores/game.ts` **153–156** with `ForestIsland.tsx` **192–198** and `HarborIsland.svelte` **151–154** | The resource loop: Forest *Chop* adds wood and Harbor *Hammer* spends it, via the shared `doAction`. |
| 6 | `src/lib/events.ts` **1–78** | The hand-written **Subject/Observer** (`createSubject`, `gameEvents`, `onGameEvent`). The header explains why one-off events don't belong in a store: a store replays its last value to late subscribers. |
| 7 | `ForestIsland.tsx` **153–190** · `FarmIsland.vue` **154–177** · `HarborIsland.svelte` **158–177** | Subscribing to the bus in each framework, *with cleanup*: React `useEffect` return, Vue `onMounted`/`onUnmounted`, Svelte `$effect` return. |

## 3. Container ↔ island

| # | Location | What it shows |
|---|---|---|
| 8 | `src/pages/index.astro` **26–32**, **47**, **129/135/141** | **Container → island at build time.** The frontmatter `config` (starting food and wood, days to escape) goes to each island as a prop and to the page script as `data-config`. |
| 9 | `ForestIsland.tsx` **43–45, 130–132** · `FarmIsland.vue` **42–50** · `HarborIsland.svelte` **33–44** | Each island receiving the typed `config` prop and handing it to `configureGame`. |
| 10 | `index.astro` **86–94** (markup) and **327–364** (script) | **Container → island at run time.** Play/Pause/Restart buttons in the page markup, keyboard shortcuts, and auto-pause when the tab is hidden. Islands respond through `$status` (their buttons disable) and the `restart` event (they clear their effects). |
| 11 | `index.astro` **366–431** | **Island → container.** The page `<script>` subscribes to stores and the event bus and updates its *own* HTML: HUD numbers, status line, captain's log, toasts, and the win/lose `<dialog>`. Lines **401–411** show one `$status` subscription driving `data-status`, which drives a lot of CSS. |
| 12 | `index.astro` **169–179** | What JavaScript the page `<script>` ships: bundled, deferred `type="module"` TypeScript that shares chunks with the islands. Lines **225–233** explain why it uses `data-config` rather than `define:vars`. |

## 4. State placement

| # | Location | What it shows |
|---|---|---|
| 13 | **Local:** `ForestIsland.tsx` **143–149** · `HarborIsland.svelte` **135–141** · `FarmIsland.vue` **129–134** | UI-only state such as card highlights, shake and glow flags, and floating "+1" labels. No other island cares, so it never leaves the component. |
| 14 | **Shared:** `stores/game.ts` **28–63** | One source of truth (`$game`) plus `$config` and `$bestRun`, set up by `configureGame`. |
| 15 | **Persisted and URL:** `src/lib/game.ts` **24–53** · `src/lib/rng.ts` **34–44** · `index.astro` **228–233** | The best run is saved in `localStorage`, guarded against blocked storage. `?seed=` gives a replayable random generator, parsed from the URL and passed to `initGame`. |

## 5. Reactivity in each framework

| # | Location | What it shows |
|---|---|---|
| 16 | `stores/game.ts` **65–133** | nanostores `computed`. Each derived store notifies only when *its* value changes; lines 92–128 derive from several stores at once. |
| 17 | `ForestIsland.tsx` **134–141** | React: `useStore($x)` (`useSyncExternalStore` underneath) subscribes the component to one store each. |
| 18 | `FarmIsland.vue` **52–59, 103–127** | Vue: `useStore` returns read-only refs, and one Vue `computed` builds the template's `view`. |
| 19 | `HarborIsland.svelte` **46–55, 61–64, 101–133, 158–177** | Svelte 5 runes: `fromStore(...).current`, `$state`, `$effect`, `$derived.by`, and an `$effect` that returns its own unsubscribe. |
| 20 | `index.astro` **366–399** | Plain `subscribe()` calls with no framework, each updating a single DOM node. |

## 6. Game loop and pure logic

| # | Location | What it shows |
|---|---|---|
| 21 | `src/lib/game.ts` **1–15, 77–138, 144–154** | The clock lives outside every island. It runs only in the browser and **starts once** (`initGame` singleton with `??=`, and it throws during the Astro build). |
| 22 | `src/lib/rules.ts` **1–13, 348–388** | Pure rules: `runDay` (event → work → eat → recover → win or lose) and `tick`. Randomness comes in through an `Rng` argument, so the rules are testable. |
| 23 | `src/lib/types.ts` **28–95** · `src/config.ts` **13–103** | The `Survivor`, `GameState`, `GameEvent` and `StepResult` interfaces (required and optional fields), and the `GameConfig` interface with every tuning value in one file. |

## 7. The trickiest code

| # | Location | Why it's tricky |
|---|---|---|
| 24 | `src/stores/game.ts` **41–63** (`configureGame`) | Every island *and* the controller call it with the same build-time config, and the first caller on the client wins. That keeps the server HTML and the first client render identical, whatever order the islands hydrate in. On the server (`import.meta.env.SSR`) it always reconfigures. |
| 25 | `src/lib/game.ts` **106–115** | The clock **follows the status**. One `$status.listen` starts or stops the timer, so a Harbor hammer click that wins the game also stops the clock, without the Harbor knowing the clock exists. |
| 26 | `stores/game.ts` **139–146** (`commit`) | The store is set *before* events are announced, so an observer of `won` already sees the final state. A test in `src/stores/game.test.ts` checks this order. |

## 8. Bugs we found and fixed

| # | Location | Bug and fix |
|---|---|---|
| 27 | `src/lib/rules.ts` **263–318** and `src/lib/rules.test.ts` **200–208** | **Half rations kept everyone alive forever.** The balance bot that never forages won 100% of runs: feeding the weakest first, with every fed survivor healing, meant two fed and two hungry rotated forever. Healing now needs a full camp meal. A regression test covers it. |
| 28 | `src/components/FarmIsland.vue` **61–127** and `HarborIsland.svelte` **57–64** | **Stale DOM after late hydration.** The Farm (`client:visible`) hydrated on day 12 against day-1 server HTML. Vue repairs text but *not* classes or attributes, so Gather stayed `disabled`. Fixed by rendering the same placeholder on the server and during hydration, then switching to live values on mount. |
| 29 | `src/pages/index.astro` **235–238** | **Temporal dead zone crash.** `store.subscribe()` calls its listener immediately, but the helper `const` arrow functions were declared below the subscriptions, which would throw a ReferenceError. The helpers now come first. |
| 30 | `src/components/ForestIsland.tsx` **147–149** | **Duplicate React keys.** The floating labels used `Date.now()` ids, which collided on a fast double-click. Fixed with a `useRef` counter; Vue and Svelte got the same fix. |
| 31 | `src/components/HarborIsland.svelte` **28–31** | **Svelte rejects `import { $raft }`** because `$` is reserved for store auto-subscription. Fixed with a namespace import, `stores.$raft`. |

## 9. Tests (Vitest)

| # | Location | What it covers |
|---|---|---|
| 32 | `src/lib/rules.test.ts` | Tick, hunger, death, win and lose, every random event, and seed determinism. |
| 33 | `src/lib/game.test.ts` **33–122** | The clock with fake timers: nothing happens before Play, pause, starting only once, restart, and saving the best run. |
| 34 | `src/lib/balance.test.ts` **115–154** | Bots play 300 seeded runs each and the test asserts the game is "tense but winnable in 2–4 minutes". |
