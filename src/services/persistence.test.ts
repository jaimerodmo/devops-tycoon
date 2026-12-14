import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  CURRENT_SAVE_VERSION,
  createInitialState,
  stepTick,
} from '../engine/index.ts';
import type { GameState } from '../engine/index.ts';
import {
  AUTOSAVE_TICK_INTERVAL,
  LOCAL_SAVE_STORAGE_KEY,
  clearLocalSave,
  getUserSaveStorageKey,
  loadBestSave,
  loadFromCloud,
  loadFromLocal,
  resolveSaveConflict,
  saveToCloud,
  saveToLocal,
  shouldAutosaveOnTick,
} from './persistence.ts';
import type { SaveEnvelope, StorageLike } from './persistence.ts';
import { getSupabaseClient, isSupabaseConfigured } from './supabase.ts';

function createMemoryStorage(): StorageLike & { readonly store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

function advanceTicks(ticks: number, seed = 2026): GameState {
  let state = createInitialState({ seed });
  for (let i = 0; i < ticks; i++) {
    state = stepTick(state);
  }
  return state;
}

describe('Persistence layer (localStorage + Supabase degraded/cloud sync)', () => {
  it('saves, loads, and clears GameState in localStorage cleanly', () => {
    const storage = createMemoryStorage();
    const state = advanceTicks(15);

    const saved = saveToLocal(state, {
      storage,
      now: () => '2026-12-14T00:00:00.000Z',
    });

    expect(saved).not.toBeNull();
    expect(saved?.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(saved?.tick).toBe(15);
    expect(storage.store.has(LOCAL_SAVE_STORAGE_KEY)).toBe(true);

    const loaded = loadFromLocal({ storage });
    expect(loaded).not.toBeNull();
    expect(loaded?.tick).toBe(15);
    expect(loaded?.updatedAt).toBe('2026-12-14T00:00:00.000Z');
    expect(loaded?.state).toEqual(state);

    clearLocalSave({ storage });
    expect(loadFromLocal({ storage })).toBeNull();
  });

  it('handles corrupted localStorage JSON safely and hydrates raw legacy states', () => {
    const storage = createMemoryStorage();
    storage.setItem(LOCAL_SAVE_STORAGE_KEY, '{corrupt json');
    expect(loadFromLocal({ storage })).toBeNull();

    // Raw legacy state without wrapper envelope
    const legacyState = advanceTicks(10);
    storage.setItem(LOCAL_SAVE_STORAGE_KEY, JSON.stringify(legacyState));
    const loaded = loadFromLocal({ storage });
    expect(loaded).not.toBeNull();
    expect(loaded?.tick).toBe(10);
    expect(loaded?.state).toEqual(legacyState);
  });

  it('triggers tick-based autosave every 15 ticks', () => {
    expect(AUTOSAVE_TICK_INTERVAL).toBe(15);
    expect(shouldAutosaveOnTick(0)).toBe(false);
    expect(shouldAutosaveOnTick(14)).toBe(false);
    expect(shouldAutosaveOnTick(15)).toBe(true);
    expect(shouldAutosaveOnTick(30)).toBe(true);
    expect(shouldAutosaveOnTick(31)).toBe(false);
  });

  it('resolves local vs cloud conflicts by highest tick, then latest updatedAt', () => {
    const state10 = advanceTicks(10);
    const state25 = advanceTicks(25);

    const localOld: SaveEnvelope = {
      saveVersion: CURRENT_SAVE_VERSION,
      tick: 10,
      updatedAt: '2026-12-14T02:00:00.000Z',
      state: state10,
    };
    const cloudAhead: SaveEnvelope = {
      saveVersion: CURRENT_SAVE_VERSION,
      tick: 25,
      updatedAt: '2026-12-14T01:00:00.000Z',
      state: state25,
    };

    // Higher tick wins even if updatedAt is older
    expect(resolveSaveConflict(localOld, cloudAhead).source).toBe('cloud');
    expect(resolveSaveConflict(cloudAhead, localOld).source).toBe('local');

    // Equal tick -> newer updatedAt wins
    const cloudSameTickNewer: SaveEnvelope = {
      ...localOld,
      updatedAt: '2026-12-14T03:00:00.000Z',
    };
    expect(resolveSaveConflict(localOld, cloudSameTickNewer).source).toBe('cloud');
    expect(resolveSaveConflict(cloudSameTickNewer, localOld).source).toBe('local');
    expect(resolveSaveConflict(null, null)).toEqual({
      source: 'none',
      envelope: null,
    });
  });

  it('operates cleanly in degraded local-only mode when Supabase env vars are missing', async () => {
    expect(isSupabaseConfigured({})).toBe(false);
    expect(
      isSupabaseConfigured({
        VITE_SUPABASE_URL: 'https://example.supabase.co',
        VITE_SUPABASE_ANON_KEY: '',
      }),
    ).toBe(false);
    expect(getSupabaseClient({})).toBeNull();

    const state = advanceTicks(5);
    const saveRes = await saveToCloud(state, { client: null });
    expect(saveRes.ok).toBe(false);
    expect(saveRes.skipped).toBe(true);

    const loadRes = await loadFromCloud({ client: null });
    expect(loadRes.ok).toBe(false);
    expect(loadRes.skipped).toBe(true);
    expect(loadRes.envelope).toBeNull();
  });

  it('saves to and loads from Supabase game_saves table and syncs cloud wins to localStorage', async () => {
    const state = advanceTicks(30);
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    const maybeSingleMock = vi.fn().mockResolvedValue({
      data: {
        save_version: CURRENT_SAVE_VERSION,
        state_json: state,
        updated_at: '2026-12-14T05:00:00.000Z',
      },
      error: null,
    });

    const mockClient = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'user-123' } },
          error: null,
        }),
      },
      from: vi.fn().mockReturnValue({
        upsert: upsertMock,
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: maybeSingleMock,
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const saveRes = await saveToCloud(state, {
      client: mockClient,
      now: () => '2026-12-14T05:00:00.000Z',
    });
    expect(saveRes).toEqual({
      ok: true,
      updatedAt: '2026-12-14T05:00:00.000Z',
    });
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        save_version: CURRENT_SAVE_VERSION,
        updated_at: '2026-12-14T05:00:00.000Z',
      }),
      { onConflict: 'user_id' },
    );

    const storage = createMemoryStorage();
    saveToLocal(advanceTicks(5), { storage });

    const best = await loadBestSave({ storage, client: mockClient });
    expect(best.source).toBe('cloud');
    expect(best.envelope?.tick).toBe(30);
    // Cloud winner is persisted locally too
    expect(loadFromLocal({ storage })?.tick).toBe(30);
  });

  it('isolates localStorage saves per authenticated userId without mixing accounts', async () => {
    const storage = createMemoryStorage();
    const stateA = advanceTicks(12, 101);
    const stateB = advanceTicks(45, 202);

    expect(getUserSaveStorageKey('user-a')).toBe('devops_tycoon_save_user-a');
    expect(() => getUserSaveStorageKey('   ')).toThrow();

    saveToLocal(stateA, { storage, userId: 'user-a' });
    saveToLocal(stateB, { storage, userId: 'user-b' });

    expect(storage.store.has('devops_tycoon_save_user-a')).toBe(true);
    expect(storage.store.has('devops_tycoon_save_user-b')).toBe(true);
    expect(loadFromLocal({ storage, userId: 'user-a' })?.tick).toBe(12);
    expect(loadFromLocal({ storage, userId: 'user-b' })?.tick).toBe(45);

    clearLocalSave({ storage, userId: 'user-a' });
    expect(loadFromLocal({ storage, userId: 'user-a' })).toBeNull();
    expect(loadFromLocal({ storage, userId: 'user-b' })?.tick).toBe(45);

    const bestB = await loadBestSave({
      storage,
      userId: 'user-b',
      client: null,
    });
    expect(bestB.source).toBe('local');
    expect(bestB.envelope?.tick).toBe(45);
  });
});

