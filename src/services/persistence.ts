import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CURRENT_SAVE_VERSION,
  deserializeGameState,
} from '../engine/index.ts';
import type { GameState } from '../engine/index.ts';
import { getSupabaseClient } from './supabase.ts';

export const LOCAL_SAVE_STORAGE_KEY = 'devops_tycoon_save_v1';
export const AUTOSAVE_TICK_INTERVAL = 15;
export const AUTOSAVE_TIME_INTERVAL_MS = 15_000;
export const CLOUD_SAVES_TABLE = 'game_saves';

/**
 * Returns the isolated localStorage key bound to a specific authenticated user ID.
 */
export function getUserSaveStorageKey(userId: string): string {
  const trimmed = userId.trim();
  if (trimmed.length === 0) {
    throw new Error('userId is required to resolve per-user save storage key.');
  }
  return `devops_tycoon_save_${trimmed}`;
}

function resolveStorageKey(options?: {
  readonly storageKey?: string;
  readonly userId?: string;
}): string {
  if (options?.storageKey) {
    return options.storageKey;
  }
  if (options?.userId) {
    return getUserSaveStorageKey(options.userId);
  }
  return LOCAL_SAVE_STORAGE_KEY;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveEnvelope {
  readonly saveVersion: number;
  readonly tick: number;
  readonly updatedAt: string;
  readonly state: GameState;
}

export interface CloudSaveResult {
  readonly ok: boolean;
  readonly skipped?: boolean;
  readonly updatedAt?: string;
  readonly error?: string;
}

export interface CloudLoadResult {
  readonly ok: boolean;
  readonly skipped?: boolean;
  readonly envelope: SaveEnvelope | null;
  readonly error?: string;
}

export interface ConflictResolutionResult {
  readonly source: 'local' | 'cloud' | 'none';
  readonly envelope: SaveEnvelope | null;
}

interface CloudSaveRow {
  readonly save_version?: number;
  readonly state_json: unknown;
  readonly updated_at?: string;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseTimestampMs(iso: string | undefined): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Returns true when the current simulation tick hits the periodic autosave interval.
 */
export function shouldAutosaveOnTick(tick: number): boolean {
  return tick > 0 && tick % AUTOSAVE_TICK_INTERVAL === 0;
}

/**
 * Saves the current GameState snapshot to localStorage wrapped in a versioned metadata envelope.
 * Never throws in private browsing, SSR, or quota-exceeded environments.
 */
export function saveToLocal(
  state: GameState,
  options?: {
    readonly storage?: StorageLike | null;
    readonly storageKey?: string;
    readonly userId?: string;
    readonly now?: () => string;
  },
): SaveEnvelope | null {
  const storage =
    options?.storage !== undefined ? options.storage : getDefaultStorage();
  if (!storage) {
    return null;
  }

  const key = resolveStorageKey(options);
  const updatedAt = options?.now ? options.now() : new Date().toISOString();
  const normalizedState: GameState = {
    ...state,
    saveVersion: CURRENT_SAVE_VERSION,
  };
  const envelope: SaveEnvelope = {
    saveVersion: CURRENT_SAVE_VERSION,
    tick: normalizedState.tick,
    updatedAt,
    state: normalizedState,
  };

  try {
    storage.setItem(key, JSON.stringify(envelope));
    return envelope;
  } catch {
    return null;
  }
}

/**
 * Loads and safely hydrates the saved GameState from localStorage.
 * Supports both wrapped SaveEnvelope payloads and raw legacy GameState JSON.
 * Returns null if no save exists or if the stored payload cannot be parsed.
 */
export function loadFromLocal(options?: {
  readonly storage?: StorageLike | null;
  readonly storageKey?: string;
  readonly userId?: string;
}): SaveEnvelope | null {
  const storage =
    options?.storage !== undefined ? options.storage : getDefaultStorage();
  if (!storage) {
    return null;
  }

  const key = resolveStorageKey(options);
  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }

  if (!raw || raw.trim().length === 0) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) {
    return null;
  }

  const isEnvelope = isRecord(parsed.state);
  const rawState = isEnvelope ? parsed.state : parsed;
  const hydrated = deserializeGameState(rawState);
  const updatedAt =
    typeof parsed.updatedAt === 'string' && parsed.updatedAt.length > 0
      ? parsed.updatedAt
      : new Date(0).toISOString();

  return {
    saveVersion: CURRENT_SAVE_VERSION,
    tick: hydrated.tick,
    updatedAt,
    state: hydrated,
  };
}

/**
 * Removes the local save snapshot from localStorage.
 */
export function clearLocalSave(options?: {
  readonly storage?: StorageLike | null;
  readonly storageKey?: string;
  readonly userId?: string;
}): void {
  const storage =
    options?.storage !== undefined ? options.storage : getDefaultStorage();
  if (!storage) {
    return;
  }
  const key = resolveStorageKey(options);
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

/**
 * Resolves conflicts between a local save and a cloud save.
 * Priority:
 * 1. Higher simulation tick always wins (prevents rolling back player progress).
 * 2. When ticks match, the most recent `updatedAt` timestamp wins.
 */
export function resolveSaveConflict(
  local: SaveEnvelope | null,
  cloud: SaveEnvelope | null,
): ConflictResolutionResult {
  if (!local && !cloud) {
    return { source: 'none', envelope: null };
  }
  if (local && !cloud) {
    return { source: 'local', envelope: local };
  }
  if (!local && cloud) {
    return { source: 'cloud', envelope: cloud };
  }

  const localEnv = local as SaveEnvelope;
  const cloudEnv = cloud as SaveEnvelope;

  if (cloudEnv.tick > localEnv.tick) {
    return { source: 'cloud', envelope: cloudEnv };
  }
  if (localEnv.tick > cloudEnv.tick) {
    return { source: 'local', envelope: localEnv };
  }

  const cloudTs = parseTimestampMs(cloudEnv.updatedAt);
  const localTs = parseTimestampMs(localEnv.updatedAt);
  if (cloudTs > localTs) {
    return { source: 'cloud', envelope: cloudEnv };
  }
  return { source: 'local', envelope: localEnv };
}

/**
 * Saves the GameState JSON to Supabase (`game_saves` table) for the authenticated user.
 * Gracefully degrades (no-op, never throws) when Supabase env vars are missing or user is signed out.
 */
export async function saveToCloud(
  state: GameState,
  options?: {
    readonly client?: SupabaseClient | null;
    readonly now?: () => string;
  },
): Promise<CloudSaveResult> {
  const client =
    options?.client !== undefined ? options.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      skipped: true,
      error: 'Supabase is not configured (degraded local-only mode).',
    };
  }

  try {
    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return {
        ok: false,
        skipped: true,
        error: authError?.message ?? 'User is not authenticated.',
      };
    }

    const updatedAt = options?.now ? options.now() : new Date().toISOString();
    const normalizedState: GameState = {
      ...state,
      saveVersion: CURRENT_SAVE_VERSION,
    };

    const { error } = await client.from(CLOUD_SAVES_TABLE).upsert(
      {
        user_id: authData.user.id,
        save_version: CURRENT_SAVE_VERSION,
        state_json: normalizedState,
        updated_at: updatedAt,
      },
      { onConflict: 'user_id' },
    );

    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true, updatedAt };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Cloud save failed.',
    };
  }
}

/**
 * Loads the authenticated user's GameState snapshot from Supabase (`game_saves` table)
 * and hydrates it through deserializeGameState().
 * Gracefully degrades when Supabase is unconfigured or offline.
 */
export async function loadFromCloud(options?: {
  readonly client?: SupabaseClient | null;
}): Promise<CloudLoadResult> {
  const client =
    options?.client !== undefined ? options.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      skipped: true,
      envelope: null,
      error: 'Supabase is not configured (degraded local-only mode).',
    };
  }

  try {
    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return {
        ok: false,
        skipped: true,
        envelope: null,
        error: authError?.message ?? 'User is not authenticated.',
      };
    }

    const { data, error } = await client
      .from(CLOUD_SAVES_TABLE)
      .select('save_version, state_json, updated_at')
      .eq('user_id', authData.user.id)
      .maybeSingle();

    if (error) {
      return { ok: false, envelope: null, error: error.message };
    }

    if (!data) {
      return { ok: true, envelope: null };
    }

    const row = data as CloudSaveRow;
    const hydrated = deserializeGameState(row.state_json);
    const updatedAt =
      typeof row.updated_at === 'string' && row.updated_at.length > 0
        ? row.updated_at
        : new Date(0).toISOString();

    return {
      ok: true,
      envelope: {
        saveVersion: CURRENT_SAVE_VERSION,
        tick: hydrated.tick,
        updatedAt,
        state: hydrated,
      },
    };
  } catch (err) {
    return {
      ok: false,
      envelope: null,
      error: err instanceof Error ? err.message : 'Cloud load failed.',
    };
  }
}

/**
 * Loads both local and cloud saves and resolves conflicts by highest tick / latest updatedAt.
 */
export async function loadBestSave(options?: {
  readonly storage?: StorageLike | null;
  readonly storageKey?: string;
  readonly userId?: string;
  readonly client?: SupabaseClient | null;
}): Promise<ConflictResolutionResult> {
  const local = loadFromLocal({
    storage: options?.storage,
    storageKey: options?.storageKey,
    userId: options?.userId,
  });
  const cloudResult = await loadFromCloud({ client: options?.client });
  const resolved = resolveSaveConflict(local, cloudResult.envelope);

  if (resolved.source === 'cloud' && resolved.envelope) {
    saveToLocal(resolved.envelope.state, {
      storage: options?.storage,
      storageKey: options?.storageKey,
      userId: options?.userId,
      now: () => resolved.envelope!.updatedAt,
    });
  }

  return resolved;
}

/**
 * Attaches periodic (15s) and browser lifecycle (`visibilitychange`, `pagehide`) autosave hooks.
 * Returns a cleanup callback safe for React.StrictMode double mount/unmount.
 */
export function attachAutosaveLifecycle(
  getLatestState: () => GameState,
  options?: {
    readonly intervalMs?: number;
    readonly storage?: StorageLike | null;
    readonly storageKey?: string;
    readonly userId?: string;
    readonly client?: SupabaseClient | null;
    readonly syncCloud?: boolean;
  },
): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const intervalMs = options?.intervalMs ?? AUTOSAVE_TIME_INTERVAL_MS;
  const syncCloud = options?.syncCloud ?? true;

  const flush = () => {
    const latest = getLatestState();
    saveToLocal(latest, {
      storage: options?.storage,
      storageKey: options?.storageKey,
      userId: options?.userId,
    });
    if (syncCloud) {
      void saveToCloud(latest, { client: options?.client });
    }
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      flush();
    }
  };

  const handlePageHide = () => {
    flush();
  };

  const timerId = window.setInterval(flush, intervalMs);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);

  return () => {
    window.clearInterval(timerId);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', handlePageHide);
  };
}
