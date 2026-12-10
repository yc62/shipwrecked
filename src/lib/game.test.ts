import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../config';
import type { GameConfig } from '../config';
import { $bestRun, $game, assignJob, configureGame } from '../stores/game';
import { gameEvents } from './events';
import {
  BEST_RUN_KEY,
  createGameController,
  initGame,
  isBetterRun,
  loadBestRun,
} from './game';
import type { GameController, KeyValueStorage } from './game';
import type { GameEvent } from './types';

const DAY: number = 1000;
const quiet: GameConfig = { ...DEFAULT_CONFIG, eventChance: 0, dayLengthMs: DAY, startingFood: 100 };

interface FakeStorage extends KeyValueStorage {
  data: Map<string, string>;
}
const fakeStorage = (initial: Record<string, string> = {}): FakeStorage => {
  const data: Map<string, string> = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key: string): string | null => data.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      data.set(key, value);
    },
  };
};

describe('game controller (the clock)', (): void => {
  let game: GameController | null = null;
  const start = (config: GameConfig = quiet, storage: KeyValueStorage | null = null): GameController => {
    configureGame(config, true); // fresh state for every test
    game = createGameController({ config, seed: 1, storage });
    return game;
  };

  beforeEach((): void => {
    vi.useFakeTimers();
  });
  afterEach((): void => {
    game?.destroy();
    game = null;
    gameEvents.clear();
    vi.useRealTimers();
  });

  it('nothing happens until Play', (): void => {
    start();
    vi.advanceTimersByTime(DAY * 10);
    expect($game.get().day).toBe(1);
    expect($game.get().status).toBe('ready');
  });

  it('one day passes per dayLengthMs while playing, and pause stops the clock', (): void => {
    const controller: GameController = start();
    controller.play();
    vi.advanceTimersByTime(DAY * 3);
    expect($game.get().day).toBe(4);
    controller.pause();
    vi.advanceTimersByTime(DAY * 10);
    expect($game.get().day).toBe(4);
    controller.play();
    vi.advanceTimersByTime(DAY);
    expect($game.get().day).toBe(5);
  });

  it('pausing keeps the rest of the day: pause/resume cannot stretch a day', (): void => {
    const controller: GameController = start();
    controller.play();
    vi.advanceTimersByTime(DAY * 0.6);
    controller.pause();
    vi.advanceTimersByTime(DAY * 5); // paused: no time passes in the game
    controller.play();
    vi.advanceTimersByTime(DAY * 0.5); // only the remaining 0.4 day was left
    expect($game.get().day).toBe(2);
    vi.advanceTimersByTime(DAY); // and then full days again
    expect($game.get().day).toBe(3);
  });

  it('pressing Play twice does not start a second clock', (): void => {
    const controller: GameController = start();
    controller.play();
    controller.play();
    vi.advanceTimersByTime(DAY * 2);
    expect($game.get().day).toBe(3);
  });

  it('restart resets the game, stops the clock and announces it', (): void => {
    const controller: GameController = start();
    const events: GameEvent[] = [];
    gameEvents.subscribe((event: GameEvent): void => {
      events.push(event);
    });
    controller.play();
    vi.advanceTimersByTime(DAY * 5);
    controller.restart();
    expect($game.get()).toMatchObject({ day: 1, status: 'ready', raft: 0 });
    vi.advanceTimersByTime(DAY * 5);
    expect($game.get().day).toBe(1);
    expect(events.map((e: GameEvent): string => e.type)).toEqual(['restart']);
  });

  it('the clock stops by itself when the game is lost', (): void => {
    const controller: GameController = start({ ...quiet, daysToEscape: 2 });
    controller.play();
    vi.advanceTimersByTime(DAY * 10);
    expect($game.get()).toMatchObject({ status: 'lost', lostReason: 'monsoon', day: 2 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a win is saved as the best run, but only if it beats the record', (): void => {
    const storage: FakeStorage = fakeStorage();
    const quickWin: GameConfig = { ...quiet, raftGoal: 4, startingWood: 10 };
    const controller: GameController = start(quickWin, storage);
    assignJob(1, 'builder');
    controller.play();
    vi.advanceTimersByTime(DAY * 2); // 2 raft per day -> won at end of day 2
    expect($game.get().status).toBe('won');
    expect(storage.data.get(BEST_RUN_KEY)).toBe('2');
    expect($bestRun.get()).toBe(2);
    expect(vi.getTimerCount()).toBe(0);

    controller.restart(); // a slower win must not overwrite the record
    controller.play();
    vi.advanceTimersByTime(DAY); // nobody assigned this time
    assignJob(1, 'builder');
    vi.advanceTimersByTime(DAY * 3);
    expect($game.get().status).toBe('won');
    expect(storage.data.get(BEST_RUN_KEY)).toBe('2');
  });
});

describe('best run persistence helpers', (): void => {
  it('loads valid records and ignores junk', (): void => {
    expect(loadBestRun(fakeStorage({ [BEST_RUN_KEY]: '17' }))).toBe(17);
    expect(loadBestRun(fakeStorage({ [BEST_RUN_KEY]: 'banana' }))).toBeNull();
    expect(loadBestRun(fakeStorage())).toBeNull();
    expect(loadBestRun(null)).toBeNull();
  });

  it('survives storage that throws', (): void => {
    const broken: KeyValueStorage = {
      getItem: (): string | null => {
        throw new Error('blocked');
      },
      setItem: (): void => {
        throw new Error('blocked');
      },
    };
    expect(loadBestRun(broken)).toBeNull();
  });

  it('fewer days is better', (): void => {
    expect(isBetterRun(20, null)).toBe(true);
    expect(isBetterRun(20, 25)).toBe(true);
    expect(isBetterRun(30, 25)).toBe(false);
  });
});

describe('initGame', (): void => {
  afterEach((): void => {
    vi.unstubAllGlobals();
  });

  it('refuses to run outside the browser (e.g. during the Astro build)', (): void => {
    expect((): GameController => initGame({ config: quiet })).toThrow(/browser/);
  });

  it('starts only once', (): void => {
    vi.stubGlobal('window', {});
    const first: GameController = initGame({ config: quiet, seed: 1 });
    const second: GameController = initGame({ config: quiet, seed: 2 });
    expect(second).toBe(first);
    expect(second.seed()).toBe(1);
    first.destroy();
  });
});
