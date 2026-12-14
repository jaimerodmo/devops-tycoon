import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient, User } from '@supabase/supabase-js';

export interface SupabaseEnvConfig {
  readonly url: string;
  readonly anonKey: string;
}

export interface RegisterPayload {
  readonly email: string;
  readonly password: string;
  readonly username: string;
  readonly inviteCode: string;
}

export interface RegisterResult {
  readonly ok: boolean;
  readonly status: number;
  readonly user?: {
    readonly id: string;
    readonly email: string;
    readonly username: string;
  };
  readonly error?: string;
}

let cachedClient: SupabaseClient | null | undefined;

function readSupabaseEnv(
  envOverride?: Readonly<Record<string, string | undefined>>,
): SupabaseEnvConfig | null {
  const source =
    envOverride ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : {});

  const url = typeof source.VITE_SUPABASE_URL === 'string'
    ? source.VITE_SUPABASE_URL.trim()
    : '';
  const anonKey = typeof source.VITE_SUPABASE_ANON_KEY === 'string'
    ? source.VITE_SUPABASE_ANON_KEY.trim()
    : '';

  if (url.length === 0 || anonKey.length === 0) {
    return null;
  }

  return { url, anonKey };
}

/**
 * Returns true only when both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are configured.
 * When false, the game transparently degrades to localStorage-only persistence.
 */
export function isSupabaseConfigured(
  envOverride?: Readonly<Record<string, string | undefined>>,
): boolean {
  return readSupabaseEnv(envOverride) !== null;
}

/**
 * Returns a singleton Supabase browser client, or null in degraded/offline mode
 * when environment variables are not set (e.g. local dev without cloud or CI).
 */
export function getSupabaseClient(
  envOverride?: Readonly<Record<string, string | undefined>>,
): SupabaseClient | null {
  if (envOverride !== undefined) {
    const config = readSupabaseEnv(envOverride);
    if (!config) return null;
    return createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }

  if (cachedClient !== undefined) {
    return cachedClient;
  }

  const config = readSupabaseEnv();
  if (!config) {
    cachedClient = null;
    return null;
  }

  cachedClient = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  return cachedClient;
}

/**
 * Clears the cached singleton client (intended for unit tests).
 */
export function resetSupabaseClientCache(): void {
  cachedClient = undefined;
}

/**
 * Returns the currently signed-in Supabase user, or null in degraded/signed-out mode.
 */
export async function getAuthenticatedUser(
  client: SupabaseClient | null = getSupabaseClient(),
): Promise<User | null> {
  if (!client) return null;
  try {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) {
      return null;
    }
    return data.user;
  } catch {
    return null;
  }
}

/**
 * Signs in an existing alpha user using email and password.
 */
export async function signInWithEmail(
  email: string,
  password: string,
  client: SupabaseClient | null = getSupabaseClient(),
): Promise<{ readonly ok: boolean; readonly user: User | null; readonly error?: string }> {
  if (!client) {
    return {
      ok: false,
      user: null,
      error: 'Cloud sync is disabled (Supabase not configured).',
    };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      return { ok: false, user: null, error: error.message };
    }
    return { ok: true, user: data.user };
  } catch (err) {
    return {
      ok: false,
      user: null,
      error: err instanceof Error ? err.message : 'Unexpected sign-in error',
    };
  }
}

/**
 * Signs out the active Supabase session if configured.
 */
export async function signOutUser(
  client: SupabaseClient | null = getSupabaseClient(),
): Promise<void> {
  if (!client) return;
  try {
    await client.auth.signOut();
  } catch {
    // Ignore sign-out errors in degraded mode
  }
}

/**
 * Sends a password recovery email using Supabase Auth.
 */
export async function requestPasswordReset(
  email: string,
  client: SupabaseClient | null = getSupabaseClient(),
  redirectTo?: string,
): Promise<{ readonly ok: boolean; readonly error?: string }> {
  if (!client) {
    return {
      ok: false,
      error: 'Cloud sync is disabled (Supabase not configured).',
    };
  }

  const resolvedRedirect =
    redirectTo ??
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : undefined);

  try {
    const { error } = await client.auth.resetPasswordForEmail(
      email,
      resolvedRedirect ? { redirectTo: resolvedRedirect } : undefined,
    );
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Unexpected password reset error',
    };
  }
}

/**
 * Updates the authenticated user's password (used during PASSWORD_RECOVERY flow).
 */
export async function updateUserPassword(
  password: string,
  client: SupabaseClient | null = getSupabaseClient(),
): Promise<{ readonly ok: boolean; readonly user: User | null; readonly error?: string }> {
  if (!client) {
    return {
      ok: false,
      user: null,
      error: 'Cloud sync is disabled (Supabase not configured).',
    };
  }

  try {
    const { data, error } = await client.auth.updateUser({ password });
    if (error) {
      return { ok: false, user: null, error: error.message };
    }
    return { ok: true, user: data.user };
  } catch (err) {
    return {
      ok: false,
      user: null,
      error:
        err instanceof Error
          ? err.message
          : 'Unexpected password update error',
    };
  }
}

/**
 * Registers a closed-alpha user via the Vercel Serverless Function (/api/register)
 * protected by an invite code.
 */
export async function registerWithInviteCode(
  payload: RegisterPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<RegisterResult> {
  try {
    const response = await fetchImpl('/api/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as {
      user?: { id: string; email: string; username: string };
      error?: string;
    };

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: data.error ?? `Registration failed (${response.status})`,
      };
    }

    return {
      ok: true,
      status: response.status,
      user: data.user,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network error during registration',
    };
  }
}
