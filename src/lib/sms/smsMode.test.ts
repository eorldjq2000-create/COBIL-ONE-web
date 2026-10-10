import { describe, it, expect } from 'vitest';
import { smsModeFromEnv } from './smsMode';

describe('smsModeFromEnv', () => {
  it('VERCEL_ENV=production -> off', () => {
    expect(smsModeFromEnv({ VERCEL_ENV: 'production' })).toBe('off');
    expect(smsModeFromEnv({ VERCEL_ENV: 'production', NODE_ENV: 'development' })).toBe('off');
  });

  it('VERCEL_ENV=preview -> mock', () => {
    expect(smsModeFromEnv({ VERCEL_ENV: 'preview' })).toBe('mock');
  });

  it('VERCEL_ENV=development -> mock', () => {
    expect(smsModeFromEnv({ VERCEL_ENV: 'development' })).toBe('mock');
  });

  it('VERCEL_ENV 없음 & NODE_ENV=test -> mock', () => {
    expect(smsModeFromEnv({ NODE_ENV: 'test' })).toBe('mock');
  });

  it('VERCEL_ENV 없음 & NODE_ENV=development -> mock', () => {
    expect(smsModeFromEnv({ NODE_ENV: 'development' })).toBe('mock');
  });

  it('VERCEL_ENV 없음 & NODE_ENV=production -> off', () => {
    expect(smsModeFromEnv({ NODE_ENV: 'production' })).toBe('off');
  });

  it('VERCEL_ENV 없음 & NODE_ENV 없음 -> off', () => {
    expect(smsModeFromEnv({})).toBe('off');
  });

  it('VERCEL_ENV="" & NODE_ENV=test -> mock', () => {
    expect(smsModeFromEnv({ VERCEL_ENV: '', NODE_ENV: 'test' })).toBe('mock');
  });

  it('preview 환경이어도 SMS_PROVIDER=off -> off', () => {
    expect(smsModeFromEnv({ VERCEL_ENV: 'preview', SMS_PROVIDER: 'off' })).toBe('off');
  });

  it('이상한 값 VERCEL_ENV=staging -> off', () => {
    expect(smsModeFromEnv({ VERCEL_ENV: 'staging' })).toBe('off');
  });
});
