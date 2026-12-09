/**
 * Seeded random numbers.
 *
 * `Math.random()` can't be replayed, which makes random events impossible to
 * test or to share ("try seed 42, it's brutal"). Instead the game takes an
 * `Rng` function, and we build it from a numeric seed.
 */

/** Returns a float in [0, 1), like Math.random(). */
export type Rng = () => number;

/**
 * mulberry32: a tiny, well-known 32-bit PRNG. Same seed => same sequence.
 * The bit-twiddling is standard; what matters is the contract above.
 */
export const createRng = (seed: number): Rng => {
  let a: number = seed >>> 0;
  return (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t: number = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Picks a random element. The caller guarantees `items` is not empty. */
export const pick = <T>(rng: Rng, items: readonly T[]): T =>
  items[Math.floor(rng() * items.length)] as T;

/** A fresh random seed for runs that don't specify one. */
export const randomSeed = (): number => Math.floor(Math.random() * 1_000_000);

/**
 * URL state: reads `?seed=123` from a query string. Returns undefined when the
 * parameter is missing or not a non-negative integer, so callers fall back to
 * a random seed.
 */
export const parseSeed = (search: string): number | undefined => {
  const raw: string | null = new URLSearchParams(search).get('seed');
  if (raw === null || !/^\d+$/.test(raw)) return undefined;
  return Number(raw);
};
