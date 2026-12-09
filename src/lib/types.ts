/**
 * Shared domain types. Every island, store and game function speaks in these
 * types, which is what lets three different frameworks agree on one game.
 *
 * Almost everything here is a type, which is erased at compile time. The one
 * runtime value is the tiny `JOBS` list below.
 */
export type { GameConfig } from '../config';

/** What a survivor spends the day doing. 'idle' is the starting job. */
export type Job = 'idle' | 'woodcutter' | 'forager' | 'builder';

/** The ordered list of jobs, handy for rendering buttons and counting. */
export const JOBS: readonly Job[] = ['idle', 'woodcutter', 'forager', 'builder'];

/** The three manual island actions. Each has its own clicks-per-day budget. */
export type ClickAction = 'chop' | 'gather' | 'hammer';

/**
 * 'ready'  = fresh game, waiting for the first Play (player can plan jobs).
 * 'playing'/'paused' = the clock is running / stopped.
 * 'won'/'lost' = terminal; only Restart leaves these.
 */
export type GameStatus = 'ready' | 'playing' | 'paused' | 'won' | 'lost';

export type LoseReason = 'starved' | 'monsoon';

export interface Survivor {
  /** Stable id, used as the key in lists. */
  id: number;
  name: string;
  job: Job;
  /** 0 = dead. Hungry days cost 1, fed days restore 1 (up to maxHealth). */
  health: number;
  /** Optional: present only while the survivor has a fever. */
  sickDaysLeft?: number;
  /** Optional: present only once the survivor has died. */
  diedOnDay?: number;
}

export interface GameState {
  /** Current day, starting at 1. */
  day: number;
  status: GameStatus;
  food: number;
  wood: number;
  /** Raft progress in points; the goal is config.raftGoal. */
  raft: number;
  survivors: Survivor[];
  /** Manual clicks remaining today, per island action. */
  clicksLeft: Record<ClickAction, number>;
  /** The castaway event can only happen once per run. */
  castawayArrived: boolean;
  /** Optional: why the game was lost (only set when status is 'lost'). */
  lostReason?: LoseReason;
}

/** Random events rolled by the game clock. */
export type RandomEventType = 'storm' | 'crate' | 'fever' | 'termites' | 'calm' | 'castaway';

/** Everything that can appear on the event bus. */
export type GameEventType =
  | RandomEventType
  | 'hunger' // someone went to bed hungry
  | 'death' // someone died
  | 'won'
  | 'lost'
  | 'restart';

/**
 * A one-off thing that happened. Events are *notifications*, not state:
 * islands use them for animations and the page uses them for the log.
 * The durable consequences (less raft, more food...) are already in GameState.
 */
export interface GameEvent {
  type: GameEventType;
  /** The day the event happened on. */
  day: number;
  /** Human-readable text for the event log. */
  message: string;
  /** Optional: the survivor this event is about (fever, death, castaway). */
  survivorId?: number;
  /** Optional: how much was gained or lost (storm damage, wood eaten...). */
  amount?: number;
}

/**
 * Every pure state transition returns the new state plus the events it caused.
 * Keeping events in the return value (instead of emitting them directly) is
 * what keeps the rule functions pure and easy to test.
 */
export interface StepResult {
  state: GameState;
  events: GameEvent[];
}
