/**
 * The end-of-day summary line for the captain's log.
 *
 * The page snapshots the three resources when a day starts, then compares
 * them with the state when the day ends. Showing "before -> after (change)"
 * covers everything that happened in between (jobs, clicks, events, the
 * evening meal) without having to track each source separately.
 */
import type { GameState } from './types';

/** The three resources the summary reports. */
export interface DayTotals {
  food: number;
  wood: number;
  raft: number;
}

export const totalsOf = (state: GameState): DayTotals => ({
  food: state.food,
  wood: state.wood,
  raft: state.raft,
});

/** "+3", "−1" (a real minus sign) or "±0". */
const signed = (change: number): string => (change > 0 ? `+${change}` : change < 0 ? `−${-change}` : '±0');

const line = (label: string, before: number, after: number): string =>
  `${label} ${before} → ${after} (${signed(after - before)})`;

export const summarizeDay = (day: number, before: DayTotals, after: DayTotals): string =>
  `Day ${day}: ${line('food', before.food, after.food)} · ${line('wood', before.wood, after.wood)} · ${line(
    'raft',
    before.raft,
    after.raft,
  )}`;
