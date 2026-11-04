import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  recordIntegrationFailure,
  resetFailureRateLimitCache,
  MAX_RECENT_FAILURES,
} from './recordIntegrationFailure';

describe('recordIntegrationFailure (SPEC §2)', () => {
  beforeEach(() => {
    resetFailureRateLimitCache();
    vi.clearAllMocks();
  });

  function createMockDb(initialData: Record<string, any> = {}) {
    let stored = { ...initialData };
    const mockTx = {
      get: vi.fn(async () => ({
        exists: Object.keys(stored).length > 0,
        data: () => ({ ...stored }),
      })),
      set: vi.fn((_ref: any, data: any, _opts?: any) => {
        stored = { ...stored, ...data };
      }),
    };

    const mockDocRef = { id: 'mock-doc' };
    const mockCollection = {
      doc: vi.fn(() => mockDocRef),
    };
    const db = {
      collection: vi.fn(() => mockCollection),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTx)),
      _getStored: () => stored,
    };
    return { db, mockTx };
  }

  it('기본 실패 기록을 정상 저장하고 20건 제한을 유지한다', async () => {
    const { db } = createMockDb();
    let currentNow = 1000000;

    await recordIntegrationFailure('popbill', 'AUTH_ERROR', '/api/test', {
      db,
      now: () => currentNow,
    });

    const stored1 = db._getStored();
    expect(stored1.provider).toBe('popbill');
    expect(stored1.last_failure_code).toBe('AUTH_ERROR');
    expect(stored1.recent_failures).toHaveLength(1);
    expect(stored1.recent_failures[0]).toEqual({
      at: 1000000,
      code: 'AUTH_ERROR',
      route: '/api/test',
    });
  });

  it('동일 공급자에 대해 1분 이내 중복 호출 시 레이트리밋으로 기록을 스킵한다', async () => {
    const { db } = createMockDb();
    let now = 1000000;

    await recordIntegrationFailure('codef', 'CODEF_500', '/codef', {
      db,
      now: () => now,
    });
    expect(db._getStored().recent_failures).toHaveLength(1);

    // 30초 뒤 재시도 -> 스킵
    now += 30 * 1000;
    await recordIntegrationFailure('codef', 'CODEF_500_SECOND', '/codef', {
      db,
      now: () => now,
    });
    expect(db._getStored().recent_failures).toHaveLength(1);
    expect(db._getStored().last_failure_code).toBe('CODEF_500');

    // 61초 뒤 재시도 -> 통과
    now += 31 * 1000;
    await recordIntegrationFailure('codef', 'CODEF_500_THIRD', '/codef', {
      db,
      now: () => now,
    });
    expect(db._getStored().recent_failures).toHaveLength(2);
    expect(db._getStored().last_failure_code).toBe('CODEF_500_THIRD');
  });

  it('최근 실패 목록은 최대 20건을 초과하지 않고 가장 오래된 항목부터 밀어낸다', async () => {
    const oldFailures = Array.from({ length: 20 }, (_, i) => ({
      at: 1000 + i,
      code: `ERR_${i}`,
      route: '/test',
    }));
    const { db } = createMockDb({ recent_failures: oldFailures });

    let now = 2000000;
    await recordIntegrationFailure('gemini', 'NEW_ERR', '/api/gemini', {
      db,
      now: () => now,
    });

    const stored = db._getStored();
    expect(stored.recent_failures).toHaveLength(MAX_RECENT_FAILURES);
    expect(stored.recent_failures[0].code).toBe('ERR_1');
    expect(stored.recent_failures[19].code).toBe('NEW_ERR');
  });

  it('DB 오류가 발생해도 예외를 던지지 않고 안전하게 무시한다', async () => {
    const brokenDb = {
      collection: () => {
        throw new Error('DATABASE_CRASH');
      },
    };

    await expect(
      recordIntegrationFailure('edi', 'ERR', '/edi', { db: brokenDb })
    ).resolves.not.toThrow();
  });

  it('빈 공급자명이 전달되면 기록을 생략한다', async () => {
    const { db } = createMockDb();
    await recordIntegrationFailure('', 'ERR', '/test', { db });
    expect(db.collection).not.toHaveBeenCalled();
  });
});
