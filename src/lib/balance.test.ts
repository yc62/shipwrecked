/**
 * BALANCE TESTS: "the game is tense but winnable", as something a test checks.
 *
 * A few simple bots play hundreds of seeded runs using only the pure rules.
 * If someone changes a number in src/config.ts and makes the game trivial or
 * impossible, these tests fail. Run `npx vitest run balance` to see the stats.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../config';
import type { GameConfig } from '../config';
import { createRng } from './rng';
import type { Rng } from './rng';
import * as rules from './rules';
import type { ClickAction, GameState, Job, LoseReason, Survivor } from './types';

interface Strategy {
  name: string;
  /** Island-button clicks per day (a person can only click so fast and so often). */
  clicksPerDay: number;
  /** Jobs handed out, in roster order, to the survivors still in camp. */
  jobs: readonly Job[];
  /** Does this player ever press Gather? */
  gathers: boolean;
}

interface RunResult {
  won: boolean;
  day: number;
  lostReason?: LoseReason;
}

interface Stats {
  winRate: number;
  avgWinDay: number;
  monsoonLosses: number;
  starvedLosses: number;
}

/** Each morning, hand out the strategy's jobs to whoever is still in camp. */
const planJobs = (state: GameState, strategy: Strategy): GameState =>
  state.survivors
    .filter(rules.isInCamp)
    .reduce(
      (current: GameState, survivor: Survivor, index: number): GameState =>
        rules.assignJob(current, survivor.id, strategy.jobs[index] ?? 'builder'),
      state,
    );

/** Food the camp will have at dinner without clicking: pile + today's foraging. */
const foodAtDinner = (state: GameState, config: GameConfig): number =>
  state.food + rules.countJobs(state.survivors.filter(rules.canWork)).forager * config.foragerFood;

/**
 * Spends the day's clicks by a simple priority, like an attentive human:
 * make sure everyone eats tonight, then hammer any wood, else chop more.
 */
const useClicks = (state: GameState, config: GameConfig, strategy: Strategy): GameState => {
  let current: GameState = state;
  for (let i: number = 0; i < strategy.clicksPerDay && current.status === 'playing'; i++) {
    const hungry: boolean = foodAtDinner(current, config) < rules.foodNeededPerDay(current, config);
    const action: ClickAction =
      strategy.gathers && hungry ? 'gather' : current.wood >= config.hammerWood ? 'hammer' : 'chop';
    current = rules.performAction(current, action, config).state;
  }
  return current;
};

export const playRun = (seed: number, strategy: Strategy, config: GameConfig = DEFAULT_CONFIG): RunResult => {
  const rng: Rng = createRng(seed);
  let state: GameState = rules.play(rules.createInitialState(config));
  while (state.status === 'playing') {
    state = useClicks(planJobs(state, strategy), config, strategy);
    if (state.status !== 'playing') break; // a hammer click can win
    state = rules.tick(state, config, rng).state;
  }
  return state.lostReason === undefined
    ? { won: state.status === 'won', day: state.day }
    : { won: false, day: state.day, lostReason: state.lostReason };
};

const RUNS: number = 300;

export const simulate = (strategy: Strategy, config: GameConfig = DEFAULT_CONFIG): Stats => {
  const results: RunResult[] = Array.from({ length: RUNS }, (_: unknown, seed: number): RunResult =>
    playRun(seed + 1, strategy, config),
  );
  const wins: RunResult[] = results.filter((r: RunResult): boolean => r.won);
  return {
    winRate: wins.length / RUNS,
    avgWinDay: wins.reduce((sum: number, r: RunResult): number => sum + r.day, 0) / Math.max(1, wins.length),
    monsoonLosses: results.filter((r: RunResult): boolean => r.lostReason === 'monsoon').length,
    starvedLosses: results.filter((r: RunResult): boolean => r.lostReason === 'starved').length,
  };
};

// --- strategies ------------------------------------------------------------

const BALANCED: readonly Job[] = ['woodcutter', 'forager', 'builder', 'builder'];

/** Sensible jobs and clicking as fast as the shared refill allows (~12 per 10 s day). */
const attentive: Strategy = { name: 'attentive', clicksPerDay: 12, jobs: BALANCED, gathers: true };

/** Same plan, but clicks much less: a distracted human. */
const sloppy: Strategy = { ...attentive, name: 'sloppy', clicksPerDay: 5 };

/** Sets jobs sensibly but never presses the island buttons. */
const noClicks: Strategy = { ...attentive, name: 'no clicks', clicksPerDay: 0 };

/** Ignores food entirely: no foragers, never gathers, everyone works on the raft. */
const greedy: Strategy = {
  name: 'greedy',
  clicksPerDay: 12,
  jobs: ['woodcutter', 'woodcutter', 'builder', 'builder'],
  gathers: false,
};

describe('balance (default config)', (): void => {
  const report = (strategy: Strategy): Stats => {
    const stats: Stats = simulate(strategy);
    console.log(
      `[balance] ${strategy.name.padEnd(10)} win ${(stats.winRate * 100).toFixed(0)}%` +
        ` | avg win day ${stats.avgWinDay.toFixed(1)}` +
        ` | monsoon ${stats.monsoonLosses} | starved ${stats.starvedLosses}`,
    );
    return stats;
  };

  it('an attentive player usually wins, but not always, in about 2-3.5 minutes', (): void => {
    const stats: Stats = report(attentive);
    expect(stats.winRate).toBeGreaterThan(0.7);
    expect(stats.winRate).toBeLessThan(0.95); // bad luck can still beat you
    // Real time = days x day length.
    const seconds: number = (stats.avgWinDay * DEFAULT_CONFIG.dayLengthMs) / 1000;
    console.log(`[balance] attentive avg win time ${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`);
    expect(seconds).toBeGreaterThan(120);
    expect(seconds).toBeLessThan(210);
  });

  it('even a full-length run (monsoon day) stays under 3.5 minutes', (): void => {
    expect((DEFAULT_CONFIG.daysToEscape * DEFAULT_CONFIG.dayLengthMs) / 1000).toBeLessThanOrEqual(210);
  });

  it('a distracted player wins sometimes (tense, not hopeless)', (): void => {
    const stats: Stats = report(sloppy);
    expect(stats.winRate).toBeGreaterThan(0.15);
    expect(stats.winRate).toBeLessThan(0.6);
  });

  it('never pressing the island buttons almost always loses', (): void => {
    expect(report(noClicks).winRate).toBeLessThan(0.1);
  });

  it('ignoring food almost always loses', (): void => {
    expect(report(greedy).winRate).toBeLessThan(0.1);
  });
});
