/**
 * SHARED STATE: the nanostores every island reads and writes.
 *
 * Why do three frameworks see the same data?
 * This module is evaluated once per page. React, Vue and Svelte islands all
 * import `$game` from here and get the very same store object, so a write in
 * the Forest is instantly visible to the Harbor. Each framework just has its
 * own way of subscribing:
 *   - React:  useStore($food)              (@nanostores/react)
 *   - Vue:    useStore($food) -> a Ref     (@nanostores/vue)
 *   - Svelte: $food in markup              (nanostores follow Svelte's store contract)
 *
 * Shape of this file:
 *   1. one source-of-truth atom ($game) + config + best run
 *   2. `computed` selectors: fine-grained, derived, read-only views
 *   3. actions: the ONLY way islands change game state
 *
 * Naming: a leading `$` marks a store (nanostores convention).
 */
import { atom, computed } from 'nanostores';
import type { ReadableAtom, WritableAtom } from 'nanostores';
import { DEFAULT_CONFIG } from '../config';
import type { GameConfig } from '../config';
import { gameEvents } from '../lib/events';
import * as rules from '../lib/rules';
import type { ClickAction, GameEvent, GameState, GameStatus, Job, StepResult, Survivor } from '../lib/types';

// ---------------------------------------------------------------------------
// 1. Source of truth
// ---------------------------------------------------------------------------

/** The tuning in use. Set from the page's build-time props by `configureGame`. */
export const $config: WritableAtom<GameConfig> = atom<GameConfig>(DEFAULT_CONFIG);

/** The whole game. Replaced (never mutated) on every change. */
export const $game: WritableAtom<GameState> = atom<GameState>(rules.createInitialState(DEFAULT_CONFIG));

/** Persisted state: fewest days to escape, loaded from localStorage by the controller. */
export const $bestRun: WritableAtom<number | null> = atom<number | null>(null);

/**
 * Puts the page's build-time config into the stores.
 *
 * The tricky part: every island receives the same `config` prop from the
 * .astro frontmatter and calls this BEFORE reading any store, and so does the
 * game controller. Whoever runs first on the client wins; later calls are
 * no-ops, so a job you assign before the controller starts is not wiped out.
 *
 * Why not let only the controller do it? Hydration order is not guaranteed.
 * If an island rendered before the controller ran, it would show
 * DEFAULT_CONFIG values that don't match the server HTML (built with the page
 * config), and the framework would report a hydration mismatch.
 *
 * On the server (`import.meta.env.SSR`) there is no game in progress, so each
 * render configures from scratch. `force` lets tests reset between cases.
 */
let configured: boolean = false;
export const configureGame = (config: GameConfig, force: boolean = false): void => {
  if (configured && !force && !import.meta.env.SSR) return;
  configured = true;
  $config.set(config);
  $game.set(rules.createInitialState(config));
};

// ---------------------------------------------------------------------------
// 2. Fine-grained derived stores
// ---------------------------------------------------------------------------
// A `computed` store only notifies when ITS value changes. A component
// subscribed to $food doesn't re-render when wood changes, even though both
// live in $game. Primitive values compare with ===, so this is cheap.

export const $day: ReadableAtom<number> = computed($game, (game: GameState): number => game.day);
export const $status: ReadableAtom<GameStatus> = computed($game, (game: GameState): GameStatus => game.status);
export const $food: ReadableAtom<number> = computed($game, (game: GameState): number => game.food);
export const $wood: ReadableAtom<number> = computed($game, (game: GameState): number => game.wood);
export const $raft: ReadableAtom<number> = computed($game, (game: GameState): number => game.raft);
export const $survivors: ReadableAtom<Survivor[]> = computed($game, (game: GameState): Survivor[] => game.survivors);
export const $clicksLeft: ReadableAtom<Record<ClickAction, number>> = computed(
  $game,
  (game: GameState): Record<ClickAction, number> => game.clicksLeft,
);

export const $aliveCount: ReadableAtom<number> = computed(
  $survivors,
  (survivors: Survivor[]): number => survivors.filter(rules.isAlive).length,
);

/** Alive survivors per job. Forest assigns jobs; Farm and Harbor read these counts. */
export const $jobCounts: ReadableAtom<Record<Job, number>> = computed($survivors, rules.countJobs);

/** Food eaten per day. Depends on two stores: computed can take an array. */
export const $foodPerDay: ReadableAtom<number> = computed(
  [$aliveCount, $config],
  (alive: number, config: GameConfig): number => alive * config.foodPerSurvivor,
);

/** Whole days the food pile lasts with no new food. */
export const $daysOfFood: ReadableAtom<number> = computed(
  [$food, $foodPerDay],
  (food: number, perDay: number): number => (perDay === 0 ? Infinity : Math.floor(food / perDay)),
);

/** Raft completion, 0-100. */
export const $raftPct: ReadableAtom<number> = computed(
  [$raft, $config],
  (raft: number, config: GameConfig): number => Math.min(100, Math.round((raft / config.raftGoal) * 100)),
);

/** Alive, not sick, not weak survivors per job: who will actually produce today. */
export const $workers: ReadableAtom<Record<Job, number>> = computed(
  [$survivors, $config],
  (survivors: Survivor[], config: GameConfig): Record<Job, number> =>
    rules.countJobs(survivors.filter((survivor: Survivor): boolean => rules.canWork(survivor, config))),
);

/** Forecast: food gained minus food eaten per day, from jobs alone (no clicks). */
export const $foodBalance: ReadableAtom<number> = computed(
  [$workers, $foodPerDay, $config],
  (workers: Record<Job, number>, eaten: number, config: GameConfig): number =>
    workers.forager * config.foragerFood - eaten,
);

/** Forecast: raft built per day by builders, limited by wood on hand + wood cut today. */
export const $raftPerDay: ReadableAtom<number> = computed(
  [$workers, $wood, $config],
  (workers: Record<Job, number>, wood: number, config: GameConfig): number =>
    Math.min(workers.builder * config.builderRate, wood + workers.woodcutter * config.woodcutterWood),
);

export const $isPlaying: ReadableAtom<boolean> = computed($status, (status: GameStatus): boolean => status === 'playing');

/** Jobs can be changed any time before the game ends (including while paused). */
export const $canPlan: ReadableAtom<boolean> = computed($status, (status: GameStatus): boolean => !rules.isOver(status));

// ---------------------------------------------------------------------------
// 3. Actions
// ---------------------------------------------------------------------------

/**
 * Applies a pure rule's result: store first, THEN events. Order matters:
 * an observer reacting to "won" can read $game and see the final state.
 */
export const commit = (result: StepResult): void => {
  $game.set(result.state);
  result.events.forEach((event: GameEvent): void => gameEvents.notify(event));
};

/** Forest island: give a survivor a new job. */
export const assignJob = (survivorId: number, job: Job): void => {
  $game.set(rules.assignJob($game.get(), survivorId, job));
};

/** Any island's manual button: 'chop' (Forest), 'gather' (Farm), 'hammer' (Harbor). */
export const doAction = (action: ClickAction): void => {
  commit(rules.performAction($game.get(), action, $config.get()));
};
