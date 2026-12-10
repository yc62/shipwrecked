/**
 * THE GAME LOOP: the clock that makes days pass and rolls random events.
 *
 * This is plain TypeScript, not part of any island, for three reasons:
 *   1. No framework owns the game. If the loop lived in the React island,
 *      the game would depend on React hydrating first.
 *   2. It must run exactly once. Three islands each starting a timer would
 *      make days pass three times as fast.
 *   3. Timers are browser-only. Astro renders islands on the server at build
 *      time, and a setInterval started there would never stop.
 *
 * So the page's own <script> calls `initGame()` once in the browser. The loop
 * only talks to the rest of the app through stores and the event bus. It never
 * touches the DOM, which keeps it testable with fake timers in Node.
 */
import type { GameConfig } from '../config';
import { gameEvents } from './events';
import { createRng, randomSeed } from './rng';
import type { Rng } from './rng';
import * as rules from './rules';
import type { GameStatus } from './types';
import { $bestRun, $game, $status, commit, configureGame } from '../stores/game';

// ---------------------------------------------------------------------------
// Persisted state: best run in localStorage
// ---------------------------------------------------------------------------

export const BEST_RUN_KEY: string = 'shipwrecked:bestRun';

/** The two Storage methods we need. Tests pass a fake object instead of localStorage. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Reads the best run. Missing, corrupt or blocked storage all mean "no record". */
export const loadBestRun = (storage: KeyValueStorage | null): number | null => {
  try {
    const raw: string | null = storage?.getItem(BEST_RUN_KEY) ?? null;
    const value: number = Number(raw);
    return raw !== null && Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null; // e.g. storage disabled in private browsing
  }
};

/** Fewer days is better. */
export const isBetterRun = (day: number, best: number | null): boolean => best === null || day < best;

export const saveBestRun = (storage: KeyValueStorage | null, day: number): void => {
  try {
    storage?.setItem(BEST_RUN_KEY, String(day));
  } catch {
    // Not being able to save a high score must never crash the game.
  }
};

// ---------------------------------------------------------------------------
// The controller
// ---------------------------------------------------------------------------

export interface GameControllerOptions {
  config: GameConfig;
  /** Optional: fixed seed (from `?seed=`). Omitted = new random seed every run. */
  seed?: number;
  /** Optional: where to keep the best run. Omitted = not persisted. */
  storage?: KeyValueStorage | null;
}

export interface GameController {
  play: () => void;
  pause: () => void;
  restart: () => void;
  /** The seed of the current run (shown in the UI so a run can be shared). */
  seed: () => number;
  /** Stops the clock and listeners (used by tests). */
  destroy: () => void;
}

export const createGameController = (options: GameControllerOptions): GameController => {
  const { config }: GameControllerOptions = options;
  const storage: KeyValueStorage | null = options.storage ?? null;
  let seed: number = options.seed ?? randomSeed();
  let rng: Rng = createRng(seed);
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Pausing mid-day KEEPS the rest of the day: resuming continues the same
  // day instead of starting a fresh one. Otherwise pause/resume could stretch
  // a day forever and give unlimited clicks before everyone eats.
  let remainingMs: number = config.dayLengthMs;
  let dayStartedAt: number = 0;

  const advanceDay = (): void => commit(rules.tick($game.get(), config, rng));

  const stopClock = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  /** One setTimeout per day (not setInterval), so each day can start part-way through. */
  const startClock = (): void => {
    stopClock();
    dayStartedAt = Date.now();
    timer = setTimeout((): void => {
      timer = null;
      remainingMs = config.dayLengthMs;
      advanceDay(); // may win or lose, which stops the game
      if ($status.get() === 'playing') startClock();
    }, remainingMs);
  };

  /** Pause: remember how much of today is left. */
  const pauseClock = (): void => {
    if (timer !== null) remainingMs -= Date.now() - dayStartedAt;
    stopClock();
  };

  /** Restart or game over: the next day will be a full one. */
  const resetClock = (): void => {
    stopClock();
    remainingMs = config.dayLengthMs;
  };

  const recordWin = (): void => {
    const day: number = $game.get().day;
    if (!isBetterRun(day, $bestRun.get())) return;
    $bestRun.set(day);
    saveBestRun(storage, day);
  };

  /**
   * The clock follows the status. Whatever changes it (Play button, a tick
   * that loses the game, or a Harbor hammer click that wins it), this one
   * listener starts or stops the timer. `listen` (unlike `subscribe`) doesn't
   * fire immediately, only on changes.
   */
  const unlisten: () => void = $status.listen((status: GameStatus): void => {
    if (status === 'playing') startClock();
    else if (status === 'paused') pauseClock();
    else resetClock();
    if (status === 'won') recordWin();
  });

  // Load the page's config, unless an island already did (see configureGame).
  configureGame(config);
  $bestRun.set(loadBestRun(storage));

  return {
    play: (): void => $game.set(rules.play($game.get())),
    pause: (): void => $game.set(rules.pause($game.get())),
    restart: (): void => {
      // A URL seed replays the same run; otherwise every run is new.
      if (options.seed === undefined) seed = randomSeed();
      rng = createRng(seed);
      $game.set(rules.createInitialState(config)); // status 'ready' -> listener stops the clock
      gameEvents.notify({ type: 'restart', day: 1, message: `A new crew washes ashore (seed ${seed}).` });
    },
    seed: (): number => seed,
    destroy: (): void => {
      stopClock();
      unlisten();
    },
  };
};

// ---------------------------------------------------------------------------
// Singleton entry point for the page
// ---------------------------------------------------------------------------

let instance: GameController | null = null;

/**
 * Starts the game ONCE, in the browser only. Calling it again returns the
 * same controller instead of starting a second clock.
 */
export const initGame = (options: GameControllerOptions): GameController => {
  if (typeof window === 'undefined') {
    throw new Error('initGame() must run in the browser, not during the Astro build.');
  }
  instance ??= createGameController(options);
  return instance;
};
