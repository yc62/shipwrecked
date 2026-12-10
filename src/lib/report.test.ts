import { describe, expect, it } from 'vitest';
import { summarizeDay, totalsOf } from './report';
import { createInitialState } from './rules';
import { DEFAULT_CONFIG } from '../config';
import type { GameState } from './types';

describe('summarizeDay (the end-of-day log line)', (): void => {
  it('shows each resource before -> after with the change', (): void => {
    expect(summarizeDay(3, { food: 8, wood: 2, raft: 20 }, { food: 7, wood: 5, raft: 26 })).toBe(
      'Day 3: food 8 → 7 (−1) · wood 2 → 5 (+3) · raft 20 → 26 (+6)',
    );
  });

  it('writes an unchanged value as ±0', (): void => {
    expect(summarizeDay(1, { food: 4, wood: 0, raft: 0 }, { food: 4, wood: 0, raft: 0 })).toBe(
      'Day 1: food 4 → 4 (±0) · wood 0 → 0 (±0) · raft 0 → 0 (±0)',
    );
  });

  it('totalsOf picks the three resources out of a game state', (): void => {
    const state: GameState = { ...createInitialState(DEFAULT_CONFIG), food: 5, wood: 6, raft: 7 };
    expect(totalsOf(state)).toEqual({ food: 5, wood: 6, raft: 7 });
  });
});
