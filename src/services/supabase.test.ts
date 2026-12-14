import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { requestPasswordReset, updateUserPassword } from './supabase.ts';

describe('Supabase Password Recovery Helpers', () => {
  it('calls resetPasswordForEmail with the provided redirectTo origin', async () => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue({ error: null });
    const mockClient = {
      auth: { resetPasswordForEmail },
    } as unknown as SupabaseClient;

    const result = await requestPasswordReset(
      'devops@tycoon.test',
      mockClient,
      'https://devops-tycoon.example',
    );

    expect(result).toEqual({ ok: true });
    expect(resetPasswordForEmail).toHaveBeenCalledWith('devops@tycoon.test', {
      redirectTo: 'https://devops-tycoon.example',
    });
  });

  it('returns error message when resetPasswordForEmail fails or client is null', async () => {
    const noClient = await requestPasswordReset('devops@tycoon.test', null);
    expect(noClient.ok).toBe(false);

    const resetPasswordForEmail = vi
      .fn()
      .mockResolvedValue({ error: { message: 'Email rate limit exceeded' } });
    const mockClient = {
      auth: { resetPasswordForEmail },
    } as unknown as SupabaseClient;

    const failed = await requestPasswordReset('devops@tycoon.test', mockClient);
    expect(failed).toEqual({ ok: false, error: 'Email rate limit exceeded' });
  });

  it('calls updateUser with new password and returns updated user on success', async () => {
    const mockUser = { id: 'usr-1', email: 'devops@tycoon.test' };
    const updateUser = vi
      .fn()
      .mockResolvedValue({ data: { user: mockUser }, error: null });
    const mockClient = {
      auth: { updateUser },
    } as unknown as SupabaseClient;

    const result = await updateUserPassword('NewSecurePass123', mockClient);
    expect(updateUser).toHaveBeenCalledWith({ password: 'NewSecurePass123' });
    expect(result).toEqual({ ok: true, user: mockUser });
  });

  it('returns error when updateUser fails (e.g. expired recovery session)', async () => {
    const noClient = await updateUserPassword('NewSecurePass123', null);
    expect(noClient.ok).toBe(false);
    expect(noClient.user).toBeNull();

    const updateUser = vi.fn().mockResolvedValue({
      data: { user: null },
      error: { message: 'Auth session missing!' },
    });
    const mockClient = {
      auth: { updateUser },
    } as unknown as SupabaseClient;

    const failed = await updateUserPassword('NewSecurePass123', mockClient);
    expect(failed).toEqual({
      ok: false,
      user: null,
      error: 'Auth session missing!',
    });
  });
});
