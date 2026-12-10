# Simplify Shipwrecked to its core: design

## Why
Playtesting feedback from the author: the UI and rules are hard to follow. It isn't clear what each button does,
and a new day arrives every 6 seconds, before the player can see what the last one did. The assignment brief also
says "Don't make the game too complicated", with food made by simply clicking a button.

## Goals
- A first-time player understands every button without reading instructions.
- Each day is slow enough to watch, and the player can see what it changed.
- The game still meets every assignment requirement: resources change over time, player actions, win/lose/restart,
  random events, play/pause, 3 islands in 3 frameworks talking to each other and to the container.

## Non-goals / anti-goals
- No new features. This change only removes and clarifies.
- Don't change the architecture (nanostores, Subject/Observer bus, pure rules, browser-only clock, directives,
  container wiring), so most NOTES.md topics stay valid.
- Don't make it turn-based: the brief requires time to pass on its own.

## Approaches considered
- **A. Keep the rules, slow down and explain.** Smallest change, but the game stays just as complicated.
- **B. Cut to the core (chosen by the author).** Fewer rules, one number per thing, slower days.
- **C. Turn-based "End day".** Ruled out, because the brief requires time to pass on its own.

## The rules after the change
| Thing | Before | After |
|---|---|---|
| Day length | 6 s, 40 days | **10 s, 20 days** (a run of about 3 minutes or less) |
| Jobs | Rest / Wood / Food / Raft | **Wood / Food / Raft**. Survivors start *idle*; there's no Rest button. |
| Hunger | Hearts, weak at 1 heart, feeding order, healing | **Each survivor eats 1 food a day. If there isn't enough food, one survivor per missing food leaves the camp.** |
| Island buttons | 2 hidden uses per day | **Click as often as you like**, with a short visible cooldown (≈0.8 s refill bar) so button-mashing can't break the game. |
| Events | storm, crate, fever, termites, calm seas, castaway | **storm** (raft −), **crate** (food + wood), **fever** (one worker can't work for 2 days) |
| Win / lose | raft done / everyone dead or monsoon | unchanged: **raft done** / **no survivors left** or **day 20 ends** |
| Forecasts | "days of food", "−8/day from jobs", "need ~X/day, making ~Y/day" | **One plain line per island**, e.g. "3 foragers → +6 food a day". |

Starting values and production rates are tuned with the balance bots. Targets:
- An attentive player wins most runs (about 70–90%).
- A player who never clicks almost always loses.
- A player who ignores food almost always loses.
- A full run lasts at most about 3½ minutes.

## UI changes
- **Every button says what it does and what it costs**, e.g. "🪓 Chop wood · +1 wood" and "🔨 Hammer · 1 wood → 1 plank".
  A cooldown bar fills inside the button.
- **"End of day" report:** when a day ends, the captain's log adds one summary line
  ("Day 3: +7 food, −4 eaten · +3 wood · +2 planks"), and the HUD numbers briefly flash +/−.
  This is the main fix for "hard to track".
- **How to play** becomes 3 short lines that stay visible above the islands until the first Play.
- The duplicate and forecast stats are removed. Each island shows its main number, its workers and its button.
- Toasts appear only for the 3 events, win and lose.

## Left to the builder
- Exact config numbers, found by bot tuning.
- Which helpers and computed stores to delete.
- Updating the tests, NOTES.md line ranges, README game paragraph and docs/DESIGN.md to match.
