/**
 * A hand-written Subject/Observer (the "observer pattern"), used as the game's
 * event bus for ONE-OFF events: a storm hit, a crate washed up, we won.
 *
 * Why not just use a nanostore for these too?
 * A store holds a *current value*; a new subscriber immediately receives it.
 * That's right for "food = 7" but wrong for "a storm just hit": an island that
 * hydrates late (client:visible / client:idle) must NOT replay an old storm
 * animation. A Subject has no memory; observers only hear events that happen
 * after they subscribe.
 *
 * Why is one `gameEvents` instance shared by every island?
 * ES modules are singletons: the browser evaluates `events.ts` once, and every
 * island chunk that imports it gets the same `gameEvents` object. That shared
 * module instance IS the communication channel between React, Vue and Svelte.
 */
import type { GameEvent, GameEventType } from './types';

/** A function that wants to hear about values. */
export type Observer<T> = (value: T) => void;
/** Call it to stop listening. Return it from effects for easy cleanup. */
export type Unsubscribe = () => void;

export interface Subject<T> {
  subscribe: (observer: Observer<T>) => Unsubscribe;
  notify: (value: T) => void;
  /** Removes every observer (used by tests). */
  clear: () => void;
  /** Number of current observers (used by tests). */
  size: () => number;
}

export const createSubject = <T>(): Subject<T> => {
  // A Set means subscribing the same function twice has no extra effect.
  const observers: Set<Observer<T>> = new Set<Observer<T>>();

  const subscribe = (observer: Observer<T>): Unsubscribe => {
    observers.add(observer);
    return (): void => {
      observers.delete(observer);
    };
  };

  const notify = (value: T): void => {
    // Iterate over a copy: an observer may unsubscribe itself (or others)
    // while we're looping, which would otherwise skip observers.
    [...observers].forEach((observer: Observer<T>): void => {
      try {
        observer(value);
      } catch (error: unknown) {
        // One broken island must not stop the others from hearing the event.
        console.error('[events] observer failed', error);
      }
    });
  };

  return {
    subscribe,
    notify,
    clear: (): void => observers.clear(),
    size: (): number => observers.size,
  };
};

/** The single, app-wide bus for game events. */
export const gameEvents: Subject<GameEvent> = createSubject<GameEvent>();

/**
 * Convenience: listen to only some event types.
 * e.g. `onGameEvent(['storm'], shakeTheRaft)`.
 */
export const onGameEvent = (
  types: readonly GameEventType[],
  observer: Observer<GameEvent>,
): Unsubscribe =>
  gameEvents.subscribe((event: GameEvent): void => {
    if (types.includes(event.type)) observer(event);
  });
