import { describe, it, expect } from 'vitest';
import { requireAal2 } from '../../src/server/auth/requireAal2';
import { HttpError } from '../../src/server/http/errors';
import { AuthUser } from '../../src/server/auth/types';

describe('PGR2A: requireAal2 MFA 레벨 검증', () => {
  it('aal === "aal2" 인 경우 통과', () => {
    const user: AuthUser = {
      id: 'test-user',
      payload: { aal: 'aal2' },
    };
    expect(() => requireAal2(user)).not.toThrow();
  });

  it('aal === "aal1" 인 경우 403 MFA_REQUIRED 예외', () => {
    const user: AuthUser = {
      id: 'test-user',
      payload: { aal: 'aal1' },
    };
    expect(() => requireAal2(user)).toThrowError(HttpError);
    try {
      requireAal2(user);
    } catch (err: any) {
      expect(err.status).toBe(403);
      expect(err.code).toBe('MFA_REQUIRED');
      expect(err.message).toBe('추가 인증이 필요합니다');
    }
  });

  it('aal이 없거나 다른 형태("AAL2", 숫자 2, null 등)인 경우 모두 403 거부', () => {
    const badCases = [
      { id: 'u1', payload: {} },
      { id: 'u2', payload: { aal: 'AAL2' } },
      { id: 'u3', payload: { aal: 2 } },
      { id: 'u4', payload: { aal: null } },
      { id: 'u5', payload: { aal: true } },
    ];

    for (const u of badCases) {
      expect(() => requireAal2(u as unknown as AuthUser)).toThrowError(HttpError);
    }
  });
});
