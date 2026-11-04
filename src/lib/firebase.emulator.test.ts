import { describe, expect, it } from 'vitest';
import { shouldConnectEmulators } from './firebase';

describe('shouldConnectEmulators safety unit tests', () => {
  it('returns true ONLY when all 3 conditions hold (localhost)', () => {
    const env = { NEXT_PUBLIC_USE_EMULATORS: '1', NODE_ENV: 'development' };
    expect(shouldConnectEmulators(env, 'localhost')).toBe(true);
  });

  it('returns true ONLY when all 3 conditions hold (127.0.0.1)', () => {
    const env = { NEXT_PUBLIC_USE_EMULATORS: '1', NODE_ENV: 'test' };
    expect(shouldConnectEmulators(env, '127.0.0.1')).toBe(true);
  });

  it('returns false if NODE_ENV is production even if other flags are set', () => {
    const env = { NEXT_PUBLIC_USE_EMULATORS: '1', NODE_ENV: 'production' };
    expect(shouldConnectEmulators(env, 'localhost')).toBe(false);
    expect(shouldConnectEmulators(env, '127.0.0.1')).toBe(false);
  });

  it('returns false if NEXT_PUBLIC_USE_EMULATORS is not "1"', () => {
    expect(shouldConnectEmulators({ NEXT_PUBLIC_USE_EMULATORS: '0', NODE_ENV: 'development' }, 'localhost')).toBe(false);
    expect(shouldConnectEmulators({ NEXT_PUBLIC_USE_EMULATORS: '', NODE_ENV: 'development' }, 'localhost')).toBe(false);
    expect(shouldConnectEmulators({ NODE_ENV: 'development' }, 'localhost')).toBe(false);
    expect(shouldConnectEmulators({ NEXT_PUBLIC_USE_EMULATORS: 'true', NODE_ENV: 'development' }, 'localhost')).toBe(false);
  });

  it('returns false if hostname is not localhost or 127.0.0.1', () => {
    const env = { NEXT_PUBLIC_USE_EMULATORS: '1', NODE_ENV: 'development' };
    expect(shouldConnectEmulators(env, 'app.cobil.kr')).toBe(false);
    expect(shouldConnectEmulators(env, 'preview.cobil.kr')).toBe(false);
    expect(shouldConnectEmulators(env, '0.0.0.0')).toBe(false);
    expect(shouldConnectEmulators(env, '192.168.0.10')).toBe(false);
    expect(shouldConnectEmulators(env, undefined)).toBe(false);
    expect(shouldConnectEmulators(env, null)).toBe(false);
    expect(shouldConnectEmulators(env, '')).toBe(false);
  });
});
