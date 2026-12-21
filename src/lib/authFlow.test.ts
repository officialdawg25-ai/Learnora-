import { describe, expect, it } from 'vitest';
import { authErrorMessage, authRedirectUrl } from './authFlow';
import { AUTH_TIMEOUT_MS, REST_TIMEOUT_MS, deadlineFor, withDeadline } from './fetchDeadline';

describe('authErrorMessage (errors must be shown on the sign-in screen, in words people can act on)', () => {
  it('maps a wrong password from Supabase', () => {
    expect(authErrorMessage({ message: 'Invalid login credentials', status: 400, code: 'invalid_credentials' })).toMatch(/don’t match an account/);
  });
  it('maps unconfirmed email, existing user, weak password and rate limits', () => {
    expect(authErrorMessage({ message: 'Email not confirmed' })).toMatch(/confirm your email/);
    expect(authErrorMessage({ message: 'User already registered' })).toMatch(/already exists/);
    expect(authErrorMessage({ code: 'weak_password', message: 'Password should be at least 6 characters.' })).toMatch(/stronger password/);
    expect(authErrorMessage({ status: 429, message: 'x' })).toMatch(/Too many attempts/);
  });
  it('maps a timed-out request and an offline phone separately', () => {
    expect(authErrorMessage({ name: 'AuthRetryableFetchError', message: 'signal timed out', status: 0 })).toMatch(/too slow/);
    expect(authErrorMessage({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 })).toMatch(/can’t reach the internet/);
  });
  it('maps expired recovery links and never returns an empty message for an error', () => {
    expect(authErrorMessage({ message: 'Auth session missing!' })).toMatch(/expired/);
    expect(authErrorMessage({})).toBe('Something went wrong. Please try again.');
    expect(authErrorMessage(null)).toBe('');
  });
});

describe('authRedirectUrl', () => {
  it('returns to the same site on the web', () => {
    expect(authRedirectUrl('https://learnora-staging.pages.dev')).toBe('https://learnora-staging.pages.dev/');
  });
  it('sends emailed links from the Android app to the public website, never to https://localhost', () => {
    expect(authRedirectUrl('https://localhost')).not.toContain('localhost');
    expect(authRedirectUrl('capacitor://localhost')).toMatch(/^https:\/\/.+\/$/);
  });
});

describe('fetch deadline', () => {
  it('applies only to auth and database reads', () => {
    expect(deadlineFor('https://x.supabase.co/auth/v1/token?grant_type=password')).toBe(AUTH_TIMEOUT_MS);
    expect(deadlineFor('https://x.supabase.co/rest/v1/profiles')).toBe(REST_TIMEOUT_MS);
    expect(deadlineFor('https://x.supabase.co/functions/v1/payfast-notify')).toBeNull();
    expect(deadlineFor('https://x.supabase.co/storage/v1/object/a')).toBeNull();
  });
  it('aborts a hung sign-in request instead of waiting forever', async () => {
    const hung: typeof fetch = (_i, init) => new Promise((_r, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)));
    let fire!: () => void;
    const timeout = () => { const c = new AbortController(); fire = () => c.abort(new DOMException('signal timed out', 'TimeoutError')); return c.signal; };
    const p = withDeadline(hung, timeout)('https://x.supabase.co/auth/v1/token', { method: 'POST' });
    fire();
    await expect(p).rejects.toMatchObject({ name: 'TimeoutError' });
  });
  it('passes function calls through untouched', async () => {
    let seen: RequestInit | undefined;
    const base: typeof fetch = async (_i, init) => { seen = init; return new Response('ok'); };
    await withDeadline(base)('https://x.supabase.co/functions/v1/family-tuition-checkout', { method: 'POST' });
    expect(seen?.signal).toBeUndefined();
  });
});
