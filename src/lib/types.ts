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

/** Every job, handy for counting. */
export const JOBS: readonly Job[] = ['idle', 'woodcutter', 'forager', 'builder'];

/** The jobs a player can pick. Survivors start idle, but nobody is sent back to idle. */
export const WORK_JOBS: readonly Job[] = ['woodcutter', 'forager', 'builder'];

/** The three island buttons: Chop (Forest), Gather (Farm), Hammer (Harbor). */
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
  /** Optional: present only while the survivor has a fever. */
  sickDaysLeft?: number;
  /** Optional: present only once the survivor has left the camp (went hungry). */
  leftOnDay?: number;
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
  /** Optional: why the game was lost (only set when status is 'lost'). */
  lostReason?: LoseReason;
}

/** Random events rolled by the game clock. */
export type RandomEventType = 'storm' | 'crate' | 'fever';

/** Everything that can appear on the event bus. */
export type GameEventType =
  | RandomEventType
  | 'left' // a hungry survivor left the camp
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
  /** Optional: the survivor this event is about (fever, left). */
  survivorId?: number;
  /** Optional: how much was gained or lost (storm damage, crate contents...). */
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
