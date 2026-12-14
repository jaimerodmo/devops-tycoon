import { describe, expect, it, vi } from 'vitest';
import {
  createRegisterHandler,
  isInviteCodeValid,
  validateRegisterInput,
} from './register.ts';
import type {
  SupabaseAdminClientLike,
  VercelLikeRequest,
  VercelLikeResponse,
} from './register.ts';

function createMockResponse() {
  let statusCode = 200;
  let body: unknown = null;
  const headers: Record<string, string> = {};

  const res: VercelLikeResponse = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
    setHeader(name: string, value: string) {
      headers[name] = value;
      return res;
    },
  };

  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
    getHeaders: () => headers,
  };
}

function createMockAdminClient(overrides?: {
  createUserResult?: Awaited<
    ReturnType<SupabaseAdminClientLike['auth']['admin']['createUser']>
  >;
  insertProfileError?: { message: string; code?: string } | null;
}) {
  const createUser = vi.fn().mockResolvedValue(
    overrides?.createUserResult ?? {
      data: { user: { id: 'usr_alpha_01', email: 'devops@example.com' } },
      error: null,
    },
  );
  const deleteUser = vi.fn().mockResolvedValue({ error: null });
  const insert = vi.fn().mockResolvedValue({
    error: overrides?.insertProfileError ?? null,
  });
  const from = vi.fn().mockReturnValue({ insert });

  const client: SupabaseAdminClientLike = {
    auth: {
      admin: {
        createUser,
        deleteUser,
      },
    },
    from,
  };

  return { client, createUser, deleteUser, from, insert };
}

const VALID_ENV = {
  INVITE_CODE: 'ALPHA-DEVOPS-2026',
  SUPABASE_URL: 'https://demo.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret',
};

const VALID_BODY = {
  email: 'DevOps@Example.com',
  password: 'strong-password-123',
  username: 'sre_lead',
  inviteCode: 'ALPHA-DEVOPS-2026',
};

describe('POST /api/register (Invite-Code Closed Alpha Endpoint)', () => {
  it('validates invite codes in constant time', () => {
    expect(isInviteCodeValid('ALPHA-2026', 'ALPHA-2026')).toBe(true);
    expect(isInviteCodeValid('ALPHA-2025', 'ALPHA-2026')).toBe(false);
    expect(isInviteCodeValid('SHORT', 'ALPHA-2026')).toBe(false);
    expect(isInviteCodeValid('', '')).toBe(false);
  });

  it('rejects non-POST methods with 405', async () => {
    const handler = createRegisterHandler({ env: VALID_ENV });
    const mock = createMockResponse();
    const req: VercelLikeRequest = { method: 'GET' };

    await handler(req, mock.res);

    expect(mock.getStatus()).toBe(405);
    expect(mock.getHeaders().Allow).toBe('POST');
  });

  it('validates request payload and returns 400 on missing or invalid fields', async () => {
    expect(validateRegisterInput(null).ok).toBe(false);
    expect(validateRegisterInput('{invalid').ok).toBe(false);

    const handler = createRegisterHandler({ env: VALID_ENV });

    const cases = [
      { ...VALID_BODY, email: 'not-an-email' },
      { ...VALID_BODY, password: '123' },
      { ...VALID_BODY, username: 'a' },
      { ...VALID_BODY, username: 'bad user!' },
      { ...VALID_BODY, inviteCode: '' },
    ];

    for (const payload of cases) {
      const mock = createMockResponse();
      await handler({ method: 'POST', body: payload }, mock.res);
      expect(mock.getStatus()).toBe(400);
    }
  });

  it('returns 403 when inviteCode does not match process.env.INVITE_CODE', async () => {
    const admin = createMockAdminClient();
    const handler = createRegisterHandler({
      env: VALID_ENV,
      createAdminClient: () => admin.client,
    });
    const mock = createMockResponse();

    await handler(
      {
        method: 'POST',
        body: { ...VALID_BODY, inviteCode: 'WRONG-CODE' },
      },
      mock.res,
    );

    expect(mock.getStatus()).toBe(403);
    expect(admin.createUser).not.toHaveBeenCalled();
  });

  it('returns 503 when server INVITE_CODE or Supabase admin env vars are missing', async () => {
    const handlerNoInvite = createRegisterHandler({
      env: {
        SUPABASE_URL: VALID_ENV.SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY: VALID_ENV.SUPABASE_SERVICE_ROLE_KEY,
      },
    });
    const res1 = createMockResponse();
    await handlerNoInvite({ method: 'POST', body: VALID_BODY }, res1.res);
    expect(res1.getStatus()).toBe(503);

    const handlerNoServiceKey = createRegisterHandler({
      env: { INVITE_CODE: VALID_ENV.INVITE_CODE },
    });
    const res2 = createMockResponse();
    await handlerNoServiceKey({ method: 'POST', body: VALID_BODY }, res2.res);
    expect(res2.getStatus()).toBe(503);
  });

  it('creates confirmed user and initial profile when inviteCode is valid', async () => {
    const admin = createMockAdminClient();
    const createAdminClient = vi.fn().mockReturnValue(admin.client);
    const handler = createRegisterHandler({
      env: VALID_ENV,
      createAdminClient,
    });
    const mock = createMockResponse();

    await handler({ method: 'POST', body: VALID_BODY }, mock.res);

    expect(mock.getStatus()).toBe(201);
    expect(createAdminClient).toHaveBeenCalledWith(
      VALID_ENV.SUPABASE_URL,
      VALID_ENV.SUPABASE_SERVICE_ROLE_KEY,
    );
    expect(admin.createUser).toHaveBeenCalledWith({
      email: 'devops@example.com',
      password: VALID_BODY.password,
      email_confirm: true,
      user_metadata: { username: 'sre_lead' },
    });
    expect(admin.from).toHaveBeenCalledWith('profiles');
    expect(admin.insert).toHaveBeenCalledWith({
      id: 'usr_alpha_01',
      username: 'sre_lead',
    });
    expect(mock.getBody()).toEqual({
      user: {
        id: 'usr_alpha_01',
        email: 'devops@example.com',
        username: 'sre_lead',
      },
    });
  });

  it('rolls back auth user and returns 409 if profile username is already taken', async () => {
    const admin = createMockAdminClient({
      insertProfileError: {
        message: 'duplicate key value violates unique constraint',
        code: '23505',
      },
    });
    const handler = createRegisterHandler({
      env: VALID_ENV,
      createAdminClient: () => admin.client,
    });
    const mock = createMockResponse();

    await handler({ method: 'POST', body: VALID_BODY }, mock.res);

    expect(mock.getStatus()).toBe(409);
    expect(admin.deleteUser).toHaveBeenCalledWith('usr_alpha_01');
  });

  it('returns 409 when email is already registered in Supabase Auth', async () => {
    const admin = createMockAdminClient({
      createUserResult: {
        data: { user: null },
        error: { message: 'User already registered', status: 422 },
      },
    });
    const handler = createRegisterHandler({
      env: VALID_ENV,
      createAdminClient: () => admin.client,
    });
    const mock = createMockResponse();

    await handler({ method: 'POST', body: VALID_BODY }, mock.res);

    expect(mock.getStatus()).toBe(409);
    expect(admin.from).not.toHaveBeenCalled();
  });
});
