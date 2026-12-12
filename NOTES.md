# Shipwrecked: Code Tour (NOTES)

Study notes for writing the README's **"What I learned"** section. They're organized by the assignment's seven required topics, in the same order. Every entry gives a **file and line range**; open the file and quote the snippet in your README. Line ranges match the latest commit, so re-check them if you edit a file.

```
           build time                          browser
 index.astro frontmatter ── config prop ──▶ ForestIsland (React,  client:load)
          │                              ├▶ FarmIsland   (Vue,    client:visible)
          │ data-config                  └▶ HarborIsland (Svelte, client:idle)
          ▼                                        │  ▲
 index.astro <script> ── initGame() ──▶ lib/game.ts (clock, starts once)
   HUD / log / dialog ◀── subscribe ──┐        │ tick() (pure, lib/rules.ts)
   Play/Pause/Restart ── controller ──┘        ▼
                              stores/game.ts  ($game + computed)  ◀─ islands read & write
                              lib/events.ts   (gameEvents Subject) ─▶ islands & page listen
```

---

## 1. Islands and hydration

**Facts to explain:** Astro renders every component to HTML at build time and ships no JavaScript unless you opt in. A `client:*` directive turns a component into an **island**. Its framework runtime and component code download, and it *hydrates*: the framework attaches event handlers and state to the server HTML that's already on the page. Each island hydrates on its own, inside an `<astro-island>` element.

| Location | What it shows |
|---|---|
| `src/pages/index.astro` **121–139** | Three islands in three frameworks, each with a different directive and a comment explaining why. |
| `src/components/ForestIsland.tsx` **1–19** | `client:load` hydrates as soon as the page loads. The game starts paused for planning, so the job buttons must work immediately. |
| `src/components/FarmIsland.vue` **1–19** | `client:visible` hydrates when the island scrolls into view (IntersectionObserver). On phones the Farm is below the fold, so Vue's runtime downloads only when needed. |
| `src/components/HarborIsland.svelte` **1–21** | `client:idle` hydrates when the browser is idle (`requestIdleCallback`). It matters, but not on the first frame. |

Other directives you can mention for contrast: `client:media` (hydrate on a CSS media query) and `client:only` (skip server rendering entirely).

**Evidence you checked:** in the browser on a phone-sized viewport, the Farm's `<astro-island>` kept its `ssr` attribute (not hydrated) while the game ran, and lost it only after scrolling to it.

## 2. Island to island

| Location | What it shows |
|---|---|
| `src/stores/game.ts` **1–19** | **Why a module-level store is shared:** the browser evaluates `stores/game.ts` once per page, and every island's bundle imports that *same* module instance, so `$game` is literally the same object everywhere. A store created *inside* a component (for example `atom()` inside a React component body) would be a new, separate store for each island and for each render. |
| `ForestIsland.tsx` **105** → `stores/game.ts` **124–127** → `FarmIsland.vue` **53** and `HarborIsland.svelte` **52** | One full path: clicking a job in the **Forest** calls `assignJob`, which updates `$game`. The computed `$workers` changes, so the **Farm** ("N forager(s) → +X food a day") and the **Harbor** ("N builder(s) → up to X planks a day") re-render. |
| `stores/game.ts` **129–146** with `ForestIsland.tsx` **175–181** and `HarborIsland.svelte` **141–144** | The resource loop: Forest *Chop* adds wood and Harbor *Hammer* spends it, both through the shared `doAction`. `doAction` also starts the **shared refill** (`$handsBusy`): one click on any island greys out all three buttons for 0.8 s. With no wood, the Harbor's button turns off and says "Need wood: chop in the 🌲 Forest". |
| `src/lib/events.ts` **1–78** | The hand-written **Subject/Observer** (P4): `createSubject` (lines 33–63), the shared `gameEvents` (66) and `onGameEvent` (72–78). The header explains why one-off events use a Subject rather than a store. |
| `ForestIsland.tsx` **141–173** · `FarmIsland.vue` **134–156** · `HarborIsland.svelte` **148–163** | Each framework subscribing to the bus *and cleaning up*: React's `useEffect` return, Vue's `onMounted`/`onUnmounted`, and an `$effect` that returns its unsubscribe in Svelte. |

**Limits of the mechanism (SR1):**
- **One page, one tab.** The shared module lives in one document. Two tabs mean two separate games; syncing tabs would need `BroadcastChannel` or the `storage` event.
- **Not persistent.** A refresh resets the game. Only the best run survives, in localStorage.
- **Events have no memory.** An island that hydrates late misses earlier events. For example, the Farm can't glow for a crate that arrived before it was visible. This is intentional (`events.ts` **1–16**) but it is a real limit.
- **Same build only.** It works because one Vite build bundles all islands with a shared chunk. Islands on different pages, or built separately, wouldn't share an instance.
- **The server is different.** At build time, module state is shared across renders, which is why `configureGame` always resets during SSR (`stores/game.ts` **41–63**).

## 3. Island to container, both ways

| Location | What it shows |
|---|---|
| `src/pages/index.astro` **1–16** | Why the container is **not an island**: frontmatter runs once at build time on the server and produces static HTML. The page's only browser JavaScript is its `<script>`. |
| `index.astro` **26–32**, **48**, **126/132/138** | **Container → island (build time).** The frontmatter `config` (starting food and wood, days to escape) goes to every island as a prop and to the page script as `data-config`. |
| `ForestIsland.tsx` **43–45, 118–120** · `FarmIsland.vue` **42–48** · `HarborIsland.svelte` **35–44** | The islands receive the typed `config` prop, display values from it (button labels, cooldown length, "+5 wood a day"), and pass it to `configureGame`. Remove the prop and the islands won't type-check or render their numbers. |
| `index.astro` **85–94** (markup) and **348–385** (script) | **Container → island (run time).** The Play/Pause/Restart buttons are page markup, with Space/R shortcuts and auto-pause on a hidden tab. Islands respond through `$isPlaying` (their action buttons enable or disable) and the `restart` event (they clear their effects). |
| `index.astro` **387–468** | **Island → container.** The page script subscribes to stores and the bus, and updates its *own* HTML: HUD, status line, captain's log, toasts and the win/lose `<dialog>`. |
| `index.astro` **290–313** and **410–420** | The **end-of-day report**: the page snapshots food, wood and planks when a day starts, and when it ends writes "Day 3: food 8 → 7 (−1) · …" to the log and flashes "+3"/"−1" badges on the HUD. The text comes from a pure, tested helper (`src/lib/report.ts`). |
| `index.astro` **433–443** | One `$status` subscription drives `data-status`, which in turn drives a lot of CSS (the frozen day bar, the pulsing Play button, and hiding the how-to block after the first Play). |
| `index.astro` **167–177**, **225–233** | **What JavaScript the container ships:** a bundled, deferred `type="module"` script plus the shared `game` chunk that the islands also use. It **doesn't ship** the frontmatter, `BaseLayout.astro`, the `createInitialState` call that renders the HUD's first numbers, or any framework. It uses `data-config` because `define:vars` would turn the script into an inline, un-bundled one that can't `import`. |

## 4. State: where each piece lives and why

| Kind | Location | Why it lives there |
|---|---|---|
| **Local** (one island) | `ForestIsland.tsx` **132–137** · `FarmIsland.vue` **109–114** · `HarborIsland.svelte` **126–131** | Card highlights, glow flags and floating "+1" labels. No other island needs them, so sharing them would only cause extra re-renders. (The click refill used to be local to each island; it became shared state, `stores/game.ts` **129–135**, so that one click blocks all three buttons.) |
| **Shared** (app state) | `stores/game.ts` **28–63**, **129–135** | `$game` is the single source of truth for day, resources, survivors and status. Every island and the page need it, and one copy rules out disagreement. |
| **Derived** (computed) | `stores/game.ts` **65–109** | Values like `$campCount`, `$foodPerDay` and `$raftPct` are computed, never stored, so they can't drift out of sync. |
| **Persisted** (localStorage) | `src/lib/game.ts` **24–53** | The best run must outlive a refresh. Reads and writes are wrapped in `try`, because storage can be blocked. |
| **URL state** | `src/lib/rng.ts` **34–43** and `index.astro` **228–233** | `?seed=` belongs in the URL so a run can be shared as a link and replayed. |
| **Server state** | none | The site is static; there's no server at run time. The nearest thing is the build-time `config` computed in the frontmatter. |

## 5. Reactivity in each framework

| Framework | Location | How it re-renders |
|---|---|---|
| nanostores | `stores/game.ts` **65–109** | `computed` stores recompute when an input changes, and notify only if *their own* value changed. Lines 89–98 combine two stores. A test proves a wood change doesn't notify `$raftPct` (`src/stores/game.test.ts` **42–48**). |
| React | `ForestIsland.tsx` **122–130** | `useStore($x)` uses `useSyncExternalStore`, and React re-renders the component when that store changes. |
| Vue | `FarmIsland.vue` **50–56, 94–107** | `useStore` returns a read-only ref. One Vue `computed` (`view`) re-evaluates when a ref it reads changes, and the template patches only the parts that changed. |
| Svelte 5 | `HarborIsland.svelte` **46–55, 61–64, 101–124, 148–163** | `fromStore(store).current` is reactive. `$derived.by` recomputes `view`; `$state` holds local flags; `$effect` runs after mount and returns its cleanup. |
| No framework | `index.astro` **387–420** | `store.subscribe` with a callback that writes one DOM node. |

## 6. Candidates for "one piece of code I barely understood"

Pick **one** for the README. Quote it, explain it line by line, and say what you checked.

| Code | Location | What you can cite as checked |
|---|---|---|
| `configureGame` (first caller wins, SSR always resets) | `stores/game.ts` **41–63** | No hydration warnings in the browser console; the `configureGame` test (`stores/game.test.ts` **91–96**). |
| The clock that follows the status, and keeps the rest of a day on pause | `src/lib/game.ts` **82–118**, **127–138** | Fake-timer tests in `src/lib/game.test.ts` **51–134**: Play twice still means one clock, pause/resume can't stretch a day, and the clock stops on a loss and on a win. |
| `createSubject`'s `notify` (copy before looping, `try/catch` per observer) | `src/lib/events.ts` **44–55** | `src/lib/events.test.ts` **40–61**: unsubscribing during notify, and an observer that throws. |
| The hydration gate | `FarmIsland.vue` **58–107** | No more "Hydration class mismatch" warnings after scrolling to the Farm mid-game. |
| The end-of-day report (snapshot, compare, reset on restart) | `index.astro` **290–313**, **410–420** | `src/lib/report.test.ts`; in the browser, restarting mid-day logs no stray summary. |
| The shared refill bar (one store flag + a CSS animation driven by a class and a CSS variable) | `src/stores/game.ts` **129–146**, `src/styles/theme.css` **163–188**, `ForestIsland.tsx` **233–242** | `stores/game.test.ts`: a click on one island blocks the others until the refill ends; in the browser all three bars fill at once. |
| `restartDayBar`'s `void bar.offsetWidth` reflow trick | `index.astro` **243–248** | The day bar restarts at the start of every day (watched in the browser). |
| The mulberry32 random generator | `src/lib/rng.ts` **16–25** | `src/lib/rng.test.ts` **6–22**: the same seed gives the same sequence, and values stay in [0, 1). |
| `instance ??= ...` (singleton) | `src/lib/game.ts` **172–178** | The `initGame` test "starts only once" (`src/lib/game.test.ts` **173–180**). |

## 7. Things that broke (bug, how found, fix)

| Bug | Location of fix | How it was found | Fix |
|---|---|---|---|
| **Stale DOM after late hydration** | `FarmIsland.vue` **58–107**, `HarborIsland.svelte` **57–64** | The browser console showed Vue warnings like *"Hydration class mismatch … will not be rectified in production"* after the Farm hydrated mid-game. | Render the same placeholder on the server and during hydration, then switch to live values on mount. |
| **Clicks without a limit made jobs pointless** | `src/config.ts` (`clickCooldownMs`, `woodcutterWood`, `builderRate`), `src/lib/balance.test.ts` **117–156** | The balance bots: a bot clicking 12 times a day won 100% by day 13, while one clicking 5 times never won. Clicks were worth more than jobs. | A visible 0.8 s refill bar, and stronger jobs (+5 wood, builders 3 planks), so jobs do most of the work and clicks decide close runs. |
| **Old build-time props overrode the new balance** | `index.astro` **26–32** | Found while reading the page during the simplification: the frontmatter still set 16 food and 40 days, which would have silently replaced the tuned values. | Set the props to the new scenario (8 food, 20 days). |
| **Per-button refill and pause/resume both let players click far more than the balance assumed** | `stores/game.ts` **129–146**, `src/lib/game.ts` **82–118** | The final code review: alternating Chop and Hammer gave ~24 clicks a day (bots assumed 12), and pausing restarted the day timer, so pause/resume stretched a day forever. | One shared refill for all islands, and the clock keeps the rest of the day on pause. Tests: `stores/game.test.ts` (shared refill), `game.test.ts` "pausing keeps the rest of the day". |
| **Svelte rejects `import { $raft }`** | `HarborIsland.svelte` **28–31** | The dev server returned HTTP 500, and its log said *"The $ prefix is reserved"*. `astro check` had missed it, because it doesn't compile `.svelte` files. | Namespace import (`stores.$raft`), plus `svelte-check` and `vue-tsc` added to `npm run typecheck`. |
| **Duplicate React keys** | `ForestIsland.tsx` **135–137** | A React console error, "Encountered two children with the same key". | A counter in `useRef` instead of `Date.now()`. |
| **Temporal dead zone crash** | `index.astro` **235–238** | Found by reasoning before running: `subscribe` fires immediately, and the helpers were `const`s declared later. | Define helpers before the subscriptions. |

## Tests (Q3)

| File | What it covers |
|---|---|
| `src/lib/rules.test.ts` | Jobs, eating, survivors leaving when food runs short (**159–167**), losing when the last one leaves (**178–188**), win and lose, the three events, and seed determinism. |
| `src/lib/report.test.ts` | The end-of-day summary text. |
| `src/lib/game.test.ts` **33–135** | The clock with fake timers: nothing before Play, pause (keeping the rest of the day), starting once, restart, and saving the best run. |
| `src/lib/events.test.ts` | The Subject: notify, unsubscribe, no replay, safe self-unsubscribe, and error isolation. |
| `src/stores/game.test.ts` | Computed stores, `$campCount`, `$workers` skipping sick survivors, action order (state before events), and the shared click refill. |
| `src/lib/balance.test.ts` **117–156** | Bots play 300 seeded runs each and the test asserts "tense but winnable in about 2–3½ minutes". |
