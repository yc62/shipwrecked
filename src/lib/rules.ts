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

/** Still at camp: hasn't left to find food alone. */
export const isInCamp = (survivor: Survivor): boolean => survivor.leftOnDay === undefined;

export const isSick = (survivor: Survivor): boolean => (survivor.sickDaysLeft ?? 0) > 0;

/** In camp and not sick: the only survivors who produce anything. */
export const canWork = (survivor: Survivor): boolean => isInCamp(survivor) && !isSick(survivor);

export const isOver = (status: GameStatus): boolean => status === 'won' || status === 'lost';

/** How many survivors IN CAMP hold each job. */
export const countJobs = (survivors: readonly Survivor[]): Record<Job, number> =>
  survivors.filter(isInCamp).reduce<Record<Job, number>>(
    (counts: Record<Job, number>, survivor: Survivor): Record<Job, number> => ({
      ...counts,
      [survivor.job]: counts[survivor.job] + 1,
    }),
    { idle: 0, woodcutter: 0, forager: 0, builder: 0 },
  );

export const foodNeededPerDay = (state: GameState, config: GameConfig): number =>
  state.survivors.filter(isInCamp).length * config.foodPerSurvivor;

const nothingHappened = (state: GameState): StepResult => ({ state, events: [] });

// ---------------------------------------------------------------------------
// Setup and controls
// ---------------------------------------------------------------------------

export const createSurvivor = (id: number, name: string): Survivor => ({ id, name, job: 'idle' });

/** A brand-new run. Restart is simply "replace the state with this". */
export const createInitialState = (config: GameConfig): GameState => ({
  day: 1,
  status: 'ready',
  food: config.startingFood,
  wood: config.startingWood,
  raft: 0,
  survivors: config.survivorNames.map((name: string, index: number): Survivor => createSurvivor(index + 1, name)),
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
  if (target === undefined || !isInCamp(target) || target.job === job) return state;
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
 * One click on an island button. Works only while the clock runs; there is no
 * daily limit (each island's button has a short cooldown in its UI instead).
 * Hammering can win the game mid-day.
 */
export const performAction = (state: GameState, action: ClickAction, config: GameConfig): StepResult => {
  if (state.status !== 'playing') return nothingHappened(state);

  switch (action) {
    case 'chop':
      return nothingHappened({ ...state, wood: state.wood + config.chopWood });
    case 'gather':
      return nothingHappened({ ...state, food: state.food + config.gatherFood });
    case 'hammer': {
      if (state.wood < config.hammerWood) return nothingHappened(state);
      const next: GameState = {
        ...state,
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
const feverCandidates = (state: GameState): Survivor[] =>
  state.survivors.filter((survivor: Survivor): boolean => canWork(survivor) && survivor.job !== 'idle');

/**
 * Decides whether today has an event and which one. Returns null for a quiet day.
 * Fever is only eligible when someone is actually working.
 */
export const rollEvent = (state: GameState, config: GameConfig, rng: Rng): RandomEventType | null => {
  if (state.day <= config.eventGraceDays) return null;
  if (rng() >= config.eventChance) return null;
  const options: RandomEventType[] = ['storm', 'crate'];
  if (feverCandidates(state).length > 0) options.push('fever');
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
            ? `A storm tore ${damage} planks off the raft!`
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
      const candidates: Survivor[] = feverCandidates(state);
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
  }
};

// ---------------------------------------------------------------------------
// The day: work -> eat -> recover -> win/lose
// ---------------------------------------------------------------------------

/** Survivors produce food/wood, then builders turn wood into raft. */
export const doWork = (state: GameState, config: GameConfig): GameState => {
  const jobs: Record<Job, number> = countJobs(state.survivors.filter(canWork));
  const wood: number = state.wood + jobs.woodcutter * config.woodcutterWood;
  const food: number = state.food + jobs.forager * config.foragerFood;
  // Builders can't build with wood they don't have.
  const built: number = Math.min(jobs.builder * config.builderRate, wood);
  return { ...state, food, wood: wood - built, raft: state.raft + built };
};

/**
 * Everyone in camp eats `foodPerSurvivor`, in roster order. Anyone left
 * unfed leaves the camp to find food alone: they stop eating and working.
 */
export const eat = (state: GameState, config: GameConfig): StepResult => {
  let food: number = state.food;
  const events: GameEvent[] = [];
  const survivors: Survivor[] = state.survivors.map((survivor: Survivor): Survivor => {
    if (!isInCamp(survivor)) return survivor;
    if (food >= config.foodPerSurvivor) {
      food -= config.foodPerSurvivor;
      return survivor;
    }
    events.push({
      type: 'left',
      day: state.day,
      message: `${survivor.name} went hungry and left the camp to find food alone.`,
      survivorId: survivor.id,
    });
    // Someone who left has no fever to track any more; drop the optional field.
    const { sickDaysLeft: _ignored, ...rest }: Survivor = survivor;
    return { ...rest, leftOnDay: state.day };
  });
  return { state: { ...state, food, survivors }, events };
};

/** Fevers count down by one day; the optional field is removed at zero. */
export const recover = (survivor: Survivor): Survivor => {
  if (survivor.sickDaysLeft === undefined) return survivor;
  const left: number = survivor.sickDaysLeft - 1;
  if (left > 0) return { ...survivor, sickDaysLeft: left };
  const { sickDaysLeft: _ignored, ...rest }: Survivor = survivor;
  return rest;
};

/** Win/lose checks, or move on to the next morning. */
const endDay = (state: GameState, config: GameConfig): StepResult => {
  if (!state.survivors.some(isInCamp)) {
    return {
      state: { ...state, status: 'lost', lostReason: 'starved' },
      events: [{ type: 'lost', day: state.day, message: 'Everyone has left the camp. Nobody is left to sail.' }],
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
  return nothingHappened({ ...state, day: state.day + 1 });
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

  // 2. Work.
  current = doWork(current, config);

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
