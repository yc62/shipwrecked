import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../config';
import type { GameConfig } from '../config';
import { createRng } from './rng';
import type { Rng } from './rng';
import * as rules from './rules';
import type { GameState, Job, StepResult, Survivor } from './types';

// Tests use a quiet config (no random events) unless they test events.
const config: GameConfig = { ...DEFAULT_CONFIG, eventChance: 0 };
const rng: Rng = createRng(1);

/** A playing game with every survivor on the given jobs (in order). */
const playingWith = (jobs: Job[], overrides: Partial<GameState> = {}): GameState => {
  const base: GameState = rules.play(rules.createInitialState(config));
  return {
    ...base,
    survivors: base.survivors.map((survivor: Survivor, index: number): Survivor => ({
      ...survivor,
      job: jobs[index] ?? 'idle',
    })),
    ...overrides,
  };
};

const types = (result: StepResult): string[] => result.events.map((event) => event.type);

describe('setup and controls', () => {
  it('creates four healthy idle survivors on day 1, waiting for Play', () => {
    const state: GameState = rules.createInitialState(config);
    expect(state.day).toBe(1);
    expect(state.status).toBe('ready');
    expect(state.food).toBe(config.startingFood);
    expect(state.survivors.map((s) => s.name)).toEqual(['Marina', 'Finn', 'Coral', 'Jonah']);
    expect(state.survivors.every((s) => s.job === 'idle' && s.health === config.maxHealth)).toBe(true);
  });

  it('play/pause only move between the right statuses', () => {
    const ready: GameState = rules.createInitialState(config);
    const playing: GameState = rules.play(ready);
    expect(playing.status).toBe('playing');
    expect(rules.pause(playing).status).toBe('paused');
    expect(rules.play(rules.pause(playing)).status).toBe('playing');
    expect(rules.pause(ready)).toBe(ready); // same object = no-op
    const won: GameState = { ...playing, status: 'won' };
    expect(rules.play(won)).toBe(won);
  });

  it('restart is just a fresh initial state', () => {
    const messy: GameState = playingWith(['builder'], { day: 30, food: 0, raft: 99, status: 'lost' });
    expect(messy.day).toBe(30);
    expect(rules.createInitialState(config)).toEqual(rules.createInitialState(config));
  });
});

describe('assignJob', () => {
  it('changes one survivor and leaves the original state untouched', () => {
    const before: GameState = rules.createInitialState(config);
    const after: GameState = rules.assignJob(before, 2, 'woodcutter');
    expect(after.survivors[1]?.job).toBe('woodcutter');
    expect(before.survivors[1]?.job).toBe('idle'); // immutability
  });

  it('is a no-op for dead survivors, unknown ids and finished games', () => {
    const state: GameState = playingWith([]);
    const dead: GameState = {
      ...state,
      survivors: state.survivors.map((s) => (s.id === 1 ? { ...s, health: 0 } : s)),
    };
    expect(rules.assignJob(dead, 1, 'builder')).toBe(dead);
    expect(rules.assignJob(state, 99, 'builder')).toBe(state);
    const lost: GameState = { ...state, status: 'lost' };
    expect(rules.assignJob(lost, 1, 'builder')).toBe(lost);
  });
});

describe('performAction (manual clicks)', () => {
  it('chop and gather add resources and spend a click', () => {
    const state: GameState = playingWith([]);
    const chopped: GameState = rules.performAction(state, 'chop', config).state;
    expect(chopped.wood).toBe(state.wood + config.chopWood);
    expect(chopped.clicksLeft.chop).toBe(config.clicksPerDay - 1);
    const gathered: GameState = rules.performAction(state, 'gather', config).state;
    expect(gathered.food).toBe(state.food + config.gatherFood);
  });

  it('stops when the daily click budget is used up', () => {
    let state: GameState = playingWith([]);
    for (let i: number = 0; i < config.clicksPerDay + 3; i++) {
      state = rules.performAction(state, 'chop', config).state;
    }
    expect(state.wood).toBe(config.clicksPerDay * config.chopWood);
    expect(state.clicksLeft.chop).toBe(0);
  });

  it('does nothing unless the game is playing', () => {
    const paused: GameState = { ...playingWith([]), status: 'paused' };
    expect(rules.performAction(paused, 'chop', config).state).toBe(paused);
    const ready: GameState = rules.createInitialState(config);
    expect(rules.performAction(ready, 'gather', config).state).toBe(ready);
  });

  it('hammer needs wood and turns it into raft', () => {
    const noWood: GameState = playingWith([], { wood: 0 });
    expect(rules.performAction(noWood, 'hammer', config).state).toBe(noWood);
    const result: GameState = rules.performAction(playingWith([], { wood: 5 }), 'hammer', config).state;
    expect(result.wood).toBe(5 - config.hammerWood);
    expect(result.raft).toBe(config.hammerWood);
  });

  it('a final hammer click wins the game immediately', () => {
    const almost: GameState = playingWith([], { wood: 5, raft: config.raftGoal - 1 });
    const result: StepResult = rules.performAction(almost, 'hammer', config);
    expect(result.state.status).toBe('won');
    expect(types(result)).toEqual(['won']);
  });
});

describe('tick: a normal day', () => {
  it('does nothing while not playing', () => {
    const paused: GameState = { ...playingWith(['woodcutter']), status: 'paused' };
    expect(rules.tick(paused, config, rng).state).toBe(paused);
  });

  it('jobs produce, builders convert wood, everyone eats, day advances', () => {
    const state: GameState = playingWith(['woodcutter', 'forager', 'builder', 'builder'], { food: 10, wood: 1 });
    const next: GameState = rules.tick(state, config, rng).state;
    // wood: 1 + 3 (cutter) = 4, builders can do 2*2 = 4 -> all 4 used
    expect(next.wood).toBe(0);
    expect(next.raft).toBe(4);
    expect(next.food).toBe(10 + config.foragerFood - 4 * config.foodPerSurvivor);
    expect(next.day).toBe(2);
  });

  it('builders are limited by available wood', () => {
    const state: GameState = playingWith(['builder', 'builder', 'builder'], { wood: 3 });
    const next: GameState = rules.tick(state, config, rng).state;
    expect(next.raft).toBe(3);
    expect(next.wood).toBe(0);
  });

  it('resets the click budget each morning', () => {
    const tired: GameState = playingWith([], { clicksLeft: { chop: 0, gather: 0, hammer: 0 } });
    const next: GameState = rules.tick(tired, config, rng).state;
    expect(next.clicksLeft).toEqual({ chop: 2, gather: 2, hammer: 2 });
  });

  it('starving survivors (at weakHealth) eat but are too weak to work', () => {
    const base: GameState = playingWith(['woodcutter', 'woodcutter'], { food: 100 });
    const state: GameState = {
      ...base,
      survivors: base.survivors.map((s) => (s.id === 1 ? { ...s, health: config.weakHealth } : s)),
    };
    const next: GameState = rules.tick(state, config, rng).state;
    expect(next.wood).toBe(config.woodcutterWood); // only Finn worked
    expect(next.survivors[0]?.health).toBe(config.weakHealth + 1); // full meal: recovering
  });

  it('sick survivors eat but do not work, and get better after feverDays', () => {
    let state: GameState = playingWith(['woodcutter'], { food: 100 });
    state = {
      ...state,
      survivors: state.survivors.map((s) => (s.id === 1 ? { ...s, sickDaysLeft: config.feverDays } : s)),
    };
    for (let day: number = 0; day < config.feverDays; day++) {
      state = rules.tick(state, config, rng).state;
    }
    expect(state.wood).toBe(0);
    expect(state.survivors[0]?.sickDaysLeft).toBeUndefined(); // optional field removed
    state = rules.tick(state, config, rng).state;
    expect(state.wood).toBe(config.woodcutterWood);
  });
});

describe('tick: hunger, death and losing', () => {
  it('feeds the weakest first and hurts the rest', () => {
    const base: GameState = playingWith([], { food: 2 * config.foodPerSurvivor }); // enough for two
    const state: GameState = {
      ...base,
      survivors: base.survivors.map((s) => (s.id === 4 ? { ...s, health: 2 } : s)),
    };
    const result: StepResult = rules.tick(state, config, rng);
    const health: number[] = result.state.survivors.map((s) => s.health);
    // Jonah (weakest) and Marina (lowest id at full health) are fed but don't
    // heal, because the camp as a whole went hungry. Finn and Coral lose 1.
    expect(health).toEqual([3, 2, 2, 2]);
    expect(result.state.food).toBe(0);
    expect(types(result)).toEqual(['hunger']);
  });

  it('a full camp meal heals everyone by 1, up to max health', () => {
    const base: GameState = playingWith([], { food: 100 });
    const state: GameState = { ...base, survivors: base.survivors.map((s) => ({ ...s, health: 1 })) };
    let next: GameState = rules.tick(state, config, rng).state;
    expect(next.survivors.map((s) => s.health)).toEqual([2, 2, 2, 2]);
    next = rules.tick(rules.tick(next, config, rng).state, config, rng).state;
    expect(next.survivors.every((s) => s.health === config.maxHealth)).toBe(true);
  });

  it('half rations are not sustainable (regression: greedy bot never starved)', () => {
    let state: GameState = playingWith([], { food: 0 });
    for (let day: number = 0; day < 12; day++) {
      state = rules.performAction(state, 'gather', config).state;
      state = rules.performAction(state, 'gather', config).state; // 2 food for 4 mouths
      state = rules.tick(state, config, rng).state;
    }
    expect(state.survivors.some((s) => !rules.isAlive(s))).toBe(true);
  });

  it('a survivor at 1 health who goes hungry dies', () => {
    const base: GameState = playingWith([], { food: 0 });
    const state: GameState = {
      ...base,
      survivors: base.survivors.map((s) => (s.id === 1 ? { ...s, health: 1, sickDaysLeft: 2 } : s)),
    };
    const result: StepResult = rules.tick(state, config, rng);
    const marina: Survivor | undefined = result.state.survivors[0];
    expect(marina?.health).toBe(0);
    expect(marina?.diedOnDay).toBe(1);
    expect(marina?.sickDaysLeft).toBeUndefined();
    expect(types(result)).toEqual(['hunger', 'death']);
    expect(result.state.status).toBe('playing'); // others still alive
  });

  it('loses when everyone is dead', () => {
    const base: GameState = playingWith([], { food: 0 });
    const state: GameState = { ...base, survivors: base.survivors.map((s) => ({ ...s, health: 1 })) };
    const result: StepResult = rules.tick(state, config, rng);
    expect(result.state.status).toBe('lost');
    expect(result.state.lostReason).toBe('starved');
    expect(types(result).at(-1)).toBe('lost');
  });

  it('loses when the monsoon day ends without a raft', () => {
    const state: GameState = playingWith([], { food: 100, day: config.daysToEscape });
    const result: StepResult = rules.tick(state, config, rng);
    expect(result.state.status).toBe('lost');
    expect(result.state.lostReason).toBe('monsoon');
    expect(result.state.day).toBe(config.daysToEscape);
  });
});

describe('tick: winning', () => {
  it('wins when builders finish the raft, even on the monsoon day', () => {
    const state: GameState = playingWith(['builder'], {
      food: 100,
      wood: 10,
      raft: config.raftGoal - 2,
      day: config.daysToEscape,
    });
    const result: StepResult = rules.tick(state, config, rng);
    expect(result.state.status).toBe('won');
    expect(result.state.raft).toBe(config.raftGoal);
    expect(types(result)).toEqual(['won']);
  });

  it('finished games ignore further ticks', () => {
    const won: GameState = { ...playingWith([]), status: 'won' };
    expect(rules.tick(won, config, rng).state).toBe(won);
  });
});

describe('random events', () => {
  const eventful: GameConfig = { ...DEFAULT_CONFIG, eventChance: 1 };

  it('never happen during the grace period', () => {
    const state: GameState = playingWith([], { day: eventful.eventGraceDays });
    expect(rules.rollEvent(state, eventful, createRng(7))).toBeNull();
  });

  it('happen after the grace period when the roll succeeds', () => {
    const state: GameState = playingWith([], { day: eventful.eventGraceDays + 1 });
    expect(rules.rollEvent(state, eventful, createRng(7))).not.toBeNull();
    expect(rules.rollEvent(state, config, createRng(7))).toBeNull(); // chance 0
  });

  it('never roll fever with no workers, or castaway twice', () => {
    const state: GameState = playingWith([], { day: 10, castawayArrived: true });
    const seen: Set<string> = new Set<string>();
    const random: Rng = createRng(3);
    for (let i: number = 0; i < 300; i++) seen.add(String(rules.rollEvent(state, eventful, random)));
    expect(seen).toEqual(new Set(['storm', 'crate', 'termites', 'calm']));
  });

  it('same seed => same sequence of events (replayable runs)', () => {
    const state: GameState = playingWith(['woodcutter'], { day: 10 });
    const roll = (seed: number): (string | null)[] => {
      const random: Rng = createRng(seed);
      return Array.from({ length: 20 }, (): string | null => rules.rollEvent(state, eventful, random));
    };
    expect(roll(42)).toEqual(roll(42));
  });

  it('storm damages the raft but not below zero', () => {
    const storm = (raft: number): number =>
      rules.applyEvent(playingWith([], { raft }), 'storm', config, rng).state.raft;
    expect(storm(50)).toBe(50 - config.stormDamage);
    expect(storm(3)).toBe(0);
  });

  it('crate adds food and wood', () => {
    const result: GameState = rules.applyEvent(playingWith([], { food: 1, wood: 1 }), 'crate', config, rng).state;
    expect(result.food).toBe(1 + config.crateFood);
    expect(result.wood).toBe(1 + config.crateWood);
  });

  it('fever makes a working survivor sick', () => {
    const result: StepResult = rules.applyEvent(playingWith(['idle', 'woodcutter']), 'fever', config, rng);
    expect(result.state.survivors[1]?.sickDaysLeft).toBe(config.feverDays);
    expect(result.events[0]?.survivorId).toBe(2);
  });

  it('termites eat a share of the wood', () => {
    const result: GameState = rules.applyEvent(playingWith([], { wood: 10 }), 'termites', config, rng).state;
    expect(result.wood).toBe(10 - Math.floor(10 * config.termiteLoss));
  });

  it('calm seas double the builders for that day', () => {
    const state: GameState = playingWith(['builder'], { food: 100, wood: 10 });
    const calm: GameState = rules.runDay(state, config, 'calm', rng).state;
    expect(calm.raft).toBe(config.builderRate * config.calmSeasMultiplier);
  });

  it('a castaway joins once, as a new idle survivor', () => {
    const result: StepResult = rules.applyEvent(playingWith([]), 'castaway', config, rng);
    expect(result.state.survivors).toHaveLength(5);
    expect(result.state.survivors[4]).toMatchObject({ id: 5, name: config.castawayName, job: 'idle' });
    expect(result.state.castawayArrived).toBe(true);
  });
});
