# Simplify Shipwrecked Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut the game to its core rules and make every button and every day easy to follow, without changing the architecture.

**Architecture:** The pure rules (`src/lib/rules.ts`) lose health, click budgets and three events. The stores lose their forecast computeds. Each island keeps its framework, directive and wiring, but shows less. The page gains a daily summary line, built by a new pure helper.

**Tech Stack:** Astro 7, React 19, Vue 3.5, Svelte 5, nanostores, Vitest, TypeScript.

**Spec:** `docs/superpowers/specs/2026-12-10-simplify-game-design.md`

## Global Constraints
- Use `const`/`let` only and arrow functions only. Annotate every variable, parameter and return value (the course style rules J1, J2 and T2A).
- Keep the architecture: the stores in `src/stores/game.ts`, the `gameEvents` Subject, `commit()` (store first, then events), the browser-only clock started by `initGame`, and the three directives (`client:load`, `client:visible`, `client:idle`).
- Survivors start `'idle'`. Players can assign only `'woodcutter' | 'forager' | 'builder'`, so the island shows no Rest button.
- Each survivor eats `foodPerSurvivor` (1) food at the end of each day. If food falls short, one unfed survivor per missing food **leaves the camp**. There are no hearts.
- Island buttons have no daily limit. The cooldown is `clickCooldownMs` (800) per button, enforced in the island UI, and a refill bar shows it.
- The only events are `storm`, `crate` and `fever`. A fever lasts `feverDays` (2).
- A day lasts `dayLengthMs` (10000). The deadline is `daysToEscape` (20).
- Every action button's label says what the button does and what it costs.
- Commits: none per task. The author commits at the end, with a plain message and no co-author trailer (author's standing preference).

## Review Focus
1. **Last survivor leaves mid-meal.** If everyone leaves, the game is lost with reason `'starved'`, and the clock stops.
2. **Hammer with 0 wood.** The click does nothing, and the button looks disabled rather than cooling down.
3. **Pausing during a cooldown.** The refill bar finishes, and the button stays disabled while paused.
4. **A fever with no working survivors.** `rollEvent` never picks fever when no survivor is working.
5. **Restart mid-day.** The day summary doesn't log a bogus "Day N" line for the abandoned day, and resets its snapshot.

Each item has a test or check in the task that owns that code.

---

### Task 1: Core rules, config and types

**Files:**
- Modify: `src/config.ts`, `src/lib/types.ts`, `src/lib/rules.ts`
- Create: `src/lib/report.ts`, `src/lib/report.test.ts`
- Test: `src/lib/rules.test.ts` (rewrite the cases for removed rules)

**Interfaces (produces):**
- `GameConfig` drops `maxHealth`, `weakHealth`, `clicksPerDay`, `termiteLoss`, `calmSeasMultiplier` and `castawayName`, and adds `clickCooldownMs: number`.
- Starting `DEFAULT_CONFIG` values (Task 3 tunes them): dayLengthMs 10000, daysToEscape 20, startingFood 8, startingWood 0, raftGoal 100, foodPerSurvivor 1, woodcutterWood 3, foragerFood 3, builderRate 2, clickCooldownMs 800, chopWood 1, gatherFood 1, hammerWood 1, eventChance 0.3, eventGraceDays 2, stormDamage 10, crateFood 6, crateWood 4, feverDays 2.
- `Survivor`: `{ id; name; job: Job; sickDaysLeft?: number; leftOnDay?: number }`. Remove `health`.
- `GameState`: remove `clicksLeft` and `castawayArrived`.
- `export const WORK_JOBS: readonly Job[] = ['woodcutter', 'forager', 'builder']` (`JOBS` stays for counting).
- `RandomEventType = 'storm' | 'crate' | 'fever'`.
- `GameEventType` = RandomEventType plus `'left' | 'won' | 'lost' | 'restart'`. `'hunger'` and `'death'` are removed.
- `rules.isInCamp(s: Survivor): boolean` replaces `isAlive`. `rules.canWork(s: Survivor): boolean` = in camp and not sick, and loses its `config` parameter. `isWeak`, `freshClicks` and `recover`'s health logic are removed. `countJobs`, `foodNeededPerDay`, `play`, `pause`, `assignJob`, `performAction`, `rollEvent`, `applyEvent`, `doWork(state, config)`, `eat`, `runDay` and `tick` keep their names. `doWork` loses its `builderMultiplier` parameter.
- `report.ts`:
  - `export interface DayTotals { food: number; wood: number; raft: number }`
  - `export const totalsOf = (state: GameState): DayTotals`
  - `export const summarizeDay = (day: number, before: DayTotals, after: DayTotals): string`

- [ ] **Step 1: Rewrite the rule tests for the new rules.** Delete the cases for health, healing, weak survivors, click budgets, termites, calm seas and castaway. Add these to `rules.test.ts`:
  - `performAction` has no limit: `it('island buttons have no daily limit')`. Gather 20 times while playing, so `food === startingFood + 20`.
  - `it('each survivor eats one food a day')`: 4 idle survivors, food 8, after a tick food is 4 and nobody has left.
  - `it('a shortage sends one unfed survivor away per missing food')`: food 2 with 4 survivors, so after a tick 2 survivors have `leftOnDay === 1`, there's exactly one `'left'` event per survivor who left, and food is 0.
  - `it('loses with reason starved when the last survivor leaves')`: food 0 with 1 survivor in camp, so the status is `'lost'`, `lostReason` is `'starved'`, and the events end with `'lost'` (Review Focus 1).
  - `it('people who left cannot be given jobs')`: `assignJob` on a survivor with `leftOnDay` returns the same state object.
  - `it('never rolls fever when nobody is working')`: all idle, 500 rolls with a seeded rng, and none is `'fever'` (Review Focus 4).
  - `it('hammer with no wood does nothing')`: wood 0, so `performAction(...,'hammer')` returns the same state object (Review Focus 2).
  - Keep and adapt: storm floors at 0, crate adds food and wood, fever sets `sickDaysLeft = 2` and that survivor doesn't work, a fever wears off after 2 days, winning mid-day with hammer, losing on day 20, and seed determinism.
- [ ] **Step 2: Write `report.test.ts`.**
  - `summarizeDay(3, {food:8,wood:2,raft:20}, {food:7,wood:5,raft:26})` returns `'Day 3: food 8 → 7 (−1) · wood 2 → 5 (+3) · raft 20 → 26 (+6)'`.
  - A zero change renders as `(±0)`.
- [ ] **Step 3: Run `npx vitest run src/lib/rules.test.ts src/lib/report.test.ts`.** Expect them to fail (or not compile) on the new names.
- [ ] **Step 4: Implement** the config, types, rules and `report.ts`.
  - `eat` feeds survivors in id order. Unfed survivors get `leftOnDay = state.day` and lose `sickDaysLeft`, and each produces a `{type:'left', message: '<Name> left the camp to find food alone.'}` event.
  - `endDay` checks: nobody in camp, then lost `'starved'`; otherwise victory; otherwise lost `'monsoon'` at `daysToEscape`; otherwise the next day.
  - Use the Unicode minus `−` in `summarizeDay`.
- [ ] **Step 5: Run the same command.** Expect PASS.

### Task 2: Stores and game controller

**Files:**
- Modify: `src/stores/game.ts`, `src/lib/game.ts` (only if it uses removed fields), `src/stores/game.test.ts`, `src/lib/game.test.ts`

**Interfaces:**
- Consumes: Task 1's types and `rules.isInCamp` and `rules.canWork(s)`.
- Produces:
  - Keep `$day`, `$status`, `$food`, `$wood`, `$raft`, `$survivors`, `$jobCounts`, `$foodPerDay`, `$raftPct`, `$workers`, `$isPlaying`, `$canPlan`, `$bestRun`, `configureGame`, `commit`, `assignJob` and `doAction`.
  - Rename `$aliveCount` to `$campCount: ReadableAtom<number>`.
  - Remove `$clicksLeft`, `$daysOfFood`, `$foodBalance` and `$raftPerDay`.

- [ ] **Step 1: Update the store tests.**
  - Drop the forecast-store tests.
  - Add `it('$campCount drops when a survivor leaves')`.
  - Keep: `$workers` excludes sick survivors; `$raftPct` doesn't notify on a wood change; `doAction` sets the store before emitting events; `configureGame` force.
- [ ] **Step 2: Run `npx vitest run src/stores src/lib/game.test.ts`.** Expect FAIL.
- [ ] **Step 3: Implement the store changes.** In `game.test.ts`, fix any fixture that sets `health` (the loss test should starve the camp by using food 0).
- [ ] **Step 4: Run the same command.** Expect PASS.

### Task 3: Rebalance with the bots

**Files:**
- Modify: `src/lib/balance.test.ts`, `src/config.ts` (values only), `docs/DESIGN.md` (balance table)

**Interfaces:** Consumes `rules.tick`, `rules.performAction`, `rules.assignJob` and `DEFAULT_CONFIG`.

- [ ] **Step 1: Rewrite the bots for clicks without a daily limit.**
  - Each bot makes `clicksPerDay` clicks a day, spread across gather, chop and hammer by a simple priority: gather if food < tomorrow's need, else hammer if wood > 0, else chop.
  - The bots and their click counts:

    | Bot | Clicks a day |
    |---|---|
    | attentive | 12 |
    | sloppy | 5 |
    | no-clicks | 0 |
    | greedy | 12 |

  - The attentive, sloppy and no-clicks bots all use the job split woodcutter, forager, builder, builder.
  - The greedy bot assigns no foragers and never gathers.
- [ ] **Step 2: Write the assertions** (300 seeded runs per bot).

  | Bot | Requirement |
  |---|---|
  | attentive | win rate 0.7–0.95; average winning day × 10 s between 120 and 210 s |
  | sloppy | win rate 0.15–0.6 |
  | no-clicks | win rate < 0.1 |
  | greedy | win rate < 0.1 |

  Also: a full run is ≤ 20 × 10 s.
- [ ] **Step 3: Run `npx vitest run src/lib/balance.test.ts`.** Tune only `config.ts` values (raftGoal, startingFood, foragerFood, stormDamage, eventChance) until it passes. Record the final numbers in the `config.ts` doc comment and in the `docs/DESIGN.md` balance table.

### Task 4: Shared cooldown style and the Forest (React)

**Files:**
- Modify: `src/styles/theme.css`, `src/components/ForestIsland.tsx`

**Interfaces:**
- Produces: CSS classes `.action-btn.cooling` and `.cooldown-bar`. The bar animates `transform: scaleX(0→1)` over `var(--cooldown-ms)`. A paused game disables the button through `disabled`; the bar still finishes. Task 5 and Task 6 reuse these.

- [ ] **Step 1: Add the cooldown CSS** to `theme.css`, with the reduced-motion fallback: no animation, and the button is simply disabled for the duration.
- [ ] **Step 2: Rewrite the Forest view.**
  - Remove hearts, health text, the Rest button and the "resting" hint.
  - Each card shows the name, the 3 job buttons (`WORK_JOBS`), and one status line:

    | Situation | Status line |
    |---|---|
    | idle | "Idle: pick a job" |
    | has a job | "🪓 +3 wood a day", using the config values |
    | fever | "🤒 Fever: N day(s) off" |
    | left the camp | "Left the camp on day N" |

  - The Chop button label is `🪓 Chop wood · +1 wood`.
  - Local state: `cooling: boolean`. On click: `doAction('chop')`, then set `cooling` to true, then set it back to false after `config.clickCooldownMs`. Clear the timer on unmount.
  - The button is disabled when `!isPlaying || cooling`.
  - Remove the `castaway`, `termites` and `calm` bus handlers. Keep `fever` and `left`: highlight the card.
- [ ] **Step 3: Run `npm run typecheck`.** Expect exit code 0.

### Task 5: The Farm (Vue)

**Files:** Modify `src/components/FarmIsland.vue`.

- [ ] **Step 1: Rewrite the Farm view.** Keep the hydration gate.
  - The view shows the big food number and one line: "N forager(s) → +X food a day · camp eats Y a day".
  - When food is below Y, it shows one warning: "Not enough food for tonight: gather or assign a forager!"
  - Remove the meter, the days-of-food stat and the balance stat.
  - The Gather button label is `🧺 Gather food · +1 food`, with the same cooldown pattern as the Forest (`ref<boolean>` plus a timer cleared in `onUnmounted`).
- [ ] **Step 2: Run `npm run typecheck`.** Expect exit code 0.

### Task 6: The Harbor (Svelte)

**Files:** Modify `src/components/HarborIsland.svelte`.

- [ ] **Step 1: Rewrite the Harbor view.** Keep the hydration gate and `fromStore`.
  - The view shows the raft picture and bar ("26 / 100 planks"), "N builder(s) → up to X planks a day", and "N days until the monsoon".
  - Remove the pace line and the calm-seas styling.
  - The Hammer button label is `🔨 Hammer · 1 wood → 1 plank`.
  - The button is disabled when `!isPlaying || cooling || wood < hammerWood`. When there's no wood, the hint under the button reads "Need wood: chop in the Forest" (Review Focus 2).
  - Cooldown: `$state` plus a timer, cleared by the effect's cleanup.
- [ ] **Step 2: Run `npm run typecheck`.** Expect exit code 0.

### Task 7: The container page

**Files:** Modify `src/pages/index.astro`.

**Interfaces:** Consumes `$campCount`, `summarizeDay` and `totalsOf` from Task 1.

- [ ] **Step 1: Markup.**
  - Replace the How-to-play `<details>` with a `.how-to` block of 3 lines:
    1. "Give each survivor a job in the 🌲 Forest."
    2. "Press ▶ Play. Every 10 s a day passes and everyone eats 1 food."
    3. "Click the island buttons to help. Finish the raft before day 20!"
  - The block shows while `data-status="ready"` and is hidden by CSS for any other status.
  - Rename the HUD's "Alive" label to "Camp". Remove the food-days danger logic; show danger when food < `$foodPerDay`.
- [ ] **Step 2: Script.**
  - Keep `let dayStart: DayTotals` and `let lastDay: number`.
  - In a `$game.subscribe`, when `state.day > lastDay` or the status becomes won/lost, log `📊 ` + `summarizeDay(...)` with kind `'system'`, flash each HUD stat with a `+n`/`−n` badge (class `flash-up`/`flash-down`, removed after 900 ms), and reset the snapshot.
  - On a `restart` event, reset `dayStart` and `lastDay` without logging (Review Focus 5).
  - Toasts only for `storm`, `crate`, `fever`, `left`, `won` and `lost`. Remove the castaway, termites and calm icons and strings.
- [ ] **Step 3: Verify in the browser (production preview).**
  - Plan the jobs and press Play. After 10 s the log shows a "📊 Day 1: …" line and the HUD numbers flash.
  - Pause during a cooldown: the button stays disabled (Review Focus 3).
  - Restart mid-day: no stray summary line.
  - Check mobile at 390 px and desktop at 1400 px, and confirm the console has no errors.

### Task 8: Docs and the final check

**Files:** Modify `NOTES.md`, `README.md` (the game paragraph and the islands table roles), `docs/DESIGN.md`, `docs/screenshots/*`.

- [ ] **Step 1: Update NOTES.md.**
  - Re-verify every line range with the boundary-print script.
  - Replace the bugs that no longer exist in code with their current fixes.
  - The half-rations healing bug is gone with health, so keep it only as history in DESIGN.md and drop it from NOTES.
- [ ] **Step 2: Update the README game paragraph** to the new rules (10 s days, day 20, 3 events, eat 1 food).
- [ ] **Step 3: Retake the 4 screenshots.**
- [ ] **Step 4: Run** `npm install`, `npm run build`, `npx astro check`, `npm run typecheck` and `npx vitest run`. Expect a successful build, 0 errors and all tests passing.
