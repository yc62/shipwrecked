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
  assignJob,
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
