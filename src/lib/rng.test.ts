import { describe, expect, it } from 'vitest';
import { createRng, parseSeed, pick } from './rng';
import type { Rng } from './rng';

describe('createRng', (): void => {
  it('is deterministic for a given seed', (): void => {
    const a: Rng = createRng(123);
    const b: Rng = createRng(123);
    const seqA: number[] = Array.from({ length: 5 }, (): number => a());
    const seqB: number[] = Array.from({ length: 5 }, (): number => b());
    expect(seqA).toEqual(seqB);
    expect(createRng(124)()).not.toBe(seqA[0]);
  });

  it('stays within [0, 1)', (): void => {
    const rng: Rng = createRng(9);
    for (let i: number = 0; i < 1000; i++) {
      const value: number = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('pick returns items from the list', (): void => {
    const rng: Rng = createRng(5);
    const items: readonly string[] = ['a', 'b', 'c'];
    for (let i: number = 0; i < 50; i++) expect(items).toContain(pick(rng, items));
  });
});

describe('parseSeed (URL state)', (): void => {
  it('reads a numeric seed', (): void => {
    expect(parseSeed('?seed=42')).toBe(42);
    expect(parseSeed('?foo=1&seed=7')).toBe(7);
  });

  it('ignores missing or invalid seeds', (): void => {
    expect(parseSeed('')).toBeUndefined();
    expect(parseSeed('?seed=')).toBeUndefined();
    expect(parseSeed('?seed=abc')).toBeUndefined();
    expect(parseSeed('?seed=-3')).toBeUndefined();
  });
});
