import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

describe('firebase-admin lazy initialization', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    delete process.env.FIREBASE_PRIVATE_KEY;
    delete process.env.FIREBASE_CLIENT_EMAIL;
    delete process.env.FIREBASE_PROJECT_ID;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('비밀키가 없는 환경에서 모듈 import만으로는 throw하지 않는다', async () => {
    const mod = await import('./firebase-admin');
    expect(mod.adminApp).toBeDefined();
    expect(mod.adminDb).toBeDefined();
    expect(mod.adminStorage).toBeDefined();
    expect(typeof mod.getAdminDb).toBe('function');
    expect(typeof mod.getAdminApp).toBe('function');
  });

  it('비밀키가 없는 환경에서 adminDb를 실제로 사용하면 FATAL 오류를 throw한다', async () => {
    const mod = await import('./firebase-admin');
    expect(() => {
      // Proxy 속성 접근 시 실제 초기화 시도
      mod.adminDb.collection('Users');
    }).toThrow('[FIREBASE_ADMIN_FATAL] FIREBASE_PRIVATE_KEY 환경변수가 누락되었거나 기본값입니다.');
  });

  it('비밀키가 없는 환경에서 getAdminDb()를 호출하면 FATAL 오류를 throw한다', async () => {
    const mod = await import('./firebase-admin');
    expect(() => {
      mod.getAdminDb();
    }).toThrow('[FIREBASE_ADMIN_FATAL] FIREBASE_PRIVATE_KEY 환경변수가 누락되었거나 기본값입니다.');
  });

  it('비밀키가 없는 환경에서 adminApp 속성에 접근하면 FATAL 오류를 throw한다', async () => {
    const mod = await import('./firebase-admin');
    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions
      mod.adminApp.name;
    }).toThrow('[FIREBASE_ADMIN_FATAL] FIREBASE_PRIVATE_KEY 환경변수가 누락되었거나 기본값입니다.');
  });

  it('비밀키가 없는 환경에서 adminStorage 속성에 접근하면 FATAL 오류를 throw한다', async () => {
    const mod = await import('./firebase-admin');
    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions
      mod.adminStorage.bucket('test-bucket');
    }).toThrow('[FIREBASE_ADMIN_FATAL] FIREBASE_PRIVATE_KEY 환경변수가 누락되었거나 기본값입니다.');
  });
});
