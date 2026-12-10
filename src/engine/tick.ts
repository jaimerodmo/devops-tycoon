export interface SimulationState {
  readonly tick: number;
  readonly budget: number;
}

export const INITIAL_STATE: SimulationState = {
  tick: 0,
  budget: 1000,
};

/**
 * Advances the simulation by a single discrete tick.
 * Pure function with no side effects or UI dependencies.
 */
export function advanceTick(
  state: SimulationState,
  netIncomePerTick = 0,
): SimulationState {
  return {
    tick: state.tick + 1,
    budget: state.budget + netIncomePerTick,
  };
}
