# Shipwrecked — Game Design Doc

> Approved design. Tuning numbers live in `src/config.ts`; if they change, update the "Balance" section here.

## Pitch
Four castaways wash ashore across three islands. The monsoon arrives on **day 40**. Keep everyone fed, cut wood, and finish the raft before the sea closes.

## Core loop (1 day = 6 real seconds)
1. **Plan** while paused: assign each survivor a job.
2. **Play**: days tick. Survivors work automatically; everyone eats.
3. **React**: each island has one manual action (2 clicks/day). Random events hit; re-assign to respond.
4. Repeat until the raft is done (**win**), everyone is dead (**lose**), or the monsoon arrives (**lose**).

Central tension: **food vs. wood.** Every hand on food is a hand off the raft.

## Resources
| Resource | Start | Gained by | Spent by |
|---|---|---|---|
| Food | 16 | Foragers, Farm "Gather", crates | 2 per survivor per day |
| Wood | 0 | Woodcutters, Forest "Chop", crates | Builders, Harbor "Hammer" |
| Raft | 0 / 140 | Builders, "Hammer" | Storms |

## Survivors & jobs
Survivor: `name`, `job`, `health` (0–3), optional `sickDaysLeft`.

| Job | Island | Per day |
|---|---|---|
| Idle | — | nothing |
| Woodcutter | Forest | +3 wood |
| Forager | Farm | +5 food |
| Builder | Harbor | up to 2 wood → +2 raft |

**Hunger:** if food runs short, the weakest eat first and unfed survivors lose 1 health. Everyone heals 1 (max 3) only on days the *whole camp* eats. At health 1 a survivor is **too weak to work**; at 0 they die.

## Islands
| Island | Framework | Directive | Player action | Reacts to |
|---|---|---|---|---|
| Forest | React | `client:load` | assign jobs, Chop (+1 wood) | fever, termites, castaway, win |
| Farm | Vue | `client:visible` | Gather (+1 food) | survivor count (days of food left), crates, hunger |
| Harbor | Svelte 5 | `client:idle` | Hammer (1 wood → 1 raft) | builders assigned, wood stock, storms |

The `.astro` page owns the HUD (day, food, wood, alive, status), Play/Pause/Restart, and an event log, driven by its own `<script>`. Build-time values (starting resources, days to escape, raft goal, names) flow from frontmatter as island props and `data-*` attributes.

## Random events
From day 4, 30% chance per day of one event. Seeded RNG: `?seed=123` replays a run.

| Event | Effect |
|---|---|
| Storm | raft −15 |
| Supply crate | +10 food, +4 wood |
| Fever | a working survivor can't work for 3 days (still eats) |
| Termites | wood −30% |
| Calm seas | builders ×2 today |
| Castaway | a 5th survivor joins (once per run) |

## Balance (tuned with bots)
`src/lib/balance.test.ts` plays 300 seeded runs per strategy:

| Bot | Plays like | Win rate | Avg. win day |
|---|---|---|---|
| attentive | feeds the camp, clicks every day | ~93% | ~32 (≈ 3:10) |
| sloppy | same, but clicks every other day | ~43% | ~36 |
| no clicks | never presses island buttons | ~0% | — |
| greedy | never assigns a forager | ~1% | — |

Why these numbers: 4 survivors eat 8/day; a forager makes 5 and Gather adds 2, so feeding everyone takes **2 foragers** (surplus) or **1 forager + luck** (deficit). That is the core decision every few days. The two remaining hands build ~4–5 raft/day, so 140 raft (+ storms) lands right around day 30–36 of 40.

Two balance bugs found by the bots and fixed:
1. When every *fed* survivor healed, "weakest eats first" made half rations sustainable forever. Now healing needs a full camp meal.
2. With cheap food, two survivors fed by clicks built almost as fast as four. Fixed by doubling food cost (2/day, forager 5) and adding "too weak to work".

Real-time check (phase 5): a bot playing the production build through the actual UI won seed 3 on day 33 in 3:18.

## Player guidance (phase 5 polish)
- Forest hint: "Start here: give each survivor a job" on day 1, then "N survivors resting" if anyone is idle.
- Farm warning when nobody forages and food is falling.
- Harbor pace line: raft needed per day vs. what builders + Hammer can make.
- Toasts for big events (the log may be off-screen on phones), plus island jump links in the HUD on narrow screens.

## State placement
- **Local component state:** animation flags, hover, transient UI.
- **Shared stores (`src/stores/`):** game state + `computed` values (alive, food per day, days of food left, raft %).
- **Event bus (`src/lib/events.ts`):** one-off events (storm, crate, win, lose) for animations and the log.
- **URL / persisted:** `?seed=` for the RNG; best run (fewest days) in `localStorage`.
