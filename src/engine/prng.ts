import type { Rng } from './types.ts';

/**
 * Default seed used when callers initialize a game without specifying a custom seed.
 */
export const DEFAULT_RNG_SEED = 0x5eed1234;

/**
 * Advances a 32-bit Mulberry32 state by one step and returns both the next
 * integer state and a uniform float in [0, 1).
 */
export function nextPrngStep(seedState: number): {
  readonly nextState: number;
  readonly value: number;
} {
  const nextState = (seedState + 0x6d2b79f5) | 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { nextState, value };
}

/**
 * Creates a deterministic pseudo-random number generator function (Mulberry32)
 * returning values uniformly distributed in [0, 1).
 */
export function createSeededRng(seed: number = DEFAULT_RNG_SEED): Rng {
  let state = seed | 0;
  return () => {
    const step = nextPrngStep(state);
    state = step.nextState;
    return step.value;
  };
}
