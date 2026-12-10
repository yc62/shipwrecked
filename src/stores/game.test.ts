import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { DEFAULT_CONFIG } from '../config';
import { gameEvents } from '../lib/events';
import * as rules from '../lib/rules';
import type { Survivor } from '../lib/types';
import {
  $campCount,
  $handsBusy,
  $config,
  $foodPerDay,
  $game,
  $jobCounts,
  $raftPct,
  $workers,
  assignJob,
  configureGame,
  doAction,
} from './game';

describe('stores', (): void => {
  beforeEach((): void => {
    $config.set(DEFAULT_CONFIG);
    $game.set(rules.play(rules.createInitialState(DEFAULT_CONFIG)));
    $handsBusy.set(false); // a refill from the previous test may still be pending
  });
  afterEach((): void => gameEvents.clear());

  it('computed stores derive from $game', (): void => {
    expect($campCount.get()).toBe(4);
    expect($foodPerDay.get()).toBe(4 * DEFAULT_CONFIG.foodPerSurvivor);
    $game.set({ ...$game.get(), raft: DEFAULT_CONFIG.raftGoal / 2 });
    expect($raftPct.get()).toBe(50);
  });

  it('assignJob updates $jobCounts', (): void => {
    assignJob(1, 'builder');
    assignJob(2, 'builder');
    expect($jobCounts.get()).toEqual({ idle: 2, woodcutter: 0, forager: 0, builder: 2 });
  });

  it('a computed store does not notify when its own value did not change', (): void => {
    const listener: Mock = vi.fn();
    const off: () => void = $raftPct.listen(listener);
    doAction('chop'); // wood changes, raft does not
    expect(listener).not.toHaveBeenCalled();
    off();
  });

  it('doAction updates the store before emitting events', (): void => {
    $game.set({ ...$game.get(), wood: 5, raft: DEFAULT_CONFIG.raftGoal - 1 });
    const seen: string[] = [];
    gameEvents.subscribe((): void => {
      seen.push($game.get().status); // observers see the NEW state
    });
    doAction('hammer');
    expect(seen).toEqual(['won']);
  });
});

describe('the shared click refill (one pair of hands)', (): void => {
  beforeEach((): void => {
    vi.useFakeTimers();
    $handsBusy.set(false);
    configureGame(DEFAULT_CONFIG, true);
    $game.set(rules.play($game.get()));
  });
  afterEach((): void => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('a click on any island blocks every island button until the refill ends', (): void => {
    doAction('gather');
    expect($handsBusy.get()).toBe(true);
    doAction('chop'); // a different island, still refilling
    expect($game.get().wood).toBe(DEFAULT_CONFIG.startingWood);
    vi.advanceTimersByTime(DEFAULT_CONFIG.clickCooldownMs);
    expect($handsBusy.get()).toBe(false);
    doAction('chop');
    expect($game.get().wood).toBe(DEFAULT_CONFIG.startingWood + DEFAULT_CONFIG.chopWood);
  });

  it('a click that does nothing (hammer with no wood) does not start a refill', (): void => {
    doAction('hammer');
    expect($handsBusy.get()).toBe(false);
  });
});

describe('configureGame', (): void => {
  it('force resets the game with a new config', (): void => {
    configureGame({ ...DEFAULT_CONFIG, startingFood: 99 }, true);
    expect($game.get().food).toBe(99);
    configureGame(DEFAULT_CONFIG, true);
    expect($game.get().food).toBe(DEFAULT_CONFIG.startingFood);
  });
});

describe('camp and worker stores', (): void => {
  beforeEach((): void => configureGame(DEFAULT_CONFIG, true));

  it('$campCount drops when a survivor leaves', (): void => {
    $game.set({
      ...$game.get(),
      survivors: $game.get().survivors.map((s: Survivor): Survivor => (s.id === 2 ? { ...s, leftOnDay: 1 } : s)),
    });
    expect($campCount.get()).toBe(3);
    expect($foodPerDay.get()).toBe(3 * DEFAULT_CONFIG.foodPerSurvivor);
  });

  it('$workers leaves out sick survivors', (): void => {
    assignJob(1, 'forager');
    assignJob(2, 'forager');
    $game.set({
      ...$game.get(),
      survivors: $game.get().survivors.map((s: Survivor): Survivor => (s.id === 1 ? { ...s, sickDaysLeft: 2 } : s)),
    });
    expect($workers.get().forager).toBe(1);
    expect($jobCounts.get().forager).toBe(2);
  });
});
