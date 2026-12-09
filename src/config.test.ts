import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from './config';

// Phase 1 smoke test: proves Vitest runs. Sanity-checks the tuning file too.
describe('DEFAULT_CONFIG', () => {
  it('starts with four survivors', () => {
    expect(DEFAULT_CONFIG.survivorNames).toHaveLength(4);
  });

  it('uses probabilities between 0 and 1', () => {
    expect(DEFAULT_CONFIG.eventChance).toBeGreaterThanOrEqual(0);
    expect(DEFAULT_CONFIG.eventChance).toBeLessThanOrEqual(1);
    expect(DEFAULT_CONFIG.termiteLoss).toBeLessThanOrEqual(1);
  });
});
