import { timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export interface VercelLikeRequest {
  readonly method?: string;
  readonly body?: unknown;
}

export interface VercelLikeResponse {
  status(code: number): VercelLikeResponse;
  json(body: unknown): unknown;
  setHeader?(name: string, value: string): unknown;
}

export interface RegisterRequestBody {
  readonly email: string;
  readonly password: string;
  readonly username: string;
  readonly inviteCode: string;
}

export interface SupabaseAdminClientLike {
  readonly auth: {
    readonly admin: {
      createUser(params: {
        readonly email: string;
        readonly password: string;
        readonly email_confirm: boolean;
        readonly user_metadata?: Record<string, unknown>;
      }): Promise<{
        readonly data: {
          readonly user: { readonly id: string; readonly email?: string | null } | null;
        };
        readonly error: { readonly message: string; readonly status?: number } | null;
      }>;
      deleteUser(
        id: string,
      ): Promise<{ readonly error: { readonly message: string } | null }>;
    };
  };
  from(table: string): {
    insert(values: Record<string, unknown>): PromiseLike<{
      readonly error: { readonly message: string; readonly code?: string } | null;
    }>;
  };
}

export interface RegisterHandlerDeps {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly createAdminClient?: (
    url: string,
    serviceRoleKey: string,
  ) => SupabaseAdminClientLike;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Constant-time comparison for the closed-alpha invite code.
 */
export function isInviteCodeValid(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length === 0 || providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Validates and normalizes the incoming registration payload.
 */
export function validateRegisterInput(
  rawBody: unknown,
):
  | { readonly ok: true; readonly data: RegisterRequestBody }
  | { readonly ok: false; readonly error: string } {
  let body: unknown = rawBody;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return { ok: false, error: 'Invalid JSON request body.' };
    }
  }

  if (!isRecord(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim() : '';

  if (!EMAIL_PATTERN.test(email)) {
    return { ok: false, error: 'A valid email address is required.' };
  }

  if (
    password.length < MIN_PASSWORD_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    return {
      ok: false,
      error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
    };
  }

  if (!USERNAME_PATTERN.test(username)) {
    return {
      ok: false,
      error:
        'Username must be 3-32 characters using only letters, numbers, underscores, or hyphens.',
    };
  }

  if (inviteCode.length === 0) {
    return { ok: false, error: 'Invite code is required.' };
  }

  return {
    ok: true,
    data: { email, password, username, inviteCode },
  };
}

function defaultCreateAdminClient(
  url: string,
  serviceRoleKey: string,
): SupabaseAdminClientLike {
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }) as unknown as SupabaseAdminClientLike;
}

/**
 * Factory for the Vercel POST /api/register handler with injectable dependencies for Vitest.
 */
export function createRegisterHandler(deps?: RegisterHandlerDeps) {
  return async function registerHandler(
    req: VercelLikeRequest,
    res: VercelLikeResponse,
  ): Promise<void> {
    if (req.method !== 'POST') {
      res.setHeader?.('Allow', 'POST');
      res.status(405).json({ error: 'Method not allowed. Use POST.' });
      return;
    }

    const validation = validateRegisterInput(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const env = deps?.env ?? process.env;
    const expectedInviteCode = env.INVITE_CODE?.trim() ?? '';
    if (expectedInviteCode.length === 0) {
      res.status(503).json({
        error: 'Registration is disabled: INVITE_CODE is not configured.',
      });
      return;
    }

    const { email, password, username, inviteCode } = validation.data;
    if (!isInviteCodeValid(inviteCode, expectedInviteCode)) {
      res.status(403).json({ error: 'Invalid invite code.' });
      return;
    }

    const supabaseUrl = (env.SUPABASE_URL ?? env.VITE_SUPABASE_URL)?.trim() ?? '';
    const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
    if (supabaseUrl.length === 0 || serviceRoleKey.length === 0) {
      res.status(503).json({
        error: 'Server authentication backend is not configured.',
      });
      return;
    }

    const adminFactory = deps?.createAdminClient ?? defaultCreateAdminClient;
    const adminClient = adminFactory(supabaseUrl, serviceRoleKey);

    try {
      const { data, error: createError } =
        await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { username },
        });

      if (createError) {
        const lowerMsg = createError.message.toLowerCase();
        const isConflict =
          createError.status === 422 ||
          lowerMsg.includes('already') ||
          lowerMsg.includes('registered') ||
          lowerMsg.includes('exists');
        res.status(isConflict ? 409 : 400).json({ error: createError.message });
        return;
      }

      const createdUser = data.user;
      if (!createdUser) {
        res.status(500).json({ error: 'Failed to create user account.' });
        return;
      }

      const { error: profileError } = await adminClient
        .from('profiles')
        .insert({
          id: createdUser.id,
          username,
        });

      if (profileError) {
        // Roll back the auth user so we never leave orphan accounts without a profile
        try {
          await adminClient.auth.admin.deleteUser(createdUser.id);
        } catch {
          // Best-effort rollback
        }

        const isDuplicateUsername =
          profileError.code === '23505' ||
          profileError.message.toLowerCase().includes('duplicate');
        res.status(isDuplicateUsername ? 409 : 500).json({
          error: isDuplicateUsername
            ? 'Username is already taken.'
            : profileError.message,
        });
        return;
      }

      res.status(201).json({
        user: {
          id: createdUser.id,
          email: createdUser.email ?? email,
          username,
        },
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unexpected error during registration.',
      });
    }
  };
}

const handler = createRegisterHandler();
export default handler;
