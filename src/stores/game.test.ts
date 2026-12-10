import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../config';
import { gameEvents } from '../lib/events';
import * as rules from '../lib/rules';
import {
  $aliveCount,
  $config,
  $daysOfFood,
  $foodPerDay,
  $game,
  $jobCounts,
  $raftPct,
  $foodBalance,
  $raftPerDay,
  assignJob,
  configureGame,
  doAction,
} from './game';

describe('stores', () => {
  beforeEach((): void => {
    $config.set(DEFAULT_CONFIG);
    $game.set(rules.play(rules.createInitialState(DEFAULT_CONFIG)));
  });
  afterEach((): void => gameEvents.clear());

  it('computed stores derive from $game', () => {
    expect($aliveCount.get()).toBe(4);
    expect($foodPerDay.get()).toBe(4 * DEFAULT_CONFIG.foodPerSurvivor);
    expect($daysOfFood.get()).toBe(Math.floor(DEFAULT_CONFIG.startingFood / (4 * DEFAULT_CONFIG.foodPerSurvivor)));
    $game.set({ ...$game.get(), raft: DEFAULT_CONFIG.raftGoal / 2 });
    expect($raftPct.get()).toBe(50);
  });

  it('assignJob updates $jobCounts', () => {
    assignJob(1, 'builder');
    assignJob(2, 'builder');
    expect($jobCounts.get()).toEqual({ idle: 2, woodcutter: 0, forager: 0, builder: 2 });
  });

  it('a computed store does not notify when its own value did not change', () => {
    const listener = vi.fn();
    const off: () => void = $raftPct.listen(listener);
    doAction('chop'); // wood changes, raft does not
    expect(listener).not.toHaveBeenCalled();
    off();
  });

  it('doAction updates the store before emitting events', () => {
    $game.set({ ...$game.get(), wood: 5, raft: DEFAULT_CONFIG.raftGoal - 1 });
    const seen: string[] = [];
    gameEvents.subscribe((): void => {
      seen.push($game.get().status); // observers see the NEW state
    });
    doAction('hammer');
    expect(seen).toEqual(['won']);
  });
});

describe('configureGame', () => {
  it('force resets the game with a new config', () => {
    configureGame({ ...DEFAULT_CONFIG, startingFood: 99 }, true);
    expect($game.get().food).toBe(99);
    configureGame(DEFAULT_CONFIG, true);
    expect($game.get().food).toBe(DEFAULT_CONFIG.startingFood);
  });
});

describe('forecast stores', () => {
  beforeEach((): void => configureGame(DEFAULT_CONFIG, true));

  it('$foodBalance counts only foragers who can work', () => {
    assignJob(1, 'forager');
    assignJob(2, 'forager');
    const eaten: number = 4 * DEFAULT_CONFIG.foodPerSurvivor;
    expect($foodBalance.get()).toBe(2 * DEFAULT_CONFIG.foragerFood - eaten);
    $game.set({
      ...$game.get(),
      survivors: $game.get().survivors.map((s) => (s.id === 1 ? { ...s, sickDaysLeft: 2 } : s)),
    });
    expect($foodBalance.get()).toBe(DEFAULT_CONFIG.foragerFood - eaten);
  });

  it('$raftPerDay is limited by wood', () => {
    assignJob(1, 'builder');
    assignJob(2, 'builder');
    expect($raftPerDay.get()).toBe(0); // no wood yet
    $game.set({ ...$game.get(), wood: 3 });
    expect($raftPerDay.get()).toBe(3);
    $game.set({ ...$game.get(), wood: 50 });
    expect($raftPerDay.get()).toBe(2 * DEFAULT_CONFIG.builderRate);
  });
});
