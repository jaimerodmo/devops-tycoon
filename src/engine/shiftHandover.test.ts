import { describe, expect, it } from 'vitest';
import {
  OFFLINE_HANDOVER_CONFIG,
} from '../data/index.ts';
import {
  applyAction,
  createInitialState,
  deserializeGameState,
  evaluateOfflineHandover,
  serializeGameState,
  stepTick,
} from './index.ts';
import {
  loadFromLocal,
  LOCAL_SAVE_STORAGE_KEY,
  saveToLocal,
  type StorageLike,
} from '../services/persistence.ts';

const QUIET_RNG = () => 0.9999;

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function advanceActiveState(ticks = 15) {
  let state = createInitialState({ seed: 2026 });
  for (let i = 0; i < ticks; i++) {
    state = stepTick(state, QUIET_RNG);
  }
  return state;
}

describe('Shift Handover (Offline) Regression Suite', () => {
  it('increments money, survives subsequent stepTick calls, and persists cleanly', () => {
    const base = advanceActiveState(15);
    const positiveState = {
      ...base,
      economy: {
        ...base.economy,
        lastTickNetIncome: 120,
      },
    };
    const moneyBefore = positiveState.money;
    const revenueBefore = positiveState.economy.totalRevenueEarned;

    const afterHandover = applyAction(positiveState, {
      type: 'APPLY_OFFLINE_HANDOVER',
      elapsedSeconds: 600,
    });
    expect(afterHandover.lastActionResult?.accepted).toBe(true);
    const earned = afterHandover.offlineHandover.pendingReport?.moneyEarned ?? 0;
    expect(earned).toBeGreaterThan(0);
    expect(afterHandover.money).toBeCloseTo(moneyBefore + earned, 2);
    expect(afterHandover.economy.totalRevenueEarned).toBeCloseTo(
      revenueBefore + earned,
      2,
    );

    // Dismiss report and persist, then run subsequent simulation ticks
    const dismissed = applyAction(afterHandover, {
      type: 'DISMISS_OFFLINE_HANDOVER',
    });
    expect(dismissed.offlineHandover.pendingReport).toBeNull();
    expect(dismissed.money).toBeCloseTo(moneyBefore + earned, 2);

    const storage = createMemoryStorage();
    saveToLocal(dismissed, { storage });
    const reloaded = loadFromLocal({ storage });
    expect(reloaded?.state.money).toBeCloseTo(moneyBefore + earned, 2);
    expect(reloaded?.state.offlineHandover.pendingReport).toBeNull();

    let stepped = reloaded!.state;
    for (let i = 0; i < 5; i++) {
      stepped = stepTick(stepped, QUIET_RNG);
    }
    // Money must stay above the pre-handover baseline minus any tiny operating delta, never reverted to moneyBefore
    expect(stepped.money).toBeGreaterThan(moneyBefore + earned * 0.5);
    expect(stepped.economy.totalRevenueEarned).toBeGreaterThanOrEqual(
      revenueBefore + earned,
    );
  });

  it('handles migrated legacy saves missing offlineHandover via deserializeGameState', () => {
    const base = advanceActiveState(15);
    const raw = JSON.parse(serializeGameState(base)) as Record<string, unknown>;
    delete raw.offlineHandover;
    raw.saveVersion = 9;

    const hydrated = deserializeGameState(raw);
    expect(hydrated.offlineHandover.pendingReport).toBeNull();
    expect(hydrated.offlineHandover.totalClaimedCount).toBe(0);
    expect(hydrated.offlineHandover.totalOfflineEarned).toBe(0);

    const res = evaluateOfflineHandover(hydrated, 300);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.report.elapsedSeconds).toBe(300);
      expect(res.state.offlineHandover.totalClaimedCount).toBe(1);
    }
  });

  it('returns explicit Spanish skip reasons instead of failing silently', () => {
    const base = advanceActiveState(15);

    const tooShort = evaluateOfflineHandover(
      base,
      OFFLINE_HANDOVER_CONFIG.minAwaySeconds - 30,
    );
    expect(tooShort.ok).toBe(false);
    if (!tooShort.ok) {
      expect(tooShort.reason).toBe('too_short');
      expect(tooShort.message).toContain('30s');
    }

    const paused = evaluateOfflineHandover({ ...base, status: 'paused' }, 600);
    expect(paused.ok).toBe(false);
    if (!paused.ok) {
      expect(paused.reason).toBe('paused');
    }

    const breaker = evaluateOfflineHandover(
      { ...base, room: { ...base.room, isBreakerTripped: true } },
      600,
    );
    expect(breaker.ok).toBe(false);
    if (!breaker.ok) {
      expect(breaker.reason).toBe('breaker_tripped');
    }

    const newSave = evaluateOfflineHandover({ ...base, tick: 3 }, 600);
    expect(newSave.ok).toBe(false);
    if (!newSave.ok) {
      expect(newSave.reason).toBe('new_save');
    }

    const rejected = applyAction(
      { ...base, room: { ...base.room, isBreakerTripped: true } },
      { type: 'APPLY_OFFLINE_HANDOVER', elapsedSeconds: 600 },
    );
    expect(rejected.lastActionResult?.accepted).toBe(false);
    expect(rejected.lastActionResult?.reason).toContain('apagón');
  });

  it('does not fabricate a 1970 epoch timestamp when legacy local saves lack updatedAt', () => {
    const base = advanceActiveState(15);
    const storage = createMemoryStorage();
    storage.setItem(LOCAL_SAVE_STORAGE_KEY, serializeGameState(base));

    const loaded = loadFromLocal({ storage });
    expect(loaded).not.toBeNull();
    expect(loaded?.updatedAt).toBe('');
  });
});
