/**
 * The rules of Shipwrecked, as PURE functions.
 *
 * Pure means: output depends only on the arguments, and nothing outside is
 * touched (no stores, no timers, no DOM, no Math.random). Randomness comes in
 * through an `Rng` argument. That's why every rule can be unit-tested with
 * plain `expect(...)` and no mocking.
 *
 * Every function returns a NEW state object instead of mutating the old one.
 * When nothing changes we return the *same* object on purpose: nanostores only
 * notifies subscribers when `store.set(next)` gets a different reference, so
 * "no-op" actions don't cause useless re-renders in the islands.
 */
import type { GameConfig } from '../config';
import type { Rng } from './rng';
import { pick } from './rng';
import type {
  ClickAction,
  GameEvent,
  GameState,
  GameStatus,
  Job,
  RandomEventType,
  StepResult,
  Survivor,
} from './types';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export const isAlive = (survivor: Survivor): boolean => survivor.health > 0;

export const isSick = (survivor: Survivor): boolean => (survivor.sickDaysLeft ?? 0) > 0;

/** Starving survivors (health <= weakHealth) are too weak to work. */
export const isWeak = (survivor: Survivor, config: GameConfig): boolean =>
  isAlive(survivor) && survivor.health <= config.weakHealth;

/** Alive, not sick, not weak: the only survivors who produce anything. */
export const canWork = (survivor: Survivor, config: GameConfig): boolean =>
  isAlive(survivor) && !isSick(survivor) && !isWeak(survivor, config);

export const isOver = (status: GameStatus): boolean => status === 'won' || status === 'lost';

/** How many ALIVE survivors hold each job. */
export const countJobs = (survivors: readonly Survivor[]): Record<Job, number> =>
  survivors.filter(isAlive).reduce<Record<Job, number>>(
    (counts: Record<Job, number>, survivor: Survivor): Record<Job, number> => ({
      ...counts,
      [survivor.job]: counts[survivor.job] + 1,
    }),
    { idle: 0, woodcutter: 0, forager: 0, builder: 0 },
  );

export const foodNeededPerDay = (state: GameState, config: GameConfig): number =>
  state.survivors.filter(isAlive).length * config.foodPerSurvivor;

const freshClicks = (config: GameConfig): Record<ClickAction, number> => ({
  chop: config.clicksPerDay,
  gather: config.clicksPerDay,
  hammer: config.clicksPerDay,
});

const nothingHappened = (state: GameState): StepResult => ({ state, events: [] });

// ---------------------------------------------------------------------------
// Setup and controls
// ---------------------------------------------------------------------------

export const createSurvivor = (id: number, name: string, config: GameConfig): Survivor => ({
  id,
  name,
  job: 'idle',
  health: config.maxHealth,
});

/** A brand-new run. Restart is simply "replace the state with this". */
export const createInitialState = (config: GameConfig): GameState => ({
  day: 1,
  status: 'ready',
  food: config.startingFood,
  wood: config.startingWood,
  raft: 0,
  survivors: config.survivorNames.map(
    (name: string, index: number): Survivor => createSurvivor(index + 1, name, config),
  ),
  clicksLeft: freshClicks(config),
  castawayArrived: false,
});

export const play = (state: GameState): GameState =>
  state.status === 'ready' || state.status === 'paused' ? { ...state, status: 'playing' } : state;

export const pause = (state: GameState): GameState =>
  state.status === 'playing' ? { ...state, status: 'paused' } : state;

// ---------------------------------------------------------------------------
// Player actions
// ---------------------------------------------------------------------------

/** Allowed while planning, playing or paused; not once the game is over. */
export const assignJob = (state: GameState, survivorId: number, job: Job): GameState => {
  if (isOver(state.status)) return state;
  const target: Survivor | undefined = state.survivors.find(
    (survivor: Survivor): boolean => survivor.id === survivorId,
  );
  if (target === undefined || !isAlive(target) || target.job === job) return state;
  return {
    ...state,
    survivors: state.survivors.map(
      (survivor: Survivor): Survivor => (survivor.id === survivorId ? { ...survivor, job } : survivor),
    ),
  };
};

/** Wins the game if the raft is complete; otherwise returns the state as-is. */
const checkVictory = (state: GameState, config: GameConfig): StepResult => {
  if (state.raft < config.raftGoal) return nothingHappened(state);
  return {
    state: { ...state, raft: config.raftGoal, status: 'won' },
    events: [
      { type: 'won', day: state.day, message: `The raft is finished! You escaped on day ${state.day}.` },
    ],
  };
};

/**
 * One manual click on an island button. Only works while the clock runs and
 * the island still has clicks left today. Hammering can win the game mid-day.
 */
export const performAction = (state: GameState, action: ClickAction, config: GameConfig): StepResult => {
  if (state.status !== 'playing' || state.clicksLeft[action] <= 0) return nothingHappened(state);
  const clicksLeft: Record<ClickAction, number> = { ...state.clicksLeft, [action]: state.clicksLeft[action] - 1 };

  switch (action) {
    case 'chop':
      return nothingHappened({ ...state, clicksLeft, wood: state.wood + config.chopWood });
    case 'gather':
      return nothingHappened({ ...state, clicksLeft, food: state.food + config.gatherFood });
    case 'hammer': {
      if (state.wood < config.hammerWood) return nothingHappened(state);
      const next: GameState = {
        ...state,
        clicksLeft,
        wood: state.wood - config.hammerWood,
        raft: state.raft + config.hammerWood,
      };
      return checkVictory(next, config);
    }
  }
};

// ---------------------------------------------------------------------------
// Random events
// ---------------------------------------------------------------------------

/** Survivors a fever can hit: able to work and assigned a job. */
const feverCandidates = (state: GameState, config: GameConfig): Survivor[] =>
  state.survivors.filter((survivor: Survivor): boolean => canWork(survivor, config) && survivor.job !== 'idle');

/**
 * Decides whether today has an event and which one. Returns null for a quiet day.
 * Only events that can actually do something are eligible.
 */
export const rollEvent = (state: GameState, config: GameConfig, rng: Rng): RandomEventType | null => {
  if (state.day <= config.eventGraceDays) return null;
  if (rng() >= config.eventChance) return null;
  const options: RandomEventType[] = ['storm', 'crate', 'termites', 'calm'];
  if (feverCandidates(state, config).length > 0) options.push('fever');
  if (!state.castawayArrived) options.push('castaway');
  return pick(rng, options);
};

/** Applies the lasting effect of a random event and describes it. */
export const applyEvent = (
  state: GameState,
  type: RandomEventType,
  config: GameConfig,
  rng: Rng,
): StepResult => {
  const event = (message: string, extra: Partial<GameEvent> = {}): GameEvent[] => [
    { type, day: state.day, message, ...extra },
  ];

  switch (type) {
    case 'storm': {
      const damage: number = Math.min(state.raft, config.stormDamage);
      return {
        state: { ...state, raft: state.raft - damage },
        events: event(
          damage > 0
            ? `A storm tore ${damage} points off the raft!`
            : 'A storm howled, but there was no raft yet to damage.',
          { amount: damage },
        ),
      };
    }
    case 'crate':
      return {
        state: { ...state, food: state.food + config.crateFood, wood: state.wood + config.crateWood },
        events: event(`A supply crate washed up: +${config.crateFood} food, +${config.crateWood} wood.`, {
          amount: config.crateFood + config.crateWood,
        }),
      };
    case 'fever': {
      const candidates: Survivor[] = feverCandidates(state, config);
      if (candidates.length === 0) return nothingHappened(state);
      const patient: Survivor = pick(rng, candidates);
      return {
        state: {
          ...state,
          survivors: state.survivors.map(
            (survivor: Survivor): Survivor =>
              survivor.id === patient.id ? { ...survivor, sickDaysLeft: config.feverDays } : survivor,
          ),
        },
        events: event(`${patient.name} has a fever and can't work for ${config.feverDays} days.`, {
          survivorId: patient.id,
          amount: config.feverDays,
        }),
      };
    }
    case 'termites': {
      const eaten: number = Math.floor(state.wood * config.termiteLoss);
      return {
        state: { ...state, wood: state.wood - eaten },
        events: event(eaten > 0 ? `Termites got into the woodpile: -${eaten} wood.` : 'Termites found nothing to eat.', {
          amount: eaten,
        }),
      };
    }
    case 'calm':
      // The doubling itself happens in runDay; calm seas have no lasting effect.
      return { state, events: event('Calm seas! Builders work twice as fast today.') };
    case 'castaway': {
      const id: number = Math.max(0, ...state.survivors.map((survivor: Survivor): number => survivor.id)) + 1;
      const newcomer: Survivor = createSurvivor(id, config.castawayName, config);
      return {
        state: { ...state, survivors: [...state.survivors, newcomer], castawayArrived: true },
        events: event(`A castaway named ${newcomer.name} washed ashore and joins the camp.`, { survivorId: id }),
      };
    }
  }
};

// ---------------------------------------------------------------------------
// The day: work -> eat -> recover -> win/lose
// ---------------------------------------------------------------------------

/** Survivors produce food/wood, then builders turn wood into raft. */
export const doWork = (state: GameState, config: GameConfig, builderMultiplier: number = 1): GameState => {
  const jobs: Record<Job, number> = countJobs(
    state.survivors.filter((survivor: Survivor): boolean => canWork(survivor, config)),
  );
  const wood: number = state.wood + jobs.woodcutter * config.woodcutterWood;
  const food: number = state.food + jobs.forager * config.foragerFood;
  // Builders can't build with wood they don't have.
  const built: number = Math.min(jobs.builder * config.builderRate * builderMultiplier, wood);
  return { ...state, food, wood: wood - built, raft: state.raft + built };
};

/**
 * Everyone eats. If there isn't enough, the WEAKEST are fed first (so a
 * shortage spreads damage out instead of killing one person quickly).
 * Unfed survivors lose 1 health and may die.
 *
 * Healing (+1) only happens on days when the WHOLE camp eats. Bug fixed
 * during balancing: when every fed survivor healed, "weakest first" made half
 * rations sustainable forever (two fed +1, two unfed -1, rotating daily), and
 * a bot that never assigned a forager still won every run.
 */
export const eat = (state: GameState, config: GameConfig): StepResult => {
  const hungriestFirst: Survivor[] = state.survivors
    .filter(isAlive)
    .sort((a: Survivor, b: Survivor): number => a.health - b.health || a.id - b.id);

  let food: number = state.food;
  const fed: Set<number> = new Set<number>();
  hungriestFirst.forEach((survivor: Survivor): void => {
    if (food >= config.foodPerSurvivor) {
      food -= config.foodPerSurvivor;
      fed.add(survivor.id);
    }
  });

  const everyoneAte: boolean = fed.size === hungriestFirst.length;
  const events: GameEvent[] = [];
  const hungry: string[] = [];
  const survivors: Survivor[] = state.survivors.map((survivor: Survivor): Survivor => {
    if (!isAlive(survivor)) return survivor;
    if (fed.has(survivor.id)) {
      return everyoneAte ? { ...survivor, health: Math.min(config.maxHealth, survivor.health + 1) } : survivor;
    }
    hungry.push(survivor.name);
    const health: number = survivor.health - 1;
    if (health > 0) return { ...survivor, health };
    events.push({
      type: 'death',
      day: state.day,
      message: `${survivor.name} died of hunger.`,
      survivorId: survivor.id,
    });
    // A dead survivor has no fever any more; drop the optional field.
    const { sickDaysLeft: _ignored, ...rest } = survivor;
    return { ...rest, health: 0, diedOnDay: state.day };
  });

  if (hungry.length > 0) {
    events.unshift({
      type: 'hunger',
      day: state.day,
      message: `Not enough food: ${hungry.join(', ')} went hungry.`,
      amount: hungry.length,
    });
  }
  return { state: { ...state, food, survivors }, events };
};

/** Fevers count down by one day; the optional field is removed at zero. */
export const recover = (survivor: Survivor): Survivor => {
  if (survivor.sickDaysLeft === undefined) return survivor;
  const left: number = survivor.sickDaysLeft - 1;
  if (left > 0) return { ...survivor, sickDaysLeft: left };
  const { sickDaysLeft: _ignored, ...rest } = survivor;
  return rest;
};

/** Win/lose checks, or move on to the next morning. */
const endDay = (state: GameState, config: GameConfig): StepResult => {
  if (!state.survivors.some(isAlive)) {
    return {
      state: { ...state, status: 'lost', lostReason: 'starved' },
      events: [{ type: 'lost', day: state.day, message: 'Everyone has perished. The island keeps its secrets.' }],
    };
  }
  const victory: StepResult = checkVictory(state, config);
  if (victory.state.status === 'won') return victory;
  if (state.day >= config.daysToEscape) {
    return {
      state: { ...state, status: 'lost', lostReason: 'monsoon' },
      events: [{ type: 'lost', day: state.day, message: 'The monsoon arrived before the raft was finished.' }],
    };
  }
  return nothingHappened({ ...state, day: state.day + 1, clicksLeft: freshClicks(config) });
};

/**
 * Plays out one whole day with a known event (or none). Split out from `tick`
 * so tests can force a specific event without fiddling with random numbers.
 */
export const runDay = (
  state: GameState,
  config: GameConfig,
  eventType: RandomEventType | null,
  rng: Rng,
): StepResult => {
  if (state.status !== 'playing') return nothingHappened(state);
  const events: GameEvent[] = [];

  // 1. Morning: maybe something happens.
  let current: GameState = state;
  if (eventType !== null) {
    const result: StepResult = applyEvent(current, eventType, config, rng);
    current = result.state;
    events.push(...result.events);
  }

  // 2. Work (calm seas speed up the builders today only).
  const builderMultiplier: number = eventType === 'calm' ? config.calmSeasMultiplier : 1;
  current = doWork(current, config, builderMultiplier);

  // 3. Evening meal.
  const meal: StepResult = eat(current, config);
  current = meal.state;
  events.push(...meal.events);

  // 4. Fevers wear off a little.
  current = { ...current, survivors: current.survivors.map(recover) };

  // 5. Night: did we win, lose, or wake up tomorrow?
  const ending: StepResult = endDay(current, config);
  return { state: ending.state, events: [...events, ...ending.events] };
};

/** One clock tick = one day, with a random event roll. */
export const tick = (state: GameState, config: GameConfig, rng: Rng): StepResult =>
  runDay(state, config, state.status === 'playing' ? rollEvent(state, config, rng) : null, rng);
