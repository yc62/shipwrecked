# Shipwrecked — Game Design Doc

> Approved design. Tuning numbers live in `src/config.ts`; if they change, update the "Balance" section here.

## Pitch
Four castaways wash ashore across three islands. The monsoon arrives on **day 40**. Keep everyone fed, cut wood, and finish the raft before the sea closes.

## Core loop (1 day = 5 real seconds)
1. **Plan** while paused: assign each survivor a job.
2. **Play**: days tick. Survivors work automatically; everyone eats.
3. **React**: each island has one manual action (2 clicks/day). Random events hit; re-assign to respond.
4. Repeat until the raft is done (**win**), everyone is dead (**lose**), or the monsoon arrives (**lose**).

Central tension: **food vs. wood.** Every hand on food is a hand off the raft.

## Resources
| Resource | Start | Gained by | Spent by |
|---|---|---|---|
| Food | 8 | Foragers, Farm "Gather", crates | 1 per survivor per day |
| Wood | 0 | Woodcutters, Forest "Chop", crates | Builders, Harbor "Hammer" |
| Raft | 0 / 120 | Builders, "Hammer" | Storms |

## Survivors & jobs
Survivor: `name`, `job`, `health` (0–3), optional `sickDaysLeft`.

| Job | Island | Per day |
|---|---|---|
| Idle | — | nothing |
| Woodcutter | Forest | +3 wood |
| Forager | Farm | +2 food |
| Builder | Harbor | up to 2 wood → +2 raft |

**Hunger:** if food runs short, unfed survivors lose 1 health; fed survivors regain 1 (max 3). Health 0 = dead.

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
| Storm | raft −10 |
| Supply crate | +6 food, +4 wood |
| Fever | a working survivor can't work for 3 days (still eats) |
| Termites | wood −30% |
| Calm seas | builders ×2 today |
| Castaway | a 5th survivor joins (once per run) |

## Balance (starting values)
Reference strategy: 1 woodcutter, 1 forager, 2 builders, 2 clicks/day per island.
- Food: 2 + 2 = 4/day vs 4 eaten → break-even; any fever bites.
- Raft: wood income 3 + 2 = 5/day → ~5 raft/day → 120/5 = 24 days, + ~2 storms → ~day 30. ~10 days slack.
- Run length: wins around day 28–36 ≈ 2:20–3:00; a full 40 days = 3:20.
- Verified by a Vitest "bot" that plays many seeded runs: most should win, a real share should lose.

## State placement
- **Local component state:** animation flags, hover, transient UI.
- **Shared stores (`src/stores/`):** game state + `computed` values (alive, food per day, days of food left, raft %).
- **Event bus (`src/lib/events.ts`):** one-off events (storm, crate, win, lose) for animations and the log.
- **URL / persisted:** `?seed=` for the RNG; best run (fewest days) in `localStorage`.
