# Shipwrecked — Game Design Doc

> Approved design. Tuning numbers live in `src/config.ts`; if they change, update the "Balance" section here.

> **Simplified on 2026-12-10** after playtesting: the first version (hearts, click budgets, six events, 6-second days) was hard to follow. See `docs/superpowers/specs/2026-12-10-simplify-game-design.md` for why and what changed.

## Pitch
Four castaways wash ashore across three islands. The monsoon arrives at the end of **day 20**. Keep everyone fed, cut wood, and finish the 140-plank raft before the sea closes.

## Core loop (1 day = 10 real seconds)
1. **Plan** while paused: give each survivor a job.
2. **Play**: days tick. Jobs produce automatically; at night everyone eats 1 food.
3. **Help**: each island has one button (Chop, Gather, Hammer) with no daily limit and a 0.8 s refill bar. Random events hit; re-assign to respond.
4. Repeat until the raft is done (**win**), everyone has left (**lose**), or day 20 ends (**lose**).

Central tension: **food vs. wood.** Every hand on food is a hand off the raft, and every click on Gather is a click not spent on Hammer.

## Resources
| Resource | Start | Gained by | Spent by |
|---|---|---|---|
| Food | 8 | Foragers, Farm "Gather", crates | 1 per survivor per night |
| Wood | 0 | Woodcutters, Forest "Chop", crates | Builders, Harbor "Hammer" |
| Raft planks | 0 / 140 | Builders, "Hammer" | Storms |

## Survivors & jobs
Survivor: `name`, `job`, optional `sickDaysLeft`, optional `leftOnDay`.

| Job | Island | Per day |
|---|---|---|
| Idle (start only) | — | nothing |
| Woodcutter | Forest | +5 wood |
| Forager | Farm | +3 food |
| Builder | Harbor | up to 3 wood → +3 planks |

**Hunger:** everyone in camp eats 1 food each night, in roster order. Anyone left unfed **leaves the camp** (stops eating and working). No hearts, no healing.

## Islands
| Island | Framework | Directive | Player action | Reacts to |
|---|---|---|---|---|
| Forest | React | `client:load` | assign jobs, Chop (+1 wood) | fever, someone leaving |
| Farm | Vue | `client:visible` | Gather (+1 food) | foragers assigned, camp size, crates, someone leaving |
| Harbor | Svelte 5 | `client:idle` | Hammer (1 wood → 1 plank) | builders assigned, wood stock, storms |

The `.astro` page owns the HUD (day, food, wood, planks, in camp, status), Play/Pause/Restart, a 3-line how-to shown before the first Play, and the captain's log with an **end-of-day summary** ("Day 3: food 8 → 7 (−1) · wood … · raft …") plus +/− badges on the HUD. Build-time values flow from the frontmatter as island props and a `data-config` attribute.

## Random events
From day 3, 30% chance per day of one event. Seeded RNG: `?seed=123` replays a run.

| Event | Effect |
|---|---|
| Storm | raft −20 planks (not below 0) |
| Supply crate | +6 food, +4 wood |
| Fever | a working survivor can't work for 2 days (still eats); never rolled when nobody works |

## Balance (tuned with bots)
`src/lib/balance.test.ts` plays 300 seeded runs per strategy. All bots but greedy use the jobs woodcutter, forager, builder, builder, and spend clicks by priority: gather if tonight's meal is short, else hammer if there's wood, else chop.

| Bot | Plays like | Win rate | Avg. win day |
|---|---|---|---|
| attentive | 12 clicks a day (about one a second) | ~90% | ~15.4 (≈ 2:34) |
| sloppy | 5 clicks a day | ~20% | ~19 |
| no clicks | never presses island buttons | 0% | — |
| greedy | no foragers, never gathers | 0% | — |

Why these numbers: jobs alone make ~3 planks/day (wood-limited), which can't reach 140 by day 20, so clicking matters. But jobs do most of the work, so a few well-placed clicks decide close runs.

Balance bug found by the bots during the simplification: with unlimited clicks and the old job rates (wood 3, builders 2), clicks were worth more than jobs. 12 clicks a day won 100% by day 13 while 5 never won. Fixed with stronger jobs (wood 5, builders 3), a 140 goal, storms of 20, and the per-button refill bar.

## Player guidance
- A 3-line how-to above the islands until the first Play.
- Every button says what it does and costs, e.g. "🔨 Hammer · 1 wood → 1 plank".
- Forest hint: "Start here: give each survivor a job" on day 1, then "N survivor(s) idle" if anyone has no job.
- Farm warning when food won't cover tonight's meal; Harbor hint when there's no wood to hammer.
- The end-of-day summary in the log, and +/− badges on the HUD numbers.
- Toasts only for storms, crates, fevers, someone leaving.

## State placement
- **Local component state:** animation flags, each button's cooldown flag, transient UI.
- **Shared stores (`src/stores/`):** game state + `computed` values (in camp, workers per job, food eaten per day, raft %).
- **Event bus (`src/lib/events.ts`):** one-off events (storm, crate, win, lose) for animations and the log.
- **URL / persisted:** `?seed=` for the RNG; best run (fewest days) in `localStorage`.
