import { describe, expect, it } from 'vitest';
import { advanceTick, INITIAL_STATE } from './tick';

describe('advanceTick', () => {
  it('increments the tick counter without mutating the input state', () => {
    const next = advanceTick(INITIAL_STATE, 25);

    expect(next.tick).toBe(1);
    expect(next.budget).toBe(1025);
    expect(INITIAL_STATE.tick).toBe(0);
    expect(INITIAL_STATE.budget).toBe(1000);
  });
});
