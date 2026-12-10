import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../config';
import type { GameConfig } from '../config';
import { createRng } from './rng';
import type { Rng } from './rng';
import * as rules from './rules';
import type { GameEvent, GameState, Job, RandomEventType, StepResult, Survivor } from './types';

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

const types = (result: StepResult): string[] => result.events.map((event: GameEvent): string => event.type);

const inCamp = (state: GameState): Survivor[] => state.survivors.filter(rules.isInCamp);

describe('setup and controls', (): void => {
  it('creates four idle survivors on day 1, waiting for Play', (): void => {
    const state: GameState = rules.createInitialState(config);
    expect(state.day).toBe(1);
    expect(state.status).toBe('ready');
    expect(state.survivors.map((s: Survivor): string => s.name)).toEqual(['Marina', 'Finn', 'Coral', 'Jonah']);
    expect(state.survivors.every((s: Survivor): boolean => s.job === 'idle' && rules.isInCamp(s))).toBe(true);
  });

  it('play/pause only move between the right statuses', (): void => {
    const ready: GameState = rules.createInitialState(config);
    const playing: GameState = rules.play(ready);
    expect(playing.status).toBe('playing');
    expect(rules.pause(playing).status).toBe('paused');
    expect(rules.play(rules.pause(playing)).status).toBe('playing');
    expect(rules.pause(ready)).toBe(ready);
    const won: GameState = { ...playing, status: 'won' };
    expect(rules.play(won)).toBe(won);
  });
});

describe('assignJob', (): void => {
  it('changes one survivor and leaves the original state untouched', (): void => {
    const state: GameState = rules.createInitialState(config);
    const next: GameState = rules.assignJob(state, 2, 'forager');
    expect(next.survivors[1]?.job).toBe('forager');
    expect(state.survivors[1]?.job).toBe('idle');
  });

  it('people who left cannot be given jobs', (): void => {
    const base: GameState = rules.createInitialState(config);
    const state: GameState = {
      ...base,
      survivors: base.survivors.map((s: Survivor): Survivor => (s.id === 1 ? { ...s, leftOnDay: 3 } : s)),
    };
    expect(rules.assignJob(state, 1, 'builder')).toBe(state);
  });

  it('is a no-op for unknown ids and finished games', (): void => {
    const state: GameState = rules.createInitialState(config);
    expect(rules.assignJob(state, 99, 'builder')).toBe(state);
    const lost: GameState = { ...state, status: 'lost' };
    expect(rules.assignJob(lost, 1, 'builder')).toBe(lost);
  });
});

describe('performAction (island buttons)', (): void => {
  it('island buttons have no daily limit', (): void => {
    let state: GameState = playingWith([]);
    for (let i: number = 0; i < 20; i += 1) state = rules.performAction(state, 'gather', config).state;
    expect(state.food).toBe(config.startingFood + 20 * config.gatherFood);
  });

  it('chop adds wood', (): void => {
    const next: GameState = rules.performAction(playingWith([]), 'chop', config).state;
    expect(next.wood).toBe(config.startingWood + config.chopWood);
  });

  it('does nothing unless the game is playing', (): void => {
    const paused: GameState = rules.pause(playingWith([]));
    expect(rules.performAction(paused, 'gather', config).state).toBe(paused);
  });

  it('hammer turns wood into raft', (): void => {
    const next: GameState = rules.performAction(playingWith([], { wood: 3 }), 'hammer', config).state;
    expect(next.wood).toBe(3 - config.hammerWood);
    expect(next.raft).toBe(config.hammerWood);
  });

  it('hammer with no wood does nothing', (): void => {
    const state: GameState = playingWith([], { wood: 0 });
    expect(rules.performAction(state, 'hammer', config).state).toBe(state);
  });

  it('a final hammer click wins the game immediately', (): void => {
    const result: StepResult = rules.performAction(
      playingWith([], { wood: 5, raft: config.raftGoal - 1 }),
      'hammer',
      config,
    );
    expect(result.state.status).toBe('won');
    expect(types(result)).toEqual(['won']);
  });
});

describe('tick: a normal day', (): void => {
  it('does nothing while not playing', (): void => {
    const ready: GameState = rules.createInitialState(config);
    expect(rules.tick(ready, config, rng).state).toBe(ready);
  });

  it('jobs produce, builders convert wood, everyone eats, day advances', (): void => {
    const state: GameState = playingWith(['woodcutter', 'forager', 'builder', 'idle'], { food: 10, wood: 1 });
    const next: GameState = rules.tick(state, config, rng).state;
    const built: number = Math.min(config.builderRate, 1 + config.woodcutterWood);
    expect(next.wood).toBe(1 + config.woodcutterWood - built);
    expect(next.raft).toBe(built);
    expect(next.food).toBe(10 + config.foragerFood - 4 * config.foodPerSurvivor);
    expect(next.day).toBe(2);
  });

  it('each survivor eats one food a day', (): void => {
    const next: GameState = rules.tick(playingWith([], { food: 8 }), config, rng).state;
    expect(config.foodPerSurvivor).toBe(1);
    expect(next.food).toBe(4);
    expect(inCamp(next)).toHaveLength(4);
  });

  it('builders are limited by available wood', (): void => {
    const next: GameState = rules.tick(playingWith(['builder', 'builder'], { food: 10, wood: 1 }), config, rng).state;
    expect(next.raft).toBe(1);
    expect(next.wood).toBe(0);
  });

  it('sick survivors eat but do not work, and get better after feverDays', (): void => {
    const base: GameState = playingWith(['forager'], { food: 50 });
    let state: GameState = {
      ...base,
      survivors: base.survivors.map((s: Survivor): Survivor => (s.id === 1 ? { ...s, sickDaysLeft: config.feverDays } : s)),
    };
    const sickDay: GameState = rules.tick(state, config, rng).state;
    expect(sickDay.food).toBe(50 - 4);
    for (let i: number = 0; i < config.feverDays; i += 1) state = rules.tick(state, config, rng).state;
    expect(rules.isSick(state.survivors[0] as Survivor)).toBe(false);
    expect(rules.canWork(state.survivors[0] as Survivor)).toBe(true);
  });
});

describe('tick: hunger and losing', (): void => {
  it('a shortage sends one unfed survivor away per missing food', (): void => {
    const result: StepResult = rules.tick(playingWith([], { food: 2 }), config, rng);
    const gone: Survivor[] = result.state.survivors.filter((s: Survivor): boolean => !rules.isInCamp(s));
    expect(gone).toHaveLength(2);
    expect(gone.every((s: Survivor): boolean => s.leftOnDay === 1)).toBe(true);
    expect(types(result).filter((t: string): boolean => t === 'left')).toHaveLength(2);
    expect(result.state.food).toBe(0);
    expect(result.state.status).toBe('playing');
  });

  it('someone who left no longer eats or works', (): void => {
    const base: GameState = playingWith(['forager'], { food: 10 });
    const state: GameState = {
      ...base,
      survivors: base.survivors.map((s: Survivor): Survivor => (s.id === 1 ? { ...s, leftOnDay: 1 } : s)),
    };
    expect(rules.tick(state, config, rng).state.food).toBe(10 - 3);
  });

  it('loses with reason starved when the last survivor leaves', (): void => {
    const base: GameState = playingWith([], { food: 0 });
    const state: GameState = {
      ...base,
      survivors: base.survivors.map((s: Survivor): Survivor => (s.id === 1 ? s : { ...s, leftOnDay: 1 })),
    };
    const result: StepResult = rules.tick(state, config, rng);
    expect(result.state.status).toBe('lost');
    expect(result.state.lostReason).toBe('starved');
    expect(types(result)).toEqual(['left', 'lost']);
  });

  it('loses when the monsoon day ends without a raft', (): void => {
    const result: StepResult = rules.tick(playingWith([], { food: 50, day: config.daysToEscape }), config, rng);
    expect(result.state.status).toBe('lost');
    expect(result.state.lostReason).toBe('monsoon');
  });
});

describe('tick: winning', (): void => {
  it('wins when builders finish the raft, even on the monsoon day', (): void => {
    const state: GameState = playingWith(['builder'], {
      food: 50,
      wood: 10,
      raft: config.raftGoal - 1,
      day: config.daysToEscape,
    });
    const result: StepResult = rules.tick(state, config, rng);
    expect(result.state.status).toBe('won');
    expect(types(result)).toContain('won');
  });

  it('finished games ignore further ticks', (): void => {
    const won: GameState = { ...playingWith([]), status: 'won' };
    expect(rules.tick(won, config, rng).state).toBe(won);
  });
});

describe('random events', (): void => {
  const eventful: GameConfig = { ...config, eventChance: 1 };

  it('never happen during the grace period', (): void => {
    const state: GameState = playingWith(['forager'], { day: config.eventGraceDays });
    expect(rules.rollEvent(state, eventful, createRng(5))).toBeNull();
  });

  it('only storm, crate and fever exist', (): void => {
    const state: GameState = playingWith(['forager'], { day: 10 });
    const seen: Set<RandomEventType | null> = new Set<RandomEventType | null>();
    const r: Rng = createRng(7);
    for (let i: number = 0; i < 300; i += 1) seen.add(rules.rollEvent(state, eventful, r));
    expect([...seen].sort()).toEqual(['crate', 'fever', 'storm']);
  });

  it('never rolls fever when nobody is working', (): void => {
    const state: GameState = playingWith([], { day: 10 });
    const r: Rng = createRng(11);
    for (let i: number = 0; i < 500; i += 1) expect(rules.rollEvent(state, eventful, r)).not.toBe('fever');
  });

  it('same seed => same sequence of events (replayable runs)', (): void => {
    const roll = (seed: number): (RandomEventType | null)[] => {
      const r: Rng = createRng(seed);
      const state: GameState = playingWith(['forager'], { day: 10 });
      return Array.from({ length: 20 }, (): RandomEventType | null => rules.rollEvent(state, { ...config, eventChance: 0.5 }, r));
    };
    expect(roll(42)).toEqual(roll(42));
  });

  it('storm damages the raft but not below zero', (): void => {
    const hit: StepResult = rules.applyEvent(playingWith([], { raft: 30 }), 'storm', config, rng);
    expect(hit.state.raft).toBe(30 - config.stormDamage);
    expect(rules.applyEvent(playingWith([], { raft: 2 }), 'storm', config, rng).state.raft).toBe(0);
  });

  it('crate adds food and wood', (): void => {
    const next: GameState = rules.applyEvent(playingWith([], { food: 1, wood: 1 }), 'crate', config, rng).state;
    expect(next.food).toBe(1 + config.crateFood);
    expect(next.wood).toBe(1 + config.crateWood);
  });

  it('fever makes a working survivor sick for feverDays', (): void => {
    const result: StepResult = rules.applyEvent(playingWith(['forager']), 'fever', config, rng);
    expect(result.state.survivors[0]?.sickDaysLeft).toBe(config.feverDays);
    expect(result.events[0]?.survivorId).toBe(1);
  });
});
