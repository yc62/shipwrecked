import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSubject, gameEvents, onGameEvent } from './events';
import type { Subject, Unsubscribe } from './events';
import type { GameEvent } from './types';

const storm: GameEvent = { type: 'storm', day: 5, message: 'storm' };
const crate: GameEvent = { type: 'crate', day: 6, message: 'crate' };

describe('createSubject', () => {
  it('notifies every observer with the value', () => {
    const subject: Subject<number> = createSubject<number>();
    const a = vi.fn();
    const b = vi.fn();
    subject.subscribe(a);
    subject.subscribe(b);
    subject.notify(3);
    expect(a).toHaveBeenCalledWith(3);
    expect(b).toHaveBeenCalledWith(3);
  });

  it('stops notifying after unsubscribe', () => {
    const subject: Subject<number> = createSubject<number>();
    const observer = vi.fn();
    const off: Unsubscribe = subject.subscribe(observer);
    off();
    subject.notify(1);
    expect(observer).not.toHaveBeenCalled();
    expect(subject.size()).toBe(0);
  });

  it('has no memory: late subscribers do not get old values', () => {
    const subject: Subject<number> = createSubject<number>();
    subject.notify(1);
    const late = vi.fn();
    subject.subscribe(late);
    expect(late).not.toHaveBeenCalled();
  });

  it('is safe when an observer unsubscribes during notify', () => {
    const subject: Subject<number> = createSubject<number>();
    const second = vi.fn();
    const off: Unsubscribe = subject.subscribe((): void => off());
    subject.subscribe(second);
    subject.notify(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('keeps notifying others if one observer throws', () => {
    const subject: Subject<number> = createSubject<number>();
    const error = vi.spyOn(console, 'error').mockImplementation((): void => {});
    const after = vi.fn();
    subject.subscribe((): void => {
      throw new Error('boom');
    });
    subject.subscribe(after);
    subject.notify(1);
    expect(after).toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('gameEvents / onGameEvent', () => {
  afterEach((): void => gameEvents.clear());

  it('filters by event type', () => {
    const onStorm = vi.fn();
    onGameEvent(['storm'], onStorm);
    gameEvents.notify(crate);
    gameEvents.notify(storm);
    expect(onStorm).toHaveBeenCalledTimes(1);
    expect(onStorm).toHaveBeenCalledWith(storm);
  });
});
