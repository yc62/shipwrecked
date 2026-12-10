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
  /** Use the island buttons on this day? */
  clicksOn: (day: number) => boolean;
  /** How many survivors should forage, given the current state. */
  foragers: (state: GameState, config: GameConfig) => number;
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

/** Re-plan every morning: foragers first, then ~1 woodcutter per 2 builders. */
const planJobs = (state: GameState, config: GameConfig, strategy: Strategy): GameState => {
  const alive: Survivor[] = state.survivors.filter(rules.isAlive);
  const foragers: number = Math.min(alive.length, strategy.foragers(state, config));
  const rest: number = alive.length - foragers;
  const cutters: number = rest === 0 ? 0 : Math.max(1, Math.round(rest / 3));
  return alive.reduce((current: GameState, survivor: Survivor, index: number): GameState => {
    const job: Job = index < foragers ? 'forager' : index < foragers + cutters ? 'woodcutter' : 'builder';
    return rules.assignJob(current, survivor.id, job);
  }, state);
};

const useClicks = (state: GameState, config: GameConfig): GameState => {
  const order: ClickAction[] = ['gather', 'chop', 'hammer'];
  return order.reduce((current: GameState, action: ClickAction): GameState => {
    let next: GameState = current;
    for (let i: number = 0; i < config.clicksPerDay; i++) next = rules.performAction(next, action, config).state;
    return next;
  }, state);
};

export const playRun = (seed: number, strategy: Strategy, config: GameConfig = DEFAULT_CONFIG): RunResult => {
  const rng: Rng = createRng(seed);
  let state: GameState = rules.play(rules.createInitialState(config));
  while (state.status === 'playing') {
    state = planJobs(state, config, strategy);
    if (strategy.clicksOn(state.day)) state = useClicks(state, config);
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

/** Foragers needed so that foraging + Gather clicks cover today's meal. */
const foragersToBreakEven = (state: GameState, config: GameConfig): number => {
  const shortfall: number = rules.foodNeededPerDay(state, config) - config.clicksPerDay * config.gatherFood;
  return Math.ceil(Math.max(0, shortfall) / config.foragerFood);
};

/** Near-perfect play: feeds the camp, and spends a food surplus (4+ days) on the raft. */
const attentive: Strategy = {
  name: 'attentive',
  clicksOn: (): boolean => true,
  foragers: (state: GameState, config: GameConfig): number => {
    const needed: number = foragersToBreakEven(state, config);
    const plenty: boolean = state.food >= rules.foodNeededPerDay(state, config) * 4;
    return plenty ? Math.max(0, needed - 1) : needed;
  },
};

/** Plans like the attentive bot but only clicks on odd days: a distracted human. */
const sloppy: Strategy = { ...attentive, name: 'sloppy', clicksOn: (day: number): boolean => day % 2 === 1 };

/** Sets jobs sensibly but never presses the island buttons. */
const noClicks: Strategy = { ...attentive, name: 'no clicks', clicksOn: (): boolean => false };

/** Ignores food entirely: everyone works on the raft. */
const greedy: Strategy = { name: 'greedy', clicksOn: (): boolean => true, foragers: (): number => 0 };

describe('balance (default config)', () => {
  const report = (strategy: Strategy): Stats => {
    const stats: Stats = simulate(strategy);
    console.log(
      `[balance] ${strategy.name.padEnd(10)} win ${(stats.winRate * 100).toFixed(0)}%` +
        ` | avg win day ${stats.avgWinDay.toFixed(1)}` +
        ` | monsoon ${stats.monsoonLosses} | starved ${stats.starvedLosses}`,
    );
    return stats;
  };

  it('a near-perfect player usually wins, but not always, in 2-4 minutes', () => {
    const stats: Stats = report(attentive);
    expect(stats.winRate).toBeGreaterThan(0.8);
    expect(stats.winRate).toBeLessThan(1); // bad luck can still beat you
    // Real time = days x day length. The design target is a 2-4 minute run.
    const seconds: number = (stats.avgWinDay * DEFAULT_CONFIG.dayLengthMs) / 1000;
    console.log(`[balance] attentive avg win time ${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`);
    expect(seconds).toBeGreaterThan(120);
    expect(seconds).toBeLessThan(240);
  });

  it('even a full-length run (monsoon day) stays under ~4 minutes', () => {
    expect((DEFAULT_CONFIG.daysToEscape * DEFAULT_CONFIG.dayLengthMs) / 1000).toBeLessThanOrEqual(240);
  });

  it('a distracted player wins sometimes (tense, not hopeless)', () => {
    const stats: Stats = report(sloppy);
    expect(stats.winRate).toBeGreaterThan(0.2);
    expect(stats.winRate).toBeLessThan(0.8);
  });

  it('never pressing the island buttons almost always loses', () => {
    expect(report(noClicks).winRate).toBeLessThan(0.1);
  });

  it('ignoring food almost always loses', () => {
    expect(report(greedy).winRate).toBeLessThan(0.1);
  });
});
