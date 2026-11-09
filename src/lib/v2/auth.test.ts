// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { fakeAuth } from './__tests__/fixtures';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

describe('v2 browser auth', () => {
  let sdk: ReturnType<typeof fakeAuth>;
  beforeEach(() => {
    vi.resetModules();
    sdk = fakeAuth();
    vi.mocked(createClient).mockReset().mockReturnValue({ auth: sdk.methods } as unknown as ReturnType<typeof createClient>);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://fixture.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'sb_publishable_fixture');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('creates one lazy browser client and reads the access token', async () => {
    const auth = await import('./auth');
    expect(createClient).not.toHaveBeenCalled();
    expect(await auth.getAccessToken()).toBe('fake-access-token');
    expect(await auth.getAccessToken()).toBe('fake-access-token');
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(createClient).toHaveBeenCalledWith('https://fixture.supabase.co', 'sb_publishable_fixture', {
      auth: { flowType: 'pkce', detectSessionInUrl: false, storage: window.sessionStorage },
    });
  });

  it.each(['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'])('reports missing %s clearly', async (name) => {
    vi.stubEnv(name, '');
    const auth = await import('./auth');
    await expect(auth.getAccessToken()).rejects.toThrow(name);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('returns null without a session and does not turn an auth failure into an anonymous session', async () => {
    const auth = await import('./auth');
    const missing = fakeAuth(null);
    const restore = auth.setAuthProviderForTest(missing.provider);
    expect(await auth.getAccessToken()).toBeNull();
    missing.methods.getSession.mockResolvedValueOnce({ data: { session: null }, error: new Error('Auth failed') });
    await expect(auth.getAccessToken()).rejects.toThrow('Auth failed');
    restore();
    expect(await auth.getAccessToken()).toBe('fake-access-token');
  });

  it('delegates password login, Kakao OAuth and sign-out to Supabase', async () => {
    const auth = await import('./auth');
    await auth.signInWithPassword('test@example.test', 'fake-password');
    expect(sdk.methods.signInWithPassword).toHaveBeenCalledExactlyOnceWith({ email: 'test@example.test', password: 'fake-password' });
    await auth.signInWithKakao('https://app.example.test/ko/login');
    expect(sdk.methods.signInWithOAuth).toHaveBeenCalledExactlyOnceWith({
      provider: 'kakao', options: { redirectTo: 'https://app.example.test/ko/login' },
    });
    await auth.signOut();
    expect(sdk.methods.signOut).toHaveBeenCalledTimes(1);
  });

  it.each(['signInWithPassword', 'signInWithOAuth', 'signOut'] as const)('propagates %s errors', async (method) => {
    const auth = await import('./auth');
    sdk.methods[method].mockResolvedValueOnce({ data: null, error: new Error('Rejected') });
    const operation = method === 'signInWithPassword' ? auth.signInWithPassword('test@example.test', 'fake')
      : method === 'signInWithOAuth' ? auth.signInWithKakao() : auth.signOut();
    await expect(operation).rejects.toThrow('Rejected');
  });
});
